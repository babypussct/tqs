"""Bounded read-only Darwin measurements for D11."""
import ctypes as c
import hashlib
import select
from pathlib import Path
import subprocess
import tempfile

from calibration import EVIDENCE, pinned
from probe import clock, timebase

OBSERVER = "8506618e0f77d8ffc82614c8db945b3e39df6fa0541f122035f291107301292f"
CLOCK = "CLOCK_MONOTONIC_RAW"


class Info(c.Structure):
    _fields_ = [(field, c.c_uint64) for field in (
        "pid", "parent_pid", "uid", "start_sec", "start_usec", "start_ticks",
        "begin_ns", "end_ns", "own_user", "own_system", "child_user", "child_system", "rss")]


def check(ok, message):
    if not ok:
        raise ValueError(message)


def boot_identity():
    return hashlib.sha256(subprocess.check_output(
        ["/usr/sbin/sysctl", "-n", "kern.bootsessionuuid"])).hexdigest()


class Observer:
    def __init__(self):
        src = pinned(EVIDENCE/"native-observation-draft.c", OBSERVER)
        with tempfile.TemporaryDirectory() as tmp:
            lib = Path(tmp)/"observe.dylib"
            subprocess.run(["/usr/bin/clang", "-std=gnu11", "-Wall", "-Wextra", "-Werror",
                            "-dynamiclib", "-x", "c", "-", "-o", str(lib)], check=True,
                           input=src + b"\n" + Path(__file__).with_name("high_water.c").read_bytes())
            self.lib = c.CDLL(str(lib))
        self.proc = c.CDLL("/usr/lib/libproc.dylib")
        self.num, self.den = timebase()
        self.boot = boot_identity()

    def children(self, pid):
        buf = (c.c_int * 32)()
        n = self.proc.proc_listchildpids(pid, buf, c.sizeof(buf))
        check(0 <= n < len(buf) and len(set(buf[:n])) == n, "ambiguous children")
        return set(buf[:n])

    def read(self, pid):
        row, path = Info(), c.create_string_buffer(4096)
        check(self.lib.observe(pid, c.byref(row), path, len(path)) == 0
              and row.pid == pid and row.rss > 0, "missing process")
        return row, path.value

    def identity(self, row):
        return {k: getattr(row, k) for k in (
            "pid", "parent_pid", "uid", "start_sec", "start_usec", "start_ticks")}

    def sample(self, events, executable):
        start = clock()
        rows = []
        for event in events:
            pid = event["pid"]
            check(self.children(pid) == {r["pid"] for r in events if r["parent_pid"] == pid},
                  "unregistered child")
            row, path = self.read(pid)
            check(path == executable[event["role"]] and all(event[k] == v for k, v in self.identity(row).items()),
                  "unexpected process identity")
            if event["role"] not in ("native", "worker"):
                continue
            check(row.child_user == row.child_system == 0, "early reaping")
            rows.append(dict(event, clock=CLOCK, begin_ns=row.begin_ns, end_ns=row.end_ns,
                             rss_bytes=row.rss, reaped_cpu_ns=0,
                             own_cpu_ns=(row.own_user + row.own_system)*self.num//self.den))
        return dict(clock=CLOCK, begin_ns=start, end_ns=clock(), enumeration_complete=True,
                    missing_pids=[], processes=rows)

    def peak(self, event, executable):
        begin = clock()
        rss, peak = c.c_uint64(), c.c_uint64()
        pid = event["pid"]
        for step in range(2):
            row, path = self.read(pid)
            check(path == executable and all(event[k] == v for k, v in self.identity(row).items()),
                  "changed HWM identity")
            if step == 0:
                check(self.lib.high_water(pid, c.byref(rss), c.byref(peak)) == 0, "HWM unavailable")
        return dict(event, clock=CLOCK, begin_ns=begin, end_ns=clock(),
                    rss_bytes=rss.value, hwm_bytes=peak.value)


class LifecycleGuard:
    """Observe forbidden forks/execs after all fixed roles have registered.

    Darwin does not support NOTE_TRACK. This cannot establish the complete
    acquisition inventory of an arbitrary native server before subscription.
    """
    def __init__(self, queue, pids):
        self.queue = queue
        self.pids = set(pids)
        self.begin_ns = clock()
        self.exits = []
        flags = select.KQ_NOTE_EXIT | select.KQ_NOTE_FORK | select.KQ_NOTE_EXEC
        changes = [select.kevent(pid, filter=select.KQ_FILTER_PROC,
                                 flags=select.KQ_EV_ADD | select.KQ_EV_CLEAR,
                                 fflags=flags) for pid in sorted(self.pids)]
        self.queue.control(changes, 0)
        self.armed_ns = clock()

    def poll(self, timeout=0):
        for event in self.queue.control(None, len(self.pids), timeout):
            check(event.filter == select.KQ_FILTER_PROC and event.ident in self.pids
                  and not event.flags & select.KQ_EV_ERROR, "lifecycle observation failure")
            check(not event.fflags & (select.KQ_NOTE_FORK | select.KQ_NOTE_EXEC),
                  "unexpected post-registration fork or exec")
            check(event.fflags == select.KQ_NOTE_EXIT and event.ident not in self.exits,
                  "unexpected lifecycle event")
            self.exits.append(event.ident)

    def finish(self):
        # Caller has already reaped the fixed tree. All watched exits must be
        # delivered, including coalesced fork/exec flags, before completion.
        self.poll(1)
        self.poll()
        check(set(self.exits) == self.pids, "missing lifecycle exits")
        return dict(scope="FIXED_POST_REGISTRATION", begin_ns=self.begin_ns,
                    armed_ns=self.armed_ns, end_ns=clock(), exited_pids=sorted(self.exits))
