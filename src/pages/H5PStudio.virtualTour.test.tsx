import { virtualTourRequestChangesProtectedFields as rejectsProtectedRevision } from '../../routes/create/services/virtualTourActivityContracts.js';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import H5PStudio from './H5PStudio';

const mocks = vi.hoisted(() => ({
  downloadContent: vi.fn(),
  getEditorModel: vi.fn(),
  getSourceStatus: vi.fn(),
  listContents: vi.fn(),
  updateContent: vi.fn(),
  save: vi.fn(),
  showNotification: vi.fn(),
  createAuthoring: vi.fn(),
  editor: { current: null as null | {
    contentId: string;
    props: {
      saveContentCallback: (contentId: string, request: unknown) => Promise<{ contentId: string; metadata: unknown }>;
      onSaved?: (contentId: string, metadata: unknown) => void;
    };
    request: { library: string; params: { metadata: { title: string }; params: { question: string } } };
  } }
}));

vi.mock('../hooks/redux', () => ({ useAppSelector: () => 'test-author' }));
vi.mock('../components/h5p/authoring/AuthoringWorkspace', () => ({ default: function MockAuthoring({ initialQuizId, sessionId }: { initialQuizId?: string; sessionId?: string }) {
  return <section aria-label="Studio AI workspace">Source: {initialQuizId || 'none'}<span>Session: {sessionId || 'new'}</span></section>;
} }));

vi.mock('../components/h5p/StudioAssistant', () => ({ default: function MockStudioAssistant({ sessionId, initialQuizId, initialInstructions, initialMaterialIds, onSessionChange, onOpenActivity, onDirtyChange }: {
  sessionId?: string; initialQuizId?: string; initialInstructions?: string; initialMaterialIds?: string[]; onSessionChange: (id: string) => void; onOpenActivity: (id: string, preview: boolean) => void; onDirtyChange: (dirty: boolean) => void;
}) { const [brief, setBrief] = useState(initialInstructions || ''); return <section aria-label="Assistant workspace"><span>Session: {sessionId || 'new'}</span><span>Source: {initialQuizId || 'none'}</span><span>Materials: {initialMaterialIds?.join(',') || 'none'}</span>
  <label>Course task<input value={brief} onChange={event => setBrief(event.target.value)} /></label>
  <button onClick={() => onDirtyChange(true)}>Edit course plan</button>
  <button onClick={() => onSessionChange('saved-assistant')}>Create assistant task</button>
  <button onClick={() => onOpenActivity('content-1', false)}>Open assistant output</button>
  <button onClick={() => onOpenActivity('content-1', true)}>Preview assistant output</button>
</section>; } }));

vi.mock('../components/h5p/StudioAIComposer', () => ({ default: function MockStudioAIComposer({ quizId, onBuildCourseQuestions }: { quizId?: string; onBuildCourseQuestions: (brief: { courseId: string; quizId: string; materialIds: string[]; instructions: string }) => void }) { const [brief, setBrief] = useState(''); return <section aria-label="Create with AI workspace"><span>Source: {quizId || 'none'}</span><label>Teaching instructions<input value={brief} onChange={event => setBrief(event.target.value)} /></label><button onClick={() => onBuildCourseQuestions({ courseId: 'course-1', quizId: 'quiz-1', materialIds: ['material-1'], instructions: 'Teach net force.' })}>Build linked course questions</button></section>; } }));

vi.mock('../components/h5p/CreateH5PEditorUI', () => ({
  CreateH5PEditorUI: forwardRef((props: {
    contentId: string;
    loadContentCallback: (contentId: string) => Promise<unknown>;
    onLoaded: () => void;
    saveContentCallback: (contentId: string, request: unknown) => Promise<{ contentId: string; metadata: unknown }>;
    onSaved?: (contentId: string, metadata: unknown) => void;
  }, ref) => {
    const { contentId, loadContentCallback } = props;
    const [title, setTitle] = useState('Example activity');
    const onLoadedRef = useRef(props.onLoaded);
    onLoadedRef.current = props.onLoaded;
    useImperativeHandle(ref, () => ({ save: mocks.save }));
    mocks.editor.current = {
      contentId,
      props,
      request: {
        library: 'H5P.MultiChoice 1.16',
        params: { metadata: { title }, params: { question: title } }
      }
    };

    useEffect(() => {
      void loadContentCallback(contentId).then(() => onLoadedRef.current());
    }, [contentId, loadContentCallback]);

    return <div data-testid="h5p-editor"><label>H5P title<input value={title} onChange={event => setTitle(event.target.value)} /></label></div>;
  })
}));

