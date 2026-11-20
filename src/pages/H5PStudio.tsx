import { ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CreateH5PEditorUI as H5PEditorUI } from '../components/h5p/CreateH5PEditorUI';
import { waitForH5PEditorAssets } from '../utils/h5pEditorReady';
import { downloadBlob } from '../utils/downloadBlob';
import { ownedMediaTypeForLibrary } from '../constants/ownedMediaActivityTypes';
import type { IContentMetadata, IEditorModel } from '@lumieducation/h5p-server';
import {
  Download,
  Eye,
  Boxes,
  ChevronDown,
  Loader2,
  Save,
  Trash2,
  Wand2
} from 'lucide-react';
import {
  ApiError,
  H5PStudioContent,
  H5PStudioSaveRequest,
  StudioSourceStatus,
  h5pEditorApi,
  studioAuthoringApi
} from '../services/api';
import { usePubSub } from '../hooks/usePubSub';
import { useAppSelector } from '../hooks/redux';
import { useSystemDialog } from '../components/system-dialog/SystemDialogProvider';
import StudioAIComposer from '../components/h5p/StudioAIComposer';
import StudioAssistant from '../components/h5p/StudioAssistant';
import StudioPreview from '../components/h5p/StudioPreview';
import AuthoringWorkspace from '../components/h5p/authoring/AuthoringWorkspace';
import AuthoringStudioActions from '../components/h5p/authoring/AuthoringStudioActions';
import '../styles/pages/H5PStudio.css';

function formatStudioTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown edit time';
  return `Edited ${date.toLocaleString()}`;
}

function normalizeFingerprintValue(value: unknown): unknown {
  if (value === undefined || value === null || value === '' || typeof value === 'function') return undefined;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const normalized = value.map(normalizeFingerprintValue).filter(item => item !== undefined);
    return normalized.length ? normalized : undefined;
  }

  const normalized = Object.keys(value as Record<string, unknown>)
    .sort()
    .reduce<Record<string, unknown>>((normalized, key) => {
      const nextValue = normalizeFingerprintValue((value as Record<string, unknown>)[key]);
      if (nextValue !== undefined) normalized[key] = nextValue;
      return normalized;
    }, {});
  return Object.keys(normalized).length ? normalized : undefined;
}

function fingerprintEditorContent(request: H5PStudioSaveRequest) {
  const metadata = request.params.metadata || {};
  const editableMetadataKeys = [
    'a11yTitle', 'authorComments', 'authors', 'changes', 'contentType',
    'defaultLanguage', 'license', 'licenseExtras', 'licenseVersion',
    'metaDescription', 'metaKeywords', 'source', 'title', 'yearFrom', 'yearTo'
  ];
  const editableMetadata = editableMetadataKeys.reduce<Record<string, unknown>>((result, key) => {
    const value = metadata[key];
    if (value === undefined || value === null || value === '') return result;
    if (Array.isArray(value) && value.length === 0) return result;
    result[key] = value;
    return result;
  }, {});

  return JSON.stringify(normalizeFingerprintValue({
    library: request.library,
    params: {
      metadata: editableMetadata,
      params: request.params.params
    }
  }));
}

