import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OwnedMediaTemplatePicker, { memoryTemplatePlanError } from './OwnedMediaTemplatePicker';
import PlanEditor from './PlanEditor';
import type { PlanItem } from './generationTypes';
const api = vi.hoisted(() => ({ list: vi.fn(), sources: vi.fn(), pin: vi.fn() }));
vi.mock('../../services/api', () => ({ ownedMediaTemplateApi: api }));
const versionId = 'a'.repeat(24), summary = { id: versionId, title: 'Pinned biology game', library: 'H5P.MemoryGame 1.3', cardCount: 2 };
beforeEach(() => { vi.clearAllMocks(); api.list.mockResolvedValue([summary]); api.sources.mockResolvedValue([{ contentId: 'source1', title: 'Owned source', library: summary.library }]); api.pin.mockResolvedValue(summary); });
describe('owned media template selection', () => {
  it('explains how to create and pin a template when the Studio list is empty', async () => {
    api.list.mockResolvedValue([]);
    api.sources.mockResolvedValue([]);
    render(<OwnedMediaTemplatePicker quizId="quiz1" type="multimedia-choice" onChange={vi.fn()} />);
    expect(screen.getByRole('link', { name: 'Open H5P Studio (new tab)' }))
      .toHaveAttribute('href', '/h5p-studio?quizId=quiz1');
    const help = await screen.findByText(/No saved Multimedia Choice activities are available/);
    expect(help).toHaveTextContent('New blank activity or Import .h5p');
    expect(help).toHaveTextContent('Reload saved templates');
    expect(screen.getByRole('button', { name: 'Use saved media template' })).toBeDisabled();
  });
  it.each(['standalone', 'mixed-activity'] as const)('pins an owned Dictation recording template in %s with its real sentence/file counts', async targetFormat => {
    const audio = { ...summary, title: 'Teacher listening source', library: 'H5P.Dictation 1.3', cardCount: 0, sentenceCount: 2, audioCount: 4, slotCount: 1 };
    api.list.mockResolvedValue([summary, audio]);
    api.sources.mockResolvedValue([{ contentId: 'audio-source', title: 'Teacher recordings', library: audio.library },
      { contentId: 'legacy-source', title: 'Legacy typed task', library: 'H5P.Dictation 1.4' }]);
    api.pin.mockResolvedValue(audio);
    const changed = vi.fn();
    render(<PlanEditor quizId="quiz1" targetFormat={targetFormat} planItems={[{ id: 'row', type: 'audio-dictation', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={changed} />);
    await screen.findByRole('option', { name: /Teacher listening source.*2 sentences.*4 audio files/ });
    expect(api.list).toHaveBeenCalledWith('quiz1', 'audio-dictation');
    expect(screen.queryByRole('option', { name: /Legacy typed task/ })).not.toBeInTheDocument();
    expect(screen.getByText(/AI adapts only the existing listening task instructions/)).toHaveTextContent('teacher transcription answers');
    fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: 'audio-source' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    await waitFor(() => expect(changed).toHaveBeenCalledWith([expect.objectContaining({ type: 'audio-dictation', nativeTemplateVersionId: versionId })]));
    expect(api.pin).toHaveBeenCalledWith('quiz1', 'audio-source', expect.any(String), 'audio-dictation');
  });
  it.each(['column', 'interactive-book', 'question-set'] as const)('excludes Dictation from the actual %s selector', targetFormat => {
    render(<PlanEditor quizId="quiz1" targetFormat={targetFormat} planItems={[{ id: 'row', type: 'multiple-choice', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={vi.fn()} />);
    expect(screen.queryByRole('option', { name: 'Dictation' })).not.toBeInTheDocument();
  });
  it.each(['column', 'interactive-book', 'question-set', 'standalone', 'mixed-activity'] as const)('offers Multimedia Choice with its typed immutable template in %s', async targetFormat => {
    const choices = { ...summary, title: 'Teacher image choices', library: 'H5P.MultiMediaChoice 0.3', cardCount: 0, imageCount: 3, optionCount: 3, slotCount: 1 };
    api.list.mockResolvedValue([summary, choices]); api.sources.mockResolvedValue([{ contentId: 'choices-source', title: 'Owned visual target', library: choices.library }]); api.pin.mockResolvedValue(choices);
    const changed = vi.fn(); render(<PlanEditor quizId="quiz1" targetFormat={targetFormat} planItems={[{ id: 'row', type: 'multimedia-choice', learningObjectiveId: '', count: 1 }]} learningObjectives={[]} onPlanItemsChange={changed} />);
    await screen.findByRole('option', { name: /Teacher image choices · 3 image options · 3 image files/ });
    expect(api.list).toHaveBeenCalledWith('quiz1', 'multimedia-choice'); expect(api.sources).toHaveBeenCalledWith('quiz1', 'multimedia-choice');
    expect(screen.queryByRole('option', { name: /Pinned biology game/ })).not.toBeInTheDocument();
    expect(screen.getByText(/AI adapts only the existing question body/)).toHaveTextContent('correct flags, order, alternative text, child metadata, feedback, scoring, retry settings and licenses');
    fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: 'choices-source' } }); fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    await waitFor(() => expect(changed).toHaveBeenCalledWith([expect.objectContaining({ type: 'multimedia-choice', nativeTemplateVersionId: versionId })]));
    expect(api.pin).toHaveBeenCalledWith('quiz1', 'choices-source', expect.stringMatching(/^[a-f\d-]{36}$/i), 'multimedia-choice');
  });
  it.each(['column', 'interactive-book', 'standalone', 'mixed-activity'] as const)('offers Find the Hotspot with its own immutable typed pin in %s', async targetFormat => {
    const find = { ...summary, title: 'Teacher target', library: 'H5P.ImageHotspotQuestion 1.8', cardCount: 0, imageCount: 1, hotspotCount: 2, slotCount: 1 };
    api.list.mockResolvedValue([summary, find]); api.sources.mockResolvedValue([{ contentId: 'find-source', title: 'Teacher image target', library: find.library }]);
    render(<PlanEditor quizId="quiz1" targetFormat={targetFormat} planItems={[{ id: 'row', type: 'find-the-hotspot', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={vi.fn()} />);
    await screen.findByRole('option', { name: /Teacher target · 2 hotspots · 1 image file/ });
    expect(api.list).toHaveBeenCalledWith('quiz1', 'find-the-hotspot'); expect(api.sources).toHaveBeenCalledWith('quiz1', 'find-the-hotspot');
    expect(screen.queryByRole('option', { name: /Pinned biology game/ })).not.toBeInTheDocument();
    expect(screen.getByText(/AI adapts only the existing hotspot task instructions/)).toHaveTextContent('Correct and incorrect hotspot boxes must not overlap');
    expect(screen.getByText(/AI adapts only the existing hotspot task instructions/)).toHaveTextContent('Reload saved templates and pin it again');
  });
  it('refuses an unrelated pin response, keeps its retry identity and clears a different activity pin on type change', async () => {
    const find = { ...summary, title: 'Teacher target', library: 'H5P.ImageHotspotQuestion 1.8', cardCount: 0, imageCount: 1, hotspotCount: 2 };
    api.list.mockResolvedValue([find]); api.sources.mockResolvedValue([{ contentId: 'find-source', title: 'Teacher image target', library: find.library }]); api.pin.mockResolvedValue(summary);
    const changed = vi.fn(), view = render(<OwnedMediaTemplatePicker type="find-the-hotspot" quizId="quiz1" onChange={changed} />);
    await screen.findByRole('option', { name: /Teacher image target/ }); fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: 'find-source' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' })); await screen.findByRole('alert'); expect(changed).not.toHaveBeenCalled();
    api.pin.mockResolvedValue(find); fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' })); await waitFor(() => expect(changed).toHaveBeenCalledWith(versionId));
    expect(api.pin.mock.calls[0]).toEqual(['quiz1', 'find-source', expect.any(String), 'find-the-hotspot']); expect(api.pin.mock.calls[1]).toEqual(api.pin.mock.calls[0]);
    view.rerender(<PlanEditor quizId="quiz1" targetFormat="column" planItems={[{ id: 'row', type: 'memory-game', learningObjectiveId: '', count: 1, nativeTemplateVersionId: versionId }]}
      learningObjectives={[]} onPlanItemsChange={changed} />);
    fireEvent.change(screen.getByDisplayValue('Memory Game'), { target: { value: 'find-the-hotspot' } });
    expect(changed).toHaveBeenCalledWith([expect.objectContaining({ type: 'find-the-hotspot', nativeTemplateVersionId: undefined })]);
  });
  it('does not offer Find the Hotspot in a Question Set plan', () => {
    render(<PlanEditor quizId="quiz1" targetFormat="question-set" planItems={[{ id: 'row', type: 'true-false', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={vi.fn()} />);
    expect(screen.queryByRole('option', { name: 'Find the Hotspot' })).not.toBeInTheDocument();
  });
  it.each(['standalone', 'mixed-activity'] as const)('offers a required-task Image Pair pin in %s with the real public pair count', async targetFormat => {
    const pair = { ...summary, title: 'Teacher matching task', library: 'H5P.ImagePair 1.4', cardCount: 0, pairCount: 2, imageCount: 4, slotCount: 1 };
    api.list.mockResolvedValue([summary, pair]); api.sources.mockResolvedValue([{ contentId: 'pair-source', title: 'Teacher pair associations', library: pair.library }]);
    render(<PlanEditor quizId="quiz1" targetFormat={targetFormat} planItems={[{ id: 'row', type: 'image-pair', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={vi.fn()} />);
    await screen.findByRole('option', { name: /Teacher matching task · 2 image pairs · 4 image files/ });
    expect(api.list).toHaveBeenCalledWith('quiz1', 'image-pair'); expect(api.sources).toHaveBeenCalledWith('quiz1', 'image-pair');
    expect(screen.queryByRole('option', { name: /Pinned biology game/ })).not.toBeInTheDocument();
    expect(screen.getByText(/AI adapts only the existing pairing task instructions/)).toHaveTextContent('matching associations, order, alternative text, copyright and retry setting');
  });
  it.each(['column', 'interactive-book', 'question-set'] as const)('excludes Image Pair from the real %s selector', targetFormat => {
    render(<PlanEditor quizId="quiz1" targetFormat={targetFormat} planItems={[{ id: 'row', type: 'true-false', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={vi.fn()} />);
    expect(screen.queryByRole('option', { name: 'Image Pair' })).not.toBeInTheDocument();
  });
  it('rejects a different pin type and reuses the request identity for a valid Image Pair retry', async () => {
    const pair = { ...summary, title: 'Teacher matching', library: 'H5P.ImagePair 1.4', cardCount: 0, pairCount: 2, imageCount: 4 };
    api.list.mockResolvedValue([pair]); api.sources.mockResolvedValue([{ contentId: 'pair-source', title: 'Teacher matching source', library: pair.library }]); api.pin.mockResolvedValue(summary);
    const changed = vi.fn(); render(<OwnedMediaTemplatePicker type="image-pair" quizId="quiz1" onChange={changed} />);
    await screen.findByRole('option', { name: /Teacher matching source/ }); fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: 'pair-source' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' })); await screen.findByRole('alert'); expect(changed).not.toHaveBeenCalled();
    api.pin.mockResolvedValue(pair); fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' })); await waitFor(() => expect(changed).toHaveBeenCalledWith(versionId));
    expect(api.pin.mock.calls[0]).toEqual(['quiz1', 'pair-source', expect.any(String), 'image-pair']); expect(api.pin.mock.calls[1]).toEqual(api.pin.mock.calls[0]);
  });
  it.each(['standalone', 'mixed-activity'] as const)('offers a description-only Juxtaposition pin in %s', async targetFormat => {
    const jux = { ...summary, title: 'Teacher comparison', library: 'H5P.ImageJuxtaposition 1.5', cardCount: 0, imageCount: 2, slotCount: 1 };
    api.list.mockResolvedValue([summary, jux]); api.sources.mockResolvedValue([{ contentId: 'jux-source', title: 'Before and after', library: jux.library }]);
    render(<PlanEditor quizId="quiz1" targetFormat={targetFormat} planItems={[{ id: 'row', type: 'image-juxtaposition', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={vi.fn()} />);
    await screen.findByRole('option', { name: /Teacher comparison · 2 comparison images/ });
    expect(api.list).toHaveBeenCalledWith('quiz1', 'image-juxtaposition'); expect(api.sources).toHaveBeenCalledWith('quiz1', 'image-juxtaposition');
    expect(screen.queryByRole('option', { name: /Pinned biology game/ })).not.toBeInTheDocument();
    expect(screen.getByText(/AI adapts only the existing comparison reading description/)).toHaveTextContent('before/after assignment, labels, alternative text and slider settings');
    expect(screen.queryByText(/existing card descriptions|popup headers/)).not.toBeInTheDocument();
  });
  it.each(['column', 'interactive-book', 'question-set'] as const)('excludes Juxtaposition from the actual %s type selector', targetFormat => {
    render(<PlanEditor quizId="quiz1" targetFormat={targetFormat} planItems={[{ id: 'row', type: 'true-false', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={vi.fn()} />);
    expect(screen.queryByRole('option', { name: 'Image Juxtaposition' })).not.toBeInTheDocument();
  });
  it('pins only the selected comparison type, keeps uncertain retry identity and rejects a different saved library', async () => {
    const jux = { ...summary, title: 'Teacher comparison', library: 'H5P.ImageJuxtaposition 1.5', cardCount: 0, imageCount: 2, slotCount: 1 };
    api.list.mockResolvedValue([summary, jux]); api.sources.mockResolvedValue([{ contentId: 'jux-source', title: 'Before and after', library: jux.library }]); api.pin.mockResolvedValue(summary);
    const changed = vi.fn(); render(<OwnedMediaTemplatePicker type="image-juxtaposition" quizId="quiz1" onChange={changed} />);
    await screen.findByRole('option', { name: /Before and after/ }); fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: 'jux-source' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('saved Image Juxtaposition'); expect(changed).not.toHaveBeenCalled();
    api.pin.mockResolvedValue(jux); fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    await waitFor(() => expect(changed).toHaveBeenCalledWith(versionId));
    expect(api.pin.mock.calls[0]).toEqual(['quiz1', 'jux-source', expect.any(String), 'image-juxtaposition']);
    expect(api.pin.mock.calls[1]).toEqual(api.pin.mock.calls[0]);
  });
  it('clears the old sealed pin when moving from Hotspots to Juxtaposition', async () => {
    const hot = { ...summary, title: 'Teacher popups', library: 'H5P.ImageHotspots 1.10', cardCount: 0, imageCount: 2, hotspotCount: 2 };
    api.list.mockResolvedValue([hot]); api.sources.mockResolvedValue([]);
    const changed = vi.fn(); render(<PlanEditor quizId="quiz1" targetFormat="standalone" planItems={[{ id: 'row', type: 'image-hotspots', learningObjectiveId: '', count: 1, nativeTemplateVersionId: versionId }]}
      learningObjectives={[]} onPlanItemsChange={changed} />);
    await screen.findByRole('option', { name: /Teacher popups/ }); fireEvent.change(screen.getByDisplayValue('Image Hotspots'), { target: { value: 'image-juxtaposition' } });
    expect(changed).toHaveBeenCalledWith([expect.objectContaining({ type: 'image-juxtaposition', nativeTemplateVersionId: undefined })]);
  });
  it.each(['column', 'interactive-book', 'standalone', 'mixed-activity'] as const)('offers Hotspots only through its saved template in %s', async targetFormat => {
    const hot = { ...summary, title: 'Teacher popup reading', library: 'H5P.ImageHotspots 1.10', cardCount: 0, imageCount: 2, hotspotCount: 2, slotCount: 4 };
    api.list.mockResolvedValue([summary, hot]); api.sources.mockResolvedValue([{ contentId: 'hot-source', title: 'Teacher background', library: hot.library }]);
    render(<PlanEditor quizId="quiz1" targetFormat={targetFormat} planItems={[{ id: 'row', type: 'image-hotspots', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={vi.fn()} />);
    await screen.findByRole('option', { name: /Teacher popup reading · 2 hotspots · 2 image files/ });
    expect(api.list).toHaveBeenCalledWith('quiz1', 'image-hotspots'); expect(api.sources).toHaveBeenCalledWith('quiz1', 'image-hotspots');
    expect(screen.queryByRole('option', { name: /Pinned biology game/ })).not.toBeInTheDocument();
    expect(screen.getByText(/AI adapts the existing popup headers/)).toHaveTextContent('coordinates, icons, order');
  });
  it('clears an Agamotto pin on Hotspots selection and excludes Hotspots from Question Set', async () => {
    const changed = vi.fn(), view = render(<PlanEditor quizId="quiz1" targetFormat="question-set" planItems={[{ id: 'row', type: 'true-false', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={changed} />);
    expect(screen.queryByRole('option', { name: 'Image Hotspots' })).not.toBeInTheDocument();
    api.list.mockResolvedValue([{ ...summary, title: 'Saved sequence', library: 'H5P.Agamotto 1.6', imageCount: 2 }]);
    view.rerender(<PlanEditor quizId="quiz1" targetFormat="column" planItems={[{ id: 'row', type: 'agamotto', learningObjectiveId: '', count: 1, nativeTemplateVersionId: versionId }]}
      learningObjectives={[]} onPlanItemsChange={changed} />);
    await screen.findByRole('option', { name: /Saved sequence/ }); fireEvent.change(screen.getByDisplayValue('Agamotto'), { target: { value: 'image-hotspots' } });
    expect(changed).toHaveBeenCalledWith([expect.objectContaining({ type: 'image-hotspots', nativeTemplateVersionId: undefined })]);
  });
  it('pins Hotspots with an exact typed body and rejects a cross-type response', async () => {
    const hot = { ...summary, title: 'Teacher popup reading', library: 'H5P.ImageHotspots 1.10', hotspotCount: 2, imageCount: 2 };
    api.list.mockResolvedValue([hot]); api.sources.mockResolvedValue([{ contentId: 'hot-source', title: 'Teacher background', library: hot.library }]); api.pin.mockResolvedValue(summary);
    const changed = vi.fn(); render(<OwnedMediaTemplatePicker type="image-hotspots" quizId="quiz1" onChange={changed} />);
    await screen.findByRole('option', { name: /Teacher background/ }); fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: 'hot-source' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' })); expect(await screen.findByRole('alert')).toHaveTextContent('saved Image Hotspots'); expect(changed).not.toHaveBeenCalled();
    api.pin.mockResolvedValue(hot); fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' })); await waitFor(() => expect(changed).toHaveBeenCalledWith(versionId));
    expect(api.pin.mock.calls[0]).toEqual(['quiz1', 'hot-source', expect.any(String), 'image-hotspots']); expect(api.pin.mock.calls[1]).toEqual(api.pin.mock.calls[0]);
  });
  it.each(['column', 'interactive-book', 'standalone', 'mixed-activity'] as const)('offers Agamotto template selection in the supported %s plan', async targetFormat => {
    api.list.mockResolvedValue([{ ...summary, title: 'Saved reading sequence', library: 'H5P.Agamotto 1.6', imageCount: 3 }]);
    render(<PlanEditor quizId="quiz1" targetFormat={targetFormat} planItems={[{ id: 'row', type: 'agamotto', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={vi.fn()} />);
    expect(screen.getByRole('option', { name: 'Agamotto' })).toBeInTheDocument();
    await screen.findByRole('option', { name: /Saved reading sequence/ }); expect(screen.getByLabelText('Saved media template')).toBeInTheDocument();
    expect(api.list).toHaveBeenCalledWith('quiz1', 'agamotto');
  });
  it('excludes Agamotto from Question Set and clears a Memory pin when switching to Agamotto', async () => {
    const changed = vi.fn(), view = render(<PlanEditor quizId="quiz1" targetFormat="question-set" planItems={[{ id: 'row', type: 'true-false', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={changed} />);
    expect(screen.queryByRole('option', { name: 'Agamotto' })).not.toBeInTheDocument();
    view.rerender(<PlanEditor quizId="quiz1" targetFormat="column" planItems={[{ id: 'row', type: 'memory-game', learningObjectiveId: '', count: 1, nativeTemplateVersionId: versionId }]}
      learningObjectives={[]} onPlanItemsChange={changed} />);
    await screen.findByRole('option', { name: /Pinned biology game/ });
    fireEvent.change(screen.getByDisplayValue('Memory Game'), { target: { value: 'agamotto' } });
    expect(changed).toHaveBeenCalledWith([expect.objectContaining({ type: 'agamotto', nativeTemplateVersionId: undefined })]);
    expect(memoryTemplatePlanError([{ type: 'agamotto' }])).toContain('saved Agamotto');
  });
  it('shows Agamotto image items and isolates both source and version lists by type', async () => {
    const ag = { ...summary, title: 'Saved image sequence', library: 'H5P.Agamotto 1.6', cardCount: 0, imageCount: 3, slotCount: 7 };
    api.list.mockResolvedValue([summary, ag]); api.sources.mockResolvedValue([
      { contentId: 'source1', title: 'Memory source', library: summary.library },
      { contentId: 'ag-source', title: 'Image source', library: ag.library }]); api.pin.mockResolvedValue(ag);
    const changed = vi.fn(); render(<OwnedMediaTemplatePicker type="agamotto" quizId="quiz1" onChange={changed} />);
    await screen.findByRole('option', { name: /Saved image sequence · 3 image items/ });
    expect(api.list).toHaveBeenCalledWith('quiz1', 'agamotto'); expect(api.sources).toHaveBeenCalledWith('quiz1', 'agamotto');
    expect(screen.queryByRole('option', { name: /Pinned biology game|Memory source/ })).not.toBeInTheDocument();
    expect(screen.getByText(/heading, item labels and reading descriptions/)).toHaveTextContent('AI does not inspect images');
    fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: 'ag-source' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    await waitFor(() => expect(changed).toHaveBeenCalledWith(versionId));
    expect(api.pin).toHaveBeenCalledWith('quiz1', 'ag-source', expect.any(String), 'agamotto');
  });
  it('ignores an old type pin and refuses a response with a different activity library', async () => {
    let finish!: (value: typeof summary) => void; api.pin.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const changed = vi.fn(), view = render(<OwnedMediaTemplatePicker quizId="quiz1" onChange={changed} />);
    await screen.findByRole('option', { name: /Owned source/ });
    fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: 'source1' } }); fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    const ag = { ...summary, title: 'Image sequence', library: 'H5P.Agamotto 1.6', imageCount: 2 };
    api.list.mockResolvedValue([ag]); api.sources.mockResolvedValue([{ contentId: 'ag-source', title: 'Image source', library: ag.library }]);
    view.rerender(<OwnedMediaTemplatePicker type="agamotto" quizId="quiz1" onChange={changed} />); finish(summary);
    await screen.findByRole('option', { name: /Image source/ }); expect(changed).not.toHaveBeenCalled();
    api.pin.mockResolvedValue(summary);
    fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: 'ag-source' } }); fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('saved Agamotto media template'); expect(changed).not.toHaveBeenCalled();
  });
  it.each(['column', 'interactive-book', 'standalone', 'mixed-activity'] as const)('offers template selection in the supported %s plan', async targetFormat => {
    render(<PlanEditor quizId="quiz1" targetFormat={targetFormat} planItems={[{ id: 'row', type: 'memory-game', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={vi.fn()} />);
    expect(screen.getByRole('option', { name: 'Memory Game' })).toBeInTheDocument();
    await screen.findByRole('option', { name: /Pinned biology game/ }); expect(screen.getByLabelText('Saved media template')).toBeInTheDocument();
  });
  it('excludes Memory from Question Set and clears its reference when changing type', async () => {
    const changed = vi.fn(), view = render(<PlanEditor quizId="quiz1" targetFormat="question-set" planItems={[{ id: 'row', type: 'true-false', learningObjectiveId: '', count: 1 }]}
      learningObjectives={[]} onPlanItemsChange={changed} />);
    expect(screen.queryByRole('option', { name: 'Memory Game' })).not.toBeInTheDocument();
    view.rerender(<PlanEditor quizId="quiz1" targetFormat="column" planItems={[{ id: 'row', type: 'memory-game', learningObjectiveId: '', count: 1, nativeTemplateVersionId: versionId }]}
      learningObjectives={[]} onPlanItemsChange={changed} />);
    await screen.findByRole('option', { name: /Pinned biology game/ });
    fireEvent.change(screen.getByDisplayValue('Memory Game'), { target: { value: 'true-false' } });
    expect(changed).toHaveBeenCalledWith([expect.objectContaining({ type: 'true-false', nativeTemplateVersionId: undefined })]);
  });
  it('retains newer row edits when a pending pin returns', async () => {
    let finish!: (value: typeof summary) => void; api.pin.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    function Editor() { const [rows, setRows] = useState<PlanItem[]>([{ id: 'row', type: 'memory-game', learningObjectiveId: '', count: 1 }]);
      return <><PlanEditor quizId="quiz1" targetFormat="column" planItems={rows} learningObjectives={[]} onPlanItemsChange={setRows} />
        <button onClick={() => setRows(previous => previous.map(row => ({ ...row, count: 2 })))}>Edit other field</button><output>{rows[0].count} {rows[0].nativeTemplateVersionId}</output></>; }
    render(<Editor />); await screen.findByRole('option', { name: /Owned source/ });
    fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: 'source1' } }); fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit other field' })); finish(summary);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(`2 ${versionId}`));
  });
  it('blocks only missing or malformed Memory references, including a custom-only row', () => {
    expect(memoryTemplatePlanError([{ type: 'true-false' }, { type: 'memory-game' }])).toContain('Plan row 2');
    expect(memoryTemplatePlanError([{ type: 'memory-game', nativeTemplateVersionId: '../content/1' }])).toContain('saved Memory Game');
    expect(memoryTemplatePlanError([{ type: 'memory-game', nativeTemplateVersionId: versionId }])).toBeNull();
    expect(memoryTemplatePlanError([{ type: 'arithmetic-quiz' }])).toBeNull();
  });
  it('loads pinned versions and selects their immutable ID rather than the mutable source ID', async () => {
    const changed = vi.fn(); render(<OwnedMediaTemplatePicker quizId="quiz1" onChange={changed} />);
    await screen.findByRole('option', { name: /Pinned biology game/ });
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: versionId } });
    expect(changed).toHaveBeenCalledWith(versionId); expect(api.list).toHaveBeenCalledWith('quiz1');
    expect(api.pin).not.toHaveBeenCalled();
  });
  it('waits for a successful pin, reuses a request ID after an uncertain failure, then sets only the returned version ID', async () => {
    const changed = vi.fn(); api.pin.mockRejectedValueOnce(new Error('Temporary save failure'));
    render(<OwnedMediaTemplatePicker quizId="quiz1" onChange={changed} />);
    await screen.findByRole('option', { name: /Owned source/ });
    fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: 'source1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    await screen.findByRole('alert'); expect(changed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    await waitFor(() => expect(changed).toHaveBeenCalledWith(versionId));
    expect(api.pin.mock.calls[0]).toEqual(['quiz1', 'source1', expect.stringMatching(/^[a-f\d-]{36}$/i)]);
    expect(api.pin.mock.calls[1]).toEqual(api.pin.mock.calls[0]);
  });
  it('preserves the selected version when refreshing the source list', async () => {
    function Editor() { const [value, setValue] = useState(versionId); return <OwnedMediaTemplatePicker quizId="quiz1" value={value} onChange={setValue} />; }
    render(<Editor />); await screen.findByRole('option', { name: /Pinned biology game/ });
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved templates' }));
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText('Saved media template')).toHaveValue(versionId);
  });
  it('ignores a pin response after moving to another learning object', async () => {
    let finish!: (value: typeof summary) => void; api.pin.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const changed = vi.fn(), view = render(<OwnedMediaTemplatePicker quizId="quiz1" onChange={changed} />);
    await screen.findByRole('option', { name: /Owned source/ }); fireEvent.change(screen.getByLabelText('Saved Studio activity'), { target: { value: 'source1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use saved media template' }));
    view.rerender(<OwnedMediaTemplatePicker quizId="quiz2" onChange={changed} />); finish(summary);
    await waitFor(() => expect(api.list).toHaveBeenCalledWith('quiz2')); expect(changed).not.toHaveBeenCalled();
  });
  it('exposes recovery after either list fails without erasing a saved reference', async () => {
    api.sources.mockRejectedValue(new Error('offline')); render(<OwnedMediaTemplatePicker quizId="quiz1" value={versionId} onChange={vi.fn()} />);
    await screen.findByRole('alert'); expect(screen.getByLabelText('Saved media template')).toHaveValue(versionId);
    expect(screen.getByRole('button', { name: 'Reload saved templates' })).toBeEnabled();
  });
  it('keeps the template immutable during a read-only plan view', async () => {
    render(<OwnedMediaTemplatePicker quizId="quiz1" value={versionId} onChange={vi.fn()} readOnly />);
    await screen.findByRole('option', { name: /Pinned biology game/ }); expect(screen.getByLabelText('Saved media template')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Use saved media template' })).not.toBeInTheDocument();
  });
});
