"""D11 natural lane. Only a journalled, registered attempt may release StartGame."""
import hashlib
import json
import os
import re
import select
import time
from contextlib import closing
import native_backup
from darwin import Observer

import measured_room
import native_measurement as measure
import native_room
from darwin import LifecycleGuard
from execution_inputs import fail
from native_workload import workload
from tree_probe import collector

START = b'  notify(guest.socket, "Ready");'
DRAW = b'  console.log(JSON.stringify({ status: "PASS", stage: "seven seats v1 draw" }));'
DONE = b'  console.log(JSON.stringify({status:"PASS", stage:"bounded skill fixture GameOver"}));'
CUTOFF = b"""  a.verify(); b.verify();
  fs.writeSync(1, 'C');
  gate();
  console.log('GAMEOVER_VERIFIED');"""


def program(source):
    for marker in (START, DRAW, DONE):
        fail(source.count(marker) == 1, 'ambiguous game markers')
    # All waits and packets are unchanged. stdout contains only the barrier bytes
    # on the success path until both GameOver notifications have arrived.
    login = b'  const host = await login(30,'
    fail(source.count(login) == 1, 'ambiguous login')
    opening = measured_room.GATE.replace(b"'R'", b"'L'")
    return (source.replace(login, opening+login)
            .replace(START, b"  fs.writeSync(1, 'R'); gate();\n"+START)
            .replace(DRAW, b'').replace(DONE, CUTOFF))


def wait_ready(log, worker, client, native):
    deadline = time.monotonic()+155
    with log.open('rb') as stream:
        pending = b''
        while time.monotonic() < deadline:
            fail(client.poll() is None and native.poll() is None, 'premature game exit')
            pending += stream.read()
            complete, _, pending = pending.rpartition(b'\n')
            fail(len(pending) < 1024*1024 and b'stack traceback' not in complete, 'worker initialization failed')
            markers = re.findall(rb'\[TQS_QA_MEASUREMENT_READY\] worker_pid=(\d+)', complete)
            if markers:
                fail(markers == [str(worker).encode()], 'invalid measurement readiness')
                return
            time.sleep(.003)
    raise TimeoutError('no decision barrier')


class Game(measured_room.MeasuredRoom):
    success = b'GAMEOVER_VERIFIED'

    def __init__(self, journal, token, register, monitor):
        super().__init__(journal)
        self.token = token
        self.register = register
        self.monitor = monitor

    def program(self, source):
        code = program(source)
        self.digest = hashlib.sha256(code).hexdigest()
        fail(self.digest == PROGRAM_SHA, 'generated game program changed')
        return code

    def send(self, client, program):
        fail(select.select([client.stdout], [], [], 15)[0] and client.stdout.read(1)==b'L', 'no client gate')
        observer = Observer()
        row, path = observer.read(client.pid)
        fail(row.parent_pid==os.getpid() and path==os.fsencode(self.node), 'client identity')
        self.client_queue = select.kqueue()
        self.client_guard = LifecycleGuard(self.client_queue, [client.pid])
        native_backup.save(self.journal.with_name('client'),dict(process=observer.identity(row),path=str(self.node)))
        self.backup.sendall(b'C')
        fail(self.backup.recv(1)==b'G', 'client handoff')
        fail(client.stdin.write(b'G')==1, 'login release')

    def registered(self, root, expected, observer, native, client, pid):
        fail(select.select([client.stdout], [], [], 35)[0] and client.stdout.read(1) == b'R',
             'game client not ready')
        path = self.journal.with_name('registry')
        registry, paths = measure.register(observer, root, expected, native, client, pid, self.node,
                                           native_room.NODE_SHA, self.token, path)
        fail(json.loads(path.read_bytes()) == registry, 'registry drift')
        self.digest_reg = collector()['digest'](registry)
        self.monitor()
        self.register(self.digest_reg)
        fail(client.stdin.write(b'G') == 1, 'failed game release')
        log = root/'boot.log'
        wait_ready(log, pid, client, native)
        ack = root/'qa_packages/tqs_qa/measurement-ack'
        self.raw = measure.capture(observer, registry, paths, lambda: ack.touch(mode=0o600, exist_ok=False),
                                   client.stdout.fileno(), 150)
        fail(client.stdin.write(b'G') == 1, 'failed client shutdown')
        self.monitor()
        self.raw['decision'] = measure.decision(log.read_text(errors='replace'), pid)
        self.metrics = measure.verify(self.raw, self.digest_reg, self.token, measure.GAME, registry['executables'])

    def finish(self):
        super().finish()
        with closing(self.client_queue):
            self.client_guard.finish()

    def evidence(self, root):
        log = (root/'boot.log').read_text(errors='replace')
        fail(log.count('[TQS_QA_SEVEN_NATURAL] START seats=7 robots=5') == 1, 'missing seven-seat fixture')
        info = workload(log)
        native, _, worker = self.raw['registry']['events']
        fail(self.raw['decision'] == measure.decision(log, worker['pid']), 'decision changed after cutoff')
        fail(native['pid'] == self.terminal['native_pid'], 'accounting identity')
        final_cpu = sum(row['own_cpu_ns'] for row in self.raw['samples'][-1]['processes'])
        fail((self.terminal['tree_user_us']+self.terminal['tree_system_us']+4)*1000 >= final_cpu,
             'terminal CPU excludes measured CPU')
        return dict(raw=self.raw, registry_digest=self.digest_reg, terminal=self.terminal,
                    client=self.digest, workload=info, gameover=True, metrics=vector(self.raw, self.metrics, self.terminal))


def vector(raw, metrics, terminal):
    return dict(decision_wall_us=raw['decision']['wall_ns']/1000,
                decision_cpu_us=raw['decision']['cpu_ns']/1000,
                tree_baseline_rss_bytes=metrics['baseline_rss_bytes'],
                tree_peak_rss_bytes=metrics['sampled_peak_rss_bytes'],
                tree_rss_delta_bytes=metrics['rss_delta_bytes'],
                **{k:terminal[k] for k in ('legacy_cpu_seconds','tree_cpu_seconds','native_peak_rss_bytes')})


PROGRAM_SHA = '6be94844404fbfa1e2f4f7a232fd30b58d6d1a9e82d28003734fb42911897e2e'
