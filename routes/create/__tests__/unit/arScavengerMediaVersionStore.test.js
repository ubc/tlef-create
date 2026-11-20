import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PassThrough } from 'node:stream';
import { finished } from 'node:stream/promises';
import AdmZip from 'adm-zip';
import { afterEach, expect, jest, test } from '@jest/globals';
import { createMediaVersionStore, mediaVersionSummary } from '../../services/h5pMediaVersionService.js';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import { deriveArScavengerScoringPolicy } from '../../services/arScavengerScoringPolicy.js';
import { assertArScavengerStoreManifest } from '../../services/arScavengerStoreInventory.js';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';

const owner = '111111111111111111111111', other = '222222222222222222222222', quizId = '333333333333333333333333';
const roots = [], clone = value => JSON.parse(JSON.stringify(value));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
// Re-seal a synthetic stored record to exercise closure validation beyond the
// ordinary immutable-record digest check. No real persistence is mutated.
function reseal(record) {
  const fields = ['kind', 'operation', 'operationHash', 'sourceContentId', 'sourceTitle', 'library', 'title', 'parameters', 'metadata', 'cards', 'assets'];
  const value = { owner: String(record.owner), quiz: String(record.quiz) };
  for (const key of fields) value[key] = record[key];
  if (record.templateVersionId) value.templateVersionId = String(record.templateVersionId);
  if (record.slots !== undefined) value.slots = record.slots;
  record.digest = hash(JSON.stringify(canonical(value)));
}
function addRelativeModelImage(f) {
  f.source.parameters.markers[3].model.file = { path: 'models/scene.gltf', mime: 'model/gltf+json' };
  f.files.delete('models/triangle.glb');
  f.files.set('models/scene.gltf', Buffer.from(JSON.stringify({ asset: { version: '2.0' },
    buffers: [{ uri: 'data:application/octet-stream;base64,AQIDBA==', byteLength: 4 }],
    images: [{ uri: 'textures/teacher.png' }] })));
  f.files.set('models/textures/teacher.png', Buffer.from(f.files.get('images/marker-0.png')));
}
async function setup({ relativeImage = false } = {}) {
  const storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ar-owned-store-unit-')); roots.push(storageRoot);
  const f = arScavengerOwnedFixture(); if (relativeImage) addRelativeModelImage(f);
  const records = [], Version = {
    init: jest.fn(),
    findOne: jest.fn(async query => clone(records.find(record => Object.entries(query).every(([key, value]) => String(record[key]) === String(value))) || null)),
    create: jest.fn(async record => {
      if (records.some(item => item.owner === record.owner && item.quiz === record.quiz && item.operation === record.operation)) throw Object.assign(new Error('duplicate fixture'), { code: 11000 });
      // Use the actual Mongoose schema serialization, without a connection.
      const saved = clone(new H5PMediaVersion(record).toObject()); saved.createdAt = '2026-10-16T00:00:00Z';
      records.push(saved); return clone(saved);
    })
  };
  const readContent = jest.fn(async (id, actor) => {
    if (id !== 'owned-ar-content' || actor !== owner) throw new Error('Not the owned synthetic content'); return clone(f.source);
  });
  const readAsset = jest.fn(async (id, filename, actor) => {
    if (id !== 'owned-ar-content' || actor !== owner || !f.files.has(filename)) throw new Error('Missing owned fixture resource');
    return Buffer.from(f.files.get(filename));
  });
  const store = createMediaVersionStore({ Version, storageRoot, readContent, readAsset,
    ownedQuiz: async (actor, id) => [owner, other].includes(actor) && id === quizId });
  const pin = (requestId = 'ar-pin-1') => store.pinMediaTemplate({ owner, quizId, contentId: 'owned-ar-content', requestId, type: 'ar-scavenger' });
  const create = (template, overrides = {}) => store.createMediaActivityVersion({ owner, quizId, templateVersionId: template.id,
    requestId: 'ar-activity-1', title: 'CREATE revised reading label',
    patches: template.slots.map(slot => ({ slotId: slot.id, text: 'Review the source-supported safety relationships. 中文\nComplete reading.' })), ...overrides });
  return { ...f, records, Version, store, readContent, readAsset, pin, create, storageRoot };
}
afterEach(async () => { await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))); });

