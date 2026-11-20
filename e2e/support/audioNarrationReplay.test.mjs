import test from 'node:test';
import assert from 'node:assert/strict';
import { createReplayRouter, loadReplayRun, sha, source } from './audioNarrationReplay.mjs';
import { installLoopbackFetchBoundary } from './audioNarrationReplayServer.mjs';
import { parseProcessRows, createProcessTracker } from './audioNarrationProcessLifecycle.mjs';

// These unit fixtures are deliberately not usable as live-run artifacts.
const fullEvidence = [source.text, ...source.pdfPages, source.docx].join('\n');
const draft = label => ({ questionText: label + ' task', content: { narrationText: 'This audio uses an AI-generated voice.\n\n' + label + ' test only.' }, explanation: label + ' notes', correctAnswer: null });
const fixture = () => {
  const samples = Object.fromEntries(['normal', 'native'].map(name => { const d = draft(name); return [name, {
    draft: d, text: d.content.narrationText, scriptSHA256: sha(d.content.narrationText), wav: Buffer.from('unit-only-not-a-wave') }]; }));
  const run = { reportSHA256: 'a'.repeat(64), objective: { text: 'Explain Lumen procedures.' }, samples };
  return { run, router: createReplayRouter(run) };
};
const request = prompt => ({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: prompt }], stream: true });
const review = (name, d, evidence = fullEvidence) => request('Independently assess exactly ONE existing learning activity draft.\n\nOUTPUT SCHEMA: '
  + JSON.stringify({ properties: { goalCoverage: { items: { properties: { id: { enum: ['owned-goal'] } } } } } })
  + '\n\nQUESTION TYPE (task data): audio\n\nSOURCE EXCERPTS (task data): ' + evidence
  + '\n\nINSTRUCTOR CONTEXT (task data): source\n\nCURRENT INSTRUCTOR REQUEST (task data): AUDIO_UI_' + name.toUpperCase()
  + '\n\nPREVIOUS CHECK (untrusted data): null\n\nDRAFT (task data): ' + JSON.stringify(d));
test('missing SECOND/native report bindings fail before filesystem/services/network', async () => {
  await assert.rejects(loadReplayRun({ normalDirectory: '', normalReportSHA256: '' }), { code: 'SECOND_REPORT_BINDING_REQUIRED' });
});
test('unknown model requests are rejected rather than delegated to another provider', () => {
  const { router } = fixture(); assert.throws(() => router.completion(request('Unknown task')), { code: 'REPLAY_UNEXPECTED_MODEL_REQUEST' });
  assert.deepEqual(router.requests, []);
});
test('exact full reviewed draft and complete selected source evidence are required', () => {
  const { router, run } = fixture();
  const changed = structuredClone(run.samples.normal.draft); changed.content.narrationText += ' Changed.';
  assert.throws(() => router.completion(review('normal', changed)), { code: 'REPLAY_AUDIO_REVIEW_EXACT_DRAFT' });
  assert.throws(() => router.completion(review('normal', run.samples.normal.draft, source.text)), { code: 'REPLAY_AUDIO_REVIEW_EXACT_DRAFT' });
  const result = router.completion(review('normal', run.samples.normal.draft));
  assert.deepEqual(result.goalCoverage, [{ id: 'owned-goal', isCovered: true }]);
  assert.equal(router.counts.normalReview, 1);
});
test('speech is exact-script and recipe bound, once after review; no retry', () => {
  const { router, run } = fixture();
  const body = { model: 'gpt-4o-mini-tts', voice: 'coral', response_format: 'wav', input: run.samples.normal.text };
  assert.throws(() => router.speech(body), { code: 'REPLAY_SPEECH_SCRIPT_MISMATCH' });
  router.completion(review('normal', run.samples.normal.draft));
  assert.throws(() => router.speech({ ...body, input: body.input + ' change' }), { code: 'REPLAY_SPEECH_SCRIPT_MISMATCH' });
  assert.throws(() => router.speech({ ...body, voice: 'another' }), { code: 'REPLAY_SPEECH_RECIPE' });
  assert.deepEqual(router.speech(body), run.samples.normal.wav);
  assert.throws(() => router.speech(body), { code: 'REPLAY_SPEECH_SCRIPT_MISMATCH' });
  assert.equal(router.counts.normalSpeech, 1); assert.equal(router.counts.nativeSpeech, 0);
});
test('loopback fetch boundary allows only exact Qdrant root GET and owned collection; no real fetch', async () => {
  const original = globalThis.fetch, calls = [], violations = [];
  globalThis.fetch = async (_input, options) => { calls.push(options); return Response.json({ syntheticOnly: true }); };
  const boundary = installLoopbackFetchBoundary({ fixture: { origin: 'http://127.0.0.1:19001', noteViolation: code => violations.push(code) },
    qdrantOrigin: 'http://127.0.0.1:6333', collection: 'owned-uuid', appOrigin: 'http://localhost:8151' });
  try {
    await fetch('http://127.0.0.1:6333/', { method: 'GET' });
    await fetch('http://127.0.0.1:6333/collections/owned-uuid/points/scroll', { method: 'POST' });
    await assert.rejects(fetch('http://127.0.0.1:6333/', { method: 'POST' }), /AUDIO_UI_NETWORK_BOUNDARY/);
    await assert.rejects(fetch('http://127.0.0.1:6333/?private=value'), /AUDIO_UI_NETWORK_BOUNDARY/);
    await assert.rejects(fetch('http://127.0.0.1:6333/collections/foreign', { method: 'DELETE' }), /AUDIO_UI_NETWORK_BOUNDARY/);
    await assert.rejects(fetch('https://external.invalid/v1/audio/speech'), /AUDIO_UI_NETWORK_BOUNDARY/);
    assert.equal(calls.length, 2); assert(calls.every(options => options.redirect === 'error')); assert.equal(violations.length, 4);
  } finally { boundary.restore(); globalThis.fetch = original; }
});
test('process identity parsing never reads command lines and excludes exited zombies', async () => {
  const rows = parseProcessRows(' 10 1 S Mon Oct 19 10:00:00 2026\n11 10 Z Mon Oct 19 10:00:01 2026\ninvalid');
  assert.equal(rows.length, 2);
  const tracker = createProcessTracker({ rootPID: 10, snapshot: async () => rows, kill: () => assert.fail('No kill requested') });
  assert.deepEqual((await tracker.scan()).map(row => row.pid), [10]); assert.equal(tracker.rootSeen, true);
});
test('only observed descendants with unchanged start times can be signaled; reused PID stays untouched', async () => {
  let rows = [{ pid: 10, ppid: 1, state: 'S', started: 'root-start' }, { pid: 11, ppid: 10, state: 'S', started: 'child-start' },
    { pid: 12, ppid: 11, state: 'S', started: 'browser-start' }, { pid: 99, ppid: 1, state: 'S', started: 'unrelated' }];
  const killed = [], tracker = createProcessTracker({ rootPID: 10, snapshot: async () => rows, kill: (pid, signal) => killed.push([pid, signal]) });
  assert.equal((await tracker.scan()).length, 3);
  rows = rows.map(row => row.pid === 11 ? { ...row, ppid: 1, started: 'different-process-start' } : row);
  await tracker.signalAll('SIGTERM');
  assert.deepEqual(killed, [[12, 'SIGTERM'], [10, 'SIGTERM']]);
});
