"""Offline wrapper -> stand-in server -> worker and separate client. Never runs a game."""
from contextlib import closing, contextmanager, ExitStack
import functools
import json
import os
from pathlib import Path
import select
import socket
import subprocess
import sys

from calibration import EVIDENCE, V3, pinned
from darwin import CLOCK, LifecycleGuard, Observer, boot_identity, check
from probe import clock, executable_digest, reap
import staging

CHILD = Path(__file__).with_name("tree_child.py").resolve()
ROLES = ("wrapper", "native", "worker", "client")
LUA = Path("/opt/homebrew/opt/lua@5.4/bin/lua5.4").resolve()
LUA_SHA = "2c39e169b1d4386551060f8596c0ca9d9b47b5434636775d2af327f15bc2b75e"
MODULE = EVIDENCE.parent/"measurement-v1-p7-calibration-main-b-7-1-01-20261209"/"measurement_clock.so"
MODULE_SHA = "ef2829a74bdebb8afa3719580d503ea3f5245ba4255c38bc2ea83c2e841e7835"


def executables():
    pinned(LUA, LUA_SHA)
    pinned(MODULE, MODULE_SHA)
    return dict(dict.fromkeys(ROLES, executable_digest()), worker=LUA_SHA)


@functools.lru_cache(maxsize=1)
def collector():
    path = EVIDENCE/"native-collector-recovery-v3-draft.py"
    namespace = {"__name__": "d11_collector_v3"}
    exec(compile(pinned(path, V3), str(path), "exec"), namespace)
    return namespace


@contextmanager
def launch(role, db, audit):
    profile = ("(version 1) (allow default) (deny file-write*) (deny network*) (deny signal) "
               + " ".join("(deny file-read* (subpath "+json.dumps(str(p.parent))+"))"
                          for p in (db, audit)))
    with subprocess.Popen(["/usr/bin/sandbox-exec", "-p", profile, sys.executable, "-I", "-B",
                           "-S", CHILD, role, LUA, MODULE, db, audit], stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0,
                          cwd="/", close_fds=True, start_new_session=True,
                          env={"LANG": "C", "PATH": "/usr/bin:/bin"}) as process:
        try:
            yield process
        finally:
            process.stdin.close()
            if process.returncode is None:
                try:
                    process.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


def response(process):
    if not select.select([process.stdout], [], [], 5)[0]:
        raise TimeoutError("probe role did not respond")
    row = process.stdout.readline(4096)
    check(row.endswith(b"\n"), "incomplete response")
    return json.loads(row)


def member_intent(plan, events):
    role = ROLES[len(events)]
    parent = {"native": "wrapper", "worker": "native"}.get(role)
    parent_pid = next(e["pid"] for e in events if e["role"] == parent) if parent else plan["controller_pid"]
    return dict(role=role, parent_pid=parent_pid, intent_ns=clock())


def validate_member_intent(plan, events, intent):
    check(len(events) < len(ROLES) and set(intent) == {"role", "parent_pid", "intent_ns"},
          "member intent schema")
    role = ROLES[len(events)]
    parent = {"native": "wrapper", "worker": "native"}.get(role)
    parent_pid = next(e["pid"] for e in events if e["role"] == parent) if parent else plan["controller_pid"]
    check(intent["role"] == role and type(intent["parent_pid"]) is int
          and intent["parent_pid"] == parent_pid and type(intent["intent_ns"]) is int
          and intent["intent_ns"] > (events[-1]["registered_ns"] if events else plan["intent_ns"]),
          "member intent order or ancestry")


def validate_member(plan, events, intent, event):
    validate_member_intent(plan, events, intent)
    check(set(event) == {"pid", "parent_pid", "uid", "start_sec", "start_usec", "start_ticks",
                         "role", "attempt", "boot", "exe_sha256", "exec_verified", "registered_ns"},
          "member registration schema")
    check(event["role"] == intent["role"] and event["parent_pid"] == intent["parent_pid"]
          and type(event["registered_ns"]) is int and event["registered_ns"] > intent["intent_ns"],
          "member registration binding")
    m = collector()
    prefix = [*events, event]
    m["registry"](plan, prefix, m["digest"](dict(plan=plan, events=prefix)))


