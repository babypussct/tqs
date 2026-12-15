"""Offline contract checks using exact schedule rows and actual fixture bytes."""
from copy import deepcopy
from pathlib import Path
import tempfile
import unittest

import attempt_binding as binding
import calibration
from execution_inputs import fingerprint, manifest_digest, verify_stage


class AttemptBindingTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.raw = self.root/'raw'
        self.raw.mkdir(mode=0o700)
        self.proofs = {}
        self.records = []
        for index, attempt in enumerate(calibration.schedule()[:2]):
            stage = self.root/('stage-'+str(index))
            stage.mkdir(mode=0o700)
            path = stage/'input'
            path.write_bytes(b'offline fixture')
            proof = verify_stage(stage, {'input': fingerprint(path)[0]})
            self.manifest = proof['manifest_sha256']
            token = str(index+1)*64
            self.proofs[token] = proof
            common = dict(origin=binding.ORIGIN, index=index, token=token,
                          stage_proof_sha256=manifest_digest(proof))
            start = 100 + index*100
            self.records.append(dict(common, event='intent', attempt=attempt, intent_ns=start))
            hashes = {}
            for kind, (prefix, suffix) in binding.RAW.items():
                name = prefix + attempt['fixture'] + '-' + attempt['attempt_id'] + suffix
                path = self.raw/name
                path.write_text(kind + str(index) if kind != 'manifest' else kind)
                hashes[kind] = fingerprint(path)[0]['sha256']
            self.records.append(dict(common, event='terminal', launch_ns=start+1, end_ns=start+2,
                                     cleanup_ns=start+3, exit=0, hashes=hashes))

    def replay(self, records=None, proofs=None):
        return binding.replay(self.raw, self.records if records is None else records,
                              self.proofs if proofs is None else proofs, self.manifest)

    def test_pinned_prefix_complete(self):
        report = self.replay()
        self.assertEqual((report['ordered_intents'], report['structurally_complete'], report['raw_count']), (2, 2, 8))
        self.assertEqual(report['native_attempts'], 0)
        self.assertEqual(report['native_admission'], 'HOLD')

    def test_schedule_stage_and_lifecycle_reject(self):
        for field, index, value in (
                ('origin', 0, 'native'), ('index', 0, 1), ('attempt', 0, calibration.schedule()[1]),
                ('stage_proof_sha256', 0, '0'*64), ('token', 1, '3'*64),
                ('launch_ns', 1, 100), ('intent_ns', 2, 103), ('token', 2, '1'*64),
                ('exit', 1, 1), ('hashes', 1, {})):
            with self.subTest(field=field, index=index):
                records = deepcopy(self.records)
                records[index][field] = value
                with self.assertRaises(ValueError):
                    self.replay(records)
        with self.assertRaises(ValueError):
            self.replay(self.records[1:])

    def test_reused_stage_identity(self):
        proofs = deepcopy(self.proofs)
        proofs['2'*64] = proofs['1'*64]
        for event in self.records[2:]:
            event['stage_proof_sha256'] = manifest_digest(proofs['2'*64])
        with self.assertRaises(ValueError):
            self.replay(proofs=proofs)

    def test_raw_tampering_or_unbound_files(self):
        path = next(self.raw.glob('*.log'))
        original = path.read_bytes()
        path.write_bytes(b'tampered')
        with self.assertRaises(ValueError):
            self.replay()
        path.write_bytes(original)
        (self.raw/'orphan').touch()
        with self.assertRaises(ValueError):
            self.replay()

    def test_reused_raw_bytes_even_with_rebound_hash(self):
        first, second = sorted(self.raw.glob('*.log'))
        second.write_bytes(first.read_bytes())
        self.records[3]['hashes']['log'] = self.records[1]['hashes']['log']
        with self.assertRaises(ValueError):
            self.replay()

    def test_pending_and_failed_prefix_stops(self):
        for path in self.raw.iterdir():
            if 'warmup-B' in path.name:
                path.unlink()
        pending = self.replay(self.records[:3])
        self.assertTrue(pending['unresolved_intent'])
        self.assertTrue(pending['stopped'])
        self.records[1]['exit'] = 1
        failed = self.replay(self.records[:2], {'1'*64: self.proofs['1'*64]})
        self.assertEqual(failed['structurally_complete'], 0)
        self.assertTrue(failed['stopped'])
        with self.assertRaises(ValueError):
            self.replay(self.records[:3])
