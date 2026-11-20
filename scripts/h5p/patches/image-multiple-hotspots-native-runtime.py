#!/usr/bin/env python3
"""Exact-byte portable Find Multiple Hotspots 1.0.1 repair; dry-run by default.

Candidate/apply touches only its JS, CSS, new local loader SVG, provenance and
its target library lock digest. Root owns approval/apply. Existing descriptor,
semantics, teacher key/geometry, max-score algorithm and shared Question stay.
"""
import argparse
import copy
import hashlib
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DIRECTORY = 'H5P.ImageMultipleHotspotQuestion-1.0'
MAIN = 'image-multiple-hotspot-question.js'
CSS = 'image-multiple-hotspot-question.css'
SVG = 'h5p.svg'
STOCK_SHA = {MAIN: 'd107ef9196e2907b80d59621d7de1c8f2c74963fb4871f5cba97e9a25f976629',
             CSS: '1ae28871bae38f08a328b36bf03e3e5055a1bfa0fd0e37630a29f5d1ea789ffc'}
PATCHED_SHA = {MAIN: '484f7d19c11ed12d6bce5c23d7e70cd545cd29c1224553c28293ab2c34e56322', CSS: 'e86130d9aac3fd6a0e4e6214652d88a384b4837c5e74a3ed6663aff78922ce5f', SVG: 'dafbb2661ab0d3c57e6337a030afaab359ea7bc01e3a0f61afb2658c84049ef0'}
STOCK_LIBRARY_SHA = '3f0b010f0f5ae93ce9aceed66a13d185db818c1082a0c847259cf51c1a3857a2'
PATCHED_LIBRARY_SHA = '3cc5afe4bcc211dd4b9658849fe16e2a60af36d088283e9b57a7df624c7ca515'
STOCK_MANIFEST_SHA = 'baba34fa92ea1c2f7af994f16877da35619def28cfeb4ba7b182e60fa5059e83'
STOCK_LOCK_SHA = '95d890cd5a512e3593c42c76ac1b893dd48721164a7d3d4b6af403369afd54fe'
SOURCE_ARCHIVE_SHA = 'c7eaeccabcffa0ebbd5af8a7efd7f1df72ec788a63a9c5c2e9fd17fa96ef24ac'
AUTHOR_COMMIT = 'cdd4ff6f9e69febedfcff8374d1f3c3220e9cac8'
SVG_SOURCE = 'routes/create/h5p-core/images/h5p.svg'
SVG_MATCH = 'routes/create/h5p-libs/H5P.ImageHotspotQuestion-1.8/h5p.svg'
SOLUTION_CLASS = 'h5p-multi-hotspot-solution'

SOLUTION_BEFORE = '''    var self = this;
    var foundSolution = false;

    this.hotspotSettings.hotspot.forEach(function (hotspot, index) {
      if (hotspot.userSettings.correct && !foundSolution) {
        var $correctHotspot = self.$hotspots[index];
        self.createHotspotFeedback($correctHotspot, {offsetX: ($correctHotspot.width() / 2), offsetY: ($correctHotspot.height() / 2)}, hotspot);
        foundSolution = true;
      }
    });'''
SOLUTION_AFTER = '''    if (this.showingSolutions) {
      return;
    }
    this.showingSolutions = true;
    this.$hotspots.forEach(function ($hotspot) {
      $hotspot.addClass('h5p-multi-hotspot-solution');
    });
    if (this.params.behaviour.enableRetry !== false) {
      this.showButton('retry-button');
    }
    this.setFeedback(undefined, this.score, this.maxScore);'''
RESET_BEFORE = '''    // Remove hotspot feedback
    if (this.hotspotFeedback.$element) {
      this.hotspotFeedback.$element.remove();
    }

    // Remove any correct hotspots from array
    this.correctHotspotFeedback = [];

    this.score = 0;
    this.hotspotFeedback.hotspotChosen = false;

    // Hide retry button
    this.hideButton('retry-button');

    // Clear feedback
    this.setFeedback();'''
