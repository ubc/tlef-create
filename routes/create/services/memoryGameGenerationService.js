import { createHash } from 'node:crypto';
import Receipt from '../models/H5PMediaGenerationReceipt.js';
import { resolveMediaTemplate, resolveMediaActivityVersion, createMediaActivityVersion } from './h5pMediaVersionService.js';
import { MEMORY_GAME_TYPE, MEMORY_GAME_DEFINITION, normalizeMemoryGameDraft,
  buildMemoryGameGenerationPrompt, memoryGameDraftSchema } from './memoryGameContracts.js';
import { questionAuthoringStrategies } from './questionAuthoringStrategies.js';
import { memoryRequestChangesProtectedFields } from './memoryGameRequest.js';
import { QUESTION_REVIEW_POLICY_VERSION, QUESTION_GOAL_COVERAGE_POLICY_VERSION } from './questionReviewContract.js';
import { normalizeCompletionUsage } from '../utils/openAIRequestUtils.js';

const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const digest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const copy = value => JSON.parse(JSON.stringify(value));
const invalid = (message, code = 'H5P_MEDIA_GENERATION', status = 409) => Object.assign(new Error(message), { code, status });
const active = new Map();
const sumUsage = (...values) => {
  const usages = values.map(normalizeCompletionUsage);
  return Object.fromEntries(['promptTokens', 'completionTokens', 'totalTokens', 'cachedTokens', 'cacheWriteTokens', 'reasoningTokens'].map(field => {
    const known = usages.map(usage => usage[field]).filter(value => Number.isFinite(value));
    return [field, known.length ? known.reduce((sum, value) => sum + value, 0) : undefined];
  }));
};
const memoryContract = Object.freeze({ type: MEMORY_GAME_TYPE, definition: MEMORY_GAME_DEFINITION,
  strategyVersion: 'memory-game-owned-template-v1', schemaName: 'memory_game_descriptions',
  schema: template => memoryGameDraftSchema({ cards: template.cards }),
  normalize: (raw, template) => normalizeMemoryGameDraft(raw, { cards: template.cards }),
  prompt: buildMemoryGameGenerationPrompt, patches: draft => draft.content.cardDescriptions,
  reviewContext: template => `FIXED TEMPLATE PAIR INVENTORY (one description per pair; teacher-supplied text, without image inspection): ${JSON.stringify(template.cards.map(({ id, description, imageAlt }) => ({ cardId: id, description, imageAlt })))}`,
  changesProtected: memoryRequestChangesProtectedFields });