test.each([false, true])('pins the exact full typed AR closure with relative-image model=%s', async relativeImage => {
  const f = await setup({ relativeImage }), before = clone(f.source), version = await f.pin();
  expect(version.parameters).toEqual(before.parameters); expect(version.metadata).toEqual(before.metadata);
  expect(version.assets).toHaveLength(relativeImage ? 10 : 9); expect(version.files.size).toBe(version.assets.length);
  expect(version.scoringPolicy).toEqual(deriveArScavengerScoringPolicy(before));
  expect(new Set(version.typedAssets.map(asset => asset.kind))).toEqual(new Set(['image', 'marker-pattern', 'model']));
  for (const asset of version.typedAssets) expect(hash(version.files.get(asset.path))).toBe(asset.sha256);
  expect(f.readAsset.mock.calls.every(([id, , actor]) => id === 'owned-ar-content' && actor === owner)).toBe(true);
  expect(f.source).toEqual(before);
});

test('safe summaries include every full reading and counts without asset paths or grading claims', async () => {
  const f = await setup({ relativeImage: true }), version = await f.pin(), summary = mediaVersionSummary(version);
  expect(summary).toMatchObject({ markerCount: 4, modelCount: 1, imageCount: 5, patternCount: 4, slotCount: 3 });
  expect(summary.textSlots).toEqual(version.slots.map(({ id, kind, label, text }) => ({ id, kind, label, text })));
  expect(summary.textSlots[1].text).toContain('Teacher reading & 中文.');
  expect(JSON.stringify(summary)).not.toMatch(/\.txt|\.gltf|\.bin|models\/|storageFile|sha256|scoringMode/u);
});

test('activity patches preserve native keys, identities, geometry, metadata and every resource byte', async () => {
  const f = await setup({ relativeImage: true }), template = await f.pin(), result = await f.create(template);
  expect(result.metadata).toEqual(template.metadata); expect(result.title).toBe('CREATE revised reading label');
  expect(result.parameters.markers.slice(1)).toEqual(template.parameters.markers.slice(1));
  expect(result.parameters.markers[0].interaction.interaction.metadata).toEqual(template.parameters.markers[0].interaction.interaction.metadata);
  expect(result.parameters.markers[0].markerPattern).toEqual(template.parameters.markers[0].markerPattern);
  expect(result.parameters.behaviour).toEqual(template.parameters.behaviour); expect(result.scoringPolicy).toEqual(template.scoringPolicy);
  expect(result.assets).toEqual(template.assets); expect(result.files).toEqual(template.files);
  expect(result.slots.map(slot => slot.id)).toEqual(template.slots.map(slot => slot.id));
  expect(mediaVersionSummary(result).textSlots.every(slot => slot.text.endsWith('Complete reading.'))).toBe(true);
  await expect(f.create(template, { requestId: 'bad-patch', patches: [{ slotId: template.slots[0].id, text: 'Reading', markerPattern: {} }] })).rejects.toBeDefined();
  expect(f.records).toHaveLength(2);
});

test('pin and activity replay use immutable full closure after original content disappears', async () => {
  const f = await setup({ relativeImage: true }), template = await f.pin(), result = await f.create(template);
  f.files.clear(); f.readContent.mockRejectedValue(new Error('Original deleted'));
  expect((await f.pin()).id).toBe(template.id); expect((await f.create(template)).id).toBe(result.id);
  expect(f.readContent).toHaveBeenCalledTimes(1); expect(f.Version.create).toHaveBeenCalledTimes(2);
  await expect(f.create(template, { title: 'Different same request' })).rejects.toMatchObject({ code: 'H5P_MEDIA_OPERATION_CONFLICT' });
});

