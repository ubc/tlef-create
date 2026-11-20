import { readMaterialImageQuestionSnapshot } from '../services/materialImageQuestionGenerationService.js';
import { sendOwnedMediaResponse } from '../utils/ownedMediaResponse.js';
import express from 'express';
import Question from '../models/Question.js';
import Quiz from '../models/Quiz.js';
import LearningObjective from '../models/LearningObjective.js';
import Folder from '../models/Folder.js';
import { authenticateToken } from '../middleware/auth.js';
import { validateCreateQuestion, validateReorderQuestions, validateMongoId, validateQuizId } from '../middleware/validator.js';
import { successResponse, errorResponse, notFoundResponse } from '../utils/responseFormatter.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HTTP_STATUS, REVIEW_STATUS } from '../config/constants.js';
import { formatContentForDatabase, normalizeMarkTheWordsText } from '../services/questionContentService.js';
import { getGenerationReadiness } from '../utils/generationReadiness.js';
import { getQuestionTypeAvailability } from '../utils/questionTypeAvailability.js';
import { publishedQuestionFilter, withQuestionMutation } from '../services/questionPublication.js';
import { isTextActivityQuestionType, normalizeTextActivityContent, deriveTextActivityCorrectAnswer } from '../services/textActivityQuestionStrategy.js';
import { isPracticePresentationType, normalizePracticePresentationTask, normalizePracticePresentationExplanation } from '../services/practicePresentationContracts.js';
import { isAudioRecorderType, normalizeAudioRecorderTask, normalizeAudioRecorderExplanation } from '../services/audioRecorderContracts.js';
import { isOwnedMediaActivityType, normalizeOwnedMediaActivityTask, normalizeOwnedMediaActivityExplanation } from '../services/ownedMediaActivityContracts.js';
import { validateMemoryGameQuestionContent, assertMemoryGameContainer } from '../services/memoryGameGuards.js';
import { createMemoryGameRegenerator, memoryGameQuestionFingerprint } from '../services/memoryGameRegenerationService.js';
import { isTextDragDropType, normalizeTextDragDropTask, normalizeTextDragDropExplanation } from '../services/textDragDropContracts.js';
import { createAudioNarrationRegenerator, audioNarrationQuestionFingerprint } from '../services/audioNarrationRegenerationService.js';
import { randomUUID } from 'node:crypto';
import { IFRAME_TEXT_TYPE, normalizeIFrameTextTask, normalizeIFrameTextExplanation } from '../services/iframeTextContracts.js';

const router = express.Router();

// Resolve expected private-media denials inside this router: the outer CREATE
// error handler deliberately treats otherwise unclassified failures as 500.
// Keep the response independent of any asset names/paths in a private error.
const respondToMemoryBoundaryError = (error, res) => {
  if (!/^(?:H5P_MEDIA_[A-Z_]+|INVALID_MEMORY_GAME_CONTENT)$/.test(error?.code || '')
    || !Number.isInteger(error.status) || error.status < 400 || error.status >= 500) return false;
  const message = error.status === 404 ? 'The owned media activity version is unavailable.'
    : error.status === 409 ? 'The media request or saved activity changed. Refresh before starting a new request.'
      : error.status === 422 ? 'This media template cannot be used. Open it in the official editor and save a valid version.'
        : 'Choose a valid owned media activity version and supported text.';
  errorResponse(res, message, error.code, error.status);
  return true;
};

// Any change to a question's content means the quiz needs reviewing again
const reopenQuizReview = (quizId, userId) =>
  Quiz.updateOne({ _id: quizId, createdBy: userId }, { $set: { 'progress.reviewCompleted': false } });

/**
 * GET /api/questions/quiz/:quizId
 * Get quiz questions
 */
router.get('/quiz/:quizId', authenticateToken, validateQuizId, asyncHandler(async (req, res) => {
  const quizId = req.params.quizId;
  const userId = req.user.id;

  // Verify quiz exists and user owns it
  const quiz = await Quiz.findOne({ _id: quizId, createdBy: userId });
  if (!quiz) {
    return notFoundResponse(res, 'Quiz');
  }

  const questions = await Question.find(publishedQuestionFilter(quiz))
    .populate('learningObjective', 'text order')
    .populate('generationPlan', 'approach')
    .populate('createdBy', 'cwlId')
    .sort({ order: 1 });

  return successResponse(res, { questions }, 'Questions retrieved successfully');
}));

/**
 * POST /api/questions/generate-from-plan
 * DEPRECATED: Use /api/create/streaming/generate-questions instead
 */
router.post('/generate-from-plan', authenticateToken, asyncHandler(async (req, res) => {
  return errorResponse(
    res,
    'This endpoint is deprecated. Please use /api/create/streaming/generate-questions for real-time streaming generation.',
    'DEPRECATED_ENDPOINT',
    HTTP_STATUS.GONE
  );
}));

/**
 * POST /api/questions/generate-from-plan-stream
 * DEPRECATED: Use /api/create/streaming/generate-questions instead
 */
router.post('/generate-from-plan-stream', authenticateToken, asyncHandler(async (req, res) => {
  return errorResponse(
    res,
    'This endpoint is deprecated. Please use /api/create/streaming/generate-questions for real-time streaming generation.',
    'DEPRECATED_ENDPOINT',
    HTTP_STATUS.GONE
  );
}));

/**
 * POST /api/questions
 * Create manual question
 */
