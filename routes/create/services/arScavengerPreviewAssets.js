import { createHmac, timingSafeEqual } from 'node:crypto';
import Quiz from '../models/Quiz.js';
import Question from '../models/Question.js';
import { readMediaAsset } from './h5pMediaVersionService.js';
import { safeArContentPath } from './arScavengerAssetClosure.js';

const purpose = 'h5p-owned-ar-closure-v1';
const keys = ['userId', 'quizId', 'questionId', 'versionId', 'versionDigest'];
const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/u.test(value);
const valid = claims => keys.slice(0, 4).every(key => id(claims?.[key])) && /^[a-f0-9]{64}$/u.test(claims?.versionDigest || '');
const fail = status => { throw Object.assign(new Error('The saved AR resource is unavailable. Reopen Preview.'), { code: 'AR_PREVIEW_ASSET', status }); };
const sign = value => createHmac('sha256', process.env.H5P_PREVIEW_SIGNING_SECRET || process.env.SESSION_SECRET
  || 'tlef-create-local-preview-secret').update(`${purpose}:${value}`).digest('base64url');

export function createArScavengerPreviewToken(claims, { now = Date.now(), ttlSeconds = 300 } = {}) {
  if (!valid(claims) || !Number.isSafeInteger(now) || !Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 300) fail(400);
  const payload = Buffer.from(JSON.stringify([1, ...keys.map(key => claims[key]), now + ttlSeconds * 1000])).toString('base64url');
  return `${payload}.${sign(payload)}`;
}
export function verifyArScavengerPreviewToken(token, expected = {}, { now = Date.now() } = {}) {
  if (typeof token !== 'string' || token.length > 600 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u.test(token) || !Number.isSafeInteger(now)) return null;
  const [payload, signature] = token.split('.'), actual = Buffer.from(signature), correct = Buffer.from(sign(payload));
  if (actual.length !== correct.length || !timingSafeEqual(actual, correct)) return null;
  let values; try { values = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
  if (!Array.isArray(values) || values.length !== 7 || values[0] !== 1) return null;
  const claims = Object.fromEntries(keys.map((key, index) => [key, values[index + 1]]));
  claims.expiresAt = values[6];
  if (!valid(claims) || !Number.isSafeInteger(claims.expiresAt) || claims.expiresAt <= now || claims.expiresAt > now + 300000
    || keys.some(key => expected[key] !== undefined && claims[key] !== String(expected[key]))) return null;
  return claims;
}

/** The capability belongs in the directory, so relative glTF image requests
 * keep it. Every requested file must still belong to the immutable closure. */
export function createArScavengerPreviewURLs(document, { owner, quizId, basePath = '/api/create/h5p-preview/ar-assets', ...options } = {}) {
  const binding = document.packaging?.arPreviewBinding;
  if (!binding) return {};
  const token = createArScavengerPreviewToken({ userId: String(owner), quizId: String(quizId),
    questionId: binding.questionId, versionId: binding.versionId, versionDigest: binding.versionDigest }, options);
  return Object.fromEntries((document.packaging.arAssets || []).map(asset => {
    if (!safeArContentPath(asset.path)) fail(422);
    return [asset.path, `${basePath}/${binding.versionId}/${token}/${asset.path.split('/').map(encodeURIComponent).join('/')}`];
  }));
}

async function currentOrPublished(claims) {
  const current = await Question.exists({ _id: claims.questionId, quiz: claims.quizId, createdBy: claims.userId,
    type: 'ar-scavenger', 'content.nativeActivityVersionId': claims.versionId });
  if (current && await Quiz.exists({ _id: claims.quizId, createdBy: claims.userId, questions: claims.questionId })) return true;
  const quiz = await Quiz.findOne({ _id: claims.quizId, createdBy: claims.userId }).select('exports');
  return Boolean(quiz?.exports?.some(entry => entry.canvasExport?.mixedActivitySnapshot?.questions?.some(question =>
    String(question._id) === claims.questionId && question.type === 'ar-scavenger'
      && String(question.content?.nativeActivityVersionId) === claims.versionId)));
}
export function createArScavengerPreviewAssetResolver({ authorize = currentOrPublished, readAsset = readMediaAsset } = {}) {
  return async (token, { versionId, filename }, options = {}) => {
    const claims = verifyArScavengerPreviewToken(token, { versionId }, options);
    if (!claims || !safeArContentPath(filename)) fail(403);
    if (!await authorize(claims)) fail(404);
    const file = await readAsset({ versionId: claims.versionId, owner: claims.userId, quizId: claims.quizId,
      digest: claims.versionDigest, filename });
    if (!verifyArScavengerPreviewToken(token, { versionId }, options)) fail(403);
    return file;
  };
}
export const resolveArScavengerPreviewAsset = createArScavengerPreviewAssetResolver();
