import {test} from '@jest/globals';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { getDescriptionLivePlan, descriptionLiveNamespace, createDescriptionCallGate } from '../../../../scripts/h5p-live-owned-image-description-plan.mjs';
import { cleanupDescriptionLiveResources, assertDescriptionLiveSnapshot } from '../../../../scripts/h5p-live-owned-image-description-namespace.mjs';

for (const type of ['collage', 'image-slider']) {
  test(`${type}: bounded scope and schema contract rejects cross-type or retry calls before transport`, async () => {
    let calls = 0;
    const gate = createDescriptionCallGate({ type, invoke: async options => { calls++; assert.equal(options.maxTokens, 4000); return { content: '{}' }; } });
    const plan = getDescriptionLivePlan({ type }); assert.equal(plan.maximumModelCalls, 4);
    await gate.complete('normal', { jsonSchema: { name: plan.normalSchema }, maxTokens: 10000 });
    await assert.rejects(gate.complete('normal', { jsonSchema: { name: plan.normalSchema } }), /IMPLICIT_MODEL_RETRY_BLOCKED/);
    assert.throws(() => gate.complete('native', { jsonSchema: { name: 'unapproved_descriptions' } }), /DESCRIPTION_SCHEMA_NOT_APPROVED/);
    assert.equal(calls, 1);
  });
  test(`${type}: native-only plan cannot purchase a normal phase or retry an uncertain return`, async () => {
    let calls = 0;
    const gate = createDescriptionCallGate({ type, nativeOnly: true, invoke: async () => { calls++; throw new Error('transport uncertain'); } });
    const plan = getDescriptionLivePlan({ type, nativeOnly: true }); assert.equal(plan.maximumModelCalls, 2);
    assert.throws(() => gate.complete('normal', { jsonSchema: { name: plan.normalSchema } }), /DESCRIPTION_SCOPE_DISABLED/);
    await assert.rejects(gate.complete('native', { jsonSchema: { name: plan.nativeSchema } }), /transport uncertain/);
    await assert.rejects(gate.complete('native', { jsonSchema: { name: plan.nativeSchema } }), /IMPLICIT_MODEL_RETRY_BLOCKED/);
    assert.equal(calls, 1);
  });
  test(`${type}: exact sentinels authorize only the allocated fresh DB/vector/temp resources`, async () => {
    const runId = 'a'.repeat(32), allocation = descriptionLiveNamespace(type, runId);
    const identity = { type, runId, namespace: allocation.database, collection: allocation.collection, syntheticOnly: true };
    const uploads = `/tmp/${allocation.collection}-ABC123`, removed = [], requests = []; let dropped = false, vectorExists = true;
    const state = { ...identity, connected: true, freshDatabase: true, freshCollection: true, vectorPreflightVerified: true,
      uploadsAllocated: true, uploads, initialCollections: ['unrelated'], initialDatabaseNames: ['old'] };
    const dependencies = { temporaryDirectory: '/tmp', readAllocation: async () => identity,
      remove: async value => removed.push(value), db: { databaseName: allocation.database,
        collection: () => ({ findOne: async () => ({ _id: runId, ...identity }) }), dropDatabase: async () => { dropped = true; },
        admin: () => ({ listDatabases: async () => ({ databases: [{ name: 'old' }] }) }) },
      qrequest: async (url, options) => { requests.push([url, options?.method]);
        if (url === '/collections') return { ok: true, json: async () => ({ result: { collections: [{ name: 'unrelated' }] } }) };
        if (options?.method === 'DELETE') { vectorExists = false; return { ok: true }; }
        return { ok: vectorExists, status: vectorExists ? 200 : 404 };
      } };
    const success = await cleanupDescriptionLiveResources(state, dependencies);
    assert.equal(success.cleanup.mongoDatabaseDropped, true); assert.equal(success.cleanup.vectorCollectionDropped, true);
    assert.deepEqual(removed, [uploads]); assert.equal(dropped, true);
    assert.deepEqual(requests.filter(([, method]) => method === 'DELETE'), [[`/collections/${allocation.collection}`, 'DELETE']]);
    dropped = false; removed.length = requests.length = 0;
    const denied = await cleanupDescriptionLiveResources({ ...state, type: 'audio' }, dependencies);
    assert(denied.cleanup.mongoError && denied.cleanup.vectorError && denied.cleanup.uploadError);
    assert.equal(dropped, false); assert.equal(removed.length + requests.length, 0);
  });
}

test('namespace and name audit reject broad prefixes, collisions and invalid identities', () => {
  for (const type of ['audio', '', '__proto__', { toString: () => 'collage' }, ['collage']]) {
    assert.throws(() => descriptionLiveNamespace(type, 'a'.repeat(32)));
    assert.throws(() => getDescriptionLivePlan({ type }));
  }
  for (const run of ['', 'x'.repeat(32), 'A'.repeat(32)]) assert.throws(() => descriptionLiveNamespace('collage', run));
  const hash = createHash('sha256').update('one').digest('hex');
  assert.doesNotThrow(() => assertDescriptionLiveSnapshot(['one'], [hash], 'VECTOR'));
  assert.throws(() => assertDescriptionLiveSnapshot(['one', 'one'], [hash], 'VECTOR'));
  assert.throws(() => assertDescriptionLiveSnapshot(['other'], [hash], 'VECTOR'));
});

for (const abortOwner of ['caller', 'run']) test(`in-flight ${abortOwner} cancellation reaches the completion transport`, async () => {
  const caller = new AbortController(), run = new AbortController();
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  const gate = createDescriptionCallGate({ type: 'collage', signal: run.signal,
    invoke: async options => {
      entered();
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
        if (options.signal.aborted) reject(options.signal.reason);
      });
    } });
  const request = gate.complete('normal', { jsonSchema: { name: 'collage_descriptions' }, signal: caller.signal });
  await started;
  const failure = new Error(`${abortOwner} cancelled`);
  (abortOwner === 'caller' ? caller : run).abort(failure);
  await assert.rejects(request, error => error === failure);
  assert.equal(gate.total(), 1);
});
