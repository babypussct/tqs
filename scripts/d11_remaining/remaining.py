"""Continuation of the original schedule at index 1, with a separate execution block."""
import argparse
import json
import math
import os
from pathlib import Path
import platform
import secrets
import shutil
import subprocess
import sys
import time

HERE = Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'d11'))
import native_authority as prior
import run_calibration
from authority import canonical, digest, require, private
from binding_authority import write_new, sync_dir
from probe import clock
import calibration
import host_screen
from execution_inputs import source_inventory, fingerprint, manifest_digest
import native_backup
import native_boot
import native_game

BASE = calibration.EVIDENCE/'native-continuation-193'
REVIEW = calibration.EVIDENCE/'review-continuation-193.json'
ORIGINAL_SOURCES = 'a0fefe1cb66441737de6473f1d5f48ed90e10bb74cc58dee73ccb7e58b6485f2'
PREDECESSOR = '442cb0d3d0597968c46fd24a4619f6536e08f840c776baa8f5f993ff48fcff80'
MACHINE = ['arm64','27.0.0','27.0.1']
PHASES = ('BEFORE','PRE_RELEASE','POST_CUTOFF','POST_CLEANUP')
POLICY = dict(scope='local-natural-remaining-193', first_index=1, limit=193, combined_limit=194,
              previous='warmup-A',previous_credit=0,replacement=False,
              host_screen=host_screen.PLAN,median_cpu='advisory',load_range='advisory',
              thermal='stop-warning-or-persistent-unknown',read_limit=3,minimum_disk=2*1024**3,
              machine=MACHINE,ac_required=True,phase='feasibility-only')


def verify_predecessor():
    require(digest(canonical(prior.sources()))==ORIGINAL_SOURCES, 'predecessor source drift')
    evidence = json.loads(calibration.pinned(prior.BASE/'blocked-warmup-evidence.json',PREDECESSOR))
    for file, value in evidence['hashes'].items():
        if not file.startswith('active/'):
            calibration.pinned(prior.BASE/file,value)
    require(evidence['attempt']==calibration.schedule()[0] and evidence['absent']==5 and
            evidence['ports_free'] is True and evidence['credit']==0,'predecessor record')
    old = run_calibration.reopen()
    with old._session() as (state,_):
        require(state.phase=='BLOCKED' and not state.rows and len(state.tokens)==1 and
                state.current['attempt']==evidence['attempt'] and state.current['index']==0,
                'wrong predecessor charge')
        return state.current['token']


def manifest():
    schedule=calibration.schedule()
    return dict(proposal=calibration.PROPOSAL, predecessor=PREDECESSOR,
                predecessor_sources=ORIGINAL_SOURCES, revision=calibration.file_digest(HERE/'remaining.py'),
                policy=POLICY, schedule_sha256=digest(canonical(schedule)),
                remaining_sha256=digest(canonical(schedule[1:])))


def classify(text, kind):
    normal = 'No '+kind+' warning level has been recorded'
    lines = [s.strip().removeprefix('Note: ') for s in text.splitlines()]
    if any(kind+' warning level' in s.lower() and s!=normal for s in lines):
        return 'WARNING'
    return 'NORMAL' if normal in lines else 'UNKNOWN'


def observe():
    def pmset(name):
        try:
            return subprocess.check_output(['/usr/bin/pmset','-g',name],text=True,timeout=5,
                stderr=subprocess.DEVNULL,env={'LANG':'C','LC_ALL':'C','PATH':'/usr/bin:/bin'})
        except (OSError,subprocess.SubprocessError):
            return ''
    power=pmset('batt').splitlines()
    thermal=pmset('therm')
    return dict(load=os.getloadavg()[0],power=('AC' if 'AC Power' in power[0] else 'OTHER') if power else 'UNKNOWN',
                thermal=classify(thermal,'thermal'),performance=classify(thermal,'performance'),
                free=shutil.disk_usage(BASE).free,machine=[platform.machine(),platform.release(),platform.mac_ver()[0]])


def checks(s):
    return dict(machine=s['machine']==MACHINE,power=s['power']=='AC',
                disk=s['free']>POLICY['minimum_disk'],load=type(s['load']) in (int,float)
                and math.isfinite(s['load']) and s['load']>=0,
                thermal=s['thermal']=='NORMAL',performance=s['performance']=='NORMAL')


def inconclusive(s):
    tests=checks(s)
    return (all(tests[k] for k in ('machine','disk','load')) and s['power'] in ('AC','UNKNOWN')
            and all(s[k] in ('NORMAL','UNKNOWN') for k in ('thermal','performance'))
            and not all(tests.values()))


