"""Independent backup for the measured chain, including the pre-release gates."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import time

from binding_authority import write_new, sync_dir
from darwin import Observer
from execution_inputs import fail
from native_boot import released_ports
from tree_probe import absent, LUA
from worker_gate import WRAPPER


def save(path, record):
    write_new(path, json.dumps(record, sort_keys=True).encode())
    sync_dir(path.parent)


def checked(observer, record, path):
    row, exe = observer.read(record['pid'])
    fail(observer.identity(row) == record and row.uid == os.getuid()
         and exe == os.fsencode(path), 'backup identity mismatch')


def blocked_worker(observer, native, group, root):
    try:
        children = observer.children(native)
    except ValueError:
        return
    for pid in children:
        try:
            row, path = observer.read(pid)
            if (path == os.fsencode(root/WRAPPER) and os.getpgid(pid) == group
                    and row.parent_pid == native and row.uid == os.getuid()):
                os.kill(pid, signal.SIGTERM)
        except (ValueError, ProcessLookupError):
            continue


def serve(channel, base, supervisor):
    root = base/'stage'
    observer = Observer()
    channel.sendall(b'B')
    msg, fds, flags, _ = socket.recv_fds(channel, 1, 1)
    if not msg:
        return
    fail(msg == b'N' and len(fds)==1 and not flags, 'missing shutdown channel')
    with os.fdopen(fds[0],'wb',buffering=0) as control:
        timer, wrapper, native = json.loads((root/'accounting-members').read_bytes())
        fail(timer['parent_pid']==supervisor and wrapper['parent_pid']==timer['pid']
             and native['parent_pid']==wrapper['pid'], 'bad parent chain')
        for member,path in [(timer, '/usr/bin/time'), (wrapper,root/'collector/qa-account'),
                            (native,root/'native-gate')]:
            checked(observer,member,path)
            fail(os.getpgid(member['pid'])==timer['pid'], 'unexpected group')
        save(base/'backup-native',dict(boot=observer.boot, members=[timer,wrapper,native]))
        channel.sendall(b'G')
        client = worker = None
        while True:
            action = channel.recv(1)
            if not action:
                break
            if action == b'C' and client is None:
                info = json.loads((base/'client').read_bytes())
                client = info['process']
                fail(client['parent_pid']==supervisor and os.getpgid(client['pid'])==client['pid'],
                     'client group drift')
                checked(observer,client,info['path'])
                save(base/'backup-client',client)
            elif action == b'W' and client and worker is None:
                worker = json.loads((base/'worker').read_bytes())['worker']
                fail(worker['parent_pid']==native['pid'] and os.getpgid(worker['pid'])==timer['pid'],
                     'worker group drift')
                checked(observer,worker,root/WRAPPER)
                save(base/'backup-worker',worker)
            elif action == b'D' and client and worker:
                break
            else:
                raise ValueError('out of order custody')
            channel.sendall(b'G')
        pids = [x['pid'] for x in (timer,wrapper,native,client,worker) if x]
        if not action:
            if client and not absent(client['pid']):
                try:
                    row, exe = observer.read(client['pid'])
                    if (dict(observer.identity(row),parent_pid=supervisor)==client and
                            exe==os.fsencode(info['path']) and os.getpgid(row.pid)==row.pid):
                        os.kill(row.pid,signal.SIGTERM)
                except (ValueError, ProcessLookupError):
                    pass
            if client:
                deadline = time.monotonic()+2
                while not absent(client['pid']) and time.monotonic()<deadline:
                    time.sleep(.01)
                time.sleep(.2)
            try:
                control.write(b'quit\n')
            except BrokenPipeError:
                pass
        deadline = time.monotonic()+15
        while not all(absent(pid) for pid in pids) and time.monotonic()<deadline:
            if not action and not absent(native['pid']):
                blocked_worker(observer,native['pid'],timer['pid'],root)
            time.sleep(.05)
        fail(all(absent(pid) for pid in pids), 'unreconciled backup')
        released_ports()
        save(base/'backup-exit', dict(disconnected=not action, absent=pids))


@contextmanager
def custody(base, room):
    parent, child = socket.socketpair()
    parent.settimeout(15)
    with parent, child, subprocess.Popen([sys.executable,'-B',__file__,str(base),str(os.getpid()),
                                         str(child.fileno())], pass_fds=(child.fileno(),),
                                         stdin=subprocess.DEVNULL, start_new_session=True) as backup:
        child.close()
        try:
            fail(parent.recv(1)==b'B','backup startup')
            room.backup = parent

            def handoff(chain, record):
                socket.send_fds(parent,[b'N'],[chain.stdin.fileno()])
                fail(parent.recv(1)==b'G','native handoff')

            yield handoff
            parent.sendall(b'D')
        finally:
            parent.close()
            fail(backup.wait(timeout=100)==0, 'backup failure')
        fail(json.loads((base/'backup-exit').read_bytes())['disconnected'] is False,'lost backup')


if __name__ == '__main__':
    os.umask(0o077)
    with socket.socket(fileno=int(sys.argv[3])) as channel:
        serve(channel,Path(sys.argv[1]),int(sys.argv[2]))
