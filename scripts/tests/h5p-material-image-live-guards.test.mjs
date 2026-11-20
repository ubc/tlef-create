import test from 'node:test';
import strict from 'node:assert/strict';
import { LIMITS, NATIVE_SUPPLEMENT_SCOPE, NATIVE_SUPPLEMENT_LIMITS, PRIOR_NORMAL_V2_RUN_ID, MATERIAL_IMAGE_NATIVE_SUPPLEMENT_PURPOSE,
  MATERIAL_IMAGE_LIVE_PURPOSE, MATERIAL_IMAGE_LIVE_PROVIDER_ORIGIN, MATERIAL_IMAGE_LIVE_REVIEW_POLICY_VERSION, hasCurrentImageFeedbackReview,
  validateNormalSourceCompatibility, validatePriorNormalV2Proof, assertExplicitImageTestApproval, nativeAcceptanceSessionRequest,
  liveCheckpointCollections, acceptanceWorkIsIdle, createVisionLiveDispatchGuard, officialEndpoint, sha } from '../h5p-material-image-live-guards.mjs';

const pixels = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), other = Buffer.concat([pixels, Buffer.from('native')]);
const samples = { normal: { imageSHA256: sha(pixels), bytes: pixels.length }, native: { imageSHA256: sha(other), bytes: other.length } };
const model = 'gpt-6-luna', collection = 'create-material-image-live-' + 'a'.repeat(32);
const draft = { questionText: 'Which region?', correctAnswer: 'Green', alt: 'Two visible regions.', options: [{ text: 'Green', isCorrect: true }, { text: 'Blue', isCorrect: false }] };
const optionFeedbackChecks = count => Array.from({ length: count }, (_, optionIndex) => ({ optionIndex, chosenFeedbackIsConsistent: true, notChosenFeedbackIsConsistent: true }));
const review = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true, followsInstructorRequest: true,
  evidenceIsSufficient: true, imageIsReadable: true, questionRequiresImage: true, answerIsUnambiguous: true, goalCoverage: [], optionFeedbackChecks: optionFeedbackChecks(2) };
const providerResponse = value => JSON.stringify({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(value) }] }] });
const embeddingResponse = (count = 1, encoding = 'float') => JSON.stringify({ model: 'text-embedding-3-small', data: Array.from({ length: count }, (_, index) => ({ index,
  embedding: encoding === 'base64' ? Buffer.alloc(1536 * 4).toString('base64') : Array(1536).fill(0.125) })) });
function state({ scope = 'full', fetch = async (input, init) => {
  const request = JSON.parse(init.body);
  return new Response(String(input).endsWith('/embeddings') ? embeddingResponse(Array.isArray(request.input) ? request.input.length : 1, request.encoding_format)
    : providerResponse(request.text?.format?.name === 'material_image_question_review' ? review : draft), { headers: { 'Content-Type': 'application/json' } });
} } = {}) {
  let phase = 'normal'; const controller = new AbortController(), calls = [];
  const guard = createVisionLiveDispatchGuard({ fetchImpl: async (...args) => { calls.push(args); return fetch(...args); }, phase: () => phase,
    signal: controller.signal, model, embeddingModel: 'text-embedding-3-small', samples, qdrantBase: 'http://127.0.0.1:6333', collection, scope });
  guard.configure({ modelBase: 'https://api.openai.com/v1', embeddingBase: 'https://api.openai.com/v1', actualModel: model, actualEmbeddingModel: 'text-embedding-3-small' });
  guard.setLoopback('http://127.0.0.1:43210');
  return { guard, controller, calls, phase: value => { phase = value; } };
}
function vision(lane = 'normal', kind = 'draft') {
  const bytes = lane === 'normal' ? pixels : other, marker = lane === 'normal' ? 'MATERIAL_IMAGE_UI_NORMAL' : 'MATERIAL_IMAGE_UI_NATIVE';
  return { model, stream: false, store: false, input: [{ role: 'user', content: [
    { type: 'input_text', text: marker + '\nTASK DATA: ' + JSON.stringify({ relevantContent: [{ content: 'Synthetic-only source.' }], image: { sourceReference: { materialImageSha256: samples[lane].imageSHA256 } } }) },
    { type: 'input_image', detail: 'high', image_url: 'data:image/png;base64,' + bytes.toString('base64') }
  ] }], text: { format: { type: 'json_schema', strict: true, name: kind === 'draft' ? 'material_image_single_choice' : 'material_image_question_review' } } };
}
const post = (state, body, route = 'responses') => state.guard.fetch('https://api.openai.com/v1/' + route, { method: 'POST', body: JSON.stringify(body) });

