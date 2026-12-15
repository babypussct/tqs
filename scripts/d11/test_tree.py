"""D11 adversarial checks on real Darwin processes with an offline workload."""
import copy
import hashlib
import json
import os
import select
from contextlib import closing
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

import authority
from authority import Authority, Denied
import calibration
import tree_probe as tree


def interrupted(db, log, genesis, phase):
    store = Authority(Path(db), Path(log), genesis)
    if phase.startswith("member-"):
        _, kind, role = phase.split("-")
        action, field = ("TREE_MEMBER_INTENT", "intent") if kind == "intent" else ("TREE_MEMBER_REGISTER", "member")
        if kind == "spawned":
            original_apply = authority.State.apply

            def stop_before_member(state, row):
                if row["action"] == action and row[field]["role"] == role:
                    os._exit(78)
                original_apply(state, row)

            authority.State.apply = stop_before_member
        original = authority.append

        def stop_after_member(log, record):
            original(log, record)
            row = json.loads(record)
            if row["action"] == action and row[field]["role"] == role:
                os._exit(78)

        authority.append = stop_after_member
    elif phase in ("stage", "spawn_intent"):
        original = authority.append
        action = {"stage": "TREE_STAGE", "spawn_intent": "TREE_SPAWN_INTENT"}[phase]

        def stop_after_record(log, record):
            original(log, record)
            if json.loads(record)["action"] == action:
                os._exit(78)

        authority.append = stop_after_record
    elif phase == "unrecorded_stage":
        original = tree.staging.prepare

        def stop_after_prepare(*args):
            original(*args)
            os._exit(78)

        tree.staging.prepare = stop_after_prepare
    elif phase == "spawned":
        tree.register_tree = lambda *_: os._exit(78)
    elif phase == "active":

        def stop_after_ack(observer, server, events, executable, interval_ms):
            server.stdin.write(b"ready\n")
            tree.response(server)
            server.stdin.write(b"work\n")
            time.sleep(.03)
            os._exit(78)

        tree.measure = stop_after_ack
    elif phase == "registered":
        tree.measure = lambda *_: os._exit(78)
    elif phase == "post_exit":
        tree.clean_inventory = lambda *_: os._exit(78)
    elif phase == "post_delete":
        original = tree.clean_inventory

        def stop_after_delete(*args):
            original(*args)
            os._exit(78)

        tree.clean_inventory = stop_after_delete
    elif phase == "partial_delete":
        original = tree.staging.sync_dir

        def stop_after_unlink(path):
            if path.name.startswith("fixture-") and not list(path.iterdir()):
                os._exit(78)
            original(path)

        tree.staging.sync_dir = stop_after_unlink
    else:
        raise AssertionError("unknown crash")
    store.launch_tree(store.reserve("probe-1"))
    raise AssertionError("missing interruption")


class TreeTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        for name in ("ledger", "log"):
            (root/name).mkdir(mode=0o700)
        self.store = Authority.provision(root/"ledger"/"db", root/"log"/"audit")

    def history(self):
        return [json.loads(row) for row in self.store.audit.read_text().splitlines()[1:]]

    def test_fixed_schedule(self):
        report = calibration.preflight()
        self.assertEqual(report["conditional_local_ceiling"], 194)
        self.assertEqual(report["warmups"], 2)
        self.assertEqual(report["cohorts"], {"A": 96, "B": 96})
        self.assertIsNone(report["confirmatory_ceiling"])
        self.assertEqual(report["native_admission"], "HOLD")
        with patch.object(calibration, "PROPOSAL", "0"*64):
            with self.assertRaises(ValueError):
                calibration.preflight()

    def test_invalid_interval_does_not_consume(self):
        grant = self.store.reserve("probe-1")
        for duration in (True, 10.0, 30, 0):
            with self.assertRaises(Denied):
                self.store.launch_tree(grant, duration)
        self.assertEqual(self.store.status().phase, "RESERVED")

    def test_control_identity_rejects_current_byte_drift(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            control = root/"control"
            (control/"packages").mkdir(parents=True)
            package = control/"packages"/"rule.lua"
            binary = root/"binary"
            manifest = control/"flist.txt"
            original = b"return 1\r\n"
            package.write_bytes(original)
            binary.write_bytes(b"test executable bytes")
            sha = calibration.file_digest
            key = "packages/rule.lua"
            manifest.write_text(key+"="+hashlib.md5(b"return 1\n").hexdigest()+";")
            files = {key: sha(package)}
            identity = dict(package_files=files, manifest_entries=1,
                            tree_sha256=hashlib.sha256(f'{key}\0{files[key]}\n'.encode()).hexdigest(),
                            stored_manifest_md5=hashlib.md5(manifest.read_bytes()).hexdigest(),
                            binary_sha256=sha(binary))
            manifest_sha = sha(manifest)
            self.assertEqual(calibration.verify_control(control, binary, identity, manifest_sha)["package_count"], 1)
            for path in (package, binary, manifest):
                with self.subTest(path=path.name):
                    data = path.read_bytes()
                    path.write_bytes(data+b"tamper")
                    with self.assertRaises(ValueError):
                        calibration.verify_control(control, binary, identity, manifest_sha)
                    path.write_bytes(data)
            extra = control/"packages"/"extra.lua"
            extra.symlink_to(package)
            with self.assertRaises(ValueError):
                calibration.verify_control(control, binary, identity, manifest_sha)

    def test_tree_replay_and_mutations(self):
        s = self.store
        grant = s.reserve("probe-1")
        report = s.launch_tree(grant)
        self.assertEqual(s.status().reports, {"probe-1": report})
        self.assertEqual(report["recovery"], "OFFLINE_CLEAN")
        self.assertEqual(report["native_attempts"], 0)
        self.assertGreater(report["rss_delta_bytes"], 0)
        self.assertLess(report["decision_wall_ns"], 10_000_000)
        self.assertEqual(report["decision_sample_count"], 0)
        with self.assertRaises(Denied):
            s.launch(grant)
        rows = self.history()
        self.assertEqual([r["action"] for r in rows],
                         ["RESERVE", "TREE_INTENT", "TREE_STAGE", "TREE_SPAWN_INTENT",
                          *["TREE_MEMBER_INTENT", "TREE_MEMBER_REGISTER"]*4,
                          "TREE_REGISTER", "TREE_CLEAN_INTENT", "TREE_CLEAN"])
        members = rows[4:12]
        for index in range(0, len(members), 2):
            intent, member = members[index:index+2]
            self.assertEqual(intent["intent"]["role"], member["member"]["role"])
            for field, value in (("parent_pid", 1), ("role", "descendant"), ("intent_ns", 1)):
                state = authority.State(s.genesis)
                for row in rows[:4+index]:
                    state.apply(row)
                invalid = copy.deepcopy(intent)
                invalid["intent"][field] = value
                with self.assertRaises(ValueError):
                    state.apply(invalid)
            state = authority.State(s.genesis)
            for row in rows[:5+index]:
                state.apply(row)
            invalid = copy.deepcopy(member)
            invalid["member"]["registered_ns"] = intent["intent"]["intent_ns"]
            with self.assertRaises(ValueError):
                state.apply(invalid)
        by_action = {row["action"]: row for row in rows}
        reg = by_action["TREE_REGISTER"]["registration"]
        result = by_action["TREE_CLEAN"]["result"]
        self.assertEqual(reg["stage"], by_action["TREE_STAGE"]["stage"])
        self.assertEqual(reg["plan"], by_action["TREE_SPAWN_INTENT"]["plan"])
        for key in ("stage", "plan"):
            with self.subTest(key=key):
                state = authority.State(s.genesis)
                for row in rows[:12]:
                    state.apply(row)
                invalid = copy.deepcopy(by_action["TREE_REGISTER"])
                invalid["registration"][key] = {}
                with self.assertRaises(Denied):
                    state.apply(invalid)
        worker = str(reg["events"][2]["pid"])
        native = str(reg["events"][1]["pid"])
        wrapper = str(reg["events"][0]["pid"])
        self.assertEqual(report["terminal_tree_ns"], result["terminal"][native])
        self.assertEqual(report["worker_ns"], result["terminal"][worker])
        self.assertGreater(report["terminal_tree_ns"], report["worker_ns"])
        trials = {
            "missing lifecycle exit": lambda x: x["lifecycle"]["exited_pids"].pop(),
            "late lifecycle arm": lambda x: x["lifecycle"].update(armed_ns=x["barriers"]["ready_ns"]),
            "claimed native lifecycle": lambda x: x["lifecycle"].update(scope="NATIVE_COMPLETE"),
            "missing member": lambda x: x["samples"][0]["processes"].pop(),
            "identity drift": lambda x: x["samples"][1]["processes"][1].update(start_ticks=1),
            "worker restart": lambda x: x["barriers"].update(worker_pid=True),
            "early reaping": lambda x: x["samples"][1]["processes"][0].update(reaped_cpu_ns=100),
            "sampling gap": lambda x: x["samples"].__delitem__(slice(1, 4)),
            "counter reset": lambda x: x["samples"][1]["processes"][1].update(own_cpu_ns=0),
            "late hwm": lambda x: x["hwm"].update(end_ns=x["barriers"]["gameover_ns"]+30000001),
            "missing cutoff": lambda x: x["samples"].pop(),
            "no peak": lambda x: x["hwm"].update(hwm_bytes=1),
            "wrong decision": lambda x: x["barriers"].update(
                decision_end_ns=x["barriers"]["decision_start_ns"]),
            "decision clock": lambda x: x["barriers"].update(decision_cpu_ns=1_000_000_000),
            "wrong database": lambda x: x["clean"].update(removed_stage="0"*64),
            "lost exit": lambda x: x["terminal"].pop(worker),
            "double count": lambda x: x["terminal"].update(
                {native: x["terminal"][native]+x["terminal"][worker]}),
            "correlated native wrapper inflation": lambda x: x["terminal"].update(
                {p: x["terminal"][p]+100_000_000 for p in (native, wrapper)}),
            "forged child accounting": lambda x: x["exit_observations"][native].update(children_ns=0),
            "missing exit observation": lambda x: x["exit_observations"].pop(native),
            "foreign port": lambda x: x["clean"].update(free_port=1),
            "missing absence": lambda x: x["clean"]["absent_pids"].pop(),
        }
        for name, change in trials.items():
            with self.subTest(name):
                bad = copy.deepcopy(result)
                change(bad)
                with self.assertRaises(ValueError):
                    tree.validate_result(reg, bad)
        truncated = copy.deepcopy(reg)
        truncated["inventory"]["identities"].pop()
        with self.assertRaises(ValueError):
            tree.validate_registration(truncated, grant.token)

    def test_lifecycle_detects_reaped_child_between_samples(self):
        # The extra child is gone before the controller reads the queue.
        # Polling the parent tree at this point would see an empty child list.
        script = ("import os, sys\n"
                  "print('ready', flush=True)\n"
                  "sys.stdin.readline()\n"
                  "pid = os.fork()\n"
                  "if pid == 0: os._exit(0)\n"
                  "os.waitpid(pid, 0)\n"
                  "print('reaped', flush=True)\n"
                  "sys.stdin.readline()\n")
        with subprocess.Popen([sys.executable, "-I", "-B", "-c", script],
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as proc:
            try:
                self.assertEqual(proc.stdout.readline(), "ready\n")
                with closing(select.kqueue()) as queue:
                    guard = tree.LifecycleGuard(queue, [proc.pid])
                    proc.stdin.write("fork\n")
                    proc.stdin.flush()
                    self.assertEqual(proc.stdout.readline(), "reaped\n")
                    self.assertEqual(tree.Observer().children(proc.pid), set())
                    with self.assertRaisesRegex(ValueError, "unexpected post-registration fork"):
                        guard.poll(1)
            finally:
                proc.stdin.close()

    def test_unrecognized_child_blocks(self):
        s = self.store
        with patch.object(tree.Observer, "children", return_value={-1}):
            with self.assertRaisesRegex(ValueError, "unregistered child"):
                s.launch_tree(s.reserve("probe-1"))
        self.assertEqual(s.status().phase, "BLOCKED")
        s.reconcile_tree()

    def crash(self, phase):
        s = self.store
        run = subprocess.run([sys.executable, "-B", __file__, s.db, s.audit, s.genesis, phase], timeout=15)
        self.assertEqual(run.returncode, 78)
        reg = next(row["registration"] for row in self.history() if row["action"] == "TREE_REGISTER")
        self.assertEqual(s.status().phase, "BLOCKED")
        self.assertEqual(s.status().available, 1)
        with self.assertRaises(Denied):
            s.reserve("probe-2")
        deadline = time.monotonic()+5
        while time.monotonic() < deadline and any(not tree.absent(e["pid"]) for e in reg["events"]):
            time.sleep(.02)
        self.assertEqual(s.reconcile_tree(), s.reconcile_tree())
        self.assertFalse(tree.staging.stage_path(s.db, reg["plan"]["attempt"]).exists())
        self.assertEqual(s.status().phase, "BLOCKED")
        self.assertEqual(s.status().reports, {})

    def test_foreign_stage_preserved(self):
        s = self.store
        grant = s.reserve("probe-1")
        with patch.object(tree, "measure", side_effect=TimeoutError):
            with self.assertRaises(TimeoutError):
                s.launch_tree(grant)
        root = tree.staging.stage_path(s.db, grant.token)
        extra = root/"foreign"
        extra.write_bytes(b"preserve")
        with self.assertRaises(ValueError):
            s.reconcile_tree()
        self.assertEqual(extra.read_bytes(), b"preserve")
        self.assertTrue((root/"fixture.sqlite").exists())
        extra.unlink()
        (root/"fixture.sqlite").write_bytes(b"replacement")
        with self.assertRaises(ValueError):
            s.reconcile_tree()
        self.assertEqual((root/"fixture.sqlite").read_bytes(), b"replacement")
        self.assertEqual(s.status().phase, "BLOCKED")

    def acquisition_crash(self, phase):
        s = self.store
        run = subprocess.run([sys.executable, "-B", __file__, s.db, s.audit, s.genesis, phase], timeout=15)
        self.assertEqual(run.returncode, 78)
        state = s.status()
        self.assertEqual(state.phase, "BLOCKED")
        self.assertEqual(state.available, 1)
        self.assertIsNone(state.registered)
        self.assertFalse(state.reports)
        with self.assertRaises(Denied):
            s.reserve("probe-2")
        return tree.staging.stage_path(s.db, state.pending.token)

    def test_crash_before_stage_registration(self):
        root = self.acquisition_crash("unrecorded_stage")
        with self.assertRaises(Denied):
            self.store.reconcile_tree()
        self.assertTrue(root.exists())

    def test_crash_after_stage_registration(self):
        root = self.acquisition_crash("stage")
        result = self.store.reconcile_tree()
        self.assertEqual(result["scope"], "PRE_SPAWN_STAGE_ONLY")
        self.assertEqual(result, self.store.reconcile_tree())
        self.assertFalse(root.exists())
        self.assertEqual(self.store.status().phase, "BLOCKED")
        self.assertEqual([r["action"] for r in self.history()][-2:], ["STAGE_CLEAN_INTENT", "STAGE_CLEAN"])

    def test_pre_spawn_foreign_stage_preserved(self):
        root = self.acquisition_crash("stage")
        path = root/"fixture.sqlite"
        path.write_bytes(b"replacement")
        with self.assertRaises(ValueError):
            self.store.reconcile_tree()
        self.assertEqual(path.read_bytes(), b"replacement")
        self.assertFalse(self.store.status().stage_cleanup_intent)

    def test_crash_after_spawn_plan_before_member_intent(self):
        root = self.acquisition_crash("spawn_intent")
        result = self.store.reconcile_tree()
        self.assertEqual(result["absent_pids"], [])
        self.assertEqual(result, self.store.reconcile_tree())
        self.assertFalse(root.exists())

    def test_member_prefix_recovery_and_pending_intents(self):
        for kind in ("intent", "spawned", "register"):
            for index, role in enumerate(tree.ROLES):
                with self.subTest(kind=kind, role=role):
                    self.setUp()
                    root = self.acquisition_crash(f"member-{kind}-{role}")
                    state = self.store.status()
                    count = index + (kind == "register")
                    self.assertEqual([e["role"] for e in state.members], list(tree.ROLES[:count]))
                    pids = [e["pid"] for e in state.members]
                    deadline = time.monotonic()+5
                    while time.monotonic() < deadline and any(not tree.absent(pid) for pid in pids):
                        time.sleep(.02)
                    if kind != "register":
                        self.assertEqual(state.member_pending["role"], role)
                        with self.assertRaises(Denied):
                            self.store.reconcile_tree()
                        self.assertTrue(root.exists())
                    else:
                        self.assertIsNone(state.member_pending)
                        with patch.object(tree, "boot_identity", return_value="foreign"):
                            with self.assertRaisesRegex(ValueError, "changed boot identity"):
                                self.store.reconcile_tree()
                        with patch.object(tree, "absent", return_value=False):
                            with self.assertRaisesRegex(ValueError, "live or reused PID"):
                                self.store.reconcile_tree()
                        self.assertTrue(root.exists())
                        self.assertEqual(self.store.reconcile_tree()["absent_pids"], pids)
                        self.assertFalse(root.exists())
                        self.assertEqual(self.store.status().phase, "BLOCKED")
                        self.assertEqual(self.store.status().reports, {})

    def test_crash_after_spawn_before_registration(self):
        root = self.acquisition_crash("spawned")
        with self.assertRaises(Denied):
            self.store.reconcile_tree()
        self.assertTrue(root.exists())

    def test_crash_after_registration(self):
        self.crash("registered")

    def test_crash_during_work(self):
        self.crash("active")

    def test_crash_before_completion(self):
        self.crash("post_exit")

    def test_crash_after_stage_removal(self):
        self.crash("post_delete")

    def test_crash_after_fixture_unlink(self):
        self.crash("partial_delete")


if __name__ == "__main__":
    interrupted(*sys.argv[1:])
