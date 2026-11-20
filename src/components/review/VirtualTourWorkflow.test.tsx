import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ManualQuestionForm from './ManualQuestionForm';
import QuestionCard from './QuestionCard';
import InteractiveQuestionView from './InteractiveQuestionView';
import { useQuestionEditHandlers } from './useQuestionEditHandlers';
import { isNonGradedActivity } from './TextActivityFields';
import { ownedMediaItemCount, ownedMediaTypeForLibrary } from '../../constants/ownedMediaActivityTypes';
import type { ExtendedQuestion } from './reviewTypes';

const api = vi.hoisted(() => ({ create: vi.fn(), list: vi.fn(), sources: vi.fn(), pin: vi.fn(), activity: vi.fn() }));
vi.mock('../../services/api', () => ({ questionsApi: { createQuestion: api.create }, ownedMediaTemplateApi: api }));
const id = 'a'.repeat(24);
const summary = { id, title: 'Teacher saved tour', cardCount: 0, sceneCount: 3, imageCount: 4, audioCount: 3, videoCount: 1, textTrackCount: 1, slotCount: 5, library: 'H5P.ThreeImage 0.5' };
const resource = { _id: 'multiple1', quiz: 'quiz1', type: 'virtual-tour', questionText: 'Read the existing teacher scene topics.',
  content: { nativeActivityVersionId: id }, correctAnswer: null, difficulty: 'moderate', order: 0 } as ExtendedQuestion;
beforeEach(() => {
  vi.clearAllMocks(); api.list.mockResolvedValue([summary]); api.sources.mockResolvedValue([]);
  api.activity.mockResolvedValue(summary); api.create.mockResolvedValue({ question: resource });
});
describe('teacher-owned Virtual Tour (360) authoring and native review', () => {
  it('uses exact native identity and safe scene/reading/unique-file counts', () => {
    expect(ownedMediaTypeForLibrary('H5P.ThreeImage 0.5')).toBe('virtual-tour');
    expect(ownedMediaTypeForLibrary('H5P.ThreeImage 0.6')).toBeNull();
    expect(ownedMediaTypeForLibrary('H5P.ThreeImage 0.5.8')).toBeNull();
    expect(ownedMediaItemCount('virtual-tour', summary)).toBe('3 scenes · 5 reading slots · 4 image files · 3 audio files · 1 video file · 1 text track');
  });

  it('requires a typed saved template and saves only its reference with no scenes, media, routes or child-key fields', async () => {
    const added = vi.fn();
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'virtual-tour', label: 'Virtual Tour (360)' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: '阅读教师已有场景和阅读弹窗。' } });
    expect(screen.getByRole('button', { name: 'Add Question' })).toBeDisabled();
    await screen.findByRole('option', { name: /Teacher saved tour/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' }));
    await waitFor(() => expect(added).toHaveBeenCalled());
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'virtual-tour',
      questionText: '阅读教师已有场景和阅读弹窗。', content: { nativeActivityVersionId: id }, correctAnswer: null }));
    expect(screen.queryByLabelText('Correct Answer')).not.toBeInTheDocument();
  });
  it('binds AI Add to the exact selected private template without inventing images or answers', async () => {
    const generate = vi.fn().mockResolvedValue(undefined);
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'virtual-tour', label: 'Virtual Tour (360)' }]} onQuestionAdded={vi.fn()}
      onGenerateAI={generate} showNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ground the existing scene and popup reading in the selected course material.' } });
    expect(screen.getByRole('button', { name: /Generate Question/ })).toBeDisabled();
    await screen.findByRole('option', { name: /Teacher saved tour/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Question/ }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(-1,
      'Ground the existing scene and popup reading in the selected course material.', 'virtual-tour', id));
  });
  it('labels the root ungraded without inventing a score or all-scenes completion', async () => {
    expect(isNonGradedActivity('virtual-tour')).toBe(true);
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    await screen.findByText(/Teacher saved tour · 3 scenes · 5 reading slots/);
    expect(screen.getByText(/Open the saved scenes and reading popups/)).toHaveTextContent('child practice questions and answers');
    expect(screen.getByText(/This tour is an ungraded reading resource/)).toHaveTextContent('no separate written answer key or automatic all-scenes-viewed completion');
    expect(screen.queryByRole('button', { name: /Check|Show Answer|Retry/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open native preview' })).toHaveAttribute('href', '/?tab=preview');
  });
  it('refuses the unsupported minor as a sealed activity summary', async () => {
    api.activity.mockResolvedValue({ ...summary, library: 'H5P.ThreeImage 0.6' });
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('saved activity version could not be loaded');
    expect(screen.queryByText(/Teacher saved tour ·/)).not.toBeInTheDocument();
  });
  it('keeps the native reference and teacher tour sealed when editing the outer task', async () => {
    const saved = vi.fn();
    function Editor() {
      const [questions, setQuestions] = useState([{ ...resource, isEditing: true }]);
      const handlers = useQuestionEditHandlers(questions, setQuestions);
      return <QuestionCard question={questions[0]} index={0} handlers={handlers} onSave={() => saved(questions[0])}
        onToggleEdit={vi.fn()} onDelete={vi.fn()} onRegenerate={vi.fn()} evidenceMapOpen={false} coverageMap={null}
        coverageLoading={false} coverageError={null} onToggleEvidenceMap={vi.fn()} />;
    }
    render(<MemoryRouter><Editor /></MemoryRouter>);
    await screen.findByText(/Teacher saved tour/);
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '\u0344'.repeat(2000) } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Use the course glossary to review the same scene topics.' } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Use the existing teacher scene topics.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ content: { nativeActivityVersionId: id }, correctAnswer: null,
      questionText: 'Use the course glossary to review the same scene topics.' }));
  });
});
