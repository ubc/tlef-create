import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ManualQuestionForm from './ManualQuestionForm';
import InteractiveQuestionView from './InteractiveQuestionView';
import { isNonGradedActivity } from './TextActivityFields';
import { ownedMediaItemCount, ownedMediaTypeForLibrary } from '../../constants/ownedMediaActivityTypes';
import type { ExtendedQuestion } from './reviewTypes';

const api = vi.hoisted(() => ({ create: vi.fn(), list: vi.fn(), sources: vi.fn(), pin: vi.fn(), activity: vi.fn() }));
vi.mock('../../services/api', () => ({ questionsApi: { createQuestion: api.create }, ownedMediaTemplateApi: api }));
const id = 'a'.repeat(24);
const summary = { id, title: 'Teacher saved video', cardCount: 0, slotCount: 2, videoCount: 2, textTrackCount: 1,
  library: 'H5P.InteractiveVideo 1.28', scoringMode: 'source-native', hasSubmitScreen: true };
const resource = { _id: 'video1', quiz: 'quiz1', type: 'interactive-video', questionText: 'Read the teacher safety relationships.',
  content: { nativeActivityVersionId: id }, correctAnswer: null, difficulty: 'moderate', order: 0 } as ExtendedQuestion;
beforeEach(() => {
  vi.clearAllMocks(); api.list.mockResolvedValue([summary]); api.sources.mockResolvedValue([]);
  api.activity.mockResolvedValue(summary); api.create.mockResolvedValue({ question: resource });
});

describe('saved Interactive Video normal authoring and review', () => {
  it('distinguishes source-native scoring from a statically ungraded activity', () => {
    expect(ownedMediaTypeForLibrary('H5P.InteractiveVideo 1.28')).toBe('interactive-video');
    expect(ownedMediaTypeForLibrary('H5P.InteractiveVideo 1.27')).toBeNull();
    expect(ownedMediaTypeForLibrary('H5P.InteractiveVideo 1.28.37')).toBeNull();
    expect(isNonGradedActivity('interactive-video')).toBe(false);
    expect(ownedMediaItemCount('interactive-video', summary)).toBe('2 reading slots · 2 video files · 1 text track · submission configured; check native scoring');
    expect(ownedMediaItemCount('interactive-video', { ...summary, hasSubmitScreen: false })).toContain('no native submission screen');
  });
  it('saves only the chosen immutable reference without an authored answer or score', async () => {
    const added = vi.fn();
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'interactive-video', label: 'Interactive Video' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: '阅读已有的视频文字。' } });
    expect(screen.getByRole('button', { name: 'Add Question' })).toBeDisabled();
    await screen.findByRole('option', { name: /Teacher saved video/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' }));
    await waitFor(() => expect(added).toHaveBeenCalled());
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'interactive-video',
      content: { nativeActivityVersionId: id }, correctAnswer: null, questionText: '阅读已有的视频文字。' }));
    expect(screen.queryByLabelText('Correct Answer')).not.toBeInTheDocument();
  });
  it('passes the explicit template binding through AI Add', async () => {
    const generate = vi.fn().mockResolvedValue(undefined);
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: 'interactive-video', label: 'Interactive Video' }]} onQuestionAdded={vi.fn()}
      onGenerateAI={generate} showNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ground the existing reading in the selected materials.' } });
    expect(screen.getByRole('button', { name: /Generate Question/ })).toBeDisabled();
    await screen.findByRole('option', { name: /Teacher saved video/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Question/ }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(-1,
      'Ground the existing reading in the selected materials.', 'interactive-video', id));
  });
  it('explains actual preview submission and manual grading without making an outer Check button', async () => {
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    await screen.findByText(/Teacher saved video · 2 reading slots/);
    expect(screen.getByText(/Scoring follows the saved activity/)).toHaveTextContent('Reading-only videos do not earn points');
    expect(screen.getByText(/Scoring follows the saved activity/)).toHaveTextContent('Responses requiring manual grading cannot supply an automatic grade');
    expect(screen.queryByRole('button', { name: /Check|Show Answer|Retry/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open native preview' })).toHaveAttribute('href', '/?tab=preview');
  });
  it('refuses a summary for a different native minor', async () => {
    api.activity.mockResolvedValue({ ...summary, library: 'H5P.InteractiveVideo 1.27' });
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('saved activity version could not be loaded');
    expect(screen.queryByText(/Teacher saved video ·/)).not.toBeInTheDocument();
  });
});
