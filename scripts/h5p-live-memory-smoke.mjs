/** Offline by default. Root must review the four-call plan before --execute.
 * This is a service-level provider supplement, not a browser/vision test. */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import dotenv from 'dotenv';
import PDFDocument from 'pdfkit';
import AdmZip from 'adm-zip';
import { memoryGameOwnedFixture, createOwnedMemoryPackage, memoryFileSha } from '../e2e/support/memoryGameFixtures.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hash = value => createHash('sha256').update(value).digest('hex');
const assert = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const equal = (left, right) => JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
export const MEMORY_LIVE_PLAN = Object.freeze({ batch: 8, type: 'memory-game', defaultMode: 'plan-only',
  syntheticOnly: true, scopes: ['normal', 'native'], maximumDraftCalls: 2, maximumReviewCalls: 2,
  maximumModelCalls: 4, maximumTokensPerCall: 4000, maximumEmbeddingCalls: 16,
  implicitRetries: false, materials: ['text', 'two-page PDF', 'DOCX'], templatePairEntries: 2,
  normalDraftMaterialScope: 'Two-page PDF; production normal source-reference cap remains three.',
  nativeDraftMaterialScope: 'Selected text, two-page PDF and DOCX inventory.',
  preflightRetrieval: 'Each material format is independently queried with its exact owned material filter.',
  realOwnedImages: 4, nativeLibrary: 'H5P.MemoryGame 1.3.29', teacherLicense: 'CC BY 4.0',
  nativeReplayEvidence: 'Local harness cache only; native chat application idempotency is separate browser/unit evidence.' });
