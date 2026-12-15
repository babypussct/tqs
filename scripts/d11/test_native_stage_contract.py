"""Regression checks for the F06 native stage manifest and QA link contract."""
import hashlib
from pathlib import Path
import tempfile
import unittest

import native_stage_contract as stage


class NativeStageContractTests(unittest.TestCase):
    def test_native_manifest_order_and_exact_bytes(self):
        md5 = b'a' * 32
        rows = [b'packages/a/Z.qml=' + md5, b'packages/a/x.js=' + md5,
                b'packages/a/z.lua=' + md5, b'packages/a/a/z.lua=' + md5]
        reference = b';'.join(rows) + b';'
        ordered = b';'.join(rows[i] for i in (3, 2, 0, 1)) + b';'
        self.assertEqual(stage.native_manifest(reference), ordered)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory).resolve()/'flist.txt'
            path.write_bytes(ordered)
            path.chmod(0o600)
            self.assertEqual(stage.verify_manifest(path, reference)['entries'], 4)
            for data in (reference, ordered[:-1], ordered + ordered, ordered.replace(md5, b'b'*32)):
                path.write_bytes(data)
                with self.assertRaises(ValueError):
                    stage.verify_manifest(path, reference)

    def test_manifest_rejects_duplicate_traversal_and_invalid_digest(self):
        entry = b'packages/a/x.lua=' + b'a'*32 + b';'
        for raw in (entry + entry, entry.replace(b'a/x', b'../x'), entry.replace(b'a'*32, b'g'*32), entry[:-1], b'=' + b'a'*32 + b';'):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                stage.native_manifest(raw)

    def test_link_rejects_unexpected_target_and_fixture(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            for name in ('packages', 'packages/freekill-core', 'qa_packages', 'qa_packages/tqs_qa'):
                (root/name).mkdir(mode=0o700)
            path = root/'qa_packages/tqs_qa/init.lua'
            path.write_bytes(b'fixture')
            path.chmod(0o600)
            sha = hashlib.sha256(b'fixture').hexdigest()
            link = root/stage.LINK
            link.symlink_to(stage.PENDING)
            self.assertEqual(stage.verify_link(root, stage.PENDING, sha)['target'], stage.PENDING)
            (root/'.tqs_qa-pending').mkdir(mode=0o700)
            with self.assertRaises(ValueError):
                stage.verify_link(root, stage.PENDING, sha)
            (root/'.tqs_qa-pending').rmdir()
            link.unlink()
            link.symlink_to(stage.READY)
            self.assertEqual(stage.verify_link(root, stage.READY, sha)['target'], stage.READY)
            with self.assertRaises(ValueError):
                stage.verify_link(root, stage.PENDING, sha)
            path.write_bytes(b'changed')
            with self.assertRaises(ValueError):
                stage.verify_link(root, stage.READY, sha)
            link.unlink()
            link.symlink_to('../../qa_packages/tqs_qa')
            with self.assertRaises(ValueError):
                stage.verify_link(root, stage.READY, sha)