export function createMemoryGameGenerator({ Model = Receipt, resolveTemplate = resolveMediaTemplate,
  resolveActivity = resolveMediaActivityVersion, createActivity = createMediaActivityVersion,
  review, pending = active, contract = memoryContract } = {}) {
  const { type, definition } = contract;
  const reviewDraft = review || (context => questionAuthoringStrategies.resolve(type).review(context));
  const assertLibrary = version => {
    if (version?.library !== definition.library)
      throw invalid('The saved media version belongs to a different activity type.', 'H5P_MEDIA_TYPE', 404);
  };
  return async function generate({ questionConfig, llmService, onStreamChunk, streaming = false }) {
    const config = questionConfig || {}, owner = String(config.userId || ''), quizId = String(config.quizId || '');
    if (!/^[a-f0-9]{24}$/i.test(owner) || !/^[a-f0-9]{24}$/i.test(quizId)
      || typeof config.requestId !== 'string' || !/^[\w-]{16,80}$/.test(config.requestId)
      || typeof config.questionId !== 'string' || !/^[\w-]{1,180}$/.test(config.questionId)) {
      throw invalid(`${definition.label} generation requires an owned fixed template and a stable request ID.`, 'H5P_MEDIA_GENERATION_INPUT', 400);
    }
    config.signal?.throwIfAborted();
    const template = await resolveTemplate(config.nativeTemplateVersionId, { owner, quizId });
    assertLibrary(template);
    const instructorRequest = String(config.instructorPrompt ?? config.customPrompt ?? '');
    if (contract.changesProtected(instructorRequest)) throw invalid(`${definition.label} AI revisions change approved text only. Use the official editor for media, answers, ordering or settings changes.`, 'H5P_MEDIA_REQUEST', 400);
    if (!String(config.learningObjective?.text || config.learningObjective || config.customPrompt || '').trim()) {
      throw invalid('Question generation requires a learning objective or custom prompt.', 'H5P_MEDIA_GENERATION_INPUT', 400);
    }
    const operation = digest({ requestId: config.requestId, questionId: config.questionId });
    const inputHash = digest({ template: template.id, templateDigest: template.digest,
      strategyVersion: contract.strategyVersion, generationContract: contract.schema(template),
      reviewPolicy: QUESTION_REVIEW_POLICY_VERSION, goalPolicy: QUESTION_GOAL_COVERAGE_POLICY_VERSION,
      learningObjective: config.learningObjective?.text || config.learningObjective, customPrompt: config.customPrompt, instructorRequest,
      relevantContent: config.relevantContent, requiredLearningGoals: config.requiredLearningGoals,
      difficulty: config.difficulty, courseContext: config.courseContext, previousQuestions: config.previousQuestions });
    const key = `${owner}:${quizId}:${operation}`;
    if (pending.has(key)) {
      const running = pending.get(key);
      if (running.inputHash !== inputHash) throw invalid('This request already used different instructions or sources.', 'H5P_MEDIA_OPERATION_CONFLICT');
      return copy(await running.promise);
    }
    const promise = work(); pending.set(key, { inputHash, promise });
    try { return await promise; } finally { if (pending.get(key)?.promise === promise) pending.delete(key); }

    async function work() {
      await Model.init?.();
      const scope = { owner, quiz: quizId, operation };
      let receipt = await Model.findOne(scope);
      if (receipt && receipt.inputHash !== inputHash) throw invalid('This request already used different instructions or sources.', 'H5P_MEDIA_OPERATION_CONFLICT');
      if (receipt?.phase === 'completed') {
        assertLibrary(await resolveActivity(String(receipt.resultVersionId), { owner, quizId }));
        return copy(receipt.result);
      }
      if (receipt?.phase === 'failed') throw invalid(receipt.failure?.message || 'The previous draft failed. Start an explicit new attempt.', receipt.failure?.code || 'H5P_MEDIA_GENERATION_FAILED', 422);
      if (receipt && ['draft-started', 'review-started'].includes(receipt.phase)) {
        throw invalid('A model call is in progress or its outcome is uncertain. This request will not repeat the paid call. Start a new attempt only after checking the prior result.', 'H5P_MEDIA_OUTCOME_UNCERTAIN');
      }
      const startedAt = Date.now();
      const prompt = contract.prompt({ template,
        questionConfig: { ...config, learningObjective: config.learningObjective?.text || config.learningObjective || '' } });
      const llmConfig = config.llmConfig || await llmService.resolveUserLLMConfig(owner);
      const invoke = (phase, options, chunks) => {
        const call = () => llmService.streamCompletion({ ...options, llmConfig, signal: config.signal }, chunks);
        return typeof config.paidCompletion === 'function' ? config.paidCompletion({ phase, prompt: options.prompt, invoke: call }) : call();
      };
      async function transition(from, fields, respectAbort = true) {
        if (respectAbort) config.signal?.throwIfAborted();
        const updated = await Model.findOneAndUpdate({ _id: receipt._id, ...scope, inputHash, phase: from }, { $set: fields }, { new: true });
        if (!updated) throw invalid('This generation phase is already owned by another active request.', 'H5P_MEDIA_IN_PROGRESS');
        receipt = updated;
      }
      let ownsPaidPhase = false;
      try {
        if (!receipt) {
          try { receipt = await Model.create({ ...scope, inputHash, templateVersionId: template.id, phase: 'draft-started' }); ownsPaidPhase = true; }
          catch (error) { if (error.code === 11000) throw invalid('This generation is already running. Check its saved result.', 'H5P_MEDIA_IN_PROGRESS'); throw error; }
          config.signal?.throwIfAborted();
          const response = await invoke('draft', { prompt, temperature: 0.2, maxTokens: 12000, jsonMode: true,
            jsonSchema: { name: contract.schemaName, schema: contract.schema(template) } }, streaming ? onStreamChunk : undefined);
          if (typeof response?.content !== 'string' || !response.content
            || response.content.length > Math.min(contract.maxDraftCharacters || 100000, 120000)) {
            ownsPaidPhase = false;
            throw invalid(`The model returned an invalid ${definition.label} draft.`, 'QUESTION_INVALID_RESPONSE', 422);
          }
          await transition('draft-started', { rawDraft: response.content, draftResponse: { model: response.model, tokenUsage: response.usage || response.tokenUsage }, phase: 'draft-completed' }, false);
          ownsPaidPhase = false;
        }
        if (receipt.phase === 'draft-completed') {
          const draft = contract.normalize(receipt.rawDraft, template);
          await transition('draft-completed', { phase: 'review-started' }); ownsPaidPhase = true;
          let reviewResponse;
          const checked = await reviewDraft({ draft, questionType: type, relevantContent: config.relevantContent || [],
            requiredLearningGoals: config.requiredLearningGoals || [], signal: config.signal,
            instructorRequest, instructorContext: [contract.reviewContext?.(template), config.learningObjective?.text || config.learningObjective,
              config.courseContext, config.customPrompt, definition.review].filter(Boolean).join('\n\n'),
            complete: async options => {
              reviewResponse = await invoke('feedback_review', options);
              // Save a returned verdict before parsing it, so a known rejection
              // cannot be mistaken for an interrupted model call on replay.
              await Model.updateOne({ _id: receipt._id, ...scope, inputHash, phase: 'review-started' },
                { $set: { reviewResponse: { content: reviewResponse?.content, model: reviewResponse?.model, tokenUsage: reviewResponse?.usage || reviewResponse?.tokenUsage } } });
              ownsPaidPhase = false;
              return reviewResponse;
            } });
          await transition('review-started', { reviewedDraft: checked, reviewResponse: reviewResponse && { model: reviewResponse.model, tokenUsage: reviewResponse.usage || reviewResponse.tokenUsage }, phase: 'review-completed' }, false);
          ownsPaidPhase = false;
        }
        if (receipt.phase !== 'review-completed') throw invalid('The saved generation phase cannot be reused.', 'H5P_MEDIA_GENERATION_PHASE');
        // Revalidate the immutable template and every copied byte after review.
        const latest = await resolveTemplate(template.id, { owner, quizId });
        assertLibrary(latest);
        if (latest.digest !== template.digest) throw invalid('The fixed media template changed.', 'H5P_MEDIA_INTEGRITY');
        const checked = copy(receipt.reviewedDraft);
        config.signal?.throwIfAborted();
        const version = await createActivity({ templateVersionId: template.id, owner, quizId,
          requestId: `generation-${operation}`, title: checked.questionText.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 255).replace(/[\uD800-\uDBFF]$/, '') || template.title,
          patches: contract.patches(checked) });
        assertLibrary(version);
        const questionData = { ...checked, type, difficulty: config.difficulty || 'moderate',
          content: { nativeActivityVersionId: version.id }, correctAnswer: null,
          generationMetadata: { llmModel: receipt.draftResponse?.model || llmConfig.model,
            qualityReview: checked.qualityReview, reviewSummary: checked.reviewSummary, nativeTemplateVersionId: template.id,
            processingTime: Date.now() - startedAt,
            usage: sumUsage(receipt.draftResponse?.tokenUsage, receipt.reviewResponse?.tokenUsage),
            generationPrompt: prompt, learningObjective: config.learningObjective?.text || config.learningObjective || null,
            generationMethod: 'llm-owned-media-rag' } };
        const result = { success: true, questionData, rawContent: receipt.rawDraft, promptUsed: prompt,
          tokenUsage: questionData.generationMetadata.usage, processingTime: Date.now() - startedAt };
        await transition('review-completed', { resultVersionId: version.id, result, phase: 'completed' });
        return result;
      } catch (error) {
        // Preserve uncertain paid outcomes. A cancelled/network-interrupted
        // call must not silently be bought again under the same operation.
        if (receipt && !ownsPaidPhase && !['H5P_MEDIA_IN_PROGRESS', 'H5P_MEDIA_OUTCOME_UNCERTAIN'].includes(error.code)) {
          await Model.updateOne({ _id: receipt._id, ...scope, inputHash, phase: receipt.phase }, { $set: {
            ...(receipt.phase !== 'review-completed' && { phase: 'failed' }),
            failure: { code: error.code || 'H5P_MEDIA_GENERATION_FAILED', message: String(error.message || 'Generation failed.').slice(0, 1000) }
          } });
        }
        throw error;
      }
    }
  };
}
export const generateMemoryGameQuestion = createMemoryGameGenerator();

