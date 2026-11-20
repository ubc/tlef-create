import { afterAll, beforeEach, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createH5PMediaToken } from '../../utils/h5pMediaToken.js';
import { syntheticOwnedMp4, syntheticOwnedWebm, syntheticOwnedVTT } from '../fixtures/ownedMediaVideoFixture.js';

const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const questionId = '333333333333333333333333', versionId = '444444444444444444444444';
const digest = 'a'.repeat(64), assetPath = 'videos/teacher.mp4';
const claims = { userId: owner, quizId, questionId, versionId, versionDigest: digest, assetPath };
const exists = jest.fn(), readMediaAsset = jest.fn();
const unauthorized = jest.fn((_req, res) => res.status(401).send('Login required.'));
jest.unstable_mockModule('../../models/Question.js', () => ({ default: { exists } }));
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: { findOne: () => ({ select: async () => null }) } }));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ readMediaAsset, resolveMediaActivityVersion: jest.fn() }));
jest.unstable_mockModule('../../services/h5pExportService.js', () => ({ buildNativeH5PDocument: jest.fn() }));
jest.unstable_mockModule('../../services/h5pNativePreviewService.js', () => ({ renderNativeH5PPreview: jest.fn(), renderMixedActivityPreview: jest.fn() }));
jest.unstable_mockModule('../../services/h5pLegacyPreviewService.js', () => ({ renderLegacyH5PPreview: jest.fn() }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: unauthorized }));
jest.unstable_mockModule('../../middleware/validator.js', () => ({ validateQuizId: (_req, _res, next) => next() }));
const { default: router } = await import('../../controllers/h5pPreviewController.js');
const app = express(); app.use('/api/create/h5p-preview', router);
app.use((error, _req, res, _next) => res.status(error.status || 500).send('Unavailable.'));
const originalSecret = process.env.H5P_PREVIEW_SIGNING_SECRET;
afterAll(() => {
  if (originalSecret === undefined) delete process.env.H5P_PREVIEW_SIGNING_SECRET;
  else process.env.H5P_PREVIEW_SIGNING_SECRET = originalSecret;
});
const url = (token = createH5PMediaToken(claims)) => `/api/create/h5p-preview/media-assets/${versionId}/${assetPath}?token=${encodeURIComponent(token)}`;
const binary = (res, done) => { const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('end', () => done(null, Buffer.concat(chunks))); };
const get = () => request(app).get(url()).buffer(true).parse(binary);
beforeEach(() => {
  process.env.H5P_PREVIEW_SIGNING_SECRET = 'synthetic-b18-owned-video-signature';
  jest.clearAllMocks(); exists.mockResolvedValue(true);
  readMediaAsset.mockResolvedValue({ bytes: syntheticOwnedMp4(), mime: 'video/mp4' });
});

