import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import AdmZip from 'adm-zip';
import dotenv from 'dotenv';
import { expect, jest, test } from '@jest/globals';
import { IMAGE_PAIR_LIVE_PLAN, getImagePairLivePlan, createImagePairCallGate, runImagePairNativeScope,
  imagePairLiveInstruction, buildImagePairPinInput, cleanupImagePairLiveResources,
  validateImagePairSourceReferences, assertOwnedImagePairArchive, runImagePairLiveSmoke,
  expectedImagePairLumiSaveFixture, persistAndValidateImagePairNativeArchive } from '../../../../scripts/h5p-live-image-pair-smoke.mjs';
import { createMemoryCallGate, createNativeExecutionCache, safeMemoryLiveError } from '../../../../scripts/h5p-live-memory-smoke.mjs';
import { imagePairOwnedFixture, imagePairLumiSaveFixture, createOwnedImagePairPackage } from '../../../../e2e/support/imagePairFixtures.mjs';
import { IMAGE_PAIR_DEFINITION, imagePairRequestChangesProtectedFields } from '../../services/imagePairActivityContracts.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import { imagePairGenerationFixture, verdict, normalizedUsage } from '../fixtures/imagePairGenerationFixture.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const script = path.join(root, 'scripts/h5p-live-image-pair-smoke.mjs');
const SemanticsEnforcer = createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const requestId = '33333333-3333-4333-8333-333333333333';
const draftOptions = { jsonSchema: { name: 'image_pair_task_text' }, maxTokens: 12000 };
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
    expect(JSON.parse(result.stdout)).toEqual(getImagePairLivePlan({ normalOnly: args.includes('--normal-only'), nativeOnly: args.includes('--native-only') }));
  }
  expect(IMAGE_PAIR_LIVE_PLAN).toMatchObject({ maximumModelCalls: 4, maximumDraftCalls: 2, maximumReviewCalls: 2,
    maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false, teacherPairCount: 2, textSlots: 1, graded: true });
});
test.each([['--unexpected'], ['--execute', '--unexpected'], ['--execute', '--plan'], ['--native-only', '--normal-only'], ['--execute', '--native-only', '--normal-only']])('unsafe/ambiguous CLI flags refuse execution: %j', args => {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', timeout: 10000 });
  expect(result.status).toBe(1); expect(JSON.parse(result.stdout)).toEqual({ code: 'UNKNOWN_ARGUMENT', paidCalls: 0 });
});

test('conflicting programmatic scope flags fail before reading env or replacing global output handlers', async () => {
  const readEnv = jest.spyOn(dotenv, 'config'), write = process.stdout.write;
  try {
    await expect(runImagePairLiveSmoke({ normalOnly: true, nativeOnly: true })).rejects.toMatchObject({ code: 'CONFLICTING_SCOPE_FLAGS' });
    expect(readEnv).not.toHaveBeenCalled(); expect(process.stdout.write).toBe(write);
  } finally { readEnv.mockRestore(); }
});

