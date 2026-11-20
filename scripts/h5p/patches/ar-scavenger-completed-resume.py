#!/usr/bin/env python3
"""Prepare the exact CREATE ARScavenger 1.4.1 parent-completion repair.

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
DIRECTORY = 'H5P.ARScavenger-1.4'
MAIN = 'dist/h5p-ar-scavenger.js'
STOCK_SHA = '2aa5f670704478d9859c5f42a1dab3b91608d1ef80700c34384d1bfacc91e23c'
STOCK_LIBRARY_SHA = '874ed13af2569896daf55b342d60dad16ae42e9559b43bb8e7ca99d5bde29ada'
STOCK_MANIFEST_SHA = '8246e822d972567403a1b58205c3ef5171c7c2252f0cb70824554805647542b4'
STOCK_LOCK_SHA = 'ec1ed5a3e7642b5007f4d8f0e4217669f2b8c47756bce76ebef9eb5b019ee54c'
SOURCE_URL = 'https://hub-api.h5p.org/v1/content-types/H5P.ARScavenger'
SOURCE_ARCHIVE_SHA = '6499764b0465e53bc8d1cf31f989698c060f765a4bb9074944c5825d8bb297a5'
PATCHED_SHA = '31f928198aee7973256a532800bd207e61c47340f6600505a0673d291fa997d1'
PATCHED_LIBRARY_SHA = '399092a61b0a0f60070f478aaa2b3c0d513489f15879dd250ab51d5b79d1c45e'

# This trailer preserves the first N native child-state entries. Old 1.4.1
# reads only those entries. Parent completion is restored only from a validated
# trailer; answer/score snapshots never manufacture completion.
STATE_HELPERS = '''
function createArMarkerStateIdentities(markers) {
  if (!Array.isArray(markers)) return null;
  const identities = markers.map(marker => {
    const base = [marker.actionType, marker.markerImage && marker.markerImage.path,
      marker.markerPattern && marker.markerPattern.path];
    if (marker.actionType === 'h5p') {
      const child = marker.interaction && marker.interaction.interaction;
      base.push(child && child.subContentId, child && child.library);
    }
    else if (marker.actionType === 'model') {
      base.push(marker.model && marker.model.file && marker.model.file.path);
    }
    else return null;
    return base.every(value => typeof value === 'string' && value.length > 0)
      ? JSON.stringify(base) : null;
  });
  return identities.every(value => value !== null)
    ? identities : null;
}
function createArReadMarkerState(previous, markers) {
  const children = Array.isArray(previous) ? previous.slice(0, markers.length) : [];
  const completed = new Array(markers.length).fill(false);
  if (!Array.isArray(previous) || previous.length !== markers.length + 1) return { children, completed };
  const tail = previous[markers.length];
  if (!tail || typeof tail !== 'object' || Array.isArray(tail)
    || Object.keys(tail).join('|') !== '__createARScavengerState') return { children, completed };
  const metadata = tail.__createARScavengerState;
  const identities = createArMarkerStateIdentities(markers);
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)
    || Object.keys(metadata).sort().join('|') !== 'completed|markerIdentities|version'
    || metadata.version !== 1 || !identities || !Array.isArray(metadata.markerIdentities)
    || metadata.markerIdentities.length !== identities.length
    || metadata.markerIdentities.some((value, index) => value !== identities[index])
    || !Array.isArray(metadata.completed) || metadata.completed.length !== markers.length
    || metadata.completed.some(value => typeof value !== 'boolean')) return { children, completed };
  return { children, completed: metadata.completed.slice() };
}
function createArAppendMarkerState(children, markers, completed) {
  return children.concat([{ __createARScavengerState: {
    version: 1, markerIdentities: createArMarkerStateIdentities(markers) || [],
    completed: markers.map((marker, index) => completed[index] === true)
  } }]);
}
'''

REPLACEMENTS = (
    ('!function(){"use strict";let t=', '!function(){"use strict";' + STATE_HELPERS + 'let t='),
    ('this.extras.previousState=this.extras.previousState||[],this.callbacks=',
     'this.createArResumeState=createArReadMarkerState(this.extras.previousState,this.params.markers),this.extras.previousState=this.createArResumeState.children,this.createArTaskMarkers=new Array(this.params.markers.length).fill(!1),this.callbacks='),
    ('this.instances.forEach(((t,e)=>{t&&this.instantiateContent(e)})),this.params.showEndScreen',
     'this.instances.forEach(((t,e)=>{t&&this.instantiateContent(e)})),this.restoreMarkerCompletion(),this.params.showEndScreen'),
    ('e.isTask(this.instances[t],s)&&(this.tasksH5P++,this.instances[t].on',
     'e.isTask(this.instances[t],s)&&(this.tasksH5P++,this.createArTaskMarkers[n]=!0,this.instances[t].on'),
    ('i.getCurrentState=function(){return this.instances.map((t=>t&&"function"==typeof t.getCurrentState?t.getCurrentState():{}))},t}();',
     'i.restoreMarkerCompletion=function(){this.createArResumeState.completed.forEach(((t,e)=>{this.createArTaskMarkers[e]&&t===!0&&(this.markersFound[e].completed=!0)})),this.tasksH5P>0&&this.createArTaskMarkers.every(((t,e)=>!t||this.markersFound[e].completed===!0))&&this.handleCompleted()},i.getCurrentState=function(){return createArAppendMarkerState(this.instances.map((t=>t&&"function"==typeof t.getCurrentState?t.getCurrentState():{})),this.params.markers,this.markersFound.map(((t,e)=>this.createArTaskMarkers[e]&&t&&t.completed===!0)))},t}();'),
)


def sha(value):
    return hashlib.sha256(value).hexdigest()


def encoded(value):
    return (json.dumps(value, indent=2, ensure_ascii=False)+'\n').encode()


def maintenance():
    spec = importlib.util.spec_from_file_location('ar_scavenger_maintenance', ROOT/'scripts/h5p/maintain.py')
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
        raise ValueError('Unreviewed/already-patched ARScavenger asset')
    value = original.decode('utf8')
    for before, after in REPLACEMENTS:
        if value.count(before) != 1:
            raise ValueError('ARScavenger unique repair anchor failed')
        value = value.replace(before, after)
    result = value.encode('utf8')
    if sha(result) != PATCHED_SHA:
        raise ValueError('Reviewed ARScavenger candidate checksum failed')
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
    if tuple(descriptor.get(k) for k in ('machineName','majorVersion','minorVersion','patchVersion')) != ('H5P.ARScavenger',1,4,1):
        raise ValueError('Only exact ARScavenger 1.4.1 is reviewed')
    tools = maintenance()
    raw_files = tools.files(library)
    before_files = tools.files(library, normalize=True)
    if raw_files != before_files or tools.digest(library) != STOCK_LIBRARY_SHA:
        raise ValueError('Exact ARScavenger directory bytes changed')
    manifest, lock = json.loads(originals[manifest_path]), json.loads(originals[lock_path])
    entries = [e for e in manifest.get('libraries',[]) if e.get('directory') == DIRECTORY]
    if len(entries) != 1 or entries[0].get('installedAssetSha256') != before_files or entries[0].get('source') != SOURCE_URL or entries[0].get('archiveSha256') != SOURCE_ARCHIVE_SHA:
        raise ValueError('Exact ARScavenger upstream provenance changed')
    if lock.get('libraries',{}).get(DIRECTORY,{}).get('sha256') != STOCK_LIBRARY_SHA:
        raise ValueError('ARScavenger lock digest changed')
    if any(DIRECTORY in str(p.get('path','')) or any(DIRECTORY in name for name in p.get('paths',[])) for p in manifest.get('patches',[])):
        raise ValueError('Unexpected existing ARScavenger patch')
    candidate = patch_bytes(originals[main])
    after_files = {**before_files, MAIN: PATCHED_SHA}
    digest = sha(json.dumps(after_files, sort_keys=True).encode())
    if digest != PATCHED_LIBRARY_SHA:
        raise ValueError('Reviewed complete ARScavenger candidate digest failed')
    old_manifest, old_lock = copy.deepcopy(manifest), copy.deepcopy(lock)
    lock['libraries'][DIRECTORY]['sha256'] = digest
    manifest.setdefault('patches',[]).append({
        'path': f'h5p-libs/{DIRECTORY}/{MAIN}',
        'reason': 'ARScavenger 1.4.1: retain real parent marker task completion in a versioned, ordered-source-bound metadata tail appended after unchanged native child states. Restore only validated persisted booleans for native registered task children after all eager children instantiate. No completion derived from answer/score snapshots, synthetic event, camera, question key, grading or metadata changes.',
        'source': SOURCE_URL, 'archiveSha256': SOURCE_ARCHIVE_SHA,
        'sourceAssetSha256': {MAIN: STOCK_SHA}, 'installedAssetSha256': {MAIN: PATCHED_SHA},
        'reproduce': 'python3 scripts/h5p/patches/ar-scavenger-completed-resume.py --apply --backup <unused-directory>',
        'stockBrowserEvidence': 'output/h5p-ar-preparation/native-foundation-candidate-second-a49e405c285b477fb011a23e14a5c599/report.json',
        'upstreamVersion': '1.4.1', 'releaseStatus': 'CREATE local patch to upstream 1.4.1; not a new Hub release',
        'localChanges': ['Versioned completion metadata tail; unchanged first N child-state entries', 'Validate ordered marker/child source identities and real task mask', 'Restore recorded completion after eager child registration']
    })
    restored_manifest, restored_lock = copy.deepcopy(manifest), copy.deepcopy(lock)
    restored_manifest['patches'].pop()
    restored_lock['libraries'][DIRECTORY]['sha256'] = STOCK_LIBRARY_SHA
    if restored_manifest != old_manifest or restored_lock != old_lock:
        raise ValueError('Unrelated provenance or lock change')
    candidates = {main: candidate, manifest_path: encoded(manifest), lock_path: encoded(lock)}
    summary = {'library':DIRECTORY, 'version':'1.4.1', 'sourceAssetSha256':STOCK_SHA,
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
