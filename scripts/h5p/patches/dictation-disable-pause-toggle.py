#!/usr/bin/env python3
"""Guarded portable Dictation 1.3.9 no-pause keyboard correction.

Default is read-only. Only two Dictation AudioButton call sites change; the
shared Audio library, descriptor, parameters, transcripts and scorer do not.
"""
import argparse
import copy
import hashlib
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DIRECTORY = 'H5P.Dictation-1.3'
ASSET = 'dist/h5p-dictation.js'
STOCK_SHA = 'c413771d987ce72bb762a1cb4201f57fceb01db94c9ab5208f2427bc7580efa9'
STOCK_LIBRARY_SHA = 'a724ac90172e90ceebf84d69d083ab2b972f28e153e5236f13eba3fc391618dd'
PATCHED_SHA = 'c0308dd2367644dc737b2a226982ef9296bc169990eb02da265842bed660539f'
REPLACEMENTS = (
    ('s.disablePause&&this.audioInstance.$audioButton.get(0).classList.add("h5p-audio-disabled")',
     's.disablePause&&this.audioInstance.disableToggleButton()'),
    ('this.params.disablePause&&this.audio.$audioButton.get(0).classList.remove("h5p-audio-disabled")',
     'this.params.disablePause&&this.audio.enableToggleButton()'),
)


