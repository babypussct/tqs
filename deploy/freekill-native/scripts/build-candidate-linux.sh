#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Build an isolated Linux freekill-asio candidate binary from the pinned
# upstream commit + all 17 verified TQS native patches WITHOUT running apt,
# touching /opt/freekill-hegemony, modifying the `current` symlink, or altering
# any running production service.
#
# Emits `candidate-build-manifest.json` linking the compiled binary SHA256 to
# the exact upstream commit, all 17 applied patches, compiler version, and
# CMake version for consumption by `room-password-live-probe.mjs`.
#
# Usage:
#   deploy/freekill-native/scripts/build-candidate-linux.sh \
#     --out-dir /tmp/tqs-native-candidate \
#     [--source-repo /path/to/freekill-asio-git] \
#     [--cmake /opt/tqs-toolchain/cmake-4.1.1-linux-x86_64/bin/cmake] \
#     [--jobs 2] \
#     [--validate-out-dir-only]

set -Eeuo pipefail

# Capture caller-supplied FREEKILL_INSTALL_ROOT BEFORE versions.env overrides it.
CALLER_INSTALL_ROOT="${FREEKILL_INSTALL_ROOT:-}"

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
DEPLOY_DIR="$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)"
# shellcheck disable=SC1091
source "$DEPLOY_DIR/versions.env"

die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

OUT_DIR=''
SOURCE_REPO=''
CMAKE_BIN="${CMAKE_BIN:-}"
BUILD_JOBS="${FREEKILL_BUILD_JOBS:-2}"
VALIDATE_OUT_DIR_ONLY=0
OWNER_MARKER='.tqs-native-candidate-build-dir'
MANIFEST_NAME='candidate-build-manifest.json'

while [[ $# -gt 0 ]]; do
  case "$1" in
    --out-dir) OUT_DIR="${2:-}"; shift 2 ;;
    --source-repo) SOURCE_REPO="${2:-}"; shift 2 ;;
    --cmake) CMAKE_BIN="${2:-}"; shift 2 ;;
    --jobs) BUILD_JOBS="${2:-}"; shift 2 ;;
    --validate-out-dir-only) VALIDATE_OUT_DIR_ONLY=1; shift ;;
    -h|--help)
      printf 'Usage: %s --out-dir <isolated-dir> [--source-repo <git-dir>] [--cmake <cmake-bin>] [--jobs <n>] [--validate-out-dir-only]\n' "$0"
      exit 0
      ;;
    *) die "Unknown option: $1" ;;
  esac
done

[[ -n "$OUT_DIR" ]] || die "--out-dir is required"
[[ "$BUILD_JOBS" =~ ^[1-9][0-9]*$ ]] || die "--jobs must be a positive integer"
command -v python3 >/dev/null 2>&1 || die "python3 is required"

# H1.5: Use a single environment for source validation, commit resolution and
# archive. GIT_CONFIG affects only the config CLI, so retaining it would hide
# the repository configuration that rev-parse/archive actually consume.
if [[ -n "$SOURCE_REPO" ]]; then
  unset GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_INDEX_FILE \
    GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_CONFIG
fi

# R2, F1, F2, G1, G2, H1, H1.1–H1.5: Validate canonical output path,
# bidirectional non-intersection with all protected roots and --source-repo
# (including real Git git-dir, git-common-dir, worktree toplevel, alternates,
# effective config includes/attributes, deep metadata symlinks, and EVERY intermediate path
# component / symlink hop), ownership marker, and all managed child paths
# BEFORE any mkdir, rm -rf, or write occurs.
OUT_REAL="$(python3 - "$OUT_DIR" "/opt/freekill-hegemony" "${FREEKILL_INSTALL_ROOT:-}" "$CALLER_INSTALL_ROOT" "${HOME:-}" "$OWNER_MARKER" "$MANIFEST_NAME" "$SOURCE_REPO" <<'PY'
import os
import stat
import subprocess
import sys

out_raw, default_prod, env_prod, caller_prod, home_dir, marker_name, manifest_name, source_repo_raw = sys.argv[1:9]
EXPECTED_MARKER_CONTENT = "schemaVersion=1\ncreatedBy=build-candidate-linux.sh\n"
my_uid = os.getuid()

def fail(msg):
    sys.stderr.write(f"ERROR: {msg}\n")
    sys.exit(1)

def paths_intersect(a, b):
    a_norm = os.path.normpath(a)
    b_norm = os.path.normpath(b)
    try:
        common = os.path.commonpath([a_norm, b_norm])
    except ValueError:
        return False
    return common == a_norm or common == b_norm

if not out_raw.strip():
    fail("--out-dir cannot be empty")

out_trimmed = out_raw.rstrip("/") or "/"
if os.path.islink(out_trimmed):
    fail(f"Refusing symlink --out-dir: {out_raw}")

out_abs = os.path.normpath(os.path.abspath(out_raw))
out_real = os.path.realpath(out_raw)

protected_exact = {"/", "/opt", "/etc", "/usr", "/var"}
if home_dir:
    protected_exact.add(os.path.realpath(home_dir))
if out_real in protected_exact:
    fail(f"Refusing top-level system/home --out-dir: {out_real}")

