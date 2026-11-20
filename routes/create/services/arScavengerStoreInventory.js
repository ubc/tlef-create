import { isDeepStrictEqual } from 'node:util';
import { admitArScavengerOwnedTemplate } from './ownedMediaPolicies/arScavengerOwnedTemplatePolicy.js';

const fail = () => { throw Object.assign(new Error('The fixed AR resource inventory changed.'), {
  code: 'H5P_MEDIA_INTEGRITY', status: 409
}); };
const ordered = assets => [...assets].sort((a, b) => a.path.localeCompare(b.path));

/** Authorize readAsset in the caller. Admission resolves native scalar files
 * and every allowed model sidecar from those same owned bytes, without edits. */
export async function admitArScavengerStoreInventory({ document, libraries, readAsset }) {
  const admitted = await admitArScavengerOwnedTemplate({ document, libraries, readAsset });
  const typedAssets = admitted.assets.map(({ path, kind, mime, bytes, sha256 }) => ({ path, kind, mime, bytes, sha256 }));
  const storeAssets = typedAssets.map(({ path, mime, bytes, sha256 }) => ({ path, mime, bytes, sha256, storageFile: `${sha256}.bin` }));
  return { ...admitted, typedAssets, storeAssets };
}

/** Model URIs supply additional required paths which the H5P semantic walk
 * cannot see. Match the entire freshly admitted closure, including MIME/SHA. */
export function assertArScavengerStoreManifest(admitted, storedAssets) {
  if (!Array.isArray(storedAssets) || storedAssets.some(asset => !asset || typeof asset.path !== 'string'
    || Object.keys(asset).some(key => !['path', 'mime', 'bytes', 'sha256', 'storageFile'].includes(key)))
    || new Set(storedAssets.map(asset => asset.path)).size !== storedAssets.length
    || !isDeepStrictEqual(ordered(admitted.storeAssets), ordered(storedAssets))) fail();
}
