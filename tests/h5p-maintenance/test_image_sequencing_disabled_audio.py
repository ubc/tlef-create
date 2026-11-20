"""Disposable-only guards for the post-four Image Sequencing audio repair."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from single_choice_set_retry_snapshot_compat import normalize_b18_scs_retry_snapshot_in_disposable_copy
from single_choice_set_snapshot_compat import ASSET as SCS_ASSET, normalize_b18_scs_snapshot_in_disposable_copy
from image_multiple_hotspots_snapshot_compat import normalize_b17_snapshot_in_disposable_copy
from three_image_snapshot_compat import ASSET as B18_ASSET, normalize_b18_snapshot_in_disposable_copy

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('image_sequencing_audio_patch', ROOT / 'scripts/h5p/patches/image-sequencing-disabled-audio.py')
patch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)


def hashes(directory):
    return {str(file.relative_to(directory)): hashlib.sha256(file.read_bytes()).hexdigest()
            for file in directory.rglob('*') if file.is_file()}


class ImageSequencingDisabledAudioPatch(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='create-image-seq-audio-patch-', dir='/private/tmp')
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
        self.main = self.library / patch.MAIN
        self.card = self.library / patch.CARD
        self.manifest = self.root / 'routes/create/config/h5p-runtime-manifest.json'
        self.lock = self.root / 'routes/create/config/h5p-library-lock.json'
        scs=self.root/SCS_ASSET
        scs.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(ROOT/SCS_ASSET,scs)
        normalize_b18_scs_retry_snapshot_in_disposable_copy(self.root)
        normalize_b18_scs_snapshot_in_disposable_copy(self.root)
        normalize_b18_snapshot_in_disposable_copy(self.root)
        normalize_b17_snapshot_in_disposable_copy(self.root)
        # Recognize only the exact approved candidate. Reverse it exclusively in
        # this disposable copy so maintenance regression remains usable later.
        if hashlib.sha256(self.main.read_bytes()).hexdigest() == patch.PATCHED_SHA:
            value = self.main.read_text()
            self.assertEqual(value.count(patch.AFTER), 1)
            self.main.write_text(value.replace(patch.AFTER, patch.BEFORE))
            manifest = json.loads(self.manifest.read_bytes())
            records = [p for p in manifest['patches'] if p.get('installedAssetSha256') == {patch.MAIN: patch.PATCHED_SHA}]
            self.assertEqual(len(records), 1)
            manifest['patches'].remove(records[0])
            self.manifest.write_bytes(patch.encoded(manifest))
            lock = json.loads(self.lock.read_bytes())
            lock['libraries'][patch.DIRECTORY]['sha256'] = patch.BASE_LIBRARY_SHA
            self.lock.write_bytes(patch.encoded(lock))
        self.assertEqual(hashlib.sha256(self.main.read_bytes()).hexdigest(), patch.BASE_SHA)
        self.assertEqual(hashlib.sha256(self.manifest.read_bytes()).hexdigest(), patch.BASE_MANIFEST_SHA)
        self.assertEqual(hashlib.sha256(self.lock.read_bytes()).hexdigest(), patch.BASE_LOCK_SHA)

    def tearDown(self):
        self.temporary.cleanup()

    def reject_unchanged(self, **kwargs):
        before = hashes(self.root)
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True, backup=self.backup, **kwargs)
        self.assertEqual(hashes(self.root), before)

    def test_default_read_only_candidate_and_cli(self):
        before = hashes(self.root)
        result = patch.run(self.root)
        self.assertFalse(result['apply'])
        self.assertEqual(result['patchedAssetSha256'], {patch.MAIN: patch.PATCHED_SHA})
        self.assertEqual(result['patchedLibrarySha256'], patch.PATCHED_LIBRARY_SHA)
        self.assertEqual(result['otherLibraryLockEntriesPreserved'], 167)
        self.assertEqual(hashes(self.root), before)
        self.assertFalse(self.backup.exists())

    def test_apply_changes_only_main_manifest_lock_and_backs_up_three_originals(self):
        before = hashes(self.root)
        originals = {p: p.read_bytes() for p in [self.main, self.manifest, self.lock]}
        old_manifest, old_lock = json.loads(self.manifest.read_bytes()), json.loads(self.lock.read_bytes())
        result = patch.run(self.root, apply=True, backup=self.backup)
        after = hashes(self.root)
        self.assertEqual({key for key in before if before[key] != after[key]},
                         {str(p.relative_to(self.root)) for p in originals})
        manifest = json.loads(self.manifest.read_bytes())
        new_record = manifest['patches'].pop()
        self.assertEqual(manifest, old_manifest)
        self.assertEqual(new_record['previousPatchRecordSha256'], patch.FIRST_RECORD_SHA)
        self.assertEqual(new_record['installedAssetSha256'], {patch.MAIN: patch.PATCHED_SHA})
        lock = json.loads(self.lock.read_bytes())
        lock['libraries'][patch.DIRECTORY]['sha256'] = patch.BASE_LIBRARY_SHA
        self.assertEqual(lock, old_lock)
        for p, original in originals.items():
            self.assertEqual((self.backup / p.relative_to(self.root)).read_bytes(), original)
        self.assertEqual(json.loads((self.backup / 'patch-receipt.json').read_bytes()), result)

    def test_prior_repair_shared_audio_other_libraries_and_core_editor_are_unchanged(self):
        originals = hashes(self.root)
        prior = json.loads(self.manifest.read_bytes())['patches'][-1]
        patch.run(self.root, apply=True, backup=self.backup)
        self.assertEqual(json.loads(self.manifest.read_bytes())['patches'][-2], prior)
        changed = {str(p.relative_to(self.root)) for p in (self.main, self.manifest, self.lock)}
        for name, digest in originals.items():
            if name not in changed:
                self.assertEqual(hashes(self.root)[name], digest)

    def test_unreviewed_source_and_repeat_apply_are_refused(self):
        original = self.main.read_bytes()
        for value in [original + b'\n// unexpected\n', patch.patch_bytes(original)]:
            self.main.write_bytes(value)
            self.reject_unchanged()
        self.main.write_bytes(original)
        patch.run(self.root, apply=True, backup=self.backup)
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True, backup=self.backup.with_name('second'))

    def test_unique_anchor_and_candidate_sha_guards(self):
        original = self.main.read_bytes()
        for value in [original.replace(patch.BEFORE.encode(), b''), original + b'\n' + patch.BEFORE.encode()]:
            with mock.patch.object(patch, 'BASE_SHA', hashlib.sha256(value).hexdigest()):
                with self.assertRaisesRegex(ValueError, 'unique audio repair anchor'):
                    patch.patch_bytes(value)
        with mock.patch.object(patch, 'AFTER', patch.AFTER + '\n// unreviewed'):
            with self.assertRaisesRegex(ValueError, 'candidate checksum'):
                patch.patch_bytes(original)

    def test_descriptor_and_card_and_other_target_file_changes_are_refused(self):
        for name in ['library.json', patch.CARD, 'styles/h5p-image-sequencing.css']:
            p = self.library / name
            original = p.read_bytes()
            if name == 'library.json':
                value = json.loads(original)
                value['patchVersion'] = 1
                p.write_bytes(patch.encoded(value))
            else:
                p.write_bytes(original + b'\n')
            self.reject_unchanged()
            p.write_bytes(original)

    def test_manifest_and_lock_any_byte_drift_are_refused(self):
        for p in [self.manifest, self.lock]:
            original = p.read_bytes()
            p.write_bytes(original + b' ')
            self.reject_unchanged()
            p.write_bytes(original)

    def test_prior_provenance_guard_cannot_be_bypassed_by_rebased_manifest_hash(self):
        original = self.manifest.read_bytes()
        for kind in ['missing', 'changed', 'duplicate', 'additional']:
            value = json.loads(original)
            prior = value['patches'][-1]
            if kind == 'missing':
                value['patches'].remove(prior)
            elif kind == 'changed':
                prior['reason'] += ' changed'
            elif kind == 'duplicate':
                value['patches'].append(copy.deepcopy(prior))
            else:
                value['patches'].append({'path': f'h5p-libs/{patch.DIRECTORY}/{patch.MAIN}'})
            self.manifest.write_bytes(patch.encoded(value))
            with mock.patch.object(patch, 'BASE_MANIFEST_SHA', hashlib.sha256(self.manifest.read_bytes()).hexdigest()):
                self.reject_unchanged()
        self.manifest.write_bytes(original)

    def test_archive_and_target_lock_guards_survive_snapshot_rebase(self):
        original = self.manifest.read_bytes()
        value = json.loads(original)
        next(p for p in value['libraries'] if p.get('directory') == patch.DIRECTORY)['archiveSha256'] = 'wrong'
        self.manifest.write_bytes(patch.encoded(value))
        with mock.patch.object(patch, 'BASE_MANIFEST_SHA', hashlib.sha256(self.manifest.read_bytes()).hexdigest()):
            self.reject_unchanged()
        self.manifest.write_bytes(original)
        value = json.loads(self.lock.read_bytes())
        value['libraries'][patch.DIRECTORY]['sha256'] = 'wrong'
        self.lock.write_bytes(patch.encoded(value))
        with mock.patch.object(patch, 'BASE_LOCK_SHA', hashlib.sha256(self.lock.read_bytes()).hexdigest()):
            self.reject_unchanged()

    def test_apply_requires_unused_external_backup_and_rejects_dotdot(self):
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True)
        for name in ['h5p-libs', 'h5p-core', 'h5p-editor-core', 'config']:
            with self.assertRaises(ValueError):
                patch.run(self.root, apply=True, backup=self.root / 'routes/create' / name / 'new')
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True, backup=self.root / 'absent/../routes/create/config/new')
        self.backup.mkdir()
        self.reject_unchanged()

    def test_symlink_assets_descriptor_directory_and_backup_are_refused(self):
        for name in [patch.MAIN, patch.CARD, 'library.json']:
            p = self.library / name
            separate = Path(self.temporary.name) / ('outside-' + p.name)
            shutil.copyfile(p, separate)
            p.unlink(); p.symlink_to(separate)
            self.reject_unchanged()
            p.unlink(); shutil.copyfile(separate, p)
        folder, separate = self.library / 'scripts', Path(self.temporary.name) / 'scripts'
        shutil.move(folder, separate); folder.symlink_to(separate, target_is_directory=True)
        self.reject_unchanged()
        folder.unlink(); shutil.move(separate, folder)
        alias = Path(self.temporary.name) / 'alias'
        alias.symlink_to(self.root, target_is_directory=True)
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True, backup=alias / 'new')

    def test_concurrent_input_change_before_first_write_is_preserved(self):
        original_write, modified = Path.write_bytes, False
        def write(target, value):
            nonlocal modified
            result = original_write(target, value)
            if not modified and target.is_relative_to(self.backup):
                modified = True
                original_write(self.manifest, self.manifest.read_bytes() + b' ')
            return result
        original_main = self.main.read_bytes()
        with mock.patch.object(Path, 'write_bytes', new=write):
            with self.assertRaisesRegex(ValueError, 'Inputs changed'):
                patch.run(self.root, apply=True, backup=self.backup)
        self.assertTrue(self.manifest.read_bytes().endswith(b' '))
        self.assertEqual(self.main.read_bytes(), original_main)

    def test_all_three_partial_write_failures_restore_original_bytes(self):
        for fail_at in range(1, 4):
            before, calls = hashes(self.root), 0
            def writer(target, value):
                nonlocal calls
                calls += 1
                target.write_bytes(value[:10] if calls == fail_at else value)
                if calls == fail_at:
                    raise OSError('synthetic partial write')
            backup = self.backup.with_name(f'failure-{fail_at}')
            with self.assertRaises(OSError):
                patch.run(self.root, apply=True, backup=backup, writer=writer)
            self.assertEqual(hashes(self.root), before)
            self.assertFalse((backup / 'patch-receipt.json').exists())

    def test_receipt_failure_rolls_back_and_retains_original_backups(self):
        original_write, before = Path.write_bytes, hashes(self.root)
        def write(target, value):
            if target.name == 'patch-receipt.json':
                raise OSError('synthetic receipt failure')
            return original_write(target, value)
        with mock.patch.object(Path, 'write_bytes', new=write):
            with self.assertRaises(OSError):
                patch.run(self.root, apply=True, backup=self.backup)
        self.assertEqual(hashes(self.root), before)
        self.assertTrue((self.backup / self.main.relative_to(self.root)).is_file())

    def test_successful_writer_corruption_is_detected_and_rolled_back(self):
        before = hashes(self.root)
        def writer(target, value):
            target.write_bytes(value + b' ' if target == self.lock else value)
        with self.assertRaisesRegex(ValueError, 'did not match'):
            patch.run(self.root, apply=True, backup=self.backup, writer=writer)
        self.assertEqual(hashes(self.root), before)

    def test_candidate_executes_all_previous_native_repairs(self):
        patch.run(self.root, apply=True, backup=self.backup)
        result = subprocess.run([shutil.which('node'), str(ROOT / 'tests/h5p-maintenance/test_image_sequencing_runtime.mjs'),
                                 str(self.library)], cwd=ROOT, capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertTrue(json.loads(result.stdout)['allFourRepairsVerified'])

    def test_actual_stop_audio_body_with_native_disabled_button_dom(self):
        patch.run(self.root, apply=True, backup=self.backup)
        result = subprocess.run([shutil.which('node'), str(ROOT / 'tests/h5p-maintenance/test_image_sequencing_disabled_audio_runtime.mjs'),
                                 str(self.library)], cwd=ROOT, capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        proof = json.loads(result.stdout)
        self.assertTrue(proof['stopAudioDOMVerified'])
        self.assertFalse(proof['realMediaPlaybackCertified'])

    def test_original_four_repair_suite_reverses_fifth_only_inside_its_disposable_copy(self):
        patch.run(self.root, apply=True, backup=self.backup)
        source = ROOT / 'scripts/h5p/patches/image-sequencing-disabled-audio.py'
        target = self.root / source.relative_to(ROOT)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
        original_spec = importlib.util.spec_from_file_location('image_sequencing_original_test_compat',
                         ROOT / 'tests/h5p-maintenance/test_image_sequencing_patch.py')
        original = importlib.util.module_from_spec(original_spec)
        original_spec.loader.exec_module(original)
        # The inner setup must start at the exact current snapshot, before it
        # performs B18 then B17 reversals. Its source copy remains untouched.
        for relative in [SCS_ASSET, B18_ASSET, 'routes/create/config/h5p-runtime-manifest.json', 'routes/create/config/h5p-library-lock.json']:
            shutil.copyfile(ROOT / relative, self.root / relative)
        baseline = hashes(self.root)
        with mock.patch.object(original, 'ROOT', self.root), mock.patch.object(sys, 'dont_write_bytecode', True):
            case = original.ImageSequencingPatch('test_default_dry_run_is_read_only_and_exact_candidate')
            result = unittest.TestResult()
            case.run(result)
        self.assertEqual(result.testsRun, 1)
        self.assertEqual(result.errors, [])
        self.assertEqual(result.failures, [])
        self.assertEqual(hashes(self.root), baseline, 'The source of the nested disposable copy must remain patched')


if __name__ == '__main__':
    unittest.main()
