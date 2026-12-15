"""Isolated FreeKill cold boot only. No client, room or calibration credit."""
import errno
import hashlib
import select
from darwin import LifecycleGuard, Observer
from binding_authority import write_new
import sys
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import sqlite3
import subprocess
import tempfile
import time
from contextlib import closing

import calibration
import native_accounting
import generated_inputs as gen
import native_stage_contract as contract
from execution_inputs import fail, fingerprint, source_inventory, verify_stage
from staging import identity, sync_dir

PORTS = ((19681, socket.SOCK_STREAM), (19681, socket.SOCK_DGRAM), (9000, socket.SOCK_STREAM))


def free_ports():
    for port, kind in PORTS:
        with socket.socket(socket.AF_INET, kind) as sock:
            sock.bind(('127.0.0.1', port))


def released_ports(timeout=75):
    deadline = time.monotonic()+timeout
    while True:
        try:
            return free_ports()
        except OSError as exc:
            if exc.errno != errno.EADDRINUSE or time.monotonic() >= deadline:
                raise
            time.sleep(.25)


def listeners(pid):
    result = subprocess.run(['/usr/sbin/lsof', '-nP', '-a', '-p', str(pid), '-i', '-F', 'Pn'],
                            capture_output=True, text=True, timeout=5, check=True)
    return sorted(line[1:] for line in result.stdout.splitlines() if line.startswith('n'))


# The launcher cannot enter FreeKill until registration has been synced.
LAUNCH = """import os, sys
os.write(1, b'launcher-ready\\n')
if os.read(0, 1) != b'G':
    sys.exit(73)
os.execv(sys.argv[1], sys.argv[1:])
"""


def admit(child, queue, observer, root, expected, handoff=None):
    for _ in range(500):
        if (root/'boot.log').read_bytes() == b'launcher-ready\n':
            break
        fail(child.poll() is None, 'launcher exited')
        time.sleep(.01)
    else:
        raise RuntimeError('launcher timeout')
    if isinstance(child, native_accounting.Chain):
        child.bind(observer)
    guard = LifecycleGuard(queue, [child.pid])
    row, _ = observer.read(child.pid)
    before = observer.identity(row)
    binary = root/'bin/freekill-asio'
    fail(row.parent_pid == (child.parent if isinstance(child, native_accounting.Chain) else os.getpid()) and row.uid == os.getuid()
         and not observer.children(child.pid), 'invalid launcher')
    fail(fingerprint(binary, private=True)[0] == expected['bin/freekill-asio'], 'binary drift')
    record = dict(boot=observer.boot, process=before, stage=identity(root, directory=True),
                  binary=expected['bin/freekill-asio']['sha256'])
    write_new(root/'registration.json', json.dumps(record, sort_keys=True).encode())
    sync_dir(root)
    if handoff:
        handoff(child, record)
    child.stdin.write(b'G')
    child.stdin.flush()
    events = queue.control(None, 1, 5)
    fail(len(events) == 1 and events[0].ident == child.pid
         and events[0].filter == select.KQ_FILTER_PROC
         and not events[0].flags & select.KQ_EV_ERROR
         and events[0].fflags == select.KQ_NOTE_EXEC, 'expected one native exec')
    row, path = observer.read(child.pid)
    fail(observer.identity(row) == before and path == os.fsencode(binary)
         and not observer.children(child.pid), 'unexpected native identity')
    return guard


