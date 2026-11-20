"""Exact Find Multiple Hotspots repair; all mutations are in disposable copies."""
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
from three_image_snapshot_compat import ASSET as B18_ASSET, normalize_b18_snapshot_in_disposable_copy

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('multiple_hotspots_patch', ROOT / 'scripts/h5p/patches/image-multiple-hotspots-native-runtime.py')
patch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)


def hashes(directory):
    return {str(p.relative_to(directory)): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in directory.rglob('*') if p.is_file()}


class ImageMultipleHotspotsPatch(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='create-multiple-hotspots-patch-', dir='/private/tmp')
        self.root = Path(self.temporary.name) / 'repo'
        self.backup = Path(self.temporary.name) / 'backup'
        self.library = self.root / 'routes/create/h5p-libs' / patch.DIRECTORY
        shutil.copytree(ROOT / 'routes/create/h5p-libs' / patch.DIRECTORY, self.library)
        paths = ['routes/create/config/h5p-runtime-manifest.json', 'routes/create/config/h5p-library-lock.json', B18_ASSET,
                 patch.SVG_SOURCE, patch.SVG_MATCH, 'routes/create/h5p-libs/H5P.Question-1.4/scripts/question.js',
                 'routes/create/h5p-editor-core/scripts/h5peditor.js']
        for relative in paths:
            target = self.root / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / relative, target)
        self.assets = {name: self.library / name for name in (patch.MAIN, patch.CSS, patch.SVG)}
        self.manifest = self.root / paths[0]
        self.lock = self.root / paths[1]
        scs=self.root/SCS_ASSET
        scs.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(ROOT/SCS_ASSET,scs)
        normalize_b18_scs_retry_snapshot_in_disposable_copy(self.root)
        normalize_b18_scs_snapshot_in_disposable_copy(self.root)
        normalize_b18_snapshot_in_disposable_copy(self.root)
        # Future regression may start from the exact reviewed repair. Undo only
        # that candidate in this disposable copy, never in the real runtime.
        if patch.sha(self.assets[patch.MAIN].read_bytes()) == patch.PATCHED_SHA[patch.MAIN]:
            for name in patch.STOCK_SHA:
                value = self.assets[name].read_text()
                self.assertEqual(patch.sha(value.encode()), patch.PATCHED_SHA[name])
                for before, after in reversed(patch.REPLACEMENTS[name]):
                    self.assertEqual(value.count(after), 1)
                    value = value.replace(after, before)
                self.assets[name].write_text(value)
            self.assertEqual(patch.sha(self.assets[patch.SVG].read_bytes()), patch.PATCHED_SHA[patch.SVG])
            self.assets[patch.SVG].unlink()
            manifest = json.loads(self.manifest.read_bytes())
            records = [p for p in manifest['patches'] if p.get('installedAssetSha256') == patch.PATCHED_SHA]
            self.assertEqual(len(records), 1)
            manifest['patches'].remove(records[0])
            self.manifest.write_bytes(patch.encoded(manifest))
            lock = json.loads(self.lock.read_bytes())
            lock['libraries'][patch.DIRECTORY]['sha256'] = patch.STOCK_LIBRARY_SHA
            self.lock.write_bytes(patch.encoded(lock))
        for name, digest in patch.STOCK_SHA.items():
            self.assertEqual(patch.sha(self.assets[name].read_bytes()), digest)
        self.assertEqual(patch.sha(self.manifest.read_bytes()), patch.STOCK_MANIFEST_SHA)
        self.assertEqual(patch.sha(self.lock.read_bytes()), patch.STOCK_LOCK_SHA)

    def tearDown(self):
        self.temporary.cleanup()

    def reject_unchanged(self):
        before = hashes(self.root)
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True, backup=self.backup)
        self.assertEqual(hashes(self.root), before)

    def test_default_read_only_exact_candidate(self):
        before = hashes(self.root)
        summary = patch.run(self.root)
        self.assertFalse(summary['apply'])
        self.assertEqual(summary['patchedAssetSha256'], patch.PATCHED_SHA)
        self.assertEqual(summary['patchedLibrarySha256'], patch.PATCHED_LIBRARY_SHA)
        self.assertEqual(summary['otherLibraryLockEntriesPreserved'], 167)
        self.assertEqual(hashes(self.root), before)
        self.assertFalse(self.backup.exists())

    def test_apply_changes_exact_five_files_and_backs_up_absent_svg(self):
        before = hashes(self.root)
        originals = {p: p.read_bytes() for p in [self.assets[patch.MAIN], self.assets[patch.CSS], self.manifest, self.lock]}
        old_manifest, old_lock = json.loads(self.manifest.read_bytes()), json.loads(self.lock.read_bytes())
        result = patch.run(self.root, apply=True, backup=self.backup)
        after = hashes(self.root)
        changed = {name for name in before.keys() | after.keys() if before.get(name) != after.get(name)}
        self.assertEqual(changed, {str(p.relative_to(self.root)) for p in [*self.assets.values(), self.manifest, self.lock]})
        manifest = json.loads(self.manifest.read_bytes())
        record = manifest['patches'].pop()
        self.assertEqual(manifest, old_manifest)
        self.assertEqual(record['installedAssetSha256'], patch.PATCHED_SHA)
        self.assertEqual(record['sourceAssetSha256'][patch.SVG], None)
        self.assertFalse(record['upstream']['unrelatedResumeScaffoldingImported'])
        self.assertEqual(record['upstream']['authorCommit'], patch.AUTHOR_COMMIT)
        lock = json.loads(self.lock.read_bytes())
        lock['libraries'][patch.DIRECTORY]['sha256'] = patch.STOCK_LIBRARY_SHA
        self.assertEqual(lock, old_lock, 'All 167 other entries/core/editor drift are preserved')
        for p, value in originals.items():
            self.assertEqual((self.backup / p.relative_to(self.root)).read_bytes(), value)
        self.assertEqual(json.loads((self.backup / 'absent-before.json').read_bytes()),
                         [str(self.assets[patch.SVG].relative_to(self.root))])
        self.assertEqual(json.loads((self.backup / 'patch-receipt.json').read_bytes()), result)

    def test_descriptor_semantics_shared_question_core_and_editor_unchanged(self):
        before = hashes(self.root)
        patch.run(self.root, apply=True, backup=self.backup)
        changed = {str(p.relative_to(self.root)) for p in [*self.assets.values(), self.manifest, self.lock]}
        for name, digest in before.items():
            if name not in changed:
                self.assertEqual(hashes(self.root)[name], digest)

    def test_source_tamper_unknown_asset_and_repeat_apply_refused(self):
        for name in patch.STOCK_SHA:
            p = self.assets[name]
            original = p.read_bytes()
            for value in [original + b' ', patch.patch_bytes(name, original)]:
                p.write_bytes(value)
                self.reject_unchanged()
            p.write_bytes(original)
        with self.assertRaises(ValueError):
            patch.patch_bytes('unreviewed.js', b'')
        patch.run(self.root, apply=True, backup=self.backup)
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True, backup=self.backup.with_name('second'))

    def test_unique_anchor_and_candidate_sha_guards(self):
        for name in patch.STOCK_SHA:
            original = self.assets[name].read_bytes()
            before, after = patch.REPLACEMENTS[name][0]
            for value in [original.replace(before.encode(), b''), original + before.encode()]:
                with mock.patch.dict(patch.STOCK_SHA, {name: patch.sha(value)}):
                    with self.assertRaisesRegex(ValueError, 'unique repair anchor'):
                        patch.patch_bytes(name, value)
            altered = dict(patch.REPLACEMENTS)
            altered[name] = ((before, after + '\n// unreviewed'), *altered[name][1:])
            with mock.patch.object(patch, 'REPLACEMENTS', altered):
                with self.assertRaisesRegex(ValueError, 'candidate checksum'):
                    patch.patch_bytes(name, original)

    def test_descriptor_and_full_directory_tamper_refused(self):
        for name in ['library.json', 'semantics.json']:
            p = self.library / name
            original = p.read_bytes()
            if name == 'library.json':
                value = json.loads(original); value['patchVersion'] = 2
                p.write_bytes(patch.encoded(value))
            else:
                p.write_bytes(original + b' ')
            self.reject_unchanged()
            p.write_bytes(original)
        extra = self.library / 'unreviewed.js'
        extra.write_bytes(b'new asset')
        self.reject_unchanged()

    def test_manifest_lock_byte_drift_refused(self):
        for p in [self.manifest, self.lock]:
            original = p.read_bytes(); p.write_bytes(original + b' ')
            self.reject_unchanged(); p.write_bytes(original)

    def test_existing_new_svg_wrong_core_svg_and_single_hotspot_mismatch_refused(self):
        svg = self.assets[patch.SVG]
        svg.write_bytes((self.root / patch.SVG_SOURCE).read_bytes())
        self.reject_unchanged(); svg.unlink()
        for relative in [patch.SVG_SOURCE, patch.SVG_MATCH]:
            p = self.root / relative
            original = p.read_bytes(); p.write_bytes(original + b' ')
            self.reject_unchanged(); p.write_bytes(original)

    def test_provenance_original_inventory_archive_and_target_lock_rebase_cannot_bypass(self):
        original = self.manifest.read_bytes()
        for kind in ['duplicate', 'missing', 'wrong-inventory', 'archive', 'patch']:
            value = json.loads(original)
            entry = next(p for p in value['libraries'] if p['directory'] == patch.DIRECTORY)
            if kind == 'duplicate': value['libraries'].append(copy.deepcopy(entry))
            elif kind == 'missing': value['libraries'].remove(entry)
            elif kind == 'wrong-inventory': entry['installedAssetSha256'][patch.MAIN] = 'wrong'
            elif kind == 'archive': entry['archiveSha256'] = 'wrong'
            else: value['patches'].append({'paths': [f'h5p-libs/{patch.DIRECTORY}/{patch.MAIN}']})
            self.manifest.write_bytes(patch.encoded(value))
            with mock.patch.object(patch, 'STOCK_MANIFEST_SHA', patch.sha(self.manifest.read_bytes())):
                self.reject_unchanged()
        self.manifest.write_bytes(original)
        value = json.loads(self.lock.read_bytes())
        value['libraries'][patch.DIRECTORY]['sha256'] = 'wrong'
        self.lock.write_bytes(patch.encoded(value))
        with mock.patch.object(patch, 'STOCK_LOCK_SHA', patch.sha(self.lock.read_bytes())):
            self.reject_unchanged()

    def test_candidate_full_directory_digest_guard(self):
        with mock.patch.object(patch, 'PATCHED_LIBRARY_SHA', 'wrong'):
            self.reject_unchanged()

    def test_missing_required_source_refused(self):
        self.assets[patch.MAIN].unlink()
        self.reject_unchanged()

    def test_apply_requires_unused_external_backup_and_resolved_dotdot(self):
        with self.assertRaises(ValueError): patch.run(self.root, apply=True)
        for name in ['h5p-libs', 'h5p-core', 'h5p-editor-core', 'config']:
            with self.assertRaises(ValueError):
                patch.run(self.root, apply=True, backup=self.root / 'routes/create' / name / 'new')
        with self.assertRaises(ValueError):
            patch.run(self.root, apply=True, backup=self.root / 'absent/../routes/create/config/new')
        self.backup.mkdir(); self.reject_unchanged()

    def test_symlink_inputs_directory_and_backup_refused(self):
        for p in [self.assets[patch.MAIN], self.assets[patch.CSS], self.library / 'library.json', self.root / patch.SVG_SOURCE]:
            target = Path(self.temporary.name) / ('outside-' + p.name)
            shutil.copyfile(p, target); p.unlink(); p.symlink_to(target)
            self.reject_unchanged()
            p.unlink(); shutil.copyfile(target, p)
        extra = self.library / 'symlink-child'
        extra.symlink_to(self.root / patch.SVG_MATCH)
        self.reject_unchanged(); extra.unlink()
        target = Path(self.temporary.name) / 'actual-library'
        shutil.move(self.library, target); self.library.symlink_to(target, target_is_directory=True)
        self.reject_unchanged(); self.library.unlink(); shutil.move(target, self.library)
        alias = Path(self.temporary.name) / 'alias'; alias.symlink_to(self.root, target_is_directory=True)
        with self.assertRaises(ValueError): patch.run(self.root, apply=True, backup=alias / 'new')

    def test_concurrent_input_change_before_first_write_is_preserved(self):
        original_write, changed = Path.write_bytes, False
        def write(target, value):
            nonlocal changed
            result = original_write(target, value)
            if not changed and target.is_relative_to(self.backup):
                changed = True
                original_write(self.manifest, self.manifest.read_bytes() + b' ')
            return result
        original = self.assets[patch.MAIN].read_bytes()
        with mock.patch.object(Path, 'write_bytes', new=write):
            with self.assertRaisesRegex(ValueError, 'Inputs changed'):
                patch.run(self.root, apply=True, backup=self.backup)
        self.assertTrue(self.manifest.read_bytes().endswith(b' '))
        self.assertEqual(self.assets[patch.MAIN].read_bytes(), original)
        self.assertFalse(self.assets[patch.SVG].exists())

    def test_all_five_partial_writes_restore_bytes_and_original_svg_absence(self):
        for fail_at in range(1, 6):
            before, calls = hashes(self.root), 0
            def writer(target, value):
                nonlocal calls
                calls += 1
                target.write_bytes(value[:10] if calls == fail_at else value)
                if calls == fail_at: raise OSError('synthetic partial write')
            backup = self.backup.with_name(f'partial-{fail_at}')
            with self.assertRaises(OSError): patch.run(self.root, apply=True, backup=backup, writer=writer)
            self.assertEqual(hashes(self.root), before)
            self.assertFalse(self.assets[patch.SVG].exists())
            self.assertFalse((backup / 'patch-receipt.json').exists())

    def test_source_svg_race_or_config_symlink_before_first_write_is_refused(self):
        for kind in ['svg', 'symlink']:
            backup = self.backup.with_name('race-' + kind)
            original_write, changed = Path.write_bytes, False
            source = self.root / patch.SVG_SOURCE
            original_svg, original_manifest = source.read_bytes(), self.manifest.read_bytes()
            alias = Path(self.temporary.name) / 'config-alias'
            def write(target, value):
                nonlocal changed
                result = original_write(target, value)
                if not changed and target.is_relative_to(backup):
                    changed = True
                    if kind == 'svg': original_write(source, original_svg + b' ')
                    else:
                        original_write(alias, original_manifest)
                        self.manifest.unlink(); self.manifest.symlink_to(alias)
                return result
            original_main = self.assets[patch.MAIN].read_bytes()
            with mock.patch.object(Path, 'write_bytes', new=write):
                with self.assertRaises(ValueError): patch.run(self.root, apply=True, backup=backup)
            self.assertEqual(self.assets[patch.MAIN].read_bytes(), original_main)
            self.assertFalse(self.assets[patch.SVG].exists())
            if kind == 'svg':
                self.assertEqual(source.read_bytes(), original_svg + b' ')
                source.write_bytes(original_svg)
            else:
                self.assertTrue(self.manifest.is_symlink())
                self.manifest.unlink(); self.manifest.write_bytes(original_manifest)

    def test_receipt_failure_restores_original_bytes_and_svg_absence(self):
        original_write, before = Path.write_bytes, hashes(self.root)
        def write(target, value):
            if target.name == 'patch-receipt.json': raise OSError('synthetic receipt failure')
            return original_write(target, value)
        with mock.patch.object(Path, 'write_bytes', new=write):
            with self.assertRaises(OSError): patch.run(self.root, apply=True, backup=self.backup)
        self.assertEqual(hashes(self.root), before)
        self.assertFalse(self.assets[patch.SVG].exists())
        self.assertEqual(len(json.loads((self.backup / 'absent-before.json').read_bytes())), 1)

    def test_writer_corruption_and_unexpected_new_directory_asset_roll_back(self):
        before = hashes(self.root)
        def writer(target, value): target.write_bytes(value + b' ' if target == self.lock else value)
        with self.assertRaisesRegex(ValueError, 'did not match'):
            patch.run(self.root, apply=True, backup=self.backup, writer=writer)
        self.assertEqual(hashes(self.root), before)
        extra = self.library / 'foreign-concurrent.js'
        def adding_writer(target, value):
            target.write_bytes(value)
            if target == self.assets[patch.SVG]: extra.write_bytes(b'concurrent independent input')
        with self.assertRaisesRegex(ValueError, 'Unexpected candidate directory'):
            patch.run(self.root, apply=True, backup=self.backup.with_name('foreign'), writer=adding_writer)
        self.assertEqual(extra.read_bytes(), b'concurrent independent input')
        extra.unlink()
        self.assertEqual(hashes(self.root), before)

    def test_actual_native_candidate_lifecycle_with_unmodified_core_dependencies(self):
        patch.run(self.root, apply=True, backup=self.backup)
        result = subprocess.run([shutil.which('node'), str(ROOT / 'tests/h5p-maintenance/test_image_multiple_hotspots_runtime.mjs'),
                                 str(self.library)], cwd=ROOT, capture_output=True, text=True, timeout=45)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        proof = json.loads(result.stdout)
        self.assertTrue(proof['allLifecycleRepairsVerified'])
        self.assertFalse(proof['trustedBrowserInputCertified'])
        self.assertFalse(proof['imageDecodingCertified'])
        self.assertEqual(len(proof['observations']), 6)


if __name__ == '__main__':
    unittest.main()
