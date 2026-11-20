import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import AdmZip from 'adm-zip';
import dotenv from 'dotenv';
import { expect, jest, test } from '@jest/globals';
import { FIND_THE_HOTSPOT_LIVE_PLAN, getFindTheHotspotLivePlan, createFindTheHotspotCallGate, runFindTheHotspotNativeScope,
  findTheHotspotLiveInstruction, buildFindTheHotspotPinInput, cleanupFindTheHotspotLiveResources,
  validateFindTheHotspotSourceReferences, assertOwnedFindTheHotspotArchive, runFindTheHotspotLiveSmoke,
  expectedFindTheHotspotLumiSaveFixture, persistAndValidateFindTheHotspotNativeArchive } from '../../../../scripts/h5p-live-find-the-hotspot-smoke.mjs';
import { createMemoryCallGate, createNativeExecutionCache, safeMemoryLiveError } from '../../../../scripts/h5p-live-memory-smoke.mjs';
import { findTheHotspotOwnedFixture, createOwnedFindTheHotspotPackage, protectedFindTheHotspotParameters } from '../../../../scripts/h5p-live-find-the-hotspot-smoke.mjs';
import { imageHotspotQuestionRequestChangesProtectedFields } from '../../services/imageHotspotQuestionActivityContracts.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import { imageHotspotQuestionGenerationFixture, verdict } from '../fixtures/imageHotspotQuestionGenerationFixture.js';
import { imageHotspotQuestionNativeReviewContext } from '../../services/ownedMediaPolicies/imageHotspotQuestionOwnedTemplatePolicy.js';
const findTheHotspotGenerationFixture = imageHotspotQuestionGenerationFixture;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const script = path.join(root, 'scripts/h5p-live-find-the-hotspot-smoke.mjs');
const SemanticsEnforcer = createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const requestId = '33333333-3333-4333-8333-333333333333';
const draftOptions = { jsonSchema: { name: 'find_the_hotspot_task_text' }, maxTokens: 12000 };
const reviewOptions = { jsonSchema: { name: 'question_semantic_review' }, maxTokens: 12000 };

