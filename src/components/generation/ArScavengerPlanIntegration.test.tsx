import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import QuestionGeneration from './QuestionGeneration';
import PlanEditor from './PlanEditor';
import questionReducer from '../../store/slices/questionSlice';

const mocks = vi.hoisted(() => ({ getQuiz: vi.fn(), updateQuiz: vi.fn(), readiness: vi.fn(), start: vi.fn(), notify: vi.fn(), templates: vi.fn() }));
vi.mock('../../services/api', async original => ({ ...await original<typeof import('../../services/api')>(),
  quizApi: { getQuiz: mocks.getQuiz, updateQuiz: mocks.updateQuiz }, questionsApi: { checkGenerationReadiness: mocks.readiness },
  ownedMediaTemplateApi: { list: mocks.templates, sources: vi.fn().mockResolvedValue([]) } }));
vi.mock('../../hooks/usePubSub', () => ({ usePubSub: () => ({ showNotification: mocks.notify, publish: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn() }) }));
vi.mock('../../hooks/useSSE', () => ({ useSSE: () => ({ connect: vi.fn(), disconnect: vi.fn(), isConnected: false }) }));
vi.mock('../../hooks/useQuestionGenerationJob', () => ({ isGenerationJobActive: () => false,
  useQuestionGenerationJob: () => ({ start: mocks.start, isBusy: false, job: null }) }));
vi.mock('../../hooks/useFeatureOnboarding', () => ({ useFeatureOnboarding: () => ({ isActive: false, isCompleted: true, complete: vi.fn(), skipAll: vi.fn() }) }));
vi.mock('../onboarding/FeatureCoachmark', () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock('../system-dialog/SystemDialogProvider', () => ({ useSystemDialog: () => ({ showConfirm: vi.fn() }) }));

const id = 'a'.repeat(24);
const summary = { id, title: 'Teacher AR', library: 'H5P.ARScavenger 1.4', cardCount: 0, markerCount: 1, slotCount: 1, textSlots: [{ id: 'body', kind: 'body', label: 'Marker 1 reading', text: 'Existing teacher reading.' }] };
const row = { type: 'ar-scavenger', learningObjective: null, count: 1,
  customPrompt: 'Revise existing AR reading while retaining teacher topics.', useCustomPromptOnly: true, nativeTemplateVersionId: id };
beforeEach(() => { vi.clearAllMocks(); mocks.readiness.mockResolvedValue({ ready: true }); mocks.start.mockResolvedValue(undefined); mocks.templates.mockResolvedValue([summary]); HTMLElement.prototype.scrollIntoView = vi.fn(); });
function view(reference: string | undefined = id) {
  const quiz = { _id: 'quiz1', settings: { planMode: 'manual', targetFormat: 'standalone', planItems: [{ ...row, nativeTemplateVersionId: reference }] } };
  mocks.getQuiz.mockResolvedValue({ quiz }); mocks.updateQuiz.mockResolvedValue({ quiz });
  const store = configureStore({ reducer: { question: questionReducer, app: () => ({ user: { id: 'owner1' } }), quiz: () => ({ currentQuiz: quiz }) } });
  return render(<Provider store={store}><MemoryRouter><QuestionGeneration learningObjectives={[{ _id: 'lo1', text: 'Explain the source.', order: 0 }]} assignedMaterials={['material1']} quizId="quiz1" /></MemoryRouter></Provider>);
}

describe('AR Scavenger Blueprint generation boundary', () => {
  it('restores and saves the immutable AR binding before durable generation, without submitting native parameters', async () => {
    view(); await screen.findByRole('option', { name: /Teacher AR/ });
    expect(screen.getByText(/Each item adapts all enabled existing introduction/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.start).toHaveBeenCalled());
    expect(mocks.updateQuiz).toHaveBeenCalledWith('quiz1', expect.objectContaining({ settings: expect.objectContaining({ planItems: [expect.objectContaining(row)] }) }));
    expect(mocks.start).toHaveBeenCalledWith([expect.objectContaining({ questionType: 'ar-scavenger', nativeTemplateVersionId: id, customPrompt: row.customPrompt })], 'append');
    expect(mocks.updateQuiz.mock.invocationCallOrder[0]).toBeLessThan(mocks.start.mock.invocationCallOrder[0]);
    expect(JSON.stringify(mocks.start.mock.calls[0][0])).not.toMatch(/markerPattern|textSlots|textPatches|geometry|correctAnswer/);
  });
  it('blocks an unbound row before saving or dispatching generation', async () => {
    const quiz = { _id: 'quiz1', settings: { planMode: 'manual', targetFormat: 'standalone', planItems: [{ ...row, nativeTemplateVersionId: undefined }] } };
    mocks.getQuiz.mockResolvedValue({ quiz }); mocks.updateQuiz.mockResolvedValue({ quiz });
    const store = configureStore({ reducer: { question: questionReducer, app: () => ({ user: { id: 'owner1' } }), quiz: () => ({ currentQuiz: quiz }) } });
    render(<Provider store={store}><MemoryRouter><QuestionGeneration learningObjectives={[{ _id: 'lo1', text: 'Explain the source.', order: 0 }]} assignedMaterials={['material1']} quizId="quiz1" /></MemoryRouter></Provider>);
    await screen.findByRole('option', { name: /Teacher AR/ }); fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'Media template required', expect.stringContaining('saved AR Scavenger')));
    expect(mocks.updateQuiz).not.toHaveBeenCalled(); expect(mocks.start).not.toHaveBeenCalled();
  });
  it.each(['standalone', 'mixed-activity'] as const)('offers the bound AR row only in %s', targetFormat => {
    render(<PlanEditor planItems={[{ id: 'row', type: 'ar-scavenger', learningObjectiveId: 'lo1', count: 1 }]}
      learningObjectives={[{ _id: 'lo1', text: 'Explain the source.', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat={targetFormat} />);
    expect(screen.getByRole('option', { name: 'AR Scavenger', exact: true })).toBeInTheDocument();
  });
  it.each(['column', 'interactive-book', 'question-set'] as const)('excludes AR in %s', targetFormat => {
    render(<PlanEditor planItems={[{ id: 'row', type: 'multiple-choice', learningObjectiveId: 'lo1', count: 1 }]}
      learningObjectives={[{ _id: 'lo1', text: 'Explain the source.', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat={targetFormat} />);
    expect(screen.queryByRole('option', { name: 'AR Scavenger', exact: true })).not.toBeInTheDocument();
  });
});