protected_roots = []
for candidate in (default_prod, env_prod, caller_prod):
    if candidate:
        protected_roots.append(os.path.realpath(candidate))
        protected_roots.append(os.path.normpath(os.path.abspath(candidate)))
protected_roots = list(dict.fromkeys(protected_roots))

# F2 & G2: Check bidirectional containment (out inside prod OR prod inside out)
# for both canonical out_real and lexical out_abs.
for root in protected_roots:
    if paths_intersect(out_real, root) or paths_intersect(out_abs, root):
        fail(f"Refusing --out-dir intersecting production install root ({root}): {out_real}")

# H1–H1.5: Validate --source-repo as a real Git repository and audit EVERY
# Git metadata/object/ref/alternate/config path component and intermediate
# symlink hop BEFORE any mkdir/rm -rf/write so rm -rf "$OUT_REAL/src" or
# "$OUT_REAL/build" can never destroy or break the input repository.
if source_repo_raw:
    if not source_repo_raw.strip():
        fail("--source-repo cannot be empty")
    if not os.path.exists(source_repo_raw) or not os.path.isdir(source_repo_raw):
        fail(f"--source-repo does not exist or is not a directory: {source_repo_raw}")

    managed_roots_for_hops = list(dict.fromkeys([
        out_real,
        out_abs,
        os.path.join(out_real, "src"),
        os.path.join(out_real, "build"),
        os.path.join(out_abs, "src"),
        os.path.join(out_abs, "build"),
    ]))
    managed_targets = list(dict.fromkeys([
        out_real,
        out_abs,
        os.path.join(out_real, "src"),
        os.path.join(out_real, "build"),
    ]))

    def is_inside_or_equal(path_value, target):
        p_norm = os.path.normpath(path_value)
        t_norm = os.path.normpath(target)
        try:
            return os.path.commonpath([p_norm, t_norm]) == t_norm
        except ValueError:
            return False

    MAX_SYMLINK_HOPS = 40

    def audit_path_hops(raw_path, label, check_final_bidirectional=True):
        """Resolve raw_path component-by-component like POSIX path_resolution(7),
        rejecting ANY intermediate component or symlink hop that enters OUT_REAL
        (even when the final target escapes back outside), and failing closed on
        symlink loops, non-directory traversals, or unreadable entries."""
        if not raw_path:
            fail(f"Empty path encountered while auditing {label}")

        abs_raw = raw_path if os.path.isabs(raw_path) else os.path.join(os.getcwd(), raw_path)
        current = "/"
        parts = [p for p in abs_raw.split("/") if p not in ("", ".")]
        symlink_hops = 0
        missing_branch = False

        def check_step(step_path, step_kind):
            for root in managed_roots_for_hops:
                if is_inside_or_equal(step_path, root):
                    fail(
                        f"Refusing --source-repo ({source_repo_raw}; {label} {step_kind} -> {step_path}) "
                        f"intersecting managed build path ({root})"
                    )

        check_step(current, "prefix")

        while parts:
            comp = parts.pop(0)
            if comp in ("", "."):
                continue
            if comp == "..":
                current = os.path.dirname(current)
                check_step(current, "parent")
                continue

            next_path = os.path.join(current, comp)
            check_step(next_path, "component")

            if missing_branch:
                current = next_path
                continue

            try:
                st = os.lstat(next_path)
            except FileNotFoundError:
                missing_branch = True
                current = next_path
                continue
            except NotADirectoryError:
                fail(f"Non-directory component while resolving {label}: {next_path}")
            except OSError as exc:
                fail(f"Unable to stat Git metadata path during {label} resolution ({next_path}): {exc}")

            if stat.S_ISLNK(st.st_mode):
                symlink_hops += 1
                if symlink_hops > MAX_SYMLINK_HOPS:
                    fail(
                        f"Unable to resolve Git metadata symlink target {raw_path}: "
                        f"symlink hop limit ({MAX_SYMLINK_HOPS}) exceeded"
                    )
                try:
                    link_target = os.readlink(next_path)
                except OSError as exc:
                    fail(f"Unable to readlink Git metadata symlink {next_path}: {exc}")
                if not link_target:
                    fail(f"Empty symlink target while resolving {label}: {next_path}")
                link_parts = [p for p in link_target.split("/") if p not in ("", ".")]
                if os.path.isabs(link_target):
                    current = "/"
                parts = link_parts + parts
                continue

            current = next_path

        final_candidates = [os.path.normpath(current)]
        if not missing_branch:
            final_candidates.append(os.path.realpath(current))
        for p in dict.fromkeys(final_candidates):
            if check_final_bidirectional:
                for target in managed_targets:
                    if paths_intersect(p, target):
                        fail(
                            f"Refusing --source-repo ({source_repo_raw}; {label} -> {p}) "
                            f"intersecting managed build path ({target})"
                        )
            else:
                check_step(p, "final")

        return current, (not missing_branch)

    # Audit the raw CLI --source-repo path first (catches transit symlinks & '..' bounces).
    source_repo_real, _ = audit_path_hops(source_repo_raw, "source-repo")
    source_repo_real = os.path.realpath(source_repo_real)

    # The shell already removed repository overrides and config-CLI-only
    # GIT_CONFIG. Preserve the same remaining environment as git archive.
    git_env = os.environ.copy()

    def run_git_rev_parse(*args):
        try:
            proc = subprocess.run(
                ["git", "-C", source_repo_real, "rev-parse", *args],
                env=git_env,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                check=False,
            )
        except FileNotFoundError:
            fail("git is required to validate --source-repo")
        return proc

    gd_proc = run_git_rev_parse("--absolute-git-dir")
    if gd_proc.returncode != 0 or not gd_proc.stdout.strip():
        fail(f"--source-repo is not a valid Git repository: {source_repo_raw}")
    git_dir = gd_proc.stdout.strip()

    gcd_proc = run_git_rev_parse("--path-format=absolute", "--git-common-dir")
    if gcd_proc.returncode != 0 or not gcd_proc.stdout.strip():
        fail(f"Unable to resolve Git common directory for --source-repo: {source_repo_raw}")
    git_common_dir = gcd_proc.stdout.strip()

    bare_proc = run_git_rev_parse("--is-bare-repository")
    inside_wt_proc = run_git_rev_parse("--is-inside-work-tree")
    inside_gd_proc = run_git_rev_parse("--is-inside-git-dir")
    is_bare = bare_proc.returncode == 0 and bare_proc.stdout.strip() == "true"
    is_inside_wt = inside_wt_proc.returncode == 0 and inside_wt_proc.stdout.strip() == "true"
    is_inside_gd = inside_gd_proc.returncode == 0 and inside_gd_proc.stdout.strip() == "true"

    repo_paths = [source_repo_raw, source_repo_real, git_dir, git_common_dir]

    # H1.4: Inspect raw .git pointer file (gitdir:) and commondir file BEFORE
    # Git collapses intermediate transit symlinks with realpath().
    dot_git_entry = os.path.join(source_repo_real, ".git")
    if os.path.lexists(dot_git_entry):
        repo_paths.append(dot_git_entry)
        dot_git_resolved, dot_git_exists = audit_path_hops(dot_git_entry, "dot-git")
        if dot_git_exists and os.path.isfile(dot_git_resolved):
            try:
                with open(dot_git_resolved, "r", encoding="utf-8", errors="surrogateescape") as gf:
                    first_line = gf.readline().rstrip("\r\n")
            except OSError as exc:
                fail(f"Unable to read Git pointer file {dot_git_resolved}: {exc}")
            if first_line.startswith("gitdir:"):
                raw_gd = first_line[len("gitdir:"):].strip()
                if not raw_gd:
                    fail(f"Empty gitdir entry in {dot_git_resolved}")
                raw_gd_path = raw_gd if os.path.isabs(raw_gd) else os.path.join(source_repo_real, raw_gd)
                repo_paths.append(raw_gd_path)
                audit_path_hops(raw_gd_path, "gitdir-pointer")

    commondir_file = os.path.join(git_dir, "commondir")
    if os.path.lexists(commondir_file):
        commondir_resolved, commondir_exists = audit_path_hops(commondir_file, "commondir-file")
        if commondir_exists and os.path.isfile(commondir_resolved):
            try:
                with open(commondir_resolved, "r", encoding="utf-8", errors="surrogateescape") as cf:
                    raw_cd = cf.readline().strip()
            except OSError as exc:
                fail(f"Unable to read Git commondir file {commondir_resolved}: {exc}")
            if raw_cd:
                raw_cd_path = raw_cd if os.path.isabs(raw_cd) else os.path.join(git_dir, raw_cd)
                repo_paths.append(raw_cd_path)
                audit_path_hops(raw_cd_path, "commondir-pointer")

    if is_inside_wt:
        tl_proc = run_git_rev_parse("--show-toplevel")
        if tl_proc.returncode != 0 or not tl_proc.stdout.strip():
            fail(f"Unable to resolve Git worktree top-level for --source-repo: {source_repo_raw}")
        toplevel = tl_proc.stdout.strip()
        if os.path.realpath(toplevel) != source_repo_real:
            fail(f"--source-repo must point to a Git repository root, not a subdirectory: {source_repo_raw}")
        repo_paths.append(toplevel)
    elif is_bare or is_inside_gd:
        if os.path.realpath(git_dir) != source_repo_real:
            fail(f"--source-repo must point to a Git repository root: {source_repo_raw}")
    else:
        fail(f"--source-repo is not a valid Git repository root: {source_repo_raw}")

    # H1.2: Resolve all Git metadata & object store paths (including symlinked
    # objects/refs/HEAD/config and multi-level transitive alternates) as one
    # complete dependency set, failing closed if any cannot be verified.
    def unquote_git_c_path(raw):
        if not raw.startswith('"'):
            return raw
        if len(raw) < 2 or not raw.endswith('"'):
            fail(f"Malformed C-quoted Git path: {raw!r}")
        buf = bytearray()
        i = 1
        end = len(raw) - 1
        esc_map = {
            "a": 0x07, "b": 0x08, "f": 0x0C, "n": 0x0A,
            "r": 0x0D, "t": 0x09, "v": 0x0B, "\\": 0x5C, '"': 0x22,
        }
        while i < end:
            ch = raw[i]
            if ch != "\\":
                buf.extend(ch.encode("utf-8"))
                i += 1
                continue
            i += 1
            if i >= end:
                fail(f"Truncated escape in Git path: {raw!r}")
            nxt = raw[i]
            if nxt in esc_map:
                buf.append(esc_map[nxt])
                i += 1
            elif "0" <= nxt <= "7":
                oct_digits = raw[i:i + 3]
                if len(oct_digits) != 3 or any(c < "0" or c > "7" for c in oct_digits):
                    fail(f"Invalid octal escape in Git path: {raw!r}")
                buf.append(int(oct_digits, 8))
                i += 3
            else:
                fail(f"Unsupported escape \\{nxt} in Git path: {raw!r}")
        try:
            return buf.decode("utf-8", errors="surrogateescape")
        except Exception as exc:
            fail(f"Unable to decode C-quoted Git path: {exc}")

    git_paths_proc = run_git_rev_parse(
        "--path-format=absolute",
        "--git-path", "objects",
        "--git-path", "refs",
        "--git-path", "packed-refs",
        "--git-path", "HEAD",
        "--git-path", "config",
    )
    if git_paths_proc.returncode != 0:
        fail(f"Unable to resolve Git metadata paths for --source-repo: {source_repo_raw}")
    git_meta_paths = [line.strip() for line in git_paths_proc.stdout.splitlines() if line.strip()]
    if len(git_meta_paths) != 5:
        fail(f"Unexpected --git-path output count ({len(git_meta_paths)}) for --source-repo: {source_repo_raw}")
    objects_path = git_meta_paths[0]
    repo_paths.extend(git_meta_paths)

    # H1.5: Read the effective config stack (system/global/local/worktree/
    # command), with active conditional includes. --local alone omits
    # config.worktree when extensions.worktreeConfig is enabled.
    try:
        cfg_proc = subprocess.run(
            ["git", "-C", source_repo_real, "config", "--includes", "--list", "--show-origin", "--null"],
            env=git_env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=False,
        )
    except FileNotFoundError:
        fail("git is required to inspect --source-repo config")
    if cfg_proc.returncode != 0:
        fail(f"Unable to inspect effective Git config for --source-repo: {source_repo_raw}")
    cfg_tokens = cfg_proc.stdout.split(b"\x00")
    if cfg_tokens[-1] != b"" or (len(cfg_tokens) - 1) % 2 != 0:
        fail("Malformed Git config origin/value output")

    def expand_config_path(value):
        # Delegate tilde and runtime-prefix interpolation to Git itself.
        # Ordinary relative paths must stay raw for audit_path_hops (including
        # '..' and intermediate symlinks). Explicit --file prevents an active
        # repository setting from overriding the synthetic default key.
        if not value.startswith(("~", "%(prefix)/")):
            return value
        proc = subprocess.run(
            ["git", "-C", source_repo_real, "config", "--file", "/dev/null",
             "--type=path", "--null", "--default", value, "--get", "tqs.auditpath"],
            env=git_env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False,
        )
        if proc.returncode != 0 or not proc.stdout.endswith(b"\x00"):
            fail("Unable to expand Git config path")
        return os.fsdecode(proc.stdout[:-1])

    for idx in range(0, len(cfg_tokens) - 1, 2):
        origin_raw = os.fsdecode(cfg_tokens[idx])
        kv_raw = os.fsdecode(cfg_tokens[idx + 1])
        origin_file = None
        if origin_raw.startswith("file:"):
            cfg_file = origin_raw[len("file:"):]
            origin_file = cfg_file if os.path.isabs(cfg_file) else os.path.join(source_repo_real, cfg_file)
            repo_paths.append(origin_file)
        if "\n" not in kv_raw:
            continue
        cfg_key, cfg_val = kv_raw.split("\n", 1)
        cfg_key_l = cfg_key.lower()
        is_include = cfg_key_l == "include.path" or (
            cfg_key_l.startswith("includeif.") and cfg_key_l.endswith(".path")
        )
        if not cfg_val or not (is_include or cfg_key_l == "core.attributesfile"):
            continue
        cfg_path = expand_config_path(cfg_val)
        if not os.path.isabs(cfg_path):
            if is_include:
                # Git resolves include.path/includeIf.path against the file
                # containing that directive, even for nested includes.
                if origin_file is None:
                    fail("Relative Git config include has no file origin")
                base_dir = os.path.dirname(origin_file)
            else:
                # git archive runs with -C at the validated repo root, and
                # core.attributesFile is relative to that cwd, not its origin.
                base_dir = source_repo_real
            cfg_path = os.path.join(base_dir, cfg_path)
        repo_paths.append(cfg_path)

    # Query Git directly for all resolved alternate object stores (including multi-level).
    try:
        co_proc = subprocess.run(
            ["git", "-C", source_repo_real, "-c", "core.quotePath=false", "count-objects", "-v"],
            env=git_env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            check=False,
        )
    except FileNotFoundError:
        fail("git is required to inspect --source-repo objects")
    if co_proc.returncode != 0:
        fail(f"Unable to inspect Git object stores for --source-repo ({source_repo_raw}): {co_proc.stderr.strip()}")

    obj_dirs_to_walk = [objects_path]
    for line in co_proc.stdout.splitlines():
        if line.startswith("alternate: "):
            alt_raw = line[len("alternate: "):]
            alt_path = unquote_git_c_path(alt_raw)
            if not alt_path:
                fail(f"Empty alternate path reported by git count-objects for {source_repo_raw}")
            repo_paths.append(alt_path)
            obj_dirs_to_walk.append(alt_path)

    # Transitive walk over info/alternates with cycle & depth bounds, auditing
    # EVERY intermediate hop of every alternate path before canonicalizing.
    visited_obj_dirs = set()
    queue = [(p, 0) for p in obj_dirs_to_walk]
    MAX_ALT_DEPTH = 16
    while queue:
        curr_obj, depth = queue.pop(0)
        if depth > MAX_ALT_DEPTH:
            fail(f"Git alternates depth exceeded {MAX_ALT_DEPTH} for --source-repo: {source_repo_raw}")
        curr_resolved, _ = audit_path_hops(curr_obj, "git-objects")
        curr_real = os.path.realpath(curr_resolved)
        repo_paths.append(curr_obj)
        repo_paths.append(curr_real)
        if curr_real in visited_obj_dirs:
            continue
        visited_obj_dirs.add(curr_real)

        for sub in ("pack", "info", os.path.join("info", "alternates")):
            sub_path = os.path.join(curr_real, sub)
            if os.path.lexists(sub_path):
                repo_paths.append(sub_path)

        alt_file = os.path.join(curr_real, "info", "alternates")
        if os.path.lexists(alt_file):
            alt_file_resolved, alt_file_exists = audit_path_hops(alt_file, "git-alternates-file")
            if not alt_file_exists or not os.path.isfile(alt_file_resolved):
                fail(f"Unreadable non-file Git alternates entry: {alt_file}")
            try:
                with open(alt_file_resolved, "r", encoding="utf-8", errors="surrogateescape") as af:
                    for raw_line in af:
                        entry = raw_line.rstrip("\r\n")
                        if not entry or entry.startswith("#"):
                            continue
                        entry = unquote_git_c_path(entry)
                        if os.path.isabs(entry):
                            alt_candidates = [entry]
                        else:
                            alt_candidates = list(dict.fromkeys([
                                os.path.join(curr_obj, entry),
                                os.path.join(curr_real, entry),
                            ]))
                        for alt_cand in alt_candidates:
                            audit_path_hops(alt_cand, "git-alternate-entry")
                            repo_paths.append(alt_cand)
                            queue.append((alt_cand, depth + 1))
            except OSError as exc:
                fail(f"Unable to read Git alternates for --source-repo ({alt_file}): {exc}")

    # First audit every collected top-level path hop-by-hop.
    for rp in dict.fromkeys(repo_paths):
        audit_path_hops(rp, "git-path")

    # H1.3 & H1.4: Exhaustive, cycle-safe, fail-closed recursive traversal of
    # ALL Git metadata and object store trees (git_dir, git_common_dir, objects,
    # refs, and every transitive alternate object store). Every directory root
    # and every symlink encountered at ANY depth is resolved hop-by-hop via
    # audit_path_hops(), rejecting transit symlinks through OUT_REAL even when
    # the final target lies outside OUT_REAL.
    walk_roots = [git_dir, git_common_dir, objects_path, git_meta_paths[1]]
    walk_roots.extend(obj_dirs_to_walk)
    walk_roots.extend(visited_obj_dirs)

    visited_dir_inodes = set()
    walk_queue = [(r, 0) for r in dict.fromkeys(walk_roots)]
    MAX_WALK_DEPTH = 32
    MAX_WALK_ENTRIES = 200000
    inspected_entries = 0

    while walk_queue:
        curr_path, depth = walk_queue.pop(0)
        if depth > MAX_WALK_DEPTH:
            fail(f"Git metadata directory depth exceeded {MAX_WALK_DEPTH} for --source-repo: {curr_path}")
        if not os.path.lexists(curr_path):
            continue

        resolved_curr, curr_exists = audit_path_hops(curr_path, "git-metadata")
        if not curr_exists:
            continue

        try:
            st_curr = os.lstat(resolved_curr)
        except OSError as exc:
            fail(f"Unable to stat Git metadata path {resolved_curr}: {exc}")

        if not stat.S_ISDIR(st_curr.st_mode):
            continue

        dir_key = (st_curr.st_dev, st_curr.st_ino)
        if dir_key in visited_dir_inodes:
            continue
        visited_dir_inodes.add(dir_key)

        try:
            with os.scandir(resolved_curr) as it:
                for entry in it:
                    inspected_entries += 1
                    if inspected_entries > MAX_WALK_ENTRIES:
                        fail(f"Git metadata entry limit ({MAX_WALK_ENTRIES}) exceeded for --source-repo: {source_repo_raw}")
                    entry_path = entry.path
                    try:
                        st_e = os.lstat(entry_path)
                    except OSError as exc:
                        fail(f"Unable to stat Git metadata entry {entry_path}: {exc}")
                    if stat.S_ISLNK(st_e.st_mode):
                        target_resolved, target_exists = audit_path_hops(entry_path, f"symlink({entry_path})")
                        if target_exists:
                            try:
                                st_t = os.lstat(target_resolved)
                            except OSError as exc:
                                fail(f"Unable to stat resolved symlink target {target_resolved}: {exc}")
                            if stat.S_ISDIR(st_t.st_mode):
                                walk_queue.append((target_resolved, depth + 1))
                    elif stat.S_ISDIR(st_e.st_mode):
                        walk_queue.append((entry_path, depth + 1))
        except OSError as exc:
            fail(f"Unable to scan Git metadata directory {resolved_curr}: {exc}")

