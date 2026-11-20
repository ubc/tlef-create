/** Source-only by default. Real provider execution requires an independently
 * reviewed, exact SHA-bound plan. No production server, browser or SAML login.
 * Only synthetic course data, a fresh Mongo database/Qdrant collection/private
 * storage root, actual HTTP controllers and actual persistent domain workers.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { LIMITS, assert, sha256, safeError, createDispatchGuard, projectTeacherObjectiveText,
  assertNativeNarrationProjection } from './h5p-audio-native-live-guards-second.mjs';
import { preflightAudioStorage, preserveAudioRun } from './h5p-audio-live-storage-second.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const self = 'scripts/h5p-audio-native-live-material-acceptance-second.mjs';
const helper = 'scripts/h5p-audio-native-live-guards-second.mjs';
const outputBase = path.join(root, 'output/h5p-audio-native-live-acceptance');
const app = name => import(new URL('../routes/create/' + name, import.meta.url));
const args = process.argv.slice(2);
const value = key => args.find(item => item.startsWith(key + '='))?.slice(key.length + 1);
assert(args.every(arg => ['--execute', '--plan-only', '--local-mongo'].includes(arg)
  || /^--(?:plan|plan-sha256)=.+$/u.test(arg)), 'UNKNOWN_ARGUMENT');
assert(!(args.includes('--execute') && args.includes('--plan-only')), 'CONFLICTING_MODE');

const sourceRoots = ['routes/create', self, helper, 'scripts/h5p-audio-native-live-guards-second.test.mjs', 'scripts/h5p-audio-live-guards-second.mjs',
  'output/h5p-audio-live-acceptance/61a39c39d9c24c60ae1ecd033e424009/learning-objective.json',
  'output/h5p-audio-live-acceptance/61a39c39d9c24c60ae1ecd033e424009/report.json',
  'scripts/h5p-audio-live-storage-second.mjs', 'scripts/h5p-audio-live-storage-second.test.mjs', 'package.json', 'package-lock.json',
  'node_modules/openai'];
async function snapshot() {
  const records = [];
  async function walk(relative) {
    const absolute = path.join(root, relative), stat = await fs.lstat(absolute);
    assert(!stat.isSymbolicLink(), 'SOURCE_SYMLINK');
    if (stat.isDirectory()) {
      for (const name of (await fs.readdir(absolute)).sort()) {
        if (['uploads', '__tests__', 'node_modules', 'coverage', '.git', 'local_cache'].includes(name)) continue;
        await walk(relative + '/' + name);
      }
    } else if (stat.isFile()) records.push({ path: relative, bytes: stat.size, sha256: sha256(await fs.readFile(absolute)) });
  }
  for (const source of sourceRoots) await walk(source);
  return records.sort((a, b) => a.path.localeCompare(b.path));
}
const proofScope = { materialImport: 'real authenticated-controller HTTP text/PDF/DOCX import in fresh owned loopback harness',
  authentication: 'synthetic owned user supplied to Passport middleware; no SAML/login proof',
  lo: 'exact previously generated SECOND objective text imported through actual teacher POST /objectives; no new LO completion or old IDs/references copied',
  sourceReferences: 'native current selected-material RAG references must all bind fresh owner/material IDs and source locations; teacher import API itself does not accept course-evidence references',
  normal: 'not generated in this run; independently qualified SECOND normal stage remains in its original failed-overall report',
  native: 'actual authoring HTTP commands + persistent native worker, explicit approve, save candidate, accept, reload and download',
  narrationProjection: 'actual candidate/accepted/reloaded HTTP version summary must exactly match the independently reviewed owned narration; safe text fields only, reads/export cause zero paid dispatches',
  browser: 'not executed; no playback/UI/SAML/intelligibility/audio-script alignment claim',
  partialRecovery: 'not executed; no normal job or retry branch' };
if (!args.includes('--execute')) {
  const plan = { version: 'audio-native-live-material-acceptance-v2', sourceOnly: true, limits: LIMITS, proofScope,
    providerScope: { humanAuthorizationPending: true, origin: 'https://api.openai.com',
      llm: { pathname: '/v1/responses', model: 'gpt-6-luna' },
      embedding: { pathname: '/v1/embeddings', model: 'text-embedding-3-small' },
      speech: { pathname: '/v1/audio/speech', model: 'gpt-4o-mini-tts', voice: 'coral', responseFormat: 'wav' },
      policy: 'Only these exact official destinations and models; no Chat Completions/proxy fallback. Any configuration/model change is rejected before provider dispatch.' },
    phaseCaps: { lo: '0; previously generated exact objective text is a declared teacher import',
      normal: '0; existing SECOND normal audio is not regenerated',
      native: 'at most8 model dispatches including agent planning, one Audio draft and one independent review; one TTS only' },
    resourcePolicy: 'fresh UUID database and Qdrant collection, private mkdtemp storage/upload/cache root, own sentinel; never touch production app ports',
    stopPolicy: 'first failed stage stops; no retry/new paid intent; unknown outcomes remain in private receipt report; drain/abort owned workers before deleting owned resources',
    sources: await snapshot() };
  await fs.mkdir(outputBase, { recursive: true, mode: 0o700 });
  const target = value('--plan') ? path.resolve(value('--plan')) : path.join(outputBase, 'plan-native-second.json');
  await fs.writeFile(target, JSON.stringify(plan, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  process.stdout.write(JSON.stringify({ sourceOnly: true, plan: target, sha256: sha256(await fs.readFile(target)), sources: plan.sources.length, limits: LIMITS }) + '\n');
} else {
  assert(process.versions.node.split('.')[0] === '22', 'NODE_22_REQUIRED');
  assert(value('--plan') && /^[a-f0-9]{64}$/u.test(value('--plan-sha256') || ''), 'FROZEN_PLAN_REQUIRED');
  const planBytes = await fs.readFile(path.resolve(value('--plan')));
  assert(sha256(planBytes) === value('--plan-sha256'), 'PLAN_SHA_CHANGED');
  const plan = JSON.parse(planBytes);
  assert(plan.version === 'audio-native-live-material-acceptance-v2' && JSON.stringify(plan.limits) === JSON.stringify(LIMITS), 'PLAN_CONTRACT_CHANGED');
  assert(JSON.stringify(plan.sources) === JSON.stringify(await snapshot()), 'SOURCE_BINDINGS_CHANGED');
  await execute(plan);
}

async function execute(plan) {
  const emit = process.stdout.write.bind(process.stdout), savedWrite = process.stdout.write, savedErrWrite = process.stderr.write;
  const savedConsole = Object.fromEntries(['log', 'info', 'debug', 'warn', 'error'].map(key => [key, console[key]]));
  for (const key of Object.keys(savedConsole)) console[key] = () => {};
  process.stdout.write = () => true; process.stderr.write = () => true;
  const { default: dotenv } = await import('dotenv');
  dotenv.config({ path: path.join(root, '.env'), quiet: true });
  const runId = randomUUID().replaceAll('-', ''), database = `create_audio_live_${runId}`, collection = `create-audio-live-${runId}`;
  const output = path.join(outputBase, runId);
  await fs.mkdir(output, { mode: 0o700 });
  const temporaryParent = await fs.realpath(os.tmpdir());
  const temporary = await fs.realpath(await fs.mkdtemp(path.join(temporaryParent, 'create-audio-live-' + runId + '-')));
  const uploads = path.join(temporary, 'uploads'), storage = path.join(temporary, 'h5p');
  await fs.mkdir(uploads, { mode: 0o700 }); await fs.mkdir(storage, { mode: 0o700 });
  await fs.writeFile(path.join(temporary, '.owned-audio-qa'), runId, { mode: 0o600 });
  const report = { version: plan.version, runId, syntheticOnly: true, nativeOnly: true, planSHA256: value('--plan-sha256'),
    proofScope, limits: LIMITS, success: false, firstFailure: null, checkpoints: [], materials: [], cleanup: {}, calls: {} };
  let stage = 'preflight', phase = 'preflight', server, origin, mongoose, connected = false, freshDatabase = false, freshCollection = false;
  let initialDatabaseNames = [], initialCollectionNames = [], authoring, processing, Run, sessionId, user, activeRequests = 0;
  const pending = new Set(), controller = new AbortController(), realFetch = globalThis.fetch;
  const signal = controller.signal, timeout = setTimeout(() => controller.abort(), LIMITS.timeoutMs);
  const cancel = () => controller.abort();
  process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  const progress = name => { stage = name; emit(JSON.stringify({ stage: name }) + '\n'); };
  const progressTimer = setInterval(() => emit(JSON.stringify({ stage, status: 'running' }) + '\n'), 25_000);
  const keep = async (name, data) => fs.writeFile(path.join(output, name), JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  const checkpoint = (name, data = {}) => { report.checkpoints.push({ name, ...data }); };
  const wait = async (check, code, ms = 180_000, cancelled = true) => {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      if (cancelled) signal.throwIfAborted();
      const result = await check(); if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert(false, code);
  };
  const tracked = invoke => {
    const task = Promise.resolve().then(invoke); pending.add(task);
    void task.finally(() => pending.delete(task)).catch(() => {}); return task;
  };
  const bounded = async (task, ms) => {
    let timer;
    try { return await Promise.race([task, new Promise((_, reject) => { timer = setTimeout(() => reject(Error('OWNED_DRAIN_TIMEOUT')), ms); })]); }
    finally { clearTimeout(timer); }
  };
  let guard, qrequest, mongoBase;
  try {
    mongoBase = args.includes('--local-mongo') ? 'mongodb://127.0.0.1:27017/unused-audio-qa'
      : process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tlef-create';
    const mongoUrl = new URL(mongoBase), vectorUrl = new URL(process.env.QDRANT_URL || 'http://localhost:6333');
    assert(['localhost', '127.0.0.1', '[::1]'].includes(mongoUrl.hostname) && mongoUrl.protocol === 'mongodb:', 'LOCAL_MONGO_REQUIRED');
    assert(['localhost', '127.0.0.1', '[::1]'].includes(vectorUrl.hostname) && vectorUrl.protocol === 'http:'
      && !vectorUrl.username && !vectorUrl.password && !vectorUrl.search && !vectorUrl.hash, 'LOCAL_VECTOR_REQUIRED');
    guard = createDispatchGuard({ fetchImpl: realFetch, phase: () => phase, signal, qdrantBase: vectorUrl.href, collection });
    globalThis.fetch = guard.fetch;
    // The installed OpenAI 4 Node shim otherwise captures node-fetch. Force
    // BOTH module systems onto the actual guarded Web Fetch transport before
    // any application/toolkit/SDK import. No mock model result is substituted.
    await import('openai/shims/web');
    const require = createRequire(import.meta.url); require('openai/shims/web');
    const [{ default: OpenAI }, OpenAICJS] = [await import('openai'), require('openai')];
    assert(new OpenAI({ apiKey: 'synthetic-transport-check' }).fetch === guard.fetch
      && new OpenAICJS({ apiKey: 'synthetic-transport-check' }).fetch === guard.fetch, 'SDK_TRANSPORT_NOT_GUARDED');
    qrequest = async (suffix, options = {}) => globalThis.fetch(new URL(suffix, vectorUrl), { ...options,
      headers: { ...(process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {}), ...options.headers } });
    const initial = await qrequest('/collections'); assert(initial.ok, 'VECTOR_UNAVAILABLE');
    initialCollectionNames = (await initial.json()).result.collections.map(item => item.name).sort();
    assert(!initialCollectionNames.includes(collection) && (await qrequest('/collections/' + collection)).status === 404, 'VECTOR_NAMESPACE_EXISTS');
    freshCollection = true;
    process.env.EMBEDDINGS_COLLECTION_NAME = collection; process.env.UPLOAD_DIR = uploads; process.env.H5P_STORAGE_ROOT = storage;
    process.env.MONGODB_URI = mongoBase.replace(/(mongodb:\/\/[^/]+)(?:\/[^?]*)?(\?.*)?$/u, `$1/${database}$2`);
    process.chdir(temporary);
    mongoose = (await import('mongoose')).default;
    await mongoose.connect(process.env.MONGODB_URI, { dbName: database, autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10_000 }); connected = true;
    initialDatabaseNames = (await mongoose.connection.db.admin().listDatabases()).databases.map(item => item.name).sort();
    assert(!initialDatabaseNames.includes(database), 'MONGO_NAMESPACE_EXISTS');
    freshDatabase = true;
    await mongoose.connection.db.collection('_owned_audio_qa').insertOne({ _id: runId, syntheticOnly: true, collection });
    report.baseline = { databases: initialDatabaseNames.map(sha256), collections: initialCollectionNames.map(sha256) };
    const [{ default: User }, { default: Folder }, { default: Quiz }, { default: Material }, { default: llm },
      { resolveEmbeddingConfig }, { resolveAudioSynthesisProviderConfig }] = await Promise.all([
      app('models/User.js'), app('models/Folder.js'), app('models/Quiz.js'), app('models/Material.js'), app('services/llmService.js'),
      app('config/embeddingConfig.js'), app('services/audioSynthesisProviderConfig.js')]);
    user = await User.create({ cwlId: 'audioqa-' + runId, password: 'synthetic-unused-password', canUseEnvKey: true });
    const owner = String(user._id), modelConfig = await llm.resolveUserLLMConfig(owner), embeddingConfig = resolveEmbeddingConfig(),
      speechConfig = await resolveAudioSynthesisProviderConfig({ userId: owner });
    const { AUDIO_SYNTHESIS_DEFAULTS } = await app('services/audioSynthesisService.js');
    assert(modelConfig.provider === 'openai' && embeddingConfig.provider === 'openai', 'OPENAI_COMPATIBLE_TRANSPORT_REQUIRED');
    guard.configure({ modelBase: modelConfig.endpoint || 'https://api.openai.com/v1',
      embeddingBase: embeddingConfig.apiEndpoint || 'https://api.openai.com/v1', speechBase: speechConfig.endpoint,
      model: modelConfig.model, embeddingModel: embeddingConfig.model, speechModel: AUDIO_SYNTHESIS_DEFAULTS.model,
      voice: AUDIO_SYNTHESIS_DEFAULTS.voice, responseFormat: AUDIO_SYNTHESIS_DEFAULTS.responseFormat });
    checkpoint('owned_environment_credential_authorized', { authorized: true, sdkTransportsGuarded: true });
    const [{ default: rag }, { default: processor }, nativeAuthoring, studioModels, lumi,
      { default: express }, { default: PDFDocument }, { default: AdmZip }] = await Promise.all([
      app('services/ragService.js'), app('services/processingJobService.js'),
      app('services/authoring/authoringService.js'), app('models/StudioAuthoring.js'), app('services/lumiService.js'),
      import('express'), import('pdfkit'), import('adm-zip')]);
    processing = processor; authoring = nativeAuthoring; Run = studioModels.AuthoringRun;
    await wait(() => rag.isInitialized, 'RAG_INITIALIZATION_FAILED', 40_000);
    assert(rag.embeddings?.client?.fetch === guard.fetch, 'EMBEDDING_TRANSPORT_NOT_GUARDED');
    rag.embeddings.client.maxRetries = 0;
    const processJob = processor.processJob.bind(processor);
    processor.processJob = job => { job.maxRetries = 0; return tracked(() => processJob(job)); };
    const processMaterial = rag.processAndEmbedMaterial.bind(rag);
    rag.processAndEmbedMaterial = material => tracked(() => processMaterial(material));
    await lumi.initializeLumi();
    const folder = await Folder.create({ name: 'Synthetic Lumen Audio QA', instructor: user._id });
    const quiz = await Quiz.create({ name: 'Synthetic Lumen listening recap', folder: folder._id, createdBy: user._id,
      settings: { targetFormat: 'standalone', deliveryTarget: 'h5p-package' } });
    await folder.addQuiz(quiz._id);
    const { stableId } = await app('services/authoring/authoringContracts.js');
    const plannedNativeSessionId = stableId(owner + ':audio-native-' + runId);
    checkpoint('private_storage_preflight_before_any_paid_dispatch', await preflightAudioStorage({
      directories: [temporary, uploads, output, path.join(storage, 'h5p-content'), path.join(storage, 'h5p-temp')],
      audioRoot: path.join(storage, 'h5p-private-audio'), scopes: [
        { owner, scopeKind: 'quiz', scopeId: String(quiz._id) },
        { owner, scopeKind: 'authoring-session', scopeId: plannedNativeSessionId }] }));
    assert(guard.counts.llm === 0 && guard.counts.embeddings === 0 && guard.counts.tts === 0, 'PAID_BEFORE_STORAGE_PREFLIGHT');
    const web = express(); web.use(express.json({ limit: '256kb' }));
    web.use((req, res, next) => { activeRequests++; res.once('finish', () => { activeRequests--; });
      req.isAuthenticated = () => true; req.user = user; next(); });
    for (const [prefix, module] of [['/materials', 'materialController.js'], ['/objectives', 'objectiveController.js'],
      ['/authoring', 'authoringController.js'], ['/h5p', 'h5pEditorController.js']]) web.use(prefix, (await app('controllers/' + module)).default);
    web.use((_error, _req, res, _next) => res.status(500).json({ success: false, error: { code: 'HARNESS_CONTROLLER_FAILURE' } }));
    server = await new Promise(resolve => { const listener = web.listen(0, '127.0.0.1', () => resolve(listener)); });
    origin = 'http://127.0.0.1:' + server.address().port; guard.setLoopback(origin);
    const http = async (route, body, { method = body === undefined ? 'GET' : 'POST', binary = false } = {}) => {
      const response = await globalThis.fetch(origin + route, { method, signal,
        ...(body !== undefined ? body instanceof FormData ? { body } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
      if (binary) { assert(response.ok, 'HTTP_DOWNLOAD_FAILED'); return Buffer.from(await response.arrayBuffer()); }
      const parsed = await response.json();
      assert(response.ok && parsed.success === true, /^[A-Z][A-Z0-9_]+$/u.test(parsed.error?.code || '') ? parsed.error.code : 'HTTP_STAGE_FAILED');
      return parsed.data;
    };
    progress('import_parse_index_text_pdf_docx'); phase = 'materials';
    const text = 'Lumen field instruments\nIn this fictional course a talva measures wind direction, a merin records temperature, and a sorin logs rainfall. These three invented names describe distinct instrument functions.';
    const pdfPages = ['Lumen observation schedule\nThe talva wind-direction log is checked at sunrise. The merin temperature log is checked at noon.',
      'Lumen observation schedule continued\nThe sorin rainfall log is checked at sunset. The three checks occur in the order sunrise, noon, sunset.'];
    const docxText = 'Lumen readiness markers\nThe faren marker means ready. The vesten marker means wait. The lumet marker means stop. These are invented terms used only in this fictional course.';
    const pdf = new PDFDocument({ margin: 50 }), parts = [];
    const pdfDone = new Promise((resolve, reject) => { pdf.on('data', data => parts.push(data)); pdf.on('end', resolve); pdf.on('error', reject); });
    pdf.text(pdfPages[0]); pdf.addPage().text(pdfPages[1]); pdf.end(); await pdfDone;
    const docx = new AdmZip(), xml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    docx.addFile('[Content_Types].xml', Buffer.from('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'));
    docx.addFile('_rels/.rels', Buffer.from('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'));
    docx.addFile('word/document.xml', Buffer.from('<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + docxText.split('\n').map(line => '<w:p><w:r><w:t>' + xml(line) + '</w:t></w:r></w:p>').join('') + '<w:sectPr/></w:body></w:document>'));
    await http('/materials/text', { folderId: String(folder._id), name: 'Synthetic Lumen instrument functions', content: text });
    for (const [name, bytes, mime] of [['lumen-schedule.pdf', Buffer.concat(parts), 'application/pdf'],
      ['lumen-markers.docx', docx.toBuffer(), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']]) {
      const form = new FormData(); form.set('folderId', String(folder._id)); form.append('files', new Blob([bytes], { type: mime }), name);
      await http('/materials/upload', form);
    }
    const materials = await wait(async () => {
      const records = await Material.find({ folder: folder._id, uploadedBy: user._id }).sort({ type: 1 });
      assert(!records.some(item => item.processingStatus === 'failed'), 'MATERIAL_PARSE_OR_INDEX_FAILED');
      return records.length === 3 && records.every(item => item.processingStatus === 'completed') ? records : false;
    }, 'MATERIAL_PROCESSING_TIMEOUT');
    const ids = materials.map(material => String(material._id));
    const assertOwnedReferences = (refs, code) => {
      assert(Array.isArray(refs) && refs.length && refs.every(ref => ids.includes(String(ref.materialId)) && ref.materialName
        && ref.sourceFile && Number.isInteger(ref.chunkIndex) && ref.excerpt)
        && new Set(refs.map(ref => String(ref.materialId))).size === ids.length, code);
      const pdfId = String(materials.find(material => material.type === 'pdf')._id);
      assert(refs.filter(ref => String(ref.materialId) === pdfId).every(ref => [1, 2].includes(ref.pageNumber)
        && ref.pageStart && ref.pageEnd), code);
    };
    assert(new Set(materials.map(item => item.type)).size === 3 && materials.every(item => item.processingMetadata.embeddingCollection === collection
      && item.processingMetadata.embeddedChunkCount === item.processingMetadata.chunkCount && item.content?.length), 'MATERIAL_METADATA_INVALID');
    assert(materials.find(item => item.type === 'text').content.includes('wind direction')
      && materials.find(item => item.type === 'docx').content.includes('faren')
      && materials.find(item => item.type === 'pdf').content.includes('sunset')
      && materials.find(item => item.type === 'pdf').processingMetadata.pageCount === 2, 'PARSER_OR_PAGES_LOST');
    for (const item of materials) report.materials.push({ type: item.type, completed: true, contentSHA256: sha256(item.content),
      chunks: item.processingMetadata.chunkCount, pages: item.processingMetadata.pageCount || null });
    quiz.materials = materials.map(item => item._id); await quiz.save();
    progress('verify_real_index_and_retrieve'); phase = 'retrieve';
    await rag.assertMaterialsIndexed(ids, { userId: owner });
    const vectorResponse = await qrequest('/collections/' + collection + '/points/scroll', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ limit: 50, with_payload: true, with_vector: true }) });
    assert(vectorResponse.ok, 'VECTOR_SCROLL_FAILED');
    const points = (await vectorResponse.json()).result.points;
    assert(points.length >= 3 && new Set(points.map(point => JSON.stringify(point.vector))).size >= 3, 'REAL_VECTOR_DISTINCTNESS_FAILED');
    const { default: streaming } = await app('services/questionStreamingService.js');
    const references = [];
    for (const material of materials) {
      const retrieved = await rag.retrieveRelevantContent(material.type === 'docx' ? 'Lumen faren vesten lumet readiness markers'
        : material.type === 'pdf' ? 'Lumen instrument observation schedule sunrise noon sunset' : 'Lumen instrument functions talva merin sorin',
      'audio', { topK: 5, materialIds: [String(material._id)], minScore: 0.2 });
      assert(!retrieved.error && !retrieved.errorCode && retrieved.chunks?.length, 'RETRIEVAL_EMPTY');
      assert(retrieved.chunks.every(chunk => String(chunk.metadata?.materialId) === String(material._id)
        && String(chunk.metadata.uploadedBy) === owner), 'RETRIEVAL_SCOPE_LEAK');
      const refs = streaming.buildSourceReferences(retrieved.chunks, Infinity);
      assert(refs.every(ref => ref.materialName && ref.sourceFile && Number.isInteger(ref.chunkIndex) && ref.excerpt && Number.isFinite(ref.relevanceScore)), 'SOURCE_REFERENCES_LOST');
      if (material.type === 'pdf') assert(refs.every(ref => [1, 2].includes(ref.pageNumber) && ref.pageStart && ref.pageEnd), 'PDF_SOURCE_PAGES_LOST');
      references.push(...refs);
    }
    checkpoint('three_actual_parsers_index_retrieval', { sourceReferences: references.length, vectors: points.length });
    await keep('retrieved-synthetic-references.json', references);
    progress('teacher_import_exact_previously_generated_objective');
    const priorDirectory = path.join(root, 'output/h5p-audio-live-acceptance/61a39c39d9c24c60ae1ecd033e424009');
    const priorReport = JSON.parse(await fs.readFile(path.join(priorDirectory, 'report.json'), 'utf8'));
    const priorObjectiveBytes = await fs.readFile(path.join(priorDirectory, 'learning-objective.json'));
    const priorObjective = JSON.parse(priorObjectiveBytes);
    assert(priorReport.runId === '61a39c39d9c24c60ae1ecd033e424009'
      && priorReport.checkpoints.some(item => item.name === 'real_lo_persisted'), 'PRIOR_GENERATED_OBJECTIVE_UNCONFIRMED');
    const imported = await http('/objectives', { ...projectTeacherObjectiveText(priorObjective), quizId: String(quiz._id), order: 0 });
    const objective = imported.objective;
    assert(objective?.text === priorObjective.text && String(objective.quiz) === String(quiz._id)
      && String(objective.createdBy) === owner && objective.generationMetadata?.isAIGenerated === false,
    'TEACHER_OBJECTIVE_IMPORT_FAILED');
    assert(!(objective.generationMetadata.sourceReferences || []).length, 'OLD_OBJECTIVE_REFERENCES_COPIED');
    await keep('learning-objective.json', objective);
    await keep('teacher-objective-provenance.json', { priorRunId: priorReport.runId, priorReportSuccess: priorReport.success,
      priorObjectiveSHA256: sha256(priorObjectiveBytes), textSHA256: sha256(objective.text), exactTextReused: true,
      importedByActualTeacherAPI: true, freshObjectiveId: String(objective.id || objective._id),
      freshSelectedMaterialIds: ids, freshRetrievedReferences: references,
      oldIdsOrReferencesCopiedToCurrentObjective: false, newLearningObjectiveModelCalls: 0 });
    checkpoint('teacher_import_exact_prior_generated_objective', { exactTextSHA256: sha256(objective.text),
      priorGeneratedObjectiveFileSHA256: sha256(priorObjectiveBytes), freshSourceReferences: references.length, newLoModelCalls: 0 });
    const { readSynthesizedAudio } = await app('services/durableAudioSynthesisService.js');
    const { readCompletedAudioNarration } = await app('services/audioNarrationGenerationService.js');
    progress('native_authoring_create_and_plan'); phase = 'native';
    const nativeTeacherFacts = 'The teacher confirms: exactly one native H5P.Audio 1.5 activity for introductory adult learners. Its purpose is an ungraded listening recap of the selected saved learning objective and all three attached fictional Lumen materials. Create one complete narration of about 45 to 65 words excluding the application-owned spoken AI-voice disclosure. Explain all three instrument functions and observation times and all three readiness marker meanings using only these materials. No assessment questions, answer key, correctness score, microphone, learner recording, speech recognition, external links or invented facts. Show the native Audio plan for explicit approval before generation.';
    let session = (await http('/authoring/sessions', { requestId: 'audio-native-' + runId, courseId: String(folder._id),
      quizId: String(quiz._id), materialIds: ids, objectiveIds: [String(objective.id || objective._id)], mode: 'build',
      instructions: nativeTeacherFacts })).session;
    sessionId = session.id;
    assert(sessionId === plannedNativeSessionId, 'NATIVE_STORAGE_SCOPE_CHANGED');
    const readSettled = async predicate => wait(async () => {
      await authoring.tickAuthoringWorker();
      const result = (await http('/authoring/sessions/' + sessionId)).session;
      const run = await Run.findOne({ sessionId, owner }).sort({ createdAt: -1, _id: -1 });
      if (result.status === 'needs_attention' || run && ['failed', 'interrupted', 'cancelled'].includes(run.status)) {
        await keep('native-first-failure-session.json', result); assert(false, 'NATIVE_PLAN_OR_GENERATION_FAILED');
      }
      return predicate(result) && run?.status === 'succeeded' ? result : false;
    }, 'NATIVE_STAGE_TIMEOUT', 240_000);
    session = await readSettled(item => ['awaiting_approval', 'awaiting_requirements'].includes(item.status));
    if (session.status === 'awaiting_requirements') {
      await keep('native-requirements-clarification.json', session);
      progress('native_fixed_teacher_requirements_confirmation');
      // One explicitly planned teacher confirmation turn using only the same
      // stated synthetic facts. No model-selected answers, new requirements,
      // paid retry command, source expansion or unbounded conversation loop.
      await http('/authoring/sessions/' + sessionId + '/message', { requestId: 'audio-confirm-' + runId,
        revision: session.revision, text: nativeTeacherFacts });
      session = await readSettled(item => ['awaiting_approval', 'awaiting_requirements'].includes(item.status));
      assert(session.status === 'awaiting_approval', 'NATIVE_FIXED_REQUIREMENTS_CONFIRMATION_UNRESOLVED');
    }
    await keep('native-proposed-plan.json', session);
    assert(session.nativePlan?.library === 'H5P.Audio 1.5' && session.nativePlan.status === 'awaiting_approval'
      && session.mode === 'build' && session.workflow?.target === 'native' && session.workflow.autoContinue === false
      && !session.currentVersionId && !session.candidateVersionId && guard.counts.nativeTts === 0, 'NATIVE_PLAN_GATE_MISSING');
    progress('native_explicit_plan_approval_draft_review_tts_save');
    await http('/authoring/sessions/' + sessionId + '/approve', { requestId: 'audio-approve-' + runId,
      revision: session.revision, planRevision: session.nativePlan.revision });
    session = await readSettled(item => Boolean(item.candidateVersionId));
    const version = await studioModels.AuthoringVersion.findOne({ _id: session.candidateVersionId, owner, sessionId });
    assert(version?.representation === 'native-fork' && version.state === 'candidate'
      && version.nativeSourceContract?.audioNarration && version.reviewSummary?.kind === 'semantic', 'NATIVE_CANDIDATE_UNREVIEWED');
    assertOwnedReferences(version.sourceReferences, 'NATIVE_REFERENCE_SCOPE_OR_LOCATION');
    const contract = version.nativeSourceContract.audioNarration;
    const nativeAudio = await readSynthesizedAudio({ owner, scopeKind: 'authoring-session', scopeId: sessionId,
      receiptId: contract.audioSynthesisReceiptId, scriptSHA256: contract.scriptSHA256, signal });
    const nativeNarration = await readCompletedAudioNarration({ owner, scopeKind: 'authoring-session', scopeId: sessionId,
      receiptId: contract.generationReceiptId, signal });
    assert(sha256(nativeNarration.questionData.content.narrationText) === contract.scriptSHA256
      && nativeNarration.questionData.content.audioSynthesisReceiptId === String(nativeAudio.receiptId), 'NATIVE_SCRIPT_WAV_BINDING');
    await fs.writeFile(path.join(output, 'native-narration.txt'), nativeNarration.questionData.content.narrationText, { mode: 0o600 });
    await fs.writeFile(path.join(output, 'native-audio.wav'), nativeAudio.bytes, { mode: 0o600 });
    await keep('native-reviewed-narration.json', nativeNarration);
    await keep('native-candidate-version.json', version.toObject());
    const { AUDIO_AI_VOICE_DISCLOSURE } = await app('services/audioSynthesisService.js');
    const beforeSummary = { ...guard.counts };
    const candidateHTTP = (await http('/authoring/sessions/' + sessionId)).session;
    const candidateSummary = assertNativeNarrationProjection(candidateHTTP, version._id, nativeNarration, AUDIO_AI_VOICE_DISCLOSURE);
    assert(JSON.stringify(beforeSummary) === JSON.stringify(guard.counts), 'NATIVE_CANDIDATE_SUMMARY_PAID');
    await keep('native-candidate-session.json', candidateHTTP);
    const nativeParams = await (await app('services/authoring/artifactVersionService.js')).readNative(version.contentId, owner);
    assert(nativeParams.library === 'H5P.Audio 1.5' && nativeParams.params.params.files?.length === 1, 'NATIVE_SAVED_FILE_MISSING');
    progress('native_accept_reload_export');
    await http('/authoring/sessions/' + sessionId + '/accept', { requestId: 'audio-accept-' + runId,
      revision: session.revision, versionId: String(version._id) });
    session = await readSettled(item => item.currentVersionId === String(version._id) && !item.candidateVersionId);
    const accepted = await studioModels.AuthoringVersion.findById(version._id);
    assert(accepted.state === 'accepted' && session.status === 'ready', 'NATIVE_ACCEPT_NOT_SAVED');
    const acceptedSummary = assertNativeNarrationProjection(session, version._id, nativeNarration, AUDIO_AI_VOICE_DISCLOSURE);
    const beforeReload = { ...guard.counts }, reloaded = (await http('/authoring/sessions/' + sessionId)).session;
    assert(reloaded.currentVersionId === session.currentVersionId && JSON.stringify(beforeReload) === JSON.stringify(guard.counts), 'NATIVE_RELOAD_PAID');
    const reloadedSummary = assertNativeNarrationProjection(reloaded, version._id, nativeNarration, AUDIO_AI_VOICE_DISCLOSURE);
    const nativePackage = await http('/h5p/contents/' + version.contentId + '/download', undefined, { binary: true });
    inspectPackage(AdmZip, nativePackage, nativeAudio); await fs.writeFile(path.join(output, 'native-audio.h5p'), nativePackage, { mode: 0o600 });
    assert(JSON.stringify(beforeReload) === JSON.stringify(guard.counts) && guard.counts.tts === 1, 'NATIVE_REOPEN_EXPORT_PAID');
    await keep('native-accepted-session.json', reloaded);
    await keep('native-http-narration-projection.json', { versionId: String(version._id), candidate: candidateSummary,
      accepted: acceptedSummary, reloaded: reloadedSummary, exactReviewedDraft: true, noPrivateProjectionFields: true,
      zeroPaidReadsAndExport: true, countsBeforeSummary: beforeSummary, countsAfterExport: { ...guard.counts } });
    assert(JSON.stringify(beforeSummary) === JSON.stringify(guard.counts), 'NATIVE_SUMMARY_ACCEPT_EXPORT_PAID');
    checkpoint('native_http_verified_narration_projection', { candidateAvailable: true, acceptedAvailable: true,
      reloadedAvailable: true, taskScriptNotesDisclosureExact: true, safeFieldsOnly: true, zeroPaidReadsAndExport: true });
    checkpoint('native_actual_session_approve_review_tts_version_accept_reload_export', { scriptSHA256: contract.scriptSHA256,
      audioSHA256: nativeAudio.asset.sha256, audioBytes: nativeAudio.bytes.length, durationSeconds: nativeAudio.asset.metadata.durationSeconds,
      packageSHA256: sha256(nativePackage),
      sourceReferences: version.sourceReferences?.length || 0, reloadNoPaid: true });
    const { default: Synthesis } = await app('models/AudioSynthesisReceipt.js');
    const { default: Generation } = await app('models/AudioNarrationGenerationReceipt.js');
    const paidReceipts = await Synthesis.find({ owner }).lean(), generationReceipts = await Generation.find({ owner }).lean();
    await keep('private-paid-checkpoints.json', { synthesis: paidReceipts, generation: generationReceipts });
    assert(paidReceipts.length === 1 && paidReceipts.every(item => item.phase === 'completed') && generationReceipts.length === 1
      && generationReceipts.every(item => item.phase === 'completed') && guard.counts.tts === 1, 'PAID_RECEIPT_COUNT_INVALID');
    assert(await mongoose.connection.db.collection('questiongenerationjobs').countDocuments({}) === 0
      && await mongoose.connection.db.collection('questions').countDocuments({}) === 0
      && guard.counts.normal === 0 && guard.counts.lo === 0, 'NATIVE_ONLY_CREATED_NORMAL_WORK');
    checkpoint('native_only_no_normal_or_lo_generation', { newNormalJobs: 0, newQuestions: 0, newLoModelCalls: 0, newNativeAudio: 1 });
    assert(JSON.stringify(plan.sources) === JSON.stringify(await snapshot()), 'SOURCE_CHANGED_DURING_EXECUTION');
    report.success = true;
  } catch (error) {
    report.firstFailure = { stage, ...(guard?.firstFailure || safeError(error)), stageFailure: safeError(error) };
    // Preserve only domain receipts in private output, never provider config,
    // arbitrary errors/stack traces, request headers, cookies or credentials.
    if (connected) try {
      await keep('private-stopped-checkpoints-before-cleanup.json', { generation: await mongoose.connection.db.collection('audionarrationgenerationreceipts').find({}).toArray(),
        synthesis: await mongoose.connection.db.collection('audiosynthesisreceipts').find({}).toArray(),
        jobs: await mongoose.connection.db.collection('questiongenerationjobs').find({}).toArray(),
        authoringRuns: Run && user ? await Run.find({ owner: user._id }).lean() : [] });
    } catch { checkpoint('stopped_checkpoint_read_unavailable'); }
  } finally {
    progress('cleanup_owned_resources'); phase = 'cleanup'; guard?.close(); controller.abort(); clearTimeout(timeout);
    process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel);
    let drained = false, preserved = !connected;
    try {
      if (sessionId && authoring && user) {
        const current = await authoring.readAuthoringSession(String(user._id), sessionId);
        if (current.activeRunId || await Run.exists({ sessionId, owner: user._id, status: { $in: ['queued', 'waiting', 'running'] } })) {
          await authoring.cancelAuthoringRun(String(user._id), sessionId, { requestId: 'audio-cancel-' + runId, revision: current.revision });
        }
      }
      if (processing) await bounded(processing.stopProcessing(), 20_000);
      await wait(async () => !pending.size && activeRequests === 0 && (!Run || !await Run.exists({ status: 'running' }))
        && (!connected || !await mongoose.connection.db.collection('materials').findOne({ processingStatus: { $in: ['pending', 'processing'] } })),
      'OWNED_WORKERS_NOT_DRAINED', 20_000, false);
      drained = true; report.cleanup.workersDrained = true;
    } catch { report.cleanup.workersDrained = false; }
    if (server) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    report.cleanup.loopbackClosed = !server || !server.listening;
    try {
      if (connected && freshDatabase && drained && mongoose.connection.db.databaseName === database) {
        const sentinel = await mongoose.connection.db.collection('_owned_audio_qa').findOne({ _id: runId });
        assert(sentinel?.syntheticOnly && sentinel.collection === collection, 'OWNED_DB_SENTINEL_MISSING');
        const snapshot = {
          generation: await mongoose.connection.db.collection('audionarrationgenerationreceipts').find({}).toArray(),
          synthesis: await mongoose.connection.db.collection('audiosynthesisreceipts').find({}).toArray(),
          jobs: await mongoose.connection.db.collection('questiongenerationjobs').find({}).toArray(),
          authoringRuns: Run && user ? await Run.find({ owner: user._id }).lean() : [],
          questions: await mongoose.connection.db.collection('questions').find({}).toArray() };
        if (user) {
          const { readSynthesizedAudio } = await app('services/durableAudioSynthesisService.js');
          const { assertReviewedAudioScript } = await app('services/audioSynthesisService.js');
          const preservation = await bounded(preserveAudioRun({ owner: String(user._id), audioRoot: path.join(storage, 'h5p-private-audio'),
            output, snapshot, readAudio: query => readSynthesizedAudio({ ...query, signal: AbortSignal.timeout(20_000) }),
            verifyScript: assertReviewedAudioScript }), 25_000);
          report.cleanup.artifactPreservation = preservation; preserved = preservation.complete;
        } else { await keep('private-paid-checkpoints-final.json', snapshot); preserved = true; }
        if (preserved) { await mongoose.connection.db.dropDatabase(); report.cleanup.ownDatabaseDropped = true; }
        else report.cleanup.originalsRetainedForIncompletePreservation = true;
      }
      if (freshCollection && drained && preserved && /^create-audio-live-[a-f0-9]{32}$/u.test(collection)) {
        const existing = await qrequest('/collections/' + collection);
        if (existing.status !== 404) assert((await qrequest('/collections/' + collection, { method: 'DELETE' })).ok, 'OWNED_VECTOR_DELETE_FAILED');
        report.cleanup.ownCollectionDropped = (await qrequest('/collections/' + collection)).status === 404;
      }
      if (connected) {
        const finalDatabases = (await mongoose.connection.db.admin().listDatabases()).databases.map(item => item.name).sort();
        const finalVector = await qrequest('/collections'); assert(finalVector.ok, 'FINAL_VECTOR_LIST_FAILED');
        const finalCollections = (await finalVector.json()).result.collections.map(item => item.name).sort();
        const changes = (before, after) => ({ removed: before.filter(name => !after.includes(name)).map(sha256),
          added: after.filter(name => !before.includes(name)).map(sha256), unchanged: JSON.stringify(before) === JSON.stringify(after) });
        report.cleanup.baselineAudit = { databases: changes(initialDatabaseNames, finalDatabases), collections: changes(initialCollectionNames, finalCollections),
          concurrentNamespaceChangesNotAttributed: true };
      }
    } catch (error) { report.cleanup.failure = safeError(error); }
    if (mongoose) await mongoose.disconnect();
    process.chdir(root);
    if (drained && preserved) {
      assert(await fs.readFile(path.join(temporary, '.owned-audio-qa'), 'utf8') === runId, 'OWNED_TEMP_SENTINEL_MISSING');
      await fs.rm(temporary, { recursive: true, force: true }); report.cleanup.ownTemporaryRemoved = true;
    } else report.cleanup.preservedOwnedTemporary = temporary;
    globalThis.fetch = realFetch;
    report.calls = guard ? { ...guard.counts } : {};
    report.success &&= drained && preserved && report.cleanup.ownDatabaseDropped === true && report.cleanup.ownCollectionDropped === true && !report.cleanup.failure;
    await keep('report.json', report);
    clearInterval(progressTimer);
    process.stdout.write = savedWrite; process.stderr.write = savedErrWrite;
    Object.assign(console, savedConsole);
    emit(JSON.stringify({ success: report.success, firstFailure: report.firstFailure, calls: report.calls, cleanup: report.cleanup,
      reportPath: path.join(output, 'report.json') }) + '\n');
    process.exitCode = report.success ? 0 : 1;
  }
}

function inspectPackage(AdmZip, bytes, audio) {
  const zip = new AdmZip(bytes), params = JSON.parse(zip.readAsText('content/content.json'));
  const metadata = JSON.parse(zip.readAsText('h5p.json'));
  assert(metadata.mainLibrary === 'H5P.Audio' && params.files?.length === 1 && params.controls === true && params.autoplay === false, 'PACKAGE_NOT_NATIVE_AUDIO');
  const file = params.files[0];
  assert(file.mime === 'audio/wav' && /^audio\/[A-Za-z0-9._-]+\.wav$/u.test(file.path), 'PACKAGE_AUDIO_PATH_INVALID');
  const entry = zip.getEntry('content/' + file.path);
  assert(entry && sha256(entry.getData()) === audio.asset.sha256 && entry.getData().length === audio.asset.bytes, 'PACKAGE_AUDIO_BYTES_CHANGED');
}
