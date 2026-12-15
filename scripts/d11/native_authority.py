"""One pinned D11 natural calibration ledger. Incomplete charges never roll back."""
import hashlib
import json
import math
import os
from pathlib import Path
import platform
import host_screen
import secrets
import shutil
import subprocess

from authority import Journal, canonical, digest, private, require
from binding_authority import write_new, sync_dir
import calibration
from darwin import boot_identity
from execution_inputs import source_inventory, fingerprint, manifest_digest
import native_backup
import native_boot
import native_game
from native_workload import validate_key
import native_measurement
import native_room
from probe import clock
from tree_probe import LUA_SHA

BASE = calibration.EVIDENCE/'native-calibration-194'
REVIEW = calibration.EVIDENCE/'calibration-review-194.json'
STAGE_SHA = '5a7700e57a9381d566c0214575401355ca609e714bee78053b9fdd48f0fc2e64'
FLIST_SHA = 'a30b1df7db2a81d656cb44ca23c12df4a4141952f7c6cb808b68627033bbddef'
EXECUTABLES = dict(native='6432e4d7a05067ecf885c3d58c63f4f8bc8916c8ef92126a54b05ecd65b5cb0e',
                   worker=LUA_SHA, client=native_room.NODE_SHA)


def host():
    def pm(command):
        return subprocess.check_output(['/usr/bin/pmset','-g',command],text=True,timeout=5)
    thermal = pm('therm')
    return dict(load=os.getloadavg()[0], ac='AC Power' in pm('batt').splitlines()[0],
                cool='No thermal warning level has been recorded' in thermal and
                     'No performance warning level has been recorded' in thermal,
                free=shutil.disk_usage(calibration.EVIDENCE).free,
                machine=[platform.machine(),platform.release(),platform.mac_ver()[0]])


def stable(states):
    return bool(states) and all(s['ac'] is True and s['cool'] is True and s['free'] > 2*1024**3
        and s['machine'] == states[0]['machine'] and s['machine'][0]=='arm64'
        and type(s['load']) in (float,int) and math.isfinite(s['load']) and s['load']>=0
        for s in states) and max(s['load'] for s in states)-min(s['load'] for s in states)<=2


def is_sha(value):
    return type(value) is str and len(value)==64 and set(value)<=set('0123456789abcdef')


class State:
    def __init__(self):
        self.schedule = calibration.schedule()
        self.rows = []
        self.tokens = set()
        self.hashes = set()
        self.stages = set()
        self.hosts = []
        self.last = 0
        self.phase = 'IDLE'

    def apply(self, e):
        require(type(e['ns']) is int and e['ns'] > self.last, 'clock regression')
        self.last = e['ns']
        action = e['action']
        token = e['token']
        require(self.phase not in ('BLOCKED','DONE'), 'terminal ledger')
        if action == 'START':
            i = len(self.tokens)
            require(self.phase == 'IDLE' and i < calibration.LIMIT and is_sha(token) and token not in self.tokens
                    and type(e['index']) is int and e['index'] == i
                    and canonical(e['attempt']) == canonical(self.schedule[i]), 'invalid charge')
            self.hosts.append(e['before'])
            require(stable(self.hosts), 'host not ready')
            self.tokens.add(token)
            self.current = dict(e)
            self.phase = 'START'
            return
        require(self.phase != 'IDLE' and token == self.current['token'], 'unexpected token')
        if action == 'BLOCKED':
            self.phase = 'BLOCKED'
            return
        if action == 'PREPARED':
            require(self.phase == 'START' and e['manifest'] == STAGE_SHA and is_sha(e['proof'])
                    and e['proof'] not in self.stages, 'invalid staged proof')
            self.stages.add(e['proof'])
            self.current.update(proof=e['proof'], prepared_ns=e['ns'])
        elif action == 'REGISTERED':
            require(self.phase == 'PREPARED' and is_sha(e['registry']), 'unbound registration')
            self.current.update(registry=e['registry'], registered_ns=e['ns'])
        elif action == 'RESULT':
            require(self.phase == 'REGISTERED' and is_sha(e['sha']) and e['sha'] not in self.hashes,
                    'unexpected result')
            self.hashes.add(e['sha'])
            self.current.update(sha=e['sha'], result_ns=e['ns'])
        elif action == 'CLEAN':
            require(self.phase == 'RESULT' and len(e['hosts']) >= 3, 'incomplete attempt')
            self.hosts.extend(e['hosts'])
            require(stable(self.hosts), 'host drift')
            self.current.update(clean_ns=e['ns'])
            self.rows.append(self.current)
            self.phase = 'DONE' if len(self.rows)==calibration.LIMIT else 'IDLE'
            return
        else:
            require(False, 'unknown transition')
        self.phase = action


