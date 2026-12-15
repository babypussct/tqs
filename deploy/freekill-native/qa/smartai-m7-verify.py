"""Verify the December SmartAI release from the p17 overlay and working sources."""
import csv
import hashlib
from pathlib import Path
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[3]
LEDGER = ROOT / 'docs/web-client/SMARTAI_MODULAR_M7_AI_LEDGER.csv'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def check(condition, message):
    if not condition:
        raise ValueError(message)


def verify(previous, current):
    check(sha(previous.read_bytes()) == '898c3c44d9d938872df5de4390f63939b1cfd4fc629633c48388b8c843fa9967', 'p17 ZIP')
    check(sha(current.read_bytes()) == 'b7b68d22a1871fc76c15fff79186e8447b9723ae190206a19ddd5f9578f66873', 'M7 ZIP')
    with LEDGER.open() as ledger:
        rows = list(csv.DictReader(ledger))
    changes = {r['path']: r for r in rows}
    check(len(changes) == len(rows) == 99, 'release inventory')
    with zipfile.ZipFile(previous) as old, zipfile.ZipFile(current) as new:
        check(set(old.namelist()) | set(changes) == set(new.namelist()), 'package inventory')
        for path in new.namelist():
            data = old.read(path) if path in old.NameToInfo else None
            if path in changes:
                row = changes[path]
                check(('ABSENT' if data is None else sha(data)) == row['before_sha256'], path)
                data = (ROOT / row['source'].split(' + ')[0]).read_bytes()
                if path == 'packages/freekill-core/ltk/core/player.lua':
                    # Retain the deployed redaction of hidden local aliases.
                    patch = Path(__file__).with_name('smartai-m7-player-privacy.patch')
                    data = subprocess.run(['patch', '-s', '-o', '-', '-i', str(patch),
                                           str(ROOT / 'runtime' / path)], check=True,
                                          stdout=subprocess.PIPE).stdout
                check(sha(data) == row['after_sha256'], path)
            check(data == new.read(path), path)
        print('Verified', len(new.namelist()), 'bundle entries and', len(changes), 'source deltas')


if __name__ == '__main__':
    verify(*(Path(arg) for arg in sys.argv[1:]))
