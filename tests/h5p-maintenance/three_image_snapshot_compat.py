"""Reverse only the exact known B18 snapshot inside an owned disposable repo.

This helper is QA setup, never a runtime migrator or a general rebaseline.
The B18 reversal must precede the separate immutable B17 compatibility helper.
"""
import hashlib
import json
from pathlib import Path
import tempfile

REAL_ROOT=Path(__file__).resolve().parents[2]
ASSET='routes/create/h5p-libs/H5P.ThreeImage-0.5/dist/h5p-three-image.js'
MANIFEST='routes/create/config/h5p-runtime-manifest.json'
LOCK='routes/create/config/h5p-library-lock.json'
CURRENT_TRIPLE=('57628a1e513b63c100891e9e18cf20845aa559782d4765e625208e1228d8b222',
 'b5324c7beecf6e0afb7671929b083b117e05e40a303659ac9b31987b74009a3c',
 'a15151cf0218d237fc0843330e6ea75c29c37f3fb4c415a23d8b386a67da2949')
BEFORE_TRIPLE=('302c42d0444af7fda077ddc52598b8d50c664c97d10d04eba80972955c2e6bdb',
 'f93bb2d081339301ea5ae47e12d4c5cf3b4db5d8b770806df9861ae946955796',
 'dd86377903e5e37d88282d8867b84c51fb48bbb112d443b89255ca7b0039fc38')
DIRECTORY='H5P.ThreeImage-0.5'
PATCH_RECORD_SHA='2bc0cbe790dbc79ecba1e10b8c9ca1fa5cdfd7d80581455739954fa14b69153e'
CURRENT_TARGET_DIGEST='47d3113af755153d33939b5ce690cc0f95fc4aff9be159ef4e9cdb9c05a64200'
BEFORE_TARGET_DIGEST='ea19164e228bb7b1e85d35dfb8fe331da30dd62a55ea7f2708bb2355ab590e00'
REVERSE=(
 ('componentDidMount(){this.labelMountTimer=setTimeout((()=>{this.setHeightProperties(),this.props.staticScene&&this.setExpandProperties()}),50),this.context.on',
  'componentDidMount(){setTimeout((()=>{this.setHeightProperties(),this.props.staticScene&&this.setExpandProperties()}),50),this.context.on'),
 ('componentWillUnmount(){clearTimeout(this.labelMountTimer),this.context.off("resize",',
  'componentWillUnmount(){this.context.off("resize",'),
 ('onClick(e){e.stopPropagation(),(this.props.forceClickHandler||!this.context.extras.isEditor)',
  'onClick(){(this.props.forceClickHandler||!this.context.extras.isEditor)')
)


def sha(value):
    return hashlib.sha256(value).hexdigest()


def encoded(value):
    return (json.dumps(value,indent=2,ensure_ascii=False)+'\n').encode()


def reject_symlinks(path):
    if any(p.is_symlink() for p in (path,*path.parents)):
        raise ValueError('Disposable B18 snapshot compatibility refuses symlinks')


def normalize_b18_snapshot_in_disposable_copy(disposable_root,writer=None):
    root=Path(disposable_root).absolute()
    reject_symlinks(root)
    root=root.resolve()
    temp_roots={Path('/private/tmp').resolve(),Path(tempfile.gettempdir()).resolve()}
    if (root==REAL_ROOT or root.is_relative_to(REAL_ROOT) or root.name!='repo'
        or not root.parent.name.startswith('create-')
        or not any(root.is_relative_to(temp) and root!=temp for temp in temp_roots)):
        raise ValueError('Only an owned disposable temp repo is allowed')
    paths=[root/name for name in (ASSET,MANIFEST,LOCK)]
    for p in paths:
        reject_symlinks(p)
        if not p.is_file():
            raise ValueError('All three disposable B18 snapshot files must exist')
    original=[p.read_bytes() for p in paths]
    triple=tuple(sha(value) for value in original)
    if triple==BEFORE_TRIPLE:
        return False
    if triple!=CURRENT_TRIPLE:
        raise ValueError('Unknown or half-state JS/manifest/lock triple')
    source=original[0].decode('utf8')
    for after,before in REVERSE:
        if source.count(after)!=1:
            raise ValueError('Exact B18 repair reverse anchors are required')
        source=source.replace(after,before)
    manifest,lock=[json.loads(value) for value in original[1:]]
    records=[record for record in manifest.get('patches',[]) if sha(json.dumps(record,sort_keys=True).encode())==PATCH_RECORD_SHA]
    if len(records)!=1 or manifest['patches'][-1]!=records[0]:
        raise ValueError('Exact final B18 patch provenance is required')
    if lock['libraries'][DIRECTORY]['sha256']!=CURRENT_TARGET_DIGEST:
        raise ValueError('Exact B18 target digest is required')
    manifest['patches'].remove(records[0])
    lock['libraries'][DIRECTORY]['sha256']=BEFORE_TARGET_DIGEST
    expected=[source.encode('utf8'),encoded(manifest),encoded(lock)]
    if tuple(sha(value) for value in expected)!=BEFORE_TRIPLE:
        raise ValueError('Removing only B18 did not recover the exact B17 snapshot')
    for p in paths:
        reject_symlinks(p)
    if [p.read_bytes() for p in paths]!=original:
        raise ValueError('Disposable B18 snapshot changed before first write')
    write=writer or (lambda p,value:p.write_bytes(value))
    try:
        for p,value in zip(paths,expected):
            write(p,value)
        if [p.read_bytes() for p in paths]!=expected:
            raise ValueError('Disposable B18 snapshot write did not match exact B17 state')
    except BaseException:
        for p,value in zip(paths,original):
            p.write_bytes(value)
        raise
    return True
