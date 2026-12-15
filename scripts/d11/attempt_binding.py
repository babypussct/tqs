"""Read-only structural replay against the pinned calibration schedule.

This contract accepts offline fixtures only. Native authority custody, process
registration, actual collector extraction and host admission remain separate gates.
"""
import re

import calibration
from execution_inputs import fail, inventory, manifest_digest

RAW = {'log': ('', '.log'), 'manifest': ('manifest-', '.txt'),
       'sampler': ('sampler-', '.json'), 'hwm': ('hwm-', '.json')}
ORIGIN = 'OFFLINE_BINDING_TEST_ONLY'


def sha(value):
    return type(value) is str and re.fullmatch('[0-9a-f]{64}', value) is not None


def valid_time(value):
    return type(value) is int and value > 0


def replay(root, records, stage_proofs, expected_manifest):
    """Bind an ordered intent/terminal prefix to re-read raw files and stage proofs.

    The caller supplies separately retained stage proofs and the static manifest
    digest. The proof must later come from the authority's own staging operation;
    this offline replay does not authenticate caller custody or a process result.
    """
    fail(sha(expected_manifest), 'invalid expected stage digest')
    fail(type(records) is list and type(stage_proofs) is dict, "invalid replay inputs")
    schedule = calibration.schedule()
    actual, identities = inventory(root)
    fail(not identities["directories"], "unexpected raw directory")
    pending, previous_end, stopped = None, 0, False
    consumed, completed = 0, 0
    raw_expected, seen_tokens, seen_stages = {}, set(), set()
    seen = {key: set() for key in RAW if key != 'manifest'}
    for event in records:
        fail(type(event) is dict and event.get('origin') == ORIGIN and not stopped,
             'invalid origin or continuation after failure')
        if event.get('event') == 'intent':
            fail(pending is None and consumed < len(schedule), 'outstanding or exhausted attempt')
            fail(set(event) == {'origin', 'event', 'index', 'attempt', 'token', 'stage_proof_sha256', 'intent_ns'},
                 'invalid intent fields')
            token = event['token']
            fail(type(event['index']) is int and event['index'] == consumed
                 and type(event['attempt']) is dict
                 and manifest_digest(event['attempt']) == manifest_digest(schedule[consumed])
                 and sha(token) and token not in seen_tokens,
                 'schedule or token mismatch')
            fail(valid_time(event['intent_ns']) and event['intent_ns'] > previous_end,
                 'cross-attempt chronology')
            proof = stage_proofs.get(token)
            fail(type(proof) is dict and set(proof) == {'manifest_sha256', 'count', 'identity'}
                 and proof['manifest_sha256'] == expected_manifest
                 and type(proof['count']) is int and proof['count'] > 0
                 and event['stage_proof_sha256'] == manifest_digest(proof)
                 and event['stage_proof_sha256'] not in seen_stages, 'stage binding mismatch or reuse')
            pending = event
            seen_tokens.add(token)
            seen_stages.add(event['stage_proof_sha256'])
            consumed += 1
            continue
        fail(event.get('event') == 'terminal' and pending is not None, 'missing intent')
        fail(set(event) == {'origin', 'event', 'index', 'token', 'stage_proof_sha256', 'launch_ns',
                            'end_ns', 'cleanup_ns', 'exit', 'hashes'}, 'invalid terminal fields')
        fail(type(event['index']) is int and event['index'] == pending['index']
             and event['token'] == pending['token']
             and event['stage_proof_sha256'] == pending['stage_proof_sha256'], 'terminal intent mismatch')
        times = [event[key] for key in ('launch_ns', 'end_ns', 'cleanup_ns')]
        fail(all(valid_time(t) for t in times) and pending['intent_ns'] < times[0] < times[1] < times[2],
             'terminal chronology')
        hashes = event['hashes']
        fail(type(event['exit']) is int and type(hashes) is dict and set(hashes) <= set(RAW)
             and (event['exit'] != 0 or set(hashes) == set(RAW)), 'invalid raw artifact membership')
        row = pending['attempt']
        stem = row['fixture'] + '-' + row['attempt_id']
        for kind, value in hashes.items():
            prefix, suffix = RAW[kind]
            name = prefix + stem + suffix
            fail(sha(value) and name not in raw_expected and name in actual
                 and actual[name]['sha256'] == value and not actual[name]['executable'], 'raw byte mismatch')
            if kind in seen:
                fail(value not in seen[kind], 'reused raw artifact')
                seen[kind].add(value)
            raw_expected[name] = actual[name]
        previous_end = times[-1]
        pending = None
        if event['exit'] != 0:
            stopped = True
        else:
            completed += 1
    fail(set(actual) == set(raw_expected), 'unbound raw artifacts')
    fail(set(stage_proofs) == seen_tokens, 'unbound stage proofs')
    return dict(origin=ORIGIN, ordered_intents=consumed, structurally_complete=completed,
                stopped=stopped or pending is not None, unresolved_intent=pending is not None,
                raw_count=len(raw_expected), native_attempts=0, coverage_credit=0,
                equivalence_credit=0, native_admission='HOLD')
