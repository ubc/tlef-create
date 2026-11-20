#!/usr/bin/env python3
"""Exact Virtual Tour 0.5.8 label timer/click repair; read-only by default.

Only the ThreeImage JS, its appended manifest provenance and target lock
digest can change. Root owns real apply. Other native behavior is unchanged.
"""
import argparse
import copy
import hashlib
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DIRECTORY = 'H5P.ThreeImage-0.5'
MAIN = 'dist/h5p-three-image.js'
STOCK_SHA = '302c42d0444af7fda077ddc52598b8d50c664c97d10d04eba80972955c2e6bdb'
PATCHED_SHA = '57628a1e513b63c100891e9e18cf20845aa559782d4765e625208e1228d8b222'
STOCK_LIBRARY_SHA = 'ea19164e228bb7b1e85d35dfb8fe331da30dd62a55ea7f2708bb2355ab590e00'
PATCHED_LIBRARY_SHA = '47d3113af755153d33939b5ce690cc0f95fc4aff9be159ef4e9cdb9c05a64200'
STOCK_MANIFEST_SHA = 'f93bb2d081339301ea5ae47e12d4c5cf3b4db5d8b770806df9861ae946955796'
STOCK_LOCK_SHA = 'dd86377903e5e37d88282d8867b84c51fb48bbb112d443b89255ca7b0039fc38'
SOURCE_ARCHIVE_SHA = 'f683c04750f08d5349f0bf484c5a3438e8bb382a26277570d4a01460169d8818'
SOURCE_URL = 'https://hub-api.h5p.org/v1/content-types/H5P.ThreeImage'
REPLACEMENTS = (
    ('componentDidMount(){setTimeout((()=>{this.setHeightProperties(),this.props.staticScene&&this.setExpandProperties()}),50),this.context.on',
     'componentDidMount(){this.labelMountTimer=setTimeout((()=>{this.setHeightProperties(),this.props.staticScene&&this.setExpandProperties()}),50),this.context.on'),
    ('componentWillUnmount(){this.context.off("resize",',
     'componentWillUnmount(){clearTimeout(this.labelMountTimer),this.context.off("resize",'),
    ('onClick(){(this.props.forceClickHandler||!this.context.extras.isEditor)',
     'onClick(e){e.stopPropagation(),(this.props.forceClickHandler||!this.context.extras.isEditor)')
)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encoded(value):
    return (json.dumps(value, indent=2, ensure_ascii=False) + '\n').encode()


