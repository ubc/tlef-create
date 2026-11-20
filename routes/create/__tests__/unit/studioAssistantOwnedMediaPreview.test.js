import { beforeEach, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { verifyH5PMediaToken } from '../../utils/h5pMediaToken.js';

const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const questionId = '333333333333333333333333', versionId = '444444444444444444444444';
const foreignId = '555555555555555555555555', digest = 'a'.repeat(64), sourcePath = 'images/card.png';
const preview = jest.fn(), render = jest.fn();
const authenticate = jest.fn((req, res, next) => {
  const actor = req.get('x-synthetic-user');
  if (![owner, foreignId].includes(actor)) return res.status(401).send('Login required.');
  req.user = { id: actor }; next();
});
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: authenticate }));
jest.unstable_mockModule('../../services/studioAssistantPlanning.js', () => ({ getAssistantQuestionTypes: () => [], ASSISTANT_LIMITS: {} }));
jest.unstable_mockModule('../../services/studioAssistantService.js', () => ({
  assistantPreviewDocument: preview, createAssistantSession: jest.fn(), listAssistantSessions: jest.fn(),
  readAssistantSession: jest.fn(), updateAssistantPlan: jest.fn(), approveAssistantPlan: jest.fn(), resumeAssistantSession: jest.fn()
}));
jest.unstable_mockModule('../../services/h5pNativePreviewService.js', () => ({ renderNativeH5PPreview: render }));
const { default: router } = await import('../../controllers/studioAssistantController.js');
const app = express(); app.use(express.json()); app.use(router);
const mediaDocument = () => ({ library: 'H5P.MemoryGame 1.3', metadata: { title: 'Prepared private media' }, parameters: {},
  packaging: { mediaQuizId: quizId, mediaAssets: [{ path: `media/${versionId}/${sourcePath}`,
    sourcePath, questionId, versionId, versionDigest: digest }] } });
beforeEach(() => {
  jest.clearAllMocks(); render.mockResolvedValue('<html>Validated native preview</html>');
  preview.mockImplementation(async actor => {
    if (actor !== owner) throw Object.assign(new Error('Task not found.'), { code: 'NOT_FOUND', status: 404 });
    return mediaDocument();
  });
});

test('prepared media preview signs the authenticated owner and server packaging Learning Object rather than client-supplied scope', async () => {
  const response = await request(app).get(`/sessions/owned-task/preview?owner=${foreignId}&userId=${foreignId}&quizId=${foreignId}&mediaQuizId=${foreignId}&questionId=${foreignId}&versionId=${foreignId}`)
    .set('x-synthetic-user', owner);
  expect(response.status).toBe(200); expect(preview).toHaveBeenCalledWith(owner, 'owned-task');
  const [document, options] = render.mock.calls[0]; expect(document.packaging.mediaQuizId).toBe(quizId);
  const url = new URL(options.mediaUrls[`media/${versionId}/${sourcePath}`], 'https://synthetic.test');
  const expected = { userId: owner, quizId, questionId, versionId, versionDigest: digest, assetPath: sourcePath };
  expect(verifyH5PMediaToken(url.searchParams.get('token'), expected)).toMatchObject(expected);
  expect(verifyH5PMediaToken(url.searchParams.get('token'), { ...expected, quizId: foreignId })).toBeNull();
  expect(verifyH5PMediaToken(url.searchParams.get('token'), { ...expected, userId: foreignId })).toBeNull();
  expect(response.headers['cache-control']).toBe('private, no-store');
  expect(response.headers['content-security-policy']).toContain('sandbox allow-scripts;');
  expect(response.headers['content-security-policy']).not.toContain('allow-same-origin');
  expect(response.headers['permissions-policy']).toBe('microphone=()');
});
test('anonymous prepared previews fail before retrieving a document or signing assets', async () => {
  const response = await request(app).get(`/sessions/owned-task/preview?owner=${owner}&quizId=${quizId}`);
  expect(response.status).toBe(401); expect(preview).not.toHaveBeenCalled(); expect(render).not.toHaveBeenCalled();
});
test('a different authenticated actor cannot use client owner hints to retrieve or sign the owned prepared document', async () => {
  const response = await request(app).get(`/sessions/owned-task/preview?owner=${owner}&quizId=${quizId}`).set('x-synthetic-user', foreignId);
  expect(response.status).toBe(404); expect(preview).toHaveBeenCalledWith(foreignId, 'owned-task'); expect(render).not.toHaveBeenCalled();
});
test('ordinary prepared text previews require no media scope and do not create asset tokens', async () => {
  preview.mockResolvedValue({ library: 'H5P.AdvancedText 1.1', parameters: { text: 'A source-grounded paragraph.' } });
  const response = await request(app).get('/sessions/plain-task/preview').set('x-synthetic-user', owner);
  expect(response.status).toBe(200); expect(render.mock.calls[0][1].mediaUrls).toEqual({});
});
