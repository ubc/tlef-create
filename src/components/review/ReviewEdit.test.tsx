import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ReviewEdit from './ReviewEdit';
import questionReducer, { setQuestionsForQuiz, selectHasReviewDrafts } from '../../store/slices/questionSlice';
import quizReducer, { setCurrentQuiz } from '../../store/slices/quizSlice';
import type { Quiz } from '../../services/api';
import type { ExtendedQuestion } from './reviewTypes';
import type { useQuestionEditHandlers } from './useQuestionEditHandlers';

const mocks = vi.hoisted(() => ({
  createQuestion: vi.fn(), getQuestions: vi.fn(), reorderQuestions: vi.fn(), updateQuestion: vi.fn(), deleteQuestion: vi.fn(), regenerateQuestion: vi.fn(), notify: vi.fn(),
  subscribe: vi.fn(), unsubscribe: vi.fn(), publish: vi.fn(), confirm: vi.fn(), deviceProfile: vi.fn(),
  exportToH5P: vi.fn(), downloadExport: vi.fn(), downloadBlob: vi.fn()
}));
vi.mock('../../services/api', () => ({
  questionsApi: { getPreviewDeviceProfile: mocks.deviceProfile, createQuestion: mocks.createQuestion, listGenerationJobs: vi.fn().mockResolvedValue([]), getQuestions: mocks.getQuestions, reorderQuestions: mocks.reorderQuestions,
    updateQuestion: mocks.updateQuestion, deleteQuestion: mocks.deleteQuestion, regenerateQuestion: mocks.regenerateQuestion },
  coverageMapApi: {}, exportApi: { exportToH5P: mocks.exportToH5P, downloadExport: mocks.downloadExport }, h5pEditorApi: {}
}));
vi.mock('../../utils/downloadBlob', () => ({ downloadBlob: mocks.downloadBlob }));
vi.mock('../../hooks/usePubSub', () => ({ usePubSub: () => ({
  showNotification: mocks.notify, subscribe: mocks.subscribe, unsubscribe: mocks.unsubscribe, publish: mocks.publish
}) }));
vi.mock('../system-dialog/SystemDialogProvider', () => ({ useSystemDialog: () => ({ showConfirm: mocks.confirm }) }));
vi.mock('../../hooks/useFeatureOnboarding', () => ({ useFeatureOnboarding: () => ({ isActive: false, isCompleted: true }) }));
vi.mock('../onboarding/FeatureCoachmark', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('../RegeneratePromptModal', () => ({ default: ({ isOpen, onRegenerate, recoveryMessage }: {
  isOpen: boolean; onRegenerate: () => void; recoveryMessage?: string;
}) => isOpen ? <>{recoveryMessage && <p role="alert">{recoveryMessage}</p>}<button onClick={() => onRegenerate()}>Confirm regeneration</button></> : null }));
vi.mock('./ChapterEditorPanel', () => ({ default: () => null }));
vi.mock('../PdfExportModal', () => ({ default: () => null }));
vi.mock('./CanvasExportModal', () => ({ default: () => null }));
vi.mock('./ManualQuestionForm', () => ({ default: () => null }));
vi.mock('./H5PStudioDraftDialog', () => ({ default: () => null }));
vi.mock('./QuestionCard', () => ({ default: ({ question, onMove, canMoveUp, canMoveDown, onToggleEdit, onSave, onDelete, onRegenerate, handlers }: {
  question: ExtendedQuestion; onMove: (id: string, direction: -1 | 1) => void; canMoveUp: boolean; canMoveDown: boolean;
  onToggleEdit: (id: string) => void; onSave: (id: string) => void; onDelete: (id: string) => void;
  onRegenerate: (id: string) => void; handlers: ReturnType<typeof useQuestionEditHandlers>;
}) => <article data-testid="question-card"><span>{question.questionText}</span>
  <button disabled={!canMoveUp} onClick={() => onMove(question._id, -1)}>Up {question.questionText}</button>
  <button disabled={!canMoveDown} onClick={() => onMove(question._id, 1)}>Down {question.questionText}</button>
  <button onClick={() => onToggleEdit(question._id)}>{question.isEditing ? 'Cancel' : 'Edit'} {question._id}</button>
  <button onClick={() => onSave(question._id)}>Save {question._id}</button>
  <button onClick={() => onDelete(question._id)}>Delete {question._id}</button>
  <button onClick={() => onRegenerate(question._id)}>Regenerate {question._id}</button>
  {question.isEditing && <input aria-label={`Draft ${question._id}`} value={question.questionText}
    onChange={event => handlers.updateQuestion(question._id, 'questionText', event.target.value)} />}
</article> }));

const questions = ['First', 'Second'].map((text, order) => ({
  _id: text, quiz: 'quiz1', questionText: text, type: 'true-false', order, difficulty: 'easy', correctAnswer: true, content: {}, explanation: 'Saved explanation'
})) as ExtendedQuestion[];
function renderReview() {
  const store = configureStore({ reducer: {
    question: questionReducer,
    app: () => ({ user: { id: 'owner1' } }),
    quiz: () => ({ currentQuiz: { _id: 'quiz1', settings: { targetFormat: 'column' } } })
  } });
  const tree = (quizId: string) => <Provider store={store}><MemoryRouter><ReviewEdit quizId={quizId} learningObjectives={[]} /></MemoryRouter></Provider>;
  const view = render(tree('quiz1'));
  return { store, unmount: view.unmount, changeQuiz: (quizId: string) => view.rerender(tree(quizId)) };
}

function renderReviewWithQuiz() {
  const store = configureStore({ reducer: {
    question: questionReducer,
    app: () => ({ user: { id: 'owner1' } }),
    quiz: quizReducer
  } });
  store.dispatch(setCurrentQuiz({ _id: 'quiz1', settings: { targetFormat: 'column' }, progress: { reviewCompleted: false }, questions: questions.map(question => question._id) } as unknown as Quiz));
  render(<Provider store={store}><MemoryRouter><ReviewEdit quizId="quiz1" learningObjectives={[]} /></MemoryRouter></Provider>);
  return store;
}

describe('Review of saved questions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getQuestions.mockResolvedValue({ questions });
  });

  it('saves question edits without a separate review confirmation', async () => {
    mocks.updateQuestion.mockResolvedValue({ question: questions[0] });
    renderReviewWithQuiz();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit First' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save First' }));
    await waitFor(() => expect(mocks.updateQuestion).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('button', { name: /mark review complete|reopen review/i })).not.toBeInTheDocument();
  });
});

