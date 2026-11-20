import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { createNativeActivityAuthoring, proposeNativeActivityPlan, proposeNativeActivityRevision,
  validateNativeSourceContract } from '../../services/authoring/nativeActivityAuthoring.js';
import { createAudioNarrationNativeAuthoring, validateAudioNarrationNativeContract,
  materializeAudioNarrationForVersion } from '../../services/authoring/audioNarrationNativeAuthoring.js';
import { createAudioNarrationGenerationService } from '../../services/audioNarrationGenerationService.js';
import { createAudioNarrationDocumentService } from '../../services/audioNarrationDocumentService.js';
import { createAudioNarrationRevisionSourceResolver } from '../../services/authoring/audioNarrationRevisionSource.js';
import { AUDIO_AI_VOICE_DISCLOSURE } from '../../services/audioSynthesisService.js';
import { APPROVED_NATIVE_AUDIO_REVIEW_GUIDANCE } from '../../services/audioNarrationContracts.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { QUESTION_REVIEW_VERDICT_FIELDS } from '../../services/questionReviewContract.js';
import { createVersion, acceptVersion } from '../../services/authoring/artifactVersionService.js';
import Folder from '../../models/Folder.js';
import Material from '../../models/Material.js';
import LearningObjective from '../../models/LearningObjective.js';
import Quiz from '../../models/Quiz.js';
import { AuthoringSession, AuthoringVersion } from '../../models/StudioAuthoring.js';
import H5PContent from '../../models/H5PContent.js';

const clone = value => structuredClone(value), hash = value => createHash('sha256').update(value).digest('hex');
const library = 'H5P.Audio 1.5';
const responseDraft = () => ({ questionText: 'Listen and explain the course energy input.', content: {
  narrationText: 'Glideleaf uses Glidelux as energy input.' }, correctAnswer: null, explanation: 'The narration explains the selected source definition.' });
