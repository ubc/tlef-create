import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AuthoringWorkspace from './AuthoringWorkspace';
import { ApiError, type AuthoringSession, type AuthoringTeachingBrief, type AuthoringVersion } from '../../../services/api';

const mocks = vi.hoisted(() => ({ context: vi.fn(), draftCourse: vi.fn(), stream: vi.fn(), folders: vi.fn(), materials: vi.fn(), uploadFiles: vi.fn(), reindexMaterial: vi.fn(), list: vi.fn(), get: vi.fn(), create: vi.fn(), command: vi.fn(), cancel: vi.fn(), savePlan: vi.fn(), publish: vi.fn(), confirm: vi.fn(), session: vi.fn(), open: vi.fn() }));
vi.mock('../../../services/api', () => ({ ApiError: class ApiError extends Error { status = 0; }, foldersApi: { getFolders: mocks.folders }, materialsApi: { getMaterials: mocks.materials, uploadFiles: mocks.uploadFiles, reindexMaterial: mocks.reindexMaterial },
  studioAuthoringApi: { context: mocks.context, draftCourse: mocks.draftCourse, eventsUrl: (id: string) => `/events/${id}`, list: mocks.list, get: mocks.get, create: mocks.create, command: mocks.command, cancel: mocks.cancel },
  studioAssistantApi: { previewUrl: (id: string, version: number) => `/preview/${id}?v=${version}`, savePlan: mocks.savePlan }, h5pEditorApi: {} }));
vi.mock('../../../hooks/useSSE', () => ({ useSSE: mocks.stream }));
vi.mock('../../../hooks/usePubSub', () => ({ usePubSub: () => ({ publish: mocks.publish }) }));
vi.mock('../../system-dialog/SystemDialogProvider', () => ({ useSystemDialog: () => ({ showConfirm: mocks.confirm }) }));
vi.mock('../../SourceReferencePreviewModal', () => ({ default: () => <div>Source preview</div> }));
vi.mock('../StudioPreview', () => ({ default: ({ contentId, requiresMicrophone }: { contentId: string; requiresMicrophone?: boolean }) => <div data-testid="preview" data-microphone={!!requiresMicrophone}>{contentId}</div> }));
const saved: AuthoringSession = {
  id: 'task1', title: 'Water activity', courseId: 'course1', quizId: 'quiz1', materialIds: ['material1'], instructions: 'Teach water.',
  autoApprove: false, revision: 4, status: 'awaiting_approval', error: '', currentVersionId: null, candidateVersionId: null,
  messages: [{ id: 'm1', role: 'user', text: 'Teach the water cycle.', createdAt: '2026-09-27' }], versions: [],
  assistant: { id: 'assistant1', courseId: 'course1', quizId: 'quiz1', materialIds: ['material1'], instructions: 'Teach water.', revision: 2, status: 'awaiting_approval',
    objectives: [{ id: 'lo1', text: 'Explain evaporation.', sourceReferences: [] }],
    plan: [{ id: 'row1', title: 'Check evaporation', questionType: 'multiple-choice', count: 2, objectiveIds: ['lo1'], instructions: 'Ask about water.' }], outputs: [], events: [] },
  run: { id: 'run1', status: 'succeeded', checkpoint: 'planning' }, updatedAt: '2026-09-27'
};
function mount(sessionId?: string, initialCourseId = 'course1') {
  return render(<MemoryRouter><AuthoringWorkspace ownerId="owner1" sessionId={sessionId} initialCourseId={initialCourseId}
    onSessionChange={mocks.session} onOpenActivity={mocks.open} onAdvanced={() => {}} /></MemoryRouter>);
}
beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear();
  mocks.stream.mockReturnValue({ connectionStatus: 'connected' });
  mocks.folders.mockResolvedValue({ folders: [{ _id: 'course1', name: 'Water science', quizzes: [] }] });
  mocks.materials.mockResolvedValue({ materials: [{ _id: 'material1', name: 'Water.pdf', processingStatus: 'completed' }] });
  mocks.uploadFiles.mockResolvedValue({ materials: [{ _id: 'material2', name: 'Lecture.pdf', processingStatus: 'processing' }] });
  mocks.reindexMaterial.mockImplementation(async (materialId: string) => ({ processing: { materialId, chunksCount: 2, restored: true } }));
  mocks.context.mockResolvedValue({ data: { courses: [{ id: 'course1', name: 'Water science', description: 'Water course' }], materials: [{ id: 'material1', name: 'Water.pdf', status: 'completed', preview: 'Water evaporates.' }, { id: 'material2', name: 'Lecture.pdf', status: 'processing', preview: '' }], objectives: [{ id: 'lo1', name: 'Explain evaporation.', quizId: 'quiz1', quizName: 'Water activity', sourceReferences: [] }] } });
  mocks.draftCourse.mockResolvedValue({ data: { courseId: 'course1', name: 'Studio drafts' } });
  mocks.list.mockResolvedValue({ data: { sessions: [] } });
  mocks.get.mockResolvedValue({ data: { session: structuredClone(saved) } });
  mocks.command.mockResolvedValue({ data: { session: { ...saved, status: 'working', run: { id: 'run2', status: 'queued', checkpoint: 'start' } } } });
});

