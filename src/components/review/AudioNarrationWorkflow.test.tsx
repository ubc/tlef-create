import { useState } from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ManualQuestionForm from './ManualQuestionForm';
import InteractiveQuestionView from './InteractiveQuestionView';
import QuestionCard from './QuestionCard';
import { useQuestionEditHandlers } from './useQuestionEditHandlers';
import { isNonGradedActivity } from './TextActivityFields';
import { audioNarrationEditError, isAudioNarrationActivity } from './audioNarrationReview';
import type { ExtendedQuestion } from './reviewTypes';

const api = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('../../services/api', () => ({ questionsApi: { createQuestion: api.create } }));
const narrationText = 'This audio uses an AI-generated voice.\n\n' + '生态系统🧠 café e\u0301\n'.repeat(180) + '最后一句。';
const content = { narrationText, audioSynthesisReceiptId: 'a'.repeat(32) };
const question = { _id: 'audio1', quiz: 'quiz1', type: 'audio', questionText: 'Listen to the source explanation.',
  difficulty: 'moderate', order: 0, content, correctAnswer: null, explanation: 'Review the selected course evidence.' } as ExtendedQuestion;

beforeEach(() => vi.clearAllMocks());

describe('Audio narration normal workflow', () => {
  it('blocks manual creation without accepting a script, receipt, audio URL or answer', () => {
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'audio', label: 'Audio' }]} onQuestionAdded={vi.fn()}
      onGenerateAI={vi.fn()} showNotification={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('manually entered scripts or audio receipt IDs cannot create this activity');
    expect(screen.getByRole('button', { name: 'Add Question' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' }));
    expect(api.create).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/receipt|script|audio URL|correct answer|record/i)).not.toBeInTheDocument();
  });

  it('uses AI Add with only a source task and type, leaving script, review and synthesis to the server', async () => {
    const generate = vi.fn().mockResolvedValue(undefined), close = vi.fn();
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={close} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'audio', label: 'Audio' }]} onQuestionAdded={vi.fn()}
      onGenerateAI={generate} showNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    expect(screen.getByRole('button', { name: 'Generate Question' })).toBeDisabled();
    expect(screen.getByText(/AI Generate creates a course-grounded narration/)).toHaveTextContent('ungraded listening activity');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Explain the source ecology evidence. 中文🧠' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate Question' }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(-1, 'Explain the source ecology evidence. 中文🧠', 'audio'));
    expect(api.create).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('keeps AI Add open after a failed operation so the existing generation recovery can run', async () => {
    const generate = vi.fn().mockRejectedValue(new Error('Generation failed')), close = vi.fn();
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={close} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'audio', label: 'Audio' }]} onQuestionAdded={vi.fn()}
      onGenerateAI={generate} showNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Explain the source.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate Question' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Generate Question' })).toBeEnabled());
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox')).toHaveValue('Explain the source.');
    expect(api.create).not.toHaveBeenCalled();
  });

  it('preserves the exact saved script and receipt when content, type or correctness edits are attempted', () => {
    const hook = renderHook(() => {
      const [questions, setQuestions] = useState([{ ...question, correctAnswer: 'Stale answer' } as ExtendedQuestion,
        { ...question, _id: 'tf1', type: 'true-false', content: {}, correctAnswer: true } as ExtendedQuestion]);
      return { questions, handlers: useQuestionEditHandlers(questions, setQuestions) };
    });
    act(() => hook.result.current.handlers.updateQuestion('audio1', 'content', { narrationText: 'Changed script', audioSynthesisReceiptId: 'b'.repeat(32) }));
    expect(hook.result.current.questions[0]).toMatchObject({ type: 'audio', content, correctAnswer: null });
    act(() => hook.result.current.handlers.updateQuestion('audio1', 'type', 'true-false'));
    act(() => hook.result.current.handlers.updateQuestion('audio1', 'correctAnswer', 'Invented key'));
    expect(hook.result.current.questions[0]).toMatchObject({ type: 'audio', content, correctAnswer: null });
    act(() => hook.result.current.handlers.updateQuestion('tf1', 'type', 'audio'));
    expect(hook.result.current.questions[1].type).toBe('true-false');
    act(() => hook.result.current.handlers.updateQuestion('audio1', 'questionText', 'Listen again.'));
    act(() => hook.result.current.handlers.updateTrueFalseAnswer('tf1', 'False'));
    expect(hook.result.current.questions[0]).toMatchObject({ questionText: 'Listen again.', content, correctAnswer: null });
    expect(hook.result.current.questions[1].correctAnswer).toBe('False');
  });

  it('lets Review edit the outer task and notes while keeping the complete narration read only and regeneration explicit', () => {
    const save = vi.fn(), regenerate = vi.fn();
    function Card() {
      const [questions, setQuestions] = useState([{ ...question, isEditing: true }]);
      return <QuestionCard question={questions[0]} index={0} handlers={useQuestionEditHandlers(questions, setQuestions)}
        onToggleEdit={vi.fn()} onSave={() => save(questions[0])} onDelete={vi.fn()} onRegenerate={regenerate}
        evidenceMapOpen={false} coverageMap={null} coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} />;
    }
    render(<Card />);
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    expect(within(screen.getByRole('region', { name: 'Narration script' })).getByText(/This audio uses/).textContent).toBe(narrationText);
    expect(screen.queryByLabelText(/correct answer|recording|receipt/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /narration script/i })).not.toBeInTheDocument();
    const task = screen.getByPlaceholderText('Enter your question...'), saveButton = screen.getByRole('button', { name: 'Save', exact: true });
    fireEvent.change(task, { target: { value: '<b>Invalid task</b>' } });
    expect(saveButton).toBeDisabled();
    fireEvent.change(task, { target: { value: 'Listen to the ecology explanation. 🧠' } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Use the selected evidence.' } });
    fireEvent.click(saveButton);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ questionText: 'Listen to the ecology explanation. 🧠',
      explanation: 'Use the selected evidence.', content, correctAnswer: null }));
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate narration and audio' }));
    expect(regenerate).toHaveBeenCalledWith('audio1');
  });

  it('does not enable Review Save for a missing generated receipt', () => {
    const missing = { ...question, content: { narrationText }, isEditing: true };
    const hook = renderHook(() => useQuestionEditHandlers([missing], vi.fn()));
    render(<QuestionCard question={missing} index={0} handlers={hook.result.current} onToggleEdit={vi.fn()}
      onSave={vi.fn()} onDelete={vi.fn()} onRegenerate={vi.fn()} evidenceMapOpen={false}
      coverageMap={null} coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Generate and save audio');
  });

  it('shows an ungraded transcript and the existing native preview entry without a recording or pretend audio player', () => {
    const { container } = render(<MemoryRouter><InteractiveQuestionView question={question} index={0}
      expandedBulletPoints={{}} toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    expect(within(screen.getByRole('region', { name: 'Narration script' })).getByText(/This audio uses/).textContent).toBe(narrationText);
    expect(screen.getByRole('link', { name: 'Open native preview' })).toHaveAttribute('href', '/?tab=preview');
    expect(screen.getByText(/ungraded listening activity/)).toHaveTextContent('no answer key or learner score');
    expect(isNonGradedActivity('audio')).toBe(true);
    expect(screen.queryByRole('button', { name: /check|record|retry|answer/i })).not.toBeInTheDocument();
    expect(container.querySelector('audio, iframe, input, textarea')).toBeNull();
  });

  it('keeps audio distinct from recording and dictation and checks text without rewriting canonical bytes', () => {
    expect(isAudioNarrationActivity('audio')).toBe(true);
    for (const type of ['audio-recorder', 'audio-dictation', 'H5P.Audio 1.5', 'audio-injected']) expect(isAudioNarrationActivity(type)).toBe(false);
    const canonical = { narrationText: 'This audio uses an AI-generated voice.\n\n中文🧠 café', audioSynthesisReceiptId: 'a'.repeat(32) };
    expect(audioNarrationEditError(canonical, question.questionText)).toBeNull();
    expect(canonical.narrationText).toBe('This audio uses an AI-generated voice.\n\n中文🧠 café');
    expect(audioNarrationEditError({ ...canonical, narrationText: 'Changed without disclosure' }, question.questionText)).not.toBeNull();
    expect(audioNarrationEditError({ ...canonical, audioSynthesisReceiptId: 'invented URL' }, question.questionText)).not.toBeNull();
    expect(audioNarrationEditError(canonical, '\uD800')).not.toBeNull();
  });
});
