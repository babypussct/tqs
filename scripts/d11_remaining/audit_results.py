"""Offline export of completed local D11 calibration. Never issues a charge."""
import csv
import hashlib
import json
import os
from collections import Counter
from statistics import median, quantiles

import remaining as r
from authority import require

METRICS = ('decision_wall_us', 'decision_cpu_us', 'legacy_cpu_seconds',
           'tree_cpu_seconds', 'native_peak_rss_bytes', 'tree_baseline_rss_bytes',
           'tree_peak_rss_bytes', 'tree_rss_delta_bytes')


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def export():
    base = r.BASE
    schedule = r.calibration.schedule()
    log = base/'audit/log'
    events = [json.loads(line) for line in log.read_bytes().splitlines()[1:]]
    require(events[-1]['action'] == 'CLEAN' and
            sum(e['action'] == 'CLEAN' for e in events) == 193, 'unfinished')
    r.review()
    first = r.verify_predecessor()
    report = r.Remaining(base/'db/state', log, (base/'genesis').read_text()).report()
    require(report['phase'] == 'DONE' and report['charged'] == 194 and
            report['completed'] == 193 and report['remaining'] == 0, 'incomplete replay')
    require(not os.path.lexists(base/'active'), 'active stage')
    starts = [e for e in events if e['action'] == 'START']
    results = {e['token']: e['sha'] for e in events if e['action'] == 'RESULT'}
    require(len(starts) == len(results) == 193 and first not in results and
            set((base/'raw').glob('*.json')) == {base/'raw'/(t+'.json') for t in results},
            'unexpected records')
    cohorts = {'A': [], 'B': []}
    rows = [dict(index=0, **schedule[0], status='BLOCKED', eligible=False)]
    for i, start in enumerate(starts, 1):
        t = start['token']
        path = base/'raw'/(t+'.json')
        data = json.loads(r.calibration.pinned(path, results[t]))
        require(data['attempt'] == start['attempt'] == schedule[i] and
                data['token'] == t and start['index'] == i, 'schedule mismatch')
        attempt = schedule[i]
        hit = data['workload']['matches_workload'] and not attempt['warmup']
        metrics = {m: data['metrics'][m] for m in METRICS}
        if hit:
            cohorts[attempt['replicate']].append(metrics)
        rows.append(dict(index=i, **attempt, status='CLEAN', eligible=hit,
                         requests=data['workload']['requests'], **metrics, sha256=results[t]))
    primary = [x for x in rows if not x['warmup']]
    pairs = Counter((x['block'], x['replicate']) for x in primary)
    require(len(primary) == len(pairs) == 192 and
            all(pairs[b, a] == 1 for b, _ in pairs for a in cohorts), 'block imbalance')
    require(report['eligible'] == {a: len(v) for a, v in cohorts.items()}, 'yield mismatch')
    host = [e for e in events if e['action'] == 'HOST']
    loads = [e['reading']['load'] for e in host]
    report.update(schedule_sha256=r.manifest()['schedule_sha256'], journal_sha256=sha(log),
                  predecessor_sha256=r.PREDECESSOR, primary=len(primary), blocks=len(pairs)//2,
                  host=dict(samples=len(host), rereads=sum(e['read'] > 1 for e in host),
                            warnings=sum(e['range_warning'] for e in host),
                            load=[min(loads), median(loads), max(loads)]))
    report['descriptive'] = {}
    for a, group in cohorts.items():
        report['descriptive'][a] = {}
        for metric in METRICS:
            values = [v[metric] for v in group]
            if len(values) >= 2:
                report['descriptive'][a][metric] = dict(
                    median=median(values), p95=quantiles(values, n=100, method='inclusive')[94])
    out = base.parent/'natural-194-final'
    out.mkdir(exist_ok=True)
    with (out/'attempts.csv').open('w', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[-1]))
        writer.writeheader()
        writer.writerows(rows)
    report['csv_sha256'] = sha(out/'attempts.csv')
    (out/'summary.json').write_text(json.dumps(report, indent=2, sort_keys=True)+'\n')
    print(sha(out/'summary.json'))


if __name__ == '__main__':
    os.umask(0o077)
    export()
