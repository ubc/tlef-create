// src/components/QuestionGeneration.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import QuestionGeneration from './generation';
import planSlice from '../store/slices/planSlice';
import appSlice from '../store/slices/appSlice';
import questionSlice, { setQuestionsForQuiz, setQuestionsGenerating } from '../store/slices/questionSlice';
import { quizApi, questionsApi, plansApi, materialsApi, type Question } from '../services/api';

const dialogMocks = vi.hoisted(() => ({ confirm: vi.fn(), notify: vi.fn() }));
vi.mock('./system-dialog/SystemDialogProvider', () => ({ useSystemDialog: () => ({ showConfirm: dialogMocks.confirm }) }));

// Mock the API module
vi.mock('../services/api', () => ({
  ApiError: class ApiError extends Error {
    status: number;
    code?: string;
    details?: Record<string, unknown>;

    constructor(message: string, status: number, code?: string, details?: Record<string, unknown>) {
      super(message);
      this.status = status;
      this.code = code;
      this.details = details;
    }
  },
  questionsApi: {
    generateFromPlanStream: vi.fn(),
    listGenerationJobs: vi.fn().mockResolvedValue([]),
    getGenerationJob: vi.fn(),
    stopQuestionGeneration: vi.fn(),
    startQuestionGeneration: vi.fn().mockImplementation(async (_quiz, sessionId, configs, options) => ({ success: true, sessionId, job: {
      requestId: options.requestId, jobId: options.requestId, quizId: _quiz, sessionId,
      status: 'running', mode: options.mode, totalQuestions: configs.length, completedQuestions: 0, questionIds: [], items: []
    } })),
    getQuestions: vi.fn().mockResolvedValue({ questions: [] }),
    deleteQuestion: vi.fn(),
    checkGenerationReadiness: vi.fn().mockResolvedValue({ ready: true }),
  },
  plansApi: {
    generatePlan: vi.fn(),
    approvePlan: vi.fn(),
    generateAIPlan: vi.fn().mockResolvedValue({ planItems: [] }),
  },
  materialsApi: { listImages: vi.fn(), extractImages: vi.fn(), getImageUrl: (materialId: string, imageId: string) => `/api/create/materials/${materialId}/images/${imageId}` },
  quizApi: {
    getQuiz: vi.fn().mockResolvedValue({
      quiz: {
        _id: 'test-quiz-id',
        settings: {
          pedagogicalApproach: 'support',
          questionsPerObjective: 3,
          questionTypes: [],
          difficulty: 'moderate'
        }
      }
    }),
    updateQuiz: vi.fn().mockResolvedValue({}),
  },
}));

// Mock the hooks
vi.mock('../hooks/usePubSub', () => ({
  usePubSub: () => ({
    showNotification: dialogMocks.notify,
    subscribe: vi.fn().mockReturnValue('mock-token'),
    unsubscribe: vi.fn(),
    publish: vi.fn(),
  }),
}));

vi.mock('../hooks/useSSE', () => ({
  useSSE: vi.fn(() => ({
    connectionStatus: 'disconnected',
    isConnected: false,
    error: null,
    disconnect: vi.fn(),
  })),
}));

Object.defineProperty(Element.prototype, 'scrollIntoView', {
  configurable: true,
  value: vi.fn(),
});

const createTestStore = () => configureStore({
  reducer: { plan: planSlice, app: appSlice, question: questionSlice }
});