router.post('/', authenticateToken, (req, res, next) => {
  if (req.body?.content?.materialImage) return errorResponse(res, 'Generate a visual question from an extracted material image.', 'MATERIAL_IMAGE_QUESTION_AI_REQUIRED', 400);
  if (req.body?.type === 'audio') return errorResponse(res,
    'Use AI Generate to create a reviewed saved Audio narration.', 'AUDIO_NARRATION_AI_REQUIRED', 400);
  next();
}, validateCreateQuestion, asyncHandler(async (req, res) => {
  const { quizId, learningObjectiveId, type, difficulty, questionText, content, correctAnswer, explanation } = req.body;
  const userId = req.user.id;

  // Verify quiz exists and user owns it
  const quiz = await Quiz.findOne({ _id: quizId, createdBy: userId });
  if (!quiz) {
    return notFoundResponse(res, 'Quiz');
  }

  // Verify learning objective exists and belongs to quiz (optional)
  if (isOwnedMediaActivityType(type)) assertMemoryGameContainer(quiz.settings?.targetFormat || quiz.containerMode, type);
  const availability = getQuestionTypeAvailability(type);
  if (!availability.available) return errorResponse(res, availability.message, availability.code, availability.status);

  let objective = null;
  if (learningObjectiveId) {
    if (!quiz.learningObjectives.some(id => String(id) === String(learningObjectiveId))) return notFoundResponse(res, 'Published learning objective');
    objective = await LearningObjective.findOne({ _id: learningObjectiveId, quiz: quizId });
    if (!objective) {
      return notFoundResponse(res, 'Learning objective');
    }
  }

  // Get next order number
  const lastQuestion = await Question.findOne(publishedQuestionFilter(quiz)).sort({ order: -1 });
  const order = lastQuestion ? lastQuestion.order + 1 : 0;
  const normalizedMediaContent = isOwnedMediaActivityType(type) ? await validateMemoryGameQuestionContent(content, { type, owner: userId, quizId }) : null;
  const normalizedTextContent = isTextActivityQuestionType(type) ? normalizeTextActivityContent(type, content) : null;
  const normalizedQuestionText = isOwnedMediaActivityType(type) ? normalizeOwnedMediaActivityTask(type, questionText)
    : isPracticePresentationType(type) ? normalizePracticePresentationTask(questionText)
    : isAudioRecorderType(type) ? normalizeAudioRecorderTask(questionText)
    : isTextDragDropType(type) ? normalizeTextDragDropTask(questionText)
    : type === IFRAME_TEXT_TYPE ? normalizeIFrameTextTask(questionText) : questionText;
  const normalizedExplanation = isOwnedMediaActivityType(type) ? normalizeOwnedMediaActivityExplanation(type, explanation)
    : isPracticePresentationType(type) ? normalizePracticePresentationExplanation(explanation)
    : isAudioRecorderType(type) ? normalizeAudioRecorderExplanation(explanation)
    : isTextDragDropType(type) ? normalizeTextDragDropExplanation(explanation)
    : type === IFRAME_TEXT_TYPE ? normalizeIFrameTextExplanation(explanation) : explanation;

  const question = new Question({
    quiz: quizId,
    ...(learningObjectiveId && { learningObjective: learningObjectiveId }),
    type,
    difficulty,
    questionText: normalizedQuestionText,
    content: normalizedMediaContent || normalizedTextContent || (type === 'mark-the-words'
      ? { ...(content || {}), text: normalizeMarkTheWordsText(content?.text || questionText || '') }
      : (content || {})),
    correctAnswer: normalizedMediaContent ? null : normalizedTextContent ? deriveTextActivityCorrectAnswer(type, normalizedTextContent) : correctAnswer,
    explanation: normalizedExplanation,
    order,
    createdBy: userId
  });

  await question.save();
  await quiz.addQuestion(question._id);

  return successResponse(res, { question }, 'Question created successfully', HTTP_STATUS.CREATED);
}));

/**
 * PUT /api/questions/reorder
 * Reorder questions
 * NOTE: Must be registered before /:id routes to avoid matching "reorder" as :id
 */
router.put('/reorder', authenticateToken, validateReorderQuestions, asyncHandler(async (req, res) => {
  const { quizId, questionIds } = req.body;
  const userId = req.user.id;

  // Verify quiz exists and user owns it
  const quiz = await Quiz.findOne({ _id: quizId, createdBy: userId });
  if (!quiz) {
    return notFoundResponse(res, 'Quiz');
  }

  // Verify all questions belong to this quiz and user
  const questions = await Question.find({
    _id: { $in: questionIds },
    quiz: quizId,
    createdBy: userId
  });

  if (questions.length !== questionIds.length) {
    return errorResponse(
      res,
      'Some questions not found or not owned by user',
      'INVALID_QUESTIONS',
      HTTP_STATUS.BAD_REQUEST
    );
  }

  // Reorder the publication list and invalidate any in-flight replacement.
  await withQuestionMutation(Quiz, quizId, userId, async ({ quiz: current, writeQuiz }) => {
    if (questionIds.length !== current.questions.length || new Set(questionIds).size !== questionIds.length
      || current.questions.some(id => !questionIds.includes(String(id)))) {
      throw Object.assign(new Error('The question list changed. Refresh before reordering.'), { status: 409, code: 'QUESTION_LIST_CHANGED' });
    }
    await writeQuiz({ $set: { questions: questionIds } });
    await Question.reorderQuestions(quizId, questionIds, current.questionMutation.leaseUntil);
  });

  const reorderedQuestions = await Question.find({ quiz: quizId, _id: { $in: questionIds } })
    .populate('learningObjective', 'text')
    .sort({ order: 1 });

  return successResponse(res, { questions: reorderedQuestions }, 'Questions reordered successfully');
}));

/**
 * PUT /api/questions/:id
 * Update question
 */
