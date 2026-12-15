"""Pinned /usr/bin/time + qa-account chain for V1 compatibility on Darwin."""
import json
import os
from pathlib import Path
import re
import select
import signal
import subprocess

from binding_authority import write_new, sync_dir
from calibration import pinned
from darwin import LifecycleGuard
from execution_inputs import fail, fingerprint

TIME = Path('/usr/bin/time')
TIME_SHA = '6fe69a2da5af0a6e965785f8fbb03901c5bb8eef7f308f70620d4458ed28cce7'
GATE_SHA = 'a52b8396548c5e7610ee0dbf2f4e86cda5885d5315d3b9275e57014cfd466c69'
SOURCE_SHA = 'edc58edeea4e3560618e7399209f29b6006073bab68bc92b7d96bc34480ab6c6'


def command(root, expected):
    source = Path(__file__).with_name('native_gate.c')
    pinned(source, SOURCE_SHA)
    gate = root/'native-gate'
    fail(not os.path.lexists(gate), 'unexpected gate')
    subprocess.run(['/usr/bin/clang','-Wall','-Wextra','-Werror','-O2',str(source),'-o',str(gate)],
                   check=True, timeout=20)
    pinned(TIME, TIME_SHA)
    fail(fingerprint(gate, private=True)[0] == dict(sha256=GATE_SHA, executable=True), 'gate drift')
    account = root/'collector/qa-account'
    fail(fingerprint(account, private=True)[0] == expected['collector/qa-account'], 'wait4 wrapper drift')
    paths = [str(TIME), '-l', str(account), str(gate)]
    write_new(root/'accounting-intent', json.dumps(dict(legacy=TIME_SHA,
        wrapper=expected['collector/qa-account']['sha256'], gate=GATE_SHA)).encode())
    sync_dir(root)
    return paths


class Chain:
    """Expose the native PID, keeping wait/stdio ownership on the time process."""
    def __init__(self, process, root):
        self.process = process
        self.root = root
        self.stdin = process.stdin
        self.group = process.pid
        self.pid = None
        self.queue = select.kqueue()

    def bind(self, observer):
        def only_child(pid):
            children = observer.children(pid)
            fail(len(children) == 1, 'ambiguous accounting chain')
            return next(iter(children))
        self.parent = only_child(self.group)
        self.pid = only_child(self.parent)
        self.guard = LifecycleGuard(self.queue, [self.group, self.parent])
        members = []
        for pid, parent, path in [(self.group, os.getpid(), TIME),
                                  (self.parent, self.group, self.root/'collector/qa-account'),
                                  (self.pid, self.parent, self.root/'native-gate')]:
            row, exe = observer.read(pid)
            fail(row.parent_pid == parent and row.uid == os.getuid() and exe == os.fsencode(path)
                 and os.getpgid(pid) == self.group, 'invalid accounting ancestry')
            members.append(observer.identity(row))
        write_new(self.root/'accounting-members', json.dumps(members).encode())
        sync_dir(self.root)
        self.members = members

    def stop(self):
        if self.process.poll() is None:
            os.killpg(self.group, signal.SIGKILL)
            self.process.wait()

    def poll(self):
        return self.process.poll()

    def finish(self):
        try:
            self.guard.finish()
        finally:
            self.queue.close()
        return accounting((self.root/'boot.log').read_text(errors='replace'), self.pid)


def accounting(log, pid):
    def one(pattern):
        hits = re.findall(pattern, log, re.M)
        fail(len(hits) == 1, 'ambiguous terminal accounting')
        return hits[0]
    seen, user, system, peak, code = map(int, one(
        r'^\[TQS_QA_TREE_ACCOUNTING\] native_pid=(\d+) user_us=(\d+) system_us=(\d+) reaped_tree_maxrss_bytes=(\d+) exit=(\d+)$'))
    legacy = int(one(r'^\s*(\d+)\s+maximum resident set size$'))
    u, s = one(r'^\s*[0-9.]+ real\s+([0-9.]+) user\s+([0-9.]+) sys$')
    elapsed = round(float(u)+float(s), 2)
    fail(seen == pid and code == 0 and legacy == peak > 0 and user+system > 0
         and abs(elapsed-(user+system)/1e6) < .03, 'inconsistent terminal accounting')
    return dict(native_pid=pid, tree_user_us=user, tree_system_us=system, tree_cpu_seconds=(user+system)/1e6,
                legacy_cpu_seconds=elapsed, native_peak_rss_bytes=legacy)
