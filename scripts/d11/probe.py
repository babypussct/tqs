"""Fixed Darwin worker with a durable pre-release gate. No game or shell."""
import ctypes as c
import hashlib
import json
import os
from pathlib import Path
import select
import subprocess
import sys
import time

PROBE = r"""
import os, socket, sys, time
clock = lambda: time.clock_gettime_ns(time.CLOCK_MONOTONIC_RAW)
print(clock(), flush=True)
token = sys.stdin.readline().strip()
if not token:
    raise SystemExit(1)
begin = clock()
for path in sys.argv[1:]:
    for mode in ("rb", "r+b"):
        try:
            with open(path, mode):
                raise SystemExit(2)
        except PermissionError:
            pass
try:
    with socket.socket() as client:
        client.bind(("127.0.0.1", 0))
except PermissionError:
    pass
else:
    raise SystemExit(3)
# A measurable interval for the terminal single-process CPU cross-check.
sum(range(2000000))
print(token, begin, clock(), flush=True)
sys.stdin.readline()  # stay observable until the broker has sampled the endpoint
"""


def clock():
    return time.clock_gettime_ns(time.CLOCK_MONOTONIC_RAW)


class Usage(c.Structure):
    # Darwin sys/resource.h struct rusage_info_v1 (flavor 1).
    _fields_ = [("uuid", c.c_ubyte * 16)] + [(name, c.c_uint64) for name in (
        "user", "system", "idle", "interrupt", "pageins", "wired", "rss", "footprint",
        "start", "exit", "child_user", "child_system", "child_idle", "child_interrupt",
        "child_pageins", "child_elapsed")]


def observe(pid):
    lib = c.CDLL("/usr/lib/libproc.dylib")
    path = c.create_string_buffer(4096)
    usage = Usage()
    if (lib.proc_pidpath(pid, path, len(path)) <= 0 or
            lib.proc_pid_rusage(pid, 1, c.byref(usage)) or not usage.start or
            usage.exit or not usage.rss or
            (pid != os.getpid() and (usage.child_user or usage.child_system))):
        raise RuntimeError("invalid live process")
    return path.value, usage


def executable_digest():
    executable, _ = observe(os.getpid())
    return hashlib.sha256(Path(os.fsdecode(executable)).read_bytes()).hexdigest()


def timebase():
    ratio = (c.c_uint32*2)()
    if c.CDLL(None).mach_timebase_info(c.byref(ratio)) or not all(ratio):
        raise RuntimeError("invalid Mach timebase")
    return tuple(ratio)


def read_line(child):
    if not select.select([child.stdout], [], [], 5)[0]:
        raise TimeoutError("probe handshake")
    line = child.stdout.readline(200)
    if not line.endswith(b"\n"):
        raise RuntimeError("probe stopped")
    return line.decode().split()


def reap(child):
    # This function is the only successful-path waiter. Keep Popen from waiting twice.
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        pid, status, usage = os.wait4(child.pid, os.WNOHANG)
        if pid:
            child.returncode = os.waitstatus_to_exitcode(status)
            if child.returncode:
                raise RuntimeError("probe exit")
            return round((usage.ru_utime + usage.ru_stime) * 1e9)
        time.sleep(.002)
    raise TimeoutError("probe exit")


def run_probe(db, audit, token, register):
    if sys.platform != "darwin":
        raise RuntimeError("macOS probe only")
    profile = ("(version 1) (allow default) (deny file-write*) (deny network*) "
               "(deny process-fork) (deny signal) " + " ".join(
                   "(deny file-read* (subpath "+json.dumps(str(p.parent))+"))" for p in (db, audit)))
    executable, _ = observe(os.getpid())
    binary = executable_digest()
    numerator, denominator = timebase()
    spawn = clock()
    with subprocess.Popen(
        ["/usr/bin/sandbox-exec", "-p", profile, sys.executable, "-I", "-B", "-S",
         "-c", PROBE, str(db), str(audit)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL, bufsize=0, env={"PATH": "/usr/bin:/bin", "LANG": "C"},
        cwd="/", close_fds=True
    ) as child:
        try:
            ready, = read_line(child)
            path, baseline = observe(child.pid)
            if path != executable:
                raise RuntimeError("unexpected worker executable")
            register(dict(pid=child.pid, start=baseline.start, binary=binary,
                          spawn=spawn, ready=int(ready), observed=clock()))
            release = clock()
            child.stdin.write((token+"\n").encode())
            response, begin, end = read_line(child)
            path, cutoff = observe(child.pid)
            sampled = clock()
            if (response != token or path != executable or baseline.start != cutoff.start
                    or cutoff.user < baseline.user or cutoff.system < baseline.system):
                raise RuntimeError("unexpected probe identity or counters")
            child.stdin.close()
            terminal = reap(child)
            return dict(release=release, begin=int(begin), end=int(end), sampled=sampled,
                        reaped=clock(), ticks=cutoff.user + cutoff.system,
                        numerator=numerator, denominator=denominator, wait_ns=terminal)
        finally:
            if child.returncode is None:
                child.stdin.close()
                try:
                    child.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.wait()
