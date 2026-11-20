import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import QuestionGeneration from './QuestionGeneration';
import questionReducer from '../../store/slices/questionSlice';
const mocks = vi.hoisted(() => ({ getQuiz: vi.fn(), updateQuiz: vi.fn(), readiness: vi.fn(), start: vi.fn(), notify: vi.fn(), list: vi.fn(), sources: vi.fn(), pin: vi.fn() }));
vi.mock('../../services/api', async original => ({ ...await original<typeof import('../../services/api')>(),
  quizApi: { getQuiz: mocks.getQuiz, updateQuiz: mocks.updateQuiz }, questionsApi: { checkGenerationReadiness: mocks.readiness },
  ownedMediaTemplateApi: { list: mocks.list, sources: mocks.sources, pin: mocks.pin } }));
vi.mock('../../hooks/usePubSub', () => ({ usePubSub: () => ({ showNotification: mocks.notify, publish: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn() }) }));
vi.mock('../../hooks/useSSE', () => ({ useSSE: () => ({ connect: vi.fn(), disconnect: vi.fn(), isConnected: false }) }));
vi.mock('../../hooks/useQuestionGenerationJob', () => ({ isGenerationJobActive: () => false,
  useQuestionGenerationJob: () => ({ start: mocks.start, isBusy: false, job: null }) }));
