// Audio-only QA copy; original IFrame/AR sources are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { assertAudioLocalClosedProcessProof, recoverAudioLocalRunAfterProcessClosure, safeAudioLocalRecoveryFailure } from './audioLocalRecovery.mjs';

const root = '/repo', runId = 'a'.repeat(32), output = path.join(root, 'output/h5p-audio-local-ui', runId);
const database = 'create_audio_local_ui_' + runId, collection = 'create-audio-local-ui-' + runId;
const temporary = '/private/tmp/create-audio-local-ui-Abc123', clock = 100000;
const hashed = value => createHash('sha256').update(value).digest('hex');
const lifecycle = { appPort: 8151, fixturePort: 54321 };
const closure = () => ({ rootObserved: true, trackingFailed: false, stdioClosed: true, ownedProcessesObserved: 14,
  remainingOwnedProcesses: [], fixturePortKnown: true, observedAtMs: clock,
  ports: [...[8151, 8152].flatMap(port => ['127.0.0.1', '::1'].map(host => ({ host, port, closed: true }))),
    { host: '127.0.0.1', port: 54321, closed: true }] });
function fixture() {
  const baseline = { databaseNameHashes: [hashed('baseline-db')], collectionNameHashes: [hashed('baseline-vector')] };
  const child = { postProcessRecoveryRequired: true, failure: 'AUDIO_LOCAL_UI_OPTIONAL_QUEUE_START_UNCERTAIN', safeToRemove: false,
    ownDatabase: true, ownCollection: true, ownDatabaseDropped: false, ownCollectionDropped: false, ownTemporaryRemoved: false, temporary };
  const isolation = { runId, database, collection, temporary, modelFixtureOnly: true, externalProviderRequests: 0 };
  const documents = new Map(Object.entries({ 'lifecycle.json': lifecycle, 'cleanup.json': child,
    'isolation.json': isolation, 'baseline-before.json': baseline }).map(([name, value]) => [path.join(output, name), JSON.stringify(value)]));
  documents.set(path.join(temporary, '.owned-audio-local-ui'), runId);
  let tempExists = true, databaseExists = true, vectorExists = true, credentialReads = 0, connects = 0;
  const operations = [], collectionReads = [], network = [];
  const behavior = { active: false, badDBSentinel: false, missingBaseline: false, deleteStatus: 200, privateError: false };
  const missing = () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }); };
  const io = {
    realpath: async value => value,
    readFile: async value => documents.has(value) ? documents.get(value) : missing(),
    lstat: async value => {
      if (value === temporary) { if (!tempExists) return missing(); return { isDirectory: () => true }; }
      if (value === path.join(temporary, '.owned-audio-local-ui')) return { isFile: () => true, isSymbolicLink: () => false, size: 32 };
      return missing();
    },
    writeFile: async (filename, text, options) => { assert.equal(options.flag, 'wx');
      if (documents.has(filename)) throw Object.assign(new Error('already exists'), { code: 'EEXIST' }); documents.set(filename, text); },
    rm: async (value, options) => { assert.equal(value, temporary); assert.deepEqual(options, { recursive: true, force: false });
      operations.push('remove-own-temp'); tempExists = false; }
  };
  const client = { connect: async () => { connects++; }, close: async () => {}, db: name => {
    if (name === 'admin') return { admin: () => ({ listDatabases: async options => {
      assert.deepEqual(options, { nameOnly: true }); return { databases: [...behavior.missingBaseline ? [] : [{ name: 'baseline-db' }],
        ...databaseExists ? [{ name: database }] : []] };
    } }) };
    assert.equal(name, database, 'only owned namespace content may be accessed');
    return { collection: name => {
      collectionReads.push(name);
      if (name === '_owned_audio_local_ui') return { findOne: async query => { assert.deepEqual(query, { _id: runId });
        return { syntheticOnly: !behavior.badDBSentinel }; } };
      assert(['studioauthoringruns', 'materials', 'questiongenerationjobs', 'studioauthoringsessions', 'agendaJobs', 'jobs'].includes(name));
      return { countDocuments: async () => behavior.active && name === 'materials' ? 1 : 0 };
    }, dropDatabase: async () => { operations.push('drop-own-db'); databaseExists = false; } };
  } };
  const fetchImpl = async (url, options) => {
    assert.equal(options.headers['api-key'], 'SYNTHETIC_PRIVATE_KEY'); assert.equal(options.redirect, 'error');
    assert(url.startsWith('http://127.0.0.1:6333/collections')); network.push({ url, method: options.method });
    if (behavior.privateError) throw Object.assign(new Error('SYNTHETIC_PRIVATE_KEY response-body'), { code: 'PRIVATE_CODE' });
    if (url.endsWith('/collections')) return { ok: true, status: 200, json: async () => ({ result: { collections:
      [...behavior.missingBaseline ? [] : [{ name: 'baseline-vector' }], ...vectorExists ? [{ name: collection }] : []] } }) };
    assert.equal(url, 'http://127.0.0.1:6333/collections/' + collection, 'no other vector namespace is queried or mutated');
    if (options.method === 'DELETE') {
      if (behavior.deleteStatus === 200) { operations.push('drop-own-vector'); vectorExists = false; }
      return { ok: behavior.deleteStatus === 200, status: behavior.deleteStatus };
    }
    return { ok: true, status: 200, json: async () => ({ result: { config: { params: { vectors: { size: 1536 } } } } }) };
  };
  const args = { root, runId, processProof: closure(), io, now: () => clock, temporaryRoot: async () => '/private/tmp',
    readCredential: async ({ repositoryRoot }) => { assert.equal(repositoryRoot, root); credentialReads++; return 'SYNTHETIC_PRIVATE_KEY'; },
    createClient: uri => { assert.equal(uri, 'mongodb://127.0.0.1:27017/' + database); return client; }, fetchImpl };
  return { args, behavior, documents, child, isolation, operations, collectionReads, network,
    counts: () => ({ credentialReads, connects }), receipt: () => JSON.parse(documents.get(path.join(output, 'recovered-cleanup.json'))) };
}
test('postprocess recovery preserves the child receipt, reads only own content, removes exact3 allocations and proves baseline names/absence', async () => {
  const f = fixture(), original = f.documents.get(path.join(output, 'cleanup.json'));
  const result = await recoverAudioLocalRunAfterProcessClosure(f.args);
  assert.equal(result.verified, true); assert.equal(result.tempAbsent, true);
  assert.deepEqual(f.operations, ['drop-own-db', 'drop-own-vector', 'remove-own-temp']);
  assert.equal(f.documents.get(path.join(output, 'cleanup.json')), original);
  assert.equal(result.baseline.preexistingDatabasesPreserved, true); assert.equal(result.baseline.preexistingCollectionsPreserved, true);
  assert.equal(result.baseline.ownedDatabaseAbsent, true); assert.equal(result.baseline.ownedCollectionAbsent, true);
  assert.deepEqual(f.counts(), { credentialReads: 1, connects: 1 });
  for (const name of ['postprocess-recovery-claim.json', 'postprocess-recovery-before.json', 'recovered-cleanup.json']) {
    assert(f.documents.has(path.join(output, name))); assert.doesNotMatch(f.documents.get(path.join(output, name)), /SYNTHETIC_PRIVATE_KEY/u);
  }
});
test('missing/stale process, stdio or exact app/fixture port proof refuses before any credential read or connection', async () => {
  for (const change of [proof => { proof.rootObserved = false; }, proof => { proof.trackingFailed = true; },
    proof => { proof.stdioClosed = false; }, proof => { proof.remainingOwnedProcesses = [{ pid: 1 }]; },
    proof => { proof.observedAtMs = clock - 10001; }, proof => { proof.ports[0].closed = false; },
    proof => { proof.ports.pop(); }, proof => { proof.ports[4].port = 55555; }]) {
    const f = fixture(); change(f.args.processProof);
    await assert.rejects(recoverAudioLocalRunAfterProcessClosure(f.args), /AUDIO_LOCAL_UI_RECOVERY_(?:PROCESS|PORT)_PROOF/u);
    assert.deepEqual(f.counts(), { credentialReads: 0, connects: 0 }); assert.deepEqual(f.operations, []);
  }
  assert.throws(() => assertAudioLocalClosedProcessProof(closure(), { appPort: 8151, fixturePort: 8151 }, clock), /PORT_IDENTITY/u);
});
test('wrong namespace, root temp, altered sentinel and preexisting namespace refuse before recovery connects', async () => {
  for (const change of [f => { f.isolation.database = 'tlef-create'; }, f => { f.child.failure = 'AUDIO_LOCAL_UI_DRAIN_UNCERTAIN'; },
    f => { f.isolation.temporary = '/private/tmp/foreign'; f.child.temporary = f.isolation.temporary; },
    f => { f.documents.set(path.join(temporary, '.owned-audio-local-ui'), 'b'.repeat(32)); },
    f => { f.documents.set(path.join(output, 'baseline-before.json'), JSON.stringify({ databaseNameHashes: [hashed(database)], collectionNameHashes: [] })); }]) {
    const f = fixture(); change(f);
    f.documents.set(path.join(output, 'isolation.json'), JSON.stringify(f.isolation));
    f.documents.set(path.join(output, 'cleanup.json'), JSON.stringify(f.child));
    await assert.rejects(recoverAudioLocalRunAfterProcessClosure(f.args), /AUDIO_LOCAL_UI_RECOVERY_/u);
    assert.deepEqual(f.counts(), { credentialReads: 0, connects: 0 }); assert.deepEqual(f.operations, []);
  }
});
test('current own pending work or a missing actual DB sentinel prevents every deletion despite positive process closure', async () => {
  for (const field of ['active', 'badDBSentinel', 'missingBaseline']) {
    const f = fixture(); f.behavior[field] = true;
    const result = await recoverAudioLocalRunAfterProcessClosure(f.args);
    assert.equal(result.verified, false); assert.match(result.failure, /^AUDIO_LOCAL_UI_RECOVERY_/u); assert.deepEqual(f.operations, []);
  }
});
test('partial deletion is recorded and cannot automatically retry the same recovery operation', async () => {
  const f = fixture(); f.behavior.deleteStatus = 401;
  const result = await recoverAudioLocalRunAfterProcessClosure(f.args);
  assert.equal(result.verified, false); assert.equal(result.ownDatabaseDropped, true);
  assert.equal(result.ownCollectionDropped, false); assert.equal(result.ownTemporaryRemoved, false);
  assert.deepEqual(f.operations, ['drop-own-db']);
  await assert.rejects(recoverAudioLocalRunAfterProcessClosure(f.args), { code: 'EEXIST' });
  assert.deepEqual(f.counts(), { credentialReads: 1, connects: 1 });
});
test('dependency errors cannot put private credentials, response body, or arbitrary codes into recovery receipts', async () => {
  const f = fixture(); f.behavior.privateError = true;
  const result = await recoverAudioLocalRunAfterProcessClosure(f.args);
  assert.equal(result.failure, 'AUDIO_LOCAL_UI_RECOVERY_UNCONFIRMED');
  assert.doesNotMatch(JSON.stringify(result), /SYNTHETIC_PRIVATE_KEY|response-body|PRIVATE_CODE/u); assert.deepEqual(f.operations, []);
  assert.equal(safeAudioLocalRecoveryFailure(Object.assign(new Error('PRIVATE'), { code: 'AUDIO_LOCAL_UI_RECOVERY_PRIVATE' })), 'AUDIO_LOCAL_UI_RECOVERY_UNCONFIRMED');
});
test('actual runner recovery is sequenced after persisted exact process proof and final validation requires recovered absence', async () => {
  const source = await fs.readFile(new URL('../audioLocal.plan.mjs', import.meta.url), 'utf8');
  assert(source.indexOf("'process-proof.json'" ) < source.indexOf('recovered = await recoverAudioLocalRunAfterProcessClosure'));
  assert.match(source, /const effectiveCleanup = recovered\?\.verified === true \? recovered : cleanup/u);
  assert.match(source, /baseline\.ownedCollectionAbsent && baseline\.ownedDatabaseAbsent/u);
});