def register_tree(observer, processes, plan, executable, stack, db, audit,
                  first_intent, prepare_member, register_member):
    events = []
    for role in ROLES:
        intent = first_intent if role == "wrapper" else member_intent(plan, events)
        if role != "wrapper":
            prepare_member(intent)
        if role == "client":
            processes[role] = stack.enter_context(launch(role, db, audit))
        root = processes["client" if role == "client" else "wrapper"]
        if role in ("native", "worker"):
            root.stdin.write(f"spawn-{role}\n".encode())
        branch = response(root)
        check(set(branch) == {role} and type(branch[role]) is int, "role handshake")
        if role in ("wrapper", "client"):
            check(branch[role] == root.pid, "root handshake")
        row, path = observer.read(branch[role])
        check(path == executable[role], "unexpected executable")
        event = dict(observer.identity(row), role=role, attempt=plan["attempt"],
                     boot=plan["boot"], exe_sha256=plan["executables"][role],
                     exec_verified=True, registered_ns=clock())
        validate_member(plan, events, intent, event)
        register_member(event)
        events.append(event)
    return events


def validate_plan(plan, token):
    m = collector()
    check(type(plan) is dict and set(plan) == {"interval_ms", "origin", "clock", "attempt", "boot",
          "uid", "controller_pid", "intent_ns", "charged", "approved_n", "approved_cap", "ports",
          "staging_token", "executables"}, "spawn plan schema")
    check(type(plan["interval_ms"]) is int and plan["interval_ms"] in (10, 20), "interval")
    check(plan["attempt"] == token and plan["staging_token"] == token
          and plan["executables"] == executables() and plan["uid"] == os.getuid()
          and type(plan["boot"]) is str and len(plan["boot"]) == 64
          and set(plan["boot"]) <= set("0123456789abcdef")
          and type(plan["ports"]) is list and len(plan["ports"]) == 1, "spawn plan scope")
    m["registry"](plan, [], m["digest"](dict(plan=plan, events=[])))


def validate_registration(reg, token):
    m = collector()
    plan, events = reg["plan"], reg["events"]
    validate_plan(plan, token)
    check([e["role"] for e in events] == list(ROLES), "registry scope")
    staging.validate_stage(reg["stage"], token)
    m["registry"](plan, events, reg["registration_digest"])
    check(events[2]["parent_pid"] == events[1]["pid"], "worker ancestry")
    check(reg["inventory"] == dict(boot=plan["boot"], attempt=token, staging_token=token,
                                  identities=[list(m["identity"](e)) for e in events],
                                  unresolved_intents=[]), "inventory binding")


def measure(observer, server, events, executable, interval_ms):
    period = interval_ms * 1_000_000
    server.stdin.write(b"ready\n")
    times = response(server)
    samples = [observer.sample(events, executable)]
    # Darwin may coalesce select timeouts by ~10 ms. An interval timer avoids
    # accumulating wakeup drift. Reject missed expirations, never fill in samples.
    note_nseconds, note_critical = 0x04, 0x20  # Darwin sys/event.h
    with closing(select.kqueue()) as queue:
        queue.control([select.kevent(server.stdout.fileno(), filter=select.KQ_FILTER_READ,
                                     flags=select.KQ_EV_ADD),
                       select.kevent(1, filter=select.KQ_FILTER_TIMER, flags=select.KQ_EV_ADD,
                                     fflags=note_nseconds | note_critical, data=period)], 0)
        server.stdin.write(b"work\n")
        while True:
            changes = queue.control(None, 2, 2)
            check(changes and not any(e.flags & select.KQ_EV_ERROR for e in changes), "sampler failure")
            check(all(e.data == 1 for e in changes if e.filter == select.KQ_FILTER_TIMER),
                  "missed sampling period")
            if any(e.filter == select.KQ_FILTER_READ for e in changes):
                break
            check(len(samples) < 100, "probe timeout")
            samples.append(observer.sample(events, executable))
    times.update(response(server))
    # The completion signal can race a timer. Keep the first wholly post-cutoff
    # snapshot only. A sample straddling the boundary invalidates the attempt.
    if samples[-1]["end_ns"] <= times["gameover_ns"]:
        samples.append(observer.sample(events, executable))
    high = observer.peak(events[1], executable["native"])
    barriers = dict(times, clock=CLOCK, worker_pid=events[2]["pid"],
                    worker_identity=list(collector()["identity"](events[2])))
    return dict(samples=samples, hwm=high, barriers=barriers)


def finish(processes, events):
    totals = {}
    for role, proc in processes.items():
        proc.stdin.write(b"quit\n")
        reply = response(proc)
        check(set(reply) == ({str(e["pid"]) for e in events[:3]} if role == "wrapper" else {str(proc.pid)}),
              "missing terminal accounting")
        totals.update(reply)
        totals[str(proc.pid)]["wait_ns"] = reap(proc)
    return {pid: row.pop("wait_ns") for pid, row in totals.items()}, totals


def absent(pid):
    try:
        os.kill(pid, 0)  # Existence probe only. Never signal an orphan or reused PID.
    except ProcessLookupError:
        return True
    return False


