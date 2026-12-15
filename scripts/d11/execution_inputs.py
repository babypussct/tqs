"""Offline inventory of prospective immutable execution inputs, never a launch grant.

The historical runner's mutable DB/logs, generated configuration, links, environment
and executable loading are outside this pre-launch static input check.
"""
import hashlib
import json
import os
import shutil
import tempfile
from pathlib import Path, PurePosixPath
import stat

import calibration

STATIC_ADDITIONS_SHA256 = 'f5966beaf4ddcfc4fc7ec981c13aace219ef780679fd41ed28b679faa8667835'
STATIC_ADDITIONS = Path(__file__).resolve().with_name('reviewed_static_inputs_v1.json')


def fail(condition, message):
    if not condition:
        raise ValueError(message)


def fingerprint(path, *, private=False):
    fail(path.is_absolute() and path.resolve(strict=True) == path, "redirected input")
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
        before = os.fstat(stream.fileno())
        fail(stat.S_ISREG(before.st_mode), "non-regular input")
        if private:
            fail(before.st_uid == os.getuid() and before.st_nlink == 1, "unowned staged input")
        hasher = hashlib.sha256()
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            hasher.update(block)
        sha = hasher.hexdigest()
        after = os.fstat(stream.fileno())
        current = path.lstat()
        def identity(info):
            return (info.st_dev, info.st_ino, info.st_size, info.st_mode,
                    info.st_uid, info.st_nlink, info.st_mtime_ns, info.st_ctime_ns)
        fail(identity(before) == identity(after) == identity(current), "input changed during read")
        return {"sha256": sha, "executable": bool(before.st_mode & 0o111)}, list(identity(after))


def inventory(root):
    fail(root.is_absolute() and root.resolve(strict=True) == root and root.is_dir(), "redirected root")
    root_info = root.lstat()
    fail(root_info.st_uid == os.getuid() and not root_info.st_mode & 0o077, "stage root not private")
    files, identities, directories = {}, {}, {}
    for path in sorted(root.rglob("*")):
        name = path.relative_to(root).as_posix()
        info = path.lstat()
        fail(not path.is_symlink() and path.resolve(strict=True) == path, "redirected stage entry")
        if stat.S_ISDIR(info.st_mode):
            fail(info.st_uid == os.getuid() and not info.st_mode & 0o022, "unsafe stage directory")
            directories[name] = [info.st_dev, info.st_ino]
        else:
            fail(not info.st_mode & 0o022, "writable staged input")
            files[name], identities[name] = fingerprint(path, private=True)
    root_after = root.lstat()
    fail((root_info.st_dev, root_info.st_ino) == (root_after.st_dev, root_after.st_ino), "stage replaced")
    return files, {"root": [root_info.st_dev, root_info.st_ino], "directories": directories,
                   "files": identities}


