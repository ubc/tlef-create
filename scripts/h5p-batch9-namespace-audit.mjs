// Read-only proof that every receipt-owned test namespace has been removed.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env'), quiet: true });
const directory = path.join(root, 'output/h5p-ai-batch9');
const assert = (value, code) => { if (!value) throw new Error(code); };
const hash = value => createHash('sha256').update(value).digest('hex');
const base = new URL(process.env.QDRANT_URL || 'http://localhost:6333');
assert(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), 'LOCAL_QDRANT_REQUIRED');
const headers = process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {};
const client = new mongoose.mongo.MongoClient('mongodb://127.0.0.1:27017/', { serverSelectionTimeoutMS: 10000 });
let names, databaseNames;
try {
  const [response] = await Promise.all([
    fetch(new URL('/collections', base), { headers, signal: AbortSignal.timeout(10000) }), client.connect()
  ]);
  assert(response.ok, 'QDRANT_UNAVAILABLE');
  names = (await response.json()).result.collections.map(entry => entry.name).sort();
  databaseNames = (await client.db('admin').admin().listDatabases({ nameOnly: true })).databases.map(entry => entry.name).sort();
} finally { await client.close(); }
const namespaces = new Map();
const receiptPaths = fs.readdirSync(directory).flatMap(name => {
  if (name.endsWith('-isolation.json')) return [path.join(directory, name)];
  const receiptPath = path.join(directory, name, 'isolation.json');
  return name.startsWith('browser-') && fs.existsSync(receiptPath) ? [receiptPath] : [];
});
for (const receiptPath of receiptPaths) {
  const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
  assert(/^[a-f0-9]{8}$/.test(receipt.runId)
    && receipt.databaseName === `tlef-create-e2e-${receipt.runId}`
    && receipt.collectionName === `create-e2e-materials-${receipt.runId}`
    && /^create-e2e-h5p-[\w-]+$/.test(path.basename(receipt.storageRoot)), 'INVALID_BROWSER_RECEIPT');
  namespaces.set(receipt.runId, { kind: 'browser', runId: receipt.runId,
    databaseAbsent: !databaseNames.includes(receipt.databaseName), collectionAbsent: !names.includes(receipt.collectionName),
    temporaryStorageAbsent: !fs.existsSync(receipt.storageRoot) });
}
const tempNames = fs.readdirSync(os.tmpdir());
for (const runDirectory of process.argv.slice(2)) {
  const source = path.resolve(runDirectory);
  const kind = /^h5p-live-(agamotto)-[a-f0-9]{32}$/.exec(path.basename(source))?.[1];
  assert(path.dirname(source) === path.join(root, 'output') && kind, 'INVALID_LIVE_RUN');
  const report = JSON.parse(fs.readFileSync(path.join(source, 'report.json'), 'utf8'));
  assert(report.syntheticOnly && report.plan?.type === 'agamotto' && /^[a-f0-9]{32}$/.test(report.runId)
    && path.basename(source) === `h5p-live-${kind}-${report.runId}`, 'INVALID_LIVE_RECEIPT');
  if (kind === 'agamotto') {
    const allocation = JSON.parse(fs.readFileSync(path.join(source, 'allocation-receipt.json'), 'utf8'));
    assert(allocation.syntheticOnly && allocation.runId === report.runId
      && allocation.namespace === `create_live_agamotto_${report.runId}`
      && allocation.collection === `create-live-agamotto-${report.runId}`
      && path.dirname(allocation.allocatedRoot) === os.tmpdir()
      && path.basename(allocation.allocatedRoot).startsWith(`create-live-agamotto-${report.runId}-`), 'INVALID_LIVE_ALLOCATION');
  }
  namespaces.set(report.runId, { kind: report.reviewOnly ? 'saved-review' : 'live', runId: report.runId,
    databaseAbsent: !databaseNames.includes(`create_live_${kind}_${report.runId}`),
    collectionAbsent: !names.includes(`create-live-${kind}-${report.runId}`),
    temporaryStorageAbsent: !tempNames.some(name => name.startsWith(`create-live-${kind}-${report.runId}-`)) });
}
assert(namespaces.size > 0, 'NO_ALLOCATED_NAMESPACE_RECEIPTS');
const before = JSON.parse(fs.readFileSync(path.join(directory, 'browser-first-2026-10-14', 'service-audit-before.json'), 'utf8'));
const portOpen = port => new Promise(resolve => {
  const socket = net.createConnection({ host: '127.0.0.1', port });
  const finish = value => { socket.destroy(); resolve(value); };
  socket.once('connect', () => finish(true));
  socket.once('error', () => finish(false));
  socket.setTimeout(2000, () => finish(false));
});
const [apiOpen, frontendOpen] = await Promise.all([portOpen(8051), portOpen(8092)]);
const result = { readOnly: true, collectionCount: names.length, databaseCount: databaseNames.length,
  preexistingCollectionNamesPreserved: before.collectionNameHashes.every(value => names.map(hash).includes(value)),
  preexistingDatabaseNamesPreserved: before.databaseNameHashes.every(value => databaseNames.map(hash).includes(value)),
  preexistingCollectionNamesUnchanged: JSON.stringify(before.collectionNameHashes) === JSON.stringify(names.map(hash)),
  preexistingDatabaseNamesUnchanged: JSON.stringify(before.databaseNameHashes) === JSON.stringify(databaseNames.map(hash)),
  unallocatedCollectionAdditions: names.map(hash).filter(value => !before.collectionNameHashes.includes(value)),
  apiPortClosed: !apiOpen, frontendPortClosed: !frontendOpen, namespaces: [...namespaces.values()] };
// Concurrent work may create unrelated collections. Never delete them merely
// to recreate a baseline count: require baseline preservation and exact receipt
// cleanup, and retain additions explicitly as an unresolved attribution limit.
result.success = result.preexistingCollectionNamesPreserved && result.preexistingDatabaseNamesPreserved && result.apiPortClosed
  && result.frontendPortClosed && result.namespaces.every(entry => entry.databaseAbsent && entry.collectionAbsent && entry.temporaryStorageAbsent);
fs.writeFileSync(path.join(directory, 'namespace-cleanup-audit.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exitCode = result.success ? 0 : 1;
