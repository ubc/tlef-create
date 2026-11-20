#!/usr/bin/env python3
"""Prepare the exact CREATE IFrameEmbed 1.0.29 local-TXT reading repair.

Default invocation only validates and describes candidates. Root owns applying
the three reviewed runtime/provenance files with an unused rollback backup.
"""
import argparse
import copy
import hashlib
import importlib.util
import json
from pathlib import Path

ROOT = next(p for p in Path(__file__).resolve().parents if (p/'scripts/h5p/maintain.py').is_file())
DIRECTORY = 'H5P.IFrameEmbed-1.0'
MAIN = 'iframe-embed.js'
STOCK_SHA = '4f94726b78467c4a39f85fe42d7f954c4cb9b595ebdb8d6364da530d2a816e83'
STOCK_LIBRARY_SHA = '7b47ccb006b99071e2c0d25c8a55be49050a86d0a4ce81742cf7fe865ded1adb'
STOCK_MANIFEST_SHA = 'a47b88b6b673ebf5aebc5bf3633e35752fb2ee6f8ac914c142e864426a274fe8'
STOCK_LOCK_SHA = '8e4061ec537089af8908e0baad41fe653808e4f7361a445066fa1913b053f6b6'
SOURCE_DESCRIPTION = 'Repository-vendored H5P.IFrameEmbed 1.0.29; exact installed bytes, no new upstream release claim'
PATCHED_SHA = '91413b4846d54ce94333fd942ee67a2751a0a695a6df5a30e86dee04995c5b6d'
PATCHED_LIBRARY_SHA = '3020548771f412275c00866964f8574ba85572357b095ec43dc473ff49806180'

REPLACEMENTS = (("    var iFrameSource = '';", "    var iFrameSource = '';\n    var isLocalText = false;"),
 ("        iFrameSource = H5P.getContentPath(contentId) + '/' + options.source;",
  "        iFrameSource = H5P.getContentPath(contentId) + '/' + options.source;\n"
  '        // Local text documents need native scrolling and an opaque reading background.\n'
  '        // Classify only canonical relative paths; retain all other source behavior.\n'
  '        isLocalText = options.source.length > 0 && options.source.length <= 500\n'
  '          && !/[^A-Za-z0-9_./-]/.test(options.source)\n'
  '          && /\\.txt$/i.test(options.source)\n'
  "          && options.source.split('/').every(function (part) {\n"
  "            return part !== '' && part !== '.' && part !== '..';\n"
  '          });'),
 ("      scrolling: 'no',", "      scrolling: isLocalText ? 'auto' : 'no',"),
 ("    $wrapper.html('');",
  "    if (isLocalText) {\n      $iframe.css('background-color', '#fff');\n    }\n\n    $wrapper.html('');"))


def sha(value):
    return hashlib.sha256(value).hexdigest()


def encoded(value):
    return (json.dumps(value, indent=2, ensure_ascii=False)+'\n').encode()