const H5PStudio = () => {
  const ownerId = useAppSelector(state => state.app.user?.id || '');
  const [searchParams, setSearchParams] = useSearchParams();
  const editorRef = useRef<H5PEditorUI | null>(null);
  const editorLoadVersion = useRef(0);
  const savedEditorFingerprint = useRef<string | null>(null);
  const savedEditorMetadata = useRef<IContentMetadata | null>(null);
  const lastSaveWasUnchanged = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [contents, setContents] = useState<H5PStudioContent[]>([]);
  const [selectedContentId, setSelectedContentId] = useState(searchParams.get('contentId') || 'new');
  const [loadingList, setLoadingList] = useState(true);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [editorModelLoaded, setEditorModelLoaded] = useState(false);
  const [loadedEditorLibrary, setLoadedEditorLibrary] = useState<{ contentId: string; library: string } | null>(null);
  const [editorReady, setEditorReady] = useState(false);
  const [editorDirty, setEditorDirty] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [editorAttempt, setEditorAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [showPreview, setShowPreview] = useState(searchParams.get('view') === 'preview');
  const [showAuthoring, setShowAuthoring] = useState(searchParams.get('create') === 'workspace');
  const [authoringSessionId, setAuthoringSessionId] = useState(searchParams.get('authoringSession') || '');
  const [showAI, setShowAI] = useState(searchParams.get('create') === 'ai' || (searchParams.get('create') === 'assistant' && !searchParams.get('assistantSession')));
  const [showAssistant, setShowAssistant] = useState(searchParams.get('create') === 'assistant' && !!searchParams.get('assistantSession'));
  const [assistantVisited, setAssistantVisited] = useState(searchParams.get('create') === 'assistant' && !!searchParams.get('assistantSession'));
  const [quickVisited, setQuickVisited] = useState(searchParams.get('create') === 'ai' || searchParams.get('create') === 'assistant');
  const [assistantDirty, setAssistantDirty] = useState(false);
  const [assistantSessionId, setAssistantSessionId] = useState(searchParams.get('assistantSession') || '');
  const [assistantSeed, setAssistantSeed] = useState<{ id: string; courseId: string; quizId: string; materialIds: string[]; instructions: string } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [adoptingTemplate, setAdoptingTemplate] = useState(false);
  const adoptionRequest = useRef<{ key: string; requestId: string } | null>(null);
  const selectedContentRef = useRef(selectedContentId);
  selectedContentRef.current = selectedContentId;
  const [sourceStatus, setSourceStatus] = useState<StudioSourceStatus | null>(null);
  const sourceQuizId = searchParams.get('quizId') || undefined;
  const sourceCourseId = searchParams.get('courseId') || undefined;
  const { showNotification } = usePubSub('H5PStudio');
  const { showConfirm } = useSystemDialog();

  const openAIMode = () => {
    setShowAuthoring(true); setShowAI(false); setShowAssistant(false);
    setSearchParams({ create: 'workspace', ...(authoringSessionId ? { authoringSession: authoringSessionId } : {}), ...(sourceQuizId ? { quizId: sourceQuizId } : {}), ...(sourceCourseId ? { courseId: sourceCourseId } : {}) });
  };

  const openAdvancedAIMode = () => {
    setShowAuthoring(false);
    setShowAssistant(false); setShowAI(true); setQuickVisited(true);
    setSearchParams({ create: 'ai', ...(assistantSessionId ? { assistantSession: assistantSessionId } : {}), ...(sourceQuizId ? { quizId: sourceQuizId } : {}), ...(sourceCourseId ? { courseId: sourceCourseId } : {}) });
  };

  const selectedContent = contents.find(content => content.contentId === selectedContentId);
  const selectedLibrary = selectedContent?.mainLibrary || '';
  // Older Dictation records share the unversioned machine name. Resolve the
  // actual saved minor before offering the separate owned-audio workflow.
  const selectedMediaType = ownedMediaTypeForLibrary(selectedLibrary === 'H5P.Dictation'
    ? loadedEditorLibrary?.contentId === selectedContentId ? loadedEditorLibrary.library : ''
    : selectedLibrary);
  const canReviseOwnedMedia = selectedContentId !== 'new' && !!selectedContent && !!selectedMediaType;
  const reviseOwnedMediaWithAI = async (quickTemplate?: H5PStudioContent) => {
    const savedQuickTemplate = quickTemplate && contents.find(item => item.contentId === quickTemplate.contentId);
    const targetContent = quickTemplate ? savedQuickTemplate : selectedContent;
    const mediaType = quickTemplate ? ownedMediaTypeForLibrary(savedQuickTemplate?.mainLibrary || '') : selectedMediaType;
    const ownedQuickAR = !!savedQuickTemplate && mediaType === 'ar-scavenger';
    const originSelection = selectedContentRef.current;
    if (quickTemplate && !ownedQuickAR || (!canReviseOwnedMedia && !ownedQuickAR) || !targetContent || !mediaType || adoptingTemplate || !quickTemplate && editorDirty || saving) return;
    const contentId = targetContent.contentId;
    const courseId = sourceCourseId || targetContent.folderId || undefined;
    const quizId = sourceQuizId || targetContent.quizId || undefined;
    const key = `${ownerId}:${contentId}:${courseId || ''}:${quizId || ''}`;
    if (adoptionRequest.current?.key !== key) adoptionRequest.current = { key, requestId: crypto.randomUUID() };
    setAdoptingTemplate(true);
    try {
      const response = await studioAuthoringApi.create({ templateContentId: contentId, requestId: adoptionRequest.current.requestId,
        ...(courseId && { courseId }), ...(quizId && { quizId }), materialIds: [], objectiveIds: [], contextCourse: false,
        instructions: mediaType === 'ar-scavenger'
          ? 'Help me revise every existing enabled introduction/outro and direct marker AdvancedText reading in this saved AR Scavenger using selected course materials while retaining each original topic. Preserve marker images and patterns, all model and resource bytes, geometry, native questions, teacher answers, feedback, settings, title and complete metadata and licenses. Do not inspect images or models. Do not recognize markers. Do not change teacher targets, answers, media or settings.'
          : mediaType === 'collage' || mediaType === 'image-slider'
          ? `Help me revise only the existing alternative text on non-decorative images and existing nonempty hover text in this saved ${mediaType === 'collage' ? 'Collage' : 'Image Slider'} using the selected course materials while retaining each original teacher meaning. Preserve images, layout, crop, image order, decorative flags, the native activity title and complete root and child metadata and licenses. Do not inspect images. Do not create new description fields. Do not add hover text where it is empty. Do not add alternative text to decorative images. Do not change images, layout, crop or order.`
          : mediaType === 'interactive-video'
          ? 'Help me revise all existing Text reading bodies in this saved Interactive Video using the selected course materials while retaining the original teacher topics and targets. Preserve the video, captions, timing, interaction types, questions, answers, feedback, navigation, submission settings and complete metadata and licenses. Do not inspect images. Do not listen to audio. Do not watch or transcribe video. Do not change the teacher targets. Do not create new timed interactions.'
          : mediaType === 'virtual-tour'
          ? "Help me revise all existing scene descriptions and AdvancedText reading bodies in this saved Virtual Tour (360) using the selected course material while retaining the original teacher scene topics and targets. Preserve scenes, scene titles, interaction labels, navigation targets, scene IDs, order, positions, camera settings, all seven action kinds, child questions, answers and feedback, image/audio/video/track files, settings and complete metadata and licenses. Do not inspect images. Do not listen to audio. Do not watch or transcribe video. Do not change the teacher targets. Do not change routes, child questions, answers, media or settings."
          : mediaType === 'find-multiple-hotspots'
          ? 'Help me revise only the existing task instructions in this saved Find Multiple Hotspots while retaining the same teacher-defined multiple-region target. Preserve the background image, region shapes, coordinates, correct flags, order, completion threshold, hotspot name and all feedback, image copyright, native title and full metadata and licenses. Do not inspect the image. Do not identify a visual answer. Do not change the target.'
          : mediaType === 'image-sequencing'
          ? 'Help me revise only the existing task instructions in this saved Image Sequencing while retaining the original teacher visual ordering target. Preserve the images, correct source order, captions, alternate task, optional audio, localization, all behaviour flags and full metadata and licenses. Do not inspect images or listen to audio. Do not change the answer, image order, captions, audio or settings.'
          : mediaType === 'audio-dictation'
          ? 'Help me revise only the existing listening task instructions in this saved Dictation while preserving recordings, slower variants, transcription answers and alternatives, sentence descriptions and order, feedback, scoring, retry settings and full metadata and licenses. Do not listen to or transcribe audio. Do not change the transcription target or teacher answers. Do not change audio, hints, feedback or settings.'
          : mediaType === 'multimedia-choice'
          ? 'Help me revise only the existing question wording in this saved Multimedia Choice while retaining the same teacher-defined visual target and preserving image choices, correct flags, option order, alternative text, child metadata, feedback, scoring and retry settings and full licenses. Do not inspect images. Do not identify a visual answer. Do not change the target.'
          : mediaType === 'find-the-hotspot'
          ? 'Help me revise only the existing task instructions in this saved Find the Hotspot while retaining the same teacher-defined target and preserving its background image, hotspot figures, coordinates, correct flags, order, feedback, popup settings, localization and full licenses. Do not inspect the image, identify a visual answer or change the target.'
          : mediaType === 'image-pair'
          ? 'Help me revise only the existing pairing task instructions in this saved Image Pair while preserving its images, matching associations, order, alternative text, copyright, retry setting and licenses. Do not inspect images or invent pair answers.'
          : mediaType === 'image-juxtaposition'
          ? 'Help me revise only the existing comparison reading description in this saved Image Juxtaposition while preserving both images, their before/after assignment, labels, alternative text, slider settings and licenses.'
          : mediaType === 'image-hotspots'
          ? 'Help me revise the existing popup headers and reading text in this saved Image Hotspots while preserving its background and popup images, coordinates, icons, order, alternative text and settings.'
          : mediaType === 'agamotto'
          ? 'Help me revise the heading, item labels and reading descriptions in this saved Agamotto while preserving its images, order, alternative text and slider settings.'
          : 'Help me revise the card descriptions in this saved Memory Game while preserving its media and matching.',
        mode: 'explore', autoApprove: false });
      const id = response.data?.session.id;
      if (!id) throw new Error('The saved revision workspace was not returned. Try again.');
      if (selectedContentRef.current !== originSelection) return;
      adoptionRequest.current = null; setAuthoringSessionId(id); setShowAuthoring(true); setShowAI(false); setShowAssistant(false);
      setSearchParams({ create: 'workspace', authoringSession: id, ...(courseId ? { courseId } : {}), ...(quizId ? { quizId } : {}) });
      showNotification('success', 'Saved media ready to revise', mediaType === 'ar-scavenger'
        ? 'Attach processed materials in the chat, then request changes to the existing enabled reading. Markers, models, media, questions, answers and settings stay protected. Check camera access and source-native evaluation in Preview.'
        : mediaType === 'collage' || mediaType === 'image-slider'
        ? 'Attach processed course materials in the chat, then request changes to the existing alternative text and nonempty hover text. Each teacher meaning, your images, layout, crop, order and full native metadata are preserved. Check the revised descriptions in Preview.'
        : mediaType === 'interactive-video'
        ? 'Attach processed course materials in the chat, then request changes to the existing reading text. Your video, timing, questions, answers and settings are preserved. Check native scoring and submission in Preview.'
        : mediaType === 'virtual-tour'
        ? 'Attach processed course materials in the chat, then request changes to the existing scene descriptions and AdvancedText reading bodies. Your scenes, navigation, child practice, media and full native metadata are preserved; the tour root remains ungraded.'
        : mediaType === 'find-multiple-hotspots'
        ? 'Attach processed course materials in the chat, then request wording changes to the existing multiple-hotspot task. Your teacher image, target regions, completion threshold, hotspot name, feedback and complete native metadata are preserved.'
        : mediaType === 'image-sequencing'
        ? 'Attach processed course materials in the chat, then request wording changes to the existing image-ordering task. Your original images, correct order, captions, optional recordings and settings are preserved.'
        : mediaType === 'audio-dictation'
        ? 'Attach processed course materials in the chat, then request changes to the listening task instructions. Your original recordings, teacher transcription answers and scoring settings are preserved.'
        : mediaType === 'multimedia-choice'
        ? 'Attach processed course materials in the chat, then request wording changes to the existing question body. Your original image choices, teacher-defined target and answer settings are preserved.'
        : mediaType === 'find-the-hotspot'
        ? 'Attach processed course materials in the chat, then request wording changes to the existing hotspot task instructions. Your original activity, visual target and regions are preserved.'
        : mediaType === 'image-pair'
        ? 'Attach processed course materials in the chat, then request changes to the pairing task instructions. Your original activity and image matches are preserved.'
        : mediaType === 'image-juxtaposition'
        ? 'Attach processed course materials in the chat, then request changes to the comparison reading description. Your original activity is preserved.'
        : mediaType === 'image-hotspots'
        ? 'Attach processed course materials in the chat, then request changes to the popup headers and reading text. Your original activity is preserved.'
        : mediaType === 'agamotto'
        ? 'Attach processed course materials in the chat, then request changes to the heading, item labels and reading descriptions. Your original activity is preserved.'
        : 'Attach processed course materials in the chat, then request changes to the card descriptions. Your original activity is preserved.');
    } catch (error) {
      if (selectedContentRef.current === originSelection) showNotification('error', 'AI revision could not open', error instanceof Error ? error.message : 'Save a complete owned media activity and try again.');
    } finally { setAdoptingTemplate(false); }
  };

  useEffect(() => {
    editorLoadVersion.current++;
    setEditorReady(false);
    savedEditorFingerprint.current = null;
    savedEditorMetadata.current = null;
    lastSaveWasUnchanged.current = false;
    setEditorDirty(selectedContentId === 'new');
    return () => { editorLoadVersion.current++; };
  }, [selectedContentId, editorAttempt, showAI, showAssistant, showAuthoring]);

  const handleEditorLoaded = async () => {
    const version = editorLoadVersion.current;
    const active = () => version === editorLoadVersion.current;
    const ready = await waitForH5PEditorAssets(document.querySelector<HTMLElement>('h5p-editor'), active);
    if (!active()) return;
    if (ready) setEditorReady(true);
    else setEditorError('Some editor fields could not finish loading. Check your connection and try again.');
  };

  useEffect(() => {
    let active = true;
    setSourceStatus(null);
    if (selectedContentId !== 'new' && !showAI && !showAssistant && !showAuthoring) {
      h5pEditorApi.getSourceStatus(selectedContentId).then(response => {
        if (active) setSourceStatus(response.data?.source || null);
      }).catch(() => { /* The editor remains available when source metadata cannot load. */ });
    }
    return () => { active = false; };
  }, [selectedContentId, showAI, showAssistant, showAuthoring]);

  const loadContents = useCallback(async () => {
    try {
      const response = await h5pEditorApi.listContents();
      setContents(response.data?.contents || []);
    } catch (error) {
      showNotification('error', 'H5P Studio unavailable', error instanceof Error ? error.message : 'Could not load H5P content.');
    } finally {
      setLoadingList(false);
    }
  }, [showNotification]);

  useEffect(() => {
    loadContents();
  }, [loadContents]);

  const selectContent = (contentId: string, forceReload = false) => {
    setShowAuthoring(false);
    setShowAI(false);
    setShowAssistant(false);
    // Clicking the already-selected item must not reset the loading flags. The
    // H5P editor only reloads when its React key changes; resetting the flags
    // without remounting leaves the loading overlay visible indefinitely.
    if (contentId === selectedContentId && !forceReload) {
      setShowPreview(false);
      return;
    }

    setSelectedContentId(contentId);
    setEditorModelLoaded(false);
    setEditorReady(false);
    setEditorError(null);
    setShowPreview(false);
    if (forceReload) {
      setEditorAttempt(attempt => attempt + 1);
    }
    if (contentId === 'new') {
      setSearchParams(sourceQuizId ? { quizId: sourceQuizId, ...(sourceCourseId ? { courseId: sourceCourseId } : {}) } : {});
    } else {
      setSearchParams({ contentId, ...(assistantSessionId ? { assistantSession: assistantSessionId } : {}), ...(sourceQuizId ? { quizId: sourceQuizId } : {}), ...(sourceCourseId ? { courseId: sourceCourseId } : {}) });
    }
  };

  const loadEditorModel = useCallback(async (contentId: string) => {
    try {
      const response = await h5pEditorApi.getEditorModel(contentId || 'new');
      if (!response.data?.model) {
        throw new Error('CREATE did not receive a valid H5P editor model.');
      }
      const model = response.data.model as unknown as IEditorModel & {
        library?: string;
        metadata?: IContentMetadata;
        params?: unknown;
      };
      setLoadedEditorLibrary({ contentId: contentId || 'new', library: model.library || '' });
      if (contentId !== 'new' && model.library && model.metadata && model.params !== undefined) {
        savedEditorFingerprint.current = fingerprintEditorContent({
          library: model.library,
          params: { metadata: model.metadata as unknown as Record<string, unknown>, params: model.params }
        });
        savedEditorMetadata.current = model.metadata;
        setEditorDirty(false);
      }
      setEditorError(null);
      setEditorModelLoaded(true);
      return model;
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : 'The H5P editor model could not be loaded.';
      setEditorError(message);
      setEditorModelLoaded(true);
      throw error;
    }
  }, []);

  const retryEditor = () => {
    setEditorModelLoaded(false);
    setEditorReady(false);
    setEditorError(null);
    setEditorAttempt(attempt => attempt + 1);
  };

  const saveEditorContent = useCallback(async (
    contentId: string | undefined,
    requestBody: { library: string; params: unknown }
  ) => {
    const request = requestBody as H5PStudioSaveRequest;
    const fingerprint = fingerprintEditorContent(request);
    if (contentId && fingerprint === savedEditorFingerprint.current) {
      lastSaveWasUnchanged.current = true;
      setEditorDirty(false);
      return {
        contentId,
        metadata: savedEditorMetadata.current || request.params.metadata as IContentMetadata
      };
    }

    lastSaveWasUnchanged.current = false;
    const response = contentId
      ? await h5pEditorApi.updateContent(contentId, request)
      : await h5pEditorApi.createContent(request);

    if (!response.data) {
      throw new Error('CREATE did not receive the saved H5P content.');
    }

    savedEditorFingerprint.current = fingerprint;
    savedEditorMetadata.current = response.data.metadata as IContentMetadata;
    setEditorDirty(false);
    return {
      contentId: response.data.contentId,
      metadata: response.data.metadata as IContentMetadata
    };
  }, []);

  const handleSave = async () => {
    if (!editorReady || saving) return;
    setSaving(true);
    try {
      await editorRef.current?.save();
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = async () => {
    if (showPreview) { setShowPreview(false); return; }
    if (!editorReady || saving) return;
    setSaving(true);
    try {
      const result = await editorRef.current?.save();
      if (result?.contentId) setShowPreview(true);
    } finally { setSaving(false); }
  };

  const handleSaved = async (contentId: string) => {
    const unchanged = lastSaveWasUnchanged.current;
    lastSaveWasUnchanged.current = false;
    setSelectedContentId(contentId);
    setSearchParams({ contentId, ...(authoringSessionId ? { authoringSession: authoringSessionId } : {}), ...(assistantSessionId ? { assistantSession: assistantSessionId } : {}), ...(sourceQuizId ? { quizId: sourceQuizId } : {}), ...(sourceCourseId ? { courseId: sourceCourseId } : {}) });
    if (unchanged) return;
    await loadContents();
    showNotification('success', 'Changes saved', 'Your updated H5P content is ready to preview or download.');
  };

  const handleSaveError = (message: string) => {
    setSaving(false);
    showNotification('error', 'H5P could not be saved', message || 'Check the highlighted required fields.');
  };

  const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.h5p')) {
      showNotification('warning', 'Choose an H5P package', 'The selected file must end in .h5p.');
      return;
    }

    setImporting(true);
    try {
      const response = await h5pEditorApi.importContent(file);
      if (!response.data?.content) throw new Error('The imported H5P content was not returned.');
      await loadContents();
      selectContent(response.data.content.contentId);
      showNotification('success', 'H5P imported', `${response.data.content.title} is ready to edit.`);
    } catch (error) {
      const message = error instanceof ApiError
        ? error.message
        : 'This package could not be imported. It may require libraries that are not installed in CREATE.';
      showNotification('error', 'H5P import failed', message);
    } finally {
      setImporting(false);
    }
  };

  const handleDownload = async () => {
    if (!selectedContent || selectedContentId === 'new') return;
    try {
      let downloadId = selectedContentId;
      if (!showPreview) {
        if (!editorReady || saving) return;
        setSaving(true);
        const result = await editorRef.current?.save();
        setSaving(false);
        if (!result?.contentId) return;
        downloadId = result.contentId;
      }
      const blob = await h5pEditorApi.downloadContent(downloadId);
      downloadBlob(blob, `${selectedContent.title.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'h5p-content'}.h5p`);
    } catch (error) {
      setSaving(false);
      showNotification('error', 'Download failed', error instanceof Error ? error.message : 'Could not download this H5P package.');
    }
  };

  const handleDelete = async () => {
    if (!selectedContent || selectedContentId === 'new') return;
    const confirmed = await showConfirm({
      title: 'Delete H5P content?',
      description: `“${selectedContent.title}” and its uploaded media will be permanently deleted.`,
      confirmLabel: 'Delete H5P content',
      tone: 'danger'
    });
    if (!confirmed) return;

    try {
      await h5pEditorApi.deleteContent(selectedContentId);
      await loadContents();
      selectContent('new');
      showNotification('success', 'H5P deleted', 'The H5P content was removed.');
    } catch (error) {
      showNotification('error', 'Delete failed', error instanceof Error ? error.message : 'Could not delete this H5P content.');
    }
  };

  return (
    <div className={`h5p-studio-page ${showAuthoring ? 'is-conversational' : ''}`}>
      <input ref={fileInputRef} type="file" accept=".h5p,application/zip" hidden onChange={handleImport} />
      {!showAuthoring && <header className="h5p-studio-header">
        <div className="h5p-studio-header-title"><span className="h5p-studio-mode-icon"><Boxes size={18} /></span><div>
          <h1>H5P Studio <span>{showAI || showAssistant ? 'Advanced types' : 'Official editor'}</span></h1>
          <p>{showAI || showAssistant ? 'Choose a format and build your activity' : 'Create and edit native H5P activities'}</p>
        </div></div>
        <div className="h5p-studio-header-actions">
          <button className="btn btn-primary" onClick={openAIMode} disabled={aiBusy}><Wand2 size={16} /> {authoringSessionId ? 'Return to AI workspace' : 'Create with AI'}</button>
          <AuthoringStudioActions disabled={aiBusy} importing={importing} onImport={() => fileInputRef.current?.click()}
            onNewBlank={() => selectContent('new', true)} onAdvanced={openAdvancedAIMode} />
        </div>
      </header>}

      {showAuthoring && <AuthoringWorkspace key={ownerId} ownerId={ownerId} sessionId={authoringSessionId || undefined}
        initialCourseId={sourceCourseId} initialQuizId={sourceQuizId} onAdvanced={openAdvancedAIMode}
        onImport={() => fileInputRef.current?.click()} onNewBlank={() => selectContent('new', true)} importing={importing}
        onReturnCoursePlan={assistantDirty ? () => { setShowAuthoring(false); setShowAssistant(true); setShowAI(false); } : undefined}
        onSessionChange={id => { setAuthoringSessionId(id || ''); setSearchParams({ create: 'workspace', ...(id ? { authoringSession: id } : {}), ...(sourceCourseId ? { courseId: sourceCourseId } : {}), ...(sourceQuizId ? { quizId: sourceQuizId } : {}) }); }}
        onOpenActivity={(contentId, preview) => { selectContent(contentId); setShowPreview(preview);
          setSearchParams({ contentId, ...(preview ? { view: 'preview' } : {}), ...(authoringSessionId ? { authoringSession: authoringSessionId } : {}) }); void loadContents(); }} />}
      <div className={`h5p-studio-surface ${!showAI && !showAssistant ? 'is-editor' : 'is-builder'}`} hidden={showAuthoring}>

      {showAI && sourceQuizId && sourceCourseId && <Link className="studio-back-link" to={`/course/${encodeURIComponent(sourceCourseId)}/quiz/${encodeURIComponent(sourceQuizId)}?tab=generation`}>Back to source Quiz</Link>}
      {!showAuthoring && !showAI && !showAssistant && selectedContent && <details className="studio-ai-guidance studio-draft-notice" open={['changed', 'unknown', 'unavailable'].includes(sourceStatus?.state || '')}>
        <summary><strong>Independent Studio draft</strong><span>Edits stay in this H5P activity</span></summary>
        <p>Edits here affect only this H5P activity. They do not update Quiz questions, learning objectives or other drafts.</p>
        {sourceStatus?.state === 'changed' && <p>The source Quiz has changed since this draft was created. Your Studio edits are preserved; create a new draft if you want the latest Quiz content.</p>}
        {sourceStatus?.state === 'unknown' && <p>This older draft has no recorded source revision. Check its content against the source Quiz before sharing.</p>}
        {sourceStatus?.state === 'unavailable' && <p>The source Quiz is no longer available. This independent activity can still be edited and downloaded.</p>}
        {sourceStatus?.quizId && sourceStatus.folderId && <Link to={`/course/${encodeURIComponent(sourceStatus.folderId)}/quiz/${encodeURIComponent(sourceStatus.quizId)}?tab=review`}>View source Quiz: {sourceStatus.title}</Link>}
      </details>}

      {assistantDirty && !showAssistant && !showAuthoring && <div className="studio-ai-guidance" role="status"><p>Your unsaved course plan is kept while you work here.</p><button className="btn btn-outline" onClick={() => { setShowAssistant(true); setShowAI(false); }}>Return to course plan</button></div>}
      {(assistantVisited || quickVisited) && <section className="studio-ai-hub" hidden={!showAI && !showAssistant} aria-labelledby="studio-ai-hub-heading">
        <h2 id="studio-ai-hub-heading" className="sr-only">Create with AI</h2>
        {assistantSessionId && <div className="studio-legacy-task-switch"><button className="btn btn-ghost" onClick={() => { setShowAssistant(false); setShowAI(true); }} disabled={aiBusy}>New AI activity</button><button className="btn btn-ghost" onClick={() => { setShowAssistant(true); setShowAI(false); }} disabled={aiBusy}>Resume saved course task</button></div>}
        <div hidden={!showAssistant}>
          {assistantVisited && <StudioAssistant key={`${ownerId}:${assistantSeed?.id || ''}`} embedded ownerId={ownerId} initialCourseId={assistantSeed?.courseId || sourceCourseId} initialQuizId={assistantSeed?.quizId || sourceQuizId} initialInstructions={assistantSeed?.instructions} initialMaterialIds={assistantSeed?.materialIds} sessionId={assistantSessionId || undefined} onDirtyChange={setAssistantDirty} onSessionChange={id => {
            setAssistantSessionId(id || '');
            if (showAssistant) setSearchParams({ create: 'assistant', ...(id ? { assistantSession: id } : {}), ...(sourceCourseId ? { courseId: sourceCourseId } : {}), ...(sourceQuizId ? { quizId: sourceQuizId } : {}) });
          }} onOpenActivity={(contentId, preview) => {
            selectContent(contentId);
            setShowPreview(preview);
            setSearchParams({ contentId, ...(preview ? { view: 'preview' } : {}), ...(assistantSessionId ? { assistantSession: assistantSessionId } : {}) });
            void loadContents();
          }} />}
        </div>
        <div hidden={!showAI}>
          {quickVisited && (loadingList ? <p role="status">Loading your saved activities…</p> : <StudioAIComposer key={`${ownerId}:${sourceQuizId || ''}:${selectedContentId}`} embedded active={showAI} ownerId={ownerId} currentContent={selectedContent} contents={contents} quizId={sourceQuizId} courseId={sourceCourseId} onBusyChange={setAiBusy} onOpenAuthoring={openAIMode} templateAuthoringBusy={adoptingTemplate} onOpenTemplateAuthoring={content => { void reviseOwnedMediaWithAI(content); }} onBuildCourseQuestions={brief => {
            setAssistantSeed({ ...brief, id: crypto.randomUUID() });
            setAssistantSessionId('');
            setAssistantVisited(true);
            setShowAI(false);
            setShowAssistant(true);
            setSearchParams({ create: 'assistant', courseId: brief.courseId, quizId: brief.quizId });
          }} onGenerated={content => {
            setContents(previous => [content, ...previous.filter(item => item.contentId !== content.contentId)]);
            selectContent(content.contentId);
            showNotification('success', content.source === 'ai-studio' ? 'AI draft ready for review' : 'Template ready to complete', content.source === 'ai-studio' ? 'Check the content, answers and layout before sharing. Your original Quiz and templates are unchanged.' : 'Add real media, complete required fields, and save before returning to Quick activity.');
          }} />)}
        </div>
      </section>}
      {!showAuthoring && !showAssistant && !showAI && (

      <div className={`h5p-studio-workspace${showPreview ? ' is-preview' : ''}`}>
        <aside className={`h5p-studio-library ${libraryOpen ? 'is-expanded' : ''}`} aria-label="Your H5P content">
          <div className="h5p-studio-library-heading">
            <h2>Your content</h2>
            <span>{contents.length}</span>
            <button className="h5p-studio-library-toggle" aria-label="Show saved H5P content" aria-expanded={libraryOpen} aria-controls="studio-content-list" onClick={() => setLibraryOpen(value => !value)}><ChevronDown size={17} /></button>
          </div>
          {loadingList ? (
            <div className="h5p-studio-empty"><Loader2 className="spin" size={20} /> Loading…</div>
          ) : contents.length === 0 ? (
            <div className="h5p-studio-empty">Create your first H5P activity or upload an existing package.</div>
          ) : (
            <div className="h5p-studio-content-list" id="studio-content-list">
              {contents.map(content => (
                <button
                  key={content.id}
                  className={`h5p-studio-content-item ${selectedContentId === content.contentId ? 'active' : ''}`}
                  onClick={() => { selectContent(content.contentId); setLibraryOpen(false); }}
                >
                  <span className="h5p-studio-content-title">{content.title}</span>
                  <span className="h5p-studio-content-meta">
                    {content.mainLibrary || 'H5P content'} · {content.source === 'generated' ? 'Studio draft' : content.source === 'ai-studio' ? 'AI draft' : content.source}
                  </span>
                  <span className="h5p-studio-content-time">{formatStudioTimestamp(content.lastEditedAt)}</span>
                </button>
              ))}
            </div>
          )}
        </aside>

        <main className="h5p-studio-editor-panel">
          <div className="h5p-studio-toolbar">
            <div>
              <span className="h5p-studio-toolbar-label">{showPreview ? 'Saved preview' : selectedContent?.source === 'ai-studio' ? 'AI draft · Needs your review' : 'Editing'}</span>
              <strong>{selectedContent?.title || 'New H5P content'}</strong>
            </div>
            <div className="h5p-studio-toolbar-actions">
              {canReviseOwnedMedia && <button className="btn btn-outline" onClick={() => void reviseOwnedMediaWithAI()}
                disabled={adoptingTemplate || saving || editorDirty} title={editorDirty ? 'Save your changes before revising this saved activity.' : 'Copy the saved activity into an AI revision chat.'}>
                {adoptingTemplate ? <Loader2 className="spin" size={16} /> : <Wand2 size={16} />}{adoptingTemplate ? 'Preparing revision…' : 'Revise with AI'}
              </button>}
              {selectedContentId !== 'new' && (
                <>
                  <button className="btn btn-ghost" onClick={handlePreview} disabled={saving || (!showPreview && !editorReady)}>
                    <Eye size={16} /> {showPreview ? 'Back to editor' : editorDirty ? 'Save changes & preview' : 'Preview'}
                  </button>
                  <button className="btn btn-ghost" onClick={handleDownload}>
                    <Download size={16} /> Download
                  </button>
                  <button className="btn btn-ghost h5p-studio-delete" onClick={handleDelete} aria-label="Delete H5P content">
                    <Trash2 size={16} />
                  </button>
                </>
              )}
              {!showPreview && (
                <button className="btn btn-primary" onClick={handleSave} disabled={!editorReady || saving}>
                  {saving ? <Loader2 className="spin" size={16} /> : <Save size={16} />}
                  {saving ? 'Saving…' : 'Save'}
                </button>
              )}
            </div>
          </div>

          <div
            className="h5p-studio-canvas"
            onInputCapture={() => { if (!showPreview && editorReady) setEditorDirty(true); }}
            onChangeCapture={() => { if (!showPreview && editorReady) setEditorDirty(true); }}
          >
            {showPreview && selectedContentId !== 'new' ? (
              <StudioPreview key={selectedContentId} contentId={selectedContentId} title={selectedContent?.title || 'H5P content'} library={selectedContent?.mainLibrary} revision={selectedContent?.lastEditedAt || selectedContent?.updatedAt} />
            ) : (
              <>
                {!editorModelLoaded && (
                  <div className="h5p-studio-loading">
                    <Loader2 className="spin" size={26} />
                    <span>Loading the official H5P editor…</span>
                  </div>
                )}
                {editorError && (
                  <div className="h5p-studio-loading h5p-studio-load-error" role="alert">
                    <strong>H5P editor could not load</strong>
                    <span>{editorError}</span>
                    <button className="btn btn-outline" onClick={retryEditor}>Try again</button>
                  </div>
                )}
                <H5PEditorUI
                  key={`${selectedContentId}-${editorAttempt}`}
                  ref={editorRef}
                  contentId={selectedContentId}
                  loadContentCallback={loadEditorModel}
                  saveContentCallback={saveEditorContent}
                  onLoaded={handleEditorLoaded}
                  onSaved={handleSaved}
                  onSaveError={handleSaveError}
                />
              </>
            )}
          </div>
        </main>
      </div>
      )}

      {!showAuthoring && <p className="h5p-studio-note">
        CREATE authors can use installed H5P libraries. Uploads that require unreviewed libraries are rejected until an administrator adds and validates those libraries.
      </p>}
      </div>
    </div>
  );
};

export default H5PStudio;
