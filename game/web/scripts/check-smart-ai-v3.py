"""Read-only checks for the V3 request inventory and local source ledger."""
import csv
import hashlib
import json
import os
import subprocess
from collections import Counter
from pathlib import Path

WEB = Path(__file__).resolve().parents[1]
ROOT = WEB.parents[1]
DOC = ROOT / 'docs/web-client'


def rows(name):
    with (DOC / ('SMARTAI_' + name + '.csv')).open(encoding='utf-8') as source:
        return list(csv.DictReader(source))


def check_inventory():
    output = subprocess.check_output(
        [str(WEB / 'node_modules/.bin/tsx'), 'scripts/smart-ai-prompt4-audit.ts', '--json'],
        cwd=WEB)
    report = json.loads(output)
    assert report['pass'] and not report['backlog'] and not report['missingSkillCount']
    skills = {row['canonical_id'] for row in rows('MODULAR_M0_SKILLS')}
    assert skills == {entry['id'] for entry in report['skills']}
    assert all(card['registeredStrategy'] for card in report['cards'])
    expected, actual = Counter(), Counter()
    for row in rows('MODULAR_M0_REQUESTS'):
        assert all(row[key] for key in ('owner', 'pin', 'blob', 'request', 'rule_path'))
        expected[row['kind'], row['canonical_id'], row['method'],
                 row['rule_package'] + '/' + row['rule_path']] += 1
    for entry in report['triggerRequests']:
        assert entry['handler']
        actual['trigger_request', entry['skill'], entry['method'],
               entry['source'].removeprefix('packages/')] += 1
    for card in report['cardDecisions']:
        for key, kind in [('requests', 'card_request'), ('sharedRequests', 'card_shared_request')]:
            for entry in card[key]:
                assert entry['behaviorChecks']
                owner = entry['skill'] if key == 'requests' else card['card']
                actual[kind, owner, entry['method'], entry['source'].removeprefix('packages/')] += 1
    assert actual == expected, (actual - expected, expected - actual)
    print(f"Inventory OK: {len(skills)} skills, {len(report['cards'])} cards, "
          f"{sum(actual.values())} mapped request sites")


def check_ledger():
    manifest = dict(line.split('=', 1) for line in
                    (ROOT / 'runtime/flist.txt').read_text().split(';') if line)
    # Preserve the original V3 preimages and verify the V4 overlay separately.
    prior = rows('V3_LOGIC_LEDGER')
    overlay = rows('V4_LOGIC_LEDGER')
    by_path = {r['path']: r for r in overlay}
    assert len(by_path) == len(overlay)
    for row in prior:
        if row['path'] in by_path:
            assert row['after_sha256'] == by_path[row['path']]['before_sha256'], row['path']
    ledger = prior + overlay
    bases = {row['base'] for row in ledger}
    pins = {row['pin'] for row in ledger}
    assert bases == {"a962d5ad", "afac49ec"} and len(pins) == 1
    base, pin = 'a962d5ad', pins.pop()
    upstream = ROOT / 'scratch/pinned/tqsvn-production-2026-11-15'
    if not upstream.is_dir():
        upstream = ROOT / 'scratch/upstream'
    core = Path(os.environ.get('TQS_UPSTREAM_ROOT', upstream)) / 'freekill-core'
    assert subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=core, text=True).strip() == pin
    prefix = 'runtime/packages/freekill-core/'
    files = set()
    for row in ledger:
        source = row['path']
        assert source.startswith(prefix) and '..' not in Path(source).parts and (source not in files or row in overlay)
        blob = subprocess.check_output(['git', 'ls-tree', pin, '--', source[len(prefix):]],
                                       cwd=core, text=True).split()
        assert (blob[2] if blob else 'ABSENT') == row['blob'], source
        files.add(source)
        data = ((ROOT / source).read_bytes() if source not in by_path or row in overlay else
                subprocess.check_output(['git', 'show', 'afac49ec:' + source], cwd=ROOT))
        assert hashlib.sha256(data).hexdigest() == row['after_sha256'], source
        if row in overlay or source not in by_path:
            assert hashlib.md5(data).hexdigest() == manifest[source.removeprefix('runtime/')], source
        original = subprocess.check_output(['git', 'ls-tree', row['base'], '--', source],
                                           cwd=ROOT, text=True).split()
        digest = 'ABSENT'
        if original:
            previous = subprocess.check_output(['git', 'cat-file', 'blob', original[2]], cwd=ROOT)
            digest = hashlib.sha256(previous).hexdigest()
        assert digest == row['before_sha256'], source
    changed = set()
    for command in (['diff', '--name-only', base], ['ls-files', '--others', '--exclude-standard']):
        names = subprocess.check_output(['git', *command, '--', prefix], cwd=ROOT, text=True)
        changed.update(path for path in names.splitlines() if path.endswith('.lua'))
    active = subprocess.check_output(['git','diff','--name-only','afac49ec','--',prefix],cwd=ROOT,text=True)
    assert {k for k in active.splitlines() if k.endswith('.lua')} == set(by_path)
    assert changed == files, (changed - files, files - changed)
    print(f'Ledger OK: {len(files)} sources, manifest and rollback preimages')


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run without Python optimization so checks remain active')
    check_inventory()
    check_ledger()
