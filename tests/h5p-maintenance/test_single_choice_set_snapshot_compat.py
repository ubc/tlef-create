"""Known B18 triple only, disposable scope, refusal/rollback/race regressions."""
import copy
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest import mock
from single_choice_set_retry_snapshot_compat import normalize_b18_scs_retry_snapshot_in_disposable_copy
import single_choice_set_snapshot_compat as compat
import importlib.util
import sys
sys.path.insert(0,str(compat.REAL_ROOT/'tests/h5p-maintenance'))


class SingleChoiceSnapshotCompat(unittest.TestCase):
    def setUp(self):
        self.temporary=tempfile.TemporaryDirectory(prefix='create-scs-compat-',dir='/private/tmp')
        self.root=Path(self.temporary.name)/'repo'
        self.paths=[self.root/name for name in (compat.ASSET,compat.MANIFEST,compat.LOCK)]
        for p in self.paths:
            p.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(compat.REAL_ROOT/p.relative_to(self.root),p)
        extra=self.root/compat.THREE_IMAGE;extra.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(compat.REAL_ROOT/compat.THREE_IMAGE,extra)
        # Derive the candidate from current exact source only inside this copy.
        library=self.root/'routes/create/h5p-libs'/compat.DIRECTORY
        shutil.copytree(compat.REAL_ROOT/'routes/create/h5p-libs'/compat.DIRECTORY,library,dirs_exist_ok=True)
        normalize_b18_scs_retry_snapshot_in_disposable_copy(self.root)
        compat.normalize_b18_scs_snapshot_in_disposable_copy(self.root)
        spec=importlib.util.spec_from_file_location('scs_compat_test_patch',compat.REAL_ROOT/'scripts/h5p/patches/single-choice-set-canonical-xapi.py')
        patch=importlib.util.module_from_spec(spec);spec.loader.exec_module(patch)
        patch.run(self.root,apply=True,backup=Path(self.temporary.name)/'candidate-backup')
        self.original=[p.read_bytes() for p in self.paths]
        self.assertEqual(self.triple(),compat.CURRENT_TRIPLE)

    def tearDown(self):
        self.temporary.cleanup()

    def triple(self):
        return tuple(compat.sha(p.read_bytes()) for p in self.paths)

    def reject_unchanged(self):
        before=[p.read_bytes() for p in self.paths]
        with self.assertRaises(ValueError):compat.normalize_b18_scs_snapshot_in_disposable_copy(self.root)
        self.assertEqual([p.read_bytes() for p in self.paths],before)

    def test_exact_triple_removes_only_three_known_changes(self):
        old_manifest,old_lock=[json.loads(value) for value in self.original[1:]]
        self.assertTrue(compat.normalize_b18_scs_snapshot_in_disposable_copy(self.root));self.assertEqual(self.triple(),compat.BEFORE_TRIPLE)
        manifest,lock=[json.loads(p.read_bytes()) for p in self.paths[1:]]
        removed=old_manifest['patches'].pop();self.assertEqual(compat.sha(json.dumps(removed,sort_keys=True).encode()),compat.PATCH_RECORD_SHA)
        self.assertEqual(manifest,old_manifest);old_lock['libraries'][compat.DIRECTORY]['sha256']=compat.BEFORE_DIGEST;self.assertEqual(lock,old_lock)
        self.assertEqual(len(lock['libraries'])-1,167)

    def test_exact_before_triple_is_readonly_and_runs_before_b17(self):
        compat.normalize_b18_scs_snapshot_in_disposable_copy(self.root);before=[p.read_bytes() for p in self.paths]
        self.assertFalse(compat.normalize_b18_scs_snapshot_in_disposable_copy(self.root));self.assertEqual([p.read_bytes() for p in self.paths],before)
        import three_image_snapshot_compat as b18
        self.assertTrue(b18.normalize_b18_snapshot_in_disposable_copy(self.root))
        self.assertFalse(compat.normalize_b18_scs_snapshot_in_disposable_copy(self.root))
        import image_multiple_hotspots_snapshot_compat as b17
        self.assertTrue(b17.normalize_b17_snapshot_in_disposable_copy(self.root))
        self.assertEqual(tuple(compat.sha(p.read_bytes()) for p in self.paths[1:]),b17.BEFORE_PAIR)

    def test_real_repo_output_runtime_nonowned_roots_refused(self):
        real_before=[(compat.REAL_ROOT/name).read_bytes() for name in (compat.ASSET,compat.MANIFEST,compat.LOCK)]
        for root in [compat.REAL_ROOT,compat.REAL_ROOT/'output/repo',compat.REAL_ROOT/'routes/create/h5p-libs',Path(self.temporary.name)/'not-repo',Path('/private/tmp/foreign/repo')]:
            with self.assertRaises(ValueError):compat.normalize_b18_scs_snapshot_in_disposable_copy(root)
        self.assertEqual([(compat.REAL_ROOT/name).read_bytes() for name in (compat.ASSET,compat.MANIFEST,compat.LOCK)],real_before)

    def test_unknown_bytes_and_all_half_states_refused(self):
        for p,value in zip(self.paths,self.original):
            p.write_bytes(value+b' ');self.reject_unchanged();p.write_bytes(value)
        compat.normalize_b18_scs_snapshot_in_disposable_copy(self.root);before=[p.read_bytes() for p in self.paths]
        for mask in range(1,7):
            for index,p in enumerate(self.paths):p.write_bytes(before[index] if mask&(1<<index) else self.original[index])
            self.reject_unchanged()

    def test_missing_file_and_path_symlinks_refused(self):
        for p,original in zip(self.paths,self.original):
            p.unlink()
            with self.assertRaises(ValueError):compat.normalize_b18_scs_snapshot_in_disposable_copy(self.root)
            p.write_bytes(original)
            outside=Path(self.temporary.name)/('outside-'+p.name);shutil.copyfile(p,outside);p.unlink();p.symlink_to(outside);self.reject_unchanged();p.unlink();p.write_bytes(original)
        alias=Path(self.temporary.name)/'alias';alias.symlink_to(self.root,target_is_directory=True)
        with self.assertRaises(ValueError):compat.normalize_b18_scs_snapshot_in_disposable_copy(alias)

    def test_provenance_digest_and_unrelated_rebase_refused(self):
        manifest=json.loads(self.original[1])
        for kind in ['wrong','missing','duplicate','unrelated']:
            value=copy.deepcopy(manifest)
            if kind=='wrong':value['patches'][-1]['reason']+=' changed'
            elif kind=='missing':value['patches'].pop()
            elif kind=='duplicate':value['patches'].append(copy.deepcopy(value['patches'][-1]))
            else:value['patches'][0]['reason']+=' changed'
            self.paths[1].write_bytes(compat.encoded(value))
            with mock.patch.object(compat,'CURRENT_TRIPLE',self.triple()):self.reject_unchanged()
        self.paths[1].write_bytes(self.original[1]);value=json.loads(self.original[2]);value['libraries'][compat.DIRECTORY]['sha256']='wrong';self.paths[2].write_bytes(compat.encoded(value))
        with mock.patch.object(compat,'CURRENT_TRIPLE',self.triple()):self.reject_unchanged()

    def test_exact_paired_three_image_asset_is_required(self):
        path=self.root/compat.THREE_IMAGE;original=path.read_bytes()
        path.write_bytes(original+b' ');self.reject_unchanged();path.write_bytes(original)
        outside=Path(self.temporary.name)/'foreign-three-image';outside.write_bytes(original);path.unlink();path.symlink_to(outside);self.reject_unchanged()

    def test_reverse_anchor_and_result_digest_refused(self):
        with mock.patch.object(compat,'REVERSE',(('missing','old'),)):
            self.reject_unchanged()
        with mock.patch.object(compat,'BEFORE_TRIPLE',('unknown',*compat.BEFORE_TRIPLE[1:])):
            self.reject_unchanged()

    def test_each_partial_write_and_corruption_roll_back(self):
        for fail_at in range(1,4):
            calls=0
            def writer(p,value):
                nonlocal calls
                calls+=1;p.write_bytes(value[:20] if calls==fail_at else value)
                if calls==fail_at:raise OSError('synthetic partial snapshot')
            with self.assertRaises(OSError):compat.normalize_b18_scs_snapshot_in_disposable_copy(self.root,writer)
            self.assertEqual([p.read_bytes() for p in self.paths],self.original)
        def corrupt(p,value):p.write_bytes(value+b' ' if p==self.paths[2] else value)
        with self.assertRaisesRegex(ValueError,'did not match'):compat.normalize_b18_scs_snapshot_in_disposable_copy(self.root,corrupt)
        self.assertEqual([p.read_bytes() for p in self.paths],self.original)

    def test_prewrite_race_preserves_foreign_edit(self):
        original_encoded=compat.encoded;calls=0
        def encode(value):
            nonlocal calls
            result=original_encoded(value);calls+=1
            if calls==2:self.paths[0].write_bytes(self.original[0]+b' ')
            return result
        with mock.patch.object(compat,'encoded',encode):
            with self.assertRaisesRegex(ValueError,'before first write'):compat.normalize_b18_scs_snapshot_in_disposable_copy(self.root)
        self.assertEqual(self.paths[0].read_bytes(),self.original[0]+b' ');self.assertEqual([p.read_bytes() for p in self.paths[1:]],self.original[1:])

    def test_prewrite_symlink_race_refused(self):
        original_encoded=compat.encoded;calls=0;outside=Path(self.temporary.name)/'foreign-lock';outside.write_bytes(self.original[2])
        def encode(value):
            nonlocal calls
            result=original_encoded(value);calls+=1
            if calls==2:self.paths[2].unlink();self.paths[2].symlink_to(outside)
            return result
        with mock.patch.object(compat,'encoded',encode):
            with self.assertRaisesRegex(ValueError,'symlinks'):compat.normalize_b18_scs_snapshot_in_disposable_copy(self.root)
        self.assertTrue(self.paths[2].is_symlink());self.assertEqual(outside.read_bytes(),self.original[2]);self.assertEqual([p.read_bytes() for p in self.paths[:2]],self.original[:2])


if __name__=='__main__':unittest.main()
