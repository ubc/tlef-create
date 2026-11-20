import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { afterEach, expect, test } from '@jest/globals';
import { parseBatch14NamespaceArgs, buildBatch14Baseline, validateBatch14Baseline, assertBatch14NamespaceSnapshot,
  validateBatch14BrowserReceipt, validateBatch14LiveReceipt, collectBatch14Receipts } from '../../../../scripts/h5p-batch14-namespace-audit.mjs';
import { validateMultimediaChoiceLiveBaseline } from '../../../../scripts/h5p-live-multimedia-choice-smoke.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const collections = Array.from({ length: 54 }, (_, index) => `unrelated-preexisting-${index}`), databases = ['admin', 'local', 'existing-course'];
const baseline = { batch: 13, readOnly: true, freshProbe: true, collectionCount: 54, databaseCount: 3,
  collectionNameHashes: collections.map(hash), databaseNameHashes: databases.map(hash), twoCollectionSnapshotsIdentical: true,
  apiPortClosed: true, frontendPortClosed: true };
const ports = { api: 'closed', frontend: 'closed' };
const build = overrides => buildBatch14Baseline({ baseline, collectionsBefore: collections, collectionsAfter: [...collections].reverse(), databases, ports, ...overrides });
const runId = 'a'.repeat(32), directory = `h5p-live-multimedia-choice-${runId}`;
const live = { runId, syntheticOnly: true, namespace: `create_live_multimedia_${runId}`, collection: `create-live-multimedia-choice-${runId}`,
  allocatedRoot: path.join(os.tmpdir(), `create-live-multimedia-choice-${runId}-abcDEF`), plan: { batch: 14, type: 'multimedia-choice', syntheticOnly: true } };
const browser = { runId: '1234abcd', databaseName: 'tlef-create-e2e-1234abcd', collectionName: 'create-e2e-materials-1234abcd', storageRoot: path.join(os.tmpdir(), 'create-e2e-h5p-abcDEF') };
const roots = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))); });

test.each([[], ['--plan'], ['--baseline-only'], ['--execute']].map(args => [args]))('accepts exactly one explicit audit mode: %j', args => {
  expect(parseBatch14NamespaceArgs(args).mode).toBe(args[0] || '--plan');
});
test.each([['--execute', '--baseline-only'], ['--plan', '--plan'], ['--delete'], ['../outside'], ['--output=anything']].map(args => [args]))('refuses unrecognized or conflicting args before any connection: %j', args => {
  expect(() => parseBatch14NamespaceArgs(args)).toThrow('UNKNOWN_ARGUMENT');
});
test('actual CLI defaults to plan without network, environment-file loading or provider execution', () => {
  const command = path.resolve('../../scripts/h5p-batch14-namespace-audit.mjs');
  const result = spawnSync(process.execPath, [command], { encoding: 'utf8', env: { PATH: process.env.PATH, QDRANT_URL: 'not-a-url', MONGODB_URI: 'forbidden' } });
  expect(result.status).toBe(0); const value = JSON.parse(result.stdout);
  expect(value).toMatchObject({ batch: 14, readOnly: true, defaultMode: 'plan-only', removesResources: false, planReadsEnvironmentFile: false });
  expect(result.stdout).not.toContain('forbidden'); expect(result.stderr).toBe('');
});
test('fresh baseline exactly matches the actual bounded-provider preflight contract', () => {
  const value = build(); expect(validateMultimediaChoiceLiveBaseline(value)).toBe(value);
  expect(value).toMatchObject({ batch: 14, freshProbe: true, baselineNameHashesUnchanged: true, deletedResources: false, recordChecksumClaimed: false });
});
test.each([
  { collectionsAfter: [...collections.slice(1), 'same-count-foreign'] },
  { collectionsBefore: collections.slice(1) },
  { databases: ['admin', 'local', 'same-count-foreign'] },
  { ports: { api: 'open', frontend: 'closed' } },
  { ports: { api: 'closed', frontend: 'unknown' } },
  { baseline: { ...baseline, batch: 12 } },
  { baseline: { ...baseline, freshProbe: false } }
])('refuses baseline drift or a non-closed port: %j', change => { expect(() => build(change)).toThrow(); });
test('refuses duplicate namespace names and duplicate hash evidence', () => {
  expect(() => assertBatch14NamespaceSnapshot([...collections.slice(1), collections[1]], baseline.collectionNameHashes, 'VECTOR')).toThrow('INVALID_NAMESPACE_NAMES');
  expect(() => validateBatch14Baseline({ ...build(), collectionNameHashes: Array(54).fill(hash('one')) })).toThrow('INVALID_BATCH14_BASELINE');
});
test('accepts only the new exact live allocation type, synthetic sentinel scope and temporary path', () => {
  expect(validateBatch14LiveReceipt(live, directory)).toMatchObject({ kind: 'live', runId, databaseName: live.namespace, allocatedRoot: live.allocatedRoot });
  expect(validateBatch14BrowserReceipt(browser)).toMatchObject({ kind: 'browser', runId: browser.runId });
});
test.each([
  { syntheticOnly: false }, { namespace: 'tlef-create' }, { collection: 'quiz-materials' },
  { namespace: `create_live_find_hotspot_${runId}` }, { plan: { batch: 13, type: 'multimedia-choice', syntheticOnly: true } },
  { plan: { batch: 14, type: 'memory-game', syntheticOnly: true } },
  { allocatedRoot: path.join(os.tmpdir(), 'create-live-multimedia-choice-wrong-abcDEF') },
  { allocatedRoot: `/outside/create-live-multimedia-choice-${runId}-abcDEF` }
])('refuses forged or cross-batch live receipt binding: %j', change => {
  expect(() => validateBatch14LiveReceipt({ ...live, ...change }, directory)).toThrow('INVALID_BATCH14_LIVE_RECEIPT');
});
test('refuses another batch/run directory and malformed browser allocation before service access', () => {
  expect(() => validateBatch14LiveReceipt(live, `h5p-live-image-pair-${runId}`)).toThrow('INVALID_BATCH14_LIVE_RECEIPT');
  expect(() => validateBatch14BrowserReceipt({ ...browser, storageRoot: '/tmp/outside/name' })).toThrow('INVALID_BATCH14_BROWSER_RECEIPT');
  expect(() => validateBatch14BrowserReceipt({ ...browser, runId: 12345678, databaseName: 'tlef-create-e2e-12345678', collectionName: 'create-e2e-materials-12345678' })).toThrow('INVALID_BATCH14_BROWSER_RECEIPT');
});
test('discovers only Batch14 folder receipts and current multimedia live prefixes; ignores earlier accepted batches', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'create-b14-audit-test-')); roots.push(root);
  for (const folder of ['output/h5p-ai-batch14/browser-first-2026-10-15', 'output/h5p-ai-batch13/browser-fourth-2026-10-15', `output/${directory}`, `output/h5p-live-image-pair-${runId}`]) await fs.mkdir(path.join(root, folder), { recursive: true });
  await fs.writeFile(path.join(root, 'output/h5p-ai-batch14/browser-first-2026-10-15/isolation.json'), JSON.stringify({ ...browser, cleanup: { success: true } }));
  await fs.writeFile(path.join(root, `output/${directory}/allocation-receipt.json`), JSON.stringify({ ...live, cleanup: { success: true } }));
  const values = await collectBatch14Receipts({ projectRoot: root }); expect(values).toHaveLength(2);
  expect(values.map(value => value.kind).sort()).toEqual(['browser', 'live']);
  expect(values.every(value => value.cleanup === undefined)).toBe(true);
});