router.get('/:id/material-image', authenticateToken, validateMongoId, asyncHandler(async (req, res) => {
  const question = await Question.findOne({ _id: req.params.id, createdBy: req.user.id, type: 'multiple-choice' });
  if (!question?.content?.materialImage || !await Quiz.exists({ _id: question.quiz, createdBy: req.user.id, questions: question._id })) return notFoundResponse(res, 'Published image question');
  const saved = await readMaterialImageQuestionSnapshot({ owner: String(req.user.id), scopeKind: 'quiz', scopeId: String(question.quiz),
    content: question.content, question: question.toObject() });
  return sendOwnedMediaResponse(req, res, { bytes: saved.bytes, mime: saved.image.mime, sha256: saved.sha256 });
}));

router.put('/:id', authenticateToken, validateMongoId, asyncHandler(async (req, res) => {
  const questionId = req.params.id;
  const userId = req.user.id;
  const updates = req.body;

  const question = await Question.findOne({ _id: questionId, createdBy: userId });
  if (!question) {
    return notFoundResponse(res, 'Question');
  }
  if (!await Quiz.exists({ _id: question.quiz, createdBy: userId, questions: question._id })) return notFoundResponse(res, 'Published question');

  if (question.content?.materialImage && ['type', 'questionText', 'content', 'correctAnswer', 'explanation'].some(key => updates[key] !== undefined)) return errorResponse(res,
    'Generate a new visual question from the Blueprint to change its image, question or answer together.', 'MATERIAL_IMAGE_QUESTION_READ_ONLY', 400);
  if (updates.content?.materialImage && !question.content?.materialImage) return errorResponse(res,
    'Use AI Generate with an extracted material image.', 'MATERIAL_IMAGE_QUESTION_AI_REQUIRED', 400);

  if (updates.type === 'audio' && question.type !== 'audio') return errorResponse(res,
    'Use AI Generate to create a reviewed saved Audio narration.', 'AUDIO_NARRATION_AI_REQUIRED', 400);

  if (question.type === 'audio') {
    const { normalizeAudioNarrationContent } = await import('../services/audioNarrationContracts.js');
    if (updates.type !== undefined && updates.type !== 'audio') return errorResponse(res,
      'Regenerate Audio instead of changing its saved activity type.', 'AUDIO_NARRATION_CONTENT_CHANGED', 400);
    const original = normalizeAudioNarrationContent(question.content, { strict: false });
    if (updates.content !== undefined) {
      let supplied;
      try { supplied = normalizeAudioNarrationContent(updates.content); }
      catch { return errorResponse(res, 'Keep the saved narration and audio together. Regenerate them to change the script.', 'AUDIO_NARRATION_CONTENT_CHANGED', 400); }
      if (supplied.narrationText !== updates.content.narrationText || supplied.narrationText !== original.narrationText
        || supplied.audioSynthesisReceiptId !== original.audioSynthesisReceiptId) return errorResponse(res,
        'Keep the saved narration and audio together. Regenerate them to change the script.', 'AUDIO_NARRATION_CONTENT_CHANGED', 400);
      updates.content = original;
    }
    const safeText = (value, maximum, optional) => typeof value === 'string' && value.length <= maximum
      && (optional || Boolean(value.trim())) && Buffer.from(value).toString('utf8') === value
      && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value) && !/<\/?[a-z!][^>]*>/iu.test(value);
    if (updates.questionText !== undefined && !safeText(updates.questionText, 2000, false)
      || updates.explanation !== undefined && !safeText(updates.explanation, 5000, true)) return errorResponse(res,
      'Use complete plain-text listening tasks and activity notes within their limits.', 'AUDIO_NARRATION_INPUT', 400);
    updates.correctAnswer = null;
  }

  if (updates.type !== undefined && updates.type !== question.type) {
    const availability = getQuestionTypeAvailability(updates.type);
    if (!availability.available) return errorResponse(res, availability.message, availability.code, availability.status);
  }

  // Track changes for edit history
  const previousData = {
    questionText: question.questionText,
    content: question.content,
    correctAnswer: question.correctAnswer
  };

  if (isOwnedMediaActivityType(question.type)) {
    const quiz = await Quiz.findOne({ _id: question.quiz, createdBy: userId });
    if (!quiz) return notFoundResponse(res, 'Learning object');
    assertMemoryGameContainer(quiz.settings?.targetFormat || quiz.containerMode, question.type);
    if (updates.content !== undefined) updates.content = await validateMemoryGameQuestionContent(updates.content, { type: question.type, owner: userId, quizId: question.quiz });
    if (updates.questionText !== undefined) updates.questionText = normalizeOwnedMediaActivityTask(question.type, updates.questionText);
    if (updates.explanation !== undefined) updates.explanation = normalizeOwnedMediaActivityExplanation(question.type, updates.explanation);
    updates.correctAnswer = null;
  }

  if (isTextActivityQuestionType(question.type) && updates.content !== undefined) {
    updates.content = normalizeTextActivityContent(question.type, updates.content);
    updates.correctAnswer = deriveTextActivityCorrectAnswer(question.type, updates.content);
  }
  if (isPracticePresentationType(question.type) && updates.questionText !== undefined) updates.questionText = normalizePracticePresentationTask(updates.questionText);
  if (isPracticePresentationType(question.type) && updates.explanation !== undefined) updates.explanation = normalizePracticePresentationExplanation(updates.explanation);
  if (isAudioRecorderType(question.type) && updates.questionText !== undefined) updates.questionText = normalizeAudioRecorderTask(updates.questionText);
  if (isAudioRecorderType(question.type) && updates.explanation !== undefined) updates.explanation = normalizeAudioRecorderExplanation(updates.explanation);
  if (isTextDragDropType(question.type) && updates.questionText !== undefined) updates.questionText = normalizeTextDragDropTask(updates.questionText);
  if (isTextDragDropType(question.type) && updates.explanation !== undefined) updates.explanation = normalizeTextDragDropExplanation(updates.explanation);
  if (question.type === IFRAME_TEXT_TYPE && updates.questionText !== undefined) updates.questionText = normalizeIFrameTextTask(updates.questionText);
  if (question.type === IFRAME_TEXT_TYPE && updates.explanation !== undefined) updates.explanation = normalizeIFrameTextExplanation(updates.explanation);

  // Update allowed fields
  const allowedUpdates = ['questionText', 'content', 'correctAnswer', 'explanation', 'difficulty'];
  allowedUpdates.forEach(field => {
    if (updates[field] !== undefined) {
      question[field] = updates[field];
    }
  });

  if (question.type === 'mark-the-words' && updates.content !== undefined) {
    question.content = {
      ...question.content,
      text: normalizeMarkTheWordsText(question.content?.text || question.questionText || '')
    };
  }

  // Add to edit history
  await question.addEdit(userId, 'Manual update', previousData);
  await reopenQuizReview(question.quiz, userId);

  return successResponse(res, { question }, 'Question updated successfully');
}));

