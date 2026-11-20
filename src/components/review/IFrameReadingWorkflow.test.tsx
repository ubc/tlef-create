import { useState } from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ManualQuestionForm from './ManualQuestionForm';
import InteractiveQuestionView from './InteractiveQuestionView';
import QuestionCard from './QuestionCard';
import { useQuestionEditHandlers } from './useQuestionEditHandlers';
import { isNonGradedActivity, textActivityAnswer } from './TextActivityFields';
import { iframeReadingError, isIFrameReadingActivity } from './IFrameReadingFields';
import type { ExtendedQuestion } from './reviewTypes';

const api = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('../../services/api', () => ({ questionsApi: { createQuestion: api.create } }));
const readingText = '生态系统 🧠 café e\u0301\n'.repeat(180) + '<script>literal reading, not code</script>\nhttps://example.invalid/printed-text\n最后一句。';
const question = { _id: 'reading1', quiz: 'quiz1', type: 'iframe-embed', questionText: 'Read <task> literal text https://example.invalid/.',
  difficulty: 'moderate', order: 0, content: { readingText }, correctAnswer: null, explanation: '<script>Compare the source evidence.</script>' } as ExtendedQuestion;

beforeEach(() => { vi.clearAllMocks(); api.create.mockResolvedValue({ question }); });
const manual = (generate = vi.fn()) => render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
  availableQuestionTypes={[{ value: 'iframe-embed', label: 'IFrame Embed' }]} onQuestionAdded={vi.fn()}
  onGenerateAI={generate} showNotification={vi.fn()} />);

