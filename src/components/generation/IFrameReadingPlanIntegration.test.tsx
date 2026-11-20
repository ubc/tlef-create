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
  ownedMediaTemplateApi: { list: mocks.templates } }));
vi.mock('../../hooks/usePubSub', () => ({ usePubSub: () => ({ showNotification: mocks.notify, publish: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn() }) }));
vi.mock('../../hooks/useSSE', () => ({ useSSE: () => ({ connect: vi.fn(), disconnect: vi.fn(), isConnected: false }) }));
vi.mock('../../hooks/useQuestionGenerationJob', () => ({ isGenerationJobActive: () => false,
  useQuestionGenerationJob: () => ({ start: mocks.start, isBusy: false, job: null }) }));
vi.mock('../../hooks/useFeatureOnboarding', () => ({ useFeatureOnboarding: () => ({ isActive: false, isCompleted: true, complete: vi.fn(), skipAll: vi.fn() }) }));
vi.mock('../onboarding/FeatureCoachmark', () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock('../system-dialog/SystemDialogProvider', () => ({ useSystemDialog: () => ({ showConfirm: vi.fn() }) }));

const row = { type: 'iframe-embed', learningObjective: null, count: 1,
  customPrompt: 'Explain the complete source reading in Chinese, keeping literal <terms>.', useCustomPromptOnly: true };
beforeEach(() => { vi.clearAllMocks(); mocks.readiness.mockResolvedValue({ ready: true }); mocks.start.mockResolvedValue(undefined); HTMLElement.prototype.scrollIntoView = vi.fn(); });
function view() {
  const quiz = { _id: 'quiz1', settings: { planMode: 'manual', targetFormat: 'standalone', planItems: [row] } };
  mocks.getQuiz.mockResolvedValue({ quiz }); mocks.updateQuiz.mockResolvedValue({ quiz });
  const store = configureStore({ reducer: { question: questionReducer, app: () => ({ user: { id: 'owner1' } }), quiz: () => ({ currentQuiz: quiz }) } });
  return render(<Provider store={store}><MemoryRouter><QuestionGeneration learningObjectives={[{ _id: 'lo1', text: 'Explain the source.', order: 0 }]} assignedMaterials={['material1']} quizId="quiz1" /></MemoryRouter></Provider>);
}

describe('IFrame Embed Blueprint generation boundary', () => {
  it('restores a custom row, persists it before durable generation and never asks for a media template', async () => {
    view(); await screen.findByDisplayValue('IFrame Embed');
    expect(screen.getByText(/Each item is one complete ungraded embedded reading/)).toHaveTextContent('6,000 text characters');
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.start).toHaveBeenCalled());
    expect(mocks.updateQuiz).toHaveBeenCalledWith('quiz1', expect.objectContaining({ settings: expect.objectContaining({ planItems: [expect.objectContaining(row)] }) }));
    expect(mocks.start).toHaveBeenCalledWith([expect.objectContaining({ questionType: 'iframe-embed', customPrompt: row.customPrompt, useCustomPromptOnly: true })], 'append');
    expect(mocks.updateQuiz.mock.invocationCallOrder[0]).toBeLessThan(mocks.start.mock.invocationCallOrder[0]);
    expect(mocks.templates).not.toHaveBeenCalled();
    expect(JSON.stringify(mocks.start.mock.calls[0][0])).not.toMatch(/nativeTemplate|sourceURL|readingText|correctAnswer/);
  });
  it('does not dispatch generation if Blueprint persistence fails', async () => {
    view(); mocks.updateQuiz.mockRejectedValueOnce(new Error('Blueprint save refused'));
    await screen.findByDisplayValue('IFrame Embed'); fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', expect.any(String), expect.stringContaining('Blueprint save refused')));
    expect(mocks.start).not.toHaveBeenCalled();
  });
  it.each(['column', 'interactive-book', 'standalone', 'mixed-activity'] as const)('offers IFrame Embed in the actual %s row selector', targetFormat => {
    render(<PlanEditor planItems={[{ id: 'row', type: 'iframe-embed', learningObjectiveId: 'lo1', count: 1 }]}
      learningObjectives={[{ _id: 'lo1', text: 'Explain the source.', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat={targetFormat} />);
    expect(screen.getByRole('option', { name: 'IFrame Embed', exact: true })).toBeInTheDocument();
    expect(screen.queryByLabelText(/template|URL/i)).not.toBeInTheDocument();
  });
  it('does not offer IFrame Embed in a Question Set', () => {
    render(<PlanEditor planItems={[{ id: 'row', type: 'multiple-choice', learningObjectiveId: 'lo1', count: 1 }]}
      learningObjectives={[{ _id: 'lo1', text: 'Explain the source.', order: 0 }]} onPlanItemsChange={vi.fn()} targetFormat="question-set" />);
    expect(screen.queryByRole('option', { name: 'IFrame Embed', exact: true })).not.toBeInTheDocument();
  });
});
