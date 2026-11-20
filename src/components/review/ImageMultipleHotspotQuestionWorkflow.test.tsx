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
const summary = { id, title: 'Teacher multiple-target activity', cardCount: 0, hotspotCount: 3, imageCount: 1, effectiveRequiredCount: 2, slotCount: 1, library: 'H5P.ImageMultipleHotspotQuestion 1.0' };
const resource = { _id: 'multiple1', quiz: 'quiz1', type: 'find-multiple-hotspots', questionText: 'Find the same two teacher target regions.',
  content: { nativeActivityVersionId: id }, correctAnswer: null, difficulty: 'moderate', order: 0 } as ExtendedQuestion;
beforeEach(() => {
  vi.clearAllMocks(); api.list.mockResolvedValue([summary]); api.sources.mockResolvedValue([]);
  api.activity.mockResolvedValue(summary); api.create.mockResolvedValue({ question: resource });
});
describe('teacher-owned Find Multiple Hotspots authoring and native review', () => {
  it('distinguishes total regions from server-derived required count without inventing a missing threshold', () => {
    expect(ownedMediaTypeForLibrary('H5P.ImageMultipleHotspotQuestion 1.0')).toBe('find-multiple-hotspots');
    expect(ownedMediaTypeForLibrary('H5P.ImageHotspotQuestion 1.8')).toBe('find-the-hotspot');
    expect(ownedMediaItemCount('find-multiple-hotspots', summary)).toBe('3 hotspots · 1 image file · find 2');
    const { effectiveRequiredCount: _count, ...legacy } = summary;
    expect(ownedMediaItemCount('find-multiple-hotspots', legacy)).toBe('3 hotspots · 1 image file');
    expect(ownedMediaItemCount('find-multiple-hotspots', { ...summary, effectiveRequiredCount: 0 })).toBe('3 hotspots · 1 image file');
  });

  it('requires a typed saved template and saves only its reference with no image, geometry, threshold or key fields', async () => {
    const added = vi.fn();
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'find-multiple-hotspots', label: 'Find Multiple Hotspots' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: '找出原任务中的两个教师目标区域。' } });
    expect(screen.getByRole('button', { name: 'Add Question' })).toBeDisabled();
    await screen.findByRole('option', { name: /Teacher multiple-target activity/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' }));
    await waitFor(() => expect(added).toHaveBeenCalled());
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'find-multiple-hotspots',
      questionText: '找出原任务中的两个教师目标区域。', content: { nativeActivityVersionId: id }, correctAnswer: null }));
    expect(screen.queryByLabelText('Correct Answer')).not.toBeInTheDocument();
  });
  it('binds AI Add to the exact selected private template without inventing images or answers', async () => {
    const generate = vi.fn().mockResolvedValue(undefined);
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'find-multiple-hotspots', label: 'Find Multiple Hotspots' }]} onQuestionAdded={vi.fn()}
      onGenerateAI={generate} showNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ground the existing multi-target instructions in the selected course material.' } });
    expect(screen.getByRole('button', { name: /Generate Question/ })).toBeDisabled();
    await screen.findByRole('option', { name: /Teacher multiple-target activity/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Question/ }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(-1,
      'Ground the existing multi-target instructions in the selected course material.', 'find-multiple-hotspots', id));
  });
  it('reports real region/image counts and native accumulated-region grading without a React answer field or microphone request', async () => {
    expect(isNonGradedActivity('find-multiple-hotspots')).toBe(false);
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    await screen.findByText(/Teacher multiple-target activity · 3 hotspots · 1 image file · find 2/);
    expect(screen.getByText(/Select the teacher-defined target regions/)).toHaveTextContent('completion threshold');
    expect(screen.getByText(/The native player reports accumulated correct-region points/)).toHaveTextContent('teacher-required total');
    expect(screen.getByText(/The native player reports accumulated correct-region points/)).toHaveTextContent('Native keyboard hotspot answering is unavailable');
    expect(screen.queryByRole('button', { name: /Check|Show Answer|Retry/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open native preview' })).toHaveAttribute('href', '/?tab=preview');
  });
  it('refuses the unsupported minor as a sealed activity summary', async () => {
    api.activity.mockResolvedValue({ ...summary, library: 'H5P.ImageMultipleHotspotQuestion 1.1' });
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('saved activity version could not be loaded');
    expect(screen.queryByText(/Teacher multiple-target activity ·/)).not.toBeInTheDocument();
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
    await screen.findByText(/Teacher multiple-target activity/);
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '\u0344'.repeat(2000) } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Use the course glossary to review the same multi-target task.' } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Use the existing teacher regions.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ content: { nativeActivityVersionId: id }, correctAnswer: null,
      questionText: 'Use the course glossary to review the same multi-target task.' }));
  });
});
