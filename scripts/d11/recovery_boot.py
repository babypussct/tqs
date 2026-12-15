"""Recover a real cold boot after supervisor SIGKILL. No game or schedule slot."""
from contextlib import closing
import json
import os
from pathlib import Path
import select
import shutil
import signal
import socket
import subprocess
import sys
import tempfile

import native_boot as boot
import native_room
import worker_gate
from binding_authority import write_new, sync_dir
from darwin import LifecycleGuard, Observer
from execution_inputs import fail, fingerprint, source_inventory, verify_stage
from staging import identity


def journal(folder, name, data):
    write_new(folder/name, json.dumps(data, sort_keys=True).encode())
    sync_dir(folder)


def supervise(root, fd, phase):
    with socket.socket(fileno=fd) as channel:
        channel.settimeout(20)

        def handoff(child, record):
            socket.send_fds(channel, [b'R'], [child.stdin.fileno()])
            fail(channel.recv(1) == b'A', 'no backup registration')

        _, expected, _ = source_inventory()
        expected[boot.gen.CONFIG] = dict(executable=False, sha256=boot.hashlib.sha256(
            boot.gen.config_bytes(json.loads((root/'reference/sanitized-config.json').read_bytes()))).hexdigest())
        verify_stage(root, expected)
        room = native_room.Room(root.parent/'worker', channel) if phase == 'room' else None
        boot.start(root, expected, os.getppid(), handoff, room)


def observe(observer, pid, record, path, orphan=False, children=frozenset()):
    row, executable = observer.read(pid)
    actual = observer.identity(row)
    match = record['process'].copy()
    if orphan:
        fail(actual['parent_pid'] != match['parent_pid'], 'supervisor still attached')
        match['parent_pid'] = actual['parent_pid']
    fail(actual == match and observer.children(pid) == children and
         (path is None or executable == os.fsencode(path)), 'process identity drift')


