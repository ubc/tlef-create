import { createHash } from 'node:crypto';
import { describe, expect, jest, test } from '@jest/globals';
import { createAudioNarrationPreviewToken, verifyAudioNarrationPreviewToken, createAudioNarrationPreviewAssetResolver,
  createAudioNarrationPreviewURLs } from '../../services/audioNarrationPreviewAssets.js';
import { normalizeAudioNarrationText } from '../../services/audioNarrationContracts.js';
const sha = value => createHash('sha256').update(value).digest('hex');
const text = normalizeAudioNarrationText('A synthetic course recap.');
const bytes = Buffer.from('Synthetic reader-returned immutable audio bytes; auth contract only.');
const claims = { userId: '507f1f77bcf86cd799439012', quizId: '507f1f77bcf86cd799439011', questionId: '507f1f77bcf86cd799439010',
  receiptId: 'a'.repeat(32), scriptSHA256: sha(text), audioSHA256: sha(bytes) };
const now = 12345000;
function fixture() {
  const question = { _id: claims.questionId, type: 'audio', content: { narrationText: text, audioSynthesisReceiptId: claims.receiptId } };
  const readQuestion = jest.fn(async () => question), readSnapshots = jest.fn(async () => []);
  const result = { receiptId: claims.receiptId, bytes, asset: { mime: 'audio/wav', sha256: sha(bytes), metadata: { scriptSHA256: sha(text) } } };
  const readAudio = jest.fn(async () => result);
  return { question, readQuestion, readSnapshots, readAudio, result,
    token: createAudioNarrationPreviewToken(claims, { now }), resolve: createAudioNarrationPreviewAssetResolver({ readQuestion, readSnapshots, readAudio }) };
}
describe('generated Audio opaque-player asset authorization', () => {
  test('capability purpose, exact route receipt, owner/question/script/digest and short expiration are bound', () => {
    const token = createAudioNarrationPreviewToken(claims, { now, ttlSeconds: 5 });
    expect(verifyAudioNarrationPreviewToken(token, claims, { now: now + 4999 })).toMatchObject(claims);
    expect(verifyAudioNarrationPreviewToken(token, claims, { now: now + 5000 })).toBeNull();
    expect(verifyAudioNarrationPreviewToken(token, claims, { now: NaN })).toBeNull();
    expect(verifyAudioNarrationPreviewToken(token + '.extra', claims, { now })).toBeNull();
    const parts = token.split('.'); parts[0] = Buffer.from(JSON.stringify({ ...claims, purpose: 'h5p-media-v1', expiresAt: now + 5000 })).toString('base64url');
    expect(verifyAudioNarrationPreviewToken(parts.join('.'), claims, { now })).toBeNull();
  });
  test.each(Object.keys(claims))('a different expected %s cannot use an otherwise valid capability', field => {
    const token = createAudioNarrationPreviewToken(claims, { now });
    expect(verifyAudioNarrationPreviewToken(token, { [field]: 'different' }, { now })).toBeNull();
  });
  test.each([0, -1, 301, 1.5])('unsupported token lifetime %s is refused', ttlSeconds => {
    expect(() => createAudioNarrationPreviewToken(claims, { now, ttlSeconds })).toThrow();
  });
  test('expired or tampered tokens cause zero question, snapshot and file reads', async () => {
    const f = fixture(); await expect(f.resolve(f.token + 'tampered', {}, { now })).rejects.toMatchObject({ status: 403 });
    await expect(f.resolve(f.token, {}, { now: now + 300000 })).rejects.toMatchObject({ status: 403 });
    expect(f.readQuestion).not.toHaveBeenCalled(); expect(f.readSnapshots).not.toHaveBeenCalled(); expect(f.readAudio).not.toHaveBeenCalled();
  });
  test('current owned question is checked before the private reader; its scope is never taken from a URL path', async () => {
    const f = fixture(), result = await f.resolve(f.token, { receiptId: claims.receiptId }, { now });
    expect(result.bytes).toBe(bytes); expect(result.mime).toBe('audio/wav'); expect(f.readSnapshots).not.toHaveBeenCalled();
    expect(f.readAudio).toHaveBeenCalledWith({ owner: claims.userId, scopeKind: 'quiz', scopeId: claims.quizId,
      receiptId: claims.receiptId, scriptSHA256: claims.scriptSHA256 });
  });
  test.each(['unpublished', 'changed-script', 'different-receipt', 'different-type'])('%s without an owned export snapshot cannot read private files', async change => {
    const f = fixture();
    if (change === 'unpublished') f.readQuestion.mockResolvedValue(null);
    else if (change === 'changed-script') f.question.content.narrationText = normalizeAudioNarrationText('Changed content.');
    else if (change === 'different-receipt') f.question.content.audioSynthesisReceiptId = 'b'.repeat(32);
    else f.question.type = 'dictation';
    await expect(f.resolve(f.token, {}, { now })).rejects.toMatchObject({ status: 404 });
    expect(f.readAudio).not.toHaveBeenCalled();
  });
  test('an owned immutable Canvas snapshot can retain the original published audio after a later question edit', async () => {
    const f = fixture(), snapshot = structuredClone(f.question);
    f.question.content.narrationText = normalizeAudioNarrationText('A later edited narration.');
    f.readSnapshots.mockResolvedValue([snapshot]);
    await expect(f.resolve(f.token, {}, { now })).resolves.toMatchObject({ sha256: claims.audioSHA256 });
    expect(f.readAudio).toHaveBeenCalledTimes(1);
  });
  test('a missing/corrupted file or changed private receipt is never replaced by synthesis', async () => {
    const f = fixture(); f.readAudio.mockRejectedValueOnce(Object.assign(new Error('Missing file'), { code: 'AUDIO_SYNTHESIS_STORAGE' }));
    await expect(f.resolve(f.token, {}, { now })).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_STORAGE' });
    f.result.receiptId = 'b'.repeat(32);
    await expect(f.resolve(f.token, {}, { now })).rejects.toMatchObject({ status: 404 });
  });
  test('URL projection signs generated assets and leaves owned template files to their own projection', () => {
    const path = 'audio/verified.wav', document = { packaging: { mediaAssets: [{ path, questionId: claims.questionId,
      receiptId: claims.receiptId, scriptSHA256: claims.scriptSHA256, sha256: claims.audioSHA256 }, { path: 'media/template.png' }] } };
    const urls = createAudioNarrationPreviewURLs(document, { owner: claims.userId, quizId: claims.quizId });
    expect(Object.keys(urls)).toEqual([path]); const url = new URL(urls[path], 'https://fixture.invalid');
    expect(url.pathname).toBe(`/api/create/h5p-preview/audio-assets/${claims.receiptId}/narration.wav`);
    expect(verifyAudioNarrationPreviewToken(url.searchParams.get('token'), claims)).toMatchObject(claims);
  });
});