def manifest_digest(files):
    return hashlib.sha256(json.dumps(files, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def reviewed_additions():
    data = json.loads(calibration.pinned(STATIC_ADDITIONS, STATIC_ADDITIONS_SHA256))
    fail(data['schema'] == 1 and data['scope'] == 'REVIEWED_STATIC_ADDITIONS_ONLY',
         'unexpected static additions schema')
    return data['inputs']


def verify_additions(observed, expected):
    fail(observed == expected, 'reviewed static additions inventory, mode or bytes changed')


def verify_stage(root, expected, previous=None):
    # Expected digests must come from an independently retained reviewed inventory.
    for name in expected:
        relative = PurePosixPath(name)
        fail(not relative.is_absolute() and '..' not in relative.parts and name == relative.as_posix(),
             "unsafe expected path")
    files, identities = inventory(root)
    expected_dirs = {parent.as_posix() for name in expected for parent in PurePosixPath(name).parents
                     if parent.as_posix() != '.'}
    fail(files == expected and set(identities['directories']) == expected_dirs,
         "staged execution input inventory or bytes differ")
    proof = {"manifest_sha256": manifest_digest(files), "count": len(files), "identity": identities}
    if previous is not None:
        fail(proof == previous, "staged execution input identity changed")
    return proof


def source_inventory():
    """Enforce the frozen sources and separately reviewed static additions."""
    control = calibration.preflight()
    plan = json.loads(calibration.pinned(calibration.EVIDENCE/'natural-first-calibration-draft.json',
                                        calibration.PROPOSAL))
    identity = json.loads(calibration.pinned(calibration.EVIDENCE.parent/'source-identity.json',
                                            plan['prior_source_identity_sha256']))
    sources, expected, reviewed = {}, {}, {}
    additions = reviewed_additions()
    observed_additions = {}

    def add(name, source, pin=None):
        fail(name not in sources, "duplicate stage input")
        row, _ = fingerprint(source)
        if pin is not None:
            fail(row['sha256'] == pin, "reviewed input changed")
        else:
            fail(name in additions and row == additions[name], 'unreviewed static input or changed pin')
            observed_additions[name] = row
        sources[name], expected[name], reviewed[name] = source, row, True

    for name, sha in identity['package_files'].items():
        add(name, calibration.CONTROL/name, sha)
    add('bin/freekill-asio', calibration.BINARY, control['current_frozen_control']['binary_sha256'])
    # The expected manifest is a reference; FreeKill generates the runtime flist itself.
    add('reference/flist.txt', calibration.CONTROL/'flist.txt', plan['prior_manifest_sha256'])
    evidence = calibration.EVIDENCE.parent.parent
    sql = evidence/'native-ownership-20261125/linux-source'
    for name in ('packages/init.sql', 'server/init.sql', 'server/gamedb_init.sql'):
        add(name, sql/name)
    rocks = evidence/'wild-reconnect-20261121/candidate-runtime/rocks54'
    for relative in ('lib/lua/5.4', 'share/lua/5.4'):
        folder = rocks/relative
        fail(folder.is_dir() and folder.resolve(strict=True) == folder, "missing or redirected rocks directory")
        for path in sorted(folder.rglob('*')):
            fail(not path.is_symlink(), 'redirected rocks input')
            if not path.is_dir():
                add('rocks54/'+path.relative_to(rocks).as_posix(), path)
    for name in ('card-wire-native-deck-audit.lua', 'card-wire-native-supplemental-audit.lua',
                 'card-wire-request-visibility.lua'):
        add('audit/'+name, calibration.ROOT/'deploy/freekill-native/qa'/name)
    add('client/native-twelve-client.mjs', evidence/'smartai-modular-m3a2-preflight/native-twelve-client.mjs')
    for group in ('prior_collector_reference', 'prior_support_reference'):
        for name, sha in plan[group].items():
            add('collector/'+name, calibration.PRIOR/name, sha)
    fixture = plan['prior_instrumented_fixture']
    add('qa_packages/tqs_qa/init.lua', calibration.EVIDENCE.parent/fixture['path'], fixture['sha256'])
    add('reference/sanitized-config.json', calibration.PRIOR/'sanitized-config.json', plan['prior_config_sha256'])
    verify_additions(observed_additions, additions)
    return sources, expected, reviewed


def stage_rehearsal():
    """Copy and rehash the complete candidate input inventory without loading it."""
    sources, expected, pinned = source_inventory()
    with tempfile.TemporaryDirectory(prefix="d11-static-inputs-") as folder:
        stage = Path(folder).resolve()
        for name, source in sources.items():
            destination = stage/name
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, destination)
            destination.chmod(0o700 if expected[name]["executable"] else 0o600)
        proof = verify_stage(stage, expected)
        verify_stage(stage, expected, proof)
    fail(not stage.exists(), "static rehearsal stage still exists")
    return {"scope": "STATIC_COPY_REHEARSAL_ONLY", "count": proof["count"],
            "manifest_sha256": proof["manifest_sha256"], "pinned_content_count": sum(pinned.values()),
            "reviewed_static_additions_sha256": STATIC_ADDITIONS_SHA256,
            "unreviewed_inputs": sorted(name for name, value in pinned.items() if not value),
            "inputs": expected, "stage_removed": True, "native_execution_verified": False}
