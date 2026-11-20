import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import dotenv from 'dotenv';
import { expect, jest, test } from '@jest/globals';
import { IMAGE_HOTSPOTS_LIVE_PLAN, getImageHotspotsLivePlan, createImageHotspotsCallGate, runImageHotspotsNativeScope,
  imageHotspotsLiveInstruction, buildImageHotspotsPinInput, cleanupImageHotspotsLiveResources,
  validateImageHotspotsSourceReferences, assertOwnedImageHotspotsArchive, runImageHotspotsLiveSmoke } from '../../../../scripts/h5p-live-image-hotspots-smoke.mjs';
import { createMemoryCallGate, createNativeExecutionCache, safeMemoryLiveError } from '../../../../scripts/h5p-live-memory-smoke.mjs';
import { imageHotspotsOwnedFixture, imageHotspotsLumiSaveFixture, createOwnedImageHotspotsPackage } from '../../../../e2e/support/imageHotspotsFixtures.mjs';
import { IMAGE_HOTSPOTS_DEFINITION, imageHotspotsRequestChangesProtectedFields } from '../../services/imageHotspotsActivityContracts.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import { imageHotspotsGenerationFixture, verdict, normalizedUsage } from '../fixtures/imageHotspotsGenerationFixture.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const script = path.join(root, 'scripts/h5p-live-image-hotspots-smoke.mjs');
const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const requestId = '33333333-3333-4333-8333-333333333333';
const draftOptions = { jsonSchema: { name: 'image_hotspots_reading_text' }, maxTokens: 12000 };
const reviewOptions = { jsonSchema: { name: 'question_semantic_review' }, maxTokens: 12000 };

