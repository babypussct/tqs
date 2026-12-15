"""D11 feasibility pre-screen. Preserve original D10 result and V1 runtime stops."""
import hashlib
import json
import math
from pathlib import Path
import statistics
import sys

from calibration import pinned
from execution_inputs import fail

PLAN = '706b6669b1f6be95eb87af54b8150a505ad06c9ab53b6b6ea2ce9294329086e2'


def evaluate(states, limits):
    fail(len(states) == 30, 'incomplete screen')
    loads, cpu = [], []
    last = -1
    for row in states:
        now = row['monotonic_ns']
        fail(type(now) is int and now > last, 'unordered host sample')
        last = now
        categories = row['cpu_categories']
        fail(bool(categories), 'missing CPU data')
        values = [row['load1'], *categories.values()]
        fail(all(type(x) in (float, int) and math.isfinite(x) and x >= 0 for x in values),
             'invalid host measurement')
        loads.append(row['load1'])
        cpu.append(categories.get('applications', 0) + categories.get('other', 0))
    stable = all(s['arch'] == 'arm64' and s['disk_free'] > 2*1024**3
                 and all(s[k] == states[0][k] for k in ('os', 'kernel'))
                 and 'AC Power' in s['power']
                 and 'No thermal warning level has been recorded' in s['thermal']
                 and 'No performance warning level has been recorded' in s['thermal']
                 for s in states) and max(loads)-min(loads) <= 2
    cpu.sort()
    hard = dict(host_stable=stable, p90_app_other=cpu[26] <= limits['max_p90_app_other'],
                median_load1=statistics.median(loads) <= limits['max_median_load1'])
    median = statistics.median(cpu)
    warning = median > limits['max_median_app_other']
    return dict(hard=hard, median_warning=warning, median=median, p90=cpu[26],
                d10_pass=all(hard.values()) and not warning, feasibility_screen=all(hard.values()),
                native_admission='HOLD', statistical_credit=0)


def review(folder):
    plan = json.loads(pinned(folder/'plan.json', PLAN))
    raw = (folder/'host-samples.json').read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    original = json.loads((folder/'report.json').read_bytes())
    result = evaluate(json.loads(raw), plan['comparison'])
    fail(original['plan_sha256'] == PLAN and original['host_samples_sha256'] == digest
         and original['criteria'] == dict(result['hard'], median_app_other=not result['median_warning'])
         and original['materially_quieter_candidate'] == result['d10_pass'], 'D10 mismatch')
    return dict(result, samples_sha256=digest, plan_sha256=PLAN)


if __name__ == '__main__':
    print(json.dumps(review(Path(sys.argv[1])), sort_keys=True))
