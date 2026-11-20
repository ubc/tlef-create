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
const id = 'a'.repeat(24), summary = { id, title: 'Saved teacher image choices', cardCount: 0, imageCount: 3, optionCount: 3, slotCount: 1, library: 'H5P.MultiMediaChoice 0.3' };
const resource = { _id: 'find1', quiz: 'quiz1', type: 'multimedia-choice', questionText: 'Read the teacher question body.', content: { nativeActivityVersionId: id }, correctAnswer: null, difficulty: 'moderate', order: 0 } as ExtendedQuestion;
beforeEach(() => { vi.clearAllMocks(); api.list.mockResolvedValue([summary]); api.sources.mockResolvedValue([]); api.activity.mockResolvedValue(summary); api.create.mockResolvedValue({ question: resource }); });
describe('Multimedia Choice teacher-owned authoring and native-scored review', () => {
  it('saves only a pinned immutable reference and no answer key, image options or correct flags', async () => {
    const added = vi.fn(); render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'multimedia-choice', label: 'Multimedia Choice' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: '阅读教师提供的图片选项说明。' } });
    expect(screen.getByRole('button', { name: 'Add Question' })).toBeDisabled(); await screen.findByRole('option', { name: /Saved teacher image choices/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Use the attached course reading.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' })); await waitFor(() => expect(added).toHaveBeenCalled());
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'multimedia-choice', questionText: '阅读教师提供的图片选项说明。', content: { nativeActivityVersionId: id }, correctAnswer: null, explanation: 'Use the attached course reading.' }));
    expect(screen.queryByLabelText('Correct Answer')).not.toBeInTheDocument();
  });
  it('requires the selected typed template before AI Add and sends that exact base version', async () => {
    const generate = vi.fn().mockResolvedValue(undefined); render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'multimedia-choice', label: 'Multimedia Choice' }]} onQuestionAdded={vi.fn()} onGenerateAI={generate} showNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' })); fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ground only the existing question body in source evidence.' } });
    expect(screen.getByRole('button', { name: /Generate Question/ })).toBeDisabled(); await screen.findByRole('option', { name: /Saved teacher image choices/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } }); fireEvent.click(screen.getByRole('button', { name: /Generate Question/ }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(-1, 'Ground only the existing question body in source evidence.', 'multimedia-choice', id));
  });
  it('describes native image-choice grading without creating a React answer key or assuming every maximum is two', async () => {
    expect(isNonGradedActivity('multimedia-choice')).toBe(false);
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}} toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    await screen.findByText(/Saved teacher image choices · 3 image options · 3 image files/);
    expect(screen.getByText(/Select the teacher-defined image choices/)).toHaveTextContent('correct flags, order, alternative text, child metadata, feedback, scoring, retry settings and licenses');
    expect(screen.getByText(/The native player scores/)).toHaveTextContent('Checkbox questions can award partial credit; radio and single-point questions have a maximum of 1');
    expect(screen.getByText(/The native player scores/)).toHaveTextContent('AI does not inspect images or certify the visual answer');
    expect(screen.queryByRole('button', { name: /Check|Show Answer|Retry/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open native preview' })).toHaveAttribute('href', '/?tab=preview');
  });
  it('refuses a result summary from a different native type without treating it as image choices', async () => {
    api.activity.mockResolvedValue({ ...summary, library: 'H5P.ImageHotspots 1.10' });
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}} toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('saved activity version could not be loaded');
    expect(screen.queryByText(/Saved teacher image choices ·/)).not.toBeInTheDocument();
  });
  it('edits task/explanation while preserving the sealed native reference and validates plain NFC bounds', async () => {
    const saved = vi.fn(); function Editor() {
      const [questions, setQuestions] = useState([{ ...resource, isEditing: true }]), handlers = useQuestionEditHandlers(questions, setQuestions);
      return <QuestionCard question={questions[0]} index={0} handlers={handlers} onSave={() => saved(questions[0])} onToggleEdit={vi.fn()} onDelete={vi.fn()} onRegenerate={vi.fn()}
        evidenceMapOpen={false} coverageMap={null} coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} />;
    }
    render(<MemoryRouter><Editor /></MemoryRouter>); await screen.findByText(/Saved teacher image choices/);
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '\u0344'.repeat(2000) } }); expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Read the selected source with the saved image-choice question.' } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Read the teacher question body with the source.' } }); fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ content: { nativeActivityVersionId: id }, correctAnswer: null, questionText: 'Read the selected source with the saved image-choice question.' }));
  });
});
