"""Focused checksum/rollback tests in fresh temporary copies only."""
import copy
import hashlib
import json
import shutil
import sys
import tempfile
import types
import unittest
from pathlib import Path

ROOT = Path.cwd()
PATCH = Path(sys.argv.pop(1)).resolve() if len(sys.argv) > 1 and not sys.argv[1].startswith('-') else ROOT/'scripts/h5p/patches/iframe-local-txt-reading.py'
MODULE = types.ModuleType('iframe_patch_test')
MODULE.__file__ = str(PATCH)
exec(compile(PATCH.read_bytes(), str(PATCH), 'exec'), MODULE.__dict__)

class IFrameTXTGuardTests(unittest.TestCase):
    def setUp(self):
        self.scratch = tempfile.TemporaryDirectory(prefix='create-iframe-txt-guard-')
        self.root = Path(self.scratch.name).resolve()/'fixture'
        self.root.mkdir()
        self.library = self.root/'routes/create/h5p-libs'/MODULE.DIRECTORY
        shutil.copytree(ROOT/'routes/create/h5p-libs'/MODULE.DIRECTORY, self.library)
        # Supports rerunning the lasting tests after the exact reviewed patch is installed.
        main = self.library/MODULE.MAIN
        value = main.read_bytes()
        if MODULE.sha(value) == MODULE.PATCHED_SHA:
            text = value.decode()
            for before, after in reversed(MODULE.REPLACEMENTS):
                self.assertEqual(text.count(after), 1)
                text = text.replace(after, before)
            value = text.encode()
            self.assertEqual(MODULE.sha(value), MODULE.STOCK_SHA)
            main.write_bytes(value)
        config = self.root/'routes/create/config'
        config.mkdir(parents=True)
        manifest = json.loads((ROOT/'routes/create/config/h5p-runtime-manifest.json').read_bytes())
        lock = json.loads((ROOT/'routes/create/config/h5p-library-lock.json').read_bytes())
        if lock['libraries'][MODULE.DIRECTORY]['sha256'] == MODULE.PATCHED_LIBRARY_SHA:
            self.assertEqual(manifest['patches'][-1]['path'], 'h5p-libs/'+MODULE.DIRECTORY+'/'+MODULE.MAIN)
            manifest['patches'].pop()
            lock['libraries'][MODULE.DIRECTORY]['sha256'] = MODULE.STOCK_LIBRARY_SHA
        (config/'h5p-runtime-manifest.json').write_bytes(MODULE.encoded(manifest))
        (config/'h5p-library-lock.json').write_bytes(MODULE.encoded(lock))
        self.assertEqual(MODULE.sha((config/'h5p-runtime-manifest.json').read_bytes()), MODULE.STOCK_MANIFEST_SHA)
        self.assertEqual(MODULE.sha((config/'h5p-library-lock.json').read_bytes()), MODULE.STOCK_LOCK_SHA)
        self.backup = Path(self.scratch.name).resolve()/'unused-backup'
        self.original = self.snapshot()
    def tearDown(self):
        self.scratch.cleanup()
    def snapshot(self):
        return {str(p.relative_to(self.root)): p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
    def test_default_is_read_only_and_exact(self):
        result = MODULE.run(self.root)
        self.assertFalse(result['apply'])
        self.assertEqual(self.snapshot(), self.original)
        self.assertEqual(result['patchedAssetSha256'], MODULE.PATCHED_SHA)
    def test_apply_changes_exact_three_files_and_backs_up_originals(self):
        result = MODULE.run(self.root, apply=True, backup=self.backup)
        changed = {p for p, b in self.snapshot().items() if b != self.original[p]}
        self.assertEqual(changed, set(result['candidateFileSha256']))
        for p in changed:
            self.assertEqual((self.backup/p).read_bytes(), self.original[p])
        self.assertEqual(MODULE.maintenance().digest(self.library), MODULE.PATCHED_LIBRARY_SHA)
    def test_failure_after_second_write_rolls_back_all_originals(self):
        calls = []
        def failing(path, value):
            path.write_bytes(value); calls.append(path)
            if len(calls) == 2: raise OSError('INJECTED_FIXTURE_WRITE_FAILURE')
        with self.assertRaisesRegex(OSError, 'INJECTED'):
            MODULE.run(self.root, apply=True, backup=self.backup, writer=failing)
        self.assertEqual(self.snapshot(), self.original)
    def test_already_patched_asset_rejected(self):
        p = self.library/MODULE.MAIN;p.write_bytes(MODULE.patch_bytes(p.read_bytes()))
        with self.assertRaises(ValueError): MODULE.build(self.root)
    def test_modified_asset_rejected_before_write(self):
        p=self.library/MODULE.MAIN;p.write_bytes(p.read_bytes()+b'\n')
        before=self.snapshot()
        with self.assertRaises(ValueError): MODULE.run(self.root, apply=True, backup=self.backup)
        self.assertEqual(self.snapshot(),before);self.assertFalse(self.backup.exists())
    def test_extra_library_file_rejected(self):
        (self.library/'unexpected.txt').write_text('synthetic')
        with self.assertRaises(ValueError): MODULE.build(self.root)
    def test_manifest_snapshot_change_rejected(self):
        p=self.root/'routes/create/config/h5p-runtime-manifest.json';p.write_bytes(p.read_bytes()+b' ')
        with self.assertRaises(ValueError): MODULE.build(self.root)
    def test_lock_snapshot_change_rejected(self):
        p=self.root/'routes/create/config/h5p-library-lock.json';p.write_bytes(p.read_bytes()+b' ')
        with self.assertRaises(ValueError): MODULE.build(self.root)
    def test_descriptor_version_change_rejected(self):
        p=self.library/'library.json';x=json.loads(p.read_bytes());x['patchVersion']=30;p.write_bytes(MODULE.encoded(x))
        with self.assertRaises(ValueError): MODULE.build(self.root)
    def test_symlink_asset_rejected(self):
        p=self.library/MODULE.MAIN;target=Path(self.scratch.name).resolve()/'outside.js';target.write_bytes(p.read_bytes());p.unlink();p.symlink_to(target)
        with self.assertRaises(ValueError): MODULE.build(self.root)
    def test_existing_backup_rejected(self):
        self.backup.mkdir()
        with self.assertRaises(ValueError): MODULE.run(self.root, apply=True, backup=self.backup)
        self.assertEqual(self.snapshot(),self.original)
    def test_missing_backup_rejected(self):
        with self.assertRaises(ValueError): MODULE.run(self.root, apply=True)
        self.assertEqual(self.snapshot(),self.original)
    def test_non_target_provenance_and_lock_preserved(self):
        _,_,originals,candidates,_,_,_=MODULE.build(self.root)
        mp=self.root/'routes/create/config/h5p-runtime-manifest.json';lp=self.root/'routes/create/config/h5p-library-lock.json'
        oldm=json.loads(originals[mp]);newm=json.loads(candidates[mp]);oldl=json.loads(originals[lp]);newl=json.loads(candidates[lp])
        self.assertEqual(newm['patches'][:-1],oldm['patches']);newm['patches'].pop();self.assertEqual(newm,oldm)
        newl['libraries'][MODULE.DIRECTORY]['sha256']=MODULE.STOCK_LIBRARY_SHA;self.assertEqual(newl,oldl)
        self.assertEqual(self.snapshot(),self.original)

if __name__ == '__main__': unittest.main(verbosity=2)