def start(root, expected, controller, handoff=None, room=None):
    env = gen.module_environment(root)
    calibration.pinned(gen.LUA, gen.LUA_SHA)
    env.update(PATH=str(gen.LUA.parent)+':/usr/bin:/bin', TQS_GAME_TICKET_SECRET=secrets.token_hex(32),
               TQS_NATIVE_SMARTAI_QA='1', TQS_QA_TEMP_BAN_MINUTES='5',
               TQS_QA_CORE=str(root/'packages/freekill-core'),
               TQS_QA_DECK_AUDIT=str(root/'audit/card-wire-native-deck-audit.lua'),
               TQS_QA_SUPPLEMENTAL_AUDIT=str(root/'audit/card-wire-native-supplemental-audit.lua'))
    if room:
        room.configure(root, expected, env)
    link = root/contract.LINK
    sha = expected['qa_packages/tqs_qa/init.lua']['sha256']
    link.symlink_to(contract.PENDING)
    contract.verify_link(root, contract.PENDING, sha)
    free_ports()
    observer = Observer()
    log = root/'boot.log'
    with log.open('xb') as stream, closing(select.kqueue()) as queue:
        measured = getattr(room, 'accounting', False)
        launcher = native_accounting.command(root, expected) if measured else [
            sys.executable, '-I', '-S', '-B', '-c', LAUNCH]
        process = subprocess.Popen(launcher + [str(root/'bin/freekill-asio'), '--port', '19681'],
                                 stdin=subprocess.PIPE, stdout=stream, stderr=subprocess.STDOUT,
                                 cwd=root, env=env, start_new_session=True)
        child = native_accounting.Chain(process, root) if measured else process
        try:
            guard = admit(child, queue, observer, root, expected, handoff)
            for _ in range(300):
                fail(child.poll() is None, 'early native exit')
                if b'server is ready' in log.read_bytes() and (root/'server/game.db').exists():
                    break
                time.sleep(.1)
            else:
                raise RuntimeError('native readiness timeout')
            fail(listeners(child.pid) == sorted('127.0.0.1:'+str(p) for p, _ in PORTS), 'listener mismatch')
            reference = (root/'reference/flist.txt').read_bytes()
            manifest = contract.verify_manifest(root/'flist.txt', reference)
            contract.verify_link(root, contract.PENDING, sha)
            replacement = link.with_suffix('.next')
            replacement.symlink_to(contract.READY)
            os.replace(replacement, link)
            sync_dir(link.parent)
            contract.verify_link(root, contract.READY, sha)
            databases = {name: identity(root/name) for name in
                         ('server/users.db', 'server/game.db', 'packages/packages.db')}
            fail(len(set(map(tuple, databases.values()))) == 3, 'aliased databases')
            if room:
                room.run(root, expected, observer, child, queue, env, manifest)
            if controller:
                print('READY', flush=True)
                fail(select.select([sys.stdin], [], [], 10)[0] and sys.stdin.buffer.read(1) == b'',
                     'controller did not disconnect')
                fail(os.getppid() != controller, 'controller still attached')
            fail(child.poll() is None, 'native exited before quit')
        finally:
            try:
                process.communicate(b'quit\n', timeout=12)
            except subprocess.TimeoutExpired:
                if measured:
                    child.stop()
                else:
                    process.kill()
                    process.wait()
                raise
            finally:
                released_ports()
        guard.finish()
        if room:
            room.finish()
        if measured:
            room.terminal = child.finish()
    fail(process.returncode == 0, 'unclean native shutdown')
    return validate_shutdown(root, databases, sha, reference, manifest)


def validate_shutdown(root, databases, sha, reference, manifest):
    for name, inode in databases.items():
        path = root/name
        fail(identity(path) == inode and path.stat().st_size > 0, 'database replaced or empty')
        with closing(sqlite3.connect(path.as_uri()+'?mode=ro', uri=True)) as db:
            fail(db.execute('pragma integrity_check').fetchall() == [('ok',)]
                 and db.execute("select count(*) from sqlite_master where type='table'").fetchone()[0],
                 'invalid database')
    contract.verify_link(root, contract.READY, sha)
    fail(contract.verify_manifest(root/'flist.txt', reference) == manifest, 'manifest changed')
    return manifest


def prepare(root, sources, expected):
    for name, source in sources.items():
        path = root/name
        path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, path)
        path.chmod(0o700 if expected[name]['executable'] else 0o600)
    config = gen.config_bytes(json.loads((root/'reference/sanitized-config.json').read_bytes()))
    (root/gen.CONFIG).write_bytes(config)
    expected[gen.CONFIG] = dict(sha256=hashlib.sha256(config).hexdigest(), executable=False)
    proof = verify_stage(root, expected)
    return proof


def boot(controller=None):
    sources, expected, _ = source_inventory()
    with tempfile.TemporaryDirectory(prefix='d11-cold-') as tmp:
        root = Path(tmp).resolve()
        proof = prepare(root, sources, expected)
        manifest = start(root, expected, controller)
        for name, record in expected.items():
            fail(fingerprint(root/name, private=True) == (record, proof['identity']['files'][name]),
                 'input changed: '+name)
        outputs = ['boot.log', 'flist.txt', 'freekill.log', 'packages/packages.db', 'registration.json',
                   'server/game.db', 'server/rsa', 'server/rsa_pub', 'server/users.db']
        for name in outputs:
            identity(root/name)
        allowed = set(expected) | set(outputs) | {contract.LINK} | set(proof['identity']['directories'])
        fail({str(p.relative_to(root)) for p in root.rglob('*')} == allowed, 'unexpected stage entries')
    fail(not root.exists(), 'stage residue')
    return dict(scope='COLD_BOOT_ONLY', inputs=proof['manifest_sha256'], manifest=manifest,
                outputs=outputs, pre_exec_registration=True, controller_loss=bool(controller),
                post_registration_guard=True, db_integrity=True, loopback=True, cleanup=True, calibration='HOLD')


if __name__ == '__main__':
    os.umask(0o077)
    parent = os.getppid() if sys.argv[1:] == ['--controller-loss'] else None
    print(json.dumps(boot(parent), sort_keys=True))