function priorV2Fixture() {
  const options = draft.options.map((option, order) => ({ ...option, order, tip: 'Inspect the image.',
    chosenFeedback: option.isCorrect ? 'Correct: green is left.' : 'Blue is right.',
    notChosenFeedback: option.isCorrect ? 'Green should be selected.' : 'Appropriate to omit blue.' }));
  const image = { version: 'material-image-single-choice-v1', imageId: 'mi_' + '1'.repeat(32), materialId: 'material-pdf',
    sha256: samples.normal.imageSHA256, generationReceiptId: 'receipt', alt: draft.alt };
  const summary = { policyVersion: MATERIAL_IMAGE_LIVE_REVIEW_POLICY_VERSION, mediaInspection: 'vision-performed', imageSHA256: image.sha256,
    materialImageGenerationReceiptId: image.generationReceiptId, checks: Object.fromEntries(['contentIsValid', 'answerIsCorrect', 'rubricIsAppropriate',
      'feedbackIsConsistent', 'followsInstructorRequest', 'evidenceIsSufficient'].map(key => [key, true])),
    visualChecks: { imageIsReadable: true, questionRequiresImage: true, answerIsUnambiguous: true }, optionFeedbackChecks: optionFeedbackChecks(2) };
  const question = { _id: 'question', quiz: 'quiz', createdBy: 'owner', type: 'multiple-choice', questionText: draft.questionText,
    content: { selectionMode: 'single', options, materialImage: image }, correctAnswer: 'Green', explanation: 'Green left; blue right.', generationMetadata: { reviewSummary: summary } };
  const report = { runId: PRIOR_NORMAL_V2_RUN_ID, success: false, realProviderAcceptance: false, browserExecuted: false, syntheticOnly: true,
    firstFailure: { code: 'VISION_LIVE_TEXT_ONLY_PHASE' }, calls: { responses: 6, embeddings: 7, tts: 0, normalVision: 2, nativeVision: 0, nativePlanning: 4 },
    checkpoints: [{ name: 'normal_actual_http_visual_question', completed: true, durableReplayNoPaid: true, reloadExportNoPaid: true,
      imageSHA256: image.sha256, packageSHA256: 'a'.repeat(64) }] };
  const raw = ['draft', 'review'].map(visionPhase => { const value = visionPhase === 'review' ? review
    : { ...draft, options, explanation: question.explanation };
    const responseUtf8 = providerResponse(value);
    return { kind: 'responses', phase: 'normal', lane: 'normal', visionPhase, requestCount: 1, guardObservedUsable: true,
      imageSHA256: image.sha256, canonicalDraftOptionCount: 2, inputSHA256: sha(visionPhase), responseUtf8, responseSHA256: sha(responseUtf8) }; });
  const receipt = { _id: 'receipt', scopeKind: 'quiz', scopeId: 'quiz', owner: 'owner', phase: 'completed', policyVersion: MATERIAL_IMAGE_LIVE_REVIEW_POLICY_VERSION,
    image, imageBytes: pixels.toString('base64'), draftResponse: { imageSHA256s: [image.sha256], retries: 0 }, reviewResponse: { imageSHA256s: [image.sha256], retries: 0 }, result: structuredClone(question) };
  const materials = ['text', 'pdf', 'docx'].map(type => ({ _id: 'material-' + type, type, uploadedBy: 'owner', processingStatus: 'completed',
    processingMetadata: { chunkCount: 1, embeddedChunkCount: 1 } }));
  return { report, question, raw, dispatch: { counts: structuredClone(report.calls), calls: raw.map(row => ({ ...row })) },
    domain: { questions: [structuredClone(question)], materialimagequestionreceipts: [receipt], materials,
      questiongenerationjobs: [{ status: 'succeeded', active: false, questionIds: ['question'] }] },
    references: materials.map(row => ({ materialId: row._id, materialName: row.type, sourceFile: row.type, excerpt: 'Synthetic source.', chunkIndex: 0 })),
    objective: { text: 'Identify the requested region.', generationMetadata: { isAIGenerated: false } },
    quality: { sourceRunId: PRIOR_NORMAL_V2_RUN_ID, decision: 'PASS_REAL_NORMAL_V2_THIS_SAMPLE', overallRunAcceptance: false,
      nativeAcceptance: false, normalActualHttpQuality: 'PASS_THIS_SAMPLE', verified: { allEvidenceChecked: true }, learnerFeedbackAudit: { independentOfModelFlags: true } },
    semantic: { runId: PRIOR_NORMAL_V2_RUN_ID, overallRun: 'FAIL', realProviderAcceptance: false,
      normalActualImageAndQuestionSemantics: 'PASS', normalLearnerFeedback: 'PASS', normalSourceTaskAndLearningObjective: 'PASS', independentEvidenceChecks: { allChecked: true },
      optionFeedbackReview: options.map((option, optionIndex) => ({ optionIndex, optionText: option.text, chosenFeedback: option.chosenFeedback,
        notChosenFeedback: option.notChosenFeedback, chosenSemanticVerdict: 'PASS', notChosenSemanticVerdict: 'PASS' })) }, pixelSHA256: image.sha256, packageSHA256: 'a'.repeat(64) };
}

