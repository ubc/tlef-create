#!/usr/bin/env python3
"""Exact-byte, portable Image Sequencing 1.1.0 repair; read-only by default.

Only the two library-owned executable scripts are candidates for modification.
The teacher key, scorer, emitted verb, descriptor and shared dependencies stay
intact. An approved apply requires an unused external backup and rolls back its
own partial writes. Tests must apply only to disposable copies before review.
"""
import argparse
import copy
import hashlib
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DIRECTORY = 'H5P.ImageSequencing-1.1'
MAIN = 'scripts/h5p-image-sequencing.js'
CARD = 'scripts/h5p-image-sequencing-card.js'
STOCK_SHA = {
    MAIN: '1194496f69227c30d6d5f1beac79ef725689f6d3f92febd268ed3b90410ba6e3',
    CARD: 'fa4a7517579224a301928775ad97285edbf576ceaaf362121b2bfc87a894623e',
}
PATCHED_SHA = {MAIN: '3b74b76b7f4e4c6340bc131b8c6c005c8076b27466fec34c8a80eabcdc88c808', CARD: '9deaeb4b7c9181cf2d79d78dba14d664a33224ec881ff671d7b963cfcd55df8a'}
STOCK_LIBRARY_SHA = '72d2d0a3a540ab9f183ff95a00927631826f423cdc1fbf1ea47b835c5b63a586'
STOCK_MANIFEST_SHA = '6d5ed158f4d2a21d8ff82185c020a7d6639918d2b97dfbc16b8349836eed7cc5'
STOCK_LOCK_SHA = 'cd7fa037c90311fad973d90d448d419f9130e6527ba8404ecd0fc6a7fd4b25a8'
SOURCE_ARCHIVE_SHA = '651a8d160c1362184cc159cfbd0b996d9601f61e733a7558ccc5a4cc1967bf3a'
AUTHOR_COMMIT = 'd23c29b05a6f461aa86e0bec8f3ae2ac9f3166cf'

BOUNDARY_HANDLER = '''    /**
     * Extend native adjacent movement to the first or last card.
     * Unselected or paused cards only change focus.
     */
    const createItemBoundaryFocusHandler = function (direction) {
      return function () {
        const currentItem = this;
        const currentIndex = that.sequencingCards.indexOf(currentItem);
        const targetIndex = direction < 0 ? 0 : that.numCards - 1;
        if (currentIndex === -1 || currentIndex === targetIndex) {
          return;
        }
        if (currentItem.isSelected && !that.isGamePaused) {
          const moveAdjacent = createItemChangeFocusHandler(direction);
          for (let remaining = Math.abs(targetIndex - currentIndex); remaining > 0; remaining--) {
            moveAdjacent.call(currentItem);
          }
        }
        else {
          if (currentItem.isSelected) {
            currentItem.setSelected();
          }
          currentItem.makeUntabbable();
          that.sequencingCards[targetIndex].setFocus();
        }
      };
    };

'''

REPLACEMENTS = {
    MAIN: (
        ('''      that.sequencingCards.forEach(function (card, index) {
        definition.choices[index] = {''',
         '''      const sourceOrder = that.sequencingCards.slice().sort(function (a, b) {
        return a.seqNo - b.seqNo;
      });
      sourceOrder.forEach(function (card, index) {
        definition.choices[index] = {'''),
        ("        response += 'item_' + card.seqNo;", "        response += 'item_' + card.uniqueId;"),
        ('''      that.isShowSolution = false;
      that.isGamePaused = false;

      that.score = 0;''',
         '''      that.isShowSolution = false;
      that.isGamePaused = false;
      that.isSubmitted = false;

      that.score = 0;'''),
        ('''          card.on('next', createItemChangeFocusHandler(1));
          card.on('prev', createItemChangeFocusHandler(-1));''',
         '''          card.on('next', createItemChangeFocusHandler(1));
          card.on('prev', createItemChangeFocusHandler(-1));
          card.on('first', createItemBoundaryFocusHandler(-1));
          card.on('last', createItemBoundaryFocusHandler(1));'''),
        ('''    that.resetTask = function () {
      that.isRetry = true;
      that.timer.reset();''',
         '''    that.resetTask = function () {
      that.isRetry = true;
      that.isAttempted = false;
      that.timer.reset();'''),
        ('''    /**
     * Initialize the cards to be used in the game
     */''',
         BOUNDARY_HANDLER + '''    /**
     * Initialize the cards to be used in the game
     */'''),
    ),
    CARD: (
        ('''    that.appendTo = function ($container) {
      that.$audio = that.createAudioWrapper();''',
         '''    that.appendTo = function ($container) {
      that.isSelected = false;
      that.$audio = that.createAudioWrapper();'''),
        ('''        role: 'option',
        'aria-label': label,''',
         '''        role: 'option',
        'aria-selected': 'false',
        'aria-label': label,'''),
        ('''      const $image = $('<div/>',{
        class: 'image-container',
        html: '<img src="' + path + '"/>',
        alt: that.imageDesc
      });''',
         '''      const $image = $('<div/>',{
        class: 'image-container'
      });'''),
        ('''      // grouping audio and image in a group
      that.$sequencingElement''',
         '''      $image.append($('<img/>', {
        src: path,
        alt: $description.find('.text').text()
      }));

      // grouping audio and image in a group
      that.$sequencingElement'''),
    ),
}


