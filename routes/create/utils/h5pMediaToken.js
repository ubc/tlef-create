import crypto from 'node:crypto';

const fields = ['userId', 'quizId', 'questionId', 'versionId', 'versionDigest', 'assetPath'];
const sign = value => crypto.createHmac('sha256', process.env.H5P_PREVIEW_SIGNING_SECRET
  || process.env.SESSION_SECRET || 'tlef-create-local-preview-secret').update(`h5p-media-v1:${value}`).digest('base64url');
export function createH5PMediaToken(claims, options = {}) {
  const payload = Buffer.from(JSON.stringify({ purpose: 'h5p-media-v1',
    ...Object.fromEntries(fields.map(field => [field, String(claims[field])])),
    expiresAt: (options.now ?? Date.now()) + (options.ttlSeconds ?? 300) * 1000 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}
export function verifyH5PMediaToken(token, expected = {}, options = {}) {
  const [payload, signature, extra] = String(token || '').split('.');
  if (!payload || !signature || extra) return null;
  const actual = Buffer.from(signature), correct = Buffer.from(sign(payload));
  if (actual.length !== correct.length || !crypto.timingSafeEqual(actual, correct)) return null;
  let claims;
  try { claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
  if (claims.purpose !== 'h5p-media-v1' || !Number.isFinite(claims.expiresAt) || claims.expiresAt <= (options.now ?? Date.now())) return null;
  if (fields.some(field => typeof claims[field] !== 'string' || !claims[field]
    || expected[field] !== undefined && claims[field] !== String(expected[field]))) return null;
  if (!['userId', 'quizId', 'questionId', 'versionId'].every(field => /^[a-f0-9]{24}$/i.test(claims[field]))
    || !/^[a-f0-9]{64}$/.test(claims.versionDigest)) return null;
  return claims;
}
