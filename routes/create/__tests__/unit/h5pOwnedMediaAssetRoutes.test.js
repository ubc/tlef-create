import { afterAll, beforeEach, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { syntheticMemoryPng } from '../../../../e2e/support/memoryGameFixtures.mjs';
import { createH5PMediaToken } from '../../utils/h5pMediaToken.js';

const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const questionId = '333333333333333333333333', versionId = '444444444444444444444444';
const otherId = '555555555555555555555555', digest = 'a'.repeat(64), assetPath = 'images/card.png';
const bytes = syntheticMemoryPng('alpha', 0);
const claims = { userId: owner, quizId, questionId, versionId, versionDigest: digest, assetPath };
let currentQuestions, ownedQuizzes;
const questionExists = jest.fn(), quizFindOne = jest.fn(), selectExports = jest.fn(), readMediaAsset = jest.fn();
const authenticate = jest.fn((_req, res) => res.status(401).send('Login required.'));
jest.unstable_mockModule('../../models/Question.js', () => ({ default: { exists: questionExists } }));
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: { findOne: quizFindOne } }));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ readMediaAsset,
  resolveMediaActivityVersion: jest.fn() }));
jest.unstable_mockModule('../../services/h5pExportService.js', () => ({ buildNativeH5PDocument: jest.fn() }));
jest.unstable_mockModule('../../services/h5pNativePreviewService.js', () => ({ renderNativeH5PPreview: jest.fn(), renderMixedActivityPreview: jest.fn() }));
jest.unstable_mockModule('../../services/h5pLegacyPreviewService.js', () => ({ renderLegacyH5PPreview: jest.fn() }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: authenticate }));
jest.unstable_mockModule('../../middleware/validator.js', () => ({ validateQuizId: (_req, _res, next) => next() }));
const { default: router } = await import('../../controllers/h5pPreviewController.js');
const app = express();
app.use('/api/create/h5p-preview', router);
app.use((_req, res) => res.status(404).send('Not found.'));
app.use((error, _req, res, _next) => res.status(error.status || 500).send('Request unavailable.'));
const originalSecret = process.env.H5P_PREVIEW_SIGNING_SECRET;
afterAll(() => {
  if (originalSecret === undefined) delete process.env.H5P_PREVIEW_SIGNING_SECRET;
  else process.env.H5P_PREVIEW_SIGNING_SECRET = originalSecret;
});
const assetURL = (token = createH5PMediaToken(claims), id = versionId, filename = assetPath) =>
  `/api/create/h5p-preview/media-assets/${id}/${filename.split('/').map(encodeURIComponent).join('/')}?token=${encodeURIComponent(token)}`;
beforeEach(() => {
  process.env.H5P_PREVIEW_SIGNING_SECRET = 'synthetic-owned-media-http-secret';
  jest.clearAllMocks();
  currentQuestions = [{ _id: questionId, quiz: quizId, createdBy: owner, content: { nativeActivityVersionId: versionId } }];
  ownedQuizzes = [];
  questionExists.mockImplementation(async query => currentQuestions.some(question =>
    question._id === query._id && question.quiz === query.quiz && question.createdBy === query.createdBy
    && question.content.nativeActivityVersionId === query['content.nativeActivityVersionId']));
  quizFindOne.mockImplementation(query => ({ select: projection => {
    selectExports(projection);
    return Promise.resolve(ownedQuizzes.find(quiz => quiz._id === query._id && quiz.createdBy === query.createdBy) || null);
  } }));
  readMediaAsset.mockImplementation(async input => {
    if (input.owner !== owner || input.quizId !== quizId || input.versionId !== versionId || input.filename !== assetPath)
      throw Object.assign(new Error('Private /fixture/h5p-private-media/file.bin must not leak.'), { status: 404 });
    if (input.digest !== digest) throw Object.assign(new Error('Private media digest mismatch.'), { status: 409 });
    return { mime: 'image/png', bytes };
  });
});