def maintenance():
    spec = importlib.util.spec_from_file_location('iframe_txt_maintenance', ROOT/'scripts/h5p/maintain.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def reject_symlinks(path, root):
    if not path.is_relative_to(root):
        raise ValueError('Input escaped reviewed root')
    while True:
        if path.is_symlink():
            raise ValueError('Refusing symlink input')
        if path == root:
            return
        path = path.parent


def patch_bytes(original):
    if sha(original) != STOCK_SHA:
        raise ValueError('Unreviewed/already-patched IFrameEmbed asset')
    value = original.decode('utf8')
    for before, after in REPLACEMENTS:
        if value.count(before) != 1:
            raise ValueError('IFrameEmbed unique repair anchor failed')
        value = value.replace(before, after)
    result = value.encode('utf8')
    if sha(result) != PATCHED_SHA:
        raise ValueError('Reviewed IFrameEmbed candidate checksum failed')
    return result


def build(root=ROOT):
    root = Path(root).absolute()
    if any(p.is_symlink() for p in (root, *root.parents)):
        raise ValueError('Refusing symlink root')
    root = root.resolve()
    library = root/'routes/create/h5p-libs'/DIRECTORY
    main = library/MAIN
    manifest_path = root/'routes/create/config/h5p-runtime-manifest.json'
    lock_path = root/'routes/create/config/h5p-library-lock.json'
    check = (main, manifest_path, lock_path, library/'library.json', library/'semantics.json')
    for p in check:
        reject_symlinks(p, root)
    originals = {p: p.read_bytes() for p in (main, manifest_path, lock_path)}
    if sha(originals[manifest_path]) != STOCK_MANIFEST_SHA or sha(originals[lock_path]) != STOCK_LOCK_SHA:
        raise ValueError('Reviewed manifest/lock byte snapshot changed')
    descriptor = json.loads((library/'library.json').read_bytes())
    if tuple(descriptor.get(k) for k in ('machineName','majorVersion','minorVersion','patchVersion')) != ('H5P.IFrameEmbed',1,0,29):
        raise ValueError('Only exact IFrameEmbed 1.0.29 is reviewed')
    tools = maintenance()
    raw_files = tools.files(library)
    before_files = tools.files(library, normalize=True)
    if raw_files != before_files or tools.digest(library) != STOCK_LIBRARY_SHA:
        raise ValueError('Exact IFrameEmbed directory bytes changed')
    manifest, lock = json.loads(originals[manifest_path]), json.loads(originals[lock_path])
    if lock.get('libraries',{}).get(DIRECTORY,{}).get('sha256') != STOCK_LIBRARY_SHA:
        raise ValueError('IFrameEmbed lock digest changed')
    if any(DIRECTORY in str(p.get('path','')) or any(DIRECTORY in name for name in p.get('paths',[])) for p in manifest.get('patches',[])):
        raise ValueError('Unexpected existing IFrameEmbed patch')
    candidate = patch_bytes(originals[main])
    after_files = {**before_files, MAIN: PATCHED_SHA}
    digest = sha(json.dumps(after_files, sort_keys=True).encode())
    if digest != PATCHED_LIBRARY_SHA:
        raise ValueError('Reviewed complete IFrameEmbed candidate digest failed')
    old_manifest, old_lock = copy.deepcopy(manifest), copy.deepcopy(lock)
    lock['libraries'][DIRECTORY]['sha256'] = digest
    manifest.setdefault('patches',[]).append({'installedAssetSha256': {'iframe-embed.js': '91413b4846d54ce94333fd942ee67a2751a0a695a6df5a30e86dee04995c5b6d'},
 'installedLibrarySha256': '3020548771f412275c00866964f8574ba85572357b095ec43dc473ff49806180',
 'localChanges': ['Safe local TXT iframe scrolling only', 'Safe local TXT white iframe background only'],
 'path': 'h5p-libs/H5P.IFrameEmbed-1.0/iframe-embed.js',
 'qualifications': ['Path classification does not verify ownership, existence or MIME; existing application '
                    'checks remain required.',
                    'Native fullscreen exit is a separate diagnostic; painted readability requires actual '
                    'PNG review.'],
 'reason': 'IFrameEmbed 1.0.29: only canonical safe local relative TXT source paths receive native iframe '
           'scrolling=auto and a white iframe background, permitting complete keyboard reading and an opaque '
           'text backdrop in fullscreen. Remote HTTP-prefix sources, other files, ambiguous/unsafe paths, '
           'source construction/encoding, teacher parameters, content bytes/MIME and native '
           'resizing/fullscreen behavior remain unchanged.',
 'releaseStatus': 'CREATE local patch to exact vendored upstream 1.0.29; not a new Hub release',
 'reproduce': 'python3 scripts/h5p/patches/iframe-local-txt-reading.py --apply --backup <unused-directory>',
 'source': SOURCE_DESCRIPTION,
 'sourceAssetSha256': {'iframe-embed.js': '4f94726b78467c4a39f85fe42d7f954c4cb9b595ebdb8d6364da530d2a816e83'},
 'sourceLibrarySha256': '7b47ccb006b99071e2c0d25c8a55be49050a86d0a4ce81742cf7fe865ded1adb',
 'stockBrowserEvidence': 'output/h5p-remaining-types-audit/txt-browser-foundation-first-a0b5042426f1475e9159bd0e6d8270f6/report.json',
 'upstreamVersion': '1.0.29'})
    restored_manifest, restored_lock = copy.deepcopy(manifest), copy.deepcopy(lock)
    restored_manifest['patches'].pop()
    restored_lock['libraries'][DIRECTORY]['sha256'] = STOCK_LIBRARY_SHA
    if restored_manifest != old_manifest or restored_lock != old_lock:
        raise ValueError('Unrelated provenance or lock change')
    candidates = {main: candidate, manifest_path: encoded(manifest), lock_path: encoded(lock)}
    summary = {'library':DIRECTORY, 'version':'1.0.29', 'sourceAssetSha256':STOCK_SHA,
        'patchedAssetSha256':PATCHED_SHA, 'sourceLibrarySha256':STOCK_LIBRARY_SHA,
        'patchedLibrarySha256':digest, 'originalFileSha256':{str(p.relative_to(root)):sha(b) for p,b in originals.items()},
        'candidateFileSha256':{str(p.relative_to(root)):sha(b) for p,b in candidates.items()},
        'unrelatedLibraryLockEntriesPreserved':len(lock['libraries'])-1,
        'descriptorSemanticsCoreEditorOtherLibraryChanges':False}
    return root, library, originals, candidates, before_files, after_files, summary


def run(root=ROOT, apply=False, backup=None, writer=None):
    root, library, originals, candidates, before_files, after_files, summary = build(root)
    summary = {**summary, 'apply':apply}
    if not apply:
        return summary
    if backup is None:
        raise ValueError('Apply requires an unused rollback backup')
    backup = Path(backup).absolute()
    if backup.exists() or any(p.is_symlink() for p in (backup,*backup.parents)):
        raise ValueError('Backup must be unused and not symlinked')
    backup = backup.resolve()
    if any(backup.is_relative_to(root/'routes/create'/name) for name in ('h5p-libs','h5p-core','h5p-editor-core','config')):
        raise ValueError('Backup must be outside runtime/config')
    backup.mkdir(parents=True)
    for p,b in originals.items():
        out = backup/p.relative_to(root)
        out.parent.mkdir(parents=True,exist_ok=True)
        out.write_bytes(b)
    write = writer or (lambda p,b:p.write_bytes(b))
    started = False
    try:
        for p in originals:
            reject_symlinks(p,root)
        if any(p.read_bytes() != b for p,b in originals.items()) or maintenance().files(library) != before_files:
            raise ValueError('Inputs changed before first patch write')
        started = True
        for p,b in candidates.items():
            write(p,b)
        if any(p.read_bytes() != b for p,b in candidates.items()) or maintenance().files(library) != after_files:
            raise ValueError('Written candidate failed exact verification')
        (backup/'patch-receipt.json').write_bytes(encoded(summary))
    except BaseException:
        if started:
            for p,b in originals.items():
                p.write_bytes(b)
        raise
    return summary


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply',action='store_true')
    parser.add_argument('--backup',type=Path)
    args = parser.parse_args()
    if args.apply and not args.backup:
        parser.error('--apply requires --backup')
    print(json.dumps(run(apply=args.apply,backup=args.backup),indent=2))
