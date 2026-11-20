import { createHmac, timingSafeEqual } from 'node:crypto';
import Quiz from '../models/Quiz.js';
import Question from '../models/Question.js';
import { IFRAME_TEXT_TYPE, normalizeIFrameTextContent } from './iframeTextContracts.js';
import { buildIFrameTextAsset, verifyTypedIFrameAssets } from './iframeTextDocumentService.js';

const purpose = 'h5p-owned-iframe-text-v1';
const fields = ['userId', 'quizId', 'questionId', 'contentId', 'fileSHA256'];
const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/u.test(value);
const failure = (status, message) => Object.assign(new Error(message), { code: 'IFRAME_TEXT_PREVIEW_ASSET', status });
const sign = value => createHmac('sha256', process.env.H5P_PREVIEW_SIGNING_SECRET
  || process.env.SESSION_SECRET || 'tlef-create-local-preview-secret').update(`${purpose}:${value}`).digest('base64url');
function valid(claims) {
  return ['userId', 'quizId', 'questionId'].every(field => id(claims?.[field]))
    && /^(?:text|mixed|lti)-[a-f0-9]{24}$/u.test(claims?.contentId || '')
    && /^[a-f0-9]{64}$/u.test(claims?.fileSHA256 || '')
    && (claims.contentId.startsWith('text-') ? claims.contentId === `text-${claims.quizId}`
      : claims.contentId === `mixed-${claims.questionId}` || claims.contentId === `lti-${claims.questionId}`);
}
export function createIFrameTextPreviewToken(claims, { now = Date.now(), ttlSeconds = 300 } = {}) {
  if (!valid(claims) || !Number.isSafeInteger(now) || !Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 300) {
    throw failure(400, 'Provide the exact owned reading preview scope.');
  }
  // A compact, versioned array keeps the entire local scalar source below the
  // native runtime's 500-character TXT bound. The HMAC separates its purpose.
  const payload = Buffer.from(JSON.stringify([1, ...fields.map(field => claims[field]), now + ttlSeconds * 1000])).toString('base64url');
  return `${payload}.${sign(payload)}`;
}
export function verifyIFrameTextPreviewToken(token, expected = {}, { now = Date.now() } = {}) {
  if (typeof token !== 'string' || token.length > 390 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u.test(token)
    || !Number.isSafeInteger(now)) return null;
  const [payload, signature] = token.split('.'), actual = Buffer.from(signature), correct = Buffer.from(sign(payload));
  if (actual.length !== correct.length || !timingSafeEqual(actual, correct)) return null;
  let values; try { values = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
  if (!Array.isArray(values) || values.length !== 7 || values[0] !== 1) return null;
  const claims = Object.fromEntries(fields.map((field, index) => [field, values[index + 1]]));
  claims.expiresAt = values[6];
  if (!valid(claims) || !Number.isSafeInteger(claims.expiresAt) || claims.expiresAt <= now
    || claims.expiresAt > now + 300000 || fields.some(field => expected[field] !== undefined && expected[field] !== claims[field])) return null;
  return claims;
}
export function projectIFrameTextPreviewDocument(document, { owner, quizId, contentId, ...options } = {}) {
  const { assets, slots } = verifyTypedIFrameAssets(document);
  if (!assets.length) return document;
  const sources = new Map(assets.map(asset => {
    const token = createIFrameTextPreviewToken({ userId: String(owner), quizId: String(quizId), questionId: asset.questionId,
      contentId: String(contentId), fileSHA256: asset.sha256 }, options);
    const source = `iframe-text/${token}/reading-${asset.sha256}.txt`;
    if (source.length > 500) throw failure(422, 'The private reading source exceeds its native bound.');
    return [asset.path, source];
  }));
  // Only parameters are projected; typed immutable bytes retain Buffer identity
  // for downstream media preparation. Never search/replace arbitrary strings.
  const result = { ...document, parameters: structuredClone(document.parameters) };
  for (const slot of slots) {
    let parent = result.parameters;
    for (const key of slot.pointer.slice(0, -1)) parent = parent[key];
    parent[slot.pointer.at(-1)] = sources.get(slot.source);
  }
  return result;
}
async function publishedQuestion(claims) {
  if (!await Quiz.exists({ _id: claims.quizId, createdBy: claims.userId, questions: claims.questionId })) return null;
  // Strict content validation needs persisted plain fields, not hydrated
  // nested getters exposing every declared (including undefined) schema path.
  return Question.findOne({ _id: claims.questionId, quiz: claims.quizId, createdBy: claims.userId, type: IFRAME_TEXT_TYPE }).select('type content').lean();
}
async function exportedQuestions(claims) {
  const quiz = await Quiz.findOne({ _id: claims.quizId, createdBy: claims.userId }).select('exports');
  return (quiz?.exports || []).flatMap(entry => entry.canvasExport?.mixedActivitySnapshot?.questions || []);
}
function matches(question, claims) {
  if (question?.type !== IFRAME_TEXT_TYPE || String(question._id) !== claims.questionId) return null;
  try {
    const content = normalizeIFrameTextContent(question.content);
    if (content.readingText !== question.content.readingText) return null;
    const asset = buildIFrameTextAsset(content, { questionId: claims.questionId });
    return asset.sha256 === claims.fileSHA256 ? asset : null;
  } catch { return null; }
}
/** Re-derive bytes from an exact current owned question or owned immutable
 * Canvas snapshot. A token never grants access to an arbitrary filesystem path. */
export function createIFrameTextPreviewAssetResolver({ readQuestion = publishedQuestion, readSnapshots = exportedQuestions } = {}) {
  return async function resolveIFrameTextPreviewAsset(token, expected = {}, options = {}) {
    const claims = verifyIFrameTextPreviewToken(token, expected, options);
    if (!claims) throw failure(403, 'Reading access expired or invalid. Reopen Preview.');
    const current = await readQuestion(claims);
    let asset = matches(current, claims);
    if (!asset) for (const question of await readSnapshots(claims)) { asset = matches(question, claims); if (asset) break; }
    if (!asset) throw failure(404, 'The saved reading no longer matches this preview.');
    // No awaited work after the final owned-record comparison: the returned
    // UTF-8 body is derived solely from that exact saved value.
    if (!verifyIFrameTextPreviewToken(token, expected, options)) throw failure(403, 'Reading access expired. Reopen Preview.');
    return { bytes: asset.bytes, mime: asset.mime, sha256: asset.sha256 };
  };
}
export const resolveIFrameTextPreviewAsset = createIFrameTextPreviewAssetResolver();