test('a cookie-less opaque player receives exact owned bytes with private-cache and inert-asset headers', async () => {
  const response = await request(app).get(assetURL()).set('Origin', 'null');
  expect(response.status).toBe(200); expect(response.body).toEqual(bytes);
  expect(questionExists).toHaveBeenCalledWith({ _id: questionId, quiz: quizId, createdBy: owner,
    'content.nativeActivityVersionId': versionId });
  expect(readMediaAsset).toHaveBeenCalledWith({ versionId, owner, quizId, digest, filename: assetPath });
  expect(quizFindOne).not.toHaveBeenCalled(); expect(authenticate).not.toHaveBeenCalled();
  expect(response.headers).toMatchObject({ 'content-type': 'image/png', 'cache-control': 'private, no-store',
    'content-security-policy': "sandbox; default-src 'none'", 'x-content-type-options': 'nosniff',
    'content-disposition': 'inline', 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' });
  expect(response.headers['access-control-allow-credentials']).toBeUndefined();
  expect(response.headers['set-cookie']).toBeUndefined();
  expect(response.headers['location']).toBeUndefined();
});
test('a historical published owned export snapshot retains an older exact question/version after the current question changes', async () => {
  currentQuestions[0].content.nativeActivityVersionId = otherId;
  ownedQuizzes = [{ _id: quizId, createdBy: owner, exports: [{ format: 'canvas', canvasExport: {
    playerMode: 'mixed-activity', exportedAt: new Date('2026-10-14'),
    mixedActivitySnapshot: { questions: [{ _id: questionId, type: 'memory-game', content: { nativeActivityVersionId: versionId } }] }
  } }] }];
  const response = await request(app).get(assetURL());
  expect(response.status).toBe(200); expect(response.body).toEqual(bytes);
  expect(quizFindOne).toHaveBeenCalledWith({ _id: quizId, createdBy: owner });
  expect(selectExports).toHaveBeenCalledWith('exports');
  expect(authenticate).not.toHaveBeenCalled();
});
test.each(['owner', 'quiz', 'question', 'version', 'missing-snapshot'])('refuses a noncurrent asset when the published snapshot has the wrong %s', async field => {
  currentQuestions = [];
  const snapshotQuestion = { _id: questionId, content: { nativeActivityVersionId: versionId } };
  const quiz = { _id: quizId, createdBy: owner, exports: [{ canvasExport: { mixedActivitySnapshot: { questions: [snapshotQuestion] } } }] };
  if (field === 'owner') quiz.createdBy = otherId;
  if (field === 'quiz') quiz._id = otherId;
  if (field === 'question') snapshotQuestion._id = otherId;
  if (field === 'version') snapshotQuestion.content.nativeActivityVersionId = otherId;
  if (field === 'missing-snapshot') quiz.exports = [{ filePath: '/not-a-native-snapshot.h5p' }];
  ownedQuizzes = [quiz];
  const response = await request(app).get(assetURL());
  expect(response.status).toBe(404); expect(readMediaAsset).not.toHaveBeenCalled();
});
test.each(['userId', 'quizId', 'questionId', 'versionId'])('a valid MAC with another %s cannot resolve the current owned question', async field => {
  const changed = { ...claims, [field]: otherId };
  const response = await request(app).get(assetURL(createH5PMediaToken(changed), changed.versionId));
  expect(response.status).toBe(404); expect(readMediaAsset).not.toHaveBeenCalled();
});
test.each(['versionId', 'assetPath'])('request URL cannot substitute another %s for the signed binding', async field => {
  const response = await request(app).get(assetURL(createH5PMediaToken(claims), field === 'versionId' ? otherId : versionId,
    field === 'assetPath' ? 'images/another.png' : assetPath));
  expect(response.status).toBe(403); expect(questionExists).not.toHaveBeenCalled(); expect(readMediaAsset).not.toHaveBeenCalled();
});
test.each(['versionDigest', 'assetPath'])('a correctly signed but unavailable %s is refused by the scoped private store without exposing its error', async field => {
  const changed = { ...claims, [field]: field === 'versionDigest' ? 'b'.repeat(64) : 'images/another.png' };
  const response = await request(app).get(assetURL(createH5PMediaToken(changed), versionId, changed.assetPath));
  expect(response.status).toBe(field === 'versionDigest' ? 409 : 404);
  expect(response.text).toBe('Media file unavailable. Reopen Preview after checking the activity.');
  expect(response.text).not.toMatch(/h5p-private-media|file\.bin|digest mismatch/);
});
test.each(['absent', 'expired', 'tampered', 'extra-segment'])('refuses %s tokens before reading ownership or private bytes', async kind => {
  let token = createH5PMediaToken(claims);
  if (kind === 'absent') token = '';
  if (kind === 'expired') token = createH5PMediaToken(claims, { now: Date.now() - 10000, ttlSeconds: 1 });
  if (kind === 'tampered') token = `${token.slice(0, -1)}!`;
  if (kind === 'extra-segment') token += '.forged';
  const response = await request(app).get(assetURL(token));
  expect(response.status).toBe(403); expect(questionExists).not.toHaveBeenCalled(); expect(readMediaAsset).not.toHaveBeenCalled();
});
test('a login cookie does not authorize unsigned private media and does not disclose a store filename', async () => {
  const response = await request(app).get(assetURL('')).set('Cookie', 'synthetic-login-cookie=fixture');
  expect(response.status).toBe(403); expect(readMediaAsset).not.toHaveBeenCalled();
  expect(response.text).not.toMatch(/h5p-private-media|\.bin/);
});
test.each([
  `/api/create/h5p-preview/h5p-private-media/${versionId}/${digest}.bin`,
  `/api/create/h5p-preview/content/media/${versionId}/images/card.png`
])('the preview router does not mount a public private-storage path: %s', async url => {
  const response = await request(app).get(url);
  expect(response.status).toBe(404); expect(readMediaAsset).not.toHaveBeenCalled();
});
