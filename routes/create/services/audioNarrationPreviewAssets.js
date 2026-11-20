import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import Quiz from '../models/Quiz.js';
import Question from '../models/Question.js';
import { normalizeAudioNarrationContent } from './audioNarrationContracts.js';
import { readSynthesizedAudio } from './durableAudioSynthesisService.js';

const purpose = 'h5p-generated-audio-v1';
const fields = ['userId', 'quizId', 'questionId', 'receiptId', 'scriptSHA256', 'audioSHA256'];
const sha = value => createHash('sha256').update(value).digest('hex');
const sign = value => createHmac('sha256', process.env.H5P_PREVIEW_SIGNING_SECRET
  || process.env.SESSION_SECRET || 'tlef-create-local-preview-secret').update(`${purpose}:${value}`).digest('base64url');
const failure = (status, message) => Object.assign(new Error(message), { code: 'AUDIO_PREVIEW_ASSET', status });
function validClaims(claims) {
  return fields.every(field => typeof claims?.[field] === 'string')
    && ['userId', 'quizId', 'questionId'].every(field => /^[a-f0-9]{24}$/u.test(claims[field]))
    && /^[a-f0-9]{32}$/u.test(claims.receiptId)
    && ['scriptSHA256', 'audioSHA256'].every(field => /^[a-f0-9]{64}$/u.test(claims[field]));
}
export function createAudioNarrationPreviewToken(claims, { now = Date.now(), ttlSeconds = 300 } = {}) {
  if (!validClaims(claims) || !Number.isSafeInteger(now) || !Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 300) {
    throw failure(400, 'Provide one verified owned audio preview asset.');
  }
  const payload = Buffer.from(JSON.stringify({ purpose, ...Object.fromEntries(fields.map(field => [field, claims[field]])),
    expiresAt: now + ttlSeconds * 1000 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}
export function verifyAudioNarrationPreviewToken(token, expected = {}, { now = Date.now() } = {}) {
  if (typeof token !== 'string' || token.length > 2000 || !Number.isSafeInteger(now)) return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return null;
  const actual = Buffer.from(signature), correct = Buffer.from(sign(payload));
  if (actual.length !== correct.length || !timingSafeEqual(actual, correct)) return null;
  let claims;
  try { claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
  if (claims.purpose !== purpose || !validClaims(claims) || !Number.isSafeInteger(claims.expiresAt) || claims.expiresAt <= now
    || claims.expiresAt > now + 300000 || fields.some(field => expected[field] !== undefined && expected[field] !== claims[field])) return null;
  return claims;
}
function matches(question, claims) {
  if (question?.type !== 'audio' || String(question._id) !== claims.questionId) return false;
  try {
    const content = normalizeAudioNarrationContent(question.content, { strict: false });
    return content.audioSynthesisReceiptId === claims.receiptId && content.narrationText === question.content.narrationText
      && sha(content.narrationText) === claims.scriptSHA256;
  } catch { return false; }
}
async function publishedQuestion(claims) {
  if (!await Quiz.exists({ _id: claims.quizId, createdBy: claims.userId, questions: claims.questionId })) return null;
  return Question.findOne({ _id: claims.questionId, quiz: claims.quizId, createdBy: claims.userId, type: 'audio' }).select('type content');
}
async function exportedQuestions(claims) {
  const quiz = await Quiz.findOne({ _id: claims.quizId, createdBy: claims.userId }).select('exports');
  return (quiz?.exports || []).flatMap(entry => entry.canvasExport?.mixedActivitySnapshot?.questions || []);
}

/** The token alone cannot keep a deleted/unpublished question readable. A
 * current owned question or an owned saved Canvas snapshot must still bind the
 * exact script and receipt. Reading a range never bypasses this boundary. */
export function createAudioNarrationPreviewAssetResolver({ readQuestion = publishedQuestion, readSnapshots = exportedQuestions,
  readAudio = readSynthesizedAudio } = {}) {
  return async function resolveAudioNarrationPreviewAsset(token, expected = {}, options = {}) {
    const claims = verifyAudioNarrationPreviewToken(token, expected, options);
    if (!claims) throw failure(403, 'Audio access expired or invalid. Reopen Preview.');
    const current = await readQuestion(claims);
    if (!matches(current, claims) && !(await readSnapshots(claims)).some(question => matches(question, claims))) {
      throw failure(404, 'The saved Audio activity was not found.');
    }
    const result = await readAudio({ owner: claims.userId, scopeKind: 'quiz', scopeId: claims.quizId,
      receiptId: claims.receiptId, scriptSHA256: claims.scriptSHA256 });
    if (String(result?.receiptId) !== claims.receiptId || !Buffer.isBuffer(result.bytes)
      || result.asset?.mime !== 'audio/wav' || result.asset.sha256 !== claims.audioSHA256
      || result.asset.metadata?.scriptSHA256 !== claims.scriptSHA256 || sha(result.bytes) !== claims.audioSHA256) {
      throw failure(404, 'The saved Audio file no longer matches this preview.');
    }
    return { bytes: result.bytes, mime: 'audio/wav', sha256: claims.audioSHA256 };
  };
}
export const resolveAudioNarrationPreviewAsset = createAudioNarrationPreviewAssetResolver();

export function createAudioNarrationPreviewURLs(document, { owner, quizId, basePath = '/api/create/h5p-preview/audio-assets' }) {
  return Object.fromEntries((document.packaging?.mediaAssets || []).filter(asset => asset.receiptId !== undefined).map(asset => {
    const token = createAudioNarrationPreviewToken({ userId: String(owner), quizId: String(quizId), questionId: asset.questionId,
      receiptId: asset.receiptId, scriptSHA256: asset.scriptSHA256, audioSHA256: asset.sha256 });
    return [asset.path, `${basePath}/${asset.receiptId}/narration.wav?token=${encodeURIComponent(token)}`];
  }));
}