def maintenance():
    spec = importlib.util.spec_from_file_location('create_h5p_maintenance', ROOT / 'scripts/h5p/maintain.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def sha(value):
    return hashlib.sha256(value).hexdigest()


def encoded(value):
    return (json.dumps(value, indent=2, ensure_ascii=False) + '\n').encode()


def patch_bytes(original):
    if sha(original) != STOCK_SHA:
        raise ValueError('Unreviewed/already-patched Dictation compiled asset')
    source = original.decode('utf8')
    for before, after in REPLACEMENTS:
        if source.count(before) != 1:
            raise ValueError('Dictation unique call-site guard failed')
        source = source.replace(before, after)
    patched = source.encode('utf8')
    if sha(patched) != PATCHED_SHA:
        raise ValueError('Reviewed candidate checksum guard failed')
    return patched


def run(root=ROOT, apply=False, backup=None, writer=None):
    root = Path(root).resolve()
    tools = maintenance()
    library = root / 'routes/create/h5p-libs' / DIRECTORY
    bundle = library / ASSET
    descriptor_path = library / 'library.json'
    manifest_path = root / 'routes/create/config/h5p-runtime-manifest.json'
    lock_path = root / 'routes/create/config/h5p-library-lock.json'
    paths = (bundle, manifest_path, lock_path)
    if library.is_symlink() or descriptor_path.is_symlink() or any(item.is_symlink() for item in paths):
        raise ValueError('Refusing symlink inputs')
    originals = {item: item.read_bytes() for item in paths}
    descriptor = json.loads(descriptor_path.read_bytes())
    if tuple(descriptor.get(key) for key in ('machineName', 'majorVersion', 'minorVersion', 'patchVersion')) != ('H5P.Dictation', 1, 3, 9):
        raise ValueError('Only the reviewed Dictation 1.3.9 descriptor is supported')
    patched = patch_bytes(originals[bundle])
    before_files = tools.files(library, normalize=True)
    lock = json.loads(originals[lock_path])
    if tools.digest(library) != STOCK_LIBRARY_SHA or lock['libraries'][DIRECTORY]['sha256'] != STOCK_LIBRARY_SHA:
        raise ValueError('Complete Dictation directory/lock digest guard failed')
    manifest = json.loads(originals[manifest_path])
    relative = f'h5p-libs/{DIRECTORY}/{ASSET}'
    if any(item.get('path') == relative or relative in item.get('paths', []) for item in manifest.get('patches', [])):
        raise ValueError('Unexpected existing Dictation local provenance')
    after_files = dict(before_files)
    after_files[ASSET] = sha(patched)
    patched_library = sha(json.dumps(after_files, sort_keys=True).encode())
    previous_lock = copy.deepcopy(lock)
    previous_manifest = copy.deepcopy(manifest)
    lock['libraries'][DIRECTORY]['sha256'] = patched_library
    manifest.setdefault('patches', []).append({
        'path': relative,
        'reason': 'Dictation AudioButton disablePause uses the existing per-instance Audio toggle API while playing; end/explicit stop enables before native quota decrement. This blocks keyboard and pointer pausing without changing shared Audio, teacher parameters or scoring. Retry retains native reset/load behavior.',
        'source': 'Repository-vendored H5P.Dictation 1.3.9; exact original compiled asset retained in the apply backup.',
        'sourceAssetSha256': STOCK_SHA,
        'installedAssetSha256': PATCHED_SHA,
        'reproduce': 'python3 scripts/h5p/patches/dictation-disable-pause-toggle.py --apply --backup <unused-directory>',
        'reviewedUpstreamCandidate': {
            'source': 'https://hub-api.h5p.org/v1/content-types/H5P.Dictation',
            'version': '1.3.3',
            'archiveSha256': '76e20a860d346ac6ba170d74aa1e244879f3497cca4f924706c0eb0516c4a59a',
            'applied': False,
            'reason': 'Hub package is older than installed 1.3.9 and retains both CSS-only call sites.'
        },
        'reviewedUpstreamSource': {
            'repository': 'https://github.com/otacke/h5p-dictation',
            'commit': '80d77b352b7f411825fee3d38002595b15784f3f',
            'version': '1.4.3',
            'applied': False,
            'reason': 'Pinned current source retains the same CSS-only bug; a minor upgrade does not fix it and would require separate contract/editor migration review.'
        }
    })
    unchanged_lock = copy.deepcopy(lock)
    unchanged_lock['libraries'][DIRECTORY]['sha256'] = STOCK_LIBRARY_SHA
    if unchanged_lock != previous_lock or {key: value for key, value in manifest.items() if key != 'patches'} != {key: value for key, value in previous_manifest.items() if key != 'patches'} or manifest['patches'][:-1] != previous_manifest.get('patches', []):
        raise ValueError('Unexpected unrelated manifest/lock changes')
    summary = {'library': DIRECTORY, 'version': '1.3.9', 'apply': apply,
               'sourceAssetSha256': STOCK_SHA, 'patchedAssetSha256': PATCHED_SHA,
               'sourceLibrarySha256': STOCK_LIBRARY_SHA, 'patchedLibrarySha256': patched_library,
               'otherLibraryLockEntriesPreserved': len(lock['libraries']) - 1,
               'coreAndEditorLockEntriesPreservedWithoutRecomputation': True,
               'descriptorChanged': False, 'sharedAudioChanged': False, 'parametersOrScoringChanged': False,
               'originalFileSha256': {item.relative_to(root).as_posix(): sha(value) for item, value in originals.items()}}
    if not apply:
        return summary
    if backup is None:
        raise ValueError('Apply requires an unused backup directory')
    backup = Path(backup).resolve()
    protected = [root / 'routes/create' / name for name in ('h5p-libs', 'h5p-core', 'h5p-editor-core', 'config')]
    if backup.exists() or any(backup.is_relative_to(directory) for directory in protected):
        raise ValueError('An unused backup outside installed runtime/config is required')
    backup.mkdir(parents=True)
    for item, value in originals.items():
        target = backup / item.relative_to(root)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(value)
    write = writer or (lambda target, value: target.write_bytes(value))
    started_write = False
    try:
        if any(item.read_bytes() != value for item, value in originals.items()):
            raise ValueError('Inputs changed while preparing patch')
        started_write = True
        write(bundle, patched)
        if tools.files(library, normalize=True) != after_files or tools.digest(library) != patched_library:
            raise ValueError('Unexpected Dictation directory changes')
        write(manifest_path, encoded(manifest))
        write(lock_path, encoded(lock))
        if bundle.read_bytes() != patched or json.loads(manifest_path.read_bytes()) != manifest or json.loads(lock_path.read_bytes()) != lock:
            raise ValueError('Written patch did not match the reviewed candidate')
        (backup / 'patch-receipt.json').write_bytes(encoded(summary))
    except BaseException:
        if started_write:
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
