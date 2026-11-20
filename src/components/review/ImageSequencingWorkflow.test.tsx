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
const id = 'a'.repeat(24);
const summary = { id, title: 'Teacher ordering activity', cardCount: 0, sequenceCount: 3, imageCount: 3, audioCount: 1, slotCount: 1, library: 'H5P.ImageSequencing 1.1' };
const resource = { _id: 'sequence1', quiz: 'quiz1', type: 'image-sequencing', questionText: 'Arrange the same teacher images.',
  content: { nativeActivityVersionId: id }, correctAnswer: null, difficulty: 'moderate', order: 0 } as ExtendedQuestion;
beforeEach(() => {
  vi.clearAllMocks(); api.list.mockResolvedValue([summary]); api.sources.mockResolvedValue([]);
  api.activity.mockResolvedValue(summary); api.create.mockResolvedValue({ question: resource });
});
describe('teacher-owned Image Sequencing authoring and native review', () => {
  it('requires a typed saved template and saves only its reference with no image or order fields', async () => {
    const added = vi.fn();
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'image-sequencing', label: 'Image Sequencing' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: '按原任务排列教师图片。' } });
    expect(screen.getByRole('button', { name: 'Add Question' })).toBeDisabled();
    await screen.findByRole('option', { name: /Teacher ordering activity/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' }));
    await waitFor(() => expect(added).toHaveBeenCalled());
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'image-sequencing',
      questionText: '按原任务排列教师图片。', content: { nativeActivityVersionId: id }, correctAnswer: null }));
    expect(screen.queryByLabelText('Correct Answer')).not.toBeInTheDocument();
  });
  it('binds AI Add to the exact selected private template without inventing images or answers', async () => {
    const generate = vi.fn().mockResolvedValue(undefined);
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'image-sequencing', label: 'Image Sequencing' }]} onQuestionAdded={vi.fn()}
      onGenerateAI={generate} showNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ground the existing ordering instructions in the selected course material.' } });
    expect(screen.getByRole('button', { name: /Generate Question/ })).toBeDisabled();
    await screen.findByRole('option', { name: /Teacher ordering activity/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Question/ }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(-1,
      'Ground the existing ordering instructions in the selected course material.', 'image-sequencing', id));
  });
  it('reports real image/audio counts and native positional grading without a React answer field or microphone request', async () => {
    expect(isNonGradedActivity('image-sequencing')).toBe(false);
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    await screen.findByText(/Teacher ordering activity · 3 image positions · 1 audio files/);
    expect(screen.getByText(/Arrange the saved images/)).toHaveTextContent('teacher-defined correct order');
    expect(screen.getByText(/The native player scores images/)).toHaveTextContent('Retry, Resume and Show Solution');
    expect(screen.queryByRole('button', { name: /Check|Show Answer|Retry/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open native preview' })).toHaveAttribute('href', '/?tab=preview');
  });
  it('refuses the unsupported minor as a sealed activity summary', async () => {
    api.activity.mockResolvedValue({ ...summary, library: 'H5P.ImageSequencing 1.0' });
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('saved activity version could not be loaded');
    expect(screen.queryByText(/Teacher ordering activity ·/)).not.toBeInTheDocument();
  });
  it('keeps the native reference and teacher key sealed when editing the outer task', async () => {
    const saved = vi.fn();
    function Editor() {
      const [questions, setQuestions] = useState([{ ...resource, isEditing: true }]);
      const handlers = useQuestionEditHandlers(questions, setQuestions);
      return <QuestionCard question={questions[0]} index={0} handlers={handlers} onSave={() => saved(questions[0])}
        onToggleEdit={vi.fn()} onDelete={vi.fn()} onRegenerate={vi.fn()} evidenceMapOpen={false} coverageMap={null}
        coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} />;
    }
    render(<MemoryRouter><Editor /></MemoryRouter>);
    await screen.findByText(/Teacher ordering activity/);
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '\u0344'.repeat(2000) } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Use the course glossary to review the same ordering task.' } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Use the existing teacher images.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ content: { nativeActivityVersionId: id }, correctAnswer: null,
      questionText: 'Use the course glossary to review the same ordering task.' }));
  });
});
