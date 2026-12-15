"""Kill only the disposable controller, retaining an independent supervisor."""
import json
import signal
import subprocess
import sys
from pathlib import Path

from execution_inputs import fail
from native_boot import free_ports

BOOT = Path(__file__).with_name('native_boot.py').resolve()
CONTROLLER = """
import subprocess, sys
supervisor = subprocess.Popen([sys.executable, '-B', sys.argv[1], '--controller-loss'],
                              start_new_session=True, stdin=subprocess.PIPE)
sys.exit(supervisor.wait())
"""


def run():
    normal = json.loads(subprocess.check_output([sys.executable, '-B', str(BOOT)]))
    with subprocess.Popen([sys.executable, '-B', '-c', CONTROLLER, str(BOOT)],
                          stdout=subprocess.PIPE, text=True) as controller:
        fail(controller.stdout.readline() == 'READY\n', 'supervisor not ready')
        controller.kill()
        fail(controller.wait(timeout=5) == -signal.SIGKILL, 'expected controller loss')
        # The supervisor retains the output pipe until cleanup completes.
        recovered = json.loads(controller.stdout.read())
    free_ports()
    fail(normal['controller_loss'] is False and recovered == dict(normal, controller_loss=True)
         and recovered['cleanup'] and recovered['pre_exec_registration'], 'recovery mismatch')
    return dict(normal=normal, controller_sigkill=recovered)


if __name__ == '__main__':
    print(json.dumps(run(), sort_keys=True))