RESET_AFTER = '''    // Remove every own marker and clear transient learner selection.
    this.$imageWrapper.find('.hotspot-feedback').remove();
    this.$imageWrapper.find('.h5p-multi-hotspot-solution').removeClass('h5p-multi-hotspot-solution');
    this.hotspotSettings.hotspot.forEach(function (hotspot) {
      delete hotspot.userSettings.selected;
    });
    this.correctHotspotFeedback = [];
    this.hotspotFeedback = { hotspotChosen: false };
    this.showingSolutions = false;
    this.score = 0;

    this.hideButton('retry-button');
    this.setFeedback(undefined, this.score, this.maxScore);'''
REPLACEMENTS = {
    MAIN: (
        ('''     this.score = 0;

    /**
     * Keeps track of max score.''', '''     this.score = 0;
     this.showingSolutions = false;

    /**
     * Keeps track of max score.'''),
        ('''   ImageMultipleHotspotQuestion.prototype.createHotspotFeedback = function ($clickedElement, mouseEvent, hotspot) {

    var feedbackText;''', '''   ImageMultipleHotspotQuestion.prototype.createHotspotFeedback = function ($clickedElement, mouseEvent, hotspot) {

    // Completed and solution-display clicks must not mutate earned state.
    if (this.score == this.maxScore || this.showingSolutions) {
      return;
    }

    var feedbackText;'''),
        ('''    // Do not create new hotspot if reached max score
    if (this.score == this.maxScore) {
      return;
    }

    this.hotspotFeedback.$element = $('<div>', {''', '''    this.hotspotFeedback.$element = $('<div>', {'''),
        ('''    this.setFeedback(feedbackText, this.score, this.maxScore);''', '''    if (this.params.behaviour.enableRetry !== false) {
      this.showButton('retry-button');
    }
    this.setFeedback(feedbackText, this.score, this.maxScore);'''),
        ("    this.triggerXAPIScored(this.getScore(), this.getMaxScore(), 'answered');",
         "    this.triggerXAPIScored(this.getScore(), this.getMaxScore(), 'answered', this.maxScore === this.getScore());"),
        ('    return this.hotspotChosen;', '    return !!(this.hotspotFeedback.hotspotChosen || this.correctHotspotFeedback.length);'),
        (SOLUTION_BEFORE, SOLUTION_AFTER),
        (RESET_BEFORE, RESET_AFTER),
    ),
    CSS: (("url('http://h5p.org/sites/all/themes/professional_themec/images/h5p.svg')", "url('h5p.svg')"),
          ('''/* Image loader */''', '''/* Display solutions without selecting answers or changing hotspot geometry. */
.h5p-image-hotspot-question .image-hotspot.h5p-multi-hotspot-solution {
  background-color: rgba(57, 105, 46, 0.2);
  outline: 3px solid #39692e;
  outline-offset: -3px;
}

/* Image loader */''')),
}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encoded(data):
    return (json.dumps(data, indent=2, ensure_ascii=False) + '\n').encode()


