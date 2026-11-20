import { createHash } from 'node:crypto';
import { expect, test } from '@jest/globals';
import os from 'node:os';
import path from 'node:path';
import { validateBatch19LiveReceipt, validateBatch19Baseline } from '../../../../scripts/h5p-batch19-namespace-audit.mjs';
import { validateInteractiveVideoLiveBaseline, assertInteractiveVideoLiveSnapshot, interactiveVideoLiveDatabaseName } from '../../../../scripts/h5p-live-interactive-video-smoke.mjs';
const hash = value => createHash('sha256').update(value).digest('hex');
const collections = Array.from({ length: 54 }, (_, index) => `synthetic-existing-${index}`);
const databases = ['synthetic-admin', 'synthetic-config', 'synthetic-local'];
const baseline = () => ({ batch: 19, readOnly: true, freshProbe: true, collectionCount: 54, databaseCount: 3, twoCollectionSnapshotsIdentical: true,
  apiPortClosed: true, frontendPortClosed: true, collectionNameHashes: collections.map(hash), databaseNameHashes: databases.map(hash) });
test('fresh audited baseline is accepted without reading course data or changing namespace names', () => {
  const value = baseline(); expect(validateInteractiveVideoLiveBaseline(value)).toBe(value);
  expect(() => assertInteractiveVideoLiveSnapshot([...collections].reverse(), value.collectionNameHashes, 'VECTOR')).not.toThrow();
  expect(() => assertInteractiveVideoLiveSnapshot(databases, value.databaseNameHashes, 'DATABASE')).not.toThrow();
});
test.each([{ batch: 12 }, { batch: 13 }, { batch: '19' }, { freshProbe: false }, { readOnly: false }, { collectionCount: 55 }, { databaseCount: 4 }, { apiPortClosed: false },
  { frontendPortClosed: false }, { twoCollectionSnapshotsIdentical: false }, { collectionNameHashes: [] }, { databaseNameHashes: null },
  { collectionNameHashes: Array(54).fill(hash('duplicate')) }])('invalid or unfrozen baseline refuses before live boundaries %#', change => {
  expect(() => validateInteractiveVideoLiveBaseline({ ...baseline(), ...change })).toThrow(expect.objectContaining({ code: 'INVALID_BATCH19_LIVE_BASELINE' }));
});
test.each([
  ['VECTOR', [...collections.slice(1), 'same-count-foreign-namespace'], baseline().collectionNameHashes],
  ['VECTOR', [...collections, 'extra-namespace'], baseline().collectionNameHashes],
  ['VECTOR', collections.slice(1), baseline().collectionNameHashes],
  ['VECTOR', Array(54).fill(collections[0]), baseline().collectionNameHashes],
  ['DATABASE', ['synthetic-admin', 'synthetic-config', 'replacement-db'], baseline().databaseNameHashes]
])('%s detects removed, added, replaced or duplicate names despite count-only similarities %#', (lane, names, hashes) => {
  expect(() => assertInteractiveVideoLiveSnapshot(names, hashes, lane)).toThrow(expect.objectContaining({ code: `${lane}_BASELINE_SNAPSHOT_CHANGED` }));
});
test('snapshot lane cannot be coerced or widened', () => {
  expect(() => assertInteractiveVideoLiveSnapshot(collections, baseline().collectionNameHashes, 'OTHER')).toThrow('INVALID_NAMESPACE_SNAPSHOT_LANE');
});
test('fresh Mongo namespace fits its name limit while preserving the complete 32-character ownership identity', () => {
  const runId = 'a'.repeat(32), namespace = interactiveVideoLiveDatabaseName(runId);
  expect(namespace).toBe(`create_live_interactive_video_${runId}`);
  expect(Buffer.byteLength(namespace)).toBe(62); expect(Buffer.byteLength(namespace)).toBeLessThanOrEqual(63);
});
test.each(['a'.repeat(31), 'a'.repeat(33), 'g'.repeat(32), null, { toString: () => 'a'.repeat(32) }])('malformed namespace identity refuses before connecting %#', runId => {
  expect(() => interactiveVideoLiveDatabaseName(runId)).toThrow('INVALID_LIVE_RUN_ID');
});
test('current B19 baseline points to a fresh independent audit, not a relabelled B18 receipt', async () => {
  const fs = await import('node:fs/promises');
  const value = JSON.parse(await fs.readFile(new URL('../../../../output/h5p-ai-batch19/service-baseline-current.json', import.meta.url), 'utf8'));
  expect(validateInteractiveVideoLiveBaseline(value)).toBe(value);
  expect(value.sourceBaseline.path).toContain('h5p-ai-batch18');
  expect(value.batch).toBe(19);
});

test('allocation receipt matches the independent B19 namespace auditor exact62-byte DB authority',()=>{
  const runId='b'.repeat(32),receipt={runId,namespace:interactiveVideoLiveDatabaseName(runId),collection:`create-live-interactive-video-${runId}`,allocatedRoot:path.join(os.tmpdir(),`create-live-interactive-video-${runId}-AbCd12`),syntheticOnly:true,plan:{batch:19,type:'interactive-video',syntheticOnly:true}};
  expect(validateBatch19LiveReceipt(receipt,`h5p-live-interactive-video-${runId}`)).toMatchObject({kind:'live',databaseName:receipt.namespace,collectionName:receipt.collection,allocatedRoot:receipt.allocatedRoot});expect(validateBatch19Baseline(baseline())).toEqual(baseline());
  expect(()=>validateBatch19LiveReceipt({...receipt,namespace:'create_live_virtual_tour_'+runId},`h5p-live-interactive-video-${runId}`)).toThrow('INVALID_BATCH19_LIVE_RECEIPT');
});