describe('IFrame Embed plain-text reading workflow', () => {
  it('creates manually entered reading, task and notes with no template, file URL or answer key', async () => {
    manual();
    const add = screen.getByRole('button', { name: 'Add Question' });
    expect(add).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: question.questionText } });
    fireEvent.change(screen.getByLabelText('Reading text'), { target: { value: readingText } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: question.explanation } });
    expect(add).toBeEnabled(); fireEvent.click(add);
    await waitFor(() => expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'iframe-embed',
      questionText: question.questionText, content: { readingText }, explanation: question.explanation, correctAnswer: null })));
    expect(screen.queryByLabelText(/correct answer|source URL|saved media template|recording/i)).not.toBeInTheDocument();
  });

  it('passes only the selected AI type and teacher prompt to the existing durable AI Add path', async () => {
    const generate = vi.fn().mockResolvedValue(undefined); manual(generate);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    expect(screen.getByRole('button', { name: 'Generate Question' })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Explain the course ecology evidence. 中文' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate Question' }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(-1, 'Explain the course ecology evidence. 中文', 'iframe-embed'));
    expect(api.create).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(/template|URL/i)).not.toBeInTheDocument();
  });

  it('edits the complete reading and notes without deriving an answer from its text', () => {
    const save = vi.fn();
    function Card() {
      const [questions, setQuestions] = useState([{ ...question, isEditing: true }]);
      return <QuestionCard question={questions[0]} index={0} handlers={useQuestionEditHandlers(questions, setQuestions)}
        onToggleEdit={vi.fn()} onSave={() => save(questions[0])} onDelete={vi.fn()} onRegenerate={vi.fn()}
        evidenceMapOpen={false} coverageMap={null} coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} />;
    }
    render(<Card />);
    expect(screen.getByLabelText('Reading text')).toHaveValue(readingText);
    expect(screen.getByLabelText('Reading text')).toHaveAttribute('maxlength', '6000');
    const saveButton = screen.getByRole('button', { name: 'Save', exact: true });
    fireEvent.change(screen.getByLabelText('Reading text'), { target: { value: ' ' } }); expect(saveButton).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Reading text'), { target: { value: 'New reading <b>literal</b> 中文🧠' } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'New activity notes.' } });
    fireEvent.click(saveButton);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ content: { readingText: 'New reading <b>literal</b> 中文🧠' },
      explanation: 'New activity notes.', correctAnswer: null }));
    expect(screen.queryByText('Correct Answer:')).not.toBeInTheDocument();
  });

  it('clears stale correctness for reading edits and does not change another question', () => {
    const hook = renderHook(() => { const [questions, setQuestions] = useState([{ ...question, correctAnswer: 'Stale key' } as ExtendedQuestion,
      { ...question, _id: 'tf1', type: 'true-false', content: {}, correctAnswer: true } as ExtendedQuestion]);
      return { questions, handlers: useQuestionEditHandlers(questions, setQuestions) }; });
    act(() => hook.result.current.handlers.updateQuestion('reading1', 'content', { readingText: 'Revised source reading.' }));
    act(() => hook.result.current.handlers.updateQuestion('reading1', 'correctAnswer', 'Invented answer'));
    expect(hook.result.current.questions[0]).toMatchObject({ content: { readingText: 'Revised source reading.' }, correctAnswer: null });
    expect(hook.result.current.questions[1].correctAnswer).toBe(true);
    expect(textActivityAnswer('iframe-embed', { readingText: 'Nothing to grade' })).toBeNull();
  });

  it('shows every reading line as selectable literal text and links to the actual native preview', () => {
    const { container } = render(<MemoryRouter><InteractiveQuestionView question={question} index={0}
      expandedBulletPoints={{}} toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    expect(screen.getByRole('region', { name: 'Reading text' }).textContent).toBe(readingText);
    expect(screen.getByText(question.questionText).textContent).toBe(question.questionText);
    expect(screen.getByRole('region', { name: 'Activity notes' }).querySelector('p')?.textContent).toBe(question.explanation);
    expect(screen.getByRole('region', { name: 'Reading text' })).toHaveStyle({ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' });
    expect(screen.getByRole('link', { name: 'Open native preview' })).toHaveAttribute('href', '/?tab=preview');
    expect(container.querySelector('script, iframe, audio, input, textarea')).toBeNull();
    expect(screen.queryByRole('button', { name: /check|answer|record|retry/i })).not.toBeInTheDocument();
    expect(isNonGradedActivity('iframe-embed')).toBe(true);
  });

  it('accepts Unicode, tabs/newlines and literal markup/URL text without treating it as an embedded source', () => {
    expect(isIFrameReadingActivity('iframe-embed')).toBe(true);
    expect(isIFrameReadingActivity('H5P.IFrameEmbed 1.0')).toBe(false);
    expect(iframeReadingError({ readingText }, '<task> literal', '')).toBeNull();
    expect(iframeReadingError({ readingText: '中'.repeat(6000) }, 'Task')).toBeNull();
    expect(iframeReadingError({ readingText: '🧠'.repeat(3000) + '' }, 'Task')).toBeNull();
    expect(iframeReadingError({ readingText: 'a\t中文\r\nlast' }, 'Task')).toBeNull();
  });

  it.each([
    ['empty', ''], ['whitespace', '  '], ['raw limit', 'a'.repeat(6001)], ['NFC expansion', '\u0344'.repeat(4000)],
    ['unpaired surrogate', '\uD800'], ['embedded BOM', 'text\uFEFFbody'], ['C0 control', 'text\u0000body'], ['C1 control', 'text\u0085body']
  ])('blocks invalid or over-bound readings without truncation: %s', (_label, value) => {
    expect(iframeReadingError({ readingText: value }, 'Task')).not.toBeNull();
  });
  it('validates the full raw and normalized task/notes, including normalization expansion', () => {
    expect(iframeReadingError({ readingText: 'Body' }, 'a'.repeat(2000), 'n'.repeat(5000))).toBeNull();
    expect(iframeReadingError({ readingText: 'Body' }, 'a'.repeat(2001))).not.toBeNull();
    expect(iframeReadingError({ readingText: 'Body' }, '\u0344'.repeat(1500))).not.toBeNull();
    expect(iframeReadingError({ readingText: 'Body' }, 'Task', 'n'.repeat(5001))).not.toBeNull();
    expect(iframeReadingError({ readingText: 'Body' }, 'Task', '\u0344'.repeat(3000))).not.toBeNull();
  });
});