test('native supplement requires a new exact scope, six-call budget and prior v2 proof authority', () => {
  const approved = { kind: 'explicit-user-approval', scope: NATIVE_SUPPLEMENT_SCOPE, purpose: MATERIAL_IMAGE_NATIVE_SUPPLEMENT_PURPOSE,
    providerOrigin: MATERIAL_IMAGE_LIVE_PROVIDER_ORIGIN, planSHA256: 'a'.repeat(64), payloadSHA256: 'b'.repeat(64), priorNormalProofSHA256: 'c'.repeat(64),
    limits: NATIVE_SUPPLEMENT_LIMITS, limitsExplicitlyApprovedByUser: true, syntheticOnly: true, firstFailureStops: true,
    userApprovalQuote: 'UNIT TEST ONLY: approve a new synthetic native supplement within6/16/0.', provenance: 'Unit-test human-reply fixture, never an actual approval.' };
  const verify = authority => assertExplicitImageTestApproval({ authority, scope: NATIVE_SUPPLEMENT_SCOPE,
    planSHA256: approved.planSHA256, payloadSHA256: approved.payloadSHA256, priorNormalProofSHA256: approved.priorNormalProofSHA256 });
  strict.doesNotThrow(() => verify(approved));
  for (const change of [{ scope: undefined }, { scope: 'native-followup' }, { purpose: MATERIAL_IMAGE_LIVE_PURPOSE }, { limits: LIMITS },
    { priorNormalProofSHA256: 'd'.repeat(64) }, { kind: 'current-user-task' }, { limitsExplicitlyApprovedByUser: false }]) {
    strict.throws(() => verify({ ...approved, ...change }), { code: 'VISION_LIVE_EXPLICIT_IMAGE_APPROVAL_REQUIRED' });
  }
});
test('prior normal evidence admits only exact native-agent and QA source changes, failing unknown normal drift', () => {
  const before = ['routes/create/services/materialImageQuestionGenerationService.js', 'routes/create/services/authoring/authoringAgent.js',
    'e2e/support/materialImageLocalFixture.mjs'].map(path => ({ path, bytes: 10, sha256: 'a'.repeat(64) }));
  const allowed = before.map(row => row.path.includes('authoringAgent') ? { ...row, sha256: 'b'.repeat(64) } : row);
  strict.equal(validateNormalSourceCompatibility(before, allowed).length, 1);
  for (const after of [[{ ...before[0], sha256: 'b'.repeat(64) }, ...before.slice(1)], before.slice(1),
    [...before, { path: 'routes/create/services/authoring/authoringContext.js', bytes: 10, sha256: 'b'.repeat(64) }]]) {
    strict.throws(() => validateNormalSourceCompatibility(before, after), { code: 'VISION_LIVE_NORMAL_SOURCE_DRIFT' });
  }
});
test('prior v2 proof preserves failed overall status while accepting only independently checked exact normal evidence', () => {
  const prior = priorV2Fixture(), result = validatePriorNormalV2Proof(prior);
  strict.equal(result.normalV2AcceptedThisSample, true); strict.equal(result.originalOverallSuccess, false); strict.equal(result.nativeAcceptanceFromPrior, false);
  const serialized = structuredClone(prior); serialized.question.createdBy = { _id: 'owner', id: 'owner' };
  serialized.question.content.cards = []; serialized.domain.questions[0].content.words = [];
  serialized.question.content.options.forEach((option, index) => { option._id = String(index); option.id = String(index); });
  strict.equal(validatePriorNormalV2Proof(serialized).normalV2AcceptedThisSample, true);
  for (const change of [data => { data.report.success = true; }, data => { data.report.runId = 'v1-old-run'; },
    data => { data.question.generationMetadata.reviewSummary.policyVersion = 'material-image-vision-review-v1'; },
    data => { data.domain.materialimagequestionreceipts[0].policyVersion = 'material-image-vision-review-v1'; },
    data => { data.quality.decision = 'UNAPPROVED'; }, data => { data.semantic.normalLearnerFeedback = 'FAIL'; },
    data => { data.question.content.options[0].notChosenFeedback = 'Wrong: omit the correct option.'; },
    data => { data.raw[0].responseUtf8 += 'x'; }, data => { data.domain.materialimagequestionreceipts[0].imageBytes = 'changed'; },
    data => { data.references.pop(); }, data => { data.packageSHA256 = 'b'.repeat(64); },
    data => { data.question.content.cards = ['unexpected content']; }, data => { data.question.content.options[0].unexpectedFeedback = 'changed'; }]) {
    const changed = structuredClone(prior); change(changed);
    strict.throws(() => validatePriorNormalV2Proof(changed), { code: 'VISION_LIVE_PRIOR_NORMAL_V2_PROOF_INVALID' });
  }
});
test('native supplement permits four planning and two native vision calls, with no normal-phase spend', async () => {
  const s = state({ scope: NATIVE_SUPPLEMENT_SCOPE }); s.phase('native-plan');
  for (let index = 0; index < 4; index++) await post(s, { model, input: 'Assess whether an instructor brief is clear enough ' + index,
    stream: true, max_output_tokens: 1800, text: { format: { type: 'json_object' } } });
  s.phase('native-generate'); await post(s, vision('native')); await post(s, vision('native', 'review'));
  strict.deepEqual(s.guard.counts, { responses: 6, embeddings: 0, tts: 0, normalVision: 0, nativeVision: 2, nativePlanning: 4 });
  s.phase('native-plan'); await strict.rejects(post(s, { model, input: 'Assess whether an instructor brief is clear enough extra',
    stream: true, max_output_tokens: 1800, text: { format: { type: 'json_object' } } }), { code: 'VISION_LIVE_RESPONSES_BUDGET_OR_MODEL' });
  strict.equal(s.calls.length, 6);
  for (const route of ['responses', 'embeddings']) {
    const blocked = state({ scope: NATIVE_SUPPLEMENT_SCOPE });
    await strict.rejects(post(blocked, route === 'responses' ? vision() : { model: 'text-embedding-3-small', input: 'No normal spend.' }, route), { code: 'VISION_LIVE_SUPPLEMENT_NORMAL_PAID_FORBIDDEN' });
    strict.equal(blocked.calls.length, 0);
  }
});
test('native supplement embeddings retain the independent sixteen-request cap', async () => {
  const s = state({ scope: NATIVE_SUPPLEMENT_SCOPE }); s.phase('materials');
  for (let index = 0; index < 16; index++) await post(s, { model: 'text-embedding-3-small', input: 'Fresh synthetic material ' + index }, 'embeddings');
  await strict.rejects(post(s, { model: 'text-embedding-3-small', input: 'Overflow synthetic material.' }, 'embeddings'), { code: 'VISION_LIVE_EMBEDDING_BUDGET_OR_INPUT' });
  strict.equal(s.calls.length, 16); strict.equal(s.guard.counts.embeddings, 16); strict.equal(s.guard.counts.responses, 0);
});

