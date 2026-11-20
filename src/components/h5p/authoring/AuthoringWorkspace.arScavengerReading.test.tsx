import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AuthoringWorkspace from './AuthoringWorkspace';
import type { AuthoringArScavengerText, AuthoringSession, AuthoringVersion } from '../../../services/api';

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

const reading = (name: string): AuthoringArScavengerText => ({ available: true, slots: [{ id: 'body', kind: 'body', label: 'Marker 1 reading', text: `${name} complete reading.\n` + '生态系统 café 🧠\n'.repeat(260) + '<script>literal, never code</script> LAST LINE' }] });
const version = (id: string, number: number, state: 'accepted' | 'candidate', projection?: AuthoringArScavengerText): AuthoringVersion => ({
  id, number, parentId: null, restoredFromId: null, contentId: `sdk-${id}`, title: 'Not a reading body', summary: 'Never use summary as body',
  changes: [], representation: 'native-fork', state, createdAt: '2026-10-16', library: 'H5P.ARScavenger 1.4', questions: [], arScavengerText: projection });
function mount(versions: AuthoringVersion[]) {
  const session: AuthoringSession = { id: 'task1', title: 'Reading lesson', courseId: 'course1', quizId: null, materialIds: ['material1'],
    instructions: 'Build an AR Scavenger reading.', autoApprove: false, revision: 4, status: 'ready', error: '', currentVersionId: 'current',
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
  return screen.getByRole('region', { name: "This version's AR reading" }); }

describe('native AR Scavenger complete version reading', () => {
  it('shows all candidate reading literally and read only, with source-derived scoring guidance', async () => {
    const candidate = reading('Candidate'); mount([version('current', 1, 'accepted', reading('Current')), version('candidate', 2, 'candidate', candidate)]);
    const section = await open(); if (!candidate.available) throw Error('fixture');
    expect(within(section).getByRole('region', { name: 'Marker 1 reading' }).querySelector('p')?.textContent).toBe(candidate.slots[0].text);
    expect(section).toHaveTextContent('root Quit and show evaluation');
    expect(section.querySelector('script, iframe, input, textarea, select, button')).toBeNull();
    expect(screen.getByTestId('preview')).toHaveTextContent('sdk-candidate'); expect(mocks.command).not.toHaveBeenCalled();
  });
  it('switches the exact historical text and player together and shows it in Questions & sources', async () => {
    const historical = reading('Historical'); mount([version('history', 1, 'accepted', historical), version('current', 2, 'accepted', reading('Current')), version('candidate', 3, 'candidate', reading('Candidate'))]);
    await open(); fireEvent.change(screen.getByRole('combobox', { name: 'Viewing' }), { target: { value: 'history' } });
    expect(screen.getByRole('region', { name: 'Marker 1 reading' }).querySelector('p')?.textContent).toBe(historical.available && historical.slots[0].text);
    expect(screen.getByTestId('preview')).toHaveTextContent('sdk-history'); expect(screen.queryByText(/Candidate complete/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Questions & sources' }));
    expect(screen.getByRole('region', { name: 'Marker 1 reading' })).toHaveTextContent('Historical complete reading'); expect(mocks.command).not.toHaveBeenCalled();
  });
  it('remounts the owned player on Refresh activity so a failed camera profile can be checked again', async () => {
    mount([version('current', 1, 'accepted', reading('Current'))]);
    await open(); const previous = screen.getByTestId('preview');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh activity' }));
    expect(screen.getByTestId('preview')).not.toBe(previous);
    expect(screen.getByTestId('preview')).toHaveTextContent('sdk-current');
    expect(mocks.command).not.toHaveBeenCalled();
  });
  it.each([undefined, { available: false } as const])('does not substitute another version or title for an unavailable reading (%j)', async projection => {
    mount([version('current', 1, 'accepted', reading('Current')), version('candidate', 2, 'candidate', projection)]);
    const section = await open(); expect(within(section).getByRole('status')).toHaveTextContent('complete reading for this saved version is unavailable');
    expect(section).not.toHaveTextContent('Current complete'); expect(section).not.toHaveTextContent('Not a reading body');
    expect(screen.queryByRole('region', { name: 'Marker 1 reading' })).not.toBeInTheDocument(); expect(mocks.command).not.toHaveBeenCalled();
  });
});
