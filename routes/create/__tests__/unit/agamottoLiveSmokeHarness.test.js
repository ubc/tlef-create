import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import { expect, jest, test } from '@jest/globals';
import { AGAMOTTO_LIVE_PLAN, getAgamottoLivePlan, createAgamottoCallGate, runAgamottoNativeScope,
  agamottoLiveInstruction, buildAgamottoPinInput, cleanupAgamottoLiveResources,
  validateAgamottoSourceReferences, assertOwnedAgamottoArchive } from '../../../../scripts/h5p-live-agamotto-smoke.mjs';
import { createMemoryCallGate, createNativeExecutionCache, safeMemoryLiveError } from '../../../../scripts/h5p-live-memory-smoke.mjs';
import { agamottoOwnedFixture, createOwnedAgamottoPackage } from '../../../../e2e/support/agamottoFixtures.mjs';
import { agamottoRequestChangesProtectedFields } from '../../services/agamottoActivityContracts.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const script = path.join(root, 'scripts/h5p-live-agamotto-smoke.mjs');
const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const requestId = '33333333-3333-4333-8333-333333333333';
const draftOptions = { jsonSchema: { name: 'agamotto_reading_text' }, maxTokens: 12000 };
const reviewOptions = { jsonSchema: { name: 'question_semantic_review' }, maxTokens: 12000 };

