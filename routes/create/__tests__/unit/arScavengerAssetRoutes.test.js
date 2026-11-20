import { afterAll, beforeEach, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createHash } from 'node:crypto';

const userId = '1'.repeat(24), quizId = '2'.repeat(24), questionId = '3'.repeat(24), versionId = '4'.repeat(24), versionDigest = 'a'.repeat(64);
const modelPath = 'models/scenes/scene.gltf', imagePath = 'models/textures/teacher.png';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
const assets = new Map([
  [modelPath, { mime: 'model/gltf+json', bytes: Buffer.from(JSON.stringify({ asset: { version: '2.0' }, images: [{ uri: '../textures/teacher.png' }] })) }],
  [imagePath, { mime: 'image/png', bytes: png }],
  ['patterns/teacher.txt', { mime: 'text/plain', bytes: Buffer.from('120 '.repeat(3072) + '\n') }]
]);
let current, snapshots, afterRead;
const questionExists = jest.fn(), quizExists = jest.fn(), quizFind = jest.fn(), readAsset = jest.fn(), auth = jest.fn((_req, res) => res.sendStatus(401));
jest.unstable_mockModule('../../models/Question.js', () => ({ default: { exists: questionExists, findOne: jest.fn() } }));
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: { exists: quizExists, findOne: quizFind } }));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ readMediaAsset: readAsset, resolveMediaActivityVersion: jest.fn() }));
jest.unstable_mockModule('../../services/h5pExportService.js', () => ({ buildNativeH5PDocument: jest.fn() }));
jest.unstable_mockModule('../../services/h5pNativePreviewService.js', () => ({ renderNativeH5PPreview: jest.fn(), renderMixedActivityPreview: jest.fn() }));
jest.unstable_mockModule('../../services/h5pLegacyPreviewService.js', () => ({ renderLegacyH5PPreview: jest.fn() }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: auth }));
const { createArScavengerPreviewToken } = await import('../../services/arScavengerPreviewAssets.js');
const { default: router } = await import('../../controllers/h5pPreviewController.js');
const app = express(); app.use('/api/create/h5p-preview', router);
app.use((_error, _req, res, _next) => res.status(500).send('Unavailable.'));
const originalSecret = process.env.H5P_PREVIEW_SIGNING_SECRET;
afterAll(() => { if (originalSecret === undefined) delete process.env.H5P_PREVIEW_SIGNING_SECRET; else process.env.H5P_PREVIEW_SIGNING_SECRET = originalSecret; });
const claims = () => ({ userId, quizId, questionId, versionId, versionDigest });
const issue = (filename = modelPath, { claimPatch = {}, ...options } = {}) => {
  const value = createArScavengerPreviewToken({ ...claims(), ...claimPatch }, options);
  return `/api/create/h5p-preview/ar-assets/${versionId}/${value}/${filename}`;
};
const binary = (res, done) => { const chunks = []; res.on('data', part => chunks.push(part)); res.on('end', () => done(null, Buffer.concat(chunks))); };
const get = url => request(app).get(url).buffer(true).parse(binary);
beforeEach(() => {
  jest.restoreAllMocks(); jest.clearAllMocks(); process.env.H5P_PREVIEW_SIGNING_SECRET = 'synthetic-ar-route-secret';
  current = { _id: questionId, type: 'ar-scavenger', content: { nativeActivityVersionId: versionId } }; snapshots = []; afterRead = undefined;
  questionExists.mockImplementation(async query => Boolean(current && query.createdBy === userId && query.quiz === quizId
    && query._id === current._id && query.type === current.type && query['content.nativeActivityVersionId'] === current.content.nativeActivityVersionId));
  quizExists.mockImplementation(async query => query._id === quizId && query.createdBy === userId && query.questions === questionId);
  quizFind.mockImplementation(query => ({ select: async () => query._id === quizId && query.createdBy === userId ? { exports: snapshots } : null }));
  readAsset.mockImplementation(async scope => {
    if (scope.versionId !== versionId || scope.owner !== userId || scope.quizId !== quizId || scope.digest !== versionDigest || !assets.has(scope.filename)) {
      throw Object.assign(new Error('Outside exact owned closure'), { status: 404 });
    }
    afterRead?.(); return { ...assets.get(scope.filename), sha256: createHash('sha256').update(assets.get(scope.filename).bytes).digest('hex') };
  });
});

test.each([modelPath, imagePath, 'patterns/teacher.txt'])('cookie-less signed GET serves exact %s bytes with inert asset headers', async filename => {
  const response = await get(issue(filename)).set('Origin', 'null'), file = assets.get(filename);
  expect(response.status).toBe(200); expect(response.body).toEqual(file.bytes);
  expect(response.headers['content-type']).toBe(file.mime === 'text/plain' ? 'text/plain; charset=utf-8' : file.mime);
  expect(response.headers['x-content-type-options']).toBe('nosniff');
  expect(response.headers['content-security-policy']).toBe("sandbox; default-src 'none'");
  expect(response.headers['cache-control']).toBe('private, no-store'); expect(response.headers['content-disposition']).toBe('inline');
  expect(response.headers['access-control-allow-origin']).toBe('*'); expect(response.headers['access-control-allow-credentials']).toBeUndefined();
  expect(response.headers['set-cookie']).toBeUndefined(); expect(auth).not.toHaveBeenCalled();
  expect(readAsset).toHaveBeenCalledWith({ versionId, owner: userId, quizId, digest: versionDigest, filename });
});

