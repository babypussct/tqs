"""Project raw room metrics onto the exact historical natural workload schema."""
import json
import re

import calibration
from execution_inputs import fail
from tree_probe import collector

HEADER = r'schema=1 room=1 mode=new_heg_mode '
AGG = HEADER+r'total=(\d+) fallback=(\d+) invalid=0 no_decision=(\d+) accepted=(\d+)'
REASONS = r' reasons=(?:-|[a-z_]+:\d+(?:,[a-z_]+:\d+)*) invalid_details=-'
DETAIL = HEADER+r'fallback=(\d+) invalid=0'+REASONS
COMMAND = HEADER+r'command=([a-zA-Z0-9_-]{1,64}) total=(\d+) fallback=(\d+) invalid=0'+REASONS
TRACE = r'AskForUseActiveSkill input=[0-9a-f]{8} offer=[0-9a-f]{8} count=\d+ output=[0-9a-f]{8} score=-?\d+'
EFFECT = (r'(?:cancel history=0|[a-zA-Z0-9_]+ origin=[a-zA-Z0-9_]+ cost=\d+ damage_calls=\d+ '
          r'target_hp_delta=-?\d+ target_shield_delta=-?\d+ owner_hp_delta=-?\d+ owner_shield_delta=-?\d+ '
          r'discard=\d+ draw=\d+ history=1 distance_before=-?\d+ distance_after=-?\d+ '
          r'siege=[01] fixture_target=[01] equip_before=\d+)')
ERRORS = ('broken pipe','stack traceback','lua initialization transport failed','attempt to index',
          'module not found','cannot open','handler_error','request_projection','ai_exception')


def buckets(n):
    item = r'[a-zA-Z0-9_-]{1,64}' + r'(?::\d+){%d}' % n
    return rf'(?:-|{item}(?:,{item})*)'


def validate_key(key):
    plan = json.loads(calibration.pinned(calibration.EVIDENCE/'natural-first-calibration-draft.json',
                                         calibration.PROPOSAL))
    frozen = plan['workload_key']
    fail(set(key)==set(frozen) and all(key[k]==frozen[k] for k in ('seed','slot','case')), 'fixture drift')
    fail(re.fullmatch(TRACE,key['trace']) and re.fullmatch(EFFECT,key['effect']), 'unexpected trace or effect')
    agg = re.fullmatch(AGG,key['metrics'])
    detail = re.fullmatch(DETAIL,key['detail'])
    fail(agg and detail, 'invalid metrics schema')
    total, fallback, no_decision, accepted = map(int,agg.groups())
    fail(total>0 and total==accepted+fallback and fallback==int(detail[1]) and no_decision<=fallback,
         'inconsistent aggregate')
    rows = [re.fullmatch(COMMAND, x) for x in key['commands']]
    fail(all(rows) and key['commands']==sorted(key['commands']) and len(set(x[1] for x in rows))==len(rows)
         and sum(int(x[2]) for x in rows)==total and sum(int(x[3]) for x in rows)==fallback,
         'bad AI request totals')
    digest = collector()['digest'](key)
    return dict(key=key, workload_sha256=digest, matches_workload=digest==plan['workload_sha256'],
                requests=total)


def workload(log, *, historical=False):
    def one(pattern):
        matches = re.findall(pattern,log,re.M)
        fail(len(matches)==1, 'missing or repeated workload marker')
        return matches[0]

    lower = log.lower()
    fail('M3a3 reproduction mode=' not in log and '[TQS_QA_ERROR]' not in log
         and not any(tag in lower for tag in ERRORS), 'unexpected lane or worker error')
    slot, case = one(r'M3a3 slot=(\w+) case=(\w+)$')
    one(r'\[TQS_QA_SKILL_AI\] PASS m3a3=1$')
    one(r'\[TQS_QA_SEVEN_NATURAL\] SUMMARY rounds=\d+ turns=\d+ skillEffects=\d+ winners=\d+ valid=[01] errors=0$')
    aggregate = one(r'\[AI_MATCH_METRICS\] (.*)$')
    if not historical:
        match = re.fullmatch('('+AGG+') skills='+buckets(5)+' commands='+buckets(4), aggregate)
        fail(match, 'invalid raw aggregate')
        aggregate = match[1]
    return validate_key(dict(slot=slot, case=case, seed=one(r'TQS_QA_FIXED_TRIGGER\] setup seed=(\d+) seats=7 fixed_hands=1$'),
               trace=one(r'M3a3 trace=(.+)$'), effect=one(r'M3a3 effect=(.+)$'),
               metrics=aggregate, detail=one(r'\[AI_MATCH_METRICS_DETAIL\] (.*)$'),
               commands=sorted(re.findall(r'\[AI_MATCH_METRICS_COMMAND\] (.*)$', log, re.M))))