vi.mock('../services/api', () => ({
  ApiError: class ApiError extends Error {},
  studioAuthoringApi: { create: mocks.createAuthoring },
  h5pEditorApi: {
    createContent: vi.fn(),
    createFromQuiz: vi.fn(),
    deleteContent: vi.fn(),
    downloadContent: mocks.downloadContent,
    getEditorModel: mocks.getEditorModel,
    getSourceStatus: mocks.getSourceStatus,
    importContent: vi.fn(),
    listContents: mocks.listContents,
    updateContent: mocks.updateContent
  }
}));

vi.mock('../hooks/usePubSub', () => ({
  usePubSub: () => ({ showNotification: mocks.showNotification })
}));

vi.mock('../components/system-dialog/SystemDialogProvider', () => ({
  useSystemDialog: () => ({ showConfirm: vi.fn() })
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSourceStatus.mockResolvedValue({ data: { source: { state: 'standalone' } } });
  mocks.listContents.mockResolvedValue({ data: { contents: [{ contentId: 'tour-owned', title: 'Teacher saved tour', mainLibrary: 'H5P.ThreeImage 0.5', source: 'editor', updatedAt: '2026-10-16' }] } });
  mocks.getEditorModel.mockResolvedValue({ data: { model: { library: 'H5P.ThreeImage 0.5', metadata: { title: 'Teacher saved tour' }, params: { threeImage: { scenes: [] } } } } });
});
describe('Virtual Tour (360) actual saved Studio adoption', () => {
  it('passes actual task-only default instructions through the production guard and reuses an uncertain adoption UUID', async () => {
    mocks.createAuthoring.mockRejectedValueOnce(new Error('Temporary adoption failure')).mockResolvedValueOnce({ data: { session: { id: 'tour-chat' } } });
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=tour-owned&courseId=course-1&quizId=quiz-1']}><H5PStudio /></MemoryRouter>);
    const button = await screen.findByRole('button', { name: 'Revise with AI' }); fireEvent.click(button);
    await waitFor(() => expect(mocks.showNotification).toHaveBeenCalledWith('error', 'AI revision could not open', 'Temporary adoption failure'));
    fireEvent.click(button);
    expect(await screen.findByRole('region', { name: 'Studio AI workspace' })).toHaveTextContent('Session: tour-chat');
    const request = mocks.createAuthoring.mock.calls[0][0];
    expect(request).toMatchObject({ templateContentId: 'tour-owned', courseId: 'course-1', quizId: 'quiz-1', materialIds: [], objectiveIds: [], contextCourse: false, mode: 'explore', autoApprove: false, requestId: expect.stringMatching(/^[a-f\d-]{36}$/i) });
    expect(mocks.createAuthoring.mock.calls[1][0]).toEqual(request);
    expect(request.instructions).toContain('all existing scene descriptions and AdvancedText reading bodies');
    expect(request.instructions).toContain('all seven action kinds, child questions, answers and feedback');
    expect(request.instructions).toContain('complete metadata and licenses');
    for (const restriction of ['Do not inspect images.', 'Do not listen to audio.', 'Do not watch or transcribe video.', 'Do not change the teacher targets.']) expect(request.instructions).toContain(restriction);
    expect(request.instructions).not.toContain('card descriptions');
    expect(rejectsProtectedRevision(request.instructions)).toBe(false);
    expect(rejectsProtectedRevision(request.instructions + ' Change the navigation target.')).toBe(true);
    expect(mocks.showNotification).toHaveBeenCalledWith('success', 'Saved media ready to revise', expect.stringContaining('child practice'));
  });
  it('does not reinterpret an unsupported native minor as the new owned-template lane', async () => {
    mocks.listContents.mockResolvedValue({ data: { contents: [{ contentId: 'tour-old', title: 'Other version', mainLibrary: 'H5P.ThreeImage 0.6', source: 'editor', updatedAt: '2026-10-16' }] } });
    mocks.getEditorModel.mockResolvedValue({ data: { model: { library: 'H5P.ThreeImage 0.6', metadata: { title: 'Other version' }, params: {} } } });
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=tour-old']}><H5PStudio /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
    expect(screen.queryByRole('button', { name: 'Revise with AI' })).not.toBeInTheDocument();
    expect(mocks.createAuthoring).not.toHaveBeenCalled();
  });
});
