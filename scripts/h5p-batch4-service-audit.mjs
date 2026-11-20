// Read-only local service preservation audit for isolated H5P Summary, Questionnaire, Timeline and Chart QA.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
require('dotenv').config({ path: path.join(root, '.env'), quiet: true });
const mongoose = require('mongoose');
const headers = process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {};
const base = new URL(process.env.QDRANT_URL || 'http://localhost:6333');
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) throw new Error('Local Qdrant required');
const get = suffix => fetch(new URL(suffix, base), { headers, signal: AbortSignal.timeout(10000) });
const health = await get('/healthz');
const list = await get('/collections');
if (!list.ok || health.status !== 200) throw new Error('Local Qdrant unavailable');
const collectionNames = (await list.json()).result.collections.map(item => item.name).sort();
const hash = value => createHash('sha256').update(value).digest('hex');
const client = new mongoose.mongo.MongoClient('mongodb://127.0.0.1:27017/', { serverSelectionTimeoutMS: 10000 });
let databaseNames;
try {
  await client.connect();
  databaseNames = (await client.db('admin').admin().listDatabases({ nameOnly: true })).databases.map(item => item.name).sort();
} finally { await client.close(); }
const after = process.argv.includes('--after');
const directory = path.join(root, 'output/h5p-ai-batch4');
fs.mkdirSync(directory, { recursive: true });
const result = { readOnlyServiceProbes: true, qdrantHealth: health.status, collectionCount: collectionNames.length,
  databaseCount: databaseNames.length, collectionNameHashes: collectionNames.map(hash), databaseNameHashes: databaseNames.map(hash) };
if (after) {
  const before = JSON.parse(fs.readFileSync(path.join(directory, 'service-audit-before.json'), 'utf8'));
  result.preexistingCollectionNamesPreserved = before.collectionNameHashes.every(value => result.collectionNameHashes.includes(value));
  result.preexistingDatabaseNamesPreserved = before.databaseNameHashes.every(value => result.databaseNameHashes.includes(value));
  result.collectionNamesUnchanged = JSON.stringify(before.collectionNameHashes) === JSON.stringify(result.collectionNameHashes);
  result.databaseNamesUnchanged = JSON.stringify(before.databaseNameHashes) === JSON.stringify(result.databaseNameHashes);
  result.unallocatedCollectionAdditions = result.collectionNameHashes.filter(value => !before.collectionNameHashes.includes(value));
  const receiptPath = path.join(root, 'test-results/e2e-isolation.json');
  if (fs.existsSync(receiptPath)) {
    const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
    if (!/^tlef-create-e2e-[a-f0-9]{8}$/.test(receipt.databaseName) || !/^create-e2e-materials-[a-f0-9]{8}$/.test(receipt.collectionName)) throw new Error('Unexpected receipt');
    result.browserRunId = receipt.runId;
    result.latestBrowserDatabaseAbsent = !databaseNames.includes(receipt.databaseName);
    result.latestBrowserCollectionAbsent = !collectionNames.includes(receipt.collectionName);
    result.latestTemporaryStorageAbsent = !fs.existsSync(receipt.storageRoot);
  }
}
if (!after && fs.existsSync(path.join(directory, 'service-audit-before.json'))) throw new Error('A baseline already exists. Use --after to compare against it without overwriting it.');
fs.writeFileSync(path.join(directory, `service-audit-${after ? 'after' : 'before'}.json`), JSON.stringify(result, null, 2));
const { collectionNameHashes, databaseNameHashes, ...safe } = result;
console.log(JSON.stringify(safe, null, 2));
// Other local work may add collections while this audit runs. Preserve that
// delta; only baseline loss or incomplete receipt cleanup fails this audit.
if (after && (!result.preexistingCollectionNamesPreserved || !result.preexistingDatabaseNamesPreserved || !result.latestBrowserDatabaseAbsent || !result.latestBrowserCollectionAbsent || !result.latestTemporaryStorageAbsent)) process.exitCode = 1;
