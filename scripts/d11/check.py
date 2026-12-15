"""Run the macOS probe acceptance checks and emit only sanitized evidence."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from authority import Authority
import calibration
import execution_inputs
import generated_inputs
import native_stage_contract
from darwin import OBSERVER
import tree_probe
from probe import Usage
import ctypes as c

HERE = Path(__file__).resolve().parent


def check_layout():
    # Compile assertions against the installed SDK. No executable is produced.
    fields = {"user": "user_time", "system": "system_time", "rss": "resident_size",
              "start": "proc_start_abstime", "exit": "proc_exit_abstime",
              "child_user": "child_user_time", "child_system": "child_system_time"}
    code = ["#include <sys/resource.h>", "#include <stddef.h>",
            '_Static_assert(RUSAGE_INFO_V1 == 1, "flavor");',
            f'_Static_assert(sizeof(struct rusage_info_v1) == {c.sizeof(Usage)}, "size");']
    for field, native in fields.items():
        code.append(f'_Static_assert(offsetof(struct rusage_info_v1, ri_{native}) == '
                    f'{getattr(Usage, field).offset}, "{field}");')
    subprocess.run(["/usr/bin/clang", "-std=c11", "-Werror", "-x", "c", "-fsyntax-only", "-"],
                   input="\n".join(code).encode(), check=True)
    return {"size": c.sizeof(Usage), "offsets_checked": len(fields)}


def smoke():
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder).resolve()
        for name in ("db", "audit"):
            (root/name).mkdir(mode=0o700)
        authority = Authority.provision(root/"db"/"state", root/"audit"/"history")
        authority.launch(authority.reserve("probe-1"))
        state = authority.status()
        if state.phase != "IDLE" or state.available != 1:
            raise RuntimeError("probe not reconciled")
        rows = [json.loads(line) for line in authority.audit.read_text().splitlines()]
        sample = rows[-1]["observation"]
        ratio = sample["numerator"], sample["denominator"]
        return dict(actions=[row["action"] for row in rows[1:]], timebase=ratio,
                    live_cpu_ns=sample["ticks"] * ratio[0] // ratio[1],
                    terminal_cpu_ns=sample["wait_ns"])


def tree_smoke():
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder).resolve()
        for name in ("db", "audit"):
            (root/name).mkdir(mode=0o700)
        store = Authority.provision(root/"db"/"state", root/"audit"/"history")
        for slot, interval in (("probe-1", 20), ("probe-2", 10)):
            store.launch_tree(store.reserve(slot), interval)
        state = store.status()
        if (state.phase != "IDLE" or state.available or len(state.reports) != 2
                or list((root/"db").iterdir()) != [store.db]):
            raise RuntimeError("incomplete tree replay")
        return list(state.reports.values())


if __name__ == "__main__":
    if sys.platform != "darwin":
        raise SystemExit("requires macOS and Command Line Tools")
    layout = check_layout()
    suite = unittest.defaultTestLoader.discover(str(HERE))
    names = sorted(test.id() for module in suite for group in module for test in group)
    result = unittest.TextTestRunner().run(suite)
    if (not result.wasSuccessful() or not result.testsRun or result.skipped
            or result.testsRun != len(names)):
        raise SystemExit(1)
    print(json.dumps(dict(scope="D11_LOCAL_SANDBOX_ONLY", sdk=layout, passed=result.testsRun,
                          tests=names, smoke=smoke(), tree=tree_smoke(), calibration=calibration.preflight(),
                          execution_inputs=execution_inputs.stage_rehearsal(),
                          generated_inputs=generated_inputs.rehearsal(),
                          native_stage_contract=native_stage_contract.rehearsal(),
                          external=dict(observer=OBSERVER, collector_v3=calibration.V3,
                                        lua=tree_probe.LUA_SHA, clock_module=tree_probe.MODULE_SHA),
                          native_attempts=0, coverage_credit=0,
                          equivalence_credit=0, sources={
                              path.name: hashlib.sha256(path.read_bytes()).hexdigest()
                              for path in sorted(HERE.iterdir()) if path.suffix in (".py", ".lua", ".c")}), indent=2, sort_keys=True))
