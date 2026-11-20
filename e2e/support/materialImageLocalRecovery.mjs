// Material-image-only QA copy. Existing Audio/IFrame/AR harnesses are unchanged.
// Postprocess recovery only. Importing this module never reads credentials,
// connects to a service, starts an app, or removes a file.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { readExecutionQdrantCredential, qdrantCredentialHeaders } from './audioLocalQdrantCredential.mjs';

const safeErrors = new WeakSet();
const safeError = code => { const error = Object.assign(new Error(code), { code }); safeErrors.add(error); return error; };
const fail = code => { throw safeError(code); };
export const safeMaterialImageLocalRecoveryFailure = error => safeErrors.has(error) ? error.code : 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_UNCONFIRMED';
const requireProof = (value, code) => { if (!value) fail(code); };
const hashNames = names => names.map(name => createHash('sha256').update(name).digest('hex')).sort();
const timeout = async (work, ms = 8000) => {
  let timer;
  try { return await Promise.race([Promise.resolve().then(work), new Promise((_, reject) => {
    timer = setTimeout(() => reject(safeError('MATERIAL_IMAGE_LOCAL_UI_RECOVERY_TIMEOUT')), ms);
  })]); } finally { clearTimeout(timer); }
};
export function assertMaterialImageLocalClosedProcessProof(proof, lifecycle, now = Date.now()) {
  requireProof(proof?.rootObserved === true && proof.trackingFailed === false && proof.stdioClosed === true
    && Number.isInteger(proof.ownedProcessesObserved) && proof.ownedProcessesObserved > 0
    && Array.isArray(proof.remainingOwnedProcesses) && proof.remainingOwnedProcesses.length === 0
    && proof.fixturePortKnown === true && Number.isFinite(proof.observedAtMs)
    && now >= proof.observedAtMs && now - proof.observedAtMs <= 10000, 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_PROCESS_PROOF');
  requireProof(Number.isInteger(lifecycle?.fixturePort) && lifecycle.fixturePort > 1024 && lifecycle.fixturePort < 65536
    && ![8151, 8152].includes(lifecycle.fixturePort) && lifecycle.appPort === 8151, 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_PORT_IDENTITY');
  const expected = [8151, 8152].flatMap(port => ['127.0.0.1', '::1'].map(host => `${host}:${port}`));
  expected.push(`127.0.0.1:${lifecycle.fixturePort}`);
  requireProof(Array.isArray(proof.ports) && proof.ports.length === expected.length
    && proof.ports.every(row => row.closed === true)
    && JSON.stringify(proof.ports.map(row => `${row.host}:${row.port}`).sort()) === JSON.stringify(expected.sort()),
  'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_PORT_PROOF');
}

export async function recoverMaterialImageLocalRunAfterProcessClosure({ root, runId, processProof, io = fs, now = Date.now,
  temporaryRoot = () => fs.realpath(os.tmpdir()), createClient, readCredential = readExecutionQdrantCredential, fetchImpl = globalThis.fetch }) {
  requireProof(/^[a-f0-9]{32}$/u.test(runId || '') && path.isAbsolute(root), 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_RUN_ID');
  const output = path.join(root, 'output/h5p-material-image-local-ui', runId);
  const read = async name => JSON.parse(await io.readFile(path.join(output, name), 'utf8'));
  const lifecycle = await read('lifecycle.json');
  assertMaterialImageLocalClosedProcessProof(processProof, lifecycle, now());
  // Fresh proof must precede even the single authorized credential read.
  requireProof(await io.realpath(output) === output, 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_OUTPUT_PATH');
  const cleanup = await read('cleanup.json'), isolation = await read('isolation.json'), baseline = await read('baseline-before.json');
  requireProof(cleanup.postProcessRecoveryRequired === true && cleanup.failure === 'MATERIAL_IMAGE_LOCAL_UI_OPTIONAL_QUEUE_START_UNCERTAIN'
    && cleanup.safeToRemove === false && cleanup.ownDatabase === true && cleanup.ownCollection === true
    && cleanup.ownDatabaseDropped === false && cleanup.ownCollectionDropped === false && cleanup.ownTemporaryRemoved === false,
  'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_CHILD_SCOPE');
  const database = 'create_material_image_local_ui_' + runId, collection = 'create-material-image-local-ui-' + runId;
  requireProof(isolation.runId === runId && isolation.database === database && isolation.collection === collection
    && isolation.modelFixtureOnly === true && isolation.externalProviderRequests === 0 && cleanup.temporary === isolation.temporary,
  'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_NAMESPACE_IDENTITY');
  requireProof(Array.isArray(baseline.databaseNameHashes) && Array.isArray(baseline.collectionNameHashes)
    && [...baseline.databaseNameHashes, ...baseline.collectionNameHashes].every(value => /^[a-f0-9]{64}$/u.test(value))
    && !baseline.databaseNameHashes.includes(hashNames([database])[0])
    && !baseline.collectionNameHashes.includes(hashNames([collection])[0]), 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_BASELINE_IDENTITY');
  const temporary = isolation.temporary, base = await temporaryRoot();
  requireProof(typeof temporary === 'string' && path.dirname(temporary) === base
    && /^create-material-image-local-ui-[A-Za-z0-9]{6}$/u.test(path.basename(temporary))
    && await io.realpath(temporary) === temporary && (await io.lstat(temporary)).isDirectory(), 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_TEMP_IDENTITY');
  const sentinel = path.join(temporary, '.owned-material-image-local-ui'), sentinelStat = await io.lstat(sentinel);
  requireProof(sentinelStat.isFile() && !sentinelStat.isSymbolicLink() && sentinelStat.size === 32
    && await io.readFile(sentinel, 'utf8') === runId, 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_TEMP_SENTINEL');
  // Claim recovery once, before any service connection/mutation. Re-execution
  // cannot silently reuse a partial or successful recovery attempt.
  await io.writeFile(path.join(output, 'postprocess-recovery-claim.json'), JSON.stringify({ runId, processProof,
    childCleanupPreserved: true, exactOwnedScope: true }, null, 2), { flag: 'wx', mode: 0o600 });
  const receipt = { runId, postprocessOnly: true, childCleanupPreserved: true, ownDatabaseDropped: false,
    ownCollectionDropped: false, ownTemporaryRemoved: false, verified: false, externalProviderRequests: 0 };
  let client;
  try {
    const key = await readCredential({ repositoryRoot: root });
    if (!createClient) {
      const { default: mongoose } = await import('mongoose');
      createClient = uri => new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 5000, socketTimeoutMS: 5000 });
    }
    client = createClient('mongodb://127.0.0.1:27017/' + database);
    await timeout(() => client.connect());
    const vector = async (pathname, method = 'GET') => {
      const response = await timeout(() => fetchImpl('http://127.0.0.1:6333' + pathname, {
        method, headers: qdrantCredentialHeaders(key), redirect: 'error', signal: AbortSignal.timeout(8000) }));
      requireProof(response.ok || response.status === 404 && pathname === '/collections/' + collection,
        'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_VECTOR_STATUS');
      return response;
    };
    const names = async () => {
      const response = await vector('/collections');
      const json = await timeout(() => response.json());
      const collectionNames = json?.result?.collections?.map(value => value.name);
      const databases = (await timeout(() => client.db('admin').admin().listDatabases({ nameOnly: true }))).databases?.map(value => value.name);
      requireProof(Array.isArray(collectionNames) && Array.isArray(databases)
        && [...collectionNames, ...databases].every(value => typeof value === 'string'), 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_NAMES_RESPONSE');
      return { collectionNameHashes: hashNames(collectionNames), databaseNameHashes: hashNames(databases),
        ownCollectionPresent: collectionNames.includes(collection), ownDatabasePresent: databases.includes(database) };
    };
    const preserved = snapshot => baseline.collectionNameHashes.every(value => snapshot.collectionNameHashes.includes(value))
      && baseline.databaseNameHashes.every(value => snapshot.databaseNameHashes.includes(value));
    const before = await names();
    requireProof(preserved(before) && before.ownCollectionPresent && before.ownDatabasePresent, 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_BASELINE_CHANGED');
    const ownedDB = client.db(database);
    requireProof((await timeout(() => ownedDB.collection('_owned_material_image_local_ui').findOne({ _id: runId }, { maxTimeMS: 2000 })))?.syntheticOnly === true,
      'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_DB_SENTINEL');
    const activeQueries = [
      ['studioauthoringruns', { status: { $in: ['running', 'queued', 'waiting'] } }],
      ['materials', { processingStatus: { $in: ['pending', 'processing'] } }],
      ['questiongenerationjobs', { active: true }],
      ['studioauthoringsessions', { status: { $in: ['planning', 'generating', 'working'] } }],
      ['agendaJobs', { lockedAt: { $ne: null } }], ['jobs', { lockedAt: { $ne: null } }]
    ];
    const activeCounts = await timeout(() => Promise.all(activeQueries.map(async ([name, query]) => ({ name,
      active: await ownedDB.collection(name).countDocuments(query, { maxTimeMS: 2000 }) }))));
    requireProof(activeCounts.every(row => row.active === 0), 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_OWN_WORK_NOT_IDLE');
    const ownVector = await vector('/collections/' + collection);
    requireProof(ownVector.status !== 404, 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_OWN_VECTOR_MISSING');
    const vectorMetadata = await timeout(() => ownVector.json());
    requireProof(vectorMetadata?.result?.config?.params?.vectors?.size === 1536, 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_VECTOR_SHAPE');
    await io.writeFile(path.join(output, 'postprocess-recovery-before.json'), JSON.stringify({ runId, before,
      activeCounts, tempSentinelVerified: true, databaseSentinelVerified: true, baselinePreserved: true,
      recordChecksumsClaimed: false }, null, 2), { flag: 'wx', mode: 0o600 });
    await timeout(() => ownedDB.dropDatabase()); receipt.ownDatabaseDropped = true;
    await vector('/collections/' + collection, 'DELETE'); receipt.ownCollectionDropped = true;
    requireProof(await io.realpath(temporary) === temporary && await io.readFile(sentinel, 'utf8') === runId,
      'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_TEMP_CHANGED');
    await timeout(() => io.rm(temporary, { recursive: true, force: false })); receipt.ownTemporaryRemoved = true;
    const after = await names();
    requireProof(preserved(after) && !after.ownCollectionPresent && !after.ownDatabasePresent, 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_ABSENCE_UNCONFIRMED');
    let tempAbsent = false; try { await io.lstat(temporary); } catch (error) { tempAbsent = error.code === 'ENOENT'; }
    requireProof(tempAbsent, 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_TEMP_NOT_REMOVED');
    Object.assign(receipt, { verified: true, safeToRemove: true, baseline: { ...after,
      preexistingCollectionsPreserved: true, preexistingDatabasesPreserved: true, ownedCollectionAbsent: true,
      ownedDatabaseAbsent: true, recordChecksumsClaimed: false }, tempAbsent: true });
  } catch (error) {
    receipt.failure = safeMaterialImageLocalRecoveryFailure(error);
  } finally {
    await timeout(() => client?.close(), 5000).catch(() => { receipt.verified = false; receipt.failure = 'MATERIAL_IMAGE_LOCAL_UI_RECOVERY_CLIENT_CLOSE'; });
    await io.writeFile(path.join(output, 'recovered-cleanup.json'), JSON.stringify(receipt, null, 2), { flag: 'wx', mode: 0o600 });
  }
  return receipt;
}
