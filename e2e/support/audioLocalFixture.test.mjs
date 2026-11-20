import test from 'node:test';
import assert from 'node:assert/strict';
import { createAudioLocalRouter, loadAudioLocalRun, normalFocus, sha, source } from './audioLocalFixture.mjs';
import { loadReplayRun } from './audioNarrationReplay.mjs';
import { installAudioLocalLoopbackBoundary } from './audioLocalFixtureServer.mjs';
import { parseProcessRows, createProcessTracker } from './audioNarrationProcessLifecycle.mjs';

// These unit fixtures are deliberately not usable as live-run artifacts.
const fullEvidence = [source.text, ...source.pdfPages, source.docx].join('\n');
const draft = label => ({ questionText: label + ' task', content: { narrationText: 'This audio uses an AI-generated voice.\n\n' + label + ' test only.' }, explanation: label + ' notes', correctAnswer: null });
const fixture = () => {
  const samples = Object.fromEntries(['normal', 'native'].map(name => { const d = draft(name); return [name, {
    draft: d, text: d.content.narrationText, scriptSHA256: sha(d.content.narrationText), wav: Buffer.from('unit-only-not-a-wave') }]; }));
  const run = { reportSHA256: 'a'.repeat(64), objective: { text: 'Explain Lumen procedures.' }, samples };
  return { run, router: createAudioLocalRouter(run) };
};
const request = prompt => ({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: prompt }], stream: true });
const review = (name, d, evidence = fullEvidence) => request('Independently assess exactly ONE existing learning activity draft.\n\nOUTPUT SCHEMA: '
  + JSON.stringify({ required: ['goalCoverage'], properties: { goalCoverage: { items: { properties: { id: { enum: ['owned-goal'] } } } } } })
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
  const boundary = installAudioLocalLoopbackBoundary({ fixture: { origin: 'http://127.0.0.1:19001', noteViolation: code => violations.push(code) },
    qdrantOrigin: 'http://127.0.0.1:6333', collection: 'create-audio-local-ui-' + 'a'.repeat(32), appOrigin: 'http://localhost:8151' });
  try {
    await fetch('http://127.0.0.1:6333/', { method: 'GET' });
    await fetch('http://127.0.0.1:6333/collections/create-audio-local-ui-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/points/scroll', { method: 'POST' });
    await assert.rejects(fetch('http://127.0.0.1:6333/', { method: 'POST' }), /AUDIO_LOCAL_NETWORK_BOUNDARY/);
    await assert.rejects(fetch('http://127.0.0.1:6333/?private=value'), /AUDIO_LOCAL_NETWORK_BOUNDARY/);
    await assert.rejects(fetch('http://127.0.0.1:6333/collections/foreign', { method: 'DELETE' }), /AUDIO_LOCAL_NETWORK_BOUNDARY/);
    await assert.rejects(fetch('https://external.invalid/v1/audio/speech'), /AUDIO_LOCAL_NETWORK_BOUNDARY/);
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

test('local UI mode qualifies saved normal files unchanged and deliberately has no native provider result', async () => {
  const fixture = await loadAudioLocalRun();
  assert.equal(fixture.mode, 'audio-local-ui-fixture-v1'); assert.equal(fixture.nativeProviderAccepted, false);
  assert.equal(fixture.qualification.normalSource.overallRunSuccess, false);
  assert.deepEqual(fixture.samples.native.draft, fixture.samples.normal.draft);
  assert(fixture.samples.native.wav.equals(fixture.samples.normal.wav));
  assert.equal(fixture.samples.normal.scriptSHA256, '8df023bf9fcd8b7732c4ca0883ef9bbf4abb5ec7d89d778eaae0566d02747d0f');
  assert.equal(fixture.samples.normal.audioSHA256, 'dfce13218e46a0265498b5041c9ed70f286550598c07d2eaff7c0651a0ffeda6');
  assert(normalFocus.length <= 300);
});

test('actual shared Audio reviewer accepts exact drafts with zero, one and two goals in both lanes', async () => {
  const { reviewQuestionSemantics } = await import('../../routes/create/services/questionSemanticReview.js');
  const run = await loadAudioLocalRun();
  for (const lane of ['normal', 'native']) for (const goals of [[], [{ id: 'goal-one', text: 'Explain Lumen procedures.' }],
    [{ id: 'goal-one', text: 'Explain instruments.' }, { id: 'goal-two', text: 'Explain markers.' }]]) {
    const router = createAudioLocalRouter(run); let returned;
    const result = await reviewQuestionSemantics(structuredClone(run.samples[lane].draft), {
      questionType: 'audio', relevantContent: [{ content: fullEvidence }], instructorRequest: 'AUDIO_UI_' + lane.toUpperCase(),
      requiredLearningGoals: goals, complete: async options => {
        returned = router.completion(request(options.prompt));
        assert.deepEqual(Object.keys(returned).sort(), [...options.jsonSchema.schema.required].sort());
        return { content: JSON.stringify(returned) };
      }
    });
    assert.deepEqual(result.content, run.samples[lane].draft.content);
    assert.equal(result.reviewSummary.checks.evidenceIsSufficient, true);
    assert.equal(Object.hasOwn(returned, 'goalCoverage'), goals.length > 0);
    if (goals.length) assert.deepEqual(result.reviewSummary.goalCoverage, goals.map(goal => ({ id: goal.id, isCovered: true })));
  }
});
test('identical script fixture still requires each lane own review and allows exactly one speech response per lane', async () => {
  const run = await loadAudioLocalRun(), router = createAudioLocalRouter(run);
  const body = { model: 'gpt-4o-mini-tts', voice: 'coral', response_format: 'wav', input: run.samples.normal.text };
  assert.throws(() => router.speech(body));
  router.completion(review('normal', run.samples.normal.draft));
  assert(router.speech(body).equals(run.samples.normal.wav));
  assert.throws(() => router.speech(body));
  router.completion(review('native', run.samples.native.draft));
  assert(router.speech(body).equals(run.samples.normal.wav));
  assert.throws(() => router.speech(body));
  assert.equal(router.counts.normalSpeech, 1); assert.equal(router.counts.nativeSpeech, 1);
});
test('malformed required goal IDs fail before charging review, and foreign provider/speech paths are rejected locally', async () => {
  const { isAudioLocalWorkflowFetchAllowed } = await import('./audioLocalFixtureServer.mjs');
  const { router, run } = fixture();
  for (const enumeration of [[], ['owned-goal', 'owned-goal']]) {
    const invalid = review('normal', run.samples.normal.draft); invalid.messages[0].content = invalid.messages[0].content.replace('"enum":["owned-goal"]', '"enum":' + JSON.stringify(enumeration));
    assert.throws(() => router.completion(invalid), { code: 'AUDIO_LOCAL_REVIEW_GOALS_INVALID' });
  }
  assert.equal(router.counts.normalReview, 0);
  const scope = { fixtureOrigin: 'http://127.0.0.1:19001', qdrantOrigin: 'http://127.0.0.1:6333', collection: 'create-audio-local-ui-' + 'a'.repeat(32), appOrigin: 'http://localhost:8151' };
  assert.equal(isAudioLocalWorkflowFetchAllowed(scope.fixtureOrigin + '/v1/audio/speech', 'POST', scope), true);
  for (const url of ['https://api.openai.com/v1/audio/speech', scope.fixtureOrigin + '/v1/audio/speech?retry=1', scope.fixtureOrigin + '/v1/responses'])
    assert.equal(isAudioLocalWorkflowFetchAllowed(url, 'POST', scope), false);
});

test('actual durable narration service routes the real draft/review prompt in both scopes and replays completed operations without another fixture dispatch', async () => {
  const { createAudioNarrationGenerationService, audioNarrationSourceContractSignature } = await import('../../routes/create/services/audioNarrationGenerationService.js');
  const run = await loadAudioLocalRun(), router = createAudioLocalRouter(run), records = new Map(), assets = new Map();
  const matches = (row, query) => Object.entries(query).every(([key, value]) => value && typeof value === 'object' && '$in' in value
    ? value.$in.includes(row[key]) : row[key] === value);
  const receipts = { createIndexes: async () => {},
    findOne: async query => structuredClone([...records.values()].find(row => matches(row, query)) || null),
    create: async row => { records.set(row._id, structuredClone(row)); return structuredClone(row); },
    updateOne: async (query, update) => { const row = [...records.values()].find(value => matches(value, query));
      if (!row) return { matchedCount: 0 }; Object.assign(row, structuredClone(update.$set)); return { matchedCount: 1 }; } };
  const service = createAudioNarrationGenerationService({ receipts, generateAudio: async input => {
    const key = JSON.stringify([input.owner, input.scopeKind, input.scopeId, input.operationId]);
    if (!assets.has(key)) { const wav = router.speech({ model: 'gpt-4o-mini-tts', voice: 'coral', response_format: 'wav', input: input.reviewedScript.text });
      assert(wav.equals(run.samples.normal.wav)); assets.set(key, { receiptId: (assets.size + 1).toString(16).padStart(32, '0'),
        asset: { metadata: { scriptSHA256: input.reviewedScript.sha256 } } }); }
    return structuredClone(assets.get(key));
  } });
  for (const [scopeKind, lane] of [['quiz', 'normal'], ['authoring-session', 'native']]) {
    const context = { learningObjective: run.objective.text, instructorRequest: lane === 'normal' ? normalFocus : 'AUDIO_UI_NATIVE',
      relevantContent: [{ content: fullEvidence }], difficulty: 'moderate', requiredLearningGoals: [], sourceReferences: [] };
    const input = { owner: 'a'.repeat(24), scopeId: lane === 'normal' ? 'b'.repeat(24) : 'c'.repeat(24), scopeKind,
      operationId: 'pure-audio-local-' + lane, sourceContractSignature64: audioNarrationSourceContractSignature(context), context,
      completeDraft: async options => ({ content: JSON.stringify(router.completion(request(options.prompt))) }),
      completeReview: async options => ({ content: JSON.stringify(router.completion(request(options.prompt))) }) };
    const pending = await service.generateReviewedNarration(input);
    const finalInput = { owner: input.owner, scopeKind, scopeId: input.scopeId,
      receiptId: pending.questionData.generationMetadata.audioNarrationGenerationReceiptId,
      sourceContractSignature64: input.sourceContractSignature64, guard: async () => true };
    const completed = await service.finalizeReviewedNarration(finalInput), before = { ...router.counts };
    assert.equal(completed.questionData.content.narrationText, run.samples.normal.text);
    await service.generateReviewedNarration(input); await service.finalizeReviewedNarration(finalInput);
    const reloaded = await service.readCompletedNarration(finalInput);
    assert.equal(reloaded.questionData.content.narrationText, run.samples.normal.text);
    assert.deepEqual(router.counts, before);
  }
  assert.equal(records.size, 2); assert.equal(assets.size, 2);
  assert([...records.values()].every(row => row.phase === 'completed'));
});
