// src/components/LearningObjectives.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import LearningObjectives from './LearningObjectives';
import planSlice from '../store/slices/planSlice';
import appSlice from '../store/slices/appSlice';
import learningObjectiveSlice from '../store/slices/learningObjectiveSlice';
import questionSlice from '../store/slices/questionSlice';
import quizSlice from '../store/slices/quizSlice';
import { pubsubService, PUBSUB_EVENTS } from '../services/pubsubService';
import { objectivesApi, questionsApi, quizApi, type LearningObjective, type Question } from '../services/api';
import { completeOnboardingStep, ONBOARDING_STORAGE_KEY, readOnboardingState } from '../utils/onboarding';
import { useSSE } from '../hooks/useSSE';

vi.mock('../hooks/useSSE', () => ({ useSSE: vi.fn() }));

const dialogMocks = vi.hoisted(() => ({
  showAlert: vi.fn(),
  showConfirm: vi.fn()
}));

vi.mock('./system-dialog/SystemDialogProvider', () => ({
  useSystemDialog: () => dialogMocks
}));

// Mock the usePubSub hook
const mockShowNotification = vi.fn();
const mockPublish = vi.fn();
const mockSubscribe = vi.fn((event: string, callback: (payload: unknown) => void) => {
  // Return a mock token
  void callback;
  return `mock-token-${event}`;
});

vi.mock('../hooks/usePubSub', () => ({
  usePubSub: () => ({
    showNotification: mockShowNotification,
    subscribe: mockSubscribe,
    publish: mockPublish,
  }),
}));

Object.defineProperty(Element.prototype, 'scrollIntoView', {
  configurable: true,
  value: vi.fn(),
});

