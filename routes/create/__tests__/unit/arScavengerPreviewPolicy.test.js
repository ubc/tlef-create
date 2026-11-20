import { expect, jest, test } from '@jest/globals';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { admitArScavengerStoreInventory } from '../../services/arScavengerStoreInventory.js';
import { certifyArScavengerPreviewDocument, prepareArScavengerPreviewDocument,
  arScavengerPreviewSandbox, arScavengerPreviewPermissionsPolicy } from '../../services/arScavengerPreviewPolicy.js';
import { createOwnedArScavengerPreviewResolver } from '../../services/arScavengerOwnedPreviewService.js';
import { buildArScavengerReferenceDocument, materializeArScavengerDocument } from '../../services/arScavengerDocumentService.js';

const owner = '1'.repeat(24), contentId = 'owned-ar';
const clone = value => JSON.parse(JSON.stringify(value)), libraries = getStudioCatalog().libraries;
async function fixture({ recorder = false, relativeImage = false } = {}) {
  const f = arScavengerOwnedFixture();
  if (recorder) f.source.parameters.markers[1].interaction.interaction = {
    ...f.source.parameters.markers[1].interaction.interaction, library: 'H5P.AudioRecorder 1.0', params: { title: 'Record a short source-based reflection.' }
  };
  if (relativeImage) {
    f.source.parameters.markers[3].model.file = { path: 'models/scene.gltf', mime: 'model/gltf+json' };
    f.files.delete('models/triangle.glb');
    f.files.set('models/scene.gltf', Buffer.from(JSON.stringify({ asset: { version: '2.0' },
      buffers: [{ uri: 'data:application/octet-stream;base64,AQIDBA==', byteLength: 4 }], images: [{ uri: 'textures/teacher.png' }] })));
    f.files.set('models/textures/teacher.png', Buffer.from(f.files.get('images/marker-0.png')));
  }
  const admitted = await admitArScavengerStoreInventory({ document: f.source, libraries, readAsset: filename => f.files.get(filename) });
  const document = { library: f.source.library, parameters: clone(f.source.parameters), metadata: clone(f.source.metadata),
    packaging: { arScavenger: { version: 'synthetic-preview-ref', assets: admitted.typedAssets },
      arSourceMetadata: clone(f.source.metadata), arAssets: admitted.typedAssets.map(asset => ({ ...asset, bytes: Buffer.from(f.files.get(asset.path)) })) } };
  const certify = () => certifyArScavengerPreviewDocument(document, { sourceDocument: f.source, files: f.files, libraries });
  return { ...f, document, admitted, certify };
}

test('only a fully certified actual-byte AR root gains camera, with source-derived grading', async () => {
  const f = await fixture({ relativeImage: true });
  expect(() => prepareArScavengerPreviewDocument(f.document)).toThrow();
  expect(await f.certify()).toBe(f.document);
  expect(prepareArScavengerPreviewDocument(f.document)).toEqual({ document: f.document, camera: true, recording: false, popups: false, linkURLs: [], scoringPolicy: f.admitted.scoringPolicy });
  expect(arScavengerPreviewSandbox(false)).toBe('allow-scripts allow-same-origin');
  expect(arScavengerPreviewSandbox(true)).toBe('allow-scripts allow-same-origin allow-downloads');
  expect(arScavengerPreviewSandbox('true')).toBe('allow-scripts allow-same-origin');
  expect(arScavengerPreviewPermissionsPolicy(false)).toBe('camera=(self), microphone=()');
});

test('copying JSON or a client flag cannot transfer the server-only WeakMap seal', async () => {
  const f = await fixture(); await f.certify();
  expect(() => prepareArScavengerPreviewDocument({ ...f.document, camera: true })).toThrow();
  const other = { library: 'H5P.AdvancedText 1.1', parameters: { text: '<p>Read.</p>', camera: true } };
  expect(prepareArScavengerPreviewDocument(other)).toEqual({ document: other, camera: false, recording: false, popups: false, linkURLs: [], scoringPolicy: null });
});