/**
 * PUT /api/questions/:id/review
 * Update question review status
 */
router.put('/:id/review', authenticateToken, validateMongoId, asyncHandler(async (req, res) => {
  const questionId = req.params.id;
  const userId = req.user.id;
  const { status } = req.body;

  if (!Object.values(REVIEW_STATUS).includes(status)) {
    return errorResponse(res, 'Invalid review status', 'VALIDATION_ERROR', HTTP_STATUS.BAD_REQUEST);
  }

  const question = await Question.findOne({ _id: questionId, createdBy: userId });
  if (!question) {
    return notFoundResponse(res, 'Question');
  }
  if (!await Quiz.exists({ _id: question.quiz, createdBy: userId, questions: question._id })) return notFoundResponse(res, 'Published question');

  await question.markAsReviewed(status);

  return successResponse(res, { question }, 'Question review status updated');
}));

/**
 * DELETE /api/questions/:id
 * Delete question
 */
router.delete('/:id', authenticateToken, validateMongoId, asyncHandler(async (req, res) => {
  const questionId = req.params.id;
  const userId = req.user.id;

  const question = await Question.findOne({ _id: questionId, createdBy: userId });
  if (!question) {
    return notFoundResponse(res, 'Question');
  }
  if (!await Quiz.exists({ _id: question.quiz, createdBy: userId, questions: question._id })) return notFoundResponse(res, 'Published question');

  // Remove from quiz
  const quiz = await Quiz.findById(question.quiz);
  if (quiz) {
    await quiz.removeQuestion(questionId);
  }

  await Question.findByIdAndDelete(questionId);

  return successResponse(res, null, 'Question deleted successfully');
}));

/**
 * POST /api/questions/:id/regenerate
 * Regenerate specific question using LLM
 */
