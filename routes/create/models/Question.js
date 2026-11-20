import mongoose from 'mongoose';
import { questionReviewSummarySchema } from './questionReviewSummarySchema.js';
import { QUESTION_TYPES, DIFFICULTY_LEVELS, REVIEW_STATUS } from '../config/constants.js';
import { QUESTION_TEXT_LIMITS } from '../utils/questionTextLimits.js';
import { beginQuestionMutation } from '../services/questionPublication.js';
import { isTextActivityQuestionType, normalizeTextActivityContent, deriveTextActivityCorrectAnswer } from '../services/textActivityQuestionStrategy.js';
import { isPracticePresentationType, normalizePracticePresentationTask, normalizePracticePresentationExplanation } from '../services/practicePresentationContracts.js';
import { isAudioRecorderType, normalizeAudioRecorderTask, normalizeAudioRecorderExplanation } from '../services/audioRecorderContracts.js';
import { isTextDragDropType, normalizeTextDragDropTask, normalizeTextDragDropExplanation } from '../services/textDragDropContracts.js';
import { isOwnedMediaActivityType, normalizeOwnedMediaActivityContent, normalizeOwnedMediaActivityTask,
  normalizeOwnedMediaActivityExplanation } from '../services/ownedMediaActivityContracts.js';
import { validateOwnedMediaQuestionContent } from '../services/memoryGameGuards.js';
import { isSpeechActivityType, normalizeSpeechTask } from '../services/speechActivityContracts.js';
import { audioNarrationQuestionGuards } from '../services/audioNarrationQuestionGuards.js';
import { normalizeAudioNarrationContent } from '../services/audioNarrationContracts.js';
import { IFRAME_TEXT_TYPE, normalizeIFrameTextTask, normalizeIFrameTextExplanation } from '../services/iframeTextContracts.js';

