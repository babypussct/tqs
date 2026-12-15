"""D11 native observations. V1 accounting wrappers own the server, the supervisor owns Node."""
from contextlib import closing
import json
import os
import re
import select

from binding_authority import write_new, sync_dir
from darwin import CLOCK
from execution_inputs import fail, fingerprint
from probe import clock
from tree_probe import collector, LUA, LUA_SHA

INTERVAL = 20_000_000
ROLES = ('native', 'client', 'worker')
ROOM = 'ROOM_ONLY'
GAME = 'NATURAL_CALIBRATION'


def register(observer, root, expected, native, client, worker, node, node_sha, token, journal):
    paths = dict(native=root/'bin/freekill-asio', worker=LUA, client=node)
    digests = dict(native=expected['bin/freekill-asio']['sha256'], worker=LUA_SHA, client=node_sha)
    events = []
    for role, pid in zip(ROLES, (native.pid, client.pid, worker)):
        row, path = observer.read(pid)
        fail(path == os.fsencode(paths[role]) and row.uid == os.getuid() and
             row.parent_pid == (native.pid if role == 'worker' else native.parent if role == 'native' else os.getpid()), 'unbound process')
        fail(fingerprint(paths[role])[0]['sha256'] == digests[role], 'executable mismatch')
        events.append(dict(observer.identity(row), role=role, boot=observer.boot, attempt=token,
                           exe_sha256=digests[role], registered_ns=clock(), exec_verified=True))
    registry = dict(accounting=native.members[:2], supervisor=os.getpid(), uid=os.getuid(), boot=observer.boot, token=token,
                    events=events, executables=digests, clock=CLOCK, interval_ns=INTERVAL)
    write_new(journal, json.dumps(registry, sort_keys=True).encode())
    sync_dir(journal.parent)
    return registry, {k: os.fsencode(v) for k, v in paths.items()}


def decision(log, worker):
    """Parse only sanitized measurement markers from the installed fixture."""
    def one(tag, pattern):
        lines = [line.split(tag, 1)[1] for line in log.splitlines() if tag in line]
        fail(len(lines) == 1, 'missing or duplicate decision marker')
        match = re.fullmatch(pattern, lines[0])
        fail(match, 'invalid decision marker')
        return tuple(map(int, match.groups()))

    ready, = one('[TQS_QA_MEASUREMENT_READY]', r' worker_pid=(\d+)')
    wall, cpu, pid = one('[TQS_QA_MEASUREMENT]', r' wall_ns=(\d+) cpu_ns=(\d+) worker_pid=(\d+)')
    start, end = one('[TQS_QA_DECISION_SCOPE]',
                     r' start_raw_ns=(\d+) end_raw_ns=(\d+) room_unchanged=1 global_rng_calls=0 global_seed_calls=0')
    fail(ready == pid == worker and end-start == wall > 0 and cpu > 0, 'decision binding')
    return dict(start_ns=start, end_ns=end, wall_ns=wall, cpu_ns=cpu, worker_pid=pid)


def capture(observer, registry, paths, release, cutoff_fd, timeout):
    """Cutoff is receipt of a dedicated completion byte from the verified client."""
    events = registry['events']
    ready = clock()
    samples = [observer.sample(events, paths)]
    with closing(select.kqueue()) as queue:
        queue.control([select.kevent(cutoff_fd, filter=select.KQ_FILTER_READ, flags=select.KQ_EV_ADD),
                       select.kevent(1, filter=select.KQ_FILTER_TIMER, flags=select.KQ_EV_ADD,
                                     fflags=0x04 | 0x20, data=INTERVAL)], 0)
        ack = clock()
        release()
        # A bounded reply can reach both clients before the first 20 ms tick.
        # Observe the release boundary unconditionally, without delaying cutoff
        # or restarting the periodic timer. Index 0 remains the pre-ACK baseline.
        samples.append(observer.sample(events, paths))
        while clock() - ready < timeout * 10**9:
            changes = queue.control(None, 2, 1)
            fail(changes and all(not e.flags & select.KQ_EV_ERROR for e in changes), 'sampler failure')
            fail(all(e.data == 1 for e in changes if e.filter == select.KQ_FILTER_TIMER), 'missed tick')
            if any(e.filter == select.KQ_FILTER_READ for e in changes):
                fail(os.read(cutoff_fd, 1) == b'C', 'missing workload cutoff')
                cutoff = clock()
                break
            samples.append(observer.sample(events, paths))
        else:
            raise TimeoutError('workload cutoff timeout')
    samples.append(observer.sample(events, paths))
    peak = observer.peak(events[0], paths['native'])
    return dict(registry=registry, ack_sample_index=1, ready_ns=ready, ack_ns=ack, cutoff_ns=cutoff,
                samples=samples, hwm=peak)