describe.each([
  ['Collage', 'H5P.Collage 0.3'], ['Image Slider', 'H5P.ImageSlider 1.1']
] as const)('%s actual native version descriptions', (_label, library) => {
  const version = (id: string, number: number, text: string, state: 'accepted' | 'candidate'): AuthoringVersion => ({
    id, number, parentId: number === 1 ? null : 'source-A', restoredFromId: null, contentId: id, title: 'Protected native activity title',
    summary: '', changes: [], representation: 'native-fork', state, createdAt: '2026-10-16', library, questions: [],
    descriptionSlots: [{ kind: 'alt', label: 'Image 1', text }, { kind: 'title', label: 'Image 2', text: `${text} hover` }]
  });
  it('shows the selected actual candidate B rather than the adopted source A, then switches with version history', async () => {
    const source = version('source-A', 1, 'Adopted source A & teacher meaning', 'accepted');
    const candidate = version('candidate-B', 2, 'Actual revised candidate B < plain text', 'candidate');
    mocks.get.mockResolvedValue({ data: { session: { ...saved, assistant: null, status: 'ready', currentVersionId: source.id, candidateVersionId: candidate.id, versions: [source, candidate] } } });
    mount('task1'); fireEvent.click(await screen.findByRole('button', { name: /Activity preview/ }));
    const section = screen.getByRole('region', { name: "This version's image descriptions" });
    expect([...section.querySelectorAll('dd')].map(item => item.textContent)).toEqual(candidate.descriptionSlots!.map(item => item.text));
    expect(screen.getByTestId('preview')).toHaveTextContent(candidate.contentId);
    expect(screen.queryByText(source.descriptionSlots![0].text)).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Viewing' }), { target: { value: source.id } });
    expect([...section.querySelectorAll('dd')].map(item => item.textContent)).toEqual(source.descriptionSlots!.map(item => item.text));
    expect(screen.getByTestId('preview')).toHaveTextContent(source.contentId);
    expect(section.querySelector('input, textarea, img, button')).toBeNull();
    expect(mocks.command).not.toHaveBeenCalled();
  });
  it('shows an explicit missing projection state instead of borrowing another version descriptions', async () => {
    const source = version('source-A', 1, 'Source only', 'accepted');
    const candidate = version('candidate-B', 2, 'Must not fall back', 'candidate'); delete candidate.descriptionSlots;
    mocks.get.mockResolvedValue({ data: { session: { ...saved, assistant: null, status: 'ready', currentVersionId: source.id, candidateVersionId: candidate.id, versions: [source, candidate] } } });
    mount('task1'); fireEvent.click(await screen.findByRole('button', { name: /Activity preview/ }));
    expect(screen.getByText('The image descriptions for this version are unavailable. Refresh this activity before reviewing its text.')).toBeInTheDocument();
    expect(screen.queryByText('Source only')).not.toBeInTheDocument();
    expect(screen.getByTestId('preview')).toHaveTextContent('candidate-B');
    expect(mocks.command).not.toHaveBeenCalled();
  });
});
