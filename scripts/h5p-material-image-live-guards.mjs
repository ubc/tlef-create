import { createHash } from 'node:crypto';

export const LIMITS = Object.freeze({ responses: 8, embeddings: 16, tts: 0, normalVision: 2, nativeVision: 2,
  timeoutMs: 12 * 60_000, requestTimeoutMs: 120_000, requestBytes: 4 * 1024 * 1024, responseBytes: 2 * 1024 * 1024 });
export const NATIVE_SUPPLEMENT_SCOPE = 'native-supplement-v2';
export const NATIVE_SUPPLEMENT_LIMITS = Object.freeze({ ...LIMITS, responses: 6, normalVision: 0 });
export const PRIOR_NORMAL_V2_RUN_ID = 'be29bb83257c4d90b4b216f5e4192c30';
export const PRIOR_NORMAL_V2_AUDIT_SHA256 = '5873a80d3de82306a794e58db3d73ffb6b9d66232483c182a42349cf6e860c78';
export const PRIOR_NORMAL_V2_SEMANTIC_SHA256 = 'fb9f9498107cc5a40f64e3972f7a209fca05c36df2d631e89c569b2d79dcc248';
export const NORMAL_EVIDENCE_ALLOWED_SOURCE_CHANGES = Object.freeze(['scripts/h5p-material-image-live-acceptance.mjs',
  'scripts/h5p-material-image-live-guards.mjs', 'scripts/tests/h5p-material-image-live-guards.test.mjs',
  'e2e/support/materialImageLocalFixture.mjs', 'routes/create/services/authoring/authoringAgent.js']);
export const assert = (condition, code) => { if (!condition) throw Object.assign(new Error(code), { code }); };
export const sha = value => createHash('sha256').update(value).digest('hex');
export const safeError = value => ({ code: /^[A-Z][A-Z0-9_]{1,79}$/u.test(value?.code || '') ? value.code : 'UNCLASSIFIED_FAILURE',
  ...(Number.isInteger(value?.status) && value.status >= 100 && value.status <= 599 ? { status: value.status } : {}) });
export function officialEndpoint(base, suffix) {
  const url = new URL(base);
  assert(url.origin === 'https://api.openai.com' && url.pathname.replace(/\/+$/u, '') === '/v1'
    && !url.username && !url.password && !url.search && !url.hash, 'VISION_LIVE_PROVIDER_OUTSIDE_PLAN');
  url.pathname = '/v1' + suffix; return url.href;
}
export const MATERIAL_IMAGE_LIVE_PURPOSE = 'Test uploaded synthetic Lumen PDF/DOCX material images with real OpenAI vision drafting and independent same-pixel review in the normal question workflow and native H5P AI chatbox, including material import and RAG.';
export const MATERIAL_IMAGE_NATIVE_SUPPLEMENT_PURPOSE = 'Run a fresh native H5P AI chatbox supplement with synthetic Lumen material import/extraction/RAG, explicit material-image plan approval, real OpenAI same-pixel vision draft/review, save/Accept/reload/export. Combine only with the independently passed normal v2 sample from run be29bb83257c4d90b4b216f5e4192c30; do not purchase normal generation again or resume a prior run.';
export const MATERIAL_IMAGE_LIVE_PROVIDER_ORIGIN = 'https://api.openai.com';
export const MATERIAL_IMAGE_LIVE_REVIEW_POLICY_VERSION = 'material-image-vision-review-v2';
export function hasCompleteOptionFeedbackChecks(checks, optionCount) {
  return Number.isInteger(optionCount) && optionCount >= 2 && optionCount <= 6 && Array.isArray(checks) && checks.length === optionCount
    && new Set(checks.map(check => check?.optionIndex)).size === optionCount && checks.every(check => check && typeof check === 'object'
      && Object.keys(check).sort().join(',') === 'chosenFeedbackIsConsistent,notChosenFeedbackIsConsistent,optionIndex'
      && Number.isInteger(check.optionIndex) && check.optionIndex >= 0 && check.optionIndex < optionCount
      && check.chosenFeedbackIsConsistent === true && check.notChosenFeedbackIsConsistent === true);
}
export const hasCurrentImageFeedbackReview = (summary, optionCount) => summary?.policyVersion === MATERIAL_IMAGE_LIVE_REVIEW_POLICY_VERSION
  && summary.checks?.feedbackIsConsistent === true && hasCompleteOptionFeedbackChecks(summary.optionFeedbackChecks, optionCount);
