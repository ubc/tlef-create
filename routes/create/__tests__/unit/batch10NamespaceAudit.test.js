import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { afterEach, expect, test } from '@jest/globals';
import { BATCH10_NAMESPACE_AUDIT_PLAN, parseBatch10NamespaceAuditArgs, validateLiveRunDirectory,
  validateBrowserIsolationReceipt, validateImageHotspotsAllocationReceipt, validateBatch10Baseline,
  collectBatch10NamespaceReceipts, buildBatch10NamespaceAuditResult } from '../../../../scripts/h5p-batch10-namespace-audit.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const script = path.join(projectRoot, 'scripts/h5p-batch10-namespace-audit.mjs');
const hash = value => createHash('sha256').update(value).digest('hex');
const roots = [], browserId = 'bf5a0fab', liveId = 'a'.repeat(32);
const browserReceipt = temporaryDirectory => ({ runId: browserId, databaseName: 'tlef-create-e2e-' + browserId,
  collectionName: 'create-e2e-materials-' + browserId, storageRoot: path.join(temporaryDirectory, 'create-e2e-h5p-ABC123') });
const liveReceipt = temporaryDirectory => ({ runId: liveId, namespace: 'create_live_image_hotspots_' + liveId,
  collection: 'create-live-image-hotspots-' + liveId, allocatedRoot: path.join(temporaryDirectory, 'create-live-image-hotspots-' + liveId + '-ABC123'),
  syntheticOnly: true, plan: { type: 'image-hotspots', syntheticOnly: true } });
afterEach(async () => { await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))); });
test('default and explicit plan CLI are offline even when dotenv, socket and fetch would throw', () => {
  const preload = [
    'import { createRequire } from "node:module";',
    'const require=createRequire(' + JSON.stringify(path.join(projectRoot, 'package.json')) + ');',
    'require("dotenv").config=()=>{throw new Error("UNEXPECTED_ENV_READ")};',
    'globalThis.fetch=()=>{throw new Error("UNEXPECTED_FETCH")};',
    'require("node:net").Socket.prototype.connect=()=>{throw new Error("UNEXPECTED_SOCKET_CONNECT")};'
  ].join('\n');
  for (const args of [[], ['--plan'], ['--plan', 'output/h5p-live-image-hotspots-' + liveId]]) {
    const result = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(preload), script, ...args],
      { cwd: projectRoot, encoding: 'utf8', timeout: 10000,
        env: { ...process.env, QDRANT_URL: 'https://untrusted.example', MONGODB_URI: 'mongodb://untrusted.example/private' } });
    expect(result.status).toBe(0); expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toMatchObject({ ...BATCH10_NAMESPACE_AUDIT_PLAN,
      explicitLiveRuns: args.length > 1 ? ['h5p-live-image-hotspots-' + liveId] : [] });
  }
});
test.each([['--execute', '--plan'], ['--execute', '--unknown'], ['--plan', '--plan'], ['../private/run'],
  ['output/h5p-live-agamotto-' + liveId], ['output/h5p-live-image-hotspots-' + 'A'.repeat(32)]])
