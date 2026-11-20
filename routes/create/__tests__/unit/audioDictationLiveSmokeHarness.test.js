import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import AdmZip from 'adm-zip';
import dotenv from 'dotenv';
import { expect, jest, test } from '@jest/globals';
import { AUDIO_DICTATION_LIVE_PLAN, getAudioDictationLivePlan, createAudioDictationCallGate, runAudioDictationNativeScope,
  audioDictationLiveInstruction, buildAudioDictationPinInput, cleanupAudioDictationLiveResources,
  validateAudioDictationSourceReferences, assertOwnedAudioDictationArchive, runAudioDictationLiveSmoke,
  expectedAudioDictationLumiSaveFixture, persistAndValidateAudioDictationNativeArchive, validateAudioDictationPackageBuffer,
  buildAudioDictationLiveReviewContext, createAudioDictationEmbeddingGate,
  assertAudioDictationCompletionTransport, assertAudioDictationNativeTaskGrounded } from '../../../../scripts/h5p-live-audio-dictation-smoke.mjs';
import { createMemoryCallGate, createNativeExecutionCache, safeMemoryLiveError } from '../../../../scripts/h5p-live-memory-smoke.mjs';
import { audioDictationOwnedFixture, createOwnedAudioDictationPackage, protectedAudioDictationParameters } from '../../../../scripts/h5p-live-audio-dictation-smoke.mjs';
import { audioDictationRequestChangesProtectedFields } from '../../services/audioDictationActivityContracts.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import { audioDictationGenerationFixture, verdict } from '../fixtures/audioDictationGenerationFixture.js';
import { AudioDictationOwnedTemplatePolicy, audioDictationNativeReviewContext } from '../../services/ownedMediaPolicies/audioDictationOwnedTemplatePolicy.js';
import OpenAIEmbeddingProvider from '../../services/openAIEmbeddingProvider.js';
import llmService from '../../services/llmService.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const script = path.join(root, 'scripts/h5p-live-audio-dictation-smoke.mjs');
const SemanticsEnforcer = createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const requestId = '33333333-3333-4333-8333-333333333333';
const draftOptions = { jsonSchema: { name: 'audio_dictation_task_text' }, maxTokens: 12000 };
const reviewOptions = { jsonSchema: { name: 'question_semantic_review' }, maxTokens: 12000 };
function actualEmbeddingProvider({ batchSize = 1, signal, requestTimeoutMs, create } = {}) {
  const provider = new OpenAIEmbeddingProvider({ apiKey: 'offline-synthetic-unused', model: 'offline-embedding', dimensions: 2, batchSize });
  const transport = create || jest.fn(async body => ({ data: body.input.map((_input, index) => ({ index, embedding: [0.1, 0.2] })) }));
  provider.client.embeddings.create = transport;
  const gate = createAudioDictationEmbeddingGate({ embed: provider.embed.bind(provider), client: provider.client, signal, requestTimeoutMs });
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
    expect(JSON.parse(result.stdout)).toEqual(getAudioDictationLivePlan({ normalOnly: args.includes('--normal-only'), nativeOnly: args.includes('--native-only') }));
  }
  expect(AUDIO_DICTATION_LIVE_PLAN).toMatchObject({ maximumModelCalls: 4, maximumDraftCalls: 2, maximumReviewCalls: 2,
    maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false, teacherSentenceCount: 2, teacherAudioReferences: 4, realOwnedAudioFiles: 4, textSlots: 1, graded: true });
});
test.each([['--run'], ['--unexpected'], ['--execute', '--unexpected'], ['--execute', '--plan'], ['--native-only', '--normal-only'], ['--execute', '--native-only', '--normal-only']])('unsafe/ambiguous CLI flags refuse execution: %j', args => {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', timeout: 10000 });
  expect(result.status).toBe(1); expect(JSON.parse(result.stdout)).toEqual({ code: 'UNKNOWN_ARGUMENT', paidCalls: 0 });
});

test('conflicting programmatic scope flags fail before reading env or replacing global output handlers', async () => {
  const readEnv = jest.spyOn(dotenv, 'config'), write = process.stdout.write;
  try {
    await expect(runAudioDictationLiveSmoke({ normalOnly: true, nativeOnly: true })).rejects.toMatchObject({ code: 'CONFLICTING_SCOPE_FLAGS' });
    expect(readEnv).not.toHaveBeenCalled(); expect(process.stdout.write).toBe(write);
  } finally { readEnv.mockRestore(); }
});
test('mocked preflight malformed URL reports a safe code without credentials, stack, real network or filesystem mutations',()=>{
  const preload=`import {createRequire} from 'node:module';const require=createRequire(${JSON.stringify(path.join(root,'package.json'))});
require('dotenv').config=()=>{};require('mongoose').connect=()=>{throw new Error('UNEXPECTED_DATABASE_CONNECT')};
globalThis.fetch=()=>{throw new Error('UNEXPECTED_FETCH')};require('node:net').Socket.prototype.connect=()=>{throw new Error('UNEXPECTED_SOCKET_CONNECT')};
const disk=(await import('node:fs/promises')).default,original=disk.readFile.bind(disk),hash='a'.repeat(64);
disk.readFile=(filename,...args)=>String(filename).endsWith('h5p-ai-batch15/service-baseline-current.json')?Promise.resolve(JSON.stringify({batch:15,readOnly:true,freshProbe:true,
collectionCount:54,databaseCount:3,twoCollectionSnapshotsIdentical:true,apiPortClosed:true,frontendPortClosed:true,
collectionNameHashes:Array.from({length:54},(_,i)=>i.toString(16).padStart(64,'0')),databaseNameHashes:[hash,'b'.repeat(64),'c'.repeat(64)]})):original(filename,...args);
for(const key of ['mkdir','writeFile'])disk[key]=async()=>{};for(const key of ['mkdtemp','rm'])disk[key]=()=>{throw new Error('UNEXPECTED_DISK_MUTATION')};`;
  const result=spawnSync(process.execPath,['--import',`data:text/javascript,${encodeURIComponent(preload)}`,script,'--execute'],{
    cwd:root,encoding:'utf8',timeout:15000,env:{...process.env,RAG_SKIP_AUTO_INIT:'true',MONGODB_URI:'mongodb://synthetic:PRIVATE_FIXTURE_KEY@[malformed',QDRANT_URL:'http://localhost:6333'}});
  expect(result.status).toBe(1);expect(result.stderr).toBe('');expect(result.stdout).not.toMatch(/PRIVATE_FIXTURE_KEY|mongodb:|api-key|Authorization|Error:|at file:/);
  const record=JSON.parse(result.stdout.trim().split('\n').at(-1));expect(record).toMatchObject({success:false,failure:{stage:'preflight',code:'ERR_INVALID_URL'},modelCalls:{normal:{draft:0,review:0},native:{draft:0,review:0}},embeddingCalls:0});
});