def validate_regular_owned_file(file_path, label, expected_content=None):
    try:
        st = os.lstat(file_path)
    except FileNotFoundError:
        return False
    if stat.S_ISLNK(st.st_mode):
        fail(f"Refusing symlink {label}: {file_path}")
    if not stat.S_ISREG(st.st_mode):
        fail(f"Refusing non-regular {label}: {file_path}")
    if st.st_nlink != 1:
        fail(f"Refusing hardlinked {label} (nlink={st.st_nlink}): {file_path}")
    if st.st_uid != my_uid:
        fail(f"Refusing {label} owned by uid {st.st_uid} (expected {my_uid}): {file_path}")
    if expected_content is not None:
        flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0)
        fd = os.open(file_path, flags)
        try:
            with os.fdopen(fd, "r", encoding="utf-8", errors="strict") as f:
                actual = f.read(256)
        except Exception as exc:
            fail(f"Unable to read {label}: {exc}")
        if actual != expected_content:
            fail(f"Ownership {label} content mismatch: {file_path}")
    return True

if os.path.exists(out_real):
    st_out = os.lstat(out_real)
    if stat.S_ISLNK(st_out.st_mode) or not stat.S_ISDIR(st_out.st_mode):
        fail(f"--out-dir exists and is not a real directory: {out_real}")
    if st_out.st_uid != my_uid:
        fail(f"Refusing --out-dir owned by uid {st_out.st_uid} (expected {my_uid}): {out_real}")

    entries = os.listdir(out_real)
    marker_path = os.path.join(out_real, marker_name)
    marker_present = validate_regular_owned_file(marker_path, "ownership marker", EXPECTED_MARKER_CONTENT)
    if entries and not marker_present:
        fail(f"Refusing to reuse non-empty directory without valid ownership marker ({marker_name}): {out_real}")

    # F1 & G1: Validate managed write/delete targets inside out_real.
    manifest_path = os.path.join(out_real, manifest_name)
    validate_regular_owned_file(manifest_path, "build manifest")

    for child_name in ("src", "build"):
        child_path = os.path.join(out_real, child_name)
        if os.path.lexists(child_path):
            st_child = os.lstat(child_path)
            if stat.S_ISLNK(st_child.st_mode):
                fail(f"Refusing symlink managed subdirectory {child_name}: {child_path}")
            if not stat.S_ISDIR(st_child.st_mode):
                fail(f"Refusing non-directory managed path {child_name}: {child_path}")
            if st_child.st_uid != my_uid:
                fail(f"Refusing managed subdirectory {child_name} owned by uid {st_child.st_uid} (expected {my_uid}): {child_path}")
            child_real = os.path.realpath(child_path)
            for root in protected_roots:
                if paths_intersect(child_real, root):
                    fail(f"Managed subdirectory {child_name} intersects protected root ({root}): {child_real}")

