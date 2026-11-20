"""Strict guards for the QA-only later-snapshot compatibility helper."""
import copy
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest import mock
from single_choice_set_retry_snapshot_compat import normalize_b18_scs_retry_snapshot_in_disposable_copy
from single_choice_set_snapshot_compat import ASSET as SCS_ASSET, normalize_b18_scs_snapshot_in_disposable_copy
import image_multiple_hotspots_snapshot_compat as compat
from three_image_snapshot_compat import ASSET as B18_ASSET, normalize_b18_snapshot_in_disposable_copy


class ImageMultipleHotspotsSnapshotCompat(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='create-multiple-hotspots-config-compat-', dir='/private/tmp')
        self.root = Path(self.temporary.name) / 'repo'
        self.paths = [self.root / relative for relative in [compat.MANIFEST, compat.LOCK]]
        for target, relative in zip(self.paths, [compat.MANIFEST, compat.LOCK]):
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(compat.REAL_ROOT / relative, target)
        b18 = self.root / B18_ASSET
        b18.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(compat.REAL_ROOT / B18_ASSET, b18)
        scs=self.root/SCS_ASSET
        scs.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(compat.REAL_ROOT/SCS_ASSET,scs)
        normalize_b18_scs_retry_snapshot_in_disposable_copy(self.root)
        normalize_b18_scs_snapshot_in_disposable_copy(self.root)
        normalize_b18_snapshot_in_disposable_copy(self.root)
        self.original = [p.read_bytes() for p in self.paths]
        self.assertEqual(self.pair(), compat.CURRENT_PAIR)

    def tearDown(self):
        self.temporary.cleanup()

    def pair(self):
        return tuple(compat.sha(p.read_bytes()) for p in self.paths)

    def reject_unchanged(self):
        before = [p.read_bytes() for p in self.paths]
        with self.assertRaises(ValueError): compat.normalize_b17_snapshot_in_disposable_copy(self.root)
        self.assertEqual([p.read_bytes() for p in self.paths], before)

    def test_exact_known_pair_only_removes_one_record_and_one_target_digest(self):
        manifest, lock = [json.loads(value) for value in self.original]
        self.assertTrue(compat.normalize_b17_snapshot_in_disposable_copy(self.root))
        self.assertEqual(self.pair(), compat.BEFORE_PAIR)
        new_manifest, new_lock = [json.loads(p.read_bytes()) for p in self.paths]
        removed = manifest['patches'].pop()
        self.assertEqual(compat.sha(json.dumps(removed, sort_keys=True).encode()), compat.PATCH_RECORD_SHA)
        self.assertEqual(new_manifest, manifest)
        lock['libraries'][compat.DIRECTORY]['sha256'] = compat.BEFORE_TARGET_DIGEST
        self.assertEqual(new_lock, lock)
        self.assertEqual(len(lock['libraries']) - 1, 167)

    def test_exact_prior_pair_is_read_only(self):
        compat.normalize_b17_snapshot_in_disposable_copy(self.root)
        before = [p.read_bytes() for p in self.paths]
        self.assertFalse(compat.normalize_b17_snapshot_in_disposable_copy(self.root))
        self.assertEqual([p.read_bytes() for p in self.paths], before)

    def test_real_repo_output_runtime_and_nonowned_temporary_roots_are_refused(self):
        real_before = [(compat.REAL_ROOT / p).read_bytes() for p in [compat.MANIFEST, compat.LOCK]]
        for root in [compat.REAL_ROOT, compat.REAL_ROOT / 'output/repo', compat.REAL_ROOT / 'routes/create/h5p-libs',
                     Path(self.temporary.name) / 'not-repo', Path('/private/tmp/foreign/repo')]:
            with self.assertRaises(ValueError): compat.normalize_b17_snapshot_in_disposable_copy(root)
        self.assertEqual([(compat.REAL_ROOT / p).read_bytes() for p in [compat.MANIFEST, compat.LOCK]], real_before)

    def test_unknown_byte_and_half_state_pairs_are_refused(self):
        for index in [0, 1]:
            self.paths[index].write_bytes(self.original[index] + b' ')
            self.reject_unchanged(); self.paths[index].write_bytes(self.original[index])
        compat.normalize_b17_snapshot_in_disposable_copy(self.root)
        old = [p.read_bytes() for p in self.paths]
        for index in [0, 1]:
            for p, value in zip(self.paths, self.original): p.write_bytes(value)
            self.paths[index].write_bytes(old[index])
            self.reject_unchanged()

    def test_wrong_missing_duplicate_provenance_and_unrelated_changes_cannot_be_rebased(self):
        original = json.loads(self.original[0])
        for kind in ['wrong', 'missing', 'duplicate', 'unrelated']:
            value = copy.deepcopy(original)
            if kind == 'wrong': value['patches'][-1]['reason'] += ' changed'
            elif kind == 'missing': value['patches'].pop()
            elif kind == 'duplicate': value['patches'].append(copy.deepcopy(value['patches'][-1]))
            else: value['patches'][0]['reason'] += ' changed'
            self.paths[0].write_bytes(compat.encoded(value))
            pair = self.pair()
            with mock.patch.object(compat, 'CURRENT_PAIR', pair): self.reject_unchanged()
        self.paths[0].write_bytes(self.original[0])
        value = json.loads(self.original[1]); value['libraries'][compat.DIRECTORY]['sha256'] = 'wrong'
        self.paths[1].write_bytes(compat.encoded(value))
        with mock.patch.object(compat, 'CURRENT_PAIR', self.pair()): self.reject_unchanged()

    def test_source_and_parent_symlinks_are_refused(self):
        for p in self.paths:
            separate = Path(self.temporary.name) / ('outside-' + p.name)
            shutil.copyfile(p, separate); p.unlink(); p.symlink_to(separate)
            self.reject_unchanged(); p.unlink(); shutil.copyfile(separate, p)
        alias = Path(self.temporary.name) / 'alias'; alias.symlink_to(self.root, target_is_directory=True)
        with self.assertRaises(ValueError): compat.normalize_b17_snapshot_in_disposable_copy(alias)

    def test_both_partial_writes_roll_back(self):
        for fail_at in [1, 2]:
            calls = 0
            def writer(p, value):
                nonlocal calls
                calls += 1; p.write_bytes(value[:20] if calls == fail_at else value)
                if calls == fail_at: raise OSError('synthetic partial snapshot write')
            with self.assertRaises(OSError): compat.normalize_b17_snapshot_in_disposable_copy(self.root, writer)
            self.assertEqual([p.read_bytes() for p in self.paths], self.original)

    def test_writer_corruption_rolls_back(self):
        def writer(p, value): p.write_bytes(value + b' ' if p == self.paths[1] else value)
        with self.assertRaisesRegex(ValueError, 'did not match'):
            compat.normalize_b17_snapshot_in_disposable_copy(self.root, writer)
        self.assertEqual([p.read_bytes() for p in self.paths], self.original)


if __name__ == '__main__':
    unittest.main()
