import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { useState, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import QuestionGeneration from './QuestionGeneration';
import PlanEditor from './PlanEditor';
import OwnedMediaTemplatePicker from './OwnedMediaTemplatePicker';
import questionReducer from '../../store/slices/questionSlice';

const mocks = vi.hoisted(() => ({ getQuiz: vi.fn(), updateQuiz: vi.fn(), readiness: vi.fn(), start: vi.fn(),
  notify: vi.fn(), list: vi.fn(), sources: vi.fn(), pin: vi.fn() }));
vi.mock('../../services/api', async original => ({ ...await original<typeof import('../../services/api')>(),
  quizApi: { getQuiz: mocks.getQuiz, updateQuiz: mocks.updateQuiz },
  questionsApi: { checkGenerationReadiness: mocks.readiness },
  ownedMediaTemplateApi: { list: mocks.list, sources: mocks.sources, pin: mocks.pin } }));
vi.mock('../../hooks/usePubSub', () => ({ usePubSub: () => ({ showNotification: mocks.notify, publish: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn() }) }));
vi.mock('../../hooks/useSSE', () => ({ useSSE: () => ({ connect: vi.fn(), disconnect: vi.fn(), isConnected: false }) }));
vi.mock('../../hooks/useQuestionGenerationJob', () => ({ isGenerationJobActive: () => false,
  useQuestionGenerationJob: () => ({ start: mocks.start, isBusy: false, job: null }) }));
vi.mock('../../hooks/useFeatureOnboarding', () => ({ useFeatureOnboarding: () => ({ isActive: false, isCompleted: true, complete: vi.fn(), skipAll: vi.fn() }) }));
vi.mock('../onboarding/FeatureCoachmark', () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock('../system-dialog/SystemDialogProvider', () => ({ useSystemDialog: () => ({ showConfirm: vi.fn() }) }));

const id = 'a1'.repeat(12);
const cases = [
  { type: 'collage', label: 'Collage', library: 'H5P.Collage 0.3' },
  { type: 'image-slider', label: 'Image Slider', library: 'H5P.ImageSlider 1.1' }
] as const;
beforeEach(() => {
  vi.clearAllMocks(); mocks.sources.mockResolvedValue([]); mocks.readiness.mockResolvedValue({ ready: true });
  mocks.start.mockResolvedValue(undefined); HTMLElement.prototype.scrollIntoView = vi.fn();
});
describe.each(cases)('$label saved-template Blueprint boundary', ({ type, label, library }) => {
  const summary = { id, title: 'Pinned teacher images', library, cardCount: 0, imageCount: 3,
    descriptionSlots: [{ kind: 'alt', label: 'Image 1', text: 'Existing teacher meaning' }] };
  const row = { type, learningObjective: null, count: 1, customPrompt: 'Revise the existing descriptions while retaining the teacher meaning.', useCustomPromptOnly: true };
  function view(reference?: string) {
    const quiz = { _id: 'quiz1', settings: { planMode: 'manual', targetFormat: 'standalone', planItems: [{ ...row, nativeTemplateVersionId: reference }] } };
    mocks.getQuiz.mockResolvedValue({ quiz }); mocks.updateQuiz.mockResolvedValue({ quiz });
    const store = configureStore({ reducer: { question: questionReducer, app: () => ({ user: { id: 'owner1' } }), quiz: () => ({ currentQuiz: quiz }) } });
    return render(<Provider store={store}><MemoryRouter><QuestionGeneration learningObjectives={[{ _id: 'lo1', text: 'Explain the existing teacher meaning.', order: 0 }]} assignedMaterials={[]} quizId="quiz1" /></MemoryRouter></Provider>);
  }
  beforeEach(() => mocks.list.mockResolvedValue([summary]));
  it('restores a null-objective custom row, saves its immutable reference, then starts generation', async () => {
    view(id); await screen.findByRole('option', { name: /Pinned teacher images/ });
    expect(mocks.list).toHaveBeenCalledWith('quiz1', type);
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.start).toHaveBeenCalled());
    expect(mocks.updateQuiz).toHaveBeenCalledWith('quiz1', expect.objectContaining({ settings: expect.objectContaining({ planItems: [expect.objectContaining({ ...row, nativeTemplateVersionId: id })] }) }));
    expect(mocks.start).toHaveBeenCalledWith([expect.objectContaining({ questionType: type, nativeTemplateVersionId: id, customPrompt: row.customPrompt })], 'append');
    expect(mocks.updateQuiz.mock.invocationCallOrder[0]).toBeLessThan(mocks.start.mock.invocationCallOrder[0]);
    expect(JSON.stringify(mocks.start.mock.calls[0][0])).not.toMatch(/descriptionSlots|layout|crop|decorative|\.png|correctAnswer/);
  });
  it('blocks an unbound row before persistence or generation', async () => {
    mocks.list.mockResolvedValue([]); view(); await screen.findByRole('option', { name: `Choose your saved ${label}` });
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'Media template required', expect.stringContaining(`saved ${label}`)));
    expect(mocks.updateQuiz).not.toHaveBeenCalled(); expect(mocks.readiness).not.toHaveBeenCalled(); expect(mocks.start).not.toHaveBeenCalled();
  });
  it('aborts generation when saving the restored Blueprint fails', async () => {
    view(id); mocks.updateQuiz.mockRejectedValueOnce(new Error('Blueprint save refused'));
    await screen.findByRole('option', { name: /Pinned teacher images/ }); fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', expect.any(String), expect.stringContaining('Blueprint save refused')));
    expect(mocks.start).not.toHaveBeenCalled();
  });
  it.each(['column', 'interactive-book', 'standalone', 'mixed-activity'] as const)('offers the real %s row selector', targetFormat => {
    render(<PlanEditor planItems={[{ id: 'images', type, learningObjectiveId: 'lo1', count: 1 }]} learningObjectives={[{ _id: 'lo1', text: 'Review the source.', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat={targetFormat} />);
    expect(screen.getByRole('option', { name: label, exact: true })).toBeInTheDocument();
    expect(screen.getByText(/Each item revises only existing alternative text/)).toHaveTextContent('nonempty hover text');
  });
  it('does not offer the type in a Question Set', () => {
    render(<PlanEditor planItems={[{ id: 'row', type: 'multiple-choice', learningObjectiveId: 'lo1', count: 1 }]} learningObjectives={[{ _id: 'lo1', text: 'Review the source.', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat="question-set" />);
    expect(screen.queryByRole('option', { name: label, exact: true })).not.toBeInTheDocument();
  });
  it('clears a template reference when the Blueprint type changes', async () => {
    const changed = vi.fn();
    render(<PlanEditor planItems={[{ id: 'row', type, learningObjectiveId: 'lo1', count: 1, nativeTemplateVersionId: id }]} learningObjectives={[{ _id: 'lo1', text: 'Review the source.', order: 0 }]} onPlanItemsChange={changed} targetFormat="standalone" quizId="quiz1" />);
    await screen.findByRole('option', { name: /Pinned teacher images/ });
    fireEvent.change(screen.getByDisplayValue(label), { target: { value: 'memory-game' } });
    expect(changed).toHaveBeenCalledWith([expect.objectContaining({ type: 'memory-game', nativeTemplateVersionId: undefined })]);
  });
  it.each([undefined, null, { length: 1 }])('shows an unavailable selected-template projection without source fallback (%j)', async descriptionSlots => {
    mocks.list.mockResolvedValue([{ ...summary, descriptionSlots }]);
    const { container } = render(<OwnedMediaTemplatePicker quizId="quiz1" type={type} value={id} onChange={vi.fn()} />);
    expect(await screen.findByText('The image descriptions for this template version are unavailable. Reload saved templates or review the source in Studio.')).toBeInTheDocument();
    expect(container.querySelector('dl')).toBeNull();
    expect(screen.queryByText('Existing teacher meaning')).not.toBeInTheDocument();
  });
  it('reports an actual zero-description inventory without creating new fields', async () => {
    mocks.list.mockResolvedValue([{ ...summary, descriptionSlots: [] }]);
    const { container } = render(<OwnedMediaTemplatePicker quizId="quiz1" type={type} value={id} onChange={vi.fn()} />);
    expect(await screen.findByText('This version has no existing alternative or hover text to revise.')).toBeInTheDocument();
    expect(container.querySelector('dl')).toBeNull();
  });
  it('pins the typed source and shows its actual returned descriptions without including them in the pin request', async () => {
    mocks.list.mockResolvedValue([]); mocks.sources.mockResolvedValue([{ contentId: '17', title: 'Teacher source', library }]); mocks.pin.mockResolvedValue(summary);
    function Picker() { const [value, setValue] = useState(''); return <OwnedMediaTemplatePicker quizId="quiz1" type={type} value={value} onChange={setValue} />; }
    const { container } = render(<Picker />);
    await screen.findByRole('option', { name: `Teacher source · ${library}` });
    fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: '17' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    await waitFor(() => expect(screen.getByLabelText('Saved media template')).toHaveValue(id));
    expect(mocks.pin).toHaveBeenCalledWith('quiz1', '17', expect.stringMatching(/^[a-f\d-]{36}$/i), type);
    expect(container.querySelector('dd')?.textContent).toBe('Existing teacher meaning');
    expect(container.querySelector('dl input, dl textarea')).toBeNull();
  });
});