sys.stdout.write(out_real)
PY
)" || exit 1

if [[ "$VALIDATE_OUT_DIR_ONLY" -eq 1 ]]; then
  printf 'VALID_OUT_DIR=%s\n' "$OUT_REAL"
  exit 0
fi

case "$(uname -s)" in
  Linux) ;;
  *) die "build-candidate-linux.sh must run on Linux (gcc-14/g++-14)." ;;
esac

if [[ -z "$CMAKE_BIN" ]]; then
  if [[ -x "/opt/tqs-toolchain/cmake-4.1.1-linux-x86_64/bin/cmake" ]]; then
    CMAKE_BIN="/opt/tqs-toolchain/cmake-4.1.1-linux-x86_64/bin/cmake"
  else
    CMAKE_BIN="$(command -v cmake || true)"
  fi
fi
[[ -x "$CMAKE_BIN" ]] || die "cmake binary not found; pass --cmake <path>"

CC="${CC:-gcc-14}"
CXX="${CXX:-g++-14}"
command -v "$CC" >/dev/null 2>&1 || die "C compiler not found: $CC"
command -v "$CXX" >/dev/null 2>&1 || die "C++ compiler not found: $CXX"
command -v patch >/dev/null 2>&1 || die "patch is required"
command -v git >/dev/null 2>&1 || die "git is required"

