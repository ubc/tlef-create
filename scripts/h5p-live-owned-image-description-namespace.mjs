// Output-only candidate. Resource removal requires the exact fresh allocation.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { descriptionLiveNamespace } from './h5p-live-owned-image-description-plan.mjs';
import { safeMemoryLiveError } from './h5p-live-memory-smoke.mjs';

const assert = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
const sha = value => createHash('sha256').update(value).digest('hex');
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const equal = (left, right) => JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));

export function validateDescriptionLiveBaseline(value) {
  assert(value?.batch === 20 && value.readOnly === true && value.freshProbe === true
    && value.collectionCount === 54 && value.databaseCount === 3 && value.twoCollectionSnapshotsIdentical === true
    && value.apiPortClosed === true && value.frontendPortClosed === true
    && [value.collectionNameHashes, value.databaseNameHashes].every((values, index) => Array.isArray(values)
      && values.length === (index === 0 ? 54 : 3) && new Set(values).size === values.length
      && values.every(item => typeof item === 'string' && /^[a-f0-9]{64}$/.test(item))), 'INVALID_DESCRIPTION_LIVE_BASELINE');
  return value;
}

export function assertDescriptionLiveSnapshot(names, hashes, lane) {
  assert(['VECTOR', 'DATABASE'].includes(lane) && Array.isArray(names) && Array.isArray(hashes)
    && names.every(name => typeof name === 'string' && name.length > 0)
    && hashes.every(hash => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash))
    && new Set(names).size === names.length && new Set(hashes).size === hashes.length
    && equal(names.map(sha).sort(), [...hashes].sort()), 'DESCRIPTION_' + lane + '_SNAPSHOT_CHANGED');
}

export async function cleanupDescriptionLiveResources({ type, runId, namespace, collection, connected,
  freshDatabase, freshCollection, vectorPreflightVerified, uploadsAllocated, uploads,
  initialCollections = [], initialDatabaseNames = [] }, { db, qrequest, disconnect = async () => {},
  remove = filename => fs.rm(filename, { recursive: true, force: true }), temporaryDirectory = os.tmpdir(),
  readAllocation = filename => fs.readFile(path.join(filename, '_liveqa_owner.json'), 'utf8').then(JSON.parse) } = {}) {
  const cleanup = {}; let finalNameHashes, finalDatabaseNameHashes;
  let allocation;
  try { allocation = descriptionLiveNamespace(type, runId); } catch { /* Invalid identities cannot authorize a removal. */ }
  const expected = { type, runId, namespace, collection, syntheticOnly: true };
  const valid = allocation && namespace === allocation.database && collection === allocation.collection;
  if (connected && freshDatabase) try {
    assert(valid && db.databaseName === namespace && !initialDatabaseNames.includes(namespace)
      && equal(await db.collection('_liveqa_owner').findOne({ _id: runId }), { _id: runId, ...expected }), 'DESCRIPTION_DATABASE_SENTINEL_MISSING');
    await db.dropDatabase(); cleanup.mongoDatabaseDropped = true;
    const names = (await db.admin().listDatabases()).databases.map(item => item.name).sort();
    finalDatabaseNameHashes = names.map(sha);
    cleanup.databaseSnapshotUnchanged = equal(names, [...initialDatabaseNames].sort());
    assert(cleanup.databaseSnapshotUnchanged, 'DESCRIPTION_DATABASE_SNAPSHOT_CHANGED');
  } catch (error) { cleanup.mongoError = safeMemoryLiveError(error); }
  if (freshCollection) try {
    assert(valid && vectorPreflightVerified === true && !initialCollections.includes(collection)
      && uploadsAllocated && uploads && equal(await readAllocation(uploads), expected), 'DESCRIPTION_COLLECTION_SENTINEL_MISSING');
    const existing = await qrequest(`/collections/${collection}`);
    assert(existing.ok || existing.status === 404, 'DESCRIPTION_COLLECTION_STATE_UNAVAILABLE');
    if (existing.ok) assert((await qrequest(`/collections/${collection}`, { method: 'DELETE' })).ok, 'DESCRIPTION_COLLECTION_CLEANUP_FAILED');
    cleanup.vectorCollectionDropped = (await qrequest(`/collections/${collection}`)).status === 404;
    assert(cleanup.vectorCollectionDropped, 'DESCRIPTION_COLLECTION_CLEANUP_FAILED');
    const response = await qrequest('/collections'); assert(response.ok, 'DESCRIPTION_COLLECTION_AUDIT_FAILED');
    const names = (await response.json()).result.collections.map(item => item.name).sort();
    finalNameHashes = names.map(sha); cleanup.collectionSnapshotUnchanged = equal(names, [...initialCollections].sort());
    assert(cleanup.collectionSnapshotUnchanged, 'DESCRIPTION_COLLECTION_SNAPSHOT_CHANGED');
  } catch (error) { cleanup.vectorError = safeMemoryLiveError(error); }
  if (connected) try { await disconnect(); } catch (error) { cleanup.disconnectError = safeMemoryLiveError(error); }
  if (uploads && uploadsAllocated) try {
    assert(valid && path.dirname(uploads) === path.resolve(temporaryDirectory)
      && new RegExp(`^${allocation.collection}-[A-Za-z0-9]{6}$`).test(path.basename(uploads))
      && equal(await readAllocation(uploads), expected), 'DESCRIPTION_UPLOAD_SENTINEL_MISSING');
    await remove(uploads); cleanup.allocatedUploadsAndPrivateMediaRemoved = true;
  } catch (error) { cleanup.uploadError = safeMemoryLiveError(error); }
  return { cleanup, finalNameHashes, finalDatabaseNameHashes };
}
