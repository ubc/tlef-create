// Audio-only QA copy; original IFrame/AR sources are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applicationBootstrapReady, waitForApplicationBootstrap, parserExecutableBinding, verifyParserOnPath,
  stopOwnedOptionalAgenda, assertAudioLocalSocketProof } from './audioLocalLifecycle.mjs';

const database = 'create_audio_local_ui_' + 'a'.repeat(32);
const ready = { mongoConnected: true, mongoDatabase: database, ragReady: true, agendaInitialized: true,
  ragCollection: 'create-audio-local-ui-' + 'a'.repeat(32),
  agendaProcessing: true, agendaCollection: true, agendaMongoMatches: true, lumiEditor: true, lumiPlayer: true,
  templateApproaches: ['support', 'assess', 'gamify'] };
test('final transport evidence requires the exact restored AudioLocal profile and both denial counters zero', () => {
  const proof = { profile: 'audio', allowedPorts: [6333, 8151, 8152, 27017, 54321], connectCallsAdmitted: 12,
    connectCallsDenied: 0, lookupResultsDenied: 0, restored: true };
  assert.doesNotThrow(() => assertAudioLocalSocketProof(proof, 54321));
  for (const changes of [{ profile: 'ar' }, { restored: false }, { connectCallsDenied: 1 }, { lookupResultsDenied: 1 },
    { connectCallsAdmitted: 0 }, { connectCallsAdmitted: 1.5 }, { allowedPorts: [443, 6333, 8151, 8152, 27017, 54321] },
    { allowedPorts: [6333, 8151, 8152, 27017, 55555] }])
    assert.throws(() => assertAudioLocalSocketProof({ ...proof, ...changes }, 54321), { code: 'AUDIO_LOCAL_UI_SOCKET_BOUNDARY_UNCONFIRMED' });
  assert.throws(() => assertAudioLocalSocketProof(proof, 8151), { code: 'AUDIO_LOCAL_UI_SOCKET_BOUNDARY_UNCONFIRMED' });
  assert.throws(() => assertAudioLocalSocketProof(null, 54321), { code: 'AUDIO_LOCAL_UI_SOCKET_BOUNDARY_UNCONFIRMED' });
});
test('bootstrap requires every actual service and complete template inventory in the exact owned DB', () => {
  assert.equal(applicationBootstrapReady(ready, database), true);
  for (const field of ['mongoConnected', 'ragReady', 'agendaInitialized', 'agendaCollection', 'agendaMongoMatches', 'lumiEditor', 'lumiPlayer'])
    assert.equal(applicationBootstrapReady({ ...ready, [field]: false }, database), false, field);
  assert.equal(applicationBootstrapReady({ ...ready, mongoDatabase: 'tlef-create' }, database), false);
  assert.equal(applicationBootstrapReady({ ...ready, ragCollection: 'quiz-materials' }, database), false);
  assert.equal(applicationBootstrapReady({ ...ready, templateApproaches: ['support', 'assess'] }, database), false);
  assert.equal(applicationBootstrapReady({ ...ready, agendaProcessing: false }, database), true);
});
test('bootstrap waits for genuine positive completion without starting or replacing a service', async () => {
  let reads = 0, time = 0;
  const state = await waitForApplicationBootstrap({ database, readState: async () => ++reads === 1
    ? { ...ready, lumiPlayer: false } : ready, now: () => time, sleep: async ms => { time += ms; } });
  assert.equal(state.lumiPlayer, true); assert.equal(state.mongoDatabaseMatches, true);
  assert.equal(reads, 2);
});
test('missing service completion fails closed at the bounded deadline', async () => {
  let time = 0;
  await assert.rejects(waitForApplicationBootstrap({ database, timeoutMs: 20, readState: async () => ({ ...ready, lumiPlayer: false }),
    now: () => time, sleep: async ms => { time += ms; } }), { code: 'AUDIO_LOCAL_UI_BOOTSTRAP_NOT_CONFIRMED' });
});
test('non-cooperative bootstrap reads abort promptly and cannot authorize deletion after late completion', async () => {
  const controller = new AbortController(); let resolveRead;
  const pending = waitForApplicationBootstrap({ database, readState: () => new Promise(resolve => { resolveRead = resolve; }), signal: controller.signal });
  await Promise.resolve(); controller.abort(new Error('test-cancelled'));
  await assert.rejects(pending, /test-cancelled/); resolveRead(ready);
});
test('an unresolved bootstrap read has its own deadline without a DB operation or service launch', async () => {
  await assert.rejects(waitForApplicationBootstrap({ database, timeoutMs: 15, readState: () => new Promise(() => {}) }),
    { code: 'AUDIO_LOCAL_UI_BOOTSTRAP_READ_UNCERTAIN' });
});
test('each poll retains only exact safe booleans, including optional processing=false without claiming Agenda health', async () => {
  let reads = 0, time = 0; const snapshots = [];
  const state = await waitForApplicationBootstrap({ database, readState: async () => ++reads === 1
    ? { ...ready, mongoDatabase: 'PRIVATE_UNOWNED_DB', templateApproaches: ['PRIVATE_BODY'] }
    : { ...ready, agendaProcessing: false }, onState: value => snapshots.push(value),
  now: () => time, sleep: async ms => { time += ms; } });
  assert.equal(snapshots.length, 2); assert.equal(snapshots[0].mongoDatabaseMatches, false);
  assert.equal(state.agendaProcessing, false); assert.equal(state.templatesComplete, true);
  assert(snapshots.every(snapshot => Object.values(snapshot).every(value => typeof value === 'boolean')));
  assert.doesNotMatch(JSON.stringify(snapshots), /PRIVATE/);
});
test('an unresolved safe snapshot write fails before core readiness can authorize UI or cleanup', async () => {
  await assert.rejects(waitForApplicationBootstrap({ database, timeoutMs: 15, readState: async () => ready,
    onState: () => new Promise(() => {}) }), { code: 'AUDIO_LOCAL_UI_BOOTSTRAP_RECORD_UNCERTAIN' });
});
function optionalQueue() {
  const mongoDatabase = {}, agenda = { _mdb: mongoDatabase, _processInterval: undefined, _runningJobs: [], _lockedJobs: [] };
  let stops = 0;
  const queue = { agenda, shutdown: async () => { stops++; agenda._processInterval = undefined; } };
  return { queue, expectedAgenda: agenda, mongoDatabase, stops: () => stops };
}
test('cleanup certifies only the exact own optional instance previously observed processing', async () => {
  const fixture = optionalQueue();
  assert.deepEqual(await stopOwnedOptionalAgenda({ ...fixture, processingObserved: true }), { exactOwnInstance: true, shutdownSettled: true,
    processingHandleAbsent: true, runningJobs: 0, lockedJobs: 0, processingObserved: true, quiescenceConfirmed: true, startMayStillBePending: false });
  assert.equal(fixture.stops(), 1); assert.equal(fixture.expectedAgenda._processInterval, undefined);
});
test('settled wrapper and shutdown cannot certify a delayed original start that never created its interval', async () => {
  const fixture = optionalQueue(); let resolveReady;
  const originalStart = new Promise(resolve => { resolveReady = resolve; }).then(() => { fixture.expectedAgenda._processInterval = 'late interval'; });
  const proof = await stopOwnedOptionalAgenda(fixture);
  assert.equal(proof.shutdownSettled, true); assert.equal(proof.quiescenceConfirmed, false);
  assert.equal(proof.startMayStillBePending, true); assert.equal(fixture.stops(), 1);
  resolveReady(); await originalStart;
  assert.equal(fixture.expectedAgenda._processInterval, 'late interval');
  assert.equal(proof.quiescenceConfirmed, false, 'late completion never retroactively authorizes namespace deletion');
});
test('changed instance, foreign DB, false shutdown and running/locked jobs never certify cleanup', async () => {
  const wrong = optionalQueue();
  await assert.rejects(stopOwnedOptionalAgenda({ ...wrong, expectedAgenda: {} }), { code: 'AUDIO_LOCAL_UI_OPTIONAL_QUEUE_IDENTITY' });
  await assert.rejects(stopOwnedOptionalAgenda({ ...wrong, mongoDatabase: {} }), { code: 'AUDIO_LOCAL_UI_OPTIONAL_QUEUE_IDENTITY' });
  assert.equal(wrong.stops(), 0);
  for (const kind of ['false', 'changed', 'running', 'locked']) {
    const fixture = optionalQueue(); fixture.queue.shutdown = async () => {
      if (kind === 'false') return false;
      if (kind === 'changed') fixture.queue.agenda = {};
      if (kind === 'running') fixture.expectedAgenda._runningJobs = [{}];
      if (kind === 'locked') fixture.expectedAgenda._lockedJobs = [{}];
    };
    await assert.rejects(stopOwnedOptionalAgenda(fixture), { code: 'AUDIO_LOCAL_UI_OPTIONAL_QUEUE_NOT_STOPPED' });
  }
});
test('non-cooperative optional shutdown is bounded and does not imply safe deletion or a retry', async () => {
  const fixture = optionalQueue(); let calls = 0;
  fixture.queue.shutdown = () => { calls++; return new Promise(() => {}); };
  await assert.rejects(stopOwnedOptionalAgenda({ ...fixture, timeoutMs: 15 }), { code: 'AUDIO_LOCAL_UI_OPTIONAL_QUEUE_STOP_UNCERTAIN' });
  assert.equal(calls, 1);
});
const toolBytes = Buffer.from('synthetic executable bytes, never launched');
function ioFixture(paths = ['/owned/bin/pdftotext']) {
  return { realpath: async file => paths.includes(file) ? '/tools/poppler/pdftotext' : file,
    stat: async file => { if (![...paths, '/tools/poppler/pdftotext', '/foreign/tool'].includes(file)) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
      return { isFile: () => true, mode: 0o100755, size: toolBytes.length }; }, readFile: async () => toolBytes };
}
test('parser executable binding and first PATH match retain exact canonical bytes without running the binary', async () => {
  const io = ioFixture(), binding = await parserExecutableBinding({ io, executable: '/tools/poppler/pdftotext' });
  assert.deepEqual(await verifyParserOnPath({ io, binding, searchPath: '/owned/bin:/usr/bin' }),
    { candidate: '/owned/bin/pdftotext', canonicalPath: binding.canonicalPath, sha256: binding.sha256 });
  assert.equal(binding.bytes, toolBytes.length);
});
test('an earlier executable shadow, wrong bytes or relative PATH fails before application startup', async () => {
  const io = ioFixture(['/foreign/bin/pdftotext', '/owned/bin/pdftotext']);
  const binding = await parserExecutableBinding({ io, executable: '/tools/poppler/pdftotext' });
  await assert.rejects(verifyParserOnPath({ io: { ...io, realpath: async file => file === '/foreign/bin/pdftotext'
    ? '/foreign/tool' : io.realpath(file) }, binding, searchPath: '/foreign/bin:/owned/bin' }), { code: 'AUDIO_LOCAL_UI_PARSER_PATH_MISMATCH' });
  await assert.rejects(verifyParserOnPath({ io, binding: { ...binding, sha256: '0'.repeat(64) }, searchPath: '/owned/bin' }),
    { code: 'AUDIO_LOCAL_UI_PARSER_PATH_MISMATCH' });
  await assert.rejects(verifyParserOnPath({ io, binding, searchPath: '.:/owned/bin' }), { code: 'AUDIO_LOCAL_UI_UNSAFE_TOOL_PATH' });
});
