import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ManualQuestionForm from './ManualQuestionForm';
import MemoryGameContent, { memoryGameTextError } from './MemoryGameContent';
import QuestionCard from './QuestionCard';
import { useQuestionEditHandlers } from './useQuestionEditHandlers';
import type { ExtendedQuestion } from './reviewTypes';
const api = vi.hoisted(() => ({ create: vi.fn(), list: vi.fn(), sources: vi.fn(), pin: vi.fn(), activity: vi.fn() }));
vi.mock('../../services/api', () => ({ questionsApi: { createQuestion: api.create }, ownedMediaTemplateApi: api }));
const id = 'a'.repeat(24), summary = { id, title: 'Saved source game', cardCount: 2, library: 'H5P.MemoryGame 1.3' };
beforeEach(() => { vi.clearAllMocks(); api.list.mockResolvedValue([summary]); api.sources.mockResolvedValue([]); api.activity.mockResolvedValue(summary); api.create.mockResolvedValue({ question: { _id: 'memory1' } }); });
describe('Memory normal authoring and review', () => {
  it('requires a real pinned reference and posts no invented media, cards or text answer key', async () => {
    const added = vi.fn(); render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'memory-game', label: 'Memory Game' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: '配对已保存图片。' } });
    const add = screen.getByRole('button', { name: 'Add Question' }); expect(add).toBeDisabled();
    await screen.findByRole('option', { name: /Saved source game/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Use the source descriptions.' } });
    fireEvent.click(add); await waitFor(() => expect(added).toHaveBeenCalled());
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ questionText: '配对已保存图片。', content: { nativeActivityVersionId: id }, correctAnswer: null, explanation: 'Use the source descriptions.' }));
    expect(screen.queryByLabelText('Correct Answer')).not.toBeInTheDocument();
  });
  it('requires the template in AI Add and forwards its reference with a custom-only prompt', async () => {
    const generate = vi.fn().mockResolvedValue(undefined); render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'memory-game', label: 'Memory Game' }]} onQuestionAdded={vi.fn()} onGenerateAI={generate} showNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Adapt the source card descriptions.' } });
    const generateButton = screen.getByRole('button', { name: /Generate Question/ }); expect(generateButton).toBeDisabled();
    await screen.findByRole('option', { name: /Saved source game/ }); fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(generateButton); await waitFor(() => expect(generate).toHaveBeenCalledWith(-1, 'Adapt the source card descriptions.', 'memory-game', id));
  });
  it('loads the result version through its owned API and exposes native playback without a React answer substitute', async () => {
    render(<MemoryRouter><MemoryGameContent quizId="quiz1" versionId={id} /></MemoryRouter>);
    await screen.findByText(/Saved source game/); expect(api.activity).toHaveBeenCalledWith('quiz1', id);
    expect(screen.getByRole('link', { name: 'Open native preview' })).toHaveAttribute('href', '/?tab=preview');
    expect(screen.getByText(/completion as 1\/1/)).toHaveTextContent('no separate written answer key');
  });
  it('saves task edits without replacing the media reference or exposing a correct-answer editor', async () => {
    const saved = vi.fn(); function Editor() {
      const [questions, setQuestions] = useState<ExtendedQuestion[]>([{ _id: 'memory1', quiz: 'quiz1', type: 'memory-game', questionText: 'Match the saved cards.', content: { nativeActivityVersionId: id }, correctAnswer: null, difficulty: 'moderate', order: 0, isEditing: true } as ExtendedQuestion]);
      const handlers = useQuestionEditHandlers(questions, setQuestions);
      return <QuestionCard question={questions[0]} index={0} handlers={handlers} onSave={() => saved(questions[0])} onToggleEdit={vi.fn()} onDelete={vi.fn()} onRegenerate={vi.fn()}
        evidenceMapOpen={false} coverageMap={null} coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} />;
    }
    render(<MemoryRouter><Editor /></MemoryRouter>); await screen.findByText(/Saved source game/);
    const task = screen.getAllByRole('textbox')[0]; fireEvent.change(task, { target: { value: 'Match the source image cards.' } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: '<img src="fake.png">' } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled(); fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Use the course evidence.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' })); expect(saved).toHaveBeenCalledWith(expect.objectContaining({ questionText: 'Match the source image cards.', content: { nativeActivityVersionId: id }, correctAnswer: null }));
    expect(screen.queryByText('Correct Answer:')).not.toBeInTheDocument();
  });
  it('validates task and optional explanation bounds, URLs, HTML and malformed Unicode while accepting Chinese', () => {
    expect(memoryGameTextError('配对图片。', '', id)).toBeNull(); expect(memoryGameTextError('a'.repeat(2000), 'b'.repeat(5000), id)).toBeNull();
    expect(memoryGameTextError('Compare A > B.', '', id)).toBeNull();
    expect(memoryGameTextError(` ${'a'.repeat(2000)}`, '', id)).toMatch(/plain text task/);
    for (const task of ['', 'a'.repeat(2001), '<img>', 'https://example.com', '\ud800']) expect(memoryGameTextError(task, '', id)).toMatch(/plain text task/);
    expect(memoryGameTextError('Match cards.', 'a'.repeat(5001), id)).toMatch(/optional explanation/);
    expect(memoryGameTextError('Match cards.', '', 'source1')).toMatch(/saved Memory Game/);
  });
});