def maintenance():
    spec = importlib.util.spec_from_file_location('create_three_image_maintenance', ROOT / 'scripts/h5p/maintain.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def patch_bytes(original):
    if sha(original) != STOCK_SHA:
        raise ValueError('Unreviewed/already-patched ThreeImage asset')
    value = original.decode('utf8')
    for before, after in REPLACEMENTS:
        if value.count(before) != 1:
            raise ValueError('ThreeImage unique repair anchor failed')
        value = value.replace(before, after)
    result = value.encode('utf8')
    if sha(result) != PATCHED_SHA:
        raise ValueError('Reviewed ThreeImage candidate checksum failed')
    return result


def reject_symlinks(path, root):
    current = path
    while current != root:
        if not current.is_relative_to(root):
            raise ValueError('Input escaped reviewed root')
        if current.is_symlink():
            raise ValueError('Refusing symlink input')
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
    main = library / MAIN
    manifest_path = root / 'routes/create/config/h5p-runtime-manifest.json'
    lock_path = root / 'routes/create/config/h5p-library-lock.json'
    for p in (main, manifest_path, lock_path, library/'library.json', library/'semantics.json'):
        reject_symlinks(p, root)
    try:
        originals = {p: p.read_bytes() for p in (main, manifest_path, lock_path)}
    except FileNotFoundError as error:
        raise ValueError('Required reviewed ThreeImage source is missing') from error
    if sha(originals[manifest_path]) != STOCK_MANIFEST_SHA or sha(originals[lock_path]) != STOCK_LOCK_SHA:
        raise ValueError('Reviewed manifest/lock byte snapshot changed')
    descriptor = json.loads((library/'library.json').read_bytes())
    if tuple(descriptor.get(k) for k in ('machineName','majorVersion','minorVersion','patchVersion')) != ('H5P.ThreeImage',0,5,8):
        raise ValueError('Only exact ThreeImage 0.5.8 is reviewed')
    candidate = patch_bytes(originals[main])
    before_files = tools.files(library, normalize=True)
    raw_files = tools.files(library)
    if raw_files != before_files:
        raise ValueError('Exact ThreeImage file bytes differ from reviewed LF inventory')
    manifest, lock = json.loads(originals[manifest_path]), json.loads(originals[lock_path])
    if tools.digest(library) != STOCK_LIBRARY_SHA or lock.get('libraries',{}).get(DIRECTORY,{}).get('sha256') != STOCK_LIBRARY_SHA:
        raise ValueError('Complete ThreeImage directory/lock digest failed')
    entries = [p for p in manifest.get('libraries',[]) if p.get('directory') == DIRECTORY]
    if len(entries) != 1 or entries[0].get('installedAssetSha256') != before_files or entries[0].get('archiveSha256') != SOURCE_ARCHIVE_SHA or entries[0].get('source') != SOURCE_URL:
        raise ValueError('Exact original source manifest provenance failed')
    if any(DIRECTORY in str(p.get('path','')) or any(DIRECTORY in name for name in p.get('paths',[])) for p in manifest.get('patches',[])):
        raise ValueError('Unexpected existing ThreeImage patch provenance')
    after_files = dict(before_files)
    after_files[MAIN] = PATCHED_SHA
    digest = sha(json.dumps(after_files,sort_keys=True).encode())
    if digest != PATCHED_LIBRARY_SHA:
        raise ValueError('Reviewed complete ThreeImage candidate digest failed')
    old_lock, old_manifest = copy.deepcopy(lock), copy.deepcopy(manifest)
    lock['libraries'][DIRECTORY]['sha256'] = digest
    manifest.setdefault('patches',[]).append({
        'path':f'h5p-libs/{DIRECTORY}/{MAIN}',
        'reason':'Virtual Tour 0.5.8: cancel the existing NavLabel 50ms mount timer when that label unmounts; stop a native NavButton click bubbling into its wrapper so one trusted activation invokes one action. No scene/camera/media/key/score/ARIA/entity behavior change.',
        'source':SOURCE_URL,'archiveSha256':SOURCE_ARCHIVE_SHA,
        'sourceAssetSha256':{MAIN:STOCK_SHA},'installedAssetSha256':{MAIN:PATCHED_SHA},
        'reproduce':'python3 scripts/h5p/patches/three-image-native-runtime.py --apply --backup <unused-directory>',
        'stockBrowserEvidence':'output/h5p-ai-batch18/native-chrome-stock-first/report.json',
        'upstreamVersion':'0.5.8','localChanges':['NavLabel timer lifecycle','NavButton click propagation only']
    })
    restored_lock, restored_manifest = copy.deepcopy(lock), copy.deepcopy(manifest)
    restored_lock['libraries'][DIRECTORY]['sha256'] = STOCK_LIBRARY_SHA
    restored_manifest['patches'].pop()
    if restored_lock != old_lock or restored_manifest != old_manifest:
        raise ValueError('Unrelated lock/provenance change')
    summary = {'library':DIRECTORY,'version':'0.5.8','apply':apply,
        'sourceAssetSha256':{MAIN:STOCK_SHA},'patchedAssetSha256':{MAIN:PATCHED_SHA},
        'sourceLibrarySha256':STOCK_LIBRARY_SHA,'patchedLibrarySha256':digest,
        'otherLibraryLockEntriesPreserved':len(lock['libraries'])-1,
        'coreEditorExistingDriftAndAllUnrelatedProvenancePreserved':True,
        'descriptorSemanticsSceneMediaKeyScoreEntityARIAAndOtherLibrariesChanged':False,
        'originalFileSha256':{str(p.relative_to(root)):sha(value) for p,value in originals.items()}}
    if not apply:
        return summary
    if backup is None:
        raise ValueError('Apply requires an unused external backup')
    backup = Path(backup).absolute()
    if backup.exists():
        raise ValueError('Backup must be unused')
    if any(p.is_symlink() for p in (backup,*backup.parents)):
        raise ValueError('Refusing symlink backup')
    backup = backup.resolve()
    if any(backup.is_relative_to(root/'routes/create'/name) for name in ('h5p-libs','h5p-core','h5p-editor-core','config')):
        raise ValueError('Backup must be outside runtime/config')
    backup.mkdir(parents=True)
    for p,value in originals.items():
        target=backup/p.relative_to(root)
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_bytes(value)
    write = writer or (lambda p,value:p.write_bytes(value))
    started = False
    try:
        for p in (*originals,library/'library.json',library/'semantics.json'):
            reject_symlinks(p,root)
        if any(p.read_bytes()!=value for p,value in originals.items()) or tools.files(library)!=raw_files:
            raise ValueError('Inputs changed before first patch write')
        started=True
        write(main,candidate)
        if tools.files(library)!=after_files or tools.digest(library)!=digest:
            raise ValueError('Unexpected candidate directory change')
        write(manifest_path,encoded(manifest))
        write(lock_path,encoded(lock))
        if main.read_bytes()!=candidate or manifest_path.read_bytes()!=encoded(manifest) or lock_path.read_bytes()!=encoded(lock):
            raise ValueError('Written ThreeImage candidate did not match')
        (backup/'patch-receipt.json').write_bytes(encoded(summary))
    except BaseException:
        if started:
            for p,value in originals.items():
                p.write_bytes(value)
        raise
    return summary


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply',action='store_true')
    parser.add_argument('--backup',type=Path)
    args=parser.parse_args()
    if args.apply and not args.backup:
        parser.error('--apply requires --backup')
    print(json.dumps(run(apply=args.apply,backup=args.backup),indent=2))


if __name__=='__main__':
    main()
