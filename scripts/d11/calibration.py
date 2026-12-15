"""Scope of the conditional owner approval. No native launch or budget allocation."""
from collections import Counter
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EVIDENCE = (ROOT / "scratch/evidence/smartai-modular-m3a3-preflight"
            / "measurement-p6-p7-d11-required-workloads-20261210")
PROPOSAL = "ef8f108455d865f717338fde22d16f73bb4e861497c3f7ececda8167833e5e1f"
LIMIT = 194  # Includes both warmups. No replacement, expansion or confirmation.
V3 = "14d0e13409cadc71a4ff355cadb4f51f79e1c9f8937c35d3e7fdd048fa565496"
CONTROL = ROOT / "scratch/evidence/smartai-modular-m3a2-preflight/native-candidate-runtime"
BINARY = ROOT / "scratch/evidence/hegemony-pacing-20261202.EBBIt81g/freekill-asio"
PRIOR = EVIDENCE.parent / "measurement-v1-p7-calibration-main-b-7-1-01-20261209"


def pinned(path, expected):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("D11 input differs from reviewed bytes: " + path.name)
    return data


def file_digest(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError("D11 expected regular file: " + path.name)
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_control(control, binary, identity, manifest_sha):
    """Re-read the frozen control and executable. Does not authorize a launch."""
    if control.resolve(strict=True) != control or binary.resolve(strict=True) != binary:
        raise ValueError("D11 input path redirected")
    packages = control / "packages"
    if not packages.is_dir() or packages.is_symlink():
        raise ValueError("D11 packages directory missing or redirected")
    observed = {}
    for path in packages.rglob("*"):
        if path.is_symlink():
            raise ValueError("D11 redirected package entry")
        if not path.is_dir():
            observed[str(path.relative_to(control))] = file_digest(path)
    if observed != identity["package_files"]:
        raise ValueError("D11 control package inventory or bytes changed")
    tree = hashlib.sha256(''.join(f'{k}\0{v}\n' for k, v in sorted(observed.items())).encode()).hexdigest()
    if tree != identity["tree_sha256"]:
        raise ValueError("D11 package tree digest mismatch")
    if file_digest(binary) != identity["binary_sha256"]:
        raise ValueError("D11 native executable changed")
    manifest = control / "flist.txt"
    if file_digest(manifest) != manifest_sha:
        raise ValueError("D11 control manifest changed")
    raw = manifest.read_bytes()
    rows = [entry.split('=', 1) for entry in raw.decode().split(';') if entry]
    entries = dict(rows)
    expected = {k for k in observed if Path(k).suffix in {'.lua', '.qml', '.js'}}
    if (len(rows) != len(entries) or len(entries) != identity["manifest_entries"]
            or set(entries) != expected or hashlib.md5(raw).hexdigest() != identity["stored_manifest_md5"]
            or any(hashlib.md5((control/k).read_bytes().replace(b'\r\n', b'\n')).hexdigest() != v
                   for k, v in entries.items())):
        raise ValueError("D11 native manifest inventory or content mismatch")
    return dict(package_count=len(observed), package_tree_sha256=tree,
                manifest_count=len(entries), manifest_sha256=manifest_sha,
                binary_sha256=identity["binary_sha256"])


def schedule():
    data = pinned(EVIDENCE/"natural-first-calibration-draft.json", PROPOSAL)
    plan = json.loads(data)
    rows = plan["schedule"]
    if not (plan["attempt_cap"] == len(rows) == len({r["attempt_id"] for r in rows}) == LIMIT
            and plan["cold_process"] is True and plan["interval_ms"] == 20
            and all(r["fixture"] == "ld__xingzhao-equip-main" and r["lane"] == "natural"
                    and r["warmup"] is (i < 2) and r["block"] == i//2 for i, r in enumerate(rows))
            and all({r["replicate"] for r in rows[i:i+2]} == {"A", "B"}
                    for i in range(0, LIMIT, 2))):
        raise ValueError("wrong calibration scope")
    return rows


def preflight():
    rows = schedule()
    plan = json.loads(pinned(EVIDENCE/"natural-first-calibration-draft.json", PROPOSAL))
    for file, sha in plan["draft_artifacts"].items():
        pinned(EVIDENCE/file, sha)
    identity = json.loads(pinned(EVIDENCE.parent/"source-identity.json", plan["prior_source_identity_sha256"]))
    pinned(ROOT/"docs/web-client/SMARTAI_MODULAR_M3A3_RESOURCE_EQUIVALENCE.md", plan["protocol_sha256"])
    for name in ("base_fixture", "prior_instrumented_fixture"):
        item = plan[name]
        pinned(EVIDENCE.parent/item["path"], item["sha256"])
    if identity["control"] != str(CONTROL.relative_to(ROOT)):
        raise ValueError("D11 unexpected control path")
    control = verify_control(CONTROL, BINARY, identity, plan["prior_manifest_sha256"])
    for group in ("prior_collector_reference", "prior_support_reference"):
        for file, sha in plan[group].items():
            pinned(PRIOR/file, sha)
    pinned(PRIOR/"sanitized-config.json", plan["prior_config_sha256"])
    return dict(proposal=PROPOSAL, conditional_local_ceiling=LIMIT, warmups=2,
                cohorts=dict(Counter(r["replicate"] for r in rows[2:])),
                phase="feasibility_only", native_admission="HOLD",
                confirmatory_ceiling=None, current_frozen_control=control,
                staged_execution_verified=False)


if __name__ == "__main__":
    print(json.dumps(preflight(), sort_keys=True))