('invalid or ambiguous CLI input fails before env/network work: %j', args => {
  expect(() => parseBatch10NamespaceAuditArgs(args)).toThrow();
});
test('execution is explicit and duplicate live directories are refused', () => {
  const source = 'output/h5p-live-image-hotspots-' + liveId;
  expect(parseBatch10NamespaceAuditArgs(['--execute', source])).toEqual({ execute: true, liveRuns: [path.join(projectRoot, source)] });
  expect(() => parseBatch10NamespaceAuditArgs([source, source])).toThrow('DUPLICATE_LIVE_RUN');
  expect(() => parseBatch10NamespaceAuditArgs(new String('--execute'))).toThrow('INVALID_ARGUMENTS');
});
test('strict current browser and typed live allocation receipts resolve only their declared local scope', () => {
  const temporaryDirectory = '/synthetic-temp', source = path.join(projectRoot, 'output/h5p-live-image-hotspots-' + liveId);
  expect(validateBrowserIsolationReceipt(browserReceipt(temporaryDirectory), { temporaryDirectory })).toEqual({
    kind: 'browser', runId: browserId, databaseName: 'tlef-create-e2e-' + browserId,
    collectionName: 'create-e2e-materials-' + browserId, allocatedRoot: temporaryDirectory + '/create-e2e-h5p-ABC123' });
  expect(validateImageHotspotsAllocationReceipt(liveReceipt(temporaryDirectory), source, { temporaryDirectory })).toEqual({
    kind: 'live', runId: liveId, databaseName: 'create_live_image_hotspots_' + liveId,
    collectionName: 'create-live-image-hotspots-' + liveId, allocatedRoot: temporaryDirectory + '/create-live-image-hotspots-' + liveId + '-ABC123' });
});
test.each(['id', 'database', 'collection', 'temp-root', 'temp-name', 'string-id'])
('browser receipt refuses forged %s', kind => {
  const receipt = browserReceipt('/synthetic-temp');
  if (kind === 'id') receipt.runId = 'different';
  if (kind === 'database') receipt.databaseName = 'tlef-create';
  if (kind === 'collection') receipt.collectionName = 'quiz-materials';
  if (kind === 'temp-root') receipt.storageRoot = '/arbitrary/create-e2e-h5p-ABC123';
  if (kind === 'temp-name') receipt.storageRoot = '/synthetic-temp/create-e2e-h5p-arbitrary-long-folder';
  if (kind === 'string-id') receipt.runId = new String(browserId);
  expect(() => validateBrowserIsolationReceipt(receipt, { temporaryDirectory: '/synthetic-temp' })).toThrow('INVALID_BROWSER_RECEIPT');
});
test.each(['synthetic-string', 'id', 'database', 'collection', 'temp-root', 'temp-name', 'type', 'plan-synthetic'])
('live allocation refuses forged %s', kind => {
  const receipt = liveReceipt('/synthetic-temp'), source = path.join(projectRoot, 'output/h5p-live-image-hotspots-' + liveId);
  if (kind === 'synthetic-string') receipt.syntheticOnly = 'true';
  if (kind === 'id') receipt.runId = 'b'.repeat(32);
  if (kind === 'database') receipt.namespace = 'create_live_agamotto_' + liveId;
  if (kind === 'collection') receipt.collection = 'create-live-memory-' + liveId;
  if (kind === 'temp-root') receipt.allocatedRoot = '/arbitrary/create-live-image-hotspots-' + liveId + '-ABC123';
  if (kind === 'temp-name') receipt.allocatedRoot = '/synthetic-temp/create-live-image-hotspots-' + liveId;
  if (kind === 'type') receipt.plan.type = 'agamotto';
  if (kind === 'plan-synthetic') receipt.plan.syntheticOnly = 'true';
  expect(() => validateImageHotspotsAllocationReceipt(receipt, source, { temporaryDirectory: '/synthetic-temp' })).toThrow('INVALID_LIVE_ALLOCATION');
});
test.each(['root', 'old-kind', 'bad-id', 'primitive'])
('live directory refuses %s without relying on an outcome report', kind => {
  const source = kind === 'root' ? '/arbitrary/h5p-live-image-hotspots-' + liveId : kind === 'old-kind'
    ? path.join(projectRoot, 'output/h5p-live-memory-' + liveId) : kind === 'bad-id'
      ? path.join(projectRoot, 'output/h5p-live-image-hotspots-short') : {};
  expect(() => validateLiveRunDirectory(source)).toThrow('INVALID_LIVE_RUN');
});
function resultFixture() {
  const collectionNames = Array.from({ length: 55 }, (_, index) => 'preexisting-collection-' + index);
  const databaseNames = ['admin', 'config', 'preexisting-db'];
  const baseline = { readOnly: true, collectionCount: 55, databaseCount: 3,
    collectionNameHashes: [...collectionNames].sort().map(hash), databaseNameHashes: [...databaseNames].sort().map(hash) };
  const receipts = [validateBrowserIsolationReceipt(browserReceipt('/synthetic-temp'), { temporaryDirectory: '/synthetic-temp' }),
    validateImageHotspotsAllocationReceipt(liveReceipt('/synthetic-temp'), path.join(projectRoot, 'output/h5p-live-image-hotspots-' + liveId), { temporaryDirectory: '/synthetic-temp' })];
  const observations = receipts.map(receipt => ({ kind: receipt.kind, runId: receipt.runId,
    collectionDescriptorStatus: 404, temporaryStorageExists: false, additionalAllocatedRoots: [], allocationSentinel: 'absent' }));
  return { baseline, collectionNames, databaseNames, receipts, observations, ports: { api: 'closed', frontend: 'closed' } };
}
test('exact55/3 baseline and independent present-time absence are required; report claimed cleanup flags are ignored', () => {
  const value = resultFixture(); value.receipts[1].cleanup = { mongoDatabaseDropped: true, vectorCollectionDropped: true };
  const result = buildBatch10NamespaceAuditResult(value);
  expect(result).toMatchObject({ success: true, collectionCount: 55, databaseCount: 3, cleanupClaimedFlagsUsedAsProof: false,
    preexistingCollectionNamesUnchanged: true, preexistingDatabaseNamesUnchanged: true, deletedResources: false });
  expect(result.currentCollectionNameHashes).toHaveLength(55);
  value.databaseNames.push(value.receipts[1].databaseName);
  expect(buildBatch10NamespaceAuditResult(value)).toMatchObject({ success: false, namespaces: [
    expect.anything(), expect.objectContaining({ databaseAbsent: false })] });
});
test.each(['collection', 'descriptor', 'temp', 'extra-temp', 'api-open', 'api-timeout', 'frontend-open', 'frontend-timeout',
  'added-collection', 'removed-collection', 'added-database', 'removed-database'])
