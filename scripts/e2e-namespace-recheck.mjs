// Read-only receipt-scoped QA service audit. It never removes a namespace.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import net from 'node:net';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
dotenv.config({ quiet: true });
const [directoryArg, phase] = process.argv.slice(2), directory = path.resolve(directoryArg || '');
if (!directory.startsWith(path.resolve('output') + path.sep) || !['before', 'after'].includes(phase)) throw new Error('Choose an output subdirectory and before/after phase.');
const destination = path.join(directory, `service-audit-${phase}.json`);
try { await fs.access(destination); throw new Error('Preserve the existing audit; select a fresh report directory.'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const base = new URL(process.env.QDRANT_URL || 'http://localhost:6333');
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) throw new Error('Local Qdrant required.');
const get = suffix => fetch(new URL(suffix, base), { headers: process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {}, signal: AbortSignal.timeout(10000) });
const health = await get('/healthz'), list = await get('/collections');
if (health.status !== 200 || !list.ok) throw new Error('Local Qdrant is unavailable.');
const collections = (await list.json()).result.collections.map(item => item.name).sort();
const client = new mongoose.mongo.MongoClient('mongodb://127.0.0.1:27017/', { serverSelectionTimeoutMS: 10000 });
let databases;
try { await client.connect(); databases = (await client.db('admin').admin().listDatabases({ nameOnly: true })).databases.map(item => item.name).sort(); } finally { await client.close(); }
const hash = value => createHash('sha256').update(value).digest('hex');
const closed = port => new Promise(resolve => { const socket = net.connect({ host: '127.0.0.1', port }); socket.setTimeout(1000);
  socket.once('connect', () => { socket.destroy(); resolve(false); }); socket.once('error', () => resolve(true)); socket.once('timeout', () => { socket.destroy(); resolve(false); }); });
const result = { readOnly: true, observedAt: new Date().toISOString(), qdrantHealth: health.status, collectionCount: collections.length, databaseCount: databases.length,
  collectionNameHashes: collections.map(hash), databaseNameHashes: databases.map(hash), apiPortClosed: await closed(8051), frontendPortClosed: await closed(8092) };
if (phase === 'after') {
  const before = JSON.parse(await fs.readFile(path.join(directory, 'service-audit-before.json'), 'utf8'));
  result.preexistingCollectionsPreserved = before.collectionNameHashes.every(value => result.collectionNameHashes.includes(value));
  result.preexistingDatabasesPreserved = before.databaseNameHashes.every(value => result.databaseNameHashes.includes(value));
  result.collectionNamesUnchanged = JSON.stringify(before.collectionNameHashes) === JSON.stringify(result.collectionNameHashes);
  result.databaseNamesUnchanged = JSON.stringify(before.databaseNameHashes) === JSON.stringify(result.databaseNameHashes);
  result.unallocatedCollectionAdditions = result.collectionNameHashes.filter(value => !before.collectionNameHashes.includes(value));
  result.unallocatedDatabaseAdditions = result.databaseNameHashes.filter(value => !before.databaseNameHashes.includes(value));
  const receipt = JSON.parse(await fs.readFile(path.join(directory, 'isolation.json'), 'utf8'));
  if (!/^tlef-create-e2e-[a-f0-9]{8}$/.test(receipt.databaseName) || !/^create-e2e-materials-[a-f0-9]{8}$/.test(receipt.collectionName)
    || !path.basename(receipt.storageRoot).startsWith('create-e2e-h5p-')) throw new Error('Unexpected allocation receipt.');
  result.allocatedRunId = receipt.runId; result.allocatedDatabaseAbsent = !databases.includes(receipt.databaseName);
  result.allocatedCollectionAbsent = !collections.includes(receipt.collectionName);
  try { await fs.access(receipt.storageRoot); result.allocatedStorageAbsent = false; } catch (error) { if (error.code !== 'ENOENT') throw error; result.allocatedStorageAbsent = true; }
  result.success = result.preexistingCollectionsPreserved && result.preexistingDatabasesPreserved && result.allocatedDatabaseAbsent && result.allocatedCollectionAbsent && result.allocatedStorageAbsent && result.apiPortClosed && result.frontendPortClosed;
  if (!result.success) process.exitCode = 1;
}
await fs.mkdir(directory, { recursive: true }); await fs.writeFile(destination, JSON.stringify(result, null, 2));
const { collectionNameHashes, databaseNameHashes, ...summary } = result; console.log(JSON.stringify(summary, null, 2));
