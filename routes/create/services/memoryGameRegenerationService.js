import { createHash } from 'node:crypto';
import Intent from '../models/MemoryGameRegenerationIntent.js';
import { normalizeOwnedMediaActivityContent, normalizeOwnedMediaActivityTask,
  normalizeOwnedMediaActivityExplanation, getOwnedMediaActivityDefinition } from './ownedMediaActivityContracts.js';

const plain = value => value == null ? value : JSON.parse(JSON.stringify(value));
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const digest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const fail = (message, code = 'H5P_MEDIA_OPERATION_CONFLICT', status = 409) => { throw Object.assign(new Error(message), { code, status }); };
const active = new Map();
const sourceFields = ['materialId', 'materialName', 'sourceFile', 'chunkIndex', 'pageNumber', 'pageStart', 'pageEnd', 'excerpt', 'relevanceScore', 'section', 'sectionId', 'sourceChunkIndex'];
const pick = (value, fields) => Object.fromEntries(fields.filter(field => value?.[field] !== undefined).map(field => [field, plain(value[field])]));

export function memoryGameQuestionFingerprint(question) {
  const q = typeof question?.toObject === 'function' ? question.toObject() : question;
  return digest({ owner: String(q.createdBy), quiz: String(q.quiz), question: String(q._id), type: q.type,
    learningObjective: q.learningObjective ? String(q.learningObjective._id || q.learningObjective) : null,
    questionText: q.questionText, content: normalizeOwnedMediaActivityContent(q.type, q.content, { strict: false }), correctAnswer: q.correctAnswer ?? null,
    explanation: q.explanation ?? '', difficulty: q.difficulty, order: q.order, reviewStatus: q.reviewStatus,
    generationMetadata: plain(q.generationMetadata || {}), editHistory: plain(q.editHistory || []) });
}

function clientInstruction(value) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > 10000 || Buffer.from(value, 'utf8').toString('utf8') !== value)
    fail('Regeneration instructions must be well-formed text of at most 10000 characters.', 'INVALID_GENERATION_REQUEST', 400);
  // Keep the exact client instruction in the identity, even when two strings
  // happen to produce equivalent teaching instructions after trimming.
  return value;
}

function freezeContext(value, scope, templateVersionId, type) {
  const config = value?.questionConfig || {};
  const frozen = pick(config, ['learningObjective', 'questionType', 'difficulty', 'courseContext', 'previousQuestions', 'customPrompt', 'instructorPrompt', 'requiredLearningGoals']);
  frozen.relevantContent = (config.relevantContent || []).map(chunk => ({ content: chunk.content, metadata: pick(chunk.metadata, sourceFields) }));
  Object.assign(frozen, { userId: scope.owner, quizId: scope.quiz, questionId: scope.question, requestId: scope.requestId,
    nativeTemplateVersionId: String(templateVersionId) });
  if (frozen.questionType !== type) fail('The regeneration context does not describe this owned media activity.');
  return { questionConfig: frozen, teachingInstructions: String(value.teachingInstructions || ''), usesCustomPromptOnly: value.usesCustomPromptOnly === true,
    sourceReferences: (value.sourceReferences || []).map(reference => pick(reference, sourceFields)),
    generatedFrom: (value.generatedFrom || []).map(String) };
}

function checkedPublication(value, type) {
  const fields = pick(value?.fields, ['questionText', 'content', 'correctAnswer', 'explanation', 'generationMetadata']);
  fields.questionText = normalizeOwnedMediaActivityTask(type, fields.questionText);
  fields.explanation = normalizeOwnedMediaActivityExplanation(type, fields.explanation);
  fields.content = normalizeOwnedMediaActivityContent(type, fields.content);
  if (fields.correctAnswer !== null || !/^[a-f0-9]{64}$/.test(value?.fingerprint || '') || !value?.edit)
    fail(`The saved ${getOwnedMediaActivityDefinition(type).label} publication is incomplete.`, 'H5P_MEDIA_REGENERATION_STATE');
  return { fields: plain(fields), edit: pick(value.edit, ['_id', 'editedBy', 'editedAt', 'changes', 'previousVersion']), fingerprint: value.fingerprint };
}