# Verify all 17 native patch files and SHA256 digests before touching source.
declare -a PATCH_SPECS=(
  "$TQS_UPSTREAM_PATCH_RECONNECT_PATH:$TQS_UPSTREAM_PATCH_RECONNECT_SHA256"
  "$TQS_UPSTREAM_PATCH_COMPILER_PATH:$TQS_UPSTREAM_PATCH_COMPILER_SHA256"
  "$TQS_UPSTREAM_PATCH_GAME_ACCESS_PATH:$TQS_UPSTREAM_PATCH_GAME_ACCESS_SHA256"
  "$TQS_UPSTREAM_PATCH_CARD_WIRE_PATH:$TQS_UPSTREAM_PATCH_CARD_WIRE_SHA256"
  "$TQS_UPSTREAM_PATCH_CARD_WIRE_SNAPSHOT_PATH:$TQS_UPSTREAM_PATCH_CARD_WIRE_SNAPSHOT_SHA256"
  "$TQS_UPSTREAM_PATCH_CLIENT_SOCKET_STREAM_PATH:$TQS_UPSTREAM_PATCH_CLIENT_SOCKET_STREAM_SHA256"
  "$TQS_UPSTREAM_PATCH_SOCKET_LIFECYCLE_PATH:$TQS_UPSTREAM_PATCH_SOCKET_LIFECYCLE_SHA256"
  "$TQS_UPSTREAM_PATCH_PACKET_VALIDATION_PATH:$TQS_UPSTREAM_PATCH_PACKET_VALIDATION_SHA256"
  "$TQS_UPSTREAM_PATCH_TCP_NO_DELAY_PATH:$TQS_UPSTREAM_PATCH_TCP_NO_DELAY_SHA256"
  "$TQS_UPSTREAM_PATCH_ROUTER_REQUEST_PATH:$TQS_UPSTREAM_PATCH_ROUTER_REQUEST_SHA256"
  "$TQS_UPSTREAM_PATCH_RPC_WIRE_PATH:$TQS_UPSTREAM_PATCH_RPC_WIRE_SHA256"
  "$TQS_UPSTREAM_PATCH_MAIN_SHUTDOWN_PATH:$TQS_UPSTREAM_PATCH_MAIN_SHUTDOWN_SHA256"
  "$TQS_UPSTREAM_PATCH_ROUTER_BINDING_PATH:$TQS_UPSTREAM_PATCH_ROUTER_BINDING_SHA256"
  "$TQS_UPSTREAM_PATCH_TASK_OWNERSHIP_PATH:$TQS_UPSTREAM_PATCH_TASK_OWNERSHIP_SHA256"
  "$TQS_UPSTREAM_PATCH_REGISTRY_OWNERSHIP_PATH:$TQS_UPSTREAM_PATCH_REGISTRY_OWNERSHIP_SHA256"
  "$TQS_UPSTREAM_PATCH_BOT_NAMES_PATH:$TQS_UPSTREAM_PATCH_BOT_NAMES_SHA256"
  "$TQS_UPSTREAM_PATCH_ROOM_PASSWORD_SANITIZE_PATH:$TQS_UPSTREAM_PATCH_ROOM_PASSWORD_SANITIZE_SHA256"
)

