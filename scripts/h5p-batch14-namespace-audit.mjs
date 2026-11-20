// Read-only and plan-only by default. Never creates or removes service data.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assert = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
const hash = value => createHash('sha256').update(value).digest('hex');
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const sourceBaseline = 'output/h5p-ai-batch13/service-baseline-current.json';
const currentBaseline = 'output/h5p-ai-batch14/service-baseline-current.json';
export const BATCH14_NAMESPACE_AUDIT_PLAN = Object.freeze({ batch: 14, defaultMode: 'plan-only', readOnly: true,
  removesResources: false, planReadsEnvironmentFile: false, sourceBaseline, currentBaseline,
  executionConfiguration: 'Quiet local dotenv configuration supplies only the Qdrant API key; endpoints stay fixed at local6333/27017. No configuration or credentials are written or printed.',
  collectionCount: 54, databaseCount: 3, appPorts: [8051, 8092],
  modes: { '--baseline-only': 'Fresh two-Qdrant-snapshot/Mongo-name/port verification against the frozen previous baseline.',
    '--execute': 'Independent current absence of all strictly receipt-owned Batch14 browser/live allocations.' },
  liveDirectoryPrefix: 'h5p-live-multimedia-choice-', liveDatabasePrefix: 'create_live_multimedia_',
  liveCollectionPrefix: 'create-live-multimedia-choice-',
  nativeStorage: 'Native/private Lumi files are inside their browser/live allocated storage root; offline player artifacts are not database allocations.',
  limits: ['Names and absence do not prove unchanged preexisting record checksums.',
    'Cleanup-reported flags never establish current absence.', 'Run while no app/provider allocation is active.'] });

