import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import authority
from binding_authority import BindingAuthority


class BindingAuthorityTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        for name in ('db', 'audit'):
            (root/name).mkdir(mode=0o700)
        self.store = BindingAuthority.provision(root/'db'/'state', root/'audit'/'log')

    def child(self, action, where):
        command = [sys.executable, '-B', __file__, str(self.store.db), str(self.store.audit),
                   self.store.genesis, action, where]
        return subprocess.run(command, timeout=20).returncode

    def test_ordered_custody_and_reopen(self):
        for count in (1, 2):
            report = self.store.run_fixture()
            reopened = BindingAuthority(self.store.db, self.store.audit, self.store.genesis)
            self.assertEqual(report['structurally_complete'], count)
            self.assertEqual(reopened.status()['synthetic_charges'], count)
            self.assertEqual(reopened.status()['terminal_records'], count)
            self.assertEqual(reopened.status()['native_attempts'], 0)
            self.assertFalse(self.store.stage.exists())
        self.assertEqual(len(list(self.store.raw.iterdir())), 8)

    def test_crash_after_durable_charge(self):
        self.assertEqual(self.child('START', 'after'), 75)
        status = self.store.status()
        self.assertEqual((status['phase'], status['synthetic_charges']), ('BLOCKED', 1))
        with self.assertRaises(authority.Denied):
            self.store.run_fixture()
        self.assertFalse(self.store.stage.exists())

    def test_crash_after_durable_stage_proof(self):
        self.assertEqual(self.child('INTENT', 'after'), 75)
        self.assertEqual(self.store.status()['phase'], 'BLOCKED')
        self.assertTrue(self.store.stage.exists())
        with self.assertRaises(authority.Denied):
            self.store.run_fixture()

    def test_crash_between_db_and_audit(self):
        self.assertEqual(self.child('START', 'before'), 75)
        with self.assertRaises(authority.Denied):
            self.store.status()

    def test_lost_terminal_ack_replays_once(self):
        self.assertEqual(self.child('TERMINAL', 'after'), 75)
        self.assertEqual(self.store.status()['terminal_records'], 1)
        self.assertEqual(self.store.run_fixture()['structurally_complete'], 2)

    def test_raw_tamper_blocks_next_charge(self):
        self.store.run_fixture()
        next(self.store.raw.glob('*.log')).write_bytes(b'tampered')
        before = self.store.audit.read_bytes()
        with self.assertRaises(ValueError):
            self.store.run_fixture()
        self.assertEqual(self.store.audit.read_bytes(), before)

    def test_boot_change_blocks_reopen(self):
        with patch('binding_authority.boot_identity', return_value='0'*64):
            with self.assertRaises(authority.Denied):
                self.store.run_fixture()


if __name__ == '__main__':
    db, audit, genesis, action, where = sys.argv[1:]
    store = BindingAuthority(Path(db), Path(audit), genesis)
    real_append = authority.append

    def interrupt(log, record):
        if json.loads(record)['action'] == action:
            if where == 'after':
                real_append(log, record)
            os._exit(75)
        real_append(log, record)

    authority.append = interrupt
    store.run_fixture()
    raise AssertionError('crash point missed')
