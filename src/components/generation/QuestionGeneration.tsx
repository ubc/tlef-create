import { isOwnedMediaActivityType, ownedMediaActivityLabel, ownedMediaTemplatePlanError, type OwnedMediaActivityType } from '../../constants/ownedMediaActivityTypes';
import { useState, useEffect, useRef, useCallback, useId } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { Check, Save, Wand2 } from 'lucide-react';
import { RootState, AppDispatch } from '../../store';
import { fetchQuestions, setQuestionsGenerating, setQuestionsForQuiz, selectHasReviewDrafts } from '../../store/slices/questionSlice';
import { updateQuizLocally } from '../../store/slices/quizSlice';
import { selectQuestionsByQuiz } from '../../store/selectors';
import { ApiError, questionsApi, quizApi, plansApi, Question, type InstructionOutcome } from '../../services/api';
import { API_URL } from '../../config/api';
import { usePubSub } from '../../hooks/usePubSub';
import { useSSE } from '../../hooks/useSSE';
import { useQuestionGenerationJob, isGenerationJobActive } from '../../hooks/useQuestionGenerationJob';
import GenerationJobStatus from './GenerationJobStatus';
import { QuestionGenerationProps, PlanItem, AIConfig, StreamingState, materialImagePlanFields } from './generationTypes';
import {
  DeliveryTarget,
  TargetFormat,
  getDefaultFormatForDeliveryTarget,
  getDeliveryTargetForFormat,
  getFallbackQuestionType,
  getFormatsForDeliveryTarget,
  getUnsupportedQuestionTypesForTarget,
  isQuestionTypeAllowedForTarget,
  normalizeQuestionTypeForTarget
} from '../../constants/questionTypeCapabilities';
import ModeToggle from './ModeToggle';
import PlanEditor from './PlanEditor';
import AIConfigPanel from './AIConfigPanel';
import GenerationSetup from './GenerationSetup';
import AIPlanGenerationTrace from './AIPlanGenerationTrace';
import CoursePromptSettings from '../CoursePromptSettings';
import StreamingProgress from './StreamingProgress';
import PromptAnalysisSection from './PromptAnalysisSection';
import FeatureCoachmark from '../onboarding/FeatureCoachmark';
import { useFeatureOnboarding } from '../../hooks/useFeatureOnboarding';
import { getBlueprintGenerationError } from './blueprintErrorPresentation';
import { reconcilePlanItemsWithQuestions } from '../../utils/questionPlanSync';
import { useSystemDialog } from '../system-dialog/SystemDialogProvider';
import '../../styles/components/QuestionGeneration.css';

type GenerationView = 'plan' | 'results';
type GenerationMode = 'add' | 'replace';

function getSaveErrorMessage(error: unknown) {
  if (!(error instanceof ApiError)) {
    return error instanceof Error ? error.message : 'Failed to save plan';
  }

  if (Array.isArray(error.details)) {
    const firstDetail = error.details.find(detail => (
      detail && typeof detail === 'object' && typeof detail.message === 'string'
    ));
    if (firstDetail && typeof firstDetail === 'object' && typeof firstDetail.message === 'string') {
      return firstDetail.message;
    }
  }

  return error.message || 'Failed to save plan';
}

type QuestionBudgetSummary = {
  method: string;
  approach: 'support' | 'assess' | 'gamify';
  total: number;
  allocations: Array<{
    learningObjectiveIndex: number;
    count: number;
    subpointCount: number;
    bloomLevel?: 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';
    rationale: string;
  }>;
};