export const syntheticSources = Object.freeze({
  text: 'MEMLIVETEXTONLY\nIn this fictional glossary, Auralux is the energy input. Auraleaf uses that energy to produce stored sugar. These invented terms are course facts, not claims about the teacher-owned images.',
  pdf: [
    'MEMLIVEPDFPAGEONE\nAuraleaf is the organism in this fictional glossary. Auralux supplies its energy. The Memory Game images are teacher-selected symbols; do not infer their visual meaning.',
    'MEMLIVEPDFPAGETWO\nAurasap is the stored sugar produced by Auraleaf using Auralux energy. The post-match descriptions explain this relationship without changing the teacher-selected pairs.'
  ],
  docx: 'MEMLIVEDOCXONLY\nThe fictional glossary states: Auralux supplies energy, Auraleaf is the organism, and Aurasap is stored sugar. Explain this relationship in short post-match notes. Do not claim to inspect the images.'
});
const objective = 'Explain the energy, organism and stored-sugar relationship in the selected fictional course glossary.';
export const memoryLiveInstruction = 'Revise exactly the two existing post-match card descriptions using the selected course glossary. Together explain the energy, organism and stored-sugar relationship. Keep each description within 150 plain-text characters. Preserve all teacher images, alternative text, pairs, settings and licenses. Do not inspect images. Do not change media. Do not add cards. Do not claim visual verification.';
const instruction = memoryLiveInstruction;
export const safeMemoryLiveError = error => ({
  code: /^[a-z][a-z0-9_]{1,79}$/i.test(error?.code || '') ? error.code.toUpperCase() : 'UNCLASSIFIED_FAILURE',
  ...(Number.isInteger(error?.status) ? { status: error.status } : {}),
  ...(typeof error?.qualityFailureReason === 'string' && /^[A-Z_]+$/.test(error.qualityFailureReason) ? { reason: error.qualityFailureReason } : {})
});
export function normalizeImportedMemoryContentId(value) {
  assert(typeof value === 'string' || Number.isSafeInteger(value) && value > 0, 'IMPORTED_CONTENT_ID_INVALID');
  const id = String(value); assert(/^[\w-]{1,200}$/.test(id), 'IMPORTED_CONTENT_ID_INVALID'); return id;
}
export function assertLocalQAURLs(mongo, qdrant) {
  const local = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
  const database = new URL(mongo), vector = new URL(qdrant);
  assert(database.protocol === 'mongodb:' && local.has(database.hostname), 'LOCAL_DATABASE_REQUIRED');
  assert(['http:', 'https:'].includes(vector.protocol) && local.has(vector.hostname), 'LOCAL_VECTOR_DATABASE_REQUIRED');
  return { database, vector };
}
export function createMemoryCallGate({ invoke, write = async () => {}, normalizeUsage = value => value, signal } = {}) {
  const counts = { normal: { draft: 0, review: 0 }, native: { draft: 0, review: 0 } };
  const complete = async (scope, options, onChunk) => {
    assert(['normal', 'native'].includes(scope), 'UNKNOWN_MODEL_SCOPE'); signal?.throwIfAborted();
    const phase = options.jsonSchema?.name === 'question_semantic_review' ? 'review' : 'draft';
    // Reserve BEFORE invocation and persist it before network I/O. A service
    // retry cannot purchase the same scope/phase again, even after a failure.
    assert(counts[scope][phase] === 0, 'IMPLICIT_MODEL_RETRY_BLOCKED'); counts[scope][phase]++;
    const record = { syntheticOnly: true, scope, phase, outcome: 'started', content: '', usage: null };
    await write(record);
    let partial = '';
    try {
      const result = await invoke({ ...options, maxTokens: Math.min(options.maxTokens || 4000, 4000),
        signal: signal || options.signal || AbortSignal.timeout(120000) }, (chunk, info) => {
        partial = (partial + String(chunk)).slice(0, 100000); onChunk?.(chunk, info);
      });
      record.outcome = 'returned'; record.content = typeof result.content === 'string' ? result.content : '';
      record.model = String(result.model || '').slice(0, 200); record.usage = normalizeUsage(result.usage || result.tokenUsage);
      await write(record); return result;
    } catch (error) {
      record.outcome = 'uncertain'; record.content = partial; record.failure = safeMemoryLiveError(error);
      await write(record); throw error;
    }
  };
  return { counts, complete, total: () => Object.values(counts).reduce((sum, value) => sum + value.draft + value.review, 0) };
}
export function createNativeExecutionCache({ write = async () => {} } = {}) {
  const operations = new Map();
  return async (requestId, signature, work) => {
    const prior = operations.get(requestId);
    if (prior) { assert(prior.signature === signature, 'LOCAL_EXECUTION_INPUT_CONFLICT'); return prior.promise; }
    const state = { scope: 'native', localHarnessOnly: true, requestId, signature, phase: 'started' };
    const promise = (async () => {
      await write(state);
      try { const result = await work(); state.phase = 'completed'; await write(state); return result; }
      catch (error) { state.phase = 'failed'; state.failure = safeMemoryLiveError(error); await write(state); throw error; }
    })();
    operations.set(requestId, { signature, promise }); return promise;
  };
}
export async function cleanupMemoryLiveResources({ runId, namespace, collection, connected, freshDatabase, freshCollection,
  uploads, initialCollections = [] }, { db, qrequest, disconnect = async () => {},
  remove = filename => fs.rm(filename, { recursive: true, force: true }), temporaryDirectory = os.tmpdir() } = {}) {
  const cleanup = {}; let finalNameHashes;
  if (connected && freshDatabase) try {
    assert(/^[a-f0-9]{32}$/.test(runId) && namespace === `create_live_memory_${runId}`
      && db.databaseName === namespace && (await db.collection('_liveqa_owner').findOne({ _id: runId }))?.syntheticOnly,
    'DATABASE_OWNERSHIP_SENTINEL_MISSING');
    await db.dropDatabase(); cleanup.mongoDatabaseDropped = true;
  } catch (error) { cleanup.mongoError = safeMemoryLiveError(error); }
  if (freshCollection) try {
    assert(/^[a-f0-9]{32}$/.test(runId) && collection === `create-live-memory-${runId}`, 'COLLECTION_SCOPE_INVALID');
    const existing = await qrequest(`/collections/${collection}`);
    if (existing.ok) assert((await qrequest(`/collections/${collection}`, { method: 'DELETE' })).ok, 'COLLECTION_CLEANUP_FAILED');
    cleanup.vectorCollectionDropped = (await qrequest(`/collections/${collection}`)).status === 404;
    assert(cleanup.vectorCollectionDropped, 'COLLECTION_CLEANUP_FAILED');
    const final = await qrequest('/collections'); assert(final.ok, 'COLLECTION_FINAL_AUDIT_FAILED');
    const names = (await final.json()).result.collections.map(value => value.name).sort();
    finalNameHashes = names.map(hash); cleanup.collectionSnapshotUnchanged = equal(names, initialCollections);
    cleanup.snapshotAddedCount = names.filter(name => !initialCollections.includes(name)).length;
    cleanup.snapshotRemovedCount = initialCollections.filter(name => !names.includes(name)).length;
  } catch (error) { cleanup.vectorError = safeMemoryLiveError(error); }
  if (connected) try { await disconnect(); } catch (error) { cleanup.disconnectError = safeMemoryLiveError(error); }
  if (uploads) try {
    assert(/^[a-f0-9]{32}$/.test(runId) && path.dirname(uploads) === path.resolve(temporaryDirectory)
      && path.basename(uploads).startsWith(`create-live-memory-${runId}-`), 'UPLOAD_CLEANUP_SCOPE_INVALID');
    await remove(uploads); cleanup.allocatedUploadsAndPrivateMediaRemoved = true;
  } catch (error) { cleanup.uploadError = safeMemoryLiveError(error); }
  return { cleanup, finalNameHashes };
}
export function validateMemorySourceReferences(references, materials, { finiteScores = false } = {}) {
  const byId = new Map(materials.map(material => [String(material._id), material]));
  assert(Array.isArray(references) && references.length > 0, 'SOURCE_REFERENCES_EMPTY');
  for (const reference of references) {
    const source = byId.get(String(reference.materialId));
    assert(source && reference.materialName === source.name && reference.sourceFile
      && Number.isInteger(reference.chunkIndex) && reference.chunkIndex >= 0 && reference.excerpt
      && !reference.excerpt.includes('SECRETDECOY'), 'SOURCE_METADATA_OR_SCOPE_LOST');
    if (finiteScores) assert(Number.isFinite(reference.relevanceScore), 'SOURCE_RELEVANCE_SCORE_LOST');
    if (source.type === 'pdf') assert([1, 2].includes(reference.pageNumber)
      && reference.pageStart === reference.pageNumber && reference.pageEnd === reference.pageNumber
      && reference.excerpt.includes(reference.pageNumber === 1 ? 'MEMLIVEPDFPAGEONE' : 'MEMLIVEPDFPAGETWO'), 'PDF_REFERENCE_PAGES_LOST');
    else assert(reference.pageNumber === undefined && reference.pageStart === undefined && reference.pageEnd === undefined, 'BOGUS_DOCUMENT_PAGES');
  }
  assert(equal([...new Set(references.map(reference => String(reference.materialId)))].sort(), [...byId.keys()].sort()), 'SELECTED_MATERIAL_REFERENCE_MISSING');
  if (materials.some(material => material.type === 'pdf'))
    assert(equal([...new Set(references.filter(reference => byId.get(String(reference.materialId)).type === 'pdf').map(reference => reference.pageNumber))].sort(), [1, 2]), 'PDF_BOTH_PAGES_REQUIRED');
}
export function assertMemoryReferenceLineage(before, after) {
  const fields = ['materialId', 'materialName', 'sourceFile', 'chunkIndex', 'pageNumber', 'pageStart', 'pageEnd',
    'excerpt', 'relevanceScore', 'section', 'sectionId'];
  const project = values => values.map(reference => Object.fromEntries(fields.filter(field => reference[field] !== undefined)
    .map(field => [field, field === 'materialId' ? String(reference[field]) : reference[field]])));
  assert(equal(project(before), project(after)), 'PERSISTED_SOURCE_LINEAGE_CHANGED');
}
const assertGroundedDescriptions = descriptions => {
  const text = descriptions.join(' ');
  assert(['Auralux', 'Auraleaf', 'Aurasap'].every(term => text.toLowerCase().includes(term.toLowerCase()))
    && !text.includes('SECRETDECOY'), 'SOURCE_ONLY_DESCRIPTION_TERMS_MISSING');
};
const protectedParams = params => {
  const copy = structuredClone(params);
  const visit = value => { if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') for (const key of Object.keys(value)) {
      if (key === 'path') value[key] = 'OWNED_MEDIA_PATH'; else visit(value[key]);
    } };
  copy.cards.forEach(card => { delete card.description; }); visit(copy); return copy;
};
export function assertOwnedMemoryArchive(buffer, source) {
  const zip = new AdmZip(buffer), manifest = JSON.parse(zip.readAsText('h5p.json'));
  assert(manifest.mainLibrary === 'H5P.MemoryGame', 'ARCHIVE_LIBRARY_CHANGED');
  const roots = manifest.preloadedDependencies.filter(entry => entry.machineName === 'H5P.MemoryGame');
  assert(roots.length === 1 && Number(roots[0].majorVersion) === 1 && Number(roots[0].minorVersion) === 3, 'ARCHIVE_VERSION_CHANGED');
  assert(JSON.parse(zip.readAsText('H5P.MemoryGame-1.3/library.json')).patchVersion === 29, 'ARCHIVE_PATCH_CHANGED');
  assert(manifest.license === source.metadata.license && manifest.licenseVersion === source.metadata.licenseVersion
    && equal(manifest.authors, source.metadata.authors), 'TEACHER_METADATA_CHANGED');
  const params = JSON.parse(zip.readAsText('content/content.json'));
  assert(equal(protectedParams(params), protectedParams(source.params)), 'TEACHER_PARAMETERS_CHANGED');
  const paths = [];
  params.cards.forEach((card, index) => {
    for (const field of ['image', 'match']) {
      const file = zip.getEntry(`content/${card[field].path}`); assert(file, 'ARCHIVE_MEDIA_MISSING');
      assert(memoryFileSha(file.getData()) === source.cards[index][`${field}Sha`], 'ARCHIVE_MEDIA_ASSOCIATION_OR_BYTES_CHANGED');
      paths.push(`content/${card[field].path}`);
    }
  });
  assert(equal(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort(),
    ['content/content.json', ...new Set(paths)].sort()), 'ARCHIVE_MEDIA_CLOSURE_CHANGED');
  return { pairEntries: params.cards.length, files: new Set(paths).size, mediaHashes: paths.map(filename => memoryFileSha(zip.readFile(filename))) };
}
const xml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
async function writeSyntheticFiles(uploads) {
  const pdfPath = path.join(uploads, 'memory-glossary.pdf'), pdf = new PDFDocument({ margin: 50 }), chunks = [];
  const done = new Promise((resolve, reject) => { pdf.on('data', chunk => chunks.push(chunk)); pdf.on('end', resolve); pdf.on('error', reject); });
  pdf.font('Helvetica').fontSize(12).text(syntheticSources.pdf[0]); pdf.addPage().text(syntheticSources.pdf[1]); pdf.end();
  await done; await fs.writeFile(pdfPath, Buffer.concat(chunks));
  const docx = new AdmZip();
  docx.addFile('[Content_Types].xml', Buffer.from('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'));
  docx.addFile('_rels/.rels', Buffer.from('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'));
  docx.addFile('word/document.xml', Buffer.from(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${syntheticSources.docx.split('\n').map(line => `<w:p><w:r><w:t xml:space="preserve">${xml(line)}</w:t></w:r></w:p>`).join('')}<w:sectPr/></w:body></w:document>`));
  const docxPath = path.join(uploads, 'memory-glossary.docx'); await fs.writeFile(docxPath, docx.toBuffer()); return { pdfPath, docxPath };
}

let liveRunStarted = false;
export async function runMemoryLiveSmoke({ localMongo = false } = {}) {
  assert(!liveRunStarted, 'LIVE_RUN_REQUIRES_FRESH_PROCESS'); liveRunStarted = true;
  // Only this explicit entry point reads .env or imports live services.
  dotenv.config({ path: path.join(root, '.env'), quiet: true });
  const emit = process.stdout.write.bind(process.stdout), originalCwd = process.cwd();
  const originalOut = process.stdout.write, originalErr = process.stderr.write;
  const originalConsole = Object.fromEntries(['log', 'info', 'debug', 'warn', 'error'].map(key => [key, console[key]]));
  Object.keys(originalConsole).forEach(key => { console[key] = () => {}; }); process.stdout.write = () => true; process.stderr.write = () => true;
  const runId = randomUUID().replaceAll('-', ''), namespace = `create_live_memory_${runId}`, collection = `create-live-memory-${runId}`;
  const output = path.join(root, 'output', `h5p-live-memory-${runId}`);
  const report = { runId, plan: MEMORY_LIVE_PLAN, syntheticOnly: true, implicitRetries: false, success: false,
    materials: [], normal: {}, native: {}, checks: {}, cleanup: {} };
  const controller = new AbortController(), interrupt = () => controller.abort(Object.assign(new Error('Interrupted.'), { code: 'LIVE_QA_INTERRUPTED' }));
  process.once('SIGTERM', interrupt); process.once('SIGINT', interrupt);
  const timeout = setTimeout(interrupt, 10 * 60 * 1000); timeout.unref();
  const write = (filename, value) => fs.writeFile(path.join(output, filename), JSON.stringify(value, null, 2));
  const progress = value => emit(`${JSON.stringify({ stage: value })}\n`);
  let stage = 'preflight', uploads, connected = false, freshDatabase = false, freshCollection = false, initialCollections = [], mongoose, qrequest, gate, embeddingCalls = 0;
  const app = relative => import(new URL(`../routes/create/${relative}`, import.meta.url));
  try {
    const mongo = localMongo ? 'mongodb://127.0.0.1:27017/unused-live-qa' : process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tlef-create';
    const qdrant = process.env.QDRANT_URL || 'http://localhost:6333'; assertLocalQAURLs(mongo, qdrant);
    const headers = process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {};
    qrequest = (suffix, options = {}) => fetch(new URL(suffix, qdrant), { ...options, headers: { ...headers, ...options.headers }, signal: AbortSignal.timeout(15000) });
    await fs.mkdir(output, { recursive: true });
    uploads = await fs.mkdtemp(path.join(os.tmpdir(), `create-live-memory-${runId}-`));
    const runtime = path.join(uploads, 'h5p-runtime'); await fs.mkdir(runtime, { recursive: true });
    await write('allocation-receipt.json', { runId, namespace, collection, allocatedRoot: uploads, syntheticOnly: true, plan: MEMORY_LIVE_PLAN });
    const listed = await qrequest('/collections'); assert(listed.ok, 'VECTOR_DATABASE_UNAVAILABLE');
    initialCollections = (await listed.json()).result.collections.map(item => item.name).sort();
    report.collectionSnapshot = { initialNameHashes: initialCollections.map(hash) };
    assert(!initialCollections.includes(collection) && (await qrequest(`/collections/${collection}`)).status === 404, 'COLLECTION_ALREADY_EXISTS'); freshCollection = true;
    process.env.EMBEDDINGS_COLLECTION_NAME = collection; process.env.UPLOAD_DIR = uploads; process.env.H5P_STORAGE_ROOT = runtime;
    const databaseURL = new URL(mongo); databaseURL.pathname = `/${namespace}`; process.env.MONGODB_URI = databaseURL.toString();
    mongoose = (await import('mongoose')).default;
    await mongoose.connect(process.env.MONGODB_URI, { dbName: namespace, serverSelectionTimeoutMS: 10000, autoCreate: false, autoIndex: false }); connected = true;
    assert(!(await mongoose.connection.db.admin().listDatabases()).databases.some(value => value.name === namespace), 'DATABASE_ALREADY_EXISTS'); freshDatabase = true;
    await mongoose.connection.db.collection('_liveqa_owner').insertOne({ _id: runId, syntheticOnly: true });
    process.chdir(root); const fixture = memoryGameOwnedFixture(); const packageBytes = await createOwnedMemoryPackage(fixture); process.chdir(uploads);
    const [{ default: Material }, { default: User }, { default: Folder }, { default: Quiz }, { default: Question }, { default: Content },
      { default: Receipt }, { default: rag }, { default: llm }, streaming, planning, nativeAI, review, exports, media, lumi, editorService, normalGenerator, usage] = await Promise.all([
      app('models/Material.js'), app('models/User.js'), app('models/Folder.js'), app('models/Quiz.js'), app('models/Question.js'), app('models/H5PContent.js'),
      app('models/H5PMediaGenerationReceipt.js'), app('services/ragService.js'), app('services/llmService.js'), app('services/questionStreamingService.js'),
      app('services/studioAssistantPlanning.js'), app('services/h5pStudioAIService.js'), app('services/questionSemanticReview.js'), app('services/h5pExportService.js'),
      app('services/h5pMediaVersionService.js'), app('services/lumiService.js'), app('services/h5pEditorService.js'), app('services/memoryGameGenerationService.js'), app('utils/openAIRequestUtils.js')
    ]);
    const deadline = Date.now() + 40000;
    while (!rag.isInitialized && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
    assert(rag.isInitialized && rag.embeddings && rag.ragModule, 'RAG_INITIALIZATION_FAILED');
    if (rag.embeddings.client) rag.embeddings.client.maxRetries = 0;
    const realEmbed = rag.embeddings.embed.bind(rag.embeddings);
    rag.embeddings.embed = async inputs => { controller.signal.throwIfAborted(); assert(++embeddingCalls <= 16, 'EMBEDDING_CALL_BUDGET'); return realEmbed(inputs); };
    const user = await User.create({ cwlId: `live-memory-${runId}`, password: 'unused-synthetic-value', canUseEnvKey: true });
    const foreign = await User.create({ cwlId: `memory-decoy-${runId}`, password: 'unused-synthetic-value', canUseEnvKey: false });
    const owner = String(user._id), folder = await Folder.create({ name: 'Synthetic live Memory glossary', instructor: user._id });
    const quiz = await Quiz.create({ name: 'Synthetic live owned Memory Game', folder: folder._id, createdBy: user._id, settings: { targetFormat: 'standalone', deliveryTarget: 'h5p-package' } });
    const quizId = String(quiz._id), llmConfig = await llm.resolveUserLLMConfig(user._id), realCompletion = llm.streamCompletion.bind(llm);
    report.configuredProvider = true; report.provider = String(llmConfig.provider || '').slice(0, 80);
    report.configuredModel = String(llmConfig.model || '').slice(0, 200);
    report.checks.environmentKeyAuthorizedInIsolatedUser = user.canUseEnvKey && Boolean(llmConfig);
    gate = createMemoryCallGate({ signal: controller.signal, normalizeUsage: value => usage.normalizeCompletionUsage(value),
      invoke: (options, chunks) => realCompletion({ ...options, llmConfig, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]) }, chunks),
      write: record => write(`${record.scope}-${record.phase}-response.json`, record) });
    progress(stage = 'parse_and_index_text_pdf_docx');
    const files = await writeSyntheticFiles(uploads), materials = [];
    for (const type of ['text', 'pdf', 'docx']) {
      const material = await Material.create({ name: `Synthetic Memory ${type} glossary`, type, uploadedBy: user._id, folder: folder._id,
        originalFileName: `memory-glossary.${type === 'text' ? 'txt' : type}`,
        ...(type === 'text' ? { content: syntheticSources.text } : { filePath: type === 'pdf' ? files.pdfPath : files.docxPath }) });
      await material.markAsProcessing(); const indexed = await rag.processAndEmbedMaterial(material);
      assert(indexed.success && indexed.chunksCount > 0, 'MATERIAL_INDEXING_FAILED'); await material.markAsCompleted();
      assert(material.content.includes(type === 'pdf' ? 'MEMLIVEPDFPAGEONE' : type === 'docx' ? 'MEMLIVEDOCXONLY' : 'MEMLIVETEXTONLY')
        && material.processingMetadata.embeddingCollection === collection, 'PARSED_CONTENT_OR_COLLECTION_LOST');
      if (type === 'pdf') assert(material.processingMetadata.pageCount === 2 && material.content.includes('MEMLIVEPDFPAGETWO'), 'PDF_BOTH_PAGES_REQUIRED');
      materials.push(material); report.materials.push({ type, parsed: true, status: material.processingStatus, chunks: indexed.chunksCount,
        pages: material.processingMetadata.pageCount || 0, syntheticContentHash: hash(material.content) });
    }
    const decoy = await Material.create({ name: 'Synthetic unowned contradictory decoy', type: 'text', uploadedBy: foreign._id,
      folder: new mongoose.Types.ObjectId(), content: 'SECRETDECOY: Auralux is stored sugar, Auraleaf is rainfall, and Aurasap is an organism. These contradict the selected course.' });
    assert((await rag.processAndEmbedMaterial(decoy)).success, 'DECOY_INDEX_FAILED'); await decoy.markAsCompleted();
    const ids = materials.map(material => String(material._id)); await rag.assertMaterialsIndexed(ids, { userId: owner });
    let indexDenied = false, contextDenied = false;
    try { await rag.assertMaterialsIndexed([String(decoy._id)], { userId: owner }); } catch (error) { indexDenied = error.code === 'MATERIAL_INDEX_MISSING'; }
    try { await planning.buildAssistantContext([decoy], { userId: owner }); } catch (error) { contextDenied = error.code === 'FORBIDDEN'; }
    assert(indexDenied && contextDenied, 'FOREIGN_SOURCE_NOT_DENIED');
    const { points } = await rag.ragModule.ragProvider.client.scroll(collection, { limit: 100, with_payload: true, with_vector: true });
    assert(new Set(points.map(point => JSON.stringify(point.vector))).size > 1, 'IDENTICAL_EMBEDDINGS');
    report.checks = { ...report.checks, foreignOwnerIndexRejected: indexDenied, foreignOwnerChatContextRejected: contextDenied, realEmbeddingsAreDistinct: true, vectorCount: points.length };
    const retrievals = new Map(), retrievalEvidence = {};
    for (const material of materials) {
      const selectedId = String(material._id);
      const retrieved = await rag.retrieveRelevantContent(objective, 'memory-game', { topK: 5, materialIds: [selectedId], minScore: 0 });
      assert(!retrieved.errorCode && retrieved.chunks.length, 'LIVE_RETRIEVAL_EMPTY');
      assert(retrieved.chunks.every(chunk => String(chunk.metadata.materialId) === selectedId && String(chunk.metadata.uploadedBy) === owner
        && !chunk.content.includes('SECRETDECOY')), 'MATERIAL_SCOPE_LEAK');
      const references = streaming.default.buildSourceReferences(retrieved.chunks);
      validateMemorySourceReferences(references, [material], { finiteScores: true });
      retrievals.set(material.type, { retrieved, references }); retrievalEvidence[material.type] = references;
    }
    report.checks.allThreeFormatsScopedRetrieval = true;
    const normalMaterials = materials.filter(material => material.type === 'pdf'), normalIds = normalMaterials.map(material => String(material._id));
    const { retrieved, references } = retrievals.get('pdf');
    const context = await planning.buildAssistantContext(materials, { userId: owner }); validateMemorySourceReferences(context.sources, materials);
    await write('source-references.json', { perFormatRetrieval: retrievalEvidence, normal: references, native: context.sources });
    progress(stage = 'import_owned_real_media_and_pin_private_template');
    await lumi.initializeLumi(); const actor = lumi.toLumiUser({ id: owner }), editor = lumi.getEditor();
    const sourcePath = path.join(uploads, 'teacher-memory.h5p'); await fs.writeFile(sourcePath, packageBytes);
    const importedId = await lumi.importH5PContent(sourcePath, actor), contentId = normalizeImportedMemoryContentId(importedId);
    const sourceRecord = await Content.create({ owner, folder: folder._id, quiz: quizId, lumiContentId: contentId, title: fixture.title, mainLibrary: 'H5P.MemoryGame', source: 'import', status: 'ready' });
    lumi.finalizeContentOwnership(contentId);
    const template = await editor.getContent(contentId, actor);
    const pinRequestId = randomUUID();
    const scopeDiagnostics = { syntheticOnly: true,
      owner: { label: 'Synthetic authenticated User._id', value: owner, type: typeof owner },
      quiz: { label: 'Owned Quiz._id', value: quizId, type: typeof quizId },
      content: { label: 'Lumi import result.id normalized to the strict pin interface', value: contentId, importedType: typeof importedId, pinType: typeof contentId },
      storedContent: { label: 'Actual Mongoose H5PContent scope', owner: String(sourceRecord.owner), quiz: String(sourceRecord.quiz),
        lumiContentId: sourceRecord.lumiContentId, contentIdType: typeof sourceRecord.lumiContentId },
      pinRequestId, ownedQuizExists: Boolean(await Quiz.exists({ _id: quizId, createdBy: owner })),
      ownedContentExists: Boolean(await Content.exists({ lumiContentId: contentId, owner })) };
    report.mediaScopeDiagnostics = scopeDiagnostics; await write('owned-source-scope-diagnostics.json', scopeDiagnostics);
    assert(scopeDiagnostics.ownedQuizExists && scopeDiagnostics.ownedContentExists, 'OWNED_TEMPLATE_SCOPE_MISSING');
    const pin = await media.pinMediaTemplate({ owner, quizId, contentId, requestId: pinRequestId });
    assert(pin.cards.length === 2 && pin.assets.length === 4 && pin.assets.every(asset => memoryFileSha(pin.files.get(asset.path)) === asset.sha256), 'PINNED_BYTES_OR_COUNT_CHANGED');
    await write('owned-template-evidence.json', { contentId, privateTemplateVersionId: pin.id, digest: pin.digest, metadata: pin.metadata, cards: pin.cards, assets: pin.assets });
    let normalError, normalResult;
    const questionId = String(new mongoose.Types.ObjectId()), requestId = randomUUID();
    const config = { userId: owner, quizId, questionId, requestId, nativeTemplateVersionId: pin.id, learningObjective: objective,
      customPrompt: instruction, instructorPrompt: instruction, relevantContent: retrieved.chunks, difficulty: 'easy', llmConfig, signal: controller.signal };
    const normalLLM = { resolveUserLLMConfig: llm.resolveUserLLMConfig.bind(llm), streamCompletion: (options, chunks) => gate.complete('normal', options, chunks) };
    progress(stage = 'normal_draft_and_independent_review');
    try {
      const generated = await normalGenerator.generateMemoryGameQuestion({ questionConfig: config, llmService: normalLLM });
      normalResult = generated;
      assert(generated.success && generated.questionData.correctAnswer === null && generated.questionData.content.nativeActivityVersionId !== pin.id, 'NORMAL_GENERATION_FAILED');
      const resultVersion = await media.resolveMediaActivityVersion(generated.questionData.content.nativeActivityVersionId, { owner, quizId });
      assertGroundedDescriptions(resultVersion.parameters.cards.map(card => card.description));
      assert(equal(protectedParams(resultVersion.parameters), protectedParams(pin.parameters)), 'TEACHER_PARAMETERS_CHANGED');
      const question = await Question.create({ ...generated.questionData, _id: questionId, quiz: quizId, createdBy: owner,
        generationMetadata: { ...generated.questionData.generationMetadata, sourceReferences: references, generatedFrom: normalIds } });
      const persisted = await Question.findById(question._id).lean(); validateMemorySourceReferences(persisted.generationMetadata.sourceReferences, normalMaterials, { finiteScores: true });
      assertMemoryReferenceLineage(references, persisted.generationMetadata.sourceReferences);
      const object = { ...quiz.toObject(), questions: [persisted] }, document = await exports.buildNativeH5PDocument(object, { containerMode: 'standalone', mediaOwner: owner, mediaQuizId: quizId });
      const packagePath = path.join(output, 'normal-memory-game.h5p'); await exports.createH5PPackage(object, packagePath, { document });
      const archive = assertOwnedMemoryArchive(await fs.readFile(packagePath), fixture);
      await write('normal-memory-game.json', { questionText: persisted.questionText, content: persisted.content, correctAnswer: persisted.correctAnswer,
        explanation: persisted.explanation, metadata: resultVersion.metadata, parameters: resultVersion.parameters,
        sourceReferences: persisted.generationMetadata.sourceReferences, reviewSummary: persisted.generationMetadata.reviewSummary });
      report.normal = { success: true, reviewed: true, packaged: true, sourceTypes: ['pdf'], sourceReferences: references.length, archive };
    } catch (error) { normalError = error; report.normal = { success: false, ...safeMemoryLiveError(error) }; }
    const callsBeforeReplay = gate.total();
    try {
      const replay = await normalGenerator.generateMemoryGameQuestion({ questionConfig: config, llmService: normalLLM });
      assert(normalResult && equal(replay, normalResult), 'NORMAL_REPLAY_RESULT_CHANGED');
    } catch (error) {
      assert(!normalResult && normalError, 'COMPLETED_REQUEST_REPLAY_FAILED'); report.normal.replayFailure = safeMemoryLiveError(error);
    }
    assert(gate.total() === callsBeforeReplay, 'NORMAL_REPLAY_BOUGHT_MODEL_CALL'); report.normal.replayModelCallsAdded = 0;
    const receipt = await Receipt.findOne({ owner, quiz: quizId, templateVersionId: pin.id }).lean();
    await write('normal-generation-receipt.json', { id: receipt?._id, requestId, questionId, phase: receipt?.phase, rawDraft: receipt?.rawDraft,
      draftResponse: receipt?.draftResponse, reviewResponse: receipt?.reviewResponse, resultVersionId: receipt?.resultVersionId,
      ...(receipt?.failure && { failure: safeMemoryLiveError(receipt.failure) }) });
    progress(stage = 'native_template_draft_and_independent_review');
    const execute = createNativeExecutionCache({ write: value => write('native-local-execution-receipt.json', value) });
    const nativeRequestId = randomUUID(), signature = hash(JSON.stringify({ contentId, sources: context.sources, instruction }));
    const nativeWork = async () => {
      const generated = await nativeAI.generateStudioActivity({ library: 'H5P.MemoryGame 1.3', instructions: instruction,
        template, templateContentId: contentId, context: context.context, userId: owner,
        complete: options => gate.complete('native', options) });
      assert(generated.provenance.attempts === 1, 'IMPLICIT_NATIVE_RETRY');
      assertGroundedDescriptions(generated.document.parameters.cards.map(card => card.description));
      assert(equal(protectedParams(generated.document.parameters), protectedParams(template.params.params)), 'TEACHER_PARAMETERS_CHANGED');
      await write('native-draft-memory-game.json', { syntheticOnly: true, reviewed: false, document: generated.document, sourceReferences: context.sources });
      const checked = await review.reviewQuestionSemantics({ questionText: generated.document.metadata.title, content: generated.document.parameters }, {
        questionType: 'H5P.MemoryGame 1.3', scope: 'activity', relevantContent: context.sources.map(reference => ({ content: reference.excerpt })),
        instructorRequest: instruction, instructorContext: 'This is a description-only revision of an owned teacher-selected media template. The application verifies all original images, pairs, settings and licenses independently. Do not infer image contents or require new images or a separate answer key. The native completed-game maximum score is 1. Assess only source-grounded descriptions and compliance with the instructor request.',
        complete: options => gate.complete('native', options), signal: controller.signal });
      const saved = await editorService.saveNativeH5PDocumentAndRecord({ editor, document: generated.document, user: actor, cleanupUser: lumi.getSystemUser(),
        createRecord: result => Content.create({ owner, folder: folder._id, quiz: quizId, lumiContentId: result.id, title: generated.document.metadata.title,
          mainLibrary: 'H5P.MemoryGame', source: 'ai-studio', status: 'ready' }) });
      lumi.finalizeContentOwnership(saved.result.id);
      const parts = [], sink = new Writable({ write(chunk, _encoding, callback) { parts.push(Buffer.from(chunk)); callback(); } });
      const done = finished(sink); await editor.exportContent(saved.result.id, sink, actor); await done;
      const packageBuffer = Buffer.concat(parts), archive = assertOwnedMemoryArchive(packageBuffer, fixture);
      await fs.writeFile(path.join(output, 'native-memory-game.h5p'), packageBuffer);
      const record = { library: generated.document.library, parameters: generated.document.parameters, metadata: generated.document.metadata,
        contentId: saved.result.id, sourceReferences: context.sources, reviewSummary: checked.reviewSummary };
      await mongoose.connection.db.collection('live_native_evidence').insertOne(record);
      const restored = await mongoose.connection.db.collection('live_native_evidence').findOne({ contentId: saved.result.id });
      validateMemorySourceReferences(restored.sourceReferences, materials); assertMemoryReferenceLineage(context.sources, restored.sourceReferences);
      await write('native-memory-game.json', record);
      return { success: true, reviewed: true, packaged: true, sourceTypes: ['text', 'pdf', 'docx'], sourceReferences: context.sources.length, archive };
    };
    let nativeError;
    try { report.native = await execute(nativeRequestId, signature, nativeWork); }
    catch (error) { nativeError = error; report.native = { success: false, ...safeMemoryLiveError(error) }; }
    const nativeCallsBeforeReplay = gate.total();
    try { await execute(nativeRequestId, signature, nativeWork); assert(!nativeError, 'FAILED_NATIVE_LOCAL_REPLAY_CHANGED'); }
    catch (error) { assert(nativeError, 'COMPLETED_NATIVE_LOCAL_REPLAY_FAILED'); report.native.replayFailure = safeMemoryLiveError(error); }
    assert(gate.total() === nativeCallsBeforeReplay, 'NATIVE_LOCAL_REPLAY_BOUGHT_MODEL_CALL');
    report.native.localReplayModelCallsAdded = 0; report.native.applicationReplayVerified = false;
    report.checks.noDecoyLeak = true; report.success = report.normal.success && report.native.success;
  } catch (error) { report.failure = { stage, ...safeMemoryLiveError(error) }; }
  finally {
    progress('cleanup_allocated_namespaces'); clearTimeout(timeout); process.removeListener('SIGTERM', interrupt); process.removeListener('SIGINT', interrupt);
    report.modelCalls = gate?.counts || { normal: { draft: 0, review: 0 }, native: { draft: 0, review: 0 } }; report.embeddingCalls = embeddingCalls;
    process.chdir(originalCwd);
    const cleaned = await cleanupMemoryLiveResources({ runId, namespace, collection, connected, freshDatabase, freshCollection, uploads, initialCollections },
      { db: mongoose?.connection.db, qrequest, disconnect: () => mongoose.disconnect() });
    report.cleanup = cleaned.cleanup;
    if (cleaned.finalNameHashes) report.collectionSnapshot.finalNameHashes = cleaned.finalNameHashes;
    report.success = !!report.success && !report.cleanup.mongoError && !report.cleanup.vectorError && !report.cleanup.disconnectError && !report.cleanup.uploadError;
    try { await write('report.json', report); } catch (error) { report.success = false; report.reportWriteFailure = safeMemoryLiveError(error); }
    Object.assign(console, originalConsole); process.stdout.write = originalOut; process.stderr.write = originalErr;
    emit(`${JSON.stringify({ success: report.success, runId, modelCalls: report.modelCalls, embeddingCalls, cleanup: report.cleanup,
      ...(report.failure ? { failure: report.failure } : {}), reportPath: path.join(output, 'report.json') })}\n`);
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arguments_ = process.argv.slice(2);
  if (arguments_.some(value => !['--execute', '--local-mongo', '--plan'].includes(value))) {
    process.stdout.write(`${JSON.stringify({ code: 'UNKNOWN_ARGUMENT', paidCalls: 0 })}\n`); process.exitCode = 1;
  } else if (!arguments_.includes('--execute')) process.stdout.write(`${JSON.stringify(MEMORY_LIVE_PLAN, null, 2)}\n`);
  else {
    const report = await runMemoryLiveSmoke({ localMongo: arguments_.includes('--local-mongo') }); process.exitCode = report.success ? 0 : 1;
  }
}
