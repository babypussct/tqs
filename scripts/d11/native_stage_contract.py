"""F06 manifest/link validation for the isolated native stage.

This module does not launch FreeKill, issue a native grant, or change an existing
runtime. The rehearsal uses the frozen native manifest and a private fixture.
"""
import hashlib
import os
from pathlib import Path, PurePosixPath
import re
import tempfile

import calibration
from execution_inputs import fail, fingerprint
from staging import identity, sync_dir

SUFFIXES = ('.lua', '.qml', '.js')
PENDING = '../../.tqs_qa-pending'
READY = '../../qa_packages'
LINK = 'packages/freekill-core/qa_packages'


def native_manifest(reference):
    """Reorder the frozen entries as native util.cpp calcFileMD5 emits them."""
    fail(reference.endswith(b';'), 'unterminated reference manifest')
    rows = []
    paths = set()
    for row in reference[:-1].decode('utf-8').split(';'):
        parts = row.split('=')
        fail(len(parts) == 2, 'malformed reference entry')
        path, md5 = parts
        relative = PurePosixPath(path)
        fail(relative.as_posix() == path and len(relative.parts) >= 3
             and relative.parts[0] == 'packages' and '..' not in relative.parts
             and relative.suffix in SUFFIXES and path not in paths
             and re.fullmatch('[0-9a-f]{32}', md5) is not None, 'invalid reference entry')
        paths.add(path)
        rows.append((relative, md5))
    rows.sort(key=lambda row: (SUFFIXES.index(row[0].suffix), tuple(row[0].parts)))
    return ''.join(f'{path}={md5};' for path, md5 in rows).encode()


def verify_manifest(path, reference, *, private=True):
    expected = native_manifest(reference)
    record, _ = fingerprint(path, private=private)
    fail(not record['executable'] and record['sha256'] == hashlib.sha256(expected).hexdigest(),
         'native manifest bytes or order differ')
    return {'entries': expected.count(b';'), 'sha256': record['sha256'],
            'md5': hashlib.md5(expected).hexdigest()}


def verify_link(root, phase, expected_fixture_sha):
    """Observe the exact pending or ready QA link without traversing it."""
    fail(phase in (PENDING, READY), 'unknown QA link phase')
    identity(root, directory=True)
    link = root/LINK
    for parent in ('packages', 'packages/freekill-core', 'qa_packages', 'qa_packages/tqs_qa'):
        identity(root/parent, directory=True)
    fail(link.is_symlink() and os.readlink(link) == phase and link.lstat().st_uid == os.getuid(),
         'unexpected QA link')
    fail(not os.path.lexists(root/'.tqs_qa-pending'), 'pending target must not exist')
    fixture = root/'qa_packages/tqs_qa/init.lua'
    record, _ = fingerprint(fixture, private=True)
    fail(not record['executable'] and record['sha256'] == expected_fixture_sha,
         'unexpected QA fixture')
    fail((not link.exists() if phase == PENDING else link.resolve(strict=True) == root/'qa_packages'),
         'incorrect QA link target state')
    return {'target': phase, 'fixture_sha256': record['sha256']}


def rehearsal():
    """Compare historical native bytes, then exercise a private link transition."""
    control = calibration.preflight()['current_frozen_control']
    reference = calibration.pinned(calibration.CONTROL/'flist.txt', control['manifest_sha256'])
    manifests = sorted(calibration.PRIOR.glob('manifest-*.txt'))
    fail(bool(manifests), 'historical native manifests unavailable')
    records = [verify_manifest(path, reference, private=False) for path in manifests]
    fail(all(row == records[0] for row in records), 'historical manifest drift')
    fixture = b'-- offline link fixture\n'
    sha = hashlib.sha256(fixture).hexdigest()
    with tempfile.TemporaryDirectory(prefix='d11-link-contract-') as directory:
        root = Path(directory).resolve()
        for name in ('packages', 'packages/freekill-core', 'qa_packages', 'qa_packages/tqs_qa'):
            (root/name).mkdir(mode=0o700)
        path = root/'qa_packages/tqs_qa/init.lua'
        path.write_bytes(fixture)
        path.chmod(0o600)
        link = root/LINK
        link.symlink_to(PENDING)
        before = verify_link(root, PENDING, sha)
        replacement = link.with_name('qa_packages.next')
        replacement.symlink_to(READY)
        os.replace(replacement, link)
        sync_dir(link.parent)
        after = verify_link(root, READY, sha)
        fail(not os.path.lexists(replacement), 'link transition residue')
    fail(not root.exists(), 'link rehearsal stage remains')
    return {'scope': 'HISTORICAL_NATIVE_MANIFEST_AND_OFFLINE_LINK_ONLY',
            'historical_manifests_checked': len(records), 'manifest': records[0],
            'pending': before, 'ready': after, 'stage_removed': True,
            'native_attempts': 0, 'native_admission': 'HOLD'}