def maintenance():
    spec = importlib.util.spec_from_file_location('create_multiple_hotspots_maintenance', ROOT / 'scripts/h5p/maintain.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def patch_bytes(relative, original):
    if relative not in STOCK_SHA or sha(original) != STOCK_SHA[relative]:
        raise ValueError('Unreviewed/already-patched Multiple Hotspots asset')
    source = original.decode('utf8')
    for before, after in REPLACEMENTS[relative]:
        if source.count(before) != 1:
            raise ValueError('Multiple Hotspots unique repair anchor failed')
        source = source.replace(before, after)
    result = source.encode('utf8')
    if sha(result) != PATCHED_SHA[relative]:
        raise ValueError('Reviewed Multiple Hotspots candidate checksum failed')
    return result


def reject_symlinks(path, root):
    current = path
    while current != root:
        if current.is_symlink():
            raise ValueError('Refusing symlink input or backup')
        if not current.is_relative_to(root):
            raise ValueError('Input escaped reviewed root')
        current = current.parent
    if root.is_symlink():
        raise ValueError('Refusing symlink root')


def read_optional(path):
    return path.read_bytes() if path.exists() else None


def run(root=ROOT, apply=False, backup=None, writer=None):
    root = Path(root).absolute()
    if root.is_symlink():
        raise ValueError('Refusing symlink root')
    root = root.resolve()
    tools = maintenance()
    library = root / 'routes/create/h5p-libs' / DIRECTORY
    asset_paths = {name: library / name for name in (MAIN, CSS, SVG)}
    manifest_path = root / 'routes/create/config/h5p-runtime-manifest.json'
    lock_path = root / 'routes/create/config/h5p-library-lock.json'
    svg_source, svg_match = root / SVG_SOURCE, root / SVG_MATCH
    for p in (*asset_paths.values(), manifest_path, lock_path, library / 'library.json', svg_source, svg_match):
        reject_symlinks(p, root)
    originals = {p: read_optional(p) for p in (*asset_paths.values(), manifest_path, lock_path)}
    if any(originals[p] is None for p in (asset_paths[MAIN], asset_paths[CSS], manifest_path, lock_path)):
        raise ValueError('Required reviewed Multiple Hotspots source is missing')
    if originals[asset_paths[SVG]] is not None:
        raise ValueError('New local loader SVG must be absent before apply')
    if sha(originals[manifest_path]) != STOCK_MANIFEST_SHA or sha(originals[lock_path]) != STOCK_LOCK_SHA:
        raise ValueError('Reviewed manifest/lock byte snapshot changed')
    descriptor = json.loads((library / 'library.json').read_bytes())
    if tuple(descriptor.get(k) for k in ('machineName', 'majorVersion', 'minorVersion', 'patchVersion')) != ('H5P.ImageMultipleHotspotQuestion', 1, 0, 1):
        raise ValueError('Only exact Multiple Hotspots 1.0.1 is reviewed')
    svg = svg_source.read_bytes()
    if len(svg) != 1261 or sha(svg) != PATCHED_SHA[SVG] or svg_match.read_bytes() != svg:
        raise ValueError('Exact local core/Single Hotspot loader SVG provenance failed')
    candidates = {name: patch_bytes(name, originals[asset_paths[name]]) for name in STOCK_SHA}
    candidates[SVG] = svg
    before_files = tools.files(library, normalize=True)
    manifest, lock = json.loads(originals[manifest_path]), json.loads(originals[lock_path])
    if tools.digest(library) != STOCK_LIBRARY_SHA or lock.get('libraries', {}).get(DIRECTORY, {}).get('sha256') != STOCK_LIBRARY_SHA:
        raise ValueError('Complete Multiple Hotspots directory/lock digest failed')
    entries = [p for p in manifest.get('libraries', []) if p.get('directory') == DIRECTORY]
    if len(entries) != 1 or entries[0].get('installedAssetSha256') != before_files or entries[0].get('archiveSha256') != SOURCE_ARCHIVE_SHA:
        raise ValueError('Exact original source manifest provenance failed')
    if any(DIRECTORY in str(p.get('path', '')) or any(DIRECTORY in name for name in p.get('paths', [])) for p in manifest.get('patches', [])):
        raise ValueError('Unexpected existing Multiple Hotspots patch provenance')
    after_files = dict(before_files)
    after_files.update({name: sha(value) for name, value in candidates.items()})
    digest = sha(json.dumps(after_files, sort_keys=True).encode())
    if digest != PATCHED_LIBRARY_SHA:
        raise ValueError('Reviewed complete Multiple Hotspots candidate digest failed')
    old_lock, old_manifest = copy.deepcopy(lock), copy.deepcopy(manifest)
    lock['libraries'][DIRECTORY]['sha256'] = digest
    manifest.setdefault('patches', []).append({
        'paths': [f'h5p-libs/{DIRECTORY}/{name}' for name in candidates],
        'reason': 'Find Multiple Hotspots 1.0.1: upstream completion boolean only at target score; preserve post-completion attempt state; show native Retry according to existing runtime flag; clear all transient selected/marker/solution state on reset; show every correct solution without earning score or xAPI and ignore answering until reset; use a byte-preserved local loader SVG. Teacher key/geometry/threshold, descriptor, semantics and shared Question are unchanged.',
        'source': 'Repository-vendored ImageMultipleHotspotQuestion 1.0.1 plus one exact upstream completion line and narrowly reviewed local lifecycle repair.',
        'sourceAssetSha256': {**STOCK_SHA, SVG: None},
        'installedAssetSha256': PATCHED_SHA,
        'reproduce': 'python3 scripts/h5p/patches/image-multiple-hotspots-native-runtime.py --apply --backup <unused-directory>',
        'upstream': {'archiveSha256': SOURCE_ARCHIVE_SHA, 'authorCommit': AUTHOR_COMMIT,
                     'singleImportedHunk': "this.triggerXAPIScored(this.getScore(), this.getMaxScore(), 'answered', this.maxScore === this.getScore());",
                     'unrelatedResumeScaffoldingImported': False},
        'localLoader': {'source': SVG_SOURCE, 'sameAs': SVG_MATCH, 'sha256': PATCHED_SHA[SVG], 'bytes': len(svg)},
        'stockBrowserEvidence': 'output/h5p-ai-batch17/native-chrome-first-2026-10-16/report.json'
    })
    restored_lock, restored_manifest = copy.deepcopy(lock), copy.deepcopy(manifest)
    restored_lock['libraries'][DIRECTORY]['sha256'] = STOCK_LIBRARY_SHA
    restored_manifest['patches'].pop()
    if restored_lock != old_lock or restored_manifest != old_manifest:
        raise ValueError('Unrelated lock/provenance change')
    summary = {'library': DIRECTORY, 'version': '1.0.1', 'apply': apply,
               'sourceAssetSha256': {**STOCK_SHA, SVG: None}, 'patchedAssetSha256': PATCHED_SHA,
               'sourceLibrarySha256': STOCK_LIBRARY_SHA, 'patchedLibrarySha256': digest,
               'otherLibraryLockEntriesPreserved': len(lock['libraries']) - 1,
               'coreEditorExistingDriftAndAllUnrelatedProvenancePreserved': True,
               'descriptorSemanticsTeacherKeyGeometryThresholdAndSharedQuestionChanged': False,
               'originalFileSha256': {str(p.relative_to(root)): sha(value) if value is not None else None for p, value in originals.items()}}
    if not apply:
        return summary
    if backup is None:
        raise ValueError('Apply requires an unused external backup')
    backup = Path(backup).absolute()
    if backup.exists():
        raise ValueError('Backup must be unused')
    if any(p.is_symlink() for p in (backup, *backup.parents)):
        raise ValueError('Refusing symlink backup')
    backup = backup.resolve()
    if any(backup.is_relative_to(root / 'routes/create' / part) for part in ('h5p-libs', 'h5p-core', 'h5p-editor-core', 'config')):
        raise ValueError('Backup must be outside runtime/config')
    backup.mkdir(parents=True)
    absent = []
    for p, value in originals.items():
        if value is None:
            absent.append(str(p.relative_to(root)))
        else:
            dest = backup / p.relative_to(root)
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(value)
    (backup / 'absent-before.json').write_bytes(encoded(absent))
    write = writer or (lambda p, value: p.write_bytes(value))
    started = False
    try:
        for p in (*asset_paths.values(), manifest_path, lock_path, svg_source, svg_match):
            reject_symlinks(p, root)
        if (any(read_optional(p) != value for p, value in originals.items())
                or tools.files(library, normalize=True) != before_files
                or svg_source.read_bytes() != svg or svg_match.read_bytes() != svg):
            raise ValueError('Inputs changed before first patch write')
        started = True
        for name, value in candidates.items():
            write(asset_paths[name], value)
        if tools.files(library, normalize=True) != after_files or tools.digest(library) != digest:
            raise ValueError('Unexpected candidate directory change')
        write(manifest_path, encoded(manifest))
        write(lock_path, encoded(lock))
        if any(p.read_bytes() != candidates[name] for name, p in asset_paths.items()) or manifest_path.read_bytes() != encoded(manifest) or lock_path.read_bytes() != encoded(lock):
            raise ValueError('Written Multiple Hotspots candidate did not match')
        (backup / 'patch-receipt.json').write_bytes(encoded(summary))
    except BaseException:
        if started:
            for p, value in originals.items():
                if value is None:
                    p.unlink(missing_ok=True)
                else:
                    p.write_bytes(value)
        raise
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--backup', type=Path)
    args = parser.parse_args()
    if args.apply and not args.backup:
        parser.error('--apply requires --backup')
    print(json.dumps(run(apply=args.apply, backup=args.backup), indent=2))


if __name__ == '__main__':
    main()
