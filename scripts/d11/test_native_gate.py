"""The launcher must never exec on EOF or on a shutdown request."""
import subprocess
import sys
import unittest

from native_boot import LAUNCH


class GateTest(unittest.TestCase):
    def launch(self, data):
        result = subprocess.run([sys.executable, '-I', '-S', '-B', '-c', LAUNCH, '/usr/bin/true'],
                                input=data, capture_output=True, timeout=5)
        self.assertEqual(result.stdout, b'launcher-ready\n')
        return result.returncode

    def test_supervisor_lost(self):
        self.assertEqual(self.launch(b''), 73)

    def test_cleanup_is_not_release(self):
        self.assertEqual(self.launch(b'quit\n'), 73)

    def test_release(self):
        self.assertEqual(self.launch(b'G'), 0)
