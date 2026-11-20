"""Normalize one exact later snapshot only in owned disposable QA copies.

This is not a runtime migrator. It permits older exact-byte B16 patcher tests
to reconstruct their original input without changing any patcher baseline.
"""
import hashlib
import json
from pathlib import Path
import tempfile

REAL_ROOT = Path(__file__).resolve().parents[2]
MANIFEST = 'routes/create/config/h5p-runtime-manifest.json'
LOCK = 'routes/create/config/h5p-library-lock.json'
CURRENT_PAIR = ('f93bb2d081339301ea5ae47e12d4c5cf3b4db5d8b770806df9861ae946955796',
                'dd86377903e5e37d88282d8867b84c51fb48bbb112d443b89255ca7b0039fc38')
BEFORE_PAIR = ('baba34fa92ea1c2f7af994f16877da35619def28cfeb4ba7b182e60fa5059e83',
               '95d890cd5a512e3593c42c76ac1b893dd48721164a7d3d4b6af403369afd54fe')
DIRECTORY = 'H5P.ImageMultipleHotspotQuestion-1.0'
PATCH_RECORD_SHA = '050869260dab6afb5dace8b44769316cc5197b468b292b13e2d9c0d3ed3c337e'
CURRENT_TARGET_DIGEST = '3cc5afe4bcc211dd4b9658849fe16e2a60af36d088283e9b57a7df624c7ca515'
BEFORE_TARGET_DIGEST = '3f0b010f0f5ae93ce9aceed66a13d185db818c1082a0c847259cf51c1a3857a2'


def sha(value):
    return hashlib.sha256(value).hexdigest()


def encoded(value):
    return (json.dumps(value, indent=2, ensure_ascii=False) + '\n').encode()


def reject_symlinks(path):
    if any(p.is_symlink() for p in (path, *path.parents)):
        raise ValueError('Disposable snapshot compatibility refuses symlinks')


def normalize_b17_snapshot_in_disposable_copy(disposable_root, writer=None):
    root = Path(disposable_root).absolute()
    reject_symlinks(root)
    root = root.resolve()
    temp_roots = {Path('/private/tmp').resolve(), Path(tempfile.gettempdir()).resolve()}
    if (root == REAL_ROOT or root.is_relative_to(REAL_ROOT) or root.name != 'repo'
            or not root.parent.name.startswith('create-')
            or not any(root.is_relative_to(temp) and root != temp for temp in temp_roots)):
        raise ValueError('Only an owned disposable temp repo is allowed')
    paths = [root / MANIFEST, root / LOCK]
    for p in paths:
        reject_symlinks(p)
        if not p.is_file():
            raise ValueError('Disposable snapshot files must exist')
    original = [p.read_bytes() for p in paths]
    pair = tuple(sha(value) for value in original)
    if pair == BEFORE_PAIR:
        return False
    if pair != CURRENT_PAIR:
        raise ValueError('Unknown or half-state manifest/lock pair')
    manifest, lock = [json.loads(value) for value in original]
    records = [record for record in manifest.get('patches', [])
               if sha(json.dumps(record, sort_keys=True).encode()) == PATCH_RECORD_SHA]
    if len(records) != 1 or manifest['patches'][-1] != records[0]:
        raise ValueError('Exact final B17 patch provenance is required')
    if lock['libraries'][DIRECTORY]['sha256'] != CURRENT_TARGET_DIGEST:
        raise ValueError('Exact B17 target digest is required')
    manifest['patches'].remove(records[0])
    lock['libraries'][DIRECTORY]['sha256'] = BEFORE_TARGET_DIGEST
    expected = [encoded(manifest), encoded(lock)]
    if tuple(sha(value) for value in expected) != BEFORE_PAIR:
        raise ValueError('Removing only B17 did not recover the exact prior pair')
    for p in paths:
        reject_symlinks(p)
    if [p.read_bytes() for p in paths] != original:
        raise ValueError('Disposable snapshot changed before first write')
    write = writer or (lambda p, value: p.write_bytes(value))
    try:
        for p, value in zip(paths, expected):
            write(p, value)
        if [p.read_bytes() for p in paths] != expected:
            raise ValueError('Disposable snapshot write did not match exact prior pair')
    except BaseException:
        for p, value in zip(paths, original):
            p.write_bytes(value)
        raise
    return True
