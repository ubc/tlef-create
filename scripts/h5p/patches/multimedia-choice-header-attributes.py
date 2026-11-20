#!/usr/bin/env python3
"""Reproduce CREATE's exact 0.3.44 header-attribute compatibility patch.

Default mode is read-only. Apply requires an unused backup directory and checks
the exact installed descriptor, bundle and library lock before any mutation.
Only this bundle, its manifest provenance and its library lock entry may change.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DIRECTORY = "H5P.MultiMediaChoice-0.3"
ASSET = "dist/h5p-multi-media-choice.js"
ORIGINAL_SHA = "30736b38b436fe9424920bc7a21e25a14a8a8603933bafddd329ad2cb972d466"
ORIGINAL_LIBRARY_SHA = "2078ac11cfd404a1f7d7eed7cd10f6c8dd4bdab37c9fa0578aea297893922cdd"
BEFORE = 'alt:t.params.alt,title:t.params.title,'
AFTER = ('alt:"string"==typeof t.params.alt?t.params.alt.replace(/&/g,"&amp;"):t.params.alt,'
         'title:"string"==typeof t.params.title?t.params.title.replace(/&/g,"&amp;"):t.params.title,')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--backup", type=Path)
    args = parser.parse_args()
    if args.apply and not args.backup:
        parser.error("--apply requires --backup")
    spec = importlib.util.spec_from_file_location("maintenance", ROOT / "scripts/h5p/maintain.py")
    maintenance = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(maintenance)
    library = ROOT / "routes/create/h5p-libs" / DIRECTORY
    bundle = library / ASSET
    manifest_path = ROOT / "routes/create/config/h5p-runtime-manifest.json"
    lock_path = ROOT / "routes/create/config/h5p-library-lock.json"
    paths = [bundle, manifest_path, lock_path]
    if any(path.is_symlink() for path in paths) or library.is_symlink():
        raise ValueError("Refusing symlink inputs")
    originals = {path: path.read_bytes() for path in paths}
    descriptor = json.loads((library / "library.json").read_bytes())
    if (descriptor.get("machineName"), descriptor.get("majorVersion"),
        descriptor.get("minorVersion"), descriptor.get("patchVersion")) != ("H5P.MultiMediaChoice", 0, 3, 44):
        raise ValueError("Only the reviewed native 0.3.44 descriptor is supported")
    original = originals[bundle]
    if hashlib.sha256(original).hexdigest() != ORIGINAL_SHA or original.decode().count(BEFORE) != 1:
        raise ValueError("Original bundle checksum/call-site guard failed; do not reapply or patch another build")
    before_files = maintenance.files(library, normalize=True)
    lock = json.loads(originals[lock_path])
    if lock["libraries"][DIRECTORY]["sha256"] != ORIGINAL_LIBRARY_SHA or maintenance.digest(library) != ORIGINAL_LIBRARY_SHA:
        raise ValueError("Library digest/lock guard failed")
    patched = original.decode().replace(BEFORE, AFTER).encode()
    patched_sha = hashlib.sha256(patched).hexdigest()
    manifest = json.loads(originals[manifest_path])
    relative = f"h5p-libs/{DIRECTORY}/{ASSET}"
    if any(entry.get("path") == relative for entry in manifest["patches"]):
        raise ValueError("Existing local provenance must be reviewed before patching")
    manifest["patches"].append({
        "path": relative,
        "reason": "Preserve one native plain-text decode of optional header alt/title through H5P.Question.setImage, which otherwise decodes twice. No parameter or shared Question change.",
        "source": "Repository-vendored H5P.MultiMediaChoice 0.3.44; exact original compiled asset retained in the apply backup.",
        "sourceAssetSha256": ORIGINAL_SHA,
        "installedAssetSha256": patched_sha,
        "reproduce": "python3 scripts/h5p/patches/multimedia-choice-header-attributes.py --apply --backup <unused-directory>",
        "reviewedUpstreamCandidate": {
            "source": "https://hub-api.h5p.org/v1/content-types/H5P.MultiMediaChoice",
            "version": "0.3.77",
            "archiveSha256": "f75e5c158bee36544b232654e6c20795d08ad0ef6d475c76a048ae7908580c86",
            "applied": False,
            "reason": "Candidate retains the same direct alt/title call; upgrading does not resolve the reproduced defect."
        }
    })
    summary = {"library": DIRECTORY, "version": "0.3.44", "sourceAssetSha256": ORIGINAL_SHA,
               "patchedAssetSha256": patched_sha, "apply": args.apply,
               "sharedQuestionChanged": False, "parametersChanged": False}
    if not args.apply:
        print(json.dumps(summary, indent=2))
        return
    backup = args.backup.resolve()
    if backup.exists():
        raise ValueError("Backup directory must not already exist")
    if backup.is_relative_to(library) or any(backup.is_relative_to(path.parent) for path in [manifest_path, lock_path]):
        raise ValueError("Backup must be outside installed runtime/config directories")
    backup.mkdir(parents=True)
    for path, value in originals.items():
        target = backup / path.relative_to(ROOT)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(value)
    try:
        # Compare all original bytes again after the backup, before the write.
        if any(path.read_bytes() != value for path, value in originals.items()):
            raise ValueError("Inputs changed while preparing patch")
        bundle.write_bytes(patched)
        after_files = maintenance.files(library, normalize=True)
        if [key for key in before_files if before_files[key] != after_files.get(key)] != [ASSET] or set(before_files) != set(after_files):
            raise ValueError("Unexpected library changes")
        lock["libraries"][DIRECTORY]["sha256"] = maintenance.digest(library)
        # Deliberately preserve pre-existing core-lock drift and all other entries.
        maintenance.write_json(manifest_path, manifest)
        maintenance.write_json(lock_path, lock)
        summary["patchedLibrarySha256"] = lock["libraries"][DIRECTORY]["sha256"]
        maintenance.write_json(backup / "patch-receipt.json", summary)
    except BaseException:
        for path, value in originals.items():
            path.write_bytes(value)
        raise
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
