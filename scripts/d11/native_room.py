"""Native authenticated seven-seat room rehearsal. Never sends StartGame."""
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import select
import shutil
import signal
import subprocess
import tempfile
import time

import native_boot
import worker_gate
from execution_inputs import fail, fingerprint, source_inventory

NODE_SHA = '18e387c90ab8a8400183e8bdd396376e1e875b91b4c874b894dcade7b35bf572'
ROOM_SHA = 'e0954867ff0474f97fd9e521fe3c404ac56275892d05c8135549be7fd9d4c2b5'
CLIENT = 'client/native-twelve-client.mjs'


def room_client(source):
    marker = b'  notify(guest.socket, "Ready");'
    fail(source.count(marker) == 1, 'client readiness boundary drift')
    prefix = source.split(marker)[0]
    fail(b'notify(host.socket, "StartGame")' not in prefix, 'unexpected start')
    return prefix + b"""
  console.log("ROOM_READY");
} finally {
  for (const socket of open) socket.destroy();
}
"""


class Room:
    def __init__(self, journal, backup=None):
        self.backup = backup
        self.journal = journal

    def configure(self, root, expected, env):
        worker = worker_gate.environment(root, expected)
        env.update(worker)
        self.node = Path(shutil.which('node')).resolve()
        self.node_record = fingerprint(self.node)
        fail(self.node_record[0]['sha256'] == NODE_SHA, 'node drift')

    def program(self, source):
        program = room_client(source)
        self.digest = hashlib.sha256(program).hexdigest()
        fail(self.digest == ROOM_SHA, 'unexpected room program')
        return program

    def launch(self, root, env, program):
        return subprocess.Popen([str(self.node), '--input-type=module', '-'], cwd=root, env=env,
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                start_new_session=True)

    def send(self, client, program):
        client.stdin.write(program)
        client.stdin.close()
        client.stdin = None

    def registered(self, root, expected, observer, native, client, pid):
        pass

    def run(self, root, expected, observer, native, queue, env, manifest):
        source = (root/CLIENT).read_bytes()
        fail(hashlib.sha256(source).hexdigest() == expected[CLIENT]['sha256'], 'client drift')
        program = self.program(source)
        client_env = dict(env, TQS_QA_MANIFEST_MD5=manifest['md5'])
        with self.launch(root, client_env, program) as client:
            try:
                self.send(client, program)
                deadline = time.monotonic()+35
                while time.monotonic() < deadline:
                    children = observer.children(native.pid)
                    if children:
                        break
                    fail(client.poll() is None and native.poll() is None, 'exit before worker launch')
                    time.sleep(.005)
                else:
                    raise RuntimeError('RPC worker not launched')
                fail(len(children) == 1, 'ambiguous worker')
                pid = next(iter(children))
                self.queue = select.kqueue()
                try:
                    self.guard = worker_gate.admit(root, expected, observer, native.pid, pid,
                                                   self.queue, self.journal, self.backup)
                except BaseException:
                    # A worker blocked opening the FIFO inherits server listeners.
                    # Stop only the still-blocked wrapper of our live private native.
                    try:
                        if native.poll() is None and pid in observer.children(native.pid):
                            row, path = observer.read(pid)
                            if (path == os.fsencode(root/worker_gate.WRAPPER)
                                    and row.parent_pid == native.pid and row.uid == os.getuid()
                                    and os.getpgid(pid) == getattr(native, 'group', native.pid)):
                                os.kill(pid, signal.SIGTERM)
                    finally:
                        self.queue.close()
                    raise
                events = queue.control(None, 1, 2)
                fail(len(events) == 1 and events[0].ident == native.pid
                     and events[0].filter == select.KQ_FILTER_PROC
                     and not events[0].flags & select.KQ_EV_ERROR
                     and events[0].fflags == select.KQ_NOTE_FORK, 'native fork not corroborated')
                self.registered(root, expected, observer, native, client, pid)
                output, errors = client.communicate(timeout=45)
                fail(client.returncode == 0 and getattr(self, 'success', b'ROOM_READY') in output.splitlines()
                     and not errors, 'seven-seat room failed')
                fail(fingerprint(self.node) == self.node_record, 'client executable replaced')
            finally:
                if client.poll() is None:
                    client.kill()
                    client.wait()

    def finish(self):
        with closing(self.queue):
            self.guard.finish()


def run(room_type=Room):
    sources, expected, _ = source_inventory()
    with tempfile.TemporaryDirectory(prefix='d11-room-') as folder:
        base = Path(folder).resolve()
        root = base/'stage'
        root.mkdir(mode=0o700)
        proof = native_boot.prepare(root, sources, expected)
        room = room_type(base/'registration')
        manifest = native_boot.start(root, expected, None, room=room)
        for name, record in expected.items():
            fail(fingerprint(root/name, private=True) == (record, proof['identity']['files'][name]),
                 'stage changed')
    fail(not base.exists(), 'room stage remains')
    result = dict(scope='NATIVE_ROOM_ONLY', inputs=proof['manifest_sha256'], manifest=manifest,
                client_program=room.digest, node=NODE_SHA, native_logins=3, seats=7, robots=5,
                worker_registered=True, worker_exit=True, cleanup=True, game_started=False,
                calibration_attempts=0, calibration='HOLD')
    return result, room


if __name__ == '__main__':
    os.umask(0o077)
    print(json.dumps(run()[0], sort_keys=True))
