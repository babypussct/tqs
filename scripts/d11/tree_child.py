"""Fixed offline roles only. No game entry point, network or configurable payload."""
import json
import os
import resource
import subprocess
import sys
import time
from pathlib import Path


def send(value):
    print(json.dumps(value, separators=(",", ":")), flush=True)


def receive(child):
    line = child.stdout.readline(4096)
    if not line.endswith("\n"):
        raise RuntimeError("child disconnected")
    return json.loads(line)


def cpu_ns(who):
    usage = resource.getrusage(who)
    return round((usage.ru_utime + usage.ru_stime) * 1e9)


def run(role, lua, module, *protected):
    # All descendants inherit the OS sandbox. Prove the files remain inaccessible.
    for path in protected:
        try:
            with open(path, "rb"):
                raise RuntimeError("unprotected ledger")
        except PermissionError:
            pass
    child = None
    try:
        send({role: os.getpid()})
        for command in sys.stdin:
            if command == {"wrapper": "spawn-native\n", "native": "spawn-worker\n"}.get(role):
                if child is not None:
                    raise RuntimeError("duplicate child spawn")
                if role == "wrapper":
                    args = [sys.executable, "-I", "-B", "-S", __file__, "native", lua, module, *protected]
                else:
                    args = [lua, "-E", Path(__file__).with_name("tree_worker.lua"), module, *protected]
                child = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                         text=True, close_fds=True)
                send(receive(child))
                continue
            if role != "client" and child is None:
                raise RuntimeError("child not authorized")
            if child:
                child.stdin.write(command)
                child.stdin.flush()
                reply = receive(child)
            else:
                reply = {}
            if command == "spawn-worker\n" and role == "wrapper":
                send(reply)
                continue
            if command == "quit\n":
                if child:
                    pid, status, usage = os.wait4(child.pid, 0)
                    child.returncode = os.waitstatus_to_exitcode(status)
                    if child.returncode or pid != child.pid:
                        raise RuntimeError("wait4 mismatch")
                    reply[str(pid)]["wait_ns"] = round((usage.ru_utime + usage.ru_stime) * 1e9)
                reply[str(os.getpid())] = dict(own_ns=cpu_ns(resource.RUSAGE_SELF),
                    children_ns=cpu_ns(resource.RUSAGE_CHILDREN),
                    observed_ns=time.clock_gettime_ns(time.CLOCK_MONOTONIC_RAW))
                send(reply)
                return
            elif command not in ("ready\n", "work\n"):
                raise RuntimeError("invalid probe command")
            send(reply)
    finally:
        # EOF on broker death propagates down the entire pipe chain.
        if child:
            child.stdin.close()
            child.wait(timeout=3)
            child.stdout.close()


if __name__ == "__main__":
    run(*sys.argv[1:])