describe('LearningObjectives Component - Redux State Subscription', () => {
  let store: ReturnType<typeof configureStore>;

  const defaultProps = {
    assignedMaterials: ['material1', 'material2'],
    objectives: ['Objective 1', 'Objective 2'],
    onObjectivesChange: vi.fn(),
    quizId: 'test-quiz-123',
    onNavigateNext: vi.fn(),
  };

  beforeEach(() => {
    // Create a test store
    store = configureStore({
      reducer: {
        plan: planSlice,
        app: appSlice,
        learningObjective: learningObjectiveSlice,
        question: questionSlice,
        quiz: quizSlice,
      },
    });

    // Clear all mocks before each test
    vi.clearAllMocks();
    dialogMocks.showAlert.mockResolvedValue(undefined);
    dialogMocks.showConfirm.mockResolvedValue(false);
    window.localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  });

  it('fills objective cards from streamed fields, handles repair, and shows the saved result', async () => {
    const getObjectives = vi.spyOn(objectivesApi, 'getObjectives').mockResolvedValue({ objectives: [] });
    let resolveGeneration!: (value: { objectives: LearningObjective[] }) => void;
    const generate = vi.spyOn(objectivesApi, 'generateObjectives').mockReturnValue(new Promise(resolve => {
      resolveGeneration = resolve;
    }));

    try {
      render(
        <Provider store={store}>
          <LearningObjectives {...defaultProps} objectives={[]} />
        </Provider>
      );

      const generateButton = screen.getByRole('button', { name: 'Generate Complete Learning Objectives' });
      await waitFor(() => expect(generateButton).toBeEnabled());
      fireEvent.click(generateButton);

      const draftList = await screen.findByRole('region', { name: 'Learning objectives draft' });
      expect(screen.getByText('Preparing generation…')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Add Manually' })).not.toBeInTheDocument();

      const stream = vi.mocked(useSSE).mock.lastCall?.[1];
      const sendProgress = (status: string) => act(() => stream?.onQuestionProgress?.('learning-objectives', {
        questionId: 'learning-objectives',
        type: 'learning-objectives',
        status
      }));
      sendProgress('inventory-started');
      expect(screen.getByText('Reading assigned materials…')).toBeInTheDocument();
      sendProgress('inventory-complete');
      expect(screen.getByText('Organizing teaching topics…')).toBeInTheDocument();
      sendProgress('draft-started');
      expect(screen.getByText('Drafting learning objectives…')).toBeInTheDocument();

      act(() => stream?.onTextChunk?.('learning-objectives', '{"objectives":[{"title":"Source concepts","text":"Explain'));
      expect(screen.getByRole('heading', { name: 'Source concepts' })).toBeInTheDocument();
      expect(screen.queryByText('Explain')).not.toBeInTheDocument();
      act(() => stream?.onTextChunk?.('learning-objectives', ' the source concepts","subpoints":["Name one example",'));
      expect(screen.getByText('Explain the source concepts')).toBeInTheDocument();
      expect(screen.getByText('Name one example')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Edit learning objective 1' })).not.toBeInTheDocument();
      act(() => stream?.onTextChunk?.('learning-objectives', '"Compare two examples"]},{"title":"Apply the concepts"'));
      expect(screen.getByRole('heading', { name: 'Apply the concepts' })).toBeInTheDocument();

      act(() => {
        stream?.onQuestionProgress?.('learning-objectives', {
          questionId: 'learning-objectives',
          type: 'learning-objectives',
          status: 'repair-started'
        });
        stream?.onTextReset?.('learning-objectives', { reason: 'coverage-repair' });
      });
      expect(screen.getByText('Revising the draft for source coverage…')).toBeInTheDocument();
      expect(screen.queryByText('Name one example')).not.toBeInTheDocument();
      act(() => stream?.onTextChunk?.('learning-objectives', '{"objectives":[{"title":"Revised objective"}]}'));
      expect(screen.getByRole('heading', { name: 'Revised objective' })).toBeInTheDocument();

      await act(async () => resolveGeneration({
        objectives: [{
          _id: 'lo-1',
          text: 'Explain the source concepts',
          order: 0,
          generationMetadata: { isAIGenerated: true }
        }] as LearningObjective[]
      }));

      expect(await screen.findByText('Explain the source concepts')).toBeInTheDocument();
      expect(draftList).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Edit learning objective 1' })).toBeEnabled();
      expect(vi.mocked(useSSE).mock.lastCall?.[0]).toBeNull();
    } finally {
      generate.mockRestore();
      getObjectives.mockRestore();
    }
  });

  afterEach(() => {
    // Clean up after each test
    vi.clearAllMocks();
  });

  it('explains failed assigned materials and blocks AI generation until they are ready', () => {
    render(
      <Provider store={store}>
        <LearningObjectives
          {...defaultProps}
          assignedMaterials={['material-1']}
          materialReadiness={[{
            id: 'material-1',
            name: 'Lecture notes',
            processingStatus: 'failed',
            processingError: 'Failed to embed any chunks'
          }]}
          objectives={[]}
        />
      </Provider>
    );

    expect(screen.getByText('An assigned material could not be processed')).toBeInTheDocument();
    expect(screen.getByText(/Failed to embed any chunks/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generate Complete Learning Objectives' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Add Manually' }));
    expect(screen.getByRole('checkbox', { name: /Use AI to add subpoints/ })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Learning objectives to add' }), {
      target: { value: 'Explain the key concepts' }
    });
    expect(screen.getByRole('button', { name: 'Add Objective' })).toBeEnabled();
  });

  it('keeps AI instructions and manual objectives separate in the shared form', async () => {
    const getObjectives = vi.spyOn(objectivesApi, 'getObjectives').mockResolvedValue({ objectives: [] });
    const save = vi.spyOn(objectivesApi, 'saveObjectives').mockResolvedValue({
      objectives: [
        { _id: 'lo-1', text: 'Explain the key concepts', order: 0 },
        { _id: 'lo-2', text: 'Apply them to a new example', order: 1 }
      ] as LearningObjective[]
    });

    try {
      render(
        <Provider store={store}>
          <LearningObjectives {...defaultProps} objectives={[]} />
        </Provider>
      );

      fireEvent.change(screen.getByRole('textbox', { name: 'Instructions (optional)' }), {
        target: { value: 'Focus on common misconceptions.' }
      });
      fireEvent.click(screen.getByRole('button', { name: 'Add Manually' }));
      expect(screen.getAllByRole('textbox')).toHaveLength(1);
      expect(screen.queryByRole('group', { name: 'Number of learning objectives' })).not.toBeInTheDocument();
      fireEvent.change(screen.getByRole('textbox', { name: 'Learning objectives to add' }), {
        target: { value: 'Explain the key concepts\nApply them to a new example' }
      });
      fireEvent.click(screen.getByRole('button', { name: 'Add Objectives' }));

      fireEvent.click(screen.getByRole('button', { name: 'Generate with AI' }));
      expect(screen.getByRole('textbox', { name: 'Instructions (optional)' })).toHaveValue('Focus on common misconceptions.');
      fireEvent.click(screen.getByRole('button', { name: 'Add Manually' }));
      fireEvent.click(screen.getByRole('checkbox', { name: /Use AI to add subpoints/ }));
      const saveButton = screen.getByRole('button', { name: 'Save 2 Objectives' });
      await waitFor(() => expect(saveButton).toBeEnabled());
      fireEvent.click(saveButton);

      await screen.findByText('Explain the key concepts');
      expect(save).toHaveBeenCalledWith('test-quiz-123', [
        { text: 'Explain the key concepts', order: 0 },
        { text: 'Apply them to a new example', order: 1 }
      ]);
    } finally {
      save.mockRestore();
      getObjectives.mockRestore();
    }
  });

  it('should read questionsGenerating from Redux state', () => {
    // Arrange - set questionsGenerating to true in store
    store.dispatch({ 
      type: 'plan/setQuestionsGenerating', 
      payload: { generating: true, quizId: 'test-quiz-123' } 
    });

    // Act
    render(
      <Provider store={store}>
        <LearningObjectives {...defaultProps} />
      </Provider>
    );

    // Assert - check that buttons are disabled
    const addButton = screen.getByText('Add New').closest('button');
    expect(addButton).toBeDisabled();
  });

  it('should disable buttons when questionsGenerating is true', () => {
    // Arrange
    store.dispatch({ 
      type: 'plan/setQuestionsGenerating', 
      payload: { generating: true, quizId: 'test-quiz-123' } 
    });

    // Act
    render(
      <Provider store={store}>
        <LearningObjectives {...defaultProps} />
      </Provider>
    );

    // Assert - check all action buttons are disabled
    const addButton = screen.getByText('Add New').closest('button');
    const deleteAllButton = screen.getByText('Delete All').closest('button');
    const regenerateAllButton = screen.getByText('Regenerate All').closest('button');

    expect(addButton).toBeDisabled();
    expect(deleteAllButton).toBeDisabled();
    expect(regenerateAllButton).toBeDisabled();
  });

  it('should enable buttons when questionsGenerating is false', () => {
    // Arrange
    store.dispatch({ 
      type: 'plan/setQuestionsGenerating', 
      payload: { generating: false, quizId: 'test-quiz-123' } 
    });

    // Act
    render(
      <Provider store={store}>
        <LearningObjectives {...defaultProps} />
      </Provider>
    );

    // Assert - check all action buttons are enabled
    const addButton = screen.getByText('Add New').closest('button');
    const deleteAllButton = screen.getByText('Delete All').closest('button');
    const regenerateAllButton = screen.getByText('Regenerate All').closest('button');

    expect(addButton).not.toBeDisabled();
    expect(deleteAllButton).not.toBeDisabled();
    expect(regenerateAllButton).not.toBeDisabled();
  });

  it('opens a complete manual objective editor with Bloom level and custom subpoints', () => {
    render(
      <Provider store={store}>
        <LearningObjectives {...defaultProps} />
      </Provider>
    );

    fireEvent.click(screen.getByText('Add New'));

    expect(screen.getByLabelText('Learning Objective')).toBeInTheDocument();
    expect(screen.getByLabelText('Bloom Level')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Create' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Subpoint' })).toBeInTheDocument();
    expect(screen.getByText(/preserved if you later use AI Enrich/i)).toBeInTheDocument();
  });

  it('shows an individual AI Enrich action beside each saved objective', () => {
    render(
      <Provider store={store}>
        <LearningObjectives
          {...defaultProps}
          objectives={[{
            _id: 'objective-1',
            text: 'Apply Newton laws',
            order: 0,
            generationMetadata: {
              isAIGenerated: false,
              bloomLevel: 'apply',
              subpoints: ['Draw a free-body diagram']
            }
          }]}
        />
      </Provider>
    );

    const enrichButton = screen.getByRole('button', { name: 'AI enrich learning objective 1' });
    const regenerateButton = screen.getByRole('button', { name: 'Regenerate learning objective 1' });

    expect(enrichButton).toBeEnabled();
    expect(enrichButton.querySelector('.lucide-sparkles')).toBeInTheDocument();
    expect(regenerateButton.querySelector('.lucide-rotate-ccw')).toBeInTheDocument();
  });

  it('shows the AI Enrich tutorial only on the first manually added objective', () => {
    completeOnboardingStep('learning-objectives');

    render(
      <Provider store={store}>
        <LearningObjectives
          {...defaultProps}
          objectives={[
            {
              _id: 'objective-1',
              text: 'Apply Newton laws',
              order: 0,
              generationMetadata: { isAIGenerated: true }
            },
            {
              _id: 'objective-2',
              text: 'Evaluate friction models',
              order: 1,
              generationMetadata: { isAIGenerated: false }
            }
          ]}
        />
      </Provider>
    );

    expect(screen.getByRole('dialog', { name: 'Enrich one objective with AI' })).toBeInTheDocument();
    const enrichButtons = screen.getAllByRole('button', { name: /AI enrich learning objective/i });
    expect(enrichButtons).toHaveLength(1);
    expect(enrichButtons[0].parentElement).toHaveClass('is-tutorial-active');

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss tutorial' }));
    expect(readOnboardingState().completed).toContain('objective-enrichment');
  });

  it('does not show the AI Enrich tutorial when every objective was AI generated', () => {
    completeOnboardingStep('learning-objectives');

    render(
      <Provider store={store}>
        <LearningObjectives
          {...defaultProps}
          objectives={[
            {
              _id: 'objective-1',
              text: 'Apply Newton laws',
              order: 0,
              generationMetadata: { isAIGenerated: true }
            }
          ]}
        />
      </Provider>
    );

    expect(screen.queryByRole('dialog', { name: 'Enrich one objective with AI' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'AI enrich learning objective 1' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /AI Link Missing/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Regenerate learning objective 1' })).toBeEnabled();
  });

  it('asks to regenerate linked questions after an objective edit and follows the instructor choice', async () => {
    completeOnboardingStep('learning-objectives');
    completeOnboardingStep('objective-enrichment');
    const objective = { _id: 'objective-1', text: 'Analyze old evidence', order: 0 } as LearningObjective;
    const linkedQuestion = {
      _id: 'question-1',
      learningObjective: 'objective-1',
      questionText: 'Old question'
    } as Question;
    vi.spyOn(objectivesApi, 'getObjectives').mockResolvedValue({ objectives: [objective] });
    const getQuestionsSpy = vi.spyOn(questionsApi, 'getQuestions')
      .mockResolvedValue({ questions: [linkedQuestion] });
    const updateObjectiveSpy = vi.spyOn(objectivesApi, 'updateObjective')
      .mockResolvedValue({ objective: { ...objective, text: 'Analyze revised evidence' } });
    const regenerateQuestionSpy = vi.spyOn(questionsApi, 'regenerateQuestion')
      .mockResolvedValue({ question: linkedQuestion });
    dialogMocks.showConfirm.mockResolvedValueOnce(true);

    render(
      <Provider store={store}>
        <LearningObjectives {...defaultProps} objectives={[objective]} />
      </Provider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit learning objective 1' }));
    fireEvent.change(screen.getByLabelText('Learning Objective'), {
      target: { value: 'Analyze revised evidence' }
    });
    const saveButton = await screen.findByRole('button', { name: 'Save Changes' });
    await waitFor(() => expect(saveButton).toBeEnabled());
    fireEvent.click(saveButton);

    await waitFor(() => expect(updateObjectiveSpy).toHaveBeenCalled());
    await waitFor(() => expect(regenerateQuestionSpy).toHaveBeenCalledWith(
      'question-1',
      expect.stringContaining('linked learning objective was revised')
    ));
    expect(dialogMocks.showConfirm).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Regenerate linked questions?',
      description: expect.stringContaining('keep the existing questions unchanged'),
      confirmLabel: 'Regenerate questions',
      cancelLabel: 'Keep existing questions'
    }));
    expect(getQuestionsSpy).toHaveBeenCalled();
  });

  it('saves an edited objective without regenerating questions when the instructor selects Cancel', async () => {
    const objective = {
      _id: 'objective-1',
      text: 'Analyze old evidence',
      order: 0
    } as LearningObjective;
    const linkedQuestion = {
      _id: 'question-1',
      learningObjective: objective,
      questionText: 'Keep this question'
    } as Question;

    vi.spyOn(objectivesApi, 'getObjectives').mockResolvedValue({ objectives: [objective] });
    vi.spyOn(questionsApi, 'getQuestions').mockResolvedValue({ questions: [linkedQuestion] });
    const updateObjectiveSpy = vi.spyOn(objectivesApi, 'updateObjective')
      .mockResolvedValue({ objective: { ...objective, text: 'Analyze revised evidence' } });
    const regenerateQuestionSpy = vi.spyOn(questionsApi, 'regenerateQuestion')
      .mockResolvedValue({ question: linkedQuestion });
    dialogMocks.showConfirm.mockResolvedValueOnce(false);

    render(
      <Provider store={store}>
        <LearningObjectives {...defaultProps} objectives={[objective]} />
      </Provider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit learning objective 1' }));
    fireEvent.change(screen.getByLabelText('Learning Objective'), {
      target: { value: 'Analyze revised evidence' }
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(updateObjectiveSpy).toHaveBeenCalledWith(
      objective._id,
      expect.objectContaining({ text: 'Analyze revised evidence' })
    ));
    expect(dialogMocks.showConfirm).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Regenerate linked questions?',
      description: expect.stringContaining('keep the existing questions unchanged')
    }));
    expect(regenerateQuestionSpy).not.toHaveBeenCalled();
  });

  it('regenerates linked questions after a single objective is regenerated', async () => {
    const objective = {
      _id: 'objective-1',
      text: 'Analyze old evidence',
      order: 0
    } as LearningObjective;
    const regeneratedObjective = {
      ...objective,
      text: 'Evaluate revised evidence'
    };
    const linkedQuestion = {
      _id: 'question-1',
      learningObjective: objective._id,
      questionText: 'Old question'
    } as Question;

    vi.spyOn(objectivesApi, 'getObjectives').mockResolvedValue({ objectives: [objective] });
    vi.spyOn(questionsApi, 'getQuestions').mockResolvedValue({ questions: [linkedQuestion] });
    const regenerateObjectiveSpy = vi.spyOn(objectivesApi, 'regenerateSingleObjective')
      .mockResolvedValue({ objective: regeneratedObjective });
    const regenerateQuestionSpy = vi.spyOn(questionsApi, 'regenerateQuestion')
      .mockResolvedValue({ question: linkedQuestion });
    dialogMocks.showConfirm.mockResolvedValueOnce(true);

    render(
      <Provider store={store}>
        <LearningObjectives {...defaultProps} objectives={[objective]} />
      </Provider>
    );

    fireEvent.click(screen.getByRole('button', {
      name: 'Regenerate learning objective 1'
    }));
    fireEvent.click(await screen.findByRole('button', {
      name: 'Regenerate Learning Objective'
    }));

    await waitFor(() => expect(regenerateObjectiveSpy).toHaveBeenCalledWith(
      objective._id,
      undefined
    ));
    await waitFor(() => expect(regenerateQuestionSpy).toHaveBeenCalledWith(
      linkedQuestion._id,
      expect.stringContaining('linked learning objective was revised')
    ));

    expect(dialogMocks.showConfirm).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Regenerate linked questions?',
      description: expect.stringContaining('If you regenerate this learning objective')
    }));
    expect(regenerateObjectiveSpy.mock.invocationCallOrder[0])
      .toBeLessThan(regenerateQuestionSpy.mock.invocationCallOrder[0]);
  });

  it.each([false, true])('requires confirmation for saved objectives even with no linked questions (skip cascade warning: %s)', async skipWarning => {
    window.localStorage.setItem('dontShowDeleteLOWarning', String(skipWarning));
    const objective = { _id: 'saved-lo', text: 'Do not delete silently', order: 0 } as LearningObjective;
    vi.spyOn(objectivesApi, 'getObjectives').mockResolvedValue({ objectives: [objective] });
    vi.spyOn(questionsApi, 'getQuestions').mockResolvedValue({ questions: [] });
    const deleteSpy = vi.spyOn(objectivesApi, 'deleteObjective').mockResolvedValue({ message: 'Deleted' });
    render(<Provider store={store}><LearningObjectives {...defaultProps} objectives={[objective]} /></Provider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete learning objective 1' }));
    await waitFor(() => expect(dialogMocks.showConfirm).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Delete learning objective?', confirmLabel: 'Delete learning objective'
    })));
    expect(deleteSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Do not delete silently')).toBeInTheDocument();
    window.localStorage.removeItem('dontShowDeleteLOWarning');
  });

  it('keeps complete objective records and refreshes questions after a confirmed cascade delete', async () => {
    dialogMocks.showConfirm.mockResolvedValue(true);
    const deletedObjective = {
      _id: 'objective-1',
      text: 'Analyze old evidence',
      order: 0
    } as LearningObjective;
    const remainingObjective = {
      _id: 'objective-2',
      text: 'Evaluate a revised model',
      order: 1
    } as LearningObjective;
    const linkedQuestion = {
      _id: 'question-1',
      learningObjective: deletedObjective,
      questionText: 'Question linked to the deleted objective'
    } as Question;

    vi.spyOn(objectivesApi, 'getObjectives')
      .mockResolvedValueOnce({ objectives: [deletedObjective, remainingObjective] })
      .mockResolvedValueOnce({ objectives: [remainingObjective] });
    vi.spyOn(questionsApi, 'getQuestions')
      .mockResolvedValueOnce({ questions: [linkedQuestion] })
      .mockResolvedValueOnce({ questions: [] });
    const deleteObjectiveSpy = vi.spyOn(objectivesApi, 'deleteObjective')
      .mockResolvedValueOnce({
        message: 'Confirmation required',
        requiresConfirmation: true,
        questionCount: 1,
        objectiveId: deletedObjective._id
      })
      .mockResolvedValueOnce({ message: 'Deleted' });
    vi.spyOn(quizApi, 'getQuiz').mockResolvedValue({
      quiz: {
        _id: 'test-quiz-123',
        learningObjectives: [remainingObjective],
        questions: []
      } as never
    });

    const onObjectivesChange = vi.fn();
    render(
      <Provider store={store}>
        <LearningObjectives
          {...defaultProps}
          objectives={[deletedObjective, remainingObjective]}
          onObjectivesChange={onObjectivesChange}
        />
      </Provider>
    );

    const deleteButton = await screen.findByRole('button', {
      name: 'Delete learning objective 1'
    });
    fireEvent.click(deleteButton);

    const confirmButton = await screen.findByRole('button', {
      name: 'Delete Learning Objective and 1 Question(s)'
    });
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(deleteObjectiveSpy).toHaveBeenLastCalledWith(deletedObjective._id, true);
      expect(onObjectivesChange).toHaveBeenLastCalledWith([
        expect.objectContaining({
          _id: remainingObjective._id,
          text: remainingObjective.text
        })
      ]);
    });

    expect(onObjectivesChange.mock.calls.some(
      ([nextObjectives]) => nextObjectives.some(
        (objective: unknown) => typeof objective === 'string'
      )
    )).toBe(false);
    expect(mockPublish).toHaveBeenCalledWith(
      PUBSUB_EVENTS.OBJECTIVES_DELETED,
      expect.objectContaining({ quizId: 'test-quiz-123', remainingCount: 1 })
    );
  });

  it('should have correct disabled state for all action buttons', () => {
    // Arrange - set questionsGenerating to true
    store.dispatch({ 
      type: 'plan/setQuestionsGenerating', 
      payload: { generating: true, quizId: 'test-quiz-123' } 
    });

    // Act
    render(
      <Provider store={store}>
        <LearningObjectives {...defaultProps} />
      </Provider>
    );

    // Assert - verify all buttons that should be disabled are disabled
    const addButton = screen.getByText('Add New').closest('button');
    const deleteAllButton = screen.getByText('Delete All').closest('button');
    const regenerateAllButton = screen.getByText('Regenerate All').closest('button');

    // All these buttons should be disabled
    expect(addButton).toBeDisabled();
    expect(deleteAllButton).toBeDisabled();
    expect(regenerateAllButton).toBeDisabled();

    // Verify tooltips show the correct message
    expect(addButton?.getAttribute('title')).toContain('Cannot add while generating questions');
    expect(deleteAllButton?.getAttribute('title')).toContain('Cannot delete while generating questions');
    expect(regenerateAllButton?.getAttribute('title')).toContain('Cannot regenerate while generating questions');
  });

  it('should show appropriate tooltips when buttons are disabled', () => {
    // Arrange
    store.dispatch({ 
      type: 'plan/setQuestionsGenerating', 
      payload: { generating: true, quizId: 'test-quiz-123' } 
    });

    // Act
    render(
      <Provider store={store}>
        <LearningObjectives {...defaultProps} />
      </Provider>
    );

    // Assert - check tooltips
    const addButton = screen.getByText('Add New').closest('button');
    const deleteAllButton = screen.getByText('Delete All').closest('button');
    const regenerateAllButton = screen.getByText('Regenerate All').closest('button');

    expect(addButton?.getAttribute('title')).toBe('Cannot add while generating questions');
    expect(deleteAllButton?.getAttribute('title')).toBe('Cannot delete while generating questions');
    expect(regenerateAllButton?.getAttribute('title')).toBe('Cannot regenerate while generating questions');
  });
});