router.post('/:id/regenerate', authenticateToken, validateMongoId, asyncHandler(async (req, res) => {
  const questionId = req.params.id;
  const userId = req.user.id;
  const { customPrompt } = req.body;

  const question = await Question.findOne({ _id: questionId, createdBy: userId })
    .populate('learningObjective');

  if (!question) {
    return notFoundResponse(res, 'Question');
  }

  try {
    const { default: llmService } = await import('../services/llmService.js');

    const quiz = await Quiz.findOne({ _id: question.quiz, createdBy: userId }).populate('materials');
    if (!quiz || !quiz.questions.some(id => String(id) === String(question._id))) return notFoundResponse(res, 'Published question');
    if (question.content?.materialImage) return errorResponse(res,
      'Generate a new visual question from the Blueprint using the selected material image. The saved question is preserved.', 'MATERIAL_IMAGE_QUESTION_READ_ONLY', 400);
    const availability = getQuestionTypeAvailability(question.type);
    if (!availability.available) return errorResponse(res, availability.message, availability.code, availability.status);
    if (question.type === 'audio') {
      if (typeof req.body.requestId !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/u.test(req.body.requestId)
        || req.body.nativeTemplateVersionId !== undefined) {
        return errorResponse(res, 'Provide the same stable Audio request ID when checking or retrying regeneration.', 'AUDIO_NARRATION_INPUT', 400);
      }
      const [{ generateAudioNarrationQuestion, finalizeReviewedNarration }, { captureAudioNarrationSourceGuard },
        { audioNarrationBody, audioNarrationNoveltyText, normalizeAudioNarrationContent }, { default: questionStreamingService },
        { default: questionMemoryService, buildQuestionMemory }] = await Promise.all([
        import('../services/audioNarrationGenerationService.js'), import('../services/audioNarrationSourceGuard.js'),
        import('../services/audioNarrationContracts.js'), import('../services/questionStreamingService.js'), import('../services/questionMemoryService.js')
      ]);
      const cancellation = new AbortController();
      const cancel = () => { if (!res.writableEnded) cancellation.abort(); };
      req.once('aborted', cancel); res.once('close', cancel);
      const readQuestion = async scope => {
        if (!await Quiz.exists({ _id: scope.quiz, createdBy: scope.owner, questions: scope.question })) return null;
        return Question.findOne({ _id: scope.question, quiz: scope.quiz, createdBy: scope.owner, type: 'audio' }).populate('learningObjective');
      };
      const regenerate = createAudioNarrationRegenerator({
        readQuestion,
        prepareContext: async ({ question: original, customPrompt: instruction, scope, assertActive, signal }) => {
          const ownedQuiz = await Quiz.findOne({ _id: scope.quiz, createdBy: scope.owner }).populate('materials');
          if (!ownedQuiz || !ownedQuiz.questions.some(id => String(id) === scope.question)) {
            throw Object.assign(new Error('This published Audio is unavailable.'), { code: 'AUDIO_NARRATION_REGENERATION_SCOPE', status: 404 });
          }
          const teachingInstructions = [original.generationMetadata?.instructorPrompt, instruction]
            .filter(value => typeof value === 'string' && value.trim()).join('\n\n');
          const usesCustomPromptOnly = Boolean(teachingInstructions)
            && (original.generationMetadata?.useCustomPromptOnly === true || !original.learningObjective);
          const readiness = getGenerationReadiness(ownedQuiz, [{ questionType: 'audio', learningObjective: original.learningObjective,
            customPrompt: teachingInstructions, useCustomPromptOnly: usesCustomPromptOnly }]);
          if (!readiness.ready) throw Object.assign(new Error(readiness.message), { code: readiness.code, status: readiness.status });
          const objectiveIds = [...new Set([original.learningObjective?._id,
            ...(original.generationMetadata?.supportingLearningObjectives || [])].filter(Boolean).map(String))];
          const inventory = await captureAudioNarrationSourceGuard({ owner: scope.owner, quizId: scope.quiz,
            materialIds: usesCustomPromptOnly ? [] : readiness.processedMaterialIds, objectiveIds, assertActive, signal });
          let relevantContent = [];
          if (!usesCustomPromptOnly) {
            const { default: ragService } = await import('../services/ragService.js');
            const retrieval = await ragService.retrieveRelevantContent(original.learningObjective?.text || original.questionText, 'audio',
              { materialIds: readiness.processedMaterialIds, topK: 5, minScore: 0.3 });
            relevantContent = retrieval?.chunks || [];
            if (!relevantContent.length) throw Object.assign(new Error('No supporting Audio material was retrieved.'), { code: 'MATERIAL_RETRIEVAL_FAILED', status: 503 });
          }
          await inventory.guard();
          const sourceReferences = questionStreamingService.buildSourceReferences(relevantContent, Infinity);
          const materialIds = [...new Set(sourceReferences.map(ref => String(ref.materialId || '')))];
          const sources = await captureAudioNarrationSourceGuard({ owner: scope.owner, quizId: scope.quiz, materialIds, objectiveIds, assertActive, signal });
          await inventory.guard();
          const goals = objectiveIds.length ? await LearningObjective.find({ _id: { $in: objectiveIds }, quiz: scope.quiz, createdBy: scope.owner }).lean() : [];
          if (goals.length !== objectiveIds.length) throw Object.assign(new Error('The Audio learning objectives changed.'), { code: 'AUDIO_NARRATION_SOURCE_CHANGED', status: 409 });
          const previous = await Question.find(publishedQuestionFilter(ownedQuiz)).select('questionText type content.narrationText').lean();
          const previousQuestions = previous.map(item => ({ id: String(item._id), type: item.type,
            questionText: item.type === 'audio' ? audioNarrationNoveltyText(item) : item.questionText }));
          const memory = buildQuestionMemory(previousQuestions);
          const plannedTask = original.generationMetadata?.plannedSlice ? {
            sliceLabel: original.generationMetadata.plannedSlice, questionIntent: original.generationMetadata.plannedIntent || '',
            sliceKind: /^Compare\b/iu.test(original.generationMetadata.plannedSlice) ? 'comparison'
              : /^Distinguish\b/iu.test(original.generationMetadata.plannedSlice) ? 'misconception' : 'component'
          } : null;
          const plannedPrompt = questionStreamingService.buildPlannedTaskPrompt(plannedTask);
          await sources.guard();
          return { sourceContractSignature64: sources.sourceContractSignature64, baseQuestionRevision: sources.baseQuestionRevision, materialIds, objectiveIds, sourceReferences,
            comparisonQuestions: previousQuestions,
            teachingInstructions, usesCustomPromptOnly,
            questionConfig: { questionType: 'audio', learningObjective: original.learningObjective?.text || null, relevantContent,
              difficulty: original.difficulty || 'moderate', courseContext: 'Regenerate this source-grounded Audio listening activity.',
              previousQuestions: memory.previousQuestions, plannedTask, requiredLearningGoals: goals.map(goal => ({ id: String(goal._id), text: goal.text })),
              customPrompt: [teachingInstructions, plannedPrompt].filter(Boolean).join('\n\n'), instructorPrompt: teachingInstructions } };
        },
        validateContext: async (context, { scope, assertActive, signal }) => {
          const sources = await captureAudioNarrationSourceGuard({ owner: scope.owner, quizId: scope.quiz,
            materialIds: context.materialIds, objectiveIds: context.objectiveIds, assertActive, signal });
          if (sources.sourceContractSignature64 !== context.sourceContractSignature64
            || sources.baseQuestionRevision !== context.baseQuestionRevision) return false;
          return sources.guard();
        },
        generateQuestion: questionConfig => generateAudioNarrationQuestion({ questionConfig, llmService }),
        validateDraft: async ({ questionData, context, scope }) => {
          const projection = { ...questionData, questionText: [questionData.questionText, audioNarrationBody(questionData.content.narrationText)].join('\n\n') };
          const plannedSliceValidation = llmService.questionMatchesPlannedTask(projection, context.questionConfig.plannedTask);
          if (!plannedSliceValidation.valid) return { plannedSliceValidation, duplicateCheck: { novel: false } };
          const sessionId = 'audio-regeneration:' + randomUUID();
          try {
            const duplicateCheck = await questionMemoryService.reserveIfNovel({ sessionId, questionId: scope.question,
              candidate: audioNarrationNoveltyText(questionData), existingQuestions: context.comparisonQuestions });
            return { plannedSliceValidation, duplicateCheck };
          } finally { questionMemoryService.clearSession(sessionId); }
        },
        finalizeNarration: finalizeReviewedNarration,
        preparePublication: async ({ question: original, questionData, context, validation }) => {
          const candidate = Question.hydrate(original.toObject());
          candidate.questionText = questionData.questionText; candidate.content = questionData.content;
          candidate.correctAnswer = null; candidate.explanation = questionData.explanation;
          candidate.generationMetadata = { ...original.toObject().generationMetadata, ...questionData.generationMetadata,
            sourceReferences: context.sourceReferences, generatedFrom: context.generatedFrom,
            instructorPrompt: context.teachingInstructions || undefined, useCustomPromptOnly: context.usesCustomPromptOnly,
            plannedSliceValidation: validation.plannedSliceValidation, duplicateCheck: validation.duplicateCheck,
            noveltyScore: validation.duplicateCheck.noveltyScore };
          candidate.editHistory.push({ editedBy: userId, changes: 'AI Audio narration regeneration', editedAt: new Date(),
            previousVersion: { questionText: original.questionText, content: original.toObject().content, correctAnswer: original.correctAnswer } });
          await candidate.validate();
          const stored = candidate.toObject();
          return { fields: { questionText: stored.questionText, content: normalizeAudioNarrationContent(stored.content, { strict: false }), correctAnswer: null,
            explanation: stored.explanation, generationMetadata: stored.generationMetadata }, edit: stored.editHistory.at(-1),
          fingerprint: audioNarrationQuestionFingerprint(candidate) };
        },
        publishQuestion: async ({ scope, baseFingerprint, publication, guard, signal }) => {
          const current = await readQuestion(scope);
          if (!current || audioNarrationQuestionFingerprint(current) !== baseFingerprint) {
            throw Object.assign(new Error('The current Audio question changed.'), { code: 'AUDIO_NARRATION_REGENERATION_CONFLICT', status: 409 });
          }
          await guard();
          if (signal.aborted) throw Object.assign(new Error('Audio regeneration cancelled.'), { code: 'AUDIO_NARRATION_ABORTED', status: 499 });
          const before = current.toObject();
          current.$where = { createdBy: before.createdBy, quiz: before.quiz, type: 'audio',
            __v: before.__v === undefined ? { $exists: false } : before.__v,
            updatedAt: before.updatedAt === undefined ? { $exists: false } : before.updatedAt };
          current.set(publication.fields); current.editHistory.push(publication.edit);
          try { await current.save(); }
          catch (error) {
            if (['DocumentNotFoundError', 'VersionError'].includes(error.name)) throw Object.assign(new Error('The Audio question changed before saving.'),
              { code: 'AUDIO_NARRATION_REGENERATION_CONFLICT', status: 409 });
            throw error;
          } finally { current.$where = undefined; }
        },
        onPublished: scope => reopenQuizReview(scope.quiz, scope.owner)
      });
      try {
        const saved = await regenerate({ question, owner: userId, quizId: String(quiz._id), requestId: req.body.requestId, customPrompt, signal: cancellation.signal });
        return successResponse(res, { question: saved }, 'Question regenerated successfully');
      } finally { req.removeListener('aborted', cancel); res.removeListener('close', cancel); }
    }
    if (isOwnedMediaActivityType(question.type)) {
      assertMemoryGameContainer(quiz.settings?.targetFormat || quiz.containerMode, question.type);
      if (typeof req.body.requestId !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(req.body.requestId)) {
        return errorResponse(res, 'A stable regeneration request ID is required for owned media activities.', 'INVALID_GENERATION_REQUEST', 400);
      }
      if (req.body.nativeTemplateVersionId !== undefined) {
        return errorResponse(res, "Regeneration keeps the published activity's fixed template. Choose a different template in the Blueprint for a new activity.", 'INVALID_MEMORY_GAME_CONTENT', 400);
      }
      const { resolveMediaActivityVersion, resolveMediaTemplate } = await import('../services/h5pMediaVersionService.js');
      const { default: questionStreamingService } = await import('../services/questionStreamingService.js');
      const readQuestion = async scope => {
        if (!await Quiz.exists({ _id: scope.quiz, createdBy: scope.owner, questions: scope.question })) return null;
        return Question.findOne({ _id: scope.question, quiz: scope.quiz, createdBy: scope.owner, type: question.type }).populate('learningObjective');
      };
      const regenerate = createMemoryGameRegenerator({
        type: question.type,
        resolveActivity: resolveMediaActivityVersion, resolveTemplate: resolveMediaTemplate, readQuestion,
        prepareContext: async ({ question: original, customPrompt: instruction }) => {
          const teachingInstructions = [original.generationMetadata?.instructorPrompt, instruction]
            .filter(value => typeof value === 'string' && value.trim()).join('\n\n');
          const usesCustomPromptOnly = Boolean(teachingInstructions)
            && (original.generationMetadata?.useCustomPromptOnly === true || !original.learningObjective);
          const readiness = getGenerationReadiness(quiz, [{ learningObjective: original.learningObjective,
            customPrompt: teachingInstructions, useCustomPromptOnly: usesCustomPromptOnly }]);
          if (!readiness.ready) throw Object.assign(new Error(readiness.message), { code: readiness.code, status: readiness.status });
          let relevantContent = [];
          if (!usesCustomPromptOnly) {
            const { default: ragService } = await import('../services/ragService.js');
            const retrieval = await ragService.retrieveRelevantContent(original.learningObjective?.text || original.questionText, original.type,
              { materialIds: readiness.processedMaterialIds, topK: 5, minScore: 0.3 });
            relevantContent = retrieval?.chunks || [];
            if (!relevantContent.length) throw Object.assign(new Error('No supporting material could be retrieved. Check the assigned materials; the existing question has been kept.'),
              { code: 'MATERIAL_RETRIEVAL_FAILED', status: HTTP_STATUS.SERVICE_UNAVAILABLE });
          }
          return { teachingInstructions, usesCustomPromptOnly,
            sourceReferences: questionStreamingService.buildSourceReferences(relevantContent),
            generatedFrom: [...new Set(relevantContent.map(chunk => chunk.metadata?.materialId).filter(Boolean))],
            questionConfig: { learningObjective: original.learningObjective?.text || null, questionType: original.type, relevantContent,
              difficulty: 'moderate', courseContext: instruction ? `Question regeneration with custom instructions: ${instruction}` : 'Question regeneration',
              previousQuestions: [{ questionText: original.questionText }], customPrompt: teachingInstructions || undefined } };
        },
        generateQuestion: config => llmService.generateQuestion(config),
        preparePublication: async ({ question: original, questionData, context }) => {
          const candidate = Question.hydrate(original.toObject());
          candidate.questionText = questionData.questionText;
          candidate.content = formatContentForDatabase(questionData, original.type);
          candidate.correctAnswer = null;
          candidate.explanation = questionData.explanation;
          candidate.generationMetadata = { ...original.toObject().generationMetadata, ...questionData.generationMetadata,
            sourceReferences: context.sourceReferences, generatedFrom: context.generatedFrom,
            instructorPrompt: context.teachingInstructions || undefined, useCustomPromptOnly: context.usesCustomPromptOnly,
            regeneratedAt: new Date(), regenerationMethod: 'llm-regeneration' };
          candidate.editHistory.push({ editedBy: userId, changes: 'AI regeneration with LLM', editedAt: new Date(),
            previousVersion: { questionText: original.questionText, content: original.toObject().content, correctAnswer: original.correctAnswer } });
          await candidate.validate();
          const stored = candidate.toObject();
          return { fields: { questionText: stored.questionText, content: candidate.toJSON().content, correctAnswer: null,
            explanation: stored.explanation, generationMetadata: stored.generationMetadata },
            edit: stored.editHistory.at(-1), fingerprint: memoryGameQuestionFingerprint(candidate) };
        },
        publishQuestion: async ({ scope, baseFingerprint, publication }) => {
          const current = await readQuestion(scope);
          if (!current || memoryGameQuestionFingerprint(current) !== baseFingerprint)
            throw Object.assign(new Error('This question was edited while regeneration was running. Its later edit has been kept.'), { status: 409, code: 'H5P_MEDIA_OPERATION_CONFLICT' });
          const before = current.toObject();
          // Mongoose merges $where into the ordinary save filter. Retain the
          // existing schema validation/publication lease while refusing a save
          // if a concurrent teacher edit changed this exact stored revision.
          current.$where = { createdBy: before.createdBy, quiz: before.quiz, type: question.type,
            __v: before.__v === undefined ? { $exists: false } : before.__v,
            updatedAt: before.updatedAt === undefined ? { $exists: false } : before.updatedAt };
          current.set(publication.fields);
          current.editHistory.push(publication.edit);
          try { await current.save(); }
          catch (error) {
            if (['DocumentNotFoundError', 'VersionError'].includes(error.name)) throw Object.assign(new Error('This question changed before regeneration was saved. Its later edit has been kept.'),
              { status: 409, code: 'H5P_MEDIA_OPERATION_CONFLICT' });
            throw error;
          } finally { current.$where = undefined; }
        },
        onPublished: scope => reopenQuizReview(scope.quiz, scope.owner)
      });
      const saved = await regenerate({ question, owner: userId, quizId: String(quiz._id), requestId: req.body.requestId, customPrompt });
      return successResponse(res, { question: saved }, 'Question regenerated successfully');
    }
    const originalPrompt = question.generationMetadata?.instructorPrompt;
    const teachingInstructions = [originalPrompt, customPrompt]
      .filter(value => typeof value === 'string' && value.trim()).join('\n\n');
    const usesCustomPromptOnly = Boolean(teachingInstructions)
      && (question.generationMetadata?.useCustomPromptOnly === true || !question.learningObjective);
    const readiness = getGenerationReadiness(quiz, [{
      learningObjective: question.learningObjective,
      customPrompt: teachingInstructions,
      useCustomPromptOnly: usesCustomPromptOnly
    }]);
    if (!readiness.ready) return errorResponse(res, readiness.message, readiness.code, readiness.status);

    let relevantContent = [];
    if (!usesCustomPromptOnly) {
      const { default: ragService } = await import('../services/ragService.js');
      const retrieval = await ragService.retrieveRelevantContent(
        question.learningObjective?.text || question.questionText,
        question.type,
        { materialIds: readiness.processedMaterialIds, topK: 5, minScore: 0.3 }
      );
      relevantContent = retrieval?.chunks || [];
      if (!relevantContent.length) {
        return errorResponse(res, 'No supporting material could be retrieved. Check the assigned materials and retry; the existing question has been kept.', 'MATERIAL_RETRIEVAL_FAILED', HTTP_STATUS.SERVICE_UNAVAILABLE);
      }
    }

    const questionConfig = {
      learningObjective: question.learningObjective?.text || null,
      questionType: question.type,
      relevantContent,
      difficulty: 'moderate',
      courseContext: customPrompt ? `Question regeneration with custom instructions: ${customPrompt}` : `Question regeneration`,
      previousQuestions: [{ questionText: question.questionText }],
      customPrompt: teachingInstructions || undefined,
      userId: req.user?.id, quizId: String(quiz._id), questionId: String(question._id)
    };

    const result = await llmService.generateQuestion(questionConfig);
    const newQuestionData = result.questionData;
    if (!result.success || !newQuestionData) throw new Error('Question generation did not return a valid question');
    const { default: questionStreamingService } = await import('../services/questionStreamingService.js');

    // Store previous version
    const previousData = {
      questionText: question.questionText,
      content: question.content,
      correctAnswer: question.correctAnswer
    };

    // Update question - use formatContentForDatabase for proper structure
    question.questionText = newQuestionData.questionText;
    question.content = formatContentForDatabase(newQuestionData, question.type);
    question.correctAnswer = newQuestionData.correctAnswer;
    question.explanation = newQuestionData.explanation;

    // Update generation metadata
    question.generationMetadata = {
      ...question.generationMetadata,
      ...newQuestionData.generationMetadata,
      sourceReferences: questionStreamingService.buildSourceReferences(relevantContent),
      generatedFrom: [...new Set(relevantContent.map(chunk => chunk.metadata?.materialId).filter(Boolean))],
      instructorPrompt: teachingInstructions || undefined,
      useCustomPromptOnly: usesCustomPromptOnly,
      regeneratedAt: new Date(),
      regenerationMethod: 'llm-regeneration'
    };

    // Add to edit history
    await question.addEdit(userId, 'AI regeneration with LLM', previousData);
    await reopenQuizReview(question.quiz, userId);

    return successResponse(res, { question }, 'Question regenerated successfully');

  } catch (error) {
    if (question.type === 'audio') {
      const code = /^(?:AUDIO_NARRATION_[A-Z_]+|AUDIO_SYNTHESIS_[A-Z_]+|QUESTION_[A-Z_]+|MATERIAL_RETRIEVAL_FAILED)$/u.test(error?.code || '')
        ? error.code : 'AUDIO_NARRATION_REGENERATION_FAILED';
      return errorResponse(res, 'Audio regeneration could not be confirmed. Keep the saved question and check the same request before starting another operation.',
        code, Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 503);
    }
    if (isOwnedMediaActivityType(question.type) && respondToMemoryBoundaryError(error, res)) return;
    if (isOwnedMediaActivityType(question.type) && Number.isInteger(error.status)) return errorResponse(res, error.message, error.code || 'REGENERATION_ERROR', error.status);
    console.error('Question regeneration error:', error);
    return errorResponse(res, 'Failed to regenerate question', 'REGENERATION_ERROR', HTTP_STATUS.SERVICE_UNAVAILABLE);
  }
}));

