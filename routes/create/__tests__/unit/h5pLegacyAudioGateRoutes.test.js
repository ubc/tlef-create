import { describe, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';
const start = jest.fn(), complete = jest.fn(), getEditor = jest.fn(), findOne = jest.fn();
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (req, _res, next) => { req.user = { id: '507f1f77bcf86cd799439011' }; next(); } }));
jest.unstable_mockModule('../../services/studioGenerationJobs.js', () => ({ default: { start, get: jest.fn() }, serializeStudioJob: value => value }));
jest.unstable_mockModule('../../services/llmService.js', () => ({ default: { streamCompletion: complete } }));
jest.unstable_mockModule('../../services/ragService.js', () => ({ default: { retrieveRelevantContent: jest.fn() } }));
jest.unstable_mockModule('../../models/H5PContent.js', () => ({ default: { findOne } }));
jest.unstable_mockModule('../../services/h5pExportService.js', () => ({ buildNativeH5PDocument: jest.fn() }));
jest.unstable_mockModule('../../services/lumiService.js', () => ({ getEditor, toLumiUser: value => value, getSystemUser: jest.fn(),
  finalizeContentOwnership: jest.fn(), getH5PExpressRouter: jest.fn(), importH5PContent: jest.fn(), renderContent: jest.fn() }));
const { default: router } = await import('../../controllers/h5pEditorController.js');
const app = express(); app.use(express.json()); app.use(router);

describe('legacy Studio Audio HTTP routes', () => {
  test.each(['/ai/generate', '/ai/jobs'])('%s rejects Audio and Audio collection plans before job admission or provider/SDK work', async endpoint => {
    for (const input of [{ library: 'H5P.Audio 1.5' }, { library: 'H5P.Audio 99.1', templateContentId: 'saved-audio' },
      { library: 'H5P.Column 1.18', questionPlan: [{ questionType: 'audio', count: 1 }] }]) {
      const response = await request(app).post(endpoint).send({ ...input, requestId: 'quick-audio-request-123456', instructions: 'Narrate the complete lesson.' });
      expect(response.status).toBe(400); expect(response.body.error.code).toBe('H5P_AI_AUTHORING_REQUIRED');
      expect(response.body.error.message).toContain('Confirm the Audio target');
    }
    expect(start).not.toHaveBeenCalled(); expect(complete).not.toHaveBeenCalled(); expect(getEditor).not.toHaveBeenCalled(); expect(findOne).not.toHaveBeenCalled();
  });
  test('the plan endpoint rejects an explicit Audio collection before material context or paid planning', async () => {
    const response = await request(app).post('/ai/plan').send({ library: 'H5P.Column 1.18', kind: 'collection', selectedQuestionTypes: ['audio'],
      instructions: 'Make a narration.', quizId: '507f1f77bcf86cd799439012', materialIds: ['507f1f77bcf86cd799439013'] });
    expect(response.status).toBe(400); expect(response.body.error.code).toBe('H5P_AI_AUTHORING_REQUIRED');
    expect(complete).not.toHaveBeenCalled(); expect(start).not.toHaveBeenCalled(); expect(findOne).not.toHaveBeenCalled();
  });
});