def recover(folder, root, expected, phase):
    observer = Observer()
    parent, child = socket.socketpair()
    parent.settimeout(30)
    args = [sys.executable, '-B', __file__, str(root), str(child.fileno()), phase]
    with parent, child, closing(select.kqueue()) as queue, closing(select.kqueue()) as workers, subprocess.Popen(
            args, pass_fds=(child.fileno(),), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            start_new_session=True) as supervisor:
        child.close()
        msg, fds, flags, _ = socket.recv_fds(parent, 1, 1)
        fail(msg == b'R' and len(fds) == 1 and not flags, 'missing custody transfer')
        with os.fdopen(fds[0], 'wb', buffering=0) as control:
            record = json.loads((root/'registration.json').read_bytes())
            pid = record['process']['pid']
            fail(record['boot'] == observer.boot and record['process']['parent_pid'] == supervisor.pid
                 and record['stage'] == identity(root, directory=True)
                 and record['binary'] == expected['bin/freekill-asio']['sha256'], 'registration mismatch')
            guard = LifecycleGuard(queue, [pid])
            observe(observer, pid, record, None)
            journal(folder, 'registered', record)
            children = set()
            if phase != 'registered':
                parent.sendall(b'A')
                events = queue.control(None, 1, 8)
                fail(len(events) == 1 and events[0].ident == pid
                     and events[0].filter == select.KQ_FILTER_PROC
                     and not events[0].flags & select.KQ_EV_ERROR
                     and events[0].fflags == select.KQ_NOTE_EXEC, 'backup missed exec')
                if phase == 'room':
                    fail(parent.recv(1) == b'W', 'missing worker registration')
                    worker = json.loads((folder/'worker').read_bytes())
                    wid = worker['worker']['pid']
                    children.add(wid)
                    events = queue.control(None, 1, 5)
                    fail(len(events) == 1 and events[0].ident == pid
                         and events[0].filter == select.KQ_FILTER_PROC
                         and not events[0].flags & select.KQ_EV_ERROR
                         and events[0].fflags == select.KQ_NOTE_FORK, 'backup missed native fork')
                    fail(worker['worker']['parent_pid'] == pid and worker['boot'] == observer.boot
                         and worker['wrapper'] == expected[worker_gate.WRAPPER]['sha256']
                         and worker['lua'] == worker_gate.LUA_SHA, 'worker registration mismatch')
                    watcher = LifecycleGuard(workers, [wid])
                    entry = dict(process=worker['worker'])
                    observe(observer, wid, entry, root/worker_gate.WRAPPER)
                    journal(folder, 'worker-armed', worker)
                    parent.sendall(b'G')
                    events = workers.control(None, 1, 5)
                    fail(len(events) == 1 and events[0].ident == wid
                         and events[0].filter == select.KQ_FILTER_PROC
                         and not events[0].flags & select.KQ_EV_ERROR
                         and events[0].fflags == select.KQ_NOTE_EXEC, 'backup missed Lua exec')
                    observe(observer, wid, entry, worker_gate.LUA)
                fail(select.select([supervisor.stdout], [], [], 35)[0]
                     and supervisor.stdout.readline() == b'READY\n', 'missing readiness')
                databases = {name: identity(root/name) for name in
                             ('server/users.db', 'server/game.db', 'packages/packages.db')}
                reference = (root/'reference/flist.txt').read_bytes()
                manifest = boot.contract.verify_manifest(root/'flist.txt', reference)
                journal(folder, 'ready', databases)
            guard.poll()
            fail(not guard.exits, 'premature exit')
            supervisor.kill()
            fail(supervisor.wait(timeout=5) == -signal.SIGKILL, 'supervisor survived')
            observe(observer, pid, record, root/'bin/freekill-asio' if phase != 'registered' else None, True, children)
            if children:
                observe(observer, wid, entry, worker_gate.LUA)
            fail(control.write(b'quit\n') == 5, 'incomplete shutdown')
            guard.poll(15)
            fail(guard.exits == [pid], 'missing orphan exit')
            if children:
                watcher.finish()
            boot.free_ports()
            if phase != 'registered':
                boot.validate_shutdown(root, databases, expected['qa_packages/tqs_qa/init.lua']['sha256'],
                                       reference, manifest)
            else:
                fail(not (root/'flist.txt').exists() and not (root/'server/game.db').exists(),
                     'native launched before release')
            journal(folder, 'exited', dict(phase=phase))


def run(phase):
    fail(phase in ('registered', 'ready', 'room'), 'unknown injection')
    sources, expected, _ = source_inventory()
    # Keep unresolved stages intact for diagnosis. Never recursively clean on failure.
    folder = Path(tempfile.mkdtemp(prefix='d11-recovery-')).resolve()
    root = folder/'stage'
    journal(folder, 'intent', dict(phase=phase, boot_only=phase != "room"))
    root.mkdir(mode=0o700)
    proof = boot.prepare(root, sources, expected)
    journal(folder, 'prepared', dict(stage=proof['identity']['root'], inputs=proof['manifest_sha256']))
    recover(folder, root, expected, phase)
    fail(identity(root, directory=True) == proof['identity']['root'], 'stage replaced')
    for name, record in expected.items():
        fail(fingerprint(root/name, private=True) == (record, proof['identity']['files'][name]),
             'immutable input changed')
    shutil.rmtree(root)
    sync_dir(folder)
    journal(folder, 'clean', dict(removed=not root.exists()))
    fail(not os.path.lexists(root), 'stage remains')
    shutil.rmtree(folder)
    return dict(phase=phase, supervisor_sigkill=True, native_exec=phase != 'registered',
                exit_observed=True, worker_exit=phase == "room", ports_free=True, stage_removed=not folder.exists(),
                inputs=proof['manifest_sha256'], calibration='HOLD')


if __name__ == '__main__':
    os.umask(0o077)
    if len(sys.argv) == 4:
        supervise(Path(sys.argv[1]), int(sys.argv[2]), sys.argv[3])
    else:
        print(json.dumps([run(p) for p in ('registered', 'ready', 'room')], sort_keys=True))
