// Material-image-only QA copy. Existing Audio/IFrame/AR harnesses are unchanged.
// Opt-in test launcher. Production source is unchanged. Starting this file is
// execution and requires the separately reviewed immutable source/payload plan.
import fs from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { installFatalCleanupHandlers } from '../../scripts/e2e-exit-cleanup.mjs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { requireFixture, loadMaterialImageLocalRun } from './materialImageLocalFixture.mjs';
import { parserExecutableBinding, verifyParserOnPath, waitForApplicationBootstrap, stopOwnedOptionalAgenda } from './materialImageLocalLifecycle.mjs';
import { readExecutionQdrantCredential, qdrantCredentialHeaders } from './audioLocalQdrantCredential.mjs';
import { safeStartupFailure } from './audioLocalDiagnostics.mjs';
import { installWorkflowSocketBoundary } from './workflowSocketBoundary.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const hashNames = names => [...names].sort().map(name => createHash('sha256').update(name).digest('hex'));
import { startMaterialImageLocalFixtureServer, installMaterialImageLocalLoopbackBoundary } from './materialImageLocalFixtureServer.mjs';

requireFixture(process.env.CREATE_MATERIAL_IMAGE_LOCAL_UI_EXECUTE === 'approved' && /^[a-f0-9]{32}$/u.test(process.env.CREATE_MATERIAL_IMAGE_LOCAL_UI_RUN_ID || ''), 'MATERIAL_IMAGE_LOCAL_UI_REVIEWED_EXECUTION_REQUIRED');
const run = await loadMaterialImageLocalRun();
const runId = process.env.CREATE_MATERIAL_IMAGE_LOCAL_UI_RUN_ID, database = 'create_material_image_local_ui_' + runId, collection = 'create-material-image-local-ui-' + runId;
const mongo = new URL(process.env.CREATE_MATERIAL_IMAGE_LOCAL_UI_MONGO || 'mongodb://127.0.0.1:27017/unused-material-image-local-ui');
const vector = new URL(process.env.CREATE_MATERIAL_IMAGE_LOCAL_UI_QDRANT || 'http://127.0.0.1:6333');
requireFixture(mongo.protocol === 'mongodb:' && ['localhost', '127.0.0.1', '[::1]'].includes(mongo.hostname)
  && mongo.port === '27017' && !mongo.search && !mongo.hash && !mongo.username && !mongo.password, 'MATERIAL_IMAGE_LOCAL_UI_LOCAL_MONGO_REQUIRED');
requireFixture(vector.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(vector.hostname)
  && vector.port === '6333' && !vector.search && !vector.hash && !vector.username && !vector.password, 'MATERIAL_IMAGE_LOCAL_UI_LOCAL_VECTOR_REQUIRED');
