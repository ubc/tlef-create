#!/usr/bin/env python3
"""Prepare the exact SingleChoiceSet 1.11.86 Retry transition fix; read-only by default.

The displayed responses, native score/key/shuffle and persisted state format
remain unchanged. Real repository apply requires root review and authorization.
"""
import argparse
import copy
import hashlib
import importlib.util
import json
from pathlib import Path

ROOT = next(p for p in Path(__file__).resolve().parents if (p/'scripts/h5p/maintain.py').is_file())
DIRECTORY = 'H5P.SingleChoiceSet-1.11'
MAIN = 'scripts/single-choice-set.js'
STOCK_SHA = 'ad097014a05334e82de48d77d46786c35df615b58566c4615773b2704a6bc354'
PATCHED_SHA = '951d92dbc28294ca886e7cba134cd8a90f50d840a422d0142ad89e61c99012ef'
STOCK_LIBRARY_SHA = '0b9721f108c29a60bdfb149f92e06a344d77893aa1887dfec99a2852d6f1e383'
PATCHED_LIBRARY_SHA = '5467d28ea166344fd7c39d85cb67f760222ca8aaae9dc4b4f8a14cc5d8ef46a8'
STOCK_MANIFEST_SHA = '82081573f228ba0ff066e9f5aac24b083642642b34885f8c38c00dd59decff45'
STOCK_LOCK_SHA = 'bb1da1bfdffbd7a1466637549c8c60704ed75d577201dd0c706f4933b5eb7ac4'
# This dependency was installed from the verified ThreeImage Hub archive.
SOURCE_ARCHIVE_SHA = 'f683c04750f08d5349f0bf484c5a3438e8bb382a26277570d4a01460169d8818'
SOURCE_URL = 'https://hub-api.h5p.org/v1/content-types/H5P.ThreeImage'
ORIGINAL_UPSTREAM_SHA = '2260f2f47fb73c986ab6c56366a3bf4db383bb7c207af48a28da48e91d2e93d3'
CANONICAL_PATCH_RECORD_SHA = 'a2dd04f6471a593183db230e79c67a2969c45796f3ccf20f0caf19378bb4e380'
REPLACEMENTS = (("      $previousSlide.removeClass('h5p-sc-current-slide');\n\n      // on slides with answers focus on first alternative", "      if (self.$slides[self.currentIndex] !== $previousSlide) {\n        $previousSlide.removeClass('h5p-sc-current-slide');\n      }\n      if (self.currentIndex !== index) {\n        return;\n      }\n\n      // on slides with answers focus on first alternative"),)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encoded(value):
    return (json.dumps(value, indent=2, ensure_ascii=False)+'\n').encode()


def maintenance():
    spec=importlib.util.spec_from_file_location('scs_canonical_xapi_maintenance',ROOT/'scripts/h5p/maintain.py')
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def reject_symlinks(path, root):
    if not path.is_relative_to(root):
        raise ValueError('Input escaped reviewed root')
    current=path
    while True:
        if current.is_symlink():
            raise ValueError('Refusing symlink input')
        if current==root:
            return
        current=current.parent


def patch_bytes(original):
    if sha(original)!=STOCK_SHA:
        raise ValueError('Unreviewed/already-patched SingleChoiceSet asset')
    value=original.decode('utf8')
    for before,after in REPLACEMENTS:
        if value.count(before)!=1:
            raise ValueError('SingleChoiceSet unique repair anchor failed')
        value=value.replace(before,after)
    result=value.encode('utf8')
    if sha(result)!=PATCHED_SHA:
        raise ValueError('Reviewed SingleChoiceSet candidate checksum failed')
    return result