('current %s blocks acceptance without deletion or baseline repair', kind => {
  const value = resultFixture();
  if (kind === 'collection') value.collectionNames.push(value.receipts[1].collectionName);
  if (kind === 'descriptor') value.observations[1].collectionDescriptorStatus = 200;
  if (kind === 'temp') value.observations[1].temporaryStorageExists = true;
  if (kind === 'extra-temp') value.observations[1].additionalAllocatedRoots = ['another-receipt-owned-root'];
  if (kind === 'api-open') value.ports.api = 'open';
  if (kind === 'api-timeout') value.ports.api = 'unknown';
  if (kind === 'frontend-open') value.ports.frontend = 'open';
  if (kind === 'frontend-timeout') value.ports.frontend = 'unknown';
  if (kind === 'added-collection') value.collectionNames.push('unattributed-added-collection');
  if (kind === 'removed-collection') value.collectionNames.pop();
  if (kind === 'added-database') value.databaseNames.push('unattributed-added-db');
  if (kind === 'removed-database') value.databaseNames.pop();
  expect(buildBatch10NamespaceAuditResult(value)).toMatchObject({ success: false, deletedResources: false });
  expect(value.collectionNames).not.toContain('repaired-or-deleted');
});
test.each(['old54', 'missing-hash', 'duplicate', 'private-name', 'not-read-only'])
('baseline refuses %s substitution', kind => {
  const value = resultFixture().baseline;
  if (kind === 'old54') value.collectionCount = 54;
  if (kind === 'missing-hash') value.databaseNameHashes.pop();
  if (kind === 'duplicate') value.collectionNameHashes[0] = value.collectionNameHashes[1];
  if (kind === 'private-name') value.collectionNameHashes[0] = 'actual-private-name';
  if (kind === 'not-read-only') value.readOnly = false;
  expect(() => validateBatch10Baseline(value)).toThrow('INVALID_BATCH10_BASELINE');
});
async function fileFixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'batch10-namespace-audit-unit-')); roots.push(root);
  const directory = path.join(root, 'output/h5p-ai-batch10'), browser = path.join(directory, 'browser-first-2026-10-14');
  const live = path.join(root, 'output/h5p-live-image-hotspots-' + liveId);
  await fs.mkdir(browser, { recursive: true }); await fs.mkdir(live, { recursive: true });
  await fs.writeFile(path.join(browser, 'isolation.json'), JSON.stringify(browserReceipt(os.tmpdir())));
  await fs.writeFile(path.join(live, 'allocation-receipt.json'), JSON.stringify(liveReceipt(os.tmpdir())));
  return { root, directory, browser, live };
}
test('discovers actual allocated browser/live receipt files without loading outcome cleanup flags or unrelated runs', async () => {
  const value = await fileFixture();
  await fs.mkdir(path.join(value.root, 'output/h5p-live-agamotto-' + liveId));
  await fs.writeFile(path.join(value.live, 'report.json'), 'deliberately-not-read-private-outcome');
  const receipts = await collectBatch10NamespaceReceipts({ root: value.root, liveRuns: [value.live] });
  expect(receipts).toHaveLength(2); expect(receipts.map(value => value.kind)).toEqual(['browser', 'live']);
  expect(receipts.every(receipt => !Object.hasOwn(receipt, 'cleanup'))).toBe(true);
});
test('a missing allocation receipt fails closed instead of silently ignoring a discovered live scope', async () => {
  const value = await fileFixture(); await fs.unlink(path.join(value.live, 'allocation-receipt.json'));
  await expect(collectBatch10NamespaceReceipts({ root: value.root })).rejects.toMatchObject({ code: 'ENOENT' });
});
test('direct receipt discovery validates an explicit path before even inspecting a non-output directory', async () => {
  const value = await fileFixture();
  await expect(collectBatch10NamespaceReceipts({ root: value.root, liveRuns: ['/outside/h5p-live-image-hotspots-' + liveId] }))
    .rejects.toMatchObject({ code: 'INVALID_LIVE_RUN' });
});
test('a symlink live directory cannot redirect receipt reads outside the explicit output scope', async () => {
  const value = await fileFixture(), fake = path.join(value.root, 'output/h5p-live-image-hotspots-' + 'b'.repeat(32));
  await fs.symlink(value.live, fake);
  await expect(collectBatch10NamespaceReceipts({ root: value.root, liveRuns: [fake] })).rejects.toMatchObject({ code: 'LIVE_RUN_MUST_BE_REGULAR_DIRECTORY' });
});
test('contradictory copies of the same browser receipt fail instead of hiding a leftover directory', async () => {
  const value = await fileFixture();
  const receipt = browserReceipt(os.tmpdir()); receipt.storageRoot = path.join(os.tmpdir(), 'create-e2e-h5p-OTHER1');
  await fs.writeFile(path.join(value.directory, 'copy-isolation.json'), JSON.stringify(receipt));
  await expect(collectBatch10NamespaceReceipts({ root: value.root })).rejects.toMatchObject({ code: 'CONFLICTING_NAMESPACE_RECEIPTS' });
});