vi.mock('../../hooks/useFeatureOnboarding', () => ({ useFeatureOnboarding: () => ({ isActive: false, isCompleted: true, complete: vi.fn(), skipAll: vi.fn() }) }));
vi.mock('../onboarding/FeatureCoachmark', () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock('../system-dialog/SystemDialogProvider', () => ({ useSystemDialog: () => ({ showConfirm: vi.fn() }) }));
const id = 'a'.repeat(24), row = { type: 'memory-game', learningObjective: null, count: 1, customPrompt: 'Adapt the source descriptions.', useCustomPromptOnly: true };
function view(reference?: string, type = 'memory-game') {
  const quiz = { _id: 'quiz1', settings: { planMode: 'manual', targetFormat: 'standalone', planItems: [{ ...row, type, nativeTemplateVersionId: reference }] } };
  mocks.getQuiz.mockResolvedValue({ quiz }); mocks.updateQuiz.mockResolvedValue({ quiz });
  const store = configureStore({ reducer: { question: questionReducer, app: () => ({ user: { id: 'owner1' } }), quiz: () => ({ currentQuiz: quiz }) } });
  return render(<Provider store={store}><MemoryRouter><QuestionGeneration learningObjectives={[{ _id: 'lo1', text: 'Recall the source concepts.', order: 0 }]} assignedMaterials={[]} quizId="quiz1" /></MemoryRouter></Provider>);
}
beforeEach(() => { vi.clearAllMocks(); mocks.list.mockResolvedValue([{ id, title: 'Pinned source', library: 'H5P.MemoryGame 1.3', cardCount: 2 }]);
  mocks.sources.mockResolvedValue([]); mocks.readiness.mockResolvedValue({ ready: true }); mocks.start.mockResolvedValue(undefined);
  HTMLElement.prototype.scrollIntoView = vi.fn(); });
describe('Memory Blueprint save and generation boundary', () => {
  it('restores the Dictation template and null-objective custom row through save and generation', async () => {
    mocks.list.mockResolvedValue([{ id, title: 'Pinned listening source', library: 'H5P.Dictation 1.3', sentenceCount: 2, audioCount: 4, slotCount: 1, cardCount: 0 }]);
    view(id, 'audio-dictation'); await screen.findByRole('option', { name: /Pinned listening source/ });
    expect(screen.getByLabelText('Saved media template')).toHaveValue(id);
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.start).toHaveBeenCalled());
    expect(mocks.updateQuiz).toHaveBeenCalledWith('quiz1', expect.objectContaining({ settings: expect.objectContaining({ planItems: [expect.objectContaining({
      type: 'audio-dictation', nativeTemplateVersionId: id, learningObjective: null, customPrompt: row.customPrompt, useCustomPromptOnly: true })] }) }));
    expect(mocks.start).toHaveBeenCalledWith([expect.objectContaining({ questionType: 'audio-dictation', nativeTemplateVersionId: id, useCustomPromptOnly: true })], 'append');
  });
  it('blocks an unbound Dictation row before saving or replacing existing questions', async () => {
    mocks.list.mockResolvedValue([]); view(undefined, 'audio-dictation');
    await screen.findByRole('option', { name: 'Choose your saved Dictation' });
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'Media template required', expect.stringContaining('saved Dictation')));
    expect(mocks.updateQuiz).not.toHaveBeenCalled(); expect(mocks.readiness).not.toHaveBeenCalled(); expect(mocks.start).not.toHaveBeenCalled();
  });
  it('restores a Multimedia Choice base through Blueprint save and durable generation without inventing option data', async () => {
    mocks.list.mockResolvedValue([{ id, title: 'Pinned image choices', library: 'H5P.MultiMediaChoice 0.3', imageCount: 3, optionCount: 3, slotCount: 1, cardCount: 0 }]);
    view(id, 'multimedia-choice'); await screen.findByRole('option', { name: /Pinned image choices/ });
    expect(screen.getByLabelText('Saved media template')).toHaveValue(id);
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' })); await waitFor(() => expect(mocks.start).toHaveBeenCalled());
    expect(mocks.updateQuiz).toHaveBeenCalledWith('quiz1', expect.objectContaining({ settings: expect.objectContaining({ planItems: [expect.objectContaining({ type: 'multimedia-choice', nativeTemplateVersionId: id, learningObjective: null, customPrompt: row.customPrompt, useCustomPromptOnly: true })] }) }));
    expect(mocks.start).toHaveBeenCalledWith([expect.objectContaining({ questionType: 'multimedia-choice', nativeTemplateVersionId: id, useCustomPromptOnly: true })], 'append');
  });
  it('blocks Multimedia Choice without a template before saving or replacing existing questions', async () => {
    mocks.list.mockResolvedValue([]); view(undefined, 'multimedia-choice');
    await screen.findByRole('option', { name: 'Choose your saved Multimedia Choice' }); fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'Media template required', expect.stringContaining('saved Multimedia Choice')));
    expect(mocks.updateQuiz).not.toHaveBeenCalled(); expect(mocks.readiness).not.toHaveBeenCalled(); expect(mocks.start).not.toHaveBeenCalled();
  });
  it('restores a Find the Hotspot pin and sends its exact base after successful Blueprint persistence', async () => {
    mocks.list.mockResolvedValue([{ id, title: 'Pinned teacher target', library: 'H5P.ImageHotspotQuestion 1.8', imageCount: 1, hotspotCount: 2, slotCount: 1, cardCount: 0 }]);
    view(id, 'find-the-hotspot'); await screen.findByRole('option', { name: /Pinned teacher target/ });
    expect(screen.getByLabelText('Saved media template')).toHaveValue(id);
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' })); await waitFor(() => expect(mocks.start).toHaveBeenCalled());
    expect(mocks.updateQuiz).toHaveBeenCalledWith('quiz1', expect.objectContaining({ settings: expect.objectContaining({ planItems: [expect.objectContaining({ type: 'find-the-hotspot', nativeTemplateVersionId: id, learningObjective: null, customPrompt: row.customPrompt, useCustomPromptOnly: true })] }) }));
    expect(mocks.start).toHaveBeenCalledWith([expect.objectContaining({ questionType: 'find-the-hotspot', nativeTemplateVersionId: id, useCustomPromptOnly: true })], 'append');
  });
  it('blocks Find the Hotspot without a pin before saving or replacing questions', async () => {
    mocks.list.mockResolvedValue([]); view(undefined, 'find-the-hotspot');
    await screen.findByRole('option', { name: 'Choose your saved Find the Hotspot' });
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'Media template required', expect.stringContaining('saved Find the Hotspot')));
    expect(mocks.updateQuiz).not.toHaveBeenCalled(); expect(mocks.readiness).not.toHaveBeenCalled(); expect(mocks.start).not.toHaveBeenCalled();
  });
  it('retains the pairing base version through restored Manual Blueprint and durable generation', async () => {
    mocks.list.mockResolvedValue([{ id, title: 'Pinned teacher pairing', library: 'H5P.ImagePair 1.4', imageCount: 4, pairCount: 2, slotCount: 1, cardCount: 0 }]);
    view(id, 'image-pair'); await screen.findByRole('option', { name: /Pinned teacher pairing/ });
    expect(screen.getByLabelText('Saved media template')).toHaveValue(id);
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' })); await waitFor(() => expect(mocks.start).toHaveBeenCalled());
    expect(mocks.updateQuiz).toHaveBeenCalledWith('quiz1', expect.objectContaining({ settings: expect.objectContaining({ planItems: [expect.objectContaining({ type: 'image-pair', nativeTemplateVersionId: id, learningObjective: null, customPrompt: row.customPrompt, useCustomPromptOnly: true })] }) }));
    expect(mocks.start).toHaveBeenCalledWith([expect.objectContaining({ questionType: 'image-pair', nativeTemplateVersionId: id, useCustomPromptOnly: true })], 'append');
  });
  it('blocks a pairing row without a saved template before Blueprint persistence or replacement', async () => {
    mocks.list.mockResolvedValue([]); view(undefined, 'image-pair');
    await screen.findByRole('option', { name: 'Choose your saved Image Pair' });
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'Media template required', expect.stringContaining('saved Image Pair')));
    expect(mocks.updateQuiz).not.toHaveBeenCalled(); expect(mocks.readiness).not.toHaveBeenCalled(); expect(mocks.start).not.toHaveBeenCalled();
  });
  it('retains the comparison base version through restored Manual Blueprint and durable generation', async () => {
    mocks.list.mockResolvedValue([{ id, title: 'Pinned teacher comparison', library: 'H5P.ImageJuxtaposition 1.5', imageCount: 2, slotCount: 1, cardCount: 0 }]);
    view(id, 'image-juxtaposition'); await screen.findByRole('option', { name: /Pinned teacher comparison/ });
    expect(screen.getByLabelText('Saved media template')).toHaveValue(id);
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' })); await waitFor(() => expect(mocks.start).toHaveBeenCalled());
    expect(mocks.updateQuiz).toHaveBeenCalledWith('quiz1', expect.objectContaining({ settings: expect.objectContaining({ planItems: [expect.objectContaining({ type: 'image-juxtaposition', nativeTemplateVersionId: id, learningObjective: null, customPrompt: row.customPrompt, useCustomPromptOnly: true })] }) }));
    expect(mocks.start).toHaveBeenCalledWith([expect.objectContaining({ questionType: 'image-juxtaposition', nativeTemplateVersionId: id, useCustomPromptOnly: true })], 'append');
  });
  it('blocks a comparison row without a saved template before Blueprint persistence or replacement', async () => {
    mocks.list.mockResolvedValue([]); view(undefined, 'image-juxtaposition');
    await screen.findByRole('option', { name: 'Choose your saved Image Juxtaposition' });
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'Media template required', expect.stringContaining('saved Image Juxtaposition')));
    expect(mocks.updateQuiz).not.toHaveBeenCalled(); expect(mocks.readiness).not.toHaveBeenCalled(); expect(mocks.start).not.toHaveBeenCalled();
  });
  it('retains a Hotspots base version through restored Blueprint rows and durable generation', async () => {
    mocks.list.mockResolvedValue([{ id, title: 'Pinned popup readings', library: 'H5P.ImageHotspots 1.10', imageCount: 2, hotspotCount: 2, cardCount: 0 }]);
    view(id, 'image-hotspots'); await screen.findByRole('option', { name: /Pinned popup readings/ });
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' })); await waitFor(() => expect(mocks.start).toHaveBeenCalled());
    expect(mocks.updateQuiz).toHaveBeenCalledWith('quiz1', expect.objectContaining({ settings: expect.objectContaining({ planItems: [expect.objectContaining({ type: 'image-hotspots', nativeTemplateVersionId: id, learningObjective: null, customPrompt: row.customPrompt, useCustomPromptOnly: true })] }) }));
    expect(mocks.start).toHaveBeenCalledWith([expect.objectContaining({ questionType: 'image-hotspots', nativeTemplateVersionId: id, useCustomPromptOnly: true })], 'append');
  });
  it('blocks a Hotspots row without a saved template before saving or replacing questions', async () => {
    mocks.list.mockResolvedValue([]); view(undefined, 'image-hotspots');
    await screen.findByRole('option', { name: 'Choose your saved Image Hotspots' });
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'Media template required', expect.stringContaining('saved Image Hotspots')));
    expect(mocks.updateQuiz).not.toHaveBeenCalled(); expect(mocks.readiness).not.toHaveBeenCalled(); expect(mocks.start).not.toHaveBeenCalled();
  });
  it('preserves an Agamotto base template through restored rows, Blueprint save and durable generation config', async () => {
    mocks.list.mockResolvedValue([{ id, title: 'Pinned image sequence', library: 'H5P.Agamotto 1.6', imageCount: 3, cardCount: 0 }]);
    view(id, 'agamotto'); await screen.findByRole('option', { name: /Pinned image sequence/ });
    expect(screen.getByLabelText('Saved media template')).toHaveValue(id);
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' })); await waitFor(() => expect(mocks.start).toHaveBeenCalled());
    expect(mocks.updateQuiz).toHaveBeenCalledWith('quiz1', expect.objectContaining({ settings: expect.objectContaining({ planItems: [expect.objectContaining({ type: 'agamotto', nativeTemplateVersionId: id, learningObjective: null, customPrompt: row.customPrompt, useCustomPromptOnly: true })] }) }));
    expect(mocks.start).toHaveBeenCalledWith([expect.objectContaining({ questionType: 'agamotto', nativeTemplateVersionId: id, useCustomPromptOnly: true })], 'append');
  });
  it('blocks a restored Agamotto row without its template before save/readiness/generation', async () => {
    mocks.list.mockResolvedValue([{ id, title: 'Pinned image sequence', library: 'H5P.Agamotto 1.6', imageCount: 3, cardCount: 0 }]);
    view(undefined, 'agamotto'); await screen.findByRole('option', { name: /Pinned image sequence/ });
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'Media template required', expect.stringContaining('saved Agamotto')));
    expect(mocks.updateQuiz).not.toHaveBeenCalled(); expect(mocks.readiness).not.toHaveBeenCalled(); expect(mocks.start).not.toHaveBeenCalled();
  });
  it('waits for a replacement template pin before generating rather than using the previously selected reference', async () => {
    let finish!: (value: unknown) => void; mocks.pin.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    mocks.sources.mockResolvedValue([{ contentId: 'newSource', title: 'New owned source', library: 'H5P.MemoryGame 1.3' }]);
    view(id); await screen.findByRole('option', { name: /New owned source/ });
    fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: 'newSource' } }); fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Generate 1 Question' })).toBeDisabled());
    expect(mocks.start).not.toHaveBeenCalled(); const replacement = 'b'.repeat(24);
    finish({ id: replacement, title: 'Replacement pinned source', cardCount: 2, library: 'H5P.MemoryGame 1.3' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Generate 1 Question' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' })); await waitFor(() => expect(mocks.start).toHaveBeenCalled());
    expect(mocks.start).toHaveBeenCalledWith([expect.objectContaining({ nativeTemplateVersionId: replacement })], 'append');
  });
  it('restores the immutable reference and preserves it in saved rows and expanded generation configs with a null objective', async () => {
    view(id); await screen.findByRole('option', { name: /Pinned source/ });
    expect(screen.getByLabelText('Saved media template')).toHaveValue(id);
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.start).toHaveBeenCalled());
    expect(mocks.updateQuiz).toHaveBeenCalledWith('quiz1', expect.objectContaining({ settings: expect.objectContaining({ planItems: [expect.objectContaining({
      type: 'memory-game', nativeTemplateVersionId: id, learningObjective: null, customPrompt: row.customPrompt, useCustomPromptOnly: true })] }) }));
    expect(mocks.start).toHaveBeenCalledWith([expect.objectContaining({ questionType: 'memory-game', nativeTemplateVersionId: id, useCustomPromptOnly: true })], 'append');
  });
  it('stops before saving a missing-template plan or admitting generation', async () => {
    view(); await screen.findByRole('option', { name: /Pinned source/ });
    fireEvent.click(screen.getByRole('button', { name: 'Generate 1 Question' }));
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith('error', 'Media template required', expect.stringContaining('Use saved media template')));
    expect(mocks.updateQuiz).not.toHaveBeenCalled(); expect(mocks.readiness).not.toHaveBeenCalled(); expect(mocks.start).not.toHaveBeenCalled();
  });
});