test('native-only call gate buys one native draft/review and prevents normal rebuying before invocation', async () => {
  expect(getAudioDictationLivePlan({ nativeOnly: true })).toMatchObject({ scopes: ['native'], maximumModelCalls: 2,
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumTokensPerCall: 4000 });
  const invoke = jest.fn(async () => ({ content: 'synthetic', usage: { totalTokens: 4 } }));
  const gate = createAudioDictationCallGate({ nativeOnly: true, invoke });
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
  const gate=createAudioDictationEmbeddingGate({embed:provider.embed.bind(provider),client:provider.client});
  provider.embed=gate.embed;
  await expect(provider.embed(['synthetic','next batch must not transmit'])).rejects.toMatchObject({status:503});
  expect(fetch).toHaveBeenCalledTimes(1);expect(gate.total()).toBe(1);expect(gate.logicalTotal()).toBe(1);
});
test('aborted embedding work and an absent transport are refused before any provider attempt',async()=>{
  const control=new AbortController();control.abort(Object.assign(new Error('Stopped'),{code:'TEST_ABORT'}));
  const {provider,transport,gate}=actualEmbeddingProvider({signal:control.signal});
  await expect(provider.embed(['synthetic'])).rejects.toMatchObject({code:'TEST_ABORT'});
  expect(gate.total()).toBe(0);expect(gate.logicalTotal()).toBe(0);expect(transport).not.toHaveBeenCalled();
  expect(()=>createAudioDictationEmbeddingGate()).toThrow('EMBEDDING_TRANSPORT_REQUIRED');
  expect(()=>createAudioDictationEmbeddingGate({embed:jest.fn()})).toThrow('EMBEDDING_TRANSPORT_REQUIRED');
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
  const gate=createAudioDictationEmbeddingGate({embed:provider.embed.bind(provider),client:provider.client,signal:control.signal});provider.embed=gate.embed;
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
  expect(()=>assertAudioDictationCompletionTransport({provider},completion)).toThrow('COMPLETION_TRANSPORT_UNSUPPORTED');
  expect(completion).not.toHaveBeenCalled();
});
test('the actual installed completion implementation has the required SDK retry guard; a replacement without it fails closed',()=>{
  expect(()=>assertAudioDictationCompletionTransport({provider:'openai'},llmService.streamCompletion)).not.toThrow();
  const completion=jest.fn();
  expect(()=>assertAudioDictationCompletionTransport({provider:'openai'},completion)).toThrow('SDK_AUTOMATIC_RETRIES_NOT_DISABLED');
  expect(completion).not.toHaveBeenCalled();
});
test('brief contains no source-only glossary answers and requests bounded question text without changing teacher listening target/key', () => {
  expect(audioDictationRequestChangesProtectedFields(audioDictationLiveInstruction)).toBe(false);
  expect(audioDictationLiveInstruction).not.toMatch(/Colors|artists|Rain|rivers/);
  expect(audioDictationLiveInstruction).toContain('original teacher listening and transcription target');
  expect(audioDictationLiveInstruction).toContain('does not execute runtime grading');
});
test.each([1234567890, 'owned-audio-dictation'])('typed pin always stringifies Lumi ID %j and explicitly chooses AudioDictation', contentId => {
  expect(buildAudioDictationPinInput({ owner, quizId, contentId, requestId, type: 'memory-game', params: {} }))
    .toEqual({ owner, quizId, contentId: String(contentId), requestId, type: 'audio-dictation' });
});
test.each([{ owner: 'invalid' }, { quizId: 'invalid' }, { requestId: 'short' }, { contentId: '../images/a.png' }])('invalid pin interface rejects before store/provider work %#', change => {
  expect(() => buildAudioDictationPinInput({ owner, quizId, contentId: 1, requestId, ...change })).toThrow();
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
  expect(getAudioDictationLivePlan({ normalOnly: true })).toMatchObject({ scopes: ['normal'], maximumModelCalls: 2,
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false });
  const invoke = jest.fn(async () => ({ content: 'synthetic', usage: { totalTokens: 4 } }));
  const gate = createAudioDictationCallGate({ normalOnly: true, invoke });
  await gate.complete('normal', draftOptions); await gate.complete('normal', reviewOptions);
  expect(gate.total()).toBe(2); expect(gate.counts.native).toEqual({ draft: 0, review: 0 });
  expect(() => gate.complete('native', draftOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  expect(() => gate.complete('native', reviewOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  await expect(gate.complete('normal', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(2); expect(invoke.mock.calls.every(([options]) => options.maxTokens === 4000)).toBe(true);
});
test('normal-only production native-scope branch does not call native generation/completion/save or write a local replay receipt', async () => {
  const complete = jest.fn(), save = jest.fn(), write = jest.fn(), source = await audioDictationOwnedFixture();
  const gate = createAudioDictationCallGate({ normalOnly: true, invoke: complete });
  const work = jest.fn(async () => {
    const generated = await generateStudioActivity({ library: source.library, instructions: audioDictationLiveInstruction, catalog: getStudioCatalog(),
      template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
      templateContentId: 'synthetic-owned-audio-dictation', complete: options => gate.complete('native', options) });
    return save(generated.document);
  });
  const execute = createNativeExecutionCache({ write });
  expect(await runAudioDictationNativeScope({ normalOnly: true, execute, requestId: 'normal-only', signature: 'same-owned-scope', work, gate }))
    .toEqual({ notExecuted: true, applicationReplayVerified: false });
  expect(work).not.toHaveBeenCalled(); expect(complete).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled(); expect(gate.total()).toBe(0);
});
test.each(['completed', 'failed'])('default both-path native-scope %s result keeps qualified replay behavior', async phase => {
  const gate = createAudioDictationCallGate({ invoke: jest.fn(async () => ({ content: 'synthetic' })) });
  const work = jest.fn(async () => {
    await gate.complete('native', draftOptions);
    if (phase === 'failed') throw Object.assign(new Error('Known failure.'), { code: 'H5P_AI_INVALID' });
    await gate.complete('native', reviewOptions); return { success: true };
  });
  const result = await runAudioDictationNativeScope({ execute: createNativeExecutionCache(), requestId: 'both-path', signature: 'owned-scope', work, gate });
  expect(result).toMatchObject({ success: phase === 'completed', localReplayModelCallsAdded: 0, applicationReplayVerified: false });
  if (phase === 'failed') expect(result).toMatchObject({ code: 'H5P_AI_INVALID', replayFailure: { code: 'H5P_AI_INVALID' } });
  expect(work).toHaveBeenCalledTimes(1); expect(gate.counts.normal).toEqual({ draft: 0, review: 0 });
});
test('the actual normal durable factory consumes one bounded draft/review and completes replay without invoking the gate again', async () => {
  const f = await audioDictationGenerationFixture();
  try {
    const actualResponse = f.llm.streamCompletion.getMockImplementation();
    f.llm.streamCompletion.mockImplementation(async (...args) => ({ ...await actualResponse(...args), usage: {
      prompt_tokens: 100, completion_tokens: 20, total_tokens: 120,
      prompt_tokens_details: { cached_tokens: 3, cache_write_tokens: 2 }, completion_tokens_details: { reasoning_tokens: 4 }
    } }));
    const gate = createAudioDictationCallGate({ invoke: (options, chunk) => f.llm.streamCompletion(options, chunk) });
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
    expect(schema.name).toBe('audio_dictation_task_text'); expect(schema.schema.required).toEqual(expect.arrayContaining(['questionText', 'content', 'explanation']));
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
  const materials = ['text', 'pdf', 'docx'].map((type, index) => ({ _id: String(index + 1), type, name: `Synthetic ${type}`, originalFileName: `audio-dictation-glossary.${type === 'text' ? 'txt' : type}` }));
  const reference = (index, extra = {}) => ({ materialId: materials[index]._id, materialName: materials[index].name, sourceFile: materials[index].originalFileName,
    chunkIndex: index, relevanceScore: 0.81, excerpt: 'Source reading.', ...extra });
  return { materials, references: [reference(0), reference(1, { pageNumber: 1, pageStart: 1, pageEnd: 1, excerpt: 'DICTLIVEPDFPAGEONE Source.' }),
    reference(1, { pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'DICTLIVEPDFPAGETWO Source.' }), reference(2)] };
}
test('source guard requires all selected native inventory materials, but only both PDF pages for normal bounded draft', () => {
  const value = referencesFixture(); expect(() => validateAudioDictationSourceReferences(value.references, value.materials)).not.toThrow();
  for (const material of value.materials) expect(() => validateAudioDictationSourceReferences(value.references.filter(reference => reference.materialId === material._id), [material], { finiteScores: true })).not.toThrow();
});
test.each(['foreign', 'decoy', 'missing-docx', 'one-page', 'wrong-marker', 'wrong-range', 'docx-page', 'chunk', 'file', 'name', 'score'])('source guard rejects %s loss/forgery', kind => {
  const value = referencesFixture();
  if (kind === 'foreign') value.references[0].materialId = 'foreign';
  if (kind === 'decoy') value.references[0].excerpt = 'SECRETDECOY';
  if (kind === 'missing-docx') value.references.pop();
  if (kind === 'one-page') value.references.splice(2, 1);
  if (kind === 'wrong-marker') value.references[2].excerpt = 'DICTLIVEPDFPAGEONE';
  if (kind === 'wrong-range') value.references[1].pageStart = 2;
  if (kind === 'docx-page') value.references[3].pageNumber = 1;
  if (kind === 'chunk') delete value.references[0].chunkIndex;
  if (kind === 'file') value.references[0].sourceFile = 'some-other-source.txt';
  if (kind === 'name') value.references[0].materialName = 'Other source';
  if (kind === 'score') value.references[0].relevanceScore = NaN;
  expect(() => validateAudioDictationSourceReferences(value.references, value.materials, { finiteScores: true })).toThrow();
});
function cleanupFixture() {
  const runId = 'a'.repeat(32), namespace = `create_live_audio_dictation_${runId}`, collection = `create-live-audio-dictation-${runId}`;
  const sentinel = { _id: runId, runId, namespace, collection, type: 'audio-dictation', syntheticOnly: true };
  const state = { runId, namespace, collection, connected: true, freshDatabase: true, freshCollection: true,
    vectorPreflightVerified: true, uploadsAllocated: true, uploads: `/synthetic-temp/create-live-audio-dictation-${runId}-allocated`,
    initialCollections: ['preexisting-one'], initialDatabaseNames: ['preexisting-db'] };
  let deleted = false;
  const hooks = { db: { databaseName: namespace, collection: jest.fn(() => ({ findOne: jest.fn(async () => ({ ...sentinel })) })),
    dropDatabase: jest.fn(), admin: () => ({ listDatabases: jest.fn(async () => ({ databases: [{ name: 'preexisting-db' }] })) }) },
    qrequest: jest.fn(async (url, options) => {
      if (options?.method === 'DELETE') { deleted = true; return { ok: true }; }
      if (url === '/collections') return { ok: true, json: async () => ({ result: { collections: [{ name: 'preexisting-one' }] } }) };
      return { ok: !deleted, status: deleted ? 404 : 200 };
    }), disconnect: jest.fn(), remove: jest.fn(), readAllocation: jest.fn(async () => ({ runId, namespace, collection, type: 'audio-dictation', syntheticOnly: true })),
    temporaryDirectory: '/synthetic-temp' };
  return { state, hooks };
}
test('cleanup deletes only exact sentinel-owned new resources and proves Mongo/Qdrant name snapshots unchanged', async () => {
  const { state, hooks } = cleanupFixture(), result = await cleanupAudioDictationLiveResources(state, hooks);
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
  const result = await cleanupAudioDictationLiveResources(state, hooks);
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
  await cleanupAudioDictationLiveResources(state, hooks);
  if (['run-id', 'object-run-id', 'database-name', 'sentinel', 'sentinel-type', 'sentinel-activity-type', 'initial-db-collision'].includes(kind) || kind.startsWith('old-')) expect(hooks.db.dropDatabase).not.toHaveBeenCalled();
  if (['run-id', 'object-run-id', 'collection-name', 'vector-preflight', 'initial-vector-collision'].includes(kind) || kind.startsWith('old-')) expect(hooks.qrequest).not.toHaveBeenCalled();
  if (['run-id', 'object-run-id', 'temp-root', 'upload-sentinel'].includes(kind) || kind.startsWith('old-')) expect(hooks.remove).not.toHaveBeenCalled();
});
test.each(['database', 'vector'])('%s snapshot mismatch is reported without deleting any preexisting name or claiming preservation', async kind => {
  const { state, hooks } = cleanupFixture();
  if (kind === 'database') hooks.db.admin = () => ({ listDatabases: async () => ({ databases: [{ name: 'unexpected-db' }] }) });
  else { const request = hooks.qrequest.getMockImplementation(); hooks.qrequest.mockImplementation((url, options) => url === '/collections'
    ? { ok: true, json: async () => ({ result: { collections: [{ name: 'unexpected-vector' }] } }) } : request(url, options)); }
  const { cleanup } = await cleanupAudioDictationLiveResources(state, hooks);
  expect(cleanup[kind === 'database' ? 'databaseSnapshotUnchanged' : 'collectionSnapshotUnchanged']).toBe(false);
  expect(cleanup[kind === 'database' ? 'mongoError' : 'vectorError'].code).toBe(kind === 'database' ? 'DATABASE_SNAPSHOT_CHANGED' : 'COLLECTION_SNAPSHOT_CHANGED');
  expect(hooks.db.dropDatabase).toHaveBeenCalledTimes(1);
  expect(hooks.qrequest.mock.calls.filter(([, options]) => options?.method === 'DELETE')).toEqual([[`/collections/${state.collection}`, { method: 'DELETE' }]]);
});
test('colliding/unallocated resources are untouched, including a temp path not allocated by this run', async () => {
  const { state, hooks } = cleanupFixture(); state.freshDatabase = false; state.freshCollection = false; state.uploadsAllocated = false;
  await cleanupAudioDictationLiveResources(state, hooks);
  expect(hooks.db.dropDatabase).not.toHaveBeenCalled(); expect(hooks.qrequest).not.toHaveBeenCalled(); expect(hooks.remove).not.toHaveBeenCalled();
  expect(hooks.readAllocation).not.toHaveBeenCalled();
});


test('actual native compact path sends only the one written task slot, keeps recordings/transcripts/metadata, and reviews against the production baseline', async () => {
  const source = await audioDictationOwnedFixture();
  const invoke = jest.fn(async options => {
    if (options.jsonSchema.name === 'question_semantic_review') return { content: JSON.stringify(verdict) };
    expect(options.jsonSchema.name).toBe('studio_audio_dictation_task_text');
    const patches = options.jsonSchema.schema.properties.params.properties.textPatches;
    expect(patches.minItems).toBe(1); expect(patches.maxItems).toBe(1);
    expect(patches.items.properties.slotId.enum).toEqual(['audio-dictation-task-description-slot']);
    return { content: JSON.stringify({ title: 'Recall selected course relationships', params: { textPatches: [{
      slotId: patches.items.properties.slotId.enum[0], text: reviewedTask }] } }) };
  });
  const gate = createAudioDictationCallGate({ invoke });
  let generated;
  const work = jest.fn(async () => {
    generated = await generateStudioActivity({ library: source.library, instructions: audioDictationLiveInstruction,
      context: 'SELECTED COURSE EVIDENCE: Colors inspire artists. Rain fills rivers.', catalog: getStudioCatalog(),
      template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
      templateContentId: 'synthetic-owned-audio-dictation', complete: options => gate.complete('native', options) });
    expect(protectedAudioDictationParameters(generated.document.parameters)).toEqual(protectedAudioDictationParameters(source.params));
    expect(generated.document.metadata).toEqual(source.metadata); expect(generated.provenance.attempts).toBe(1);
    const copied=structuredClone(source.params.sentences);
    for(const sentence of copied)for(const file of [...sentence.sample,...(sentence.sampleAlternative||[])])file.path='../content/synthetic-owned-audio-dictation/'+file.path;
    expect(generated.document.parameters.sentences).toEqual(copied);
    await reviewQuestionSemantics({ questionText: generated.document.metadata.title, content: generated.document.parameters }, {
      scope: 'activity', questionType: source.library, relevantContent: [{ content: 'Colors inspire artists. Rain fills rivers.' }],
      instructorRequest: audioDictationLiveInstruction, instructorContext: buildAudioDictationLiveReviewContext({ library: source.library, parameters: source.params }),
      complete: options => gate.complete('native', options) });
    return { success: true, reviewed: true };
  });
  let failure; const actual = work.getMockImplementation(); work.mockImplementation(async () => { try { return await actual(); } catch(error) { failure=error;throw error; } });
  const result = await runAudioDictationNativeScope({ execute: createNativeExecutionCache(), requestId, signature: 'teacher-task-and-sources', work, gate });
  if (failure) throw failure;
  expect(result).toMatchObject({ success: true, localReplayModelCallsAdded: 0, applicationReplayVerified: false });
  expect(work).toHaveBeenCalledTimes(1); expect(invoke).toHaveBeenCalledTimes(2);
  const request = invoke.mock.calls[0][0]; expect(request.prompt).toContain('"textSlots"');
  for (const filename of source.files.keys()) expect(request.prompt).not.toContain(filename);
  expect(request.prompt).not.toContain('Colors|Colours inspire artists.');
  expect(request.prompt).not.toContain('sampleAlternative');
  const review = invoke.mock.calls[1][0];
  expect(review.prompt).toContain('trustedBaselineTaskInstructions');
  expect(review.prompt).toContain(JSON.stringify(audioDictationNativeReviewContext({library:source.library,parameters:source.params}).trustedBaselineTaskInstructions.originalTeacherTask));
  expect(review.prompt).toContain('REPRESENTATION-SPECIFIC OWNED DICTATION TASK REVIEW');
  expect(review.prompt).toContain('human-uncertified');
});

test('recorded synthetic draft passes task grounding after real Studio media remapping while source admission still rejects transient paths', async () => {
  const source = await audioDictationOwnedFixture(), original = structuredClone(source.params);
  // Inline the first configured-provider draft's synthetic content so this
  // regression never depends on generated output files or a live provider.
  const recordedResponse = { title: 'Listening and transcription', params: { textPatches: [{
    slotId: 'audio-dictation-task-description-slot',
    text: 'Listen to the existing teacher recordings and write what you hear. Keep the original transcription task. As you work, recall the course relationships: colors inspire artists, and rain fills rivers. These recalled facts are not additional automatically graded answers.'
  }] } };
  const complete = jest.fn(async () => ({ content: JSON.stringify(recordedResponse) }));
  const generated = await generateStudioActivity({ library: source.library, instructions: audioDictationLiveInstruction,
    context: 'SELECTED COURSE EVIDENCE: Colors inspire artists. Rain fills rivers.', catalog: getStudioCatalog(),
    template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
    templateContentId: 'offline-native-recorded-response', complete });
  expect(complete).toHaveBeenCalledTimes(1);
  expect(generated.provenance.attempts).toBe(1);
  expect(generated.document.metadata).toEqual(source.metadata);
  const expectedSentences = structuredClone(source.params.sentences);
  for (const sentence of expectedSentences) for (const file of [...sentence.sample, ...(sentence.sampleAlternative || [])])
    file.path = `../content/offline-native-recorded-response/${file.path}`;
  expect(generated.document.parameters.sentences).toEqual(expectedSentences);
  expect(() => assertAudioDictationNativeTaskGrounded(generated.document.parameters)).not.toThrow();
  expect(() => AudioDictationOwnedTemplatePolicy.extractSlots(generated.document.parameters))
    .toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT' }));
  expect(AudioDictationOwnedTemplatePolicy.extractSlots(source.params)[0].text)
    .toContain('Listen to the existing teacher recordings');
  expect(source.params).toEqual(original);
});

test('native task grounding retains the actual plain-text 2000-character boundary', () => {
  const grounded = 'Colors inspire artists and rain fills rivers. ';
  const text = grounded + 'x'.repeat(2000 - grounded.length);
  expect(() => assertAudioDictationNativeTaskGrounded({ taskDescription: `<div>${text}</div>` })).not.toThrow();
  expect(() => assertAudioDictationNativeTaskGrounded({ taskDescription: `<div>${text}x</div>` }))
    .toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT' }));
});

test.each([
  ['missing', undefined], ['null', null], ['non-string', 3], ['blank', '<p> </p>'],
  ['malformed Unicode', '<p>Colors inspire artists and rain fills rivers.\ud800</p>']
])('native task grounding refuses %s instructions through the actual policy text parser', (_kind, taskDescription) => {
  expect(() => assertAudioDictationNativeTaskGrounded({ taskDescription }))
    .toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT' }));
});

test.each([
  ['unrelated task', '<p>Listen and write the words.</p>'],
  ['missing selected fact', '<p>Colors inspire artists.</p>'],
  ['foreign decoy', '<p>Colors inspire artists and rain fills rivers. SecretDecoy.</p>']
])('native task grounding refuses %s even if protected transcript fields contain selected facts', (_kind, taskDescription) => {
  expect(() => assertAudioDictationNativeTaskGrounded({ taskDescription,
    sentences: [{ text: 'Colors inspire artists and rain fills rivers.' }] }))
    .toThrow(expect.objectContaining({ code: 'SOURCE_ONLY_DESCRIPTION_TERMS_MISSING' }));
});

test.each(['contentIsValid','answerIsCorrect','rubricIsAppropriate','evidenceIsSufficient','feedbackIsConsistent','followsInstructorRequest'])('negative %s native verdict is never overridden by the unheard-audio qualification', async key => {
  const source = await audioDictationOwnedFixture();
  await expect(reviewQuestionSemantics({ questionText: source.title, content: source.params }, { scope: 'activity', questionType: source.library,
    relevantContent: [{ content:'Colors inspire artists. Rain fills rivers.' }], instructorRequest: audioDictationLiveInstruction,
    instructorContext: buildAudioDictationLiveReviewContext({library:source.library,parameters:source.params}),
    complete: async () => ({content:JSON.stringify({...verdict,[key]:false})}) })).rejects.toThrow();
});
test('actual native malformed-output repair cannot purchase a second draft', async () => {
  const source = await audioDictationOwnedFixture(), invoke=jest.fn(async()=>({content:JSON.stringify({title:'Invalid task',params:{textPatches:[]}})}));
  const gate=createAudioDictationCallGate({invoke});
  await expect(generateStudioActivity({library:source.library,instructions:audioDictationLiveInstruction,catalog:getStudioCatalog(),
    template:{library:source.library,params:{params:source.params,metadata:source.metadata}},templateContentId:'teacher-audio',
    complete:options=>gate.complete('native',options)})).rejects.toMatchObject({code:'IMPLICIT_MODEL_RETRY_BLOCKED'});
  expect(invoke).toHaveBeenCalledTimes(1);
});

const body = text => `<div>${text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br>')}</div>`;
const reviewedTask='Listen to the same teacher recordings and transcribe their words.\nRecall that colors inspire artists and rain fills rivers; those course facts are not extra graded answers.';
const withBody = (params,text) => ({...structuredClone(params),taskDescription:body(text)});
let packagePromise;
async function archiveFixture(change=()=>{}) {
  const source=await audioDictationOwnedFixture();
  packagePromise ||= createOwnedAudioDictationPackage(source);
  const zip=new AdmZip(await packagePromise),params=JSON.parse(zip.readAsText('content/content.json')),manifest=JSON.parse(zip.readAsText('h5p.json'));
  change({source,zip,params,manifest});zip.updateFile('content/content.json',Buffer.from(JSON.stringify(params)));zip.updateFile('h5p.json',Buffer.from(JSON.stringify(manifest)));
  return{source,buffer:zip.toBuffer()};
}
test('archive carries four real licensed TTS WAVs, exact transcripts/alternatives, reviewed task and recursive declared runtime assets',async()=>{
  const v=await archiveFixture(({params})=>{params.taskDescription=body(reviewedTask);});
  expect(assertOwnedAudioDictationArchive(v.buffer,v.source,{reviewedParameters:withBody(v.source.params,reviewedTask),requireGroundedReading:true})).toMatchObject({sentences:2,audioReferences:4,files:4,reviewedReadingVerified:true,graded:true,runtimeScoringExecuted:false,transcriptAlignmentCertified:false});
  expect(await validateAudioDictationPackageBuffer(v.buffer)).toEqual({installedLumiPackageValidator:true});
});
test.each(['transcript','alternatives','sentence-description','order','normal-audio-binding','slow-audio-binding','copyright','retry','pause','separator','feedback','root-title','alias','root-license','root-authors','root-changes','audio-bytes','extra-file','runtime-asset','patch-version','library-license-missing','library-license-changed','library-license-old-path'])('archive refuses changed %s rather than silently repairing a teacher field',async kind=>{
  const v=await archiveFixture(({params,manifest,zip})=>{
    params.taskDescription=body(reviewedTask);
    if(kind==='transcript')params.sentences[0].text='Different words.';
    if(kind==='alternatives')params.sentences[0].text='Colors inspire artists.';
    if(kind==='sentence-description')params.sentences[0].description='A hint';
    if(kind==='order')params.sentences.reverse();
    if(kind==='normal-audio-binding')params.sentences[0].sample[0].path=params.sentences[1].sample[0].path;
    if(kind==='slow-audio-binding')params.sentences[0].sampleAlternative[0].path=params.sentences[1].sampleAlternative[0].path;
    if(kind==='copyright')params.sentences[0].sample[0].copyright.author='Other teacher';
    if(kind==='retry')params.behaviour.enableRetry=false;
    if(kind==='pause')params.behaviour.disablePause=true;
    if(kind==='separator')params.behaviour.textual.wordSeparator='';
    if(kind==='feedback')params.overallFeedback=[];
    if(kind==='root-title')manifest.title='Different title';
    if(kind==='alias')delete manifest.extraTitle;
    if(kind==='root-license')manifest.license='U';
    if(kind==='root-authors')manifest.authors=[];
    if(kind==='root-changes')manifest.changes=[];
    if(kind==='audio-bytes')zip.updateFile('content/'+params.sentences[0].sample[0].path,Buffer.from('not the original WAV'));
    if(kind==='extra-file')zip.addFile('content/extra.wav',Buffer.from('unrequested'));
    if(kind==='runtime-asset'){const d=JSON.parse(zip.readAsText('H5P.Dictation-1.3/library.json'));zip.deleteFile('H5P.Dictation-1.3/'+d.preloadedJs[0].path);}
    if(kind==='library-license-missing')zip.deleteFile('H5P.Dictation-1.3/LICENSE.txt');
    if(kind==='library-license-changed')zip.updateFile('H5P.Dictation-1.3/LICENSE.txt',Buffer.from('not the original license'));
    if(kind==='library-license-old-path')zip.addFile('H5P.Dictation-1.3/LICENSE',zip.readFile('H5P.Dictation-1.3/LICENSE.txt'));
    if(kind==='patch-version'){const d=JSON.parse(zip.readAsText('H5P.Dictation-1.3/library.json'));d.patchVersion=10;zip.updateFile('H5P.Dictation-1.3/library.json',Buffer.from(JSON.stringify(d)));}
  });
  expect(()=>assertOwnedAudioDictationArchive(v.buffer,v.source,{reviewedParameters:withBody(v.source.params,reviewedTask)})).toThrow();
});
test.each(['missing','empty','source-restored','wrong-facts','same-text-different-tags','double-entity'])('exact reviewed task guard rejects %s ZIP content',async kind=>{
  const v=await archiveFixture(({params})=>{
    params.taskDescription=body(reviewedTask);
    if(kind==='missing')delete params.taskDescription;
    if(kind==='empty')params.taskDescription='';
    if(kind==='source-restored')params.taskDescription='<div>Listen to the existing teacher recordings and write what you hear.</div>';
    if(kind==='wrong-facts')params.taskDescription=body('Rain drains rivers and colors prevent art.');
    if(kind==='same-text-different-tags')params.taskDescription=body(reviewedTask).replaceAll('<div>','<p>').replaceAll('</div>','</p>');
    if(kind==='double-entity')params.taskDescription=body(reviewedTask).replace('colors','&amp;amp;colors');
  });
  expect(()=>assertOwnedAudioDictationArchive(v.buffer,v.source,{reviewedParameters:withBody(v.source.params,reviewedTask),requireGroundedReading:true})).toThrow();
});
test.each([false,true])('normal/native (%s) package keeps the complete teacher title and linked alias',async nativeReading=>{
  const v=await archiveFixture();
  expect(()=>assertOwnedAudioDictationArchive(v.buffer,v.source,{nativeReading,expectedEnvelopeTitle:v.source.metadata.title})).not.toThrow();
  expect(()=>assertOwnedAudioDictationArchive(v.buffer,v.source,{nativeReading,expectedEnvelopeTitle:'Persisted Learning Object name'})).toThrow('TEACHER_NATIVE_TITLE_CHANGED');
});
test.each(['changed','empty','removed','invented-absent-alias'])('teacher root alias %s cannot be waived for a normal Learning Object envelope',async kind=>{
  const v=await archiveFixture(({source,manifest})=>{
    if(kind==='changed')manifest.extraTitle='Other alias';
    if(kind==='empty')manifest.extraTitle='';
    if(kind==='removed')delete manifest.extraTitle;
    if(kind==='invented-absent-alias')delete source.metadata.extraTitle;
  });
  expect(()=>assertOwnedAudioDictationArchive(v.buffer,v.source)).toThrow('TEACHER_METADATA_CHANGED');
});
test.each([
  ['defaultLanguage','en'],['license','U'],['contentType','Dictation'],['unrequestedTeacherField','Unrequested bookkeeping']
])('archive rejects invented optional metadata %s even when the package schema permits it',async(field,value)=>{
  const v=await archiveFixture(({source,manifest})=>{
    delete source.metadata[field];manifest[field]=value;
  });
  expect(()=>assertOwnedAudioDictationArchive(v.buffer,v.source)).toThrow('TEACHER_METADATA_CHANGED');
});
test.each(['language','defaultLanguage'])('existing teacher %s cannot be changed or removed as an envelope default',async field=>{
  for(const changed of ['fr',undefined]){
    const v=await archiveFixture(({source,manifest})=>{
      source.metadata[field]='ja';
      if(changed===undefined)delete manifest[field];else manifest[field]=changed;
    });
    expect(()=>assertOwnedAudioDictationArchive(v.buffer,v.source)).toThrow('TEACHER_METADATA_CHANGED');
  }
});
test('only structural envelope fields may be added when absent from teacher metadata, and the complete package still validates',async()=>{
  const v=await archiveFixture(({source,manifest})=>{
    for(const field of ['mainLibrary','language','embedTypes','preloadedDependencies','editorDependencies','dynamicDependencies'])delete source.metadata[field];
    manifest.editorDependencies=[];manifest.dynamicDependencies=[];
  });
  expect(()=>assertOwnedAudioDictationArchive(v.buffer,v.source)).not.toThrow();
  expect(await validateAudioDictationPackageBuffer(v.buffer)).toEqual({installedLumiPackageValidator:true});
});
test('existing structural metadata values and their own presence remain protected after the envelope allowance',async()=>{
  const v=await archiveFixture(({source,manifest})=>{
    for(const field of ['mainLibrary','language','embedTypes','preloadedDependencies'])source.metadata[field]=structuredClone(manifest[field]);
    source.metadata.editorDependencies=[];manifest.editorDependencies=[];
    source.metadata.dynamicDependencies=[];manifest.dynamicDependencies=[];
    source.metadata.defaultLanguage=null;manifest.defaultLanguage=null;
  });
  expect(()=>assertOwnedAudioDictationArchive(v.buffer,v.source)).not.toThrow();
  const zip=new AdmZip(v.buffer),manifest=JSON.parse(zip.readAsText('h5p.json'));
  delete manifest.editorDependencies;zip.updateFile('h5p.json',Buffer.from(JSON.stringify(manifest)));
  expect(()=>assertOwnedAudioDictationArchive(zip.toBuffer(),v.source)).toThrow('TEACHER_METADATA_CHANGED');
});
test.each(['<br>','<br/>','<br />'])('actual raw Lumi task serialization admits only its measured br canonicalization %s',async br=>{
  const source=await audioDictationOwnedFixture(),parameters=withBody(source.params,reviewedTask),before=structuredClone(parameters);
  parameters.taskDescription=parameters.taskDescription.replaceAll('<br>',br);before.taskDescription=parameters.taskDescription;
  const catalog=getStudioCatalog(),realLibraryManager={getSemantics:async library=>catalog.libraries.get(`${library.machineName} ${library.majorVersion}.${library.minorVersion}`).semantics};
  await new SemanticsEnforcer(realLibraryManager).enforceSemanticStructure(parameters,{machineName:'H5P.Dictation',majorVersion:1,minorVersion:3});
  expect(parameters).toEqual(expectedAudioDictationLumiSaveFixture({params:before}).params);
});
test.each(['accepted','rejected'])('native original ZIP is preserved before %s metadata/task checks',async outcome=>{
  const bytes=Buffer.from('actual returned synthetic ZIP bytes'),sequence=[];
  const validateArchive=jest.fn(()=>{sequence.push('validate');if(outcome==='rejected')throw Object.assign(new Error('Rejected'),{code:'ZIP_REJECTED'});return{passed:true};});
  const source=await audioDictationOwnedFixture();
  const result=persistAndValidateAudioDictationNativeArchive({buffer:bytes,source,writeArchive:async actual=>{sequence.push('write');expect(actual).toBe(bytes);},validateArchive});
  if(outcome==='rejected')await expect(result).rejects.toMatchObject({code:'ZIP_REJECTED'});else await expect(result).resolves.toEqual({passed:true});
  expect(sequence).toEqual(['write','validate']);
});


test('current normal ZIP writer retains the byte-identical portable license, every TTS WAV and exact reviewed HTML',async()=>{
  const source=await audioDictationOwnedFixture(),sourceZip=new AdmZip(await createOwnedAudioDictationPackage(source)),allLibs=new Map();
  for(const entry of sourceZip.getEntries())if(/^[^/]+\/library\.json$/.test(entry.entryName)){
    const descriptor=JSON.parse(entry.getData()),dirName=entry.entryName.split('/')[0];
    allLibs.set(dirName,{machineName:descriptor.machineName,majorVersion:descriptor.majorVersion,minorVersion:descriptor.minorVersion,dirName});
  }
  const object={name:'Persisted synthetic Learning Object',questions:[]},parameters=withBody(source.params,reviewedTask);
  const metadata=JSON.parse(sourceZip.readAsText('h5p.json'));
  expect(metadata.title).toBe(source.metadata.title);expect(metadata.extraTitle).toBe(source.metadata.extraTitle);expect(metadata.title).not.toBe(object.name);
  const document={library:source.library,parameters,metadata,packaging:{allLibs,libraryPath:path.join(root,'routes/create/h5p-libs'),questionTypes:new Set(['audio-dictation']),
    mediaAssets:[...source.files].map(([path,bytes])=>({path,bytes,mime:'audio/wav'}))}};
  const allocated=await fs.mkdtemp(path.join(os.tmpdir(),'dictation-live-normal-archive-'));
  try{
    const {createH5PPackage}=await import('../../services/h5pExportService.js'),filename=path.join(allocated,'normal.h5p');
    await createH5PPackage(object,filename,{document});
    const buffer=await fs.readFile(filename);
    expect(assertOwnedAudioDictationArchive(buffer,source,{reviewedParameters:parameters,requireGroundedReading:true,expectedEnvelopeTitle:source.metadata.title})).toMatchObject({files:4,reviewedReadingVerified:true});
    expect(await validateAudioDictationPackageBuffer(buffer,{temporaryDirectory:allocated})).toEqual({installedLumiPackageValidator:true});
  }finally{await fs.rm(allocated,{recursive:true,force:true});}
});