test('default/plan CLI reads no env file and calls no database or network transport, even with hostile configured endpoints', () => {
  const preload = `import { createRequire } from 'node:module';
const require=createRequire(${JSON.stringify(path.join(root, 'package.json'))});
require('dotenv').config=()=>{throw new Error('UNEXPECTED_ENV_READ')};
require('mongoose').connect=()=>{throw new Error('UNEXPECTED_DATABASE_CONNECT')};
globalThis.fetch=()=>{throw new Error('UNEXPECTED_FETCH')};
require('node:net').Socket.prototype.connect=()=>{throw new Error('UNEXPECTED_SOCKET_CONNECT')};`;
  for (const args of [[], ['--plan'], ['--plan', '--local-mongo'], ['--normal-only'], ['--plan', '--normal-only'], ['--plan', '--normal-only', '--local-mongo']]) {
    const result = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(preload)}`, script, ...args],
      { cwd: root, encoding: 'utf8', timeout: 15000, env: { ...process.env, MONGODB_URI: 'invalid-endpoint', QDRANT_URL: 'invalid-endpoint' } });
    expect(result.status).toBe(0); expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual(getAgamottoLivePlan({ normalOnly: args.includes('--normal-only') }));
  }
  expect(AGAMOTTO_LIVE_PLAN).toMatchObject({ maximumModelCalls: 4, maximumDraftCalls: 2, maximumReviewCalls: 2,
    maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false, templateImageItems: 2, textSlots: 5, graded: false });
});
test.each([['--unexpected'], ['--execute', '--unexpected'], ['--execute', '--plan']])('unsafe/ambiguous CLI flags refuse execution: %j', args => {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', timeout: 10000 });
  expect(result.status).toBe(1); expect(JSON.parse(result.stdout)).toEqual({ code: 'UNKNOWN_ARGUMENT', paidCalls: 0 });
});
test('brief contains no source-only glossary answer terms and requests only supported ungraded text changes', () => {
  expect(agamottoRequestChangesProtectedFields(agamottoLiveInstruction)).toBe(false);
  expect(agamottoLiveInstruction).not.toMatch(/Glidelux|Glideleaf|Glidesap/);
  expect(agamottoLiveInstruction).toContain('ungraded reading resource');
});
test.each([1234567890, 'owned-agamotto'])('typed pin always stringifies Lumi ID %j and explicitly chooses Agamotto', contentId => {
  expect(buildAgamottoPinInput({ owner, quizId, contentId, requestId, type: 'memory-game', params: {} }))
    .toEqual({ owner, quizId, contentId: String(contentId), requestId, type: 'agamotto' });
});
test.each([{ owner: 'invalid' }, { quizId: 'invalid' }, { requestId: 'short' }, { contentId: '../images/a.png' }])('invalid pin interface rejects before store/provider work %#', change => {
  expect(() => buildAgamottoPinInput({ owner, quizId, contentId: 1, requestId, ...change })).toThrow();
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
  expect(getAgamottoLivePlan({ normalOnly: true })).toMatchObject({ scopes: ['normal'], maximumModelCalls: 2,
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumEmbeddingCalls: 16, maxRetries: 0, implicitRetries: false });
  const invoke = jest.fn(async () => ({ content: 'synthetic', usage: { totalTokens: 4 } }));
  const gate = createAgamottoCallGate({ normalOnly: true, invoke });
  await gate.complete('normal', draftOptions); await gate.complete('normal', reviewOptions);
  expect(gate.total()).toBe(2); expect(gate.counts.native).toEqual({ draft: 0, review: 0 });
  expect(() => gate.complete('native', draftOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  expect(() => gate.complete('native', reviewOptions)).toThrow('NATIVE_SCOPE_DISABLED');
  await expect(gate.complete('normal', draftOptions)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(2); expect(invoke.mock.calls.every(([options]) => options.maxTokens === 4000)).toBe(true);
});
test('normal-only production native-scope branch does not call native generation/completion/save or write a local replay receipt', async () => {
  const complete = jest.fn(), save = jest.fn(), write = jest.fn(), source = agamottoOwnedFixture('alpha', 2);
  const gate = createAgamottoCallGate({ normalOnly: true, invoke: complete });
  const work = jest.fn(async () => {
    const generated = await generateStudioActivity({ library: source.library, instructions: agamottoLiveInstruction, catalog: getStudioCatalog(),
      template: { library: source.library, params: { params: source.params, metadata: source.metadata } },
      templateContentId: 'synthetic-owned-agamotto', complete: options => gate.complete('native', options) });
    return save(generated.document);
  });
  const execute = createNativeExecutionCache({ write });
  expect(await runAgamottoNativeScope({ normalOnly: true, execute, requestId: 'normal-only', signature: 'same-owned-scope', work, gate }))
    .toEqual({ notExecuted: true, applicationReplayVerified: false });
  expect(work).not.toHaveBeenCalled(); expect(complete).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled(); expect(gate.total()).toBe(0);
});
test.each(['completed', 'failed'])('default both-path native-scope %s result keeps qualified replay behavior', async phase => {
  const gate = createAgamottoCallGate({ invoke: jest.fn(async () => ({ content: 'synthetic' })) });
  const work = jest.fn(async () => {
    await gate.complete('native', draftOptions);
    if (phase === 'failed') throw Object.assign(new Error('Known failure.'), { code: 'H5P_AI_INVALID' });
    await gate.complete('native', reviewOptions); return { success: true };
  });
  const result = await runAgamottoNativeScope({ execute: createNativeExecutionCache(), requestId: 'both-path', signature: 'owned-scope', work, gate });
  expect(result).toMatchObject({ success: phase === 'completed', localReplayModelCallsAdded: 0, applicationReplayVerified: false });
  if (phase === 'failed') expect(result).toMatchObject({ code: 'H5P_AI_INVALID', replayFailure: { code: 'H5P_AI_INVALID' } });
  expect(work).toHaveBeenCalledTimes(1); expect(gate.counts.normal).toEqual({ draft: 0, review: 0 });
});
test('actual native malformed output repair cannot purchase a second Agamotto draft', async () => {
  const source = agamottoOwnedFixture('alpha', 2), invoke = jest.fn(async () => ({ content: JSON.stringify({ title: 'Invalid reading', params: { textPatches: [] } }), model: 'offline' }));
  const gate = createMemoryCallGate({ invoke });
  await expect(generateStudioActivity({ library: source.library, instructions: agamottoLiveInstruction, catalog: getStudioCatalog(),
    template: { library: source.library, params: { params: source.params, metadata: source.metadata } }, templateContentId: 'synthetic-owned-agamotto',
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
  const materials = ['text', 'pdf', 'docx'].map((type, index) => ({ _id: String(index + 1), type, name: `Synthetic ${type}`, originalFileName: `agamotto-glossary.${type === 'text' ? 'txt' : type}` }));
  const reference = (index, extra = {}) => ({ materialId: materials[index]._id, materialName: materials[index].name, sourceFile: materials[index].originalFileName,
    chunkIndex: index, relevanceScore: 0.81, excerpt: 'Source reading.', ...extra });
  return { materials, references: [reference(0), reference(1, { pageNumber: 1, pageStart: 1, pageEnd: 1, excerpt: 'AGLIVEPDFPAGEONE Source.' }),
    reference(1, { pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'AGLIVEPDFPAGETWO Source.' }), reference(2)] };
}
test('source guard requires all selected native inventory materials, but only both PDF pages for normal bounded draft', () => {
  const value = referencesFixture(); expect(() => validateAgamottoSourceReferences(value.references, value.materials)).not.toThrow();
  for (const material of value.materials) expect(() => validateAgamottoSourceReferences(value.references.filter(reference => reference.materialId === material._id), [material], { finiteScores: true })).not.toThrow();
});
test.each(['foreign', 'decoy', 'missing-docx', 'one-page', 'wrong-marker', 'wrong-range', 'docx-page', 'chunk', 'file', 'name', 'score'])('source guard rejects %s loss/forgery', kind => {
  const value = referencesFixture();
  if (kind === 'foreign') value.references[0].materialId = 'foreign';
  if (kind === 'decoy') value.references[0].excerpt = 'SECRETDECOY';
  if (kind === 'missing-docx') value.references.pop();
  if (kind === 'one-page') value.references.splice(2, 1);
  if (kind === 'wrong-marker') value.references[2].excerpt = 'AGLIVEPDFPAGEONE';
  if (kind === 'wrong-range') value.references[1].pageStart = 2;
  if (kind === 'docx-page') value.references[3].pageNumber = 1;
  if (kind === 'chunk') delete value.references[0].chunkIndex;
  if (kind === 'file') value.references[0].sourceFile = 'some-other-source.txt';
  if (kind === 'name') value.references[0].materialName = 'Other source';
  if (kind === 'score') value.references[0].relevanceScore = NaN;
  expect(() => validateAgamottoSourceReferences(value.references, value.materials, { finiteScores: true })).toThrow();
});
async function archiveFixture(change = () => {}) {
  const source = agamottoOwnedFixture('alpha', 2);
  // The shared browser fixture resolves vendored libraries from the repo root.
  // Jest is launched from routes/create, so restore its cwd after package work.
  const originalCwd = process.cwd();
  let bytes;
  try { process.chdir(root); bytes = await createOwnedAgamottoPackage(source); }
  finally { process.chdir(originalCwd); }
  const zip = new AdmZip(bytes);
  const params = JSON.parse(zip.readAsText('content/content.json')), manifest = JSON.parse(zip.readAsText('h5p.json'));
  change({ source, zip, params, manifest });
  zip.updateFile('content/content.json', Buffer.from(JSON.stringify(params))); zip.updateFile('h5p.json', Buffer.from(JSON.stringify(manifest)));
  return { source: agamottoOwnedFixture('alpha', 2), buffer: zip.toBuffer() };
}
test('full offline package verifies two real128px teacher PNGs, child IDs/metadata/order/settings/license and recursive declared JS/CSS closure', async () => {
  const value = await archiveFixture(({ params }) => { params.title = 'New source heading'; params.items[0].labelText = 'Reading'; params.items[1].description = '<p>New source-grounded text.</p>'; });
  expect(assertOwnedAgamottoArchive(value.buffer, value.source)).toMatchObject({ imageItems: 2, files: 2, graded: false,
    childSubContentIds: value.source.params.items.map(item => item.image.subContentId), declaredAssetChecks: expect.any(Number) });
});
test.each(['order', 'child-id', 'child-library', 'alt', 'child-metadata', 'setting', 'image-bytes', 'image-copyright', 'license', 'author', 'extra-file', 'missing-js', 'missing-css', 'patch'])
('archive gate refuses %s mutation even when text looks valid', async kind => {
  const value = await archiveFixture(({ params, manifest, zip }) => {
    if (kind === 'order') params.items.reverse();
    if (kind === 'child-id') params.items[0].image.subContentId = '11111111-1111-4111-8111-111111111111';
    if (kind === 'child-library') params.items[0].image.library = 'H5P.Image 1.0';
    if (kind === 'alt') params.items[0].image.params.alt = 'Invented visual fact';
    if (kind === 'child-metadata') params.items[0].image.metadata.authors[0].name = 'Other author';
    if (kind === 'setting') params.behaviour.snap = false;
    if (kind === 'image-bytes') zip.updateFile('content/images/view-1.png', Buffer.from('Changed image bytes'));
    if (kind === 'image-copyright') params.items[0].image.params.file.copyright.license = 'U';
    if (kind === 'license') manifest.license = 'U';
    if (kind === 'author') manifest.authors[0].name = 'Other author';
    if (kind === 'extra-file') zip.addFile('content/images/extra.png', Buffer.from('Unexpected content'));
    if (kind === 'missing-js' || kind === 'missing-css') {
      const descriptor = JSON.parse(zip.readAsText('H5P.Agamotto-1.6/library.json'));
      zip.deleteFile(`H5P.Agamotto-1.6/${descriptor[kind === 'missing-js' ? 'preloadedJs' : 'preloadedCss'][0].path}`);
    }
    if (kind === 'patch') { const descriptor = JSON.parse(zip.readAsText('H5P.Agamotto-1.6/library.json')); descriptor.patchVersion = 7; zip.updateFile('H5P.Agamotto-1.6/library.json', Buffer.from(JSON.stringify(descriptor))); }
  });
  expect(() => assertOwnedAgamottoArchive(value.buffer, value.source)).toThrow();
});
function cleanupFixture() {
  const runId = 'a'.repeat(32), namespace = `create_live_agamotto_${runId}`, collection = `create-live-agamotto-${runId}`;
  const state = { runId, namespace, collection, connected: true, freshDatabase: true, freshCollection: true,
    uploads: `/synthetic-temp/create-live-agamotto-${runId}-allocated`, initialCollections: ['preexisting-one'] };
  let deleted = false;
  const hooks = { db: { databaseName: namespace, collection: jest.fn(() => ({ findOne: jest.fn(async () => ({ syntheticOnly: true })) })), dropDatabase: jest.fn() },
    qrequest: jest.fn(async (url, options) => {
      if (options?.method === 'DELETE') { deleted = true; return { ok: true }; }
      if (url === '/collections') return { ok: true, json: async () => ({ result: { collections: [{ name: 'preexisting-one' }] } }) };
      return { ok: !deleted, status: deleted ? 404 : 200 };
    }), disconnect: jest.fn(), remove: jest.fn(), temporaryDirectory: '/synthetic-temp' };
  return { state, hooks };
}
test('cleanup independently drops only exact allocated Agamotto namespace, vector collection and temp/private files', async () => {
  const { state, hooks } = cleanupFixture(), result = await cleanupAgamottoLiveResources(state, hooks);
  expect(hooks.db.dropDatabase).toHaveBeenCalledTimes(1); expect(hooks.remove).toHaveBeenCalledWith(state.uploads);
  expect(hooks.qrequest.mock.calls.filter(([, options]) => options?.method === 'DELETE')).toEqual([[`/collections/${state.collection}`, { method: 'DELETE' }]]);
  expect(result.cleanup).toMatchObject({ mongoDatabaseDropped: true, vectorCollectionDropped: true, allocatedUploadsAndPrivateMediaRemoved: true, collectionSnapshotUnchanged: true });
});
test.each(['mongo', 'vector'])('%s cleanup failure never prevents the remaining allocated resource cleanup', async kind => {
  const { state, hooks } = cleanupFixture();
  if (kind === 'mongo') hooks.db.dropDatabase.mockRejectedValue(Object.assign(new Error('SECRET_FIXTURE'), { code: 'DROP_FAILED' }));
  else hooks.qrequest.mockRejectedValue(Object.assign(new Error('SECRET_FIXTURE'), { code: 'VECTOR_FAILED' }));
  const result = await cleanupAgamottoLiveResources(state, hooks);
  expect(hooks.disconnect).toHaveBeenCalled(); expect(hooks.remove).toHaveBeenCalled();
  if (kind === 'mongo') expect(result.cleanup.vectorCollectionDropped).toBe(true);
  else expect(result.cleanup.mongoDatabaseDropped).toBe(true);
  expect(JSON.stringify(result)).not.toContain('SECRET_FIXTURE');
});
test.each(['added', 'removed'])('cleanup fails closed if the final unrelated namespace snapshot was %s', async kind => {
  const { state, hooks } = cleanupFixture(), request = hooks.qrequest.getMockImplementation();
  hooks.qrequest.mockImplementation(async (url, options) => url === '/collections'
    ? { ok: true, json: async () => ({ result: { collections: kind === 'added'
      ? [{ name: 'preexisting-one' }, { name: 'concurrent-other-run' }] : [] } }) }
    : request(url, options));
  const result = await cleanupAgamottoLiveResources(state, hooks);
  expect(result.cleanup).toMatchObject({ mongoDatabaseDropped: true, vectorCollectionDropped: true,
    allocatedUploadsAndPrivateMediaRemoved: true, collectionSnapshotUnchanged: false,
    vectorError: { code: 'COLLECTION_SNAPSHOT_CHANGED' } });
  expect(result.cleanup[kind === 'added' ? 'snapshotAddedCount' : 'snapshotRemovedCount']).toBe(1);
  expect(hooks.qrequest.mock.calls.filter(([, options]) => options?.method === 'DELETE'))
    .toEqual([[`/collections/${state.collection}`, { method: 'DELETE' }]]);
});
test.each(['database-name', 'sentinel', 'collection-name', 'temp-root', 'old-memory-prefix'])('cleanup rejects mismatched %s before deleting that resource', async kind => {
  const { state, hooks } = cleanupFixture();
  if (kind === 'database-name') hooks.db.databaseName = 'preexisting-one';
  if (kind === 'sentinel') hooks.db.collection.mockReturnValue({ findOne: jest.fn(async () => null) });
  if (kind === 'collection-name') state.collection = 'preexisting-one';
  if (kind === 'temp-root') state.uploads = '/synthetic-temp/preexisting-one';
  if (kind === 'old-memory-prefix') { state.namespace = `create_live_memory_${state.runId}`; state.collection = `create-live-memory-${state.runId}`; state.uploads = `/synthetic-temp/create-live-memory-${state.runId}-allocated`; }
  await cleanupAgamottoLiveResources(state, hooks);
  if (['database-name', 'sentinel', 'old-memory-prefix'].includes(kind)) expect(hooks.db.dropDatabase).not.toHaveBeenCalled();
  if (['collection-name', 'old-memory-prefix'].includes(kind)) expect(hooks.qrequest).not.toHaveBeenCalled();
  if (['temp-root', 'old-memory-prefix'].includes(kind)) expect(hooks.remove).not.toHaveBeenCalled();
});
test('preflight collision leaves every unallocated namespace and file untouched', async () => {
  const { state, hooks } = cleanupFixture(); state.freshDatabase = false; state.freshCollection = false; state.uploads = undefined;
  await cleanupAgamottoLiveResources(state, hooks);
  expect(hooks.db.dropDatabase).not.toHaveBeenCalled(); expect(hooks.qrequest).not.toHaveBeenCalled(); expect(hooks.remove).not.toHaveBeenCalled();
});
