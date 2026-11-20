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
const cases = [
  { type: 'collage', label: 'Collage', library: 'H5P.Collage 0.3', wrong: 'H5P.Collage 0.4' },
  { type: 'image-slider', label: 'Image Slider', library: 'H5P.ImageSlider 1.1', wrong: 'H5P.ImageSlider 1.2' }
] as const;
const descriptions = [{ kind: 'alt' as const, label: 'Image 1', text: 'R&D uses x < y; 中文 "说明"' },
  { kind: 'title' as const, label: 'Image 2', text: 'Existing hover meaning &amp; literal' }];
beforeEach(() => vi.clearAllMocks());

describe.each(cases)('$label normal authoring and review', ({ type, library, label, wrong }) => {
  const summary = { id, title: 'Teacher native activity title', library, cardCount: 0, imageCount: 3, descriptionSlots: descriptions };
  const resource = { _id: 'image-resource', quiz: 'quiz1', type, questionText: 'Read the existing descriptions.',
    content: { nativeActivityVersionId: id }, correctAnswer: null, difficulty: 'moderate', order: 0 } as ExtendedQuestion;
  beforeEach(() => {
    api.list.mockResolvedValue([summary]); api.sources.mockResolvedValue([]);
    api.activity.mockResolvedValue(summary); api.create.mockResolvedValue({ question: resource });
  });
  it('saves only an immutable template reference and a null key, with no submitted description or image parameters', async () => {
    const added = vi.fn();
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: type, label }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: '阅读已有描述。' } });
    expect(screen.getByRole('button', { name: 'Add Question' })).toBeDisabled();
    await screen.findByRole('option', { name: /Teacher native activity title/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' }));
    await waitFor(() => expect(added).toHaveBeenCalled());
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ type, content: { nativeActivityVersionId: id }, correctAnswer: null, questionText: '阅读已有描述。' }));
    const request = api.create.mock.calls[0][0];
    expect(request.content).toEqual({ nativeActivityVersionId: id });
    expect(request).not.toHaveProperty('descriptionSlots');
    expect(screen.queryByLabelText('Correct Answer')).not.toBeInTheDocument();
  });
  it('passes the explicit typed reference through AI Add without a description editing control', async () => {
    const generate = vi.fn().mockResolvedValue(undefined);
    render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
      availableQuestionTypes={[{ value: type, label }]} onQuestionAdded={vi.fn()} onGenerateAI={generate} showNotification={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ground the existing teacher meaning in the selected material.' } });
    expect(screen.getByRole('button', { name: /Generate Question/ })).toBeDisabled();
    await screen.findByRole('option', { name: /Teacher native activity title/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Question/ }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(-1, 'Ground the existing teacher meaning in the selected material.', type, id));
  });
  it('displays actual saved alt and hover text as readonly React text, separately from the native title', async () => {
    const { container } = render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    await screen.findByText(/Teacher native activity title · 2 descriptions · 3 image files/);
    expect([...container.querySelectorAll('dd')].map(item => item.textContent)).toEqual(descriptions.map(item => item.text));
    expect(isNonGradedActivity(type)).toBe(true);
    expect(screen.getByText(/This is an ungraded image resource/)).toHaveTextContent('AI does not inspect images');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Check|Show Answer|Retry/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open native preview' })).toHaveAttribute('href', '/?tab=preview');
  });
  it.each([undefined, null, { length: 1 }])('explains an unavailable normal saved projection instead of borrowing source text (%j)', async descriptionSlots => {
    api.activity.mockResolvedValue({ ...summary, descriptionSlots });
    const { container } = render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    expect(await screen.findByText('The image descriptions for this saved version are unavailable. Reload this view or review the source in Studio.')).toBeInTheDocument();
    expect(container.querySelector('dl')).toBeNull();
    expect(screen.queryByText(descriptions[0].text)).not.toBeInTheDocument();
  });
  it('reports a valid empty normal projection without inventing alternative text or hover fields', async () => {
    api.activity.mockResolvedValue({ ...summary, descriptionSlots: [] });
    const { container } = render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    expect(await screen.findByText('This version has no existing alternative or hover text to revise.')).toBeInTheDocument();
    expect(container.querySelector('dl')).toBeNull();
  });
  it('does not expose another minor as the saved description inventory', async () => {
    api.activity.mockResolvedValue({ ...summary, library: wrong });
    render(<MemoryRouter><InteractiveQuestionView question={resource} index={0} expandedBulletPoints={{}}
      toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('saved activity version could not be loaded');
    expect(screen.queryByText(descriptions[0].text)).not.toBeInTheDocument();
  });
});