/**
 * Admit an original client intent before rebuilding mutable RAG/question state.
 * The paid generator still owns its receipt phases; this ledger only freezes
 * their input and applies the resulting version once to the published question.
 */
export function createMemoryGameRegenerator({ Model = Intent, pending = active, type = 'memory-game',
  resolveActivity, resolveTemplate, readQuestion, prepareContext, generateQuestion, preparePublication, publishQuestion, onPublished } = {}) {
  const definition = getOwnedMediaActivityDefinition(type);
  if (!definition) fail('Choose a supported owned media activity.', 'H5P_MEDIA_TYPE', 400);
  return async function regenerate({ question, owner, quizId, requestId, customPrompt }) {
    const scope = { owner: String(owner || ''), quiz: String(quizId || ''), question: String(question?._id || ''), requestId };
    if (![scope.owner, scope.quiz, scope.question].every(id => /^[a-f0-9]{24}$/i.test(id))
      || typeof requestId !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(requestId))
      fail(`A stable owned ${definition.label} regeneration request is required.`, 'INVALID_GENERATION_REQUEST', 400);
    const instruction = clientInstruction(customPrompt), clientIntentHash = digest({ customPrompt: instruction });
    const key = [scope.owner, scope.quiz, scope.question, requestId].join(':');
    if (pending.has(key)) {
      const prior = pending.get(key);
      if (prior.clientIntentHash !== clientIntentHash) fail('This request ID already used different regeneration instructions.');
      await prior.promise;
      // Recheck the live binding after the joined request, rather than handing
      // back a stale object if the teacher edited it while the response waited.
      return completedQuestion(await Model.findOne(scope));
    }
    const promise = work(); pending.set(key, { clientIntentHash, promise });
    try { return await promise; } finally { if (pending.get(key)?.promise === promise) pending.delete(key); }

    async function loadOwned() {
      const current = await readQuestion(scope);
      if (!current || String(current.createdBy) !== scope.owner || String(current.quiz) !== scope.quiz
        || String(current._id) !== scope.question || current.type !== type)
        fail(`This published ${definition.label} is no longer available.`, 'H5P_MEDIA_REGENERATION_SCOPE', 404);
      return current;
    }
    async function verifyVersion(current, receipt) {
      const stored = typeof current.toObject === 'function' ? current.toObject() : current;
      const id = normalizeOwnedMediaActivityContent(type, stored.content, { strict: false }).nativeActivityVersionId;
      const version = await resolveActivity(id, { owner: scope.owner, quizId: scope.quiz });
      if (version.library !== definition.library) fail('The saved activity has a different native library.', 'H5P_MEDIA_TYPE', 404);
      const origin = String(version.templateVersionId || version.id);
      if (receipt && origin !== String(receipt.templateVersionId)) fail(`The published ${definition.label} no longer uses this request's fixed template.`);
      const template = await resolveTemplate(origin, { owner: scope.owner, quizId: scope.quiz });
      if (template.library !== definition.library) fail('The saved template has a different native library.', 'H5P_MEDIA_TYPE', 404);
      return { id, origin };
    }
    async function completedQuestion(receipt) {
      if (!receipt || receipt.clientIntentHash !== clientIntentHash || receipt.phase !== 'completed') fail('This regeneration has not finished.', 'H5P_MEDIA_REGENERATION_STATE');
      const current = await loadOwned();
      const version = await verifyVersion(current, receipt);
      if (version.id !== String(receipt.resultVersionId) || memoryGameQuestionFingerprint(current) !== receipt.publication.fingerprint)
        fail('This question changed after regeneration. Refresh it and start a new request to keep the later edit.');
      return current;
    }
    async function work() {
      await Model.init?.();
      let receipt = await Model.findOne(scope);
      if (receipt && receipt.clientIntentHash !== clientIntentHash) fail('This request ID already used different regeneration instructions.');
      if (receipt?.phase === 'completed') return completedQuestion(receipt);
      let current = await loadOwned();
      const version = await verifyVersion(current, receipt);
      if (!receipt) {
        try { receipt = await Model.create({ ...scope, clientIntentHash, customPrompt: instruction, baseFingerprint: memoryGameQuestionFingerprint(current),
          baseVersionId: version.id, templateVersionId: version.origin, phase: 'admitted' }); }
        catch (error) {
          if (error.code !== 11000) throw error;
          receipt = await Model.findOne(scope);
          if (!receipt || receipt.clientIntentHash !== clientIntentHash) fail('This request ID already used different regeneration instructions.');
          if (receipt.phase === 'completed') return completedQuestion(receipt);
        }
      }
      async function transition(from, fields) {
        const saved = await Model.findOneAndUpdate({ _id: receipt._id, ...scope, clientIntentHash, phase: from }, { $set: fields }, { new: true });
        if (!saved) fail('Another request is finishing this regeneration. Check its saved result.', 'H5P_MEDIA_IN_PROGRESS');
        receipt = saved;
      }
      if (receipt.phase !== 'result-ready' && memoryGameQuestionFingerprint(current) !== receipt.baseFingerprint)
        fail('This question changed after the regeneration request began. Refresh before starting a new request.');
      if (receipt.phase === 'admitted') {
        const context = freezeContext(await prepareContext({ question: current, customPrompt: instruction }), scope, receipt.templateVersionId, type);
        await transition('admitted', { context, phase: 'prepared' });
      }
      if (receipt.phase === 'prepared') {
        // This is the original immutable context, including the original stem
        // and source inventory. Known/uncertain paid phases stay with the
        // existing generator's durable receipt instead of automatic rebuying.
        const result = await generateQuestion(plain(receipt.context.questionConfig));
        if (!result?.success || !result.questionData) fail('Question generation did not return a valid question.', 'H5P_MEDIA_GENERATION_FAILED', 422);
        current = await loadOwned();
        if (memoryGameQuestionFingerprint(current) !== receipt.baseFingerprint) fail('This question was edited while regeneration was running. Its later edit has been kept.');
        const publication = checkedPublication(await preparePublication({ question: current, questionData: result.questionData, context: plain(receipt.context) }), type);
        const resultVersion = await resolveActivity(publication.fields.content.nativeActivityVersionId, { owner: scope.owner, quizId: scope.quiz });
        if (resultVersion.library !== definition.library) fail('The regenerated activity has a different native library.', 'H5P_MEDIA_TYPE', 404);
        if (String(resultVersion.templateVersionId || resultVersion.id) !== String(receipt.templateVersionId)) fail('The regenerated activity is not bound to the original fixed template.');
        await transition('prepared', { publication, resultVersionId: resultVersion.id, phase: 'result-ready' });
      }
      if (receipt.phase !== 'result-ready') fail('The saved regeneration state cannot be resumed.', 'H5P_MEDIA_REGENERATION_STATE');
      const publication = checkedPublication(receipt.publication, type);
      current = await loadOwned();
      const currentHash = memoryGameQuestionFingerprint(current);
      if (currentHash === receipt.baseFingerprint) {
        await publishQuestion({ scope, baseFingerprint: receipt.baseFingerprint, publication });
        current = await loadOwned();
      }
      const currentVersion = await verifyVersion(current, receipt);
      if (currentVersion.id !== String(receipt.resultVersionId) || memoryGameQuestionFingerprint(current) !== publication.fingerprint)
        fail('This question changed before the regeneration could be confirmed. Its later edit has been kept.');
      await onPublished?.(scope);
      await transition('result-ready', { phase: 'completed' });
      return current;
    }
  };
}

export async function cleanupMemoryGameRegenerationIntents({ owner, quizId, Model = Intent }) {
  if (!/^[a-f0-9]{24}$/i.test(String(owner || '')) || !/^[a-f0-9]{24}$/i.test(String(quizId || '')))
    fail('Cleanup requires an owned learning object.', 'H5P_MEDIA_REGENERATION_SCOPE', 400);
  return Model.deleteMany({ owner: String(owner), quiz: String(quizId) });
}