const questionSchema = new mongoose.Schema({
  // Relationships
  quiz: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Quiz',
    required: true,
    index: true
  },
  generationJob: { type: mongoose.Schema.Types.ObjectId, index: true, immutable: true },
  
  learningObjective: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LearningObjective',
    required: false
  },
  
  // Reference to the generation plan that created this question
  generationPlan: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'GenerationPlan',
    index: true
  },
  
  // Question Properties
  type: {
    type: String,
    enum: Object.values(QUESTION_TYPES),
    required: true,
    index: true
  },
  
  difficulty: {
    type: String,
    enum: Object.values(DIFFICULTY_LEVELS),
    required: true,
    index: true
  },
  
  // Question Content
  questionText: {
    type: String,
    required: true,
    trim: true,
    maxlength: QUESTION_TEXT_LIMITS.questionText
  },
  
  // Flexible content structure for different question types
  content: {
    // A reviewed image question refers to a private immutable pixel snapshot.
    // Public JSON never includes uploaded source paths or encoded image bytes.
    materialImage: { type: mongoose.Schema.Types.Mixed, default: undefined },
    nativeActivityVersionId: { type: String, default: undefined },
    // A generated Audio resource binds its canonical transcript to private
    // immutable audio. These optional fields do not register the activity type.
    narrationText: { type: String, default: undefined },
    audioSynthesisReceiptId: { type: String, default: undefined },
    // For Multiple Choice & True/False
    options: [{
      text: { type: String, required: true },
      isCorrect: { type: Boolean, default: false },
      order: { type: Number },
      tip: { type: String, default: '' },
      chosenFeedback: { type: String, default: '' },
      notChosenFeedback: { type: String, default: '' }
    }],
    selectionMode: {
      type: String,
      enum: ['single', 'multiple'],
      default: 'single'
    },
    
    // For Flashcard
    front: { type: String }, // Question side
    back: { type: String },  // Answer side

    // Native H5P Flashcards uses typed answers rather than Dialogcards flips.
    cards: [{
      _id: false,
      question: { type: String },
      answer: { type: String },
      tip: { type: String }
    }],

    // Find The Words vocabulary; advanced blanks shares the cloze fields below.
    wordList: [{ type: String }],
    sections: [{ type: mongoose.Schema.Types.Mixed }],
    readingText: String,
    cuePrompt: String,
    notesPrompt: String,
    summaryPrompt: String,
    properties: [String],
    panels: [{ type: mongoose.Schema.Types.Mixed }],
    personalities: [{ type: mongoose.Schema.Types.Mixed }],
    personalityQuestions: [{ type: mongoose.Schema.Types.Mixed }],
    doors: [{ type: mongoose.Schema.Types.Mixed }],
    stages: [{ type: mongoose.Schema.Types.Mixed }],
    slides: [{ type: mongoose.Schema.Types.Mixed }],
    encodedText: String,
    acceptedAnswers: [String],
    inputLanguage: String,
    speechQuestions: [{ type: mongoose.Schema.Types.Mixed }],
    intro: String,
    statementGroups: [{ type: mongoose.Schema.Types.Mixed }],
    questionnaireItems: [{ type: mongoose.Schema.Types.Mixed }],
    introduction: String,
    events: [{ type: mongoose.Schema.Types.Mixed }],
    chartType: String,
    description: String,
    data: [{ type: mongoose.Schema.Types.Mixed }],
    recordingPrompt: String,
    // Undefined avoids introducing a new empty field on all existing types.
    dropPairs: { type: [mongoose.Schema.Types.Mixed], default: undefined },

    // For Guess the Answer
    solutionLabel: { type: String },
    solutionText: { type: String },
    
    // For Matching
    leftItems: [{ type: String }],  // [A, B, C, D]
    rightItems: [{ type: String }], // [E, F, G, H]
    matchingPairs: [[{ type: String }]], // [[A,F], [B,E], [C,H], [D,G]]
    
    // For Ordering
    items: [{ type: String }], // [A, B, C, D, E, F]
    correctOrder: [{ type: String }], // [E, B, D, C, A, F]
    
    // For Cloze (fill in the blanks)
    textWithBlanks: { type: String }, // "Text $ more text $ end"
    blankOptions: [[{ type: String }]], // [[A,B,C,D], [A,E,F]] for each blank
    correctAnswers: [{ type: String }], // [A, E] for each blank
    
    // For Summary questions
    title: { type: String }, // Study guide title
    additionalNotes: { type: String }, // Additional notes for the study guide
    keyPoints: [{
      title: { type: String, required: true },
      explanation: { type: String, required: true }
    }],

    // For Mark the Words
    text: { type: String }, // Text with *correct* words marked

    // For Single Choice Set
    questions: [{
      question: { type: String },
      answers: [{ type: String }],
      subContentId: { type: String }
    }],

    // For Essay
    taskDescription: { type: String },
    keywords: [{
      keyword: { type: String },
      alternatives: [{ type: String }],
      points: { type: Number, default: 1 }
    }],
    sampleAnswer: { type: String },

    // For Free Text / Open Ended
    question: { type: String },
    placeholder: { type: String },
    placeholderText: { type: String },

    // For Simple Multi Choice
    alternatives: [{
      text: { type: String },
      correct: { type: Boolean, default: false }
    }],

    // For Sort Paragraphs
    paragraphs: [{ type: String }],

    // For Crossword
    words: [{
      answer: { type: String },
      clue: { type: String },
      fixWord: { type: Boolean, default: false }
    }],

    // For Dictation
    sentences: [{
      text: { type: String },
      sample: { type: String }
    }],

    // For Arithmetic Quiz
    quizType: { type: String },
    arithmeticType: { type: String },
    equationType: { type: String },
    useFractions: { type: Boolean },
    maxQuestions: { type: Number },
    maxNumber: { type: Number },
    numQuestions: { type: Number },

    // For Branching Scenario
    introText: { type: String },
    nodes: [{ type: mongoose.Schema.Types.Mixed }],

    // For Documentation Tool
    title: { type: String },
    pages: [{ type: mongoose.Schema.Types.Mixed }]
  },
  
  // Simple correct answer for basic question types
  correctAnswer: {
    type: mongoose.Schema.Types.Mixed // Can be string, array, or object
  },
  
  // Additional Content
  explanation: {
    type: String,
    trim: true,
    maxlength: QUESTION_TEXT_LIMITS.explanation
  },
  
  // Question Order (for sequencing questions in quiz)
  order: { 
    type: Number, 
    default: 0 
  },
  
  // AI Generation Metadata
  generationMetadata: {
    generatedFrom: [{ 
      type: mongoose.Schema.Types.ObjectId, 
      ref: 'Material' 
    }], // Which materials were used to generate this question
    llmModel: { type: String }, // e.g., "llama3.1:8b"
    generationPrompt: { type: String }, // The prompt used
    instructorPrompt: { type: String }, // Original custom-only instructions, without system/course additions
    supportingLearningObjectives: [{ type: mongoose.Schema.Types.ObjectId, ref: 'LearningObjective' }],
    useCustomPromptOnly: { type: Boolean },
    nativeTemplateVersionId: { type: String, default: undefined },
    audioNarrationGenerationReceiptId: { type: String, default: undefined },
    materialImageGenerationReceiptId: { type: String, default: undefined },
    sourceContractSignature64: { type: String, default: undefined },
    usage: {
      type: new mongoose.Schema(Object.fromEntries(['promptTokens', 'completionTokens', 'totalTokens', 'cachedTokens', 'cacheWriteTokens', 'reasoningTokens']
        .map(field => [field, { type: Number, min: 0, max: Number.MAX_SAFE_INTEGER,
          validate: { validator: value => value == null || Number.isSafeInteger(value), message: 'Token usage must be a nonnegative integer.' } }])), { _id: false }),
      default: undefined
    },
    qualityReview: { type: String, enum: ['ai-feedback-reviewed', 'ai-semantic-reviewed', 'ai-review-skipped', 'ai-review-flagged'] },
    reviewSummary: { type: questionReviewSummarySchema, default: undefined },
    // Advisory AI doubts kept with a saved draft for instructor review.
    reviewFlags: { type: new mongoose.Schema({ reason: { type: String, maxlength: 60 },
      issues: { type: [{ type: String, maxlength: 600 }], validate: { validator: values => values.length <= 8, message: 'At most eight review notes can be saved.' } } }, { _id: false }), default: undefined },
    sourceReferences: [{
      materialId: { type: mongoose.Schema.Types.ObjectId, ref: 'Material' },
      materialName: { type: String },
      sourceFile: { type: String },
      chunkIndex: { type: Number },
      pageNumber: { type: Number },
      pageStart: { type: Number },
      pageEnd: { type: Number },
      excerpt: { type: String },
      relevanceScore: { type: Number },
      section: { type: String },
      sectionId: { type: String },
      materialImageId: { type: String },
      materialImageSha256: { type: String }
    }],
    subObjective: { type: String },
    focusArea: { type: String },
    complexity: { type: String },
    pedagogicalIntent: { type: String },
    bloomLevel: { type: String },
    planRationale: { type: String },
    plannedSlice: { type: String },
    plannedIntent: { type: String },
    plannedSliceValidation: { type: mongoose.Schema.Types.Mixed },
    noveltyScore: { type: Number, min: 0, max: 1 },
    duplicateCheck: { type: mongoose.Schema.Types.Mixed },
    generationMethod: { type: String },
    streamingGenerated: { type: Boolean },
    generatedAt: { type: String },
    confidence: { 
      type: Number, 
      min: 0, 
      max: 1 
    }, // AI confidence score
    processingTime: { type: Number } // milliseconds to generate
  },
  
  // Review Status (from frontend Tab 4)
  reviewStatus: { 
    type: String, 
    enum: Object.values(REVIEW_STATUS), 
    default: REVIEW_STATUS.PENDING
  },
  
  // Edit History (track manual edits)
  editHistory: [{
    editedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    editedAt: { type: Date, default: Date.now },
    changes: { type: String }, // Description of what was changed
    previousVersion: {
      questionText: { type: String },
      content: { type: mongoose.Schema.Types.Mixed },
      correctAnswer: { type: mongoose.Schema.Types.Mixed }
    }
  }],
  
  // Access Control
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  }
}, {
  timestamps: true, // Adds createdAt and updatedAt
  collection: 'questions'
});