function pcm() {
  const bytes = Buffer.alloc(44 + 4800 * 2); bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(24000, 24); bytes.writeUInt32LE(48000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40); bytes.writeInt16LE(1000, 44); return bytes;
}
function receiptStore() {
  const rows = new Map(), match = (row, query) => Object.entries(query).every(([field, value]) => value && typeof value === 'object' && '$in' in value
    ? value.$in.includes(row[field]) : row[field] === value);
  return { rows, createIndexes: jest.fn(async () => {}), findOne: jest.fn(async query => clone([...rows.values()].find(row => match(row, query)) || null)),
    create: jest.fn(async row => {
      if ([...rows.values()].some(other => ['owner', 'scopeKind', 'scopeId', 'operationId'].every(field => other[field] === row[field]))) throw Object.assign(new Error('duplicate fixture'), { code: 11000 });
      rows.set(row._id, clone(row)); return clone(row);
    }), updateOne: jest.fn(async (query, update) => {
      const row = [...rows.values()].find(value => match(value, query)); if (!row) return { matchedCount: 0 };
      Object.assign(row, clone(update.$set)); return { matchedCount: 1 };
    }) };
}
async function harness({ title = 'Course audio' } = {}) {
  const session = { _id: '111111111111111111111111', owner: '222222222222222222222222', courseId: '333333333333333333333333',
    quizId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
    title, instructions: 'Create a brief ungraded listening resource using only the selected course definition.',
    materialIds: ['444444444444444444444444'], objectiveIds: ['555555555555555555555555'] };
  let context = { course: { _id: session.courseId }, materials: [{ _id: session.materialIds[0], folder: session.courseId, uploadedBy: session.owner,
    name: 'Energy notes', processingStatus: 'completed', updatedAt: '2026-10-01T00:00:00.000Z' }],
    objectives: [{ _id: session.objectiveIds[0], quiz: session.quizId, createdBy: session.owner,
      text: 'Explain the course energy input.', updatedAt: '2026-10-01T00:00:00.000Z' }] };
  const installed = getStudioCatalog(), catalog = { ...installed, types: installed.types.map(type => type.library === library ? { ...type, mode: 'generate' } : type) };
  const resolveContext = jest.fn(async () => clone(context));
  const plan = await proposeNativeActivityPlan({ session, library, latestRequest: 'Narrate the selected course definition.', revision: 1, catalog, resolveContext });
  session.nativePlan = { ...plan, status: 'generating' };
  const run = { _id: '666666666666666666666666', owner: session.owner, sessionId: session._id, leaseToken: 'synthetic-lease' };
  const sources = [{ materialId: session.materialIds[0], materialName: 'Energy notes', sourceFile: 'energy.txt', chunkIndex: 1,
    pageNumber: 1, pageStart: 1, pageEnd: 1, excerpt: 'Glideleaf uses Glidelux as energy input.', relevanceScore: 0.9, section: 'Energy', sectionId: 'energy' }];
  const complete = jest.fn(async options => options.jsonSchema.name === 'audio_narration_draft'
    ? { content: JSON.stringify(responseDraft()), model: 'synthetic-draft-model', usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }
    : { content: JSON.stringify({ ...Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(field => [field, true])), issues: [], calculations: [],
      goalCoverage: [{ id: session.objectiveIds[0], isCovered: true }] }), model: 'synthetic-review-model', usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25 } });
  const receipts = receiptStore(), assets = new Map(), operations = new Map(); let speechHook;
  const generateAudio = jest.fn(async request => {
    if (operations.has(request.operationId)) return operations.get(request.operationId);
    if (speechHook) await speechHook();
    const receiptId = (7 + operations.size).toString(16).repeat(32), bytes = pcm(), asset = { id: 'e'.repeat(32), mime: 'audio/wav', sha256: hash(bytes), bytes: bytes.length,
      metadata: { scriptSHA256: request.reviewedScript.sha256, aiGeneratedVoice: true, disclosure: AUDIO_AI_VOICE_DISCLOSURE } };
    const result = { receiptId, bytes, asset }; assets.set(receiptId, { request: clone(request), result }); operations.set(request.operationId, result); return result;
  });
  const readAudio = jest.fn(async request => {
    const saved = assets.get(request.receiptId);
    if (!saved || ['owner', 'scopeKind', 'scopeId'].some(field => request[field] !== saved.request[field])
      || request.scriptSHA256 !== saved.request.reviewedScript.sha256) throw Object.assign(new Error('Owned asset unavailable.'), { code: 'AUDIO_SYNTHESIS_STORAGE' });
    return saved.result;
  });
  const generation = createAudioNarrationGenerationService({ receipts, generateAudio });
  const documents = createAudioNarrationDocumentService({ readAudio });
  const buildAudio = createAudioNarrationNativeAuthoring({ prepare: generation.generateReviewedNarration,
    finalize: generation.finalizeReviewedNarration, buildReference: documents.buildReferenceDocument });
  const validateAudioContract = jest.fn(options => validateAudioNarrationNativeContract({ ...options, readAudio }));
  const generate = jest.fn(() => { throw new Error('The generic native files generator must not run for Audio.'); });
  const review = jest.fn(() => { throw new Error('The reviewed script must not undergo a second files review.'); });
  const checkpoints = [], paid = [];
  const checkpoint = jest.fn(async (name, result) => { checkpoints.push({ name, result: clone(result) }); });
  const persistPaid = jest.fn(async ({ state, checkpoint }) => paid.push({ state: clone(state), checkpoint }));
  const dependencies = { resolveContext, buildContext: jest.fn(async () => ({ context: sources[0].excerpt, sources })),
    complete, generate, review, buildAudio, validateAudioContract, persistPaid, operation: async (_kind, _title, work) => work() };
  const author = createNativeActivityAuthoring(dependencies), guard = jest.fn(async () => {});
  return { session, run, plan, catalog, installed, sources, resolveContext, complete, receipts, assets, operations, generation, generateAudio, readAudio, documents, buildAudio,
    dependencies, author, guard, checkpoints, paid, args: { session, run, plan, catalog, guard, checkpoint }, context: () => clone(context),
    setContext(value) { context = clone(value); }, onSpeech(hook) { speechHook = hook; } };
}
async function revisionHarness() {
  const h = await harness(), original = await h.author(h.args);
  h.session.currentVersionId = 'a'.repeat(24);
  const current = { _id: h.session.currentVersionId, owner: h.session.owner, sessionId: h.session._id, library,
    contentId: 'owned-audio-base', nativeSourceContract: clone(original.nativeSourceContract) };
  let databaseCurrent = current._id, native = { library, params: { params: clone(original.document.parameters), metadata: clone(original.document.metadata) } };
  native.params.params.files[0].path = 'audio/current-sdk-audio.wav';
  let sdkBytes = Buffer.from(h.assets.get(original.nativeSourceContract.audioNarration.audioSynthesisReceiptId).result.bytes);
  const findVersion = jest.fn(async query => query._id === current._id && query.owner === current.owner && query.sessionId === current.sessionId ? clone(current) : null);
  const isCurrent = jest.fn(async query => query.currentVersionId === databaseCurrent && query.owner === h.session.owner && query._id === h.session._id);
  const readNativeContent = jest.fn(async (contentId, owner) => contentId === current.contentId && owner === h.session.owner ? clone(native) : null);
  const readContentFile = jest.fn(async () => Readable.from([Buffer.from(sdkBytes)]));
  const resolveAudioRevision = createAudioNarrationRevisionSourceResolver({ findVersion, isCurrent,
    readNarration: h.generation.readCompletedNarration, readAudio: h.readAudio, readNativeContent, readContentFile });
  const plan = await proposeNativeActivityRevision({ session: h.session, current, template: native,
    latestRequest: 'Rephrase the narration more clearly while retaining the course facts and listening task.', catalog: h.catalog,
    resolveContext: h.resolveContext, resolveAudioRevision });
  const resolveTemplate = jest.fn(async () => clone(native)), originalComplete = h.complete.getMockImplementation();
  h.complete.mockImplementation(async options => {
    if (options.jsonSchema.name === 'audio_narration_draft') {
      const revised = responseDraft(); revised.content.narrationText = 'Glideleaf uses Glidelux as its energy input.';
      return { content: JSON.stringify(revised), model: 'synthetic-revision-draft', usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } };
    }
    return originalComplete(options);
  });
  const run = { ...h.run, _id: '9'.repeat(24), result: undefined }, dependencies = { ...h.dependencies, resolveTemplate, resolveAudioRevision };
  const author = createNativeActivityAuthoring(dependencies);
  h.complete.mockClear(); h.generateAudio.mockClear(); h.paid.length = 0; h.checkpoints.length = 0;
  return { ...h, original, current, plan, run, author, dependencies, resolveAudioRevision, resolveTemplate, findVersion, isCurrent, readNativeContent, readContentFile,
    args: { ...h.args, run, plan }, native: () => clone(native), setNative(value) { native = clone(value); },
    sdkBytes: () => Buffer.from(sdkBytes), setSdkBytes(value) { sdkBytes = Buffer.from(value); }, setDatabaseCurrent(value) { databaseCurrent = value; } };
}
afterEach(() => jest.restoreAllMocks());

