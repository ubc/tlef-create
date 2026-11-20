import { arScavengerLinkFixture } from '../fixtures/arScavengerLinkFixture.js';
import { beforeEach, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
import { admitArScavengerStoreInventory } from '../../services/arScavengerStoreInventory.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { prepareArScavengerPreviewDocument } from '../../services/arScavengerPreviewPolicy.js';

const owner = '1'.repeat(24), quizId = '2'.repeat(24), questionId = '3'.repeat(24), versionId = '4'.repeat(24), speakId = '5'.repeat(24);
const clone = value => JSON.parse(JSON.stringify(value));
let source, version, signedIn;
const findOne = jest.fn(), resolveVersion = jest.fn(), renderNative = jest.fn(), renderMixed = jest.fn(), renderLegacy = jest.fn();
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: { findOne, exists: jest.fn() } }));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ resolveMediaActivityVersion: resolveVersion, readMediaAsset: jest.fn() }));
jest.unstable_mockModule('../../services/h5pNativePreviewService.js', () => ({ renderNativeH5PPreview: renderNative, renderMixedActivityPreview: renderMixed }));
jest.unstable_mockModule('../../services/h5pLegacyPreviewService.js', () => ({ renderLegacyH5PPreview: renderLegacy }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (req, res, next) => {
  if (!signedIn) return res.status(401).send('Login required'); req.user = { id: owner }; next();
} }));
const { default: router } = await import('../../controllers/h5pPreviewController.js');
const app = express(); app.use(router);
app.use((_error, _req, res, _next) => res.status(500).send('Unavailable'));
const query = value => { const result = { populate: () => result, then: (yes, no) => Promise.resolve(value).then(yes, no) }; return result; };
const profileURL = ids => `/quiz/${quizId}/device-profile${ids === undefined ? '' : '?ids=' + encodeURIComponent(ids)}`;
beforeEach(async () => {
  jest.clearAllMocks(); signedIn = true;
  const f = arScavengerOwnedFixture(), admitted = await admitArScavengerStoreInventory({ document: f.source,
    libraries: getStudioCatalog().libraries, readAsset: filename => f.files.get(filename) });
  version = { ...admitted, ...f.source, id: versionId, digest: 'a'.repeat(64), assets: admitted.storeAssets };
  source = { _id: quizId, createdBy: owner, name: 'Synthetic AR reading', settings: { targetFormat: 'standalone' },
    chapters: [], learningObjectives: [], questions: [{ _id: questionId, type: 'ar-scavenger', questionText: 'Read the safety relationships.',
      difficulty: 'moderate', correctAnswer: null, content: { nativeActivityVersionId: versionId }, order: 0 }] };
  findOne.mockImplementation(filter => query(filter._id === quizId && filter.createdBy === owner
    ? { ...source, toObject: () => clone(source) } : null));
  resolveVersion.mockImplementation(async (id, scope) => {
    if (id !== versionId || String(scope.owner) !== owner || String(scope.quizId) !== quizId) throw Object.assign(new Error('Foreign version'), { status: 404 });
    return version;
  });
  renderNative.mockResolvedValue('<html>Actual builder document, renderer isolated</html>'); renderMixed.mockReturnValue('<html>Mixed shell</html>');
});

test('authenticated profile uses the real AR builder and full verified fixture, exposing only device booleans', async () => {
  const response = await request(app).get(profileURL(questionId));
  expect(response.status).toBe(200); expect(response.body.data).toEqual({ camera: true, recording: false, popups: false });
  expect(findOne).toHaveBeenCalledWith({ _id: quizId, createdBy: owner });
  expect(resolveVersion).toHaveBeenCalledWith(versionId, { owner, quizId });
  expect(JSON.stringify(response.body.data)).not.toMatch(/paths|assets|markers|parameters|scoring|digest/u);
  expect(renderNative).not.toHaveBeenCalled(); expect(renderMixed).not.toHaveBeenCalled();
});

test.each([undefined, '', questionId + ',' + questionId, 'not-an-id', Array(101).fill(questionId).join(',')])('invalid or duplicate visible selection %s fails before owned lookup', async ids => {
  const response = await request(app).get(profileURL(ids));
  expect(response.status).toBe(400); expect(findOne).not.toHaveBeenCalled(); expect(resolveVersion).not.toHaveBeenCalled();
});

test('unauthenticated, foreign quiz and hidden/nonmember selection cannot grant camera', async () => {
  signedIn = false; expect((await request(app).get(profileURL(questionId))).status).toBe(401); expect(findOne).not.toHaveBeenCalled();
  signedIn = true; findOne.mockReturnValueOnce(query(null));
  expect((await request(app).get(profileURL(questionId))).status).toBe(404);
  expect((await request(app).get(profileURL('9'.repeat(24)))).status).toBe(404); expect(resolveVersion).not.toHaveBeenCalled();
});