/**
 * GET /api/questions/test-pipeline/:quizId
 * Test RAG + LLM pipeline for quiz
 */
router.get('/test-pipeline/:quizId', authenticateToken, validateQuizId, asyncHandler(async (req, res) => {
  const quizId = req.params.quizId;
  const userId = req.user.id;

  const quiz = await Quiz.findOne({ _id: quizId, createdBy: userId });
  if (!quiz) {
    return notFoundResponse(res, 'Quiz');
  }

  try {
    const testResult = await intelligentQuestionGenerationService.testPipeline(quizId);

    if (testResult.success) {
      return successResponse(res, testResult, 'Pipeline test completed successfully');
    } else {
      return errorResponse(res, `Pipeline test failed: ${testResult.error}`, 'PIPELINE_TEST_FAILED', HTTP_STATUS.SERVICE_UNAVAILABLE);
    }

  } catch (error) {
    console.error('Pipeline test error:', error);
    return errorResponse(res, `Pipeline test failed: ${error.message}`, 'PIPELINE_TEST_ERROR', HTTP_STATUS.SERVICE_UNAVAILABLE);
  }
}));

/**
 * DELETE /api/questions/quiz/:quizId
 * Delete all questions for a quiz
 */
router.delete('/quiz/:quizId', authenticateToken, validateQuizId, asyncHandler(async (req, res) => {
  const quizId = req.params.quizId;
  const userId = req.user.id;

  const quiz = await Quiz.findOne({ _id: quizId, createdBy: userId });
  if (!quiz) {
    return notFoundResponse(res, 'Quiz');
  }

  try {
    const questionCount = quiz.questions.length;

    if (questionCount === 0) {
      return successResponse(res, { deletedCount: 0 }, 'No questions to delete');
    }

    await withQuestionMutation(Quiz, quizId, userId, async ({ quiz: current, writeQuiz }) => {
      await writeQuiz({ $set: { questions: [], 'progress.questionsGenerated': false } });
      await Question.deleteMany({ quiz: quizId, createdBy: userId, _id: { $in: current.questions } });
    });

    // Update folder stats after deleting questions
    const folder = await Folder.findOne({ quizzes: quizId });
    if (folder) {
      await folder.updateStats();
    }

    return successResponse(res, {
      deletedCount: questionCount,
      quizId: quizId
    }, `Successfully deleted ${questionCount} questions`);

  } catch (error) {
    if (error.status === 409) return errorResponse(res, error.message, error.code, 409);
    console.error('Question deletion error:', error);
    return errorResponse(res, `Failed to delete questions: ${error.message}`, 'DELETION_ERROR', HTTP_STATUS.SERVICE_UNAVAILABLE);
  }
}));

