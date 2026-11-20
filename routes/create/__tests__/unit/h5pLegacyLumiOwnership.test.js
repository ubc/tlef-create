import { beforeEach, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const owner = '111111111111111111111111', foreign = '222222222222222222222222', quizId = '333333333333333333333333';
const findOne = jest.fn(), createPackage = jest.fn(), importContent = jest.fn(), renderContent = jest.fn(), mkdir = jest.fn();
const auth = jest.fn((req, res, next) => {
  const actor = req.get('x-synthetic-user');
  if (![owner, foreign].includes(actor)) return res.status(401).send('Login required.');
  req.user = { id: actor }; next();
});
// Import the actual top-level router while preventing unrelated controllers,
// background services and filesystem mutations from starting in this gate.
for (const name of ['auth', 'folder', 'material', 'quiz', 'objective', 'plan', 'question', 'export', 'streaming', 'search',
  'h5pPreview', 'h5pEditor', 'h5pMediaTemplate', 'studioAssistant', 'authoring', 'canvas', 'admin', 'apiKey', 'coursePrompt', 'coverageMap', 'help'])
  jest.unstable_mockModule(`../../controllers/${name}Controller.js`, () => ({ default: express.Router() }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: auth }));
jest.unstable_mockModule('../../middleware/audit.js', () => ({ auditMutations: (_req, _res, next) => next() }));
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: { findOne } }));
jest.unstable_mockModule('../../services/h5pExportService.js', () => ({ createH5PPackage: createPackage }));
jest.unstable_mockModule('../../services/lumiService.js', () => ({ importH5PContent: importContent, renderContent }));
jest.unstable_mockModule('fs/promises', () => ({ default: { mkdir } }));
const { default: router } = await import('../../createRoutes.js');
const app = express(); app.use('/api/create', router);
beforeEach(() => {
  jest.clearAllMocks();
  findOne.mockImplementation(query => {
    const result = query._id === quizId && query.createdBy === owner ? { _id: quizId, createdBy: owner } : null;
    const cursor = { populate: jest.fn() };
    cursor.populate.mockReturnValueOnce(cursor).mockResolvedValueOnce(result);
    return cursor;
  });
});
const noSideEffects = () => {
  expect(mkdir).not.toHaveBeenCalled(); expect(createPackage).not.toHaveBeenCalled();
  expect(importContent).not.toHaveBeenCalled(); expect(renderContent).not.toHaveBeenCalled();
};
test('the legacy Lumi debug route rejects an anonymous request before querying or importing any activity', async () => {
  const response = await request(app).get(`/api/create/debug/lumi-test/${quizId}`);
  expect(response.status).toBe(401); expect(auth).toHaveBeenCalled(); expect(findOne).not.toHaveBeenCalled(); noSideEffects();
});
test('another signed-in owner receives 404 and cannot cause a private activity to be exported into public Lumi storage', async () => {
  const response = await request(app).get(`/api/create/debug/lumi-test/${quizId}?owner=${owner}`).set('x-synthetic-user', foreign);
  expect(response.status).toBe(404);
  expect(findOne).toHaveBeenCalledWith({ _id: quizId, createdBy: foreign }); noSideEffects();
});
test.each(['not-an-id', 'f'.repeat(23), 'g'.repeat(24)])('invalid quiz ID %s is rejected before a model query or file operation', async id => {
  const response = await request(app).get(`/api/create/debug/lumi-test/${id}`).set('x-synthetic-user', owner);
  expect(response.status).toBe(404); expect(findOne).not.toHaveBeenCalled(); noSideEffects();
});
