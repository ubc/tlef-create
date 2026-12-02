import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useState, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { ArrowLeft, Trash2, Pencil, Map, ArrowRight, MoreHorizontal } from 'lucide-react';
import LearningObjectives from './LearningObjectives';
import MaterialAssignment from './MaterialAssignment';
import CoverageMapPanel from './CoverageMapPanel';
import QuestionGeneration from './generation';
import ReviewEdit from './review';
import { RootState, AppDispatch } from '../store';
import { fetchQuizById, setCurrentQuiz, assignMaterials, updateQuiz } from '../store/slices/quizSlice';
import { fetchMaterials } from '../store/slices/materialSlice';
import { clearObjectives } from '../store/slices/learningObjectiveSlice';
import { usePubSub } from '../hooks/usePubSub';
import { LearningObjectiveData } from './generation/generationTypes';
import { normalizeLearningObjectiveData } from '../utils/learningObjectiveState';
import { WorkflowStep, WorkflowTabs } from './workflow/WorkflowStepper';
import '../styles/components/QuizView.css';

type WorkflowTab = 'materials' | 'objectives' | 'generation' | 'review' | 'preview';
type TabType = WorkflowTab | 'coverage';

const WORKFLOW_TAB_PREFIX = 'quiz-workflow';

const QuizView = () => {
  const { courseId, quizId } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch<AppDispatch>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showWorkspaceContext, setShowWorkspaceContext] = useState(true);
  const { showNotification, publish } = usePubSub('QuizView');

  const { currentQuiz, loading, error } = useSelector((state: RootState) => state.quiz);
  const { materials } = useSelector((state: RootState) => state.material);
  const { objectives: reduxObjectives } = useSelector((state: RootState) => state.learningObjective);
  const savedQuestions = useSelector((state: RootState) =>
    quizId ? state.question?.questionsByQuiz?.[quizId] : undefined
  );

  // Check URL params for initial tab
  const getInitialTab = (): TabType => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'objectives' || tabParam === 'coverage' || tabParam === 'generation' || tabParam === 'review' || tabParam === 'preview') {
      return tabParam as TabType;
    }
    return 'materials';
  };

  const [activeTab, setActiveTab] = useState<TabType>(getInitialTab());
  const [lastWorkflowTab, setLastWorkflowTab] = useState<WorkflowTab>(() => {
    const initialTab = getInitialTab();
    return initialTab === 'coverage' ? 'materials' : initialTab;
  });
  const [learningObjectives, setLearningObjectives] = useState<LearningObjectiveData[]>([]);
  const [assignedMaterials, setAssignedMaterials] = useState<string[]>([]);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showQuizActions, setShowQuizActions] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState('');
  const coverageScrollPositionRef = useRef<number | null>(null);
  const quizActionsRef = useRef<HTMLDivElement>(null);
  const quizActionsTriggerRef = useRef<HTMLButtonElement>(null);
  const quizActionsId = useId();

  useEffect(() => {
    if (!showQuizActions) return;
    const dismiss = (event: PointerEvent) => {
      if (!quizActionsRef.current?.contains(event.target as Node)) setShowQuizActions(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [showQuizActions]);

  useLayoutEffect(() => {
    if (activeTab !== 'coverage' || coverageScrollPositionRef.current === null) return;

    window.scrollTo({
      top: coverageScrollPositionRef.current,
      behavior: 'auto'
    });
    coverageScrollPositionRef.current = null;
  }, [activeTab]);

  const requestedTab = getInitialTab();
  // Include Materials and the default URL so browser Back restores step 1 too.
  useEffect(() => {
    setActiveTab(requestedTab);
    if (requestedTab !== 'coverage') setLastWorkflowTab(requestedTab);
  }, [requestedTab]);

  useEffect(() => {
    if (quizId) {
      dispatch(fetchQuizById(quizId));
    }
    if (courseId) {
      dispatch(fetchMaterials(courseId));
    }
    return () => {
      dispatch(setCurrentQuiz(null));
      dispatch(clearObjectives());
    };
  }, [quizId, courseId, dispatch]);

  useEffect(() => {
    if (currentQuiz) {
      const materialIds = currentQuiz.materials.map((material: string | { _id: string }) =>
        typeof material === 'string' ? material : material._id
      );
      setAssignedMaterials(materialIds);
    }

    if (reduxObjectives.length > 0) {
      setLearningObjectives(normalizeLearningObjectiveData(reduxObjectives));
      return;
    }

    if (currentQuiz) {
      // Raw ObjectIds can appear briefly after an unpopulated quiz update.
      // Never turn them into empty objectives because Review would show
      // those entries as "Unknown"; the objectives request will provide the
      // complete records.
      const quizObjectives = (currentQuiz.learningObjectives || []) as Array<string | LearningObjectiveData>;
      const populatedObjectives = quizObjectives
        .filter((objective): objective is LearningObjectiveData => typeof objective !== 'string');
      setLearningObjectives(normalizeLearningObjectiveData(populatedObjectives));
    }
  }, [currentQuiz, reduxObjectives]);

  if (loading) {
    return (
      <div className="quiz-loading">
        <div>Loading learning object...</div>
      </div>
    );
  }

  if (error || !currentQuiz) {
    return (
        <div className="quiz-not-found">
          <h2>{error || 'Learning object not found'}</h2>
          <button className="btn btn-primary" onClick={() => navigate('/')}>
            Go to Dashboard
          </button>
        </div>
    );
  }

  const handleDeleteQuiz = async () => {
    if (!quizId || !courseId) return;

    setIsDeleting(true);
    try {
      // Import quizApi
      const { quizApi } = await import('../services/api');
      await quizApi.deleteQuiz(quizId);

      showNotification('Learning object deleted successfully', 'success');
      setShowDeleteConfirm(false);

      // Notify CourseView to refresh its data
      publish('quiz-deleted', { quizId, courseId });

      // Navigate back to course page
      navigate(`/course/${courseId}`);
    } catch (err: unknown) {
      console.error('Failed to delete quiz:', err);
      showNotification(err instanceof Error ? err.message : 'Failed to delete quiz', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveName = async () => {
    const trimmed = editedName.trim();
    if (!trimmed || trimmed === currentQuiz?.name) {
      setIsEditingName(false);
      return;
    }
    try {
      await dispatch(updateQuiz({ id: quizId!, updates: { name: trimmed } })).unwrap();
      publish('quiz-renamed', { quizId, name: trimmed });
    } catch (err) {
      showNotification('Failed to rename learning object', 'error');
    }
    setIsEditingName(false);
  };

  const questionCount = savedQuestions?.length ?? currentQuiz.questions?.length ?? 0;
  const questionCountLabel = `${questionCount} question${questionCount === 1 ? '' : 's'}`;
  const readyAssignedCount = assignedMaterials.filter(id => materials.some(material => material._id === id && material.processingStatus === 'completed')).length;
  const failedAssignedCount = assignedMaterials.filter(id => materials.some(material => material._id === id && material.processingStatus === 'failed')).length;
  const materialsReady = assignedMaterials.length > 0 && readyAssignedCount === assignedMaterials.length;

  const canProceed = (tab: TabType) => {
    switch (tab) {
      case 'objectives':
        return assignedMaterials.length > 0 || learningObjectives.length > 0;
      case 'generation':
        return assignedMaterials.length > 0 && learningObjectives.length > 0;
      case 'coverage':
        return assignedMaterials.length > 0 && learningObjectives.length > 0;
      case 'review':
        return questionCount > 0 || (assignedMaterials.length > 0 && learningObjectives.length > 0);
      case 'preview':
        return questionCount > 0;
      default:
        return true;
    }
  };

  const handleTabChange = (tab: TabType) => {
    if (!canProceed(tab)) return;
    if (tab === 'coverage') {
      coverageScrollPositionRef.current = window.scrollY;
    } else {
      setLastWorkflowTab(tab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setActiveTab(tab);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', tab);
    if (tab !== 'review') nextParams.delete('questionId');
    setSearchParams(nextParams);
  };

  const workflowSteps: WorkflowStep[] = [
    {
      id: 'materials',
      label: 'Sources',
      state: materialsReady ? 'complete' : failedAssignedCount > 0 ? 'attention' : 'available'
    },
    {
      id: 'objectives',
      label: 'Objectives',
      state: learningObjectives.length > 0 ? 'complete' : assignedMaterials.length > 0 ? 'available' : 'blocked',
      disabled: !canProceed('objectives')
    },
    {
      id: 'generation',
      label: 'Generate',
      state: questionCount > 0 ? 'complete' : canProceed('generation') ? 'available' : 'blocked',
      disabled: !canProceed('generation')
    },
    {
      id: 'review',
      label: 'Review',
      state: questionCount > 0 && currentQuiz.progress?.reviewCompleted
        ? 'complete'
        : questionCount > 0
          ? 'attention'
          : canProceed('review') ? 'available' : 'blocked',
      disabled: !canProceed('review')
    },
    {
      id: 'preview',
      label: 'Preview',
      state: questionCount > 0 ? 'available' : 'blocked',
      disabled: !canProceed('preview')
    }
  ];

  const hasReviewContext = activeTab === 'review' && questionCount > 0;
  const getWorkflowTabId = (stepId: string) => `${WORKFLOW_TAB_PREFIX}-tab-${stepId}`;
  // Review and Preview share one panel (ReviewEdit switches mode).
  const getWorkflowPanelId = (stepId: string) =>
    `${WORKFLOW_TAB_PREFIX}-panel-${stepId === 'preview' ? 'review' : stepId}`;
  const tabPanelProps = (stepId: WorkflowTab) => ({
    role: 'tabpanel' as const,
    id: getWorkflowPanelId(stepId),
    'aria-labelledby': getWorkflowTabId(stepId === 'review' && activeTab === 'preview' ? 'preview' : stepId)
  });

  const activeWorkflowStep = activeTab === 'coverage' ? lastWorkflowTab : activeTab;
  const coverageRefreshKey = learningObjectives
    .map(objective => `${objective._id}:${objective.text}`)
    .join('|');
  const assignedMaterialReadiness = assignedMaterials.map(materialId => {
    const material = materials.find(candidate => candidate._id === materialId);
    return {
      id: materialId,
      name: material?.name || 'Assigned material',
      processingStatus: material?.processingStatus || 'processing' as const,
      processingError: material?.processingError?.message
    };
  });

  return (
      <div className="quiz-view quiz-view-workspace">
        <div className="quiz-header">
          <div className="quiz-header-nav">
            <button className="btn btn-ghost quiz-back-button" onClick={() => navigate(`/course/${courseId}`)}>
              <ArrowLeft size={16} />
              Back to Course
            </button>
          </div>
          <div className="quiz-heading">
            <div className="quiz-heading-content">
              <div className="quiz-title-row">
                {isEditingName ? (
                  <input
                    className="quiz-title-input"
                    value={editedName}
                    onChange={e => setEditedName(e.target.value)}
                    onBlur={handleSaveName}
                    onKeyDown={e => {
                      if (e.key === 'Enter') handleSaveName();
                      if (e.key === 'Escape') { setIsEditingName(false); setEditedName(currentQuiz.name); }
                    }}
                    autoFocus
                  />
                ) : (
                  <>
                    <h1>{currentQuiz.name}</h1>
                    <button
                      className="btn btn-ghost quiz-edit-name-btn"
                      onClick={() => { setIsEditingName(true); setEditedName(currentQuiz.name); }}
                      title="Rename"
                    >
                      <Pencil size={15} />
                    </button>
                  </>
                )}
              </div>
              <p className="quiz-description">
                {(typeof currentQuiz.folder === 'object' ? currentQuiz.folder?.name : undefined) || 'Course'} • {questionCountLabel}
              </p>
            </div>
            <div className="quiz-heading-actions">
              {hasReviewContext && (
                <button type="button" className="btn btn-ghost" aria-expanded={showWorkspaceContext} aria-controls="quiz-workspace-context" onClick={() => setShowWorkspaceContext(open => !open)}>
                  {showWorkspaceContext ? 'Hide context' : 'Show context'}
                </button>
              )}
              {activeTab === 'coverage' ? (
                <button className="btn btn-ghost" onClick={() => handleTabChange(lastWorkflowTab)}>
                  Return to {workflowSteps.find(step => step.id === lastWorkflowTab)?.label}
                  <ArrowRight size={16} />
                </button>
              ) : (
                <button
                  className="btn btn-ghost"
                  onClick={() => handleTabChange('coverage')}
                  disabled={!canProceed('coverage')}
                  title={canProceed('coverage') ? 'Open Coverage Map' : 'Create learning objectives before opening Coverage Map'}
                >
                  <Map size={16} />
                  Coverage Map
                </button>
              )}
              <div
                className="quiz-more-actions"
                ref={quizActionsRef}
                onBlur={event => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setShowQuizActions(false);
                }}
                onKeyDown={event => {
                  if (showQuizActions && event.key === 'Escape') {
                    event.stopPropagation();
                    setShowQuizActions(false);
                    quizActionsTriggerRef.current?.focus();
                  }
                }}
              >
                <button
                  ref={quizActionsTriggerRef}
                  className="btn btn-ghost quiz-more-trigger"
                  aria-label="More Quiz actions"
                  title="More Quiz actions"
                  aria-expanded={showQuizActions}
                  aria-controls={quizActionsId}
                  disabled={isDeleting}
                  onClick={() => setShowQuizActions(open => !open)}
                >
                  <MoreHorizontal size={18} />
                </button>
                {showQuizActions && (
                  <div id={quizActionsId} className="quiz-actions-panel">
                    <button className="btn btn-ghost quiz-delete-action" onClick={() => {
                      setShowQuizActions(false);
                      quizActionsTriggerRef.current?.focus();
                      setShowDeleteConfirm(true);
                    }}>
                      <Trash2 size={16} />
                      Delete {currentQuiz.name}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className={hasReviewContext && showWorkspaceContext ? 'quiz-workspace quiz-workspace-with-context' : 'quiz-workspace'}>
        <WorkflowTabs
          steps={workflowSteps}
          selectedStepId={activeTab === 'coverage' ? null : activeTab}
          ariaLabel="Quiz creation steps"
          getTabId={getWorkflowTabId}
          getPanelId={getWorkflowPanelId}
          onStepSelect={(stepId) => handleTabChange(stepId as WorkflowTab)}
        />

        <div className="quiz-content">
          {/* Keep all components mounted, use CSS to show/hide */}
          <div {...tabPanelProps('materials')} style={{ display: activeTab === 'materials' ? 'block' : 'none' }}>
            <MaterialAssignment
                courseId={courseId!}
                assignedMaterials={assignedMaterials}
                onAssignedMaterialsChange={(materialIds) => {
                  setAssignedMaterials(materialIds);
                  // Update backend whenever materials change (assign or unassign)
                  if (currentQuiz) {
                    dispatch(assignMaterials({ id: currentQuiz._id, materialIds }));
                  }
                }}
                courseMaterials={materials}
                onNavigateNext={() => {
                  handleTabChange('objectives');
                  setTimeout(() => {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }, 100);
                }}
            />
          </div>

          <div {...tabPanelProps('objectives')} style={{ display: activeTab === 'objectives' ? 'block' : 'none' }}>
            <LearningObjectives
                assignedMaterials={assignedMaterials}
                materialReadiness={assignedMaterialReadiness}
                objectives={learningObjectives}
                onObjectivesChange={setLearningObjectives}
                quizId={quizId!}
                onNavigateNext={() => {
                  handleTabChange('generation');
                  setTimeout(() => {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }, 100);
                }}
            />
          </div>

          <div style={{ display: activeTab === 'coverage' ? 'block' : 'none' }}>
            <CoverageMapPanel
              quizId={quizId!}
              refreshKey={coverageRefreshKey}
              isActive={activeTab === 'coverage'}
              canBuild={learningObjectives.length > 0}
              onNavigateToGeneration={() => handleTabChange('generation')}
            />
          </div>

          <div {...tabPanelProps('generation')} style={{ display: activeTab === 'generation' ? 'block' : 'none' }}>
            <QuestionGeneration
                key={quizId}
                isActive={activeTab === 'generation'}
                learningObjectives={learningObjectives}
                assignedMaterials={assignedMaterials}
                quizId={quizId!}
                courseId={courseId}
                onPreview={() => handleTabChange('preview')}
                onQuestionsGenerated={() => handleTabChange('review')}
            />
          </div>

          <div {...tabPanelProps('review')} style={{ display: activeTab === 'review' || activeTab === 'preview' ? 'block' : 'none' }}>
            <ReviewEdit
                quizId={quizId!}
                learningObjectives={learningObjectives}
                workflowMode={activeTab === 'preview' ? 'preview-export' : 'review'}
            />
          </div>
        </div>
        {hasReviewContext && (
          <aside id="quiz-workspace-context" className="card quiz-workspace-context" hidden={!showWorkspaceContext}>
                <h2 className="card-title">Questions ({questionCount})</h2>
                <div className="quiz-context-questions">
                  {savedQuestions?.map((question, index) => (
                    <button
                      key={question._id}
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => {
                        const next = new URLSearchParams(searchParams);
                        next.set('questionId', question._id);
                        setSearchParams(next, { replace: true });
                        if (searchParams.get('questionId') === question._id) {
                          document.getElementById(`question-${question._id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }
                      }}
                    >
                      Question {index + 1}
                    </button>
                  ))}
                </div>
          </aside>
        )}
        </div>

        {/* Delete Confirmation Modal */}
        {showDeleteConfirm && (
          <div className="modal-overlay" onClick={() => setShowDeleteConfirm(false)}>
            <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ padding: '24px' }}>
              <h2 style={{ marginTop: 0 }}>Delete Learning Object?</h2>
              <p>
                Are you sure you want to delete <strong>{currentQuiz.name}</strong>?
                This will permanently delete all questions and learning objectives associated with this learning object.
              </p>
              <div className="modal-actions">
                <button
                  className="btn btn-ghost"
                  onClick={() => setShowDeleteConfirm(false)}
                  disabled={isDeleting}
                >
                  Cancel
                </button>
                <button
                  className="btn btn-danger"
                  onClick={handleDeleteQuiz}
                  disabled={isDeleting}
                >
                  {isDeleting ? 'Deleting...' : `Delete ${currentQuiz.name}`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
  );
};

export default QuizView;
