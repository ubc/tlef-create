"""Exact-byte/disposable-copy guards for the portable Image Sequencing repair."""
import copy
import hashlib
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
from image_multiple_hotspots_snapshot_compat import normalize_b17_snapshot_in_disposable_copy
from three_image_snapshot_compat import ASSET as B18_ASSET, normalize_b18_snapshot_in_disposable_copy

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('image_sequencing_patch', ROOT / 'scripts/h5p/patches/image-sequencing-native-runtime.py')
patch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)


def hashes(directory):
    return {str(file.relative_to(directory)): hashlib.sha256(file.read_bytes()).hexdigest()
            for file in directory.rglob('*') if file.is_file()}


class ImageSequencingPatch(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='create-image-sequencing-patch-', dir='/private/tmp')
        self.root = Path(self.temporary.name) / 'repo'
        self.backup = Path(self.temporary.name) / 'backup'
        for directory in [patch.DIRECTORY, 'H5P.Audio-1.2']:
            shutil.copytree(ROOT / 'routes/create/h5p-libs' / directory, self.root / 'routes/create/h5p-libs' / directory)
        for relative in [B18_ASSET, 'routes/create/config/h5p-runtime-manifest.json', 'routes/create/config/h5p-library-lock.json',
                         'routes/create/h5p-core/js/h5p.js', 'routes/create/h5p-editor-core/scripts/h5peditor.js']:
            target = self.root / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / relative, target)
        self.library = self.root / 'routes/create/h5p-libs' / patch.DIRECTORY
        self.assets = {relative: self.library / relative for relative in patch.STOCK_SHA}
        self.manifest = self.root / 'routes/create/config/h5p-runtime-manifest.json'
        self.lock = self.root / 'routes/create/config/h5p-library-lock.json'
        scs=self.root/SCS_ASSET
        scs.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(ROOT/SCS_ASSET,scs)
        normalize_b18_scs_retry_snapshot_in_disposable_copy(self.root)
        normalize_b18_scs_snapshot_in_disposable_copy(self.root)
        normalize_b18_snapshot_in_disposable_copy(self.root)
        normalize_b17_snapshot_in_disposable_copy(self.root)
        audio_spec = importlib.util.spec_from_file_location('image_sequencing_audio_compat', ROOT / 'scripts/h5p/patches/image-sequencing-disabled-audio.py')
        audio_patch = importlib.util.module_from_spec(audio_spec)
        audio_spec.loader.exec_module(audio_patch)
        # If the later exact audio candidate has been approved/applied, undo
        # only that known addition here, never in the real runtime directory.
        main = self.assets[patch.MAIN]
        if hashlib.sha256(main.read_bytes()).hexdigest() == audio_patch.PATCHED_SHA:
            self.assertEqual(main.read_text().count(audio_patch.AFTER), 1)
            main.write_text(main.read_text().replace(audio_patch.AFTER, audio_patch.BEFORE))
            self.assertEqual(hashlib.sha256(main.read_bytes()).hexdigest(), audio_patch.BASE_SHA)
            manifest = json.loads(self.manifest.read_bytes())
            records = [p for p in manifest['patches'] if p.get('installedAssetSha256') == {patch.MAIN: audio_patch.PATCHED_SHA}]
            self.assertEqual(len(records), 1)
            manifest['patches'].remove(records[0])
            self.manifest.write_bytes(patch.encoded(manifest))
            lock = json.loads(self.lock.read_bytes())
            lock['libraries'][patch.DIRECTORY]['sha256'] = audio_patch.BASE_LIBRARY_SHA
            self.lock.write_bytes(patch.encoded(lock))
            self.assertEqual(hashlib.sha256(self.manifest.read_bytes()).hexdigest(), audio_patch.BASE_MANIFEST_SHA)
            self.assertEqual(hashlib.sha256(self.lock.read_bytes()).hexdigest(), audio_patch.BASE_LOCK_SHA)
        # Future runs may start from the reviewed applied candidate. Rebuild its
        # checksum-proven stock bytes only inside this disposable test copy.
        patched = [hashlib.sha256(path.read_bytes()).hexdigest() == patch.PATCHED_SHA[relative]
                   for relative, path in self.assets.items()]
        if any(patched):
            self.assertTrue(all(patched), 'Only a complete reviewed candidate can be reversed in a disposable copy')
            for relative, path in self.assets.items():
                value = path.read_text()
                for before, after in reversed(patch.REPLACEMENTS[relative]):
                    self.assertEqual(value.count(after), 1)
                    value = value.replace(after, before)
                self.assertEqual(hashlib.sha256(value.encode()).hexdigest(), patch.STOCK_SHA[relative])
                path.write_text(value)
            manifest = json.loads(self.manifest.read_bytes())
            records = [entry for entry in manifest['patches'] if entry.get('installedAssetSha256') == patch.PATCHED_SHA]
            self.assertEqual(len(records), 1)
            manifest['patches'].remove(records[0])
            self.manifest.write_bytes(patch.encoded(manifest))
            lock = json.loads(self.lock.read_bytes())
            lock['libraries'][patch.DIRECTORY]['sha256'] = patch.STOCK_LIBRARY_SHA
            self.lock.write_bytes(patch.encoded(lock))
        self.assertEqual(hashlib.sha256(self.manifest.read_bytes()).hexdigest(), patch.STOCK_MANIFEST_SHA)
        self.assertEqual(hashlib.sha256(self.lock.read_bytes()).hexdigest(), patch.STOCK_LOCK_SHA)

    def tearDown(self):
        self.temporary.cleanup()

    def reject_unchanged(self, **kwargs):
        before = hashes(self.root)
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True, backup=self.backup, **kwargs)
        self.assertEqual(hashes(self.root), before)

    def test_default_dry_run_is_read_only_and_exact_candidate(self):
        before = hashes(self.root)
        result = patch.run(self.root)
        self.assertFalse(result['apply'])
        self.assertEqual(result['patchedAssetSha256'], patch.PATCHED_SHA)
        self.assertEqual(result['otherLibraryLockEntriesPreserved'], 167)
        self.assertEqual(hashes(self.root), before)
        self.assertFalse(self.backup.exists())

    def test_apply_changes_only_four_files_and_preserves_original_backups(self):
        before = hashes(self.root)
        originals = {p: p.read_bytes() for p in [*self.assets.values(), self.manifest, self.lock]}
        old_manifest = json.loads(self.manifest.read_bytes())
        old_lock = json.loads(self.lock.read_bytes())
        result = patch.run(self.root, apply=True, backup=self.backup)
        after = hashes(self.root)
        self.assertEqual({key for key in before if before[key] != after[key]}, {
            *(str(file.relative_to(self.root)) for file in self.assets.values()),
            str(self.manifest.relative_to(self.root)), str(self.lock.relative_to(self.root))})
        new_lock = json.loads(self.lock.read_bytes())
        self.assertEqual(new_lock['libraries'][patch.DIRECTORY]['sha256'], result['patchedLibrarySha256'])
        new_lock['libraries'][patch.DIRECTORY]['sha256'] = patch.STOCK_LIBRARY_SHA
        self.assertEqual(new_lock, old_lock)
        new_manifest = json.loads(self.manifest.read_bytes())
        record = new_manifest['patches'].pop()
        self.assertEqual(new_manifest, old_manifest)
        self.assertEqual(record['installedAssetSha256'], patch.PATCHED_SHA)
        self.assertEqual(record['reviewedUpstreamSource']['commit'], patch.AUTHOR_COMMIT)
        self.assertEqual(record['reviewedUpstreamCandidate']['archiveSha256'], patch.SOURCE_ARCHIVE_SHA)
        for path, original in originals.items():
            self.assertEqual((self.backup / path.relative_to(self.root)).read_bytes(), original)
        self.assertEqual(json.loads((self.backup / 'patch-receipt.json').read_bytes()), result)

    def test_existing_actual_core_editor_and_unrelated_library_lock_values_are_not_recomputed(self):
        original = json.loads(self.lock.read_bytes())
        patch.run(self.root, apply=True, backup=self.backup)
        after = json.loads(self.lock.read_bytes())
        self.assertEqual(after['runtimeSha256'], original['runtimeSha256'])
        self.assertEqual({key: value for key, value in after['libraries'].items() if key != patch.DIRECTORY},
                         {key: value for key, value in original['libraries'].items() if key != patch.DIRECTORY})

    def test_unreviewed_source_bytes_and_already_patched_assets_are_refused(self):
        for relative, path in self.assets.items():
            original = path.read_bytes()
            for replacement in [original + b'\n// unexpected\n', patch.patch_bytes(relative, original)]:
                with self.subTest(asset=relative, candidate=replacement[-30:]):
                    path.write_bytes(replacement)
                    self.reject_unchanged()
                    path.write_bytes(original)

    def test_unknown_asset_name_is_refused(self):
        with self.assertRaises(ValueError):
            patch.patch_bytes('scripts/unreviewed.js', b'anything')

    def test_unique_anchor_guard_survives_rebased_source_checksum(self):
        relative = patch.MAIN
        original = self.assets[relative].read_bytes()
        needle = patch.REPLACEMENTS[relative][1][0].encode()
        for damaged in [original.replace(needle, b''), original + b'\n' + needle]:
            with self.subTest(count=damaged.count(needle)):
                source_sha = dict(patch.STOCK_SHA)
                source_sha[relative] = hashlib.sha256(damaged).hexdigest()
                with mock.patch.object(patch, 'STOCK_SHA', source_sha):
                    with self.assertRaisesRegex(ValueError, 'unique repair anchor'):
                        patch.patch_bytes(relative, damaged)

    def test_candidate_checksum_guard_refuses_unreviewed_replacement(self):
        values = copy.deepcopy(patch.REPLACEMENTS)
        before, after = values[patch.CARD][0]
        values[patch.CARD] = ((before, after + '\n      // unreviewed'), *values[patch.CARD][1:])
        with mock.patch.object(patch, 'REPLACEMENTS', values):
            with self.assertRaisesRegex(ValueError, 'candidate checksum'):
                patch.patch_bytes(patch.CARD, self.assets[patch.CARD].read_bytes())

    def test_descriptor_version_change_is_refused(self):
        file = self.library / 'library.json'
        data = json.loads(file.read_bytes())
        data['patchVersion'] = 1
        file.write_bytes(patch.encoded(data))
        self.reject_unchanged()

    def test_any_other_target_file_change_is_refused(self):
        file = self.library / 'styles/h5p-image-sequencing.css'
        file.write_bytes(file.read_bytes() + b'\n')
        self.reject_unchanged()

    def test_target_lock_digest_and_unreviewed_other_config_edit_are_refused(self):
        original = self.lock.read_bytes()
        for mutate in ['target', 'other-library', 'core-editor']:
            data = json.loads(original)
            if mutate == 'target':
                data['libraries'][patch.DIRECTORY]['sha256'] = 'wrong'
            elif mutate == 'other-library':
                data['libraries']['H5P.Audio-1.2']['sha256'] = 'unreviewed-new-drift'
            else:
                data['runtimeSha256']['h5p-core'] = 'unreviewed-new-drift'
            self.lock.write_bytes(patch.encoded(data))
            self.reject_unchanged()
            self.lock.write_bytes(original)

    def test_manifest_any_byte_drift_is_refused(self):
        self.manifest.write_bytes(self.manifest.read_bytes() + b' ')
        self.reject_unchanged()

    def test_existing_target_provenance_is_refused_even_if_config_snapshot_is_rebased(self):
        original = self.manifest.read_bytes()
        for record in [{'path': f'h5p-libs/{patch.DIRECTORY}/{patch.MAIN}'},
                       {'paths': [f'h5p-libs/{patch.DIRECTORY}/{patch.CARD}']}]:
            data = json.loads(original)
            data['patches'].append(record)
            self.manifest.write_bytes(patch.encoded(data))
            with mock.patch.object(patch, 'STOCK_MANIFEST_SHA', hashlib.sha256(self.manifest.read_bytes()).hexdigest()):
                self.reject_unchanged()
            self.manifest.write_bytes(original)

    def test_manifest_original_asset_or_source_archive_mismatch_is_refused_after_rebase(self):
        original = self.manifest.read_bytes()
        for field in ['archiveSha256', 'installedAssetSha256']:
            data = json.loads(original)
            record = next(e for e in data['libraries'] if e.get('directory') == patch.DIRECTORY)
            if field == 'archiveSha256':
                record[field] = 'wrong'
            else:
                record[field][patch.CARD] = 'wrong'
            self.manifest.write_bytes(patch.encoded(data))
            with mock.patch.object(patch, 'STOCK_MANIFEST_SHA', hashlib.sha256(self.manifest.read_bytes()).hexdigest()):
                self.reject_unchanged()
            self.manifest.write_bytes(original)

    def test_apply_requires_external_unused_backup(self):
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True)
        self.backup.mkdir()
        self.reject_unchanged()

    def test_runtime_config_backup_and_dotdot_bypass_are_refused(self):
        for directory in ['h5p-libs/elsewhere', 'h5p-core', 'h5p-editor-core', 'config']:
            destination = self.root / 'routes/create' / directory / 'new-backup'
            with self.assertRaises(ValueError):
                patch.run(self.root, apply=True, backup=destination)
        disguised = self.root / 'nonexistent/../routes/create/config/backup'
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True, backup=disguised)

    def test_symlink_asset_descriptor_directory_and_backup_are_refused(self):
        for relative in [patch.MAIN, 'library.json']:
            file = self.library / relative
            separate = Path(self.temporary.name) / ('outside-' + file.name)
            shutil.copyfile(file, separate)
            file.unlink()
            file.symlink_to(separate)
            self.reject_unchanged()
            file.unlink()
            shutil.copyfile(separate, file)
        folder = self.library / 'scripts'
        separate_folder = Path(self.temporary.name) / 'outside-scripts'
        shutil.move(folder, separate_folder)
        folder.symlink_to(separate_folder, target_is_directory=True)
        self.reject_unchanged()
        folder.unlink()
        shutil.move(separate_folder, folder)
        separate_backup = Path(self.temporary.name) / 'external'
        separate_backup.mkdir()
        alias = Path(self.temporary.name) / 'backup-link'
        alias.symlink_to(separate_backup, target_is_directory=True)
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True, backup=alias / 'new-backup')

    def test_concurrent_input_change_before_first_own_write_is_preserved(self):
        original_write = Path.write_bytes
        originals = {p: p.read_bytes() for p in self.assets.values()}
        modified = False
        def write(target, value):
            nonlocal modified
            result = original_write(target, value)
            if not modified and target.is_relative_to(self.backup):
                modified = True
                original_write(self.manifest, self.manifest.read_bytes() + b' ')
            return result
        with mock.patch.object(Path, 'write_bytes', new=write):
            with self.assertRaisesRegex(ValueError, 'Inputs changed'):
                patch.run(self.root, apply=True, backup=self.backup)
        self.assertTrue(self.manifest.read_bytes().endswith(b' '))
        for file, original in originals.items():
            self.assertEqual(file.read_bytes(), original)

    def test_partial_write_failures_restore_all_four_original_files(self):
        for fail_at in range(1, 5):
            with self.subTest(fail_at=fail_at):
                before = hashes(self.root)
                calls = 0
                def fail_write(target, value):
                    nonlocal calls
                    calls += 1
                    target.write_bytes(value[:10] if calls == fail_at else value)
                    if calls == fail_at:
                        raise OSError('synthetic interrupted disk write')
                backup = self.backup.with_name('backup-' + str(fail_at))
                with self.assertRaises(OSError):
                    patch.run(self.root, apply=True, backup=backup, writer=fail_write)
                self.assertEqual(hashes(self.root), before)
                self.assertFalse((backup / 'patch-receipt.json').exists())

    def test_success_receipt_failure_also_rolls_back(self):
        original_write = Path.write_bytes
        before = hashes(self.root)
        def write(target, value):
            if target.name == 'patch-receipt.json':
                raise OSError('synthetic receipt failure')
            return original_write(target, value)
        with mock.patch.object(Path, 'write_bytes', new=write):
            with self.assertRaises(OSError):
                patch.run(self.root, apply=True, backup=self.backup)
        self.assertEqual(hashes(self.root), before)

    def test_disposable_candidate_executes_real_native_code(self):
        patch.run(self.root, apply=True, backup=self.backup)
        node = shutil.which('node')
        self.assertIsNotNone(node)
        result = subprocess.run([node, str(ROOT / 'tests/h5p-maintenance/test_image_sequencing_runtime.mjs'),
                                 str(self.library)], cwd=ROOT, capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        proof = json.loads(result.stdout)
        self.assertEqual(proof['qualification'], 'Untrusted synthetic DOM input in network-disabled JSDOM, not real Chrome')
        self.assertTrue(proof['allFourRepairsVerified'])
        self.assertEqual(proof['nativeAnsweredScores'], [0, 1, 3])
        self.assertEqual(proof['completedEvents'], 0)


if __name__ == '__main__':
    unittest.main()