def clean_inventory(db, reg, prepare_cleanup, interrupted_cleanup=False):
    plan, events = reg["plan"], reg["events"]
    pids = [row["pid"] for row in events]
    check(plan["boot"] == boot_identity(), "changed boot identity")
    check(all(absent(pid) for pid in pids), "live or reused PID")
    port, = plan["ports"]
    with socket.socket() as test:
        test.bind(("127.0.0.1", port))
    staging.verify_owned(db, plan["attempt"], reg["stage"], interrupted_cleanup)
    if not interrupted_cleanup:
        prepare_cleanup(dict(absent_pids=pids, free_port=port, verified_ns=clock(),
                             stage_digest=collector()["digest"](reg["stage"])))
    staging.remove_owned(db, plan["attempt"], reg["stage"], interrupted_cleanup)
    return dict(absent_pids=pids, free_port=port, verified_ns=clock(),
                removed_stage=collector()["digest"](reg["stage"]))


def validate_cleanup(reg, clean):
    pids = [event["pid"] for event in reg["events"]]
    check(clean["removed_stage"] == collector()["digest"](reg["stage"])
          and type(clean["verified_ns"]) is int
          and all(type(pid) is int for pid in clean["absent_pids"])
          and type(clean["free_port"]) is int and clean["absent_pids"] == pids
          and [clean["free_port"]] == reg["plan"]["ports"]
          and (reg["events"][-1]["registered_ns"] if reg["events"] else reg["plan"]["intent_ns"])
          < clean["verified_ns"], "cleanup evidence")


def validate_cleanup_intent(reg, intent):
    check(set(intent) == {"absent_pids", "free_port", "verified_ns", "stage_digest"}, "cleanup intent schema")
    validate_cleanup(reg, dict(absent_pids=intent["absent_pids"], free_port=intent["free_port"],
                               verified_ns=intent["verified_ns"], removed_stage=intent["stage_digest"]))


def validate_result(reg, result):
    m = collector()
    plan, events, binding = reg["plan"], reg["events"], reg["registration_digest"]
    times, samples = result["barriers"], result["samples"]
    check(events[-1]["registered_ns"] < times["ready_ns"], "late client")
    metrics = m["measurement"](plan, events, binding, samples, result["hwm"], times)
    # Decision timing comes from the instrumented worker. RSS samples cover the
    # complete workload (ack to GameOver), as required by the V1 protocol.
    # Requiring a periodic sample inside the decision biases against fast calls.
    check(all(0 < b["end_ns"]-a["begin_ns"] <= m["GAP_NS"]
              for a, b in zip(samples, samples[1:])), "unbounded observation gap")
    check(all(row["rss_bytes"] > 0 for s in samples for row in s["processes"]), "missing RSS")
    terminal = result["terminal"]
    pids = [e["pid"] for e in events]
    check(set(terminal) == set(map(str, pids))
          and all(type(v) is int and v > 0 for v in terminal.values()), "terminal coverage")
    wrapper, native, worker, _ = (terminal[str(pid)] for pid in pids)
    cpu = {row["role"]: row["own_cpu_ns"] for row in samples[-1]["processes"]}
    # On Darwin the native wait4 total already includes the reaped worker.
    check(type(times["decision_cpu_ns"]) is int and 0 < times["decision_cpu_ns"] <= worker
          and times["decision_cpu_ns"] <= times["decision_end_ns"]-times["decision_start_ns"]+2000,
          "worker CPU chronology")
    check(worker + 2000 >= cpu["worker"] and native + 4000 >= cpu["native"] + worker
          and wrapper + 4000 >= native, "tree CPU reconciliation")
    clean = result["clean"]
    lifecycle = result["lifecycle"]
    check(set(lifecycle) == {"scope", "begin_ns", "armed_ns", "end_ns", "exited_pids"}
          and lifecycle["scope"] == "FIXED_POST_REGISTRATION"
          and lifecycle["exited_pids"] == sorted(pids)
          and all(type(lifecycle[k]) is int for k in ("begin_ns", "armed_ns", "end_ns"))
          and events[-1]["registered_ns"] < lifecycle["begin_ns"] <= lifecycle["armed_ns"]
          < times["ready_ns"] < times["gameover_ns"] < lifecycle["end_ns"] < clean["verified_ns"],
          "lifecycle evidence")
    validate_cleanup(reg, clean)
    check(result["hwm"]["end_ns"] < clean["verified_ns"], "cleanup chronology")
    observations = result["exit_observations"]
    check(set(observations) == set(terminal), "missing exit observation")
    for event in events:
        pid = str(event["pid"])
        row = observations[pid]
        check(set(row) == {"own_ns", "children_ns", "observed_ns"}
              and all(type(v) is int and v >= 0 for v in row.values())
              and row["own_ns"] > 0
              and result["hwm"]["end_ns"] < row["observed_ns"] < clean["verified_ns"],
              "invalid exit observation")
        children = [str(e["pid"]) for e in events if e["parent_pid"] == event["pid"]]
        # RUSAGE_CHILDREN independently accounts for the reaped direct child tree.
        # The fixed, single-threaded roles cannot consume more CPU after their
        # last self-observation than the elapsed monotonic time to cleanup.
        check(abs(row["children_ns"] - sum(terminal[c] for c in children)) <= 4000,
              "child CPU counter mismatch")
        observed_total = row["own_ns"] + row["children_ns"]
        check(observed_total - 4000 <= terminal[pid]
              <= observed_total + clean["verified_ns"]-row["observed_ns"] + 4000,
              "terminal CPU counter mismatch")
        if event["role"] in cpu:
            last = next(s for s in samples[-1]["processes"] if s["role"] == event["role"])
            check(last["own_cpu_ns"] - 4000 <= row["own_ns"]
                  <= last["own_cpu_ns"] + row["observed_ns"]-last["begin_ns"] + 4000,
                  "exit CPU exceeds elapsed observation window")
    inventory = reg["inventory"]
    observed = dict(acquisition_inventory=inventory, boot=plan["boot"], enumeration_complete=True,
                    attempt=plan["attempt"], registration_digest=binding, probed_pids=pids,
                    absent_pids=clean["absent_pids"], staging_matches=False, staging_absent=True,
                    ports={clean["free_port"]: True}, processes=[], registration_complete=True)
    recovery = m["recovery"](plan, events, binding, observed, m["digest"](inventory))
    check(recovery["status"] == "OFFLINE_CLEAN", "incomplete cleanup")
    gaps = [b["end_ns"] - a["end_ns"] for a, b in zip(samples, samples[1:])]
    return dict(metrics, requested_interval_ms=plan["interval_ms"], max_gap_ns=max(gaps),
                decision_cpu_ns=times["decision_cpu_ns"],
                decision_wall_ns=times["decision_end_ns"]-times["decision_start_ns"],
                decision_sample_count=sum(times["decision_start_ns"] <= s["begin_ns"]
                                          and s["end_ns"] <= times["decision_end_ns"] for s in samples),
                terminal_tree_ns=native, worker_ns=worker,
                lifetime_peak_bytes=result["hwm"]["hwm_bytes"], samples=len(samples),
                recovery=recovery["status"])