def verify_record(data, row):
    raw = data['raw']
    reg = raw['registry']
    events = reg['events']
    require(data['token'] == row['token'] and data['proof'] == row['proof']
            and data['registry_digest'] == row['registry'] and data['gameover'] is True
            and data['client'] == native_game.PROGRAM_SHA and data['manifest']['sha256'] == FLIST_SHA
            and canonical(data['attempt']) == canonical(row['attempt']), 'result binding')
    require(row['prepared_ns'] < events[0]['registered_ns'] < events[-1]['registered_ns']
            < row['registered_ns'] < raw['ready_ns'] and raw['hwm']['end_ns'] < row['result_ns'],
            'measurement outside charge')
    measured = native_measurement.verify(raw, row['registry'], row['token'], native_measurement.GAME, EXECUTABLES)
    terminal = data['terminal']
    cpu = terminal['tree_user_us'] + terminal['tree_system_us']
    require(terminal['native_pid']==events[0]['pid'] and terminal['tree_cpu_seconds']==cpu/1e6
            and abs(terminal['legacy_cpu_seconds']-cpu/1e6)<.03 and terminal['native_peak_rss_bytes']>0
            and (cpu+4)*1000 >= sum(r['own_cpu_ns'] for r in raw['samples'][-1]['processes']),
            'terminal counters')
    require(data['metrics'] == native_game.vector(raw, measured, terminal), 'derived vector drift')
    work = data['workload']
    require(canonical(work)==canonical(validate_key(work['key'])), 'workload mismatch')
    return work['matches_workload'] and not row['attempt']['warmup']


def sources():
    return {p.name:calibration.file_digest(p) for p in sorted(Path(__file__).parent.iterdir())
            if p.suffix in ('.py','.lua','.c','.json') and not p.name.startswith('test_')}