mongo.pathname = '/' + database;
const output = path.join(root, 'output/h5p-material-image-local-ui', runId); await fs.mkdir(output, { recursive: true, mode: 0o700 });
let temporary, fixture, boundary, socketBoundary, client, baseline;
let qdrantKey, startupStage = 'prepare_temporary', startupHTTPStatus;
let startupWork, startupState, startupAgenda, startupReady = false, startupAgendaProcessingObserved = false;
const startupAbort = new AbortController();
let ownDatabase = false, ownCollection = false, cleaning = false, requestedExit = 0, appStarted = false, appImportStarted = false, appServer, activeResponses = 0;
const appIntervals = new Set(), originalInterval = globalThis.setInterval;
const originalExit = process.exit.bind(process);
async function bounded(work, timeoutMs) {
  let timer;
  try { return await Promise.race([work, new Promise((_, reject) => { timer = setTimeout(() => reject(Error('MATERIAL_IMAGE_LOCAL_UI_BOUNDED_WAIT')), timeoutMs); })]); }
  finally { clearTimeout(timer); }
}
async function preserveState(name) {
  if (!ownDatabase) return;
  const collections = ['questions', 'materialimagequestionreceipts', 'studioauthoringruns',
    'studioauthoringsessions', 'studioauthoringversions', 'questiongenerationjobs', 'materials', 'quizzes', 'jobs', 'agendaJobs', 'system_prompt_templates'];
  const rows = await bounded(Promise.all(collections.map(async name => [name,
    await client.db(database).collection(name).find({}, { maxTimeMS: 3000 }).toArray()])), 5000);
  await fs.writeFile(path.join(output, name), JSON.stringify({ syntheticOnly: true, appStarted, appImportStarted, startupReady, startupState,
    startupAgendaProcessingObserved,
    fixture: fixture?.proof() || { fixtureOnly: true, violations: ['MATERIAL_IMAGE_LOCAL_FIXTURE_NOT_STARTED'] }, collections: Object.fromEntries(rows) }, null, 2), { mode: 0o600 });
}
async function cleanup(code = 0) {
  if (code) requestedExit = Number(code) || 1;
  if (cleaning) return; cleaning = true;
  let safeToRemove = false;
  const cleanupReport = { ownDatabase, ownCollection, safeToRemove: false, retainedForActiveWork: true,
    ownDatabaseDropped: false, ownCollectionDropped: false, ownTemporaryRemoved: false, externalProviderRequests: 0 };
  try {
    fixture?.closeGate();
    appServer?.close(); appServer?.closeIdleConnections();
    await preserveState('app-state-before-cleanup.json');
    // A failed partial module import can leave asynchronous RAG/bootstrap work.
    // Its completion cannot be inferred from empty Run collections.
    requireFixture(!appImportStarted || appStarted, 'MATERIAL_IMAGE_LOCAL_UI_PARTIAL_APP_IMPORT_UNCERTAIN');
    if (appStarted) {
      startupAbort.abort(new Error('MATERIAL_IMAGE_LOCAL_UI_STOPPING'));
      await bounded(startupWork?.catch(() => {}), 3000);
      requireFixture(startupReady, 'MATERIAL_IMAGE_LOCAL_UI_BOOTSTRAP_NOT_CONFIRMED');
    }
    // Bootstrap is positively complete. Prevent a new periodic worker claim
    // while cancelling/draining the actual already admitted work.
    if (startupAgenda?._processInterval && startupAgenda._mdb === mongoose.connection.db) startupAgendaProcessingObserved = true;
    for (const handle of appIntervals) clearInterval(handle);
    let rag, queue;
    if (appStarted) {
      const [authoring, { default: jobs }, { default: processor }, ragModule, queueModule] = await bounded(Promise.all([
        import('../../routes/create/services/authoring/authoringService.js'), import('../../routes/create/services/questionGenerationJobs.js'),
        import('../../routes/create/services/processingJobService.js'), import('../../routes/create/services/ragService.js'),
        import('../../routes/create/services/jobQueueService.js')]), 5000);
      rag = ragModule.default; queue = queueModule.default;
      const activeRuns = await bounded(client.db(database).collection('studioauthoringruns')
        .find({ status: { $in: ['running', 'queued', 'waiting'] } }, { projection: { _id: 1 }, maxTimeMS: 1000 }).toArray(), 3000);
      const activeSessions = await bounded(client.db(database).collection('studioauthoringsessions')
        .find({ activeRunId: { $in: activeRuns.map(run => run._id) } }, { maxTimeMS: 1000 }).toArray(), 3000);
      for (const session of activeSessions) await bounded(authoring.cancelAuthoringRun(String(session.owner), String(session._id), {
        requestId: 'material-image-local-ui-cancel-' + runId, revision: session.revision }), 5000);
      await bounded(Promise.all([jobs.waitForIdle(), processor.stopProcessing()]), 20000);
    }
    const until = Date.now() + 20000; let stableIdleChecks = 0;
    do {
      const [active, processing, normal, sessionsWorking] = ownDatabase ? await bounded(Promise.all([
        client.db(database).collection('studioauthoringruns').countDocuments({ status: { $in: ['running', 'queued', 'waiting'] } }, { maxTimeMS: 1000 }),
        client.db(database).collection('materials').countDocuments({ processingStatus: { $in: ['pending', 'processing'] } }, { maxTimeMS: 1000 }),
        client.db(database).collection('questiongenerationjobs').countDocuments({ active: true }, { maxTimeMS: 1000 }),
        client.db(database).collection('studioauthoringsessions').countDocuments({ status: { $in: ['planning', 'generating', 'working'] } }, { maxTimeMS: 1000 })]), 3000) : [0, 0, 0, 0];
      const idle = activeResponses === 0 && !active && !processing && !normal && !sessionsWorking
        && (!appStarted || rag.isInitialized === true && queue.isInitialized === true);
      stableIdleChecks = idle ? stableIdleChecks + 1 : 0; safeToRemove = stableIdleChecks >= 2;
      if (safeToRemove) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    } while (Date.now() < until);
    await preserveState('app-state-final.json');
    requireFixture(safeToRemove, 'MATERIAL_IMAGE_LOCAL_UI_WORKERS_OR_INITIALIZATION_NOT_DRAINED');
    if (queue) {
      cleanupReport.optionalAgenda = await stopOwnedOptionalAgenda({ queue, expectedAgenda: startupAgenda,
        mongoDatabase: mongoose.connection.db, processingObserved: startupAgendaProcessingObserved });
      cleanupReport.postProcessRecoveryRequired = !cleanupReport.optionalAgenda.quiescenceConfirmed;
      requireFixture(cleanupReport.optionalAgenda.quiescenceConfirmed, 'MATERIAL_IMAGE_LOCAL_UI_OPTIONAL_QUEUE_START_UNCERTAIN');
    }
    for (const handle of appIntervals) clearInterval(handle);
    if (safeToRemove && ownDatabase) {
      requireFixture((await client.db(database).collection('_owned_material_image_local_ui').findOne({ _id: runId }))?.syntheticOnly === true, 'MATERIAL_IMAGE_LOCAL_UI_DB_SENTINEL');
      await bounded(client.db(database).dropDatabase(), 8000); cleanupReport.ownDatabaseDropped = true;
    }
    if (safeToRemove && ownCollection) {
      const response = await fetch(new URL('/collections/' + collection, vector), { method: 'DELETE', headers: qdrantCredentialHeaders(qdrantKey), signal: AbortSignal.timeout(10000) });
      requireFixture(response.ok || response.status === 404, 'MATERIAL_IMAGE_LOCAL_UI_OWN_COLLECTION_CLEANUP');
      cleanupReport.ownCollectionDropped = true;
    }
    if (safeToRemove && temporary) {
      requireFixture(await fs.readFile(path.join(temporary, '.owned-material-image-local-ui'), 'utf8') === runId, 'MATERIAL_IMAGE_LOCAL_UI_TEMP_SENTINEL');
      process.chdir(root); await bounded(fs.rm(temporary, { recursive: true, force: true }), 8000);
      cleanupReport.ownTemporaryRemoved = true;
    }
    Object.assign(cleanupReport, { safeToRemove, retainedForActiveWork: !safeToRemove });
    if (baseline && safeToRemove) {
      const response = await fetch(new URL('/collections', vector), { headers: qdrantCredentialHeaders(qdrantKey), signal: AbortSignal.timeout(10000) }); requireFixture(response.ok, 'MATERIAL_IMAGE_LOCAL_UI_FINAL_VECTOR');
      const names = (await response.json()).result.collections.map(item => item.name), databases = (await client.db('admin').admin().listDatabases({ nameOnly: true })).databases.map(item => item.name);
      const vectorHashes = hashNames(names), databaseHashes = hashNames(databases);
      const finalBaseline = { collectionNameHashes: vectorHashes, databaseNameHashes: databaseHashes,
        preexistingCollectionsPreserved: baseline.collectionNameHashes.every(hash => vectorHashes.includes(hash)),
        preexistingDatabasesPreserved: baseline.databaseNameHashes.every(hash => databaseHashes.includes(hash)),
        ownedCollectionAbsent: !names.includes(collection), ownedDatabaseAbsent: !databases.includes(database), recordChecksumsClaimed: false };
      await fs.writeFile(path.join(output, 'baseline-after.json'), JSON.stringify(finalBaseline, null, 2), { mode: 0o600 });
      requireFixture(finalBaseline.preexistingCollectionsPreserved && finalBaseline.preexistingDatabasesPreserved
        && finalBaseline.ownedCollectionAbsent && finalBaseline.ownedDatabaseAbsent, 'MATERIAL_IMAGE_LOCAL_UI_BASELINE_PRESERVATION');
    }
    if (!safeToRemove) requestedExit ||= 1;
  } catch (error) { requestedExit ||= 1; cleanupReport.failure = /^[A-Z_]+$/u.test(error?.code || '') ? error.code : 'MATERIAL_IMAGE_LOCAL_UI_DRAIN_UNCERTAIN'; }
  finally {
    for (const handle of appIntervals) clearInterval(handle); globalThis.setInterval = originalInterval;
    appServer?.closeAllConnections();
    if (!cleanupReport.ownTemporaryRemoved) cleanupReport.temporary = temporary;
    await fs.writeFile(path.join(output, 'fixture-proof-before-close.json'), JSON.stringify({
      ...(fixture?.proof() || { fixtureOnly: true, violations: ['MATERIAL_IMAGE_LOCAL_FIXTURE_NOT_STARTED'] }),
      socketBoundary: socketBoundary?.proof() || null }, null, 2) + '\n', { mode: 0o600 }).catch(() => { requestedExit ||= 1; });
    await fs.writeFile(path.join(output, 'cleanup.json'), JSON.stringify(cleanupReport, null, 2), { mode: 0o600 }).catch(() => { requestedExit ||= 1; });
    await bounded(mongoose.disconnect(), 5000).catch(() => {}); await bounded(client?.close(), 5000).catch(() => {});
    await bounded(fixture?.close(), 5000).catch(() => { requestedExit ||= 1; });
    // Keep the transport guard until every asynchronous close is done. There
    // must be no event-loop turn after restoration before the original exit.
    try {
      boundary?.restore(); socketBoundary?.restore();
      const socketProof = socketBoundary?.proof() || null;
      if (!socketProof?.restored || socketProof.connectCallsDenied !== 0 || socketProof.lookupResultsDenied !== 0) requestedExit ||= 1;
      writeFileSync(path.join(output, 'fixture-proof.json'), JSON.stringify({
        ...(fixture?.proof() || { fixtureOnly: true, violations: ['MATERIAL_IMAGE_LOCAL_FIXTURE_NOT_STARTED'] }),
        socketBoundary: socketProof }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    } catch { requestedExit ||= 1; }
    originalExit(requestedExit);
  }
}
process.exit = code => { void cleanup(code ?? process.exitCode ?? 0); };
installFatalCleanupHandlers(cleanup);
try {
  temporary = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'create-material-image-local-ui-'));
  await fs.writeFile(path.join(temporary, '.owned-material-image-local-ui'), runId, { flag: 'wx', mode: 0o600 });
  startupStage = 'qdrant_credential';
  qdrantKey = await readExecutionQdrantCredential({ repositoryRoot: root });
  startupStage = 'fixture_listen';
  fixture = await startMaterialImageLocalFixtureServer(run);
  startupStage = 'socket_boundary';
  socketBoundary = installWorkflowSocketBoundary({ profile: 'audio', fixturePort: Number(new URL(fixture.origin).port),
    onViolation: code => fixture.noteViolation(code) });
  boundary = installMaterialImageLocalLoopbackBoundary({ fixture, qdrantOrigin: vector.origin, qdrantKey, collection, appOrigin: 'http://localhost:8151' });
  client = new mongoose.mongo.MongoClient(mongo.href, { serverSelectionTimeoutMS: 5000, socketTimeoutMS: 5000 });
  await fs.writeFile(path.join(output, 'lifecycle.json'), JSON.stringify({ pid: process.pid, parentPID: process.ppid,
    fixturePort: Number(new URL(fixture.origin).port), appPort: 8151 }, null, 2), { mode: 0o600 });
  startupStage = 'mongo_connect'; await client.connect();
  const vectorNames = async stage => { startupStage = stage; const response = await fetch(new URL('/collections', vector),
    { headers: qdrantCredentialHeaders(qdrantKey), signal: AbortSignal.timeout(10000) });
    startupHTTPStatus = response.ok ? undefined : response.status;
    requireFixture(response.ok, 'MATERIAL_IMAGE_LOCAL_UI_BASELINE_VECTOR'); return (await response.json()).result.collections.map(item => item.name).sort(); };
  const before = await vectorNames('baseline_qdrant_first');
  startupStage = 'baseline_mongo_names';
  const databaseNames = (await client.db('admin').admin().listDatabases({ nameOnly: true })).databases.map(item => item.name).sort();
  const after = await vectorNames('baseline_qdrant_second');
  requireFixture(JSON.stringify(before) === JSON.stringify(after), 'MATERIAL_IMAGE_LOCAL_UI_BASELINE_CHANGED');
  baseline = { collectionNameHashes: hashNames(before), databaseNameHashes: hashNames(databaseNames), twoCollectionSnapshotsIdentical: true, recordChecksumsClaimed: false };
  await fs.writeFile(path.join(output, 'baseline-before.json'), JSON.stringify(baseline, null, 2), { mode: 0o600 });
  requireFixture(!databaseNames.includes(database) && !before.includes(collection), 'MATERIAL_IMAGE_LOCAL_UI_NAMESPACE_COLLISION');
  startupStage = 'namespace_probe';
  requireFixture(!await client.db(database).listCollections({}, { nameOnly: true }).hasNext(), 'MATERIAL_IMAGE_LOCAL_UI_DATABASE_COLLISION');
  const probe = await fetch(new URL('/collections/' + collection, vector), { headers: qdrantCredentialHeaders(qdrantKey), signal: AbortSignal.timeout(10000) });
  startupHTTPStatus = probe.status === 404 ? undefined : probe.status;
  requireFixture(probe.status === 404, 'MATERIAL_IMAGE_LOCAL_UI_COLLECTION_COLLISION');
  startupStage = 'namespace_claim';
  await client.db(database).collection('_owned_material_image_local_ui').insertOne({ _id: runId, syntheticOnly: true }); ownDatabase = true; ownCollection = true;
  startupStage = 'storage_preflight';
  const storage = path.join(temporary, 'h5p'), uploads = path.join(temporary, 'uploads');
  for (const directory of [storage, uploads]) await fs.mkdir(directory, { mode: 0o700 });
  const storageProbe = path.join(storage, randomUUID() + '.probe');
  await fs.writeFile(storageProbe, 'material-image-local-ui', { flag: 'wx', mode: 0o600 }); requireFixture(await fs.readFile(storageProbe, 'utf8') === 'material-image-local-ui', 'MATERIAL_IMAGE_LOCAL_UI_STORAGE_PREFLIGHT'); await fs.unlink(storageProbe);
  Object.assign(process.env, { NODE_ENV: 'test', PORT: '8151', FRONTEND_URL: 'http://localhost:8152', MONGODB_URI: mongo.href,
    SAML_AVAILABLE: 'false', AUTO_LOGIN_ENABLED: 'true', ADMIN_CWLS: 'material-image-local-ui-admin', SESSION_SECRET: randomUUID(),
    LTI_CLIENT_ID: '', H5P_STORAGE_ROOT: storage, UPLOAD_DIR: uploads, QDRANT_URL: vector.origin, QDRANT_API_KEY: qdrantKey,
    EMBEDDINGS_COLLECTION_NAME: collection, LLM_PROVIDER: 'openai', OPENAI_MODEL: 'gpt-4o-mini', OPENAI_API_KEY: 'material-image-local-ui-local-replay-only',
    OPENAI_API_ENDPOINT: fixture.origin + '/v1', EMBEDDINGS_PROVIDER: 'openai', EMBEDDINGS_MODEL: 'text-embedding-3-small',
    EMBEDDINGS_DIMENSIONS: '1536', EMBEDDINGS_API_KEY: 'material-image-local-ui-local-replay-only', EMBEDDINGS_API_ENDPOINT: fixture.origin + '/v1' });
  await fs.writeFile(path.join(output, 'isolation.json'), JSON.stringify({ runId, database, collection, temporary, fixtureOrigin: fixture.origin,
    modelFixtureOnly: true, fixtureMode: run.mode, realProviderAcceptance: false, imageStorageRoot: path.join(temporary, 'material-images'),
    trustedImageStorageOverride: true, externalProviderRequests: 0 }, null, 2), { mode: 0o600 });
  // The sole authorized execution credential was extracted separately; app
  // dotenv loads remain in this empty synthetic working directory.
  process.chdir(temporary);
  // Trusted QA storage configuration only; the real service, owner checks,
  // decoder, hash validation and all controller routes remain unchanged.
  const { FILE_CONFIG } = await import('../../routes/create/config/constants.js');
  requireFixture(path.isAbsolute(FILE_CONFIG.UPLOAD_PATH) && FILE_CONFIG.UPLOAD_PATH === uploads,
    'MATERIAL_IMAGE_LOCAL_UI_UPLOAD_CONFIG_FROZEN');
  const imageStore = (await import('../../routes/create/services/materialImageService.js')).default;
  requireFixture(imageStore.uploadRoot === uploads, 'MATERIAL_IMAGE_LOCAL_UI_UPLOAD_ROOT_MISMATCH');
  imageStore.storageRoot = path.join(temporary, 'material-images');
  await fs.writeFile(path.join(output, 'storage-binding.json'), JSON.stringify({
    uploadDirectory: uploads, uploadConfigMatches: true, imageStoreUploadRootMatches: true,
    imageStorageRoot: imageStore.storageRoot, configuredBeforeApplicationImport: true
  }, null, 2), { flag: 'wx', mode: 0o600 });
  const frozen = JSON.parse(await fs.readFile(path.join(output, 'frozen-input.json'), 'utf8'));
  requireFixture(JSON.stringify(frozen.parserTool) === JSON.stringify(await parserExecutableBinding()), 'MATERIAL_IMAGE_LOCAL_UI_PARSER_BINDING_CHANGED');
  await verifyParserOnPath({ searchPath: process.env.PATH, binding: frozen.parserTool });
  startupStage = 'sdk_transport';
  await import('openai/shims/web'); const require = createRequire(import.meta.url); require('openai/shims/web');
  const { default: OpenAI } = await import('openai'), OpenAICJS = require('openai');
  requireFixture(new OpenAI({ apiKey: 'synthetic-check' }).fetch === boundary.guarded
    && new OpenAICJS({ apiKey: 'synthetic-check' }).fetch === boundary.guarded, 'MATERIAL_IMAGE_LOCAL_UI_SDK_TRANSPORT');
  const listen = http.Server.prototype.listen;
  globalThis.setInterval = (...args) => { const handle = originalInterval(...args); appIntervals.add(handle); return handle; };
  http.Server.prototype.listen = function (...args) {
    if (String(args[0]) === '8151' && args[1] === '0.0.0.0') {
      args[1] = '127.0.0.1'; appServer = this;
      this.prependListener('request', (_req, response) => {
        activeResponses++; let done = false;
        const finish = () => { if (!done) { done = true; activeResponses--; } };
        response.once('finish', finish); response.once('close', finish);
      });
    }
    return listen.apply(this, args);
  };
  try { startupStage = 'application_import'; appImportStarted = true; await import('../../server.js'); appStarted = true; } finally { http.Server.prototype.listen = listen; }
  process.removeAllListeners('SIGTERM'); process.removeAllListeners('SIGINT');
  process.on('SIGTERM', () => { void cleanup(); }); process.on('SIGINT', () => { void cleanup(); });
  startupStage = 'bootstrap_wait';
  startupWork = (async () => {
    const [ragModule, queueModule, lumi] = await Promise.all([
      import('../../routes/create/services/ragService.js'), import('../../routes/create/services/jobQueueService.js'),
      import('../../routes/create/services/lumiService.js')]);
    const rag = ragModule.default, queue = queueModule.default;
    const readState = async () => {
      if (queue.agenda) {
        requireFixture(!startupAgenda || startupAgenda === queue.agenda, 'MATERIAL_IMAGE_LOCAL_UI_OPTIONAL_QUEUE_IDENTITY');
        startupAgenda = queue.agenda;
        if (startupAgenda._processInterval && startupAgenda._mdb === mongoose.connection.db) startupAgendaProcessingObserved = true;
      }
      return {
      mongoConnected: mongoose.connection.readyState === 1, mongoDatabase: mongoose.connection.name,
      ragReady: rag.isInitialized === true, ragCollection: rag.embeddingConfig?.collectionName,
      agendaInitialized: queue.isInitialized === true, agendaProcessing: !!queue.agenda?._processInterval,
      agendaMongoMatches: !!queue.agenda && queue.agenda._mdb === mongoose.connection.db,
      agendaCollection: !!queue.agenda?._collection, lumiEditor: !!lumi.getEditor(), lumiPlayer: !!lumi.getPlayer(),
      templateApproaches: (await client.db(database).collection('system_prompt_templates')
        .find({ isActive: true }, { projection: { approach: 1, _id: 0 }, maxTimeMS: 1000 }).toArray()).map(item => item.approach)
      };
    };
    startupState = await waitForApplicationBootstrap({ database, signal: startupAbort.signal, readState, onState: async state => {
      startupState = state;
      await fs.writeFile(path.join(output, 'startup-state.json'), JSON.stringify({ runId, safeBooleansOnly: true,
        state, optionalAgendaRequiredForTestedWorkflow: false }, null, 2), { mode: 0o600 });
    } });
    startupReady = true;
    startupStage = 'ready';
    await fs.writeFile(path.join(output, 'startup-ready.json'), JSON.stringify({ runId, actualBootstrapConfirmed: true,
      state: startupState, optionalAgendaRequiredForTestedWorkflow: false,
      optionalAgendaQualification: 'Initialized wrapper and own collection confirmed; processing may remain false. Tested material, durable normal and Studio paths do not dispatch Agenda jobs.',
      parserTool: frozen.parserTool }, null, 2), { flag: 'wx', mode: 0o600 });
  })();
  await startupWork;
} catch (error) {
  const failure = safeStartupFailure({ stage: startupStage, error, httpStatus: startupHTTPStatus });
  await fs.writeFile(path.join(output, 'startup-failure.json'), JSON.stringify({ ...failure, appStarted, appImportStarted,
    ownDatabase, ownCollection }, null, 2), { flag: 'wx', mode: 0o600 }).catch(() => {});
  console.error('Error: MaterialImageLocal isolated startup failed at ' + failure.stage + ' [' + failure.code + ']');
  await cleanup(1);
}