describe('native Audio initial candidate through shared reviewed narration', () => {
  test('the real installed catalog admits Audio through the dedicated narration workflow without buying a model or voice for planning', async () => {
    const h = await harness();
    expect(h.installed.types.find(type => type.library === library).mode).toBe('generate');
    await expect(proposeNativeActivityPlan({ session: h.session, library, latestRequest: 'Create course audio.', revision: 1,
      catalog: h.installed, resolveContext: h.resolveContext })).resolves.toMatchObject({ library });
    expect(h.complete).not.toHaveBeenCalled(); expect(h.generateAudio).not.toHaveBeenCalled();
  });
  test('a multiline session title derives native metadata without changing the reviewed narration', async () => {
    const title = 'Listen to the recap.\nCompare 1 < 2.', h = await harness({ title }), output = await h.author(h.args);
    expect(output.document.metadata.title).toBe('Listen to the recap. Compare 1 2.');
    expect(h.session.title).toBe(title); expect(h.generateAudio).toHaveBeenCalledTimes(1);
    expect(h.generateAudio.mock.calls[0][0].reviewedScript.text).toContain('Glideleaf uses Glidelux');
  });
  test('approved initial native branch uses durable draft/review callbacks, then guarded speech and a JSON-only document', async () => {
    const h = await harness(), output = await h.author(h.args);
    expect(output.representation).toBe('native-fork'); expect(output.document.library).toBe(library);
    expect(output.document.parameters).toMatchObject({ controls: true, autoplay: false, playerMode: 'full' });
    expect(output.document.packaging.generatedAudio).toMatchObject({ scopeKind: 'authoring-session', scopeId: h.session._id });
    expect(output.document.packaging).not.toHaveProperty('mediaAssets'); expect(JSON.stringify(output)).not.toContain('"type":"Buffer"');
    expect(output.nativeSourceContract.audioNarration).toMatchObject({ version: 'native-reviewed-audio-v1', generationReceiptId: expect.stringMatching(/^[a-f0-9]{32}$/u),
      audioSynthesisReceiptId: '7'.repeat(32), scriptSHA256: output.document.packaging.generatedAudio.scriptSHA256 });
    expect(output.reviewSummary.checks).toEqual(Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(field => [field, true])));
    expect(output.sourceReferences).toEqual(h.sources); expect(h.complete).toHaveBeenCalledTimes(2); expect(h.paid).toHaveLength(2);
    expect(h.paid.map(item => item.checkpoint)).toEqual(['native_draft_model_saved', 'native_review_model_saved']);
    expect(h.paid[0].state.receipts['draft:0'].response.tokenUsage.totalTokens).toBe(15);
    expect(h.paid[1].state.receipts['review:0'].response.tokenUsage.totalTokens).toBe(25);
    expect(h.dependencies.generate).not.toHaveBeenCalled(); expect(h.dependencies.review).not.toHaveBeenCalled(); expect(h.generateAudio).toHaveBeenCalledTimes(1);
    const speech = h.generateAudio.mock.calls[0][0]; expect(speech.scopeKind).toBe('authoring-session');
    expect(speech.reviewedScript.text.startsWith(AUDIO_AI_VOICE_DISCLOSURE + '\n\n')).toBe(true);
  });
  test('completed native checkpoint replay revalidates owned sources and audio without new model or speech calls', async () => {
    const h = await harness(), first = await h.author(h.args), reads = h.readAudio.mock.calls.length;
    expect(await h.author(h.args)).toEqual(first); expect(h.complete).toHaveBeenCalledTimes(2); expect(h.generateAudio).toHaveBeenCalledTimes(1);
    expect(h.readAudio.mock.calls.length).toBeGreaterThan(reads); expect(h.dependencies.validateAudioContract).toHaveBeenCalled();
  });
  test.each(['before speech', 'during speech'])('changed source %s prevents a saved candidate without repeating prior paid calls', async when => {
    const h = await harness(), change = () => { const context = h.context(); context.materials[0].updatedAt = '2026-10-02T00:00:00.000Z'; h.setContext(context); };
    if (when === 'before speech') {
      const original = h.complete.getMockImplementation();
      h.complete.mockImplementation(async options => { const response = await original(options); if (options.jsonSchema.name !== 'audio_narration_draft') change(); return response; });
    } else h.onSpeech(change);
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_SOURCE_CHANGED' });
    expect(h.generateAudio).toHaveBeenCalledTimes(when === 'before speech' ? 0 : 1);
    expect(h.run.result.nativeActivity.phase).not.toBe('completed'); expect(h.run.result.nativeActivity.output).toBeUndefined();
  });
  test('lease loss during speech prevents the candidate checkpoint while retaining the completed speech operation', async () => {
    const h = await harness(); h.onSpeech(() => h.guard.mockRejectedValue(Object.assign(new Error('Execution lease lost.'), { code: 'AUTHORING_LEASE', status: 409 })));
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_LEASE' });
    expect(h.generateAudio).toHaveBeenCalledTimes(1); expect(h.run.result.nativeActivity.output).toBeUndefined();
    expect([...h.receipts.rows.values()][0].phase).toBe('review-completed');
  });
  test('an unknown draft keeps both paid phase ownership layers non-replayable after explicit resume', async () => {
    const h = await harness(); h.complete.mockRejectedValue(new Error('Synthetic transport failure.'));
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_MODEL' });
    expect(h.run.result.nativeActivity.receipts['draft:0'].phase).toBe('pending');
    await expect(h.author({ ...h.args, explicitResume: true })).rejects.toMatchObject({ code: 'AUDIO_NARRATION_RECOVERY_REQUIRED' });
    expect(h.complete).toHaveBeenCalledTimes(1); expect(h.generateAudio).not.toHaveBeenCalled();
  });
  test('unmapped Audio revisions fail before any paid call instead of guessing narration from a native file or label', async () => {
    const h = await harness(); h.session.currentVersionId = 'a'.repeat(24); h.resolveContext.mockClear();
    const current = { _id: h.session.currentVersionId, sessionId: h.session._id, owner: h.session.owner, contentId: 'owned-audio' };
    const resolveAudioRevision = createAudioNarrationRevisionSourceResolver({ findVersion: async () => current, isCurrent: async () => true });
    await expect(proposeNativeActivityRevision({ session: h.session, current, template: { library,
      params: { params: { files: [{ path: 'audio.wav', mime: 'audio/wav' }], playAudio: 'This label is not the narration.' }, metadata: { title: 'Audio' } } },
      latestRequest: 'Rewrite the narration.', catalog: h.installed, resolveContext: h.resolveContext, resolveAudioRevision })).rejects.toMatchObject({ code: 'AUTHORING_AUDIO_REVISION_SOURCE' });
    expect(h.resolveContext).not.toHaveBeenCalled(); expect(h.complete).not.toHaveBeenCalled(); expect(h.generateAudio).not.toHaveBeenCalled();
  });
});

