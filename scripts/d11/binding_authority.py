"""Durable ordered binding rehearsal. Only fixed, non-executable test data.

No method in this authority starts a game or issues a native grant.
"""
import hashlib
import os
from pathlib import Path
import secrets
import time

import attempt_binding as binding
from authority import Journal, canonical, digest, private, require, sync
import calibration
from darwin import boot_identity
from execution_inputs import fingerprint, manifest_digest, verify_stage

INPUT = b'D11 offline custody fixture\n'
EXPECTED = {'input': {'sha256': hashlib.sha256(INPUT).hexdigest(), 'executable': False}}
MANIFEST = manifest_digest(EXPECTED)


def write_new(path, data):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), 'wb') as stream:
        stream.write(data)
        stream.flush()
        sync(stream.fileno())


def sync_dir(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def clock_after(previous):
    now = time.clock_gettime_ns(time.CLOCK_MONOTONIC_RAW)
    require(now > previous, 'non-increasing binding clock')
    return now


class BindingState:
    def __init__(self):
        self.schedule = calibration.schedule()
        self.phase = 'IDLE'
        self.consumed = 0
        self.current = None
        self.records = []
        self.proofs = {}
        self.last_ns = 0

    def apply(self, event):
        action = event.get('action')
        if action == 'START':
            require(self.phase == 'IDLE' and self.consumed < len(self.schedule), 'binding stopped or exhausted')
            require(set(event) == {'action', 'index', 'token', 'start_ns'}
                    and type(event['index']) is int and event['index'] == self.consumed
                    and binding.sha(event['token']) and event['token'] not in self.proofs
                    and binding.valid_time(event['start_ns']) and event['start_ns'] > self.last_ns,
                    'invalid ordered charge')
            self.current = event
            self.consumed += 1
            self.phase = 'STAGING'
            return
        require(self.current is not None and self.phase in ('STAGING', 'BOUND'), 'no active binding')
        start = self.current
        common = dict(origin=binding.ORIGIN, index=start['index'], token=start['token'])
        if action == 'INTENT':
            require(self.phase == 'STAGING' and set(event) == {'action', 'record', 'proof'}, 'invalid stage event')
            row, proof = event['record'], event['proof']
            require(type(proof) is dict and set(proof) == {'manifest_sha256', 'count', 'identity'}
                    and proof['manifest_sha256'] == MANIFEST and proof['count'] == len(EXPECTED), 'invalid stage proof')
            expected = dict(common, event='intent', attempt=self.schedule[start['index']],
                            intent_ns=row.get('intent_ns'), stage_proof_sha256=manifest_digest(proof))
            require(canonical(row) == canonical(expected) and binding.valid_time(row['intent_ns'])
                    and row['intent_ns'] > start['start_ns']
                    and proof not in self.proofs.values(), 'invalid intent')
            self.proofs[start['token']] = proof
            self.records.append(row)
            self.phase = 'BOUND'
        elif action == 'TERMINAL':
            require(self.phase == 'BOUND' and set(event) == {'action', 'record'}, 'invalid terminal event')
            row = event['record']
            intent = self.records[-1]
            expected = dict(common, event='terminal', stage_proof_sha256=intent['stage_proof_sha256'],
                            launch_ns=row.get('launch_ns'), end_ns=row.get('end_ns'),
                            cleanup_ns=row.get('cleanup_ns'), exit=0, hashes=row.get('hashes'))
            times = [row.get(key) for key in ('launch_ns', 'end_ns', 'cleanup_ns')]
            require(canonical(row) == canonical(expected) and all(binding.valid_time(t) for t in times)
                    and intent['intent_ns'] < times[0] < times[1] < times[2]
                    and type(row['hashes']) is dict and set(row['hashes']) == set(binding.RAW)
                    and all(binding.sha(h) for h in row['hashes'].values()), 'invalid terminal binding')
            self.records.append(row)
            self.last_ns = row['cleanup_ns']
            self.current = None
            self.phase = 'IDLE'
        elif action == 'BLOCKED':
            require(event == dict(action='BLOCKED', index=start['index'], token=start['token']), 'invalid block')
            self.phase = 'BLOCKED'
        else:
            require(False, 'unknown binding action')


class BindingAuthority(Journal):
    @classmethod
    def provision(cls, db, audit):
        private(db.parent, directory=True)
        (db.parent/'binding-raw').mkdir(mode=0o700)
        sync_dir(db.parent)
        return super().provision(db, audit)

    @staticmethod
    def _policy(db, audit):
        return dict(domain='tqsvn/d11/v6/offline-binding', native=False,
                    db=str(db), audit=str(audit), uid=os.getuid(), boot=boot_identity(),
                    proposal=calibration.PROPOSAL, manifest=MANIFEST,
                    raw=str(db.parent/'binding-raw'), stage=str(db.parent/'binding-stage'),
                    sources={name: hashlib.sha256(Path(__file__).with_name(name).read_bytes()).hexdigest()
                             for name in ('binding_authority.py', 'authority.py', 'attempt_binding.py',
                                          'execution_inputs.py', 'calibration.py', 'darwin.py')})

    @property
    def raw(self):
        return self.db.parent/'binding-raw'

    @property
    def stage(self):
        return self.db.parent/'binding-stage'

    def _state(self):
        return BindingState()

    def _recover(self, state, commit):
        if state.phase in ('STAGING', 'BOUND'):
            commit('BLOCKED', index=state.current['index'], token=state.current['token'])
        if state.phase == 'IDLE':
            require(not os.path.lexists(self.stage), 'unbound stage')
            binding.replay(self.raw, state.records, state.proofs, MANIFEST)

    def status(self):
        with self._session() as (state, _):
            return dict(scope='OFFLINE_BINDING_TEST_ONLY', phase=state.phase,
                        synthetic_charges=state.consumed, terminal_records=len(state.records)//2,
                        native_attempts=0, native_admission='HOLD')

    def run_fixture(self):
        """Own the charge, stage, proof and raw bytes under one journal lock."""
        with self._session() as (state, commit):
            require(state.phase == 'IDLE' and state.consumed < len(state.schedule), 'binding stopped or exhausted')
            token = secrets.token_hex(32)
            index = state.consumed
            start = clock_after(state.last_ns)
            commit('START', index=index, token=token, start_ns=start)
            self.stage.mkdir(mode=0o700)
            sync_dir(self.stage.parent)
            write_new(self.stage/'input', INPUT)
            sync_dir(self.stage)
            proof = verify_stage(self.stage, EXPECTED)
            common = dict(origin=binding.ORIGIN, index=index, token=token,
                          stage_proof_sha256=manifest_digest(proof))
            attempt = state.schedule[index]
            intent = dict(common, event='intent', attempt=attempt, intent_ns=clock_after(start))
            commit('INTENT', record=intent, proof=proof)
            verify_stage(self.stage, EXPECTED, proof)
            launch = clock_after(intent['intent_ns'])
            hashes = {}
            for kind, (prefix, suffix) in binding.RAW.items():
                path = self.raw/(prefix+attempt['fixture']+'-'+attempt['attempt_id']+suffix)
                data = canonical(dict(origin=binding.ORIGIN, kind=kind, token=token)).encode()
                write_new(path, data)
                hashes[kind] = fingerprint(path, private=True)[0]['sha256']
            sync_dir(self.raw)
            end = clock_after(launch)
            verify_stage(self.stage, EXPECTED, proof)
            (self.stage/'input').unlink()
            self.stage.rmdir()
            sync_dir(self.stage.parent)
            terminal = dict(common, event='terminal', launch_ns=launch, end_ns=end,
                            cleanup_ns=clock_after(end), exit=0, hashes=hashes)
            report = binding.replay(self.raw, state.records+[terminal], state.proofs, MANIFEST)
            commit('TERMINAL', record=terminal)
            return report