describe('LearningObjectives Component - PubSub Event Subscriptions', () => {
  let store: ReturnType<typeof configureStore>;

  const defaultProps = {
    assignedMaterials: ['material1', 'material2'],
    objectives: ['Objective 1', 'Objective 2'],
    onObjectivesChange: vi.fn(),
    quizId: 'test-quiz-123',
    onNavigateNext: vi.fn(),
  };

  beforeEach(() => {
    // Create a test store
    store = configureStore({
      reducer: {
        plan: planSlice,
        app: appSlice,
        learningObjective: learningObjectiveSlice,
        question: questionSlice,
        quiz: quizSlice,
      },
    });

    // Clear all mocks before each test
    vi.clearAllMocks();
  });

  afterEach(() => {
    // Clean up after each test
    vi.clearAllMocks();
  });

  it('should subscribe to QUESTION_GENERATION_STARTED event', () => {
    // Act
    render(
      <Provider store={store}>
        <LearningObjectives {...defaultProps} />
      </Provider>
    );

    // Assert - verify subscribe was called with QUESTION_GENERATION_STARTED
    expect(mockSubscribe).toHaveBeenCalledWith(
      PUBSUB_EVENTS.QUESTION_GENERATION_STARTED,
      expect.any(Function)
    );
  });

  it('should subscribe to QUESTION_GENERATION_FAILED event', () => {
    // Act
    render(
      <Provider store={store}>
        <LearningObjectives {...defaultProps} />
      </Provider>
    );

    // Assert - verify subscribe was called with QUESTION_GENERATION_FAILED
    expect(mockSubscribe).toHaveBeenCalledWith(
      PUBSUB_EVENTS.QUESTION_GENERATION_FAILED,
      expect.any(Function)
    );
  });

  it('should unsubscribe from events on unmount', () => {
    // Arrange - spy on pubsubService.unsubscribe
    const unsubscribeSpy = vi.spyOn(pubsubService, 'unsubscribe');

    // Act - render and unmount
    const { unmount } = render(
      <Provider store={store}>
        <LearningObjectives {...defaultProps} />
      </Provider>
    );

    // Get the tokens that were returned by subscribe
    const tokens = mockSubscribe.mock.results.map(result => result.value);

    unmount();

    // Assert - verify unsubscribe was called for each token
    tokens.forEach((token: string) => {
      expect(unsubscribeSpy).toHaveBeenCalledWith(token);
    });

    unsubscribeSpy.mockRestore();
  });

  it('should show notifications when events are received', async () => {
    // Arrange - render component
    render(
      <Provider store={store}>
        <LearningObjectives {...defaultProps} />
      </Provider>
    );

    // Get the callback functions that were passed to subscribe
    const startedCallback = mockSubscribe.mock.calls.find(
      call => call[0] === PUBSUB_EVENTS.QUESTION_GENERATION_STARTED
    )?.[1];

    const failedCallback = mockSubscribe.mock.calls.find(
      call => call[0] === PUBSUB_EVENTS.QUESTION_GENERATION_FAILED
    )?.[1];

    // Act - simulate events being published
    if (startedCallback) {
      startedCallback({ quizId: 'test-quiz-123', timestamp: Date.now() });
    }

    if (failedCallback) {
      failedCallback({ 
        quizId: 'test-quiz-123', 
        timestamp: Date.now(), 
        error: 'Test error',
        errorType: 'unknown' 
      });
    }

    // Assert - verify showNotification was called for each event
    await waitFor(() => {
      expect(mockShowNotification).toHaveBeenCalledTimes(2);
    });

    // Verify notification types
    expect(mockShowNotification).toHaveBeenCalledWith(
      'info',
      expect.any(String),
      expect.any(String),
      expect.any(Number)
    );

    expect(mockShowNotification).toHaveBeenCalledWith(
      'error',
      expect.any(String),
      expect.any(String),
      expect.any(Number)
    );
  });
});