describe('trusted generated Audio revision through new model and synthesis receipts', () => {
  test('current owned version resolves its original reviewed transcript and actual WAV, then drafts and reviews a NEW complete revision', async () => {
    const h = await revisionHarness(), output = await h.author(h.args);
    expect(output.nativeSourceContract.kind).toBe('revision'); expect(output.nativeSourceContract.baseVersionId).toBe(h.current._id);
    expect(output.nativeSourceContract.audioNarrationSourceFingerprint).toBe(h.plan.audioNarrationSourceFingerprint);
    expect(output.nativeSourceContract.audioNarration.generationReceiptId).not.toBe(h.original.nativeSourceContract.audioNarration.generationReceiptId);
    expect(output.nativeSourceContract.audioNarration.audioSynthesisReceiptId).not.toBe(h.original.nativeSourceContract.audioNarration.audioSynthesisReceiptId);
    expect(output.nativeSourceContract.audioNarration.scriptSHA256).not.toBe(h.original.nativeSourceContract.audioNarration.scriptSHA256);
    expect(h.complete).toHaveBeenCalledTimes(2); expect(h.generateAudio).toHaveBeenCalledTimes(1); expect(h.operations.size).toBe(2);
    expect(h.paid.map(item => item.checkpoint)).toEqual(['native_draft_model_saved', 'native_review_model_saved']);
    const draftPrompt = h.complete.mock.calls[0][0].prompt, reviewPrompt = h.complete.mock.calls[1][0].prompt;
    for (const prompt of [draftPrompt, reviewPrompt]) {
      expect(prompt).toContain('preserving every part'); expect(prompt).toContain('Glideleaf uses Glidelux as energy input.');
      expect(prompt).toContain('Rephrase the narration more clearly');
    }
    expect(reviewPrompt).toContain('Glideleaf uses Glidelux as its energy input.');
    expect(h.readContentFile).toHaveBeenCalledWith(expect.objectContaining({ contentId: h.current.contentId,
      filename: 'audio/current-sdk-audio.wav', owner: h.session.owner }));
    expect(h.dependencies.review).not.toHaveBeenCalled(); expect(output.document.packaging).not.toHaveProperty('mediaAssets');
  });
  test('completed revision replay rechecks the actual base but does not repeat either model or speech', async () => {
    const h = await revisionHarness(), output = await h.author(h.args), reads = h.readContentFile.mock.calls.length;
    expect(await h.author(h.args)).toEqual(output); expect(h.readContentFile.mock.calls.length).toBeGreaterThan(reads);
    expect(h.complete).toHaveBeenCalledTimes(2); expect(h.generateAudio).toHaveBeenCalledTimes(1); expect(h.operations.size).toBe(2);
  });
  test.each(['unmapped', 'manual settings', 'swapped bytes', 'two files', 'base changed'])('%s base is rejected before a new paid model or speech call', async change => {
    const h = await revisionHarness();
    if (change === 'unmapped') delete h.current.nativeSourceContract;
    if (change === 'manual settings') { const native = h.native(); native.params.params.autoplay = true; h.setNative(native); }
    if (change === 'swapped bytes') { const bytes = h.sdkBytes(); bytes.writeInt16LE(2345, 44); h.setSdkBytes(bytes); }
    if (change === 'two files') { const native = h.native(); native.params.params.files.push({ path: 'second.wav', mime: 'audio/wav' }); h.setNative(native); }
    if (change === 'base changed') h.setDatabaseCurrent('b'.repeat(24));
    await expect(h.author(h.args)).rejects.toMatchObject({ code: ['manual settings', 'two files'].includes(change) ? 'AUTHORING_CONTRACT_CHANGED' : 'AUTHORING_AUDIO_REVISION_SOURCE' });
    expect(h.complete).not.toHaveBeenCalled(); expect(h.generateAudio).not.toHaveBeenCalled(); expect(h.operations.size).toBe(1);
  });
  test('actual base-file changes during new speech prevent publication after TTS', async () => {
    const h = await revisionHarness(); h.onSpeech(() => { const bytes = h.sdkBytes(); bytes.writeInt16LE(3456, 44); h.setSdkBytes(bytes); });
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_AUDIO_REVISION_SOURCE' });
    expect(h.complete).toHaveBeenCalledTimes(2); expect(h.generateAudio).toHaveBeenCalledTimes(1); expect(h.run.result.nativeActivity.output).toBeUndefined();
  });
  test('explicit retry after a lost lease reuses the same reviewed revision and fixed durable speech operation', async () => {
    const h = await revisionHarness(); h.onSpeech(() => h.guard.mockRejectedValue(Object.assign(new Error('Lease lost.'), { code: 'AUTHORING_LEASE', status: 409 })));
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_LEASE' });
    expect(h.operations.size).toBe(2); h.guard.mockResolvedValue(); h.onSpeech(undefined);
    const output = await h.author({ ...h.args, explicitResume: true });
    expect(output.nativeSourceContract.kind).toBe('revision'); expect(h.complete).toHaveBeenCalledTimes(2); expect(h.operations.size).toBe(2);
    const calls = h.generateAudio.mock.calls.map(([request]) => request); expect(calls[0].operationId).toBe(calls[1].operationId);
  });
  test('concurrent duplicate revision generation has one model-phase owner and one speech operation', async () => {
    const h = await revisionHarness(), original = h.complete.getMockImplementation(); let entered, release;
    const started = new Promise(resolve => { entered = resolve; }), gate = new Promise(resolve => { release = resolve; });
    h.complete.mockImplementation(async options => { if (options.jsonSchema.name === 'audio_narration_draft') { entered(); await gate; } return original(options); });
    const first = h.author(h.args); await started;
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_RECOVERY_REQUIRED' });
    release(); await first; expect(h.complete).toHaveBeenCalledTimes(2); expect(h.operations.size).toBe(2); expect(h.generateAudio).toHaveBeenCalledTimes(1);
  });
  test('candidate source validation checks both the unchanged owned base and the newly generated owned audio', async () => {
    const h = await revisionHarness(), output = await h.author(h.args), before = h.readAudio.mock.calls.length;
    await expect(validateNativeSourceContract({ session: h.session, contract: output.nativeSourceContract, catalog: h.catalog,
      resolveContext: h.resolveContext, resolveTemplate: h.resolveTemplate, resolveAudioRevision: h.resolveAudioRevision,
      validateAudioContract: h.dependencies.validateAudioContract, guard: h.guard })).resolves.toHaveProperty('audioRevision');
    const ids = h.readAudio.mock.calls.slice(before).map(([request]) => request.receiptId);
    expect(ids).toContain(h.original.nativeSourceContract.audioNarration.audioSynthesisReceiptId);
    expect(ids).toContain(output.nativeSourceContract.audioNarration.audioSynthesisReceiptId);
  });
});

