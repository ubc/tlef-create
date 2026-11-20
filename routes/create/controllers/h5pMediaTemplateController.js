import express from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { successResponse, errorResponse } from '../utils/responseFormatter.js';
import { listMediaTemplateSources, listMediaTemplates, pinMediaTemplate,
  resolveMediaActivityVersion, mediaVersionSummary } from '../services/h5pMediaVersionService.js';

const router = express.Router();
router.use(authenticateToken);
const action = handler => async (req, res, next) => {
  try { await handler(req, res); }
  catch (error) {
    if (error.code?.startsWith('H5P_MEDIA_')) return errorResponse(res, error.message, error.code, error.status || 422);
    next(error);
  }
};
const scope = req => ({ owner: String(req.user.id), quizId: req.params.quizId });
router.get('/:quizId/media-template-sources', action(async (req, res) => {
  return successResponse(res, { contents: await listMediaTemplateSources({ ...scope(req), type: req.query.type }) });
}));
router.get('/:quizId/media-templates', action(async (req, res) => {
  return successResponse(res, { templates: await listMediaTemplates({ ...scope(req), type: req.query.type }) });
}));
router.post('/:quizId/media-templates/pin', action(async (req, res) => {
  if (!req.body || Object.keys(req.body).some(key => !['contentId', 'requestId', 'type'].includes(key))) {
    return errorResponse(res, 'Choose an owned saved template.', 'H5P_MEDIA_INPUT', 400);
  }
  const template = await pinMediaTemplate({ ...scope(req), contentId: req.body.contentId, requestId: req.body.requestId, type: req.body.type });
  return successResponse(res, { template: mediaVersionSummary(template) }, 'Media template fixed for this Learning Object.', 201);
}));
router.get('/:quizId/media-activities/:versionId', action(async (req, res) => {
  const activity = await resolveMediaActivityVersion(req.params.versionId, scope(req));
  return successResponse(res, { activity: mediaVersionSummary(activity) });
}));
export default router;
