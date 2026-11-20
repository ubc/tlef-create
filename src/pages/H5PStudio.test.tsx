import type { H5PStudioContent } from '../services/api';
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

vi.mock('../components/h5p/StudioAIComposer', () => ({ default: function MockStudioAIComposer({ quizId, contents, onBuildCourseQuestions, onOpenAuthoring, onOpenTemplateAuthoring }: { quizId?: string; contents: H5PStudioContent[]; onOpenTemplateAuthoring?: (content: H5PStudioContent) => void; onOpenAuthoring?: () => void; onBuildCourseQuestions: (brief: { courseId: string; quizId: string; materialIds: string[]; instructions: string }) => void }) { const [brief, setBrief] = useState(''); return <section aria-label="Create with AI workspace"><span>Source: {quizId || 'none'}</span><label>Teaching instructions<input value={brief} onChange={event => setBrief(event.target.value)} /></label><button onClick={() => onBuildCourseQuestions({ courseId: 'course-1', quizId: 'quiz-1', materialIds: ['material-1'], instructions: 'Teach net force.' })}>Build linked course questions</button><button onClick={onOpenAuthoring}>Open AI chat</button>{contents.filter(item => item.mainLibrary === 'H5P.ARScavenger 1.4').map(item => <button key={item.contentId} onClick={() => onOpenTemplateAuthoring?.(item)}>Open AR template in AI chat</button>)}</section>; } }));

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

