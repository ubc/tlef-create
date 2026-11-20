import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AuthoringWorkspace from './AuthoringWorkspace';
import type { AuthoringAudioNarration, AuthoringSession, AuthoringVersion } from '../../../services/api';

const mocks = vi.hoisted(() => ({ context: vi.fn(), list: vi.fn(), get: vi.fn(), command: vi.fn(), stream: vi.fn(), publish: vi.fn() }));
vi.mock('../../../services/api', () => ({ ApiError: class ApiError extends Error { status = 0; }, materialsApi: {},
  studioAuthoringApi: { context: mocks.context, list: mocks.list, get: mocks.get, command: mocks.command, eventsUrl: (id: string) => `/events/${id}` },
  studioAssistantApi: {}, h5pEditorApi: {} }));
vi.mock('../../../hooks/useSSE', () => ({ useSSE: mocks.stream }));
vi.mock('../../../hooks/usePubSub', () => ({ usePubSub: () => ({ publish: mocks.publish }) }));
vi.mock('../../system-dialog/SystemDialogProvider', () => ({ useSystemDialog: () => ({ showConfirm: vi.fn() }) }));
vi.mock('../../SourceReferencePreviewModal', () => ({ default: () => <div>Source preview</div> }));
vi.mock('../StudioPreview', () => ({ default: ({ contentId, requiresMicrophone }: { contentId: string; requiresMicrophone?: boolean }) =>
  <div data-testid="preview" data-microphone={!!requiresMicrophone}>{contentId}</div> }));

const opening = 'This audio uses an AI-generated voice.\n\n';
const narration = (name: string): AuthoringAudioNarration => ({ available: true,
  questionText: `${name} listening task\n比较 1 < 2.`, narrationText: opening + `${name} complete reviewed narration.\n生态系统 café 🧠`,
  explanation: `${name} full activity notes.\nSource-grounded purpose.`, aiGeneratedVoice: true,
  disclosure: 'This audio uses an AI-generated voice.' });
const version = (id: string, number: number, state: 'accepted' | 'candidate', projection?: AuthoringAudioNarration): AuthoringVersion => ({
  id, number, parentId: number === 1 ? null : 'history', restoredFromId: null, contentId: `sdk-${id}`, title: 'A title is not a transcript',
  summary: 'A summary is not a transcript', changes: [], representation: 'native-fork', state, createdAt: '2026-10-16',
  library: 'H5P.Audio 1.5', questions: [], audioNarration: projection
});
function mount(versions: AuthoringVersion[]) {
  const session: AuthoringSession = { id: 'task1', title: 'Audio source lesson', courseId: 'course1', quizId: null, materialIds: ['material1'],
    instructions: 'Build an Audio activity.', autoApprove: false, revision: 4, status: 'ready', error: '',
    currentVersionId: 'current', candidateVersionId: versions.some(item => item.id === 'candidate') ? 'candidate' : null,
    messages: [], versions, assistant: null, run: { id: 'run1', status: 'succeeded', checkpoint: 'output_saved' }, updatedAt: '2026-10-16' };
  mocks.get.mockResolvedValue({ data: { session } });
  return render(<MemoryRouter><AuthoringWorkspace ownerId="owner1" sessionId="task1" initialCourseId="course1"
    onSessionChange={() => {}} onOpenActivity={() => {}} onAdvanced={() => {}} /></MemoryRouter>);
}
beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear();
  mocks.stream.mockReturnValue({ connectionStatus: 'connected' });
  mocks.context.mockResolvedValue({ data: { courses: [{ id: 'course1', name: 'Source course', description: '' }],
    materials: [{ id: 'material1', name: 'Evidence.pdf', status: 'completed', preview: 'Course evidence' }], objectives: [] } });
  mocks.list.mockResolvedValue({ data: { sessions: [] } });
});
async function open() {
  fireEvent.click(await screen.findByRole('button', { name: /Activity preview/ }));
  return screen.getByRole('region', { name: "This version's Audio narration" });
}

