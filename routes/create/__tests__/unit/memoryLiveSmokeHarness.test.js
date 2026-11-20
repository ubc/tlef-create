import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import { expect, jest, test } from '@jest/globals';
import { MEMORY_LIVE_PLAN, memoryLiveInstruction, normalizeImportedMemoryContentId, createMemoryCallGate, createNativeExecutionCache, cleanupMemoryLiveResources,
  assertLocalQAURLs, validateMemorySourceReferences, assertMemoryReferenceLineage, assertOwnedMemoryArchive, safeMemoryLiveError } from '../../../../scripts/h5p-live-memory-smoke.mjs';
import { memoryGameOwnedFixture } from '../../../../e2e/support/memoryGameFixtures.mjs';
import { memoryRequestChangesProtectedFields } from '../../services/memoryGameRequest.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const draft = { jsonSchema: { name: 'memory_game_descriptions' }, maxTokens: 12000, prompt: 'Synthetic source-only draft.' };
const review = { jsonSchema: { name: 'question_semantic_review' }, prompt: 'Independent synthetic review.' };
test('CLI defaults to a plan and requires --execute before any live preflight or generation', () => {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts/h5p-live-memory-smoke.mjs'), '--plan'], { cwd: root, encoding: 'utf8', timeout: 10000 });
  expect(result.status).toBe(0); expect(result.stderr).toBe('');
  expect(JSON.parse(result.stdout)).toEqual(MEMORY_LIVE_PLAN);
  expect(MEMORY_LIVE_PLAN).toMatchObject({ maximumModelCalls: 4, maximumDraftCalls: 2, maximumReviewCalls: 2,
    maximumEmbeddingCalls: 16, implicitRetries: false, defaultMode: 'plan-only' });
});
test('unknown CLI flags fail safely rather than executing', () => {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts/h5p-live-memory-smoke.mjs'), '--unexpected'], { cwd: root, encoding: 'utf8', timeout: 10000 });
  expect(result.status).toBe(1); expect(JSON.parse(result.stdout)).toEqual({ code: 'UNKNOWN_ARGUMENT', paidCalls: 0 });
});
test('description-only live instructions do not accidentally request protected image, pairing or settings edits', () => {
  expect(memoryRequestChangesProtectedFields(memoryLiveInstruction)).toBe(false);
  expect(memoryLiveInstruction).not.toMatch(/Auralux|Auraleaf|Aurasap/);
});
test.each([1, 4294967296, 'owned-memory-1'])('normalizes imported Lumi ID %s to the strict string pin interface', value => {
  expect(normalizeImportedMemoryContentId(value)).toBe(String(value));
});
test.each([undefined, null, {}, [], 0, -1, 2.5, NaN, Infinity, '../images/card.png', 'https://example.test', '', 'x'.repeat(201)])('rejects malformed imported ID without serializing its value', value => {
  expect(() => normalizeImportedMemoryContentId(value)).toThrow('IMPORTED_CONTENT_ID_INVALID');
});
test.each([
  ['mongodb://127.0.0.1:27017/synthetic', 'http://127.0.0.1:6333'],
  ['mongodb://localhost:27017/synthetic', 'http://localhost:6333'],
  ['mongodb://[::1]:27017/synthetic', 'http://[::1]:6333']
])('preflight accepts local database/vector endpoints only: %s', (mongo, vector) => {
  expect(() => assertLocalQAURLs(mongo, vector)).not.toThrow();
});
test.each([
  ['mongodb://example.test:27017/synthetic', 'http://localhost:6333'],
  ['mongodb://localhost:27017/synthetic', 'https://example.test:6333'],
  ['mongodb+srv://localhost/synthetic', 'http://localhost:6333'],
  ['mongodb://localhost:27017/synthetic', 'file://localhost/tmp/vector']
])('preflight refuses external or inappropriate transports before allocation', (mongo, vector) => {
  expect(() => assertLocalQAURLs(mongo, vector)).toThrow();
});
test('permits exactly one draft and independent review per pipeline and retains raw content/usage without request config', async () => {
  const records = [], invoke = jest.fn(async () => ({ content: '{"synthetic":true}', model: 'configured-model', usage: { totalTokens: 23 } }));
  const gate = createMemoryCallGate({ invoke, write: async record => records.push(structuredClone(record)) });
  for (const scope of ['normal', 'native']) { await gate.complete(scope, draft); await gate.complete(scope, review); }
  expect(gate.total()).toBe(4); expect(invoke).toHaveBeenCalledTimes(4);
  expect(records.filter(record => record.outcome === 'started')).toHaveLength(4);
  expect(records.filter(record => record.outcome === 'returned')).toHaveLength(4);
  expect(records.at(-1)).toMatchObject({ scope: 'native', phase: 'review', content: '{"synthetic":true}', usage: { totalTokens: 23 } });
  expect(records.every(record => !('prompt' in record) && !('llmConfig' in record))).toBe(true);
  expect(invoke.mock.calls[0][0].maxTokens).toBe(4000);
});
test.each(['normal', 'native'])('reserves %s calls before asynchronous writes so concurrent duplicates cannot purchase another response', async scope => {
  const invoke = jest.fn(async () => ({ content: '{}', model: 'offline' }));
  const gate = createMemoryCallGate({ invoke });
  const settled = await Promise.allSettled([gate.complete(scope, draft), gate.complete(scope, draft)]);
  expect(settled.filter(value => value.status === 'fulfilled')).toHaveLength(1);
  expect(settled.find(value => value.status === 'rejected').reason.code).toBe('IMPLICIT_MODEL_RETRY_BLOCKED');
  expect(invoke).toHaveBeenCalledTimes(1);
});
test('an uncertain response retains partial synthetic text and safe failure code, never exception messages/config', async () => {
  const records = [], invoke = jest.fn(async (_options, chunk) => {
    chunk('partial synthetic '); chunk('response');
    throw Object.assign(new Error('Never serialize Authorization: secret-fixture'), { code: 'NETWORK_INTERRUPTED', config: { apiKey: 'secret-fixture' } });
  });
  const gate = createMemoryCallGate({ invoke, write: async record => records.push(structuredClone(record)) });
  await expect(gate.complete('normal', draft)).rejects.toMatchObject({ code: 'NETWORK_INTERRUPTED' });
  await expect(gate.complete('normal', draft)).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(records.at(-1)).toMatchObject({ outcome: 'uncertain', content: 'partial synthetic response', failure: { code: 'NETWORK_INTERRUPTED' } });
  expect(JSON.stringify(records)).not.toMatch(/Authorization|secret-fixture|apiKey/);
});
test('the actual native generator cannot buy its implicit malformed-output retry', async () => {
  const source = memoryGameOwnedFixture(), invoke = jest.fn(async () => ({ content: JSON.stringify({ title: 'Invalid synthetic revision', params: { cardDescriptions: [] } }), model: 'offline' }));
  const gate = createMemoryCallGate({ invoke });
  await expect(generateStudioActivity({ library: source.library, instructions: memoryLiveInstruction, catalog: getStudioCatalog(),
    template: { library: source.library, params: { params: source.params, metadata: source.metadata } }, templateContentId: 'synthetic-owned-template',
    complete: options => gate.complete('native', options) })).rejects.toMatchObject({ code: 'IMPLICIT_MODEL_RETRY_BLOCKED' });
  expect(invoke).toHaveBeenCalledTimes(1); expect(gate.counts.native.draft).toBe(1);
});
test.each(['completed', 'failed'])('native local execution-cache %s replay runs no work again and is explicitly not application idempotency', async phase => {
  const writes = [], execute = createNativeExecutionCache({ write: async state => writes.push(structuredClone(state)) });
  const work = jest.fn(async () => { if (phase === 'failed') throw Object.assign(new Error('Known failure.'), { code: 'H5P_AI_INVALID' }); return { reviewed: true }; });
  const first = await Promise.allSettled([execute('request-one', 'same-signature', work)]);
  const second = await Promise.allSettled([execute('request-one', 'same-signature', work)]);
  expect(first[0].status).toBe(second[0].status); expect(work).toHaveBeenCalledTimes(1);
  expect(writes.at(-1)).toMatchObject({ phase, localHarnessOnly: true });
  await expect(execute('request-one', 'different-intent', work)).rejects.toMatchObject({ code: 'LOCAL_EXECUTION_INPUT_CONFLICT' });
  expect(work).toHaveBeenCalledTimes(1);
});
function referencesFixture() {
  const materials = ['text', 'pdf', 'docx'].map((type, index) => ({ _id: String(index + 1), type, name: `Synthetic ${type}` }));
  const reference = (index, extra = {}) => ({ materialId: materials[index]._id, materialName: materials[index].name, sourceFile: `fixture.${materials[index].type}`,
    chunkIndex: index, relevanceScore: 0.73, excerpt: 'Source-only excerpt.', ...extra });
  const references = [reference(0), reference(1, { pageNumber: 1, pageStart: 1, pageEnd: 1, excerpt: 'MEMLIVEPDFPAGEONE Source.' }),
    reference(1, { pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'MEMLIVEPDFPAGETWO Source.' }), reference(2)];
  return { references, materials };
}
test('requires every selected material and both exact PDF page markers', () => {
  const value = referencesFixture(); expect(() => validateMemorySourceReferences(value.references, value.materials)).not.toThrow();
});
test('scoped text/DOCX queries do not acquire fake PDF requirements; a PDF-only normal draft still requires both pages', () => {
  const value = referencesFixture();
  for (const type of ['text', 'docx', 'pdf']) {
    const material = value.materials.find(material => material.type === type);
    const selected = value.references.filter(reference => reference.materialId === material._id);
    expect(() => validateMemorySourceReferences(selected, [material], { finiteScores: true })).not.toThrow();
    if (type === 'pdf') expect(() => validateMemorySourceReferences(selected.slice(0, 1), [material])).toThrow('PDF_BOTH_PAGES_REQUIRED');
  }
});
test.each(['foreign', 'decoy', 'missing-docx', 'one-pdf-page', 'wrong-page-marker', 'wrong-page-range', 'fake-docx-page', 'missing-chunk', 'missing-file', 'wrong-name'])('refuses %s source evidence', kind => {
  const value = referencesFixture();
  if (kind === 'foreign') value.references[0].materialId = 'foreign';
  if (kind === 'decoy') value.references[0].excerpt = 'SECRETDECOY';
  if (kind === 'missing-docx') value.references.pop();
  if (kind === 'one-pdf-page') value.references.splice(2, 1);
  if (kind === 'wrong-page-marker') value.references[2].excerpt = 'MEMLIVEPDFPAGEONE';
  if (kind === 'wrong-page-range') value.references[1].pageStart = 2;
  if (kind === 'fake-docx-page') value.references[3].pageNumber = 1;
  if (kind === 'missing-chunk') delete value.references[0].chunkIndex;
  if (kind === 'missing-file') delete value.references[0].sourceFile;
  if (kind === 'wrong-name') value.references[0].materialName = 'Unknown';
  expect(() => validateMemorySourceReferences(value.references, value.materials)).toThrow();
});
test('normal retrieval requires finite relevance scores while native inventory need not invent one', () => {
  const value = referencesFixture(); delete value.references[0].relevanceScore;
  expect(() => validateMemorySourceReferences(value.references, value.materials)).not.toThrow();
  expect(() => validateMemorySourceReferences(value.references, value.materials, { finiteScores: true })).toThrow('SOURCE_RELEVANCE_SCORE_LOST');
});
test.each(['excerpt', 'section', 'sectionId'])('reference persistence cannot lose or rewrite %s evidence fields', field => {
  const { references } = referencesFixture(); references[0].section = 'Source outline'; references[0].sectionId = 'outline-one';
  expect(() => assertMemoryReferenceLineage(references, structuredClone(references))).not.toThrow();
  const changed = structuredClone(references); delete changed[0][field];
  expect(() => assertMemoryReferenceLineage(references, changed)).toThrow('PERSISTED_SOURCE_LINEAGE_CHANGED');
});
function archiveFixture(change = () => {}) {
  const source = memoryGameOwnedFixture(), params = structuredClone(source.params);
  const manifest = { mainLibrary: 'H5P.MemoryGame', preloadedDependencies: [{ machineName: 'H5P.MemoryGame', majorVersion: 1, minorVersion: 3 }], ...source.metadata };
  const zip = new AdmZip(); change({ source, params, manifest, zip });
  zip.addFile('h5p.json', Buffer.from(JSON.stringify(manifest))); zip.addFile('content/content.json', Buffer.from(JSON.stringify(params)));
  zip.addFile('H5P.MemoryGame-1.3/library.json', Buffer.from(JSON.stringify({ patchVersion: 29 })));
  for (const [filename, bytes] of source.images) zip.addFile(`content/${filename}`, bytes);
  return { source: memoryGameOwnedFixture(), buffer: zip.toBuffer() };
}
test('offline archive inspection accepts exact teacher assets/settings/license while allowing only description changes', () => {
  const value = archiveFixture(({ params }) => { params.cards[0].description = 'Source-supported reading note.'; });
  expect(assertOwnedMemoryArchive(value.buffer, value.source)).toMatchObject({ pairEntries: 2, files: 4 });
});
test.each(['pair-swap', 'image-bytes', 'retry', 'alt-text', 'copyright', 'license', 'extra-file'])('archive inspection rejects %s preservation violations', kind => {
  const value = archiveFixture(({ source, params, manifest, zip }) => {
    if (kind === 'pair-swap') [params.cards[0].match, params.cards[1].match] = [params.cards[1].match, params.cards[0].match];
    if (kind === 'image-bytes') source.images.set('images/card.png', source.images.get('images/match.png'));
    if (kind === 'retry') params.behaviour.allowRetry = false;
    if (kind === 'alt-text') params.cards[0].imageAlt = 'An invented visual claim.';
    if (kind === 'copyright') params.cards[0].image.copyright.license = 'U';
    if (kind === 'license') manifest.license = 'U';
    if (kind === 'extra-file') zip.addFile('content/images/invented.png', Buffer.from('Not authored.'));
  });
  expect(() => assertOwnedMemoryArchive(value.buffer, value.source)).toThrow();
});
test('safe diagnostics never include provider messages, headers, request configs or keys', () => {
  const result = safeMemoryLiveError({ code: 'provider_failure', status: 429, message: 'Bearer secret-fixture', headers: { Authorization: 'secret-fixture' },
    config: { apiKey: 'secret-fixture' }, qualityFailureReason: 'EVIDENCE_INSUFFICIENT' });
  expect(result).toEqual({ code: 'PROVIDER_FAILURE', status: 429, reason: 'EVIDENCE_INSUFFICIENT' });
});
function cleanupFixture() {
  const runId = 'a'.repeat(32), collection = `create-live-memory-${runId}`, namespace = `create_live_memory_${runId}`;
  const state = { runId, collection, namespace, connected: true, freshDatabase: true, freshCollection: true,
    uploads: `/synthetic-temp/create-live-memory-${runId}-allocated`, initialCollections: ['preexisting-one'] };
  let deleted = false;
  const db = { databaseName: namespace, collection: jest.fn(() => ({ findOne: jest.fn(async () => ({ syntheticOnly: true })) })), dropDatabase: jest.fn() };
  const qrequest = jest.fn(async (url, options) => {
    if (options?.method === 'DELETE') { deleted = true; return { ok: true }; }
    if (url === '/collections') return { ok: true, json: async () => ({ result: { collections: [{ name: 'preexisting-one' }] } }) };
    return { ok: !deleted, status: deleted ? 404 : 200 };
  });
  const hooks = { db, qrequest, disconnect: jest.fn(), remove: jest.fn(), temporaryDirectory: '/synthetic-temp' };
  return { state, hooks };
}
test('cleanup targets only the allocated namespace with its sentinel and independently verifies vector/file removal', async () => {
  const { state, hooks } = cleanupFixture();
  const result = await cleanupMemoryLiveResources(state, hooks);
  expect(hooks.db.dropDatabase).toHaveBeenCalledTimes(1);
  expect(hooks.qrequest.mock.calls.filter(([, options]) => options?.method === 'DELETE')).toEqual([[`/collections/${state.collection}`, { method: 'DELETE' }]]);
  expect(hooks.remove).toHaveBeenCalledWith(state.uploads);
  expect(result.cleanup).toMatchObject({ mongoDatabaseDropped: true, vectorCollectionDropped: true,
    allocatedUploadsAndPrivateMediaRemoved: true, collectionSnapshotUnchanged: true });
  expect(result.finalNameHashes).toHaveLength(1);
});
test('Mongo drop failure does not skip vector cleanup, disconnect or allocated file cleanup', async () => {
  const { state, hooks } = cleanupFixture();
  hooks.db.dropDatabase.mockRejectedValue(Object.assign(new Error('Private connection config must not leak.'), { code: 'DROP_FAILED' }));
  const result = await cleanupMemoryLiveResources(state, hooks);
  expect(result.cleanup.mongoError).toEqual({ code: 'DROP_FAILED' });
  expect(result.cleanup.vectorCollectionDropped).toBe(true); expect(hooks.disconnect).toHaveBeenCalled(); expect(hooks.remove).toHaveBeenCalled();
});
test.each(['database-name', 'database-sentinel', 'collection-name', 'temporary-root'])('cleanup refuses a mismatched %s without deleting that resource', async kind => {
  const { state, hooks } = cleanupFixture();
  if (kind === 'database-name') hooks.db.databaseName = 'preexisting-one';
  if (kind === 'database-sentinel') hooks.db.collection.mockReturnValue({ findOne: jest.fn(async () => null) });
  if (kind === 'collection-name') state.collection = 'preexisting-one';
  if (kind === 'temporary-root') state.uploads = '/synthetic-temp/preexisting-one';
  const result = await cleanupMemoryLiveResources(state, hooks);
  if (kind.startsWith('database-')) { expect(hooks.db.dropDatabase).not.toHaveBeenCalled(); expect(result.cleanup.mongoError).toBeDefined(); }
  if (kind === 'collection-name') { expect(hooks.qrequest).not.toHaveBeenCalled(); expect(result.cleanup.vectorError).toBeDefined(); }
  if (kind === 'temporary-root') { expect(hooks.remove).not.toHaveBeenCalled(); expect(result.cleanup.uploadError).toBeDefined(); }
});
test('an unallocated/colliding namespace is never deleted during preflight failure', async () => {
  const { state, hooks } = cleanupFixture(); state.freshDatabase = false; state.freshCollection = false; state.uploads = undefined;
  await cleanupMemoryLiveResources(state, hooks);
  expect(hooks.db.dropDatabase).not.toHaveBeenCalled(); expect(hooks.qrequest).not.toHaveBeenCalled(); expect(hooks.remove).not.toHaveBeenCalled();
  expect(hooks.disconnect).toHaveBeenCalled();
});