test('owner and quiz admission rejects before source or asset access', async () => {
  const f = await setup(), template = await f.pin(); f.readAsset.mockClear(); f.readContent.mockClear();
  await expect(f.store.resolveMediaTemplate(template.id, { owner: other, quizId })).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND' });
  await expect(f.store.pinMediaTemplate({ owner, quizId: '9'.repeat(24), type: 'ar-scavenger', contentId: 'owned-ar-content', requestId: 'foreign' })).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND' });
  expect(f.readAsset).not.toHaveBeenCalled(); expect(f.readContent).not.toHaveBeenCalled();
});

test.each(['model', 'pattern', 'sidecar'])('one-file preview fails if an unrelated %s resource changed', async kind => {
  const f = await setup({ relativeImage: true }), template = await f.pin();
  const target = template.assets.find(asset => kind === 'model' ? asset.path.endsWith('.gltf')
    : kind === 'pattern' ? asset.path.endsWith('.txt') : asset.path.includes('textures/'));
  const filename = path.join(f.storageRoot, template.id, target.storageFile);
  // A same-size mutation avoids relying only on the size check.
  const bytes = await fs.readFile(filename); bytes[0] ^= 1; await fs.writeFile(filename, bytes);
  await expect(f.store.readMediaAsset({ versionId: template.id, owner, quizId, digest: template.digest,
    filename: 'images/marker-0.png' })).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY' });
});

test.each(['missing', 'extra', 'mime', 'invalid pattern'])('re-admission rejects re-sealed %s manifest corruption', async kind => {
  const f = await setup({ relativeImage: true }), template = await f.pin(), record = f.records[0];
  if (kind === 'missing') record.assets = record.assets.filter(asset => !asset.path.includes('textures/'));
  if (kind === 'extra') record.assets.push({ ...record.assets[0], path: 'images/unreferenced.png' });
  if (kind === 'mime') record.assets.find(asset => asset.path.endsWith('.gltf')).mime = 'image/png';
  if (kind === 'invalid pattern') {
    const asset = record.assets.find(asset => asset.path.endsWith('.txt')), bytes = Buffer.from('999 '.repeat(3072));
    asset.sha256 = hash(bytes); asset.storageFile = `${asset.sha256}.bin`; asset.bytes = bytes.length;
    await fs.writeFile(path.join(f.storageRoot, template.id, asset.storageFile), bytes);
  }
  reseal(record);
  await expect(f.store.resolveMediaActivityVersion(template.id, { owner, quizId })).rejects.toBeDefined();
});

test('private-file symlinks cannot substitute an otherwise exact marker pattern', async () => {
  const f = await setup(), template = await f.pin(), asset = template.assets.find(item => item.path.endsWith('.txt'));
  const filename = path.join(f.storageRoot, template.id, asset.storageFile), outside = path.join(f.storageRoot, 'same-owned-bytes');
  await fs.writeFile(outside, template.files.get(asset.path)); await fs.unlink(filename); await fs.symlink(outside, filename);
  await expect(f.store.resolveMediaActivityVersion(template.id, { owner, quizId })).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY' });
});

test('external model buffers fail before their asset read and never allocate private versions', async () => {
  const f = await setup({ relativeImage: true });
  f.files.set('models/scene.gltf', Buffer.from(JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'external.bin', byteLength: 4 }] })));
  await expect(f.pin()).rejects.toThrow(/External model buffer/u);
  expect(f.readAsset.mock.calls.some(([, name]) => name.endsWith('external.bin'))).toBe(false);
  expect(f.records).toHaveLength(0); expect(await fs.readdir(f.storageRoot)).toEqual([]);
});

test('concurrent identical pins retain one verified winner and remove the losing private copy', async () => {
  const f = await setup({ relativeImage: true }), [first, second] = await Promise.all([f.pin(), f.pin()]);
  expect(first.id).toBe(second.id); expect(f.records).toHaveLength(1);
  expect(await fs.readdir(f.storageRoot)).toEqual([first.id]);
});

