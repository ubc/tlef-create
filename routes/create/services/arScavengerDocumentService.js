import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import LibraryNameModule from '@lumieducation/h5p-server/build/src/LibraryName.js';
import { AR_SCAVENGER_LIBRARY, extractArScavengerSlots } from './arScavengerActivityContracts.js';
import { validateArScavengerSource } from './ownedMediaPolicies/arScavengerOwnedTemplatePolicy.js';
import { admitArScavengerStoreInventory } from './arScavengerStoreInventory.js';
import { getStudioCatalog } from './h5pStudioCatalog.js';
import { safeArContentPath } from './arScavengerAssetClosure.js';

export const AR_NATIVE_ASSET_VERSION = 'owned-ar-complete-assets-v1';
const LibraryName = LibraryNameModule.default || LibraryNameModule;
export const arNativeJSON = value => JSON.parse(JSON.stringify(value));
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
export const arNativeDigest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
export function stableArNativeSlots(parameters) {
  return extractArScavengerSlots(parameters).map(slot => ({ ...slot, id: 'ar-reading-' + arNativeDigest(slot.path).slice(0, 32) }));
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const same = (a, b) => arNativeDigest(a) === arNativeDigest(b);
const fail = message => { throw Object.assign(new Error(message), { code: 'AR_NATIVE_DOCUMENT', status: 422 }); };
const sorted = assets => arNativeJSON(assets).sort((a, b) => a.path.localeCompare(b.path, 'en'));

export function buildArScavengerReferenceDocument({ parameters, metadata, typedAssets, libraries = getStudioCatalog().libraries }) {
  const source = { library: AR_SCAVENGER_LIBRARY, parameters: arNativeJSON(parameters), metadata: arNativeJSON(metadata) };
  validateArScavengerSource(source, libraries);
  if (!Array.isArray(typedAssets) || !typedAssets.length || typedAssets.length > 500
    || new Set(typedAssets.map(asset => asset.path)).size !== typedAssets.length) fail('Keep the complete typed owned AR asset inventory.');
  let total = 0;
  for (const asset of typedAssets) {
    if (!asset || Object.keys(asset).sort().join(',') !== 'bytes,kind,mime,path,sha256' || !safeArContentPath(asset.path)
      || typeof asset.kind !== 'string' || typeof asset.mime !== 'string' || !Number.isSafeInteger(asset.bytes) || asset.bytes < 1
      || asset.bytes > 10 * 1024 * 1024 || (total += asset.bytes) > 45 * 1024 * 1024 || !/^[a-f0-9]{64}$/u.test(asset.sha256)) fail('The typed AR manifest changed.');
  }
  const assets = sorted(typedAssets);
  return { ...source, packaging: { arScavenger: { version: AR_NATIVE_ASSET_VERSION, assets,
    parametersSHA256: arNativeDigest(source.parameters), metadataSHA256: arNativeDigest(source.metadata), assetsSHA256: arNativeDigest(assets) } } };
}
export function assertArScavengerReferenceDocument(document, { libraries = getStudioCatalog().libraries } = {}) {
  if (document?.library !== AR_SCAVENGER_LIBRARY || !document.packaging?.arScavenger
    || document.packaging.arAssets !== undefined || document.packaging.mediaAssets !== undefined) fail('Resolve the original complete AR asset checkpoint before saving.');
  const expected = buildArScavengerReferenceDocument({ parameters: document.parameters, metadata: document.metadata,
    typedAssets: document.packaging.arScavenger.assets, libraries });
  if (!same(document, expected)) fail('The AR document changed after its complete asset checkpoint.');
  return expected;
}
export async function materializeArScavengerDocument(document, { readAsset, libraries = getStudioCatalog().libraries } = {}) {
  const expected = assertArScavengerReferenceDocument(document, { libraries });
  const admitted = await admitArScavengerStoreInventory({ document: expected, libraries, readAsset });
  if (!same(sorted(admitted.typedAssets), expected.packaging.arScavenger.assets)) fail('An original AR marker, model or resource file changed.');
  return { ...expected, packaging: { ...expected.packaging, arAssets: expected.packaging.arScavenger.assets.map(asset => ({ ...asset,
    bytes: Buffer.from(admitted.files.get(asset.path)) })) } };
}
export async function verifyArScavengerNativeDocument(document, { libraries = getStudioCatalog().libraries } = {}) {
  const assets = document?.packaging?.arAssets;
  if (!Array.isArray(assets) || !assets.length || assets.length > 500 || new Set(assets.map(asset => asset.path)).size !== assets.length) fail('The permanent AR file manifest is incomplete.');
  const reference = arNativeJSON({ ...document, packaging: { arScavenger: document.packaging.arScavenger } });
  assertArScavengerReferenceDocument(reference, { libraries });
  if (Object.keys(document.packaging).sort().join(',') !== 'arAssets,arScavenger') fail('Use only the complete typed AR save lane.');
  for (const asset of assets) {
    const wanted = reference.packaging.arScavenger.assets.find(item => item.path === asset.path);
    if (!wanted || Object.keys(asset).sort().join(',') !== 'bytes,kind,mime,path,sha256' || !Buffer.isBuffer(asset.bytes)
      || !asset.bytes.length || wanted.bytes !== asset.bytes.length || hash(asset.bytes) !== wanted.sha256
      || asset.kind !== wanted.kind || asset.mime !== wanted.mime || asset.sha256 !== wanted.sha256) fail('An AR file no longer matches its immutable typed manifest.');
  }
  if (assets.length !== reference.packaging.arScavenger.assets.length) fail('The AR typed closure is incomplete.');
  const files = new Map(assets.map(asset => [asset.path, asset.bytes]));
  await materializeArScavengerDocument(reference, { libraries, readAsset: async filename => files.get(filename) });
  return reference;
}
export async function readArNativeFile(editor, contentId, filename, user, limit = 10 * 1024 * 1024) {
  if (!safeArContentPath(filename)) fail('Use a local original AR asset path.');
  const stream = await editor.contentManager.getContentFileStream(contentId, filename, user), chunks = []; let size = 0;
  try { for await (const chunk of stream) { if (!(chunk instanceof Uint8Array) || (size += chunk.length) > limit) fail('The AR file exceeds its owned asset budget.'); chunks.push(Buffer.from(chunk)); } }
  finally { stream.destroy?.(); }
  return Buffer.concat(chunks, size);
}
async function sdkMetadata(editor, document) {
  if (typeof editor.generateContentMetadata !== 'function' || typeof editor.findLibrariesInParameters !== 'function') fail('The native metadata validation API is unavailable.');
  return arNativeJSON(await editor.generateContentMetadata(arNativeJSON(document.metadata),
    LibraryName.fromUberName(document.library, { useWhitespace: true }), editor.findLibrariesInParameters(document.parameters)));
}
export async function assertPersistedArScavengerDocument(editor, contentId, document, user, { libraries = getStudioCatalog().libraries } = {}) {
  const reference = document?.packaging?.arAssets ? await verifyArScavengerNativeDocument(document, { libraries })
    : assertArScavengerReferenceDocument(document, { libraries });
  const before = await editor.getContent(contentId, user), metadata = await sdkMetadata(editor, reference);
  if (before?.library !== reference.library || !same(before.params?.params, reference.parameters) || !same(before.params?.metadata, metadata)) fail('The saved AR native parameters, metadata or library changed.');
  const admitted = await admitArScavengerStoreInventory({ document: reference, libraries,
    readAsset: filename => readArNativeFile(editor, contentId, filename, user) });
  if (!same(sorted(admitted.typedAssets), reference.packaging.arScavenger.assets)) fail('The saved AR resource bytes changed.');
  const filenames = await editor.contentManager.listContentFiles(contentId, user);
  if (!Array.isArray(filenames) || !same([...filenames].sort(), reference.packaging.arScavenger.assets.map(asset => asset.path).sort())) fail('The saved AR resource inventory changed.');
  const after = await editor.getContent(contentId, user);
  if (after?.library !== reference.library || !same(after.params, before.params)) fail('The AR activity changed during resource validation.');
  return reference;
}

/** Preserve every original path, including glTF-relative sidecars. No tmp path
 * rewrite, URI rewrite, hardware, remote fetch or SDK whitelist change occurs. */
export async function saveArScavengerNativeDocument(editor, document, user, { assertActive = async () => {}, signal,
  libraries = getStudioCatalog().libraries } = {}) {
  if (!editor || ['saveOrUpdateContentReturnMetaData', 'getContent', 'deleteContent', 'generateContentMetadata', 'findLibrariesInParameters']
    .some(method => typeof editor[method] !== 'function') || !editor.contentManager
    || ['addContentFile', 'getContentFileStream', 'listContentFiles'].some(method => typeof editor.contentManager[method] !== 'function')) {
    fail('The complete owned AR save and cleanup API is unavailable.');
  }
  const reference = await verifyArScavengerNativeDocument(document, { libraries });
  const fresh = async () => { signal?.throwIfAborted(); await assertActive(); signal?.throwIfAborted(); };
  let result;
  try {
    await fresh();
    result = await editor.saveOrUpdateContentReturnMetaData(undefined, arNativeJSON(reference.parameters), arNativeJSON(reference.metadata), reference.library, user);
    await fresh();
    const initial = await editor.getContent(result.id, user);
    if (initial?.library !== reference.library || !same(initial.params?.params, reference.parameters)
      || !same(initial.params?.metadata, await sdkMetadata(editor, reference))) fail('The initial SDK Save changed the original AR paths, parameters or metadata.');
    for (const asset of document.packaging.arAssets) { await fresh(); await editor.contentManager.addContentFile(result.id, asset.path, Readable.from([asset.bytes]), user); }
    await fresh();
    await editor.saveOrUpdateContentReturnMetaData(result.id, arNativeJSON(initial.params.params), arNativeJSON(initial.params.metadata), reference.library, user);
    await fresh(); await assertPersistedArScavengerDocument(editor, result.id, document, user, { libraries }); await fresh();
    return result;
  } catch (error) {
    if (result?.id) { try { await editor.deleteContent(result.id, user); } catch { error.cleanupFailed = true; } }
    throw error;
  }
}