for spec in "${PATCH_SPECS[@]}"; do
  rel="${spec%%:*}"
  expected="${spec##*:}"
  full="$DEPLOY_DIR/$rel"
  [[ -f "$full" ]] || die "Missing native patch: $full"
  printf '%s  %s\n' "$expected" "$full" | sha256sum -c --status || die "Patch digest mismatch: $rel"
done

# Safe to create/mark the validated candidate directory atomically (never shell `>`).
mkdir -p "$OUT_REAL"
python3 - "$OUT_REAL" "$OWNER_MARKER" <<'PY'
import os
import secrets
import stat
import sys

out_real, marker_name = sys.argv[1:3]
target = os.path.join(out_real, marker_name)
if os.path.lexists(target):
    st = os.lstat(target)
    if stat.S_ISLNK(st.st_mode) or not stat.S_ISREG(st.st_mode) or st.st_nlink != 1:
        sys.stderr.write(f"ERROR: Unsafe existing ownership marker: {target}\n")
        sys.exit(1)

tmp_name = f".{marker_name}.tmp.{os.getpid()}.{secrets.token_hex(6)}"
tmp_path = os.path.join(out_real, tmp_name)
flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0)
fd = os.open(tmp_path, flags, 0o600)
try:
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write("schemaVersion=1\ncreatedBy=build-candidate-linux.sh\n")
    os.replace(tmp_path, target)
