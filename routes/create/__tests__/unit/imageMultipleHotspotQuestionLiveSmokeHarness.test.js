import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import AdmZip from 'adm-zip';
import dotenv from 'dotenv';
import { expect, jest, test } from '@jest/globals';
import { IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIVE_PLAN, getImageMultipleHotspotQuestionLivePlan, createImageMultipleHotspotQuestionCallGate, runImageMultipleHotspotQuestionNativeScope,
  imageMultipleHotspotQuestionLiveInstruction, buildImageMultipleHotspotQuestionPinInput, cleanupImageMultipleHotspotQuestionLiveResources,
  validateImageMultipleHotspotQuestionSourceReferences, assertOwnedImageMultipleHotspotQuestionArchive, runImageMultipleHotspotQuestionLiveSmoke,
  expectedImageMultipleHotspotQuestionLumiSaveFixture, persistAndValidateImageMultipleHotspotQuestionNativeArchive, validateImageMultipleHotspotQuestionPackageBuffer,
  buildImageMultipleHotspotQuestionLiveReviewContext, createImageMultipleHotspotQuestionEmbeddingGate,
  assertImageMultipleHotspotQuestionCompletionTransport, assertImageMultipleHotspotQuestionNativeTaskGrounded,
  assertImageMultipleHotspotQuestionAppPortsClosed } from '../../../../scripts/h5p-live-multiple-hotspots-smoke.mjs';
import { createMemoryCallGate, createNativeExecutionCache, safeMemoryLiveError } from '../../../../scripts/h5p-live-memory-smoke.mjs';
import { imageMultipleHotspotQuestionOwnedFixture, createOwnedImageMultipleHotspotQuestionPackage, protectedImageMultipleHotspotQuestionParameters } from '../../../../scripts/h5p-live-multiple-hotspots-smoke.mjs';
import { imageMultipleHotspotQuestionRequestChangesProtectedFields } from '../../services/imageMultipleHotspotQuestionActivityContracts.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import { imageMultipleHotspotQuestionGenerationFixture, verdict } from '../fixtures/imageMultipleHotspotQuestionGenerationFixture.js';
import { ImageMultipleHotspotQuestionOwnedTemplatePolicy, imageMultipleHotspotQuestionNativeReviewContext } from '../../services/ownedMediaPolicies/imageMultipleHotspotQuestionOwnedTemplatePolicy.js';
import OpenAIEmbeddingProvider from '../../services/openAIEmbeddingProvider.js';
import llmService from '../../services/llmService.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const script = path.join(root, 'scripts/h5p-live-multiple-hotspots-smoke.mjs');
const SemanticsEnforcer = createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const requestId = '33333333-3333-4333-8333-333333333333';
const draftOptions = { jsonSchema: { name: 'image_multiple_hotspot_question_task_text' }, maxTokens: 12000 };
const reviewOptions = { jsonSchema: { name: 'question_semantic_review' }, maxTokens: 12000 };
function actualEmbeddingProvider({ batchSize = 1, signal, requestTimeoutMs, create } = {}) {
  const provider = new OpenAIEmbeddingProvider({ apiKey: 'offline-synthetic-unused', model: 'offline-embedding', dimensions: 2, batchSize });
  const transport = create || jest.fn(async body => ({ data: body.input.map((_input, index) => ({ index, embedding: [0.1, 0.2] })) }));
  provider.client.embeddings.create = transport;
  const gate = createImageMultipleHotspotQuestionEmbeddingGate({ embed: provider.embed.bind(provider), client: provider.client, signal, requestTimeoutMs });
  provider.embed = gate.embed;
  return { provider, transport, gate };
}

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
    expect(JSON.parse(result.stdout)).toEqual(getImageMultipleHotspotQuestionLivePlan({ normalOnly: args.includes('--normal-only'), nativeOnly: args.includes('--native-only') }));
  }
  expect(IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIVE_PLAN).toMatchObject({ maximumModelCalls: 4, maximumDraftCalls: 2, maximumReviewCalls: 2,
    maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false, teacherImageCount: 1, teacherRegionCount: 3, teacherCorrectRegions: 2, textSlots: 1, graded: true });
});
test.each([['--run'], ['--unexpected'], ['--execute', '--unexpected'], ['--execute', '--plan'], ['--native-only', '--normal-only'], ['--execute', '--native-only', '--normal-only']])('unsafe/ambiguous CLI flags refuse execution: %j', args => {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', timeout: 10000 });
  expect(result.status).toBe(1); expect(JSON.parse(result.stdout)).toEqual({ code: 'UNKNOWN_ARGUMENT', paidCalls: 0 });
});

