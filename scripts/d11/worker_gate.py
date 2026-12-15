"""Block the pinned RPC launcher on its existing start stream until registration."""
from contextlib import closing
import native_stage_contract as contract
import json
import os
from pathlib import Path
import re
import select
import stat
import subprocess
import tempfile
import time

from binding_authority import write_new, sync_dir
from calibration import pinned
from darwin import LifecycleGuard, Observer
from execution_inputs import fail, fingerprint, source_inventory, verify_stage
from native_boot import prepare
from generated_inputs import module_environment
from tree_probe import LUA, LUA_SHA

WRAPPER = 'collector/worker/lua5.4'
ENTRY = 'lua/server/rpc/entry.lua'


def environment(root, expected):
    pinned(LUA, LUA_SHA)
    fail(fingerprint(root/WRAPPER, private=True)[0] == expected[WRAPPER], 'worker wrapper drift')
    pipe = root/'worker-starts'
    os.mkfifo(pipe, 0o600)
    env = module_environment(root)
    # entry.lua appends relative search paths without a leading separator.
    env['LUA_PATH'] += ';'
    env['PATH'] = str((root/WRAPPER).parent) + ':' + env['PATH']
    env['TQS_QA_WORKER_STARTS'] = str(pipe)
    return env


def validate_start(data, pid, parent):
    match = re.fullmatch(rb'WORKER_START ([1-9][0-9]*) ([1-9][0-9]*) ([1-9][0-9]*)\n', data)
    fail(match and tuple(map(int, match.groups()[:2])) == (pid, parent), 'unbound worker start')
    return int(match[3])


def admit(root, expected, observer, parent, pid, queue, journal, backup=None):
    # proc_listchildpids can see posix_spawn before the child's executable and
    # RSS are readable. The private FIFO has no reader throughout this wait.
    deadline = time.monotonic()+2
    while time.monotonic()<deadline:
        fail(observer.children(parent)=={pid}, 'worker changed during launch')
        try:
            row, path = observer.read(pid)
        except ValueError:
            time.sleep(.002)
            continue
        if path == os.fsencode(root/WRAPPER):
            break
        time.sleep(.002)
    else:
        raise RuntimeError('worker launcher unavailable')
    guard = LifecycleGuard(queue, [pid])
    row, path = observer.read(pid)
    before = observer.identity(row)
    fail(path == os.fsencode(root/WRAPPER) and row.parent_pid == parent and row.uid == os.getuid()
         and observer.children(parent) == {pid} and not observer.children(pid), 'unregistered ancestry')
    pipe = root/'worker-starts'
    info = pipe.lstat()
    fail(stat.S_ISFIFO(info.st_mode) and info.st_uid == os.getuid() and not info.st_mode & 0o077
         and info.st_nlink == 1, 'unsafe worker pipe')
    fail(fingerprint(root/WRAPPER, private=True)[0] == expected[WRAPPER], 'launcher changed')
    pinned(LUA, LUA_SHA)
    record = dict(boot=observer.boot, worker=before, lua=LUA_SHA, wrapper=expected[WRAPPER]['sha256'])
    write_new(journal, json.dumps(record, sort_keys=True).encode())
    sync_dir(journal.parent)
    if backup is not None:
        backup.sendall(b"W")
        fail(backup.recv(1) == b"G", "worker backup not armed")
    with os.fdopen(os.open(pipe, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW), 'rb') as stream:
        fail(os.path.samestat(info, os.fstat(stream.fileno())), 'worker pipe changed')
        # A spawn notification can precede the wrapper's open on macOS.
        # Keep the reader alive through the actual atomic WORKER_START write.
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            data = stream.read(256)
            if data:
                validate_start(data, pid, parent)
                break
            time.sleep(.001)
        else:
            raise RuntimeError('worker start record timeout')
        events = queue.control(None, 1, 5)
        fail(len(events) == 1 and events[0].ident == pid and events[0].filter == select.KQ_FILTER_PROC
             and not events[0].flags & select.KQ_EV_ERROR and events[0].fflags == select.KQ_NOTE_EXEC,
             'expected worker exec')
    row, path = observer.read(pid)
    fail(observer.identity(row) == before and path == os.fsencode(LUA)
         and observer.children(parent) == {pid}, 'worker identity drift')
    return guard


def hello(data, root, env):
    """Decode the entire standalone EOF trace without exporting RPC payloads."""
    script = """
    local cbor = dofile 'lua/server/rpc/cbor.lua'
    local n = 0
    while true do
      local msg = cbor.decode_file(io.stdin)
      assert(msg and msg[100] == '2.0' and not msg[103])
      if msg[101] == 'hello' then
        assert(msg[104] == nil and #msg[102] == 1 and msg[102][1] == 'world')
        assert(cbor.decode_file(io.stdin) == nil)
        break
      end
      assert(type(msg[101]) == 'string' and type(msg[104]) == 'number')
      n = n + 1
    end
    print(n)
    """
    result = subprocess.run([str(LUA), '-e', script], input=data, cwd=root/'packages/freekill-core',
                            env=env, capture_output=True, timeout=5)
    fail(result.returncode == 0 and result.stdout.strip().isdigit(), 'invalid CBOR startup stream')
    return int(result.stdout)


def probe():
    sources, expected, _ = source_inventory()
    observer = Observer()
    with tempfile.TemporaryDirectory(prefix='d11-worker-') as folder, closing(select.kqueue()) as queue:
        base = Path(folder).resolve()
        root = base/'stage'
        root.mkdir(mode=0o700)
        proof = prepare(root, sources, expected)
        link = root/contract.LINK
        link.symlink_to(contract.READY)
        contract.verify_link(root, contract.READY, expected['qa_packages/tqs_qa/init.lua']['sha256'])
        env = environment(root, expected)
        env.update(TQS_NATIVE_SMARTAI_QA='1', TQS_QA_CORE=str(root/'packages/freekill-core'),
                   TQS_QA_DECK_AUDIT=str(root/'audit/card-wire-native-deck-audit.lua'),
                   TQS_QA_SUPPLEMENTAL_AUDIT=str(root/'audit/card-wire-native-supplemental-audit.lua'))
        env.update(FK_RPC_MODE='cbor', FK_DISABLED_PACKS='[]', FK_TQS_LOCKED_PACKS='[]')
        with subprocess.Popen(['lua5.4', ENTRY], cwd=root/'packages/freekill-core', env=env,
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as child:
            try:
                guard = admit(root, expected, observer, os.getpid(), child.pid, queue, base/'worker.json')
                output, errors = child.communicate(timeout=15)
                guard.finish()
                fail(child.returncode == 0 and not errors, 'RPC worker failed')
                requests = hello(output, root, env)
            finally:
                if child.poll() is None:
                    child.kill()
                    child.wait()
        link.unlink()
        (root/'worker-starts').unlink()
        verify_stage(root, expected, proof)
    return dict(scope='STANDALONE_RPC_CBOR', hello_after_eof=True, unanswered_requests=requests, fifo_registration=True, exit=True,
                wrapper=expected[WRAPPER]['sha256'], lua=LUA_SHA, inputs=proof['manifest_sha256'],
                native_attempts=0, calibration='HOLD')


if __name__ == '__main__':
    os.umask(0o077)
    print(json.dumps(probe(), sort_keys=True))
