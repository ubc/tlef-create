import { createHmac } from 'node:crypto';
import { afterEach, expect, jest, test } from '@jest/globals';
import Quiz from '../../models/Quiz.js';
import Question from '../../models/Question.js';
import { createArScavengerPreviewToken, verifyArScavengerPreviewToken, createArScavengerPreviewURLs,
  createArScavengerPreviewAssetResolver } from '../../services/arScavengerPreviewAssets.js';
import { admitArScavengerStoreInventory } from '../../services/arScavengerStoreInventory.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';

const now = 1800000000000, userId = '1'.repeat(24), quizId = '2'.repeat(24), questionId = '3'.repeat(24), versionId = '4'.repeat(24);
const claims = () => ({ userId, quizId, questionId, versionId, versionDigest: 'a'.repeat(64) });
const secret = process.env.H5P_PREVIEW_SIGNING_SECRET;
afterEach(() => { jest.restoreAllMocks(); if (secret === undefined) delete process.env.H5P_PREVIEW_SIGNING_SECRET; else process.env.H5P_PREVIEW_SIGNING_SECRET = secret; });
const token = options => createArScavengerPreviewToken(claims(), { now, ...options });

test('one signed closure token binds the complete owner/quiz/question/version/digest tuple', () => {
  const value = token(); expect(verifyArScavengerPreviewToken(value, claims(), { now })).toEqual({ ...claims(), expiresAt: now + 300000 });
  for (const key of Object.keys(claims())) expect(verifyArScavengerPreviewToken(value, { [key]: key === 'versionDigest' ? 'b'.repeat(64) : '9'.repeat(24) }, { now })).toBeNull();
});
test.each(['bad signature', 'extra segment', 'expired', 'future horizon', 'purpose', 'wrong tuple shape'])('%s capability never verifies', mode => {
  process.env.H5P_PREVIEW_SIGNING_SECRET = 'synthetic-ar-closure-secret';
  let value = token(), time = now;
  if (mode === 'bad signature') value = value.slice(0, -1) + '!';
  if (mode === 'extra segment') value += '.extra';
  if (mode === 'expired') time += 300000;
  if (mode === 'future horizon') time -= 1;
  if (mode === 'purpose' || mode === 'wrong tuple shape') {
    const payload = Buffer.from(JSON.stringify(mode === 'wrong tuple shape' ? [1, ...Object.values(claims()), now + 300000, 'extra']
      : [1, ...Object.values(claims()), now + 300000])).toString('base64url');
    const signature = createHmac('sha256', process.env.H5P_PREVIEW_SIGNING_SECRET).update(`${mode === 'purpose' ? 'h5p-owned-iframe-text-v1' : 'h5p-owned-ar-closure-v1'}:${payload}`).digest('base64url');
    value = `${payload}.${signature}`;
  }
  expect(verifyArScavengerPreviewToken(value, {}, { now: time })).toBeNull();
});
test.each([{ ttlSeconds: 0 }, { ttlSeconds: 301 }, { ttlSeconds: 1.5 }, { now: 1.5 }, { now: NaN }])('invalid signing limits %j fail closed', options => {
  expect(() => token(options)).toThrow();
});
test('invalid tuple fields are rejected at creation rather than weakening expected checks', () => {
  for (const bad of [{ ...claims(), userId: 'owner' }, { ...claims(), versionId: '9'.repeat(25) }, { ...claims(), versionDigest: 'f'.repeat(63) }]) {
    expect(() => createArScavengerPreviewToken(bad, { now })).toThrow();
  }
});

test('actual embedded-buffer glTF ../textures image keeps the same directory capability and hierarchy', async () => {
  const f = arScavengerOwnedFixture(), modelPath = 'models/scenes/scene.gltf';
  f.source.parameters.markers[3].model.file = { path: modelPath, mime: 'model/gltf+json' }; f.files.delete('models/triangle.glb');
  f.files.set(modelPath, Buffer.from(JSON.stringify({ asset: { version: '2.0' },
    buffers: [{ uri: 'data:application/octet-stream;base64,AQIDBA==', byteLength: 4 }], images: [{ uri: '../textures/teacher.png' }] })));
  f.files.set('models/textures/teacher.png', Buffer.from(f.files.get('images/marker-0.png')));
  const admitted = await admitArScavengerStoreInventory({ document: f.source, libraries: getStudioCatalog().libraries, readAsset: filename => f.files.get(filename) });
  const document = { ...f.source, packaging: { arPreviewBinding: { questionId, versionId, versionDigest: claims().versionDigest },
    arAssets: admitted.typedAssets.map(asset => ({ ...asset, bytes: f.files.get(asset.path) })) } };
  const before = JSON.stringify(document.parameters), urls = createArScavengerPreviewURLs(document, { owner: userId, quizId, now });
  const modelURL = new URL(urls[modelPath], 'https://create.example.test'), modelJSON = JSON.parse(f.files.get(modelPath).toString('utf8'));
  const imageURL = new URL(modelJSON.images[0].uri, modelURL);
  expect(imageURL.href).toBe(new URL(urls['models/textures/teacher.png'], modelURL.origin).href);
  const prefix = `/api/create/h5p-preview/ar-assets/${versionId}/`;
  const modelToken = modelURL.pathname.slice(prefix.length).split('/')[0];
  expect(imageURL.pathname).toBe(`${prefix}${modelToken}/models/textures/teacher.png`);
  expect(modelURL.search).toBe(''); expect(imageURL.search).toBe('');
  expect(verifyArScavengerPreviewToken(modelToken, claims(), { now })).toMatchObject(claims());
  expect(Object.keys(urls).sort()).toEqual([...admitted.files.keys()].sort()); expect(JSON.stringify(document.parameters)).toBe(before);
});

