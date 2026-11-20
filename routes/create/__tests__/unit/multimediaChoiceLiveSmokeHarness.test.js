import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import AdmZip from 'adm-zip';
import dotenv from 'dotenv';
import { expect, jest, test } from '@jest/globals';
import { MULTIMEDIA_CHOICE_LIVE_PLAN, getMultimediaChoiceLivePlan, createMultimediaChoiceCallGate, runMultimediaChoiceNativeScope,
  multimediaChoiceLiveInstruction, buildMultimediaChoicePinInput, cleanupMultimediaChoiceLiveResources,
  validateMultimediaChoiceSourceReferences, assertOwnedMultimediaChoiceArchive, runMultimediaChoiceLiveSmoke,
  expectedMultimediaChoiceLumiSaveFixture, persistAndValidateMultimediaChoiceNativeArchive, validateMultimediaChoicePackageBuffer,
  buildMultimediaChoiceLiveReviewContext, createMultimediaChoiceEmbeddingGate } from '../../../../scripts/h5p-live-multimedia-choice-smoke.mjs';
import { createMemoryCallGate, createNativeExecutionCache, safeMemoryLiveError } from '../../../../scripts/h5p-live-memory-smoke.mjs';
import { multimediaChoiceOwnedFixture, createOwnedMultimediaChoicePackage, protectedMultimediaChoiceParameters } from '../../../../scripts/h5p-live-multimedia-choice-smoke.mjs';
import { multimediaChoiceRequestChangesProtectedFields } from '../../services/multimediaChoiceActivityContracts.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import { multimediaChoiceGenerationFixture, verdict } from '../fixtures/multimediaChoiceGenerationFixture.js';
import { multimediaChoiceNativeReviewContext } from '../../services/ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const script = path.join(root, 'scripts/h5p-live-multimedia-choice-smoke.mjs');
const SemanticsEnforcer = createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const requestId = '33333333-3333-4333-8333-333333333333';
const draftOptions = { jsonSchema: { name: 'multimedia_choice_question_text' }, maxTokens: 12000 };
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
    expect(JSON.parse(result.stdout)).toEqual(getMultimediaChoiceLivePlan({ normalOnly: args.includes('--normal-only'), nativeOnly: args.includes('--native-only') }));
  }
  expect(MULTIMEDIA_CHOICE_LIVE_PLAN).toMatchObject({ maximumModelCalls: 4, maximumDraftCalls: 2, maximumReviewCalls: 2,
    maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false, teacherOptionCount: 3, teacherCorrectOptionCount: 2, realOwnedImages: 3, textSlots: 1, graded: true });
});
test.each([['--unexpected'], ['--execute', '--unexpected'], ['--execute', '--plan'], ['--native-only', '--normal-only'], ['--execute', '--native-only', '--normal-only']])('unsafe/ambiguous CLI flags refuse execution: %j', args => {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', timeout: 10000 });
  expect(result.status).toBe(1); expect(JSON.parse(result.stdout)).toEqual({ code: 'UNKNOWN_ARGUMENT', paidCalls: 0 });
});

test('conflicting programmatic scope flags fail before reading env or replacing global output handlers', async () => {
  const readEnv = jest.spyOn(dotenv, 'config'), write = process.stdout.write;
  try {
    await expect(runMultimediaChoiceLiveSmoke({ normalOnly: true, nativeOnly: true })).rejects.toMatchObject({ code: 'CONFLICTING_SCOPE_FLAGS' });
    expect(readEnv).not.toHaveBeenCalled(); expect(process.stdout.write).toBe(write);
  } finally { readEnv.mockRestore(); }
});
test('mocked preflight malformed URL reports a safe code without credentials, stack, real network or filesystem mutations',()=>{
  const preload=`import {createRequire} from 'node:module';const require=createRequire(${JSON.stringify(path.join(root,'package.json'))});
require('dotenv').config=()=>{};require('mongoose').connect=()=>{throw new Error('UNEXPECTED_DATABASE_CONNECT')};
globalThis.fetch=()=>{throw new Error('UNEXPECTED_FETCH')};require('node:net').Socket.prototype.connect=()=>{throw new Error('UNEXPECTED_SOCKET_CONNECT')};
const disk=(await import('node:fs/promises')).default,original=disk.readFile.bind(disk),hash='a'.repeat(64);
disk.readFile=(filename,...args)=>String(filename).endsWith('h5p-ai-batch14/service-baseline-current.json')?Promise.resolve(JSON.stringify({batch:14,readOnly:true,freshProbe:true,
collectionCount:54,databaseCount:3,twoCollectionSnapshotsIdentical:true,apiPortClosed:true,frontendPortClosed:true,
collectionNameHashes:Array.from({length:54},(_,i)=>i.toString(16).padStart(64,'0')),databaseNameHashes:[hash,'b'.repeat(64),'c'.repeat(64)]})):original(filename,...args);
for(const key of ['mkdir','writeFile'])disk[key]=async()=>{};for(const key of ['mkdtemp','rm'])disk[key]=()=>{throw new Error('UNEXPECTED_DISK_MUTATION')};`;
  const result=spawnSync(process.execPath,['--import',`data:text/javascript,${encodeURIComponent(preload)}`,script,'--execute'],{
    cwd:root,encoding:'utf8',timeout:15000,env:{...process.env,RAG_SKIP_AUTO_INIT:'true',MONGODB_URI:'mongodb://synthetic:PRIVATE_FIXTURE_KEY@[malformed',QDRANT_URL:'http://localhost:6333'}});
  expect(result.status).toBe(1);expect(result.stderr).toBe('');expect(result.stdout).not.toMatch(/PRIVATE_FIXTURE_KEY|mongodb:|api-key|Authorization|Error:|at file:/);
  const record=JSON.parse(result.stdout.trim().split('\n').at(-1));expect(record).toMatchObject({success:false,failure:{stage:'preflight',code:'ERR_INVALID_URL'},modelCalls:{normal:{draft:0,review:0},native:{draft:0,review:0}},embeddingCalls:0});
});

