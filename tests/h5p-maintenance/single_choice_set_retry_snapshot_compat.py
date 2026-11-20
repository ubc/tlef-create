"""Reverse only exact B18 SCS Retry candidate bytes in an owned disposable repo.

Compose this BEFORE unchanged canonical SCS→ThreeImage→B17 helpers.
This does not apply to runtime, migrate content, or rebaseline unknown bytes.
"""
import hashlib
import json
from pathlib import Path
import tempfile

REAL_ROOT=next(p for p in Path(__file__).resolve().parents if (p/'scripts/h5p/maintain.py').is_file())
ASSET='routes/create/h5p-libs/H5P.SingleChoiceSet-1.11/scripts/single-choice-set.js'
MANIFEST='routes/create/config/h5p-runtime-manifest.json'
LOCK='routes/create/config/h5p-library-lock.json'
THREE_IMAGE='routes/create/h5p-libs/H5P.ThreeImage-0.5/dist/h5p-three-image.js'
CURRENT_TRIPLE=('951d92dbc28294ca886e7cba134cd8a90f50d840a422d0142ad89e61c99012ef','8246e822d972567403a1b58205c3ef5171c7c2252f0cb70824554805647542b4','ec1ed5a3e7642b5007f4d8f0e4217669f2b8c47756bce76ebef9eb5b019ee54c')
ORIGINAL_B18_TRIPLE=('2260f2f47fb73c986ab6c56366a3bf4db383bb7c207af48a28da48e91d2e93d3','b5324c7beecf6e0afb7671929b083b117e05e40a303659ac9b31987b74009a3c','a15151cf0218d237fc0843330e6ea75c29c37f3fb4c415a23d8b386a67da2949')
BEFORE_TRIPLE=('ad097014a05334e82de48d77d46786c35df615b58566c4615773b2704a6bc354','82081573f228ba0ff066e9f5aac24b083642642b34885f8c38c00dd59decff45','bb1da1bfdffbd7a1466637549c8c60704ed75d577201dd0c706f4933b5eb7ac4')
B17_TRIPLE=(ORIGINAL_B18_TRIPLE[0],'f93bb2d081339301ea5ae47e12d4c5cf3b4db5d8b770806df9861ae946955796','dd86377903e5e37d88282d8867b84c51fb48bbb112d443b89255ca7b0039fc38')
CURRENT_THREE_IMAGE='57628a1e513b63c100891e9e18cf20845aa559782d4765e625208e1228d8b222'
B17_THREE_IMAGE='302c42d0444af7fda077ddc52598b8d50c664c97d10d04eba80972955c2e6bdb'
DIRECTORY='H5P.SingleChoiceSet-1.11'
PATCH_RECORD_SHA='7c400a9e99ed56ef14e0fb8b782f051d604fae189a706e5849b1a31c70d84ad9'
CURRENT_DIGEST='5467d28ea166344fd7c39d85cb67f760222ca8aaae9dc4b4f8a14cc5d8ef46a8'
BEFORE_DIGEST='0b9721f108c29a60bdfb149f92e06a344d77893aa1887dfec99a2852d6f1e383'
REVERSE=(("      if (self.$slides[self.currentIndex] !== $previousSlide) {\n        $previousSlide.removeClass('h5p-sc-current-slide');\n      }\n      if (self.currentIndex !== index) {\n        return;\n      }\n\n      // on slides with answers focus on first alternative","      $previousSlide.removeClass('h5p-sc-current-slide');\n\n      // on slides with answers focus on first alternative"),)


def sha(value):
    return hashlib.sha256(value).hexdigest()


def encoded(value):
    return (json.dumps(value,indent=2,ensure_ascii=False)+'\n').encode()


def reject_symlinks(path):
    if any(p.is_symlink() for p in (path,*path.parents)):
        raise ValueError('Disposable SCS snapshot compatibility refuses symlinks')


def normalize_b18_scs_retry_snapshot_in_disposable_copy(disposable_root, writer=None):
    root=Path(disposable_root).absolute()
    reject_symlinks(root)
    root=root.resolve()
    temporary={Path('/private/tmp').resolve(),Path(tempfile.gettempdir()).resolve()}
    if (root==REAL_ROOT or root.is_relative_to(REAL_ROOT) or root.name!='repo' or not root.parent.name.startswith('create-')
        or not any(root.is_relative_to(temp) and root!=temp for temp in temporary)):
        raise ValueError('Only an owned disposable temp repo is allowed')
    paths=[root/name for name in (ASSET,MANIFEST,LOCK)]
    for p in [*paths,root/THREE_IMAGE]:
        reject_symlinks(p)
        if not p.is_file():
            raise ValueError('All paired SCS/ThreeImage snapshot files must exist')
    originals=[p.read_bytes() for p in paths]
    triple=tuple(sha(value) for value in originals)
    three_sha=sha((root/THREE_IMAGE).read_bytes())
    if (triple in (BEFORE_TRIPLE,ORIGINAL_B18_TRIPLE) and three_sha==CURRENT_THREE_IMAGE) or (triple==B17_TRIPLE and three_sha==B17_THREE_IMAGE):
        return False
    if triple!=CURRENT_TRIPLE or three_sha!=CURRENT_THREE_IMAGE:
        raise ValueError('Unknown or half-state SCS/ThreeImage/manifest/lock snapshot')
    value=originals[0].decode('utf8')
    for after,before in REVERSE:
        if value.count(after)!=1:
            raise ValueError('Exact SCS repair reverse anchors are required')
        value=value.replace(after,before)
    manifest,lock=[json.loads(b) for b in originals[1:]]
    records=[record for record in manifest.get('patches',[]) if sha(json.dumps(record,sort_keys=True).encode())==PATCH_RECORD_SHA]
    if len(records)!=1 or manifest['patches'][-1]!=records[0]:
        raise ValueError('Exact final SCS patch provenance is required')
    if lock['libraries'][DIRECTORY]['sha256']!=CURRENT_DIGEST:
        raise ValueError('Exact SCS target digest is required')
    manifest['patches'].remove(records[0]);lock['libraries'][DIRECTORY]['sha256']=BEFORE_DIGEST
    expected=[value.encode(),encoded(manifest),encoded(lock)]
    if tuple(sha(b) for b in expected)!=BEFORE_TRIPLE:
        raise ValueError('Removing only SCS did not recover exact existing B18 snapshot')
    for p in [*paths,root/THREE_IMAGE]:
        reject_symlinks(p)
    if [p.read_bytes() for p in paths]!=originals or sha((root/THREE_IMAGE).read_bytes())!=three_sha:
        raise ValueError('Disposable SCS snapshot changed before first write')
    write=writer or (lambda p,b:p.write_bytes(b))
    try:
        for p,b in zip(paths,expected):
            write(p,b)
        if [p.read_bytes() for p in paths]!=expected:
            raise ValueError('Disposable SCS snapshot write did not match exact B18 state')
    except BaseException:
        for p,b in zip(paths,originals):
            p.write_bytes(b)
        raise
    return True