describe('native Audio materialization and final publication guards', () => {
  test('version materialization re-resolves owned audio between freshness guards and keeps its original candidate JSON unchanged', async () => {
    const h = await harness(), output = await h.author(h.args), original = JSON.stringify(output), fresh = jest.fn(async () => {});
    const document = await materializeAudioNarrationForVersion({ document: output.document, session: h.session,
      contract: output.nativeSourceContract, fresh, materialize: h.documents.materializeDocument });
    expect(fresh).toHaveBeenCalledTimes(2); expect(document.packaging.mediaAssets).toHaveLength(1);
    expect(Buffer.isBuffer(document.packaging.mediaAssets[0].bytes)).toBe(true); expect(JSON.stringify(output)).toBe(original);
    expect(h.readAudio.mock.calls.at(-1)[0]).toMatchObject({ owner: h.session.owner, scopeKind: 'authoring-session', scopeId: h.session._id,
      receiptId: output.nativeSourceContract.audioNarration.audioSynthesisReceiptId, scriptSHA256: output.nativeSourceContract.audioNarration.scriptSHA256 });
  });
  test.each(['scope', 'receipt', 'script', 'raw media'])('changed %s in a reference fails before materialization', async field => {
    const h = await harness(), output = await h.author(h.args), materialize = jest.fn();
    if (field === 'scope') output.document.packaging.generatedAudio.scopeId = 'b'.repeat(24);
    if (field === 'receipt') output.nativeSourceContract.audioNarration.audioSynthesisReceiptId = 'e'.repeat(32);
    if (field === 'script') output.nativeSourceContract.audioNarration.scriptSHA256 = 'd'.repeat(64);
    if (field === 'raw media') output.document.packaging.mediaAssets = [];
    await expect(materializeAudioNarrationForVersion({ document: output.document, session: h.session,
      contract: output.nativeSourceContract, fresh: async () => {}, materialize })).rejects.toMatchObject({ code: 'AUTHORING_AUDIO_CONTRACT' });
    expect(materialize).not.toHaveBeenCalled();
  });
  test('source changes during owned audio validation are checked again before returning a reusable source contract', async () => {
    const h = await harness(), output = await h.author(h.args);
    const validateAudioContract = async options => {
      await validateAudioNarrationNativeContract({ ...options, readAudio: h.readAudio });
      const context = h.context(); context.materials[0].updatedAt = '2026-10-02T00:00:00.000Z'; h.setContext(context);
    };
    await expect(validateNativeSourceContract({ session: h.session, contract: output.nativeSourceContract,
      catalog: h.catalog, resolveContext: h.resolveContext, validateAudioContract })).rejects.toMatchObject({ code: 'AUTHORING_SOURCE_CHANGED' });
  });
  test.each(['save', 'accept'])('actual %s boundary refuses stale generated Audio sources before content/version/session mutation', async boundary => {
    const h = await harness(), output = await h.author(h.args), changed = h.context(); changed.materials[0].updatedAt = '2026-10-02T00:00:00.000Z';
    jest.spyOn(Folder, 'findOne').mockResolvedValue(changed.course); jest.spyOn(Material, 'find').mockResolvedValue(changed.materials);
    jest.spyOn(LearningObjective, 'find').mockResolvedValue(changed.objectives);
    jest.spyOn(Quiz, 'find').mockResolvedValue([{ _id: 'b'.repeat(24), folder: h.session.courseId, learningObjectives: h.session.objectiveIds }]);
    const init = jest.spyOn(AuthoringVersion, 'init').mockResolvedValue(); const contentInit = jest.spyOn(H5PContent, 'init').mockResolvedValue();
    const mutation = jest.spyOn(AuthoringSession, 'findOneAndUpdate').mockResolvedValue(null);
    const create = jest.spyOn(AuthoringVersion, 'create').mockResolvedValue({});
    const promise = boundary === 'save' ? createVersion({ session: h.session, run: h.run, ...output, assertActive: h.guard })
      : acceptVersion(h.session, { _id: 'a'.repeat(24), parentId: null, state: 'candidate', ...output }, h.run, h.guard);
    await expect(promise).rejects.toMatchObject({ code: 'AUTHORING_SOURCE_CHANGED' });
    expect(init).not.toHaveBeenCalled(); expect(contentInit).not.toHaveBeenCalled(); expect(mutation).not.toHaveBeenCalled(); expect(create).not.toHaveBeenCalled();
  });
});