test('native-only call gate buys one native draft/review and prevents normal rebuying before invocation', async () => {
  expect(getMultimediaChoiceLivePlan({ nativeOnly: true })).toMatchObject({ scopes: ['native'], maximumModelCalls: 2,
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumTokensPerCall: 4000 });
  const invoke = jest.fn(async () => ({ content: 'synthetic', usage: { totalTokens: 4 } }));
  const gate = createMultimediaChoiceCallGate({ nativeOnly: true, invoke });
  expect(() => gate.complete('normal', draftOptions)).toThrow('NORMAL_SCOPE_DISABLED');
  expect(() => gate.complete('normal', reviewOptions)).toThrow('NORMAL_SCOPE_DISABLED');
  await gate.complete('native', draftOptions); await gate.complete('native', reviewOptions);
  await expect(gate.complete('native', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(2); expect(gate.total()).toBe(2); expect(gate.counts.normal).toEqual({ draft: 0, review: 0 });
});
test('embedding gate reserves each real transport attempt and blocks call17 before invocation',async()=>{
  const embed=jest.fn(async inputs=>inputs.map(()=>[0.1,0.2])),gate=createMultimediaChoiceEmbeddingGate({embed});
  for(let i=0;i<16;i++)expect(await gate.embed(['synthetic source'])).toEqual([[0.1,0.2]]);
  await expect(gate.embed(['must not transmit'])).rejects.toMatchObject({code:'EMBEDDING_CALL_BUDGET'});
  expect(embed).toHaveBeenCalledTimes(16);expect(gate.total()).toBe(16);
});
test('uncertain embedding outcome is counted once and is never internally retried',async()=>{
  const failure=Object.assign(new Error('Synthetic uncertain outcome'),{code:'NETWORK_INTERRUPTED'}),embed=jest.fn(async()=>{throw failure;}),gate=createMultimediaChoiceEmbeddingGate({embed});
  await expect(gate.embed(['synthetic'])).rejects.toBe(failure);expect(embed).toHaveBeenCalledTimes(1);expect(gate.total()).toBe(1);
});
test('aborted embedding work and an absent transport are refused before any provider attempt',async()=>{
  const control=new AbortController(),embed=jest.fn();control.abort(Object.assign(new Error('Stopped'),{code:'TEST_ABORT'}));
  const gate=createMultimediaChoiceEmbeddingGate({embed,signal:control.signal});
  await expect(gate.embed(['synthetic'])).rejects.toMatchObject({code:'TEST_ABORT'});expect(gate.total()).toBe(0);expect(embed).not.toHaveBeenCalled();
  expect(()=>createMultimediaChoiceEmbeddingGate()).toThrow('EMBEDDING_TRANSPORT_REQUIRED');
});
test('brief contains no source-only glossary answers and requests bounded question text without changing teacher visual target/key', () => {
  expect(multimediaChoiceRequestChangesProtectedFields(multimediaChoiceLiveInstruction)).toBe(false);
  expect(multimediaChoiceLiveInstruction).not.toMatch(/Choicelux|Choiceleaf|Choicesap/);
  expect(multimediaChoiceLiveInstruction).toContain('original teacher-defined image question target');
  expect(multimediaChoiceLiveInstruction).toContain('does not exercise runtime grading');
});
test.each([1234567890, 'owned-multimedia-choice'])('typed pin always stringifies Lumi ID %j and explicitly chooses MultimediaChoice', contentId => {
  expect(buildMultimediaChoicePinInput({ owner, quizId, contentId, requestId, type: 'memory-game', params: {} }))
    .toEqual({ owner, quizId, contentId: String(contentId), requestId, type: 'multimedia-choice' });
});
test.each([{ owner: 'invalid' }, { quizId: 'invalid' }, { requestId: 'short' }, { contentId: '../images/a.png' }])('invalid pin interface rejects before store/provider work %#', change => {
  expect(() => buildMultimediaChoicePinInput({ owner, quizId, contentId: 1, requestId, ...change })).toThrow();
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
  expect(getMultimediaChoiceLivePlan({ normalOnly: true })).toMatchObject({ scopes: ['normal'], maximumModelCalls: 2,
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false });
  const invoke = jest.fn(async () => ({ content: 'synthetic', usage: { totalTokens: 4 } }));
  const gate = createMultimediaChoiceCallGate({ normalOnly: true, invoke });
  await gate.complete('normal', draftOptions); await gate.complete('normal', reviewOptions);
  expect(gate.total()).toBe(2); expect(gate.counts.native).toEqual({ draft: 0, review: 0 });
  expect(() => gate.complete('native', draftOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  expect(() => gate.complete('native', reviewOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  await expect(gate.complete('normal', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(2); expect(invoke.mock.calls.every(([options]) => options.maxTokens === 4000)).toBe(true);
});
test('normal-only production native-scope branch does not call native generation/completion/save or write a local replay receipt', async () => {
  const complete = jest.fn(), save = jest.fn(), write = jest.fn(), source = multimediaChoiceOwnedFixture();
  const gate = createMultimediaChoiceCallGate({ normalOnly: true, invoke: complete });
  const work = jest.fn(async () => {
    const generated = await generateStudioActivity({ library: source.library, instructions: multimediaChoiceLiveInstruction, catalog: getStudioCatalog(),
      template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
      templateContentId: 'synthetic-owned-multimedia-choice', complete: options => gate.complete('native', options) });
    return save(generated.document);
  });
  const execute = createNativeExecutionCache({ write });
  expect(await runMultimediaChoiceNativeScope({ normalOnly: true, execute, requestId: 'normal-only', signature: 'same-owned-scope', work, gate }))
    .toEqual({ notExecuted: true, applicationReplayVerified: false });
  expect(work).not.toHaveBeenCalled(); expect(complete).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled(); expect(gate.total()).toBe(0);
});
test.each(['completed', 'failed'])('default both-path native-scope %s result keeps qualified replay behavior', async phase => {
  const gate = createMultimediaChoiceCallGate({ invoke: jest.fn(async () => ({ content: 'synthetic' })) });
  const work = jest.fn(async () => {
    await gate.complete('native', draftOptions);
    if (phase === 'failed') throw Object.assign(new Error('Known failure.'), { code: 'H5P_AI_INVALID' });
    await gate.complete('native', reviewOptions); return { success: true };
  });
  const result = await runMultimediaChoiceNativeScope({ execute: createNativeExecutionCache(), requestId: 'both-path', signature: 'owned-scope', work, gate });
  expect(result).toMatchObject({ success: phase === 'completed', localReplayModelCallsAdded: 0, applicationReplayVerified: false });
  if (phase === 'failed') expect(result).toMatchObject({ code: 'H5P_AI_INVALID', replayFailure: { code: 'H5P_AI_INVALID' } });
  expect(work).toHaveBeenCalledTimes(1); expect(gate.counts.normal).toEqual({ draft: 0, review: 0 });
});
test('the actual normal durable factory consumes one bounded draft/review and completes replay without invoking the gate again', async () => {
  const f = await multimediaChoiceGenerationFixture();
  try {
    const actualResponse = f.llm.streamCompletion.getMockImplementation();
    f.llm.streamCompletion.mockImplementation(async (...args) => ({ ...await actualResponse(...args), usage: {
      prompt_tokens: 100, completion_tokens: 20, total_tokens: 120,
      prompt_tokens_details: { cached_tokens: 3, cache_write_tokens: 2 }, completion_tokens_details: { reasoning_tokens: 4 }
    } }));
    const gate = createMultimediaChoiceCallGate({ invoke: (options, chunk) => f.llm.streamCompletion(options, chunk) });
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
    expect(schema.name).toBe('multimedia_choice_question_text'); expect(schema.schema.required).toEqual(expect.arrayContaining(['questionText', 'content', 'explanation']));
    const review = f.llm.streamCompletion.mock.calls.find(([options]) => options.jsonSchema.name === 'question_semantic_review')[0];
    expect(review.prompt).toContain('TRUSTED ORIGINAL TEACHER TASK (server-provided task data):');
    expect(review.prompt).toContain(JSON.stringify(f.template.slots[0].text));
    expect(review.prompt).toContain(JSON.stringify(f.draft.content.textPatches[0].text));
  } finally { await f.dispose(); }
});
test('actual native compact strategy exposes only the existing question body and keeps teacher image choices/keys separate from source facts', async () => {
  const source = multimediaChoiceOwnedFixture();
  const invoke = jest.fn(async options => {
    if (options.jsonSchema.name === 'question_semantic_review') return { content: JSON.stringify(verdict) };
    expect(options.jsonSchema.name).toBe('studio_multimedia_choice_question_text');
    const patches = options.jsonSchema.schema.properties.params.properties.textPatches;
    expect(patches.minItems).toBe(1); expect(patches.maxItems).toBe(1);
    expect(patches.items.properties.slotId.enum).toEqual(['multimedia-choice-question-body-slot']);
    return { content: JSON.stringify({ title: 'Read the selected course glossary', params: { textPatches: [{
      slotId: patches.items.properties.slotId.enum[0], text: 'Choose the original teacher-defined image answers.\nRecall that Choicelux supplies energy to Choiceleaf, which produces stored sugar called Choicesap.' }] } }) };
  });
  const gate = createMultimediaChoiceCallGate({ invoke });
  const work = jest.fn(async () => {
    const generated = await generateStudioActivity({ library: source.library, instructions: multimediaChoiceLiveInstruction,
      context: 'SELECTED COURSE EVIDENCE: Choicelux supplies energy to Choiceleaf, which produces stored sugar called Choicesap.',
      catalog: getStudioCatalog(), template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
      templateContentId: 'synthetic-owned-multimedia-choice', complete: options => gate.complete('native', options) });
    expect(protectedMultimediaChoiceParameters(generated.document.parameters)).toEqual(protectedMultimediaChoiceParameters(source.params));
    expect(source.images.size).toBe(3);
    expect(generated.document.parameters.question).toContain('Choicesap');
    expect(generated.document.parameters.options.map(option=>option.correct)).toEqual([true,false,true]);
    expect(generated.document.parameters.options.map(option=>option.media.subContentId)).toEqual(source.params.options.map(option=>option.media.subContentId));
    expect(generated.provenance.attempts).toBe(1);
    await reviewQuestionSemantics({ questionText: generated.document.metadata.title, content: generated.document.parameters }, {
      scope: 'activity', questionType: source.library, relevantContent: [{ content: 'Choicelux supplies energy to Choiceleaf, which produces stored sugar called Choicesap.' }],
      instructorRequest: multimediaChoiceLiveInstruction, instructorContext: buildMultimediaChoiceLiveReviewContext({ library: source.library,
        parameters: source.params, learningObjectives: ['Explain the selected course glossary.'] }),
      complete: options => gate.complete('native', options) });
    return { success: true, reviewed: true };
  });
  let workError; const originalWork = work.getMockImplementation();
  work.mockImplementation(async () => { try { return await originalWork(); } catch (error) { workError = error; throw error; } });
  const result = await runMultimediaChoiceNativeScope({ execute: createNativeExecutionCache(), requestId,
    signature: 'exact-teacher-target-and-evidence', work, gate });
  if (workError) throw workError;
  expect(result).toMatchObject({ success: true, localReplayModelCallsAdded: 0, applicationReplayVerified: false });
  expect(work).toHaveBeenCalledTimes(1); expect(invoke).toHaveBeenCalledTimes(2); expect(gate.counts.native).toEqual({ draft: 1, review: 1 });
  const request = invoke.mock.calls[0][0];
  expect(request.prompt).toContain('"textSlots"'); expect(request.prompt).toContain('"slotId":"multimedia-choice-question-body-slot"');
  for(const filename of source.images.keys())expect(request.prompt).not.toContain(filename);
  expect(request.prompt).not.toContain('computedSettings'); expect(request.prompt).not.toContain('feedbackText');
  const semanticReview = invoke.mock.calls.find(([options]) => options.jsonSchema.name === 'question_semantic_review')[0];
  expect(semanticReview.prompt).toContain('trustedBaselineTaskInstructions');
  expect(semanticReview.prompt).toContain('originalTeacherTask');
  expect(semanticReview.prompt).toContain(JSON.stringify(multimediaChoiceNativeReviewContext({library:source.library,parameters:source.params}).trustedBaselineTaskInstructions.originalTeacherTask));
  expect(semanticReview.prompt).toContain('Choicelux supplies energy');
  expect(semanticReview.prompt).toContain('native_revision_candidate_review');
  expect(semanticReview.prompt).toContain('NATIVE OWNED MULTIMEDIA CHOICE QUESTION-TEXT REVIEW SCOPE');
  expect(semanticReview.prompt).toContain('All six review dimensions');
});
test('live native review context uses the exact production teacher task before objectives and rejects another library',()=>{
  const source=multimediaChoiceOwnedFixture(),objectives=['LONG_SELECTED_OBJECTIVE'];
  const context=buildMultimediaChoiceLiveReviewContext({library:source.library,parameters:source.params,learningObjectives:objectives});
  const data=JSON.parse(context);expect(data.trustedBaselineTaskInstructions).toEqual(multimediaChoiceNativeReviewContext({library:source.library,parameters:source.params}).trustedBaselineTaskInstructions);
  expect(context.indexOf('originalTeacherTask')).toBeLessThan(context.indexOf('LONG_SELECTED_OBJECTIVE'));
  expect(context).not.toMatch(/harness-only exemption|always approve|force.*true/i);
  expect(()=>buildMultimediaChoiceLiveReviewContext({library:'H5P.MultiChoice 1.16',parameters:source.params})).toThrow('NATIVE_REVIEW_LIBRARY_CHANGED');
});
test('actual native malformed output repair cannot purchase a second Multimedia Choice draft', async () => {
  const source = multimediaChoiceOwnedFixture(), invoke = jest.fn(async () => ({ content: JSON.stringify({ title: 'Invalid task', params: { textPatches: [] } }), model: 'offline' }));
  const gate = createMemoryCallGate({ invoke });
  await expect(generateStudioActivity({ library: source.library, instructions: multimediaChoiceLiveInstruction, catalog: getStudioCatalog(),
    template: { library: source.library, params: { params: source.params, metadata: source.metadata } }, templateContentId: 'synthetic-owned-multimedia-choice',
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
  const materials = ['text', 'pdf', 'docx'].map((type, index) => ({ _id: String(index + 1), type, name: `Synthetic ${type}`, originalFileName: `multimedia-choice-glossary.${type === 'text' ? 'txt' : type}` }));
  const reference = (index, extra = {}) => ({ materialId: materials[index]._id, materialName: materials[index].name, sourceFile: materials[index].originalFileName,
    chunkIndex: index, relevanceScore: 0.81, excerpt: 'Source reading.', ...extra });
  return { materials, references: [reference(0), reference(1, { pageNumber: 1, pageStart: 1, pageEnd: 1, excerpt: 'MMCLIVEPDFPAGEONE Source.' }),
    reference(1, { pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'MMCLIVEPDFPAGETWO Source.' }), reference(2)] };
}
test('source guard requires all selected native inventory materials, but only both PDF pages for normal bounded draft', () => {
  const value = referencesFixture(); expect(() => validateMultimediaChoiceSourceReferences(value.references, value.materials)).not.toThrow();
  for (const material of value.materials) expect(() => validateMultimediaChoiceSourceReferences(value.references.filter(reference => reference.materialId === material._id), [material], { finiteScores: true })).not.toThrow();
});
test.each(['foreign', 'decoy', 'missing-docx', 'one-page', 'wrong-marker', 'wrong-range', 'docx-page', 'chunk', 'file', 'name', 'score'])('source guard rejects %s loss/forgery', kind => {
  const value = referencesFixture();
  if (kind === 'foreign') value.references[0].materialId = 'foreign';
  if (kind === 'decoy') value.references[0].excerpt = 'SECRETDECOY';
  if (kind === 'missing-docx') value.references.pop();
  if (kind === 'one-page') value.references.splice(2, 1);
  if (kind === 'wrong-marker') value.references[2].excerpt = 'MMCLIVEPDFPAGEONE';
  if (kind === 'wrong-range') value.references[1].pageStart = 2;
  if (kind === 'docx-page') value.references[3].pageNumber = 1;
  if (kind === 'chunk') delete value.references[0].chunkIndex;
  if (kind === 'file') value.references[0].sourceFile = 'some-other-source.txt';
  if (kind === 'name') value.references[0].materialName = 'Other source';
  if (kind === 'score') value.references[0].relevanceScore = NaN;
  expect(() => validateMultimediaChoiceSourceReferences(value.references, value.materials, { finiteScores: true })).toThrow();
});
const body = text => `<p>${text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br>')}</p>`;
const withBody = (params,text) => ({...structuredClone(params),question:body(text)});
let fixturePackage;
async function archiveFixture(change=()=>{}) {
  const source=multimediaChoiceOwnedFixture();
  if(!fixturePackage){const before=process.cwd();try{process.chdir(root);fixturePackage=await createOwnedMultimediaChoicePackage(source);}finally{process.chdir(before);}}
  const zip=new AdmZip(fixturePackage),params=JSON.parse(zip.readAsText('content/content.json')),manifest=JSON.parse(zip.readAsText('h5p.json'));
  change({source,zip,params,manifest});zip.updateFile('content/content.json',Buffer.from(JSON.stringify(params)));zip.updateFile('h5p.json',Buffer.from(JSON.stringify(manifest)));
  return{source,buffer:zip.toBuffer()};
}
const reviewedTask='Choose the original teacher image answers.\nRecall Choicelux energy supports Choiceleaf and stores Choicesap sugar.';
test('archive verifies three licensed PNGs/four image references, teacher key/UUID/settings, exact reviewed body and recursive assets without executing scoring',async()=>{
  const value=await archiveFixture(({params})=>{params.question=body(reviewedTask);});
  const proof=assertOwnedMultimediaChoiceArchive(value.buffer,value.source,{reviewedParameters:withBody(value.source.params,reviewedTask),requireGroundedReading:true});
  expect(proof).toMatchObject({options:3,correctOptions:2,headerImageReferences:1,imageReferences:4,files:3,graded:true,
    runtimeScoringExecuted:false,reviewedReadingVerified:true,keyboardInteractionExecuted:false,teacherVisualKeyCertified:false});
  expect(proof.declaredAssetChecks).toBeGreaterThan(0);expect(Object.values(proof.runtimeAssetSHA256)).toEqual(expect.arrayContaining([expect.stringMatching(/^[a-f0-9]{64}$/)]));
  expect(proof.nativeScoringPolicy).toContain('separate learner QA');
  expect(await validateMultimediaChoicePackageBuffer(value.buffer)).toEqual({installedLumiPackageValidator:true});
});
test('normal package explicitly uses the persisted Learning Object envelope title while native must keep the complete teacher metadata',async()=>{
  const persistedQuizName='Persisted Learning Object envelope title',value=await archiveFixture(({manifest})=>{manifest.title=persistedQuizName;});
  expect(()=>assertOwnedMultimediaChoiceArchive(value.buffer,value.source)).toThrow('TEACHER_METADATA_CHANGED');
  expect(assertOwnedMultimediaChoiceArchive(value.buffer,value.source,{expectedEnvelopeTitle:persistedQuizName}).reviewedReadingVerified).toBe(true);
  expect(()=>assertOwnedMultimediaChoiceArchive(value.buffer,value.source,{expectedEnvelopeTitle:'Different unpersisted title'})).toThrow('TEACHER_METADATA_CHANGED');
  expect(()=>assertOwnedMultimediaChoiceArchive(value.buffer,value.source,{expectedEnvelopeTitle:persistedQuizName,nativeReading:true})).toThrow('NATIVE_ENVELOPE_TITLE_CHANGED');
});
test.each(['changed','added','removed'])('a %s root extraTitle cannot hide behind the normal envelope title exception',async kind=>{
  const value=await archiveFixture(({source,manifest})=>{
    if(kind==='added')manifest.extraTitle=source.metadata.title;
    else{source.metadata.extraTitle=source.metadata.title;if(kind==='changed')manifest.extraTitle='Changed native alias';}
  });
  expect(()=>assertOwnedMultimediaChoiceArchive(value.buffer,value.source)).toThrow('TEACHER_METADATA_CHANGED');
});
test('a matching existing teacher alias remains exact even when normal outer title is the persisted Learning Object name',async()=>{
  const title='Persisted Learning Object name',value=await archiveFixture(({source,manifest})=>{
    source.metadata.extraTitle=source.metadata.title;manifest.extraTitle=source.metadata.title;manifest.title=title;
  });
  expect(assertOwnedMultimediaChoiceArchive(value.buffer,value.source,{expectedEnvelopeTitle:title}).reviewedReadingVerified).toBe(true);
});
test.each(['different','truncated','missing','empty','source-restored','extra-wrapper','same-text-different-tags'])('changed %s export body cannot pass the exact reviewed HTML guard',async kind=>{
  const value=await archiveFixture(({params})=>{
    if(kind==='different')params.question=body('Choicelux Choiceleaf Choicesap unrelated wording');
    if(kind==='truncated')params.question=body(reviewedTask.slice(0,-20));
    if(kind==='missing')delete params.question;if(kind==='empty')params.question='';
    if(kind==='extra-wrapper')params.question=`<div>${body(reviewedTask)}</div>`;
    if(kind==='same-text-different-tags')params.question=`<div>${reviewedTask.replaceAll('\n','<br>')}</div>`;
  });
  expect(()=>assertOwnedMultimediaChoiceArchive(value.buffer,value.source,{reviewedParameters:withBody(value.source.params,reviewedTask),requireGroundedReading:true})).toThrow();
});
test.each(['original teacher instructions','SECRETDECOY','Choicelux only'])('accepted-looking %s body still requires all source-only glossary facts',async text=>{
  const value=await archiveFixture(({params})=>{params.question=body(text);});
  expect(()=>assertOwnedMultimediaChoiceArchive(value.buffer,value.source,{reviewedParameters:withBody(value.source.params,text),requireGroundedReading:true})).toThrow('SOURCE_ONLY_DESCRIPTION_TERMS_MISSING');
});
test.each(['correct-key','option-order','childUUID','child-library','child-metadata','alt','title','header-alt','headerUUID','header-binding','image-binding',
  'retry','solutions','singlePoint','questionType','passPercentage','confirmation','layout','localization','feedback','image-bytes','copyright',
  'root-title','root-extraTitle','license','license-version','license-extras','author','unknown-field','extra-file','missing-js','missing-css','patch'])('archive rejects %s protected mutation',async kind=>{
  const value=await archiveFixture(({params,manifest,zip})=>{
    const child=params.options[0].media,file=child.params.file;
    if(kind==='correct-key')params.options[1].correct=true;if(kind==='option-order')params.options.reverse();
    if(kind==='childUUID')child.subContentId='aaaaaaaa-aaaa-4bbb-8ccc-123456789abc';if(kind==='child-library')child.library='H5P.Image 1.0';
    if(kind==='child-metadata')child.metadata.authors[0].name='Other';if(kind==='alt')child.params.alt='Invented meaning';if(kind==='title')child.params.title='Invented hover';
    if(kind==='header-alt')params.media.type.params.alt='Invented header meaning';if(kind==='headerUUID')params.media.type.subContentId=child.subContentId;
    if(kind==='header-binding')params.media.type.params.file.path=params.options[1].media.params.file.path;
    if(kind==='image-binding')child.params.file.path=params.options[1].media.params.file.path;
    if(kind==='retry')params.behaviour.enableRetry=false;if(kind==='solutions')params.behaviour.enableSolutionsButton=false;
    if(kind==='singlePoint')params.behaviour.singlePoint=true;if(kind==='questionType')params.behaviour.questionType='auto';
    if(kind==='passPercentage')params.behaviour.passPercentage=50;if(kind==='confirmation')params.behaviour.confirmCheckDialog=true;
    if(kind==='layout')params.behaviour.maxAlternativesPerRow='2';if(kind==='localization')params.l10n.retry='Changed';
    if(kind==='feedback')params.overallFeedback[0].feedback='Invented teacher feedback';
    if(kind==='image-bytes')zip.updateFile('content/'+file.path,Buffer.from('Changed PNG'));
    if(kind==='copyright')file.copyright.license='U';if(kind==='license')manifest.license='U';if(kind==='license-version')manifest.licenseVersion='3.0';
    if(kind==='license-extras')manifest.licenseExtras='Changed';if(kind==='author')manifest.authors[0].name='Other';
    if(kind==='root-title')manifest.title='Changed native title';if(kind==='root-extraTitle')manifest.extraTitle='Invented alias';
    if(kind==='unknown-field')params.invented=true;if(kind==='extra-file')zip.addFile('content/images/extra.png',Buffer.from('Unlisted'));
    if(kind==='missing-js'||kind==='missing-css'){const desc=JSON.parse(zip.readAsText('H5P.MultiMediaChoice-0.3/library.json'));
      zip.deleteFile(`H5P.MultiMediaChoice-0.3/${desc[kind==='missing-js'?'preloadedJs':'preloadedCss'][0].path}`);}
    if(kind==='patch'){const desc=JSON.parse(zip.readAsText('H5P.MultiMediaChoice-0.3/library.json'));desc.patchVersion=1;zip.updateFile('H5P.MultiMediaChoice-0.3/library.json',Buffer.from(JSON.stringify(desc)));}
  });expect(()=>assertOwnedMultimediaChoiceArchive(value.buffer,value.source)).toThrow();
});
test.each(['amp2000','unicode2000','quotes-math-entities-newlines'])('actual installed Enforcer preserves protected parameters and only canonicalizes body br: %s',async kind=>{
  const source=multimediaChoiceOwnedFixture(),text=kind==='amp2000'?'&'.repeat(2000):kind==='unicode2000'?'中'.repeat(2000):`Choose "teacher" images & preserve literal '&amp;' with 2 < 3.\n第二行`,
    input=withBody(source.params,text),actual=structuredClone(input);
  await new SemanticsEnforcer({getSemantics:async name=>getStudioCatalog().libraries.get(`${name.machineName} ${name.majorVersion}.${name.minorVersion}`).semantics})
    .enforceSemanticStructure(actual,{machineName:'H5P.MultiMediaChoice',majorVersion:0,minorVersion:3});
  const expected=expectedMultimediaChoiceLumiSaveFixture({...source,params:input});expect(actual).toEqual(expected.params);
  const value=await archiveFixture(({params})=>Object.assign(params,actual));
  const proof=assertOwnedMultimediaChoiceArchive(value.buffer,expectedMultimediaChoiceLumiSaveFixture(source),{reviewedParameters:input,nativeReading:true});
  expect(proof.readingText).toBe(text);
  const wrong=await archiveFixture(({params})=>{Object.assign(params,actual);params.question+='<p>Invented</p>';});
  expect(()=>assertOwnedMultimediaChoiceArchive(wrong.buffer,source,{reviewedParameters:input,nativeReading:true})).toThrow();
});
test('normal export is byte strict and native br permission cannot excuse double encoding or changed protected text',async()=>{
  const source=multimediaChoiceOwnedFixture(),reviewed=withBody(source.params,reviewedTask),expected=expectedMultimediaChoiceLumiSaveFixture({...source,params:reviewed});
  const value=await archiveFixture(({params})=>Object.assign(params,expected.params));
  expect(()=>assertOwnedMultimediaChoiceArchive(value.buffer,source,{reviewedParameters:reviewed})).toThrow('REVIEWED_READING_CHANGED');
  expect(assertOwnedMultimediaChoiceArchive(value.buffer,expectedMultimediaChoiceLumiSaveFixture(source),{reviewedParameters:reviewed,nativeReading:true}).questionBody).toBe(expected.params.question);
  for(const change of[p=>{p.question=p.question.replaceAll('&','&amp;')+'<p>Extra</p>';},p=>{p.l10n.retryText+=' invented';},p=>{p.options[0].media.params.alt=p.options[0].media.params.alt.replaceAll('&','&amp;');}]){
    const bad=await archiveFixture(({params})=>{Object.assign(params,structuredClone(expected.params));change(params);});
    expect(()=>assertOwnedMultimediaChoiceArchive(bad.buffer,source,{reviewedParameters:reviewed,nativeReading:true})).toThrow();
  }
});
test.each(['accepted', 'rejected'])('native returned ZIP is written unchanged before %s validation', async outcome => {
  const source = multimediaChoiceOwnedFixture(), buffer = Buffer.from('returned raw bytes'), calls = [], writeArchive = jest.fn(async bytes => calls.push(['write', bytes]));
  const validateArchive = jest.fn((bytes, expected) => { calls.push(['guard', bytes]); expect(expected).toEqual(expectedMultimediaChoiceLumiSaveFixture(source));
    if (outcome === 'rejected') throw Object.assign(new Error('Protected mutation'), { code: 'TEACHER_PARAMETERS_CHANGED' }); return { valid: true }; });
  const work = persistAndValidateMultimediaChoiceNativeArchive({ buffer, source, writeArchive, validateArchive });
  if (outcome === 'rejected') await expect(work).rejects.toMatchObject({ code: 'TEACHER_PARAMETERS_CHANGED' }); else await expect(work).resolves.toEqual({ valid: true });
  expect(calls.map(([phase]) => phase)).toEqual(['write', 'guard']); expect(writeArchive.mock.calls[0][0]).toBe(buffer); expect(validateArchive.mock.calls[0][0]).toBe(buffer);
});
test('failed raw ZIP preservation prevents acceptance before the guard', async () => {
  const validateArchive = jest.fn(); await expect(persistAndValidateMultimediaChoiceNativeArchive({ buffer: Buffer.from('original'), source: multimediaChoiceOwnedFixture(),
    writeArchive: async () => { throw Object.assign(new Error('Diskfull'), { code: 'ENOSPC' }); }, validateArchive })).rejects.toMatchObject({ code: 'ENOSPC' });
  expect(validateArchive).not.toHaveBeenCalled();
});

function cleanupFixture() {
  const runId = 'a'.repeat(32), namespace = `create_live_multimedia_${runId}`, collection = `create-live-multimedia-choice-${runId}`;
  const sentinel = { _id: runId, runId, namespace, collection, type: 'multimedia-choice', syntheticOnly: true };
  const state = { runId, namespace, collection, connected: true, freshDatabase: true, freshCollection: true,
    vectorPreflightVerified: true, uploadsAllocated: true, uploads: `/synthetic-temp/create-live-multimedia-choice-${runId}-allocated`,
    initialCollections: ['preexisting-one'], initialDatabaseNames: ['preexisting-db'] };
  let deleted = false;
  const hooks = { db: { databaseName: namespace, collection: jest.fn(() => ({ findOne: jest.fn(async () => ({ ...sentinel })) })),
    dropDatabase: jest.fn(), admin: () => ({ listDatabases: jest.fn(async () => ({ databases: [{ name: 'preexisting-db' }] })) }) },
    qrequest: jest.fn(async (url, options) => {
      if (options?.method === 'DELETE') { deleted = true; return { ok: true }; }
      if (url === '/collections') return { ok: true, json: async () => ({ result: { collections: [{ name: 'preexisting-one' }] } }) };
      return { ok: !deleted, status: deleted ? 404 : 200 };
    }), disconnect: jest.fn(), remove: jest.fn(), readAllocation: jest.fn(async () => ({ runId, namespace, collection, type: 'multimedia-choice', syntheticOnly: true })),
    temporaryDirectory: '/synthetic-temp' };
  return { state, hooks };
}
test('cleanup deletes only exact sentinel-owned new resources and proves Mongo/Qdrant name snapshots unchanged', async () => {
  const { state, hooks } = cleanupFixture(), result = await cleanupMultimediaChoiceLiveResources(state, hooks);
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
  const result = await cleanupMultimediaChoiceLiveResources(state, hooks);
  expect(hooks.remove).toHaveBeenCalledWith(state.uploads); expect(hooks.disconnect).toHaveBeenCalled();
  if (kind !== 'mongo') expect(hooks.db.dropDatabase).toHaveBeenCalled();
  expect(JSON.stringify(result)).not.toContain('SECRET_FIXTURE');
});
test.each(['run-id', 'object-run-id', 'database-name', 'sentinel', 'sentinel-type', 'sentinel-activity-type', 'initial-db-collision', 'collection-name', 'vector-preflight',
  'initial-vector-collision', 'temp-root', 'upload-sentinel', 'old-memory-prefix', 'old-agamotto-prefix', 'old-hotspots-prefix', 'old-juxtaposition-prefix', 'old-pair-prefix', 'old-find-hotspot-prefix'])
('cleanup refuses mismatched %s without deleting that resource', async kind => {
  const { state, hooks } = cleanupFixture();
  if (kind === 'run-id') state.runId = 'not-allocated';
  if (kind === 'object-run-id') state.runId = {toString:()=> 'a'.repeat(32)};
  if (kind === 'database-name') hooks.db.databaseName = 'preexisting-db';
  if (kind === 'sentinel') hooks.db.collection.mockReturnValue({ findOne: jest.fn(async () => null) });
  if (kind === 'sentinel-type') hooks.db.collection.mockReturnValue({ findOne: jest.fn(async () => ({ _id: state.runId, runId: state.runId,
    namespace: state.namespace, collection: state.collection, syntheticOnly: 'true' })) });
  if (kind === 'sentinel-activity-type') hooks.db.collection.mockReturnValue({findOne:jest.fn(async()=>({_id:state.runId,runId:state.runId,
    namespace:state.namespace,collection:state.collection,type:'image-pair',syntheticOnly:true}))});
  if (kind === 'initial-db-collision') state.initialDatabaseNames.push(state.namespace);
  if (kind === 'collection-name') state.collection = 'preexisting-one';
  if (kind === 'vector-preflight') state.vectorPreflightVerified = false;
  if (kind === 'initial-vector-collision') state.initialCollections.push(state.collection);
  if (kind === 'temp-root') state.uploads = '/synthetic-temp/preexisting-one';
  if (kind === 'upload-sentinel') hooks.readAllocation.mockResolvedValue({ syntheticOnly: true });
  if (kind.startsWith('old-')) {
    const prefix = kind === 'old-memory-prefix' ? 'memory' : kind === 'old-agamotto-prefix' ? 'agamotto' : kind === 'old-hotspots-prefix' ? 'image_hotspots' : kind === 'old-pair-prefix' ? 'image_pair' : kind === 'old-find-hotspot-prefix' ? 'find_hotspot' : 'juxtaposition';
    const vectorPrefix = kind === 'old-hotspots-prefix' ? 'image-hotspots' : kind === 'old-juxtaposition-prefix' ? 'image-juxtaposition' : kind === 'old-pair-prefix' ? 'image-pair' : kind === 'old-find-hotspot-prefix' ? 'find-hotspot' : prefix;
    state.namespace = `create_live_${prefix}_${state.runId}`; state.collection = `create-live-${vectorPrefix}-${state.runId}`;
    state.uploads = `/synthetic-temp/create-live-${vectorPrefix}-${state.runId}-allocated`;
  }
  await cleanupMultimediaChoiceLiveResources(state, hooks);
  if (['run-id', 'object-run-id', 'database-name', 'sentinel', 'sentinel-type', 'sentinel-activity-type', 'initial-db-collision'].includes(kind) || kind.startsWith('old-')) expect(hooks.db.dropDatabase).not.toHaveBeenCalled();
  if (['run-id', 'object-run-id', 'collection-name', 'vector-preflight', 'initial-vector-collision'].includes(kind) || kind.startsWith('old-')) expect(hooks.qrequest).not.toHaveBeenCalled();
  if (['run-id', 'object-run-id', 'temp-root', 'upload-sentinel'].includes(kind) || kind.startsWith('old-')) expect(hooks.remove).not.toHaveBeenCalled();
});
test.each(['database', 'vector'])('%s snapshot mismatch is reported without deleting any preexisting name or claiming preservation', async kind => {
  const { state, hooks } = cleanupFixture();
  if (kind === 'database') hooks.db.admin = () => ({ listDatabases: async () => ({ databases: [{ name: 'unexpected-db' }] }) });
  else { const request = hooks.qrequest.getMockImplementation(); hooks.qrequest.mockImplementation((url, options) => url === '/collections'
    ? { ok: true, json: async () => ({ result: { collections: [{ name: 'unexpected-vector' }] } }) } : request(url, options)); }
  const { cleanup } = await cleanupMultimediaChoiceLiveResources(state, hooks);
  expect(cleanup[kind === 'database' ? 'databaseSnapshotUnchanged' : 'collectionSnapshotUnchanged']).toBe(false);
  expect(cleanup[kind === 'database' ? 'mongoError' : 'vectorError'].code).toBe(kind === 'database' ? 'DATABASE_SNAPSHOT_CHANGED' : 'COLLECTION_SNAPSHOT_CHANGED');
  expect(hooks.db.dropDatabase).toHaveBeenCalledTimes(1);
  expect(hooks.qrequest.mock.calls.filter(([, options]) => options?.method === 'DELETE')).toEqual([[`/collections/${state.collection}`, { method: 'DELETE' }]]);
});
test('colliding/unallocated resources are untouched, including a temp path not allocated by this run', async () => {
  const { state, hooks } = cleanupFixture(); state.freshDatabase = false; state.freshCollection = false; state.uploadsAllocated = false;
  await cleanupMultimediaChoiceLiveResources(state, hooks);
  expect(hooks.db.dropDatabase).not.toHaveBeenCalled(); expect(hooks.qrequest).not.toHaveBeenCalled(); expect(hooks.remove).not.toHaveBeenCalled();
  expect(hooks.readAllocation).not.toHaveBeenCalled();
});