test('typed manifest comparison checks MIME, byte length, SHA and all resource paths', () => {
  const asset = { path: 'patterns/a.txt', mime: 'text/plain', bytes: 2, sha256: 'a'.repeat(64), storageFile: `${'a'.repeat(64)}.bin` };
  const admitted = { storeAssets: [asset] };
  expect(() => assertArScavengerStoreManifest(admitted, [clone(asset)])).not.toThrow();
  for (const changed of [{ ...asset, mime: 'image/png' }, { ...asset, bytes: 3 }, { ...asset, path: 'patterns/b.txt' },
    { ...asset, sha256: 'b'.repeat(64) }, { ...asset, kind: 'marker-pattern' }]) {
    expect(() => assertArScavengerStoreManifest(admitted, [changed])).toThrow();
  }
});

test('actual SDK roundtrip retains generated store reading, relative glTF images and all bytes', async () => {
  const f = await setup({ relativeImage: true }), template = await f.pin(), version = await f.create(template);
  const require = createRequire(import.meta.url), H5P = require('@lumieducation/h5p-server');
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ar-store-sdk-unit-')); roots.push(temp);
  const actor = { id: owner, name: 'Synthetic teacher', type: 'local' };
  const storage = new H5P.fsImplementations.FileContentStorage(path.join(temp, 'content'));
  const config = new H5P.H5PConfig(); config.sendUsageStatistics = false;
  const editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config,
    new H5P.fsImplementations.FileLibraryStorage(fileURLToPath(new URL('../../h5p-libs/', import.meta.url))), storage,
    new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(temp, 'temp')), undefined, undefined,
    { permissionSystem: { checkForContent: async () => true, checkForTemporaryFile: async () => true, checkForGeneralAction: async () => false } });
  const metadata = { ...clone(version.metadata), mainLibrary: 'H5P.ARScavenger', language: 'en', embedTypes: ['iframe'],
    preloadedDependencies: [{ machineName: 'H5P.ARScavenger', majorVersion: 1, minorVersion: 4 },
      { machineName: 'H5P.AdvancedText', majorVersion: 1, minorVersion: 1 }, { machineName: 'H5P.SingleChoiceSet', majorVersion: 1, minorVersion: 11 }] };
  const zip = new AdmZip(); zip.addFile('h5p.json', Buffer.from(JSON.stringify(metadata)));
  zip.addFile('content/content.json', Buffer.from(JSON.stringify(version.parameters)));
  for (const [name, bytes] of version.files) zip.addFile('content/' + name, bytes);
  const source = path.join(temp, 'store-generated.h5p'); await fs.writeFile(source, zip.toBuffer());
  const imported = await editor.packageImporter.addPackageLibrariesAndContent(source, actor);
  const saved = await editor.saveOrUpdateContentReturnMetaData(imported.id, clone(version.parameters), metadata, version.library, actor);
  const reopened = await editor.getContent(saved.id, actor); expect(reopened.params.params).toEqual(version.parameters);
  for (const [key, value] of Object.entries(version.metadata)) expect(reopened.params.metadata[key]).toEqual(value);
  const chunks = [], stream = new PassThrough(); stream.on('data', bytes => chunks.push(bytes));
  const done = finished(stream); await editor.exportContent(saved.id, stream, actor); await done;
  const exported = Buffer.concat(chunks), final = new AdmZip(exported);
  expect(JSON.parse(final.readAsText('content/content.json'))).toEqual(version.parameters);
  for (const [name, bytes] of version.files) expect(final.readFile('content/' + name)).toEqual(bytes);
  const file = path.join(temp, 'exported.h5p'); await fs.writeFile(file, exported);
  const again = await editor.packageImporter.addPackageLibrariesAndContent(file, actor);
  expect(await storage.getParameters(again.id, actor)).toEqual(version.parameters);
  for (const [name, bytes] of version.files) {
    const input = await storage.getFileStream(again.id, name, actor), parts = [];
    for await (const part of input) parts.push(part);
    expect(Buffer.concat(parts)).toEqual(bytes);
  }
}, 30000);
