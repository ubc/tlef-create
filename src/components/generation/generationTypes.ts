import type { LearningObjective, Question, MaterialImageSelection } from '../../services/api';

// NEW: Learning objective with full data
export interface LearningObjectiveData {
  _id: string;
  text: string;
  order: number;
  generationMetadata?: LearningObjective['generationMetadata'];
}

// UPDATED: Pass full LO objects instead of just strings
export interface QuestionGenerationProps {
  learningObjectives: LearningObjectiveData[];
  assignedMaterials: string[];
  quizId: string;
  courseId?: string;
  onPreview?: () => void;
  onQuestionsGenerated?: () => void;
  isActive?: boolean;
}

// NEW: Plan item for manual/AI plan mode
export interface PlanItem {
  id: string;                    // UUID for React keys
  type: string;                  // question type
  learningObjectiveId: string;   // LO._id (empty string = no LO)
  count: number;
  pedagogicalIntent?: 'support' | 'assess' | 'gamify';
  bloomLevel?: 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';
  difficulty?: 'easy' | 'moderate' | 'hard';
  focusArea?: string;
  rationale?: string;
  selectionMode?: 'single' | 'multiple'; // multiple-choice only
  branchingLayers?: number;      // branching-scenario only, default 2
  branchingChoices?: number;     // branching-scenario only, default 2
  supportingLearningObjectiveIds?: string[]; // other LOs covered by one scenario
  customPrompt?: string;         // used when LO is absent or as supplemental context
  useCustomPromptOnly?: boolean; // true when learningObjectiveId is empty
  nativeTemplateVersionId?: string; // immutable owned media template
  materialImage?: MaterialImageSelection; // exact image extracted from an assigned material
}

// Persist and dispatch the same small image pointer. Extracted pixels, local
// paths, captions and preview URLs never become Blueprint request fields.
export function materialImagePlanFields(item: Pick<PlanItem, 'type' | 'selectionMode' | 'materialImage'>): { materialImage?: MaterialImageSelection } {
  if (item.type !== 'multiple-choice' || item.selectionMode === 'multiple' || !item.materialImage) return {};
  const { materialId, imageId, sha256 } = item.materialImage;
  return { materialImage: { materialId, imageId, sha256 } };
}

// NEW: AI configuration
export interface AIConfig {
  totalQuestions: number;
  autoRecommendTotalQuestions?: boolean;
  autoRecommendTotalQuestionsUserSet?: boolean;
  approach: 'support' | 'assess' | 'gamify';
  additionalInstructions: string;
}

// OLD: Keep for backward compatibility (will be removed after migration)
export type PedagogicalApproach = 'support' | 'assess' | 'gamify' | 'custom';

export interface QuestionTypeConfig {
  type: string;
  count: number;
  percentage: number;
  scope: 'per-lo' | 'whole-quiz';
  editMode: 'count' | 'percentage';
}

export interface CustomFormula {
  questionTypes: QuestionTypeConfig[];
  totalQuestions: number;
  totalPerLO: number;
  totalWholeQuiz: number;
}

// KEEP: Streaming state (unchanged)
export interface StreamingState {
  isStreaming: boolean;
  sessionId: string | null;
  questionsInProgress: Map<string, { questionId: string; type: string; progress: string; chunks: string[] }>;
  completedQuestions: Question[];
  readyCount?: number;
  totalQuestions: number;
  batchStarted: boolean;
}