test.each(['parameters', 'metadata', 'buffer', 'declared SHA', 'manifest', 'source metadata', 'library'])('post-certification %s mutation revokes the seal', async kind => {
  const f = await fixture(); await f.certify();
  if (kind === 'parameters') f.document.parameters.markers[1].interaction.interaction.params.choices[0].answers.reverse();
  if (kind === 'metadata') f.document.metadata.authors[0].name = 'Different teacher';
  if (kind === 'buffer') f.document.packaging.arAssets[0].bytes[0] ^= 1;
  if (kind === 'declared SHA') f.document.packaging.arAssets[0].sha256 = 'f'.repeat(64);
  if (kind === 'manifest') f.document.packaging.arScavenger.assets.pop();
  if (kind === 'source metadata') f.document.packaging.arSourceMetadata.license = 'U';
  if (kind === 'library') f.document.library = 'H5P.Column 1.18';
  expect(() => prepareArScavengerPreviewDocument(f.document)).toThrow();
});

test.each(['missing model', 'missing pattern', 'changed bytes', 'missing packaged sidecar', 'extra asset', 'wrong params', 'wrong metadata'])('certification refuses %s', async kind => {
  const f = await fixture({ relativeImage: true });
  if (kind === 'missing model') f.files.delete('models/scene.gltf');
  if (kind === 'missing pattern') f.files.delete('patterns/placeholder-0.txt');
  if (kind === 'changed bytes') f.document.packaging.arAssets[0].bytes[0] ^= 1;
  if (kind === 'missing packaged sidecar') f.document.packaging.arAssets = f.document.packaging.arAssets.filter(asset => !asset.path.includes('textures/'));
  if (kind === 'extra asset') f.document.packaging.arAssets.push({ ...f.document.packaging.arAssets[0], path: 'images/extra.png' });
  if (kind === 'wrong params') f.document.parameters.behaviour.enableRetry = false;
  if (kind === 'wrong metadata') f.document.metadata.title = 'Different teacher title';
  await expect(f.certify()).rejects.toMatchObject({ code: 'AR_PREVIEW_UNSAFE', status: 422 });
  expect(() => prepareArScavengerPreviewDocument(f.document)).toThrow();
});

test('final package structural metadata can be added while explicit locale/embed/teacher fields remain fixed', async () => {
  const f = await fixture(); f.source.metadata.language = 'fr'; f.source.metadata.embedTypes = ['iframe'];
  f.document.packaging.arSourceMetadata = clone(f.source.metadata);
  f.document.metadata = { ...clone(f.source.metadata), mainLibrary: 'H5P.ARScavenger',
    preloadedDependencies: [{ machineName: 'H5P.ARScavenger', majorVersion: 1, minorVersion: 4 }] };
  await f.certify(); expect(prepareArScavengerPreviewDocument(f.document).camera).toBe(true);
  for (const [key, value] of [['language', 'en'], ['embedTypes', ['div']], ['license', 'U']]) {
    const bad = { ...f.document, metadata: { ...f.document.metadata, [key]: value } };
    await expect(certifyArScavengerPreviewDocument(bad, { sourceDocument: f.source, files: f.files, libraries })).rejects.toMatchObject({ code: 'AR_PREVIEW_UNSAFE' });
  }
});

test('exact native metadata needs no alternate source metadata packaging', async () => {
  const f = await fixture(); delete f.document.packaging.arSourceMetadata;
  await f.certify(); expect(prepareArScavengerPreviewDocument(f.document).camera).toBe(true);
});

test('genuine materialized sorted manifest certifies the final normal package metadata without losing typed checks', async () => {
  const f = await fixture({ relativeImage: true });
  const source = await materializeArScavengerDocument(buildArScavengerReferenceDocument({
    parameters: f.source.parameters, metadata: f.source.metadata, typedAssets: f.admitted.typedAssets, libraries
  }), { libraries, readAsset: async filename => f.files.get(filename) });
  expect(source.packaging.arScavenger.assets.map(asset => asset.path)).not.toEqual(f.admitted.typedAssets.map(asset => asset.path));
  const document = { ...source, metadata: { ...clone(source.metadata), language: 'en', embedTypes: ['iframe'], mainLibrary: 'H5P.ARScavenger',
    preloadedDependencies: [{ machineName: 'H5P.ARScavenger', majorVersion: 1, minorVersion: 4 }] },
    packaging: { ...source.packaging, arSourceMetadata: clone(source.metadata) } };
  await certifyArScavengerPreviewDocument(document, { sourceDocument: source, files: f.files, libraries });
  expect(prepareArScavengerPreviewDocument(document).camera).toBe(true);
  document.packaging.arScavenger.assets[0].mime = 'application/octet-stream';
  expect(() => prepareArScavengerPreviewDocument(document)).toThrow();
});