class RemainingState(prior.State):
    def __init__(self, previous):
        super().__init__()
        self.tokens.add(previous)
        self.phase_log=[]
        self.extrema=[]
        self.warnings=0

    def apply(self,e):
        if e['action']=='HOST':
            phase={'IDLE':'BEFORE','PREPARED':'PRE_RELEASE','REGISTERED':'POST_CUTOFF',
                   'RESULT':'POST_CLEANUP'}.get(self.phase)
            require(phase and type(e['ns']) is int and e['ns']>self.last and e['boundary']==phase,
                    'wrong host boundary')
            i=len(self.tokens) if self.phase=='IDLE' else self.current['index']
            require(1<=i<194 and e['index']==i and e['attempt_id']==self.schedule[i]['attempt_id']
                    and prior.is_sha(e['token']) and e['policy']==digest(canonical(POLICY)), 'host binding')
            if self.phase!='IDLE':
                require(e['token']==self.current['token'],'wrong charge')
            repeated=bool(self.phase_log and self.phase_log[-1]['boundary']==phase)
            if repeated:
                last=self.phase_log[-1]
                require(last['token']==e['token'] and inconclusive(last['reading'])
                        and e['read']==last['read']+1 and e['read']<=3,'invalid diagnostic reread')
            else:
                require(e['read']==1 and len({h['boundary'] for h in self.phase_log})==PHASES.index(phase),
                        'missing host reading')
            s=e['reading']
            require(e['checks']==checks(s),'wrong host diagnostics')
            self.extrema.extend([s['load']])
            self.extrema=[min(self.extrema),max(self.extrema)]
            warn=self.extrema[1]-self.extrema[0]>2
            require(e['range_warning'] is warn,'invalid load advisory')
            self.warnings+=int(warn)
            self.phase_log.append(e)
            self.last=e['ns']
            return
        if e['action']=='BLOCKED' and self.phase=='IDLE' and self.phase_log:
            require(e['ns']>self.last and e['token']==self.phase_log[-1]['token'],'block mismatch')
            self.phase='BLOCKED'
            return
        if e['action']!='BLOCKED':
            require(self.phase_log and self.phase_log[-1]['token']==e['token']
                    and all(self.phase_log[-1]['checks'].values()),'host not admitted')
        if e['action']=='START':
            require(self.phase_log[-1]['boundary']=='BEFORE' and e['before']==self.phase_log[-1]['reading'],
                    'before mismatch')
            require(self.phase=='IDLE' and type(e['index']) is int and e['index']==len(self.tokens)<194
                    and canonical(e['attempt'])==canonical(self.schedule[e['index']]) and e['token'] not in self.tokens
                    and type(e['ns']) is int and e['ns']>self.last, 'invalid successor charge')
            self.last=e['ns']
            self.tokens.add(e['token'])
            self.current=dict(e)
            self.phase='START'
            return
        if e['action']=='CLEAN':
            require(self.phase=='RESULT' and self.phase_log[-1]['boundary']=='POST_CLEANUP'
                    and type(e['ns']) is int and e['ns']>self.last,'invalid cleanup')
            self.last=e['ns']
            self.current.update(clean_ns=self.last,host_events=len(self.phase_log))
            self.rows.append(self.current)
            self.phase_log=[]
            self.phase='DONE' if len(self.tokens)==194 else 'IDLE'
            return
        for action,phase in [('REGISTERED','PRE_RELEASE'),('RESULT','POST_CUTOFF')]:
            if e['action']==action:
                require(self.phase_log[-1]['boundary']==phase,'missing phase')
        super().apply(e)


def monitor(state, save, index, phase):
    for number in range(1,4):
        reading=observe()
        if not math.isfinite(reading['load']):
            reading['load']=-1
        limits=state.extrema+[reading['load']]
        predicates=checks(reading)
        save('HOST',boundary=phase,index=index,attempt_id=state.schedule[index]['attempt_id'],
             policy=digest(canonical(POLICY)),reading=reading,checks=predicates,
             range_warning=max(limits)-min(limits)>2,read=number)
        if all(predicates.values()):
            return reading
        if not inconclusive(reading):
            break
        time.sleep(.25)
    raise RuntimeError('host stop: '+','.join(k for k,v in predicates.items() if not v))


