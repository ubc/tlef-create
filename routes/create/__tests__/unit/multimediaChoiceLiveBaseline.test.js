import { createHash } from 'node:crypto';
import { expect, test } from '@jest/globals';
import { validateMultimediaChoiceLiveBaseline, assertMultimediaChoiceLiveSnapshot, multimediaChoiceLiveDatabaseName } from '../../../../scripts/h5p-live-multimedia-choice-smoke.mjs';
const hash = value => createHash('sha256').update(value).digest('hex');
const collections = Array.from({ length: 54 }, (_, index) => `synthetic-existing-${index}`);
const databases = ['synthetic-admin', 'synthetic-config', 'synthetic-local'];
const baseline = () => ({ batch: 14, readOnly: true, freshProbe: true, collectionCount: 54, databaseCount: 3, twoCollectionSnapshotsIdentical: true,
  apiPortClosed: true, frontendPortClosed: true, collectionNameHashes: collections.map(hash), databaseNameHashes: databases.map(hash) });
test('fresh audited baseline is accepted without reading course data or changing namespace names', () => {
  const value = baseline(); expect(validateMultimediaChoiceLiveBaseline(value)).toBe(value);
  expect(() => assertMultimediaChoiceLiveSnapshot([...collections].reverse(), value.collectionNameHashes, 'VECTOR')).not.toThrow();
  expect(() => assertMultimediaChoiceLiveSnapshot(databases, value.databaseNameHashes, 'DATABASE')).not.toThrow();
});
test.each([{ batch: 12 }, { batch: 13 }, { batch: '14' }, { freshProbe: false }, { readOnly: false }, { collectionCount: 55 }, { databaseCount: 4 }, { apiPortClosed: false },
  { frontendPortClosed: false }, { twoCollectionSnapshotsIdentical: false }, { collectionNameHashes: [] }, { databaseNameHashes: null },
  { collectionNameHashes: Array(54).fill(hash('duplicate')) }])('invalid or unfrozen baseline refuses before live boundaries %#', change => {
  expect(() => validateMultimediaChoiceLiveBaseline({ ...baseline(), ...change })).toThrow(expect.objectContaining({ code: 'INVALID_BATCH14_LIVE_BASELINE' }));
});
test.each([
  ['VECTOR', [...collections.slice(1), 'same-count-foreign-namespace'], baseline().collectionNameHashes],
  ['VECTOR', [...collections, 'extra-namespace'], baseline().collectionNameHashes],
  ['VECTOR', collections.slice(1), baseline().collectionNameHashes],
  ['VECTOR', Array(54).fill(collections[0]), baseline().collectionNameHashes],
  ['DATABASE', ['synthetic-admin', 'synthetic-config', 'replacement-db'], baseline().databaseNameHashes]
])('%s detects removed, added, replaced or duplicate names despite count-only similarities %#', (lane, names, hashes) => {
  expect(() => assertMultimediaChoiceLiveSnapshot(names, hashes, lane)).toThrow(expect.objectContaining({ code: `${lane}_BASELINE_SNAPSHOT_CHANGED` }));
});
test('snapshot lane cannot be coerced or widened', () => {
  expect(() => assertMultimediaChoiceLiveSnapshot(collections, baseline().collectionNameHashes, 'OTHER')).toThrow('INVALID_NAMESPACE_SNAPSHOT_LANE');
});
test('fresh Mongo namespace fits its name limit while preserving the complete 32-character ownership identity', () => {
  const runId = 'a'.repeat(32), namespace = multimediaChoiceLiveDatabaseName(runId);
  expect(namespace).toBe(`create_live_multimedia_${runId}`);
  expect(Buffer.byteLength(namespace)).toBe(55); expect(Buffer.byteLength(namespace)).toBeLessThanOrEqual(63);
});
test.each(['a'.repeat(31), 'a'.repeat(33), 'g'.repeat(32), null, { toString: () => 'a'.repeat(32) }])('malformed namespace identity refuses before connecting %#', runId => {
  expect(() => multimediaChoiceLiveDatabaseName(runId)).toThrow('INVALID_LIVE_RUN_ID');
});
