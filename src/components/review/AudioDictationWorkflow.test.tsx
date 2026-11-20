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
const summary = { id, title: 'Teacher listening activity', cardCount: 0, sentenceCount: 2, audioCount: 4, slotCount: 1, library: 'H5P.Dictation 1.3' };
const resource = { _id: 'dictation1', quiz: 'quiz1', type: 'audio-dictation', questionText: 'Listen to the same teacher recordings.',
  content: { nativeActivityVersionId: id }, correctAnswer: null, difficulty: 'moderate', order: 0 } as ExtendedQuestion;
beforeEach(() => {
  vi.clearAllMocks(); api.list.mockResolvedValue([summary]); api.sources.mockResolvedValue([]);
  api.activity.mockResolvedValue(summary); api.create.mockResolvedValue({ question: resource });
});
describe('teacher-owned Dictation authoring and native review', () => {
  it('requires a typed saved template and saves only its reference with no transcript or recording fields', async () => {
    const added = vi.fn();
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'audio-dictation', label: 'Dictation' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: '听教师录音，输入听到的单词。' } });
    expect(screen.getByRole('button', { name: 'Add Question' })).toBeDisabled();
    await screen.findByRole('option', { name: /Teacher listening activity/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' }));
    await waitFor(() => expect(added).toHaveBeenCalled());
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'audio-dictation',
      questionText: '听教师录音，输入听到的单词。', content: { nativeActivityVersionId: id }, correctAnswer: null }));
    expect(screen.queryByLabelText('Correct Answer')).not.toBeInTheDocument();
  });
  it('binds AI Add to the exact selected private template without inventing recordings', async () => {
    const generate = vi.fn().mockResolvedValue(undefined);
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'audio-dictation', label: 'Dictation' }]} onQuestionAdded={vi.fn()}
      onGenerateAI={generate} showNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ground the existing listening instructions in the selected course material.' } });
    expect(screen.getByRole('button', { name: /Generate Question/ })).toBeDisabled();
    await screen.findByRole('option', { name: /Teacher listening activity/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Question/ }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(-1,
      'Ground the existing listening instructions in the selected course material.', 'audio-dictation', id));
  });
  it('reports real audio counts and native word grading without a React answer field or microphone request', async () => {
    expect(isNonGradedActivity('audio-dictation')).toBe(false);
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    await screen.findByText(/Teacher listening activity · 2 sentences · 4 audio files/);
    expect(screen.getByText(/Listen to each recording/)).toHaveTextContent('transcription answers and alternatives');
    expect(screen.getByText(/The native player scores typed words/)).toHaveTextContent('No microphone or speech recognition is needed');
    expect(screen.queryByRole('button', { name: /Check|Show Answer|Retry/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open native preview' })).toHaveAttribute('href', '/?tab=preview');
  });
  it('refuses the legacy minor as a sealed activity summary', async () => {
    api.activity.mockResolvedValue({ ...summary, library: 'H5P.Dictation 1.4' });
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('saved activity version could not be loaded');
    expect(screen.queryByText(/Teacher listening activity ·/)).not.toBeInTheDocument();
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
    await screen.findByText(/Teacher listening activity/);
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '\u0344'.repeat(2000) } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Use the course glossary to review the same listening task.' } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Use the existing teacher recordings.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ content: { nativeActivityVersionId: id }, correctAnswer: null,
      questionText: 'Use the course glossary to review the same listening task.' }));
  });
});