test('conflicting programmatic scope flags fail before reading env or replacing global output handlers', async () => {
  const readEnv = jest.spyOn(dotenv, 'config'), write = process.stdout.write;
  try {
    await expect(runImageMultipleHotspotQuestionLiveSmoke({ normalOnly: true, nativeOnly: true })).rejects.toMatchObject({ code: 'CONFLICTING_SCOPE_FLAGS' });
    expect(readEnv).not.toHaveBeenCalled(); expect(process.stdout.write).toBe(write);
  } finally { readEnv.mockRestore(); }
});
test('native-only call gate buys one native draft/review and prevents normal rebuying before invocation', async () => {
  expect(getImageMultipleHotspotQuestionLivePlan({ nativeOnly: true })).toMatchObject({ scopes: ['native'], maximumModelCalls: 2,
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumTokensPerCall: 4000 });
  const invoke = jest.fn(async () => ({ content: 'synthetic', usage: { totalTokens: 4 } }));
  const gate = createImageMultipleHotspotQuestionCallGate({ nativeOnly: true, invoke });
  expect(() => gate.complete('normal', draftOptions)).toThrow('NORMAL_SCOPE_DISABLED');
  expect(() => gate.complete('normal', reviewOptions)).toThrow('NORMAL_SCOPE_DISABLED');
  await gate.complete('native', draftOptions); await gate.complete('native', reviewOptions);
  await expect(gate.complete('native', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(2); expect(gate.total()).toBe(2); expect(gate.counts.normal).toEqual({ draft: 0, review: 0 });
});
test('physical embedding gate counts every batch of the actual provider and blocks request17 before its partial batch transmits',async()=>{
  const {provider,transport,gate}=actualEmbeddingProvider({batchSize:2});
  const inputs=Array.from({length:33},(_,index)=>`synthetic block ${index}`);
  await expect(provider.embed(inputs)).rejects.toMatchObject({code:'EMBEDDING_CALL_BUDGET'});
  expect(transport).toHaveBeenCalledTimes(16);expect(gate.total()).toBe(16);expect(gate.logicalTotal()).toBe(1);
  expect(transport.mock.calls.flatMap(([body])=>body.input)).toEqual(inputs.slice(0,32));
  expect(transport.mock.calls.every(([,options])=>options.maxRetries===0&&options.signal instanceof AbortSignal&&options.timeout===120000)).toBe(true);
  expect(provider.client.maxRetries).toBe(0);
});
test('actual provider may finish an allowed partial batch but cannot reset physical budget at the next logical embed',async()=>{
  const {provider,transport,gate}=actualEmbeddingProvider({batchSize:2});
  expect(await provider.embed(Array.from({length:31},(_,index)=>`synthetic block ${index}`))).toHaveLength(31);
  expect(transport.mock.calls.at(-1)[0].input).toEqual(['synthetic block 30']);
  await expect(provider.embed(['must not transmit'])).rejects.toMatchObject({code:'EMBEDDING_CALL_BUDGET'});
  expect(transport).toHaveBeenCalledTimes(16);expect(gate.total()).toBe(16);expect(gate.logicalTotal()).toBe(2);
});
test('partly allowed actual provider embed reserves its last remaining request before blocking its next batch',async()=>{
  const {provider,transport,gate}=actualEmbeddingProvider();
  await provider.embed(Array.from({length:15},(_,index)=>`synthetic block ${index}`));
  await expect(provider.embed(['allowed last block','must not transmit'])).rejects.toMatchObject({code:'EMBEDDING_CALL_BUDGET'});
  expect(transport).toHaveBeenCalledTimes(16);expect(transport.mock.calls.at(-1)[0].input).toEqual(['allowed last block']);
  expect(gate.total()).toBe(16);expect(gate.logicalTotal()).toBe(2);
});
test('uncertain embedding outcome is counted once and is never internally retried',async()=>{
  const failure=Object.assign(new Error('Synthetic uncertain outcome'),{code:'NETWORK_INTERRUPTED'});
  const {provider,transport,gate}=actualEmbeddingProvider({create:jest.fn(async()=>{throw failure;})});
  await expect(provider.embed(['synthetic','next batch must not transmit'])).rejects.toBe(failure);
  expect(transport).toHaveBeenCalledTimes(1);expect(gate.total()).toBe(1);expect(gate.logicalTotal()).toBe(1);
});
test('the actual OpenAI SDK performs one mocked fetch for a retryable server failure under the physical gate',async()=>{
  const provider=new OpenAIEmbeddingProvider({apiKey:'offline-synthetic-unused',endpoint:'http://synthetic.invalid/v1',model:'offline',dimensions:2,batchSize:1});
  const fetch=jest.fn(async()=>new Response(JSON.stringify({error:{message:'Synthetic retryable failure'}}),{
    status:503,headers:{'content-type':'application/json'}}));
  provider.client.fetch=fetch;
  const gate=createImageMultipleHotspotQuestionEmbeddingGate({embed:provider.embed.bind(provider),client:provider.client});
  provider.embed=gate.embed;
  await expect(provider.embed(['synthetic','next batch must not transmit'])).rejects.toMatchObject({status:503});
  expect(fetch).toHaveBeenCalledTimes(1);expect(gate.total()).toBe(1);expect(gate.logicalTotal()).toBe(1);
});
test('aborted embedding work and an absent transport are refused before any provider attempt',async()=>{
  const control=new AbortController();control.abort(Object.assign(new Error('Stopped'),{code:'TEST_ABORT'}));
  const {provider,transport,gate}=actualEmbeddingProvider({signal:control.signal});
  await expect(provider.embed(['synthetic'])).rejects.toMatchObject({code:'TEST_ABORT'});
  expect(gate.total()).toBe(0);expect(gate.logicalTotal()).toBe(0);expect(transport).not.toHaveBeenCalled();
  expect(()=>createImageMultipleHotspotQuestionEmbeddingGate()).toThrow('EMBEDDING_TRANSPORT_REQUIRED');
  expect(()=>createImageMultipleHotspotQuestionEmbeddingGate({embed:jest.fn()})).toThrow('EMBEDDING_TRANSPORT_REQUIRED');
});
test.each(['run','caller'])('in-flight %s cancellation reaches the actual provider SDK boundary with no next batch or retry',async lane=>{
  const run=new AbortController(),caller=new AbortController(),failure=Object.assign(new Error('Stopped'),{code:'TEST_INFLIGHT_ABORT'});
  let receivedSignal,started;
  const ready=new Promise(resolve=>{started=resolve;});
  const transport=jest.fn((_body,options)=>new Promise((_resolve,reject)=>{
    receivedSignal=options.signal;options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true});started();
  }));
  const {provider,gate}=actualEmbeddingProvider({signal:run.signal,create:transport});
  const pending=lane==='run'?provider.embed(['synthetic','next batch must not transmit'])
    :provider.client.embeddings.create({input:['synthetic']},{signal:caller.signal});
  const rejected=expect(pending).rejects.toBe(failure);
  await ready;(lane==='run'?run:caller).abort(failure);await rejected;
  expect(receivedSignal.aborted).toBe(true);expect(transport).toHaveBeenCalledTimes(1);expect(gate.total()).toBe(1);
});
test('the actual OpenAI SDK receives run cancellation during its mocked fetch and does not send the next provider batch',async()=>{
  const control=new AbortController();let started,requestSignal;
  const ready=new Promise(resolve=>{started=resolve;});
  const provider=new OpenAIEmbeddingProvider({apiKey:'offline-synthetic-unused',endpoint:'http://synthetic.invalid/v1',model:'offline',dimensions:2,batchSize:1});
  const fetch=jest.fn((_url,options)=>new Promise((_resolve,reject)=>{
    requestSignal=options.signal;options.signal.addEventListener('abort',()=>reject(new DOMException('Synthetic abort','AbortError')),{once:true});started();
  }));
  provider.client.fetch=fetch;
  const gate=createImageMultipleHotspotQuestionEmbeddingGate({embed:provider.embed.bind(provider),client:provider.client,signal:control.signal});provider.embed=gate.embed;
  const pending=provider.embed(['synthetic','next batch must not transmit']),rejected=expect(pending).rejects.toThrow('Request was aborted.');
  await ready;control.abort();await rejected;
  expect(requestSignal.aborted).toBe(true);expect(fetch).toHaveBeenCalledTimes(1);expect(gate.total()).toBe(1);
});
test('each actual provider SDK request has an aborting deadline, rather than only a pre-invocation abort check',async()=>{
  let received;
  const create=jest.fn((_body,options)=>new Promise((_resolve,reject)=>{
    received=options;options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true});
  }));
  const {provider,gate}=actualEmbeddingProvider({create,requestTimeoutMs:25});
  await expect(provider.embed(['synthetic','next batch must not transmit'])).rejects.toMatchObject({code:'EMBEDDING_REQUEST_TIMEOUT'});
  expect(received.timeout).toBe(25);expect(received.signal.aborted).toBe(true);expect(received.maxRetries).toBe(0);
  expect(create).toHaveBeenCalledTimes(1);expect(gate.total()).toBe(1);
});
test('a response arriving after cancellation cannot let the actual provider transmit its next batch',async()=>{
  const control=new AbortController(),failure=Object.assign(new Error('Stopped'),{code:'TEST_LATE_ABORT'});
  let finish,started;const ready=new Promise(resolve=>{started=resolve;});
  const create=jest.fn(()=>new Promise(resolve=>{finish=resolve;started();}));
  const {provider,gate}=actualEmbeddingProvider({create,signal:control.signal});
  const pending=provider.embed(['synthetic','next batch must not transmit']),rejected=expect(pending).rejects.toBe(failure);
  await ready;control.abort(failure);finish({data:[{index:0,embedding:[0.1,0.2]}]});await rejected;
  expect(create).toHaveBeenCalledTimes(1);expect(gate.total()).toBe(1);
});
test('physical wrapper preserves SDK receiver/body/result/caller options while strengthening only timeout, retry and cancellation bounds',async()=>{
  const body={model:'synthetic',input:['synthetic']},response={data:[{index:0,embedding:[0.1,0.2]}]},caller=new AbortController();
  let receiver,receivedBody,receivedOptions;
  const create=jest.fn(async function(input,options){receiver=this;receivedBody=input;receivedOptions=options;return response;});
  const {provider}=actualEmbeddingProvider({create,requestTimeoutMs:100});
  const options={headers:{'x-synthetic':'value'},idempotencyKey:'synthetic-receipt',signal:caller.signal,timeout:30,maxRetries:4};
  expect(await provider.client.embeddings.create(body,options)).toBe(response);
  expect(receiver).toBe(provider.client.embeddings);expect(receivedBody).toBe(body);
  expect(receivedOptions).toMatchObject({headers:options.headers,idempotencyKey:options.idempotencyKey,timeout:30,maxRetries:0});
  expect(receivedOptions.signal).not.toBe(caller.signal);expect(receivedOptions.signal.aborted).toBe(false);
  expect(options).toEqual({headers:{'x-synthetic':'value'},idempotencyKey:'synthetic-receipt',signal:caller.signal,timeout:30,maxRetries:4});
  await provider.client.embeddings.create(body,{timeout:1000});expect(receivedOptions.timeout).toBe(100);
});
test.each([0,-1,120001,NaN,1.5])('request timeout %s cannot disable or widen the supplement deadline',requestTimeoutMs=>{
  expect(()=>actualEmbeddingProvider({requestTimeoutMs})).toThrow('INVALID_EMBEDDING_REQUEST_TIMEOUT');
});
test.each(['ollama','other',undefined])('unproven completion transport %s is rejected before either draft/review invocation',provider=>{
  const completion=jest.fn();
  expect(()=>assertImageMultipleHotspotQuestionCompletionTransport({provider},completion)).toThrow('COMPLETION_TRANSPORT_UNSUPPORTED');
  expect(completion).not.toHaveBeenCalled();
});
test('the actual installed completion implementation has the required SDK retry guard; a replacement without it fails closed',()=>{
  expect(()=>assertImageMultipleHotspotQuestionCompletionTransport({provider:'openai'},llmService.streamCompletion)).not.toThrow();
  const completion=jest.fn();
  expect(()=>assertImageMultipleHotspotQuestionCompletionTransport({provider:'openai'},completion)).toThrow('SDK_AUTOMATIC_RETRIES_NOT_DISABLED');
  expect(completion).not.toHaveBeenCalled();
});
test('brief contains no source-only glossary answers and preserves original hazard-region target before the recall objective', () => {
  expect(imageMultipleHotspotQuestionRequestChangesProtectedFields(imageMultipleHotspotQuestionLiveInstruction)).toBe(false);
  expect(imageMultipleHotspotQuestionLiveInstruction).not.toMatch(/PPE|inspections|Reporting|workers/);
  expect(imageMultipleHotspotQuestionLiveInstruction).toContain('ORIGINAL TEACHER TASK target before meeting the recall objective');
  expect(imageMultipleHotspotQuestionLiveInstruction).toContain('does not execute grading');
});
test.each([1234567890, 'owned-multiple-hotspots'])('typed pin always stringifies Lumi ID %j and explicitly chooses ImageMultipleHotspotQuestion', contentId => {
  expect(buildImageMultipleHotspotQuestionPinInput({ owner, quizId, contentId, requestId, type: 'memory-game', params: {} }))
    .toEqual({ owner, quizId, contentId: String(contentId), requestId, type: 'find-multiple-hotspots' });
});
test.each([{ owner: 'invalid' }, { quizId: 'invalid' }, { requestId: 'short' }, { contentId: '../images/a.png' }])('invalid pin interface rejects before store/provider work %#', change => {
  expect(() => buildImageMultipleHotspotQuestionPinInput({ owner, quizId, contentId: 1, requestId, ...change })).toThrow();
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
  expect(getImageMultipleHotspotQuestionLivePlan({ normalOnly: true })).toMatchObject({ scopes: ['normal'], maximumModelCalls: 2,
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false });
  const invoke = jest.fn(async () => ({ content: 'synthetic', usage: { totalTokens: 4 } }));
  const gate = createImageMultipleHotspotQuestionCallGate({ normalOnly: true, invoke });
  await gate.complete('normal', draftOptions); await gate.complete('normal', reviewOptions);
  expect(gate.total()).toBe(2); expect(gate.counts.native).toEqual({ draft: 0, review: 0 });
  expect(() => gate.complete('native', draftOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  expect(() => gate.complete('native', reviewOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  await expect(gate.complete('normal', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(2); expect(invoke.mock.calls.every(([options]) => options.maxTokens === 4000)).toBe(true);
});
test('normal-only production native-scope branch does not call native generation/completion/save or write a local replay receipt', async () => {
  const complete = jest.fn(), save = jest.fn(), write = jest.fn(), source = await imageMultipleHotspotQuestionOwnedFixture();
  const gate = createImageMultipleHotspotQuestionCallGate({ normalOnly: true, invoke: complete });
  const work = jest.fn(async () => {
    const generated = await generateStudioActivity({ library: source.library, instructions: imageMultipleHotspotQuestionLiveInstruction, catalog: getStudioCatalog(),
      template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
      templateContentId: 'synthetic-owned-multiple-hotspots', complete: options => gate.complete('native', options) });
    return save(generated.document);
  });
  const execute = createNativeExecutionCache({ write });
  expect(await runImageMultipleHotspotQuestionNativeScope({ normalOnly: true, execute, requestId: 'normal-only', signature: 'same-owned-scope', work, gate }))
    .toEqual({ notExecuted: true, applicationReplayVerified: false });
  expect(work).not.toHaveBeenCalled(); expect(complete).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled(); expect(gate.total()).toBe(0);
});
test.each(['completed', 'failed'])('default both-path native-scope %s result keeps qualified replay behavior', async phase => {
  const gate = createImageMultipleHotspotQuestionCallGate({ invoke: jest.fn(async () => ({ content: 'synthetic' })) });
  const work = jest.fn(async () => {
    await gate.complete('native', draftOptions);
    if (phase === 'failed') throw Object.assign(new Error('Known failure.'), { code: 'H5P_AI_INVALID' });
    await gate.complete('native', reviewOptions); return { success: true };
  });
  const result = await runImageMultipleHotspotQuestionNativeScope({ execute: createNativeExecutionCache(), requestId: 'both-path', signature: 'owned-scope', work, gate });
  expect(result).toMatchObject({ success: phase === 'completed', localReplayModelCallsAdded: 0, applicationReplayVerified: false });
  if (phase === 'failed') expect(result).toMatchObject({ code: 'H5P_AI_INVALID', replayFailure: { code: 'H5P_AI_INVALID' } });
  expect(work).toHaveBeenCalledTimes(1); expect(gate.counts.normal).toEqual({ draft: 0, review: 0 });
});
test('the actual normal durable factory consumes one bounded draft/review and completes replay without invoking the gate again', async () => {
  const f = await imageMultipleHotspotQuestionGenerationFixture();
  try {
    const actualResponse = f.llm.streamCompletion.getMockImplementation();
    f.llm.streamCompletion.mockImplementation(async (...args) => ({ ...await actualResponse(...args), usage: {
      prompt_tokens: 100, completion_tokens: 20, total_tokens: 120,
      prompt_tokens_details: { cached_tokens: 3, cache_write_tokens: 2 }, completion_tokens_details: { reasoning_tokens: 4 }
    } }));
    const gate = createImageMultipleHotspotQuestionCallGate({ invoke: (options, chunk) => f.llm.streamCompletion(options, chunk) });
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
    expect(schema.name).toBe('image_multiple_hotspot_question_task_text'); expect(schema.schema.required).toEqual(expect.arrayContaining(['questionText', 'content', 'explanation']));
    const review = f.llm.streamCompletion.mock.calls.find(([options]) => options.jsonSchema.name === 'question_semantic_review')[0];
    expect(review.prompt).toContain('TRUSTED ORIGINAL TEACHER TASK (server-provided task data):');
    expect(review.prompt).toContain(JSON.stringify(f.template.slots[0].text));
    expect(review.prompt).toContain(JSON.stringify(f.draft.content.textPatches[0].text));
  } finally { await f.dispose(); }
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
  const materials = ['text', 'pdf', 'docx'].map((type, index) => ({ _id: String(index + 1), type, name: `Synthetic ${type}`, originalFileName: `multiple-hotspots-glossary.${type === 'text' ? 'txt' : type}` }));
  const reference = (index, extra = {}) => ({ materialId: materials[index]._id, materialName: materials[index].name, sourceFile: materials[index].originalFileName,
    chunkIndex: index, relevanceScore: 0.81, excerpt: 'Source reading.', ...extra });
  return { materials, references: [reference(0), reference(1, { pageNumber: 1, pageStart: 1, pageEnd: 1, excerpt: 'MULTIHOTLIVEPDFPAGEONE Source.' }),
    reference(1, { pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'MULTIHOTLIVEPDFPAGETWO Source.' }), reference(2)] };
}
test('source guard requires all selected native inventory materials, but only both PDF pages for normal bounded draft', () => {
  const value = referencesFixture(); expect(() => validateImageMultipleHotspotQuestionSourceReferences(value.references, value.materials)).not.toThrow();
  for (const material of value.materials) expect(() => validateImageMultipleHotspotQuestionSourceReferences(value.references.filter(reference => reference.materialId === material._id), [material], { finiteScores: true })).not.toThrow();
});
test.each(['foreign', 'decoy', 'missing-docx', 'one-page', 'wrong-marker', 'wrong-range', 'docx-page', 'chunk', 'file', 'name', 'score'])('source guard rejects %s loss/forgery', kind => {
  const value = referencesFixture();
  if (kind === 'foreign') value.references[0].materialId = 'foreign';
  if (kind === 'decoy') value.references[0].excerpt = 'SECRETDECOY';
  if (kind === 'missing-docx') value.references.pop();
  if (kind === 'one-page') value.references.splice(2, 1);
  if (kind === 'wrong-marker') value.references[2].excerpt = 'MULTIHOTLIVEPDFPAGEONE';
  if (kind === 'wrong-range') value.references[1].pageStart = 2;
  if (kind === 'docx-page') value.references[3].pageNumber = 1;
  if (kind === 'chunk') delete value.references[0].chunkIndex;
  if (kind === 'file') value.references[0].sourceFile = 'some-other-source.txt';
  if (kind === 'name') value.references[0].materialName = 'Other source';
  if (kind === 'score') value.references[0].relevanceScore = NaN;
  expect(() => validateImageMultipleHotspotQuestionSourceReferences(value.references, value.materials, { finiteScores: true })).toThrow();
});
function cleanupFixture() {
  const runId = 'a'.repeat(32), namespace = `create_live_multiple_hotspots_${runId}`, collection = `create-live-multiple-hotspots-${runId}`;
  const sentinel = { _id: runId, runId, namespace, collection, type: 'find-multiple-hotspots', syntheticOnly: true };
  const state = { runId, namespace, collection, connected: true, freshDatabase: true, freshCollection: true,
    vectorPreflightVerified: true, uploadsAllocated: true, uploads: `/synthetic-temp/create-live-multiple-hotspots-${runId}-allocated`,
    initialCollections: ['preexisting-one'], initialDatabaseNames: ['preexisting-db'] };
  let deleted = false;
  const hooks = { db: { databaseName: namespace, collection: jest.fn(() => ({ findOne: jest.fn(async () => ({ ...sentinel })) })),
    dropDatabase: jest.fn(), admin: () => ({ listDatabases: jest.fn(async () => ({ databases: [{ name: 'preexisting-db' }] })) }) },
    qrequest: jest.fn(async (url, options) => {
      if (options?.method === 'DELETE') { deleted = true; return { ok: true }; }
      if (url === '/collections') return { ok: true, json: async () => ({ result: { collections: [{ name: 'preexisting-one' }] } }) };
      return { ok: !deleted, status: deleted ? 404 : 200 };
    }), disconnect: jest.fn(), remove: jest.fn(), readAllocation: jest.fn(async () => ({ runId, namespace, collection, type: 'find-multiple-hotspots', syntheticOnly: true })),
    temporaryDirectory: '/synthetic-temp' };
  return { state, hooks };
}
test('cleanup deletes only exact sentinel-owned new resources and proves Mongo/Qdrant name snapshots unchanged', async () => {
  const { state, hooks } = cleanupFixture(), result = await cleanupImageMultipleHotspotQuestionLiveResources(state, hooks);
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
  const result = await cleanupImageMultipleHotspotQuestionLiveResources(state, hooks);
  expect(hooks.remove).toHaveBeenCalledWith(state.uploads); expect(hooks.disconnect).toHaveBeenCalled();
  if (kind !== 'mongo') expect(hooks.db.dropDatabase).toHaveBeenCalled();
  expect(JSON.stringify(result)).not.toContain('SECRET_FIXTURE');
});
test.each(['run-id', 'object-run-id', 'database-name', 'sentinel', 'sentinel-type', 'sentinel-activity-type', 'initial-db-collision', 'collection-name', 'vector-preflight',
  'initial-vector-collision', 'temp-root', 'upload-sentinel', 'old-memory-prefix', 'old-agamotto-prefix', 'old-hotspots-prefix', 'old-juxtaposition-prefix', 'old-pair-prefix', 'old-find-hotspot-prefix', 'old-multimedia-prefix'])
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
    const prefix = kind === 'old-multimedia-prefix' ? 'multimedia' : kind === 'old-memory-prefix' ? 'memory' : kind === 'old-agamotto-prefix' ? 'agamotto' : kind === 'old-hotspots-prefix' ? 'image_hotspots' : kind === 'old-pair-prefix' ? 'image_pair' : kind === 'old-find-hotspot-prefix' ? 'find_hotspot' : 'juxtaposition';
    const vectorPrefix = kind === 'old-multimedia-prefix' ? 'multimedia-choice' : kind === 'old-hotspots-prefix' ? 'image-hotspots' : kind === 'old-juxtaposition-prefix' ? 'image-juxtaposition' : kind === 'old-pair-prefix' ? 'image-pair' : kind === 'old-find-hotspot-prefix' ? 'find-hotspot' : prefix;
    state.namespace = `create_live_${prefix}_${state.runId}`; state.collection = `create-live-${vectorPrefix}-${state.runId}`;
    state.uploads = `/synthetic-temp/create-live-${vectorPrefix}-${state.runId}-allocated`;
  }
  await cleanupImageMultipleHotspotQuestionLiveResources(state, hooks);
  if (['run-id', 'object-run-id', 'database-name', 'sentinel', 'sentinel-type', 'sentinel-activity-type', 'initial-db-collision'].includes(kind) || kind.startsWith('old-')) expect(hooks.db.dropDatabase).not.toHaveBeenCalled();
  if (['run-id', 'object-run-id', 'collection-name', 'vector-preflight', 'initial-vector-collision'].includes(kind) || kind.startsWith('old-')) expect(hooks.qrequest).not.toHaveBeenCalled();
  if (['run-id', 'object-run-id', 'temp-root', 'upload-sentinel'].includes(kind) || kind.startsWith('old-')) expect(hooks.remove).not.toHaveBeenCalled();
});
test.each(['database', 'vector'])('%s snapshot mismatch is reported without deleting any preexisting name or claiming preservation', async kind => {
  const { state, hooks } = cleanupFixture();
  if (kind === 'database') hooks.db.admin = () => ({ listDatabases: async () => ({ databases: [{ name: 'unexpected-db' }] }) });
  else { const request = hooks.qrequest.getMockImplementation(); hooks.qrequest.mockImplementation((url, options) => url === '/collections'
    ? { ok: true, json: async () => ({ result: { collections: [{ name: 'unexpected-vector' }] } }) } : request(url, options)); }
  const { cleanup } = await cleanupImageMultipleHotspotQuestionLiveResources(state, hooks);
  expect(cleanup[kind === 'database' ? 'databaseSnapshotUnchanged' : 'collectionSnapshotUnchanged']).toBe(false);
  expect(cleanup[kind === 'database' ? 'mongoError' : 'vectorError'].code).toBe(kind === 'database' ? 'DATABASE_SNAPSHOT_CHANGED' : 'COLLECTION_SNAPSHOT_CHANGED');
  expect(hooks.db.dropDatabase).toHaveBeenCalledTimes(1);
  expect(hooks.qrequest.mock.calls.filter(([, options]) => options?.method === 'DELETE')).toEqual([[`/collections/${state.collection}`, { method: 'DELETE' }]]);
});
test('colliding/unallocated resources are untouched, including a temp path not allocated by this run', async () => {
  const { state, hooks } = cleanupFixture(); state.freshDatabase = false; state.freshCollection = false; state.uploadsAllocated = false;
  await cleanupImageMultipleHotspotQuestionLiveResources(state, hooks);
  expect(hooks.db.dropDatabase).not.toHaveBeenCalled(); expect(hooks.qrequest).not.toHaveBeenCalled(); expect(hooks.remove).not.toHaveBeenCalled();
  expect(hooks.readAllocation).not.toHaveBeenCalled();
});


test('live ports are checked through read-only observation before any allocation and fail closed if an app is active', async () => {
  const probe = jest.fn(async () => true);
  await expect(assertImageMultipleHotspotQuestionAppPortsClosed({ probe })).resolves.toBeUndefined();
  expect(probe.mock.calls).toEqual([[8051], [8092]]);
  await expect(assertImageMultipleHotspotQuestionAppPortsClosed({ probe: async port => port !== 8092 })).rejects.toMatchObject({ code: 'APPLICATION_PORTS_NOT_CLOSED' });
  await expect(assertImageMultipleHotspotQuestionAppPortsClosed({ probe: async () => 'closed' })).rejects.toMatchObject({ code: 'APPLICATION_PORTS_NOT_CLOSED' });
});
test('a lost allocation sentinel prevents vector deletion despite matching UUID and old successful preflight', async () => {
  const { state, hooks } = cleanupFixture(); hooks.readAllocation.mockResolvedValue({ syntheticOnly: true });
  const result = await cleanupImageMultipleHotspotQuestionLiveResources(state, hooks);
  expect(result.cleanup.vectorError.code).toBe('COLLECTION_SCOPE_INVALID');
  expect(hooks.qrequest).not.toHaveBeenCalled(); expect(hooks.remove).not.toHaveBeenCalled();
});
const reviewedTask = 'Find the same two teacher-defined hazard regions. Recall that PPE safety inspections reduce risks and reporting hazards protects workers.';
const encodedTask = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const settings = params => params.imageMultipleHotspotQuestion.hotspotSettings;
function withTask(params, text = reviewedTask) {
  const copy = structuredClone(params); settings(copy).taskDescription = encodedTask(text); return copy;
}
test('actual native compact pipeline omits optional catalog exactly as production and preserves full teacher regions/feedback and original-task review', async () => {
  const source = await imageMultipleHotspotQuestionOwnedFixture();
  const invoke = jest.fn(async options => {
    if (options.jsonSchema.name === 'question_semantic_review') return { content: JSON.stringify(verdict) };
    expect(options.jsonSchema.name).toBe('studio_image_multiple_hotspot_question_task_text');
    const patches = options.jsonSchema.schema.properties.params.properties.textPatches;
    expect(patches.minItems).toBe(1); expect(patches.maxItems).toBe(1);
    expect(patches.items.properties.slotId.enum).toEqual(['find-multiple-hotspots-task-description-slot']);
    return { content: JSON.stringify({ title: 'Recall written workplace safety relationships', params: { textPatches: [{ slotId: patches.items.properties.slotId.enum[0], text: reviewedTask }] } }) };
  });
  const gate = createImageMultipleHotspotQuestionCallGate({ invoke });
  let workFailure;
  const work = jest.fn(async () => {
    try {
    const generated = await generateStudioActivity({ library: source.library, instructions: imageMultipleHotspotQuestionLiveInstruction,
      context: 'SELECTED COURSE EVIDENCE: PPE safety inspections reduce risks. Reporting hazards protects workers.',
      template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
      templateContentId: 'synthetic-owned-multiple-hotspots', complete: options => gate.complete('native', options) });
    expect(protectedImageMultipleHotspotQuestionParameters(generated.document.parameters)).toEqual(protectedImageMultipleHotspotQuestionParameters(source.params));
    expect(generated.document.metadata).toEqual(source.metadata); expect(generated.provenance.attempts).toBe(1);
    expect(settings(generated.document.parameters).hotspot).toEqual(settings(source.params).hotspot);
    expect(() => assertImageMultipleHotspotQuestionNativeTaskGrounded(generated.document.parameters)).not.toThrow();
    await reviewQuestionSemantics({ questionText: generated.document.metadata.title, content: generated.document.parameters }, {
      scope: 'activity', questionType: source.library, relevantContent: [{ content: 'PPE safety inspections reduce risks. Reporting hazards protects workers.' }],
      instructorRequest: imageMultipleHotspotQuestionLiveInstruction,
      instructorContext: buildImageMultipleHotspotQuestionLiveReviewContext({ library: source.library, parameters: source.params }),
      complete: options => gate.complete('native', options) });
    return { success: true, reviewed: true };
    } catch (error) { workFailure = error; throw error; }
  });
  const result = await runImageMultipleHotspotQuestionNativeScope({ execute: createNativeExecutionCache(), requestId, signature: 'teacher-region-key-and-sources', work, gate });
  if (workFailure) throw workFailure;
  expect(result).toMatchObject({ success: true, localReplayModelCallsAdded: 0, applicationReplayVerified: false });
  expect(work).toHaveBeenCalledTimes(1); expect(invoke).toHaveBeenCalledTimes(2);
  const prompt = invoke.mock.calls[0][0].prompt;
  expect(prompt).toContain('"textSlots"');
  for (const filename of source.files.keys()) expect(prompt).not.toContain(filename);
  expect(prompt).not.toContain('computedSettings'); expect(prompt).not.toContain('feedbackText');
  const reviewPrompt = invoke.mock.calls[1][0].prompt;
  expect(reviewPrompt).toContain('trustedBaselineTaskInstructions');
  expect(reviewPrompt).toContain(JSON.stringify(imageMultipleHotspotQuestionNativeReviewContext({ library: source.library, parameters: source.params }).trustedBaselineTaskInstructions.originalTeacherTask));
  expect(reviewPrompt).toContain('REPRESENTATION-SPECIFIC OWNED FIND MULTIPLE HOTSPOTS');
});
test('actual native malformed-output repair cannot buy another draft', async () => {
  const source = await imageMultipleHotspotQuestionOwnedFixture(), invoke = jest.fn(async () => ({ content: JSON.stringify({ title: 'Invalid task', params: { textPatches: [] } }) }));
  const gate = createImageMultipleHotspotQuestionCallGate({ invoke });
  await expect(generateStudioActivity({ library: source.library, instructions: imageMultipleHotspotQuestionLiveInstruction,
    template: { library: source.library, params: { params: source.params, metadata: source.metadata } }, templateContentId: 'teacher-hazards',
    complete: options => gate.complete('native', options) })).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(1);
});
test.each(['contentIsValid', 'answerIsCorrect', 'rubricIsAppropriate', 'evidenceIsSufficient', 'feedbackIsConsistent', 'followsInstructorRequest'])(
  'negative %s native verdict remains fatal; teacher visual key is not independently certified', async field => {
    const source = await imageMultipleHotspotQuestionOwnedFixture();
    await expect(reviewQuestionSemantics({ questionText: source.title, content: source.params }, { scope: 'activity', questionType: source.library,
      relevantContent: [{ content: 'PPE safety inspections reduce risks. Reporting hazards protects workers.' }], instructorRequest: imageMultipleHotspotQuestionLiveInstruction,
      instructorContext: buildImageMultipleHotspotQuestionLiveReviewContext({ library: source.library, parameters: source.params }),
      complete: async () => ({ content: JSON.stringify({ ...verdict, [field]: false }) }) })).rejects.toThrow();
  });
test('task grounding checks actual nested slot only at 2000 visible characters and preserves teacher fixture', async () => {
  const source = await imageMultipleHotspotQuestionOwnedFixture(), original = structuredClone(source.params);
  const facts = reviewedTask + ' ', text = facts + '&'.repeat(2000 - facts.length);
  expect(() => assertImageMultipleHotspotQuestionNativeTaskGrounded(withTask(source.params, text))).not.toThrow();
  expect(() => assertImageMultipleHotspotQuestionNativeTaskGrounded(withTask(source.params, text + 'x'))).toThrow();
  expect(source.params).toEqual(original);
});
test.each([undefined, null, 3, '', '   ', reviewedTask + '\nNext', '<p>' + reviewedTask + '</p>', reviewedTask + '\ud800'])(
  'task grounding rejects invalid single-line content %#', task => {
    const params = { imageMultipleHotspotQuestion: { hotspotSettings: { taskDescription: task } } };
    expect(() => assertImageMultipleHotspotQuestionNativeTaskGrounded(params)).toThrow();
  });
test.each(['Find the original teacher regions.', 'PPE safety inspections reduce risks.', reviewedTask + ' SECRETDECOY'])(
  'source-only guard rejects incomplete or foreign facts %#', text => {
    expect(() => assertImageMultipleHotspotQuestionNativeTaskGrounded({ imageMultipleHotspotQuestion: { hotspotSettings: { taskDescription: text } } })).toThrow('SOURCE_ONLY_DESCRIPTION_TERMS_MISSING');
  });
let packagePromise;
async function archiveFixture(change = () => {}) {
  const source = await imageMultipleHotspotQuestionOwnedFixture();
  packagePromise ||= createOwnedImageMultipleHotspotQuestionPackage(source);
  const zip = new AdmZip(await packagePromise), params = JSON.parse(zip.readAsText('content/content.json')), manifest = JSON.parse(zip.readAsText('h5p.json'));
  settings(params).taskDescription = encodedTask(reviewedTask); change({ source, zip, params, manifest });
  zip.updateFile('content/content.json', Buffer.from(JSON.stringify(params))); zip.updateFile('h5p.json', Buffer.from(JSON.stringify(manifest)));
  return { source, buffer: zip.toBuffer() };
}
test('strict actual SDK package validates exact native1.0.1/Question1.4, local SVG, complete teacher key and one PNG', async () => {
  const value = await archiveFixture();
  const result = assertOwnedImageMultipleHotspotQuestionArchive(value.buffer, value.source, { reviewedParameters: withTask(value.source.params), requireGroundedReading: true });
  expect(result).toMatchObject({ hotspotRegions: 3, correctRegions: 2, completionThreshold: 2, imageReferences: 1, files: 1,
    reviewedReadingVerified: true, graded: true, runtimeScoringExecuted: false, visualHotspotKeyCertified: false });
  expect(Object.keys(result.runtimeAssetSHA256).some(name => name.startsWith('H5P.Question-1.4/'))).toBe(true);
  expect(await validateImageMultipleHotspotQuestionPackageBuffer(value.buffer)).toEqual({ installedLumiPackageValidator: true });
});
test.each(['correct-key', 'region-order', 'zero-coordinate', 'shape', 'threshold', 'hotspot-name', 'feedback', 'question-title',
  'none-feedback', 'already-feedback', 'copyright', 'retry-flag', 'root-title', 'alias', 'root-license', 'root-authors', 'root-changes',
  'image-bytes', 'extra-file', 'runtime-asset', 'runtime-byte-tamper', 'patch-version', 'question-version', 'loader-bytes'])(
  'archive refuses modified %s without waiving teacher fields', async kind => {
    const value = await archiveFixture(({ params, manifest, zip }) => {
      const s = settings(params), background = params.imageMultipleHotspotQuestion.backgroundImageSettings;
      if (kind === 'correct-key') s.hotspot[0].userSettings.correct = true;
      if (kind === 'region-order') s.hotspot.reverse();
      if (kind === 'zero-coordinate') s.hotspot[1].computedSettings.x = 1;
      if (kind === 'shape') s.hotspot[1].computedSettings.figure = 'rectangle';
      if (kind === 'threshold') s.numberHotspots = 1;
      if (kind === 'hotspot-name') s.hotspotName = 'Other targets';
      if (kind === 'feedback') s.hotspot[0].userSettings.feedbackText = 'Other feedback';
      if (kind === 'question-title') background.questionTitle = 'Different target';
      if (kind === 'none-feedback') s.noneSelectedFeedback = 'Other empty feedback';
      if (kind === 'already-feedback') s.alreadySelectedFeedback = 'Other repeat feedback';
      if (kind === 'copyright') background.backgroundImage.copyright.author = 'Other author';
      if (kind === 'retry-flag') params.behaviour = { enableRetry: false };
      if (kind === 'root-title') manifest.title = 'Other title';
      if (kind === 'alias') delete manifest.extraTitle;
      if (kind === 'root-license') manifest.license = 'U';
      if (kind === 'root-authors') manifest.authors = [];
      if (kind === 'root-changes') manifest.changes = [];
      if (kind === 'image-bytes') zip.updateFile('content/' + background.backgroundImage.path, Buffer.from('not original PNG'));
      if (kind === 'extra-file') zip.addFile('content/extra.png', Buffer.from('unrequested'));
      const runtime = 'H5P.ImageMultipleHotspotQuestion-1.0/image-multiple-hotspot-question.js';
      if (kind === 'runtime-asset') zip.deleteFile(runtime);
      if (kind === 'runtime-byte-tamper') zip.updateFile(runtime, Buffer.from('/* unreviewed runtime */'));
      if (kind === 'patch-version') { const descriptor = JSON.parse(zip.readAsText('H5P.ImageMultipleHotspotQuestion-1.0/library.json')); descriptor.patchVersion = 2; zip.updateFile('H5P.ImageMultipleHotspotQuestion-1.0/library.json', Buffer.from(JSON.stringify(descriptor))); }
      if (kind === 'question-version') manifest.preloadedDependencies = manifest.preloadedDependencies.map(d => d.machineName === 'H5P.Question' ? { ...d, minorVersion: 5 } : d);
      if (kind === 'loader-bytes') zip.updateFile('H5P.ImageMultipleHotspotQuestion-1.0/h5p.svg', Buffer.from('wrong'));
    });
    expect(() => assertOwnedImageMultipleHotspotQuestionArchive(value.buffer, value.source, { reviewedParameters: withTask(value.source.params) })).toThrow();
  });
test.each(['missing', 'empty', 'source-restored', 'wrong-facts', 'wrapped-html', 'double-entity', 'linebreak'])(
  'reviewed exact task rejects %s ZIP reading', async kind => {
    const value = await archiveFixture(({ params, source }) => {
      const s = settings(params);
      if (kind === 'missing') delete s.taskDescription;
      if (kind === 'empty') s.taskDescription = '';
      if (kind === 'source-restored') s.taskDescription = settings(source.params).taskDescription;
      if (kind === 'wrong-facts') s.taskDescription = 'PPE inspections increase risks and reporting hazards harms workers.';
      if (kind === 'wrapped-html') s.taskDescription = '<p>' + s.taskDescription + '</p>';
      if (kind === 'double-entity') s.taskDescription = s.taskDescription.replace('PPE', '&amp;amp;PPE');
      if (kind === 'linebreak') s.taskDescription += '\n';
    });
    expect(() => assertOwnedImageMultipleHotspotQuestionArchive(value.buffer, value.source, { reviewedParameters: withTask(value.source.params), requireGroundedReading: true })).toThrow();
  });
test.each([['extraTitle', 'Invented alias'], ['defaultLanguage', 'en'], ['license', 'U'], ['contentType', 'Find Multiple Hotspots']])(
  'optional metadata %s ownpresence is strict', async (field, text) => {
    const value = await archiveFixture(({ source, manifest }) => { delete source.metadata[field]; manifest[field] = text; });
    expect(() => assertOwnedImageMultipleHotspotQuestionArchive(value.buffer, value.source)).toThrow('TEACHER_METADATA_CHANGED');
  });
test.each(['accepted', 'rejected'])('actual returned native ZIP is saved before %s archive checks', async outcome => {
  const bytes = Buffer.from('returned synthetic ZIP bytes'), calls = [], source = await imageMultipleHotspotQuestionOwnedFixture();
  const validateArchive = jest.fn(() => { calls.push('validate'); if (outcome === 'rejected') throw Object.assign(Error('Rejected'), { code: 'ZIP_REJECTED' }); return { passed: true }; });
  const result = persistAndValidateImageMultipleHotspotQuestionNativeArchive({ buffer: bytes, source,
    writeArchive: async actual => { calls.push('write'); expect(actual).toBe(bytes); }, validateArchive });
  if (outcome === 'rejected') await expect(result).rejects.toMatchObject({ code: 'ZIP_REJECTED' }); else await expect(result).resolves.toEqual({ passed: true });
  expect(calls).toEqual(['write', 'validate']);
});
test('actual raw SDK preserves exact reviewed task and every protected teacher field', async () => {
  const source = await imageMultipleHotspotQuestionOwnedFixture(), parameters = withTask(source.params, reviewedTask + ' Teacher\'s "facts" & 2 < 3.'), before = structuredClone(parameters);
  const catalog = getStudioCatalog(), manager = { getSemantics: async lib => catalog.libraries.get(`${lib.machineName} ${lib.majorVersion}.${lib.minorVersion}`).semantics };
  await new SemanticsEnforcer(manager).enforceSemanticStructure(parameters, { machineName: 'H5P.ImageMultipleHotspotQuestion', majorVersion: 1, minorVersion: 0 });
  expect(parameters).toEqual(expectedImageMultipleHotspotQuestionLumiSaveFixture({ params: before }).params);
});
test('actual normal ZIP writer preserves teacher title/alias, background SHA, zero coordinates, feedback and reviewed task', async () => {
  const source = await imageMultipleHotspotQuestionOwnedFixture(), sourceZip = new AdmZip(await createOwnedImageMultipleHotspotQuestionPackage(source)), allLibs = new Map();
  for (const entry of sourceZip.getEntries()) if (/^[^/]+\/library\.json$/.test(entry.entryName)) {
    const descriptor = JSON.parse(entry.getData()), dirName = entry.entryName.split('/')[0];
    allLibs.set(dirName, { machineName: descriptor.machineName, majorVersion: descriptor.majorVersion, minorVersion: descriptor.minorVersion, dirName });
  }
  const parameters = withTask(source.params), metadata = JSON.parse(sourceZip.readAsText('h5p.json'));
  const document = { library: source.library, parameters, metadata, packaging: { allLibs, libraryPath: path.join(root, 'routes/create/h5p-libs'),
    questionTypes: new Set(['find-multiple-hotspots']), mediaAssets: [...source.files].map(([path, bytes]) => ({ path, bytes, mime: 'image/png' })) } };
  const allocated = await fs.mkdtemp(path.join(os.tmpdir(), 'multiple-hotspots-live-normal-archive-'));
  try {
    const { createH5PPackage } = await import('../../services/h5pExportService.js'), filename = path.join(allocated, 'normal.h5p');
    await createH5PPackage({ name: 'Separate CREATE label', questions: [] }, filename, { document });
    const bytes = await fs.readFile(filename);
    expect(assertOwnedImageMultipleHotspotQuestionArchive(bytes, source, { reviewedParameters: parameters, requireGroundedReading: true })).toMatchObject({ files: 1, hotspotRegions: 3 });
    expect(await validateImageMultipleHotspotQuestionPackageBuffer(bytes, { temporaryDirectory: allocated })).toEqual({ installedLumiPackageValidator: true });
  } finally { await fs.rm(allocated, { recursive: true, force: true }); }
});