test('broken actual typed resource blocks profile before a camera-enabled response', async () => {
  version.files.delete('patterns/placeholder-0.txt');
  const response = await request(app).get(profileURL(questionId));
  expect(response.status).toBe(400); expect(response.body.error.code).toBe('AR_PREVIEW_UNAVAILABLE');
  expect(response.body).not.toHaveProperty('data.camera'); expect(response.headers['permissions-policy']).toBeUndefined();
});

test('non-AR selected activities never invoke AR builder or gain device authority from client flags', async () => {
  source.questions = [{ _id: speakId, type: 'speak-the-words', camera: true, requiresCamera: true }];
  const response = await request(app).get(profileURL(speakId) + '&camera=true&type=ar-scavenger');
  expect(response.status).toBe(200); expect(response.body.data).toEqual({ camera: false, recording: false, popups: false }); expect(resolveVersion).not.toHaveBeenCalled();
});

test('Standalone native AR response has camera-only permissions and a certified real builder document', async () => {
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=standalone`);
  expect(response.status).toBe(200); expect(response.headers['permissions-policy']).toBe('camera=(self), microphone=()');
  expect(response.headers['content-security-policy']).toBe('sandbox allow-scripts allow-same-origin');
  const [document, options] = renderNative.mock.calls[0];
  expect(prepareArScavengerPreviewDocument(document).camera).toBe(true); expect(options.contentId).toBe(`text-${quizId}`);
  expect(options.mediaUrls['models/triangle.glb']).toContain(`/ar-assets/${versionId}/`);
  expect(renderLegacy).not.toHaveBeenCalled();
});

test('Mixed shell AR camera preserves neighboring Speak the Words microphone delegation', async () => {
  source.settings.targetFormat = 'mixed-activity'; source.questions.push({ _id: speakId, type: 'speak-the-words', content: {}, order: 1 });
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity`);
  expect(response.status).toBe(200); expect(response.headers['permissions-policy']).toBe('camera=(self), microphone=*');
  expect(response.headers['content-security-policy']).toContain('sandbox allow-scripts allow-same-origin;');
  expect(response.headers['content-security-policy']).not.toContain('allow-downloads');
  expect(response.headers['content-security-policy']).toContain("default-src 'self'");
  const { items } = renderMixed.mock.calls[0][0];
  expect(items.map(item => [item.camera, item.microphone, item.recording])).toEqual([[true, false, false], [false, true, false]]);
  expect(items[0].scored).toBe('pending'); expect(items[0].scorePolicy).toBe('ar-scavenger-native-v1');
  expect(resolveVersion).toHaveBeenCalledTimes(1); expect(renderNative).not.toHaveBeenCalled();
});

test('actual safe Recorder child separately enables AR microphone; native keys remain source-derived', async () => {
  version.parameters.markers[1].interaction.interaction = { ...version.parameters.markers[1].interaction.interaction,
    library: 'H5P.AudioRecorder 1.0', params: { title: 'Record a source-grounded reflection.' } };
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=standalone`);
  expect(response.status).toBe(200); expect(response.headers['permissions-policy']).toBe('camera=(self), microphone=(self)');
  expect(response.headers['content-security-policy']).toBe('sandbox allow-scripts allow-same-origin allow-downloads');
  expect(prepareArScavengerPreviewDocument(renderNative.mock.calls[0][0]).recording).toBe(true);
});

test('the actual saved Link source enables popup escape in the authenticated profile, native response and Mixed ancestor only', async () => {
  const f = arScavengerLinkFixture(), admitted = await admitArScavengerStoreInventory({ document: f.source,
    libraries: getStudioCatalog().libraries, readAsset: filename => f.files.get(filename) });
  version = { ...admitted, ...f.source, id: versionId, digest: 'a'.repeat(64), assets: admitted.storeAssets };
  const profile = await request(app).get(profileURL(questionId));
  expect(profile.body.data).toEqual({ camera: true, recording: false, popups: true });
  const native = await request(app).get(`/quiz/${quizId}/render?containerMode=standalone`);
  expect(native.headers['content-security-policy']).toBe('sandbox allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
  expect(native.headers['permissions-policy']).toBe('camera=(self), microphone=()');
  source.settings.targetFormat = 'mixed-activity'; source.questions.push({ _id: speakId, type: 'speak-the-words', content: {}, order: 1 });
  const mixed = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity`);
  expect(mixed.headers['content-security-policy']).toContain('sandbox allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox;');
  expect(mixed.headers['content-security-policy']).toContain("default-src 'self'");
  expect(mixed.headers['content-security-policy']).not.toContain('allow-downloads');
  expect(mixed.headers['permissions-policy']).toBe('camera=(self), microphone=*');
  const items = renderMixed.mock.calls.at(-1)[0].items;
  expect(items.map(item => item.popups)).toEqual([true, false]);
});