test('native acceptance creates an independent Studio activity with explicit material and objective context', () => {
  const input = { runId: 'a'.repeat(32), courseId: 'b'.repeat(24), materialIds: ['c'.repeat(24), 'd'.repeat(24)], objectiveId: 'e'.repeat(24), instructions: 'Use the owned DOCX image.' };
  const body = nativeAcceptanceSessionRequest({ ...input, quizId: 'f'.repeat(24), contextCourse: true });
  strict.equal(Object.hasOwn(body, 'quizId'), false); strict.equal(body.contextCourse, false);
  strict.deepEqual(body.materialIds, input.materialIds); strict.deepEqual(body.objectiveIds, [input.objectiveId]);
  strict.equal(body.mode, 'build'); strict.equal(body.instructions, input.instructions);
  body.materialIds.pop(); strict.equal(input.materialIds.length, 2);
  strict.throws(() => nativeAcceptanceSessionRequest({ ...input, materialIds: [input.materialIds[0], input.materialIds[0]] }), { code: 'VISION_LIVE_NATIVE_SESSION_INPUT' });
});
test('private checkpoints resolve exact production model collections including Studio authoring prefixes', () => {
  const registry = Object.fromEntries(['Material', 'Question', 'QuestionGenerationJob', 'MaterialImageQuestionReceipt',
    'StudioAuthoringRun', 'StudioAuthoringVersion', 'StudioAuthoringSession'].map(key => [key, { collection: { name: key.toLowerCase() + 's' } }]));
  const names = liveCheckpointCollections(registry);
  strict.ok(names.includes('studioauthoringruns')); strict.ok(names.includes('studioauthoringversions')); strict.ok(names.includes('studioauthoringsessions'));
  strict.equal(names.some(name => /^authoring/u.test(name)), false);
  delete registry.StudioAuthoringVersion;
  strict.throws(() => liveCheckpointCollections(registry), { code: 'VISION_LIVE_CHECKPOINT_MODELS_REQUIRED' });
});
test('cleanup treats queued or waiting authoring work, sessions, HTTP and uncertain processor shutdown as active', () => {
  const idle = { pending: 0, activeHTTP: 0, authoringRuns: 0, authoringSessions: 0, normalJobs: 0,
    currentMaterialJobs: 0, queuedMaterialJobs: 0, pendingMaterials: 0, processorStopped: true };
  strict.equal(acceptanceWorkIsIdle(idle), true);
  for (const key of Object.keys(idle).filter(key => key !== 'processorStopped')) strict.equal(acceptanceWorkIsIdle({ ...idle, [key]: 1 }), false, key);
  strict.equal(acceptanceWorkIsIdle({ ...idle, processorStopped: false }), false); strict.equal(acceptanceWorkIsIdle({}), false);
});
test('only explicit new image-test approval binds exact purpose, provider, budget, human quote and provenance', () => {
  const approved = { kind: 'explicit-user-approval', purpose: MATERIAL_IMAGE_LIVE_PURPOSE, providerOrigin: MATERIAL_IMAGE_LIVE_PROVIDER_ORIGIN,
    planSHA256: 'a'.repeat(64), payloadSHA256: 'b'.repeat(64), limits: LIMITS, limitsExplicitlyApprovedByUser: true, syntheticOnly: true, firstFailureStops: true,
    userApprovalQuote: 'UNIT TEST FIXTURE ONLY: approve the synthetic image tests to official OpenAI within 8 Responses, 16 embeddings, 0 TTS; stop on first failure.',
    provenance: 'Unit test fixture modelling a future explicit human reply; this is not an actual approval receipt.' };
  strict.doesNotThrow(() => assertExplicitImageTestApproval({ authority: approved, planSHA256: approved.planSHA256, payloadSHA256: approved.payloadSHA256 }));
  for (const changed of [{ ...approved, kind: 'old-audio-approval', purpose: 'Audio synthetic Lumen tests' },
    { ...approved, kind: 'current-user-task', limitsExplicitlyApprovedByUser: false }, { ...approved, purpose: 'General implementation and local workflow tests' },
    { ...approved, providerOrigin: 'https://proxy.invalid' }, { ...approved, limits: { ...LIMITS, tts: 1 } }, { ...approved, limits: { ...LIMITS, responses: 9 } },
    { ...approved, limits: { ...LIMITS, embeddings: 17 } }, { ...approved, planSHA256: 'c'.repeat(64) }, { ...approved, payloadSHA256: 'c'.repeat(64) },
    { ...approved, syntheticOnly: false }, { ...approved, firstFailureStops: false }, { ...approved, limitsExplicitlyApprovedByUser: false },
    { ...approved, userApprovalQuote: '' }, { ...approved, userApprovalQuote: '   ' }, { ...approved, provenance: '' }, { ...approved, provenance: '   ' }]) {
    strict.throws(() => assertExplicitImageTestApproval({ authority: changed, planSHA256: approved.planSHA256, payloadSHA256: approved.payloadSHA256 }), { code: 'VISION_LIVE_EXPLICIT_IMAGE_APPROVAL_REQUIRED' });
  }
});
test('official provider URL validation rejects proxies, URL credentials and query-bearing endpoints', () => {
  strict.equal(officialEndpoint('https://api.openai.com/v1/', '/responses'), 'https://api.openai.com/v1/responses');
  for (const url of ['http://api.openai.com/v1', 'https://proxy.invalid/v1', 'https://user:secret@api.openai.com/v1', 'https://api.openai.com/v1?x=1', 'https://api.openai.com/v1#x']) {
    strict.throws(() => officialEndpoint(url, '/responses'), { code: 'VISION_LIVE_PROVIDER_OUTSIDE_PLAN' });
  }
});
test('local Qdrant destination must be the exact loopback service and cannot carry a base path', () => {
  for (const qdrantBase of ['http://127.0.0.1:6334', 'http://127.0.0.1:6333/proxy', 'http://example.invalid:6333', 'https://127.0.0.1:6333']) {
    strict.throws(() => createVisionLiveDispatchGuard({ fetchImpl: async () => {}, phase: () => 'materials', signal: new AbortController().signal,
      model, embeddingModel: 'text-embedding-3-small', samples, qdrantBase, collection }), { code: 'VISION_LIVE_LOCAL_VECTOR_REQUIRED' });
  }
});
test('one draft and independent review per lane retain exact real response bodies and image hashes', async () => {
  const s = state();
  for (const lane of ['normal', 'native']) {
    s.phase(lane === 'normal' ? 'normal' : 'native-generate');
    for (const kind of ['draft', 'review']) strict.equal(await (await post(s, vision(lane, kind))).text(), providerResponse(kind === 'draft' ? draft : review));
  }
  strict.deepEqual(s.guard.counts, { responses: 4, embeddings: 0, tts: 0, normalVision: 2, nativeVision: 2, nativePlanning: 0 });
  strict.equal(s.guard.rawVisionResponses.length, 4);
  strict.deepEqual(s.guard.calls.map(call => [call.lane, call.visionPhase, call.imageSHA256]), [
    ['normal', 'draft', samples.normal.imageSHA256], ['normal', 'review', samples.normal.imageSHA256], ['native', 'draft', samples.native.imageSHA256], ['native', 'review', samples.native.imageSHA256] ]);
  strict.ok(s.calls.every(([, init]) => init.redirect === 'error'));
});
test('changed pixels are refused before the first request and close all later paid dispatch', async () => {
  const s = state(), body = vision(); body.input[0].content[1].image_url = 'data:image/png;base64,' + other.toString('base64');
  await strict.rejects(post(s, body), { code: 'VISION_LIVE_PIXEL_SHA_CHANGED' }); strict.equal(s.calls.length, 0);
  await strict.rejects(post(s, vision()), { code: 'VISION_LIVE_PAID_DISPATCH_CLOSED' }); strict.equal(s.calls.length, 0);
});
test('remote image URLs, wrong lane, missing evidence and unapproved schemas are refused before spend', async () => {
  const changed = [body => { body.input[0].content[1].image_url = 'https://private.invalid/image'; },
    body => { body.text.format.name = 'unapproved'; }, body => { body.input[0].content[0].text = 'MATERIAL_IMAGE_UI_NORMAL\nTASK DATA: {}'; },
    body => { body.model = 'silent-replacement-model'; }, body => { body.stream = true; }];
  for (const change of changed) { const s = state(), body = vision(); change(body); await strict.rejects(post(s, body)); strict.equal(s.calls.length, 0); }
  const s = state(); s.phase('native-plan'); await strict.rejects(post(s, vision('native'))); strict.equal(s.calls.length, 0);
});
test('review-before-draft and duplicate paid vision phases are refused', async () => {
  const early = state(); await strict.rejects(post(early, vision('normal', 'review')), { code: 'VISION_LIVE_VISION_PHASE_REPLAY' }); strict.equal(early.calls.length, 0);
  const duplicate = state(); await post(duplicate, vision()); await strict.rejects(post(duplicate, vision()), { code: 'VISION_LIVE_PAID_REPLAY_BLOCKED' }); strict.equal(duplicate.calls.length, 1);
});
test('no Chat Completions, speech, unrelated host or unowned Qdrant mutation can be dispatched', async () => {
  for (const [url, method] of [['https://api.openai.com/v1/chat/completions', 'POST'], ['https://api.openai.com/v1/audio/speech', 'POST'],
    ['https://example.invalid/', 'GET'], ['http://127.0.0.1:6333/collections/existing', 'DELETE']]) {
    const s = state(); await strict.rejects(s.guard.fetch(url, { method })); strict.equal(s.calls.length, 0);
  }
});
test('only native planning can consume the four additional text Responses', async () => {
  const s = state(); s.phase('native-plan');
  const request = index => ({ model, input: 'Assess whether an instructor brief is clear enough ' + index, stream: true, max_output_tokens: 1800, text: { format: { type: 'json_object' } } });
  for (let index = 0; index < 4; index++) await post(s, request(index));
  await strict.rejects(post(s, request(4)), { code: 'VISION_LIVE_TEXT_ONLY_PHASE' });
  strict.equal(s.guard.counts.responses, 4); strict.equal(s.calls.length, 4);
  const normal = state(); await strict.rejects(post(normal, { model, input: 'text-only fallback' }), { code: 'VISION_LIVE_TEXT_ONLY_PHASE' });
});
test('successful Responses fingerprints and argument-repair prompts cannot start an automatic paid repetition', async () => {
  const body = { model, input: 'Assess whether an instructor brief is clear enough for the synthetic task.', stream: true, max_output_tokens: 1800, text: { format: { type: 'json_object' } } };
  const same = state(); same.phase('native-plan'); await post(same, body);
  await strict.rejects(post(same, body), { code: 'VISION_LIVE_PAID_REPLAY_BLOCKED' }); strict.equal(same.calls.length, 1);
  const repair = state(); repair.phase('native-plan');
  await strict.rejects(post(repair, { ...body, input: 'AUTHORING_FINAL_DECISION_INVALID END OF TASK DATA. Respond with one action decision' }), { code: 'VISION_LIVE_AUTOMATIC_REPAIR_FORBIDDEN' });
  strict.equal(repair.calls.length, 0);
});
test('native planning cannot purchase another decision after a failed tool or failed local precondition', async () => {
  const request = observations => ({ model, input: 'Instructions.\n\n' + JSON.stringify({ observations })
    + '\n\nEND OF TASK DATA. Respond with one action decision', stream: true, max_output_tokens: 1800, text: { format: { type: 'json_object' } } });
  const valid = state(); valid.phase('native-plan');
  await post(valid, request([{ tool: 'list_activity_types', result: { types: [], pagination: { hasMore: true } } }])); strict.equal(valid.calls.length, 1);
  for (const row of [{ tool: 'read_material', result: { error: true, message: 'Invalid arguments.' } },
    { tool: 'check_requirements', result: { ready: false } }, { tool: 'check_question_revision', result: { valid: false } },
    { tool: 'validate_final_decision', result: {} }]) {
    const failed = state(); failed.phase('native-plan');
    await strict.rejects(post(failed, request([row])), { code: 'VISION_LIVE_AUTOMATIC_REPAIR_FORBIDDEN' }); strict.equal(failed.calls.length, 0);
  }
});
test('an invalid HTTP200 vision body closes paid admission while preserving the actual returned bytes', async () => {
  const s = state({ fetch: async () => new Response('{invalid-json') });
  strict.equal(await (await post(s, vision())).text(), '{invalid-json');
  strict.equal(s.guard.rawVisionResponses[0].responseUtf8, '{invalid-json');
  strict.equal(s.guard.rawVisionResponses[0].guardObservedUsable, false);
  await strict.rejects(post(s, vision('normal', 'review')), { code: 'VISION_LIVE_PAID_DISPATCH_CLOSED' });
  strict.equal(s.calls.length, 1);
});
test('a false independent visual verdict blocks subsequent paid calls without rewriting the verdict', async () => {
  const rejected = { ...review, answerIsUnambiguous: false };
  const s = state({ fetch: async (_input, init) => new Response(providerResponse(JSON.parse(init.body).text.format.name === 'material_image_question_review' ? rejected : draft)) });
  await post(s, vision()); strict.equal(await (await post(s, vision('normal', 'review'))).text(), providerResponse(rejected));
  s.phase('native-plan');
  await strict.rejects(post(s, { model, input: 'Assess whether an instructor brief is clear enough', stream: true, max_output_tokens: 1800, text: { format: { type: 'json_object' } } }), { code: 'VISION_LIVE_PAID_DISPATCH_CLOSED' });
  strict.equal(s.calls.length, 2);
});
test('new acceptance requires the current saved policy and complete individual learner-feedback verdicts', () => {
  const summary = { policyVersion: MATERIAL_IMAGE_LIVE_REVIEW_POLICY_VERSION, checks: { feedbackIsConsistent: true }, optionFeedbackChecks: optionFeedbackChecks(2) };
  strict.equal(hasCurrentImageFeedbackReview(summary, 2), true);
  strict.equal(hasCurrentImageFeedbackReview({ ...summary, policyVersion: 'material-image-vision-review-v1' }, 2), false);
  strict.equal(hasCurrentImageFeedbackReview({ ...summary, optionFeedbackChecks: undefined }, 2), false);
  strict.equal(hasCurrentImageFeedbackReview({ ...summary, checks: { feedbackIsConsistent: false } }, 2), false);
  strict.equal(hasCurrentImageFeedbackReview(summary, 3), false);
});
test('aggregate-only or inconsistent per-option feedback reviews close admission while preserving actual raw verdicts', async () => {
  const invalidChecks = [undefined, [], optionFeedbackChecks(1), optionFeedbackChecks(3),
    [{ ...optionFeedbackChecks(2)[0], optionIndex: 1 }, optionFeedbackChecks(2)[1]],
    [optionFeedbackChecks(2)[0], { ...optionFeedbackChecks(2)[1], optionIndex: 2 }],
    [optionFeedbackChecks(2)[0], { ...optionFeedbackChecks(2)[1], optionIndex: 0.5 }],
    [{ ...optionFeedbackChecks(2)[0], chosenFeedbackIsConsistent: false }, optionFeedbackChecks(2)[1]],
    [optionFeedbackChecks(2)[0], { ...optionFeedbackChecks(2)[1], notChosenFeedbackIsConsistent: false }],
    [{ ...optionFeedbackChecks(2)[0], unexpected: true }, optionFeedbackChecks(2)[1]]];
  for (const checks of invalidChecks) {
    const rejected = { ...review, optionFeedbackChecks: checks };
    const s = state({ fetch: async (_input, init) => new Response(providerResponse(JSON.parse(init.body).text.format.name === 'material_image_question_review' ? rejected : draft)) });
    await post(s, vision()); const bytes = await (await post(s, vision('normal', 'review'))).text();
    strict.equal(bytes, providerResponse(rejected)); strict.equal(s.guard.rawVisionResponses[1].responseUtf8, bytes);
    strict.equal(s.guard.rawVisionResponses[1].guardObservedUsable, false);
    s.phase('native-plan');
    await strict.rejects(post(s, { model, input: 'Assess whether an instructor brief is clear enough', stream: true, max_output_tokens: 1800, text: { format: { type: 'json_object' } } }), { code: 'VISION_LIVE_PAID_DISPATCH_CLOSED' });
    strict.equal(s.calls.length, 2);
  }
});
test('each lane review is bound to its own successful actual draft option count', async () => {
  const three = { ...draft, options: [...draft.options, { text: 'Orange', isCorrect: false }] };
  const s = state({ fetch: async (_input, init) => {
    const body = JSON.parse(init.body), isReview = body.text.format.name === 'material_image_question_review';
    const native = body.input[0].content[1].image_url.endsWith(other.toString('base64'));
    return new Response(providerResponse(isReview ? { ...review, optionFeedbackChecks: optionFeedbackChecks(native ? 2 : 3).reverse() } : native ? draft : three));
  } });
  for (const lane of ['normal', 'native']) { s.phase(lane === 'normal' ? 'normal' : 'native-generate'); await post(s, vision(lane)); await post(s, vision(lane, 'review')); }
  strict.deepEqual(s.guard.rawVisionResponses.map(row => row.canonicalDraftOptionCount), [3, 3, 2, 2]);
  const mismatch = state({ fetch: async (_input, init) => new Response(providerResponse(JSON.parse(init.body).text.format.name === 'material_image_question_review' ? review : three)) });
  await post(mismatch, vision()); await post(mismatch, vision('normal', 'review'));
  strict.equal(mismatch.guard.rawVisionResponses[1].guardObservedUsable, false);
  strict.deepEqual(mismatch.guard.firstFailure, { code: 'VISION_LIVE_INVALID_OR_REJECTED_VISION_RESPONSE' });
});
test('physical embedding dispatches stop at sixteen and never fall back to another model', async () => {
  const s = state(); s.phase('materials');
  for (let index = 0; index < 16; index++) await post(s, { model: 'text-embedding-3-small', input: 'Synthetic material ' + index }, 'embeddings');
  await strict.rejects(post(s, { model: 'text-embedding-3-small', input: 'Synthetic material overflow' }, 'embeddings'), { code: 'VISION_LIVE_EMBEDDING_BUDGET_OR_INPUT' });
  strict.equal(s.calls.length, 16); strict.equal(s.guard.counts.embeddings, 16);
});
test('actual float and SDK base64 embedding responses are validated without replacing their bytes', async () => {
  for (const encoding of ['float', 'base64']) {
    const s = state(); s.phase('materials');
    const response = await post(s, { model: 'text-embedding-3-small', input: ['Synthetic text one.', 'Synthetic text two.'], encoding_format: encoding }, 'embeddings');
    strict.equal(await response.text(), embeddingResponse(2, encoding)); strict.equal(s.guard.calls[0].guardObservedUsable, true);
    strict.equal(s.guard.calls[0].responseSHA256, sha(embeddingResponse(2, encoding)));
  }
});
test('malformed HTTP200 embedding payload closes admission before any later material can purchase embeddings', async () => {
  for (const response of ['{invalid', JSON.stringify({ model: 'text-embedding-3-small', data: [{ index: 0, embedding: [1, 2] }] }),
    JSON.stringify({ model: 'text-embedding-3-small', data: [{ index: 1, embedding: Array(1536).fill(0) }] })]) {
    const s = state({ fetch: async () => new Response(response) }); s.phase('materials');
    const body = { model: 'text-embedding-3-small', input: 'Synthetic source.' };
    strict.equal(await (await post(s, body, 'embeddings')).text(), response);
    await strict.rejects(post(s, { ...body, input: 'Another synthetic material.' }, 'embeddings'), { code: 'VISION_LIVE_PAID_DISPATCH_CLOSED' });
    strict.equal(s.calls.length, 1); strict.deepEqual(s.guard.firstFailure, { code: 'VISION_LIVE_INVALID_EMBEDDING_RESPONSE' });
  }
});
test('first provider non-2xx stops all further model calls without retry', async () => {
  const s = state({ fetch: async () => new Response('synthetic-private-provider-body', { status: 429 }) });
  strict.equal((await post(s, vision())).status, 429);
  await strict.rejects(post(s, vision('normal', 'review')), { code: 'VISION_LIVE_PAID_DISPATCH_CLOSED' });
  strict.equal(s.calls.length, 1); strict.deepEqual(s.guard.firstFailure, { code: 'VISION_LIVE_PROVIDER_HTTP_FAILED', status: 429 });
});
test('abort closes an uncooperative response reader even if cancel never settles', async () => {
  const body = new ReadableStream({ pull() { return new Promise(() => {}); }, cancel() { return new Promise(() => {}); } });
  const s = state({ fetch: async () => { setImmediate(() => s.controller.abort()); return new Response(body); } });
  await strict.rejects(post(s, vision())); strict.equal(s.calls.length, 1);
  await strict.rejects(post(s, vision('normal', 'review')), { code: 'VISION_LIVE_PAID_DISPATCH_CLOSED' });
});