export function assertExplicitImageTestApproval({ authority, planSHA256, payloadSHA256, scope = 'full', priorNormalProofSHA256 }) {
  assert(['full', NATIVE_SUPPLEMENT_SCOPE].includes(scope), 'VISION_LIVE_APPROVAL_SCOPE');
  const supplement = scope === NATIVE_SUPPLEMENT_SCOPE;
  assert(authority?.kind === 'explicit-user-approval' && authority.purpose === (supplement ? MATERIAL_IMAGE_NATIVE_SUPPLEMENT_PURPOSE : MATERIAL_IMAGE_LIVE_PURPOSE)
    && authority.providerOrigin === MATERIAL_IMAGE_LIVE_PROVIDER_ORIGIN
    && authority.planSHA256 === planSHA256 && authority.payloadSHA256 === payloadSHA256
    && JSON.stringify(authority.limits) === JSON.stringify(supplement ? NATIVE_SUPPLEMENT_LIMITS : LIMITS)
    && (!supplement || authority.scope === NATIVE_SUPPLEMENT_SCOPE && /^[a-f0-9]{64}$/u.test(priorNormalProofSHA256 || '')
      && authority.priorNormalProofSHA256 === priorNormalProofSHA256)
    && authority.limitsExplicitlyApprovedByUser === true && authority.syntheticOnly === true && authority.firstFailureStops === true
    && typeof authority.userApprovalQuote === 'string' && authority.userApprovalQuote.trim().length > 0 && authority.userApprovalQuote.length <= 8000
    && typeof authority.provenance === 'string' && authority.provenance.trim().length > 0 && authority.provenance.length <= 2000,
  'VISION_LIVE_EXPLICIT_IMAGE_APPROVAL_REQUIRED');
}
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
export const proofSHA256 = value => sha(JSON.stringify(canonical(value)));
export function validateNormalSourceCompatibility(previous, current) {
  const before = new Map(previous.map(item => [item.path, item])), after = new Map(current.map(item => [item.path, item]));
  const changes = [...new Set([...before.keys(), ...after.keys()])].sort().filter(name => before.get(name)?.sha256 !== after.get(name)?.sha256
    || before.get(name)?.bytes !== after.get(name)?.bytes).map(name => ({ path: name, before: before.get(name) || null, after: after.get(name) || null }));
  assert(changes.every(item => NORMAL_EVIDENCE_ALLOWED_SOURCE_CHANGES.includes(item.path)), 'VISION_LIVE_NORMAL_SOURCE_DRIFT');
  return changes;
}
export function validatePriorNormalV2Proof({ report, question, domain, raw, dispatch, references, objective, quality, semantic, pixelSHA256, packageSHA256 }) {
  const code = 'VISION_LIVE_PRIOR_NORMAL_V2_PROOF_INVALID', checkpoint = report?.checkpoints?.find(row => row.name === 'normal_actual_http_visual_question');
  const semanticFields = ['contentIsValid', 'answerIsCorrect', 'rubricIsAppropriate', 'feedbackIsConsistent', 'followsInstructorRequest', 'evidenceIsSufficient'];
  const visualFields = ['imageIsReadable', 'questionRequiresImage', 'answerIsUnambiguous'];
  const image = question?.content?.materialImage, summary = question?.generationMetadata?.reviewSummary;
  assert(report?.runId === PRIOR_NORMAL_V2_RUN_ID && report.success === false && report.realProviderAcceptance === false && report.browserExecuted === false
    && report.syntheticOnly === true && report.firstFailure?.code === 'VISION_LIVE_TEXT_ONLY_PHASE' && report.calls?.normalVision === 2
    && report.calls.nativeVision === 0 && report.calls.tts === 0 && proofSHA256(report.calls) === proofSHA256(dispatch?.counts)
    && checkpoint?.completed === true && checkpoint.durableReplayNoPaid === true && checkpoint.reloadExportNoPaid === true
    && checkpoint.imageSHA256 === pixelSHA256 && checkpoint.packageSHA256 === packageSHA256, code);
  assert(quality?.sourceRunId === report.runId && quality.decision === 'PASS_REAL_NORMAL_V2_THIS_SAMPLE' && quality.overallRunAcceptance === false
    && quality.nativeAcceptance === false && quality.normalActualHttpQuality === 'PASS_THIS_SAMPLE'
    && quality.verified && Object.values(quality.verified).every(value => value === true) && quality.learnerFeedbackAudit?.independentOfModelFlags === true
    && semantic?.runId === report.runId && semantic.overallRun === 'FAIL' && semantic.realProviderAcceptance === false
    && semantic.normalActualImageAndQuestionSemantics === 'PASS' && semantic.normalLearnerFeedback === 'PASS'
    && semantic.normalSourceTaskAndLearningObjective === 'PASS' && semantic.independentEvidenceChecks
    && Object.values(semantic.independentEvidenceChecks).every(value => value === true), code);
  assert(question?.type === 'multiple-choice' && question.content.selectionMode === 'single' && image?.version === 'material-image-single-choice-v1'
    && image.sha256 === pixelSHA256 && question.correctAnswer?.toLowerCase() === 'green' && summary?.mediaInspection === 'vision-performed'
    && summary.imageSHA256 === pixelSHA256 && summary.materialImageGenerationReceiptId === image.generationReceiptId
    && hasCurrentImageFeedbackReview(summary, question.content.options.length)
    && semanticFields.every(key => summary.checks?.[key] === true) && visualFields.every(key => summary.visualChecks?.[key] === true), code);
  const receipt = domain?.materialimagequestionreceipts?.find(row => String(row._id) === image.generationReceiptId);
  const saved = domain?.questions?.find(row => String(row._id) === String(question._id));
  const optionFields = ['text', 'isCorrect', 'order', 'tip', 'chosenFeedback', 'notChosenFeedback'];
  const questionFields = value => {
    const content = value?.content;
    assert(content && Array.isArray(content.options) && Object.entries(content).every(([key, entry]) => ['options', 'selectionMode', 'materialImage'].includes(key)
      || Array.isArray(entry) && entry.length === 0) && content.options.every(option => Object.keys(option).every(key => optionFields.includes(key) || ['_id', 'id'].includes(key))), code);
    return { type: value.type, questionText: value.questionText, correctAnswer: value.correctAnswer, explanation: value.explanation,
      content: { selectionMode: content.selectionMode, materialImage: content.materialImage,
        options: content.options.map(option => Object.fromEntries(optionFields.map(key => [key, option[key]]))) } };
  };
  assert(saved && proofSHA256(questionFields(saved)) === proofSHA256(questionFields(question)) && receipt?.scopeKind === 'quiz' && receipt.phase === 'completed'
    && receipt.policyVersion === MATERIAL_IMAGE_LIVE_REVIEW_POLICY_VERSION && String(receipt.scopeId) === String(question.quiz)
    && String(receipt.owner) === String(question.createdBy?._id || question.createdBy) && receipt.image?.imageId === image.imageId && receipt.image.sha256 === pixelSHA256
    && sha(Buffer.from(receipt.imageBytes || '', 'base64')) === pixelSHA256 && proofSHA256(questionFields(receipt.result)) === proofSHA256(questionFields(question))
    && receipt.draftResponse?.imageSHA256s?.[0] === pixelSHA256 && receipt.reviewResponse?.imageSHA256s?.[0] === pixelSHA256
    && receipt.draftResponse.retries === 0 && receipt.reviewResponse.retries === 0
    && domain.questiongenerationjobs?.some(job => job.status === 'succeeded' && job.active === false && (job.questionIds || []).map(String).includes(String(question._id))), code);
  const materials = domain.materials || [], materialIds = materials.map(row => String(row._id));
  assert(materials.length === 3 && new Set(materials.map(row => row.type)).size === 3 && ['text', 'pdf', 'docx'].every(type => materials.some(row => row.type === type))
    && materials.every(row => row.processingStatus === 'completed' && String(row.uploadedBy) === String(receipt.owner)
      && row.processingMetadata?.chunkCount > 0 && row.processingMetadata.chunkCount === row.processingMetadata.embeddedChunkCount)
    && Array.isArray(references) && new Set(references.map(ref => String(ref.materialId))).size === 3
    && references.every(ref => materialIds.includes(String(ref.materialId)) && ref.materialName && ref.sourceFile && ref.excerpt && Number.isInteger(ref.chunkIndex))
    && objective?.text && objective.generationMetadata?.isAIGenerated === false, code);
  assert(Array.isArray(raw) && raw.length === 2 && new Set(raw.map(row => row.visionPhase)).size === 2, code);
  for (const row of raw) {
    assert(row.kind === 'responses' && row.phase === 'normal' && row.lane === 'normal' && row.requestCount === 1 && row.guardObservedUsable === true
      && row.imageSHA256 === pixelSHA256 && row.canonicalDraftOptionCount === question.content.options.length
      && sha(row.responseUtf8 || '') === row.responseSHA256 && dispatch.calls?.some(call => call.inputSHA256 === row.inputSHA256
        && call.responseSHA256 === row.responseSHA256 && call.visionPhase === row.visionPhase && call.lane === 'normal'), code);
    let response, content; try { response = JSON.parse(row.responseUtf8); content = JSON.parse(response.output_text || (response.output || [])
      .flatMap(item => item.content || []).filter(part => part.type === 'output_text').map(part => part.text).join('')); } catch { assert(false, code); }
    assert(response.status === 'completed' && !response.error && !response.incomplete_details, code);
    if (row.visionPhase === 'draft') {
      const option = value => Object.fromEntries(['text', 'isCorrect', 'tip', 'chosenFeedback', 'notChosenFeedback'].map(key => [key, value?.[key]]));
      assert(content.questionText === question.questionText && content.correctAnswer === question.correctAnswer && content.explanation === question.explanation
        && content.alt === image.alt && Array.isArray(content.options) && proofSHA256(content.options.map(option)) === proofSHA256(question.content.options.map(option)), code);
    } else assert(row.visionPhase === 'review' && [...semanticFields, ...visualFields].every(key => content[key] === true)
      && hasCompleteOptionFeedbackChecks(content.optionFeedbackChecks, question.content.options.length), code);
  }
  assert(Array.isArray(semantic.optionFeedbackReview) && semantic.optionFeedbackReview.length === question.content.options.length
    && semantic.optionFeedbackReview.every((row, index) => row.optionIndex === index && row.optionText === question.content.options[index].text
      && row.chosenFeedback === question.content.options[index].chosenFeedback && row.notChosenFeedback === question.content.options[index].notChosenFeedback
      && row.chosenSemanticVerdict === 'PASS' && row.notChosenSemanticVerdict === 'PASS'), code);
  return { originalRunId: report.runId, originalOverallSuccess: false, normalV2AcceptedThisSample: true, nativeAcceptanceFromPrior: false,
    questionId: String(question._id), receiptId: image.generationReceiptId, imageSHA256: pixelSHA256, packageSHA256,
    rawResponseSHA256s: raw.map(row => row.responseSHA256), policyVersion: MATERIAL_IMAGE_LIVE_REVIEW_POLICY_VERSION };
}
export function nativeAcceptanceSessionRequest({ runId, courseId, materialIds, objectiveId, instructions }) {
  assert(/^[a-f0-9]{32}$/u.test(runId) && /^[a-f0-9]{24}$/u.test(courseId) && /^[a-f0-9]{24}$/u.test(objectiveId)
    && Array.isArray(materialIds) && materialIds.length === 2 && new Set(materialIds).size === 2
    && materialIds.every(id => /^[a-f0-9]{24}$/u.test(id)) && typeof instructions === 'string' && instructions.trim(), 'VISION_LIVE_NATIVE_SESSION_INPUT');
  return { requestId: 'material-image-live-native-' + runId, courseId, contextCourse: false,
    materialIds: [...materialIds], objectiveIds: [objectiveId], mode: 'build', instructions };
}
export function liveCheckpointCollections(models) {
  const names = ['Material', 'Question', 'QuestionGenerationJob', 'MaterialImageQuestionReceipt',
    'StudioAuthoringRun', 'StudioAuthoringVersion', 'StudioAuthoringSession'].map(key => models?.[key]?.collection?.name);
  assert(names.every(name => typeof name === 'string' && /^[a-z0-9_]+$/u.test(name)) && new Set(names).size === names.length,
    'VISION_LIVE_CHECKPOINT_MODELS_REQUIRED');
  return names;
}
export function acceptanceWorkIsIdle(observed) {
  return observed?.processorStopped === true && ['pending', 'activeHTTP', 'authoringRuns', 'authoringSessions',
    'normalJobs', 'currentMaterialJobs', 'queuedMaterialJobs', 'pendingMaterials'].every(key => observed[key] === 0);
}
function raceAbort(task, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason); signal.addEventListener('abort', abort, { once: true });
    Promise.resolve(task).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

