import { beforeEach, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const preview = jest.fn(), render = jest.fn(), owner = '507f1f77bcf86cd799439011';
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (req, _res, next) => { req.user = { id: owner }; next(); } }));
jest.unstable_mockModule('../../services/studioAssistantPlanning.js', () => ({ getAssistantQuestionTypes: () => [], ASSISTANT_LIMITS: {} }));
jest.unstable_mockModule('../../services/studioAssistantService.js', () => ({
  assistantPreviewDocument: preview, createAssistantSession: jest.fn(), listAssistantSessions: jest.fn(),
  readAssistantSession: jest.fn(), updateAssistantPlan: jest.fn(), approveAssistantPlan: jest.fn(), resumeAssistantSession: jest.fn()
}));
jest.unstable_mockModule('../../services/h5pNativePreviewService.js', () => ({ renderNativeH5PPreview: render }));
const { default: router } = await import('../../controllers/studioAssistantController.js');
const app = express(); app.use(router);
beforeEach(() => { jest.clearAllMocks(); render.mockResolvedValue('<html>Validated native preview</html>'); });

test.each([
  ['H5P.AudioRecorder 1.0', true, true],
  ['H5P.SpeakTheWords 1.5', true, false],
  ['H5P.SpeakTheWordsSet 1.3', true, false],
  ['H5P.AdvancedText 1.1', false, false]
])('%s prepared preview delegates the appropriate device/origin policy after owner-scoped rendering', async (library, microphone, recording) => {
  preview.mockResolvedValue({ library, parameters: {} });
  const response = await request(app).get('/sessions/saved-task/preview');
  expect(preview).toHaveBeenCalledWith(owner, 'saved-task'); expect(render).toHaveBeenCalledTimes(1);
  expect(response.status).toBe(200); expect(response.headers['cache-control']).toBe('private, no-store');
  expect(response.headers['permissions-policy']).toBe(microphone ? 'microphone=*' : 'microphone=()');
  if (recording) expect(response.headers['content-security-policy']).toContain('allow-same-origin allow-downloads');
  else expect(response.headers['content-security-policy']).not.toMatch(/same-origin|downloads|worker-src/);
});

test('invalid or unowned prepared content cannot receive recorder privileges', async () => {
  preview.mockRejectedValueOnce(Object.assign(new Error('Not found'), { code: 'NOT_FOUND', status: 404 }));
  const missing = await request(app).get('/sessions/foreign-task/preview');
  expect(missing.status).toBe(404); expect(render).not.toHaveBeenCalled();
  preview.mockResolvedValue({ library: 'H5P.AudioRecorder 1.0', parameters: { title: 'Unsafe' } });
  render.mockRejectedValueOnce(Object.assign(new Error('Unsafe recorder'), { code: 'AUDIO_RECORDER_PREVIEW_UNSAFE', status: 400 }));
  const unsafe = await request(app).get('/sessions/saved-task/preview');
  expect(unsafe.status).toBe(400); expect(unsafe.headers['permissions-policy']).not.toBe('microphone=*');
  expect(unsafe.headers['content-security-policy']).toBeUndefined();
});
