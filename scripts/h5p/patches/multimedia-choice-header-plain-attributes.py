#!/usr/bin/env python3
"""Scoped MMC 0.3.44 header fix for native image AND zoom-button text.

Default is read-only. The two reviewed input builds are the original installed
asset and CREATE's superseded image-only correction. Shared Question remains
unchanged. Apply requires an unused backup and exact descriptor/lock guards.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DIRECTORY = 'H5P.MultiMediaChoice-0.3'
ASSET = 'dist/h5p-multi-media-choice.js'
STOCK_SHA = '30736b38b436fe9424920bc7a21e25a14a8a8603933bafddd329ad2cb972d466'
V1_SHA = '48a0b33d3f677b6bfdc1b495f74ad9ce765a6cf1ddc5ea37fa3514d176573244'
LIBRARY_DIGESTS = {STOCK_SHA: '2078ac11cfd404a1f7d7eed7cd10f6c8dd4bdab37c9fa0578aea297893922cdd',
                   V1_SHA: 'f9c428015b8c0d12389d1532ab593477a4bc087dbb6e54234daae9e65b6c318c'}
V1_FIELDS = ('alt:"string"==typeof t.params.alt?t.params.alt.replace(/&/g,"&amp;"):t.params.alt,'
             'title:"string"==typeof t.params.title?t.params.title.replace(/&/g,"&amp;"):t.params.title,')
STOCK_CALL = ('t.params.file&&s.setImage(t.params.file.path,{disableImageZooming:e.media.disableImageZooming||!1,'
              'alt:t.params.alt,title:t.params.title,expandImage:t.params.expandImage,minimizeImage:t.params.minimizeImage})')


def plain_argument(name):
    value = f't.params.{name}'
    return (f'{name}:"string"==typeof {value}?(new DOMParser).parseFromString({value},"text/html")'
            f'.documentElement.textContent||"":{value}')


PATCHED_CALL = ('t.params.file&&(s.massageAttributeOutput=function(t){return t},'
                's.setImage(t.params.file.path,{disableImageZooming:e.media.disableImageZooming||!1,'
                + ','.join(plain_argument(name) for name in ['alt', 'title', 'expandImage', 'minimizeImage']) + '}))')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--backup', type=Path)
    args = parser.parse_args()
    if args.apply and not args.backup:
        parser.error('--apply requires --backup')
    spec = importlib.util.spec_from_file_location('maintenance', ROOT / 'scripts/h5p/maintain.py')
    maintenance = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(maintenance)
    library = ROOT / 'routes/create/h5p-libs' / DIRECTORY
    bundle = library / ASSET
    manifest_path = ROOT / 'routes/create/config/h5p-runtime-manifest.json'
    lock_path = ROOT / 'routes/create/config/h5p-library-lock.json'
    paths = [bundle, manifest_path, lock_path]
    if library.is_symlink() or any(path.is_symlink() for path in paths):
        raise ValueError('Refusing symlink inputs')
    originals = {path: path.read_bytes() for path in paths}
    descriptor = json.loads((library / 'library.json').read_bytes())
    if tuple(descriptor.get(key) for key in ['machineName', 'majorVersion', 'minorVersion', 'patchVersion']) != ('H5P.MultiMediaChoice', 0, 3, 44):
        raise ValueError('Only the reviewed native 0.3.44 descriptor is supported')
    previous_sha = hashlib.sha256(originals[bundle]).hexdigest()
    if previous_sha not in LIBRARY_DIGESTS:
        raise ValueError('Unreviewed/already-patched compiled asset; refusing mutation')
    before_files = maintenance.files(library, normalize=True)
    lock = json.loads(originals[lock_path])
    if maintenance.digest(library) != LIBRARY_DIGESTS[previous_sha] or lock['libraries'][DIRECTORY]['sha256'] != LIBRARY_DIGESTS[previous_sha]:
        raise ValueError('Library digest/lock guard failed')
    source = originals[bundle].decode()
    if previous_sha == V1_SHA:
        if source.count(V1_FIELDS) != 1:
            raise ValueError('Superseded local patch call-site guard failed')
        source = source.replace(V1_FIELDS, 'alt:t.params.alt,title:t.params.title,')
    if hashlib.sha256(source.encode()).hexdigest() != STOCK_SHA or source.count(STOCK_CALL) != 1:
        raise ValueError('Original upstream call-site/checksum guard failed')
    patched = source.replace(STOCK_CALL, PATCHED_CALL).encode()
    patched_sha = hashlib.sha256(patched).hexdigest()
    relative = f'h5p-libs/{DIRECTORY}/{ASSET}'
    manifest = json.loads(originals[manifest_path])
    records = [entry for entry in manifest['patches'] if entry.get('path') == relative]
    if previous_sha == V1_SHA:
        if len(records) != 1 or records[0].get('installedAssetSha256') != V1_SHA or records[0].get('sourceAssetSha256') != STOCK_SHA:
            raise ValueError('Previous local provenance guard failed')
        record = records[0]
    else:
        if records:
            raise ValueError('Unexpected existing local provenance')
        record = {'path': relative, 'source': 'Repository-vendored H5P.MultiMediaChoice 0.3.44.', 'sourceAssetSha256': STOCK_SHA}
        manifest['patches'].append(record)
    record.update({
        'reason': 'Decode optional header alt/title and expand/minimize labels once before Question.setImage. Only this MMC image-header instance uses an identity attribute formatter, so both image attributes and native zoom-button ARIA receive plain text. No source parameters or shared Question change.',
        'installedAssetSha256': patched_sha,
        'reproduce': 'python3 scripts/h5p/patches/multimedia-choice-header-plain-attributes.py --apply --backup <unused-directory>',
        'supersededLocalAssetSha256': V1_SHA,
        'supersededReason': 'Image-only amp compensation preserved img attributes but left the zoom button with raw serialized entities.',
        'reviewedUpstreamCandidate': {
            'source': 'https://hub-api.h5p.org/v1/content-types/H5P.MultiMediaChoice',
            'version': '0.3.77',
            'archiveSha256': 'f75e5c158bee36544b232654e6c20795d08ad0ef6d475c76a048ae7908580c86',
            'applied': False,
            'reason': 'Candidate retains the same direct alt/title call; upgrading does not resolve the reproduced defect.'
        }
    })
    summary = {'library': DIRECTORY, 'version': '0.3.44', 'sourceAssetSha256': STOCK_SHA,
               'previousAssetSha256': previous_sha, 'patchedAssetSha256': patched_sha,
               'apply': args.apply, 'sharedQuestionChanged': False, 'parametersChanged': False}
    if not args.apply:
        print(json.dumps(summary, indent=2))
        return
    backup = args.backup.resolve()
    if backup.exists() or backup.is_relative_to(library) or backup.is_relative_to(manifest_path.parent):
        raise ValueError('An unused backup outside installed runtime/config is required')
    backup.mkdir(parents=True)
    for path, data in originals.items():
        target = backup / path.relative_to(ROOT)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    try:
        if any(path.read_bytes() != value for path, value in originals.items()):
            raise ValueError('Inputs changed while preparing patch')
        bundle.write_bytes(patched)
        after_files = maintenance.files(library, normalize=True)
        if set(before_files) != set(after_files) or [key for key in before_files if before_files[key] != after_files[key]] != [ASSET]:
            raise ValueError('Unexpected library changes')
        lock['libraries'][DIRECTORY]['sha256'] = maintenance.digest(library)
        maintenance.write_json(manifest_path, manifest)
        maintenance.write_json(lock_path, lock)
        summary['patchedLibrarySha256'] = lock['libraries'][DIRECTORY]['sha256']
        maintenance.write_json(backup / 'patch-receipt.json', summary)
    except BaseException:
        for path, value in originals.items():
            path.write_bytes(value)
        raise
    print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    main()