// Database Indexes for Performance
questionSchema.index({ quiz: 1, order: 1 });
questionSchema.index({ learningObjective: 1 });
questionSchema.index({ type: 1, difficulty: 1 });
questionSchema.index({ reviewStatus: 1 });

// Validate all save paths and derive the key after manual content edits, before
// persistence can retain a stale independent correctAnswer value.
questionSchema.pre('validate', function() {
  if (!isTextActivityQuestionType(this.type)) return;
  try {
    if (this.type === IFRAME_TEXT_TYPE) {
      this.questionText = normalizeIFrameTextTask(this.questionText);
      this.explanation = normalizeIFrameTextExplanation(this.explanation);
    }
    if (isSpeechActivityType(this.type)) this.questionText = normalizeSpeechTask(this.questionText);
    if (isPracticePresentationType(this.type)) {
      this.questionText = normalizePracticePresentationTask(this.questionText);
      this.explanation = normalizePracticePresentationExplanation(this.explanation);
    }
    if (isAudioRecorderType(this.type)) {
      this.questionText = normalizeAudioRecorderTask(this.questionText);
      this.explanation = normalizeAudioRecorderExplanation(this.explanation);
    }
    if (isTextDragDropType(this.type)) {
      this.questionText = normalizeTextDragDropTask(this.questionText);
      this.explanation = normalizeTextDragDropExplanation(this.explanation);
    }
    const content = normalizeTextActivityContent(this.type, this.toObject().content, { strict: isPracticePresentationType(this.type) && this.isNew });
    this.content = content;
    this.correctAnswer = deriveTextActivityCorrectAnswer(this.type, content);
  } catch (error) {
    this.invalidate('content', error.message);
  }
});