export function createVisionLiveDispatchGuard({ fetchImpl, phase, signal, model, embeddingModel, samples, qdrantBase, collection, scope = 'full' }) {
  assert(['full', NATIVE_SUPPLEMENT_SCOPE].includes(scope), 'VISION_LIVE_GUARD_SCOPE');
  const limits = scope === NATIVE_SUPPLEMENT_SCOPE ? NATIVE_SUPPLEMENT_LIMITS : LIMITS;
  assert(typeof fetchImpl === 'function' && typeof phase === 'function' && signal instanceof AbortSignal
    && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,179}$/u.test(model) && embeddingModel === 'text-embedding-3-small'
    && /^create-material-image-live-[a-f0-9]{32}$/u.test(collection), 'VISION_LIVE_GUARD_INPUT');
  const q = new URL(qdrantBase), ownPath = '/collections/' + collection;
  assert(q.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(q.hostname)
    && q.port === '6333' && q.pathname === '/' && !q.username && !q.password && !q.search && !q.hash, 'VISION_LIVE_LOCAL_VECTOR_REQUIRED');
  let configured = false, loopback, closed = false, firstFailure = null;
  const failed = new Set(), inFlight = new Set(), responseDispatches = new Set(), calls = [], rawVisionResponses = [];
  const counts = { responses: 0, embeddings: 0, tts: 0, normalVision: 0, nativeVision: 0, nativePlanning: 0 };
  const visionKinds = new Set(), successfulDraftOptionCounts = new Map();
  function configure({ modelBase, embeddingBase, actualModel, actualEmbeddingModel }) {
    assert(!configured && actualModel === model && actualEmbeddingModel === embeddingModel, 'VISION_LIVE_CONFIG_CHANGED');
    officialEndpoint(modelBase, '/responses'); officialEndpoint(embeddingBase, '/embeddings'); configured = true;
  }
  async function capturePaidResponse(response, call, controllerSignal) {
    const reader = response.body?.getReader(); assert(reader, 'VISION_LIVE_RESPONSE_STREAM_REQUIRED');
    let complete = false;
    try {
      const chunks = []; let total = 0;
      for (;;) {
        controllerSignal.throwIfAborted();
        const value = await raceAbort(reader.read(), controllerSignal);
        if (value.done) { complete = true; break; }
        assert(value.value instanceof Uint8Array && (total += value.value.length) <= limits.responseBytes, 'VISION_LIVE_RESPONSE_BOUND');
        chunks.push(Buffer.from(value.value));
      }
      const bytes = Buffer.concat(chunks, total);
      const responseUtf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      let usable = false;
      try {
        const result = JSON.parse(responseUtf8);
        if (call.kind === 'embeddings') {
          usable = result?.model === embeddingModel && Array.isArray(result.data) && result.data.length === call.inputCount
            && result.data.every((item, index) => {
              if (item.index !== index) return false;
              if (Array.isArray(item.embedding)) return item.embedding.length === 1536 && item.embedding.every(Number.isFinite);
              if (call.encoding !== 'base64' || typeof item.embedding !== 'string' || !/^[A-Za-z0-9+/]+=*$/u.test(item.embedding)) return false;
              const vector = Buffer.from(item.embedding, 'base64');
              return vector.length === 1536 * 4 && Array.from({ length: 1536 }, (_, offset) => vector.readFloatLE(offset * 4)).every(Number.isFinite);
            });
        } else {
          const text = typeof result.output_text === 'string' ? result.output_text
          : (result.output || []).flatMap(item => item.content || []).filter(part => part.type === 'output_text').map(part => part.text).join('');
          const value = JSON.parse(text);
          usable = result.status === 'completed' && !result.error && !result.incomplete_details && value && typeof value === 'object'
          && (call.visionPhase === 'draft' ? typeof value.questionText === 'string' && typeof value.correctAnswer === 'string' && typeof value.alt === 'string'
            && Array.isArray(value.options) && value.options.length >= 2 && value.options.length <= 6 && value.options.filter(option => option.isCorrect === true).length === 1
            : ['contentIsValid', 'answerIsCorrect', 'rubricIsAppropriate', 'feedbackIsConsistent', 'followsInstructorRequest', 'evidenceIsSufficient',
              'imageIsReadable', 'questionRequiresImage', 'answerIsUnambiguous'].every(key => value[key] === true)
              && Array.isArray(value.goalCoverage) && value.goalCoverage.every(goal => goal.isCovered === true)
              && hasCompleteOptionFeedbackChecks(value.optionFeedbackChecks, successfulDraftOptionCounts.get(call.lane)));
          if (usable && call.visionPhase === 'draft') successfulDraftOptionCounts.set(call.lane, value.options.length);
          if (usable) call.canonicalDraftOptionCount = successfulDraftOptionCounts.get(call.lane);
        }
      } catch { /* Keep the original actual response; the production contract also rejects it. */ }
      call.responseSHA256 = sha(bytes); call.guardObservedUsable = usable === true;
      if (call.kind === 'responses') rawVisionResponses.push({ ...call, responseUtf8 });
      if (!usable) { closed = true; firstFailure ||= { code: call.kind === 'embeddings' ? 'VISION_LIVE_INVALID_EMBEDDING_RESPONSE' : 'VISION_LIVE_INVALID_OR_REJECTED_VISION_RESPONSE' }; }
      return new Response(bytes, { status: response.status, statusText: response.statusText, headers: response.headers });
    } finally {
      if (!complete) try { Promise.resolve(reader.cancel()).catch(() => {}); } catch { /* Keep the original bounded error. */ }
      try { reader.releaseLock(); } catch { /* Already released. */ }
    }
  }
  async function dispatch(input, init = {}) {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    const method = (init.method || input?.method || 'GET').toUpperCase();
    assert(!url.username && !url.password && !url.hash, 'VISION_LIVE_UNEXPECTED_URL_COMPONENT');
    const isResponses = url.href === 'https://api.openai.com/v1/responses', isEmbedding = url.href === 'https://api.openai.com/v1/embeddings';
    if (!isResponses && !isEmbedding) {
      if (url.origin === q.origin) {
        assert((['/', '/collections'].includes(url.pathname) && method === 'GET' && !url.search)
          || (url.pathname === ownPath || url.pathname.startsWith(ownPath + '/')) && ['GET', 'POST', 'PUT', 'DELETE'].includes(method), 'VISION_LIVE_UNOWNED_VECTOR_REQUEST');
      } else assert(loopback && url.origin === loopback && !url.searchParams.has('url'), 'VISION_LIVE_UNEXPECTED_NETWORK_DESTINATION');
      return fetchImpl(input, { ...init, redirect: 'error', signal: AbortSignal.any([...(init.signal ? [init.signal] : []),
        AbortSignal.timeout(url.origin === q.origin ? 15000 : 300000)]) });
    }
    assert(configured && !closed && !signal.aborted && method === 'POST', 'VISION_LIVE_PAID_DISPATCH_CLOSED');
    const current = phase();
    assert(scope !== NATIVE_SUPPLEMENT_SCOPE || current !== 'normal', 'VISION_LIVE_SUPPLEMENT_NORMAL_PAID_FORBIDDEN');
    assert((isEmbedding ? ['materials', 'retrieve', 'normal', 'native-plan', 'native-generate'] : ['normal', 'native-plan', 'native-generate']).includes(current), 'VISION_LIVE_PAID_PHASE');
    const body = typeof init.body === 'string' ? init.body : input instanceof Request ? await input.clone().text() : null;
    assert(typeof body === 'string' && Buffer.byteLength(body) <= limits.requestBytes, 'VISION_LIVE_BODY_BOUND');
    let request; try { request = JSON.parse(body); } catch { assert(false, 'VISION_LIVE_BODY_JSON'); }
    assert(request && !Array.isArray(request) && typeof request === 'object', 'VISION_LIVE_BODY_JSON');
    const fingerprint = sha((isResponses ? 'responses' : 'embeddings') + '\n' + body);
    assert(!failed.has(fingerprint) && !inFlight.has(fingerprint) && (!isResponses || !responseDispatches.has(fingerprint)), 'VISION_LIVE_PAID_REPLAY_BLOCKED');
    const call = { kind: isResponses ? 'responses' : 'embeddings', phase: current, inputSHA256: sha(body), requestCount: 1 };
    let vision = false;
    if (isResponses) {
      assert(request.model === model && counts.responses < limits.responses, 'VISION_LIVE_RESPONSES_BUDGET_OR_MODEL');
      const parts = Array.isArray(request.input) ? request.input.flatMap(message => Array.isArray(message?.content) ? message.content : []) : [];
      const pictures = parts.filter(part => part?.type === 'input_image');
      if (pictures.length) {
        vision = true;
        const lane = current === 'normal' ? 'normal' : current === 'native-generate' ? 'native' : null;
        assert(lane && pictures.length === 1 && pictures[0].detail === 'high' && request.stream === false && request.store === false
          && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/u.test(pictures[0].image_url || ''), 'VISION_LIVE_EXACT_INLINE_IMAGE_REQUIRED');
        const pixels = Buffer.from(pictures[0].image_url.split(',')[1], 'base64'), expected = samples[lane];
        assert(expected && pixels.length === expected.bytes && sha(pixels) === expected.imageSHA256, 'VISION_LIVE_PIXEL_SHA_CHANGED');
        const schema = request.text?.format, kind = schema?.name === 'material_image_single_choice' ? 'draft'
          : schema?.name === 'material_image_question_review' ? 'review' : null;
        assert(schema?.type === 'json_schema' && schema.strict === true && kind && !visionKinds.has(lane + ':' + kind)
          && (kind !== 'review' || visionKinds.has(lane + ':draft')) && counts[lane + 'Vision'] < limits[lane + 'Vision'], 'VISION_LIVE_VISION_PHASE_REPLAY');
        const user = request.input.find(item => item.role === 'user');
        const prompt = user?.content?.find(part => part.type === 'input_text')?.text;
        assert(typeof prompt === 'string' && prompt.includes(lane === 'normal' ? 'MATERIAL_IMAGE_UI_NORMAL' : 'MATERIAL_IMAGE_UI_NATIVE')
          && prompt.includes('TASK DATA: '), 'VISION_LIVE_SYNTHETIC_SCOPE');
        const task = JSON.parse(prompt.split('TASK DATA: ').at(-1));
        assert(task.relevantContent?.length > 0 && task.image?.sourceReference?.materialImageSha256 === expected.imageSHA256,
          'VISION_LIVE_RAG_PIXEL_REFERENCE');
        visionKinds.add(lane + ':' + kind); counts[lane + 'Vision']++;
        Object.assign(call, { lane, visionPhase: kind, imageSHA256: expected.imageSHA256, imageBytes: pixels.length });
      } else {
        assert(current === 'native-plan' && counts.nativePlanning < 4 && typeof request.input === 'string'
          && request.text?.format?.type === 'json_object' && request.stream === true && request.max_output_tokens <= 2600,
        'VISION_LIVE_TEXT_ONLY_PHASE');
        const prompt = request.input;
        assert(!prompt.includes('AUTHORING_FINAL_DECISION_INVALID') && !prompt.includes('"tool":"validate_final_decision"')
          && (prompt.startsWith('Assess whether an instructor brief is clear enough') || prompt.includes('END OF TASK DATA. Respond with one action decision')),
        'VISION_LIVE_AUTOMATIC_REPAIR_FORBIDDEN');
        if (!prompt.startsWith('Assess whether an instructor brief is clear enough')) {
          const marker = prompt.lastIndexOf('\n\nEND OF TASK DATA. Respond with one action decision');
          assert(marker >= 0, 'VISION_LIVE_AGENT_TASK_DATA_REQUIRED');
          const preceding = prompt.slice(0, marker), task = JSON.parse(preceding.slice(preceding.lastIndexOf('\n\n') + 2));
          assert(Array.isArray(task.observations) && task.observations.every(row => row.tool !== 'validate_final_decision' && row.result?.error !== true
            && (!String(row.tool || '').startsWith('check_') || row.result?.ready !== false && row.result?.valid !== false && row.result?.accepted !== false)),
          'VISION_LIVE_AUTOMATIC_REPAIR_FORBIDDEN');
        }
        counts.nativePlanning++;
      }
      responseDispatches.add(fingerprint);
      counts.responses++;
    } else {
      const inputs = Array.isArray(request.input) ? request.input : [request.input];
      assert(request.model === embeddingModel && counts.embeddings < limits.embeddings && inputs.length > 0 && inputs.length <= 32
        && [undefined, 1536].includes(request.dimensions) && [undefined, 'float', 'base64'].includes(request.encoding_format)
        && inputs.every(text => typeof text === 'string' && !!text && text.length <= 30000), 'VISION_LIVE_EMBEDDING_BUDGET_OR_INPUT');
      Object.assign(call, { inputCount: inputs.length, encoding: request.encoding_format || 'float' }); counts.embeddings++;
    }
    calls.push(call); inFlight.add(fingerprint);
    const requestSignal = AbortSignal.any([signal, ...(init.signal ? [init.signal] : []), AbortSignal.timeout(limits.requestTimeoutMs)]);
    try {
      const response = await raceAbort(fetchImpl(input, { ...init, redirect: 'error', signal: requestSignal }), requestSignal);
      if (!response.ok) { closed = true; failed.add(fingerprint); firstFailure ||= { code: 'VISION_LIVE_PROVIDER_HTTP_FAILED', status: response.status }; }
      return (vision || isEmbedding) && response.ok ? await capturePaidResponse(response, call, requestSignal) : response;
    } catch (error) { closed = true; failed.add(fingerprint); throw error; }
    finally { inFlight.delete(fingerprint); }
  }
  return { fetch: async (...args) => { try { return await dispatch(...args); } catch (error) { closed = true; firstFailure ||= safeError(error); throw error; } },
    configure, counts, calls, rawVisionResponses, close: () => { closed = true; }, get firstFailure() { return firstFailure; },
    setLoopback: origin => { const url = new URL(origin); assert(url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.pathname === '/' && !url.search && !url.hash, 'VISION_LIVE_LOOPBACK_ONLY'); loopback = url.origin; } };
}