function renderMixedActivityPreview(format: 'mixed-activity' | 'standalone' = 'mixed-activity') {
  const store = configureStore({ reducer: {
    question: questionReducer,
    app: () => ({ user: { id: 'owner1' } }),
    quiz: () => ({ currentQuiz: {
      _id: 'quiz1',
      settings: { deliveryTarget: format === 'standalone' ? 'h5p-package' : 'canvas-lti', targetFormat: format }
    } })
  } });
  return render(<Provider store={store}><MemoryRouter>
    <ReviewEdit quizId="quiz1" learningObjectives={[]} workflowMode="preview-export" />
  </MemoryRouter></Provider>);
}

describe('Review learner preview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getQuestions.mockResolvedValue({ questions });
  });

  it('previews individual Standalone activities and downloads each selected activity separately', async () => {
    mocks.getQuestions.mockResolvedValue({ questions: questions.map(question => ({ ...question, type: 'sort-paragraphs' })) });
    mocks.exportToH5P.mockImplementation(async (_quizId, questionId) => ({
      success: true, data: { exportId: questionId, filename: `${questionId}.h5p` }
    }));
    mocks.downloadExport.mockResolvedValue(new Blob(['h5p']));
    renderMixedActivityPreview('standalone');

    const activityPicker = await screen.findByLabelText('Preview activity');
    const overview = screen.getByRole('navigation', { name: 'Question overview' });
    const previous = screen.getByRole('button', { name: 'Previous question' });
    const next = screen.getByRole('button', { name: 'Next question' });
    expect(previous).toBeDisabled();
    fireEvent.click(next);
    expect(activityPicker).toHaveValue('Second');
    expect(within(overview).getByRole('button', { name: /Second/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('src', expect.stringContaining('questionId=Second'));
    expect(next).toBeDisabled();
    fireEvent.click(previous);
    expect(activityPicker).toHaveValue('First');
    fireEvent.click(within(overview).getByRole('button', { name: /Second/ }));
    expect(activityPicker).toHaveValue('Second');
    fireEvent.change(activityPicker, { target: { value: 'First' } });
    expect(within(overview).getByRole('button', { name: /First/ })).toHaveAttribute('aria-current', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Export to H5P' }));
    expect(screen.getByRole('button', { name: 'Download selected (0)' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    fireEvent.click(screen.getByRole('button', { name: 'Download selected (2)' }));
    await waitFor(() => expect(mocks.downloadBlob).toHaveBeenCalledTimes(2));
    expect(mocks.exportToH5P.mock.calls).toEqual([['quiz1', 'First'], ['quiz1', 'Second']]);
    expect(mocks.downloadBlob.mock.calls.map(call => call[1])).toEqual(['First.h5p', 'Second.h5p']);
  });

  it('uses the shared H5P review engine for Mixed Activity', async () => {
    renderMixedActivityPreview();
    const preview = await screen.findByTitle('H5P Quiz Preview');
    expect(preview).toHaveAttribute('src', '/api/create/h5p-preview/quiz/quiz1/render?containerMode=mixed-activity');
    expect(preview).toHaveAttribute('allow', "fullscreen; camera 'none'");
    expect(preview).toHaveAttribute('sandbox', 'allow-scripts');
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
  });
  it.each(['speak-the-words', 'speak-the-words-set'])('delegates the microphone for %s while retaining the opaque preview sandbox', async type => {
    mocks.getQuestions.mockResolvedValue({ questions: [{ ...questions[0], type }] });
    renderMixedActivityPreview();
    const preview = await screen.findByTitle('H5P Quiz Preview');
    expect(preview).toHaveAttribute('allow', "fullscreen; microphone *; camera 'none'");
    expect(preview).toHaveAttribute('sandbox', 'allow-scripts');
    expect(preview.getAttribute('sandbox')).not.toContain('allow-same-origin');
  });
  it('delegates microphone, stable origin and WAV downloads only when the saved normal set contains Audio Recorder', async () => {
    mocks.getQuestions.mockResolvedValue({ questions: [{ ...questions[0], type: 'audio-recorder', content: { recordingPrompt: 'Record a source reflection.' }, correctAnswer: null }, questions[1]] });
    renderMixedActivityPreview();
    const preview = await screen.findByTitle('H5P Quiz Preview');
    expect(preview).toHaveAttribute('allow', "fullscreen; microphone *; camera 'none'");
    expect(preview).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-downloads');
  });
  it.each(['audio', 'arithmetic-quiz', 'course-presentation', 'drag-and-drop', 'audio-recorder-injected', 'H5P.AudioRecorder 1.0'])('keeps unrelated normal type %s opaque and without microphone or download delegation', async type => {
    mocks.getQuestions.mockResolvedValue({ questions: [{ ...questions[0], type }] });
    renderMixedActivityPreview();
    const preview = await screen.findByTitle('H5P Quiz Preview');
    expect(preview).toHaveAttribute('allow', "fullscreen; camera 'none'");
    expect(preview).toHaveAttribute('sandbox', 'allow-scripts');
  });
});

describe('AR normal preview verified device binding', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.getQuestions.mockResolvedValue({ questions: [{ ...questions[0], type: 'ar-scavenger', content: { nativeActivityVersionId: 'a'.repeat(24) }, correctAnswer: null }] }); });
  it('keeps the AR preview opaque and unloaded until its exact visible saved question set is verified', async () => {
    let resolve: (value: unknown) => void = () => {};
    mocks.deviceProfile.mockImplementation(() => new Promise(r => { resolve = r; }));
    renderMixedActivityPreview(); const initial = await screen.findByTitle('H5P Quiz Preview');
    expect(initial).toHaveAttribute('src', 'about:blank'); expect(initial).toHaveAttribute('allow', "fullscreen; camera 'none'");
    expect(initial).toHaveAttribute('sandbox', 'allow-scripts');
    await waitFor(() => expect(mocks.deviceProfile).toHaveBeenCalledWith('quiz1', ['First']));
    await act(async () => resolve({ success: true, data: { camera: true, recording: false } }));
    const frame = screen.getByTitle('H5P Quiz Preview'); expect(frame).toHaveAttribute('allow', "fullscreen; camera 'self'");
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin');
    expect(frame).toHaveAttribute('src', '/api/create/h5p-preview/quiz/quiz1/render?containerMode=mixed-activity');
  });
  it('delegates saved Link popups through the normal outer frame while leaving microphone and download disabled', async () => {
    mocks.deviceProfile.mockResolvedValue({ success: true, data: { camera: true, recording: false, popups: true } });
    renderMixedActivityPreview();
    await waitFor(() => expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox'));
    expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('allow', "fullscreen; camera 'self'");
  });
  it('ignores a popup hint when camera/source verification fails', async () => {
    mocks.deviceProfile.mockResolvedValue({ success: true, data: { camera: false, recording: false, popups: true } });
    renderMixedActivityPreview(); await screen.findByText(/Camera preview is unavailable/);
    expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('sandbox', 'allow-scripts');
  });
  it('adds microphone/download only from an actual retained AR recorder profile', async () => {
    mocks.deviceProfile.mockResolvedValue({ success: true, data: { camera: true, recording: true } });
    renderMixedActivityPreview(); await waitFor(() => expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('allow', "fullscreen; microphone *; camera 'self'"));
    expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-downloads');
  });
  it.each(['speak-the-words', 'speak-the-words-set', 'audio-recorder'])('retains a separate visible %s microphone when the AR source has no recorder', async type => {
    mocks.getQuestions.mockResolvedValue({ questions: [
      { ...questions[0], type: 'ar-scavenger', content: { nativeActivityVersionId: 'a'.repeat(24) }, correctAnswer: null },
      { ...questions[1], type }
    ] });
    mocks.deviceProfile.mockResolvedValue({ success: true, data: { camera: true, recording: false } });
    renderMixedActivityPreview();
    await waitFor(() => expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('allow', "fullscreen; microphone *; camera 'self'"));
    expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('sandbox', `allow-scripts allow-same-origin${type === 'audio-recorder' ? ' allow-downloads' : ''}`);
    expect(mocks.deviceProfile).toHaveBeenCalledWith('quiz1', ['First', 'Second']);
  });
  it('revokes old permissions when the same visible question points to a different immutable AR version', async () => {
    const resolvers: Array<(value: unknown) => void> = [];
    mocks.deviceProfile.mockImplementation(() => new Promise(resolve => resolvers.push(resolve)));
    const store = configureStore({ reducer: { question: questionReducer, app: () => ({ user: { id: 'owner1' } }),
      quiz: () => ({ currentQuiz: { _id: 'quiz1', settings: { deliveryTarget: 'canvas-lti', targetFormat: 'mixed-activity' } } }) } });
    render(<Provider store={store}><MemoryRouter><ReviewEdit quizId="quiz1" learningObjectives={[]} workflowMode="preview-export" /></MemoryRouter></Provider>);
    await waitFor(() => expect(resolvers).toHaveLength(1));
    await act(async () => resolvers[0]({ success: true, data: { camera: true, recording: true, popups: true } }));
    expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('allow', "fullscreen; microphone *; camera 'self'");
    act(() => store.dispatch(setQuestionsForQuiz({ quizId: 'quiz1', questions: [{ ...questions[0], type: 'ar-scavenger',
      content: { nativeActivityVersionId: 'b'.repeat(24) }, correctAnswer: null }] })));
    expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('allow', "fullscreen; camera 'none'");
    expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('src', 'about:blank');
    await waitFor(() => expect(resolvers).toHaveLength(2));
    await act(async () => resolvers[1]({ success: true, data: { camera: true, recording: false } }));
    expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('allow', "fullscreen; camera 'self'");
    expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin');
  });
  it.each([{ success: true, data: { camera: 'true', recording: true } }, { success: false, data: { camera: true, recording: true } }])('denies devices for an invalid or failed profile (%j)', async response => {
    mocks.deviceProfile.mockResolvedValue(response); renderMixedActivityPreview(); await screen.findByText(/Camera preview is unavailable/);
    expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('allow', "fullscreen; camera 'none'");
    expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('sandbox', 'allow-scripts');
    expect(screen.getByTitle('H5P Quiz Preview')).toHaveAttribute('src', 'about:blank');
  });
});

describe('Review question ordering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getQuestions.mockResolvedValue({ questions });
  });

  it('saves the new full order and refreshes the shared questions after success', async () => {
    mocks.reorderQuestions.mockResolvedValue({ questions: [...questions].reverse().map((question, order) => ({ ...question, order })) });
    const { store } = renderReview();
    expect(await screen.findByRole('button', { name: 'Up First' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Up Second' }));
    await waitFor(() => expect(mocks.reorderQuestions).toHaveBeenCalledWith('quiz1', ['Second', 'First']));
    await waitFor(() => expect(store.getState().question.questionsByQuiz.quiz1.map(question => question._id)).toEqual(['Second', 'First']));
    expect(screen.getAllByTestId('question-card')[0]).toHaveTextContent('Second');
  });

  it('retains the saved order when the reorder request fails', async () => {
    mocks.reorderQuestions.mockRejectedValue(new Error('Retry order save'));
    renderReview();
    fireEvent.click(await screen.findByRole('button', { name: 'Down First' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'Reorder Failed', 'Retry order save'));
    expect(screen.getAllByTestId('question-card')[0]).toHaveTextContent('First');
    expect(screen.getByRole('button', { name: 'Down First' })).toBeEnabled();
  });
});

describe('Review concurrent drafts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getQuestions.mockResolvedValue({ questions });
    mocks.confirm.mockResolvedValue(true);
  });

  it.each(['memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair'] as const)('sends one per-action UUID for %s regeneration without a client replacement template', async type => {
    const memory = { ...questions[0], type, content: { nativeActivityVersionId: 'a'.repeat(24) }, correctAnswer: null } as ExtendedQuestion;
    mocks.getQuestions.mockResolvedValue({ questions: [memory] }); mocks.regenerateQuestion.mockResolvedValue({ question: memory });
    renderReview(); await screen.findByRole('button', { name: 'Regenerate First' });
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate First' })); fireEvent.click(screen.getByRole('button', { name: 'Confirm regeneration' }));
    await waitFor(() => expect(mocks.regenerateQuestion).toHaveBeenCalledWith('First', undefined, expect.stringMatching(/^[a-f\d-]{36}$/i)));
    expect(mocks.regenerateQuestion).toHaveBeenCalledTimes(1); expect(mocks.regenerateQuestion.mock.calls[0]).toHaveLength(3);
  });
  it('reuses the Audio request UUID after failure, then creates a new operation only after success', async () => {
    const audio = { ...questions[0], type: 'audio', content: { narrationText: 'This audio uses an AI-generated voice.\n\nA source explanation.',
      audioSynthesisReceiptId: 'a'.repeat(32) }, correctAnswer: null } as ExtendedQuestion;
    mocks.getQuestions.mockResolvedValue({ questions: [audio] });
    mocks.regenerateQuestion.mockRejectedValueOnce(new Error('Unknown audio generation outcome')).mockResolvedValue({ question: audio });
    renderReview();
    fireEvent.click(await screen.findByRole('button', { name: 'Regenerate First' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm regeneration' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'Audio Regeneration Needs Attention', expect.stringContaining('same instructions')));
    expect(screen.getByRole('alert')).toHaveTextContent('check the same request');
    const firstId = mocks.regenerateQuestion.mock.calls[0][2];
    expect(firstId).toMatch(/^[a-f\d-]{36}$/i);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm regeneration' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirm regeneration' })).not.toBeInTheDocument());
    expect(mocks.regenerateQuestion.mock.calls[1]).toEqual(['First', undefined, firstId]);
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate First' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm regeneration' }));
    await waitFor(() => expect(mocks.regenerateQuestion).toHaveBeenCalledTimes(3));
    expect(mocks.regenerateQuestion.mock.calls[2][2]).not.toBe(firstId);
  });
  it('explains an Audio source conflict without replacing its request ID or starting another operation', async () => {
    const audio = { ...questions[0], type: 'audio', content: { narrationText: 'This audio uses an AI-generated voice.\n\nA source explanation.',
      audioSynthesisReceiptId: 'a'.repeat(32) }, correctAnswer: null } as ExtendedQuestion;
    mocks.getQuestions.mockResolvedValue({ questions: [audio] });
    mocks.regenerateQuestion.mockRejectedValue(Object.assign(new Error('Private transport details'), { code: 'AUDIO_NARRATION_SOURCE_CHANGED' }));
    renderReview();
    fireEvent.click(await screen.findByRole('button', { name: 'Regenerate First' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm regeneration' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Refresh Review and check the question and assigned materials');
    expect(screen.getByRole('alert')).toHaveTextContent('No new operation is started automatically');
    expect(screen.queryByText('Private transport details')).not.toBeInTheDocument();
    const requestId = mocks.regenerateQuestion.mock.calls[0][2];
    fireEvent.click(screen.getByRole('button', { name: 'Confirm regeneration' }));
    await waitFor(() => expect(mocks.regenerateQuestion).toHaveBeenCalledTimes(2));
    expect(mocks.regenerateQuestion.mock.calls[1][2]).toBe(requestId);
    expect(mocks.updateQuestion).not.toHaveBeenCalled();
  });
  it.each(['save', 'delete', 'regenerate'] as const)('preserves a second draft edited while %s is pending', async operation => {
    let resolve!: (result: { question: ExtendedQuestion }) => void;
    const request = new Promise<{ question: ExtendedQuestion }>(done => { resolve = done; });
    mocks.updateQuestion.mockReturnValue(request);
    mocks.deleteQuestion.mockReturnValue(request);
    mocks.regenerateQuestion.mockReturnValue(request);
    renderReview();
    await screen.findByRole('button', { name: 'Edit First' });
    if (operation === 'save') {
      fireEvent.click(screen.getByRole('button', { name: 'Edit First' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Draft First' }), { target: { value: 'Saved first draft' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save First' }));
      await waitFor(() => expect(mocks.updateQuestion).toHaveBeenCalled());
    } else if (operation === 'delete') {
      fireEvent.click(screen.getByRole('button', { name: 'Delete First' }));
      await waitFor(() => expect(mocks.deleteQuestion).toHaveBeenCalled());
    } else {
      fireEvent.click(screen.getByRole('button', { name: 'Regenerate First' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirm regeneration' }));
      await waitFor(() => expect(mocks.regenerateQuestion).toHaveBeenCalled());
    }
    fireEvent.click(screen.getByRole('button', { name: 'Edit Second' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Draft Second' }), { target: { value: 'Unsaved second draft' } });
    await act(async () => { resolve({ question: { ...questions[0], questionText: 'Saved first draft' } }); await request; });
    expect(screen.getByRole('textbox', { name: 'Draft Second' })).toHaveValue('Unsaved second draft');
    expect(screen.getByRole('button', { name: 'Cancel Second' })).toBeInTheDocument();
    // Cancellation must still restore the snapshot from before the pending request.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel Second' }));
    expect(screen.getAllByTestId('question-card').at(-1)).toHaveTextContent('Second');
    expect(screen.queryByText('Unsaved second draft')).not.toBeInTheDocument();
  });

  it('does not apply an old save response or notification after switching learning objects', async () => {
    let resolve!: (result: { question: ExtendedQuestion }) => void;
    const request = new Promise<{ question: ExtendedQuestion }>(done => { resolve = done; });
    mocks.updateQuestion.mockReturnValue(request);
    const review = renderReview();
    fireEvent.click(await screen.findByRole('button', { name: 'Save First' }));
    await waitFor(() => expect(mocks.updateQuestion).toHaveBeenCalled());
    mocks.getQuestions.mockResolvedValue({ questions: [{ ...questions[1], _id: 'other', quiz: 'quiz2', questionText: 'Other learning object' }] });
    review.changeQuiz('quiz2');
    await screen.findByText('Other learning object');
    await act(async () => { resolve({ question: { ...questions[0], questionText: 'Saved first draft' } }); await request; });
    expect(screen.getAllByTestId('question-card')).toHaveLength(1);
    expect(screen.getByText('Other learning object')).toBeInTheDocument();
    expect(mocks.notify).not.toHaveBeenCalledWith('success', 'Question Saved', expect.any(String));
  });
});

describe('Review drafts when a batch is published', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getQuestions.mockResolvedValue({ questions });
    mocks.confirm.mockResolvedValue(true);
  });

  async function startDraft() {
    const review = renderReview();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit First' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Draft First' }), { target: { value: 'My unsaved question' } });
    return review;
  }

  it.each([false, true])('keeps retired drafts separate from a newly published list (empty=%s)', async empty => {
    const { store } = await startDraft();
    const published = empty ? [] : [{ ...questions[1], _id: 'new-question', questionText: 'New published question' }];
    act(() => store.dispatch(setQuestionsForQuiz({ quizId: 'quiz1', questions: published })));
    expect(screen.getByRole('region', { name: 'Recovered unsaved edits' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('View recovered content'));
    const recovered = screen.getByRole('document', { name: 'Recovered question content' });
    expect(recovered).toHaveTextContent('My unsaved question');
    expect(recovered).toHaveTextContent('Answer true');
    expect(recovered).toHaveTextContent('Saved explanation');
    expect(recovered).not.toHaveTextContent('originalQuestionId');
    expect(screen.queryByRole('button', { name: 'Save First' })).not.toBeInTheDocument();
    expect(store.getState().question.questionsByQuiz.quiz1).toEqual(published);
    expect(selectHasReviewDrafts(store.getState(), 'quiz1')).toBe(true);
    expect(mocks.updateQuestion).not.toHaveBeenCalled();
  });

  it('does not lose or restore a retired draft when a save response arrives after publication', async () => {
    let resolve!: (value: { question: ExtendedQuestion }) => void;
    mocks.updateQuestion.mockImplementation(() => new Promise(done => { resolve = done; }));
    const { store } = await startDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Save First' }));
    act(() => store.dispatch(setQuestionsForQuiz({ quizId: 'quiz1', questions: [questions[1]] })));
    await act(async () => resolve({ question: { ...questions[0], questionText: 'My unsaved question' } }));
    expect(screen.getByRole('region', { name: 'Recovered unsaved edits' })).toHaveTextContent('My unsaved question');
    expect(store.getState().question.questionsByQuiz.quiz1.map(q => q._id)).toEqual(['Second']);
    expect(mocks.notify).not.toHaveBeenCalledWith('success', 'Question Saved', expect.any(String));
  });

  it('keeps edits typed after saving began', async () => {
    let resolve!: (value: { question: ExtendedQuestion }) => void;
    mocks.updateQuestion.mockImplementation(() => new Promise(done => { resolve = done; }));
    await startDraft();
    fireEvent.click(screen.getByRole('button', { name: 'Save First' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Draft First' }), { target: { value: 'Typed during save' } });
    await act(async () => resolve({ question: { ...questions[0], questionText: 'My unsaved question' } }));
    expect(screen.getByRole('textbox', { name: 'Draft First' })).toHaveValue('Typed during save');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel First' }));
    expect(screen.getByText('My unsaved question')).toBeInTheDocument();
  });

  it('saves the full recovered content once using a new ID and keeps other published questions', async () => {
    let resolve!: (value: { question: ExtendedQuestion }) => void;
    mocks.createQuestion.mockImplementation(() => new Promise(done => { resolve = done; }));
    const { store } = await startDraft();
    act(() => store.dispatch(setQuestionsForQuiz({ quizId: 'quiz1', questions: [questions[1]] })));
    const save = screen.getByRole('button', { name: 'Save as new question' });
    fireEvent.click(save);
    fireEvent.click(save);
    expect(mocks.createQuestion).toHaveBeenCalledTimes(1);
    expect(mocks.createQuestion).toHaveBeenCalledWith({ quizId: 'quiz1', learningObjectiveId: '', type: 'true-false', difficulty: 'easy', questionText: 'My unsaved question', content: {}, correctAnswer: true, explanation: 'Saved explanation' });
    // A concurrent list refresh can observe the created row before its POST
    // response arrives. The response must not append a second copy of that ID.
    act(() => store.dispatch(setQuestionsForQuiz({ quizId: 'quiz1', questions: [questions[1], { ...questions[0], _id: 'recovered-new', questionText: 'My unsaved question' }] })));
    await act(async () => resolve({ question: { ...questions[0], _id: 'recovered-new', questionText: 'My unsaved question' } }));
    expect(screen.queryByRole('region', { name: 'Recovered unsaved edits' })).not.toBeInTheDocument();
    expect(store.getState().question.questionsByQuiz.quiz1.map(q => q._id)).toEqual(['Second', 'recovered-new']);
    expect(selectHasReviewDrafts(store.getState(), 'quiz1')).toBe(false);
    expect(mocks.updateQuestion).not.toHaveBeenCalled();
  });

  it('retains recovery after creation fails and only discards it after explicit confirmation', async () => {
    mocks.createQuestion.mockRejectedValue(new Error('Invalid recovered question'));
    const { store } = await startDraft();
    act(() => store.dispatch(setQuestionsForQuiz({ quizId: 'quiz1', questions: [] })));
    fireEvent.click(screen.getByRole('button', { name: 'Save as new question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('warning', 'Recovery Not Confirmed', expect.stringContaining('Your draft is still available')));
    expect(screen.getByRole('region', { name: 'Recovered unsaved edits' })).toBeInTheDocument();
    mocks.confirm.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Discard edits' }));
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
    expect(selectHasReviewDrafts(store.getState(), 'quiz1')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Discard edits' }));
    await waitFor(() => expect(selectHasReviewDrafts(store.getState(), 'quiz1')).toBe(false));
  });

  it('can copy and download recovered contents without writing any question', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const createObjectURL = vi.fn().mockReturnValue('blob:recovery');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const { store } = await startDraft();
    act(() => store.dispatch(setQuestionsForQuiz({ quizId: 'quiz1', questions: [] })));
    fireEvent.click(screen.getByRole('button', { name: 'Copy draft' }));
    expect(writeText.mock.calls[0][0]).toContain('Question\nMy unsaved question');
    expect(writeText.mock.calls[0][0]).toContain('Answer\ntrue');
    fireEvent.click(screen.getByRole('button', { name: 'Download draft' }));
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:recovery');
    expect(mocks.createQuestion).not.toHaveBeenCalled();
    click.mockRestore();
  });

  it('isolates drafts by learning object and restores them when returning', async () => {
    const review = await startDraft();
    mocks.getQuestions.mockResolvedValue({ questions: [{ ...questions[1], _id: 'other', quiz: 'quiz2' }] });
    review.changeQuiz('quiz2');
    await screen.findByRole('button', { name: 'Edit other' });
    expect(screen.queryByDisplayValue('My unsaved question')).not.toBeInTheDocument();
    expect(selectHasReviewDrafts(review.store.getState(), 'quiz2')).toBe(false);
    mocks.getQuestions.mockResolvedValue({ questions });
    review.changeQuiz('quiz1');
    expect(await screen.findByRole('textbox', { name: 'Draft First' })).toHaveValue('My unsaved question');
  });
});