def verify(raw, digest, token, scope, executables):
    """Apply V3 time, inventory, CPU, RSS and HWM invariants to live native samples."""
    v3 = collector()
    reg = raw['registry']
    events = reg['events']
    fail(reg['token'] == token and v3['digest'](reg) == digest and reg['executables'] == executables
         and reg['clock'] == CLOCK and reg['interval_ns'] == INTERVAL, 'registry binding')
    fail([r['role'] for r in events] == list(ROLES) and
         len({reg['supervisor'], *(r['pid'] for r in events)}) == 4, 'process cardinality')
    native, _, worker = events
    timer, wrapper = reg['accounting']
    fail(timer['parent_pid'] == reg['supervisor'] and wrapper['parent_pid'] == timer['pid']
         and timer['uid'] == wrapper['uid'] == reg['uid']
         and len({reg['supervisor'], timer['pid'], wrapper['pid'], *(e['pid'] for e in events)}) == 6,
         'invalid accounting chain')
    prev = 0
    for event in events:
        v3['identity'](event)
        fail(event['attempt'] == token and event['boot'] == reg['boot'] and event['uid'] == reg['uid']
             and event['exec_verified'] is True and event['exe_sha256'] == executables[event['role']]
             and event['parent_pid'] == (native['pid'] if event['role'] == 'worker' else wrapper['pid'] if event['role'] == 'native' else reg['supervisor'])
             and type(event['registered_ns']) is int and event['registered_ns'] > prev, 'bad registration')
        prev = event['registered_ns']
    ready, ack, cut = (raw[k] for k in ('ready_ns', 'ack_ns', 'cutoff_ns'))
    fail(all(type(t) is int for t in (ready, ack, cut)) and prev < ready < ack < cut, 'barrier order')
    if scope == GAME:
        d = raw['decision']
        fail(d['worker_pid'] == worker['pid'] and ack < d['start_ns'] < d['end_ns'] < cut
             and d['wall_ns'] == d['end_ns']-d['start_ns'] and 0 < d['cpu_ns'] <= d['wall_ns'] + 2000, 'decision chronology')
    else:
        fail(scope == ROOM and 'decision' not in raw, 'invalid room scope')
    samples = raw['samples']
    gap = v3['GAP_NS']
    fail(raw['ack_sample_index'] == 1 and len(samples) >= 3 and samples[1]['begin_ns'] >= ack
         and ready <= samples[0]['begin_ns'] and samples[0]['end_ns'] < ack
         and samples[-2]['end_ns'] <= cut <= samples[-1]['begin_ns']
         and any(s['begin_ns'] >= ack for s in samples[1:-1]), 'missing boundary samples')
    cpu, rss, maxima = [], [], []
    previous = None
    last_begin = None
    for sample in samples:
        begin, end = sample['begin_ns'], sample['end_ns']
        fail(sample['clock'] == CLOCK and sample['enumeration_complete'] is True
             and sample['missing_pids'] == [] and type(begin) is type(end) is int
             and 0 <= end-begin <= gap and (previous is None or previous < begin <= end <= last_begin+gap),
             'incomplete or delayed snapshot')
        previous, last_begin = end, begin
        rows = sample['processes']
        fail(len(rows) == 2, 'incomplete native inventory')
        for row, event in zip(rows, (native, worker)):
            fail(all(row[k] == v and type(row[k]) is type(v) for k,v in event.items())
                 and row['clock'] == CLOCK and begin <= row['begin_ns'] <= row['end_ns'] <= end
                 and v3['integer'](row['own_cpu_ns']) and v3['integer'](row['rss_bytes'], 1)
                 and row['reaped_cpu_ns'] == 0, 'process snapshot mismatch')
        counters = [r['own_cpu_ns'] for r in rows]
        fail(not cpu or all(a <= b for a,b in zip(cpu[-1], counters)), 'CPU regression')
        cpu.append(counters)
        rss.append(sum(r['rss_bytes'] for r in rows))
        maxima.append(rows[0]['rss_bytes'])
    high = raw['hwm']
    fail(all(high[k] == v and type(high[k]) is type(v) for k,v in native.items())
         and high['clock'] == CLOCK and previous <= high['begin_ns'] <= high['end_ns'] <= cut+gap
         and v3['integer'](high['rss_bytes'], 1) and v3['integer'](high['hwm_bytes'], 1)
         and high['hwm_bytes'] >= max(maxima+[high['rss_bytes']]), 'invalid HWM')
    return dict(baseline_rss_bytes=rss[0], sampled_peak_rss_bytes=max(rss[:-1]),
                rss_delta_bytes=max(rss[:-1])-rss[0],
                observed_own_cpu_delta_ns=sum(cpu[-2])-sum(cpu[0]))
