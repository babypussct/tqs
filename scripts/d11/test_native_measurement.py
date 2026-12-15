import copy
import json
import unittest

import calibration
import native_measurement as m
from native_accounting import accounting
from native_workload import workload


def fixture():
    events = []
    exes = dict.fromkeys(m.ROLES, 'f'*64)
    for i, role in enumerate(m.ROLES):
        events.append(dict(role=role, pid=i+10, parent_pid=10 if role=='worker' else 4 if role=='native' else 2, uid=501,
                           start_ticks=42, start_sec=20, start_usec=0, registered_ns=i+1,
                           boot='test', attempt='t', exec_verified=True, exe_sha256=exes[role]))
    registry = dict(accounting=[dict(pid=3,parent_pid=2,uid=501),dict(pid=4,parent_pid=3,uid=501)],
                    events=events, token='t', boot='test', uid=501, supervisor=2, executables=exes,
                    clock=m.CLOCK, interval_ns=m.INTERVAL)
    samples = []
    for tick in (6, 26, 46):
        rows = [dict(event, clock=m.CLOCK, own_cpu_ns=tick, reaped_cpu_ns=0, rss_bytes=tick,
                     begin_ns=tick, end_ns=tick+1) for event in (events[0], events[2])]
        samples.append(dict(processes=rows, clock=m.CLOCK, enumeration_complete=True,
                            missing_pids=[], begin_ns=tick, end_ns=tick+1))
    high = dict(events[0], clock=m.CLOCK, rss_bytes=50, hwm_bytes=51, begin_ns=48, end_ns=49)
    return dict(registry=registry, ack_sample_index=1, ready_ns=5, ack_ns=8, cutoff_ns=45, samples=samples, hwm=high,
                decision=dict(start_ns=10, end_ns=11, wall_ns=1, cpu_ns=1, worker_pid=12))


class MeasurementTest(unittest.TestCase):
    def setUp(self):
        self.raw = fixture()
        self.digest = m.collector()['digest'](self.raw['registry'])

    def verify(self):
        return m.verify(self.raw, self.digest, 't', m.GAME, dict.fromkeys(m.ROLES,'f'*64))

    def test_v3_synthetic_parity(self):
        result = self.verify()
        v = m.collector()
        reg = self.raw['registry']
        wrapper = dict(reg['events'][0], role='wrapper', pid=3, parent_pid=1)
        events = [wrapper] + [dict(e, parent_pid=3 if e['role']=='native' else
                                   1 if e['role']=='client' else 10,
                                   registered_ns=e['registered_ns']+1) for e in reg['events']]
        plan = dict(origin='OFFLINE_TEST_ONLY', clock=m.CLOCK, charged=True, approved_n=None,
                    approved_cap=None, attempt='t', controller_pid=1, boot='test', uid=501,
                    ports=[19681], staging_token='s', executables=dict(reg['executables'],wrapper='f'*64),
                    intent_ns=1)
        for i,e in enumerate(events):
            e['registered_ns']=i+2
        raw = copy.deepcopy(self.raw)
        for sample in raw['samples']:
            sample['begin_ns']+=2
            sample['end_ns']+=2
            for row in sample['processes']:
                row.update(events[1] if row['pid']==10 else events[3])
                row['begin_ns']+=2
                row['end_ns']+=2
        raw['hwm'].update(events[1],begin_ns=50,end_ns=51)
        barriers = dict(clock=m.CLOCK, ready_ns=7, ack_ns=10, decision_start_ns=12,
                        decision_end_ns=13, gameover_ns=47, worker_pid=12,
                        worker_identity=list(v['identity'](events[3])))
        oracle = v['measurement'](plan,events,v['digest'](dict(plan=plan,events=events)),
                                  raw['samples'],raw['hwm'],barriers)
        self.assertEqual(result,{k:oracle[k] for k in result})

    def test_reject_invalid_bindings(self):
        for change in (lambda r:r['decision'].update(worker_pid=13),
                       lambda r:r['decision'].update(wall_ns=3),
                       lambda r:r['samples'][1].update(missing_pids=[10]),
                       lambda r:r['samples'][1]['processes'][0].update(own_cpu_ns=0),
                       lambda r:r['samples'][1]['processes'][0].update(parent_pid=9),
                       lambda r:r['samples'][1]['processes'].pop(),
                       lambda r:r['registry'].update(token='other'),
                       lambda r:r['hwm'].update(hwm_bytes=1),
                       lambda r:r['hwm'].update(end_ns=40000000),
                       lambda r:r.update(ack_ns=6)):
            self.raw = fixture()
            change(self.raw)
            with self.assertRaises(ValueError):
                self.verify()

    def test_decision(self):
        log = """[TQS_QA_MEASUREMENT_READY] worker_pid=12
[TQS_QA_MEASUREMENT] wall_ns=10 cpu_ns=7 worker_pid=12
[TQS_QA_DECISION_SCOPE] start_raw_ns=10 end_raw_ns=20 room_unchanged=1 global_rng_calls=0 global_seed_calls=0
"""
        self.assertEqual(m.decision(log,12)['cpu_ns'],7)
        for changed in (log+log, log.replace('wall_ns=10','wall_ns=11'), log.replace('calls=0','calls=1')):
            with self.assertRaises(ValueError):
                m.decision(changed,12)

    def test_historical_lane_and_workload(self):
        prior = calibration.PRIOR
        result = json.loads(calibration.pinned(prior/'result.json',
            'dfa0862a4de18d11579a3f3913e45a41d39ce3f73bb3fa3db36ab9f08f7e027a'))
        ledger = json.loads(calibration.pinned(prior/'ledger.json', result['ledger_sha256']))
        counts = [0,0,0]
        for a in ledger['attempts']:
            log = calibration.pinned(prior/(a['fixture']+'-'+a['attempt_id']+'.log'), a['hashes']['log'])
            hwm = json.loads(calibration.pinned(prior/('hwm-'+a['fixture']+'-'+a['attempt_id']+'.json'),
                                                a['hashes']['hwm']))
            accounting(log.decode(), hwm['pid'])
            with self.assertRaises(ValueError):
                accounting(log.decode(), hwm['pid']+1)
            # Historical metadata has an error category dictionary containing literal "stack traceback".
            data = '\n'.join(x for x in log.decode().splitlines() if not x.startswith('worker error counts:'))
            if a['lane'] != 'natural':
                with self.assertRaises(ValueError):
                    workload(data,historical=True)
                counts[2]+=1
                continue
            matched = workload(data,historical=True)['matches_workload'] and not a['warmup']
            self.assertEqual(matched,a['attempt_id'] not in result['excluded_attempt_ids'])
            counts[int(matched)]+=1
        self.assertEqual(counts,[45,52,194])

