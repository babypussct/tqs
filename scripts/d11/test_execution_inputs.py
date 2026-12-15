"""Offline regression checks for staged static input binding."""
import os
from pathlib import Path
import tempfile
import unittest

import execution_inputs as inputs


class ExecutionInputTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        (self.root/'bin').mkdir()
        self.path = self.root/'bin/native'
        self.path.write_bytes(b'fixture')
        self.path.chmod(0o700)
        self.expected = {'bin/native': inputs.fingerprint(self.path)[0]}

    def test_exact_stage_and_recheck(self):
        proof = inputs.verify_stage(self.root, self.expected)
        self.assertEqual(proof['count'], 1)
        self.assertEqual(inputs.verify_stage(self.root, self.expected, proof), proof)

    def test_tampered_missing_extra_and_permissions(self):
        for action in ('bytes', 'extra', 'directory', 'missing', 'mode', 'writable'):
            with self.subTest(action=action):
                if action == 'bytes':
                    self.path.write_bytes(b'changed')
                elif action == 'extra':
                    (self.root/'extra').touch()
                elif action == 'directory':
                    (self.root/'extra-dir').mkdir()
                elif action == 'missing':
                    self.path.unlink()
                elif action == 'mode':
                    self.path.chmod(0o600)
                else:
                    self.path.chmod(0o722)
                with self.assertRaises(ValueError):
                    inputs.verify_stage(self.root, self.expected)
                (self.root/'extra').unlink(missing_ok=True)
                if (self.root/'extra-dir').exists():
                    (self.root/'extra-dir').rmdir()
                self.path.write_bytes(b'fixture')
                self.path.chmod(0o700)

    def test_symlink_hardlink_and_same_byte_replacement(self):
        proof = inputs.verify_stage(self.root, self.expected)
        original = self.path.rename(self.root.parent/('d11-' + self.root.name))
        self.addCleanup(original.unlink, missing_ok=True)
        self.path.symlink_to(original)
        with self.assertRaises(ValueError):
            inputs.verify_stage(self.root, self.expected)
        self.path.unlink()
        os.link(original, self.path)
        with self.assertRaises(ValueError):
            inputs.verify_stage(self.root, self.expected)
        self.path.unlink()
        self.path.write_bytes(b'fixture')
        self.path.chmod(0o700)
        with self.assertRaises(ValueError):
            inputs.verify_stage(self.root, self.expected, proof)

    def test_real_source_inventory_covers_runner_inputs(self):
        sources, expected, reviewed = inputs.source_inventory()
        self.assertEqual(set(sources), set(expected))
        self.assertEqual(set(expected), set(reviewed))
        for name in ('packages/init.sql', 'server/init.sql', 'server/gamedb_init.sql',
                     'audit/card-wire-native-deck-audit.lua', 'audit/card-wire-request-visibility.lua',
                     'client/native-twelve-client.mjs'):
            self.assertIn(name, expected)
            self.assertTrue(reviewed[name])
        self.assertTrue(reviewed['bin/freekill-asio'])
        self.assertTrue(reviewed['reference/sanitized-config.json'])
        self.assertTrue(any(name.startswith('rocks54/') for name in expected))
        self.assertTrue(all(reviewed.values()))
        self.assertEqual(len(inputs.reviewed_additions()), 21)
        self.assertEqual(len(expected), 5723)

    def test_reviewed_additions_reject_missing_extra_bytes_and_mode(self):
        expected = inputs.reviewed_additions()
        inputs.verify_additions(expected, expected)
        name = next(iter(expected))
        for case in ('missing', 'extra', 'bytes', 'mode'):
            with self.subTest(case=case):
                observed = {key: dict(value) for key, value in expected.items()}
                if case == 'missing':
                    del observed[name]
                elif case == 'extra':
                    observed['unexpected'] = observed[name]
                elif case == 'bytes':
                    observed[name]['sha256'] = '0' * 64
                else:
                    observed[name]['executable'] = not observed[name]['executable']
                with self.assertRaises(ValueError):
                    inputs.verify_additions(observed, expected)