questionSchema.pre('validate', async function() {
  if (!isOwnedMediaActivityType(this.type)) return;
  try {
    this.questionText = normalizeOwnedMediaActivityTask(this.type, this.questionText);
    this.explanation = normalizeOwnedMediaActivityExplanation(this.type, this.explanation);
    this.content = await validateOwnedMediaQuestionContent(this.toObject().content, {
      type: this.type, owner: this.createdBy, quizId: this.quiz, strict: false
    });
    this.correctAnswer = null;
  } catch (error) { this.invalidate('content', error.message); }
});

questionSchema.pre('validate', async function() {
  if (this.type !== 'audio') return;
  try {
    this.content = await audioNarrationQuestionGuards.validate({ content: this.toObject().content,
      questionText: this.questionText, explanation: this.explanation ?? '', owner: this.createdBy, quizId: this.quiz });
    this.correctAnswer = null;
  } catch (error) { this.invalidate('content', error.message); }
});

questionSchema.post('init', function(document) {
  document.$locals.materialImageWasPresent = Boolean(document.content?.materialImage);
});

questionSchema.pre('validate', async function() {
  const content = this.toObject().content;
  if ((this.$locals.materialImageWasPresent || this.generationMetadata?.materialImageGenerationReceiptId) && !content?.materialImage) {
    this.invalidate('content.materialImage', 'Generate and review a new image question instead of removing its reviewed image.');
    return;
  }
  if (!content?.materialImage) return;
  try {
    const { readMaterialImageQuestionSnapshot } = await import('../services/materialImageQuestionGenerationService.js');
    await readMaterialImageQuestionSnapshot({ owner: String(this.createdBy || ''), scopeKind: 'quiz', scopeId: String(this.quiz || ''),
      content, question: this.toObject() });
  } catch (error) { this.invalidate('content.materialImage', error.message); }
});

// Virtual Properties
questionSchema.virtual('isMultipleChoice').get(function() {
  return this.type === QUESTION_TYPES.MULTIPLE_CHOICE;
});

questionSchema.virtual('isTrueFalse').get(function() {
  return this.type === QUESTION_TYPES.TRUE_FALSE;
});

questionSchema.virtual('optionCount').get(function() {
  return this.content?.options ? this.content.options.length : 0;
});

questionSchema.virtual('isApproved').get(function() {
  return this.reviewStatus === REVIEW_STATUS.APPROVED;
});

questionSchema.virtual('needsReview').get(function() {
  return this.reviewStatus === REVIEW_STATUS.NEEDS_REVIEW;
});

questionSchema.virtual('hasEdits').get(function() {
  return this.editHistory && this.editHistory.length > 0;
});

// Instance Methods
questionSchema.methods.markAsReviewed = function(status = REVIEW_STATUS.APPROVED) {
  this.reviewStatus = status;
  return this.save();
};

questionSchema.methods.addEdit = function(userId, changes, previousData) {
  this.editHistory.push({
    editedBy: userId,
    changes,
    previousVersion: previousData,
    editedAt: new Date()
  });
  return this.save();
};

questionSchema.methods.updateContent = function(updates, userId) {
  // Store previous version
  const previousData = {
    questionText: this.questionText,
    content: this.content,
    correctAnswer: this.correctAnswer
  };
  
  // Apply updates
  Object.assign(this, updates);
  
  // Track the edit
  return this.addEdit(userId, 'Manual content update', previousData);
};

questionSchema.methods.reorder = function(newOrder) {
  this.order = newOrder;
  return this.save();
};

