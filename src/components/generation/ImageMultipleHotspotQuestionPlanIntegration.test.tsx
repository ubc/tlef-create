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
const summary = { id, title: 'Pinned teacher diagram', library: 'H5P.ImageMultipleHotspotQuestion 1.0', cardCount: 0,
  hotspotCount: 3, imageCount: 1, effectiveRequiredCount: 2, slotCount: 1 };
const row = { type: 'find-multiple-hotspots', learningObjective: null, count: 1,
  customPrompt: 'Ground the same teacher multi-target task in the course glossary.', useCustomPromptOnly: true };
function view(reference?: string) {
  const quiz = { _id: 'quiz1', settings: { planMode: 'manual', targetFormat: 'standalone',
    planItems: [{ ...row, nativeTemplateVersionId: reference }] } };
  mocks.getQuiz.mockResolvedValue({ quiz }); mocks.updateQuiz.mockResolvedValue({ quiz });
  const store = configureStore({ reducer: { question: questionReducer,
    app: () => ({ user: { id: 'owner1' } }), quiz: () => ({ currentQuiz: quiz }) } });
  return render(<Provider store={store}><MemoryRouter><QuestionGeneration
    learningObjectives={[{ _id: 'lo1', text: 'Explain the teacher multi-target target.', order: 0 }]}
    assignedMaterials={[]} quizId="quiz1" /></MemoryRouter></Provider>);
}
beforeEach(() => {
  vi.clearAllMocks(); mocks.list.mockResolvedValue([summary]); mocks.sources.mockResolvedValue([]);
  mocks.readiness.mockResolvedValue({ ready: true }); mocks.start.mockResolvedValue(undefined);
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

describe('Find Multiple Hotspots saved-template Blueprint boundary', () => {
  it('restores the immutable base and null-objective custom prompt through save and generation', async () => {
    view(id);
    await screen.findByRole('option', { name: /Pinned teacher diagram/ });
    expect(screen.getByLabelText('Saved media template')).toHaveValue(id);
    expect(mocks.list).toHaveBeenCalledWith('quiz1', 'find-multiple-hotspots');
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.start).toHaveBeenCalled());
    expect(mocks.updateQuiz).toHaveBeenCalledWith('quiz1', expect.objectContaining({ settings: expect.objectContaining({
      planItems: [expect.objectContaining({ ...row, nativeTemplateVersionId: id })] }) }));
    expect(mocks.start).toHaveBeenCalledWith([expect.objectContaining({ questionType: 'find-multiple-hotspots',
      nativeTemplateVersionId: id, customPrompt: row.customPrompt, useCustomPromptOnly: true })], 'append');
    expect(mocks.updateQuiz.mock.invocationCallOrder[0]).toBeLessThan(mocks.start.mock.invocationCallOrder[0]);
    const configs = mocks.start.mock.calls[0][0];
    expect(JSON.stringify(configs)).not.toMatch(/hotspotSettings|backgroundImage|correct|computedSettings|\.png/);
  });

  it('blocks an unbound row before Blueprint persistence, readiness or replacement starts', async () => {
    mocks.list.mockResolvedValue([]); view();
    await screen.findByRole('option', { name: 'Choose your saved Find Multiple Hotspots' });
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'Media template required', expect.stringContaining('saved Find Multiple Hotspots')));
    expect(mocks.updateQuiz).not.toHaveBeenCalled(); expect(mocks.readiness).not.toHaveBeenCalled(); expect(mocks.start).not.toHaveBeenCalled();
  });

  it('does not begin generation when the restored Blueprint fails to save', async () => {
    view(id); mocks.updateQuiz.mockRejectedValueOnce(new Error('Blueprint save refused'));
    await screen.findByRole('option', { name: /Pinned teacher diagram/ });
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.updateQuiz).toHaveBeenCalled());
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', expect.any(String), expect.stringContaining('Blueprint save refused')));
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it.each(['standalone', 'mixed-activity'] as const)('offers one saved multiple-hotspot activity in %s with task-only adaptation', targetFormat => {
    render(<PlanEditor planItems={[{ id: 'multiple-hotspots', type: 'find-multiple-hotspots', learningObjectiveId: 'lo1', count: 1 }]}
      learningObjectives={[{ _id: 'lo1', text: 'Review the source order.', order: 0 }]}
      onPlanItemsChange={vi.fn()} targetFormat={targetFormat} />);
    expect(screen.getByRole('option', { name: 'Find Multiple Hotspots', exact: true })).toBeInTheDocument();
    expect(screen.getByText(/one saved multiple-hotspot activity/)).toHaveTextContent('only the existing task instructions');
  });

  it.each(['column', 'interactive-book', 'question-set'] as const)('excludes Find Multiple Hotspots from actual %s row selection', targetFormat => {
    render(<PlanEditor planItems={[{ id: 'row', type: 'multiple-choice', learningObjectiveId: 'lo1', count: 1 }]}
      learningObjectives={[{ _id: 'lo1', text: 'Review the source order.', order: 0 }]}
      onPlanItemsChange={vi.fn()} targetFormat={targetFormat} />);
    expect(screen.queryByRole('option', { name: 'Find Multiple Hotspots', exact: true })).not.toBeInTheDocument();
  });

  it('clears the immutable reference when a teacher changes the row to another media type', async () => {
    const changed = vi.fn();
    render(<PlanEditor planItems={[{ id: 'row', type: 'find-multiple-hotspots', learningObjectiveId: 'lo1', count: 1, nativeTemplateVersionId: id }]}
      learningObjectives={[{ _id: 'lo1', text: 'Review the target.', order: 0 }]}
      onPlanItemsChange={changed} targetFormat="standalone" quizId="quiz1" />);
    await screen.findByRole('option', { name: /Pinned teacher diagram/ });
    fireEvent.change(screen.getByDisplayValue('Find Multiple Hotspots'), { target: { value: 'image-pair' } });
    expect(changed).toHaveBeenCalledWith([expect.objectContaining({ type: 'image-pair', nativeTemplateVersionId: undefined })]);
  });

  it('pins a genuine typed Studio source and exposes only its returned immutable version', async () => {
    const selected = vi.fn();
    mocks.list.mockResolvedValue([]);
    mocks.sources.mockResolvedValue([{ contentId: '17', title: 'Teacher source', library: 'H5P.ImageMultipleHotspotQuestion 1.0' },
      { contentId: '18', title: 'Wrong minor', library: 'H5P.ImageMultipleHotspotQuestion 1.1' }]);
    mocks.pin.mockResolvedValue(summary);
    function Picker() {
      const [value, setValue] = useState('');
      return <OwnedMediaTemplatePicker quizId="quiz1" type="find-multiple-hotspots" value={value}
        onChange={next => { selected(next); setValue(next); }} />;
    }
    render(<Picker />);
    await screen.findByRole('option', { name: /Teacher source · H5P.ImageMultipleHotspotQuestion 1.0/ });
    expect(screen.queryByRole('option', { name: /Wrong minor/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: '17' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    await waitFor(() => expect(selected).toHaveBeenCalledWith(id));
    expect(mocks.pin).toHaveBeenCalledWith('quiz1', '17', expect.stringMatching(/^[a-f\d-]{36}$/i), 'find-multiple-hotspots');
    expect(screen.getByLabelText('Saved media template')).toHaveValue(id);
    expect(screen.getByText(/This saved version stays unchanged/)).toHaveTextContent('3 hotspots · 1 image file · find 2');
  });
});