export function parseBatch14NamespaceArgs(args) {
  assert(Array.isArray(args) && args.every(value => typeof value === 'string') && args.length <= 1
    && (args.length === 0 || ['--plan', '--baseline-only', '--execute'].includes(args[0])), 'UNKNOWN_ARGUMENT');
  return { mode: args[0] || '--plan' };
}
const names = value => {
  assert(Array.isArray(value) && value.every(item => typeof item === 'string' && item.length > 0)
    && new Set(value).size === value.length, 'INVALID_NAMESPACE_NAMES');
  return [...value].sort();
};
export function validateBatch14Baseline(value, batch = 14) {
  assert(value?.batch === batch && value.readOnly === true && value.freshProbe === true
    && value.collectionCount === 54 && value.databaseCount === 3 && value.twoCollectionSnapshotsIdentical === true
    && value.apiPortClosed === true && value.frontendPortClosed === true
    && [value.collectionNameHashes, value.databaseNameHashes].every((items, index) => Array.isArray(items)
      && items.length === (index === 0 ? 54 : 3) && new Set(items).size === items.length
      && items.every(item => typeof item === 'string' && /^[a-f0-9]{64}$/.test(item))), 'INVALID_BATCH14_BASELINE');
  return value;
}
export function assertBatch14NamespaceSnapshot(current, expected, lane) {
  assert(['VECTOR', 'DATABASE'].includes(lane), 'INVALID_NAMESPACE_LANE');
  assert(Array.isArray(expected) && expected.every(value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value))
    && new Set(expected).size === expected.length, 'INVALID_BASELINE_HASHES');
  assert(same(names(current).map(hash).sort(), [...expected].sort()), `${lane}_BASELINE_SNAPSHOT_CHANGED`);
}
export function buildBatch14Baseline({ baseline, collectionsBefore, collectionsAfter, databases, ports, observedAt = new Date().toISOString() }) {
  validateBatch14Baseline(baseline, 13);
  assertBatch14NamespaceSnapshot(collectionsBefore, baseline.collectionNameHashes, 'VECTOR');
  assertBatch14NamespaceSnapshot(collectionsAfter, baseline.collectionNameHashes, 'VECTOR');
  assertBatch14NamespaceSnapshot(databases, baseline.databaseNameHashes, 'DATABASE');
  assert(same(names(collectionsBefore), names(collectionsAfter)), 'COLLECTION_SNAPSHOTS_CHANGED');
  assert(ports?.api === 'closed' && ports.frontend === 'closed', 'APPLICATION_PORTS_NOT_CLOSED');
  return validateBatch14Baseline({ batch: 14, readOnly: true, freshProbe: true, observedAt, sourceBaseline,
    collectionCount: collectionsAfter.length, databaseCount: databases.length,
    collectionNameHashes: names(collectionsAfter).map(hash), databaseNameHashes: names(databases).map(hash),
    twoCollectionSnapshotsIdentical: true, baselineNameHashesUnchanged: true,
    apiPortClosed: true, frontendPortClosed: true, portObservations: ports,
    deletedResources: false, recordChecksumClaimed: false, cleanupClaimedFlagsUsedAsProof: false });
}
export function validateBatch14BrowserReceipt(receipt, { temporaryDirectory = os.tmpdir() } = {}) {
  assert(receipt && typeof receipt.runId === 'string' && /^[a-f0-9]{8}$/.test(receipt.runId) && receipt.databaseName === `tlef-create-e2e-${receipt.runId}`
    && receipt.collectionName === `create-e2e-materials-${receipt.runId}` && typeof receipt.storageRoot === 'string'
    && path.dirname(path.resolve(receipt.storageRoot)) === path.resolve(temporaryDirectory)
    && /^create-e2e-h5p-[A-Za-z0-9]{6}$/.test(path.basename(receipt.storageRoot)), 'INVALID_BATCH14_BROWSER_RECEIPT');
  return { kind: 'browser', runId: receipt.runId, databaseName: receipt.databaseName,
    collectionName: receipt.collectionName, allocatedRoot: path.resolve(receipt.storageRoot) };
}
export function validateBatch14LiveReceipt(receipt, directory, { temporaryDirectory = os.tmpdir() } = {}) {
  const match = /^h5p-live-multimedia-choice-([a-f0-9]{32})$/.exec(directory);
  assert(typeof directory === 'string' && match && receipt?.runId === match[1] && receipt.syntheticOnly === true && receipt.plan?.batch === 14
    && receipt.plan?.type === 'multimedia-choice' && receipt.plan?.syntheticOnly === true
    && receipt.namespace === `create_live_multimedia_${match[1]}`
    && receipt.collection === `create-live-multimedia-choice-${match[1]}` && typeof receipt.allocatedRoot === 'string'
    && path.dirname(path.resolve(receipt.allocatedRoot)) === path.resolve(temporaryDirectory)
    && new RegExp(`^create-live-multimedia-choice-${match[1]}-[A-Za-z0-9]{6}$`).test(path.basename(receipt.allocatedRoot)),
  'INVALID_BATCH14_LIVE_RECEIPT');
  return { kind: 'live', runId: receipt.runId, databaseName: receipt.namespace,
    collectionName: receipt.collection, allocatedRoot: path.resolve(receipt.allocatedRoot) };
}
async function readJSON(filename) {
  const stat = await fs.lstat(filename); assert(stat.isFile() && !stat.isSymbolicLink(), 'REGULAR_RECEIPT_REQUIRED');
  return JSON.parse(await fs.readFile(filename, 'utf8'));
}
const exists = async filename => {
  try { await fs.lstat(filename); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
};
export async function collectBatch14Receipts({ projectRoot = root, temporaryDirectory = os.tmpdir() } = {}) {
  const directory = path.join(projectRoot, 'output/h5p-ai-batch14'), receipts = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    if (!/^browser-[a-z0-9-]+$/.test(entry.name)) continue;
    assert(entry.isDirectory() && !entry.isSymbolicLink(), 'REGULAR_BROWSER_DIRECTORY_REQUIRED');
    const filename = path.join(directory, entry.name, 'isolation.json');
    if (await exists(filename)) receipts.push({ ...validateBatch14BrowserReceipt(await readJSON(filename), { temporaryDirectory }),
      receiptPath: path.relative(projectRoot, filename) });
  }
  for (const entry of await fs.readdir(path.join(projectRoot, 'output'), { withFileTypes: true })) {
    if (!/^h5p-live-multimedia-choice-[a-f0-9]{32}$/.test(entry.name)) continue;
    assert(entry.isDirectory() && !entry.isSymbolicLink(), 'REGULAR_LIVE_DIRECTORY_REQUIRED');
    const filename = path.join(projectRoot, 'output', entry.name, 'allocation-receipt.json');
    receipts.push({ ...validateBatch14LiveReceipt(await readJSON(filename), entry.name, { temporaryDirectory }),
      receiptPath: path.relative(projectRoot, filename) });
  }
  assert(receipts.length > 0 && receipts.length <= 100, 'OWN_ALLOCATION_RECEIPTS_REQUIRED');
  const unique = new Map();
  for (const receipt of receipts) {
    const key = `${receipt.kind}:${receipt.runId}`, previous = unique.get(key);
    if (previous) assert(same({ ...previous, receiptPath: '' }, { ...receipt, receiptPath: '' }), 'CONFLICTING_RECEIPTS');
    else unique.set(key, receipt);
  }
  return [...unique.values()];
}
export const observeBatch14Port = port => new Promise(resolve => {
  const socket = net.createConnection({ host: '127.0.0.1', port }); let settled = false;
  const done = value => { if (!settled) { settled = true; socket.destroy(); resolve(value); } };
  socket.once('connect', () => done('open'));
  socket.once('error', error => done(error.code === 'ECONNREFUSED' ? 'closed' : 'unknown'));
  socket.setTimeout(2000, () => done('unknown'));
});
async function localObservers() {
  const base = new URL('http://127.0.0.1:6333');
  let key = process.env.QDRANT_API_KEY;
  if (!key) {
    const { default: dotenv } = await import('dotenv');
    const configured = {};
    dotenv.config({ path: path.join(root, '.env'), quiet: true, processEnv: configured });
    key = configured.QDRANT_API_KEY;
  }
  const headers = key ? { 'api-key': key } : {};
  const get = suffix => fetch(new URL(suffix, base), { method: 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(10000) });
  const collections = async () => {
    const response = await get('/collections'); assert(response.ok, 'QDRANT_UNAVAILABLE');
    return names((await response.json())?.result?.collections?.map(item => item.name));
  };
  const databases = async () => {
    const { MongoClient } = await import('mongodb');
    const client = new MongoClient('mongodb://127.0.0.1:27017/', { serverSelectionTimeoutMS: 10000 });
    try { await client.connect(); return names((await client.db('admin').admin().listDatabases({ nameOnly: true })).databases.map(item => item.name)); }
    finally { await client.close(); }
  };
  return { get, collections, databases };
}
export async function runBatch14Baseline({ projectRoot = root } = {}) {
  const baseline = validateBatch14Baseline(await readJSON(path.join(projectRoot, sourceBaseline)), 13);
  const observers = await localObservers(), collectionsBefore = await observers.collections(), databases = await observers.databases();
  const [api, frontend] = await Promise.all([observeBatch14Port(8051), observeBatch14Port(8092)]);
  const collectionsAfter = await observers.collections();
  return buildBatch14Baseline({ baseline, collectionsBefore, collectionsAfter, databases, ports: { api, frontend } });
}
export async function runBatch14NamespaceAudit({ projectRoot = root } = {}) {
  // Strict receipts and the frozen baseline are checked before connecting.
  const receipts = await collectBatch14Receipts({ projectRoot });
  const baseline = validateBatch14Baseline(await readJSON(path.join(projectRoot, currentBaseline)));
  const observers = await localObservers(), collectionNames = await observers.collections(), databaseNames = await observers.databases();
  assertBatch14NamespaceSnapshot(collectionNames, baseline.collectionNameHashes, 'VECTOR');
  assertBatch14NamespaceSnapshot(databaseNames, baseline.databaseNameHashes, 'DATABASE');
  const temporaryNames = await fs.readdir(os.tmpdir()), namespaces = [];
  for (const receipt of receipts) {
    const response = await observers.get(`/collections/${encodeURIComponent(receipt.collectionName)}`);
    assert(response.ok || response.status === 404, 'COLLECTION_DESCRIPTOR_UNAVAILABLE');
    const rootPresent = await exists(receipt.allocatedRoot);
    let allocationSentinel = receipt.kind === 'live' ? 'allocated directory absent' : 'browser receipt';
    if (receipt.kind === 'live' && rootPresent) {
      try {
        const sentinel = await readJSON(path.join(receipt.allocatedRoot, '_liveqa_owner.json'));
        allocationSentinel = sentinel.runId === receipt.runId && sentinel.namespace === receipt.databaseName
          && sentinel.collection === receipt.collectionName && sentinel.type === 'multimedia-choice'
          && sentinel.syntheticOnly === true ? 'matches exact live allocation' : 'mismatch';
      } catch { allocationSentinel = 'unavailable'; }
    }
    namespaces.push({ kind: receipt.kind, runId: receipt.runId, receiptPath: receipt.receiptPath,
      databaseAbsent: !databaseNames.includes(receipt.databaseName), collectionAbsent: !collectionNames.includes(receipt.collectionName),
      collectionDescriptorAbsent: response.status === 404, allocatedTemporaryRootAbsent: !rootPresent, allocationSentinel,
      additionalAllocatedRootCount: receipt.kind === 'live'
        ? temporaryNames.filter(name => name.startsWith(`create-live-multimedia-choice-${receipt.runId}-`)).length : 0 });
  }
  const [api, frontend] = await Promise.all([observeBatch14Port(8051), observeBatch14Port(8092)]);
  const secondCollections = await observers.collections();
  assertBatch14NamespaceSnapshot(secondCollections, baseline.collectionNameHashes, 'VECTOR');
  const success = api === 'closed' && frontend === 'closed' && namespaces.every(item => item.databaseAbsent
    && item.collectionAbsent && item.collectionDescriptorAbsent && item.allocatedTemporaryRootAbsent && item.additionalAllocatedRootCount === 0);
  return { batch: 14, readOnly: true, observedAt: new Date().toISOString(), baseline: currentBaseline, success,
    collectionCount: collectionNames.length, databaseCount: databaseNames.length,
    currentCollectionNameHashes: collectionNames.map(hash), currentDatabaseNameHashes: databaseNames.map(hash),
    twoCollectionSnapshotsIdentical: true, baselineNameHashesUnchanged: true, portObservations: { api, frontend },
    apiPortClosed: api === 'closed', frontendPortClosed: frontend === 'closed', namespaces,
    cleanupClaimedFlagsUsedAsProof: false, deletedResources: false, recordChecksumClaimed: false };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let mode = '--plan';
  try {
    ({ mode } = parseBatch14NamespaceArgs(process.argv.slice(2)));
    if (mode === '--plan') process.stdout.write(`${JSON.stringify(BATCH14_NAMESPACE_AUDIT_PLAN, null, 2)}\n`);
    else {
      const report = mode === '--baseline-only' ? await runBatch14Baseline() : await runBatch14NamespaceAudit();
      const directory = path.join(root, 'output/h5p-ai-batch14'), attemptId = randomUUID().replaceAll('-', '');
      report.attemptId = attemptId;
      const stem = mode === '--baseline-only' ? 'service-baseline-current' : 'namespace-cleanup-audit';
      await fs.writeFile(path.join(directory, `${stem}-${attemptId}.json`), `${JSON.stringify(report, null, 2)}\n`);
      if (mode === '--baseline-only' || report.success) await fs.writeFile(path.join(directory, `${stem}.json`), `${JSON.stringify(report, null, 2)}\n`);
      process.stdout.write(`${JSON.stringify({ readOnly: true, mode, success: report.success ?? true, collectionCount: report.collectionCount,
        databaseCount: report.databaseCount, portsClosed: report.apiPortClosed && report.frontendPortClosed,
        allocatedScopes: report.namespaces?.length || 0, deletedResources: false, attemptId })}\n`);
      process.exitCode = report.success === false ? 1 : 0;
    }
  } catch (error) {
    const report = { batch: 14, readOnly: true, mode, success: false, observedAt: new Date().toISOString(), deletedResources: false,
      code: /^[A-Z][A-Z0-9_]{1,79}$/.test(error?.code || '') ? error.code : 'NAMESPACE_AUDIT_FAILED' };
    if (mode !== '--plan') {
      const filename = path.join(root, 'output/h5p-ai-batch14', `namespace-audit-failed-${randomUUID().replaceAll('-', '')}.json`);
      await fs.writeFile(filename, `${JSON.stringify(report, null, 2)}\n`);
    }
    process.stdout.write(`${JSON.stringify(report)}\n`); process.exitCode = 1;
  }
}