questionSchema.methods.approve = function() {
  this.reviewStatus = REVIEW_STATUS.APPROVED;
  return this.save();
};

questionSchema.methods.reject = function() {
  this.reviewStatus = REVIEW_STATUS.REJECTED;
  return this.save();
};

questionSchema.methods.markForReview = function() {
  this.reviewStatus = REVIEW_STATUS.NEEDS_REVIEW;
  return this.save();
};

// Static methods
questionSchema.statics.getByQuizOrdered = function(quizId) {
  return this.find({ quiz: quizId }).sort({ order: 1 });
};

questionSchema.statics.getByLearningObjective = function(learningObjectiveId) {
  return this.find({ learningObjective: learningObjectiveId }).sort({ order: 1 });
};

questionSchema.statics.reorderQuestions = async function(quizId, orderedIds, leaseUntil) {
  const promises = orderedIds.map(async (id, index) => {
    const question = await this.findOneAndUpdate({ _id: id, quiz: quizId,
      $expr: { $lte: ['$$NOW', leaseUntil] } }, { order: index });
    if (!question) throw Object.assign(new Error('The question reorder lease expired. Refresh before reordering again.'), { status: 409, code: 'QUESTION_EDIT_EXPIRED' });
    return question;
  });
  return Promise.all(promises);
};

questionSchema.statics.getByReviewStatus = function(quizId, status) {
  return this.find({ quiz: quizId, reviewStatus: status });
};

// Existing question edits invalidate generation snapshots before the write and
// hold a short lease until the cross-document edit has finished. New generated
// candidates are unpublished until the job atomically swaps Quiz.questions.
questionSchema.pre('save', async function() {
  if (this.isNew || !this.isModified()) return;
  const Quiz = mongoose.model('Quiz');
  if (!await Quiz.exists({ _id: this.quiz, createdBy: this.createdBy, questions: this._id })) {
    throw Object.assign(new Error('This question is no longer in the published learning object. Refresh before editing.'), { status: 409, code: 'QUESTION_LIST_CHANGED' });
  }
  this.$locals.questionMutation = await beginQuestionMutation(Quiz, this.quiz, this.createdBy);
  if (!this.$locals.questionMutation.quiz.questions.some(id => String(id) === String(this._id))) {
    throw Object.assign(new Error('The published question list changed before this edit.'), { status: 409, code: 'QUESTION_LIST_CHANGED' });
  }
  await this.$locals.questionMutation.assertActive();
});
questionSchema.post('save', async function(doc) {
  const mutation = doc.$locals.questionMutation;
  delete doc.$locals.questionMutation;
  if (mutation) {
    try {
      await mutation.assertActive();
      if (!await mongoose.model('Quiz').exists({ _id: doc.quiz, createdBy: doc.createdBy, questions: doc._id })) {
        throw Object.assign(new Error('The published question list changed before this edit could be confirmed.'), { status: 409, code: 'QUESTION_LIST_CHANGED' });
      }
    } finally { await mutation.finish(); }
  }
});
questionSchema.post('save', function(error, doc, next) {
  const mutation = doc?.$locals?.questionMutation;
  if (doc?.$locals) delete doc.$locals.questionMutation;
  if (!mutation) return next(error);
  mutation.finish().then(() => next(error), () => next(error));
});

// Ensure virtual fields are serialized
questionSchema.set('toJSON', {
  virtuals: true,
  transform: function(doc, ret) {
    delete ret.__v;
    if (ret.type === 'audio') {
      try { ret.content = normalizeAudioNarrationContent(ret.content, { strict: false }); ret.correctAnswer = null; } catch { /* Keep invalid historical data visible for repair. */ }
    }
    if (isOwnedMediaActivityType(ret.type)) {
      try { ret.content = normalizeOwnedMediaActivityContent(ret.type, ret.content, { strict: false }); ret.correctAnswer = null; } catch { /* Preserve invalid historical data for repair. */ }
    }
    if (isTextActivityQuestionType(ret.type)) {
      try {
        ret.content = normalizeTextActivityContent(ret.type, ret.content, { strict: false });
        ret.correctAnswer = deriveTextActivityCorrectAnswer(ret.type, ret.content);
      } catch {
        // Keep invalid historical data visible so instructors can repair it.
      }
    }
    return ret;
  }
});

export default mongoose.model('Question', questionSchema);
