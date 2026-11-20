// Opt-in test launcher. Production source is unchanged. Starting this file is
// execution and requires the separately reviewed source/SECOND-artifact plan.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { installFatalCleanupHandlers } from '../../scripts/e2e-exit-cleanup.mjs';
import { loadReplayRun, requireReplay, root } from './audioNarrationReplay.mjs';
import { startReplayServer, installLoopbackFetchBoundary } from './audioNarrationReplayServer.mjs';

requireReplay(process.env.CREATE_AUDIO_UI_EXECUTE === 'approved' && /^[a-f0-9]{32}$/u.test(process.env.CREATE_AUDIO_UI_RUN_ID || ''), 'AUDIO_UI_REVIEWED_EXECUTION_REQUIRED');
const run = await loadReplayRun();
const runId = process.env.CREATE_AUDIO_UI_RUN_ID, database = 'create_audio_ui_' + runId, collection = 'create-audio-ui-' + runId;
const mongo = new URL(process.env.CREATE_AUDIO_UI_MONGO || 'mongodb://127.0.0.1:27017/unused-audio-ui');
const vector = new URL(process.env.CREATE_AUDIO_UI_QDRANT || 'http://127.0.0.1:6333');
requireReplay(mongo.protocol === 'mongodb:' && ['localhost', '127.0.0.1', '[::1]'].includes(mongo.hostname)
  && !mongo.search && !mongo.hash && !mongo.username && !mongo.password, 'AUDIO_UI_LOCAL_MONGO_REQUIRED');
requireReplay(vector.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(vector.hostname)
  && !vector.search && !vector.hash && !vector.username && !vector.password, 'AUDIO_UI_LOCAL_VECTOR_REQUIRED');