except Exception:
    try:
        os.unlink(tmp_path)
    except OSError:
        pass
    raise
PY

SRC_DIR="$OUT_REAL/src"
BUILD_DIR="$OUT_REAL/build"

if [[ -n "$SOURCE_REPO" ]]; then
  # Defense-in-depth (H1.3): Verify exact pinned commit and archive it into a
  # fresh temporary tar BEFORE deleting any existing src/build directories.
  actual_source="$(git -C "$SOURCE_REPO" rev-parse --verify "${FREEKILL_ASIO_SOURCE_COMMIT}^{commit}")"
  [[ "$actual_source" == "$FREEKILL_ASIO_SOURCE_COMMIT" ]] || die "Resolved commit mismatch: $actual_source"
  TMP_ARCHIVE="$(mktemp "$OUT_REAL/.src-archive.tar.XXXXXX")"
  trap 'rm -f -- "$TMP_ARCHIVE"' EXIT
  git -C "$SOURCE_REPO" archive --format=tar --output="$TMP_ARCHIVE" "$FREEKILL_ASIO_SOURCE_COMMIT"
  [[ -s "$TMP_ARCHIVE" ]] || die "Empty git archive produced for $FREEKILL_ASIO_SOURCE_COMMIT"
  rm -rf "$SRC_DIR" "$BUILD_DIR"
  mkdir -p "$SRC_DIR"
  tar -xf "$TMP_ARCHIVE" -C "$SRC_DIR"
  rm -f -- "$TMP_ARCHIVE"
  trap - EXIT
