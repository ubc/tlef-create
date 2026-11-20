"""Exact-input/disposable-copy guards for the narrow Dictation pause patch."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('dictation_pause_patch', ROOT / 'scripts/h5p/patches/dictation-disable-pause-toggle.py')
patch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)


def hashes(directory):
    return {str(file.relative_to(directory)): hashlib.sha256(file.read_bytes()).hexdigest()
            for file in directory.rglob('*') if file.is_file()}


class DictationPausePatch(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='create-dictation-patch-proof-')
        self.root = Path(self.temporary.name) / 'repo'
        self.backup = Path(self.temporary.name) / 'backup'
        for directory in ['H5P.Dictation-1.3', 'H5P.Audio-1.5']:
            shutil.copytree(ROOT / 'routes/create/h5p-libs' / directory, self.root / 'routes/create/h5p-libs' / directory)
        for relative in ['routes/create/config/h5p-runtime-manifest.json', 'routes/create/config/h5p-library-lock.json',
                         'routes/create/h5p-core/js/h5p.js', 'routes/create/h5p-editor-core/scripts/h5peditor.js']:
            target = self.root / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / relative, target)
        self.bundle = self.root / 'routes/create/h5p-libs' / patch.DIRECTORY / patch.ASSET
        self.manifest = self.root / 'routes/create/config/h5p-runtime-manifest.json'
        self.lock = self.root / 'routes/create/config/h5p-library-lock.json'
        # Reconstruct the checksum-proven stock base only in this disposable
        # copy so the guards remain runnable after the reviewed patch applies.
        if hashlib.sha256(self.bundle.read_bytes()).hexdigest() == patch.PATCHED_SHA:
            stock = self.bundle.read_text()
            for before, after in patch.REPLACEMENTS:
                self.assertEqual(stock.count(after), 1)
                stock = stock.replace(after, before)
            self.assertEqual(hashlib.sha256(stock.encode()).hexdigest(), patch.STOCK_SHA)
            self.bundle.write_text(stock)
            data = json.loads(self.manifest.read_bytes())
            matching = [record for record in data['patches'] if record.get('path') == f'h5p-libs/{patch.DIRECTORY}/{patch.ASSET}']
            self.assertEqual(len(matching), 1)
            self.assertEqual(matching[0]['installedAssetSha256'], patch.PATCHED_SHA)
            data['patches'].remove(matching[0])
            self.manifest.write_text(json.dumps(data))
            data = json.loads(self.lock.read_bytes())
            data['libraries'][patch.DIRECTORY]['sha256'] = patch.STOCK_LIBRARY_SHA
            self.lock.write_text(json.dumps(data))

    def tearDown(self):
        self.temporary.cleanup()

    def unchanged_rejection(self, **kwargs):
        before = hashes(self.root)
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True, backup=self.backup, **kwargs)
        self.assertEqual(hashes(self.root), before)

    def test_dry_run_is_read_only_and_exact_candidate(self):
        before = hashes(self.root)
        summary = patch.run(self.root)
        self.assertFalse(summary['apply'])
        self.assertEqual(summary['patchedAssetSha256'], patch.PATCHED_SHA)
        self.assertEqual(summary['otherLibraryLockEntriesPreserved'], 167)
        self.assertEqual(hashes(self.root), before)
        self.assertFalse(self.backup.exists())

    def test_apply_changes_only_three_files_and_retains_all_unrelated_entries(self):
        before = hashes(self.root)
        old_lock = json.loads(self.lock.read_bytes())
        old_manifest = json.loads(self.manifest.read_bytes())
        original_files = {path: path.read_bytes() for path in [self.bundle, self.manifest, self.lock]}
        summary = patch.run(self.root, apply=True, backup=self.backup)
        self.assertEqual(set(key for key in before if before[key] != hashes(self.root)[key]),
                         {'routes/create/h5p-libs/H5P.Dictation-1.3/dist/h5p-dictation.js',
                          'routes/create/config/h5p-runtime-manifest.json', 'routes/create/config/h5p-library-lock.json'})
        new_lock = json.loads(self.lock.read_bytes())
        self.assertEqual(new_lock['libraries'][patch.DIRECTORY]['sha256'], summary['patchedLibrarySha256'])
        new_lock['libraries'][patch.DIRECTORY]['sha256'] = patch.STOCK_LIBRARY_SHA
        self.assertEqual(new_lock, old_lock)
        new_manifest = json.loads(self.manifest.read_bytes())
        record = new_manifest['patches'].pop()
        self.assertEqual(new_manifest, old_manifest)
        self.assertEqual(record['installedAssetSha256'], patch.PATCHED_SHA)
        for path, original in original_files.items():
            self.assertEqual((self.backup / path.relative_to(self.root)).read_bytes(), original)
        self.assertEqual(json.loads((self.backup / 'patch-receipt.json').read_bytes()), summary)
        self.assertEqual(hashlib.sha256(self.bundle.read_bytes()).hexdigest(), patch.PATCHED_SHA)

    def test_existing_core_editor_and_unrelated_audio_lock_drift_is_not_recomputed(self):
        data = json.loads(self.lock.read_bytes())
        data['runtimeSha256']['h5p-editor-core'] = 'preexisting-editor-drift-do-not-repair'
        data['runtimeSha256']['h5p-core'] = 'preexisting-core-drift-do-not-repair'
        data['libraries']['H5P.Audio-1.5']['sha256'] = 'unrelated-existing-library-drift'
        self.lock.write_text(json.dumps(data))
        patch.run(self.root, apply=True, backup=self.backup)
        changed = json.loads(self.lock.read_bytes())
        changed['libraries'][patch.DIRECTORY]['sha256'] = patch.STOCK_LIBRARY_SHA
        self.assertEqual(changed, data)

    def test_already_patched_asset_is_refused(self):
        self.bundle.write_bytes(patch.patch_bytes(self.bundle.read_bytes()))
        self.unchanged_rejection()

    def test_unreviewed_compiled_input_is_refused(self):
        self.bundle.write_bytes(self.bundle.read_bytes() + b'\n// unreviewed\n')
        self.unchanged_rejection()

    def test_descriptor_version_change_is_refused(self):
        descriptor = self.bundle.parents[1] / 'library.json'
        data = json.loads(descriptor.read_bytes())
        data['patchVersion'] = 10
        descriptor.write_text(json.dumps(data))
        self.unchanged_rejection()

    def test_any_other_dictation_file_change_is_refused(self):
        semantics = self.bundle.parents[1] / 'semantics.json'
        semantics.write_bytes(semantics.read_bytes() + b'\n')
        self.unchanged_rejection()

    def test_target_lock_drift_is_refused(self):
        data = json.loads(self.lock.read_bytes())
        data['libraries'][patch.DIRECTORY]['sha256'] = 'unreviewed'
        self.lock.write_text(json.dumps(data))
        self.unchanged_rejection()

    def test_existing_provenance_path_and_paths_are_refused(self):
        for record in [{'path': f'h5p-libs/{patch.DIRECTORY}/{patch.ASSET}'},
                       {'paths': [f'h5p-libs/{patch.DIRECTORY}/{patch.ASSET}']}]:
            with self.subTest(record=record):
                data = json.loads(self.manifest.read_bytes())
                data['patches'].append(record)
                self.manifest.write_text(json.dumps(data))
                self.unchanged_rejection()

    def test_used_backup_is_refused(self):
        self.backup.mkdir()
        self.unchanged_rejection()

    def test_backup_cannot_write_inside_any_runtime_or_config_tree(self):
        for directory in ['h5p-libs/H5P.Audio-1.5', 'h5p-core', 'h5p-editor-core', 'config']:
            with self.subTest(directory=directory):
                before = hashes(self.root)
                with self.assertRaises(ValueError):
                    patch.run(self.root, apply=True, backup=self.root / 'routes/create' / directory / 'new-backup')
                self.assertEqual(hashes(self.root), before)

    def test_concurrent_input_change_before_own_writes_is_preserved_on_rejection(self):
        original_write = Path.write_bytes
        changed = False
        stock_bundle = self.bundle.read_bytes()
        stock_lock = self.lock.read_bytes()
        def observed_write(target, value):
            nonlocal changed
            result = original_write(target, value)
            if not changed and target.resolve().is_relative_to(self.backup.resolve()):
                changed = True
                data = json.loads(self.manifest.read_bytes())
                data['concurrentProbe'] = 'preserve this external edit'
                original_write(self.manifest, json.dumps(data).encode())
            return result
        with mock.patch.object(Path, 'write_bytes', new=observed_write):
            with self.assertRaisesRegex(ValueError, 'Inputs changed'):
                patch.run(self.root, apply=True, backup=self.backup)
        self.assertEqual(json.loads(self.manifest.read_bytes())['concurrentProbe'], 'preserve this external edit')
        self.assertEqual(self.bundle.read_bytes(), stock_bundle)
        self.assertEqual(self.lock.read_bytes(), stock_lock)

    def test_apply_requires_backup(self):
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True)

    def test_symlink_descriptor_is_refused(self):
        descriptor = self.bundle.parents[1] / 'library.json'
        separate = Path(self.temporary.name) / 'descriptor.json'
        shutil.copyfile(descriptor, separate)
        descriptor.unlink()
        descriptor.symlink_to(separate)
        self.unchanged_rejection()

    def test_partial_manifest_and_lock_write_failures_restore_exact_originals(self):
        for fail_at in [2, 3]:
            with self.subTest(fail_at=fail_at):
                before = hashes(self.root)
                call = 0
                def fail_write(target, value):
                    nonlocal call
                    call += 1
                    if call == fail_at:
                        raise OSError('synthetic local disk failure')
                    target.write_bytes(value)
                backup = self.backup.with_name('backup-' + str(fail_at))
                with self.assertRaises(OSError):
                    patch.run(self.root, apply=True, backup=backup, writer=fail_write)
                self.assertEqual(hashes(self.root), before)
                self.assertFalse((backup / 'patch-receipt.json').exists())


if __name__ == '__main__':
    unittest.main()