let agamottoGenerator, imageHotspotsGenerator, imageJuxtapositionGenerator, imagePairGenerator, imageHotspotQuestionGenerator, multimediaChoiceGenerator, audioDictationGenerator, imageSequencingGenerator, imageMultipleHotspotQuestionGenerator, virtualTourGenerator, interactiveVideoGenerator;
const descriptionGenerators = new Map();
export async function generateOwnedMediaQuestion(context) {
  const descriptionType = context?.questionConfig?.questionType;
  if (descriptionType === 'collage' || descriptionType === 'image-slider') {
    if (!descriptionGenerators.has(descriptionType)) {
      const module = descriptionType === 'collage' ? await import('./collageActivityContracts.js') : await import('./imageSliderActivityContracts.js');
      descriptionGenerators.set(descriptionType, createMemoryGameGenerator({ contract: descriptionType === 'collage' ? module.collageGenerationContract : module.imageSliderGenerationContract }));
    }
    return descriptionGenerators.get(descriptionType)(context);
  }
  if (context?.questionConfig?.questionType === 'interactive-video') {
    if (!interactiveVideoGenerator) {
      const { interactiveVideoGenerationContract } = await import('./interactiveVideoActivityContracts.js');
      interactiveVideoGenerator = createMemoryGameGenerator({ contract: interactiveVideoGenerationContract });
    }
    return interactiveVideoGenerator(context);
  }
  if ((context?.questionConfig?.questionType || MEMORY_GAME_TYPE) === MEMORY_GAME_TYPE) return generateMemoryGameQuestion(context);
  if (context?.questionConfig?.questionType === 'virtual-tour') {
    if (!virtualTourGenerator) {
      const { virtualTourGenerationContract } = await import('./virtualTourActivityContracts.js');
      virtualTourGenerator = createMemoryGameGenerator({ contract: virtualTourGenerationContract });
    }
    return virtualTourGenerator(context);
  }
  if (context?.questionConfig?.questionType === 'find-multiple-hotspots') {
    if (!imageMultipleHotspotQuestionGenerator) {
      const { imageMultipleHotspotQuestionGenerationContract } = await import('./imageMultipleHotspotQuestionActivityContracts.js');
      imageMultipleHotspotQuestionGenerator = createMemoryGameGenerator({ contract: imageMultipleHotspotQuestionGenerationContract });
    }
    return imageMultipleHotspotQuestionGenerator(context);
  }
  if (context?.questionConfig?.questionType === 'image-sequencing') {
    if (!imageSequencingGenerator) {
      const { imageSequencingGenerationContract } = await import('./imageSequencingActivityContracts.js');
      imageSequencingGenerator = createMemoryGameGenerator({ contract: imageSequencingGenerationContract });
    }
    return imageSequencingGenerator(context);
  }
  if (context?.questionConfig?.questionType === 'audio-dictation') {
    if (!audioDictationGenerator) {
      const { audioDictationGenerationContract } = await import('./audioDictationActivityContracts.js');
      audioDictationGenerator = createMemoryGameGenerator({ contract: audioDictationGenerationContract });
    }
    return audioDictationGenerator(context);
  }
  if (context?.questionConfig?.questionType === 'multimedia-choice') {
    if (!multimediaChoiceGenerator) {
      const { multimediaChoiceGenerationContract } = await import('./multimediaChoiceActivityContracts.js');
      multimediaChoiceGenerator = createMemoryGameGenerator({ contract: multimediaChoiceGenerationContract });
    }
    return multimediaChoiceGenerator(context);
  }
  if (context?.questionConfig?.questionType === 'find-the-hotspot') {
    if (!imageHotspotQuestionGenerator) {
      const { imageHotspotQuestionGenerationContract } = await import('./imageHotspotQuestionActivityContracts.js');
      imageHotspotQuestionGenerator = createMemoryGameGenerator({ contract: imageHotspotQuestionGenerationContract });
    }
    return imageHotspotQuestionGenerator(context);
  }
  if (context?.questionConfig?.questionType === 'image-pair') {
    if (!imagePairGenerator) {
      const { imagePairGenerationContract } = await import('./imagePairActivityContracts.js');
      imagePairGenerator = createMemoryGameGenerator({ contract: imagePairGenerationContract });
    }
    return imagePairGenerator(context);
  }
  if (context?.questionConfig?.questionType === 'image-juxtaposition') {
    if (!imageJuxtapositionGenerator) {
      const { imageJuxtapositionGenerationContract } = await import('./imageJuxtapositionActivityContracts.js');
      imageJuxtapositionGenerator = createMemoryGameGenerator({ contract: imageJuxtapositionGenerationContract });
    }
    return imageJuxtapositionGenerator(context);
  }
  if (context?.questionConfig?.questionType === 'image-hotspots') {
    if (!imageHotspotsGenerator) {
      const { imageHotspotsGenerationContract } = await import('./imageHotspotsActivityContracts.js');
      imageHotspotsGenerator = createMemoryGameGenerator({ contract: imageHotspotsGenerationContract });
    }
    return imageHotspotsGenerator(context);
  }
  if (context?.questionConfig?.questionType !== 'agamotto') throw invalid('Choose a supported owned media activity.', 'H5P_MEDIA_TYPE', 400);
  if (!agamottoGenerator) {
    const { agamottoGenerationContract } = await import('./agamottoActivityContracts.js');
    agamottoGenerator = createMemoryGameGenerator({ contract: agamottoGenerationContract });
  }
  return agamottoGenerator(context);
}
