import { describe, expect, jest, test } from '@jest/globals';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { createAudioNarrationVersionSummaryResolver, ownerAudioNarrationVersionSummary } from '../../services/authoring/audioNarrationVersionSummary.js';
import { createAudioNarrationGenerationService, audioNarrationSourceContractSignature } from '../../services/audioNarrationGenerationService.js';
import { createAudioNarrationDocumentService } from '../../services/audioNarrationDocumentService.js';
import { AUDIO_NARRATION_CONTRACT_VERSION } from '../../services/audioNarrationContracts.js';
import { AUDIO_AI_VOICE_DISCLOSURE } from '../../services/audioSynthesisService.js';
import { QUESTION_REVIEW_VERDICT_FIELDS } from '../../services/questionReviewContract.js';

const sha = value => createHash('sha256').update(value).digest('hex');
function memoryReceipts() {
  const records = new Map();
  const matches = (record, query) => Object.entries(query).every(([key, value]) => value && typeof value === 'object' && '$in' in value
    ? value.$in.includes(record[key]) : record[key] === value);
  return { records, createIndexes: async () => {},
    findOne: async query => structuredClone([...records.values()].find(record => matches(record, query)) || null),
    create: async record => { records.set(record._id, structuredClone(record)); return structuredClone(record); },
    updateOne: async (query, update) => {
      const record = [...records.values()].find(value => matches(value, query));
      if (!record) return { matchedCount: 0 };
      Object.assign(record, structuredClone(update.$set)); return { matchedCount: 1 };
    } };
}
async function fixture() {
  const session = { _id: '1'.repeat(24), owner: '2'.repeat(24), currentVersionId: '9'.repeat(24) };
  const scope = { owner: session.owner, scopeKind: 'authoring-session', scopeId: session._id }, receiptId = '5'.repeat(32);
  // A synthetic non-silent PCM16 tone exercises byte binding, not real TTS.
  const bytes = Buffer.alloc(44 + 9600); bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(24000, 24);
  bytes.writeUInt32LE(48000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36);
  bytes.writeUInt32LE(9600, 40); bytes.writeInt16LE(1000, 44);
  const context = { relevantContent: [{ content: 'Glideleaf uses Glidelux as energy input.' }],
    learningObjective: 'Explain Glideleaf energy.', instructorRequest: 'Teach the source definition.',
    requiredLearningGoals: [{ id: 'energy', text: 'Explain Glideleaf energy.' }] };
  const draft = { questionText: 'Listen to the original task.\n比较 1 < 2.',
    content: { narrationText: 'Glideleaf uses Glidelux as energy input.\n完整讲稿 café 🧠' },
    explanation: 'Original activity notes.\nUse the selected source definition.', correctAnswer: null };
  const receipts = memoryReceipts(); let audio;
  const completeDraft = jest.fn(async () => ({ content: JSON.stringify(draft) }));
  const completeReview = jest.fn(async () => ({ content: JSON.stringify({
    ...Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(field => [field, true])), issues: [], calculations: [],
    goalCoverage: [{ id: 'energy', isCovered: true }] }) }));
  const generateAudio = jest.fn(async input => {
    audio = { receiptId, bytes, asset: { sha256: sha(bytes), bytes: bytes.length, mime: 'audio/wav',
      metadata: { scriptSHA256: input.reviewedScript.sha256, aiGeneratedVoice: true, disclosure: AUDIO_AI_VOICE_DISCLOSURE } } };
    return audio;
  });
  const service = createAudioNarrationGenerationService({ receipts, generateAudio });
  const prepared = await service.generateReviewedNarration({ ...scope, operationId: 'summary-synthetic-operation', context,
    sourceContractSignature64: audioNarrationSourceContractSignature(context), completeDraft, completeReview });
  const generationReceiptId = prepared.questionData.generationMetadata.audioNarrationGenerationReceiptId;
  const final = await service.finalizeReviewedNarration({ ...scope, receiptId: generationReceiptId,
    sourceContractSignature64: prepared.questionData.generationMetadata.sourceContractSignature64, guard: async () => true });
  const readAudio = jest.fn(async () => audio);
  const document = await createAudioNarrationDocumentService({ readAudio }).buildReferenceDocument({ ...scope, content: final.questionData.content, title: 'Owned Audio' });
  const version = { _id: '3'.repeat(24), owner: session.owner, sessionId: session._id, contentId: 'owned-history-audio',
    library: 'H5P.Audio 1.5', representation: 'native-fork', state: 'accepted',
    nativeSourceContract: { library: 'H5P.Audio 1.5', audioNarration: { version: 'native-reviewed-audio-v1',
      narrationContractVersion: AUDIO_NARRATION_CONTRACT_VERSION, generationReceiptId,
      audioSynthesisReceiptId: receiptId, scriptSHA256: sha(final.questionData.content.narrationText) } } };
  const native = { library: version.library, params: { params: structuredClone(document.parameters), metadata: structuredClone(document.metadata) } };
  native.params.params.files[0].path = 'audio/opaque-label-not-a-transcript.wav';
  const findSession = jest.fn(async () => session), findVersion = jest.fn(async () => version),
    readNarration = jest.fn(service.readCompletedNarration), readNativeContent = jest.fn(async () => native),
    readContentFile = jest.fn(async () => Readable.from([bytes.subarray(0, 100), bytes.subarray(100)]));
  const resolve = createAudioNarrationVersionSummaryResolver({ findSession, findVersion, readNarration, readAudio, readNativeContent, readContentFile });
  readAudio.mockClear(); completeDraft.mockClear(); completeReview.mockClear(); generateAudio.mockClear();
  return { scope, session, version, native, final, audio, bytes, receipts, generationReceiptId,
    findSession, findVersion, readNarration, readAudio, readNativeContent, readContentFile, completeDraft, completeReview, generateAudio, resolve,
    input: { owner: session.owner, sessionId: session._id, versionId: version._id } };
}
const unavailable = { code: 'AUTHORING_AUDIO_SUMMARY_UNAVAILABLE' };
describe('exact owned native Audio version narration summary', () => {
  test.each(['historical accepted', 'current accepted', 'candidate'])('projects the full trusted script, task and notes for a %s version without a paid call', async kind => {
    const f = await fixture();
    if (kind === 'current accepted') f.session.currentVersionId = f.version._id;
    if (kind === 'candidate') f.version.state = 'candidate';
    const result = await f.resolve(f.input);
    expect(result).toEqual({ available: true, questionText: f.final.questionData.questionText,
      narrationText: f.final.questionData.content.narrationText, explanation: f.final.questionData.explanation,
      aiGeneratedVoice: true, disclosure: AUDIO_AI_VOICE_DISCLOSURE });
    expect(f.findSession).toHaveBeenCalledTimes(2);
    expect(f.findSession).toHaveBeenCalledWith({ _id: f.session._id, owner: f.session.owner });
    expect(f.findVersion).toHaveBeenCalledWith({ _id: f.version._id, owner: f.session.owner, sessionId: f.session._id });
    expect(f.readNarration).toHaveBeenCalledWith({ ...f.scope, receiptId: f.generationReceiptId, signal: undefined });
    expect(f.completeDraft).not.toHaveBeenCalled(); expect(f.completeReview).not.toHaveBeenCalled(); expect(f.generateAudio).not.toHaveBeenCalled();
    const serialized = JSON.stringify(result);
    for (const privateValue of [f.generationReceiptId, f.audio.receiptId, f.version.contentId, 'Buffer', 'opaque-label']) expect(serialized).not.toContain(privateValue);
  });
  test.each(['foreign session owner', 'foreign version owner', 'foreign version session', 'unmapped', 'different requested content', 'different requested receipt'])('rejects %s before reading WAV bytes', async kind => {
    const f = await fixture();
    if (kind === 'foreign session owner') f.findSession.mockResolvedValue({ ...f.session, owner: 'a'.repeat(24) });
    if (kind === 'foreign version owner') f.version.owner = 'a'.repeat(24);
    if (kind === 'foreign version session') f.version.sessionId = 'a'.repeat(24);
    if (kind === 'unmapped') delete f.version.nativeSourceContract;
    if (kind === 'different requested content') f.input.expectedContentId = 'different-content';
    if (kind === 'different requested receipt') f.input.expectedAudioReference = { ...f.version.nativeSourceContract.audioNarration, generationReceiptId: 'a'.repeat(32) };
    await expect(f.resolve(f.input)).rejects.toMatchObject(unavailable); expect(f.readContentFile).not.toHaveBeenCalled();
  });
  test.each(['incomplete generation', 'original pre-review SHA', 'review verdict', 'required goal', 'result script', 'synthesis pointer'])('uses the real completed receipt reader to reject %s corruption before file access', async kind => {
    const f = await fixture(), record = f.receipts.records.get(f.generationReceiptId);
    if (kind === 'incomplete generation') record.phase = 'review-completed';
    if (kind === 'original pre-review SHA') record.preReviewScriptSHA256 = 'a'.repeat(64);
    if (kind === 'review verdict') record.reviewedDraft.reviewSummary.checks.contentIsValid = false;
    if (kind === 'required goal') record.reviewedDraft.reviewSummary.goalCoverage = [];
    if (kind === 'result script') record.result.questionData.content.narrationText += ' Changed after review.';
    if (kind === 'synthesis pointer') record.audioSynthesisReceiptId = 'a'.repeat(32);
    await expect(f.resolve(f.input)).rejects.toMatchObject(unavailable); expect(f.readContentFile).not.toHaveBeenCalled();
  });
  test.each(['settings', 'two files', 'MIME', 'external path', 'traversal', 'changed bytes', 'oversize stream'])('withholds text when actual SDK %s no longer matches', async kind => {
    const f = await fixture();
    if (kind === 'settings') f.native.params.params.autoplay = true;
    if (kind === 'two files') f.native.params.params.files.push({ path: 'second.wav', mime: 'audio/wav' });
    if (kind === 'MIME') f.native.params.params.files[0].mime = 'audio/mpeg';
    if (kind === 'external path') f.native.params.params.files[0].path = 'https://synthetic.invalid/file.wav';
    if (kind === 'traversal') f.native.params.params.files[0].path = '../file.wav';
    if (kind === 'changed bytes') { const changed = Buffer.from(f.bytes); changed.writeInt16LE(2000, 44); f.readContentFile.mockResolvedValue(Readable.from([changed])); }
    if (kind === 'oversize stream') f.readContentFile.mockResolvedValue(Readable.from([Buffer.alloc(f.bytes.length + 1)]));
    await expect(f.resolve(f.input)).rejects.toMatchObject(unavailable);
  });
  test('a different current version during the read leaves historical narration valid', async () => {
    const f = await fixture(); f.findSession.mockImplementation(async () => ({ ...f.session, currentVersionId: '8'.repeat(24) }));
    await expect(f.resolve(f.input)).resolves.toMatchObject({ available: true });
  });
  test.each(['version content', 'version reference', 'session ownership', 'native settings'])('rejects a mid-read change to %s rather than returning stale text', async kind => {
    const f = await fixture();
    if (kind === 'version content') f.findVersion.mockResolvedValueOnce(structuredClone(f.version)).mockResolvedValue({ ...f.version, contentId: 'other-content' });
    if (kind === 'version reference') f.findVersion.mockResolvedValueOnce(structuredClone(f.version)).mockResolvedValue({ ...f.version,
      nativeSourceContract: { ...f.version.nativeSourceContract, audioNarration: { ...f.version.nativeSourceContract.audioNarration, generationReceiptId: 'a'.repeat(32) } } });
    if (kind === 'session ownership') f.findSession.mockResolvedValueOnce(f.session).mockResolvedValue(null);
    if (kind === 'native settings') { const after = structuredClone(f.native); after.params.params.controls = false; f.readNativeContent.mockResolvedValueOnce(structuredClone(f.native)).mockResolvedValue(after); }
    await expect(f.resolve(f.input)).rejects.toMatchObject(unavailable);
  });
  test('redacts forged dependency errors and gives the session a safe unavailable projection', async () => {
    const f = await fixture(), secret = '/private/synthetic-store secret-key material-body';
    f.readContentFile.mockRejectedValue(Object.assign(new Error(secret), { code: 'AUTHORING_AUDIO_SUMMARY_UNAVAILABLE', cause: secret }));
    const error = await f.resolve(f.input).catch(value => value);
    expect(error).toMatchObject(unavailable); expect(error.cause).toBeUndefined();
    expect(error.message + error.stack + JSON.stringify(error)).not.toContain(secret);
    expect(await ownerAudioNarrationVersionSummary(f.version, f.session.owner, { resolve: f.resolve })).toEqual({ audioNarration: { available: false } });
  });
  test('cancels a noncooperative version read without opening files or calling a model', async () => {
    const f = await fixture(), controller = new AbortController(); let entered;
    const started = new Promise(resolve => { entered = resolve; });
    f.findVersion.mockImplementation(() => { entered(); return new Promise(() => {}); });
    const work = f.resolve({ ...f.input, signal: controller.signal }); await started; controller.abort(new Error('private reason'));
    await expect(work).rejects.toMatchObject({ code: 'AUTHORING_AUDIO_SUMMARY_ABORTED' });
    expect(f.readContentFile).not.toHaveBeenCalled(); expect(f.generateAudio).not.toHaveBeenCalled();
  });
  test('closes a file stream that finishes opening after cancellation', async () => {
    const f = await fixture(), controller = new AbortController(); let entered, release;
    const started = new Promise(resolve => { entered = resolve; });
    const stream = Readable.from([f.bytes]), destroy = jest.spyOn(stream, 'destroy');
    f.readContentFile.mockImplementation(() => { entered(); return new Promise(resolve => { release = resolve; }); });
    const work = f.resolve({ ...f.input, signal: controller.signal }); await started; controller.abort();
    await expect(work).rejects.toMatchObject({ code: 'AUTHORING_AUDIO_SUMMARY_ABORTED' });
    release(stream); await new Promise(resolve => setImmediate(resolve));
    expect(destroy).toHaveBeenCalled(); expect(f.generateAudio).not.toHaveBeenCalled();
  });
  test('other activity libraries do not read Audio receipts or files', async () => {
    const resolve = jest.fn();
    expect(await ownerAudioNarrationVersionSummary({ library: 'H5P.Column 1.18' }, '2'.repeat(24), { resolve })).toEqual({});
    expect(resolve).not.toHaveBeenCalled();
  });
});
