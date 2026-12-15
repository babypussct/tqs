"""End-to-end measurement rehearsal at the room boundary, before StartGame."""
import hashlib
import json
import os
import secrets
import select
import subprocess

from execution_inputs import fail
import native_measurement as measure
import native_room
from tree_probe import collector

GATE = b"""
  const fs = await import('node:fs');
  function gate() {
    const input = Buffer.alloc(1);
    if (fs.readSync(0, input, 0, 1) !== 1 || input[0] !== 71) throw Error('gate closed');
  }
  fs.writeSync(1, 'R');
  gate();
"""
END = b"""
  await delay(120);
  fs.writeSync(1, 'C');
  gate();
"""


class MeasuredRoom(native_room.Room):
    accounting = True

    def program(self, source):
        program = super().program(source)
        marker = b'  for (let i2 = 0; i2 < 5; i2++) {'
        end = b'  console.log("ROOM_READY");'
        fail(program.count(marker) == program.count(end) == 1, 'ambiguous room markers')
        program = program.replace(marker, GATE+marker).replace(end, END+end)
        self.digest = hashlib.sha256(program).hexdigest()
        fail(self.digest == '8b8b4db6048fa976e4dc9e490aa71ec556f4de0cf52bd52f0384da2a267d0999',
             'measured room program drift')
        return program

    def launch(self, root, env, program):
        return subprocess.Popen([str(self.node), '--input-type=module', '-e', program], cwd=root,
                                env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, start_new_session=True, bufsize=0)

    def send(self, client, program):
        # The program is supplied via -e, leaving stdin for the two barriers.
        pass

    def registered(self, root, expected, observer, native, client, pid):
        fail(select.select([client.stdout], [], [], 25)[0] and client.stdout.read(1) == b'R',
             'missing room readiness')
        token = secrets.token_hex(32)
        path = self.journal.with_name('registry')
        registry, paths = measure.register(observer, root, expected, native, client, pid, self.node,
                                           native_room.NODE_SHA, token, path)
        self.digest_reg = collector()['digest'](json.loads(path.read_bytes()))
        self.raw = measure.capture(observer, registry, paths, lambda: client.stdin.write(b'G'),
                                   client.stdout.fileno(), 10)
        client.stdin.write(b'G')
        self.metrics = measure.verify(self.raw, self.digest_reg, token, measure.ROOM, registry['executables'])


def run():
    result, room = native_room.run(MeasuredRoom)
    samples = room.raw['samples']
    result.update(scope='PRE_GAME_ROOM_MEASUREMENT', sample_count=len(samples),
                  max_gap_ns=max(b['end_ns']-a['end_ns'] for a,b in zip(samples, samples[1:])),
                  metrics=room.metrics, registration_digest=room.digest_reg,
                  raw=room.raw, terminal=room.terminal)
    return result


if __name__ == '__main__':
    os.umask(0o077)
    print(json.dumps(run(), sort_keys=True))