const QuestionGeneration = ({ learningObjectives, assignedMaterials, quizId, courseId, onPreview, onQuestionsGenerated, isActive = true }: QuestionGenerationProps) => {
  const dispatch = useDispatch<AppDispatch>();
  const store = useStore<RootState>();
  const questions = useSelector((state: RootState) => selectQuestionsByQuiz(state, quizId));
  const hasReviewDrafts = useSelector((state: RootState) => selectHasReviewDrafts(state, quizId));
  const { showNotification } = usePubSub('QuestionGeneration');
  const { showConfirm } = useSystemDialog();
  const hasUserSelectedViewRef = useRef(false);
  const restoredSettingsForRef = useRef<string | null>(null);
  const [settingsReadyFor, setSettingsReadyFor] = useState<string | null>(null);
  const pendingDefaultPlanRef = useRef(false);

  // Plan mode state
  const [planMode, setPlanMode] = useState<'manual' | 'ai-auto'>('manual');
  const [deliveryTarget, setDeliveryTarget] = useState<DeliveryTarget>('h5p-package');
  const [targetFormat, setTargetFormat] = useState<TargetFormat>('column');
  const [planItems, setPlanItems] = useState<PlanItem[]>([]);
  const [planCleared, setPlanCleared] = useState(false);
  const [skipAiReview, setSkipAiReview] = useState(false);
  const aiReviewHintId = useId();
  const planRequiresAiReview = planItems.some(item => item.materialImage || item.type === 'audio' || isOwnedMediaActivityType(item.type));
  const [pinningTemplateRows, setPinningTemplateRows] = useState<string[]>([]);
  const [pendingMaterialImageRows, setPendingMaterialImageRows] = useState<string[]>([]);
  const materialImagePendingChanged = useCallback((id: string, pending: boolean) => {
    setPendingMaterialImageRows(previous => pending ? previous.includes(id) ? previous : [...previous, id] : previous.filter(row => row !== id));
  }, []);
  const templatePinningChanged = useCallback((id: string, pinning: boolean) => {
    setPinningTemplateRows(previous => pinning ? previous.includes(id) ? previous : [...previous, id] : previous.filter(row => row !== id));
  }, []);
  const [aiConfig, setAIConfig] = useState<AIConfig>({
    totalQuestions: Math.max(30, learningObjectives.length), // At least 1 per LO
    autoRecommendTotalQuestions: true,
    approach: 'support',
    additionalInstructions: ''
  });

  // UI state
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [planWorkflowSessionId, setPlanWorkflowSessionId] = useState<string | null>(null);
  const [planWorkflowSteps, setPlanWorkflowSteps] = useState<Array<{
    status: string;
    message: string;
    metadata?: Record<string, unknown>;
  }>>([]);
  const [planStreamText, setPlanStreamText] = useState('');
  const [planStreamModel, setPlanStreamModel] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isChangingFormat, setIsChangingFormat] = useState(false);
  const formatChangeRef = useRef(false);
  const formatFocusRef = useRef<HTMLElement | null>(null);
  const configurationStartRef = useRef<HTMLDivElement>(null);
  const focusConfigurationRef = useRef(false);
  const [currentView, setCurrentView] = useState<GenerationView>('plan');
  const [showGenerationModeModal, setShowGenerationModeModal] = useState(false);
  const [isPreparingGeneration, setIsPreparingGeneration] = useState(false);
  const [blueprintSummary, setBlueprintSummary] = useState<{
    recommendedTotalQuestions?: number;
    totalQuestionStrategy?: 'user-specified' | 'ai-recommended';
    totalQuestionRationale?: string;
    questionBudget?: QuestionBudgetSummary;
    promptProvenance?: {
      promptType: 'quiz-blueprint';
      source: 'course' | 'user' | 'system';
      version: number | null;
      approach: 'support' | 'assess' | 'gamify';
    };
    instructionOutcome?: InstructionOutcome | null;
  } | null>(null);
  const loadingAnimationRef = useRef<HTMLDivElement>(null);
  const generatedPlanEndRef = useRef<HTMLDivElement>(null);
  const streamingProgressRef = useRef<HTMLDivElement>(null);
  const generationResultsRef = useRef<HTMLDivElement>(null);
  const deliveryFormatTutorial = useFeatureOnboarding('delivery-format', learningObjectives.length > 0);
  const blueprintTutorial = useFeatureOnboarding(
    'ai-blueprint',
    planItems.length > 0 && !isGeneratingPlan && deliveryFormatTutorial.isCompleted
  );

  // Streaming state
  const [streamingState, setStreamingState] = useState<StreamingState>({
    isStreaming: false,
    sessionId: null,
    questionsInProgress: new Map(),
    completedQuestions: [],
    totalQuestions: 0,
    batchStarted: false
  });

  useEffect(() => {
    setSkipAiReview(false);
    setStreamingState({ isStreaming: false, sessionId: null, questionsInProgress: new Map(), completedQuestions: [], totalQuestions: 0, batchStarted: false });
  }, [quizId]);

  const ownerId = useSelector((state: RootState) => state.app.user?.id);
  const generationTask = useQuestionGenerationJob(quizId, ownerId, job => {
    const published = job.status === 'succeeded' || job.status === 'partial';
    dispatch(setQuestionsGenerating({ generating: false, quizId, publishedCount: published ? job.questionIds.length : 0 }));
    setStreamingState(previous => ({ ...previous, isStreaming: false, sessionId: null, batchStarted: false }));
    if (published) {
      void reloadQuestions();
      hasUserSelectedViewRef.current = true;
      setCurrentView('results');
      showNotification(job.status === 'partial' ? 'warning' : 'success', 'Questions Saved', job.status === 'partial' ? `Saved ${job.completedQuestions} of ${job.totalQuestions} questions. Review the unfinished items in Generate Questions.` : `Saved all ${job.totalQuestions} questions. The task is complete.`);
      if (isActive && job.status === 'succeeded') onQuestionsGenerated?.();
    } else {
      const itemMessage = job.status === 'failed' && job.totalQuestions === 1 ? job.items[0]?.message : undefined;
      showNotification('warning', 'Saved Questions Preserved', itemMessage || job.message || 'Generation did not publish. Your previous questions are still available.');
    }
  });

  useEffect(() => {
    const job = generationTask.job;
    if (!job || !isGenerationJobActive(job)) return;
    setStreamingState(previous => ({
      ...previous, isStreaming: true, sessionId: job.sessionId,
      totalQuestions: job.totalQuestions, readyCount: job.completedQuestions, batchStarted: true
    }));
    dispatch(setQuestionsGenerating({ generating: true, quizId }));
  }, [generationTask.job, dispatch, quizId]);

  // The live stream is optional progress; only the durable receipt confirms a save.
  const sseUrl = streamingState.sessionId ? `${API_URL}/api/create/streaming/questions/${streamingState.sessionId}` : null;
  const planWorkflowUrl = planWorkflowSessionId ? `${API_URL}/api/create/streaming/questions/${planWorkflowSessionId}` : null;
  const { connectionStatus } = useSSE(sseUrl, {
    onConnected: () => {},
    onBatchStarted: (data: { totalQuestions?: number }) => {
      setStreamingState(prev => ({
        ...prev,
        batchStarted: true,
        totalQuestions: data.totalQuestions || 0
      }));
    },
    onQuestionProgress: (questionId: string, data: { type?: string; status?: string }) => {
      setStreamingState(prev => {
        const newInProgress = new Map(prev.questionsInProgress);
        const existing = newInProgress.get(questionId) || {
          questionId,
          type: 'unknown',
          progress: 'Starting...',
          chunks: []
        };

        newInProgress.set(questionId, {
          ...existing,
          type: data.type || existing.type,
          progress: data.status === 'started' ? 'Generating...' : existing.progress
        });

        return { ...prev, questionsInProgress: newInProgress };
      });
    },
    onTextChunk: (questionId: string, chunk: string) => {
      setStreamingState(prev => {
        const newInProgress = new Map(prev.questionsInProgress);
        const existing = newInProgress.get(questionId) || {
          questionId,
          type: 'unknown',
          progress: 'Generating...',
          chunks: []
        };

        newInProgress.set(questionId, {
          ...existing,
          chunks: [...existing.chunks, chunk],
          progress: 'Streaming text...'
        });

        return { ...prev, questionsInProgress: newInProgress };
      });
    },
    onTextReset: (questionId: string, metadata) => {
      setStreamingState(prev => {
        const newInProgress = new Map(prev.questionsInProgress);
        const existing = newInProgress.get(questionId);
        if (existing) {
          newInProgress.set(questionId, {
            ...existing,
            chunks: [],
            progress: metadata?.attempt
              ? `Retrying draft (attempt ${metadata.attempt})...`
              : 'Retrying draft...'
          });
        }
        return { ...prev, questionsInProgress: newInProgress };
      });
    },
    onQuestionComplete: (questionId: string, question: Question) => {
      setStreamingState(prev => {
        const newInProgress = new Map(prev.questionsInProgress);
        newInProgress.delete(questionId);

        // Only add to completed if it's not an error
        const isError = (question as { error?: boolean }).error;
        const completedQuestions = isError 
          ? prev.completedQuestions 
          : [...prev.completedQuestions, question];

        return {
          ...prev,
          questionsInProgress: newInProgress,
          completedQuestions
        };
      });
    },
    onBatchComplete: () => { void generationTask.refresh(); },
    onError: () => { void generationTask.refresh(); },
    onHeartbeat: () => {}
  });

  useSSE(planWorkflowUrl, {
    onQuestionProgress: (_questionId, data: { status?: string; message?: string; metadata?: Record<string, unknown> }) => {
      if (!data?.status) return;
      setPlanWorkflowSteps(previous => {
        const next = previous.filter(step => step.status !== data.status);
        return [...next, {
          status: data.status || 'progress',
          message: data.message || data.status || 'Working...',
          metadata: data.metadata
        }].slice(-8);
      });
    },
    onTextChunk: (questionId, chunk, metadata) => {
      if (questionId !== 'quiz-blueprint' || !chunk) return;
      setPlanStreamText(previous => previous + chunk);
      if (metadata?.model) setPlanStreamModel(metadata.model);
    },
    onTextReset: questionId => {
      if (questionId === 'quiz-blueprint') setPlanStreamText('');
    },
    onQuestionComplete: () => {
      setPlanWorkflowSteps(previous => [...previous, {
        status: 'complete',
        message: 'Quiz blueprint is ready.'
      }].slice(-8));
      window.setTimeout(() => setPlanWorkflowSessionId(null), 1200);
    },
    onBatchComplete: () => {
      window.setTimeout(() => setPlanWorkflowSessionId(null), 1200);
    },
    onError: (_questionId, errorMessage) => {
      setPlanWorkflowSteps(previous => [...previous, {
        status: 'error',
        message: errorMessage || 'AI plan generation failed.'
      }].slice(-8));
      window.setTimeout(() => setPlanWorkflowSessionId(null), 1800);
    }
  });

  const initializeDefaultPlan = useCallback((format: TargetFormat) => {
    const fallbackType = getFallbackQuestionType(format);
    if (learningObjectives.length > 0) {
      const objectives = format === 'standalone' ? learningObjectives.slice(0, 1) : learningObjectives;
      const defaultItems: PlanItem[] = objectives.map(lo => ({
        id: crypto.randomUUID(),
        type: fallbackType,
        learningObjectiveId: lo._id,
        count: format === 'standalone' ? 1 : 3,
        ...(fallbackType === 'multiple-choice' && { selectionMode: 'single' as const })
      }));
      setPlanItems(defaultItems);
    }
  }, [learningObjectives]);

  // Restore settings on mount
  useEffect(() => {
    if (restoredSettingsForRef.current === quizId) return;
    let active = true;
    const restoreSettings = async () => {
      try {
        const { quiz } = await quizApi.getQuiz(quizId);
        if (!active) return;
        restoredSettingsForRef.current = quizId;
        pendingDefaultPlanRef.current = false;
        const restoredTargetFormat = (quiz.settings?.targetFormat as TargetFormat | undefined) || quiz.containerMode || 'column';
        const restoredDeliveryTarget = (quiz.settings?.deliveryTarget as DeliveryTarget | undefined)
          || getDeliveryTargetForFormat(restoredTargetFormat);
        const validFormats = getFormatsForDeliveryTarget(restoredDeliveryTarget).map(format => format.value);
        const normalizedTargetFormat = validFormats.includes(restoredTargetFormat)
          ? restoredTargetFormat
          : getDefaultFormatForDeliveryTarget(restoredDeliveryTarget);

        setDeliveryTarget(restoredDeliveryTarget);
        setTargetFormat(normalizedTargetFormat);
        const savedPlanCleared = quiz.settings?.planCleared === true && !quiz.settings.planItems?.length;
        setPlanCleared(savedPlanCleared);

        if (quiz.settings?.planItems && quiz.settings.planItems.length > 0) {
          const items: PlanItem[] = quiz.settings.planItems.map(item => ({
            id: crypto.randomUUID(),
            type: normalizeQuestionTypeForTarget(item.type, normalizedTargetFormat),
            learningObjectiveId: item.learningObjective || '',
            count: item.count,
            pedagogicalIntent: item.pedagogicalIntent,
            bloomLevel: item.bloomLevel,
            difficulty: item.difficulty,
            focusArea: item.focusArea,
            rationale: item.rationale,
            customPrompt: item.customPrompt,
            useCustomPromptOnly: item.useCustomPromptOnly || !item.learningObjective,
            ...(isOwnedMediaActivityType(item.type) && { nativeTemplateVersionId: item.nativeTemplateVersionId }),
            ...materialImagePlanFields(item),
            ...(item.type === 'multiple-choice' && {
              selectionMode: item.selectionMode || 'single'
            }),
            ...(item.type === 'branching-scenario' && {
              branchingLayers: item.branchingLayers ?? 2,
              branchingChoices: item.branchingChoices ?? 2,
              supportingLearningObjectiveIds: item.supportingLearningObjectives?.map(String) || []
            })
          }));
          setPlanItems(items);
        } else if (savedPlanCleared) {
          setPlanItems([]);
        } else {
          pendingDefaultPlanRef.current = learningObjectives.length === 0;
          initializeDefaultPlan(normalizedTargetFormat);
        }

        setPlanMode(quiz.settings?.planMode || 'manual');

        if (quiz.settings?.aiConfig) {
          // Merge with defaults to ensure all fields are present
          setAIConfig({
            totalQuestions: quiz.settings.aiConfig.totalQuestions || Math.max(30, learningObjectives.length),
            autoRecommendTotalQuestions: quiz.settings.aiConfig.autoRecommendTotalQuestionsUserSet
              ? quiz.settings.aiConfig.autoRecommendTotalQuestions !== false
              : true,
            autoRecommendTotalQuestionsUserSet: !!quiz.settings.aiConfig.autoRecommendTotalQuestionsUserSet,
            approach: quiz.settings.aiConfig.approach || 'support',
            additionalInstructions: quiz.settings.aiConfig.additionalInstructions || ''
          });
        }
      } catch (error) {
        if (!active) return;
        restoredSettingsForRef.current = quizId;
        pendingDefaultPlanRef.current = learningObjectives.length === 0;
        initializeDefaultPlan('column');
        console.error('Failed to restore settings:', error);
      } finally {
        if (active) setSettingsReadyFor(quizId);
      }
    };

    restoreSettings();
    return () => { active = false; };
  }, [initializeDefaultPlan, learningObjectives.length, quizId]);

  // Objectives may arrive after settings. Initialize missing rows once without
  // reloading saved settings over a teacher's in-progress layout/purpose edits.
  useEffect(() => {
    if (restoredSettingsForRef.current !== quizId || !pendingDefaultPlanRef.current || !learningObjectives.length) return;
    pendingDefaultPlanRef.current = false;
    initializeDefaultPlan(targetFormat);
  }, [initializeDefaultPlan, learningObjectives.length, quizId, targetFormat]);

  const reloadQuestions = async () => {
    try {
      const result = await questionsApi.getQuestions(quizId);
      if (result?.questions) {
        dispatch(setQuestionsForQuiz({ quizId, questions: result.questions }));
      }
    } catch (error) {
      console.error('Failed to reload questions:', error);
    }
  };

  // Save plan
  const handleSavePlan = async (): Promise<boolean> => {
    if (pendingMaterialImageRows.length) { showNotification('info', 'Material image required', 'Choose an available material image or turn off Use material image before saving or generating.'); return false; }
    if (pinningTemplateRows.length) { showNotification('info', 'Media template saving', 'Wait for the saved template version before saving or generating.'); return false; }
    const templateError = ownedMediaTemplatePlanError(planItems);
    if (templateError) { showNotification('error', 'Media template required', templateError); return false; }
    const invalidItemIndex = planItems.findIndex(item => {
      const hasLinkedObjective = learningObjectives.some(lo => lo._id === item.learningObjectiveId);
      return !hasLinkedObjective && !item.customPrompt?.trim();
    });

    if (invalidItemIndex >= 0) {
      showNotification(
        'error',
        'Plan Incomplete',
        `Plan row ${invalidItemIndex + 1} needs a learning objective or a custom prompt.`
      );
      return false;
    }

    setIsSaving(true);
    try {
      // Clean aiConfig - remove empty strings and ensure proper types
      const cleanedAiConfig: {
        totalQuestions: number;
        autoRecommendTotalQuestions?: boolean;
        autoRecommendTotalQuestionsUserSet?: boolean;
        approach?: AIConfig['approach'];
        additionalInstructions?: string;
      } = {
        totalQuestions: aiConfig.totalQuestions,
        autoRecommendTotalQuestions: !!aiConfig.autoRecommendTotalQuestions,
        autoRecommendTotalQuestionsUserSet: !!aiConfig.autoRecommendTotalQuestionsUserSet
      };

      // Only include approach if it has a value
      if (aiConfig.approach && aiConfig.approach !== '') {
        cleanedAiConfig.approach = aiConfig.approach;
      }

      // Only include additionalInstructions if it has a value
      if (aiConfig.additionalInstructions && aiConfig.additionalInstructions.trim() !== '') {
        cleanedAiConfig.additionalInstructions = aiConfig.additionalInstructions.trim().slice(0, 1000);
      }

      const { quiz: updatedQuiz } = await quizApi.updateQuiz(quizId, {
        containerMode: targetFormat === 'standalone' || targetFormat === 'mixed-activity' ? 'column' : targetFormat,
        settings: {
          planMode,
          deliveryTarget,
          targetFormat,
          planCleared: planItems.length === 0,
          planItems: planItems.map(item => {
            const hasLinkedObjective = learningObjectives.some(lo => lo._id === item.learningObjectiveId);
            const customPrompt = item.customPrompt?.trim();
            const focusArea = item.focusArea?.trim();
            const rationale = item.rationale?.trim();

            return {
              type: item.type,
              learningObjective: hasLinkedObjective ? item.learningObjectiveId : null,
              count: item.count,
              ...(item.pedagogicalIntent && { pedagogicalIntent: item.pedagogicalIntent }),
              ...(item.bloomLevel && { bloomLevel: item.bloomLevel }),
              difficulty: item.difficulty || 'moderate',
              ...(focusArea && { focusArea: focusArea.slice(0, 300) }),
              ...(rationale && { rationale: rationale.slice(0, 1000) }),
              ...(customPrompt && { customPrompt: customPrompt.slice(0, 4000) }),
              useCustomPromptOnly: !hasLinkedObjective,
              ...(isOwnedMediaActivityType(item.type) && { nativeTemplateVersionId: item.nativeTemplateVersionId }),
              ...materialImagePlanFields(item),
              ...(item.type === 'multiple-choice' && {
                selectionMode: item.selectionMode || 'single'
              }),
              ...(item.type === 'branching-scenario' && {
                branchingLayers: item.branchingLayers ?? 2,
                branchingChoices: item.branchingChoices ?? 2,
                supportingLearningObjectives: (item.supportingLearningObjectiveIds || [])
                  .filter(id => id !== item.learningObjectiveId && learningObjectives.some(lo => lo._id === id))
              })
            };
          }),
          aiConfig: cleanedAiConfig
        }
      });
      dispatch(updateQuizLocally(updatedQuiz));
      setHasUnsavedChanges(false);
      showNotification('success', 'Plan Saved', 'Your plan has been saved successfully');
      return true;
    } catch (error) {
      console.error('Failed to save plan:', error);
      showNotification('error', 'Save Failed', getSaveErrorMessage(error));
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  // Generate AI plan
  const handleGenerateAIPlan = async () => {
    // Validate before sending
    const minQuestions = Math.max(1, learningObjectives.length);
    if (!aiConfig.autoRecommendTotalQuestions && (!Number.isInteger(aiConfig.totalQuestions) || aiConfig.totalQuestions < minQuestions || aiConfig.totalQuestions > 100)) {
      showNotification('error', 'Invalid Input', `Please enter a number between ${minQuestions} and 100`);
      return;
    }

    // Validate approach is selected
    if (!aiConfig.approach || !['support', 'assess', 'gamify'].includes(aiConfig.approach)) {
      showNotification('error', 'Approach Required', 'Please select a pedagogical approach');
      return;
    }

    setIsGeneratingPlan(true);
    const workflowSessionId = `plan-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    setPlanWorkflowSteps([]);
    setPlanStreamText('');
    setPlanStreamModel(null);
    setPlanWorkflowSessionId(workflowSessionId);
    // Scroll to loading animation after state update renders it
    setTimeout(() => {
      loadingAnimationRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
    let planGenerated = false;
    try {
      const fixedTotalQuestions = aiConfig.autoRecommendTotalQuestions ? undefined : aiConfig.totalQuestions;
      console.log('Generating AI plan with:', { quizId, totalQuestions: fixedTotalQuestions, approach: aiConfig.approach });

      const result = await plansApi.generateAIPlan(
        quizId,
        fixedTotalQuestions,
        aiConfig.approach,
        aiConfig.additionalInstructions || undefined,
        workflowSessionId,
        targetFormat
      );

      if (result.planItems.some(item => isOwnedMediaActivityType(item.type))) {
        const mediaType = result.planItems.find(item => isOwnedMediaActivityType(item.type))!.type;
        throw new Error(`${ownedMediaActivityLabel(mediaType as OwnedMediaActivityType)} requires a teacher-selected saved media template. Use Manual Mode to select the activity type and its saved template, then generate questions.`);
      }

      const items: PlanItem[] = result.planItems.map(item => ({
        id: crypto.randomUUID(),
        type: normalizeQuestionTypeForTarget(item.type, targetFormat),
        learningObjectiveId: learningObjectives[item.learningObjectiveIndex]._id,
        count: item.count,
        pedagogicalIntent: item.pedagogicalIntent || aiConfig.approach,
        bloomLevel: item.bloomLevel,
        difficulty: item.difficulty || 'moderate',
        focusArea: item.focusArea,
        rationale: item.rationale,
        ...(item.type === 'multiple-choice' && { selectionMode: 'single' as const })
      }));

      // Types the chosen layout cannot hold are swapped above; say so rather
      // than letting a requested type silently disappear.
      const layoutSwaps = getUnsupportedQuestionTypesForTarget(result.planItems.map(item => item.type), targetFormat);
      const instructionOutcome = result.instructionOutcome && layoutSwaps.length
        ? {
          ...result.instructionOutcome,
          applied: [
            ...result.instructionOutcome.applied,
            `${layoutSwaps.map(type => type.label).join(', ')} ${layoutSwaps.length === 1 ? 'is' : 'are'} not available in this layout, so ${layoutSwaps.length === 1 ? 'that row uses' : 'those rows use'} ${getFallbackQuestionType(targetFormat).replace(/-/g, ' ')} instead.`
          ]
        }
        : result.instructionOutcome;

      setPlanItems(items);
      setPlanCleared(false);
      setBlueprintSummary({
        recommendedTotalQuestions: result.recommendedTotalQuestions,
        totalQuestionStrategy: result.totalQuestionStrategy,
        totalQuestionRationale: result.totalQuestionRationale,
        questionBudget: result.questionBudget,
        promptProvenance: result.promptProvenance,
        instructionOutcome
      });
      if (result.recommendedTotalQuestions) {
        setAIConfig(prev => ({
          ...prev,
          totalQuestions: result.recommendedTotalQuestions || prev.totalQuestions
        }));
      }
      setHasUnsavedChanges(true);
      planGenerated = true;
      showNotification(
        'success',
        'Plan Generated',
        result.totalQuestionStrategy === 'ai-recommended' && result.recommendedTotalQuestions
          ? `CREATE recommended ${result.recommendedTotalQuestions} questions. Review and edit the plan below.`
          : 'AI has generated a plan. Review and edit it below.'
      );
    } catch (error) {
      console.error('Failed to generate AI plan:', error);
      const presentation = getBlueprintGenerationError(error);
      showNotification('error', presentation.title, presentation.message);
    } finally {
      setIsGeneratingPlan(false);
      if (planGenerated) {
        window.setTimeout(() => {
          generatedPlanEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }, 150);
      }
    }
  };

  const buildQuestionConfigs = () => {
    // The Blueprint already applied type and LO-distribution instructions; this
    // carries the rest (tone, examples, difficulty, wording) into every question.
    const additionalInstructions = aiConfig.additionalInstructions?.trim();
    const quizInstructions = additionalInstructions
      ? `Instructor's instructions for the whole quiz (question type and learning objective are already set for this question; follow any guidance about content, examples, difficulty, style, or wording):\n${additionalInstructions.slice(0, 1000)}`
      : '';
    return planItems.flatMap(item => {
      const lo = learningObjectives.find(lo => lo._id === item.learningObjectiveId);
      const hasLO = !!item.learningObjectiveId && !!lo;
      const loMetadata = lo?.generationMetadata;
      const blueprintContext = [
        loMetadata?.topic ? `Learning objective topic: ${loMetadata.topic}` : '',
        loMetadata?.subtopic ? `Learning objective subtopic: ${loMetadata.subtopic}` : '',
        loMetadata?.subpoints?.length ? `Learning objective subpoints to cover: ${loMetadata.subpoints.join('; ')}` : '',
        item.focusArea ? `Planned focus area: ${item.focusArea}` : '',
        item.bloomLevel ? `Target Bloom level: ${item.bloomLevel}` : '',
        item.pedagogicalIntent ? `Pedagogical intent: ${item.pedagogicalIntent}` : '',
        item.rationale ? `Blueprint rationale: ${item.rationale}` : ''
      ].filter(Boolean).join('\n');
      const mergedCustomPrompt = [
        blueprintContext,
        ...(item.type === 'branching-scenario' && item.supportingLearningObjectiveIds?.length
          ? [`This is ONE Branching Scenario, not separate activities. Integrate these additional learning objectives into its decision paths: ${item.supportingLearningObjectiveIds
            .filter(id => id !== item.learningObjectiveId)
            .map(id => learningObjectives.find(objective => objective._id === id)?.text)
            .filter(Boolean).join('; ')}`]
          : []),
        item.customPrompt?.trim() || '',
        quizInstructions
      ].filter(Boolean).join('\n\n');

      return Array(item.count).fill(null).map(() => ({
        questionType: item.type,
        ...(isOwnedMediaActivityType(item.type) && { nativeTemplateVersionId: item.nativeTemplateVersionId }),
        ...materialImagePlanFields(item),
        difficulty: item.difficulty || 'moderate',
        learningObjective: lo?.text || '',
        learningObjectiveId: item.learningObjectiveId || undefined,
        pedagogicalIntent: item.pedagogicalIntent,
        bloomLevel: item.bloomLevel,
        focusArea: item.focusArea,
        planRationale: item.rationale,
        ...(item.type === 'multiple-choice' && {
          selectionMode: item.selectionMode || 'single'
        }),
        ...(!hasLO && { useCustomPromptOnly: true }),
        ...(mergedCustomPrompt && { customPrompt: mergedCustomPrompt }),
        ...(item.type === 'branching-scenario' && {
          branchingLayers: item.branchingLayers ?? 2,
          branchingChoices: item.branchingChoices ?? 2,
          supportingLearningObjectiveIds: (item.supportingLearningObjectiveIds || [])
            .filter(id => id !== item.learningObjectiveId && learningObjectives.some(objective => objective._id === id))
        })
      }));
    });
  };

  const startQuestionGeneration = (mode: GenerationMode, retryFromRequestId?: string,
    skipReview = skipAiReview) => {
    const questionConfigs = buildQuestionConfigs();
    setStreamingState({
      isStreaming: true, sessionId: null, questionsInProgress: new Map(),
      completedQuestions: [], totalQuestions: questionConfigs.length, batchStarted: false
    });
    dispatch(setQuestionsGenerating({ generating: true, quizId }));
    window.setTimeout(() => streamingProgressRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    const jobMode = mode === 'replace' ? 'replace' : 'append';
    const startJob = retryFromRequestId || skipReview
      ? generationTask.start(questionConfigs, jobMode, { retryFromRequestId, skipAiReview: skipReview })
      : generationTask.start(questionConfigs, jobMode);
    void startJob.catch(error => {
      if (error?.code === 'GENERATION_JOB_FAILED' || error?.code === 'GENERATION_OUTCOME_UNCONFIRMED') return;
      showNotification('error', 'Generation Not Started', error instanceof Error ? error.message : 'Could not start generation.');
      setStreamingState(previous => ({ ...previous, isStreaming: false }));
      dispatch(setQuestionsGenerating({ generating: false, quizId }));
    });
  };

  const replacementBlocked = (mode: GenerationMode) => {
    if (mode !== 'replace' || !selectHasReviewDrafts(store.getState(), quizId)) return false;
    showNotification('warning', 'Unsaved Review Edits', 'Save, cancel, or recover your edits in Review before replacing questions. You can still add new questions.');
    return true;
  };

  const executeGeneration = async (mode: GenerationMode) => {
    if (replacementBlocked(mode)) return;
    setIsPreparingGeneration(true);
    try {
      const planSaved = await handleSavePlan();
      if (!planSaved) {
        return;
      }

      await questionsApi.checkGenerationReadiness(quizId, buildQuestionConfigs());

      // A draft can open in Review while saving the Blueprint or checking
      // readiness. Read the current shared state at the actual start boundary.
      if (replacementBlocked(mode)) return;

      setShowGenerationModeModal(false);
      startQuestionGeneration(mode);
      setSkipAiReview(false);
    } catch (error) {
      console.error('Failed to prepare generation:', error);
      showNotification('error', 'Generation Failed', error instanceof Error
        ? error.message
        : 'Failed to prepare question generation');
    } finally {
      setIsPreparingGeneration(false);
    }
  };

  // Generate questions
  const handleGenerateQuestions = async () => {
    if (hasQuestions) {
      setShowGenerationModeModal(true);
      return;
    }

    await executeGeneration('add');
  };

  // Handle plan mode change - auto-save before switching
  const handleModeChange = async (newMode: 'manual' | 'ai-auto') => {
    // Auto-save if there are unsaved changes
    if (hasUnsavedChanges) {
      const planSaved = await handleSavePlan();
      if (!planSaved) {
        return;
      }
    }
    setPlanMode(newMode);
  };

  // Handle plan items change
  const handlePlanItemsChange = (items: PlanItem[]) => {
    setPlanItems(items);
    setPlanCleared(items.length === 0);
    if (!items.length) {
      setBlueprintSummary(null);
      setPinningTemplateRows([]);
      setPendingMaterialImageRows([]);
    }
    setHasUnsavedChanges(true);
  };

  const normalizePlanItemsForFormat = (format: TargetFormat) => {
    setPlanItems(prevItems => {
      if (prevItems.length === 0) {
        return prevItems;
      }

      const fallbackType = getFallbackQuestionType(format);

      return prevItems.map(item => {
        if (isQuestionTypeAllowedForTarget(item.type, format)) {
          return item;
        }

        return {
          ...item,
          type: fallbackType,
          nativeTemplateVersionId: undefined,
          materialImage: undefined,
          selectionMode: fallbackType === 'multiple-choice'
            ? (item.selectionMode || 'single')
            : undefined,
          branchingLayers: undefined,
          branchingChoices: undefined
        };
      });
    });
  };

  const confirmPlanItemCompatibilityForFormat = async (format: TargetFormat) => {
    const fallbackType = getFallbackQuestionType(format);
    const incompatiblePlanItems = planItems.filter(item => !isQuestionTypeAllowedForTarget(item.type, format));

    if (incompatiblePlanItems.length === 0) {
      return true;
    }

    const incompatibleSummary = incompatiblePlanItems
      .map(item => `${item.type} (${item.count})`)
      .join(', ');

    const shouldReplace = await showConfirm({
      title: 'Update incompatible plan items?',
      description:
        `This format does not support some question types in your plan.\n\n` +
        `Incompatible plan items: ${incompatibleSummary}\n\n` +
        `If you continue, these plan items will be changed to "${fallbackType}".`,
      confirmLabel: 'Update plan',
      tone: 'warning'
    });

    if (!shouldReplace) {
      return false;
    }

    return true;
  };

  const removeIncompatibleQuestionsForFormat = async (format: TargetFormat) => {
    const unsupported = getUnsupportedQuestionTypesForTarget(
      questions.map(question => question.type),
      format
    );

    if (unsupported.length === 0) {
      return true;
    }

    const unsupportedTypeValues = new Set(unsupported.map(type => type.value));
    const incompatibleQuestions = questions.filter(question => unsupportedTypeValues.has(question.type));

    const shouldDelete = await showConfirm({
      title: 'Remove incompatible questions?',
      description:
        `This format does not support ${unsupported.map(type => type.label).join(', ')}.\n\n` +
        `${incompatibleQuestions.length} existing question${incompatibleQuestions.length === 1 ? '' : 's'} will be permanently deleted if you continue.`,
      confirmLabel: 'Switch and delete',
      tone: 'danger'
    });

    if (!shouldDelete) {
      return false;
    }

    await Promise.all(incompatibleQuestions.map(question => questionsApi.deleteQuestion(question._id)));

    const remainingQuestions = questions.filter(question => !unsupportedTypeValues.has(question.type));
    dispatch(setQuestionsForQuiz({ quizId, questions: remainingQuestions }));

    showNotification(
      'warning',
      'Incompatible Questions Removed',
      `Removed ${incompatibleQuestions.length} incompatible question${incompatibleQuestions.length === 1 ? '' : 's'} for the new format.`
    );

    return true;
  };

  // Disabling the controls during confirmation blurs native radio buttons.
  // Restore the initiating control so keyboard users can keep navigating.
  useEffect(() => {
    if (isChangingFormat || !formatFocusRef.current) return;
    const control = formatFocusRef.current;
    formatFocusRef.current = null;
    if (control.isConnected) control.focus({ preventScroll: true });
  }, [isChangingFormat]);

  const changeDeliveryFormat = async (target: DeliveryTarget, format: TargetFormat) => {
    if (formatChangeRef.current || (target === deliveryTarget && format === targetFormat)) return;
    formatChangeRef.current = true;
    formatFocusRef.current = document.activeElement instanceof HTMLElement
      && document.activeElement.matches('.generation-setup input') ? document.activeElement : null;
    setIsChangingFormat(true);
    try {
      // Resolve every non-destructive decision before asking to delete content.
      // Canceling a plan change must never follow an already-completed deletion.
      if (!await confirmPlanItemCompatibilityForFormat(format)) return;
      if (!await removeIncompatibleQuestionsForFormat(format)) return;
      setDeliveryTarget(target);
      setTargetFormat(format);
      normalizePlanItemsForFormat(format);
      setHasUnsavedChanges(true);
    } catch {
      await reloadQuestions();
      showNotification('error', 'Layout change incomplete', 'The layout was not changed. Check your current questions before retrying; some confirmed removals may already have completed.');
    } finally {
      formatChangeRef.current = false;
      setIsChangingFormat(false);
    }
  };

  const handleDeliveryTargetChange = (target: DeliveryTarget) => {
    if (target !== deliveryTarget) void changeDeliveryFormat(target, getDefaultFormatForDeliveryTarget(target));
  };

  const handleTargetFormatChange = (format: TargetFormat) => {
    void changeDeliveryFormat(deliveryTarget, format);
  };

  // Render
  const hasQuestions = questions.length > 0;
  const planControlsDisabled = settingsReadyFor !== quizId || generationTask.isBusy || streamingState.isStreaming
    || isGeneratingPlan || isChangingFormat || isSaving || isPreparingGeneration
    || pinningTemplateRows.length > 0 || pendingMaterialImageRows.length > 0;
  const totalPlannedQuestions = planItems.reduce((sum, item) => sum + item.count, 0);
  const showResultsView = currentView === 'results' && hasQuestions;

  useEffect(() => {
    if (!hasUserSelectedViewRef.current) {
      setCurrentView(hasQuestions ? 'results' : 'plan');
    }
  }, [hasQuestions]);

  useEffect(() => {
    if (!showResultsView) return;

    const scrollTimer = window.setTimeout(() => {
      generationResultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);

    return () => window.clearTimeout(scrollTimer);
  }, [showResultsView]);

  useEffect(() => {
    if (currentView !== 'plan' || !focusConfigurationRef.current) return;
    const timer = window.setTimeout(() => {
      configurationStartRef.current?.focus({ preventScroll: true });
      configurationStartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      focusConfigurationRef.current = false;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [currentView]);

  const handleGoBackToPlan = () => {
    hasUserSelectedViewRef.current = true;
    focusConfigurationRef.current = true;
    const reconciledPlanItems = planCleared ? planItems : reconcilePlanItemsWithQuestions(planItems, questions);
    if (reconciledPlanItems.some((item, index) => (
      item.id !== planItems[index]?.id
      || item.count !== planItems[index]?.count
    )) || reconciledPlanItems.length !== planItems.length) {
      setPlanItems(reconciledPlanItems);
      setHasUnsavedChanges(true);
    }
    // Reopen the AI settings, not just the manual row editor. Keep the saved
    // purpose, layout, instructions and reconciled rows; do not regenerate.
    if (planMode !== 'ai-auto') setHasUnsavedChanges(true);
    setPlanMode('ai-auto');
    setCurrentView('plan');
  };

  const handleShowResults = () => {
    hasUserSelectedViewRef.current = true;
    setCurrentView('results');
  };

  const job = generationTask.job;
  const canRetry = !generationTask.isBusy && !hasUnsavedChanges && !isSaving && !isChangingFormat && !isPreparingGeneration
    && !pinningTemplateRows.length && !pendingMaterialImageRows.length
    && (job?.status === 'failed' || job?.status === 'partial') && job.completedQuestions > 0
    && planItems.length > 0 && planItems.reduce((count, item) => count + item.count, 0) === job.totalQuestions;
  const jobStatus = <GenerationJobStatus
    job={job}
    busy={generationTask.isBusy}
    message={generationTask.recoveryMessage}
    onRefresh={generationTask.refresh}
    onStop={generationTask.stop}
    onCloseUnregistered={generationTask.unregistered ? generationTask.closeUnregistered : undefined}
    onRetry={canRetry ? () => {
      const mode = job.mode === 'replace' ? 'replace' : 'add';
      if (!replacementBlocked(job.status === 'partial' ? 'replace' : mode)) startQuestionGeneration(mode, job.requestId, job.skipAiReview === true);
    } : undefined}
  />;

  // Show streaming progress
  if (streamingState.isStreaming) {
    return (
      <div ref={streamingProgressRef} className="question-generation">
        {jobStatus}
        <StreamingProgress
          streamingState={streamingState}
          connectionStatus={connectionStatus}
          mode={job?.mode}
        />
      </div>
    );
  }

  // Show results view if questions exist
  if (showResultsView) {
    // Calculate distribution from generated questions
    const typeDistribution = questions.reduce((acc, q) => {
      acc[q.type] = (acc[q.type] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    return (
      <div ref={generationResultsRef} className="question-generation">
        {jobStatus}
        <div className="generation-results">
          <div className="results-header">
            <div>
              <h3>Questions Generated</h3>
              <p>{questions.length} saved question{questions.length === 1 ? ' is' : 's are'} ready to preview.</p>
            </div>
            <div className="generation-results-actions">
              <button onClick={handleGoBackToPlan} className="btn btn-secondary">
                Back to AI Plan Configuration
              </button>
              {onPreview && <button onClick={onPreview} className="btn btn-primary">
                Preview &amp; Export
              </button>}
            </div>
          </div>

          {/* Generation Summary */}
          <div className="generation-summary-compact">
            <div className="summary-cards-compact">
              <div className="summary-card-compact">
                <h5>Question Distribution</h5>
                <div className="stats-compact">
                  {Object.entries(typeDistribution).map(([type, count]) => (
                    <div key={type} className="stat-compact">
                      <span className="stat-label-compact">{type}</span>
                      <span className="stat-value-compact">{count}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="summary-card-compact">
                <h5>Plan Summary</h5>
                <div className="stats-compact">
                  <div className="stat-compact">
                    <span className="stat-label-compact">Total Questions</span>
                    <span className="stat-value-compact">{questions.length}</span>
                  </div>
                  <div className="stat-compact">
                    <span className="stat-label-compact">Learning Objectives</span>
                    <span className="stat-value-compact">{learningObjectives.length}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Prompt Analysis */}
          <PromptAnalysisSection questions={questions} learningObjectives={learningObjectives} />

          <div className="results-info">
            <p>
              Open <strong>Review</strong> any time to check and edit your saved questions.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Show generation form
  return (
    <div className="question-generation">
      {jobStatus}
      <div className="generation-header generation-setup-start" ref={configurationStartRef} tabIndex={-1}>
        <h2>Generate Questions</h2>
        <p className="generation-subtitle">
          Start with your teaching purpose, choose a student-facing layout, then build your question plan.
        </p>
        {hasQuestions && (
          <div className="generation-header-actions">
            <button
              onClick={handleShowResults}
              className="btn btn-secondary"
            >
              View Generated Results
            </button>
          </div>
        )}
      </div>

      {learningObjectives.length === 0 ? (
        <div className="generation-empty">
          <p>Please add learning objectives before generating questions.</p>
        </div>
      ) : (
        <>
          {hasQuestions && <p className="generation-preserved-note">Your {questions.length} saved questions are still available in Review. Returning here does not regenerate or replace them. Layout changes that require removing questions always ask for confirmation.</p>}

          <FeatureCoachmark
            isOpen={deliveryFormatTutorial.isActive}
            title="Teaching purpose first, layout second"
            description="Choose ASSESS, SUPPORT or GAMIFY, then compare the illustrated layouts. Your existing selection is preserved. Changing layout requires a compatibility check."
            eyebrow="Delivery and compatibility"
            block
            onPrimary={deliveryFormatTutorial.complete}
            onDismiss={deliveryFormatTutorial.complete}
            onSkip={deliveryFormatTutorial.skipAll}
          >
            <GenerationSetup
              approach={aiConfig.approach}
              onApproachChange={approach => { setAIConfig(config => ({ ...config, approach })); setHasUnsavedChanges(true); }}
              deliveryTarget={deliveryTarget}
              targetFormat={targetFormat}
              onDeliveryTargetChange={handleDeliveryTargetChange}
              onTargetFormatChange={handleTargetFormatChange}
              disabled={planControlsDisabled}
            />
          </FeatureCoachmark>

          <ModeToggle mode={planMode} onChange={handleModeChange} disabled={planControlsDisabled} />
          {planMode === 'manual' && <p className="generation-layout-note">Manual Mode keeps you in control of every row. Use AI Auto Mode to generate a plan from the selected teaching purpose.</p>}

          {courseId && <details className="generation-advanced-options">
            <summary>Advanced: course prompts</summary>
            <CoursePromptSettings courseId={courseId} defaultPromptType={planMode === 'ai-auto' ? 'quiz-blueprint' : 'question-generation'} defaultApproach={aiConfig.approach} />
          </details>}

          {planMode === 'ai-auto' && (
            <>
              <AIConfigPanel
                aiConfig={aiConfig}
                onConfigChange={(config) => {
                  setAIConfig(config);
                  setHasUnsavedChanges(true);
                }}
                onGeneratePlan={handleGenerateAIPlan}
                isGenerating={isGeneratingPlan}
                disabled={planControlsDisabled && !isGeneratingPlan}
                learningObjectives={learningObjectives}
              />

              {(isGeneratingPlan || planWorkflowSteps.length > 0) && (
                <div ref={loadingAnimationRef}>
                  <AIPlanGenerationTrace
                    isGenerating={isGeneratingPlan}
                    steps={planWorkflowSteps}
                    streamedText={planStreamText}
                    model={planStreamModel}
                  />
                </div>
              )}
            </>
          )}

          {(planMode === 'manual' || planItems.length > 0 || planCleared) && !isGeneratingPlan && (
            <>
              {blueprintSummary && (
                <div className="blueprint-summary-card">
                  <div>
                    <span className="blueprint-summary-kicker">Quiz Blueprint</span>
                    <h3>
                      {blueprintSummary.totalQuestionStrategy === 'ai-recommended'
                        ? `CREATE recommends ${blueprintSummary.recommendedTotalQuestions || totalPlannedQuestions} questions`
                        : `${totalPlannedQuestions} planned questions`}
                    </h3>
                    {blueprintSummary.totalQuestionRationale && (
                      <p>{blueprintSummary.totalQuestionRationale}</p>
                    )}
                    {blueprintSummary.promptProvenance && (
                      <p className="blueprint-prompt-source">
                        Prompt source: {blueprintSummary.promptProvenance.source === 'course'
                          ? `Course override${blueprintSummary.promptProvenance.version ? ` v${blueprintSummary.promptProvenance.version}` : ''}`
                          : blueprintSummary.promptProvenance.source === 'user'
                            ? 'User default'
                            : 'System default'}
                      </p>
                    )}
                    {blueprintSummary.instructionOutcome && (
                      <div className="blueprint-instruction-outcome">
                        <h4>Your instructions</h4>
                        <blockquote>{blueprintSummary.instructionOutcome.instructions}</blockquote>
                        <ul>
                          {blueprintSummary.instructionOutcome.applied.map(line => (
                            <li key={line}><Check size={14} aria-hidden="true" /> {line}</li>
                          ))}
                          {blueprintSummary.instructionOutcome.passedToQuestions && (
                            <li>
                              <Check size={14} aria-hidden="true" />
                              {blueprintSummary.instructionOutcome.otherGuidance
                                ? ` Applied when each question is written: ${blueprintSummary.instructionOutcome.otherGuidance}`
                                : ' Also sent to the AI with every question, so guidance about content, examples, and wording applies when questions are written.'}
                            </li>
                          )}
                        </ul>
                      </div>
                    )}
                    {blueprintSummary.questionBudget?.allocations.length ? (
                      <details className="blueprint-budget-details">
                        <summary>How CREATE calculated these counts</summary>
                        <div className="blueprint-budget-list">
                          {blueprintSummary.questionBudget.allocations.map(allocation => (
                            <div
                              key={allocation.learningObjectiveIndex}
                              className="blueprint-budget-item"
                            >
                              <strong>
                                LO {allocation.learningObjectiveIndex + 1}: {allocation.count} question{allocation.count === 1 ? '' : 's'}
                              </strong>
                              <span>
                                {allocation.subpointCount} subpoint{allocation.subpointCount === 1 ? '' : 's'}
                                {allocation.bloomLevel ? ` · Bloom: ${allocation.bloomLevel}` : ''}
                              </span>
                              <small>{allocation.rationale}</small>
                            </div>
                          ))}
                        </div>
                      </details>
                    ) : null}
                  </div>
                </div>
              )}
              <FeatureCoachmark
                isOpen={blueprintTutorial.isActive}
                title="This is your editable AI Blueprint"
                description="Review how CREATE distributes question types and counts across learning objectives and subpoints. You can adjust any row before generation."
                eyebrow="AI Blueprint"
                block
                onPrimary={blueprintTutorial.complete}
                onDismiss={blueprintTutorial.complete}
                onSkip={blueprintTutorial.skipAll}
              >
                <PlanEditor
                  quizId={quizId}
                  onTemplatePinningChange={templatePinningChanged}
                  assignedMaterials={assignedMaterials}
                  onMaterialImagePendingChange={materialImagePendingChanged}
                  planItems={planItems}
                  learningObjectives={learningObjectives}
                  onPlanItemsChange={handlePlanItemsChange}
                  targetFormat={targetFormat}
                  readOnly={generationTask.isBusy || streamingState.isStreaming || isChangingFormat || isSaving || isPreparingGeneration}
                />
              </FeatureCoachmark>
            </>
          )}

          {(planItems.length > 0 || planCleared) && !isGeneratingPlan && (
            <div ref={generatedPlanEndRef} className="generation-actions">
              <div className="actions-left">
                <button
                  onClick={handleSavePlan}
                  disabled={planControlsDisabled || !hasUnsavedChanges}
                  className="btn btn-secondary"
                >
                  <Save size={18} />
                  {isSaving ? 'Saving...' : hasUnsavedChanges ? 'Save Plan' : 'Plan Saved'}
                </button>
              </div>

              {planItems.length > 0 && <div className="generation-review-option">
                <label>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={!skipAiReview}
                    disabled={planControlsDisabled}
                    onChange={event => setSkipAiReview(!event.target.checked)}
                    aria-describedby={aiReviewHintId}
                  />
                  AI review
                </label>
                <small id={aiReviewHintId}>{planRequiresAiReview
                  ? 'Turning this off skips optional review. Audio, material-image questions and saved media templates still receive their required checks.'
                  : 'Turn off for this batch to test generation. Check the saved questions in Review before sharing.'}</small>
              </div>}

              {planItems.length > 0 && <div className="actions-right">
                <button
                  onClick={handleGenerateQuestions}
                  disabled={planControlsDisabled || totalPlannedQuestions === 0}
                  className="btn btn-primary"
                >
                  <Wand2 size={18} />
                  {isPreparingGeneration
                    ? 'Preparing Generation...'
                    : `Generate ${totalPlannedQuestions} Question${totalPlannedQuestions === 1 ? '' : 's'}`}
                </button>
              </div>}
            </div>
          )}

          <aside className="generation-studio-shortcut">
            <strong>Looking for more activity types?</strong>
            <p>Create charts, presentations and other native H5P drafts in Studio. Your Quiz stays unchanged.</p>
            <a className="btn btn-outline" href={`/h5p-studio?create=ai&quizId=${encodeURIComponent(quizId)}${courseId ? `&courseId=${encodeURIComponent(courseId)}` : ''}`}>Explore AI activities <Wand2 size={16} /></a>
          </aside>

          {showGenerationModeModal && (
            <div className="modal-overlay" onClick={() => !isPreparingGeneration && setShowGenerationModeModal(false)}>
              <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ padding: '24px', maxWidth: '560px' }}>
                <div className="modal-header">
                  <div>
                    <h3 className="modal-title">Generate More Questions?</h3>
                    <p className="modal-subtitle">
                      This quiz already has {questions.length} generated question{questions.length === 1 ? '' : 's'}.
                    </p>
                  </div>
                </div>
                <div className="modal-body">
                  <p style={{ marginTop: 0 }}>
                    Choose whether to add to the existing questions or replace them. Your saved questions stay available until every new question succeeds. If generation fails or you edit the saved questions during generation, the new batch will not replace them.
                  </p>
                  {hasReviewDrafts && <p role="status">You have unsaved Review edits. Save, cancel, or recover them in Review before replacing questions. Add New Questions is still available.</p>}
                  <div style={{ display: 'grid', gap: '12px' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => executeGeneration('add')}
                      disabled={isPreparingGeneration}
                    >
                      Add New Questions
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => executeGeneration('replace')}
                      disabled={isPreparingGeneration || hasReviewDrafts}
                    >
                      Replace Existing Questions
                    </button>
                  </div>
                </div>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowGenerationModeModal(false)}
                    disabled={isPreparingGeneration}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default QuestionGeneration;
