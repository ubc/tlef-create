import test from 'node:test';
import assert from 'node:assert/strict';
import { createIFrameTextFixtureRouter, samples, source, normalInstruction, normalFocus, nativeInstruction, sha,
  orderIFrameUploadedMaterials } from './iframeTextFixture.mjs';
import fs from 'node:fs/promises';
import { createIFrameTextQuestionStrategy } from '../../routes/create/services/iframeTextContracts.js';
import { isIFrameWorkflowFetchAllowed, installIFrameLoopbackBoundary } from './iframeTextFixtureServer.mjs';
import { createProcessTracker } from './audioNarrationProcessLifecycle.mjs';
import { reviewQuestionSemantics, semanticReviewSchema } from '../../routes/create/services/questionSemanticReview.js';
import { extendReviewSchemaWithGoalCoverage } from '../../routes/create/services/questionReviewContract.js';
import { createIFrameTextNativeAuthoring } from '../../routes/create/services/authoring/iframeTextNativeAuthoring.js';

const fullEvidence = [source.text, ...source.pdfPages, source.docx].join('\n');
const request = prompt => ({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: prompt }], stream: true });
test('reversed actual per-file upload completion preserves exact source order and distinct server material IDs', () => {
  const files = [{ name: 'cedar-schedule.pdf' }, { name: 'cedar-markers.docx' }];
  const pdf = { _id: 'a'.repeat(24), originalFileName: files[0].name, type: 'pdf', processingStatus: 'processing' };
  const docx = { _id: 'b'.repeat(24), originalFileName: files[1].name, type: 'docx', processingStatus: 'completed' };
  assert.deepEqual(orderIFrameUploadedMaterials([docx, pdf], files), [pdf, docx]);
  assert.equal(pdf.processingStatus, 'processing', 'ordering cannot fabricate completed processing or embedding metadata');
  for (const bad of [[docx], [docx, docx], [docx, { ...pdf, _id: docx._id }],
    [docx, { ...pdf, originalFileName: 'foreign.pdf' }], [docx, { ...pdf, type: 'text' }]])
    assert.throws(() => orderIFrameUploadedMaterials(bad, files), /IFRAME_UI_UPLOAD_(?:INVENTORY|IDENTITY)/u);
});
test('actual UI waits for both filename-matched upload responses and all3 completed IDs before inspecting index metadata', async () => {
  const spec = await fs.readFile(new URL('../iframe-text-ai-rag.spec.ts', import.meta.url), 'utf8');
  const waits = spec.indexOf('const uploaded = Promise.all(sourceFiles.map');
  const select = spec.indexOf('setInputFiles(sourceFiles)'), complete = spec.indexOf('for (const material of materials) await processed');
  const metadata = spec.indexOf('const indexed =');
  assert(waits > 0 && waits < select && select < complete && complete < metadata);
  assert.match(spec, /material\.originalFileName === file\.name/u);
  assert.match(spec, /new Set\(uploadResponses\.map\(response => response\.request\(\)\)\)\.size/u);
  assert.match(spec, /expect\(new Set\(ids\)\.size\)\.toBe\(3\)/u);
  assert.match(spec, /processingMetadata\.embeddingCollection\)\.toMatch/u);
});
function review(kind, draft = samples[kind], evidence = fullEvidence) {
  const schema = extendReviewSchemaWithGoalCoverage(semanticReviewSchema,
    [{ id: 'owned-objective', text: 'Explain all three Cedar source sections.' }]).schema;
  return request('Independently assess exactly ONE existing learning activity draft.\n\nOUTPUT SCHEMA: '
    + JSON.stringify(schema)
    + '\n\nQUESTION TYPE (task data): ' + (kind === 'normal' ? 'iframe-embed' : 'H5P.IFrameEmbed 1.0')
    + '\n\nSOURCE EXCERPTS (task data): ' + evidence + '\n\nINSTRUCTOR CONTEXT (task data): source'
    + '\n\nCURRENT INSTRUCTOR REQUEST (task data): ' + (kind === 'normal' ? normalInstruction : nativeInstruction)
    + '\n\nPREVIOUS CHECK (untrusted data): null\n\nDRAFT (task data): ' + JSON.stringify(draft));
}
test('complete Unicode/literal-text fixtures are canonical, bounded and separate for normal/native', () => {
  for (const value of Object.values(samples)) {
    assert(value.content.readingText.length > 2000 && value.content.readingText.length < 6000);
    assert.equal(value.content.readingText.normalize('NFC'), value.content.readingText);
    assert.match(value.content.readingText, /<script>plain text only<\/script>/);
    assert.match(value.content.readingText, /中文 café 🧠/); assert.equal(value.correctAnswer, null);
    assert.equal(Buffer.from('\ufeff' + value.content.readingText).subarray(0, 3).toString('hex'), 'efbbbf');
  }
  assert.notEqual(sha(samples.normal.content.readingText), sha(samples.native.content.readingText));
});
test('the real editable Focus Area carries a complete bounded normal reading request without changing its model sample', () => {
  assert(normalFocus.length > 0 && normalFocus.length <= 300); assert.equal(normalFocus.normalize('NFC'), normalFocus);
  for (const wording of ['IFRAME_UI_NORMAL', 'all three selected materials', 'instrument functions', 'observation times',
    'readiness meanings', 'Unicode', 'comparison', 'code-like notation', 'URL', 'inert literal text', 'learner instructions']) assert(normalFocus.includes(wording));
  const strategy = createIFrameTextQuestionStrategy(), router = createIFrameTextFixtureRouter();
  const prompt = strategy.buildPrompt({ learningObjective: 'Explain Cedar procedures.', relevantContent: [{ content: fullEvidence }],
    customPrompt: normalFocus, difficulty: 'moderate' });
  const { correctAnswer, ...expected } = samples.normal;
  assert.deepEqual(router.completion(request(prompt)), expected); assert.equal(router.proof().counts.normalDraft, 1);
});
test('safe draft diagnostics distinguish an absent phase marker from absent evidence without changing the rejection gate', () => {
  const strategy = createIFrameTextQuestionStrategy();
  for (const [instructions, evidence, markerPresent, evidencePresent] of [
    ['PRIVATE_REQUEST_WITHOUT_ROUTE_MARKER', fullEvidence, false, true],
    [normalFocus, 'PRIVATE_SOURCE_WITHOUT_REQUIRED_FACTS', true, false]
  ]) {
    const router = createIFrameTextFixtureRouter(), prompt = strategy.buildPrompt({ learningObjective: 'Explain Cedar procedures.',
      relevantContent: [{ content: evidence }], customPrompt: instructions, difficulty: 'moderate' });
    assert.throws(() => router.completion(request(prompt)), { code: 'IFRAME_FIXTURE_DRAFT_EVIDENCE' });
    const proof = router.proof(), check = proof.draftChecks[0];
    assert.equal(check.normalMarkerPresent, markerPresent); assert.equal(check.allFactsPresent, evidencePresent);
    assert.equal(check.combinedGatePassed, false); assert.equal(proof.counts.normalDraft, 0);
    assert(Object.values(check).every(value => typeof value === 'boolean'));
    assert.doesNotMatch(JSON.stringify(check), /PRIVATE_|SOURCE|REQUEST/u);
  }
});
test('normal UI edits actual Focus Area while retaining its LO and verifies saved and dispatched scope before accepting a result', async () => {
  const spec = await fs.readFile(new URL('../iframe-text-ai-rag.spec.ts', import.meta.url), 'utf8');
  const blueprint = spec.indexOf("name: 'Generate Plan', exact: true }).click()"), details = spec.indexOf("getByText('Blueprint details'"),
    fill = spec.indexOf('focus.fill(normalFocus)'), dispatch = spec.indexOf("const normalDispatch = page.waitForRequest");
  assert(blueprint > 0 && blueprint < details && details < fill && fill < dispatch);
  assert.match(spec, /expect\(dispatchedConfig\[0\]\.customPrompt\)\.toContain\(normalFocus\)/u);
  assert.match(spec, /learningObjectiveId: objective\._id, focusArea: normalFocus/u);
  assert.match(spec, /expect\(savedNormalPlan\[0\]\.focusArea\)\.toBe\(normalFocus\)/u);
  assert.match(spec, /expect\(blueprintRow\.locator\('\.plan-col-lo select'\)\)\.toHaveValue\(objective\._id\)/u);
  assert.doesNotMatch(spec, /selectOption\(''\)|plan-custom-prompt textarea/u);
});
test('real IFrame strategy prompts route only their explicit phase and complete evidence', () => {
  const router = createIFrameTextFixtureRouter(), strategy = createIFrameTextQuestionStrategy();
  for (const kind of ['normal', 'native']) {
    const prompt = strategy.buildPrompt({ learningObjective: 'Explain Cedar procedures.', relevantContent: [{ content: fullEvidence }],
      customPrompt: kind === 'normal' ? normalInstruction : nativeInstruction, difficulty: 'moderate' });
    const { correctAnswer, ...expected } = samples[kind]; assert.deepEqual(router.completion(request(prompt)), expected);
    assert.throws(() => router.completion(request(prompt)), { code: 'IFRAME_FIXTURE_DISPATCH_CAP' });
  }
});
test('full draft review refuses edits and incomplete evidence rather than claiming semantic success', () => {
  const router = createIFrameTextFixtureRouter(), changed = structuredClone(samples.normal); changed.content.readingText += ' changed';
  assert.throws(() => router.completion(review('normal', changed)), { code: 'IFRAME_FIXTURE_REVIEW_DRAFT_OR_EVIDENCE' });
  assert.throws(() => router.completion(review('normal', samples.normal, source.text)), { code: 'IFRAME_FIXTURE_REVIEW_DRAFT_OR_EVIDENCE' });
  assert.throws(() => router.completion(review('normal', samples.normal, fullEvidence.replace('<script>plain text only</script>', 'omitted literal'))),
    { code: 'IFRAME_FIXTURE_REVIEW_DRAFT_OR_EVIDENCE' });
  assert.deepEqual(router.completion(review('normal')).goalCoverage, [{ id: 'owned-objective', isCovered: true }]);
  assert.equal(router.proof().counts.normalReview, 1);
});
test('actual shared normal reviewer accepts complete drafts with no explicit goal contract and with exact nonzero goals', async () => {
  for (const goals of [[], [{ id: 'owned-objective', text: 'Explain all three Cedar source sections.' }],
    [{ id: 'owned-objective-one', text: 'Explain instrument functions.' }, { id: 'owned-objective-two', text: 'Explain readiness meanings.' }]]) {
    const router = createIFrameTextFixtureRouter(); let returned;
    const result = await reviewQuestionSemantics(structuredClone(samples.normal), {
      questionType: 'iframe-embed', relevantContent: [{ content: fullEvidence }], instructorRequest: normalFocus,
      requiredLearningGoals: goals,
      complete: async options => {
        returned = router.completion(request(options.prompt));
        assert.deepEqual(Object.keys(returned).sort(), [...options.jsonSchema.schema.required].sort());
        return { content: JSON.stringify(returned) };
      }
    });
    assert.deepEqual(result.content, samples.normal.content);
    assert.equal(result.reviewSummary.checks.evidenceIsSufficient, true);
    assert.equal(Object.hasOwn(returned, 'goalCoverage'), goals.length > 0);
    assert.equal(Object.hasOwn(result.reviewSummary, 'goalCoverage'), goals.length > 0);
    if (goals.length) assert.deepEqual(result.reviewSummary.goalCoverage, goals.map(goal => ({ id: goal.id, isCovered: true })));
    assert.equal(router.proof().counts.normalReview, 1);
  }
});
test('required goal coverage never silently omits empty or duplicated schema IDs', () => {
  const valid = review('normal').messages[0].content;
  for (const invalid of [valid.replace('"enum":["owned-objective"]', '"enum":[]'),
    valid.replace('"enum":["owned-objective"]', '"enum":["owned-objective","owned-objective"]')]) {
    const router = createIFrameTextFixtureRouter();
    assert.throws(() => router.completion(request(invalid)), { code: 'IFRAME_FIXTURE_REVIEW_GOAL_IDS' });
    assert.equal(router.proof().counts.normalReview, 0);
  }
});
test('actual native builder drafts then independently reviews the complete activity before typed TXT assembly', async () => {
  const router = createIFrameTextFixtureRouter(); let guards = 0;
  const generate = createIFrameTextNativeAuthoring();
  const result = await generate({ session: { _id: 'a'.repeat(24), owner: 'b'.repeat(24) },
    plan: { kind: 'initial', library: 'H5P.IFrameEmbed 1.0', instructions: nativeInstruction },
    context: { objectives: [{ id: 'owned-objective', text: 'Explain all three Cedar source sections.' }], sources: [{ excerpt: fullEvidence }] },
    completeDraft: async options => ({ content: router.completion(request(options.prompt)) }),
    completeReview: async options => ({ content: JSON.stringify(router.completion(request(options.prompt))) }),
    fresh: async () => { guards++; }
  });
  assert.deepEqual(result.iframeText.questionData, samples.native);
  assert.equal(result.iframeText.textSHA256, sha(samples.native.content.readingText));
  assert.equal(result.iframeText.fileSHA256, sha(Buffer.from('\ufeff' + samples.native.content.readingText)));
  assert.equal(router.proof().counts.nativeDraft, 1); assert.equal(router.proof().counts.nativeReview, 1);
  assert(guards >= 4);
});
test('unknown completion/model and speech-shaped requests have no fixture fallback', () => {
  const router = createIFrameTextFixtureRouter();
  assert.throws(() => router.completion(request('Unknown task')), { code: 'IFRAME_FIXTURE_UNEXPECTED_COMPLETION' });
  assert.throws(() => router.completion({ ...request('anything'), model: 'another-model' }), { code: 'IFRAME_FIXTURE_COMPLETION_SHAPE' });
  assert.equal(router.speech, undefined); assert.equal(router.proof().requests.length, 0);
});
test('embedding vectors are deterministic and meaningful retrieval is still delegated to real Qdrant', () => {
  const router = createIFrameTextFixtureRouter(), body = { model: 'text-embedding-3-small', input: ['nira sunrise', 'vesta noon'] };
  const a = router.embedding(body), b = router.embedding(body); assert.deepEqual(a, b);
  assert.equal(a.data[0].embedding.length, 1536); assert.notDeepEqual(a.data[0].embedding, a.data[1].embedding);
  assert.throws(() => router.embedding({ ...body, model: 'foreign' }), { code: 'IFRAME_FIXTURE_EMBEDDING_MODEL' });
});
test('network allowlist admits exact loopback endpoints and never speech, foreign namespaces or external origins', () => {
  const scope = { fixtureOrigin: 'http://127.0.0.1:19001', qdrantOrigin: 'http://127.0.0.1:6333',
    collection: 'create-iframe-ui-' + 'a'.repeat(32), appOrigin: 'http://localhost:8155' };
  for (const [url, method] of [[scope.fixtureOrigin + '/v1/chat/completions', 'POST'], [scope.fixtureOrigin + '/v1/embeddings', 'POST'],
    [scope.qdrantOrigin + '/collections', 'GET'], [scope.qdrantOrigin + '/collections/' + scope.collection + '/points/search', 'POST']]) assert.equal(isIFrameWorkflowFetchAllowed(url, method, scope), true);
  for (const [url, method] of [[scope.fixtureOrigin + '/v1/audio/speech', 'POST'], [scope.fixtureOrigin + '/v1/embeddings?x=1', 'POST'],
    [scope.qdrantOrigin + '/', 'DELETE'], [scope.qdrantOrigin + '/collections/foreign', 'DELETE'], ['https://api.openai.com/v1/chat/completions', 'POST']]) assert.equal(isIFrameWorkflowFetchAllowed(url, method, scope), false);
});
test('guarded transport disables redirects without making a real network request', async () => {
  const original = globalThis.fetch, calls = [], violations = [];
  globalThis.fetch = async (_input, options) => { calls.push(options); return Response.json({ fixtureOnly: true }); };
  const boundary = installIFrameLoopbackBoundary({ fixture: { origin: 'http://127.0.0.1:19001', noteViolation: code => violations.push(code) },
    qdrantOrigin: 'http://127.0.0.1:6333', collection: 'create-iframe-ui-' + 'a'.repeat(32), appOrigin: 'http://localhost:8155' });
  try { await fetch('http://127.0.0.1:19001/v1/chat/completions', { method: 'POST' });
    await assert.rejects(fetch('https://api.openai.com/v1/audio/speech', { method: 'POST' }), /IFRAME_NETWORK_BOUNDARY/);
    assert.equal(calls.length, 1); assert.equal(calls[0].redirect, 'error'); assert.equal(violations.length, 1);
  } finally { boundary.restore(); globalThis.fetch = original; }
});
test('shared process cleanup targets only observed descendants with unchanged identity, using injected observations', async () => {
  let rows = [{ pid: 10, ppid: 1, state: 'S', started: 'root' }, { pid: 11, ppid: 10, state: 'S', started: 'child' }];
  const killed = [], tracker = createProcessTracker({ rootPID: 10, snapshot: async () => rows, kill: (pid, signal) => killed.push([pid, signal]) });
  await tracker.scan(); rows = [{ pid: 10, ppid: 1, state: 'S', started: 'root' }, { pid: 11, ppid: 1, state: 'S', started: 'reused' }];
  await tracker.signalAll('SIGTERM'); assert.deepEqual(killed, [[10, 'SIGTERM']]);
});
