"""D11 single-host QA authority. Only fixed synthetic probes are executable."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import secrets
import sqlite3
import stat
import sys
from contextlib import closing, contextmanager
from dataclasses import dataclass

import staging
from probe import run_probe, PROBE, executable_digest, timebase
from tree_probe import (validate_cleanup, validate_cleanup_intent, clean_inventory, run_tree,
                        validate_plan, validate_registration, validate_result,
                        validate_member_intent, validate_member)

SCHEMA = "CREATE TABLE events (seq INTEGER PRIMARY KEY, record TEXT NOT NULL)"
DOMAIN = "tqsvn/d11/v6/local-probe"
SLOTS = ("probe-1", "probe-2", "probe-3")
CAP = 2  # Synthetic units only. Native budget has no representation here.


class Denied(Exception):
    pass


def require(condition, reason):
    if not condition:
        raise Denied(reason)


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False)


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def policy(db, audit):
    return dict(domain=DOMAIN, db=str(db), audit=str(audit), uid=os.getuid(),
                slots=list(SLOTS), cap=CAP, probe=digest(PROBE), native=False,
                executable=executable_digest(), timebase=list(timebase()),
                sources={name: hashlib.sha256(Path(__file__).with_name(name).read_bytes()).hexdigest()
                         for name in ("authority.py", "probe.py", "tree_probe.py", "tree_child.py", "tree_worker.lua",
                                      "darwin.py", "high_water.c", "calibration.py", "staging.py")})


@dataclass(frozen=True)
class Grant:
    slot: str
    generation: int
    token: str


def validate_measurement(action, row, registered):
    require(type(row) is dict, "missing observation")
    fields = ({"pid", "start", "binary", "spawn", "ready", "observed"} if action == "REGISTER"
              else {"release", "begin", "end", "sampled", "reaped", "ticks",
                    "numerator", "denominator", "wait_ns"})
    require(row.keys() == fields and all(type(row[k]) is int and row[k] > 0
            for k in fields - {"binary"}), "invalid observation")
    if action == "REGISTER":
        require(row["binary"] == executable_digest()
                and row["spawn"] < row["ready"] < row["observed"], "registration")
    else:
        require((row["numerator"], row["denominator"]) == timebase(), "timebase")
        require(registered["observed"] < row["release"] < row["begin"] < row["end"]
                < row["sampled"] < row["reaped"], "clock order")
        # Single process only. wait4 includes start-up and exit. Never sum both.
        live = row["ticks"] * row["numerator"] // row["denominator"]
        require(live <= row["wait_ns"] + 2000 and 2 * live >= row["wait_ns"], "CPU cross-check")


class State:
    """Rebuild all decisions solely from valid ordered events."""
    def __init__(self, genesis):
        self.head = genesis
        self.reports = {}
        self.cleanup = None
        self.cleanup_intent = None
        self.used = {}
        self.registered = None
        self.stage = None
        self.spawn_plan = None
        self.member_pending = None
        self.members = []
        self.stage_cleanup_intent = False
        self.stage_cleaned = False
        self.pending = None
        self.phase = "IDLE"

    @property
    def available(self):
        return CAP - len(self.used)

    def cleanup_registration(self):
        if self.registered and "events" in self.registered:
            return self.registered
        if self.stage is not None and self.spawn_plan is not None and self.member_pending is None:
            # Only the cooperative fixed tree can certify that no next spawn was authorized.
            return dict(stage=self.stage, plan=self.spawn_plan, events=list(self.members))
        return None

    def apply(self, event):
        action = event.get("action")
        slot = event.get("slot")
        require(slot in SLOTS, "unknown slot")
        if action == "RESERVE":
            require(self.phase == "IDLE" and self.available > 0, "busy or exhausted")
            require(slot not in self.used, "slot spent")
            expected = dict(action=action, slot=slot, generation=len(self.used)+1)
        else:
            require(self.pending is not None, "no outstanding grant")
            expected = dict(action=action, **vars(self.pending))
            allowed = {"RESERVED": ("CONSUME", "TREE_INTENT", "FENCE"),
                       "BLOCKED": ("RECONCILE_INTENT", "RECONCILE", "STAGE_CLEAN_INTENT", "STAGE_CLEAN"),
                       "TREE_START": ("TREE_STAGE", "BLOCKED"),
                       "TREE_STAGED": ("TREE_SPAWN_INTENT", "BLOCKED"),
                       "TREE_SPAWNING": ("TREE_MEMBER_INTENT", "TREE_MEMBER_REGISTER", "TREE_REGISTER", "BLOCKED"),
                       "TREE_READY": ("TREE_CLEAN_INTENT", "BLOCKED"),
                       "TREE_CLEANING": ("TREE_CLEAN", "BLOCKED"),
                       "RUNNING": ("REGISTER", "BLOCKED"),
                       "REGISTERED": ("CLEAN", "BLOCKED")}
            require(action in allowed.get(self.phase, ()), "illegal phase")
            if action in ("REGISTER", "CLEAN"):
                expected["observation"] = event.get("observation")
                validate_measurement(action, expected["observation"], self.registered)
            if action in ("TREE_CLEAN_INTENT", "RECONCILE_INTENT"):
                reg = self.cleanup_registration() if action == "RECONCILE_INTENT" else self.registered
                require(self.cleanup_intent is None and reg and "events" in reg,
                        "no registered tree for cleanup intent")
                expected["evidence"] = event["evidence"]
                validate_cleanup_intent(reg, event["evidence"])
            if action == "RECONCILE":
                reg = self.cleanup_registration()
                require(self.cleanup is None and reg and "events" in reg,
                        "no registered tree to reconcile")
                expected["evidence"] = event["evidence"]
                validate_cleanup(reg, event["evidence"])
                require(self.cleanup_intent is not None
                        and event["evidence"]["verified_ns"] > self.cleanup_intent["verified_ns"],
                        "cleanup intent missing or out of order")
            if action == "TREE_STAGE":
                expected["stage"] = event["stage"]
                staging.validate_stage(event["stage"], self.pending.token)
            if action == "TREE_SPAWN_INTENT":
                plan = event["plan"]
                validate_plan(plan, self.pending.token)
                expected["plan"] = plan
            if action in ("STAGE_CLEAN_INTENT", "STAGE_CLEAN"):
                require(self.stage is not None and self.spawn_plan is None and self.registered is None
                        and not self.stage_cleaned, "uncertain acquisition")
                require(self.stage_cleanup_intent == (action == "STAGE_CLEAN"), "stage cleanup order")
                expected["stage_digest"] = digest(canonical(self.stage))
            if action == "TREE_MEMBER_INTENT":
                require(self.member_pending is None, "unresolved member intent")
                expected["intent"] = event["intent"]
                validate_member_intent(self.spawn_plan, self.members, event["intent"])
            if action == "TREE_MEMBER_REGISTER":
                require(self.member_pending is not None, "missing member intent")
                expected["member"] = event["member"]
                validate_member(self.spawn_plan, self.members, self.member_pending, event["member"])
            if action == "TREE_REGISTER":
                require(self.member_pending is None and event["registration"]["events"] == self.members,
                        "member acquisition binding")
                require(event["registration"]["stage"] == self.stage
                        and event["registration"]["plan"] == self.spawn_plan, "acquisition binding")
                expected["registration"] = event["registration"]
                validate_registration(event["registration"], self.pending.token)
            elif action == "TREE_CLEAN":
                expected["result"] = event["result"]
                require(self.cleanup_intent is not None
                        and event["result"]["clean"]["verified_ns"] > self.cleanup_intent["verified_ns"],
                        "cleanup intent missing or out of order")
                self.reports[slot] = validate_result(self.registered, event["result"])
        require(canonical(event) == canonical(expected), "stale or invalid event")
        self.head = digest(canonical([self.head, event]))
        if action == "RESERVE":
            self.pending = Grant(slot, event["generation"], self.head)
            self.used[slot] = self.pending
            self.phase = "RESERVED"
        elif action == "CONSUME":
            self.phase = "RUNNING"
        elif action == "TREE_INTENT":
            self.phase = "TREE_START"
        elif action == "TREE_STAGE":
            self.stage = event["stage"]
            self.phase = "TREE_STAGED"
        elif action == "TREE_SPAWN_INTENT":
            self.spawn_plan = event["plan"]
            self.phase = "TREE_SPAWNING"
        elif action == "STAGE_CLEAN_INTENT":
            self.stage_cleanup_intent = True
        elif action == "STAGE_CLEAN":
            self.stage_cleaned = True
        elif action == "TREE_MEMBER_INTENT":
            self.member_pending = event["intent"]
        elif action == "TREE_MEMBER_REGISTER":
            self.members.append(event["member"])
            self.member_pending = None
        elif action == "TREE_REGISTER":
            self.phase = "TREE_READY"
            self.registered = event["registration"]
        elif action in ("TREE_CLEAN_INTENT", "RECONCILE_INTENT"):
            self.cleanup_intent = event["evidence"]
            if action == "TREE_CLEAN_INTENT":
                self.phase = "TREE_CLEANING"
        elif action == "REGISTER":
            self.phase = "REGISTERED"
            self.registered = event["observation"]
        elif action == "RECONCILE":
            self.cleanup = event["evidence"]
        elif action == "BLOCKED":
            self.phase = "BLOCKED"
        else:
            self.phase = "IDLE"
            self.registered = None
            self.pending = None
            self.cleanup_intent = None
            self.stage = None
            self.spawn_plan = None
            self.member_pending = None
            self.members = []
            self.stage_cleanup_intent = False
            self.stage_cleaned = False


def private(path, directory=False):
    info = path.lstat()
    kind = stat.S_ISDIR if directory else stat.S_ISREG
    require(path.is_absolute() and path.resolve(strict=True) == path and kind(info.st_mode)
            and info.st_uid == os.getuid() and info.st_mode & 0o077 == 0
            and (directory or info.st_nlink == 1), "unsafe store")


def sync(fd):
    os.fsync(fd)
    if sys.platform == "darwin":
        fcntl.fcntl(fd, fcntl.F_FULLFSYNC)


@contextmanager
def connect(path):
    with closing(sqlite3.connect(path.as_uri()+"?mode=rw", uri=True, isolation_level=None)) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA synchronous=EXTRA")
        db.execute("PRAGMA fullfsync=ON")
        require(db.execute("PRAGMA journal_mode").fetchone() == ("delete",), "journal mode")
        yield db


def append(audit, record):
    data = (record + "\n").encode()
    require(audit.write(data) == len(data), "partial audit write")
    sync(audit.fileno())


@dataclass(frozen=True)
class Journal:
    db: Path
    audit: Path
    genesis: str

    @classmethod
    def provision(cls, db, audit):
        """Trusted setup only. Preserve partial creation for manual inspection."""
        require(db.parent != audit.parent, "separate audit directory required")
        for path in (db, audit):
            private(path.parent, directory=True)
            require(path.name not in ("", ".", ".."), "invalid path")
        record = canonical(dict(policy=cls._policy(db, audit), nonce=secrets.token_hex(32)))
        # Reserve the audit path first. Never replace an existing store.
        with os.fdopen(os.open(audit, os.O_CREAT | os.O_EXCL | os.O_RDWR, 0o600), "r+b", buffering=0) as log:
            fcntl.flock(log, fcntl.LOCK_EX)
            os.close(os.open(db, os.O_CREAT | os.O_EXCL | os.O_RDWR, 0o600))
            with connect(db) as conn, conn:
                conn.execute("BEGIN IMMEDIATE")
                conn.execute(SCHEMA)
                conn.execute("INSERT INTO events VALUES (0, ?)", (record,))
            append(log, record)
        for directory in (db.parent, audit.parent):
            fd = os.open(directory, os.O_RDONLY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
        return cls(db, audit, digest(record))

    @staticmethod
    def _policy(db, audit):
        return policy(db, audit)

    def _state(self):
        return State(self.genesis)

    def _recover(self, state, commit):
        if state.phase in ("RUNNING", "REGISTERED", "TREE_START", "TREE_STAGED", "TREE_SPAWNING", "TREE_READY", "TREE_CLEANING"):
            commit("BLOCKED", **vars(state.pending))

    @contextmanager
    def _session(self):
        # Lock spans verification, durable consumption, child exit and disposition.
        # Lock acquisition alone is never permission to reuse a running slot.
        for path in (self.db, self.audit):
            private(path.parent, directory=True)
            private(path)
        with open(self.audit, "a+b", buffering=0, opener=lambda p, flags:
                             os.open(p, (flags & ~os.O_CREAT) | os.O_NOFOLLOW)) as log:
            fcntl.flock(log, fcntl.LOCK_EX)
            log.seek(0)
            with connect(self.db) as conn:
                require(conn.execute("PRAGMA quick_check").fetchall() == [("ok",)], "integrity")
                require(conn.execute("SELECT sql FROM sqlite_master").fetchall() == [(SCHEMA,)], "schema")
                state = self._state()
                count = 0
                for seq, raw in conn.execute("SELECT seq,record FROM events ORDER BY seq"):
                    require(seq == count and log.readline() == (raw+"\n").encode(), "history mismatch")
                    obj = json.loads(raw)
                    require(isinstance(obj, dict) and canonical(obj) == raw, "invalid encoding")
                    if seq == 0:
                        require(digest(raw) == self.genesis and obj.get("policy") == self._policy(self.db, self.audit),
                                "unrecognized authority")
                    else:
                        state.apply(obj)
                    count += 1
                require(count > 0 and log.read(1) == b"", "missing or truncated history")

                def commit(action, **fields):
                    nonlocal count
                    event = dict(action=action, **fields)
                    state.apply(event)
                    record = canonical(event)
                    with conn:
                        conn.execute("BEGIN IMMEDIATE")
                        conn.execute("INSERT INTO events VALUES (?,?)", (count, record))
                    # A crash in this gap deliberately leaves a mismatch. No auto-repair.
                    append(log, record)
                    count += 1

                # No live broker can own this operation after we acquire the lock.
                # An orphan could still exist. Never signal it or hand off the scope.
                self._recover(state, commit)
                yield state, commit


class Authority(Journal):
    def status(self):
        with self._session() as (state, _):
            return state

    def reserve(self, slot):
        with self._session() as (state, commit):
            if state.phase == "RESERVED" and state.pending.slot == slot:
                return state.pending  # Recover a lost reservation acknowledgement.
            commit("RESERVE", slot=slot, generation=len(state.used)+1)
            return state.pending

    def fence(self, grant):
        with self._session() as (_, commit):
            commit("FENCE", **vars(grant))

    def launch(self, grant):
        with self._session() as (state, commit):
            commit("CONSUME", **vars(grant))

            def register(observation):
                commit("REGISTER", observation=observation, **vars(grant))

            try:
                result = run_probe(self.db, self.audit, grant.token, register)
                validate_measurement("CLEAN", result, state.registered)
            except BaseException:
                commit("BLOCKED", **vars(grant))
                raise
            commit("CLEAN", observation=result, **vars(grant))

    def launch_tree(self, grant, interval_ms=20):
        """Publish a charge, then the complete registration before releasing work."""
        require(type(interval_ms) is int and interval_ms in (10, 20), "invalid probe interval")
        with self._session() as (state, commit):
            commit("TREE_INTENT", **vars(grant))

            def acquire_stage(stage):
                commit("TREE_STAGE", stage=stage, **vars(grant))

            def prepare_spawn(plan):
                commit("TREE_SPAWN_INTENT", plan=plan, **vars(grant))

            def prepare_member(intent):
                commit("TREE_MEMBER_INTENT", intent=intent, **vars(grant))

            def register_member(member):
                commit("TREE_MEMBER_REGISTER", member=member, **vars(grant))

            def register(registration):
                commit("TREE_REGISTER", registration=registration, **vars(grant))

            def prepare_cleanup(evidence):
                commit("TREE_CLEAN_INTENT", evidence=evidence, **vars(grant))

            try:
                result = run_tree(self.db, self.audit, grant.token, acquire_stage, prepare_spawn,
                                  prepare_member, register_member, register, prepare_cleanup, interval_ms)
                validate_result(state.registered, result)
            except BaseException:
                commit("BLOCKED", **vars(grant))
                raise
            commit("TREE_CLEAN", result=result, **vars(grant))
            return state.reports[grant.slot]

    def reconcile_tree(self):
        """Reclaim only a verified, quiescent fixture. Never release a blocked grant."""
        with self._session() as (state, commit):
            require(state.phase == "BLOCKED", "cannot establish ownership")
            if state.stage is not None and state.spawn_plan is None and state.registered is None:
                token = state.pending.token
                fields = dict(stage_digest=digest(canonical(state.stage)), **vars(state.pending))
                if not state.stage_cleaned:
                    staging.verify_owned(self.db, token, state.stage, state.stage_cleanup_intent)
                    if not state.stage_cleanup_intent:
                        commit("STAGE_CLEAN_INTENT", **fields)
                    staging.remove_owned(self.db, token, state.stage, interrupted_cleanup=True)
                    commit("STAGE_CLEAN", **fields)
                require(not os.path.lexists(staging.stage_path(self.db, token)), "stage reappeared")
                return dict(stage_digest=fields["stage_digest"], scope="PRE_SPAWN_STAGE_ONLY")
            reg = state.cleanup_registration()
            require(reg is not None, "cannot establish ownership")
            if state.cleanup is None:
                def prepare_cleanup(evidence):
                    commit("RECONCILE_INTENT", evidence=evidence, **vars(state.pending))

                evidence = clean_inventory(self.db, reg, prepare_cleanup,
                                           interrupted_cleanup=state.cleanup_intent is not None)
                commit("RECONCILE", evidence=evidence, **vars(state.pending))
            return state.cleanup