test('default/plan CLI reads no env file and calls no database or network transport, even with hostile configured endpoints', () => {
  const preload = `import { createRequire } from 'node:module';
const require=createRequire(${JSON.stringify(path.join(root, 'package.json'))});
require('dotenv').config=()=>{throw new Error('UNEXPECTED_ENV_READ')};
require('mongoose').connect=()=>{throw new Error('UNEXPECTED_DATABASE_CONNECT')};
globalThis.fetch=()=>{throw new Error('UNEXPECTED_FETCH')};
require('node:net').Socket.prototype.connect=()=>{throw new Error('UNEXPECTED_SOCKET_CONNECT')};
const disk=await import('node:fs/promises');for(const name of ['mkdir','mkdtemp','writeFile','rm'])disk.default[name]=()=>{throw new Error('UNEXPECTED_DISK_MUTATION')};`;
  for (const args of [[], ['--plan'], ['--plan', '--local-mongo'], ['--normal-only'], ['--plan', '--normal-only'], ['--plan', '--normal-only', '--local-mongo'], ['--native-only'], ['--plan', '--native-only'], ['--plan', '--native-only', '--local-mongo']]) {
    const result = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(preload)}`, script, ...args],
      { cwd: root, encoding: 'utf8', timeout: 15000, env: { ...process.env, RAG_SKIP_AUTO_INIT: 'true', MONGODB_URI: 'invalid-endpoint', QDRANT_URL: 'invalid-endpoint' } });
    expect(result.status).toBe(0); expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual(getFindTheHotspotLivePlan({ normalOnly: args.includes('--normal-only'), nativeOnly: args.includes('--native-only') }));
  }
  expect(FIND_THE_HOTSPOT_LIVE_PLAN).toMatchObject({ maximumModelCalls: 4, maximumDraftCalls: 2, maximumReviewCalls: 2,
    maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false, teacherHotspotCount: 2, textSlots: 1, graded: true });
});
test.each([['--unexpected'], ['--execute', '--unexpected'], ['--execute', '--plan'], ['--native-only', '--normal-only'], ['--execute', '--native-only', '--normal-only']])('unsafe/ambiguous CLI flags refuse execution: %j', args => {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', timeout: 10000 });
  expect(result.status).toBe(1); expect(JSON.parse(result.stdout)).toEqual({ code: 'UNKNOWN_ARGUMENT', paidCalls: 0 });
});

test('conflicting programmatic scope flags fail before reading env or replacing global output handlers', async () => {
  const readEnv = jest.spyOn(dotenv, 'config'), write = process.stdout.write;
  try {
    await expect(runFindTheHotspotLiveSmoke({ normalOnly: true, nativeOnly: true })).rejects.toMatchObject({ code: 'CONFLICTING_SCOPE_FLAGS' });
    expect(readEnv).not.toHaveBeenCalled(); expect(process.stdout.write).toBe(write);
  } finally { readEnv.mockRestore(); }
});

test('native-only call gate buys one native draft/review and prevents normal rebuying before invocation', async () => {
  expect(getFindTheHotspotLivePlan({ nativeOnly: true })).toMatchObject({ scopes: ['native'], maximumModelCalls: 2,
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumTokensPerCall: 4000 });
  const invoke = jest.fn(async () => ({ content: 'synthetic', usage: { totalTokens: 4 } }));
  const gate = createFindTheHotspotCallGate({ nativeOnly: true, invoke });
  expect(() => gate.complete('normal', draftOptions)).toThrow('NORMAL_SCOPE_DISABLED');
  expect(() => gate.complete('normal', reviewOptions)).toThrow('NORMAL_SCOPE_DISABLED');
  await gate.complete('native', draftOptions); await gate.complete('native', reviewOptions);
  await expect(gate.complete('native', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(2); expect(gate.total()).toBe(2); expect(gate.counts.normal).toEqual({ draft: 0, review: 0 });
});
test('brief contains no source-only glossary answer terms and requests bounded task text without changing teacher region key', () => {
  expect(imageHotspotQuestionRequestChangesProtectedFields(findTheHotspotLiveInstruction)).toBe(false);
  expect(findTheHotspotLiveInstruction).not.toMatch(/Findlux|Findleaf|Findsap/);
  expect(findTheHotspotLiveInstruction).toContain('teacher-designated upper-left target exactly');
  expect(findTheHotspotLiveInstruction).toContain('does not exercise runtime grading');
});
test.each([1234567890, 'owned-find-the-hotspot'])('typed pin always stringifies Lumi ID %j and explicitly chooses FindTheHotspot', contentId => {
  expect(buildFindTheHotspotPinInput({ owner, quizId, contentId, requestId, type: 'memory-game', params: {} }))
    .toEqual({ owner, quizId, contentId: String(contentId), requestId, type: 'find-the-hotspot' });
});
test.each([{ owner: 'invalid' }, { quizId: 'invalid' }, { requestId: 'short' }, { contentId: '../images/a.png' }])('invalid pin interface rejects before store/provider work %#', change => {
  expect(() => buildFindTheHotspotPinInput({ owner, quizId, contentId: 1, requestId, ...change })).toThrow();
});
test('reused four-call gate caps tokens, persists started/returned raw synthetic results and never serializes request credentials', async () => {
  const records = [], invoke = jest.fn(async () => ({ content: '{"source":"synthetic"}', model: 'offline', usage: { totalTokens: 13 } }));
  const gate = createMemoryCallGate({ invoke, write: async record => records.push(structuredClone(record)) });
  for (const scope of ['normal', 'native']) { await gate.complete(scope, { ...draftOptions, llmConfig: { apiKey: 'SECRET_FIXTURE' } }); await gate.complete(scope, reviewOptions); }
  expect(gate.total()).toBe(4); expect(invoke).toHaveBeenCalledTimes(4);
  expect(invoke.mock.calls.every(([options]) => options.maxTokens === 4000)).toBe(true);
  expect(records.filter(record => record.outcome === 'started')).toHaveLength(4);
  expect(records.filter(record => record.outcome === 'returned')).toHaveLength(4);
  expect(JSON.stringify(records)).not.toMatch(/SECRET_FIXTURE|apiKey|llmConfig|prompt/);
  await expect(gate.complete('normal', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(4);
});
test('normal-only plan and actual gate permit exactly one normal draft/review while blocking native work before invocation', async () => {
  expect(getFindTheHotspotLivePlan({ normalOnly: true })).toMatchObject({ scopes: ['normal'], maximumModelCalls: 2,
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false });
  const invoke = jest.fn(async () => ({ content: 'synthetic', usage: { totalTokens: 4 } }));
  const gate = createFindTheHotspotCallGate({ normalOnly: true, invoke });
  await gate.complete('normal', draftOptions); await gate.complete('normal', reviewOptions);
  expect(gate.total()).toBe(2); expect(gate.counts.native).toEqual({ draft: 0, review: 0 });
  expect(() => gate.complete('native', draftOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  expect(() => gate.complete('native', reviewOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  await expect(gate.complete('normal', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(2); expect(invoke.mock.calls.every(([options]) => options.maxTokens === 4000)).toBe(true);
});
test('normal-only production native-scope branch does not call native generation/completion/save or write a local replay receipt', async () => {
  const complete = jest.fn(), save = jest.fn(), write = jest.fn(), source = findTheHotspotOwnedFixture();
  const gate = createFindTheHotspotCallGate({ normalOnly: true, invoke: complete });
  const work = jest.fn(async () => {
    const generated = await generateStudioActivity({ library: source.library, instructions: findTheHotspotLiveInstruction, catalog: getStudioCatalog(),
      template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
      templateContentId: 'synthetic-owned-find-the-hotspot', complete: options => gate.complete('native', options) });
    return save(generated.document);
  });
  const execute = createNativeExecutionCache({ write });
  expect(await runFindTheHotspotNativeScope({ normalOnly: true, execute, requestId: 'normal-only', signature: 'same-owned-scope', work, gate }))
    .toEqual({ notExecuted: true, applicationReplayVerified: false });
  expect(work).not.toHaveBeenCalled(); expect(complete).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled(); expect(gate.total()).toBe(0);
});
test.each(['completed', 'failed'])('default both-path native-scope %s result keeps qualified replay behavior', async phase => {
  const gate = createFindTheHotspotCallGate({ invoke: jest.fn(async () => ({ content: 'synthetic' })) });
  const work = jest.fn(async () => {
    await gate.complete('native', draftOptions);
    if (phase === 'failed') throw Object.assign(new Error('Known failure.'), { code: 'H5P_AI_INVALID' });
    await gate.complete('native', reviewOptions); return { success: true };
  });
  const result = await runFindTheHotspotNativeScope({ execute: createNativeExecutionCache(), requestId: 'both-path', signature: 'owned-scope', work, gate });
  expect(result).toMatchObject({ success: phase === 'completed', localReplayModelCallsAdded: 0, applicationReplayVerified: false });
  if (phase === 'failed') expect(result).toMatchObject({ code: 'H5P_AI_INVALID', replayFailure: { code: 'H5P_AI_INVALID' } });
  expect(work).toHaveBeenCalledTimes(1); expect(gate.counts.normal).toEqual({ draft: 0, review: 0 });
});
test('the actual normal durable factory consumes one bounded draft/review and completes replay without invoking the gate again', async () => {
  const f = await findTheHotspotGenerationFixture();
  try {
    const actualResponse = f.llm.streamCompletion.getMockImplementation();
    f.llm.streamCompletion.mockImplementation(async (...args) => ({ ...await actualResponse(...args), usage: {
      prompt_tokens: 100, completion_tokens: 20, total_tokens: 120,
      prompt_tokens_details: { cached_tokens: 3, cache_write_tokens: 2 }, completion_tokens_details: { reasoning_tokens: 4 }
    } }));
    const gate = createFindTheHotspotCallGate({ invoke: (options, chunk) => f.llm.streamCompletion(options, chunk) });
    const facade = { resolveUserLLMConfig: f.llm.resolveUserLLMConfig, streamCompletion: (options, chunk) => gate.complete('normal', options, chunk) };
    const first = await f.run({}, { llmService: facade });
    expect(await f.run({}, { llmService: facade })).toEqual(first);
    expect(gate.counts).toEqual({ normal: { draft: 1, review: 1 }, native: { draft: 0, review: 0 } });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
    expect(f.receipts.rows[0].phase).toBe('completed'); expect(f.versions).toHaveLength(2);
    expect(first.tokenUsage).toEqual({ totalTokens: 240, promptTokens: 200, completionTokens: 40, cachedTokens: 6, cacheWriteTokens: 4, reasoningTokens: 8 });
    expect(first.questionData.content).toEqual({ nativeActivityVersionId: f.receipts.rows[0].resultVersionId });
    expect(f.llm.streamCompletion.mock.calls.every(([options]) => options.maxTokens <= 4000)).toBe(true);
    const schema = f.llm.streamCompletion.mock.calls[0][0].jsonSchema;
    expect(schema.name).toBe('find_the_hotspot_task_text'); expect(schema.schema.required).toEqual(expect.arrayContaining(['questionText', 'content', 'explanation']));
    const review = f.llm.streamCompletion.mock.calls.find(([options]) => options.jsonSchema.name === 'question_semantic_review')[0];
    expect(review.prompt).toContain('TRUSTED ORIGINAL TEACHER TASK (server-provided task data):');
    expect(review.prompt).toContain(f.template.slots[0].text);
    expect(review.prompt).toContain(f.draft.content.textPatches[0].text);
  } finally { await f.dispose(); }
});
test('actual native compact strategy exposes only the existing required task slot and keeps the teacher target/geometry separate from source facts', async () => {
  const source = findTheHotspotOwnedFixture();
  const invoke = jest.fn(async options => {
    if (options.jsonSchema.name === 'question_semantic_review') return { content: JSON.stringify(verdict) };
    expect(options.jsonSchema.name).toBe('studio_find_the_hotspot_task_text');
    const patches = options.jsonSchema.schema.properties.params.properties.textPatches;
    expect(patches.minItems).toBe(1); expect(patches.maxItems).toBe(1);
    expect(patches.items.properties.slotId.enum).toEqual(['hotspot-question-task-description-slot']);
    return { content: JSON.stringify({ title: 'Read the selected course glossary', params: { textPatches: [{
      slotId: patches.items.properties.slotId.enum[0], text: 'Find the teacher-designated upper-left region. Recall that Findlux supplies energy to Findleaf, which produces stored sugar called Findsap.' }] } }) };
  });
  const gate = createFindTheHotspotCallGate({ invoke });
  const work = jest.fn(async () => {
    const generated = await generateStudioActivity({ library: source.library, instructions: findTheHotspotLiveInstruction,
      context: 'SELECTED COURSE EVIDENCE: Findlux supplies energy to Findleaf, which produces stored sugar called Findsap.',
      catalog: getStudioCatalog(), template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
      templateContentId: 'synthetic-owned-hotspot-question', complete: options => gate.complete('native', options) });
    expect(protectedFindTheHotspotParameters(generated.document.parameters)).toEqual(protectedFindTheHotspotParameters(source.params));
    expect(source.params.imageHotspotQuestion.backgroundImageSettings.path).toBe('images/teacher-hotspot-question.png');
    expect(generated.document.parameters.imageHotspotQuestion.hotspotSettings.taskDescription).toContain('Findsap');
    expect(generated.document.parameters.imageHotspotQuestion.hotspotSettings.hotspot[0].computedSettings).toMatchObject({ x: 0, y: 0 });
    expect(generated.provenance.attempts).toBe(1);
    await reviewQuestionSemantics({ questionText: generated.document.metadata.title, content: generated.document.parameters }, {
      scope: 'activity', questionType: source.library, relevantContent: [{ content: 'Findlux supplies energy to Findleaf, which produces stored sugar called Findsap.' }],
      instructorRequest: findTheHotspotLiveInstruction, instructorContext: JSON.stringify({ workflowContext: { stage: 'native_revision_candidate_review',
        reviewTask: 'Assess the source-grounded native candidate against the instructor request and retained teacher constraints.' },
        learningObjectives: ['Explain the selected course glossary.'],
        ...imageHotspotQuestionNativeReviewContext({ library: source.library, parameters: source.params }) }),
      complete: options => gate.complete('native', options) });
    return { success: true, reviewed: true };
  });
  let workError; const originalWork = work.getMockImplementation();
  work.mockImplementation(async () => { try { return await originalWork(); } catch (error) { workError = error; throw error; } });
  const result = await runFindTheHotspotNativeScope({ execute: createNativeExecutionCache(), requestId,
    signature: 'exact-teacher-target-and-evidence', work, gate });
  if (workError) throw workError;
  expect(result).toMatchObject({ success: true, localReplayModelCallsAdded: 0, applicationReplayVerified: false });
  expect(work).toHaveBeenCalledTimes(1); expect(invoke).toHaveBeenCalledTimes(2); expect(gate.counts.native).toEqual({ draft: 1, review: 1 });
  const request = invoke.mock.calls[0][0];
  expect(request.prompt).toContain('"textSlots"'); expect(request.prompt).toContain('"slotId":"hotspot-question-task-description-slot"');
  expect(request.prompt).not.toContain('images/teacher-hotspot-question.png');
  expect(request.prompt).not.toContain('computedSettings'); expect(request.prompt).not.toContain('feedbackText');
  const semanticReview = invoke.mock.calls.find(([options]) => options.jsonSchema.name === 'question_semantic_review')[0];
  expect(semanticReview.prompt).toContain('trustedBaselineTaskInstructions');
  expect(semanticReview.prompt).toContain('originalTeacherTask');
  expect(semanticReview.prompt).toContain(source.params.imageHotspotQuestion.hotspotSettings.taskDescription);
  expect(semanticReview.prompt).toContain('Findlux supplies energy');
  expect(semanticReview.prompt).toContain('native_revision_candidate_review');
});
test('actual native malformed output repair cannot purchase a second Find the Hotspot draft', async () => {
  const source = findTheHotspotOwnedFixture(), invoke = jest.fn(async () => ({ content: JSON.stringify({ title: 'Invalid task', params: { textPatches: [] } }), model: 'offline' }));
  const gate = createMemoryCallGate({ invoke });
  await expect(generateStudioActivity({ library: source.library, instructions: findTheHotspotLiveInstruction, catalog: getStudioCatalog(),
    template: { library: source.library, params: { params: source.params, metadata: source.metadata } }, templateContentId: 'synthetic-owned-hotspot-question',
    complete: options => gate.complete('native', options) })).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(1); expect(gate.counts.native.draft).toBe(1);
});
test('uncertain provider outcome retains partial synthetic response and safe code, with no implicit retry or private error/config', async () => {
  const records = [], invoke = jest.fn(async (_options, chunk) => {
    chunk('partial synthetic reading'); throw Object.assign(new Error('Authorization: SECRET_FIXTURE'), { code: 'NETWORK_INTERRUPTED', config: { apiKey: 'SECRET_FIXTURE' } });
  });
  const gate = createMemoryCallGate({ invoke, write: async record => records.push(structuredClone(record)) });
  await expect(gate.complete('native', draftOptions)).rejects.toMatchObject({ code: 'NETWORK_INTERRUPTED' });
  await expect(gate.complete('native', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(1); expect(records.at(-1)).toMatchObject({ outcome: 'uncertain', content: 'partial synthetic reading', failure: { code: 'NETWORK_INTERRUPTED' } });
  expect(JSON.stringify(records)).not.toMatch(/Authorization|SECRET_FIXTURE|apiKey/);
  expect(safeMemoryLiveError({ code: 'FAILURE', message: 'SECRET_FIXTURE', headers: { Authorization: 'SECRET_FIXTURE' } })).toEqual({ code: 'FAILURE' });
});
test.each(['completed', 'failed'])('native %s local-cache replay adds no work but is explicitly not a durable application receipt', async phase => {
  const states = [], execute = createNativeExecutionCache({ write: async state => states.push(structuredClone(state)) });
  const work = jest.fn(async () => { if (phase === 'failed') throw Object.assign(new Error('Known failure.'), { code: 'H5P_AI_INVALID' }); return { reviewed: true }; });
  await Promise.allSettled([execute('same-request', 'same-source-digest', work)]);
  await Promise.allSettled([execute('same-request', 'same-source-digest', work)]);
  expect(work).toHaveBeenCalledTimes(1); expect(states.at(-1)).toMatchObject({ phase, localHarnessOnly: true });
  await expect(execute('same-request', 'different-digest', work)).rejects.toMatchObject({ code: 'LOCAL_EXECUTION_INPUT_CONFLICT' });
  expect(work).toHaveBeenCalledTimes(1);
});
function referencesFixture() {
  const materials = ['text', 'pdf', 'docx'].map((type, index) => ({ _id: String(index + 1), type, name: `Synthetic ${type}`, originalFileName: `find-the-hotspot-glossary.${type === 'text' ? 'txt' : type}` }));
  const reference = (index, extra = {}) => ({ materialId: materials[index]._id, materialName: materials[index].name, sourceFile: materials[index].originalFileName,
    chunkIndex: index, relevanceScore: 0.81, excerpt: 'Source reading.', ...extra });
  return { materials, references: [reference(0), reference(1, { pageNumber: 1, pageStart: 1, pageEnd: 1, excerpt: 'FINDHOTSPOTLIVEPDFPAGEONE Source.' }),
    reference(1, { pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'FINDHOTSPOTLIVEPDFPAGETWO Source.' }), reference(2)] };
}
test('source guard requires all selected native inventory materials, but only both PDF pages for normal bounded draft', () => {
  const value = referencesFixture(); expect(() => validateFindTheHotspotSourceReferences(value.references, value.materials)).not.toThrow();
  for (const material of value.materials) expect(() => validateFindTheHotspotSourceReferences(value.references.filter(reference => reference.materialId === material._id), [material], { finiteScores: true })).not.toThrow();
});
test.each(['foreign', 'decoy', 'missing-docx', 'one-page', 'wrong-marker', 'wrong-range', 'docx-page', 'chunk', 'file', 'name', 'score'])('source guard rejects %s loss/forgery', kind => {
  const value = referencesFixture();
  if (kind === 'foreign') value.references[0].materialId = 'foreign';
  if (kind === 'decoy') value.references[0].excerpt = 'SECRETDECOY';
  if (kind === 'missing-docx') value.references.pop();
  if (kind === 'one-page') value.references.splice(2, 1);
  if (kind === 'wrong-marker') value.references[2].excerpt = 'FINDHOTSPOTLIVEPDFPAGEONE';
  if (kind === 'wrong-range') value.references[1].pageStart = 2;
  if (kind === 'docx-page') value.references[3].pageNumber = 1;
  if (kind === 'chunk') delete value.references[0].chunkIndex;
  if (kind === 'file') value.references[0].sourceFile = 'some-other-source.txt';
  if (kind === 'name') value.references[0].materialName = 'Other source';
  if (kind === 'score') value.references[0].relevanceScore = NaN;
  expect(() => validateFindTheHotspotSourceReferences(value.references, value.materials, { finiteScores: true })).toThrow();
});
const settings = params => params.imageHotspotQuestion.hotspotSettings;
const task = params => settings(params).taskDescription;
const withTask = (params, text) => { const copy = structuredClone(params); settings(copy).taskDescription = text; return copy; };
let fixturePackage;
async function archiveFixture(change = () => {}) {
  const source = findTheHotspotOwnedFixture();
  if (!fixturePackage) {
    const originalCwd = process.cwd();
    try { process.chdir(root); fixturePackage = await createOwnedFindTheHotspotPackage(source); }
    finally { process.chdir(originalCwd); }
  }
  const zip = new AdmZip(fixturePackage);
  const params = JSON.parse(zip.readAsText('content/content.json')), manifest = JSON.parse(zip.readAsText('h5p.json'));
  change({ source, zip, params, manifest });
  zip.updateFile('content/content.json', Buffer.from(JSON.stringify(params))); zip.updateFile('h5p.json', Buffer.from(JSON.stringify(manifest)));
  return { source, buffer: zip.toBuffer() };
}
test('archive verifies one teacher PNG, original zero coordinates/correct flags/full licenses and recursive declared assets without claiming native scoring', async () => {
  const text = 'Find the teacher-designated upper-left region. Recall Findlux energy supports Findleaf and stores Findsap sugar.';
  const value = await archiveFixture(({ params }) => { settings(params).taskDescription = text; });
  const proof = assertOwnedFindTheHotspotArchive(value.buffer, value.source, { reviewedParameters: withTask(value.source.params, text), requireGroundedReading: true });
  expect(proof).toMatchObject({ hotspots: 2, files: 1, graded: true, runtimeScoringExecuted: false, reviewedReadingVerified: true,
    keyboardAnsweringClaimed: false, nativeScoreSnapshotCertified: false });
  expect(proof.declaredAssetChecks).toBeGreaterThan(0);
  expect(proof.nativeScoringPolicy).toContain('separate learner QA');
  expect(proof.nativeScoringPolicy).toContain('no keyboard/getXAPIData-success claim');
});
const reviewedTask = 'Find the teacher-designated upper-left region. Recall Findlux energy, Findleaf organism and Findsap sugar.';
test.each(['different', 'truncated', 'missing', 'empty', 'source-restored', 'html-wrapper'])('changed %s export task cannot pass the exact reviewed task guard', async kind => {
  const value = await archiveFixture(({ params }) => {
    if (kind === 'different') settings(params).taskDescription = 'Findlux, Findleaf and Findsap invented changed sentence.';
    if (kind === 'truncated') settings(params).taskDescription = reviewedTask.slice(0, -20);
    if (kind === 'missing') delete settings(params).taskDescription;
    if (kind === 'empty') settings(params).taskDescription = '';
    if (kind === 'html-wrapper') settings(params).taskDescription = `<p>${reviewedTask}</p>`;
  });
  expect(() => assertOwnedFindTheHotspotArchive(value.buffer, value.source,
    { reviewedParameters: withTask(value.source.params, reviewedTask), requireGroundedReading: true })).toThrow();
});
test.each(['original teacher instructions', 'SECRETDECOY', 'Findlux only'])('accepted-looking %s task still requires all source-only glossary facts', async text => {
  const value = await archiveFixture(({ params }) => { settings(params).taskDescription = text; });
  expect(() => assertOwnedFindTheHotspotArchive(value.buffer, value.source,
    { reviewedParameters: withTask(value.source.params, text), requireGroundedReading: true })).toThrow('SOURCE_ONLY_DESCRIPTION_TERMS_MISSING');
});
test.each(['correct-key', 'region-order', 'geometry', 'overlap', 'background-wrapper', 'fake-child-library', 'fake-alt', 'popup', 'localization', 'feedback', 'image-bytes',
  'copyright', 'license', 'license-version', 'license-extras', 'author', 'unknown-field', 'extra-file', 'missing-js', 'missing-css', 'patch'])('archive rejects %s protected mutation', async kind => {
  const value = await archiveFixture(({ params, manifest, zip }) => {
    const native = settings(params), file = params.imageHotspotQuestion.backgroundImageSettings;
    if (kind === 'correct-key') native.hotspot[0].userSettings.correct = false;
    if (kind === 'region-order') native.hotspot.reverse();
    if (kind === 'geometry') native.hotspot[0].computedSettings.x = 1;
    if (kind === 'overlap') native.hotspot[1].computedSettings.x = native.hotspot[1].computedSettings.y = 1;
    if (kind === 'background-wrapper') params.imageHotspotQuestion.backgroundImageSettings = { backgroundImage: file };
    if (kind === 'fake-child-library') file.library = 'H5P.Image 1.1';
    if (kind === 'fake-alt') file.alt = 'Invented visual meaning';
    if (kind === 'popup') native.showFeedbackAsPopup = true;
    if (kind === 'localization') native.l10n.retryText = 'Changed label';
    if (kind === 'feedback') native.hotspot[1].userSettings.feedbackText = 'Invented answer feedback';
    if (kind === 'image-bytes') zip.updateFile('content/images/teacher-hotspot-question.png', Buffer.from('Changed PNG'));
    if (kind === 'copyright') file.copyright.license = 'U';
    if (kind === 'license') manifest.license = 'U'; if (kind === 'license-version') manifest.licenseVersion = '3.0';
    if (kind === 'license-extras') manifest.licenseExtras = 'Changed'; if (kind === 'author') manifest.authors[0].name = 'Other author';
    if (kind === 'unknown-field') params.invented = true; if (kind === 'extra-file') zip.addFile('content/images/extra.png', Buffer.from('Unlisted'));
    if (kind === 'missing-js' || kind === 'missing-css') { const desc = JSON.parse(zip.readAsText('H5P.ImageHotspotQuestion-1.8/library.json'));
      zip.deleteFile(`H5P.ImageHotspotQuestion-1.8/${desc[kind === 'missing-js' ? 'preloadedJs' : 'preloadedCss'][0].path}`); }
    if (kind === 'patch') { const desc = JSON.parse(zip.readAsText('H5P.ImageHotspotQuestion-1.8/library.json')); desc.patchVersion = 1;
      zip.updateFile('H5P.ImageHotspotQuestion-1.8/library.json', Buffer.from(JSON.stringify(desc))); }
  });
  expect(() => assertOwnedFindTheHotspotArchive(value.buffer, value.source)).toThrow();
});
test.each(['raw-amp', 'literal-entity', 'math', 'quotes', 'unicode-255', 'amp-255'])('actual installed SemanticsEnforcer permits only the explicit seven plain Text serialization paths: %s', async kind => {
  const source = findTheHotspotOwnedFixture(), input = structuredClone(source.params);
  settings(input).taskDescription = kind === 'raw-amp' ? 'Findlux & Findleaf produce Findsap.' : kind === 'literal-entity' ? 'Findlux &amp; Findleaf produce Findsap.'
    : kind === 'math' ? 'Findlux &lt; Findleaf &gt; Findsap.' : kind === 'quotes' ? `Recall "Findlux", 'Findleaf' and Findsap.` : kind === 'unicode-255' ? '中'.repeat(255) : '&'.repeat(255);
  const actual = structuredClone(input);
  await new SemanticsEnforcer({ getSemantics: async name => getStudioCatalog().libraries.get(`${name.machineName} ${name.majorVersion}.${name.minorVersion}`).semantics })
    .enforceSemanticStructure(actual, { machineName: 'H5P.ImageHotspotQuestion', majorVersion: 1, minorVersion: 8 });
  const expected = expectedFindTheHotspotLumiSaveFixture({ ...source, params: input });
  expect(actual).toEqual(expected.params);
  expect(source.params.imageHotspotQuestion.hotspotSettings.hotspot[0].userSettings.feedbackText).toContain(' & ');
  const value = await archiveFixture(({ params }) => Object.assign(params, actual));
  const result = assertOwnedFindTheHotspotArchive(value.buffer, expectedFindTheHotspotLumiSaveFixture(source), { reviewedParameters: input, nativeReading: true });
  expect(result.taskDescription).toBe(task(actual));
  const wrong = await archiveFixture(({ params }) => { Object.assign(params, actual); settings(params).taskDescription += ' changed'; });
  expect(() => assertOwnedFindTheHotspotArchive(wrong.buffer, expectedFindTheHotspotLumiSaveFixture(source), { reviewedParameters: input, nativeReading: true })).toThrow();
});
test('normal export remains byte strict for teacher feedback while native expected serialization is limited to installed plain Text fields', async () => {
  const source = findTheHotspotOwnedFixture(), expected = expectedFindTheHotspotLumiSaveFixture(source);
  const value = await archiveFixture(({ params }) => Object.assign(params, structuredClone(expected.params)));
  expect(() => assertOwnedFindTheHotspotArchive(value.buffer, source)).toThrow('TEACHER_PARAMETERS_CHANGED');
  expect(assertOwnedFindTheHotspotArchive(value.buffer, expected, { reviewedParameters: source.params, nativeReading: true })).toMatchObject({ hotspots: 2, files: 1 });
  expect(expected.params.imageHotspotQuestion.hotspotSettings.hotspot[0].userSettings.feedbackText).toContain('&amp;');
  expect(source.params.imageHotspotQuestion.hotspotSettings.hotspot[0].userSettings.feedbackText).toContain(' & ');
});
test.each(['\n', '\r', '\r\n', '&#10;'])('native archive refuses protected-source task line breaks %j', async separator => {
  const value = await archiveFixture(({ params }) => { settings(params).taskDescription = 'Findlux' + separator + 'Findleaf Findsap.'; });
  expect(() => assertOwnedFindTheHotspotArchive(value.buffer, value.source)).toThrow('single-line');
});
test.each(['double-encoding', 'different-feedback', 'geometry', 'popup', 'copyright'])('known native serialization cannot excuse %s protected mutation', async kind => {
  const source = findTheHotspotOwnedFixture(), expected = expectedFindTheHotspotLumiSaveFixture(source);
  const value = await archiveFixture(({ params }) => {
    Object.assign(params, structuredClone(expected.params)); const native = settings(params);
    if (kind === 'double-encoding') native.hotspot[0].userSettings.feedbackText = native.hotspot[0].userSettings.feedbackText.replaceAll('&', '&amp;');
    if (kind === 'different-feedback') native.hotspot[1].userSettings.feedbackText += ' invented';
    if (kind === 'geometry') native.hotspot[1].computedSettings.x = 61;
    if (kind === 'popup') native.showFeedbackAsPopup = true;
    if (kind === 'copyright') params.imageHotspotQuestion.backgroundImageSettings.copyright.license = 'U';
  });
  expect(() => assertOwnedFindTheHotspotArchive(value.buffer, expected, { reviewedParameters: source.params, nativeReading: true })).toThrow('TEACHER_PARAMETERS_CHANGED');
});
test.each(['accepted', 'rejected'])('native returned ZIP is written unchanged before %s validation', async outcome => {
  const source = findTheHotspotOwnedFixture(), buffer = Buffer.from('returned raw bytes'), calls = [], writeArchive = jest.fn(async bytes => calls.push(['write', bytes]));
  const validateArchive = jest.fn((bytes, expected) => { calls.push(['guard', bytes]); expect(expected).toEqual(expectedFindTheHotspotLumiSaveFixture(source));
    if (outcome === 'rejected') throw Object.assign(new Error('Protected mutation'), { code: 'TEACHER_PARAMETERS_CHANGED' }); return { valid: true }; });
  const work = persistAndValidateFindTheHotspotNativeArchive({ buffer, source, writeArchive, validateArchive });
  if (outcome === 'rejected') await expect(work).rejects.toMatchObject({ code: 'TEACHER_PARAMETERS_CHANGED' }); else await expect(work).resolves.toEqual({ valid: true });
  expect(calls.map(([phase]) => phase)).toEqual(['write', 'guard']); expect(writeArchive.mock.calls[0][0]).toBe(buffer); expect(validateArchive.mock.calls[0][0]).toBe(buffer);
});
test('failed raw ZIP preservation prevents acceptance before the guard', async () => {
  const validateArchive = jest.fn(); await expect(persistAndValidateFindTheHotspotNativeArchive({ buffer: Buffer.from('original'), source: findTheHotspotOwnedFixture(),
    writeArchive: async () => { throw Object.assign(new Error('Diskfull'), { code: 'ENOSPC' }); }, validateArchive })).rejects.toMatchObject({ code: 'ENOSPC' });
  expect(validateArchive).not.toHaveBeenCalled();
});

function cleanupFixture() {
  const runId = 'a'.repeat(32), namespace = `create_live_find_hotspot_${runId}`, collection = `create-live-find-hotspot-${runId}`;
  const sentinel = { _id: runId, runId, namespace, collection, syntheticOnly: true };
  const state = { runId, namespace, collection, connected: true, freshDatabase: true, freshCollection: true,
    vectorPreflightVerified: true, uploadsAllocated: true, uploads: `/synthetic-temp/create-live-find-hotspot-${runId}-allocated`,
    initialCollections: ['preexisting-one'], initialDatabaseNames: ['preexisting-db'] };
  let deleted = false;
  const hooks = { db: { databaseName: namespace, collection: jest.fn(() => ({ findOne: jest.fn(async () => ({ ...sentinel })) })),
    dropDatabase: jest.fn(), admin: () => ({ listDatabases: jest.fn(async () => ({ databases: [{ name: 'preexisting-db' }] })) }) },
    qrequest: jest.fn(async (url, options) => {
      if (options?.method === 'DELETE') { deleted = true; return { ok: true }; }
      if (url === '/collections') return { ok: true, json: async () => ({ result: { collections: [{ name: 'preexisting-one' }] } }) };
      return { ok: !deleted, status: deleted ? 404 : 200 };
    }), disconnect: jest.fn(), remove: jest.fn(), readAllocation: jest.fn(async () => ({ runId, namespace, collection, syntheticOnly: true })),
    temporaryDirectory: '/synthetic-temp' };
  return { state, hooks };
}
test('cleanup deletes only exact sentinel-owned new resources and proves Mongo/Qdrant name snapshots unchanged', async () => {
  const { state, hooks } = cleanupFixture(), result = await cleanupFindTheHotspotLiveResources(state, hooks);
  expect(hooks.db.dropDatabase).toHaveBeenCalledTimes(1); expect(hooks.remove).toHaveBeenCalledWith(state.uploads);
  expect(hooks.qrequest.mock.calls.filter(([, options]) => options?.method === 'DELETE')).toEqual([[`/collections/${state.collection}`, { method: 'DELETE' }]]);
  expect(result.cleanup).toMatchObject({ mongoDatabaseDropped: true, vectorCollectionDropped: true,
    allocatedUploadsAndPrivateMediaRemoved: true, collectionSnapshotUnchanged: true, databaseSnapshotUnchanged: true });
  expect(result.finalNameHashes).toEqual([expect.stringMatching(/^[a-f0-9]{64}$/)]);
  expect(result.finalDatabaseNameHashes).toEqual([expect.stringMatching(/^[a-f0-9]{64}$/)]);
});
test.each(['mongo', 'vector', 'disconnect'])('%s cleanup failure still attempts the remaining exact allocated resources', async kind => {
  const { state, hooks } = cleanupFixture();
  if (kind === 'mongo') hooks.db.dropDatabase.mockRejectedValue(Object.assign(new Error('SECRET_FIXTURE'), { code: 'DROP_FAILED' }));
  if (kind === 'vector') hooks.qrequest.mockRejectedValue(Object.assign(new Error('SECRET_FIXTURE'), { code: 'VECTOR_FAILED' }));
  if (kind === 'disconnect') hooks.disconnect.mockRejectedValue(Object.assign(new Error('SECRET_FIXTURE'), { code: 'DISCONNECT_FAILED' }));
  const result = await cleanupFindTheHotspotLiveResources(state, hooks);
  expect(hooks.remove).toHaveBeenCalledWith(state.uploads); expect(hooks.disconnect).toHaveBeenCalled();
  if (kind !== 'mongo') expect(hooks.db.dropDatabase).toHaveBeenCalled();
  expect(JSON.stringify(result)).not.toContain('SECRET_FIXTURE');
});
test.each(['run-id', 'database-name', 'sentinel', 'sentinel-type', 'initial-db-collision', 'collection-name', 'vector-preflight',
  'initial-vector-collision', 'temp-root', 'upload-sentinel', 'old-memory-prefix', 'old-agamotto-prefix', 'old-hotspots-prefix', 'old-juxtaposition-prefix', 'old-pair-prefix'])
('cleanup refuses mismatched %s without deleting that resource', async kind => {
  const { state, hooks } = cleanupFixture();
  if (kind === 'run-id') state.runId = 'not-allocated';
  if (kind === 'database-name') hooks.db.databaseName = 'preexisting-db';
  if (kind === 'sentinel') hooks.db.collection.mockReturnValue({ findOne: jest.fn(async () => null) });
  if (kind === 'sentinel-type') hooks.db.collection.mockReturnValue({ findOne: jest.fn(async () => ({ _id: state.runId, runId: state.runId,
    namespace: state.namespace, collection: state.collection, syntheticOnly: 'true' })) });
  if (kind === 'initial-db-collision') state.initialDatabaseNames.push(state.namespace);
  if (kind === 'collection-name') state.collection = 'preexisting-one';
  if (kind === 'vector-preflight') state.vectorPreflightVerified = false;
  if (kind === 'initial-vector-collision') state.initialCollections.push(state.collection);
  if (kind === 'temp-root') state.uploads = '/synthetic-temp/preexisting-one';
  if (kind === 'upload-sentinel') hooks.readAllocation.mockResolvedValue({ syntheticOnly: true });
  if (kind.startsWith('old-')) {
    const prefix = kind === 'old-memory-prefix' ? 'memory' : kind === 'old-agamotto-prefix' ? 'agamotto' : kind === 'old-hotspots-prefix' ? 'image_hotspots' : kind === 'old-pair-prefix' ? 'image_pair' : 'juxtaposition';
    const vectorPrefix = kind === 'old-hotspots-prefix' ? 'image-hotspots' : kind === 'old-juxtaposition-prefix' ? 'image-juxtaposition' : kind === 'old-pair-prefix' ? 'image-pair' : prefix;
    state.namespace = `create_live_${prefix}_${state.runId}`; state.collection = `create-live-${vectorPrefix}-${state.runId}`;
    state.uploads = `/synthetic-temp/create-live-${vectorPrefix}-${state.runId}-allocated`;
  }
  await cleanupFindTheHotspotLiveResources(state, hooks);
  if (['run-id', 'database-name', 'sentinel', 'sentinel-type', 'initial-db-collision'].includes(kind) || kind.startsWith('old-')) expect(hooks.db.dropDatabase).not.toHaveBeenCalled();
  if (['run-id', 'collection-name', 'vector-preflight', 'initial-vector-collision'].includes(kind) || kind.startsWith('old-')) expect(hooks.qrequest).not.toHaveBeenCalled();
  if (['run-id', 'temp-root', 'upload-sentinel'].includes(kind) || kind.startsWith('old-')) expect(hooks.remove).not.toHaveBeenCalled();
});
test.each(['database', 'vector'])('%s snapshot mismatch is reported without deleting any preexisting name or claiming preservation', async kind => {
  const { state, hooks } = cleanupFixture();
  if (kind === 'database') hooks.db.admin = () => ({ listDatabases: async () => ({ databases: [{ name: 'unexpected-db' }] }) });
  else { const request = hooks.qrequest.getMockImplementation(); hooks.qrequest.mockImplementation((url, options) => url === '/collections'
    ? { ok: true, json: async () => ({ result: { collections: [{ name: 'unexpected-vector' }] } }) } : request(url, options)); }
  const { cleanup } = await cleanupFindTheHotspotLiveResources(state, hooks);
  expect(cleanup[kind === 'database' ? 'databaseSnapshotUnchanged' : 'collectionSnapshotUnchanged']).toBe(false);
  expect(cleanup[kind === 'database' ? 'mongoError' : 'vectorError'].code).toBe(kind === 'database' ? 'DATABASE_SNAPSHOT_CHANGED' : 'COLLECTION_SNAPSHOT_CHANGED');
  expect(hooks.db.dropDatabase).toHaveBeenCalledTimes(1);
  expect(hooks.qrequest.mock.calls.filter(([, options]) => options?.method === 'DELETE')).toEqual([[`/collections/${state.collection}`, { method: 'DELETE' }]]);
});
test('colliding/unallocated resources are untouched, including a temp path not allocated by this run', async () => {
  const { state, hooks } = cleanupFixture(); state.freshDatabase = false; state.freshCollection = false; state.uploadsAllocated = false;
  await cleanupFindTheHotspotLiveResources(state, hooks);
  expect(hooks.db.dropDatabase).not.toHaveBeenCalled(); expect(hooks.qrequest).not.toHaveBeenCalled(); expect(hooks.remove).not.toHaveBeenCalled();
  expect(hooks.readAllocation).not.toHaveBeenCalled();
});
