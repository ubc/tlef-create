import { describe, expect, jest, test } from '@jest/globals';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { createAudioNarrationRevisionSourceResolver } from '../../services/authoring/audioNarrationRevisionSource.js';
import { createAudioNarrationDocumentService } from '../../services/audioNarrationDocumentService.js';
import { normalizeAudioNarrationText, AUDIO_NARRATION_CONTRACT_VERSION } from '../../services/audioNarrationContracts.js';
import { AUDIO_AI_VOICE_DISCLOSURE } from '../../services/audioSynthesisService.js';

const sha = value => createHash('sha256').update(value).digest('hex');
async function fixture() {
  const session = { _id: '1'.repeat(24), owner: '2'.repeat(24), currentVersionId: '3'.repeat(24) }, generationReceiptId = '4'.repeat(32), receiptId = '5'.repeat(32);
  const narrationText = normalizeAudioNarrationText('The owned course uses a synthetic definition, retained during this test.'), scriptSHA256 = sha(narrationText);
  const bytes = Buffer.alloc(44 + 9600); bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(24000, 24);
  bytes.writeUInt32LE(48000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36);
  bytes.writeUInt32LE(9600, 40); bytes.writeInt16LE(1000, 44);
  const scope = { owner: session.owner, scopeKind: 'authoring-session', scopeId: session._id };
  const content = { narrationText, audioSynthesisReceiptId: receiptId };
  const audio = { receiptId, bytes, asset: { sha256: sha(bytes), bytes: bytes.length, mime: 'audio/wav',
    metadata: { scriptSHA256, aiGeneratedVoice: true, disclosure: AUDIO_AI_VOICE_DISCLOSURE } } };
  const readAudio = jest.fn(async () => audio), document = await createAudioNarrationDocumentService({ readAudio }).buildReferenceDocument({ ...scope, content, title: 'Synthetic owned Audio' });
  const version = { _id: session.currentVersionId, owner: session.owner, sessionId: session._id, contentId: 'owned-sdk-content', library: 'H5P.Audio 1.5',
    nativeSourceContract: { library: 'H5P.Audio 1.5', audioNarration: { version: 'native-reviewed-audio-v1', narrationContractVersion: AUDIO_NARRATION_CONTRACT_VERSION,
      generationReceiptId, audioSynthesisReceiptId: receiptId, scriptSHA256 } } };
  const narration = { receiptId: generationReceiptId, scriptSHA256,
    questionData: { questionText: 'Original task', content, explanation: 'Original notes', correctAnswer: null } };
  const native = { library: 'H5P.Audio 1.5', params: { params: structuredClone(document.parameters), metadata: structuredClone(document.metadata) } };
  native.params.params.files[0].path = 'audio/opaque-owned-file.wav';
  const findVersion = jest.fn(async () => version), isCurrent = jest.fn(async () => true), readNarration = jest.fn(async () => narration),
    readNativeContent = jest.fn(async () => native), readContentFile = jest.fn(async () => Readable.from([bytes]));
  const resolve = createAudioNarrationRevisionSourceResolver({ findVersion, isCurrent, readNarration, readAudio, readNativeContent, readContentFile });
  readAudio.mockClear();
  return { session, scope, version, narration, native, audio, bytes, findVersion, isCurrent, readNarration, readAudio, readNativeContent, readContentFile, resolve };
}
describe('trusted current-version Audio transcript resolver', () => {
  test('returns only the owned completed narration and an actual WAV/settings/base fingerprint, with no new generation path', async () => {
    const f = await fixture(), result = await f.resolve({ session: f.session, expectedContentId: f.version.contentId });
    expect(result.questionData).toEqual(f.narration.questionData); expect(result.audioSHA256).toBe(sha(f.bytes)); expect(result.fingerprint).toMatch(/^[a-f0-9]{64}$/u);
    expect(f.findVersion).toHaveBeenCalledWith({ _id: f.session.currentVersionId, owner: f.session.owner, sessionId: f.session._id });
    expect(f.readNarration).toHaveBeenCalledWith({ ...f.scope, receiptId: f.narration.receiptId, signal: undefined });
    expect(f.readAudio).toHaveBeenCalledWith({ ...f.scope, receiptId: f.audio.receiptId, scriptSHA256: f.narration.scriptSHA256, signal: undefined });
    expect(f.isCurrent).toHaveBeenCalledTimes(2); expect(JSON.stringify(result)).not.toContain('"type":"Buffer"');
  });
  test.each(['owner', 'session', 'unmapped', 'generation ID', 'script SHA', 'synthesis ID'])('rejects mismatched %s before reading current content bytes', async change => {
    const f = await fixture();
    if (change === 'owner') f.version.owner = 'a'.repeat(24);
    if (change === 'session') f.version.sessionId = 'a'.repeat(24);
    if (change === 'unmapped') delete f.version.nativeSourceContract;
    if (change === 'generation ID') f.narration.receiptId = 'a'.repeat(32);
    if (change === 'script SHA') f.narration.scriptSHA256 = 'a'.repeat(64);
    if (change === 'synthesis ID') f.narration.questionData.content.audioSynthesisReceiptId = 'a'.repeat(32);
    await expect(f.resolve({ session: f.session })).rejects.toMatchObject({ code: 'AUTHORING_AUDIO_REVISION_SOURCE' }); expect(f.readContentFile).not.toHaveBeenCalled();
  });
  test.each(['settings', 'second file', 'MIME', 'external path', 'traversal', 'bytes'])('rejects manually changed %s instead of inferring a transcript', async change => {
    const f = await fixture();
    if (change === 'settings') f.native.params.params.playAudio = 'A label pretending to be an edited narration.';
    if (change === 'second file') f.native.params.params.files.push({ path: 'extra.wav', mime: 'audio/wav' });
    if (change === 'MIME') f.native.params.params.files[0].mime = 'audio/mpeg';
    if (change === 'external path') f.native.params.params.files[0].path = 'https://synthetic.invalid/audio.wav';
    if (change === 'traversal') f.native.params.params.files[0].path = '../audio.wav';
    if (change === 'bytes') { const changed = Buffer.from(f.bytes); changed.writeInt16LE(2000, 44); f.readContentFile.mockImplementation(async () => Readable.from([changed])); }
    await expect(f.resolve({ session: f.session })).rejects.toMatchObject({ code: 'AUTHORING_AUDIO_REVISION_SOURCE' });
  });
  test('caps SDK stream bytes at the completed owned asset size and destroys the stream on mismatch', async () => {
    const f = await fixture(), stream = Readable.from([Buffer.alloc(f.bytes.length + 1)]), destroy = jest.spyOn(stream, 'destroy');
    f.readContentFile.mockResolvedValue(stream);
    await expect(f.resolve({ session: f.session })).rejects.toMatchObject({ code: 'AUTHORING_AUDIO_REVISION_SOURCE' }); expect(destroy).toHaveBeenCalled();
  });
  test('a current-version change during the stream fails the final owned pointer check', async () => {
    const f = await fixture(); f.isCurrent.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(f.resolve({ session: f.session })).rejects.toMatchObject({ code: 'AUTHORING_AUDIO_REVISION_SOURCE' }); expect(f.readContentFile).toHaveBeenCalledTimes(1);
  });
  test('dependency diagnostics with a forged safe-looking code cannot expose private paths, body or cause', async () => {
    const f = await fixture(), secret = '/synthetic-private-store/key-and-material-body';
    f.readContentFile.mockRejectedValue(Object.assign(new Error(secret), { code: 'AUTHORING_AUDIO_REVISION_SOURCE', cause: secret }));
    const caught = await f.resolve({ session: f.session }).catch(error => error);
    expect(caught.code).toBe('AUTHORING_AUDIO_REVISION_SOURCE'); expect(caught.cause).toBeUndefined();
    expect(caught.message + caught.stack + JSON.stringify(caught)).not.toContain(secret);
  });
  test('cancellation interrupts a noncooperative version lookup without opening files', async () => {
    const f = await fixture(), controller = new AbortController(); let entered;
    const started = new Promise(resolve => { entered = resolve; }); f.findVersion.mockImplementation(() => { entered(); return new Promise(() => {}); });
    const work = f.resolve({ session: f.session, signal: controller.signal }); await started; controller.abort(new Error('private reason'));
    await expect(work).rejects.toMatchObject({ code: 'AUTHORING_AUDIO_REVISION_ABORTED' }); expect(f.readContentFile).not.toHaveBeenCalled();
  });
});
