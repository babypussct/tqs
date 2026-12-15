import hashlib
import unittest

from calibration import EVIDENCE
from native_room import ROOM_SHA, room_client
from worker_gate import validate_start


class WorkerGateTest(unittest.TestCase):
    def test_bound_event(self):
        self.assertEqual(validate_start(b'WORKER_START 2 1 123\n', 2, 1), 123)

    def test_wrong_ancestry_or_duplicate(self):
        event = b'WORKER_START 2 1 123\n'
        for data in (event*2, b'', event[:-1], b'WORKER_START 2 1 0\n'):
            with self.assertRaises(ValueError):
                validate_start(data, 2, 1)
        for ids in ((1, 2), (3, 1), (2, 3)):
            with self.assertRaises(ValueError):
                validate_start(event, *ids)

    def test_room_boundary(self):
        source = (EVIDENCE.parent.parent/'smartai-modular-m3a2-preflight/native-twelve-client.mjs').read_bytes()
        program = room_client(source)
        self.assertEqual(hashlib.sha256(program).hexdigest(), ROOM_SHA)
        self.assertNotIn(b'notify(host.socket, "StartGame")', program)
        self.assertNotIn(b'notify(guest.socket, "Ready")', program)
        for changed in (source+source, b'notify(host.socket, "StartGame")'+source, b''):
            with self.assertRaises(ValueError):
                room_client(changed)