/**
 * GET /api/questions/generation-stats/:quizId
 * Get generation statistics for quiz
 */
router.get('/generation-stats/:quizId', authenticateToken, validateQuizId, asyncHandler(async (req, res) => {
  const quizId = req.params.quizId;
  const userId = req.user.id;

  const quiz = await Quiz.findOne({ _id: quizId, createdBy: userId });
  if (!quiz) {
    return notFoundResponse(res, 'Quiz');
  }

  try {
    const stats = await intelligentQuestionGenerationService.getGenerationStats(quizId);
    return successResponse(res, stats, 'Generation statistics retrieved successfully');

  } catch (error) {
    console.error('Generation stats error:', error);
    return errorResponse(res, `Failed to get generation stats: ${error.message}`, 'STATS_ERROR', HTTP_STATUS.SERVICE_UNAVAILABLE);
  }
}));

// Raw POST/PUT validation can throw before a Question is constructed or
// mutated. Preserve only expected private-media 4xx errors here; unrelated
// failures retain the application's existing error handling.
router.use((error, _req, res, next) => {
  if (error?.code === 'INVALID_IFRAME_TEXT_CONTENT' && error.status === 400) {
    return errorResponse(res, error.message, error.code, HTTP_STATUS.BAD_REQUEST);
  }
  if (!respondToMemoryBoundaryError(error, res)) next(error);
});

export default router;