describe('QuestionGeneration Component - Redux Integration', () => {
  let store: ReturnType<typeof createTestStore>;
  let dispatchSpy: MockInstance<typeof store.dispatch>;
  const originalFetch = global.fetch;

  beforeEach(() => {
    dialogMocks.confirm.mockReset().mockResolvedValue(false);
    store = createTestStore();

    dispatchSpy = vi.spyOn(store, 'dispatch');

    // Mock fetch for streaming generation - must include ok: true
    global.fetch = vi.fn(async () => new Response(
      JSON.stringify({ success: true, sessionId: 'test-session' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ));
  });

  afterEach(() => {
    vi.clearAllMocks();
    global.fetch = originalFetch;
  });

  const defaultProps = {
    learningObjectives: [
      { _id: 'lo-1', text: 'Understand basic concepts', order: 0 },
      { _id: 'lo-2', text: 'Apply advanced techniques', order: 1 },
    ],
    assignedMaterials: ['material1', 'material2'],
    quizId: 'test-quiz-123',
    onPreview: vi.fn(),
  };

  async function startManualPlan() {
    const generate = await screen.findByRole('button', { name: 'Generate 6 Questions' });
    await waitFor(() => expect(generate).toBeEnabled());
    return generate;
  }

  it('turns AI review off only when requested for the new batch', async () => {
    render(<Provider store={store}><QuestionGeneration {...defaultProps} /></Provider>);
    const generate = await startManualPlan();
    const review = screen.getByRole('switch', { name: 'AI review' });
    expect(review).toBeChecked();
    fireEvent.click(review);
    expect(review).not.toBeChecked();
    fireEvent.click(generate);
    await waitFor(() => expect(questionsApi.startQuestionGeneration).toHaveBeenCalledWith(
      defaultProps.quizId, expect.any(String), expect.any(Array), expect.objectContaining({ skipAiReview: true })
    ));
  });

  it('keeps the optional AI review switch enabled when the plan contains Audio', async () => {
    vi.mocked(quizApi.getQuiz).mockResolvedValueOnce({ quiz: { _id: defaultProps.quizId, settings: {
      planMode: 'manual', targetFormat: 'standalone',
      planItems: [{ type: 'audio', count: 1, learningObjective: 'lo-1' }]
    } } } as never);
    render(<Provider store={store}><QuestionGeneration {...defaultProps} /></Provider>);
    const generate = await screen.findByRole('button', { name: 'Generate 1 Question' });
    const review = screen.getByRole('switch', { name: 'AI review' });
    expect(review).toBeEnabled();
    fireEvent.click(review);
    expect(review).not.toBeChecked();
    expect(review).toHaveAccessibleDescription(expect.stringContaining('required checks'));
    fireEvent.click(generate);
    await waitFor(() => expect(questionsApi.startQuestionGeneration).toHaveBeenCalledWith(
      defaultProps.quizId, expect.any(String), [expect.objectContaining({ questionType: 'audio' })],
      expect.objectContaining({ skipAiReview: true })
    ));
  });

  it('exits the progress view when the server confirms a running task stopped', async () => {
    const running = {
      requestId: 'running-request-id', jobId: 'running-job-id', quizId: defaultProps.quizId,
      sessionId: 'running-session-id', status: 'running' as const, mode: 'append' as const,
      totalQuestions: 1, completedQuestions: 0, failedQuestions: 0, questionIds: [], items: [],
      createdAt: '', updatedAt: ''
    };
    vi.mocked(questionsApi.listGenerationJobs).mockResolvedValueOnce([running]);
    vi.mocked(questionsApi.stopQuestionGeneration).mockResolvedValueOnce({
      ...running, status: 'interrupted', message: 'Generation stopped. Your saved questions are still available.'
    });
    render(<Provider store={store}><QuestionGeneration {...defaultProps} /></Provider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Stop generation' }));
    await screen.findByText('Generation stopped. Your saved questions are still available.');
    expect(questionsApi.stopQuestionGeneration).toHaveBeenCalledWith(running.requestId);
    expect(screen.queryByText('Generating Questions in Real-time')).not.toBeInTheDocument();
  });

  it('retries a recovered failed batch with its original review setting and unchanged Blueprint', async () => {
    const requestId = 'previous-question-request';
    vi.mocked(quizApi.getQuiz).mockResolvedValueOnce({ quiz: { _id: defaultProps.quizId, settings: {
      planMode: 'manual', targetFormat: 'column', planItems: [
        { type: 'h5p-summary', count: 1, learningObjective: 'lo-1' },
        { type: 'questionnaire', count: 1, learningObjective: 'lo-2' }
      ]
    } } } as Awaited<ReturnType<typeof quizApi.getQuiz>>);
    vi.mocked(questionsApi.listGenerationJobs).mockResolvedValueOnce([{
      requestId, jobId: 'failed-job', quizId: defaultProps.quizId, sessionId: 'failed-session',
      status: 'failed', mode: 'append', skipAiReview: true, totalQuestions: 2, completedQuestions: 1, failedQuestions: 1,
      questionIds: [], items: [
        { index: 0, questionId: 'question-1', status: 'ready' },
        { index: 1, questionId: 'question-2', status: 'failed', message: 'The draft did not follow the instructions.' }
      ],
      createdAt: '2026-11-06T01:53:53Z', updatedAt: '2026-11-06T01:53:56Z'
    }]);

    render(<Provider store={store}><QuestionGeneration {...defaultProps} /></Provider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry unfinished questions' }));

    await waitFor(() => expect(questionsApi.startQuestionGeneration).toHaveBeenCalledWith(
      defaultProps.quizId, expect.any(String),
      [expect.objectContaining({ questionType: 'h5p-summary' }), expect.objectContaining({ questionType: 'questionnaire' })],
      expect.objectContaining({ mode: 'append', retryFromRequestId: requestId, skipAiReview: true })
    ));
    expect(quizApi.updateQuiz).not.toHaveBeenCalled();
  });

  it('restores, saves and generates from the same extracted image pointer without storing preview metadata', async () => {
    const pointer = { materialId: 'abcdef123456789012345678', imageId: 'mi_' + '1'.repeat(32), sha256: 'a'.repeat(64) };
    const imageQuiz = { quiz: { _id: defaultProps.quizId, materials: [{ _id: pointer.materialId, name: 'Synthetic diagram', type: 'pdf' }], settings: {
      planMode: 'manual', targetFormat: 'column', deliveryTarget: 'h5p-package',
      planItems: [{ type: 'multiple-choice', learningObjective: 'lo-1', count: 1, selectionMode: 'single',
        materialImage: { ...pointer, dataUrl: 'data:private-not-persisted', filePath: '/private/not-persisted' } }]
    } } };
    vi.mocked(quizApi.getQuiz).mockResolvedValueOnce(imageQuiz as never).mockResolvedValueOnce(imageQuiz as never);
    vi.mocked(materialsApi.listImages).mockResolvedValueOnce({ images: [{ ...pointer, materialName: 'Synthetic diagram', sourceKind: 'pdf-page-render', pageNumber: 2,
      caption: '', context: '', mimeType: 'image/png', width: 100, height: 100, byteSize: 1000, sourceReference: { materialId: pointer.materialId } }], extraction: null });
    render(<Provider store={store}><QuestionGeneration {...defaultProps} assignedMaterials={[pointer.materialId]} /></Provider>);
    expect(await screen.findByRole('radio', { name: 'Synthetic diagram: PDF page 2' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.change(screen.getByPlaceholderText('Specific concept, skill, misconception, or scenario'), { target: { value: 'Compare the visible branches' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Plan' }));
    await waitFor(() => expect(quizApi.updateQuiz).toHaveBeenCalledOnce());
    expect(vi.mocked(quizApi.updateQuiz).mock.calls[0][1].settings?.planItems?.[0].materialImage).toEqual(pointer);
    expect(JSON.stringify(vi.mocked(quizApi.updateQuiz).mock.calls[0][1])).not.toContain('not-persisted');
    const generate = screen.getByRole('button', { name: 'Generate 1 Question' }); await waitFor(() => expect(generate).toBeEnabled()); fireEvent.click(generate);
    await waitFor(() => expect(questionsApi.startQuestionGeneration).toHaveBeenCalledOnce());
    expect(vi.mocked(questionsApi.checkGenerationReadiness).mock.calls[0][1][0]).toMatchObject({ questionType: 'multiple-choice', selectionMode: 'single', materialImage: pointer });
    expect(vi.mocked(questionsApi.startQuestionGeneration).mock.calls[0][2][0]).toMatchObject({ questionType: 'multiple-choice', selectionMode: 'single', materialImage: pointer });
  });

  it('blocks generation after enabling image mode until an available image is selected', async () => {
    const materialId = 'abcdef123456789012345678';
    const imageQuiz = { quiz: { _id: defaultProps.quizId, materials: [materialId], settings: { planMode: 'manual', targetFormat: 'column',
      planItems: [{ type: 'multiple-choice', learningObjective: 'lo-1', count: 1, selectionMode: 'single' }] } } };
    vi.mocked(quizApi.getQuiz).mockResolvedValueOnce(imageQuiz as never).mockResolvedValueOnce(imageQuiz as never);
    vi.mocked(materialsApi.listImages).mockResolvedValueOnce({ images: [], extraction: null });
    render(<Provider store={store}><QuestionGeneration {...defaultProps} assignedMaterials={[materialId]} /></Provider>);
    const checkbox = await screen.findByRole('checkbox', { name: 'Use material image' }); fireEvent.click(checkbox);
    await screen.findByText('Choose an image before saving or generating.');
    expect(screen.getByRole('button', { name: 'Generate 1 Question' })).toBeDisabled();
    expect(questionsApi.startQuestionGeneration).not.toHaveBeenCalled(); expect(quizApi.updateQuiz).not.toHaveBeenCalled();
    fireEvent.click(checkbox); await waitFor(() => expect(screen.getByRole('button', { name: 'Generate 1 Question' })).toBeEnabled());
  });

  it('rejects an automatic AR template row with actionable Manual Mode guidance and keeps the existing plan', async () => {
    vi.mocked(quizApi.getQuiz).mockResolvedValueOnce({ quiz: { _id: defaultProps.quizId, settings: {
      planMode: 'ai-auto', targetFormat: 'standalone', deliveryTarget: 'h5p-package',
      aiConfig: { approach: 'support', totalQuestions: 1, autoRecommendTotalQuestions: false },
      planItems: [{ type: 'crossword', learningObjective: 'lo-1', count: 1, difficulty: 'moderate' }]
    } } } as never);
    vi.mocked(plansApi.generateAIPlan).mockResolvedValueOnce({ planItems: [{ type: 'ar-scavenger', learningObjectiveIndex: 0, count: 1 }] } as never);
    render(<Provider store={store}><QuestionGeneration {...defaultProps} learningObjectives={defaultProps.learningObjectives.slice(0, 1)} /></Provider>);
    const generate = await screen.findByRole('button', { name: 'Generate Plan', exact: true });
    await waitFor(() => expect(generate).toBeEnabled()); fireEvent.click(generate);
    await waitFor(() => expect(dialogMocks.notify).toHaveBeenCalledWith('error', expect.any(String), expect.stringContaining('Use Manual Mode to select the activity type and its saved template, then generate questions')));
    expect(screen.getByText('Crossword')).toBeInTheDocument();
    expect(questionsApi.startQuestionGeneration).not.toHaveBeenCalled();
  });

  it('should dispatch setQuestionsGenerating(true) when generation starts', async () => {
    render(
      <Provider store={store}>
        <QuestionGeneration {...defaultProps} />
      </Provider>
    );

    const generateButton = await startManualPlan();
    expect(generateButton).toBeTruthy();

    // Act - click generate button
    fireEvent.click(generateButton);

    // Assert - check if setQuestionsGenerating was dispatched with true
    await waitFor(() => {
      const actions = dispatchSpy.mock.calls.map(([action]) => action);
      const setQuestionsGeneratingAction = actions.find(
        setQuestionsGenerating.match
      );

      expect(setQuestionsGeneratingAction).toBeDefined();
      expect(setQuestionsGeneratingAction.payload.generating).toBe(true);
      expect(setQuestionsGeneratingAction.payload.quizId).toBe('test-quiz-123');
    });
  });

  it('should dispatch setQuestionsGenerating(false) when the server explicitly refuses generation', async () => {
    vi.mocked(questionsApi.startQuestionGeneration).mockRejectedValueOnce(Object.assign(new Error('Request refused'), { status: 400 }));

    render(
      <Provider store={store}>
        <QuestionGeneration {...defaultProps} />
      </Provider>
    );

    const generateButton = await startManualPlan();

    // Act - click generate button
    fireEvent.click(generateButton);

    // Assert - check if setQuestionsGenerating was dispatched with false after error
    await waitFor(() => {
      const actions = dispatchSpy.mock.calls.map(([action]) => action);
      const setQuestionsGeneratingActions = actions.filter(
        setQuestionsGenerating.match
      );

      // Should have dispatched true then false
      const hasTrueAction = setQuestionsGeneratingActions.some(
        action => action.payload.generating === true
      );
      const hasFalseAction = setQuestionsGeneratingActions.some(
        action => action.payload.generating === false
      );
      expect(hasTrueAction).toBe(true);
      expect(hasFalseAction).toBe(true);
    }, { timeout: 3000 });
  });

  it('shows setup and the editable Question Plan together in the original Manual Mode', async () => {
    render(<Provider store={store}><QuestionGeneration {...defaultProps} /></Provider>);
    await startManualPlan();

    expect(screen.getByRole('radio', { name: 'SUPPORT' })).toBeChecked();
    expect(screen.getByRole('heading', { name: 'Question Plan' })).toBeVisible();
    expect(screen.getByText('Total Questions:', { exact: true }).parentElement).toHaveTextContent('Total Questions: 6');
    expect(screen.getByRole('button', { name: 'Plan Saved', exact: true })).toBeDisabled();
    expect(quizApi.updateQuiz).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Add Row' }));
    expect(screen.getByRole('button', { name: 'Generate 7 Questions' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Save Plan' })).toBeEnabled();
  });

  it('clears all rows and restores the saved empty plan without recreating defaults', async () => {
    const quiz = { _id: defaultProps.quizId, settings: {
      planMode: 'manual', targetFormat: 'standalone',
      planItems: [
        { type: 'sort-paragraphs', count: 1, learningObjective: 'lo-1' },
        { type: 'find-the-words', count: 1, learningObjective: 'lo-2' }
      ]
    } };
    const clearedQuiz = { ...quiz, settings: { ...quiz.settings, planItems: [], planCleared: true } };
    vi.mocked(quizApi.getQuiz).mockResolvedValueOnce({ quiz } as never).mockResolvedValueOnce({ quiz: clearedQuiz } as never);
    vi.mocked(quizApi.updateQuiz).mockResolvedValueOnce({ quiz: clearedQuiz } as never);

    const first = render(<Provider store={store}><QuestionGeneration {...defaultProps} /></Provider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Clear all rows' }));
    expect(screen.getByText('No rows in this plan.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Generate 2 Questions' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save Plan' }));
    await screen.findByRole('button', { name: 'Plan Saved' });
    expect(vi.mocked(quizApi.updateQuiz).mock.calls[0][1].settings).toMatchObject({ planItems: [], planCleared: true });
    expect(questionsApi.deleteQuestion).not.toHaveBeenCalled();
    first.unmount();

    render(<Provider store={store}><QuestionGeneration {...defaultProps} /></Provider>);
    await screen.findByRole('button', { name: 'Plan Saved' });
    expect(screen.getByText('No rows in this plan.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Add Row' })).toBeEnabled();
  });

  it('adds and generates multiple Standalone activities in one plan', async () => {
    vi.mocked(quizApi.getQuiz).mockResolvedValueOnce({ quiz: { _id: defaultProps.quizId, settings: {
      planMode: 'manual', targetFormat: 'standalone',
      planItems: [{ type: 'sort-paragraphs', count: 1, learningObjective: 'lo-1' }]
    } } } as never);
    render(<Provider store={store}><QuestionGeneration {...defaultProps} /></Provider>);
    await screen.findByRole('button', { name: 'Generate 1 Question' });
    fireEvent.click(screen.getByRole('button', { name: 'Add Row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate 2 Questions' }));

    await waitFor(() => expect(questionsApi.startQuestionGeneration).toHaveBeenCalledOnce());
    expect(vi.mocked(quizApi.updateQuiz).mock.calls[0][1].settings).toMatchObject({
      targetFormat: 'standalone',
      planItems: [{ count: 1, type: 'sort-paragraphs' }, { count: 1 }]
    });
    expect(vi.mocked(questionsApi.startQuestionGeneration).mock.calls[0][2]).toHaveLength(2);
  });

  it('saves only current Blueprint fields and omits blank optional values', async () => {
    vi.mocked(quizApi.getQuiz).mockResolvedValueOnce({
      quiz: {
        _id: defaultProps.quizId,
        settings: {
          pedagogicalApproach: 'support',
          questionsPerObjective: 3,
          questionTypes: [],
          difficulty: 'moderate',
          planMode: 'ai-auto',
          deliveryTarget: 'h5p-package',
          targetFormat: 'question-set',
          planItems: [{
            type: 'multiple-choice',
            learningObjective: 'lo-1',
            count: 1,
            pedagogicalIntent: '' as never,
            bloomLevel: '' as never,
            difficulty: '' as never,
            focusArea: ' ',
            rationale: ' ',
            selectionMode: 'single'
          }],
          aiConfig: {
            totalQuestions: 1,
            approach: 'support',
            additionalInstructions: ''
          }
        }
      }
    } as never);
    vi.mocked(quizApi.updateQuiz).mockResolvedValueOnce({
      quiz: { _id: defaultProps.quizId, settings: {} }
    } as never);

    render(<Provider store={store}><QuestionGeneration {...defaultProps} /></Provider>);
    fireEvent.change(await screen.findByPlaceholderText('Specific concept, skill, misconception, or scenario'), {
      target: { value: '  cell structure  ' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Plan' }));

    await waitFor(() => expect(quizApi.updateQuiz).toHaveBeenCalledOnce());
    const update = vi.mocked(quizApi.updateQuiz).mock.calls[0][1];
    expect(update.settings).not.toHaveProperty('pedagogicalApproach');
    expect(update.settings?.planItems?.[0]).toEqual({
      type: 'multiple-choice',
      learningObjective: 'lo-1',
      count: 1,
      difficulty: 'moderate',
      focusArea: 'cell structure',
      useCustomPromptOnly: false,
      selectionMode: 'single'
    });
    expect(quizApi.getQuiz).toHaveBeenCalledOnce();
  });

  it('reconciles the Question Plan with the current Redux questions when returning from results', async () => {
    const existingQuestion = {
      _id: 'question-1',
      quiz: defaultProps.quizId,
      learningObjective: 'lo-1',
      type: 'multiple-choice',
      difficulty: 'moderate',
      questionText: 'Current question',
      content: { selectionMode: 'single' },
      correctAnswer: 'A',
      order: 0,
      reviewStatus: 'pending',
      createdBy: 'user-1',
      createdAt: '2026-07-27T00:00:00.000Z',
      updatedAt: '2026-07-27T00:00:00.000Z',
    } as Question;
    store.dispatch(setQuestionsForQuiz({
      quizId: defaultProps.quizId,
      questions: [existingQuestion]
    }));
    vi.mocked(quizApi.getQuiz).mockResolvedValueOnce({
      quiz: {
        _id: defaultProps.quizId,
        settings: {
          planMode: 'manual',
          targetFormat: 'interactive-book',
          deliveryTarget: 'h5p-package',
          aiConfig: { approach: 'gamify', totalQuestions: 12, additionalInstructions: 'Keep my saved teaching instructions.' },
          planItems: [{
            type: 'multiple-choice',
            learningObjective: 'lo-1',
            count: 5,
            difficulty: 'moderate',
            selectionMode: 'single'
          }]
        }
      }
    } as never);

    const { container } = render(
      <Provider store={store}>
        <QuestionGeneration {...defaultProps} />
      </Provider>
    );

    const backToPlan = await screen.findByRole('button', {
      name: 'Back to AI Plan Configuration'
    });
    expect(screen.getByRole('button', { name: 'Show Details' })).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Preview & Export' }));
    expect(defaultProps.onPreview).toHaveBeenCalledOnce();
    fireEvent.click(backToPlan);

    expect(screen.getByRole('radio', { name: 'GAMIFY' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Interactive Book', exact: true })).toBeChecked();
    expect(screen.getByLabelText('Additional Instructions (Optional)')).toHaveValue('Keep my saved teaching instructions.');
    await waitFor(() => expect(container.querySelector('.generation-setup-start')).toHaveFocus());
    expect(container.querySelector('.count-input')).toHaveValue(1);
    expect(questionsApi.deleteQuestion).not.toHaveBeenCalled();
    expect(plansApi.generateAIPlan).not.toHaveBeenCalled();
    expect(quizApi.updateQuiz).not.toHaveBeenCalled();
  });

  it('keeps unsaved purpose and layout choices when the objective props refresh', async () => {
    const view = render(<Provider store={store}><QuestionGeneration {...defaultProps} /></Provider>);
    await startManualPlan();
    fireEvent.click(screen.getByRole('radio', { name: 'ASSESS' }));
    screen.getByRole('radio', { name: 'Interactive Book', exact: true }).focus();
    fireEvent.click(screen.getByRole('radio', { name: 'Interactive Book', exact: true }));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Interactive Book', exact: true })).toBeChecked());
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Interactive Book', exact: true })).toHaveFocus());
    const loads = vi.mocked(quizApi.getQuiz).mock.calls.length;
    view.rerender(<Provider store={store}><QuestionGeneration {...defaultProps} learningObjectives={defaultProps.learningObjectives.map(lo => ({ ...lo }))} /></Provider>);
    expect(screen.getByRole('radio', { name: 'ASSESS' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Interactive Book', exact: true })).toBeChecked();
    expect(quizApi.getQuiz).toHaveBeenCalledTimes(loads);
    fireEvent.click(screen.getByRole('radio', { name: 'H5P Package', exact: true }));
    expect(screen.getByRole('radio', { name: 'Interactive Book', exact: true })).toBeChecked();
    expect(dialogMocks.confirm).not.toHaveBeenCalled();
  });

  it.each([false, true])('does not remove questions when a layout confirmation is cancelled (approve plan: %s)', async approvePlan => {
    store.dispatch(setQuestionsForQuiz({ quizId: defaultProps.quizId, questions: [{ _id: 'flashcard-1', quiz: defaultProps.quizId, learningObjective: 'lo-1', type: 'flashcard', questionText: 'Keep this card', content: {}, order: 0 } as Question] }));
    vi.mocked(quizApi.getQuiz).mockResolvedValueOnce({ quiz: { _id: defaultProps.quizId, settings: { targetFormat: 'column', planItems: [{ type: 'flashcard', learningObjective: 'lo-1', count: 1 }] } } } as never);
    render(<Provider store={store}><QuestionGeneration {...defaultProps} /></Provider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Back to AI Plan Configuration' }));
    await screen.findByText('Set quiz length and instructions');
    dialogMocks.confirm.mockResolvedValueOnce(approvePlan).mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole('radio', { name: 'Question Set', exact: true }));
    await waitFor(() => expect(dialogMocks.confirm).toHaveBeenCalledTimes(approvePlan ? 2 : 1));
    expect(dialogMocks.confirm.mock.calls[0][0].title).toBe('Update incompatible plan items?');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Column', exact: true })).toBeEnabled());
    expect(screen.getByRole('radio', { name: 'Column', exact: true })).toBeChecked();
    expect(questionsApi.deleteQuestion).not.toHaveBeenCalled();
    expect(store.getState().question.questionsByQuiz[defaultProps.quizId]).toHaveLength(1);
  });

  it('keeps existing questions when material readiness fails before replacement', async () => {
    const oldQuestion = { _id: 'existing-1', quiz: defaultProps.quizId, type: 'multiple-choice',
      learningObjective: 'lo-1', questionText: 'Keep this question', content: {}, order: 0 } as Question;
    store.dispatch(setQuestionsForQuiz({ quizId: defaultProps.quizId, questions: [oldQuestion] }));
    vi.mocked(questionsApi.checkGenerationReadiness).mockRejectedValueOnce(new Error('Assigned materials are not ready.'));
    render(<Provider store={store}><QuestionGeneration {...defaultProps} /></Provider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Back to AI Plan Configuration' }));
    fireEvent.click(await screen.findByRole('button', { name: /Generate \d+ Questions?/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Replace Existing Questions' }));
    await waitFor(() => expect(dialogMocks.notify).toHaveBeenCalledWith(
      'error', 'Generation Failed', 'Assigned materials are not ready.'
    ));
    expect(questionsApi.deleteQuestion).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(store.getState().question.questionsByQuiz[defaultProps.quizId]).toEqual([oldQuestion]);
  });

  it('sends replacement intent without deleting or clearing the existing questions', async () => {
    const oldQuestion = { _id: 'preserved', quiz: defaultProps.quizId, type: 'multiple-choice',
      learningObjective: 'lo-1', questionText: 'Keep this until the full batch succeeds', content: {}, order: 0 } as Question;
    store.dispatch(setQuestionsForQuiz({ quizId: defaultProps.quizId, questions: [oldQuestion] }));
    render(<Provider store={store}><QuestionGeneration {...defaultProps} /></Provider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Back to AI Plan Configuration' }));
    fireEvent.click(await screen.findByRole('button', { name: /Generate \d+ Questions?/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Replace Existing Questions' }));
    await waitFor(() => expect(questionsApi.startQuestionGeneration).toHaveBeenCalledWith(
      defaultProps.quizId, expect.any(String), expect.any(Array), expect.objectContaining({ mode: 'replace', requestId: expect.any(String) })
    ));
    expect(questionsApi.deleteQuestion).not.toHaveBeenCalled();
    expect(store.getState().question.questionsByQuiz[defaultProps.quizId]).toEqual([oldQuestion]);
    expect(screen.queryByRole('button', { name: 'Stop Generation' })).not.toBeInTheDocument();
  });

  it('should clean up state on unmount during generation', async () => {
    const { unmount } = render(
      <Provider store={store}>
        <QuestionGeneration {...defaultProps} />
      </Provider>
    );

    const generateButton = await startManualPlan();

    // Act - start generation
    fireEvent.click(generateButton);

    // Wait for generation dispatch
    await waitFor(() => {
      const actions = dispatchSpy.mock.calls.map(([action]) => action);
      const hasGeneratingAction = actions.some(
        action => setQuestionsGenerating.match(action) && action.payload.generating === true
      );
      expect(hasGeneratingAction).toBe(true);
    });

    // Unmount component
    unmount();

    // No error should occur during unmount
    expect(true).toBe(true);
  });
});
