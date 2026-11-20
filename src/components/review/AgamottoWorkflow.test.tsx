import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ManualQuestionForm from './ManualQuestionForm';
import MemoryGameContent from './MemoryGameContent';
import QuestionCard from './QuestionCard';
import InteractiveQuestionView from './InteractiveQuestionView';
import { useQuestionEditHandlers } from './useQuestionEditHandlers';
import { isNonGradedActivity } from './TextActivityFields';
import type { ExtendedQuestion } from './reviewTypes';

const api = vi.hoisted(() => ({ create: vi.fn(), list: vi.fn(), sources: vi.fn(), pin: vi.fn(), activity: vi.fn() }));
vi.mock('../../services/api', () => ({ questionsApi: { createQuestion: api.create }, ownedMediaTemplateApi: api }));
const id = 'a'.repeat(24), summary = { id, title: 'Saved teacher sequence', cardCount: 0, imageCount: 3, slotCount: 7, library: 'H5P.Agamotto 1.6' };
const resource = { _id: 'ag1', quiz: 'quiz1', type: 'agamotto', questionText: 'Compare the saved image sequence.', content: { nativeActivityVersionId: id }, correctAnswer: null, difficulty: 'moderate', order: 0 } as ExtendedQuestion;
beforeEach(() => {
  vi.clearAllMocks(); api.list.mockResolvedValue([summary]); api.sources.mockResolvedValue([]); api.activity.mockResolvedValue(summary);
  api.create.mockResolvedValue({ question: resource });
});
describe('Agamotto normal authoring and review', () => {
  it('identifies Agamotto as ungraded while preserving Memory completion scoring', () => {
    expect(isNonGradedActivity('agamotto')).toBe(true); expect(isNonGradedActivity('memory-game')).toBe(false);
  });
  it('clears a previous Memory reference when AI Add changes to an Agamotto resource', async () => {
    api.list.mockImplementation((_quiz, type) => Promise.resolve(type === 'agamotto' ? [summary] : [{ ...summary, title: 'Saved memory', library: 'H5P.MemoryGame 1.3', cardCount: 2 }]));
    const generate = vi.fn(); render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'memory-game', label: 'Memory Game' }, { value: 'agamotto', label: 'Agamotto' }]} onQuestionAdded={vi.fn()} onGenerateAI={generate} showNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    await screen.findByRole('option', { name: /Saved memory/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Adapt the reading text from evidence.' } });
    expect(screen.getByRole('button', { name: /Generate Question/ })).toBeEnabled();
    fireEvent.change(screen.getByDisplayValue('Memory Game'), { target: { value: 'agamotto' } });
    await screen.findByRole('option', { name: /Saved teacher sequence/ });
    expect(screen.getByLabelText('Saved media template')).toHaveValue('');
    expect(screen.getByRole('button', { name: /Generate Question/ })).toBeDisabled(); expect(generate).not.toHaveBeenCalled();
  });
  it('requires a typed pinned template and saves only its reference with a null answer key', async () => {
    const added = vi.fn(); render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'agamotto', label: 'Agamotto' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: '阅读保存的图片说明。' } });
    expect(screen.getByRole('button', { name: 'Add Question' })).toBeDisabled();
    await screen.findByRole('option', { name: /Saved teacher sequence · 3 image items/ });
    expect(api.list).toHaveBeenCalledWith('quiz1', 'agamotto');
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Use the selected source reading.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' })); await waitFor(() => expect(added).toHaveBeenCalled());
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'agamotto', questionText: '阅读保存的图片说明。', content: { nativeActivityVersionId: id }, correctAnswer: null, explanation: 'Use the selected source reading.' }));
    expect(screen.queryByLabelText('Correct Answer')).not.toBeInTheDocument();
  });
  it('passes the Agamotto template to AI Add only after a valid immutable reference is selected', async () => {
    const generate = vi.fn().mockResolvedValue(undefined); render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'agamotto', label: 'Agamotto' }]} onQuestionAdded={vi.fn()} onGenerateAI={generate} showNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Revise the labels and reading descriptions from source evidence.' } });
    expect(screen.getByRole('button', { name: /Generate Question/ })).toBeDisabled();
    await screen.findByRole('option', { name: /Saved teacher sequence/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Question/ }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(-1, 'Revise the labels and reading descriptions from source evidence.', 'agamotto', id));
  });
  it('describes real slider reading, image count and ungraded completion without an answer substitute', async () => {
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}} toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    await screen.findByText(/Saved teacher sequence · 3 image items/);
    expect(screen.getByText(/native slider or arrow keys/)).toBeInTheDocument();
    expect(screen.getByText(/ungraded reading resource/)).toHaveTextContent('without points');
    expect(screen.queryByText(/1\/1/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Check|Show Answer/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open native preview' })).toHaveAttribute('href', '/?tab=preview');
  });
  it('preserves the fixed reference when editing task/explanation and blocks malformed content', async () => {
    const saved = vi.fn(); function Editor() {
      const [questions, setQuestions] = useState([{ ...resource, isEditing: true }]);
      const handlers = useQuestionEditHandlers(questions, setQuestions);
      return <QuestionCard question={questions[0]} index={0} handlers={handlers} onSave={() => saved(questions[0])} onToggleEdit={vi.fn()} onDelete={vi.fn()} onRegenerate={vi.fn()}
        evidenceMapOpen={false} coverageMap={null} coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} />;
    }
    render(<MemoryRouter><Editor /></MemoryRouter>); await screen.findByText(/Saved teacher sequence/);
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Read the source-grounded image descriptions.' } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'mailto:fake@example.com' } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Compare each reading note with the course source.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ questionText: 'Read the source-grounded image descriptions.', content: { nativeActivityVersionId: id }, correctAnswer: null }));
    expect(screen.queryByText('Correct Answer:')).not.toBeInTheDocument();
  });
  it('refuses to label a Memory result as an Agamotto resource', async () => {
    api.activity.mockResolvedValue({ ...summary, library: 'H5P.MemoryGame 1.3', cardCount: 2 });
    render(<MemoryRouter><MemoryGameContent type="agamotto" quizId="quiz1" versionId={id} /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    expect(screen.queryByText(/Saved teacher sequence/)).not.toBeInTheDocument();
  });
});
