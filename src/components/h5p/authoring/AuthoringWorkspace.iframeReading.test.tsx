import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AuthoringWorkspace from './AuthoringWorkspace';
import type { AuthoringIFrameText, AuthoringSession, AuthoringVersion } from '../../../services/api';

const mocks = vi.hoisted(() => ({ context: vi.fn(), list: vi.fn(), get: vi.fn(), command: vi.fn(), stream: vi.fn(), publish: vi.fn() }));
vi.mock('../../../services/api', () => ({ ApiError: class extends Error {}, materialsApi: {},
  studioAuthoringApi: { context: mocks.context, list: mocks.list, get: mocks.get, command: mocks.command, eventsUrl: (id: string) => `/events/${id}` },
  studioAssistantApi: {}, h5pEditorApi: {} }));
vi.mock('../../../hooks/useSSE', () => ({ useSSE: mocks.stream }));
vi.mock('../../../hooks/usePubSub', () => ({ usePubSub: () => ({ publish: mocks.publish }) }));
vi.mock('../../system-dialog/SystemDialogProvider', () => ({ useSystemDialog: () => ({ showConfirm: vi.fn() }) }));
vi.mock('../../SourceReferencePreviewModal', () => ({ default: () => <div>Source preview</div> }));
vi.mock('../StudioPreview', () => ({ default: ({ contentId, requiresMicrophone }: { contentId: string; requiresMicrophone?: boolean }) =>
  <div data-testid="preview" data-microphone={!!requiresMicrophone}>{contentId}</div> }));

const reading = (name: string): AuthoringIFrameText => ({ available: true, questionText: `${name} reading task\n1 < 2`,
  readingText: `${name} complete reading.\n` + '生态系统 café 🧠\n'.repeat(300) + '<script>literal, never code</script> LAST LINE',
  explanation: `${name} activity notes.`, textSHA256: 'a'.repeat(64), fileSHA256: 'b'.repeat(64) });
const version = (id: string, number: number, state: 'accepted' | 'candidate', projection?: AuthoringIFrameText): AuthoringVersion => ({
  id, number, parentId: null, restoredFromId: null, contentId: `sdk-${id}`, title: 'Not a reading body', summary: 'Never use summary as body',
  changes: [], representation: 'native-fork', state, createdAt: '2026-10-16', library: 'H5P.IFrameEmbed 1.0', questions: [], iframeText: projection });
function mount(versions: AuthoringVersion[]) {
  const session: AuthoringSession = { id: 'task1', title: 'Reading lesson', courseId: 'course1', quizId: null, materialIds: ['material1'],
    instructions: 'Build an IFrame Embed reading.', autoApprove: false, revision: 4, status: 'ready', error: '', currentVersionId: 'current',
    candidateVersionId: versions.some(v => v.id === 'candidate') ? 'candidate' : null, messages: [], versions, assistant: null,
    run: { id: 'run1', status: 'succeeded', checkpoint: 'output_saved' }, updatedAt: '2026-10-16' };
  mocks.get.mockResolvedValue({ data: { session } });
  return render(<MemoryRouter><AuthoringWorkspace ownerId="owner1" sessionId="task1" initialCourseId="course1"
    onSessionChange={() => {}} onOpenActivity={() => {}} onAdvanced={() => {}} /></MemoryRouter>);
}
beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); mocks.stream.mockReturnValue({ connectionStatus: 'connected' });
  mocks.context.mockResolvedValue({ data: { courses: [{ id: 'course1', name: 'Course', description: '' }],
    materials: [{ id: 'material1', name: 'Evidence.pdf', status: 'completed', preview: 'Source evidence' }], objectives: [] } });
  mocks.list.mockResolvedValue({ data: { sessions: [] } }); });
async function open() { fireEvent.click(await screen.findByRole('button', { name: /Activity preview/ }));
  return screen.getByRole('region', { name: "This version's IFrame reading" }); }

describe('native IFrame Embed complete version reading', () => {
  it('shows the full candidate task, reading and notes as literal read-only text without a microphone', async () => {
    const candidate = reading('Candidate'); mount([version('current', 1, 'accepted', reading('Current')), version('candidate', 2, 'candidate', candidate)]);
    const section = await open(), region = within(section); if (!candidate.available) throw Error('fixture');
    expect(region.getByRole('region', { name: 'Reading task' }).querySelector('p')?.textContent).toBe(candidate.questionText);
    expect(region.getByRole('region', { name: 'Reading text' }).querySelector('p')?.textContent).toBe(candidate.readingText);
    expect(region.getByRole('region', { name: 'Activity notes' })).toHaveTextContent(candidate.explanation);
    expect(section.querySelector('script, iframe, input, textarea, select, button')).toBeNull();
    expect(screen.getByTestId('preview')).toHaveTextContent('sdk-candidate');
    expect(screen.getByTestId('preview')).toHaveAttribute('data-microphone', 'false'); expect(mocks.command).not.toHaveBeenCalled();
  });
  it('switches player and exact complete text together for historical/current/candidate versions', async () => {
    const historical = reading('Historical'); mount([version('history', 1, 'accepted', historical), version('current', 2, 'accepted', reading('Current')), version('candidate', 3, 'candidate', reading('Candidate'))]);
    await open(); fireEvent.change(screen.getByRole('combobox', { name: 'Viewing' }), { target: { value: 'history' } });
    expect(screen.getByRole('region', { name: 'Reading text' }).querySelector('p')?.textContent).toBe(historical.available && historical.readingText);
    expect(screen.getByTestId('preview')).toHaveTextContent('sdk-history'); expect(screen.queryByText(/Candidate complete/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Questions & sources' }));
    expect(screen.getByRole('region', { name: 'Reading task' })).toHaveTextContent('Historical reading task');
    expect(screen.getByRole('region', { name: 'Activity notes' })).toHaveTextContent('Historical activity notes'); expect(mocks.command).not.toHaveBeenCalled();
  });
  it.each([undefined, { available: false, reason: 'changed-file' } as const])('does not substitute a different version or title when the selected reading is unverified (%j)', async projection => {
    mount([version('current', 1, 'accepted', reading('Current')), version('candidate', 2, 'candidate', projection)]);
    const section = await open(); expect(within(section).getByRole('status')).toHaveTextContent('The reading for this version is unavailable');
    expect(section).not.toHaveTextContent('Current complete'); expect(section).not.toHaveTextContent('Not a reading body');
    expect(screen.queryByRole('region', { name: 'Reading text' })).not.toBeInTheDocument(); expect(mocks.command).not.toHaveBeenCalled();
  });
});
