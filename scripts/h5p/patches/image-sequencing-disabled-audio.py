#!/usr/bin/env python3
"""Disable Image Sequencing 1.1.0's existing stopped audio buttons.

Read-only by default. This exact post-four-repair patch changes only the
Image Sequencing stopAudio call site, its local provenance, and target lock
digest. Shared Audio 1.2 and newly rebuilt Solution/Retry/Resume controls stay
unchanged. An approved apply requires an unused external backup.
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
BASE_SHA = '3b74b76b7f4e4c6340bc131b8c6c005c8076b27466fec34c8a80eabcdc88c808'
CARD_SHA = '9deaeb4b7c9181cf2d79d78dba14d664a33224ec881ff671d7b963cfcd55df8a'
PATCHED_SHA = '92490811f1d8b4218fd6ad40e5ad52b4bdd32121ad8303a59d0842b05b12a61c'
BASE_LIBRARY_SHA = 'e96dd7ccca3664ad7c4977df3028422b61437630134fed87e16afbc217d6a452'
PATCHED_LIBRARY_SHA = '10c2bd8adb4a39766bd7ddfe88290d02d3048410839da7182cf988e61cb031ea'
BASE_MANIFEST_SHA = 'f40d74fed43afc348f11b13777ad7e948cc5af7dd4875592a7ad8d3d3d815ca1'
BASE_LOCK_SHA = '13c39cae4a0172d0c63ddced571ff04af7f6333c96f8c2b386b6b15d1bff9508'
FIRST_RECORD_SHA = '7f56fdb0a7b1b5645c1bc17a29a19ae710df1d7a939a1aa5c36c6317f6f5af88'
SOURCE_ARCHIVE_SHA = '651a8d160c1362184cc159cfbd0b996d9601f61e733a7558ccc5a4cc1967bf3a'
BEFORE = """          card.$audio.find('.h5p-audio-inner').addClass(
            'audio-disabled');"""
AFTER = BEFORE + """
          card.$audio.find('.h5p-audio-minimal-button')
            .prop('disabled', true).attr('aria-disabled', 'true');"""


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encoded(data):
    return (json.dumps(data, indent=2, ensure_ascii=False) + '\n').encode()


def maintenance():
    spec = importlib.util.spec_from_file_location('create_h5p_audio_maintenance', ROOT / 'scripts/h5p/maintain.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def patch_bytes(original):
    if sha(original) != BASE_SHA:
        raise ValueError('Unreviewed/already-patched Image Sequencing audio source')
    source = original.decode('utf8')
    if source.count(BEFORE) != 1:
        raise ValueError('Image Sequencing unique audio repair anchor failed')
    candidate = source.replace(BEFORE, AFTER).encode('utf8')
    if sha(candidate) != PATCHED_SHA:
        raise ValueError('Reviewed Image Sequencing audio candidate checksum failed')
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
    main_path = library / MAIN
    manifest_path = root / 'routes/create/config/h5p-runtime-manifest.json'
    lock_path = root / 'routes/create/config/h5p-library-lock.json'
    paths = (main_path, manifest_path, lock_path)
    for item in (*paths, library / CARD, library / 'library.json'):
        _reject_symlink_parents(item, root)
    originals = {item: item.read_bytes() for item in paths}
    if sha(originals[manifest_path]) != BASE_MANIFEST_SHA or sha(originals[lock_path]) != BASE_LOCK_SHA:
        raise ValueError('Reviewed post-four manifest/lock byte snapshot changed')
    descriptor = json.loads((library / 'library.json').read_bytes())
    if tuple(descriptor.get(k) for k in ('machineName', 'majorVersion', 'minorVersion', 'patchVersion')) != ('H5P.ImageSequencing', 1, 1, 0):
        raise ValueError('Only the reviewed Image Sequencing 1.1.0 descriptor is supported')
    candidate = patch_bytes(originals[main_path])
    before_files = tools.files(library, normalize=True)
    if before_files.get(CARD) != CARD_SHA:
        raise ValueError('Reviewed prior Card repair checksum changed')
    manifest = json.loads(originals[manifest_path])
    lock = json.loads(originals[lock_path])
    if tools.digest(library) != BASE_LIBRARY_SHA or lock.get('libraries', {}).get(DIRECTORY, {}).get('sha256') != BASE_LIBRARY_SHA:
        raise ValueError('Complete post-four directory/lock digest guard failed')
    entries = [entry for entry in manifest.get('libraries', []) if entry.get('directory') == DIRECTORY]
    if len(entries) != 1 or entries[0].get('archiveSha256') != SOURCE_ARCHIVE_SHA:
        raise ValueError('Original Image Sequencing archive provenance changed')
    records = [entry for entry in manifest.get('patches', []) if DIRECTORY in str(entry.get('path', ''))
               or any(DIRECTORY in value for value in entry.get('paths', []))]
    if len(records) != 1 or sha(json.dumps(records[0], sort_keys=True).encode()) != FIRST_RECORD_SHA:
        raise ValueError('Exact prior four-repair provenance guard failed')
    if records[0].get('installedAssetSha256') != {MAIN: BASE_SHA, CARD: CARD_SHA}:
        raise ValueError('Prior executable provenance does not match the reviewed baseline')
    after_files = dict(before_files)
    after_files[MAIN] = sha(candidate)
    candidate_digest = sha(json.dumps(after_files, sort_keys=True).encode())
    if candidate_digest != PATCHED_LIBRARY_SHA:
        raise ValueError('Reviewed complete audio candidate directory checksum failed')
    old_lock, old_manifest = copy.deepcopy(lock), copy.deepcopy(manifest)
    lock['libraries'][DIRECTORY]['sha256'] = candidate_digest
    manifest.setdefault('patches', []).append({
        'path': f'h5p-libs/{DIRECTORY}/{MAIN}',
        'reason': 'Image Sequencing 1.1.0: synchronize the existing stopAudio audio-disabled CSS state with the native minimal button disabled property and aria-disabled attribute, blocking keyboard reactivation after Check. Rebuilt Solution/Retry/Resume controls, shared Audio 1.2, teacher parameters/key, scorer and emitted events are unchanged.',
        'source': 'Exact repository-vendored Image Sequencing 1.1.0 after the independently reviewed four-repair patch; original post-four executable retained in the external apply backup.',
        'sourceAssetSha256': {MAIN: BASE_SHA},
        'installedAssetSha256': {MAIN: PATCHED_SHA},
        'previousPatchRecordSha256': FIRST_RECORD_SHA,
        'reproduce': 'python3 scripts/h5p/patches/image-sequencing-disabled-audio.py --apply --backup <unused-directory>',
        'runtimeEvidence': 'output/h5p-ai-batch16/native-chrome-third-2026-10-16/native-runtime-proof.json',
        'solutionAudioEvidence': 'output/h5p-ai-batch16/native-chrome-solution-audio-first-2026-10-16/native-runtime-proof.json'
    })
    restored_lock, restored_manifest = copy.deepcopy(lock), copy.deepcopy(manifest)
    restored_lock['libraries'][DIRECTORY]['sha256'] = BASE_LIBRARY_SHA
    restored_manifest['patches'].pop()
    if restored_lock != old_lock or restored_manifest != old_manifest:
        raise ValueError('Unexpected unrelated manifest/lock changes')
    summary = {
        'library': DIRECTORY, 'version': '1.1.0', 'apply': apply,
        'sourceAssetSha256': {MAIN: BASE_SHA}, 'patchedAssetSha256': {MAIN: PATCHED_SHA},
        'sourceLibrarySha256': BASE_LIBRARY_SHA, 'patchedLibrarySha256': candidate_digest,
        'priorPatchProvenancePreserved': True, 'cardAndSharedAudioChanged': False,
        'descriptorSemanticsCssCounterTimerChanged': False,
        'teacherParametersKeyScorerEventsAndSolutionLogicChanged': False,
        'otherLibraryLockEntriesPreserved': len(lock['libraries']) - 1,
        'coreAndEditorLockEntriesPreservedWithoutRecomputation': True,
        'originalFileSha256': {str(item.relative_to(root)): sha(value) for item, value in originals.items()}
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
            raise ValueError('Inputs changed while preparing audio patch')
        started = True
        write(main_path, candidate)
        if tools.files(library, normalize=True) != after_files or tools.digest(library) != candidate_digest:
            raise ValueError('Unexpected Image Sequencing directory changes')
        write(manifest_path, encoded(manifest))
        write(lock_path, encoded(lock))
        if main_path.read_bytes() != candidate or manifest_path.read_bytes() != encoded(manifest) or lock_path.read_bytes() != encoded(lock):
            raise ValueError('Written audio patch did not match the reviewed candidate')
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