class Remaining(prior.NativeAuthority):
    @staticmethod
    def _policy(db,audit):
        policy=prior.NativeAuthority._policy(db,audit)
        policy.update(domain='tqsvn/d11/continuation-193', continuation=manifest(), limit=193)
        return policy

    def _state(self):
        return RemainingState(verify_predecessor())

    def _recover(self,state,commit):
        if state.phase=='IDLE' and state.phase_log:
            commit('BLOCKED',token=state.phase_log[-1]['token'],ns=clock())
        super()._recover(state,commit)

    def step(self):
        require(self.db==BASE/'db/state' and self.audit==BASE/'audit/log'
                and self.genesis==(BASE/'genesis').read_text(), 'wrong continuation ledger')
        review()
        require((BASE/'review').read_bytes()==REVIEW.read_bytes(),'changed review')
        with self._session() as (state,commit):
            require(state.phase=='IDLE','not idle')
            native_boot.free_ports()
            inputs, expected, _ = source_inventory()
            i=len(state.tokens)
            item=state.schedule[i]
            token=secrets.token_hex(32)
            def save(action,**fields):
                commit(action,token=token,ns=clock(),**fields)
            before=monitor(state,save,i,'BEFORE')
            save('START',index=i,attempt=item,before=before)
            active=BASE/'active'
            active.mkdir(mode=0o700)
            sync_dir(BASE)
            root=active/'stage'
            root.mkdir(mode=0o700)
            proof=native_boot.prepare(root,inputs,expected)
            proof_hash=manifest_digest(proof)
            save('PREPARED',manifest=proof['manifest_sha256'],proof=proof_hash)
            phases=iter(PHASES[1:])
            def check():
                monitor(state,save,i,next(phases))
            game=native_game.Game(active/'worker',token,lambda h:save('REGISTERED',registry=h),check)
            with native_backup.custody(active,game) as handoff:
                flist=native_boot.start(root,expected,None,handoff=handoff,room=game)
            data=dict(game.evidence(root),token=token,attempt=item,proof=proof_hash,manifest=flist)
            for name,record in expected.items():
                require(fingerprint(root/name,private=True)==(record,proof['identity']['files'][name]),'input drift')
            path=BASE/'raw'/(token+'.json')
            write_new(path,canonical(data).encode())
            sync_dir(path.parent)
            sha=fingerprint(path,private=True)[0]['sha256']
            save('RESULT',sha=sha)
            hit=prior.verify_record(json.loads(calibration.pinned(path,sha)),state.current)
            private(active,directory=True)
            require(native_boot.identity(root,directory=True)==proof['identity']['root'],'stage root changed')
            shutil.rmtree(active)
            sync_dir(BASE)
            native_boot.free_ports()
            check()
            save('CLEAN')
            return dict(index=i,attempt=item['attempt_id'],eligible=hit,phase=state.phase,sha=sha,
                        load_range=state.extrema,load_warnings=state.warnings)


def review():
    receipt=json.loads(REVIEW.read_bytes())
    require(receipt['decision']=='GO' and receipt['manifest']==manifest() and receipt['reviewer']
            and receipt['assessment'],'pending or stale continuation review')


def prepare(folder):
    review()
    verify_predecessor()
    calibration.preflight()
    native_boot.free_ports()
    screen=host_screen.review(folder)
    require(screen['feasibility_screen'] and 0<=time.time()-(folder/'host-samples.json').stat().st_mtime<=300,
            'fresh passing screen required')
    BASE.mkdir(mode=0o700)
    for name in ('db','audit','raw'):
        (BASE/name).mkdir(mode=0o700)
    write_new(BASE/'review',REVIEW.read_bytes())
    write_new(BASE/'screen',canonical(screen).encode())
    write_new(BASE/'samples',(folder/'host-samples.json').read_bytes())
    write_new(BASE/'plan',(folder/'plan.json').read_bytes())
    store=Remaining.provision(BASE/'db/state',BASE/'audit/log')
    write_new(BASE/'genesis',store.genesis.encode())
    sync_dir(BASE)
    sync_dir(BASE.parent)
    return store


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=('identity','start','status','continue'))
    parser.add_argument('--screen',type=Path)
    args=parser.parse_args()
    if args.action=='identity':
        verify_predecessor()
        print(canonical(manifest()))
        return
    store=prepare(args.screen) if args.action=='start' else Remaining(
        BASE/'db/state',BASE/'audit/log',(BASE/'genesis').read_text())
    report=store.report()
    print(canonical(report),flush=True)
    if args.action=='status':
        return
    require(report['phase']=='IDLE','not runnable')
    for _ in range(report['remaining']):
        print(canonical(store.step()),flush=True)
    print(canonical(store.report()),flush=True)


if __name__=='__main__':
    os.umask(0o077)
    main()