class RawWorkloadTest(unittest.TestCase):
    def setUp(self):
        self.plan=json.loads(calibration.pinned(calibration.EVIDENCE/'natural-first-calibration-draft.json',
                                                calibration.PROPOSAL))
        k=self.plan['workload_key']
        self.log='\n'.join([
            '[TQS_QA_SKILL_AI] M3a3 slot=main case=equip',
            '[TQS_QA_FIXED_TRIGGER] setup seed='+k['seed']+' seats=7 fixed_hands=1',
            '[TQS_QA_SKILL_AI] M3a3 trace='+k['trace'],
            '[TQS_QA_SKILL_AI] M3a3 effect='+k['effect'],
            '[TQS_QA_SKILL_AI] PASS m3a3=1',
            '[AI_MATCH_METRICS] '+k['metrics']+' skills=sample:7:6:1:0:1 commands=AskForUseActiveSkill:2:1:0:1,CustomDialog:5:0:0:0',
            '[AI_MATCH_METRICS_DETAIL] '+k['detail'],
            *['[AI_MATCH_METRICS_COMMAND] '+x for x in reversed(k['commands'])],
            '[TQS_QA_SEVEN_NATURAL] SUMMARY rounds=1 turns=1 skillEffects=1 winners=0 valid=0 errors=0'])

    def test_projection(self):
        observed=workload(self.log)
        self.assertEqual(observed['key'],self.plan['workload_key'])
        self.assertEqual(observed['workload_sha256'],self.plan['workload_sha256'])
        self.assertTrue(observed['matches_workload'])
        self.assertFalse(workload(self.log.replace('score=200','score=199'))['matches_workload'])

    def test_structure(self):
        for old,new in [('1780420130','1780420131'),('slot=main','slot=deputy'),('case=equip','case=other'),
                        ('new_heg_mode','other_mode'),('seats=7','seats=8'),('fixed_hands=1','fixed_hands=0'),
                        ('schema=1','schema=2'),('accepted=6','accepted=7'),('commands=','unexpected='),
                        ('skills=sample','skills=!'),('invalid=0','invalid=1')]:
            with self.subTest(old=old), self.assertRaises(ValueError):
                workload(self.log.replace(old,new))
        for suffix in ('ReQuEsT_PrOjEcTiOn','broken PIPE','aI_ExCePtiOn','[AI_MATCH_METRICS] duplicate'):
            with self.assertRaises(ValueError):
                workload(self.log+'\n'+suffix)
