"""Regression checks for F06 generated QA input and closed module paths."""
import copy
import json
from pathlib import Path
import tempfile
import unittest

import calibration
import generated_inputs as generated


class GeneratedInputTests(unittest.TestCase):
    def setUp(self):
        plan = json.loads(calibration.pinned(calibration.EVIDENCE/'natural-first-calibration-draft.json',
                                             calibration.PROPOSAL))
        self.reference = json.loads(calibration.pinned(calibration.PRIOR/'sanitized-config.json',
                                                       plan['prior_config_sha256']))

    def test_deterministic_qa_config(self):
        data = generated.config_bytes(self.reference)
        self.assertEqual(data, generated.config_bytes(dict(reversed(list(self.reference.items())))))
        config = json.loads(data)
        self.assertTrue(config['tqsAuthRequired'])
        self.assertEqual(config['tqsAuthSecret'], '')
        self.assertEqual(config['tempBanTime'], 5)
        self.assertEqual(config['tqsCardWire']['admission'], 'v1')
        self.assertEqual(config['tqsQa']['maxRunsPerProcess'], 1)
        self.assertEqual(len(config['tqsQa']['allowedUsers']), 3)

    def test_reference_rejects_missing_extra_and_wrong_types(self):
        for action in ('missing', 'extra', 'nested_missing', 'nested_extra', 'type', 'value'):
            with self.subTest(action=action):
                reference = copy.deepcopy(self.reference)
                if action == 'missing':
                    del reference['enableBots']
                elif action == 'extra':
                    reference['unexpected'] = True
                elif action == 'nested_missing':
                    del reference['tqsQa']['maxPlayers']
                elif action == 'nested_extra':
                    reference['tqsQa']['extra'] = 1
                elif action == 'type':
                    reference['tqsCardWire']['enabled'] = 1
                else:
                    reference['tqsQa']['maxPlayers'] = 8
                with self.assertRaises(ValueError):
                    generated.config_bytes(reference)

    def test_module_environment_has_no_inherited_search_path(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            env = generated.module_environment(root)
            self.assertEqual(set(env), {'LANG', 'LC_ALL', 'PATH', 'LUA_PATH', 'LUA_CPATH'})
            for key in ('LUA_PATH', 'LUA_CPATH'):
                self.assertNotIn(';;', env[key])
                self.assertTrue(all(part.startswith(str(root)+'/') for part in env[key].split(';')))

    def test_module_records_require_exact_name_path_mapping(self):
        paths = generated.MODULE_PATHS
        expected = {path: {'sha256': 'a' * 64} for path in paths.values()}
        lines = [name + '\t' + path for name, path in paths.items()]
        self.assertEqual(set(generated.module_records('\n'.join(lines), expected)), set(paths))
        bad = [lines[1:], lines + [lines[0]], lines + ['unexpected\t' + paths['socket']],
               ['socket\t' + paths['lfs']] + lines[1:]]
        for rows in bad:
            with self.subTest(rows=rows):
                with self.assertRaises(ValueError):
                    generated.module_records('\n'.join(rows), expected)