test('native relative ../textures fetch retains token and reaches only its signed owned closure', async () => {
  const url = issue(), model = await get(url), modelJSON = JSON.parse(model.body.toString('utf8'));
  const relative = new URL(modelJSON.images[0].uri, new URL(url, 'https://create.example.test'));
  const response = await get(relative.pathname);
  expect(response.status).toBe(200); expect(response.body).toEqual(png);
  expect(relative.pathname).toContain(`/ar-assets/${versionId}/`); expect(relative.search).toBe('');
  expect(readAsset.mock.calls[1][0]).toEqual({ versionId, owner: userId, quizId, digest: versionDigest, filename: imagePath });
});

test('HEAD and byte Range validate owner/version first and retain MIME, hash and exact length', async () => {
  const url = issue(), bytes = assets.get(modelPath).bytes;
  const head = await request(app).head(url).set('Range', 'bytes=999999-');
  expect(head.status).toBe(200); expect(head.text).toBeUndefined(); expect(Number(head.headers['content-length'])).toBe(bytes.length);
  expect(head.headers['content-type']).toBe('model/gltf+json'); expect(head.headers['accept-ranges']).toBe('bytes');
  const range = await get(url).set('Range', 'bytes=0-8');
  expect(range.status).toBe(206); expect(range.body).toEqual(bytes.subarray(0, 9)); expect(range.headers['content-range']).toBe(`bytes 0-8/${bytes.length}`);
  expect(range.headers.etag).toBe(head.headers.etag); expect(readAsset).toHaveBeenCalledTimes(2);
});

test.each(['tampered', 'expired', 'wrong version'])('%s token fails before any owned query, even with cache/range headers', async mode => {
  let url = issue(modelPath, mode === 'expired' ? { now: Date.now() - 301000 } : {});
  if (mode === 'tampered') url = url.replace(`/ar-assets/${versionId}/`, `/ar-assets/${versionId}/x`);
  if (mode === 'wrong version') url = url.replace(`/ar-assets/${versionId}/`, `/ar-assets/${'9'.repeat(24)}/`);
  const response = await request(app).get(url).set('If-None-Match', '*').set('Range', 'bytes=0-2');
  expect(response.status).toBe(403); expect(questionExists).not.toHaveBeenCalled(); expect(quizExists).not.toHaveBeenCalled();
  expect(quizFind).not.toHaveBeenCalled(); expect(readAsset).not.toHaveBeenCalled();
});

test('foreign owner, changed live version and different immutable digest cannot release bytes', async () => {
  expect((await request(app).get(issue(modelPath, { claimPatch: { userId: '9'.repeat(24) } }))).status).toBe(404);
  expect(readAsset).not.toHaveBeenCalled();
  current.content.nativeActivityVersionId = '9'.repeat(24);
  expect((await request(app).get(issue())).status).toBe(404); expect(readAsset).not.toHaveBeenCalled();
  current.content.nativeActivityVersionId = versionId;
  expect((await request(app).get(issue(modelPath, { claimPatch: { versionDigest: 'b'.repeat(64) } }))).status).toBe(404);
});

test('owned published snapshot retains the original exact AR version after live edit, without widening type/owner', async () => {
  const published = structuredClone(current), url = issue(); current.content.nativeActivityVersionId = '9'.repeat(24);
  snapshots = [{ canvasExport: { mixedActivitySnapshot: { questions: [published] } } }];
  expect((await get(url)).status).toBe(200);
  expect(quizFind).toHaveBeenCalledWith({ _id: quizId, createdBy: userId });
  snapshots[0].canvasExport.mixedActivitySnapshot.questions[0].type = 'summary';
  expect((await request(app).get(url)).status).toBe(404);
});

test('safe but unreferenced paths and encoded traversal never serve arbitrary storage files', async () => {
  expect((await request(app).get(issue('images/outside-closure.png'))).status).toBe(404);
  readAsset.mockClear(); questionExists.mockClear();
  const invalid = issue('models/%252e%252e/private.bin');
  expect((await request(app).get(invalid)).status).toBe(403);
  expect(questionExists).not.toHaveBeenCalled(); expect(readAsset).not.toHaveBeenCalled();
});

test('expired post-await read cannot return bytes or a cached 304 response', async () => {
  let time = Date.now(); jest.spyOn(Date, 'now').mockImplementation(() => time);
  const url = issue(modelPath, { now: time, ttlSeconds: 1 }); afterRead = () => { time += 1001; };
  const response = await request(app).get(url).set('If-None-Match', '*');
  expect(response.status).toBe(403); expect(readAsset).toHaveBeenCalledTimes(1);
  // Express may tag the generic denial body. It must never emit the protected
  // asset's validator, range or a cache hit after this capability expired.
  expect(response.headers.etag).not.toBe(`"${createHash('sha256').update(assets.get(modelPath).bytes).digest('hex')}"`);
  expect(response.headers['content-range']).toBeUndefined();
  expect(response.text).not.toContain('"asset"');
});