test('non-identity asset mapping cannot silently rewrite model URI hierarchy', async () => {
  const f = await fixture({ relativeImage: true });
  await expect(certifyArScavengerPreviewDocument(f.document, { sourceDocument: f.source, files: f.files, libraries,
    mapping: new Map([['models/scene.gltf', '/different.gltf']]) })).rejects.toMatchObject({ code: 'AR_PREVIEW_UNSAFE' });
});

test('microphone requires an actual safe Audio Recorder child, never metadata names or a flag', async () => {
  const f = await fixture({ recorder: true }); await f.certify();
  expect(prepareArScavengerPreviewDocument(f.document).recording).toBe(true);
  expect(arScavengerPreviewPermissionsPolicy(true)).toBe('camera=(self), microphone=(self)');
  const other = await fixture(); other.source.metadata.authorComments = 'H5P.AudioRecorder 1.0';
  other.document.metadata = clone(other.source.metadata); other.document.packaging.arSourceMetadata = clone(other.source.metadata);
  other.document.packaging.recording = true;
  await other.certify(); expect(prepareArScavengerPreviewDocument(other.document).recording).toBe(false);
});

test.each(['title', 'label'])('encoded executable Recorder %s fails its stronger plain-text gate', async kind => {
  const f = await fixture({ recorder: true }), params = f.source.parameters.markers[1].interaction.interaction.params;
  if (kind === 'title') params.title = '&lt;img src=x onerror=alert(1)&gt;';
  else params.l10n = { retry: '&lt;img src=x onerror=alert(1)&gt;' };
  f.document.parameters = clone(f.source.parameters);
  await expect(f.certify()).rejects.toMatchObject({ code: 'AR_PREVIEW_UNSAFE' });
});

test('owned current SDK resolver verifies full bytes then returns only a sealed internal document', async () => {
  const f = await fixture({ relativeImage: true }), readAsset = jest.fn(async (_id, name, actor) => {
    expect(actor).toBe(owner); return f.files.get(name);
  });
  const findOwned = jest.fn(async () => ({ owner, lumiContentId: contentId })), readContent = jest.fn(async () => clone(f.source));
  const resolve = createOwnedArScavengerPreviewResolver({ findOwned, readContent, readAsset, libraries: () => libraries });
  const profile = await resolve({ owner, contentId });
  expect(profile).toMatchObject({ camera: true, recording: false });
  expect(readAsset).toHaveBeenCalledTimes(10); expect(findOwned).toHaveBeenCalledTimes(2); expect(readContent).toHaveBeenCalledTimes(2);
  expect(prepareArScavengerPreviewDocument(profile.document).camera).toBe(true);
});

test.each(['foreign owner', 'missing pattern', 'inflight params', 'inflight owner'])('owned preview refuses %s without a device profile', async kind => {
  const f = await fixture(); let ownerReads = 0, nativeReads = 0;
  const findOwned = jest.fn(async () => ({ owner: kind === 'foreign owner' || kind === 'inflight owner' && ownerReads++ > 0 ? '2'.repeat(24) : owner, lumiContentId: contentId }));
  const readContent = jest.fn(async () => { const source = clone(f.source); if (kind === 'inflight params' && nativeReads++ > 0) source.parameters.behaviour.enableRetry = false; return source; });
  const readAsset = jest.fn(async (_id, name) => kind === 'missing pattern' && name.endsWith('.txt') ? undefined : f.files.get(name));
  const resolve = createOwnedArScavengerPreviewResolver({ findOwned, readContent, readAsset, libraries: () => libraries });
  await expect(resolve({ owner, contentId })).rejects.toBeDefined();
  if (kind === 'foreign owner') { expect(readContent).not.toHaveBeenCalled(); expect(readAsset).not.toHaveBeenCalled(); }
});

test('ordinary owned types gain no camera or changed global microphone policy', async () => {
  const readAsset = jest.fn(), resolve = createOwnedArScavengerPreviewResolver({
    findOwned: async () => ({ owner, lumiContentId: contentId }), readContent: async () => ({ library: 'H5P.AudioRecorder 1.0' }), readAsset
  });
  expect(await resolve({ owner, contentId })).toEqual({ camera: false, recording: false, popups: false }); expect(readAsset).not.toHaveBeenCalled();
});
