import mongoose from 'mongoose';
import questionTaskSchema from './studioQuestionTaskSchema.js';
import { validateQuestionTasks } from '../services/studioQuestionTaskPlan.js';
import { PEDAGOGICAL_APPROACHES, DIFFICULTY_LEVELS, QUIZ_STATUS, QUESTION_TYPES } from '../config/constants.js';
import { isOwnedMediaActivityType } from '../services/ownedMediaActivityContracts.js';
import { validateMemoryGamePlanBindings } from '../services/memoryGameGuards.js';
import { withQuestionMutation } from '../services/questionPublication.js';

const quizSchema = new mongoose.Schema({
  // Basic Quiz Information
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200
  }, // e.g., "Quiz 1", "Midterm Quiz"
  
  // Relationships
  folder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Folder',
    required: true,
    index: true
  },
  
  materials: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Material'
  }], // Assigned materials for this quiz
  
  learningObjectives: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LearningObjective'
  }],
  
  questions: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Question'
  }],
  questionRevision: { type: Number, default: 0 },
  authoringCommitId: String,
  objectiveEditReceipt: mongoose.Schema.Types.Mixed,
  questionMutation: { token: String, leaseUntil: Date },
  questionGenerationLease: { jobId: mongoose.Schema.Types.ObjectId, token: String, leaseUntil: Date },
  lastQuestionGenerationJob: mongoose.Schema.Types.ObjectId,
  
  // Generation Plans (can have multiple plans - drafts, approved, etc.)
  generationPlans: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'GenerationPlan'
  }],
  
  // Current active plan being used for generation
  activePlan: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'GenerationPlan'
  },
  
  // Quiz Generation Settings (from frontend)
  settings: {
    pedagogicalApproach: {
      type: String,
      enum: Object.values(PEDAGOGICAL_APPROACHES),
      default: PEDAGOGICAL_APPROACHES.SUPPORT
    },

    questionsPerObjective: {
      type: Number,
      default: 3,
      min: 1,
      max: 10
    },

    questionTypes: [{
      nativeTemplateVersionId: { type: String, default: undefined },
      materialImage: { type: mongoose.Schema.Types.Mixed, default: undefined },
      type: {
        type: String,
        enum: Object.values(QUESTION_TYPES),
        required: true
      },
      count: {
        type: Number,
        required: true,
        min: 0
      },
      scope: {
        type: String,
        enum: ['per-lo', 'whole-quiz'],
        default: 'per-lo'
      },
      percentage: {
        type: Number,
        default: 0
      }
    }],

    // Custom formula totals
    totalPerLO: {
      type: Number,
      default: 0
    },
    totalWholeQuiz: {
      type: Number,
      default: 0
    },

    difficulty: {
      type: String,
      enum: Object.values(DIFFICULTY_LEVELS),
      default: DIFFICULTY_LEVELS.MODERATE
    },

    // New plan-based system
    planMode: {
      type: String,
      enum: ['manual', 'ai-auto'],
      default: 'manual'
    },

    deliveryTarget: {
      type: String,
      enum: ['h5p-package', 'canvas-lti'],
      default: 'h5p-package'
    },

    targetFormat: {
      type: String,
      enum: ['column', 'interactive-book', 'question-set', 'standalone', 'mixed-activity'],
      default: 'column'
    },

    planCleared: { type: Boolean },
    planItems: [{
      nativeTemplateVersionId: { type: String, default: undefined },
      materialImage: { type: mongoose.Schema.Types.Mixed, default: undefined },
      type: {
        type: String,
        enum: Object.values(QUESTION_TYPES),
        required: true
      },
      learningObjective: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'LearningObjective',
        default: null,
        required() {
          return !this.customPrompt?.trim();
        }
      },
      count: {
        type: Number,
        required: true,
        min: 1
      },
      questionTasks: { type: [questionTaskSchema], default: undefined, validate: {
        validator(value) {
          if (value === undefined) return true;
          try { validateQuestionTasks({ count: this.count, questionTasks: value.map(task => task.toObject?.() || task) }, { promptBased: this.useCustomPromptOnly === true }); return true; }
          catch { return false; }
        }, message: 'Each question requires a distinct task matching the planned count.'
      } },
      pedagogicalIntent: {
        type: String,
        enum: ['support', 'assess', 'gamify']
      },
      bloomLevel: {
        type: String,
        enum: ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create']
      },
      difficulty: {
        type: String,
        enum: ['easy', 'moderate', 'hard']
      },
      focusArea: {
        type: String,
        maxlength: 300
      },
      rationale: {
        type: String,
        maxlength: 1000
      },
      selectionMode: {
        type: String,
        enum: ['single', 'multiple']
      },
      customPrompt: {
        type: String,
        trim: true,
        maxlength: 4000
      },
      useCustomPromptOnly: {
        type: Boolean,
        default: false
      },
      branchingLayers: {
        type: Number,
        min: 2,
        max: 4
      },
      branchingChoices: {
        type: Number,
        min: 2,
        max: 3
      },
      supportingLearningObjectives: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'LearningObjective'
      }]
    }],

    aiConfig: {
      selectedQuestionTypes: {
        type: [{ type: String, enum: Object.values(QUESTION_TYPES) }],
        default: undefined,
        validate: types => types === undefined || (types.length <= 8 && new Set(types).size === types.length)
      },
      autoRecommendTotalQuestions: {
        type: Boolean,
        default: true
      },
      autoRecommendTotalQuestionsUserSet: {
        type: Boolean,
        default: false
      },
      totalQuestions: {
        type: Number,
        default: 30,
        min: 1, // Allow at least 1 question (will be validated based on # of LOs in controller)
        max: 100
      },
      approach: {
        type: String,
        enum: [...Object.values(PEDAGOGICAL_APPROACHES).filter(a => a !== 'custom'), null]
      },
      additionalInstructions: {
        type: String,
        maxlength: 1000
      }
    }
  },
  
  // Generation History (track AI generation attempts)
  generationHistory: [{
    timestamp: { type: Date, default: Date.now },
    approach: { type: String },
    questionsGenerated: { type: Number },
    processingTime: { type: Number }, // milliseconds
    llmModel: { type: String }, // e.g., "llama3.1:8b"
    success: { type: Boolean, default: true },
    errorMessage: { type: String }
  }],
  
  // Quiz Status and Progress (updated for planning workflow)
  status: {
    type: String,
    enum: Object.values(QUIZ_STATUS),
    default: QUIZ_STATUS.DRAFT,
    index: true
  },
  
  progress: {
    materialsAssigned: { type: Boolean, default: false },
    objectivesSet: { type: Boolean, default: false },
    planGenerated: { type: Boolean, default: false },
    planApproved: { type: Boolean, default: false },
    questionsGenerated: { type: Boolean, default: false },
    reviewCompleted: { type: Boolean, default: false }
  },
  
  // Container / output format
  containerMode: {
    type: String,
    enum: ['column', 'question-set', 'interactive-book'],
    default: 'column'
  },

  chapters: [{
    title: { type: String, default: '' },
    questionIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Question' }],
    containerType: { type: String, enum: ['column', 'question-set'], default: 'column' },
    passPercentage: { type: Number, default: 50, min: 0, max: 100 },
    disableBackwardsNavigation: { type: Boolean, default: false },
    randomizeQuestions: { type: Boolean, default: false }
  }],

  // H5P Export Information
  exports: [{
    format: { type: String, default: 'h5p' },
    exportedAt: { type: Date, default: Date.now },
    filePath: { type: String },
    downloadCount: { type: Number, default: 0 },
    lumiContentId: { type: String },
    canvasExport: {
      courseId: { type: String },
      moduleId: { type: String },
      pageId: { type: String },
      moduleItemId: { type: String },
      resourceLinkId: { type: String },
      playerMode: { type: String, enum: ['native-h5p', 'mixed-activity'] },
      mixedActivitySnapshot: { type: mongoose.Schema.Types.Mixed },
      exportedAt: { type: Date }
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
  optimisticConcurrency: true,
  collection: 'quizzes'
});

// Database Indexes for Performance
quizSchema.index({ folder: 1, status: 1 });
quizSchema.index({ createdBy: 1, createdAt: -1 });
quizSchema.index({ 'settings.pedagogicalApproach': 1 });

// Virtual Properties (computed fields)
quizSchema.virtual('questionCount').get(function() {
  return this.questions ? this.questions.length : 0;
});

quizSchema.virtual('objectiveCount').get(function() {
  return this.learningObjectives ? this.learningObjectives.length : 0;
});

quizSchema.virtual('materialCount').get(function() {
  return this.materials ? this.materials.length : 0;
});

quizSchema.virtual('planCount').get(function() {
  return this.generationPlans ? this.generationPlans.length : 0;
});

quizSchema.virtual('isCompleted').get(function() {
  return this.status === QUIZ_STATUS.COMPLETED;
});

quizSchema.virtual('isDraft').get(function() {
  return this.status === QUIZ_STATUS.DRAFT;
});

quizSchema.virtual('hasActivePlan').get(function() {
  return this.activePlan !== null && this.activePlan !== undefined;
});

// Instance Methods
quizSchema.methods.updateProgress = function() {
  this.progress.materialsAssigned = this.materials.length > 0;
  this.progress.objectivesSet = this.learningObjectives.length > 0;
  this.progress.planGenerated = this.generationPlans.length > 0;
  this.progress.planApproved = this.activePlan !== null;
  this.progress.questionsGenerated = this.questions.length > 0;
  
  // Update status based on progress
  if (this.progress.questionsGenerated) {
    this.status = QUIZ_STATUS.COMPLETED;
  } else if (this.progress.planApproved) {
    this.status = QUIZ_STATUS.PLAN_APPROVED;
  } else if (this.progress.planGenerated) {
    this.status = QUIZ_STATUS.PLAN_GENERATED;
  } else if (this.progress.objectivesSet) {
    this.status = QUIZ_STATUS.OBJECTIVES_SET;
  } else if (this.progress.materialsAssigned) {
    this.status = QUIZ_STATUS.MATERIALS_ASSIGNED;
  }
  
  return this.save();
};

quizSchema.methods.addGenerationRecord = function(data) {
  this.generationHistory.push({
    ...data,
    timestamp: new Date()
  });
  return this.save();
};

quizSchema.methods.addGenerationPlan = function(planId) {
  if (!this.generationPlans.includes(planId)) {
    this.generationPlans.push(planId);
    return this.updateProgress();
  }
  return Promise.resolve(this);
};

quizSchema.methods.setActivePlan = function(planId) {
  this.activePlan = planId;
  return this.updateProgress();
};

quizSchema.methods.addExport = function(filePath) {
  this.exports.push({
    format: 'h5p',
    filePath,
    exportedAt: new Date()
  });
  return this.save();
};

quizSchema.methods.addMaterial = function(materialId) {
  if (!this.materials.includes(materialId)) {
    this.materials.push(materialId);
    return this.updateProgress();
  }
  return Promise.resolve(this);
};

quizSchema.methods.removeMaterial = function(materialId) {
  this.materials = this.materials.filter(id => !id.equals(materialId));
  return this.updateProgress();
};

quizSchema.methods.addLearningObjective = function(objectiveId) {
  if (!this.learningObjectives.includes(objectiveId)) {
    this.learningObjectives.push(objectiveId);
    return this.updateProgress();
  }
  return Promise.resolve(this);
};

quizSchema.methods.removeLearningObjective = function(objectiveId) {
  this.learningObjectives = this.learningObjectives.filter(id => !id.equals(objectiveId));
  return this.updateProgress();
};

quizSchema.methods.addQuestion = async function(questionId) {
  return withQuestionMutation(this.constructor, this._id, this.createdBy, async ({ writeQuiz }) => {
    return writeQuiz({
      $addToSet: { questions: questionId },
      $set: { 'progress.questionsGenerated': true, status: QUIZ_STATUS.COMPLETED }
    });
  });
};

quizSchema.methods.removeQuestion = async function(questionId) {
  return withQuestionMutation(this.constructor, this._id, this.createdBy, async ({ quiz, writeQuiz }) => {
    const questions = quiz.questions.filter(id => String(id) !== String(questionId));
    return writeQuiz({ $set: { questions, 'progress.questionsGenerated': questions.length > 0 } });
  });
};

quizSchema.methods.setStatus = function(status) {
  this.status = status;
  return this.save();
};

// Static methods
quizSchema.statics.getByFolder = function(folderId) {
  return this.find({ folder: folderId }).sort({ createdAt: -1 });
};

quizSchema.statics.getByStatus = function(status) {
  return this.find({ status }).sort({ updatedAt: -1 });
};

quizSchema.statics.getByUser = function(userId) {
  return this.find({ createdBy: userId }).sort({ createdAt: -1 });
};

// Pre-save middleware to update progress before saving
quizSchema.pre('validate', async function() {
  const rows = [...(this.settings?.planItems || []), ...(this.settings?.questionTypes || [])]
    .map(row => row.toObject?.() || row);
  if (!rows.some(row => isOwnedMediaActivityType(row.type) || row.nativeTemplateVersionId !== undefined)) return;
  try {
    await validateMemoryGamePlanBindings(rows, { owner: this.createdBy, quizId: this._id,
      container: this.settings?.targetFormat || this.containerMode });
  } catch (error) { this.invalidate('settings.planItems', error.message); }
});

quizSchema.pre('save', function(next) {
  if (this.isModified('materials') || this.isModified('learningObjectives') || 
      this.isModified('generationPlans') || this.isModified('activePlan') || 
      this.isModified('questions')) {
    
    this.progress.materialsAssigned = this.materials.length > 0;
    this.progress.objectivesSet = this.learningObjectives.length > 0;
    this.progress.planGenerated = this.generationPlans.length > 0;
    this.progress.planApproved = this.activePlan !== null;
    this.progress.questionsGenerated = this.questions.length > 0;
  }
  // Adding or removing questions invalidates a completed review
  // (question edits are handled in questionController)
  if (this.isModified('questions') && !this.isNew) {
    this.progress.reviewCompleted = false;
  }
  next();
});

// Ensure virtual fields are serialized
quizSchema.set('toJSON', {
  virtuals: true,
  transform: function(doc, ret) {
    delete ret.__v;
    return ret;
  }
});

export default mongoose.model('Quiz', quizSchema);
