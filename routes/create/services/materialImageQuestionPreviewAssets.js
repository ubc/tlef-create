import { createHmac, timingSafeEqual } from 'node:crypto';
import Quiz from '../models/Quiz.js';
import Question from '../models/Question.js';
import { readMaterialImageQuestionSnapshot } from './materialImageQuestionGenerationService.js';

const purpose = 'material-image-question-preview-v1';
const fields = ['userId', 'quizId', 'questionId', 'receiptId', 'sha256'];
const fail = (status, message) => Object.assign(new Error(message), { status, code: 'MATERIAL_IMAGE_PREVIEW' });
const sign = value => createHmac('sha256', process.env.H5P_PREVIEW_SIGNING_SECRET || process.env.SESSION_SECRET
  || 'tlef-create-local-preview-secret').update(`${purpose}:${value}`).digest('base64url');
function valid(claims) {
  return ['userId', 'quizId', 'questionId'].every(key => /^[a-f0-9]{24}$/u.test(claims?.[key] || ''))
    && /^[a-f0-9]{32}$/u.test(claims?.receiptId || '') && /^[a-f0-9]{64}$/u.test(claims?.sha256 || '');
}
export function createMaterialImageQuestionPreviewToken(claims, { now = Date.now(), ttlSeconds = 300 } = {}) {
  if (!valid(claims) || !Number.isSafeInteger(now) || !Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 300) throw fail(400, 'Choose an owned saved visual question.');
  const value = Buffer.from(JSON.stringify({ purpose, ...Object.fromEntries(fields.map(key => [key, claims[key]])), expiresAt: now + ttlSeconds * 1000 })).toString('base64url');
  return `${value}.${sign(value)}`;
}
export function verifyMaterialImageQuestionPreviewToken(token, expected = {}, { now = Date.now() } = {}) {
  if (typeof token !== 'string' || token.length > 2000 || !Number.isSafeInteger(now)) return null;
  const [value, signature, extra] = token.split('.');
  if (!value || !signature || extra) return null;
  const actual = Buffer.from(signature), correct = Buffer.from(sign(value));
  if (actual.length !== correct.length || !timingSafeEqual(actual, correct)) return null;
  let claims; try { claims = JSON.parse(Buffer.from(value, 'base64url').toString()); } catch { return null; }
  return claims.purpose === purpose && valid(claims) && Number.isSafeInteger(claims.expiresAt)
    && claims.expiresAt > now && claims.expiresAt <= now + 300000
    && fields.every(key => expected[key] === undefined || expected[key] === claims[key]) ? claims : null;
}
async function readQuestions(claims) {
  const quiz = await Quiz.findOne({ _id: claims.quizId, createdBy: claims.userId }).select('questions exports');
  if (!quiz) return [];
  const current = quiz.questions.some(id => String(id) === claims.questionId)
    ? await Question.findOne({ _id: claims.questionId, quiz: claims.quizId, createdBy: claims.userId }) : null;
  return [current, ...(quiz.exports || []).flatMap(entry => entry.canvasExport?.mixedActivitySnapshot?.questions || [])].filter(Boolean);
}
export function createMaterialImageQuestionPreviewResolver({ findQuestions = readQuestions,
  readSnapshot = readMaterialImageQuestionSnapshot } = {}) {
  return async (token, expected = {}, options = {}) => {
    const claims = verifyMaterialImageQuestionPreviewToken(token, expected, options);
    if (!claims) throw fail(403, 'Image access expired. Reopen Preview.');
    const question = (await findQuestions(claims)).find(item => String(item._id) === claims.questionId
      && item.type === 'multiple-choice' && item.content?.materialImage?.generationReceiptId === claims.receiptId
      && item.content.materialImage.sha256 === claims.sha256);
    if (!question) throw fail(404, 'The saved image question is unavailable.');
    const saved = await readSnapshot({ owner: claims.userId, scopeKind: 'quiz', scopeId: claims.quizId,
      content: question.content, question: question.toObject?.() || question });
    if (saved.sha256 !== claims.sha256 || saved.receiptId !== claims.receiptId) throw fail(404, 'The saved image no longer matches the question.');
    return { bytes: saved.bytes, sha256: saved.sha256, mime: saved.image.mime };
  };
}
export const resolveMaterialImageQuestionPreviewAsset = createMaterialImageQuestionPreviewResolver();
export function createMaterialImageQuestionPreviewURLs(document, { owner, quizId,
  basePath = '/api/create/h5p-preview/material-image-assets' }) {
  return Object.fromEntries((document.packaging?.mediaAssets || []).filter(asset => asset.materialImageReceiptId).map(asset => {
    const token = createMaterialImageQuestionPreviewToken({ userId: String(owner), quizId: String(quizId), questionId: asset.questionId,
      receiptId: asset.materialImageReceiptId, sha256: asset.sha256 });
    return [asset.path, `${basePath}/${asset.materialImageReceiptId}/image?token=${encodeURIComponent(token)}`];
  }));
}