else
  rm -rf "$SRC_DIR" "$BUILD_DIR"
  mkdir -p "$SRC_DIR"
  git clone --no-tags "$FREEKILL_ASIO_SOURCE_URL" "$SRC_DIR"
  git -C "$SRC_DIR" fetch --depth 1 origin "$FREEKILL_ASIO_SOURCE_COMMIT" >/dev/null 2>&1 || \
    git -C "$SRC_DIR" fetch origin "$FREEKILL_ASIO_SOURCE_COMMIT"
  git -C "$SRC_DIR" checkout --detach "$FREEKILL_ASIO_SOURCE_COMMIT" >/dev/null
  actual_source="$(git -C "$SRC_DIR" rev-parse HEAD)"
  [[ "$actual_source" == "$FREEKILL_ASIO_SOURCE_COMMIT" ]] || die "Resolved commit mismatch: $actual_source"
fi

# Generate embedded admin API help header.
python3 - "$SRC_DIR/src/server/admin/api_help.html" "$SRC_DIR/src/server/admin/api_help_embed.inc" <<'PY'
from pathlib import Path
import sys
source = Path(sys.argv[1]).read_bytes()
target = Path(sys.argv[2])
values = [', '.join(f'0x{byte:02x}' for byte in source[i:i + 16]) for i in range(0, len(source), 16)]
target.write_text(',\n'.join(values) + '\n', encoding='ascii')
PY

for spec in "${PATCH_SPECS[@]}"; do
  rel="${spec%%:*}"
  full="$DEPLOY_DIR/$rel"
  patch --dry-run --batch --forward -p1 -d "$SRC_DIR" < "$full" >/dev/null || \
    die "Patch failed dry-run: $rel"
  patch --batch --forward -p1 -d "$SRC_DIR" < "$full" >/dev/null
done

"$CMAKE_BIN" -S "$SRC_DIR" -B "$BUILD_DIR" \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_C_COMPILER="$CC" \
  -DCMAKE_CXX_COMPILER="$CXX"
"$CMAKE_BIN" --build "$BUILD_DIR" --parallel "$BUILD_JOBS"

BIN="$BUILD_DIR/freekill-asio"
[[ -x "$BIN" ]] || die "Candidate build did not produce $BIN"
BIN_SHA256="$(sha256sum "$BIN" | awk '{print $1}')"
COMPILER_VER="$("$CXX" --version | head -n 1)"
CMAKE_VER="$("$CMAKE_BIN" --version | head -n 1)"
MANIFEST_PATH="$OUT_REAL/$MANIFEST_NAME"

python3 - "$OUT_REAL" "$MANIFEST_NAME" "$DEPLOY_DIR" "$BIN_SHA256" "$FREEKILL_ASIO_SOURCE_COMMIT" "$COMPILER_VER" "$CMAKE_VER" "${PATCH_SPECS[@]}" <<'PY'
import datetime
import hashlib
import json
import os
import secrets
import stat
import sys

out_real, manifest_name, deploy_dir, bin_sha, commit, compiler_ver, cmake_ver = sys.argv[1:8]
specs = sys.argv[8:]
target = os.path.join(out_real, manifest_name)
if os.path.lexists(target):
    st = os.lstat(target)
    if stat.S_ISLNK(st.st_mode) or not stat.S_ISREG(st.st_mode) or st.st_nlink != 1:
        sys.stderr.write(f"ERROR: Unsafe existing manifest path: {target}\n")
        sys.exit(1)

patches = []
for spec in specs:
    rel, _expected = spec.split(":", 1)
    full = os.path.join(deploy_dir, rel)
    digest = hashlib.sha256(open(full, "rb").read()).hexdigest()
    patches.append({"path": rel, "sha256": digest})

manifest = {
    "schemaVersion": 1,
    "binaryPath": "build/freekill-asio",
    "binarySha256": bin_sha,
    "upstreamAsioCommit": commit,
    "patches": patches,
    "compilerVersion": compiler_ver,
    "cmakeVersion": cmake_ver,
    "builtAtUtc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
}

tmp_name = f".{manifest_name}.tmp.{os.getpid()}.{secrets.token_hex(6)}"
tmp_path = os.path.join(out_real, tmp_name)
flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0)
fd = os.open(tmp_path, flags, 0o644)
try:
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    os.replace(tmp_path, target)
except Exception:
    try:
        os.unlink(tmp_path)
    except OSError:
        pass
    raise
PY

printf '\nIsolated Linux candidate build complete (production root untouched).\n'
printf 'Binary:   %s\n' "$BIN"
printf 'SHA256:   %s\n' "$BIN_SHA256"
printf 'Manifest: %s\n' "$MANIFEST_PATH"
printf 'Commit:   %s\n' "$FREEKILL_ASIO_SOURCE_COMMIT"
printf 'Compiler: %s\n' "$COMPILER_VER"
printf 'CMake:    %s\n' "$CMAKE_VER"
printf 'Next (isolated netns probe):\n'
printf '  unshare -rn -- bash -c '\''ip link set lo up && node %s/qa/room-password-live-probe.mjs --binary %s --sql-dir %s --build-manifest %s --report %s/m6-linux-probe-report.json'\''\n' \
  "$DEPLOY_DIR" "$BIN" "$SRC_DIR" "$MANIFEST_PATH" "$OUT_REAL"
