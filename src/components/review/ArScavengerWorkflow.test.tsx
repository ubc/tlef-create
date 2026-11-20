import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ManualQuestionForm from './ManualQuestionForm';
import InteractiveQuestionView from './InteractiveQuestionView';
import MemoryGameContent from './MemoryGameContent';
import { isNonGradedActivity } from './TextActivityFields';
import type { ExtendedQuestion } from './reviewTypes';

const api = vi.hoisted(() => ({ create: vi.fn(), list: vi.fn(), sources: vi.fn(), pin: vi.fn(), activity: vi.fn() }));
vi.mock('../../services/api', () => ({ questionsApi: { createQuestion: api.create }, ownedMediaTemplateApi: {
  list: api.list, sources: api.sources, pin: api.pin, activity: api.activity } }));
const id = 'a'.repeat(24);
const slots = [{ id: 'intro', kind: 'introduction', label: 'Start introduction', text: 'Original teacher introduction.' },
  { id: 'body', kind: 'body', label: 'Marker 1 reading', text: '生态系统 🧠\n'.repeat(260) + '<literal> LAST LINE' },
  { id: 'outro', kind: 'outro', label: 'End outro', text: 'Original evaluation guidance.' }] as const;
const summary = { id, title: 'Teacher AR activity', library: 'H5P.ARScavenger 1.4', cardCount: 0, markerCount: 2, modelCount: 1, slotCount: 3,
  scoringMode: 'source-native', textSlots: slots };
const question = { _id: 'ar1', quiz: 'quiz1', type: 'ar-scavenger', questionText: 'Explore the teacher markers.', difficulty: 'moderate', order: 0,
  content: { nativeActivityVersionId: id }, correctAnswer: null } as ExtendedQuestion;
beforeEach(() => { vi.clearAllMocks(); api.list.mockResolvedValue([summary]); api.sources.mockResolvedValue([]); api.activity.mockResolvedValue(summary); api.create.mockResolvedValue({ question }); });
function manual(generate = vi.fn()) { return render(<ManualQuestionForm isOpen quizId="quiz1" onClose={vi.fn()} learningObjectives={[]}
  availableQuestionTypes={[{ value: 'ar-scavenger', label: 'AR Scavenger' }]} onQuestionAdded={vi.fn()} onGenerateAI={generate} showNotification={vi.fn()} />); }

describe('AR Scavenger immutable-template normal workflow', () => {
  it('requires a saved AR template for manual Add and sends no markers, files, text patches or answer keys', async () => {
    manual(); await screen.findByRole('option', { name: /Teacher AR activity/ });
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: question.questionText } });
    expect(screen.getByRole('button', { name: 'Add Question' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    expect(screen.getByRole('region', { name: 'Marker 1 reading' }).querySelector('p')?.textContent).toBe(slots[1].text);
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' }));
    await waitFor(() => expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ type: 'ar-scavenger', content: { nativeActivityVersionId: id }, correctAnswer: null })));
    expect(JSON.stringify(api.create.mock.calls[0][0])).not.toMatch(/textPatches|markerPattern|\.patt|\.glb|correctFlags/);
  });
  it('requires the same immutable binding in AI Add without sending the projected reading as an authored override', async () => {
    const generate = vi.fn().mockResolvedValue(undefined); manual(generate);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    await screen.findByRole('option', { name: /Teacher AR activity/ });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Revise the existing course reading, retaining teacher topics.' } });
    expect(screen.getByRole('button', { name: 'Generate Question' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Saved media template'), { target: { value: id } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate Question' }));
    await waitFor(() => expect(generate).toHaveBeenCalledWith(-1, 'Revise the existing course reading, retaining teacher topics.', 'ar-scavenger', id));
    expect(api.create).not.toHaveBeenCalled();
  });
  it('displays all retained reading literally and explains real camera/scoring requirements without inventing a player', async () => {
    const { container } = render(<MemoryRouter><InteractiveQuestionView question={question} index={0}
      expandedBulletPoints={{}} toggleBulletPoint={vi.fn()} learningObjectives={[]} /></MemoryRouter>);
    expect((await screen.findByText(/Saved activity:/)).parentElement).toHaveTextContent('source-native scoring');
    expect(screen.getByRole('region', { name: 'Marker 1 reading' }).querySelector('p')?.textContent).toBe(slots[1].text);
    expect(screen.getByText(/Positive automatic grades/)).toHaveTextContent('root Quit and show evaluation');
    expect(screen.getByText(/allow camera access/)).toHaveTextContent('HTTPS or localhost');
    expect(isNonGradedActivity('ar-scavenger')).toBe(false);
    expect(container.querySelector('iframe, script, video, audio, input, textarea')).toBeNull();
    expect(screen.getByRole('link', { name: 'Open native preview' })).toHaveAttribute('href', '/?tab=preview');
  });
  it('does not borrow body text when a version projection is missing', async () => {
    api.activity.mockResolvedValue({ ...summary, textSlots: undefined });
    render(<MemoryRouter><MemoryGameContent type="ar-scavenger" quizId="quiz1" versionId={id} /></MemoryRouter>);
    expect((await screen.findByText(/Saved activity:/)).parentElement).toHaveTextContent('Teacher AR activity');
    expect(screen.getByRole('status')).toHaveTextContent('complete reading for this saved version is unavailable');
    expect(screen.queryByRole('region', { name: 'Marker 1 reading' })).not.toBeInTheDocument();
  });
});