test('actual signed private route serves exact video bytes with cookie-less CORS and inert headers', async () => {
  const res = await get().set('Origin', 'null');
  expect(res.status).toBe(200); expect(res.body).toEqual(syntheticOwnedMp4());
  expect(res.headers['content-type']).toBe('video/mp4'); expect(res.headers['accept-ranges']).toBe('bytes');
  expect(res.headers['access-control-allow-origin']).toBe('*'); expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  expect(res.headers['cache-control']).toBe('private, no-store'); expect(res.headers['content-security-policy']).toBe("sandbox; default-src 'none'");
  expect(res.headers['x-content-type-options']).toBe('nosniff'); expect(unauthorized).not.toHaveBeenCalled();
  expect(readMediaAsset).toHaveBeenCalledWith({ versionId, owner, quizId, digest, filename: assetPath });
});
test.each(['bytes=0-31', 'bytes=32-', 'bytes=-32'])('GET %s returns the exact selected video bytes', async range => {
  const bytes = syntheticOwnedMp4();
  const start = range === 'bytes=0-31' ? 0 : range === 'bytes=32-' ? 32 : bytes.length - 32;
  const end = range === 'bytes=0-31' ? 31 : bytes.length - 1;
  const res = await get().set('Range', range);
  expect(res.status).toBe(206); expect(res.body).toEqual(bytes.subarray(start, end + 1));
  expect(res.headers['content-type']).toBe('video/mp4'); expect(res.headers['content-range']).toBe(`bytes ${start}-${end}/${bytes.length}`);
  expect(Number(res.headers['content-length'])).toBe(end - start + 1);
});
test.each(['bytes=0-31', 'bytes=999999-', 'bytes=invalid'])('authorized HEAD ignores %s and returns full metadata without a body', async range => {
  const res = await request(app).head(url()).set('Range', range);
  expect(res.status).toBe(200); expect(res.text).toBeUndefined(); expect(res.headers['content-range']).toBeUndefined();
  expect(Number(res.headers['content-length'])).toBe(syntheticOwnedMp4().length); expect(readMediaAsset).toHaveBeenCalledTimes(1);
});
test('unsatisfiable GET returns inert bodyless416 with the actual full size', async () => {
  const res = await get().set('Range', 'bytes=999999-');
  expect(res.status).toBe(416); expect(res.body).toEqual(Buffer.alloc(0));
  expect(res.headers['content-range']).toBe(`bytes */${syntheticOwnedMp4().length}`); expect(res.headers['content-length']).toBe('0');
});
test('strong If-Range returns a partial current video; stale If-Range returns its full bytes', async () => {
  const first = await get(), etag = first.headers.etag;
  const current = await get().set('Range', 'bytes=0-7').set('If-Range', etag);
  expect(current.status).toBe(206); expect(current.body).toEqual(syntheticOwnedMp4().subarray(0, 8));
  const stale = await get().set('Range', 'bytes=0-7').set('If-Range', '"other"');
  expect(stale.status).toBe(200); expect(stale.body).toEqual(syntheticOwnedMp4());
});
test('conditional responses run only after private token, owner and digest validation', async () => {
  const first = await get(), etag = first.headers.etag;
  const same = await get().set('Range', 'bytes=0-0').set('If-None-Match', 'W/' + etag);
  expect(same.status).toBe(304); expect(same.headers['content-range']).toBeUndefined();
  const changed = await get().set('Range', 'bytes=0-0').set('If-Match', '"stale"');
  expect(changed.status).toBe(412); expect(changed.headers['content-range']).toBeUndefined();
  expect(readMediaAsset).toHaveBeenCalledTimes(3);
});
test.each(['get', 'head'])('an unsigned %s Range never reaches the private store', async method => {
  const res = await request(app)[method](url('')).set('Range', 'bytes=0-7');
  expect(res.status).toBe(403); expect(readMediaAsset).not.toHaveBeenCalled(); expect(exists).not.toHaveBeenCalled();
});
test.each(['get', 'head'])('a correctly signed foreign-owner %s Range cannot probe private length or ETag', async method => {
  exists.mockResolvedValue(false);
  const token = createH5PMediaToken({ ...claims, userId: '555555555555555555555555' });
  const res = await request(app)[method](url(token)).set('Range', 'bytes=0-7').set('If-None-Match', '*');
  expect(res.status).toBe(404); expect(readMediaAsset).not.toHaveBeenCalled(); expect(res.headers['content-range']).toBeUndefined();
  expect(String(res.headers.etag || '')).not.toMatch(/^"[a-f0-9]{64}"$/u);
});
test.each([
  ['video/webm', syntheticOwnedWebm()], ['text/vtt', syntheticOwnedVTT()]
])('the same authorized transport preserves %s bytes and MIME', async (mime, bytes) => {
  readMediaAsset.mockResolvedValue({ mime, bytes });
  const res = await get(); expect(res.status).toBe(200); expect(res.body).toEqual(bytes);
  expect(res.headers['content-type']).toMatch(new RegExp('^' + mime));
});
