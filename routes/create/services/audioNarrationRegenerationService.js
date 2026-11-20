import { createHash } from 'node:crypto';
import Intent from '../models/AudioNarrationRegenerationIntent.js';
import { normalizeAudioNarrationContent } from './audioNarrationContracts.js';
import { readSynthesizedAudio } from './durableAudioSynthesisService.js';

const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const digest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const sha = text => createHash('sha256').update(text).digest('hex');
const id = value => /^[a-f0-9]{24}$/u.test(value);
const hash = value => /^[a-f0-9]{64}$/u.test(value || '');
const fail = (message, code = 'AUDIO_NARRATION_REGENERATION_CONFLICT', status = 409) => {
  throw Object.assign(new Error(message), { code, status, retryable: false });
};
const active = signal => {
  if (signal?.aborted) fail('Audio regeneration was cancelled. Check this saved operation before starting another.', 'AUDIO_NARRATION_ABORTED', 499);
};
function withSignal(invoke, signal) {
  active(signal);
  if (!signal) return Promise.resolve().then(invoke);
  return new Promise((resolve, reject) => {
    const abort = () => { try { active(signal); } catch (error) { reject(error); } };
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    Promise.resolve().then(() => { active(signal); return invoke(); }).then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort));
  });
}
const pick = (value, fields) => Object.fromEntries(fields.filter(field => value?.[field] !== undefined)
  .map(field => [field, clone(value[field])]));
const sourceFields = ['materialId', 'materialName', 'sourceFile', 'chunkIndex', 'pageNumber', 'pageStart', 'pageEnd', 'excerpt', 'relevanceScore', 'section', 'sectionId'];
const metadataFields = ['llmModel', 'generationPrompt', 'qualityReview', 'reviewSummary', 'audioNarrationGenerationReceiptId', 'sourceContractSignature64',
  'usage', 'sourceReferences', 'generatedFrom', 'instructorPrompt', 'useCustomPromptOnly', 'supportingLearningObjectives',
  'subObjective', 'focusArea', 'complexity', 'pedagogicalIntent', 'bloomLevel', 'planRationale', 'plannedSlice', 'plannedIntent',
  'plannedSliceValidation', 'noveltyScore', 'duplicateCheck', 'streamingGenerated', 'generatedAt', 'confidence', 'processingTime'];
const pending = new Map();

export function audioNarrationQuestionFingerprint(question) {
  const q = question?.toObject?.() || question;
  return digest({ owner: String(q.createdBy), quiz: String(q.quiz), question: String(q._id), type: q.type,
    learningObjective: q.learningObjective ? String(q.learningObjective._id || q.learningObjective) : null,
    questionText: q.questionText, content: normalizeAudioNarrationContent(q.content, { strict: false }), correctAnswer: q.correctAnswer,
    explanation: q.explanation ?? '', difficulty: q.difficulty, order: q.order, reviewStatus: q.reviewStatus,
    generationMetadata: clone(q.generationMetadata || {}), editHistory: clone(q.editHistory || []) });
}
function instruction(value) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > 10000 || Buffer.from(value).toString('utf8') !== value) {
    fail('Use complete regeneration instructions of at most 10,000 characters.', 'AUDIO_NARRATION_INPUT', 400);
  }
  return value;
}
function freezeContext(value, scope) {
  const config = value?.questionConfig;
  if (!config || config.questionType !== 'audio' || !hash(value.sourceContractSignature64)
    || !Number.isSafeInteger(value.baseQuestionRevision) || value.baseQuestionRevision < 0
    || !Array.isArray(config.relevantContent) || !Array.isArray(value.sourceReferences)
    || ![value.materialIds, value.objectiveIds].every(values => Array.isArray(values) && values.every(id))) {
    fail('The owned Audio evidence contract is incomplete.', 'AUDIO_NARRATION_REGENERATION_STATE', 422);
  }
  const frozen = pick(config, ['learningObjective', 'questionType', 'difficulty', 'courseContext', 'previousQuestions',
    'customPrompt', 'instructorPrompt', 'requiredLearningGoals', 'plannedTask']);
  frozen.relevantContent = config.relevantContent.map(chunk => ({ content: chunk.content || chunk.text || '', metadata: pick(chunk.metadata, sourceFields) }));
  const sourceReferences = value.sourceReferences.map(reference => pick(reference, sourceFields));
  const comparisonQuestions = (value.comparisonQuestions || []).map(item => pick(item, ['id', 'type', 'questionText']));
  Object.assign(frozen, { userId: scope.owner, quizId: scope.quiz, questionId: scope.question, requestId: scope.requestId,
    sourceContractSignature64: value.sourceContractSignature64, sourceReferences });
  const context = { questionConfig: frozen, sourceContractSignature64: value.sourceContractSignature64, baseQuestionRevision: value.baseQuestionRevision,
    teachingInstructions: String(value.teachingInstructions || ''), usesCustomPromptOnly: value.usesCustomPromptOnly === true,
    sourceReferences, generatedFrom: [...new Set(sourceReferences.map(ref => String(ref.materialId)))],
    materialIds: [...new Set(value.materialIds)], objectiveIds: [...new Set(value.objectiveIds)], comparisonQuestions };
  if (JSON.stringify(context).length > 1024 * 1024 || JSON.stringify(frozen).length > 100000
    || comparisonQuestions.some(item => typeof item.questionText !== 'string' || item.questionText.length > 16000)
    || sourceReferences.some(ref => !id(String(ref.materialId || '')))
    || frozen.relevantContent.some(chunk => typeof chunk.content !== 'string')
    || frozen.relevantContent.map(chunk => chunk.content).join('\n\n').length > 16000) {
    fail('Use complete bounded narration evidence and source references.', 'AUDIO_NARRATION_INPUT', 400);
  }
  return context;
}
const reviewBinding = data => digest(pick({ ...data, content: { narrationText: data?.content?.narrationText } },
  ['type', 'difficulty', 'questionText', 'content', 'correctAnswer', 'explanation']));
