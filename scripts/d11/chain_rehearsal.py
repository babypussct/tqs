"""Run the production-shaped calibration chain until registration, decline the game."""
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import time

import native_backup
import native_boot
import native_game
from execution_inputs import source_inventory, fail
from tree_probe import absent


class Refusal(Exception):
    pass


def supervise(base, crash):
    root = base/'stage'
    root.mkdir(mode=0o700)
    sources, expected, _ = source_inventory()
    native_boot.prepare(root, sources, expected)

    def decline(registry):
        native_backup.save(base/'refusal',dict(registry=registry))
        if crash == 'room':
            os.kill(os.getpid(),signal.SIGKILL)
        raise Refusal()

    room = native_game.Game(base/'worker','b'*64,decline,lambda:None)
    try:
        with native_backup.custody(base,room) as handoff:
            def pre_release(chain, record):
                handoff(chain,record)
                if crash=='native':
                    os.kill(os.getpid(),signal.SIGKILL)

            channel = room.backup
            class Interrupt:
                def sendall(self,action):
                    self.action=action
                    channel.sendall(action)

                def recv(self,size):
                    reply=channel.recv(size)
                    if reply==b'G' and {b'C':'client',b'W':'worker'}[self.action]==crash:
                        os.kill(os.getpid(),signal.SIGKILL)
                    return reply

            room.backup=Interrupt()
            native_boot.start(root, expected, None, handoff=pre_release, room=room)
    except Refusal:
        return
    raise RuntimeError('game release must be denied')


def run(crash):
    base = Path(tempfile.mkdtemp(prefix='d11-measured-chain-')).resolve()
    child = subprocess.run([sys.executable,'-B',__file__,str(base),crash], start_new_session=True)
    fail(child.returncode == (-signal.SIGKILL if crash!='decline' else 0), 'unexpected supervisor status')
    end = time.monotonic()+100
    while not (base/'backup-exit').exists() and time.monotonic()<end:
        time.sleep(.05)
    exit_record = json.loads((base/'backup-exit').read_bytes())
    members = json.loads((base/'backup-native').read_bytes())['members']
    if crash!='native':
        members.append(json.loads((base/'backup-client').read_bytes()))
    if crash not in ('native','client'):
        members.append(json.loads((base/'backup-worker').read_bytes()))
    if crash in ('room','decline'):
        registry = json.loads((base/'registry').read_bytes())
        fail(json.loads((base/'refusal').read_bytes())['registry']==native_game.collector()['digest'](registry),
             'registration refusal mismatch')
    pids = [r['pid'] for r in members]
    fail(exit_record==dict(absent=pids,disconnected=True) and all(absent(p) for p in pids), 'live or unowned PID')
    fail(b'[TQS_QA_SEVEN_NATURAL] START' not in (base/'stage/boot.log').read_bytes(), 'unexpected game start')
    native_boot.free_ports()
    shutil.rmtree(base)
    return dict(scope='BEFORE_GAME', crash=crash, absent=len(pids), cleanup=not base.exists(),
                client=native_game.PROGRAM_SHA, calibration_attempts=0)


if __name__ == '__main__':
    os.umask(0o077)
    if len(sys.argv)==3:
        supervise(Path(sys.argv[1]),sys.argv[2])
    else:
        print(json.dumps([run(p) for p in ('native','client','worker','room','decline')],sort_keys=True))