def run_tree(db, audit, token, acquire_stage, prepare_spawn, prepare_member, register_member, register, prepare_cleanup, interval_ms):
    intent = clock()
    observer = Observer()
    m = collector()
    _, python = observer.read(os.getpid())
    executable = dict(dict.fromkeys(ROLES, python), worker=os.fsencode(LUA))
    stage = staging.prepare(db, token)
    acquire_stage(stage)
    with ExitStack() as stack:
        listener = stack.enter_context(socket.socket())
        listener.bind(("127.0.0.1", 0))
        listener.listen(1)
        plan = dict(interval_ms=interval_ms, origin="OFFLINE_TEST_ONLY", clock=CLOCK, attempt=token, boot=observer.boot,
                    uid=os.getuid(), controller_pid=os.getpid(), intent_ns=intent, charged=True,
                    approved_n=None, approved_cap=None, ports=[listener.getsockname()[1]],
                    staging_token=token, executables=executables())
        prepare_spawn(plan)
        first_intent = member_intent(plan, [])
        prepare_member(first_intent)
        processes = {"wrapper": stack.enter_context(launch("wrapper", db, audit))}
        events = register_tree(observer, processes, plan, executable, stack, db, audit,
                               first_intent, prepare_member, register_member)
        inventory = dict(boot=plan["boot"], attempt=token, staging_token=token,
                         identities=[list(m["identity"](e)) for e in events], unresolved_intents=[])
        reg = dict(plan=plan, events=events, inventory=inventory, stage=stage,
                   registration_digest=m["digest"](dict(plan=plan, events=events)))
        register(reg)
        with closing(select.kqueue()) as queue:
            lifecycle = LifecycleGuard(queue, [e["pid"] for e in events])
            observer.sample(events, executable)  # recheck identities after arming
            lifecycle.poll()
            check(not lifecycle.exits, "premature exit")
            result = measure(observer, processes["wrapper"], events, executable, interval_ms)
            lifecycle.poll()
            check(not lifecycle.exits, "premature exit")
            result["terminal"], result["exit_observations"] = finish(processes, events)
            result["lifecycle"] = lifecycle.finish()
    result["clean"] = clean_inventory(db, reg, prepare_cleanup)
    return result