function checkedResult(result, context, complete = false) {
  const data = result?.questionData;
  if (!result?.success || !data || data.type !== 'audio' || data.correctAnswer !== null
    || data.generationMetadata?.sourceContractSignature64 !== context.sourceContractSignature64
    || !/^[a-f0-9]{32}$/u.test(data.generationMetadata?.audioNarrationGenerationReceiptId || '')) {
    fail('The reviewed Audio result is incomplete or belongs to different sources.', 'AUDIO_NARRATION_REGENERATION_STATE', 422);
  }
  const content = normalizeAudioNarrationContent(data.content, { allowPending: !complete });
  if (content.narrationText !== data.content.narrationText || !complete && data.content.audioSynthesisReceiptId !== undefined) {
    fail('The reviewed narration changed or already contains an unverified audio reference.', 'AUDIO_NARRATION_REGENERATION_STATE', 422);
  }
  const questionData = { ...pick(data, ['type', 'difficulty', 'questionText', 'correctAnswer', 'explanation', 'qualityReview', 'reviewSummary']),
    content, sourceReferences: clone(context.sourceReferences), generationMetadata: pick(data.generationMetadata, metadataFields) };
  if (JSON.stringify(questionData).length > 100000) fail('The saved Audio result exceeds its checkpoint limit.', 'AUDIO_NARRATION_REGENERATION_STATE', 422);
  return { success: true, questionData };
}
function checkedPublication(value) {
  const fields = pick(value?.fields, ['questionText', 'content', 'correctAnswer', 'explanation', 'generationMetadata']);
  fields.content = normalizeAudioNarrationContent(fields.content);
  fields.generationMetadata = pick(fields.generationMetadata, metadataFields);
  if (fields.correctAnswer !== null || !hash(value?.fingerprint) || !value?.edit) {
    fail('The Audio publication checkpoint is incomplete.', 'AUDIO_NARRATION_REGENERATION_STATE', 422);
  }
  return { fields, edit: pick(value.edit, ['_id', 'editedBy', 'editedAt', 'changes', 'previousVersion']), fingerprint: value.fingerprint };
}

/** The shared narration generator and synthesizer own their durable paid
 * phases. This intent freezes their exact inputs, checks application acceptance
 * before speech, and publishes an exact result once without buying a retry. */