describe('approved native Audio scope is issued only by the guarded parent', () => {
  function explicitApproval(h) {
    h.run.kind = 'approve'; h.run.status = 'running'; h.run.input = { planRevision: h.session.nativePlan.revision };
    h.args.plan = h.session.nativePlan;
  }
  test('fresh current explicit approval attests the plan revision and binds the shared narration operation', async () => {
    const h = await harness(); explicitApproval(h);
    const output = await h.author(h.args);
    expect(output.document.library).toBe(library);
    const record = [...h.receipts.rows.values()][0];
    expect(record.requirements.applicationReviewScope).toMatchObject({ stage: 'approved-native-audio-plan-candidate',
      owner: h.session.owner, scopeKind: 'authoring-session', scopeId: h.session._id,
      approvedPlanRevision: h.session.nativePlan.revision, approvalRunId: h.run._id,
      sourceContractSignature64: h.session.nativePlan.sourceSignature });
    const review = h.complete.mock.calls.find(([options]) => options.jsonSchema.name !== 'audio_narration_draft')[0];
    expect(review.prompt).toContain('APPLICATION-OWNED APPROVED NATIVE AUDIO WORKFLOW: ' + APPROVED_NATIVE_AUDIO_REVIEW_GUIDANCE);
    expect(review.prompt).toContain(h.args.plan.instructions); expect(h.guard).toHaveBeenCalled();
    expect(h.generateAudio).toHaveBeenCalledTimes(1);
  });
  test.each(['stale plan revision', 'wrong owner', 'wrong session', 'not running', 'missing lease', 'plan not generating'])('%s cannot attest approval or dispatch a model', async change => {
    const h = await harness(); explicitApproval(h);
    if (change === 'stale plan revision') h.run.input.planRevision++;
    if (change === 'wrong owner') h.run.owner = 'a'.repeat(24);
    if (change === 'wrong session') h.run.sessionId = 'b'.repeat(24);
    if (change === 'not running') h.run.status = 'succeeded';
    if (change === 'missing lease') h.run.leaseToken = '';
    if (change === 'plan not generating') h.args.plan = { ...h.session.nativePlan, status: 'awaiting_approval' };
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_REVIEW_SCOPE' });
    expect(h.complete).not.toHaveBeenCalled(); expect(h.generateAudio).not.toHaveBeenCalled();
  });
  test('a failed source/lease guard prevents issuance and preserves zero model/speech calls', async () => {
    const h = await harness(); explicitApproval(h);
    h.guard.mockRejectedValue(Object.assign(new Error('The execution lease is no longer current.'), { code: 'AUTHORING_RUN_STALE' }));
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_RUN_STALE' });
    expect(h.complete).not.toHaveBeenCalled(); expect(h.generateAudio).not.toHaveBeenCalled();
  });
  test('legacy non-explicit test path and completed native replay remain readable without claiming explicit UI approval', async () => {
    const h = await harness(), output = await h.author(h.args);
    const record = [...h.receipts.rows.values()][0]; expect(record.requirements).not.toHaveProperty('applicationReviewScope');
    expect(h.complete.mock.calls.find(([options]) => options.jsonSchema.name !== 'audio_narration_draft')[0].prompt)
      .not.toContain('APPLICATION-OWNED APPROVED NATIVE AUDIO WORKFLOW:');
    expect(await h.author(h.args)).toEqual(output); expect(h.complete).toHaveBeenCalledTimes(2); expect(h.generateAudio).toHaveBeenCalledTimes(1);
  });
});
