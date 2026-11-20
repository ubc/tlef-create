import { decodeHTML } from 'entities';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { getStudioCatalog } from './h5pStudioCatalog.js';
import { AR_SCAVENGER_LIBRARY } from './arScavengerActivityContracts.js';
import { admitArScavengerStoreInventory } from './arScavengerStoreInventory.js';
import { assertAudioRecorderNativeParameters } from './h5pTypeAdapters/audioRecorderAdapter.js';

const seals = new WeakMap();
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const digest = value => hash(JSON.stringify(canonical(value)));
const fail = () => { throw Object.assign(new Error('AR camera preview requires the unchanged verified owned activity and complete resources.'), {
  code: 'AR_PREVIEW_UNSAFE', status: 422
}); };
const dependencyKeys = new Set(['preloadedDependencies', 'dynamicDependencies', 'editorDependencies']);
const structuralAdditions = new Set([...dependencyKeys, 'mainLibrary', 'embedTypes', 'language', 'defaultLanguage']);

function checkMetadata(source, target) {
  if (!source || !target) fail();
  for (const [key, value] of Object.entries(source)) {
    if (dependencyKeys.has(key)) continue;
    if (!Object.hasOwn(target, key) || !isDeepStrictEqual(clone(value), clone(target[key]))) fail();
  }
  for (const key of Object.keys(target)) if (!Object.hasOwn(source, key) && !structuralAdditions.has(key)) fail();
  if (Object.hasOwn(target, 'mainLibrary') && target.mainLibrary !== 'H5P.ARScavenger') fail();
  for (const key of ['language', 'defaultLanguage']) {
    if (!Object.hasOwn(source, key) && Object.hasOwn(target, key) && target[key] !== 'en') fail();
  }
  if (!Object.hasOwn(source, 'embedTypes') && Object.hasOwn(target, 'embedTypes')
    && !isDeepStrictEqual(clone(target.embedTypes), ['iframe'])) fail();
}
function recorders(parameters, libraries) {
  let recording = false;
  const walk = value => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== 'object') return;
    if (value.library === 'H5P.AudioRecorder 1.0' && value.params) {
      assertAudioRecorderNativeParameters(value.params, { libraries }); recording = true;
    }
    for (const [key, child] of Object.entries(value)) if (!['metadata', 'copyright'].includes(key)) walk(child);
  };
  walk(parameters); return recording;
}
function linkURLs(parameters) {
  const urls = new Set();
  const walk = value => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== 'object') return;
    if (value.library === 'H5P.Link 1.3') {
      const { protocol, url } = value.params.linkWidget;
      // H5P.Link inserts this already-validated URL into one HTML attribute.
      // Match the browser href after that single entity decode; never rewrite it.
      urls.add(new URL(decodeHTML(protocol === 'other' ? url : protocol + url)).href);
    }
    for (const [key, child] of Object.entries(value)) if (!['metadata', 'copyright'].includes(key)) walk(child);
  };
  walk(parameters); return [...urls].sort();
}
function packagedAssets(document) {
  const assets = document.packaging?.arAssets;
  if (!Array.isArray(assets) || !assets.length || new Set(assets.map(asset => asset?.path)).size !== assets.length) fail();
  return assets.map(asset => {
    if (!asset || !Buffer.isBuffer(asset.bytes) || !asset.bytes.length || asset.sha256 !== hash(asset.bytes)) fail();
    return { path: asset.path, kind: asset.kind, mime: asset.mime, bytes: asset.bytes.length, sha256: hash(asset.bytes) };
  });
}
const sorted = assets => [...assets].sort((a, b) => a.path.localeCompare(b.path));
function fingerprint(document) {
  return digest({ library: document.library, parameters: document.parameters, metadata: document.metadata,
    packaging: { arScavenger: document.packaging?.arScavenger, arSourceMetadata: document.packaging?.arSourceMetadata,
      arAssets: packagedAssets(document) } });
}

/** Only the root AR lane may opt in to camera/same-origin. File mappings are
 * identity-only, preserving original glTF relative-image resolution. */
export async function certifyArScavengerPreviewDocument(document, { sourceDocument, files,
  libraries = getStudioCatalog().libraries, mapping } = {}) {
  try {
    if (document?.library !== AR_SCAVENGER_LIBRARY || sourceDocument?.library !== AR_SCAVENGER_LIBRARY
      || !(files instanceof Map) || mapping !== undefined) fail();
    const input = { library: sourceDocument.library, parameters: sourceDocument.parameters, metadata: sourceDocument.metadata };
    const admitted = await admitArScavengerStoreInventory({ document: input, libraries, readAsset: filename => files.get(filename) });
    if (!isDeepStrictEqual(clone(document.parameters), clone(admitted.parameters))) fail();
    checkMetadata(admitted.metadata, document.metadata);
    if (!isDeepStrictEqual(sorted(packagedAssets(document)), sorted(admitted.typedAssets))) fail();
    if (!isDeepStrictEqual(sorted(clone(document.packaging?.arScavenger?.assets)), sorted(clone(admitted.typedAssets)))) fail();
    if (document.packaging?.arSourceMetadata !== undefined) {
      if (!isDeepStrictEqual(clone(document.packaging.arSourceMetadata), clone(admitted.metadata))) fail();
    } else if (!isDeepStrictEqual(clone(document.metadata), clone(admitted.metadata))) fail();
    // The final metadata must also satisfy native SDK validation. Structural
    // dependency additions never replace teacher locale/attribution values.
    await admitArScavengerStoreInventory({ document: { library: document.library,
      parameters: document.parameters, metadata: document.metadata }, libraries, readAsset: filename => files.get(filename) });
    const recording = recorders(admitted.parameters, libraries);
    const seal = { fingerprint: fingerprint(document), recording, linkURLs: linkURLs(admitted.parameters), scoringPolicy: clone(admitted.scoringPolicy) };
    seals.set(document, seal); return document;
  } catch { fail(); }
}

export function prepareArScavengerPreviewDocument(document) {
  const seal = document && typeof document === 'object' ? seals.get(document) : null;
  if (!seal && document?.library !== AR_SCAVENGER_LIBRARY) return { document, camera: false, recording: false, popups: false, linkURLs: [], scoringPolicy: null };
  try {
    if (!seal || document.library !== AR_SCAVENGER_LIBRARY || fingerprint(document) !== seal.fingerprint) fail();
    return { document, camera: true, recording: seal.recording, popups: seal.linkURLs.length > 0, linkURLs: [...seal.linkURLs], scoringPolicy: clone(seal.scoringPolicy) };
  } catch { fail(); }
}
export const arScavengerPreviewSandbox = (recording, popups = false) => `allow-scripts allow-same-origin${recording === true ? ' allow-downloads' : ''}${popups === true ? ' allow-popups allow-popups-to-escape-sandbox' : ''}`;
export const arScavengerPreviewPermissionsPolicy = recording => `camera=(self), microphone=${recording ? '(self)' : '()'}`;