test('default/plan CLI reads no env file and calls no database or network transport, even with hostile configured endpoints', () => {
  const preload = `import { createRequire } from 'node:module';
const require=createRequire(${JSON.stringify(path.join(root, 'package.json'))});
require('dotenv').config=()=>{throw new Error('UNEXPECTED_ENV_READ')};
require('mongoose').connect=()=>{throw new Error('UNEXPECTED_DATABASE_CONNECT')};
globalThis.fetch=()=>{throw new Error('UNEXPECTED_FETCH')};
require('node:net').Socket.prototype.connect=()=>{throw new Error('UNEXPECTED_SOCKET_CONNECT')};`;
  for (const args of [[], ['--plan'], ['--plan', '--local-mongo'], ['--normal-only'], ['--plan', '--normal-only'], ['--plan', '--normal-only', '--local-mongo'], ['--native-only'], ['--plan', '--native-only'], ['--plan', '--native-only', '--local-mongo']]) {
    const result = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(preload)}`, script, ...args],
      { cwd: root, encoding: 'utf8', timeout: 15000, env: { ...process.env, MONGODB_URI: 'invalid-endpoint', QDRANT_URL: 'invalid-endpoint' } });
    expect(result.status).toBe(0); expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual(getImageHotspotsLivePlan({ normalOnly: args.includes('--normal-only'), nativeOnly: args.includes('--native-only') }));
  }
  expect(IMAGE_HOTSPOTS_LIVE_PLAN).toMatchObject({ maximumModelCalls: 4, maximumDraftCalls: 2, maximumReviewCalls: 2,
    maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false, templateHotspots: 2, textSlots: 4, graded: false });
});
test.each([['--unexpected'], ['--execute', '--unexpected'], ['--execute', '--plan'], ['--native-only', '--normal-only'], ['--execute', '--native-only', '--normal-only']])('unsafe/ambiguous CLI flags refuse execution: %j', args => {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', timeout: 10000 });
  expect(result.status).toBe(1); expect(JSON.parse(result.stdout)).toEqual({ code: 'UNKNOWN_ARGUMENT', paidCalls: 0 });
});

test('conflicting programmatic scope flags fail before reading env or replacing global output handlers', async () => {
  const readEnv = jest.spyOn(dotenv, 'config'), write = process.stdout.write;
  try {
    await expect(runImageHotspotsLiveSmoke({ normalOnly: true, nativeOnly: true })).rejects.toMatchObject({ code: 'CONFLICTING_SCOPE_FLAGS' });
    expect(readEnv).not.toHaveBeenCalled(); expect(process.stdout.write).toBe(write);
  } finally { readEnv.mockRestore(); }
});

test('native-only call gate buys one native draft/review and prevents normal rebuying before invocation', async () => {
  expect(getImageHotspotsLivePlan({ nativeOnly: true })).toMatchObject({ scopes: ['native'], maximumModelCalls: 2,
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumTokensPerCall: 4000 });
  const invoke = jest.fn(async () => ({ content: 'synthetic', usage: { totalTokens: 4 } }));
  const gate = createImageHotspotsCallGate({ nativeOnly: true, invoke });
  expect(() => gate.complete('normal', draftOptions)).toThrow('NORMAL_SCOPE_DISABLED');
  expect(() => gate.complete('normal', reviewOptions)).toThrow('NORMAL_SCOPE_DISABLED');
  await gate.complete('native', draftOptions); await gate.complete('native', reviewOptions);
  await expect(gate.complete('native', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(2); expect(gate.total()).toBe(2); expect(gate.counts.normal).toEqual({ draft: 0, review: 0 });
});
test('brief contains no source-only glossary answer terms and requests only supported ungraded text changes', () => {
  expect(imageHotspotsRequestChangesProtectedFields(imageHotspotsLiveInstruction)).toBe(false);
  expect(imageHotspotsLiveInstruction).not.toMatch(/Hotolux|Hotoleaf|Hotosap/);
  expect(imageHotspotsLiveInstruction).toContain('ungraded reading resource');
});
test.each([1234567890, 'owned-image-hotspots'])('typed pin always stringifies Lumi ID %j and explicitly chooses ImageHotspots', contentId => {
  expect(buildImageHotspotsPinInput({ owner, quizId, contentId, requestId, type: 'memory-game', params: {} }))
    .toEqual({ owner, quizId, contentId: String(contentId), requestId, type: 'image-hotspots' });
});
test.each([{ owner: 'invalid' }, { quizId: 'invalid' }, { requestId: 'short' }, { contentId: '../images/a.png' }])('invalid pin interface rejects before store/provider work %#', change => {
  expect(() => buildImageHotspotsPinInput({ owner, quizId, contentId: 1, requestId, ...change })).toThrow();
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
  expect(getImageHotspotsLivePlan({ normalOnly: true })).toMatchObject({ scopes: ['normal'], maximumModelCalls: 2,
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false });
  const invoke = jest.fn(async () => ({ content: 'synthetic', usage: { totalTokens: 4 } }));
  const gate = createImageHotspotsCallGate({ normalOnly: true, invoke });
  await gate.complete('normal', draftOptions); await gate.complete('normal', reviewOptions);
  expect(gate.total()).toBe(2); expect(gate.counts.native).toEqual({ draft: 0, review: 0 });
  expect(() => gate.complete('native', draftOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  expect(() => gate.complete('native', reviewOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  await expect(gate.complete('normal', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(2); expect(invoke.mock.calls.every(([options]) => options.maxTokens === 4000)).toBe(true);
});
test('normal-only production native-scope branch does not call native generation/completion/save or write a local replay receipt', async () => {
  const complete = jest.fn(), save = jest.fn(), write = jest.fn(), source = imageHotspotsOwnedFixture({ variant: 'alpha', hotspotCount: 2, popupImage: true });
  const gate = createImageHotspotsCallGate({ normalOnly: true, invoke: complete });
  const work = jest.fn(async () => {
    const generated = await generateStudioActivity({ library: source.library, instructions: imageHotspotsLiveInstruction, catalog: getStudioCatalog(),
      template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
      templateContentId: 'synthetic-owned-image-hotspots', complete: options => gate.complete('native', options) });
    return save(generated.document);
  });
  const execute = createNativeExecutionCache({ write });
  expect(await runImageHotspotsNativeScope({ normalOnly: true, execute, requestId: 'normal-only', signature: 'same-owned-scope', work, gate }))
    .toEqual({ notExecuted: true, applicationReplayVerified: false });
  expect(work).not.toHaveBeenCalled(); expect(complete).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled(); expect(gate.total()).toBe(0);
});
test.each(['completed', 'failed'])('default both-path native-scope %s result keeps qualified replay behavior', async phase => {
  const gate = createImageHotspotsCallGate({ invoke: jest.fn(async () => ({ content: 'synthetic' })) });
  const work = jest.fn(async () => {
    await gate.complete('native', draftOptions);
    if (phase === 'failed') throw Object.assign(new Error('Known failure.'), { code: 'H5P_AI_INVALID' });
    await gate.complete('native', reviewOptions); return { success: true };
  });
  const result = await runImageHotspotsNativeScope({ execute: createNativeExecutionCache(), requestId: 'both-path', signature: 'owned-scope', work, gate });
  expect(result).toMatchObject({ success: phase === 'completed', localReplayModelCallsAdded: 0, applicationReplayVerified: false });
  if (phase === 'failed') expect(result).toMatchObject({ code: 'H5P_AI_INVALID', replayFailure: { code: 'H5P_AI_INVALID' } });
  expect(work).toHaveBeenCalledTimes(1); expect(gate.counts.normal).toEqual({ draft: 0, review: 0 });
});
test('the actual normal durable factory consumes one bounded draft/review and completes replay without invoking the gate again', async () => {
  const f = await imageHotspotsGenerationFixture();
  try {
    const gate = createImageHotspotsCallGate({ invoke: (options, chunk) => f.llm.streamCompletion(options, chunk) });
    const facade = { resolveUserLLMConfig: f.llm.resolveUserLLMConfig, streamCompletion: (options, chunk) => gate.complete('normal', options, chunk) };
    const first = await f.run({}, { llmService: facade });
    expect(await f.run({}, { llmService: facade })).toEqual(first);
    expect(gate.counts).toEqual({ normal: { draft: 1, review: 1 }, native: { draft: 0, review: 0 } });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
    expect(f.receipts.rows[0].phase).toBe('completed'); expect(f.versions).toHaveLength(2);
    expect(first.tokenUsage).toEqual(normalizedUsage); expect(first.questionData.content).toEqual({ nativeActivityVersionId: f.receipts.rows[0].resultVersionId });
    expect(f.llm.streamCompletion.mock.calls.every(([options]) => options.maxTokens <= 4000)).toBe(true);
    const schema = f.llm.streamCompletion.mock.calls[0][0].jsonSchema;
    expect(schema.name).toBe('image_hotspots_reading_text'); expect(schema.schema.required).toEqual(expect.arrayContaining(['questionText', 'content', 'explanation']));
  } finally { await f.dispose(); }
});
test('actual native strategy uses compact textSlots and exact IDs, preserves teacher parameters, and its local cache proves only qualified zero-call replay', async () => {
  const source = imageHotspotsOwnedFixture({ variant: 'alpha', hotspotCount: 2, popupImage: true });
  const invoke = jest.fn(async options => {
    if (options.jsonSchema.name === 'question_semantic_review') return { content: JSON.stringify(verdict) };
    expect(options.jsonSchema.name).toBe('studio_image_hotspots_reading_text');
    const textPatches = options.jsonSchema.schema.properties.params.properties.textPatches.items.anyOf.flatMap(variant =>
      variant.properties.slotId.enum.map(slotId => ({ slotId, text: variant.properties.text.maxLength === 120 ? 'Course reading'
        : 'Hotolux supplies energy to Hotoleaf, which produces stored sugar called Hotosap.' })));
    return { content: JSON.stringify({ title: 'Read the selected course glossary', params: { textPatches } }) };
  });
  const gate = createImageHotspotsCallGate({ invoke });
  const work = jest.fn(async () => {
    const generated = await generateStudioActivity({ library: source.library, instructions: imageHotspotsLiveInstruction,
      context: 'SELECTED COURSE EVIDENCE: Hotolux supplies energy to Hotoleaf, which produces stored sugar called Hotosap.',
      catalog: getStudioCatalog(), template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
      templateContentId: 'synthetic-owned-hotspots', complete: options => gate.complete('native', options) });
    const expected = structuredClone(source.params), actual = structuredClone(generated.document.parameters);
    for (const params of [expected, actual]) for (const hotspot of params.hotspots) { delete hotspot.header;
      for (const child of hotspot.content) if (child.library === 'H5P.Text 1.1') delete child.params.text; }
    expected.image.path = `../content/synthetic-owned-hotspots/${expected.image.path}`;
    for (const hotspot of expected.hotspots) for (const child of hotspot.content) if (child.library === 'H5P.Image 1.1')
      child.params.file.path = `../content/synthetic-owned-hotspots/${child.params.file.path}`;
    expect(actual).toEqual(expected); expect(source.params.image.path).toBe('images/view-1.png');
    expect(generated.provenance.attempts).toBe(1);
    await reviewQuestionSemantics({ questionText: generated.document.metadata.title, content: generated.document.parameters }, {
      scope: 'activity', questionType: source.library, relevantContent: [{ content: 'Hotolux supplies energy to Hotoleaf, which produces stored sugar called Hotosap.' }],
      instructorRequest: imageHotspotsLiveInstruction, instructorContext: IMAGE_HOTSPOTS_DEFINITION.review,
      complete: options => gate.complete('native', options) });
    return { success: true, reviewed: true };
  });
  let workError; const originalWork = work.getMockImplementation();
  work.mockImplementation(async () => { try { return await originalWork(); } catch (error) { workError = error; throw error; } });
  const result = await runImageHotspotsNativeScope({ execute: createNativeExecutionCache(), requestId, signature: 'exact-teacher-source-and-evidence', work, gate });
  if (workError) throw workError;
  expect(result).toMatchObject({ success: true, localReplayModelCallsAdded: 0, applicationReplayVerified: false });
  expect(work).toHaveBeenCalledTimes(1); expect(invoke).toHaveBeenCalledTimes(2); expect(gate.counts.native).toEqual({ draft: 1, review: 1 });
  const request = invoke.mock.calls[0][0];
  expect(request.prompt).toContain('"textSlots"'); expect(request.prompt).toContain('"slotId":"popup-slot-1"');
  expect(request.prompt).not.toContain('images/view-'); expect(request.prompt).not.toContain(source.params.backgroundImageAltText);
  for (const hotspot of source.params.hotspots) for (const child of hotspot.content) expect(request.prompt).not.toContain(child.subContentId);
});
test('actual native malformed output repair cannot purchase a second ImageHotspots draft', async () => {
  const source = imageHotspotsOwnedFixture({ variant: 'alpha', hotspotCount: 2, popupImage: true }), invoke = jest.fn(async () => ({ content: JSON.stringify({ title: 'Invalid reading', params: { textPatches: [] } }), model: 'offline' }));
  const gate = createMemoryCallGate({ invoke });
  await expect(generateStudioActivity({ library: source.library, instructions: imageHotspotsLiveInstruction, catalog: getStudioCatalog(),
    template: { library: source.library, params: { params: source.params, metadata: source.metadata } }, templateContentId: 'synthetic-owned-image-hotspots',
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
  const materials = ['text', 'pdf', 'docx'].map((type, index) => ({ _id: String(index + 1), type, name: `Synthetic ${type}`, originalFileName: `image-hotspots-glossary.${type === 'text' ? 'txt' : type}` }));
  const reference = (index, extra = {}) => ({ materialId: materials[index]._id, materialName: materials[index].name, sourceFile: materials[index].originalFileName,
    chunkIndex: index, relevanceScore: 0.81, excerpt: 'Source reading.', ...extra });
  return { materials, references: [reference(0), reference(1, { pageNumber: 1, pageStart: 1, pageEnd: 1, excerpt: 'HOTLIVEPDFPAGEONE Source.' }),
    reference(1, { pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'HOTLIVEPDFPAGETWO Source.' }), reference(2)] };
}
test('source guard requires all selected native inventory materials, but only both PDF pages for normal bounded draft', () => {
  const value = referencesFixture(); expect(() => validateImageHotspotsSourceReferences(value.references, value.materials)).not.toThrow();
  for (const material of value.materials) expect(() => validateImageHotspotsSourceReferences(value.references.filter(reference => reference.materialId === material._id), [material], { finiteScores: true })).not.toThrow();
});
test.each(['foreign', 'decoy', 'missing-docx', 'one-page', 'wrong-marker', 'wrong-range', 'docx-page', 'chunk', 'file', 'name', 'score'])('source guard rejects %s loss/forgery', kind => {
  const value = referencesFixture();
  if (kind === 'foreign') value.references[0].materialId = 'foreign';
  if (kind === 'decoy') value.references[0].excerpt = 'SECRETDECOY';
  if (kind === 'missing-docx') value.references.pop();
  if (kind === 'one-page') value.references.splice(2, 1);
  if (kind === 'wrong-marker') value.references[2].excerpt = 'HOTLIVEPDFPAGEONE';
  if (kind === 'wrong-range') value.references[1].pageStart = 2;
  if (kind === 'docx-page') value.references[3].pageNumber = 1;
  if (kind === 'chunk') delete value.references[0].chunkIndex;
  if (kind === 'file') value.references[0].sourceFile = 'some-other-source.txt';
  if (kind === 'name') value.references[0].materialName = 'Other source';
  if (kind === 'score') value.references[0].relevanceScore = NaN;
  expect(() => validateImageHotspotsSourceReferences(value.references, value.materials, { finiteScores: true })).toThrow();
});
let fixturePackage;
async function archiveFixture(change = () => {}) {
  const source = imageHotspotsOwnedFixture({ variant: 'alpha', hotspotCount: 2, popupImage: true });
  if (!fixturePackage) {
    const originalCwd = process.cwd();
    try { process.chdir(root); fixturePackage = await createOwnedImageHotspotsPackage(source); }
    finally { process.chdir(originalCwd); }
  }
  const zip = new AdmZip(fixturePackage);
  const params = JSON.parse(zip.readAsText('content/content.json')), manifest = JSON.parse(zip.readAsText('h5p.json'));
  change({ source, zip, params, manifest });
  zip.updateFile('content/content.json', Buffer.from(JSON.stringify(params))); zip.updateFile('h5p.json', Buffer.from(JSON.stringify(manifest)));
  return { source, buffer: zip.toBuffer() };
}
test('offline archive checks both real teacher PNGs, all child UUIDs/metadata, zero coordinates, licenses and recursive declared JS/CSS closure', async () => {
  const value = await archiveFixture(({ params }) => { params.hotspots[0].header = 'Source note'; params.hotspots[1].content[0].params.text = '<p>New source reading.</p>'; });
  expect(assertOwnedImageHotspotsArchive(value.buffer, value.source)).toMatchObject({ hotspots: 2, textBodies: 2, files: 2, graded: false,
    scoredOrCompletedXAPI: false, childSubContentIds: value.source.params.hotspots.flatMap(hotspot => hotspot.content.map(child => child.subContentId)),
    coordinates: value.source.params.hotspots.map(hotspot => hotspot.position), declaredAssetChecks: expect.any(Number) });
});
test.each(['hotspot-order', 'child-order', 'child-id', 'child-library', 'alt', 'child-metadata', 'coordinates-zero', 'fullscreen',
  'icon', 'a11y', 'image-bytes', 'image-association', 'image-copyright', 'license', 'license-version', 'license-extras', 'author',
  'empty-body', 'extra-file', 'missing-js', 'missing-css', 'patch'])('archive gate refuses %s mutation even when other reading text is valid', async kind => {
  const value = await archiveFixture(({ params, manifest, zip }) => {
    if (kind === 'hotspot-order') params.hotspots.reverse();
    if (kind === 'child-order') params.hotspots[0].content.reverse();
    if (kind === 'child-id') params.hotspots[0].content[0].subContentId = '11111111-1111-4111-8111-111111111111';
    if (kind === 'child-library') params.hotspots[0].content[0].library = 'H5P.Text 1.0';
    if (kind === 'alt') params.backgroundImageAltText = 'Invented visual fact';
    if (kind === 'child-metadata') params.hotspots[0].content[1].metadata.authors[0].name = 'Other author';
    if (kind === 'coordinates-zero') params.hotspots[1].position.x = 1;
    if (kind === 'fullscreen') params.hotspots[0].alwaysFullscreen = false;
    if (kind === 'icon') params.icon = 'plus';
    if (kind === 'a11y') params.closeButtonLabel = 'Changed close';
    if (kind === 'image-bytes') zip.updateFile('content/images/view-1.png', Buffer.from('Changed PNG bytes'));
    if (kind === 'image-association') params.image.path = params.hotspots[0].content[1].params.file.path;
    if (kind === 'image-copyright') params.image.copyright.license = 'U';
    if (kind === 'license') manifest.license = 'U';
    if (kind === 'license-version') manifest.licenseVersion = '3.0';
    if (kind === 'license-extras') manifest.licenseExtras = 'Changed attribution';
    if (kind === 'author') manifest.authors[0].name = 'Other author';
    if (kind === 'empty-body') params.hotspots[1].content[0].params.text = '<p> </p>';
    if (kind === 'extra-file') zip.addFile('content/images/extra.png', Buffer.from('Unexpected content'));
    if (kind === 'missing-js' || kind === 'missing-css') {
      const descriptor = JSON.parse(zip.readAsText('H5P.ImageHotspots-1.10/library.json'));
      zip.deleteFile(`H5P.ImageHotspots-1.10/${descriptor[kind === 'missing-js' ? 'preloadedJs' : 'preloadedCss'][0].path}`);
    }
    if (kind === 'patch') { const descriptor = JSON.parse(zip.readAsText('H5P.ImageHotspots-1.10/library.json')); descriptor.patchVersion = 16;
      zip.updateFile('H5P.ImageHotspots-1.10/library.json', Buffer.from(JSON.stringify(descriptor))); }
  });
  expect(() => assertOwnedImageHotspotsArchive(value.buffer, value.source)).toThrow();
});
test('only native Lumi serialization accepts the exact known ampersand encoding while normal archives stay strict', async () => {
  const value = await archiveFixture(({ params }) => { params.backgroundImageAltText = params.backgroundImageAltText.replaceAll('&', '&amp;'); });
  const original = structuredClone(value.source.params);
  expect(() => assertOwnedImageHotspotsArchive(value.buffer, value.source)).toThrow('TEACHER_PARAMETERS_CHANGED');
  const expected = imageHotspotsLumiSaveFixture(value.source);
  expect(assertOwnedImageHotspotsArchive(value.buffer, expected)).toMatchObject({ hotspots: 2, files: 2, graded: false });
  expect(value.source.params).toEqual(original);
  expect(expected.displayedBackgroundAltText).toBe(original.backgroundImageAltText);
});

test.each(['double-encoding', 'different-alt', 'geometry', 'metadata'])('native serialization fixture still rejects %s protected mutation', async kind => {
  const value = await archiveFixture(({ params }) => {
    params.backgroundImageAltText = params.backgroundImageAltText.replaceAll('&', '&amp;');
    if (kind === 'double-encoding') params.backgroundImageAltText = params.backgroundImageAltText.replaceAll('&', '&amp;');
    if (kind === 'different-alt') params.backgroundImageAltText += ' invented image description';
    if (kind === 'geometry') params.hotspots[1].position.x = 1;
    if (kind === 'metadata') params.hotspots[0].content[0].metadata.license = 'U';
  });
  expect(() => assertOwnedImageHotspotsArchive(value.buffer, imageHotspotsLumiSaveFixture(value.source))).toThrow('TEACHER_PARAMETERS_CHANGED');
});

function cleanupFixture() {
  const runId = 'a'.repeat(32), namespace = `create_live_image_hotspots_${runId}`, collection = `create-live-image-hotspots-${runId}`;
  const sentinel = { _id: runId, runId, namespace, collection, syntheticOnly: true };
  const state = { runId, namespace, collection, connected: true, freshDatabase: true, freshCollection: true,
    vectorPreflightVerified: true, uploadsAllocated: true, uploads: `/synthetic-temp/create-live-image-hotspots-${runId}-allocated`,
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
  const { state, hooks } = cleanupFixture(), result = await cleanupImageHotspotsLiveResources(state, hooks);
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
  const result = await cleanupImageHotspotsLiveResources(state, hooks);
  expect(hooks.remove).toHaveBeenCalledWith(state.uploads); expect(hooks.disconnect).toHaveBeenCalled();
  if (kind !== 'mongo') expect(hooks.db.dropDatabase).toHaveBeenCalled();
  expect(JSON.stringify(result)).not.toContain('SECRET_FIXTURE');
});
test.each(['run-id', 'database-name', 'sentinel', 'sentinel-type', 'initial-db-collision', 'collection-name', 'vector-preflight',
  'initial-vector-collision', 'temp-root', 'upload-sentinel', 'old-memory-prefix', 'old-agamotto-prefix'])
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
    const prefix = kind === 'old-memory-prefix' ? 'memory' : 'agamotto';
    state.namespace = `create_live_${prefix}_${state.runId}`; state.collection = `create-live-${prefix}-${state.runId}`;
    state.uploads = `/synthetic-temp/create-live-${prefix}-${state.runId}-allocated`;
  }
  await cleanupImageHotspotsLiveResources(state, hooks);
  if (['run-id', 'database-name', 'sentinel', 'sentinel-type', 'initial-db-collision'].includes(kind) || kind.startsWith('old-')) expect(hooks.db.dropDatabase).not.toHaveBeenCalled();
  if (['run-id', 'collection-name', 'vector-preflight', 'initial-vector-collision'].includes(kind) || kind.startsWith('old-')) expect(hooks.qrequest).not.toHaveBeenCalled();
  if (['run-id', 'temp-root', 'upload-sentinel'].includes(kind) || kind.startsWith('old-')) expect(hooks.remove).not.toHaveBeenCalled();
});
test.each(['database', 'vector'])('%s snapshot mismatch is reported without deleting any preexisting name or claiming preservation', async kind => {
  const { state, hooks } = cleanupFixture();
  if (kind === 'database') hooks.db.admin = () => ({ listDatabases: async () => ({ databases: [{ name: 'unexpected-db' }] }) });
  else { const request = hooks.qrequest.getMockImplementation(); hooks.qrequest.mockImplementation((url, options) => url === '/collections'
    ? { ok: true, json: async () => ({ result: { collections: [{ name: 'unexpected-vector' }] } }) } : request(url, options)); }
  const { cleanup } = await cleanupImageHotspotsLiveResources(state, hooks);
  expect(cleanup[kind === 'database' ? 'databaseSnapshotUnchanged' : 'collectionSnapshotUnchanged']).toBe(false);
  expect(cleanup[kind === 'database' ? 'mongoError' : 'vectorError'].code).toBe(kind === 'database' ? 'DATABASE_SNAPSHOT_CHANGED' : 'COLLECTION_SNAPSHOT_CHANGED');
  expect(hooks.db.dropDatabase).toHaveBeenCalledTimes(1);
  expect(hooks.qrequest.mock.calls.filter(([, options]) => options?.method === 'DELETE')).toEqual([[`/collections/${state.collection}`, { method: 'DELETE' }]]);
});
test('colliding/unallocated resources are untouched, including a temp path not allocated by this run', async () => {
  const { state, hooks } = cleanupFixture(); state.freshDatabase = false; state.freshCollection = false; state.uploadsAllocated = false;
  await cleanupImageHotspotsLiveResources(state, hooks);
  expect(hooks.db.dropDatabase).not.toHaveBeenCalled(); expect(hooks.qrequest).not.toHaveBeenCalled(); expect(hooks.remove).not.toHaveBeenCalled();
  expect(hooks.readAllocation).not.toHaveBeenCalled();
});