describe('native Audio version narration in the saved authoring workspace', () => {
  it('shows candidate task, full canonical script, notes and AI voice disclosure as read-only literal text', async () => {
    const candidate = narration('Candidate');
    mount([version('current', 2, 'accepted', narration('Current')), version('candidate', 3, 'candidate', candidate)]);
    const section = await open(), region = within(section);
    if (!candidate.available) throw new Error('fixture');
    expect(region.getByRole('region', { name: 'Listening task' }).querySelector('p')?.textContent).toBe(candidate.questionText);
    expect(region.getByRole('region', { name: 'Narration script' }).querySelector('p')?.textContent).toBe(candidate.narrationText);
    expect(region.getByRole('region', { name: 'Activity notes' }).querySelector('p')?.textContent).toBe(candidate.explanation);
    expect(region.getByText(/AI-generated voice ·/)).toHaveTextContent(candidate.disclosure);
    expect(region.getByRole('status')).toHaveTextContent('verified against its reviewed narration');
    expect(section.querySelector('input, textarea, select, button, audio, source, iframe')).toBeNull();
    expect(screen.getByTestId('preview')).toHaveTextContent('sdk-candidate');
    expect(screen.getByTestId('preview')).toHaveAttribute('data-microphone', 'false');
    expect(mocks.command).not.toHaveBeenCalled();
  });
  it('switches to the exact historical narration and back without borrowing the latest text or starting a request', async () => {
    const historical = narration('Historical'), candidate = narration('Candidate');
    mount([version('history', 1, 'accepted', historical), version('current', 2, 'accepted', narration('Current')), version('candidate', 3, 'candidate', candidate)]);
    await open();
    fireEvent.change(screen.getByRole('combobox', { name: 'Viewing' }), { target: { value: 'history' } });
    expect(within(screen.getByRole('region', { name: 'Narration script' })).getByText(/Historical complete/).textContent).toBe(historical.available && historical.narrationText);
    expect(screen.queryByText(/Candidate complete/)).not.toBeInTheDocument();
    expect(screen.getByTestId('preview')).toHaveTextContent('sdk-history');
    fireEvent.change(screen.getByRole('combobox', { name: 'Viewing' }), { target: { value: 'candidate' } });
    expect(within(screen.getByRole('region', { name: 'Narration script' })).getByText(/Candidate complete/).textContent).toBe(candidate.available && candidate.narrationText);
    expect(screen.getByTestId('preview')).toHaveTextContent('sdk-candidate'); expect(mocks.command).not.toHaveBeenCalled();
  });
  it('also exposes the selected narration alongside Questions & sources even when native questions are empty', async () => {
    const current = narration('Current'); mount([version('current', 2, 'accepted', current)]); await open();
    fireEvent.click(screen.getByRole('tab', { name: 'Questions & sources' }));
    expect(screen.getByRole('region', { name: 'Listening task' })).toHaveTextContent('Current listening task');
    expect(screen.getByRole('region', { name: 'Narration script' }).querySelector('p')?.textContent).toBe(current.available && current.narrationText);
    expect(screen.getByRole('region', { name: 'Activity notes' })).toHaveTextContent('Current full activity notes');
    expect(mocks.command).not.toHaveBeenCalled();
  });
  it.each([undefined, { available: false } as const])('shows a safe unavailable state for an absent or rejected projection without falling back to another version', async projection => {
    mount([version('current', 2, 'accepted', narration('Current')), version('candidate', 3, 'candidate', projection)]);
    const section = await open();
    expect(within(section).getByRole('status')).toHaveTextContent('The narration for this version is unavailable');
    expect(section).not.toHaveTextContent('Current complete');
    expect(section).not.toHaveTextContent('A title is not a transcript');
    expect(section).not.toHaveTextContent('A summary is not a transcript');
    expect(screen.queryByRole('region', { name: 'Narration script' })).not.toBeInTheDocument();
    expect(screen.getByTestId('preview')).toHaveTextContent('sdk-candidate'); expect(mocks.command).not.toHaveBeenCalled();
  });
  it('preserves the complete long Unicode script and its tail without converting text to HTML', async () => {
    const current = narration('Current'); if (!current.available) throw new Error('fixture');
    current.narrationText = opening + '中文 café 🧠\n'.repeat(260) + 'LAST LINE 1 < 2';
    mount([version('current', 2, 'accepted', current)]); await open();
    const paragraph = screen.getByRole('region', { name: 'Narration script' }).querySelector('p');
    expect(paragraph?.textContent).toBe(current.narrationText);
    expect(paragraph).toHaveStyle({ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' });
    expect(paragraph).toHaveTextContent('LAST LINE 1 < 2');
  });
  it('does not attach an Audio panel to other native activity libraries', async () => {
    mount([{ ...version('current', 2, 'accepted', narration('Must not display')), library: 'H5P.Column 1.18' }]); await screen.findByRole('button', { name: /Activity preview/ });
    fireEvent.click(screen.getByRole('button', { name: /Activity preview/ }));
    expect(screen.queryByRole('region', { name: "This version's Audio narration" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Must not display complete/)).not.toBeInTheDocument();
  });
});
