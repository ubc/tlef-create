import { createHash } from 'node:crypto';
import { describe, expect, jest, test } from '@jest/globals';
import { createAudioNarrationDocumentService } from '../../services/audioNarrationDocumentService.js';
import { normalizeAudioNarrationText } from '../../services/audioNarrationContracts.js';
import { AUDIO_AI_VOICE_DISCLOSURE } from '../../services/audioSynthesisService.js';

const sha = value => createHash('sha256').update(value).digest('hex');
const scope = { owner: '507f1f77bcf86cd799439012', scopeKind: 'authoring-session', scopeId: '507f1f77bcf86cd799439011' };
const receiptId = 'a'.repeat(32);
const narrationText = normalizeAudioNarrationText('Glideleaf uses Glidelux as its energy input. 中文与 café 🌿。');
function wav() {
  const bytes = Buffer.alloc(44 + 4800 * 2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(24000, 24); bytes.writeUInt32LE(48000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40); bytes.writeInt16LE(1200, 44); return bytes;
}
function fixture() {
  const bytes = wav();
  const result = { receiptId, bytes, asset: { sha256: sha(bytes), bytes: bytes.length, mime: 'audio/wav',
    metadata: { scriptSHA256: sha(narrationText), aiGeneratedVoice: true, disclosure: AUDIO_AI_VOICE_DISCLOSURE } } };
  const readAudio = jest.fn(async query => {
    expect(query).toMatchObject({ ...scope, receiptId, scriptSHA256: sha(narrationText) });
    return result;
  });
  const service = createAudioNarrationDocumentService({ readAudio });
  return { bytes, result, readAudio, service, build: () => service.buildReferenceDocument({ ...scope,
    content: { narrationText, audioSynthesisReceiptId: receiptId }, title: 'Course listening recap' }) };
}

describe('owned generated Audio native document checkpoints', () => {
  test('the checkpoint is JSON-only and materialization re-resolves owned bytes without mutating it', async () => {
    const f = fixture(), document = await f.build(), checkpoint = JSON.stringify(document);
    expect(checkpoint).not.toContain('"type":"Buffer"'); expect(checkpoint).not.toContain(narrationText);
    expect(checkpoint).not.toContain(scope.owner); expect(checkpoint).not.toContain('uploads');
    const restored = JSON.parse(checkpoint), materialized = await f.service.materializeDocument(restored, scope);
    expect(f.readAudio).toHaveBeenCalledTimes(2); expect(JSON.stringify(restored)).toBe(checkpoint);
    expect(materialized.parameters).toMatchObject({ playerMode: 'full', controls: true, autoplay: false, fitToWrapper: true });
    expect(materialized.packaging.mediaAssets).toHaveLength(1);
    const asset = materialized.packaging.mediaAssets[0]; expect(asset.bytes.equals(f.bytes)).toBe(true);
    expect(asset.path).toBe(restored.parameters.files[0].path); expect(asset.sha256).toBe(sha(f.bytes));
    asset.bytes[44] ^= 1; expect(asset.bytes.equals(f.bytes)).toBe(false);
  });
  test('quiz scope is independently admitted and passed unchanged to the reader', async () => {
    const f = fixture(), quizScope = { ...scope, scopeKind: 'quiz' };
    f.readAudio.mockImplementation(async query => { expect(query).toMatchObject(quizScope); return f.result; });
    const document = await f.service.buildReferenceDocument({ ...quizScope, title: 'Quiz listening',
      content: { narrationText, audioSynthesisReceiptId: receiptId } });
    await f.service.materializeDocument(document, quizScope); expect(f.readAudio).toHaveBeenCalledTimes(2);
  });
  test.each(['scopeKind', 'scopeId', 'receiptId', 'audioBytes', 'audioSHA256', 'scriptSHA256', 'version'])('changed %s reference is refused or fails owned binding', async field => {
    const f = fixture(), document = await f.build(), reference = document.packaging.generatedAudio;
    reference[field] = field === 'audioBytes' ? reference[field] + 1 : 'invalid';
    await expect(f.service.materializeDocument(document, scope)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_DOCUMENT' });
  });
  test.each([
    document => { document.parameters.autoplay = true; },
    document => { document.parameters.files[0].path = 'https://unowned.invalid/fake.wav'; },
    document => { document.parameters.files.push({ path: 'audio/extra.wav', mime: 'audio/wav' }); },
    document => { document.metadata.title = '<img src=x>'; },
    document => { document.metadata.mainLibrary = 'H5P.Video'; },
    document => { document.packaging.mediaAssets = [{ path: 'audio/fake.wav' }]; },
    document => { document.packaging.generatedAudio.owner = scope.owner; },
    document => { document.library = 'H5P.Audio 1.4'; }
  ])('changed native parameters, metadata or supplied media cannot bypass materialization (%#)', async mutate => {
    const f = fixture(), document = await f.build(); mutate(document);
    await expect(f.service.materializeDocument(document, scope)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_DOCUMENT' });
    expect(f.readAudio).toHaveBeenCalledTimes(1);
  });
  test('missing, foreign or changed saved audio is never replaced by a synthesis call', async () => {
    const f = fixture(), document = await f.build();
    f.readAudio.mockRejectedValueOnce(Object.assign(new Error('Owned asset was not found'), { code: 'AUDIO_SYNTHESIS_NOT_FOUND' }));
    await expect(f.service.materializeDocument(document, scope)).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_NOT_FOUND' });
    f.result.bytes[44] ^= 1;
    await expect(f.service.materializeDocument(document, scope)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_DOCUMENT' });
  });
  test('uncanonical text, pending drafts and unowned IDs fail before reading private files', async () => {
    const f = fixture();
    for (const content of [{ narrationText: 'No disclosure', audioSynthesisReceiptId: receiptId }, { narrationText },
      { narrationText, audioSynthesisReceiptId: receiptId, path: 'audio/fake.wav' }]) {
      await expect(f.service.buildReferenceDocument({ ...scope, title: 'Audio', content })).rejects.toThrow();
    }
    await expect(f.service.buildReferenceDocument({ ...scope, owner: 'not-an-owner', title: 'Audio',
      content: { narrationText, audioSynthesisReceiptId: receiptId } })).rejects.toThrow();
    expect(f.readAudio).not.toHaveBeenCalled();
  });
  test('a caller cannot substitute another owner even when a reference scope is unchanged', async () => {
    const f = fixture(), document = await f.build(), foreignOwner = '507f1f77bcf86cd799439013';
    f.readAudio.mockImplementation(async query => {
      expect(query.owner).toBe(foreignOwner);
      throw Object.assign(new Error('Owned audio was not found'), { code: 'AUDIO_SYNTHESIS_NOT_FOUND' });
    });
    await expect(f.service.materializeDocument(document, { ...scope, owner: foreignOwner })).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_NOT_FOUND' });
  });
  test('NFC expansion cannot create a checkpoint whose title fails its own read boundary', async () => {
    const f = fixture();
    await expect(f.service.buildReferenceDocument({ ...scope, title: '\u0958'.repeat(200),
      content: { narrationText, audioSynthesisReceiptId: receiptId } })).rejects.toThrow('normalized characters');
    expect(f.readAudio).not.toHaveBeenCalled();
  });
});
