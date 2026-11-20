import dotenv from 'dotenv';
import fs from 'node:fs/promises';
import { rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { installFatalCleanupHandlers } from './e2e-exit-cleanup.mjs';

dotenv.config({ quiet: true });

const runId = randomUUID().slice(0, 8);

function withE2EDatabase(uri) {
  const parsed = new URL(uri);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) {
    throw new Error('E2E requires a local MongoDB instance.');
  }
  const currentName = parsed.pathname.replace(/^\//, '') || 'tlef-create';
  parsed.pathname = `/${currentName.replace(/-e2e(?:-.*)?$/, '')}-e2e-${runId}`;
  return parsed.toString();
}

const sourceMongoUri = process.env.E2E_MONGODB_URI || process.env.MONGODB_URI;
if (!sourceMongoUri) {
  throw new Error('E2E requires E2E_MONGODB_URI or MONGODB_URI');
}

const e2eMongoUri = withE2EDatabase(sourceMongoUri);
const databaseName = new URL(e2eMongoUri).pathname.replace(/^\//, '');
if (!databaseName.toLowerCase().includes('e2e')) {
  throw new Error(`Refusing to run E2E against non-E2E database: ${databaseName}`);
}

const qdrant = new URL(process.env.QDRANT_URL || 'http://localhost:6333');
if (!['localhost', '127.0.0.1', '[::1]'].includes(qdrant.hostname)) {
  throw new Error('E2E requires a local Qdrant instance.');
}
const collectionName = `create-e2e-materials-${runId}`;
const qdrantHeaders = process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {};
const collectionUrl = new URL(`/collections/${collectionName}`, qdrant);
// Refuse a namespace collision before registering any destructive cleanup.
const client = new mongoose.mongo.MongoClient(e2eMongoUri);
try {
  await client.connect();
  if (await client.db(databaseName).listCollections({}, { nameOnly: true }).hasNext()) {
    throw new Error('The allocated E2E database already exists; refusing to reuse it.');
  }
} finally { await client.close(); }
const collectionProbe = await fetch(collectionUrl, { headers: qdrantHeaders, signal: AbortSignal.timeout(10000) });
if (collectionProbe.status !== 404) {
  throw new Error(collectionProbe.ok ? 'The allocated E2E collection already exists; refusing to reuse it.'
    : `Qdrant E2E preflight failed (${collectionProbe.status}).`);
}

Object.assign(process.env, {
  NODE_ENV: 'test',
  PORT: '8051',
  FRONTEND_URL: 'http://localhost:8092',
  MONGODB_URI: e2eMongoUri,
  SAML_AVAILABLE: 'false',
  AUTO_LOGIN_ENABLED: 'true',
  ADMIN_CWLS: 'e2e-admin',
  SESSION_SECRET: process.env.E2E_SESSION_SECRET || 'local-e2e-session-secret',
  LTI_CLIENT_ID: ''
});
const testH5PStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'create-e2e-h5p-'));
process.env.H5P_STORAGE_ROOT = testH5PStorage;
process.env.UPLOAD_DIR = path.join(testH5PStorage, 'uploads');
await fs.mkdir(process.env.UPLOAD_DIR, { recursive: true });
// Remove only the directory allocated by this process, never configured storage.
process.once('exit', () => rmSync(testH5PStorage, { recursive: true, force: true }));
process.env.EMBEDDINGS_COLLECTION_NAME = collectionName;
await fs.mkdir('test-results', { recursive: true });
await fs.writeFile('test-results/e2e-isolation.json', JSON.stringify({ runId, databaseName, collectionName, storageRoot: testH5PStorage }, null, 2));

let cleaning = false;
let requestedExitCode = 0;
const originalExit = process.exit.bind(process);
async function cleanup(exitCode = 0) {
  if (exitCode) requestedExitCode = Number(exitCode) || 1;
  if (cleaning) return;
  cleaning = true;
  let cleanupFailed = false;
  const cleanupClient = new mongoose.mongo.MongoClient(e2eMongoUri, { serverSelectionTimeoutMS: 5000 });
  try {
    // Database startup and late signal handlers can close the application's
    // connection first. Use a separate client for the exact allocated database.
    await cleanupClient.connect();
    await cleanupClient.db(databaseName).dropDatabase();
  } catch {
    cleanupFailed = true;
    console.error('E2E database cleanup failed; inspect the saved isolation receipt.');
  } finally { await cleanupClient.close().catch(() => {}); }
  try {
    const response = await fetch(collectionUrl, { method: 'DELETE', headers: qdrantHeaders, signal: AbortSignal.timeout(10000) });
    if (!response.ok && response.status !== 404) {
      cleanupFailed = true;
      console.error('E2E collection cleanup failed:', response.status);
    }
  } catch {
    cleanupFailed = true;
    console.error('E2E collection cleanup failed; inspect the saved isolation receipt.');
  }
  finally {
    await mongoose.disconnect().catch(() => {});
    rmSync(testH5PStorage, { recursive: true, force: true });
    originalExit(requestedExitCode || (cleanupFailed ? 1 : 0));
  }
}
// Application modules can exit asynchronously after import, including database
// connection failure and late SIGINT handlers. Always finish test cleanup first.
process.exit = exitCode => { void cleanup(exitCode ?? process.exitCode ?? 0); };
installFatalCleanupHandlers(cleanup);
try {
  const { installModelFixture } = await import('./e2e-model-fixture.mjs');
  await installModelFixture();
  await import('../server.js');
} catch (error) {
  console.error('E2E startup did not finish:', error.code || error.name);
  await cleanup(1);
}
// The normal server exits immediately on signals. Test shutdown first removes
// only the uniquely allocated database, collection and temporary upload files.
process.removeAllListeners('SIGTERM');
process.removeAllListeners('SIGINT');
process.on('SIGTERM', () => { void cleanup(); });
process.on('SIGINT', () => { void cleanup(); });