def maintenance():
    spec = importlib.util.spec_from_file_location('create_h5p_maintenance', ROOT / 'scripts/h5p/maintain.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encoded(data):
    return (json.dumps(data, indent=2, ensure_ascii=False) + '\n').encode()


def patch_bytes(relative, original):
    if relative not in STOCK_SHA or sha(original) != STOCK_SHA[relative]:
        raise ValueError('Unreviewed/already-patched Image Sequencing executable asset')
    source = original.decode('utf8')
    for before, after in REPLACEMENTS[relative]:
        if source.count(before) != 1:
            raise ValueError('Image Sequencing unique repair anchor failed')
        source = source.replace(before, after)
    candidate = source.encode('utf8')
    if sha(candidate) != PATCHED_SHA[relative]:
        raise ValueError('Reviewed Image Sequencing candidate checksum guard failed')
    return candidate


def _reject_symlink_parents(path, root):
    current = path
    while current != root:
        if current.is_symlink():
            raise ValueError('Refusing symlink inputs or backup paths')
        if not current.is_relative_to(root):
            raise ValueError('Path escaped the reviewed root')
        current = current.parent
    if root.is_symlink():
        raise ValueError('Refusing symlink root')


def run(root=ROOT, apply=False, backup=None, writer=None):
    root = Path(root).absolute()
    if root.is_symlink():
        raise ValueError('Refusing symlink root')
    root = root.resolve()
    tools = maintenance()
    library = root / 'routes/create/h5p-libs' / DIRECTORY
    manifest_path = root / 'routes/create/config/h5p-runtime-manifest.json'
    lock_path = root / 'routes/create/config/h5p-library-lock.json'
    asset_paths = {relative: library / relative for relative in STOCK_SHA}
    paths = (*asset_paths.values(), manifest_path, lock_path)
    for item in (*paths, library / 'library.json'):
        _reject_symlink_parents(item, root)
    originals = {item: item.read_bytes() for item in paths}
    if sha(originals[manifest_path]) != STOCK_MANIFEST_SHA or sha(originals[lock_path]) != STOCK_LOCK_SHA:
        raise ValueError('Reviewed manifest/lock byte snapshot changed; explicit guard re-review required')
    descriptor = json.loads((library / 'library.json').read_bytes())
    if tuple(descriptor.get(k) for k in ('machineName', 'majorVersion', 'minorVersion', 'patchVersion')) != ('H5P.ImageSequencing', 1, 1, 0):
        raise ValueError('Only the reviewed Image Sequencing 1.1.0 descriptor is supported')
    candidates = {relative: patch_bytes(relative, originals[file]) for relative, file in asset_paths.items()}
    before_files = tools.files(library, normalize=True)
    manifest = json.loads(originals[manifest_path])
    lock = json.loads(originals[lock_path])
    target_lock = lock.get('libraries', {}).get(DIRECTORY, {})
    if tools.digest(library) != STOCK_LIBRARY_SHA or target_lock.get('sha256') != STOCK_LIBRARY_SHA:
        raise ValueError('Complete Image Sequencing directory/lock digest guard failed')
    matches = [entry for entry in manifest.get('libraries', []) if entry.get('directory') == DIRECTORY]
    if len(matches) != 1 or matches[0].get('installedAssetSha256') != before_files or matches[0].get('archiveSha256') != SOURCE_ARCHIVE_SHA:
        raise ValueError('Exact original Image Sequencing manifest provenance guard failed')
    if any(DIRECTORY in str(record.get('path', '')) or any(DIRECTORY in value for value in record.get('paths', []))
           for record in manifest.get('patches', [])):
        raise ValueError('Unexpected existing Image Sequencing local provenance')
    after_files = dict(before_files)
    after_files.update({relative: sha(value) for relative, value in candidates.items()})
    candidate_digest = sha(json.dumps(after_files, sort_keys=True).encode())
    previous_lock = copy.deepcopy(lock)
    previous_manifest = copy.deepcopy(manifest)
    lock['libraries'][DIRECTORY]['sha256'] = candidate_digest
    manifest.setdefault('patches', []).append({
        'paths': [f'h5p-libs/{DIRECTORY}/{relative}' for relative in STOCK_SHA],
        'reason': 'Image Sequencing 1.1.0: align sequencing xAPI choice/response IDs and source-order correct pattern; clear rebuilt keyboard selection and Retry attempt state; implement Home/End through existing native adjacent moves; place caption text alt on the actual image. Teacher source/key, positional scorer, answered verb, Show Solution logic, audio and shared libraries are unchanged.',
        'source': 'Repository-vendored H5P.ImageSequencing 1.1.0; both original executable assets retained in the apply backup.',
        'sourceAssetSha256': STOCK_SHA,
        'installedAssetSha256': PATCHED_SHA,
        'reproduce': 'python3 scripts/h5p/patches/image-sequencing-native-runtime.py --apply --backup <unused-directory>',
        'reviewedUpstreamCandidate': {
            'source': 'https://hub-api.h5p.org/v1/content-types/H5P.ImageSequencing',
            'version': '1.1.0', 'archiveSha256': SOURCE_ARCHIVE_SHA, 'applied': False,
            'reason': 'Official Hub prepare returned the identical installed archive and no changes; all four defects remain.'
        },
        'reviewedUpstreamSource': {
            'repository': 'https://github.com/jithin-space/h5p-ImageSequencing',
            'commit': AUTHOR_COMMIT, 'applied': False,
            'reason': 'Pinned author source retains the four defects. Its unrelated initial-autofocus removal is not included.'
        }
    })
    restored_lock = copy.deepcopy(lock)
    restored_lock['libraries'][DIRECTORY]['sha256'] = STOCK_LIBRARY_SHA
    restored_manifest = copy.deepcopy(manifest)
    restored_manifest['patches'].pop()
    if restored_lock != previous_lock or restored_manifest != previous_manifest:
        raise ValueError('Unexpected unrelated manifest/lock changes')
    summary = {
        'library': DIRECTORY, 'version': '1.1.0', 'apply': apply,
        'sourceAssetSha256': STOCK_SHA, 'patchedAssetSha256': PATCHED_SHA,
        'sourceLibrarySha256': STOCK_LIBRARY_SHA, 'patchedLibrarySha256': candidate_digest,
        'otherLibraryLockEntriesPreserved': len(lock['libraries']) - 1,
        'coreAndEditorLockEntriesPreservedWithoutRecomputation': True,
        'descriptorSemanticsCssCounterTimerSharedLibrariesChanged': False,
        'teacherParametersKeyAndPositionalScorerChanged': False,
        'originalFileSha256': {str(item.relative_to(root)): sha(value) for item, value in originals.items()},
    }
    if not apply:
        return summary
    if backup is None:
        raise ValueError('Apply requires an unused backup directory')
    backup = Path(backup).absolute()
    if backup.exists():
        raise ValueError('An unused backup directory is required')
    for parent in (backup, *backup.parents):
        if parent.is_symlink():
            raise ValueError('Refusing symlink backup path')
    backup = backup.resolve()
    protected = [root / 'routes/create' / name for name in ('h5p-libs', 'h5p-core', 'h5p-editor-core', 'config')]
    if any(backup.is_relative_to(item) for item in protected):
        raise ValueError('Backup must be outside installed runtime/config')
    backup.mkdir(parents=True)
    for item, value in originals.items():
        target = backup / item.relative_to(root)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(value)
    write = writer or (lambda target, value: target.write_bytes(value))
    started = False
    try:
        if any(item.read_bytes() != value for item, value in originals.items()) or tools.files(library, normalize=True) != before_files:
            raise ValueError('Inputs changed while preparing patch')
        started = True
        for relative, file in asset_paths.items():
            write(file, candidates[relative])
        if tools.files(library, normalize=True) != after_files or tools.digest(library) != candidate_digest:
            raise ValueError('Unexpected Image Sequencing directory changes')
        write(manifest_path, encoded(manifest))
        write(lock_path, encoded(lock))
        if any(file.read_bytes() != candidates[relative] for relative, file in asset_paths.items()) or json.loads(manifest_path.read_bytes()) != manifest or json.loads(lock_path.read_bytes()) != lock:
            raise ValueError('Written Image Sequencing patch did not match reviewed candidate')
        (backup / 'patch-receipt.json').write_bytes(encoded(summary))
    except BaseException:
        if started:
            for item, value in originals.items():
                item.write_bytes(value)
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
