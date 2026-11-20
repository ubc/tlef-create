import { createHmac } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, test } from '@jest/globals';
import { createH5PMediaToken, verifyH5PMediaToken } from '../../utils/h5pMediaToken.js';

const originalSecret = process.env.H5P_PREVIEW_SIGNING_SECRET;
const secret = 'synthetic-private-media-unit-secret';
const now = 1700000000000;
const claims = {
  userId: '111111111111111111111111', quizId: '222222222222222222222222',
  questionId: '333333333333333333333333', versionId: '444444444444444444444444',
  versionDigest: 'a'.repeat(64), assetPath: 'images/card-one.png'
};
const signedPayload = value => {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
  const signature = createHmac('sha256', secret).update(`h5p-media-v1:${payload}`).digest('base64url');
  return `${payload}.${signature}`;
};
beforeEach(() => { process.env.H5P_PREVIEW_SIGNING_SECRET = secret; });
afterAll(() => {
  if (originalSecret === undefined) delete process.env.H5P_PREVIEW_SIGNING_SECRET;
  else process.env.H5P_PREVIEW_SIGNING_SECRET = originalSecret;
});

describe('private H5P media capability tokens', () => {
  test('accepts the exact bound asset and rejects its expiry boundary', () => {
    const token = createH5PMediaToken(claims, { now, ttlSeconds: 60 });
    expect(verifyH5PMediaToken(token, claims, { now: now + 59999 })).toEqual({
      ...claims, purpose: 'h5p-media-v1', expiresAt: now + 60000
    });
    expect(verifyH5PMediaToken(token, claims, { now: now + 60000 })).toBeNull();
    expect(verifyH5PMediaToken(token, claims, { now: now + 60001 })).toBeNull();
  });
  test('uses a five-minute default lifetime', () => {
    const token = createH5PMediaToken(claims, { now });
    expect(verifyH5PMediaToken(token, claims, { now: now + 299999 })).not.toBeNull();
    expect(verifyH5PMediaToken(token, claims, { now: now + 300000 })).toBeNull();
  });
  test.each(Object.keys(claims))('cannot be reused for another %s binding', field => {
    const token = createH5PMediaToken(claims, { now });
    const different = field === 'assetPath' ? 'images/card-two.png'
      : field === 'versionDigest' ? 'b'.repeat(64) : '555555555555555555555555';
    expect(verifyH5PMediaToken(token, { ...claims, [field]: different }, { now })).toBeNull();
  });
  test.each(Object.keys(claims))('rejects a correctly signed token missing its %s claim', field => {
    const incomplete = { ...claims, purpose: 'h5p-media-v1', expiresAt: now + 10000 };
    delete incomplete[field];
    expect(verifyH5PMediaToken(signedPayload(incomplete), {}, { now })).toBeNull();
  });
  test.each([...Object.keys(claims), 'expiresAt'])('changing authenticated %s without a new MAC is refused', field => {
    const token = createH5PMediaToken(claims, { now });
    const [payload, signature] = token.split('.');
    const changed = JSON.parse(Buffer.from(payload, 'base64url'));
    changed[field] = field === 'expiresAt' ? now + 900000 : `${changed[field]}-tampered`;
    const forged = `${Buffer.from(JSON.stringify(changed)).toString('base64url')}.${signature}`;
    expect(verifyH5PMediaToken(forged, {}, { now })).toBeNull();
  });
  test.each(['h5p-preview-v1', 'h5p-download-v1', '', undefined])('refuses a correctly signed token with the wrong purpose %s', purpose => {
    expect(verifyH5PMediaToken(signedPayload({ ...claims, purpose, expiresAt: now + 10000 }), claims, { now })).toBeNull();
  });
  test.each([
    { userId: 'owner' }, { quizId: '' }, { questionId: '3'.repeat(23) }, { versionId: 'g'.repeat(24) },
    { versionDigest: 'a'.repeat(63) }, { versionDigest: 'G'.repeat(64) }, { assetPath: '' },
    { assetPath: 42 }, { expiresAt: 'later' }, { expiresAt: null }
  ])('rejects malformed authenticated claims %j', change => {
    expect(verifyH5PMediaToken(signedPayload({ ...claims, purpose: 'h5p-media-v1', expiresAt: now + 10000, ...change }), {}, { now })).toBeNull();
  });
  test.each([null, '', 'payload', '.signature', 'payload.', 'a.b.extra'])('rejects malformed token framing %s', token => {
    expect(verifyH5PMediaToken(token, {}, { now })).toBeNull();
  });
  test('refuses malformed JSON, a changed signature and a token signed under a different secret', () => {
    const payload = Buffer.from('{broken-json').toString('base64url');
    const signature = createHmac('sha256', secret).update(`h5p-media-v1:${payload}`).digest('base64url');
    expect(verifyH5PMediaToken(`${payload}.${signature}`, {}, { now })).toBeNull();
    const token = createH5PMediaToken(claims, { now });
    expect(verifyH5PMediaToken(`${token.slice(0, -1)}!`, claims, { now })).toBeNull();
    process.env.H5P_PREVIEW_SIGNING_SECRET = 'different-synthetic-unit-secret';
    expect(verifyH5PMediaToken(token, claims, { now })).toBeNull();
  });
});