test('resolver forwards only exact signed scope and closure-selected filename to the store', async () => {
  const authorize = jest.fn(async () => true), file = { bytes: Buffer.from('owned'), mime: 'text/plain' }, readAsset = jest.fn(async () => file);
  const resolve = createArScavengerPreviewAssetResolver({ authorize, readAsset });
  expect(await resolve(token(), { versionId, filename: 'patterns/teacher.txt' }, { now })).toBe(file);
  expect(authorize).toHaveBeenCalledWith({ ...claims(), expiresAt: now + 300000 });
  expect(readAsset).toHaveBeenCalledWith({ versionId, owner: userId, quizId, digest: claims().versionDigest, filename: 'patterns/teacher.txt' });
});
test.each(['../outside.png', '/absolute.png', 'images/../outside.png', 'images//file.png', 'https://outside.test/file', 'images/%2e%2e/file.png'])('unsafe filename %s never reaches authorization or storage', async filename => {
  const authorize = jest.fn(), readAsset = jest.fn(), resolve = createArScavengerPreviewAssetResolver({ authorize, readAsset });
  await expect(resolve(token(), { versionId, filename }, { now })).rejects.toMatchObject({ status: 403 });
  expect(authorize).not.toHaveBeenCalled(); expect(readAsset).not.toHaveBeenCalled();
});
test('a token for a changed version fails before any owner or file lookup', async () => {
  const authorize = jest.fn(), readAsset = jest.fn(), resolve = createArScavengerPreviewAssetResolver({ authorize, readAsset });
  await expect(resolve(token(), { versionId: '9'.repeat(24), filename: 'images/marker.png' }, { now })).rejects.toMatchObject({ status: 403 });
  expect(authorize).not.toHaveBeenCalled(); expect(readAsset).not.toHaveBeenCalled();
});
test('unowned or unpublished scope never calls asset storage, and storage rejects an outside-closure filename', async () => {
  const authorize = jest.fn(async () => false), readAsset = jest.fn(async () => { throw Object.assign(new Error('Not in immutable closure'), { status: 404 }); });
  const resolve = createArScavengerPreviewAssetResolver({ authorize, readAsset });
  await expect(resolve(token(), { versionId, filename: 'images/extra.png' }, { now })).rejects.toMatchObject({ status: 404 });
  expect(readAsset).not.toHaveBeenCalled(); authorize.mockResolvedValue(true);
  await expect(resolve(token(), { versionId, filename: 'images/extra.png' }, { now })).rejects.toMatchObject({ status: 404 });
});
test.each(['authorization', 'asset read'])('expiry during awaited %s refuses returned bytes', async phase => {
  let time = now; jest.spyOn(Date, 'now').mockImplementation(() => time);
  const value = token({ ttlSeconds: 1 }), readAsset = jest.fn(async () => { if (phase === 'asset read') time += 1001; return { bytes: Buffer.from('owned'), mime: 'text/plain' }; });
  const resolve = createArScavengerPreviewAssetResolver({ authorize: async () => { if (phase === 'authorization') time += 1001; return true; }, readAsset });
  await expect(resolve(value, { versionId, filename: 'patterns/teacher.txt' })).rejects.toMatchObject({ status: 403 });
});

test('default authorization binds current Question type/version and current owned Quiz membership', async () => {
  const question = jest.spyOn(Question, 'exists').mockResolvedValue(true), member = jest.spyOn(Quiz, 'exists').mockResolvedValue(true);
  const snapshot = jest.spyOn(Quiz, 'findOne'), readAsset = jest.fn(async () => ({ bytes: Buffer.from('owned'), mime: 'text/plain' }));
  const resolve = createArScavengerPreviewAssetResolver({ readAsset }); await resolve(token(), { versionId, filename: 'patterns/a.txt' }, { now });
  expect(question).toHaveBeenCalledWith({ _id: questionId, quiz: quizId, createdBy: userId, type: 'ar-scavenger', 'content.nativeActivityVersionId': versionId });
  expect(member).toHaveBeenCalledWith({ _id: quizId, createdBy: userId, questions: questionId }); expect(snapshot).not.toHaveBeenCalled();
});
test('owned immutable snapshot retains old AR version after the current Question changes, exact type/id/version required', async () => {
  jest.spyOn(Question, 'exists').mockResolvedValue(false); jest.spyOn(Quiz, 'exists').mockResolvedValue(false);
  let snapshots = [{ canvasExport: { mixedActivitySnapshot: { questions: [{ _id: questionId, type: 'ar-scavenger', content: { nativeActivityVersionId: versionId } }] } } }];
  const find = jest.spyOn(Quiz, 'findOne').mockImplementation(query => ({ select: async () => query.createdBy === userId ? { exports: snapshots } : null }));
  const readAsset = jest.fn(async () => ({ bytes: Buffer.from('owned'), mime: 'text/plain' })), resolve = createArScavengerPreviewAssetResolver({ readAsset });
  await expect(resolve(token(), { versionId, filename: 'patterns/a.txt' }, { now })).resolves.toHaveProperty('bytes');
  expect(find).toHaveBeenCalledWith({ _id: quizId, createdBy: userId });
  for (const bad of [{ _id: questionId, type: 'summary', content: { nativeActivityVersionId: versionId } },
    { _id: '9'.repeat(24), type: 'ar-scavenger', content: { nativeActivityVersionId: versionId } },
    { _id: questionId, type: 'ar-scavenger', content: { nativeActivityVersionId: '9'.repeat(24) } }]) {
    snapshots = [{ canvasExport: { mixedActivitySnapshot: { questions: [bad] } } }];
    await expect(resolve(token(), { versionId, filename: 'patterns/a.txt' }, { now })).rejects.toMatchObject({ status: 404 });
  }
});