test('native-only call gate buys one native draft/review and prevents normal rebuying before invocation', async () => {
  expect(getImagePairLivePlan({ nativeOnly: true })).toMatchObject({ scopes: ['native'], maximumModelCalls: 2,
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumTokensPerCall: 4000 });
  const invoke = jest.fn(async () => ({ content: 'synthetic', usage: { totalTokens: 4 } }));
  const gate = createImagePairCallGate({ nativeOnly: true, invoke });
  expect(() => gate.complete('normal', draftOptions)).toThrow('NORMAL_SCOPE_DISABLED');
  expect(() => gate.complete('normal', reviewOptions)).toThrow('NORMAL_SCOPE_DISABLED');
  await gate.complete('native', draftOptions); await gate.complete('native', reviewOptions);
  await expect(gate.complete('native', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(2); expect(gate.total()).toBe(2); expect(gate.counts.normal).toEqual({ draft: 0, review: 0 });
});
test('brief contains no source-only glossary answer terms and requests bounded task text without changing teacher pair keys', () => {
  expect(imagePairRequestChangesProtectedFields(imagePairLiveInstruction)).toBe(false);
  expect(imagePairLiveInstruction).not.toMatch(/Pairlux|Pairleaf|Pairsap/);
  expect(imagePairLiveInstruction).toContain('Teacher matching answers and completed-event raw/max scoring');
});
test.each([1234567890, 'owned-image-pair'])('typed pin always stringifies Lumi ID %j and explicitly chooses ImagePair', contentId => {
  expect(buildImagePairPinInput({ owner, quizId, contentId, requestId, type: 'memory-game', params: {} }))
    .toEqual({ owner, quizId, contentId: String(contentId), requestId, type: 'image-pair' });
});
test.each([{ owner: 'invalid' }, { quizId: 'invalid' }, { requestId: 'short' }, { contentId: '../images/a.png' }])('invalid pin interface rejects before store/provider work %#', change => {
  expect(() => buildImagePairPinInput({ owner, quizId, contentId: 1, requestId, ...change })).toThrow();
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
  expect(getImagePairLivePlan({ normalOnly: true })).toMatchObject({ scopes: ['normal'], maximumModelCalls: 2,
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false });
  const invoke = jest.fn(async () => ({ content: 'synthetic', usage: { totalTokens: 4 } }));
  const gate = createImagePairCallGate({ normalOnly: true, invoke });
  await gate.complete('normal', draftOptions); await gate.complete('normal', reviewOptions);
  expect(gate.total()).toBe(2); expect(gate.counts.native).toEqual({ draft: 0, review: 0 });
  expect(() => gate.complete('native', draftOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  expect(() => gate.complete('native', reviewOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  await expect(gate.complete('normal', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(2); expect(invoke.mock.calls.every(([options]) => options.maxTokens === 4000)).toBe(true);
});
test('normal-only production native-scope branch does not call native generation/completion/save or write a local replay receipt', async () => {
  const complete = jest.fn(), save = jest.fn(), write = jest.fn(), source = imagePairOwnedFixture({ variant: 'alpha', retry: true });
  const gate = createImagePairCallGate({ normalOnly: true, invoke: complete });
  const work = jest.fn(async () => {
    const generated = await generateStudioActivity({ library: source.library, instructions: imagePairLiveInstruction, catalog: getStudioCatalog(),
      template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
      templateContentId: 'synthetic-owned-image-pair', complete: options => gate.complete('native', options) });
    return save(generated.document);
  });
  const execute = createNativeExecutionCache({ write });
  expect(await runImagePairNativeScope({ normalOnly: true, execute, requestId: 'normal-only', signature: 'same-owned-scope', work, gate }))
    .toEqual({ notExecuted: true, applicationReplayVerified: false });
  expect(work).not.toHaveBeenCalled(); expect(complete).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled(); expect(gate.total()).toBe(0);
});
test.each(['completed', 'failed'])('default both-path native-scope %s result keeps qualified replay behavior', async phase => {
  const gate = createImagePairCallGate({ invoke: jest.fn(async () => ({ content: 'synthetic' })) });
  const work = jest.fn(async () => {
    await gate.complete('native', draftOptions);
    if (phase === 'failed') throw Object.assign(new Error('Known failure.'), { code: 'H5P_AI_INVALID' });
    await gate.complete('native', reviewOptions); return { success: true };
  });
  const result = await runImagePairNativeScope({ execute: createNativeExecutionCache(), requestId: 'both-path', signature: 'owned-scope', work, gate });
  expect(result).toMatchObject({ success: phase === 'completed', localReplayModelCallsAdded: 0, applicationReplayVerified: false });
  if (phase === 'failed') expect(result).toMatchObject({ code: 'H5P_AI_INVALID', replayFailure: { code: 'H5P_AI_INVALID' } });
  expect(work).toHaveBeenCalledTimes(1); expect(gate.counts.normal).toEqual({ draft: 0, review: 0 });
});
test('the actual normal durable factory consumes one bounded draft/review and completes replay without invoking the gate again', async () => {
  const f = await imagePairGenerationFixture();
  try {
    const gate = createImagePairCallGate({ invoke: (options, chunk) => f.llm.streamCompletion(options, chunk) });
    const facade = { resolveUserLLMConfig: f.llm.resolveUserLLMConfig, streamCompletion: (options, chunk) => gate.complete('normal', options, chunk) };
    const first = await f.run({}, { llmService: facade });
    expect(await f.run({}, { llmService: facade })).toEqual(first);
    expect(gate.counts).toEqual({ normal: { draft: 1, review: 1 }, native: { draft: 0, review: 0 } });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
    expect(f.receipts.rows[0].phase).toBe('completed'); expect(f.versions).toHaveLength(2);
    expect(first.tokenUsage).toEqual(normalizedUsage); expect(first.questionData.content).toEqual({ nativeActivityVersionId: f.receipts.rows[0].resultVersionId });
    expect(f.llm.streamCompletion.mock.calls.every(([options]) => options.maxTokens <= 4000)).toBe(true);
    const schema = f.llm.streamCompletion.mock.calls[0][0].jsonSchema;
    expect(schema.name).toBe('image_pair_task_text'); expect(schema.schema.required).toEqual(expect.arrayContaining(['questionText', 'content', 'explanation']));
  } finally { await f.dispose(); }
});
test('actual native strategy exposes only one compact description slot, preserves both teacher images/settings, and local replay remains qualified', async () => {
  const source = imagePairOwnedFixture({ variant: 'alpha', retry: true });
  const invoke = jest.fn(async options => {
    if (options.jsonSchema.name === 'question_semantic_review') return { content: JSON.stringify(verdict) };
    expect(options.jsonSchema.name).toBe('studio_image_pair_task_text');
    const patches = options.jsonSchema.schema.properties.params.properties.textPatches;
    expect(patches.minItems).toBe(1); expect(patches.maxItems).toBe(1);
    expect(patches.items.properties.slotId.enum).toEqual(['pair-task-description-slot']);
    return { content: JSON.stringify({ title: 'Read the selected course glossary', params: { textPatches: [{
      slotId: patches.items.properties.slotId.enum[0], text: 'Pairlux supplies energy to Pairleaf, which produces stored sugar called Pairsap.' }] } }) };
  });
  const gate = createImagePairCallGate({ invoke });
  const work = jest.fn(async () => {
    const generated = await generateStudioActivity({ library: source.library, instructions: imagePairLiveInstruction,
      context: 'SELECTED COURSE EVIDENCE: Pairlux supplies energy to Pairleaf, which produces stored sugar called Pairsap.',
      catalog: getStudioCatalog(), template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
      templateContentId: 'synthetic-owned-pair', complete: options => gate.complete('native', options) });
    const expected = structuredClone(source.params), actual = structuredClone(generated.document.parameters);
    delete expected.taskDescription; delete actual.taskDescription;
    for (const card of expected.cards) for(const side of ['image','match'])card[side].path=`../content/synthetic-owned-pair/${card[side].path}`;
    expect(actual).toEqual(expected);expect(source.params.cards[0].image.path).toBe('images/pair-1-left.png');
    expect(generated.document.parameters.taskDescription).toContain('Pairsap');
    expect(generated.document.parameters.behaviour).toBe(true); expect(generated.provenance.attempts).toBe(1);
    await reviewQuestionSemantics({ questionText: generated.document.metadata.title, content: generated.document.parameters }, {
      scope: 'activity', questionType: source.library, relevantContent: [{ content: 'Pairlux supplies energy to Pairleaf, which produces stored sugar called Pairsap.' }],
      instructorRequest: imagePairLiveInstruction, instructorContext: IMAGE_PAIR_DEFINITION.review,
      complete: options => gate.complete('native', options) });
    return { success: true, reviewed: true };
  });
  let workError; const originalWork = work.getMockImplementation();
  work.mockImplementation(async () => { try { return await originalWork(); } catch (error) { workError = error; throw error; } });
  const result = await runImagePairNativeScope({ execute: createNativeExecutionCache(), requestId,
    signature: 'exact-teacher-source-and-evidence', work, gate });
  if (workError) throw workError;
  expect(result).toMatchObject({ success: true, localReplayModelCallsAdded: 0, applicationReplayVerified: false });
  expect(work).toHaveBeenCalledTimes(1); expect(invoke).toHaveBeenCalledTimes(2); expect(gate.counts.native).toEqual({ draft: 1, review: 1 });
  const request = invoke.mock.calls[0][0];
  expect(request.prompt).toContain('"textSlots"'); expect(request.prompt).toContain('"slotId":"pair-task-description-slot"');
  expect(request.prompt).not.toContain('images/view-');
  for (const card of source.params.cards) for(const value of [card.image.path,card.match.path,card.imageAlt,card.matchAlt])expect(request.prompt).not.toContain(value);
});
test('actual native malformed output repair cannot purchase a second ImagePair draft', async () => {
  const source = imagePairOwnedFixture({ variant: 'alpha', retry: true }), invoke = jest.fn(async () => ({ content: JSON.stringify({ title: 'Invalid reading', params: { textPatches: [] } }), model: 'offline' }));
  const gate = createMemoryCallGate({ invoke });
  await expect(generateStudioActivity({ library: source.library, instructions: imagePairLiveInstruction, catalog: getStudioCatalog(),
    template: { library: source.library, params: { params: source.params, metadata: source.metadata } }, templateContentId: 'synthetic-owned-image-pair',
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
  const materials = ['text', 'pdf', 'docx'].map((type, index) => ({ _id: String(index + 1), type, name: `Synthetic ${type}`, originalFileName: `image-pair-glossary.${type === 'text' ? 'txt' : type}` }));
  const reference = (index, extra = {}) => ({ materialId: materials[index]._id, materialName: materials[index].name, sourceFile: materials[index].originalFileName,
    chunkIndex: index, relevanceScore: 0.81, excerpt: 'Source reading.', ...extra });
  return { materials, references: [reference(0), reference(1, { pageNumber: 1, pageStart: 1, pageEnd: 1, excerpt: 'PAIRLIVEPDFPAGEONE Source.' }),
    reference(1, { pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'PAIRLIVEPDFPAGETWO Source.' }), reference(2)] };
}
test('source guard requires all selected native inventory materials, but only both PDF pages for normal bounded draft', () => {
  const value = referencesFixture(); expect(() => validateImagePairSourceReferences(value.references, value.materials)).not.toThrow();
  for (const material of value.materials) expect(() => validateImagePairSourceReferences(value.references.filter(reference => reference.materialId === material._id), [material], { finiteScores: true })).not.toThrow();
});
test.each(['foreign', 'decoy', 'missing-docx', 'one-page', 'wrong-marker', 'wrong-range', 'docx-page', 'chunk', 'file', 'name', 'score'])('source guard rejects %s loss/forgery', kind => {
  const value = referencesFixture();
  if (kind === 'foreign') value.references[0].materialId = 'foreign';
  if (kind === 'decoy') value.references[0].excerpt = 'SECRETDECOY';
  if (kind === 'missing-docx') value.references.pop();
  if (kind === 'one-page') value.references.splice(2, 1);
  if (kind === 'wrong-marker') value.references[2].excerpt = 'PAIRLIVEPDFPAGEONE';
  if (kind === 'wrong-range') value.references[1].pageStart = 2;
  if (kind === 'docx-page') value.references[3].pageNumber = 1;
  if (kind === 'chunk') delete value.references[0].chunkIndex;
  if (kind === 'file') value.references[0].sourceFile = 'some-other-source.txt';
  if (kind === 'name') value.references[0].materialName = 'Other source';
  if (kind === 'score') value.references[0].relevanceScore = NaN;
  expect(() => validateImagePairSourceReferences(value.references, value.materials, { finiteScores: true })).toThrow();
});
let fixturePackage;
async function archiveFixture(change = () => {}) {
  const source = imagePairOwnedFixture({ variant: 'alpha', retry: true });
  if (!fixturePackage) {
    const originalCwd = process.cwd();
    try { process.chdir(root); fixturePackage = await createOwnedImagePairPackage(source); }
    finally { process.chdir(originalCwd); }
  }
  const zip = new AdmZip(fixturePackage);
  const params = JSON.parse(zip.readAsText('content/content.json')), manifest = JSON.parse(zip.readAsText('h5p.json'));
  change({ source, zip, params, manifest });
  zip.updateFile('content/content.json', Buffer.from(JSON.stringify(params))); zip.updateFile('h5p.json', Buffer.from(JSON.stringify(manifest)));
  return { source, buffer: zip.toBuffer() };
}
test('archive verifies four teacher PNGs, exact flat pair associations/order, canonical retry, full licenses and recursive declared assets',async()=>{
  const task='Pairlux energy supports Pairleaf and stores Pairsap sugar.',value=await archiveFixture(({params})=>{params.taskDescription=task;});
  expect(assertOwnedImagePairArchive(value.buffer,value.source,{reviewedParameters:{...value.source.params,taskDescription:task},requireGroundedReading:true})).toMatchObject({pairs:2,files:4,retry:true,graded:true,runtimeScoringExecuted:false,reviewedReadingVerified:true,declaredAssetChecks:30});
});
test.each([true,false])('archive preserves an explicit canonical teacher Retry=%s without fabricating score/reset APIs',async retry=>{
  const value=await archiveFixture(({source,params})=>{source.params.behaviour=retry;params.behaviour=retry;});
  const proof=assertOwnedImagePairArchive(value.buffer,value.source);
  expect(proof).toMatchObject({retry,pairs:2,files:4,graded:true,runtimeScoringExecuted:false});
  expect(proof.nativeScoringPolicy).toContain('root completed raw/max');
  expect(proof.nativeScoringPolicy).toContain('no getScore/getMaxScore/resetTask');
});
const reviewedTask='Recall Pairlux energy, Pairleaf organism and Pairsap sugar.\nKeep the existing teacher image pairs.';
test.each(['different','truncated','missing','empty','source-restored','html-wrapper'])('changed %s export task cannot pass exact reviewed text guard',async kind=>{
  const value=await archiveFixture(({params})=>{
    if(kind==='different')params.taskDescription='Pairlux, Pairleaf and Pairsap invented changed sentence.';
    if(kind==='truncated')params.taskDescription=reviewedTask.slice(0,-20);
    if(kind==='missing')delete params.taskDescription;
    if(kind==='empty')params.taskDescription='';
    if(kind==='html-wrapper')params.taskDescription=`<p>${reviewedTask}</p>`;
  });
  expect(()=>assertOwnedImagePairArchive(value.buffer,value.source,{reviewedParameters:{...value.source.params,taskDescription:reviewedTask},requireGroundedReading:true})).toThrow();
});
test.each(['original teacher instructions','SECRETDECOY','Pairlux only'])('accepted-looking %s task still requires all source-only terms',async text=>{
  const value=await archiveFixture(({params})=>{params.taskDescription=text;});
  expect(()=>assertOwnedImagePairArchive(value.buffer,value.source,{reviewedParameters:{...value.source.params,taskDescription:text},requireGroundedReading:true})).toThrow('SOURCE_ONLY_DESCRIPTION_TERMS_MISSING');
});
test.each(['pair-map','card-order','fake-child-id','fake-child-library','image-alt','match-alt','retry','localization','image-bytes','image-association',
  'copyright','license','license-version','license-extras','author','unknown-field','extra-file','missing-js','missing-css','patch'])('archive rejects %s protected mutation',async kind=>{
  const value=await archiveFixture(({params,manifest,zip})=>{
    if(kind==='pair-map')[params.cards[0].match,params.cards[1].match]=[params.cards[1].match,params.cards[0].match];
    if(kind==='card-order')params.cards.reverse();
    if(kind==='fake-child-id')params.cards[0].subContentId='11111111-1111-4111-8111-111111111111';
    if(kind==='fake-child-library')params.cards[0].image.library='H5P.Image 1.1';
    if(kind==='image-alt')params.cards[0].imageAlt='Invented visual meaning';
    if(kind==='match-alt')params.cards[1].matchAlt='Invented visual meaning';
    if(kind==='retry')params.behaviour=false;
    if(kind==='localization')params.l10n.tryAgain='Changed label';
    if(kind==='image-bytes')zip.updateFile('content/images/pair-1-left.png',Buffer.from('Changed PNG'));
    if(kind==='image-association')params.cards[0].image.path=params.cards[1].image.path;
    if(kind==='copyright')params.cards[0].match.copyright.license='U';
    if(kind==='license')manifest.license='U';if(kind==='license-version')manifest.licenseVersion='3.0';if(kind==='license-extras')manifest.licenseExtras='Changed';if(kind==='author')manifest.authors[0].name='Other author';
    if(kind==='unknown-field')params.invented=true;if(kind==='extra-file')zip.addFile('content/images/extra.png',Buffer.from('Unlisted'));
    if(kind==='missing-js'||kind==='missing-css'){const desc=JSON.parse(zip.readAsText('H5P.ImagePair-1.4/library.json'));zip.deleteFile(`H5P.ImagePair-1.4/${desc[kind==='missing-js'?'preloadedJs':'preloadedCss'][0].path}`);}
    if(kind==='patch'){const desc=JSON.parse(zip.readAsText('H5P.ImagePair-1.4/library.json'));desc.patchVersion=1;zip.updateFile('H5P.ImagePair-1.4/library.json',Buffer.from(JSON.stringify(desc)));}
  });
  expect(()=>assertOwnedImagePairArchive(value.buffer,value.source)).toThrow();
});
test('native-only known ampersand serialization leaves normal archive guard strict and reviewed task exact',async()=>{
  const source=imagePairOwnedFixture(),expected=imagePairLumiSaveFixture(source),value=await archiveFixture(({params})=>{
    Object.assign(params,structuredClone(expected.params));
  });
  expect(()=>assertOwnedImagePairArchive(value.buffer,source)).toThrow('TEACHER_PARAMETERS_CHANGED');
  const result=assertOwnedImagePairArchive(value.buffer,expected,{reviewedParameters:source.params,nativeReading:true});
  expect(result).toMatchObject({pairs:2,files:4,graded:true});expect(result.taskDescription).toBe(expected.params.taskDescription);
  expect(source.params.cards[0].imageAlt).toContain('& symbols');
});
test.each(['raw-amp','already-escaped','math','quotes','unicode-single-line'])('actual installed SemanticsEnforcer only permits explicit task entity serialization: %s',async kind=>{
  const source=imagePairOwnedFixture(),input=structuredClone(source.params);
  input.taskDescription=kind==='raw-amp'?'Pairlux & Pairleaf produce Pairsap.':kind==='already-escaped'?'Pairlux &amp; Pairleaf produce Pairsap.':kind==='math'?'Pairlux &lt; Pairleaf &gt; Pairsap.':kind==='quotes'?`Recall "Pairlux", 'Pairleaf' and Pairsap.`:'Pairlux 中文🙂 Pairleaf Pairsap.';
  const actual=structuredClone(input),SemanticsEnforcerModule=await import('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js');
  const SemanticsEnforcer=SemanticsEnforcerModule.default.default||SemanticsEnforcerModule.default;
  await new SemanticsEnforcer({getSemantics:async name=>getStudioCatalog().libraries.get(`${name.machineName} ${name.majorVersion}.${name.minorVersion}`).semantics})
    .enforceSemanticStructure(actual,{machineName:'H5P.ImagePair',majorVersion:1,minorVersion:4});
  const expected=imagePairLumiSaveFixture(source),value=await archiveFixture(({params})=>Object.assign(params,actual));
  const result=assertOwnedImagePairArchive(value.buffer,expected,{reviewedParameters:input,nativeReading:true});
  expect(result.taskDescription).toBe(actual.taskDescription);expect(input.taskDescription).toBe(kind==='already-escaped'?'Pairlux &amp; Pairleaf produce Pairsap.':input.taskDescription);
  if(kind==='already-escaped')expect(actual.taskDescription).not.toContain('&amp;amp;');
  const wrong=await archiveFixture(({params})=>{Object.assign(params,actual);params.taskDescription=actual.taskDescription+' changed';});
  expect(()=>assertOwnedImagePairArchive(wrong.buffer,expected,{reviewedParameters:input,nativeReading:true})).toThrow('REVIEWED_READING_CHANGED');
});
test.each(['\n','\r','\r\n','&#10;'])('native archive refuses a task with non-roundtrippable line break %j',async separator=>{
  const value=await archiveFixture(({params})=>{params.taskDescription='Pairlux'+separator+'Pairleaf Pairsap.';});
  expect(()=>assertOwnedImagePairArchive(value.buffer,value.source)).toThrow('one line');
});
test.each(['double-encoding','different-alt','pair-map','retry','copyright'])('known native serialization cannot excuse %s protected mutation',async kind=>{
  const source=imagePairOwnedFixture(),expected=imagePairLumiSaveFixture(source),value=await archiveFixture(({params})=>{
    Object.assign(params,structuredClone(expected.params));if(kind==='double-encoding')params.cards[0].imageAlt=params.cards[0].imageAlt.replaceAll('&','&amp;');
    if(kind==='different-alt')params.cards[1].matchAlt+=' invented';if(kind==='pair-map')[params.cards[0].match,params.cards[1].match]=[params.cards[1].match,params.cards[0].match];
    if(kind==='retry')params.behaviour=false;if(kind==='copyright')params.cards[0].image.copyright.license='U';
  });
  expect(()=>assertOwnedImagePairArchive(value.buffer,expected,{reviewedParameters:source.params,nativeReading:true})).toThrow(
    kind==='pair-map'?'ARCHIVE_MEDIA_ASSOCIATION_OR_BYTES_CHANGED':'TEACHER_PARAMETERS_CHANGED');
});
test.each(['accepted','rejected'])('native returned ZIP is written unchanged before %s validation',async outcome=>{
  const source=imagePairOwnedFixture(),buffer=Buffer.from('returned raw bytes'),calls=[],writeArchive=jest.fn(async bytes=>calls.push(['write',bytes]));
  const validateArchive=jest.fn((bytes,expected)=>{calls.push(['guard',bytes]);expect(expected).toEqual(imagePairLumiSaveFixture(source));if(outcome==='rejected')throw Object.assign(new Error('Protected mutation'),{code:'TEACHER_PARAMETERS_CHANGED'});return{valid:true};});
  const work=persistAndValidateImagePairNativeArchive({buffer,source,writeArchive,validateArchive});
  if(outcome==='rejected')await expect(work).rejects.toMatchObject({code:'TEACHER_PARAMETERS_CHANGED'});else await expect(work).resolves.toEqual({valid:true});
  expect(calls.map(([phase])=>phase)).toEqual(['write','guard']);expect(writeArchive.mock.calls[0][0]).toBe(buffer);expect(validateArchive.mock.calls[0][0]).toBe(buffer);
});
test('failed raw ZIP preservation prevents acceptance before guard',async()=>{
  const validateArchive=jest.fn();await expect(persistAndValidateImagePairNativeArchive({buffer:Buffer.from('original'),source:imagePairOwnedFixture(),
    writeArchive:async()=>{throw Object.assign(new Error('Diskfull'),{code:'ENOSPC'});},validateArchive})).rejects.toMatchObject({code:'ENOSPC'});expect(validateArchive).not.toHaveBeenCalled();
});

function cleanupFixture() {
  const runId = 'a'.repeat(32), namespace = `create_live_image_pair_${runId}`, collection = `create-live-image-pair-${runId}`;
  const sentinel = { _id: runId, runId, namespace, collection, syntheticOnly: true };
  const state = { runId, namespace, collection, connected: true, freshDatabase: true, freshCollection: true,
    vectorPreflightVerified: true, uploadsAllocated: true, uploads: `/synthetic-temp/create-live-image-pair-${runId}-allocated`,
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
  const { state, hooks } = cleanupFixture(), result = await cleanupImagePairLiveResources(state, hooks);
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
  const result = await cleanupImagePairLiveResources(state, hooks);
  expect(hooks.remove).toHaveBeenCalledWith(state.uploads); expect(hooks.disconnect).toHaveBeenCalled();
  if (kind !== 'mongo') expect(hooks.db.dropDatabase).toHaveBeenCalled();
  expect(JSON.stringify(result)).not.toContain('SECRET_FIXTURE');
});
test.each(['run-id', 'database-name', 'sentinel', 'sentinel-type', 'initial-db-collision', 'collection-name', 'vector-preflight',
  'initial-vector-collision', 'temp-root', 'upload-sentinel', 'old-memory-prefix', 'old-agamotto-prefix', 'old-hotspots-prefix', 'old-juxtaposition-prefix'])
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
    const prefix = kind === 'old-memory-prefix' ? 'memory' : kind === 'old-agamotto-prefix' ? 'agamotto' : kind === 'old-hotspots-prefix' ? 'image_hotspots' : 'juxtaposition';
    const vectorPrefix = kind === 'old-hotspots-prefix' ? 'image-hotspots' : kind === 'old-juxtaposition-prefix' ? 'image-juxtaposition' : prefix;
    state.namespace = `create_live_${prefix}_${state.runId}`; state.collection = `create-live-${vectorPrefix}-${state.runId}`;
    state.uploads = `/synthetic-temp/create-live-${vectorPrefix}-${state.runId}-allocated`;
  }
  await cleanupImagePairLiveResources(state, hooks);
  if (['run-id', 'database-name', 'sentinel', 'sentinel-type', 'initial-db-collision'].includes(kind) || kind.startsWith('old-')) expect(hooks.db.dropDatabase).not.toHaveBeenCalled();
  if (['run-id', 'collection-name', 'vector-preflight', 'initial-vector-collision'].includes(kind) || kind.startsWith('old-')) expect(hooks.qrequest).not.toHaveBeenCalled();
  if (['run-id', 'temp-root', 'upload-sentinel'].includes(kind) || kind.startsWith('old-')) expect(hooks.remove).not.toHaveBeenCalled();
});
test.each(['database', 'vector'])('%s snapshot mismatch is reported without deleting any preexisting name or claiming preservation', async kind => {
  const { state, hooks } = cleanupFixture();
  if (kind === 'database') hooks.db.admin = () => ({ listDatabases: async () => ({ databases: [{ name: 'unexpected-db' }] }) });
  else { const request = hooks.qrequest.getMockImplementation(); hooks.qrequest.mockImplementation((url, options) => url === '/collections'
    ? { ok: true, json: async () => ({ result: { collections: [{ name: 'unexpected-vector' }] } }) } : request(url, options)); }
  const { cleanup } = await cleanupImagePairLiveResources(state, hooks);
  expect(cleanup[kind === 'database' ? 'databaseSnapshotUnchanged' : 'collectionSnapshotUnchanged']).toBe(false);
  expect(cleanup[kind === 'database' ? 'mongoError' : 'vectorError'].code).toBe(kind === 'database' ? 'DATABASE_SNAPSHOT_CHANGED' : 'COLLECTION_SNAPSHOT_CHANGED');
  expect(hooks.db.dropDatabase).toHaveBeenCalledTimes(1);
  expect(hooks.qrequest.mock.calls.filter(([, options]) => options?.method === 'DELETE')).toEqual([[`/collections/${state.collection}`, { method: 'DELETE' }]]);
});
test('colliding/unallocated resources are untouched, including a temp path not allocated by this run', async () => {
  const { state, hooks } = cleanupFixture(); state.freshDatabase = false; state.freshCollection = false; state.uploadsAllocated = false;
  await cleanupImagePairLiveResources(state, hooks);
  expect(hooks.db.dropDatabase).not.toHaveBeenCalled(); expect(hooks.qrequest).not.toHaveBeenCalled(); expect(hooks.remove).not.toHaveBeenCalled();
  expect(hooks.readAllocation).not.toHaveBeenCalled();
});