def run(root=ROOT, apply=False, backup=None, writer=None):
    root=Path(root).absolute()
    if any(p.is_symlink() for p in (root,*root.parents)):
        raise ValueError('Refusing symlink root')
    root=root.resolve()
    tools=maintenance()
    library=root/'routes/create/h5p-libs'/DIRECTORY
    main=library/MAIN
    manifest_path=root/'routes/create/config/h5p-runtime-manifest.json'
    lock_path=root/'routes/create/config/h5p-library-lock.json'
    check=(main,manifest_path,lock_path,library/'library.json',library/'semantics.json')
    for p in check:
        reject_symlinks(p,root)
    try:
        originals={p:p.read_bytes() for p in (main,manifest_path,lock_path)}
    except FileNotFoundError as error:
        raise ValueError('Required reviewed SingleChoiceSet source is missing') from error
    if sha(originals[manifest_path])!=STOCK_MANIFEST_SHA or sha(originals[lock_path])!=STOCK_LOCK_SHA:
        raise ValueError('Reviewed manifest/lock byte snapshot changed')
    descriptor=json.loads((library/'library.json').read_bytes())
    if tuple(descriptor.get(k) for k in ('machineName','majorVersion','minorVersion','patchVersion'))!=('H5P.SingleChoiceSet',1,11,86):
        raise ValueError('Only exact SingleChoiceSet 1.11.86 is reviewed')
    candidate=patch_bytes(originals[main])
    before_files=tools.files(library,normalize=True)
    raw_files=tools.files(library)
    if raw_files!=before_files:
        raise ValueError('Exact SingleChoiceSet file bytes differ from reviewed LF inventory')
    manifest,lock=json.loads(originals[manifest_path]),json.loads(originals[lock_path])
    if tools.digest(library)!=STOCK_LIBRARY_SHA or lock.get('libraries',{}).get(DIRECTORY,{}).get('sha256')!=STOCK_LIBRARY_SHA:
        raise ValueError('Complete SingleChoiceSet directory/lock digest failed')
    entries=[e for e in manifest.get('libraries',[]) if e.get('directory')==DIRECTORY]
    if len(entries)!=1 or entries[0].get('installedAssetSha256')!={**before_files,MAIN:ORIGINAL_UPSTREAM_SHA} or entries[0].get('archiveSha256')!=SOURCE_ARCHIVE_SHA or entries[0].get('source')!=SOURCE_URL:
        raise ValueError('Exact original dependency source manifest provenance failed')
    prior=[e for e in manifest.get('patches',[]) if DIRECTORY in str(e.get('path','')) or any(DIRECTORY in p for p in e.get('paths',[]))]
    if len(prior)!=1 or sha(json.dumps(prior[0],sort_keys=True).encode())!=CANONICAL_PATCH_RECORD_SHA:
        raise ValueError('Exact existing canonical-xAPI patch provenance is required')
    after_files={**before_files,MAIN:PATCHED_SHA}
    digest=sha(json.dumps(after_files,sort_keys=True).encode())
    if digest!=PATCHED_LIBRARY_SHA:
        raise ValueError('Reviewed complete SingleChoiceSet candidate digest failed')
    old_lock,old_manifest=copy.deepcopy(lock),copy.deepcopy(manifest)
    lock['libraries'][DIRECTORY]['sha256']=digest
    manifest.setdefault('patches',[]).append({
        'path':f'h5p-libs/{DIRECTORY}/{MAIN}',
        'reason':'SingleChoiceSet 1.11.86: a completed earlier slide transition removes its previous slide only when that slide is still inactive, and does not move focus for a destination that is no longer current. This protects a genuinely available rapid native Retry without delaying or overriding native timers, preserving inactive-slide cleanup, canonical xAPI, scores, keys, shuffle and persisted answer state.',
        'source':SOURCE_URL,'archiveSha256':SOURCE_ARCHIVE_SHA,
        'sourceAssetSha256':{MAIN:STOCK_SHA},'installedAssetSha256':{MAIN:PATCHED_SHA},
        'reproduce':'python3 scripts/h5p/patches/single-choice-set-retry-transition.py --apply --backup <unused-directory>',
        'stockBrowserEvidence':'output/h5p-ai-batch18/player-fixture-smoke-seventh/failure-live-native-state.json',
        'upstreamVersion':'1.11.86','localChanges':['Protect a restored current slide from stale transition cleanup','Skip stale destination focus only']
    })
    restored_lock,restored_manifest=copy.deepcopy(lock),copy.deepcopy(manifest)
    restored_lock['libraries'][DIRECTORY]['sha256']=STOCK_LIBRARY_SHA
    restored_manifest['patches'].pop()
    if restored_lock!=old_lock or restored_manifest!=old_manifest:
        raise ValueError('Unrelated lock/provenance change')
    summary={'library':DIRECTORY,'version':'1.11.86','apply':apply,
        'sourceAssetSha256':{MAIN:STOCK_SHA},'patchedAssetSha256':{MAIN:PATCHED_SHA},
        'sourceLibrarySha256':STOCK_LIBRARY_SHA,'patchedLibrarySha256':digest,
        'candidateManifestSha256':sha(encoded(manifest)),'candidateLockSha256':sha(encoded(lock)),
        'otherLibraryLockEntriesPreserved':len(lock['libraries'])-1,
        'coreEditorExistingDriftAndAllUnrelatedProvenancePreserved':True,
        'descriptorSemanticsShuffleScoreAnswerStateAndOtherLibrariesChanged':False,
        'originalFileSha256':{str(p.relative_to(root)):sha(b) for p,b in originals.items()}}
    if not apply:
        return summary
    if backup is None:
        raise ValueError('Apply requires an unused external backup')
    backup=Path(backup).absolute()
    if backup.exists() or any(p.is_symlink() for p in (backup,*backup.parents)):
        raise ValueError('Backup must be unused and not symlinked')
    backup=backup.resolve()
    if any(backup.is_relative_to(root/'routes/create'/n) for n in ('h5p-libs','h5p-core','h5p-editor-core','config')):
        raise ValueError('Backup must be outside runtime/config')
    backup.mkdir(parents=True)
    for p,b in originals.items():
        target=backup/p.relative_to(root)
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_bytes(b)
    write=writer or (lambda p,b:p.write_bytes(b))
    started=False
    try:
        for p in check:
            reject_symlinks(p,root)
        if any(p.read_bytes()!=b for p,b in originals.items()) or tools.files(library)!=raw_files:
            raise ValueError('Inputs changed before first patch write')
        started=True
        write(main,candidate)
        if tools.files(library)!=after_files or tools.digest(library)!=digest:
            raise ValueError('Unexpected candidate directory change')
        write(manifest_path,encoded(manifest))
        write(lock_path,encoded(lock))
        if main.read_bytes()!=candidate or manifest_path.read_bytes()!=encoded(manifest) or lock_path.read_bytes()!=encoded(lock):
            raise ValueError('Written SingleChoiceSet candidate did not match')
        (backup/'patch-receipt.json').write_bytes(encoded(summary))
    except BaseException:
        if started:
            for p,b in originals.items():
                p.write_bytes(b)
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