export function createAudioNarrationRegenerator({ Model = Intent, pending: inFlight = pending, readQuestion,
  readAudio = readSynthesizedAudio, prepareContext, validateContext, generateQuestion, validateDraft,
  finalizeNarration, preparePublication, publishQuestion, onPublished } = {}) {
  if (![readQuestion, readAudio, prepareContext, validateContext, generateQuestion, validateDraft,
    finalizeNarration, preparePublication, publishQuestion].every(value => typeof value === 'function')) {
    throw new TypeError('Provide trusted Audio regeneration adapters.');
  }
  let index;
  async function ensureIndex() {
    index ||= Promise.resolve().then(() => Model.createIndexes());
    try { await index; }
    catch { fail('The unique Audio regeneration index could not be verified. No model request was sent.', 'AUDIO_NARRATION_REGENERATION_STORAGE', 503); }
  }
  return async function regenerate({ question, owner, quizId, requestId, customPrompt, signal } = {}) {
    const scope = { owner: String(owner || ''), quiz: String(quizId || ''), question: String(question?._id || ''), requestId };
    if (![scope.owner, scope.quiz, scope.question].every(id) || typeof requestId !== 'string'
      || !/^[a-zA-Z0-9-]{16,80}$/u.test(requestId) || signal !== undefined && !(signal instanceof AbortSignal)) {
      fail('Provide a stable owned Audio regeneration request.', 'AUDIO_NARRATION_INPUT', 400);
    }
    const customInstruction = instruction(customPrompt), clientIntentHash = digest({ customPrompt: customInstruction });
    const key = [scope.owner, scope.quiz, scope.question, requestId].join(':');
    const prior = inFlight.get(key);
    if (prior) {
      if (prior.clientIntentHash !== clientIntentHash) fail('This request ID already belongs to different regeneration instructions.');
      await withSignal(() => prior.promise, signal);
      return completedQuestion(await withSignal(() => Model.findOne(scope), signal));
    }
    const promise = work(); inFlight.set(key, { clientIntentHash, promise });
    try { return await promise; }
    finally { if (inFlight.get(key)?.promise === promise) inFlight.delete(key); }

    async function loadOwned() {
      const current = await withSignal(() => readQuestion(scope), signal);
      if (!current || String(current.createdBy) !== scope.owner || String(current.quiz) !== scope.quiz
        || String(current._id) !== scope.question || current.type !== 'audio' || current.correctAnswer !== null) {
        fail('This published Audio activity is no longer available.', 'AUDIO_NARRATION_REGENERATION_SCOPE', 404);
      }
      return current;
    }
    async function verifyAudio(content) {
      const normalized = normalizeAudioNarrationContent(content, { strict: false });
      if (normalized.narrationText !== content.narrationText) fail('The saved narration text is not canonical.');
      const result = await withSignal(() => readAudio({ owner: scope.owner, scopeKind: 'quiz', scopeId: scope.quiz,
        receiptId: normalized.audioSynthesisReceiptId, scriptSHA256: sha(normalized.narrationText), signal }), signal);
      if (String(result?.receiptId) !== normalized.audioSynthesisReceiptId
        || result.asset?.metadata?.scriptSHA256 !== sha(normalized.narrationText)) {
        fail('The saved Audio file does not match the owned narration.', 'AUDIO_NARRATION_REGENERATION_ASSET', 422);
      }
    }
    async function assertBase(receipt, sources = true) {
      active(signal);
      const current = await loadOwned();
      if (audioNarrationQuestionFingerprint(current) !== receipt.baseFingerprint
        || current.content.audioSynthesisReceiptId !== receipt.baseAudioReceiptId) {
        fail('This question changed during regeneration. Its later edit has been kept.');
      }
      await verifyAudio(current.content);
      if (sources && await withSignal(() => validateContext(clone(receipt.context), { scope, signal,
        assertActive: async () => { active(signal); if (audioNarrationQuestionFingerprint(await loadOwned()) !== receipt.baseFingerprint) fail('The original Audio question changed.'); } }), signal) !== true) {
        fail('The owned Audio sources changed.', 'AUDIO_NARRATION_SOURCE_CHANGED');
      }
      active(signal); return current;
    }
    async function completedQuestion(receipt) {
      if (!receipt || receipt.clientIntentHash !== clientIntentHash || receipt.phase !== 'completed') {
        fail('This Audio regeneration has not finished.', 'AUDIO_NARRATION_REGENERATION_IN_PROGRESS');
      }
      const current = await loadOwned();
      if (audioNarrationQuestionFingerprint(current) !== receipt.publication?.fingerprint
        || current.content.audioSynthesisReceiptId !== receipt.resultAudioReceiptId) fail('This question changed after regeneration. Keep the later edit and start a new request.');
      // Own Question.save advanced questionRevision. Never compare this success
      // against the old source signature or rebuild its original RAG context.
      await verifyAudio(current.content); return current;
    }
    async function work() {
      await withSignal(ensureIndex, signal);
      let receipt = await withSignal(() => Model.findOne(scope), signal);
      if (receipt && receipt.clientIntentHash !== clientIntentHash) fail('This request ID already belongs to different regeneration instructions.');
      if (receipt?.phase === 'completed') return completedQuestion(receipt);
      let current = await loadOwned();
      if (!receipt) {
        await verifyAudio(current.content);
        try { receipt = await withSignal(() => Model.create({ ...scope, clientIntentHash, customPrompt: customInstruction,
          baseFingerprint: audioNarrationQuestionFingerprint(current), baseAudioReceiptId: current.content.audioSynthesisReceiptId, phase: 'admitted' }), signal); }
        catch (error) {
          if (error.code !== 11000) throw error;
          receipt = await withSignal(() => Model.findOne(scope), signal);
          if (!receipt || receipt.clientIntentHash !== clientIntentHash) fail('This request ID already belongs to different regeneration instructions.');
          if (receipt.phase === 'completed') return completedQuestion(receipt);
        }
      }
      async function transition(from, fields) {
        const updated = await withSignal(() => Model.findOneAndUpdate({ _id: receipt._id, ...scope, clientIntentHash, phase: from },
          { $set: fields }, { new: true }), signal);
        if (!updated) fail('Another request is finishing this Audio operation. Check its saved result.', 'AUDIO_NARRATION_REGENERATION_IN_PROGRESS');
        receipt = updated;
      }
      if (receipt.phase === 'admitted') {
        current = await assertBase(receipt, false);
        const context = freezeContext(await withSignal(() => prepareContext({ question: current, customPrompt: customInstruction, scope, signal,
          assertActive: async () => { active(signal); if (audioNarrationQuestionFingerprint(await loadOwned()) !== receipt.baseFingerprint) fail('The original Audio question changed.'); } }), signal), scope);
        await transition('admitted', { context, phase: 'prepared' });
      }
      if (receipt.phase === 'prepared') {
        await assertBase(receipt);
        const reviewed = checkedResult(await withSignal(() => generateQuestion({ ...clone(receipt.context.questionConfig), signal }), signal), receipt.context);
        await assertBase(receipt);
        const validation = await withSignal(() => validateDraft({ questionData: clone(reviewed.questionData), context: clone(receipt.context), scope, signal }), signal);
        if (!validation?.plannedSliceValidation?.valid || !validation?.duplicateCheck?.novel) {
          fail('The reviewed narration did not pass its planned slice or novelty checks. No speech was purchased.', 'AUDIO_NARRATION_REGENERATION_REJECTED', 422);
        }
        await assertBase(receipt);
        await transition('prepared', { reviewedResult: reviewed, draftValidation: pick(validation, ['plannedSliceValidation', 'duplicateCheck']), phase: 'reviewed' });
      }
      if (receipt.phase === 'reviewed') {
        const reviewed = checkedResult(receipt.reviewedResult, receipt.context), binding = reviewBinding(reviewed.questionData);
        if (!receipt.draftValidation?.plannedSliceValidation?.valid || !receipt.draftValidation?.duplicateCheck?.novel) fail('The saved acceptance checkpoint is invalid.', 'AUDIO_NARRATION_REGENERATION_STATE', 422);
        current = await assertBase(receipt);
        const generated = checkedResult(await withSignal(() => finalizeNarration({ owner: scope.owner, scopeKind: 'quiz', scopeId: scope.quiz,
          receiptId: reviewed.questionData.generationMetadata.audioNarrationGenerationReceiptId,
          sourceContractSignature64: receipt.context.sourceContractSignature64, signal,
          guard: async saved => {
            if (saved?.receiptId !== reviewed.questionData.generationMetadata.audioNarrationGenerationReceiptId
              || saved.sourceContractSignature64 !== receipt.context.sourceContractSignature64 || reviewBinding(saved.questionData) !== binding) return false;
            await assertBase(receipt); return true;
          } }), signal), receipt.context, true);
        if (reviewBinding(generated.questionData) !== binding) fail('The finalized narration changed after its saved review.', 'AUDIO_NARRATION_REGENERATION_STATE', 422);
        await verifyAudio(generated.questionData.content);
        current = await assertBase(receipt);
        const publication = checkedPublication(await withSignal(() => preparePublication({ question: current, questionData: generated.questionData,
          context: clone(receipt.context), validation: clone(receipt.draftValidation) }), signal));
        if (digest(publication.fields.content) !== digest(generated.questionData.content)
          || reviewBinding({ ...generated.questionData, ...publication.fields }) !== binding) {
          fail('The publication changed the reviewed narration, task, notes or audio.', 'AUDIO_NARRATION_REGENERATION_STATE', 422);
        }
        await assertBase(receipt);
        await transition('reviewed', { publication, resultAudioReceiptId: publication.fields.content.audioSynthesisReceiptId, phase: 'result-ready' });
      }
      if (receipt.phase !== 'result-ready') fail('The saved Audio operation cannot be resumed.', 'AUDIO_NARRATION_REGENERATION_STATE');
      const publication = checkedPublication(receipt.publication);
      current = await loadOwned();
      if (audioNarrationQuestionFingerprint(current) === receipt.baseFingerprint) {
        await verifyAudio(publication.fields.content);
        await assertBase(receipt);
        await withSignal(() => publishQuestion({ scope, baseFingerprint: receipt.baseFingerprint, publication, signal,
          guard: () => assertBase(receipt).then(() => true) }), signal);
        current = await loadOwned();
      }
      if (audioNarrationQuestionFingerprint(current) !== publication.fingerprint
        || current.content.audioSynthesisReceiptId !== receipt.resultAudioReceiptId) fail('This question changed before the regenerated result could be confirmed. Its later edit has been kept.');
      await verifyAudio(current.content);
      await withSignal(() => onPublished?.(scope), signal);
      await transition('result-ready', { phase: 'completed' });
      return current;
    }
  };
}