class NativeAuthority(Journal):
    @staticmethod
    def _policy(db, audit):
        base = db.parent.parent
        bindings = {name:calibration.file_digest(base/name) for name in ('screen','samples','plan','review')}
        return dict(bindings=bindings, domain='tqsvn/d11/natural-only/194', proposal=calibration.PROPOSAL, boot=boot_identity(),
                    uid=os.getuid(), db=str(db), audit=str(audit), sources=sources(), stage=STAGE_SHA,
                    client=native_game.PROGRAM_SHA, executables=EXECUTABLES, limit=calibration.LIMIT)

    def _state(self):
        return State()

    @property
    def base(self):
        return self.db.parent.parent

    def _recover(self, state, commit):
        if state.phase not in ('IDLE','DONE','BLOCKED'):
            commit('BLOCKED', token=state.current['token'], ns=clock())
        if state.phase != 'BLOCKED':
            require(not os.path.lexists(self.base/'active'), 'unresolved stage')
            expected = {row['token']+'.json' for row in state.rows}
            private(self.base/'raw', directory=True)
            require({p.name for p in (self.base/'raw').iterdir()} == expected, 'unexpected evidence inventory')
            for row in state.rows:
                path = self.base/'raw'/(row['token']+'.json')
                private(path)
                calibration.pinned(path, row['sha'])

    def report(self):
        with self._session() as (state, _):
            eligible = dict(A=0,B=0)
            for row in state.rows:
                path = self.base/'raw'/(row['token']+'.json')
                data = json.loads(calibration.pinned(path,row['sha']))
                if verify_record(data,row):
                    eligible[row['attempt']['replicate']]+=1
            return dict(phase=state.phase, charged=len(state.tokens), completed=len(state.rows), eligible=eligible,
                        remaining=calibration.LIMIT-len(state.tokens), proposal=calibration.PROPOSAL)

    def step(self):
        require(self.base == BASE, 'only the designated ledger may run')
        admission(self)
        with self._session() as (state, commit):
            require(state.phase == 'IDLE', 'not idle')
            before = host()
            require(stable(state.hosts+[before]), 'host preflight')
            native_boot.free_ports()
            inputs, expected, _ = source_inventory()
            i = len(state.tokens)
            token = secrets.token_hex(32)
            item = state.schedule[i]
            def save(action, **fields):
                commit(action, token=token, ns=clock(), **fields)
            save('START', index=i, attempt=item, before=before)
            active = self.base/'active'
            active.mkdir(mode=0o700)
            sync_dir(self.base)
            root = active/'stage'
            root.mkdir(mode=0o700)
            proof = native_boot.prepare(root, inputs, expected)
            proof_hash = manifest_digest(proof)
            save('PREPARED', manifest=proof['manifest_sha256'], proof=proof_hash)
            checks = []
            def monitor():
                checks.append(host())
                require(stable(state.hosts+checks), 'in-run host drift')
            game = native_game.Game(active/'worker', token, lambda h:save('REGISTERED',registry=h), monitor)
            with native_backup.custody(active, game) as handoff:
                manifest = native_boot.start(root, expected, None, handoff=handoff, room=game)
            data = dict(game.evidence(root), token=token, attempt=item, proof=proof_hash, manifest=manifest)
            for name, record in expected.items():
                require(fingerprint(root/name, private=True)==(record,proof['identity']['files'][name]),'input drift')
            path = self.base/'raw'/(token+'.json')
            write_new(path,canonical(data).encode())
            sync_dir(path.parent)
            sha = fingerprint(path,private=True)[0]['sha256']
            save('RESULT',sha=sha)
            hit = verify_record(json.loads(calibration.pinned(path,sha)),state.current)
            private(active,directory=True)
            require(native_boot.identity(root,directory=True)==proof['identity']['root'], 'stage root changed')
            shutil.rmtree(active)
            sync_dir(self.base)
            native_boot.free_ports()
            monitor()
            save('CLEAN',hosts=checks)
            return dict(index=i,attempt=item['attempt_id'],eligible=hit,phase=state.phase,sha=sha)


def review():
    receipt = json.loads(REVIEW.read_bytes())
    require(receipt['decision']=='GO' and receipt['proposal']==calibration.PROPOSAL
            and receipt['sources']==digest(canonical(sources())) and receipt['scope']=='local-natural-194'
            and receipt['reviewer'] and receipt['assessment'], 'missing or stale independent review')


def admission(store):
    require(store.db==BASE/'db/state' and store.audit==BASE/'audit/log'
            and store.genesis==(BASE/'genesis').read_text(), 'wrong ledger')
    review()
    require((BASE/'review').read_bytes()==REVIEW.read_bytes(), 'review drift')
    plan = json.loads(calibration.pinned(BASE/'plan',host_screen.PLAN))
    result = json.loads((BASE/'screen').read_bytes())
    samples = json.loads(calibration.pinned(BASE/'samples',result['samples_sha256']))
    observed = host_screen.evaluate(samples,plan['comparison'])
    require(observed['feasibility_screen'] and all(result[k]==v for k,v in observed.items()),
            'invalid host gate')
