"""Run with python3 -B -m unittest discover -s scripts/d11 -v on macOS."""
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from dataclasses import replace
from unittest.mock import patch

import authority as a


def helper(operation, store, arg):
    # Independently opened process, including abrupt exits without Python cleanup.
    if operation == "reserve":
        store.reserve(arg)
        return
    if operation == "launch":
        store.launch(a.Grant(**json.loads(arg)))
        return
    if operation == "interrupt":
        if arg == "effect/after":
            run = a.run_probe

            def stop_after_effect(*args):
                run(*args)
                os._exit(75)

            a.run_probe = stop_after_effect

        real_append = a.append

        def interrupt(log, record):
            action, where = arg.split("/")
            if json.loads(record)["action"] == action:
                if where == "after":
                    real_append(log, record)
                os._exit(75)
            real_append(log, record)

        a.append = interrupt
        store.launch(store.reserve("probe-1"))
        raise AssertionError("interrupt missed")
    raise AssertionError("unknown operation")


class AuthorityTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.store = self.provision("first")

    def provision(self, name):
        db, audit = self.root/(name+"-db"), self.root/(name+"-audit")
        for path in (db, audit):
            path.mkdir(mode=0o700)
        return a.Authority.provision(db/"state.sqlite", audit/"events.log")

    def spawn(self, op, arg):
        p = subprocess.Popen([sys.executable, "-B", __file__, op, self.store.db,
                              self.store.audit, self.store.genesis, arg], close_fds=True)
        self.addCleanup(p.wait, timeout=10)
        return p

    def crash(self, stage):
        self.assertEqual(self.spawn("interrupt", stage).wait(timeout=10), 75)

    def deny(self, fn, *args):
        before = self.store.audit.read_bytes()
        with self.assertRaises(a.Denied):
            fn(*args)
        self.assertEqual(self.store.audit.read_bytes(), before)

    def test_no_double_provision(self):
        with self.assertRaises(FileExistsError):
            a.Authority.provision(self.store.db, self.store.audit)
        self.assertEqual(self.store.status().available, 2)

    def test_genesis_pin(self):
        self.deny(replace(self.store, genesis="0"*64).reserve, "probe-1")

    def test_renamed_or_native_request(self):
        for slot in ("PROBE-1", "probe-1 ", "../probe-1", "native", True, 1, None):
            self.deny(self.store.reserve, slot)

    def test_policy_drift(self):
        with patch.object(a, "CAP", 194):
            self.deny(self.store.reserve, "probe-1")

    def test_missing_authority_is_never_recreated(self):
        self.store.db.unlink()
        with self.assertRaises(FileNotFoundError):
            self.store.reserve("probe-1")
        self.assertFalse(self.store.db.exists())

    def test_missing_audit_is_never_recreated(self):
        self.store.audit.unlink()
        with self.assertRaises(FileNotFoundError):
            self.store.status()
        self.assertFalse(self.store.audit.exists())

    def test_unsafe_permissions(self):
        self.store.db.chmod(0o644)
        self.deny(self.store.status)

    def test_symlink(self):
        path = self.store.db
        target = path.rename(path.with_suffix(".other"))
        path.symlink_to(target)
        self.deny(self.store.status)

    def test_hardlink(self):
        os.link(self.store.audit, self.root/"alias")
        self.deny(self.store.status)

    def test_reject_schema_drift(self):
        with sqlite3.connect(self.store.db) as db:
            db.execute("CREATE TABLE alternate(value)")
        self.deny(self.store.status)

    def test_db_rollback(self):
        original = self.store.db.read_bytes()
        self.store.reserve("probe-1")
        self.store.db.write_bytes(original)
        self.deny(self.store.reserve, "probe-1")

    def test_audit_rollback(self):
        original = self.store.audit.read_bytes()
        self.store.reserve("probe-1")
        self.store.audit.write_bytes(original)
        self.deny(self.store.reserve, "probe-1")

    def test_partial_tail(self):
        with self.store.audit.open("ab") as log:
            log.write(b'{"action":')
        self.deny(self.store.status)

    def test_invalid_event_in_both_copies(self):
        record = a.canonical(dict(action="RESERVE", generation=True, slot="probe-1"))
        with sqlite3.connect(self.store.db) as db:
            db.execute("INSERT INTO events VALUES(1,?)", (record,))
        with self.store.audit.open("ab") as log:
            log.write((record+"\n").encode())
        self.deny(self.store.status)

    def test_lost_ack(self):
        self.crash("RESERVE/after")
        before = self.store.audit.read_bytes()
        self.assertEqual(self.store.reserve("probe-1"), self.store.status().pending)
        self.assertEqual(self.store.audit.read_bytes(), before)
        self.assertEqual(self.store.status().available, 1)

    def test_stale_grant_after_fence(self):
        first = self.store.reserve("probe-1")
        self.deny(self.store.reserve, "probe-2")
        self.store.fence(first)
        self.deny(self.store.reserve, "probe-1")
        second = self.store.reserve("probe-2")
        self.deny(self.store.launch, first)
        self.deny(self.store.fence, first)
        self.store.fence(second)
        self.assertEqual(self.store.status().available, 0)
        self.deny(self.store.reserve, "probe-3")

    def test_substitution(self):
        grant = self.store.reserve("probe-1")
        for bad in [replace(grant, generation=True), replace(grant, generation=1.0),
                    replace(grant, slot="probe-2"), replace(grant, token="forged"),
                    self.provision("alternate").reserve("probe-1")]:
            self.deny(self.store.launch, bad)
        self.assertEqual(self.store.status().phase, "RESERVED")

    def test_last_unit_race(self):
        self.store.fence(self.store.reserve("probe-1"))
        processes = [self.spawn("reserve", slot) for slot in ("probe-2", "probe-3")]
        self.assertEqual(sorted(p.wait(timeout=10) for p in processes), [0, 73])
        self.assertEqual(self.store.status().available, 0)

    def test_only_one_process_can_consume(self):
        grant = self.store.reserve("probe-1")
        processes = [self.spawn("launch", json.dumps(vars(grant))) for _ in range(4)]
        self.assertEqual(sorted(p.wait(timeout=10) for p in processes), [0, 73, 73, 73])
        self.assertEqual(self.store.status().phase, "IDLE")
        events = [json.loads(line)["action"] for line in self.store.audit.read_text().splitlines()[1:]]
        self.assertEqual(events, ["RESERVE", "CONSUME", "REGISTER", "CLEAN"])

    def test_sandbox_probe_and_replay(self):
        grant = self.store.reserve("probe-1")
        self.store.launch(grant)
        self.deny(self.store.launch, grant)
        self.deny(self.store.reserve, grant.slot)
        self.assertEqual(self.store.status().available, 1)
        self.store.launch(self.store.reserve("probe-2"))
        self.deny(self.store.reserve, "probe-3")

    def test_abrupt_reserve_before_audit(self):
        self.crash("RESERVE/before")
        self.deny(self.store.reserve, "probe-1")

    def test_abrupt_consumption_before_audit(self):
        self.crash("CONSUME/before")
        self.deny(self.store.status)

    def test_abrupt_consumption_before_effect(self):
        self.crash("CONSUME/after")
        self.check_blocked()

    def test_registration_before_audit(self):
        self.crash("REGISTER/before")
        self.deny(self.store.status)

    def test_registration_before_release(self):
        self.crash("REGISTER/after")
        self.check_blocked()

    def test_after_effect_before_clean(self):
        self.crash("effect/after")
        self.check_blocked()

    def test_clock_and_cpu_rejection(self):
        self.store.launch(self.store.reserve("probe-1"))
        events = [json.loads(line) for line in self.store.audit.read_text().splitlines()]
        identification, measurement = [e["observation"] for e in events[-2:]]
        for bad in (dict(binary="0"*64), dict(pid=True), dict(start=0), dict(extra=1),
                    dict(spawn=identification["ready"])):
            with self.assertRaises(a.Denied):
                a.validate_measurement("REGISTER", identification | bad, None)
        for bad in (dict(release=identification["observed"]), dict(begin=measurement["end"]),
                    dict(end=measurement["sampled"]), dict(reaped=measurement["sampled"]),
                    dict(numerator=measurement["numerator"]+1), dict(denominator=0),
                    dict(ticks=1), dict(wait_ns=1), dict(extra=1)):
            with self.assertRaises(a.Denied):
                a.validate_measurement("CLEAN", measurement | bad, identification)

    def test_invalid_measurement_blocks_launch(self):
        run = a.run_probe

        def invalid(*args):
            return run(*args) | {"ticks": 0}

        with patch.object(a, "run_probe", invalid):
            with self.assertRaises(a.Denied):
                self.store.launch(self.store.reserve("probe-1"))
        self.check_blocked()

    def test_abrupt_completion_before_audit(self):
        self.crash("CLEAN/before")
        self.deny(self.store.reserve, "probe-2")

    def test_abrupt_completion_after_audit(self):
        self.crash("CLEAN/after")
        self.assertEqual(self.store.status().phase, "IDLE")
        self.deny(self.store.reserve, "probe-1")
        self.assertEqual(self.store.status().available, 1)

    def check_blocked(self):
        state = self.store.status()
        self.assertEqual((state.phase, state.available), ("BLOCKED", 1))
        self.deny(self.store.reserve, "probe-2")
        self.deny(self.store.launch, state.pending)
        self.deny(self.store.fence, state.pending)
        self.assertEqual(self.store.status().head, state.head)

    def test_probe_failure(self):
        with patch.object(a, "run_probe", side_effect=OSError):
            with self.assertRaises(OSError):
                self.store.launch(self.store.reserve("probe-1"))
        self.check_blocked()


if __name__ == "__main__":
    if len(sys.argv) == 6 and sys.argv[1] in ("reserve", "launch", "interrupt"):
        _, op, db, log, pin, arg = sys.argv
        try:
            helper(op, a.Authority(Path(db), Path(log), pin), arg)
        except a.Denied:
            sys.exit(73)
    else:
        unittest.main()
