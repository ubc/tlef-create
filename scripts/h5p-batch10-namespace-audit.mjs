// Read-only receipt-owned namespace audit. Plan-only until explicitly executed.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assert = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
const hash = value => createHash('sha256').update(value).digest('hex');
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const sorted = values => [...values].sort();
const safeError = error => ({ code: /^[A-Z][A-Z0-9_]{1,79}$/.test(error?.code || '') ? error.code : 'NAMESPACE_AUDIT_FAILED' });
const names = value => {
  assert(Array.isArray(value) && value.every(item => typeof item === 'string' && item.length > 0)
    && new Set(value).size === value.length, 'INVALID_NAMESPACE_NAMES');
  return sorted(value);
};
export const BATCH10_NAMESPACE_AUDIT_PLAN = Object.freeze({
  batch: 10, defaultMode: 'plan-only', readOnly: true, removesResources: false,
  baseline: 'output/h5p-ai-batch10/browser-first-2026-10-14/service-audit-before.json',
  baselineCollections: 55, baselineDatabases: 3,
  browserReceipts: 'output/h5p-ai-batch10/browser-*/isolation.json',
  liveReceipts: 'output/h5p-live-image-hotspots-<32hex>/allocation-receipt.json',
  liveDatabasePrefix: 'create_live_image_hotspots_', liveCollectionPrefix: 'create-live-image-hotspots-',
  reads: ['local Qdrant collection names and exact receipt-owned descriptors', 'local Mongo listDatabases(nameOnly)',
    'receipt-owned temporary directory existence', 'loopback ports8051/8092'],
  requiredEvidence: ['strict receipts before connecting', 'current absence independent of cleanup claimed flags',
    'exact unchanged baseline name hashes', 'all receipt-owned namespaces absent', 'ports closed'],
  limits: ['No record checksums or collection-content audit.', 'The preexisting extra collection remains untouched.',
    'Run after browser/provider scope cleanup; concurrent namespace changes fail exact snapshot verification.']
});
export function validateLiveRunDirectory(value, { root = projectRoot } = {}) {
  assert(typeof value === 'string' && value.length > 0, 'INVALID_LIVE_RUN');
  const source = path.resolve(root, value), match = /^h5p-live-image-hotspots-([a-f0-9]{32})$/.exec(path.basename(source));
  assert(path.dirname(source) === path.join(root, 'output') && match, 'INVALID_LIVE_RUN');
  return { source, runId: match[1] };
}
export function parseBatch10NamespaceAuditArgs(args, options = {}) {
  assert(Array.isArray(args) && args.every(value => typeof value === 'string'), 'INVALID_ARGUMENTS');
  const flags = args.filter(value => value.startsWith('--'));
  assert(flags.every(value => ['--plan', '--execute'].includes(value)) && new Set(flags).size === flags.length
    && !(flags.includes('--plan') && flags.includes('--execute')), 'UNKNOWN_ARGUMENT');
  const liveRuns = args.filter(value => !value.startsWith('--')).map(value => validateLiveRunDirectory(value, options).source);
  assert(new Set(liveRuns).size === liveRuns.length, 'DUPLICATE_LIVE_RUN');
  return { execute: flags.includes('--execute'), liveRuns };
}
export function validateBrowserIsolationReceipt(receipt, { temporaryDirectory = os.tmpdir() } = {}) {
  assert(receipt && typeof receipt === 'object' && !Array.isArray(receipt) && typeof receipt.runId === 'string'
    && /^[a-f0-9]{8}$/.test(receipt.runId)
    && receipt.databaseName === 'tlef-create-e2e-' + receipt.runId
    && receipt.collectionName === 'create-e2e-materials-' + receipt.runId
    && typeof receipt.storageRoot === 'string'
    && path.dirname(path.resolve(receipt.storageRoot)) === path.resolve(temporaryDirectory)
    && /^create-e2e-h5p-[A-Za-z0-9]{6}$/.test(path.basename(receipt.storageRoot)), 'INVALID_BROWSER_RECEIPT');
  return { kind: 'browser', runId: receipt.runId, databaseName: receipt.databaseName,
    collectionName: receipt.collectionName, allocatedRoot: path.resolve(receipt.storageRoot) };
}
export function validateImageHotspotsAllocationReceipt(receipt, source, options = {}) {
  const run = validateLiveRunDirectory(source, options), temporaryDirectory = options.temporaryDirectory || os.tmpdir();
  assert(receipt && typeof receipt === 'object' && !Array.isArray(receipt)
    && receipt.syntheticOnly === true && receipt.runId === run.runId
    && receipt.namespace === 'create_live_image_hotspots_' + run.runId
    && receipt.collection === 'create-live-image-hotspots-' + run.runId
    && typeof receipt.allocatedRoot === 'string'
    && path.dirname(path.resolve(receipt.allocatedRoot)) === path.resolve(temporaryDirectory)
    && new RegExp('^create-live-image-hotspots-' + run.runId + '-[A-Za-z0-9]{6}$').test(path.basename(receipt.allocatedRoot))
    && receipt.plan?.type === 'image-hotspots' && receipt.plan?.syntheticOnly === true, 'INVALID_LIVE_ALLOCATION');
  return { kind: 'live', runId: run.runId, databaseName: receipt.namespace,
    collectionName: receipt.collection, allocatedRoot: path.resolve(receipt.allocatedRoot) };
}
export function validateBatch10Baseline(value) {
  assert(value?.readOnly === true && value.collectionCount === 55 && value.databaseCount === 3
    && Array.isArray(value.collectionNameHashes) && value.collectionNameHashes.length === 55
    && Array.isArray(value.databaseNameHashes) && value.databaseNameHashes.length === 3
    && [...value.collectionNameHashes, ...value.databaseNameHashes].every(item => typeof item === 'string' && /^[a-f0-9]{64}$/.test(item))
    && new Set(value.collectionNameHashes).size === 55 && new Set(value.databaseNameHashes).size === 3, 'INVALID_BATCH10_BASELINE');
  return value;
}
async function readJSON(filename) {
  const stat = await fs.lstat(filename); assert(stat.isFile() && !stat.isSymbolicLink(), 'RECEIPT_MUST_BE_REGULAR_FILE');
  return JSON.parse(await fs.readFile(filename, 'utf8'));
}
const exists = async filename => {
  try { await fs.lstat(filename); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
};
export async function collectBatch10NamespaceReceipts({ root = projectRoot, liveRuns = [], temporaryDirectory = os.tmpdir() } = {}) {
  const directory = path.join(root, 'output/h5p-ai-batch10'), entries = await fs.readdir(directory, { withFileTypes: true }), receipts = [];
  for (const entry of entries) {
    const receiptPath = entry.isDirectory() && entry.name.startsWith('browser-') ? path.join(directory, entry.name, 'isolation.json')
      : entry.isFile() && entry.name.endsWith('-isolation.json') ? path.join(directory, entry.name) : null;
    if (receiptPath && await exists(receiptPath)) receipts.push({ ...validateBrowserIsolationReceipt(await readJSON(receiptPath), { temporaryDirectory }),
      receiptPath: path.relative(root, receiptPath) });
  }
  const output = path.join(root, 'output'), automatic = (await fs.readdir(output, { withFileTypes: true }))
    .filter(entry => entry.isDirectory() && /^h5p-live-image-hotspots-[a-f0-9]{32}$/.test(entry.name)).map(entry => path.join(output, entry.name));
  for (const candidate of [...new Set([...automatic, ...liveRuns])].sort()) {
    const source = validateLiveRunDirectory(candidate, { root }).source;
    const stat = await fs.lstat(source); assert(stat.isDirectory() && !stat.isSymbolicLink(), 'LIVE_RUN_MUST_BE_REGULAR_DIRECTORY');
    const receiptPath = path.join(source, 'allocation-receipt.json');
    receipts.push({ ...validateImageHotspotsAllocationReceipt(await readJSON(receiptPath), source, { root, temporaryDirectory }),
      receiptPath: path.relative(root, receiptPath) });
  }
  assert(receipts.length > 0 && receipts.length <= 100, 'NO_ALLOCATED_NAMESPACE_RECEIPTS');
  const unique = new Map();
  for (const receipt of receipts) {
    const key = receipt.kind + ':' + receipt.runId, previous = unique.get(key);
    if (previous) assert(previous.databaseName === receipt.databaseName && previous.collectionName === receipt.collectionName
      && previous.allocatedRoot === receipt.allocatedRoot, 'CONFLICTING_NAMESPACE_RECEIPTS');
    else unique.set(key, receipt);
  }
  return [...unique.values()];
}
export function buildBatch10NamespaceAuditResult({ baseline, collectionNames, databaseNames, receipts, observations, ports }) {
  validateBatch10Baseline(baseline);
  const collectionHashes = names(collectionNames).map(hash), databaseHashes = names(databaseNames).map(hash);
  assert(Array.isArray(receipts) && receipts.length > 0 && observations?.length === receipts.length, 'NAMESPACE_OBSERVATIONS_MISSING');
  const namespaces = receipts.map((receipt, index) => {
    const current = observations[index];
    assert(current?.runId === receipt.runId && current.kind === receipt.kind
      && typeof current.temporaryStorageExists === 'boolean' && Array.isArray(current.additionalAllocatedRoots)
      && current.additionalAllocatedRoots.every(value => typeof value === 'string')
      && Number.isInteger(current.collectionDescriptorStatus), 'NAMESPACE_OBSERVATION_INVALID');
    return { kind: receipt.kind, runId: receipt.runId, receiptPath: receipt.receiptPath,
      databaseAbsent: !databaseNames.includes(receipt.databaseName),
      collectionAbsent: !collectionNames.includes(receipt.collectionName),
      collectionDescriptorAbsent: current.collectionDescriptorStatus === 404,
      temporaryStorageAbsent: !current.temporaryStorageExists && current.additionalAllocatedRoots.length === 0,
      additionalAllocatedRootCount: current.additionalAllocatedRoots.length,
      allocationSentinel: current.allocationSentinel };
  });
  const result = { readOnly: true, observedAt: new Date().toISOString(), collectionCount: collectionHashes.length, databaseCount: databaseHashes.length,
    baseline: BATCH10_NAMESPACE_AUDIT_PLAN.baseline,
    currentCollectionNameHashes: collectionHashes, currentDatabaseNameHashes: databaseHashes,
    preexistingCollectionNamesPreserved: baseline.collectionNameHashes.every(value => collectionHashes.includes(value)),
    preexistingDatabaseNamesPreserved: baseline.databaseNameHashes.every(value => databaseHashes.includes(value)),
    preexistingCollectionNamesUnchanged: same(sorted(baseline.collectionNameHashes), sorted(collectionHashes)),
    preexistingDatabaseNamesUnchanged: same(sorted(baseline.databaseNameHashes), sorted(databaseHashes)),
    unallocatedCollectionAdditions: collectionHashes.filter(value => !baseline.collectionNameHashes.includes(value)),
    unallocatedDatabaseAdditions: databaseHashes.filter(value => !baseline.databaseNameHashes.includes(value)),
    removedCollectionNameHashes: baseline.collectionNameHashes.filter(value => !collectionHashes.includes(value)),
    removedDatabaseNameHashes: baseline.databaseNameHashes.filter(value => !databaseHashes.includes(value)),
    portObservations: ports, apiPortClosed: ports?.api === 'closed', frontendPortClosed: ports?.frontend === 'closed', namespaces,
    cleanupClaimedFlagsUsedAsProof: false, deletedResources: false,
    limits: ['Name hashes do not prove unchanged preexisting record checksums.', 'The extra baseline collection is preserved without attributing or altering it.'] };
  result.success = result.preexistingCollectionNamesUnchanged && result.preexistingDatabaseNamesUnchanged && result.apiPortClosed && result.frontendPortClosed
    && namespaces.every(entry => entry.databaseAbsent && entry.collectionAbsent && entry.collectionDescriptorAbsent && entry.temporaryStorageAbsent);
  return result;
}
export const observePort = port => new Promise(resolve => {
  const socket = net.createConnection({ host: '127.0.0.1', port }); let settled = false;
  const finish = value => { if (settled) return; settled = true; socket.destroy(); resolve(value); };
  socket.once('connect', () => finish('open'));
  socket.once('error', error => finish(error.code === 'ECONNREFUSED' ? 'closed' : 'unknown'));
  socket.setTimeout(2000, () => finish('unknown'));
});
export async function runBatch10NamespaceAudit({ liveRuns = [], root = projectRoot } = {}) {
  // Receipt validation finishes before env reads or any connection.
  const receipts = await collectBatch10NamespaceReceipts({ root, liveRuns });
  const baseline = validateBatch10Baseline(await readJSON(path.join(root, BATCH10_NAMESPACE_AUDIT_PLAN.baseline)));
  const { default: dotenv } = await import('dotenv'); dotenv.config({ path: path.join(root, '.env'), quiet: true });
  const base = new URL(process.env.QDRANT_URL || 'http://localhost:6333');
  assert(['http:', 'https:'].includes(base.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), 'LOCAL_QDRANT_REQUIRED');
  const headers = process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {};
  const get = suffix => fetch(new URL(suffix, base), { method: 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(10000) });
  const response = await get('/collections'); assert(response.ok, 'QDRANT_UNAVAILABLE');
  const collectionNames = names((await response.json())?.result?.collections?.map(entry => entry.name));
  const { MongoClient } = await import('mongodb');
  const client = new MongoClient('mongodb://127.0.0.1:27017/', { serverSelectionTimeoutMS: 10000 }); let databaseNames;
  try {
    await client.connect();
    databaseNames = names((await client.db('admin').admin().listDatabases({ nameOnly: true })).databases.map(entry => entry.name));
  } finally { await client.close(); }
  const temporaryNames = await fs.readdir(os.tmpdir());
  const observations = await Promise.all(receipts.map(async receipt => {
    const descriptor = await get('/collections/' + encodeURIComponent(receipt.collectionName));
    assert(descriptor.ok || descriptor.status === 404, 'QDRANT_DESCRIPTOR_UNAVAILABLE');
    const temporaryStorageExists = await exists(receipt.allocatedRoot);
    let allocationSentinel = receipt.kind === 'live' ? 'allocated directory absent' : 'browser receipt';
    if (receipt.kind === 'live' && temporaryStorageExists) {
      try {
        const sentinel = await readJSON(path.join(receipt.allocatedRoot, '_liveqa_owner.json'));
        allocationSentinel = sentinel.syntheticOnly === true && sentinel.runId === receipt.runId
          && sentinel.namespace === receipt.databaseName && sentinel.collection === receipt.collectionName ? 'matches live allocation' : 'mismatch';
      } catch { allocationSentinel = 'unavailable'; }
    }
    return { kind: receipt.kind, runId: receipt.runId, collectionDescriptorStatus: descriptor.status, temporaryStorageExists, allocationSentinel,
      additionalAllocatedRoots: receipt.kind === 'live' ? temporaryNames.filter(name => name.startsWith('create-live-image-hotspots-' + receipt.runId + '-')) : [] };
  }));
  const [api, frontend] = await Promise.all([observePort(8051), observePort(8092)]);
  const result = buildBatch10NamespaceAuditResult({ baseline, collectionNames, databaseNames, receipts, observations, ports: { api, frontend } });
  const directory = path.join(root, 'output/h5p-ai-batch10'), attemptId = randomUUID().replaceAll('-', '');
  result.attemptId = attemptId;
  // Preserve each observation before updating the selected latest report.
  await fs.writeFile(path.join(directory, 'namespace-cleanup-audit-' + attemptId + '.json'), JSON.stringify(result, null, 2));
  await fs.writeFile(path.join(directory, 'namespace-cleanup-audit.json'), JSON.stringify(result, null, 2));
  return result;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = parseBatch10NamespaceAuditArgs(process.argv.slice(2));
    const result = args.execute ? await runBatch10NamespaceAudit(args) : { ...BATCH10_NAMESPACE_AUDIT_PLAN, explicitLiveRuns: args.liveRuns.map(source => path.basename(source)) };
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    process.exitCode = args.execute && !result.success ? 1 : 0;
  } catch (error) {
    process.stdout.write(JSON.stringify({ readOnly: true, success: false, ...safeError(error) }) + '\n'); process.exitCode = 1;
  }
}