mongo.pathname = '/' + database;
const output = path.join(root, 'output/h5p-audio-ui', runId); await fs.mkdir(output, { recursive: true, mode: 0o700 });
const temporary = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'create-audio-ui-'));
await fs.writeFile(path.join(temporary, '.owned-audio-ui'), runId, { flag: 'wx', mode: 0o600 });
const fixture = await startReplayServer(run);
const boundary = installLoopbackFetchBoundary({ fixture, qdrantOrigin: vector.origin, collection, appOrigin: 'http://localhost:8151' });
const client = new mongoose.mongo.MongoClient(mongo.href, { serverSelectionTimeoutMS: 5000 });
let ownDatabase = false, ownCollection = false, cleaning = false, requestedExit = 0, appStarted = false, appImportStarted = false, appServer, activeResponses = 0;
const appIntervals = new Set(), originalInterval = globalThis.setInterval;
const originalExit = process.exit.bind(process);
async function bounded(work, timeoutMs) {
  let timer;
  try { return await Promise.race([work, new Promise((_, reject) => { timer = setTimeout(() => reject(Error('AUDIO_UI_BOUNDED_WAIT')), timeoutMs); })]); }
  finally { clearTimeout(timer); }
}
async function preserveState(name) {
  if (!ownDatabase) return;
  const collections = ['questions', 'audionarrationgenerationreceipts', 'audiosynthesisreceipts', 'studioauthoringruns',
    'studioauthoringsessions', 'questiongenerationjobs', 'materials', 'quizzes'];
  const rows = await bounded(Promise.all(collections.map(async name => [name,
    await client.db(database).collection(name).find({}, { maxTimeMS: 3000 }).toArray()])), 5000);
  await fs.writeFile(path.join(output, name), JSON.stringify({ syntheticOnly: true, appStarted, appImportStarted,
    fixture: fixture.proof(), collections: Object.fromEntries(rows) }, null, 2), { mode: 0o600 });
}
async function cleanup(code = 0) {
  if (code) requestedExit = Number(code) || 1;
  if (cleaning) return; cleaning = true;
  let safeToRemove = false;
  const cleanupReport = { ownDatabase, ownCollection, safeToRemove: false, retainedForActiveWork: true,
    ownDatabaseDropped: false, ownCollectionDropped: false, ownTemporaryRemoved: false, externalProviderRequests: 0 };
  try {
    fixture.closeGate();
    appServer?.close(); appServer?.closeIdleConnections();
    await preserveState('app-state-before-cleanup.json');
    // A failed partial module import can leave asynchronous RAG/bootstrap work.
    // Its completion cannot be inferred from empty Run collections.
    requireReplay(!appImportStarted || appStarted, 'AUDIO_UI_PARTIAL_APP_IMPORT_UNCERTAIN');
    let rag, queue;
    if (appStarted) {
      const [authoring, { default: jobs }, { default: processor }, ragModule, queueModule] = await bounded(Promise.all([
        import('../../routes/create/services/authoring/authoringService.js'), import('../../routes/create/services/questionGenerationJobs.js'),
        import('../../routes/create/services/processingJobService.js'), import('../../routes/create/services/ragService.js'),
        import('../../routes/create/services/jobQueueService.js')]), 5000);
      rag = ragModule.default; queue = queueModule.default;
      const activeSessions = await client.db(database).collection('studioauthoringsessions').find({ activeRunId: { $ne: null } }).toArray();
      for (const session of activeSessions) await bounded(authoring.cancelAuthoringRun(String(session.owner), String(session._id), {
        requestId: 'audio-ui-cancel-' + runId, revision: session.revision }), 5000);
      await bounded(Promise.all([jobs.waitForIdle(), processor.stopProcessing()]), 20000);
    }
    const until = Date.now() + 20000;
    do {
      const [active, processing, normal] = ownDatabase ? await bounded(Promise.all([
        client.db(database).collection('studioauthoringruns').countDocuments({ status: { $in: ['running', 'queued', 'waiting'] } }, { maxTimeMS: 1000 }),
        client.db(database).collection('materials').countDocuments({ processingStatus: { $in: ['pending', 'processing'] } }, { maxTimeMS: 1000 }),
        client.db(database).collection('questiongenerationjobs').countDocuments({ active: true }, { maxTimeMS: 1000 })]), 3000) : [0, 0, 0];
      safeToRemove = activeResponses === 0 && !active && !processing && !normal
        && (!appStarted || rag.isInitialized === true && queue.isInitialized === true);
      if (safeToRemove) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    } while (Date.now() < until);
    await preserveState('app-state-final.json');
    requireReplay(safeToRemove, 'AUDIO_UI_WORKERS_OR_INITIALIZATION_NOT_DRAINED');
    if (queue) await bounded(queue.shutdown(), 5000);
    for (const handle of appIntervals) clearInterval(handle);
    if (safeToRemove && ownDatabase) {
      requireReplay((await client.db(database).collection('_owned_audio_ui').findOne({ _id: runId }))?.syntheticOnly === true, 'AUDIO_UI_DB_SENTINEL');
      await client.db(database).dropDatabase(); cleanupReport.ownDatabaseDropped = true;
    }
    if (safeToRemove && ownCollection) {
      const response = await fetch(new URL('/collections/' + collection, vector), { method: 'DELETE', signal: AbortSignal.timeout(10000) });
      requireReplay(response.ok || response.status === 404, 'AUDIO_UI_OWN_COLLECTION_CLEANUP');
      cleanupReport.ownCollectionDropped = true;
    }
    if (safeToRemove) {
      requireReplay(await fs.readFile(path.join(temporary, '.owned-audio-ui'), 'utf8') === runId, 'AUDIO_UI_TEMP_SENTINEL');
      process.chdir(root); await fs.rm(temporary, { recursive: true, force: true });
      cleanupReport.ownTemporaryRemoved = true;
    }
    Object.assign(cleanupReport, { safeToRemove, retainedForActiveWork: !safeToRemove });
    if (!safeToRemove) requestedExit ||= 1;
  } catch (error) { requestedExit ||= 1; cleanupReport.failure = /^[A-Z_]+$/u.test(error?.code || '') ? error.code : 'AUDIO_UI_DRAIN_UNCERTAIN'; }
  finally {
    for (const handle of appIntervals) clearInterval(handle); globalThis.setInterval = originalInterval;
    appServer?.closeAllConnections();
    if (!cleanupReport.ownTemporaryRemoved) cleanupReport.temporary = temporary;
    await fs.writeFile(path.join(output, 'fixture-proof.json'), JSON.stringify(fixture.proof(), null, 2) + '\n', { mode: 0o600 }).catch(() => { requestedExit ||= 1; });
    await fs.writeFile(path.join(output, 'cleanup.json'), JSON.stringify(cleanupReport, null, 2), { mode: 0o600 }).catch(() => { requestedExit ||= 1; });
    await bounded(mongoose.disconnect(), 5000).catch(() => {}); await bounded(client.close(), 5000).catch(() => {});
    await fixture.close().catch(() => {}); boundary.restore(); originalExit(requestedExit);
  }
}
process.exit = code => { void cleanup(code ?? process.exitCode ?? 0); };
installFatalCleanupHandlers(cleanup);
try {
  await fs.writeFile(path.join(output, 'lifecycle.json'), JSON.stringify({ pid: process.pid, parentPID: process.ppid,
    fixturePort: Number(new URL(fixture.origin).port), appPort: 8151 }, null, 2), { mode: 0o600 });
  await client.connect();
  requireReplay(!await client.db(database).listCollections({}, { nameOnly: true }).hasNext(), 'AUDIO_UI_DATABASE_COLLISION');
  const probe = await fetch(new URL('/collections/' + collection, vector), { signal: AbortSignal.timeout(10000) });
  requireReplay(probe.status === 404, 'AUDIO_UI_COLLECTION_COLLISION');
  await client.db(database).collection('_owned_audio_ui').insertOne({ _id: runId, syntheticOnly: true }); ownDatabase = true; ownCollection = true;
  const storage = path.join(temporary, 'h5p'), uploads = path.join(temporary, 'uploads');
  for (const directory of [storage, uploads]) await fs.mkdir(directory, { mode: 0o700 });
  const storageProbe = path.join(storage, randomUUID() + '.probe');
  await fs.writeFile(storageProbe, 'audio-ui', { flag: 'wx', mode: 0o600 }); requireReplay(await fs.readFile(storageProbe, 'utf8') === 'audio-ui', 'AUDIO_UI_STORAGE_PREFLIGHT'); await fs.unlink(storageProbe);
  Object.assign(process.env, { NODE_ENV: 'test', PORT: '8151', FRONTEND_URL: 'http://localhost:8152', MONGODB_URI: mongo.href,
    SAML_AVAILABLE: 'false', AUTO_LOGIN_ENABLED: 'true', ADMIN_CWLS: 'audio-ui-admin', SESSION_SECRET: randomUUID(),
    LTI_CLIENT_ID: '', H5P_STORAGE_ROOT: storage, UPLOAD_DIR: uploads, QDRANT_URL: vector.origin, QDRANT_API_KEY: '',
    EMBEDDINGS_COLLECTION_NAME: collection, LLM_PROVIDER: 'openai', OPENAI_MODEL: 'gpt-4o-mini', OPENAI_API_KEY: 'audio-ui-local-replay-only',
    OPENAI_API_ENDPOINT: fixture.origin + '/v1', EMBEDDINGS_PROVIDER: 'openai', EMBEDDINGS_MODEL: 'text-embedding-3-small',
    EMBEDDINGS_DIMENSIONS: '1536', EMBEDDINGS_API_KEY: 'audio-ui-local-replay-only', EMBEDDINGS_API_ENDPOINT: fixture.origin + '/v1' });
  await fs.writeFile(path.join(output, 'isolation.json'), JSON.stringify({ runId, database, collection, temporary, fixtureOrigin: fixture.origin,
    secondReportSHA256: run.reportSHA256, replayFiles: run.files, externalProviderRequests: 0 }, null, 2), { mode: 0o600 });
  // Avoid reading a repository .env. All app configuration above is synthetic.
  process.chdir(temporary);
  await import('openai/shims/web'); const require = createRequire(import.meta.url); require('openai/shims/web');
  const { default: OpenAI } = await import('openai'), OpenAICJS = require('openai');
  requireReplay(new OpenAI({ apiKey: 'synthetic-check' }).fetch === boundary.guarded
    && new OpenAICJS({ apiKey: 'synthetic-check' }).fetch === boundary.guarded, 'AUDIO_UI_SDK_TRANSPORT');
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
  try { appImportStarted = true; await import('../../server.js'); appStarted = true; } finally { http.Server.prototype.listen = listen; }
  process.removeAllListeners('SIGTERM'); process.removeAllListeners('SIGINT');
  process.on('SIGTERM', () => { void cleanup(); }); process.on('SIGINT', () => { void cleanup(); });
} catch { await cleanup(1); }
