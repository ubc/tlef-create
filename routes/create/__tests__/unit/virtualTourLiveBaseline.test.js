import { createHash } from 'node:crypto';
import { expect, test } from '@jest/globals';
import { validateVirtualTourLiveBaseline, assertVirtualTourLiveSnapshot, virtualTourLiveDatabaseName } from '../../../../scripts/h5p-live-virtual-tour-smoke.mjs';
import { validateBatch18LiveReceipt } from '../../../../scripts/h5p-batch18-namespace-audit.mjs';
const hash = value => createHash('sha256').update(value).digest('hex');
const collections = Array.from({ length: 54 }, (_, index) => `synthetic-existing-${index}`);
const databases = ['synthetic-admin', 'synthetic-config', 'synthetic-local'];
const baseline = () => ({ batch: 18, readOnly: true, freshProbe: true, collectionCount: 54, databaseCount: 3, twoCollectionSnapshotsIdentical: true,
  apiPortClosed: true, frontendPortClosed: true, collectionNameHashes: collections.map(hash), databaseNameHashes: databases.map(hash) });
test('fresh audited baseline is accepted without reading course data or changing namespace names', () => {
  const value = baseline(); expect(validateVirtualTourLiveBaseline(value)).toBe(value);
  expect(() => assertVirtualTourLiveSnapshot([...collections].reverse(), value.collectionNameHashes, 'VECTOR')).not.toThrow();
  expect(() => assertVirtualTourLiveSnapshot(databases, value.databaseNameHashes, 'DATABASE')).not.toThrow();
});
test.each([{ batch: 12 }, { batch: 13 }, { batch: '18' }, { freshProbe: false }, { readOnly: false }, { collectionCount: 55 }, { databaseCount: 4 }, { apiPortClosed: false },
  { frontendPortClosed: false }, { twoCollectionSnapshotsIdentical: false }, { collectionNameHashes: [] }, { databaseNameHashes: null },
  { collectionNameHashes: Array(54).fill(hash('duplicate')) }])('invalid or unfrozen baseline refuses before live boundaries %#', change => {
  expect(() => validateVirtualTourLiveBaseline({ ...baseline(), ...change })).toThrow(expect.objectContaining({ code: 'INVALID_BATCH18_LIVE_BASELINE' }));
});
test.each([
  ['VECTOR', [...collections.slice(1), 'same-count-foreign-namespace'], baseline().collectionNameHashes],
  ['VECTOR', [...collections, 'extra-namespace'], baseline().collectionNameHashes],
  ['VECTOR', collections.slice(1), baseline().collectionNameHashes],
  ['VECTOR', Array(54).fill(collections[0]), baseline().collectionNameHashes],
  ['DATABASE', ['synthetic-admin', 'synthetic-config', 'replacement-db'], baseline().databaseNameHashes]
])('%s detects removed, added, replaced or duplicate names despite count-only similarities %#', (lane, names, hashes) => {
  expect(() => assertVirtualTourLiveSnapshot(names, hashes, lane)).toThrow(expect.objectContaining({ code: `${lane}_BASELINE_SNAPSHOT_CHANGED` }));
});
test('snapshot lane cannot be coerced or widened', () => {
  expect(() => assertVirtualTourLiveSnapshot(collections, baseline().collectionNameHashes, 'OTHER')).toThrow('INVALID_NAMESPACE_SNAPSHOT_LANE');
});
test('fresh Mongo namespace fits its name limit while preserving the complete 32-character ownership identity', () => {
  const runId = 'a'.repeat(32), namespace = virtualTourLiveDatabaseName(runId);
  expect(namespace).toBe(`create_live_virtual_tour_${runId}`);
  expect(Buffer.byteLength(namespace)).toBe(57); expect(Buffer.byteLength(namespace)).toBeLessThanOrEqual(63);
});
test.each(['a'.repeat(31), 'a'.repeat(33), 'g'.repeat(32), null, { toString: () => 'a'.repeat(32) }])('malformed namespace identity refuses before connecting %#', runId => {
  expect(() => virtualTourLiveDatabaseName(runId)).toThrow('INVALID_LIVE_RUN_ID');
});
test('actual B18 independent auditor accepts the exact allocation interface without namescope coercion', () => {
  const runId = 'a'.repeat(32), directory = `h5p-live-virtual-tour-${runId}`;
  const receipt = { runId, namespace: virtualTourLiveDatabaseName(runId),
    collection: `create-live-virtual-tour-${runId}`, allocatedRoot: `/synthetic-temp/create-live-virtual-tour-${runId}-Ab1234`,
    syntheticOnly: true, plan: { batch: 18, type: 'virtual-tour', syntheticOnly: true } };
  expect(validateBatch18LiveReceipt(receipt, directory, { temporaryDirectory: '/synthetic-temp' })).toEqual({ kind: 'live', runId,
    databaseName: receipt.namespace, collectionName: receipt.collection, allocatedRoot: receipt.allocatedRoot });
  expect(() => validateBatch18LiveReceipt({ ...receipt, namespace: `create_live_image_sequencing_${runId}` }, directory,
    { temporaryDirectory: '/synthetic-temp' })).toThrow('INVALID_BATCH18_LIVE_RECEIPT');
});
