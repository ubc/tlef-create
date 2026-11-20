import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ManualQuestionForm from './ManualQuestionForm';
import QuestionCard from './QuestionCard';
import InteractiveQuestionView from './InteractiveQuestionView';
import { useQuestionEditHandlers } from './useQuestionEditHandlers';
import { isNonGradedActivity } from './TextActivityFields';
import type { ExtendedQuestion } from './reviewTypes';

const api = vi.hoisted(() => ({ create: vi.fn(), list: vi.fn(), sources: vi.fn(), pin: vi.fn(), activity: vi.fn() }));
vi.mock('../../services/api', () => ({ questionsApi: { createQuestion: api.create }, ownedMediaTemplateApi: api }));
const id = 'a'.repeat(24), summary = { id, title: 'Saved teacher comparison', cardCount: 0, imageCount: 2, slotCount: 1, library: 'H5P.ImageJuxtaposition 1.5' };
const resource = { _id: 'jux1', quiz: 'quiz1', type: 'image-juxtaposition', questionText: 'Read the teacher comparison description.', content: { nativeActivityVersionId: id }, correctAnswer: null, difficulty: 'moderate', order: 0 } as ExtendedQuestion;
beforeEach(() => { vi.clearAllMocks(); api.list.mockResolvedValue([summary]); api.sources.mockResolvedValue([]); api.activity.mockResolvedValue(summary); api.create.mockResolvedValue({ question: resource }); });
describe('Image Juxtaposition template-required authoring and ungraded review', () => {
  it('saves only a pinned immutable reference and no answer key, media or coordinates', async () => {
    const added = vi.fn(); render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'image-juxtaposition', label: 'Image Juxtaposition' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: '阅读教师提供的比较说明。' } });
    expect(screen.getByRole('button', { name: 'Add Question' })).toBeDisabled(); await screen.findByRole('option', { name: /Saved teacher comparison/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Use the attached course reading.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' })); await waitFor(() => expect(added).toHaveBeenCalled());
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'image-juxtaposition', questionText: '阅读教师提供的比较说明。', content: { nativeActivityVersionId: id }, correctAnswer: null, explanation: 'Use the attached course reading.' }));
    expect(screen.queryByLabelText('Correct Answer')).not.toBeInTheDocument();
  });
  it('requires the selected typed template before AI Add and sends that exact base version', async () => {
    const generate = vi.fn().mockResolvedValue(undefined); render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'image-juxtaposition', label: 'Image Juxtaposition' }]} onQuestionAdded={vi.fn()} onGenerateAI={generate} showNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' })); fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ground only the comparison reading description in source evidence.' } });
    expect(screen.getByRole('button', { name: /Generate Question/ })).toBeDisabled(); await screen.findByRole('option', { name: /Saved teacher comparison/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } }); fireEvent.click(screen.getByRole('button', { name: /Generate Question/ }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(-1, 'Ground only the comparison reading description in source evidence.', 'image-juxtaposition', id));
  });
  it('offers native comparison controls and accurately avoids grades and an invented completion requirement', async () => {
    expect(isNonGradedActivity('image-juxtaposition')).toBe(true); expect(isNonGradedActivity('memory-game')).toBe(false);
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}} toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    await screen.findByText(/Saved teacher comparison · 2 comparison images/);
    expect(screen.getByText(/mouse or Home, End and arrow keys/)).toBeInTheDocument(); expect(screen.getByText(/Moving the slider/)).toHaveTextContent('does not produce an automatic score or completion result');
    expect(screen.queryByRole('button', { name: /Check|Show Answer/ })).not.toBeInTheDocument(); expect(screen.queryByText(/1\/1/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open native preview' })).toHaveAttribute('href', '/?tab=preview');
  });
  it('edits task/explanation while preserving the sealed native reference and validates plain NFC bounds', async () => {
    const saved = vi.fn(); function Editor() {
      const [questions, setQuestions] = useState([{ ...resource, isEditing: true }]), handlers = useQuestionEditHandlers(questions, setQuestions);
      return <QuestionCard question={questions[0]} index={0} handlers={handlers} onSave={() => saved(questions[0])} onToggleEdit={vi.fn()} onDelete={vi.fn()} onRegenerate={vi.fn()}
        evidenceMapOpen={false} coverageMap={null} coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} />;
    }
    render(<MemoryRouter><Editor /></MemoryRouter>); await screen.findByText(/Saved teacher comparison/);
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '\u0344'.repeat(2000) } }); expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Read the selected source with the saved comparison.' } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Read the teacher comparison description with the source.' } }); fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ content: { nativeActivityVersionId: id }, correctAnswer: null, questionText: 'Read the selected source with the saved comparison.' }));
  });
});