describe('H5PStudio', () => {
  it('opens the selected owned AR Quick template in a saved revision chat without generating a temporary draft', async () => {
    mocks.listContents.mockResolvedValue({ data: { contents: [{ contentId: 'ar-owned', title: 'Teacher AR', mainLibrary: 'H5P.ARScavenger 1.4', source: 'editor' }] } });
    mocks.createAuthoring.mockResolvedValue({ data: { session: { id: 'ar-chat' } } });
    render(<MemoryRouter initialEntries={['/h5p-studio?create=ai&courseId=course-1&quizId=quiz-1']}><H5PStudio /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Open AR template in AI chat' }));
    expect(await screen.findByRole('region', { name: 'Studio AI workspace' })).toHaveTextContent('Session: ar-chat');
    expect(mocks.createAuthoring).toHaveBeenCalledWith(expect.objectContaining({ templateContentId: 'ar-owned', courseId: 'course-1', quizId: 'quiz-1', mode: 'explore', autoApprove: false }));
    const input = mocks.createAuthoring.mock.calls[0][0]; expect(input.instructions).toContain('every existing enabled introduction/outro');
    expect(input.instructions).toContain('Do not recognize markers'); expect(input.instructions).toContain('teacher answers');
    expect(input).not.toHaveProperty('params'); expect(input).not.toHaveProperty('markers');
  });

  it('resolves an unversioned saved Dictation record before opening the owned-audio revision workspace', async () => {
    mocks.listContents.mockResolvedValue({ data: { contents: [{ contentId: 'audio-owned', title: 'Teacher listening activity', mainLibrary: 'H5P.Dictation', source: 'editor', updatedAt: '2026-10-15' }] } });
    mocks.getEditorModel.mockResolvedValue({ data: { model: { library: 'H5P.Dictation 1.3', metadata: { title: 'Teacher listening activity' }, params: { taskDescription: 'Listen and transcribe.' } } } });
    mocks.createAuthoring.mockResolvedValue({ data: { session: { id: 'audio-chat' } } });
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=audio-owned&courseId=course-1&quizId=quiz-1']}><H5PStudio /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Revise with AI' }));
    expect(await screen.findByRole('region', { name: 'Studio AI workspace' })).toHaveTextContent('Session: audio-chat');
    const input = mocks.createAuthoring.mock.calls[0][0];
    expect(input).toMatchObject({ templateContentId: 'audio-owned', courseId: 'course-1', quizId: 'quiz-1', mode: 'explore', autoApprove: false });
    expect(input.instructions).toContain('only the existing listening task instructions');
    expect(input.instructions).toContain('transcription answers and alternatives');
    expect(input.instructions).toContain('Do not listen to or transcribe audio');
    expect(input.instructions).not.toContain('image choices');
    expect(mocks.showNotification).toHaveBeenCalledWith('success', 'Saved media ready to revise', expect.stringContaining('original recordings'));
  });
  it('keeps a legacy unversioned Dictation 1.4 record in the existing editor path', async () => {
    mocks.listContents.mockResolvedValue({ data: { contents: [{ contentId: 'audio-legacy', title: 'Legacy Dictation', mainLibrary: 'H5P.Dictation', source: 'editor', updatedAt: '2026-10-15' }] } });
    mocks.getEditorModel.mockResolvedValue({ data: { model: { library: 'H5P.Dictation 1.4', metadata: { title: 'Legacy Dictation' }, params: { sentences: [{ text: 'Legacy typed answer', sample: '' }] } } } });
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=audio-legacy']}><H5PStudio /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
    expect(screen.queryByRole('button', { name: 'Revise with AI' })).not.toBeInTheDocument();
    expect(mocks.createAuthoring).not.toHaveBeenCalled();
  });
  it('adopts saved Multimedia Choice into the actual revision workspace with body-only instructions and unchanged visual target', async () => {
    mocks.listContents.mockResolvedValue({ data: { contents: [{ contentId: 'choices-owned', title: 'Teacher image choices', mainLibrary: 'H5P.MultiMediaChoice 0.3', source: 'editor', updatedAt: '2026-10-15' }] } });
    mocks.createAuthoring.mockResolvedValue({ data: { session: { id: 'choices-chat' } } });
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=choices-owned&courseId=course-1&quizId=quiz-1']}><H5PStudio /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Revise with AI' }));
    expect(await screen.findByRole('region', { name: 'Studio AI workspace' })).toHaveTextContent('Session: choices-chat');
    expect(mocks.createAuthoring).toHaveBeenCalledWith(expect.objectContaining({ templateContentId: 'choices-owned', courseId: 'course-1', quizId: 'quiz-1', mode: 'explore', autoApprove: false, materialIds: [], objectiveIds: [], contextCourse: false }));
    const instructions = mocks.createAuthoring.mock.calls[0][0].instructions;
    expect(instructions).toContain('only the existing question wording in this saved Multimedia Choice');
    expect(instructions).toContain('image choices, correct flags, option order, alternative text, child metadata, feedback, scoring and retry settings and full licenses');
    for (const restriction of ['Do not inspect images.', 'Do not identify a visual answer.', 'Do not change the target.']) expect(instructions).toContain(restriction);
    expect(instructions).not.toContain('card descriptions');
    expect(mocks.showNotification).toHaveBeenCalledWith('success', 'Saved media ready to revise', expect.stringContaining('existing question body'));
  });
  it('opens a saved Find the Hotspot task-only revision while retaining teacher region and answer authority', async () => {
    mocks.listContents.mockResolvedValue({ data: { contents: [{ contentId: 'find-owned', title: 'Teacher target task', mainLibrary: 'H5P.ImageHotspotQuestion 1.8', source: 'editor', updatedAt: '2026-10-15' }] } });
    mocks.createAuthoring.mockResolvedValue({ data: { session: { id: 'find-chat' } } });
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=find-owned&courseId=course-1&quizId=quiz-1']}><H5PStudio /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Revise with AI' }));
    expect(await screen.findByRole('region', { name: 'Studio AI workspace' })).toHaveTextContent('Session: find-chat');
    expect(mocks.createAuthoring).toHaveBeenCalledWith(expect.objectContaining({ templateContentId: 'find-owned', courseId: 'course-1', quizId: 'quiz-1', mode: 'explore', autoApprove: false,
      materialIds: [], objectiveIds: [], contextCourse: false, instructions: expect.stringContaining('only the existing task instructions') }));
    expect(mocks.createAuthoring.mock.calls[0][0].instructions).toContain('figures, coordinates, correct flags, order, feedback, popup settings, localization and full licenses');
    expect(mocks.createAuthoring.mock.calls[0][0].instructions).toContain('Do not inspect the image, identify a visual answer or change the target');
  });
  it('adopts an owned pairing into a real revision chat with task-only instructions and stable uncertain retry', async () => {
    mocks.listContents.mockResolvedValue({ data: { contents: [{ contentId: 'pair-owned', title: 'Teacher matching task', mainLibrary: 'H5P.ImagePair 1.4', source: 'editor', updatedAt: '2026-10-14' }] } });
    mocks.createAuthoring.mockRejectedValueOnce(new Error('Temporary adoption failure')).mockResolvedValueOnce({ data: { session: { id: 'pair-chat' } } });
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=pair-owned&courseId=course-1&quizId=quiz-1']}><H5PStudio /></MemoryRouter>);
    const button = await screen.findByRole('button', { name: 'Revise with AI' }); fireEvent.click(button);
    await waitFor(() => expect(mocks.showNotification).toHaveBeenCalledWith('error', 'AI revision could not open', 'Temporary adoption failure'));
    fireEvent.click(button);
    expect(await screen.findByRole('region', { name: 'Studio AI workspace' })).toHaveTextContent('Session: pair-chat');
    expect(mocks.createAuthoring).toHaveBeenCalledWith(expect.objectContaining({ templateContentId: 'pair-owned', courseId: 'course-1', quizId: 'quiz-1', mode: 'explore', autoApprove: false,
      materialIds: [], objectiveIds: [], contextCourse: false, instructions: expect.stringContaining('only the existing pairing task instructions') }));
    expect(mocks.createAuthoring.mock.calls[0][0].instructions).toContain('images, matching associations, order, alternative text, copyright, retry setting and licenses');
    expect(mocks.createAuthoring.mock.calls[1][0]).toEqual(mocks.createAuthoring.mock.calls[0][0]);
  });
  it('adopts an owned comparison into a real revision chat with description-only instructions and stable uncertain retry', async () => {
    mocks.listContents.mockResolvedValue({ data: { contents: [{ contentId: 'jux-owned', title: 'Teacher before and after', mainLibrary: 'H5P.ImageJuxtaposition 1.5', source: 'editor', updatedAt: '2026-10-14' }] } });
    mocks.createAuthoring.mockRejectedValueOnce(new Error('Temporary adoption failure')).mockResolvedValueOnce({ data: { session: { id: 'jux-chat' } } });
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=jux-owned&courseId=course-1&quizId=quiz-1']}><H5PStudio /></MemoryRouter>);
    const button = await screen.findByRole('button', { name: 'Revise with AI' }); fireEvent.click(button);
    await waitFor(() => expect(mocks.showNotification).toHaveBeenCalledWith('error', 'AI revision could not open', 'Temporary adoption failure'));
    fireEvent.click(button);
    expect(await screen.findByRole('region', { name: 'Studio AI workspace' })).toHaveTextContent('Session: jux-chat');
    expect(mocks.createAuthoring).toHaveBeenCalledWith(expect.objectContaining({ templateContentId: 'jux-owned', courseId: 'course-1', quizId: 'quiz-1', mode: 'explore', autoApprove: false,
      materialIds: [], objectiveIds: [], contextCourse: false, instructions: expect.stringContaining('only the existing comparison reading description') }));
    expect(mocks.createAuthoring.mock.calls[0][0].instructions).toContain('both images, their before/after assignment, labels, alternative text, slider settings and licenses');
    expect(mocks.createAuthoring.mock.calls[1][0]).toEqual(mocks.createAuthoring.mock.calls[0][0]);
  });
  it('adopts a selected saved Hotspots resource with reading-only instructions while keeping protected coordinates and media', async () => {
    mocks.listContents.mockResolvedValue({ data: { contents: [{ contentId: 'hot-owned', title: 'Teacher popup reading', mainLibrary: 'H5P.ImageHotspots 1.10', source: 'editor', updatedAt: '2026-10-14' }] } });
    mocks.createAuthoring.mockResolvedValue({ data: { session: { id: 'hot-chat' } } });
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=hot-owned&courseId=course-1&quizId=quiz-1']}><H5PStudio /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Revise with AI' }));
    expect(await screen.findByRole('region', { name: 'Studio AI workspace' })).toHaveTextContent('Session: hot-chat');
    expect(mocks.createAuthoring).toHaveBeenCalledWith(expect.objectContaining({ templateContentId: 'hot-owned', courseId: 'course-1', quizId: 'quiz-1', mode: 'explore', autoApprove: false,
      materialIds: [], objectiveIds: [], contextCourse: false, instructions: expect.stringContaining('existing popup headers and reading text') }));
    expect(mocks.createAuthoring.mock.calls[0][0].instructions).toContain('coordinates, icons, order, alternative text and settings');
  });
  it('opens a protected saved Agamotto revision chat with reading-text instructions and source context', async () => {
    mocks.listContents.mockResolvedValue({ data: { contents: [{ contentId: 'ag-owned', title: 'Saved sequence', mainLibrary: 'H5P.Agamotto 1.6', source: 'editor', updatedAt: '2026-10-14' }] } });
    mocks.createAuthoring.mockResolvedValue({ data: { session: { id: 'ag-chat' } } });
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=ag-owned&courseId=course-1&quizId=quiz-1']}><H5PStudio /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Revise with AI' }));
    expect(await screen.findByRole('region', { name: 'Studio AI workspace' })).toHaveTextContent('Session: ag-chat');
    expect(mocks.createAuthoring).toHaveBeenCalledWith(expect.objectContaining({ templateContentId: 'ag-owned', quizId: 'quiz-1', courseId: 'course-1', mode: 'explore', autoApprove: false, instructions: expect.stringContaining('heading, item labels and reading descriptions') }));
    expect(mocks.createAuthoring.mock.calls[0][0].instructions).toContain('preserving its images, order, alternative text and slider settings');
  });
  it('adopts only the selected saved Memory Game into a revision chat with a stable request and explicit source context', async () => {
    mocks.listContents.mockResolvedValue({ data: { contents: [{ contentId: 'memory-owned', title: 'Saved memory', mainLibrary: 'H5P.MemoryGame', source: 'editor', updatedAt: '2026-10-14' }] } });
    mocks.createAuthoring.mockRejectedValueOnce(new Error('Temporary adoption failure')).mockResolvedValueOnce({ data: { session: { id: 'memory-chat' } } });
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=memory-owned&courseId=course-1&quizId=quiz-1']}><H5PStudio /></MemoryRouter>);
    const button = await screen.findByRole('button', { name: 'Revise with AI' }); fireEvent.click(button);
    await waitFor(() => expect(mocks.showNotification).toHaveBeenCalledWith('error', 'AI revision could not open', 'Temporary adoption failure'));
    fireEvent.click(button); const workspace = await screen.findByRole('region', { name: 'Studio AI workspace' });
    expect(workspace).toHaveTextContent('Session: memory-chat'); expect(workspace).toHaveTextContent('Source: quiz-1');
    expect(mocks.createAuthoring.mock.calls[0][0]).toMatchObject({ templateContentId: 'memory-owned', courseId: 'course-1', quizId: 'quiz-1', materialIds: [], objectiveIds: [], contextCourse: false, autoApprove: false, mode: 'explore', requestId: expect.stringMatching(/^[a-f\d-]{36}$/i) });
    expect(mocks.createAuthoring.mock.calls[1][0]).toEqual(mocks.createAuthoring.mock.calls[0][0]);
    expect(mocks.createAuthoring.mock.calls[0][0].instructions).toContain('preserving its media and matching');
  });
  it('requires saving dirty Memory edits before adopting its committed media version', async () => {
    mocks.listContents.mockResolvedValue({ data: { contents: [{ contentId: 'memory-owned', title: 'Saved memory', mainLibrary: 'H5P.MemoryGame', source: 'editor', updatedAt: '2026-10-14' }] } });
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=memory-owned']}><H5PStudio /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
    fireEvent.change(screen.getByLabelText('H5P title'), { target: { value: 'Unsaved revised memory' } });
    expect(screen.getByRole('button', { name: 'Revise with AI' })).toBeDisabled(); expect(mocks.createAuthoring).not.toHaveBeenCalled();
  });
  it('does not offer template adoption for an unrelated saved type or new blank content', async () => {
    const view = render(<MemoryRouter initialEntries={['/h5p-studio?contentId=content-1']}><H5PStudio /></MemoryRouter>);
    await screen.findByRole('button', { name: 'Download' }); expect(screen.queryByRole('button', { name: 'Revise with AI' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create with AI' })); expect(await screen.findByRole('region', { name: 'Studio AI workspace' })).toHaveTextContent('Session: new');
    expect(mocks.createAuthoring).not.toHaveBeenCalled(); view.unmount();
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=new']}><H5PStudio /></MemoryRouter>);
    await screen.findByTestId('h5p-editor'); expect(screen.queryByRole('button', { name: 'Revise with AI' })).not.toBeInTheDocument();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSourceStatus.mockResolvedValue({ data: { source: { state: 'standalone' } } });
    mocks.listContents.mockResolvedValue({
      data: {
        contents: [{
          id: 'record-1',
          contentId: 'content-1',
          title: 'Example activity',
          mainLibrary: 'H5P.MultiChoice',
          source: 'editor',
          status: 'ready',
          lastEditedAt: '2026-08-05T00:00:00.000Z',
          createdAt: '2026-08-05T00:00:00.000Z',
          updatedAt: '2026-08-05T00:00:00.000Z'
        }]
      }
    });
    mocks.getEditorModel.mockResolvedValue({ data: { model: {
      library: 'H5P.MultiChoice 1.16',
      metadata: {
        title: 'Example activity',
        authors: [],
        preloadedDependencies: [{ machineName: 'H5P.MultiChoice', majorVersion: 1, minorVersion: 16 }]
      },
      params: { question: 'Example activity', media: { type: null } }
    } } });
    mocks.updateContent.mockResolvedValue({ data: {
      contentId: 'content-1',
      metadata: { title: 'Updated activity' },
      content: { contentId: 'content-1' }
    } });
    mocks.save.mockImplementation(async () => {
      const editor = mocks.editor.current;
      if (!editor) return undefined;
      const result = await editor.props.saveContentCallback(editor.contentId, editor.request);
      editor.props.onSaved?.(result.contentId, result.metadata);
      return result;
    });
  });

  it('keeps the loaded editor active when the selected content is clicked again', async () => {
    render(
      <MemoryRouter initialEntries={['/h5p-studio?contentId=content-1']}>
        <H5PStudio />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.getEditorModel).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      expect(screen.queryByText('Loading the official H5P editor…')).not.toBeInTheDocument();
    });

    fireEvent.click(await screen.findByRole('button', { name: /Example activity/ }));

    expect(mocks.getEditorModel).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Loading the official H5P editor…')).not.toBeInTheDocument();
    expect(screen.getByTestId('h5p-editor')).toBeInTheDocument();
  });

  it('opens an unchanged saved activity without another persistence write', async () => {
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=content-1']}><H5PStudio /></MemoryRouter>);
    const preview = await screen.findByRole('button', { name: 'Preview' });
    await waitFor(() => expect(preview).toBeEnabled());
    fireEvent.click(preview);
    await screen.findByTitle('Preview Example activity');
    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(mocks.updateContent).not.toHaveBeenCalled();
    expect(mocks.showNotification).not.toHaveBeenCalledWith(
      'success', expect.any(String), expect.any(String)
    );
    expect(screen.queryByRole('navigation', { name: 'H5P activity workflow' })).not.toBeInTheDocument();
    expect(screen.queryByText('Create a draft')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to editor' }));
    await screen.findByTestId('h5p-editor');
    expect(screen.queryByTitle('Preview Example activity')).not.toBeInTheDocument();
  });

  it('does not preview a stale saved copy when current editor validation fails', async () => {
    mocks.save.mockResolvedValue(undefined);
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=content-1']}><H5PStudio /></MemoryRouter>);
    const preview = await screen.findByRole('button', { name: 'Preview' });
    await waitFor(() => expect(preview).toBeEnabled());
    fireEvent.click(preview);
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    expect(screen.queryByTitle('Preview Example activity')).not.toBeInTheDocument();
    expect(screen.getByTestId('h5p-editor')).toBeInTheDocument();
  });

  it('saves changed editor content before opening its preview', async () => {
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=content-1']}><H5PStudio /></MemoryRouter>);
    const title = await screen.findByLabelText('H5P title');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Preview' })).toBeEnabled());
    fireEvent.change(title, { target: { value: 'Updated activity' } });
    const preview = screen.getByRole('button', { name: 'Save changes & preview' });
    fireEvent.click(preview);
    await screen.findByTitle('Preview Example activity');
    expect(mocks.updateContent).toHaveBeenCalledOnce();
    expect(mocks.showNotification).toHaveBeenCalledWith(
      'success', 'Changes saved', 'Your updated H5P content is ready to preview or download.'
    );
  });

  it('downloads the newly saved immutable version instead of the editor’s old content ID', async () => {
    mocks.save.mockResolvedValue({ contentId: 'new-version-content' });
    mocks.downloadContent.mockRejectedValue(new Error('Download fixture stops after verifying the requested ID'));
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=content-1&authoringSession=task1']}><H5PStudio /></MemoryRouter>);
    const download = await screen.findByRole('button', { name: 'Download' });
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);
    await waitFor(() => expect(mocks.downloadContent).toHaveBeenCalledWith('new-version-content'));
  });

  it('warns about changed source content and links to the actual source, not URL context', async () => {
    mocks.getSourceStatus.mockResolvedValue({ data: { source: { state: 'changed', quizId: 'source-quiz', folderId: 'source-course', title: 'Original Quiz' } } });
    render(<MemoryRouter initialEntries={['/h5p-studio?contentId=content-1&quizId=unrelated']}><H5PStudio /></MemoryRouter>);
    expect(await screen.findByText(/The source Quiz has changed/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View source Quiz: Original Quiz' })).toHaveAttribute('href', '/course/source-course/quiz/source-quiz?tab=review');
    expect(screen.getByText(/They do not update Quiz questions/)).toBeInTheDocument();
  });

it('opens the conversational AI workspace from a linked Quiz', async () => {
  render(<MemoryRouter initialEntries={['/h5p-studio?contentId=content-1&quizId=quiz1']}><H5PStudio /></MemoryRouter>);
  await screen.findByTestId('h5p-editor');
  fireEvent.click(screen.getByRole('button', { name: 'Create with AI' }));
  expect(screen.getByRole('region', { name: 'Studio AI workspace' })).toHaveTextContent('Source: quiz1');
  expect(screen.queryByRole('tab', { name: /Use course materials/ })).not.toBeInTheDocument();
});

it('restores an assistant session from the URL and opens saved output preview only on request', async () => {
  render(<MemoryRouter initialEntries={['/h5p-studio?create=assistant&assistantSession=saved-assistant']}><H5PStudio /></MemoryRouter>);
  expect(screen.getByText('Session: saved-assistant')).toBeInTheDocument();
  expect(screen.queryByTestId('h5p-editor')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Preview assistant output' }));
  expect(await screen.findByTitle('Preview Example activity')).toBeInTheDocument();
});


it('routes an old assistant entry without a saved session into the unified builder', async () => {
  render(<MemoryRouter initialEntries={['/h5p-studio?create=assistant']}><H5PStudio /></MemoryRouter>);
  expect(await screen.findByRole('region', { name: 'Create with AI workspace' })).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Assistant workspace' })).not.toBeInTheDocument();
});

it('carries a unified course brief into the linked course assistant', async () => {
  render(<MemoryRouter initialEntries={['/h5p-studio?create=ai']}><H5PStudio /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Build linked course questions' }));
  const assistant = screen.getByRole('region', { name: 'Assistant workspace' });
  expect(assistant).toBeVisible();
  expect(assistant).toHaveTextContent('Source: quiz-1');
  expect(assistant).toHaveTextContent('Materials: material-1');
  expect(screen.getByLabelText('Course task')).toHaveValue('Teach net force.');
});

it('opens the existing native AI workspace from Quick without creating a session or silently transferring its brief', async () => {
  render(<MemoryRouter initialEntries={['/h5p-studio?create=ai&courseId=course-1&quizId=quiz-1']}><H5PStudio /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText('Teaching instructions'), { target: { value: 'An unsubmitted Quick Audio brief.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Open AI chat' }));
  expect(await screen.findByRole('region', { name: 'Studio AI workspace' })).toBeVisible();
  expect(screen.getByRole('region', { name: 'Studio AI workspace' })).toHaveTextContent('Source: quiz-1');
  expect(mocks.createAuthoring).not.toHaveBeenCalled();
  expect(screen.queryByRole('region', { name: 'Assistant workspace' })).not.toBeInTheDocument();
});

it('preserves legacy quick-activity URLs and offers secondary blank and import actions', async () => {
  render(<MemoryRouter initialEntries={['/h5p-studio?create=ai']}><H5PStudio /></MemoryRouter>);
  expect(await screen.findByLabelText('Teaching instructions')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'More Studio actions' }));
  expect(screen.getByRole('button', { name: 'New blank activity' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Import .h5p' })).toBeEnabled();
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
});

it('opens the blank editor through the shared actions and keeps the advanced brief when returning', async () => {
  render(<MemoryRouter initialEntries={['/h5p-studio?create=ai']}><H5PStudio /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText('Teaching instructions'), { target: { value: 'Teach momentum with everyday examples.' } });
  fireEvent.click(screen.getByRole('button', { name: 'More Studio actions' }));
  fireEvent.click(screen.getByRole('button', { name: 'New blank activity' }));
  expect(await screen.findByTestId('h5p-editor')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'H5P Studio Official editor' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'More Studio actions' }));
  fireEvent.click(screen.getByRole('button', { name: 'Advanced types' }));
  expect(await screen.findByLabelText('Teaching instructions')).toHaveValue('Teach momentum with everyday examples.');
});

it('opens the H5P file picker without clearing the advanced brief', async () => {
  const { container } = render(<MemoryRouter initialEntries={['/h5p-studio?create=ai']}><H5PStudio /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText('Teaching instructions'), { target: { value: 'Keep this teaching brief.' } });
  const picker = container.querySelector<HTMLInputElement>('input[type="file"][accept=".h5p,application/zip"]')!;
  const click = vi.spyOn(picker, 'click').mockImplementation(() => {});
  fireEvent.click(screen.getByRole('button', { name: 'More Studio actions' }));
  fireEvent.click(screen.getByRole('button', { name: 'Import .h5p' }));
  expect(click).toHaveBeenCalledOnce();
  expect(screen.getByLabelText('Teaching instructions')).toHaveValue('Keep this teaching brief.');
  expect(screen.queryByRole('group', { name: 'Other Studio actions' })).not.toBeInTheDocument();
});

it('returns to the saved AI workspace from the compact editor header', async () => {
  render(<MemoryRouter initialEntries={['/h5p-studio?contentId=content-1&authoringSession=saved-task']}><H5PStudio /></MemoryRouter>);
  await screen.findByTestId('h5p-editor');
  fireEvent.click(screen.getByRole('button', { name: 'Return to AI workspace' }));
  expect(screen.getByRole('region', { name: 'Studio AI workspace' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Return to AI workspace' })).not.toBeInTheDocument();
  expect(screen.queryByTestId('h5p-editor')).not.toBeInTheDocument();
});
});
