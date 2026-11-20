"""Exact B18 repair guards. All apply/reversal happens in disposable copies."""
import copy
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock
from single_choice_set_retry_snapshot_compat import normalize_b18_scs_retry_snapshot_in_disposable_copy
from single_choice_set_snapshot_compat import ASSET as SCS_ASSET, normalize_b18_scs_snapshot_in_disposable_copy
from three_image_snapshot_compat import normalize_b18_snapshot_in_disposable_copy

ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('three_image_patch',ROOT/'scripts/h5p/patches/three-image-native-runtime.py')
patch=importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)


def hashes(root):
    return {str(p.relative_to(root)):patch.sha(p.read_bytes()) for p in root.rglob('*') if p.is_file()}


class ThreeImagePatch(unittest.TestCase):
    def setUp(self):
        self.temporary=tempfile.TemporaryDirectory(prefix='create-three-image-patch-',dir='/private/tmp')
        self.root=Path(self.temporary.name)/'repo'
        self.backup=Path(self.temporary.name)/'backup'
        self.library=self.root/'routes/create/h5p-libs'/patch.DIRECTORY
        shutil.copytree(ROOT/'routes/create/h5p-libs'/patch.DIRECTORY,self.library)
        for name in ['routes/create/config/h5p-runtime-manifest.json','routes/create/config/h5p-library-lock.json',
                     'routes/create/h5p-libs/H5P.ThreeSixty-0.3/scripts/three-sixty.js',
                     'routes/create/h5p-core/js/h5p.js','routes/create/h5p-editor-core/scripts/h5peditor.js']:
            p=self.root/name;p.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(ROOT/name,p)
        self.main=self.library/patch.MAIN
        self.manifest=self.root/'routes/create/config/h5p-runtime-manifest.json'
        self.lock=self.root/'routes/create/config/h5p-library-lock.json'
        scs=self.root/SCS_ASSET
        scs.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(ROOT/SCS_ASSET,scs)
        normalize_b18_scs_retry_snapshot_in_disposable_copy(self.root)
        normalize_b18_scs_snapshot_in_disposable_copy(self.root)
        normalize_b18_snapshot_in_disposable_copy(self.root)
        # Own future-applied candidate can be reversed ONLY inside this copy.
        if patch.sha(self.main.read_bytes())==patch.PATCHED_SHA:
            value=self.main.read_text()
            for before,after in reversed(patch.REPLACEMENTS):
                self.assertEqual(value.count(after),1);value=value.replace(after,before)
            self.main.write_text(value)
            manifest=json.loads(self.manifest.read_bytes())
            records=[p for p in manifest['patches'] if p.get('installedAssetSha256')=={patch.MAIN:patch.PATCHED_SHA}]
            self.assertEqual(len(records),1);manifest['patches'].remove(records[0]);self.manifest.write_bytes(patch.encoded(manifest))
            lock=json.loads(self.lock.read_bytes());lock['libraries'][patch.DIRECTORY]['sha256']=patch.STOCK_LIBRARY_SHA;self.lock.write_bytes(patch.encoded(lock))
        self.assertEqual(patch.sha(self.main.read_bytes()),patch.STOCK_SHA)
        self.assertEqual(patch.sha(self.manifest.read_bytes()),patch.STOCK_MANIFEST_SHA)
        self.assertEqual(patch.sha(self.lock.read_bytes()),patch.STOCK_LOCK_SHA)

    def tearDown(self):
        self.temporary.cleanup()

    def reject_unchanged(self):
        before=hashes(self.root)
        with self.assertRaises(ValueError):patch.run(self.root,apply=True,backup=self.backup)
        self.assertEqual(hashes(self.root),before)

    def test_default_readonly_exact_candidate(self):
        before=hashes(self.root);result=patch.run(self.root)
        self.assertFalse(result['apply']);self.assertEqual(result['patchedAssetSha256'],{patch.MAIN:patch.PATCHED_SHA})
        self.assertEqual(result['patchedLibrarySha256'],patch.PATCHED_LIBRARY_SHA)
        self.assertEqual(result['otherLibraryLockEntriesPreserved'],167)
        self.assertEqual(hashes(self.root),before);self.assertFalse(self.backup.exists())

    def test_apply_only_three_files_and_exact_backup_provenance(self):
        before=hashes(self.root);old_manifest=json.loads(self.manifest.read_bytes());old_lock=json.loads(self.lock.read_bytes())
        originals={p:p.read_bytes() for p in [self.main,self.manifest,self.lock]}
        result=patch.run(self.root,apply=True,backup=self.backup);after=hashes(self.root)
        self.assertEqual({p for p in before if before[p]!=after[p]},{str(p.relative_to(self.root)) for p in originals})
        manifest=json.loads(self.manifest.read_bytes());record=manifest['patches'].pop();self.assertEqual(manifest,old_manifest)
        self.assertEqual(record['sourceAssetSha256'],{patch.MAIN:patch.STOCK_SHA});self.assertEqual(record['installedAssetSha256'],{patch.MAIN:patch.PATCHED_SHA})
        self.assertEqual(record['archiveSha256'],patch.SOURCE_ARCHIVE_SHA)
        lock=json.loads(self.lock.read_bytes());lock['libraries'][patch.DIRECTORY]['sha256']=patch.STOCK_LIBRARY_SHA;self.assertEqual(lock,old_lock)
        for p,value in originals.items():self.assertEqual((self.backup/p.relative_to(self.root)).read_bytes(),value)
        self.assertEqual(json.loads((self.backup/'patch-receipt.json').read_bytes()),result)

    def test_source_and_repeated_patch_refused(self):
        original=self.main.read_bytes()
        for value in [original+b' ',patch.patch_bytes(original)]:
            self.main.write_bytes(value);self.reject_unchanged()
        self.main.write_bytes(original);patch.run(self.root,apply=True,backup=self.backup)
        with self.assertRaises(ValueError):patch.run(self.root,apply=True,backup=self.backup.with_name('repeat'))

    def test_unique_anchors_and_candidate_checksum(self):
        original=self.main.read_bytes();before,after=patch.REPLACEMENTS[0]
        for value in [original.replace(before.encode(),b''),original+before.encode()]:
            with mock.patch.object(patch,'STOCK_SHA',patch.sha(value)):
                with self.assertRaisesRegex(ValueError,'unique repair anchor'):patch.patch_bytes(value)
        with mock.patch.object(patch,'REPLACEMENTS',((before,after+'unreviewed'),*patch.REPLACEMENTS[1:])):
            with self.assertRaisesRegex(ValueError,'candidate checksum'):patch.patch_bytes(original)

    def test_descriptor_semantics_full_directory_guard(self):
        for name in ['library.json','semantics.json']:
            p=self.library/name;original=p.read_bytes()
            if name=='library.json':value=json.loads(original);value['patchVersion']=9;p.write_bytes(patch.encoded(value))
            else:p.write_bytes(original+b' ')
            self.reject_unchanged();p.write_bytes(original)
        (self.library/'unreviewed.js').write_bytes(b'new');self.reject_unchanged()

    def test_exact_manifest_and_lock_bytes_required(self):
        for p in [self.manifest,self.lock]:
            original=p.read_bytes();p.write_bytes(original+b' ');self.reject_unchanged();p.write_bytes(original)

    def test_crlf_only_directory_byte_drift_is_refused(self):
        p=self.library/'semantics.json';original=p.read_bytes()
        self.assertIn(b'\n',original);self.assertNotIn(b'\r',original)
        p.write_bytes(original.replace(b'\n',b'\r\n'))
        self.assertEqual(patch.maintenance().digest(self.library),patch.STOCK_LIBRARY_SHA)
        self.reject_unchanged()

    def test_provenance_content_cannot_be_rebased_to_bypass(self):
        original=self.manifest.read_bytes()
        for kind in ['duplicate','missing','inventory','archive','source','patched']:
            value=json.loads(original);entry=next(e for e in value['libraries'] if e['directory']==patch.DIRECTORY)
            if kind=='duplicate':value['libraries'].append(copy.deepcopy(entry))
            elif kind=='missing':value['libraries'].remove(entry)
            elif kind=='inventory':entry['installedAssetSha256'][patch.MAIN]='unknown'
            elif kind=='archive':entry['archiveSha256']='unknown'
            elif kind=='source':entry['source']='https://untrusted.invalid'
            else:value['patches'].append({'path':f'h5p-libs/{patch.DIRECTORY}/{patch.MAIN}'})
            self.manifest.write_bytes(patch.encoded(value))
            with mock.patch.object(patch,'STOCK_MANIFEST_SHA',patch.sha(self.manifest.read_bytes())):self.reject_unchanged()
        self.manifest.write_bytes(original)
        value=json.loads(self.lock.read_bytes());value['libraries'][patch.DIRECTORY]['sha256']='unknown';self.lock.write_bytes(patch.encoded(value))
        with mock.patch.object(patch,'STOCK_LOCK_SHA',patch.sha(self.lock.read_bytes())):self.reject_unchanged()

    def test_candidate_complete_directory_checksum(self):
        with mock.patch.object(patch,'PATCHED_LIBRARY_SHA','unknown'):self.reject_unchanged()

    def test_missing_source_refused(self):
        self.main.unlink();self.reject_unchanged()

    def test_external_unused_backup_and_resolved_dotdot(self):
        with self.assertRaises(ValueError):patch.run(self.root,apply=True)
        for name in ['h5p-libs','h5p-core','h5p-editor-core','config']:
            with self.assertRaises(ValueError):patch.run(self.root,apply=True,backup=self.root/'routes/create'/name/'new')
        with self.assertRaises(ValueError):patch.run(self.root,apply=True,backup=self.root/'absent/../routes/create/config/new')
        self.backup.mkdir();self.reject_unchanged()

    def test_symlink_inputs_directory_child_and_backup(self):
        for p in [self.main,self.manifest,self.library/'semantics.json']:
            target=Path(self.temporary.name)/('outside-'+p.name);shutil.copyfile(p,target);p.unlink();p.symlink_to(target);self.reject_unchanged();p.unlink();shutil.copyfile(target,p)
        extra=self.library/'symlink-child';extra.symlink_to(self.main);self.reject_unchanged();extra.unlink()
        target=Path(self.temporary.name)/'actual-library';shutil.move(self.library,target);self.library.symlink_to(target,target_is_directory=True);self.reject_unchanged();self.library.unlink();shutil.move(target,self.library)
        alias=Path(self.temporary.name)/'alias';alias.symlink_to(self.root,target_is_directory=True)
        with self.assertRaises(ValueError):patch.run(self.root,apply=True,backup=alias/'new')

    def test_race_before_first_write_refused_without_overwriting_foreign_change(self):
        original_write=Path.write_bytes;changed=False;original_main=self.main.read_bytes()
        def write(target,value):
            nonlocal changed
            result=original_write(target,value)
            if not changed and target.is_relative_to(self.backup):changed=True;original_write(self.manifest,self.manifest.read_bytes()+b' ')
            return result
        with mock.patch.object(Path,'write_bytes',new=write):
            with self.assertRaisesRegex(ValueError,'Inputs changed'):patch.run(self.root,apply=True,backup=self.backup)
        self.assertTrue(self.manifest.read_bytes().endswith(b' '));self.assertEqual(self.main.read_bytes(),original_main)

    def test_symlink_race_before_write_refused(self):
        original_write=Path.write_bytes;changed=False;outside=Path(self.temporary.name)/'foreign-manifest';original_main=self.main.read_bytes()
        def write(target,value):
            nonlocal changed
            result=original_write(target,value)
            if not changed and target.is_relative_to(self.backup):changed=True;original_write(outside,self.manifest.read_bytes());self.manifest.unlink();self.manifest.symlink_to(outside)
            return result
        with mock.patch.object(Path,'write_bytes',new=write):
            with self.assertRaisesRegex(ValueError,'symlink'):patch.run(self.root,apply=True,backup=self.backup)
        self.assertTrue(self.manifest.is_symlink());self.assertEqual(self.main.read_bytes(),original_main)

    def test_all_partial_writes_and_receipt_failure_restore_bytes(self):
        for fail_at in range(1,4):
            before=hashes(self.root);calls=0
            def writer(target,value):
                nonlocal calls
                calls+=1;target.write_bytes(value[:10] if calls==fail_at else value)
                if calls==fail_at:raise OSError('synthetic partial write')
            backup=self.backup.with_name('partial-'+str(fail_at))
            with self.assertRaises(OSError):patch.run(self.root,apply=True,backup=backup,writer=writer)
            self.assertEqual(hashes(self.root),before);self.assertFalse((backup/'patch-receipt.json').exists())
        original_write=Path.write_bytes;before=hashes(self.root)
        def write(target,value):
            if target.name=='patch-receipt.json':raise OSError('synthetic receipt failure')
            return original_write(target,value)
        with mock.patch.object(Path,'write_bytes',new=write):
            with self.assertRaises(OSError):patch.run(self.root,apply=True,backup=self.backup)
        self.assertEqual(hashes(self.root),before)

    def test_writer_corruption_and_foreign_asset_do_not_get_accepted(self):
        before=hashes(self.root)
        def writer(target,value):target.write_bytes(value+b' ' if target==self.lock else value)
        with self.assertRaisesRegex(ValueError,'did not match'):patch.run(self.root,apply=True,backup=self.backup,writer=writer)
        self.assertEqual(hashes(self.root),before)
        extra=self.library/'foreign-concurrent.js'
        def adding(target,value):
            target.write_bytes(value)
            if target==self.main:extra.write_bytes(b'independent input')
        with self.assertRaisesRegex(ValueError,'Unexpected candidate directory'):patch.run(self.root,apply=True,backup=self.backup.with_name('foreign'),writer=adding)
        self.assertEqual(extra.read_bytes(),b'independent input');extra.unlink();self.assertEqual(hashes(self.root),before)

    def test_actual_compiled_react_stock_negative(self):
        self.runtime(stock=True)

    def test_actual_compiled_react_candidate_positive(self):
        patch.run(self.root,apply=True,backup=self.backup);self.runtime(stock=False)

    def runtime(self,stock):
        node=shutil.which('node');args=[node,str(ROOT/'tests/h5p-maintenance/test_three_image_runtime.mjs'),str(self.library)]
        if stock:args.append('--stock')
        result=subprocess.run(args,cwd=ROOT,capture_output=True,text=True,timeout=30)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        proof=json.loads(result.stdout);self.assertTrue(proof['actualCompiledReact']);self.assertEqual(proof['stock'],stock)
        self.assertFalse(proof['trustedInputCertified']);self.assertFalse(proof['WebGLCertified']);self.assertTrue(proof['teacherFixtureUnchanged'])


if __name__=='__main__':unittest.main()
