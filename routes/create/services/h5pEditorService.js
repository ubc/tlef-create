import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { resolveNativeH5PContainerMode } from './h5pNativeDocumentConfig.js';
import { resolveInteractiveBookChapters } from './interactiveBookChapters.js';

const MAX_LIBRARY_LENGTH = 200;
const MAX_TITLE_LENGTH = 255;

function asValidTimestamp(value) {
  if (!value) return null;
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
}

/**
 * Return the newest source timestamp that can change a generated H5P draft.
 * Questions and Learning Objectives are separate Mongo documents, so relying on
 * Quiz.updatedAt alone misses edits, regenerations, and reorder operations.
 */
export function getH5PSourceUpdatedAt(quiz) {
  const timestamps = [
    quiz?.updatedAt,
    ...(quiz?.questions || []).map(question => question?.updatedAt),
    ...(quiz?.learningObjectives || []).map(objective => objective?.updatedAt)
  ]
    .map(asValidTimestamp)
    .filter(timestamp => timestamp !== null);

  if (timestamps.length === 0) return null;
  return new Date(Math.max(...timestamps));
}

function normalizeFingerprintValue(value) {
  if (value === undefined || typeof value === 'function') return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value.toHexString === 'function') return value.toHexString();
  if (Array.isArray(value)) {
    return value.map(item => normalizeFingerprintValue(item));
  }

  const source = typeof value.toObject === 'function'
    ? value.toObject({ getters: false, virtuals: false })
    : value;
  return Object.keys(source)
    .sort()
    .reduce((normalized, key) => {
      const nextValue = normalizeFingerprintValue(source[key]);
      if (nextValue !== undefined) normalized[key] = nextValue;
      return normalized;
    }, {});
}

/**
 * Hash only fields that can change the generated native H5P document. This
 * avoids marking a Studio draft stale when export history, download counters,
 * progress, or other unrelated Quiz metadata updates the parent timestamp.
 */
export function buildH5PSourceFingerprint(quiz) {
  const containerMode = resolveNativeH5PContainerMode(quiz);
  const chapters = containerMode === 'interactive-book' ? resolveInteractiveBookChapters(quiz) : quiz?.chapters || [];
  const source = {
    name: quiz?.name || '',
    containerMode,
    chapters: chapters.map(chapter => ({
      title: chapter?.title || '',
      questionIds: (chapter?.questionIds || []).map(id => id?.toString?.() || String(id)),
      containerType: chapter?.containerType || 'column',
      passPercentage: chapter?.passPercentage ?? 50,
      disableBackwardsNavigation: Boolean(chapter?.disableBackwardsNavigation),
      randomizeQuestions: Boolean(chapter?.randomizeQuestions)
    })),
    learningObjectives: (quiz?.learningObjectives || []).map(objective => ({
      id: objective?._id?.toString?.() || '',
      order: objective?.order ?? 0,
      text: objective?.text || ''
    })),
    questions: (quiz?.questions || []).map(question => ({
      id: question?._id?.toString?.() || '',
      order: question?.order ?? 0,
      type: question?.type || '',
      questionText: question?.questionText || '',
      content: question?.content || {},
      correctAnswer: question?.correctAnswer ?? null,
      explanation: question?.explanation || ''
    }))
  };
  const serialized = JSON.stringify(normalizeFingerprintValue(source));
  return `v1:${crypto.createHash('sha256').update(serialized).digest('hex')}`;
}

export function isGeneratedH5PDraftOutdated(content, quiz) {
  if (!content?.sourceFingerprint) return true;
  return content.sourceFingerprint !== buildH5PSourceFingerprint(quiz);
}

export function normalizeEditorPayload(body = {}) {
  const library = typeof body.library === 'string' ? body.library.trim() : '';
  const metadata = body.params?.metadata;
  const parameters = body.params?.params;

  if (!library || library.length > MAX_LIBRARY_LENGTH || !metadata || parameters === undefined) {
    const error = new Error('The H5P editor payload is malformed.');
    error.code = 'INVALID_H5P_EDITOR_PAYLOAD';
    throw error;
  }

  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) {
    const error = new Error('H5P metadata must be an object.');
    error.code = 'INVALID_H5P_EDITOR_PAYLOAD';
    throw error;
  }

  const rawTitle = typeof metadata.title === 'string' ? metadata.title.trim() : '';
  const title = (rawTitle || 'Untitled H5P content').slice(0, MAX_TITLE_LENGTH);

  return { library, metadata, parameters, title };
}

export function serializeH5PContent(content) {
  return {
    id: content._id.toString(),
    contentId: content.lumiContentId,
    title: content.title,
    mainLibrary: content.mainLibrary,
    source: content.source,
    status: content.status,
    folderId: content.folder?.toString() || null,
    quizId: content.quiz?.toString() || null,
    sourceQuizUpdatedAt: content.sourceQuizUpdatedAt || null,
    sourceFingerprint: content.sourceFingerprint || null,
    lastEditedAt: content.lastEditedAt,
    createdAt: content.createdAt,
    updatedAt: content.updatedAt
  };
}

export function buildLumiSaveResult(result, record) {
  return {
    contentId: result.id,
    metadata: result.metadata,
    content: serializeH5PContent(record)
  };
}

/**
 * Persist a generated native H5P document through the same Lumi API used by
 * the official editor. The caller remains responsible for the Mongo record
 * and rollback so ownership can be committed atomically at the application
 * boundary.
 */
export async function saveNativeH5PDocument(editor, document, user, { assertActive, signal } = {}) {
  if (
    !editor?.saveOrUpdateContentReturnMetaData
    || typeof document?.library !== 'string'
    || !document.library.trim()
    || !document.metadata
    || typeof document.metadata !== 'object'
    || document.parameters === undefined
  ) {
    const error = new Error('The generated native H5P document is malformed.');
    error.code = 'INVALID_NATIVE_H5P_DOCUMENT';
    throw error;
  }

  const assets = document.packaging?.mediaAssets || [];
  if (Object.hasOwn(document.packaging || {}, 'arScavenger') || Object.hasOwn(document.packaging || {}, 'arAssets')) {
    const { saveArScavengerNativeDocument } = await import('./arScavengerDocumentService.js');
    return saveArScavengerNativeDocument(editor, { library: document.library, parameters: document.parameters,
      metadata: document.packaging.arSourceMetadata || document.metadata,
      packaging: { arScavenger: document.packaging.arScavenger, arAssets: document.packaging.arAssets } }, user, { assertActive, signal });
  }
  if (Object.hasOwn(document.packaging || {}, 'textAssets') || Object.hasOwn(document.packaging || {}, 'iframeText')) {
    const { saveIFrameTextDocument } = await import('./iframeTextDocumentService.js');
    return saveIFrameTextDocument(editor, document, user, {
      ...(assertActive ? { assertActive } : {}), ...(signal ? { signal } : {}),
      saveInitial: assets.length ? () => saveNativeMediaDocument(editor, document, user, assets) : undefined
    });
  }
  if (assets.length) return saveNativeMediaDocument(editor, document, user, assets);
  return editor.saveOrUpdateContentReturnMetaData(
    undefined,
    document.parameters,
    document.metadata,
    document.library,
    user
  );
}

const mediaSaveError = message => Object.assign(new Error(message), { code: 'H5P_MEDIA_SAVE_FAILED', status: 422 });
const safeMediaPath = value => typeof value === 'string' && value.length <= 500
  && /^(?!\/)[\w.-]+(?:\/[\w.-]+)*$/.test(value) && !value.split('/').some(part => part === '.' || part === '..');
const replaceMediaPaths = (value, paths) => Array.isArray(value) ? value.map(item => replaceMediaPaths(item, paths))
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    key === 'path' && paths.has(item) ? paths.get(item) : replaceMediaPaths(item, paths)])) : value;
function mediaPaths(value, result = new Set()) {
  if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) {
    if (key === 'path' && typeof item === 'string') result.add(item);
    else mediaPaths(item, result);
  }
  return result;
}

/** Copy verified private bytes through Lumi's owned temporary-file API, then
 * verify permanent content because Lumi can silently discard failed copies. */
async function saveNativeMediaDocument(editor, document, user, assets) {
  const temporary = editor.temporaryFileManager;
  const manager = editor.contentManager;
  if (!temporary?.addFile || !temporary.deleteFile || !manager?.getContentFileStream
    || !manager.getContentParameters || !editor.deleteContent || assets.length > 500) {
    throw mediaSaveError('The owned media save API is unavailable.');
  }
  const originalPaths = mediaPaths(document.parameters), seen = new Set();
  let total = 0;
  for (const asset of assets) {
    if (!safeMediaPath(asset.path) || seen.has(asset.path) || !originalPaths.has(asset.path)
      || !Buffer.isBuffer(asset.bytes) || !asset.bytes.length || asset.bytes.length > 10 * 1024 * 1024
      || (total += asset.bytes.length) > 45 * 1024 * 1024
      || crypto.createHash('sha256').update(asset.bytes).digest('hex') !== asset.sha256) {
      throw mediaSaveError('The verified media manifest is incomplete or changed.');
    }
    seen.add(asset.path);
  }
  if ([...originalPaths].some(filename => filename.startsWith('media/') && !seen.has(filename))) {
    throw mediaSaveError('A private media reference is missing from the manifest.');
  }
  const allocated = [], paths = new Map(), copied = [];
  let saved;
  try {
    for (const asset of assets) {
      const filename = await temporary.addFile(asset.path, Readable.from([asset.bytes]), user);
      allocated.push(filename);
      if (!safeMediaPath(filename) || copied.some(item => item.filename === filename)) throw mediaSaveError('The media upload returned an invalid file reference.');
      paths.set(asset.path, `${filename}#tmp`); copied.push({ ...asset, filename });
    }
    saved = await editor.saveOrUpdateContentReturnMetaData(undefined,
      replaceMediaPaths(document.parameters, paths), structuredClone(document.metadata), document.library, user);
    const permanentParameters = await manager.getContentParameters(saved.id, user);
    const permanentPaths = mediaPaths(permanentParameters);
    for (const asset of copied) {
      if (!permanentPaths.has(asset.filename)) throw mediaSaveError('The saved activity lost a media reference.');
      const stream = await manager.getContentFileStream(saved.id, asset.filename, user);
      const digest = crypto.createHash('sha256'); let size = 0;
      try {
        for await (const chunk of stream) {
          size += chunk.length;
          if (size > asset.bytes.length) throw mediaSaveError('The saved media bytes changed.');
          digest.update(chunk);
        }
      } finally { stream.destroy?.(); }
      if (size !== asset.bytes.length || digest.digest('hex') !== asset.sha256) throw mediaSaveError('The saved media bytes changed.');
    }
    return saved;
  } catch (error) {
    if (saved?.id) {
      try { await editor.deleteContent(saved.id, user); }
      catch { console.error('Failed to roll back the new media activity.'); }
    }
    throw error;
  } finally {
    for (const filename of allocated) {
      try { await temporary.deleteFile(filename, user); }
      catch { console.error('Failed to clean up an owned temporary media file.'); }
    }
  }
}

/**
 * Save a native document and create its application record as one logical
 * operation. If record creation fails, the new Lumi content is removed and the
 * original database error is preserved.
 */
export async function saveNativeH5PDocumentAndRecord({
  editor,
  document,
  user,
  cleanupUser = user,
  createRecord,
  assertActive,
  signal
}) {
  if (typeof createRecord !== 'function') {
    const error = new Error('A native H5P record factory is required.');
    error.code = 'INVALID_NATIVE_H5P_RECORD_FACTORY';
    throw error;
  }

  const result = await saveNativeH5PDocument(editor, document, user, { assertActive, signal });

  try {
    const record = await createRecord(result, document);
    return { result, record };
  } catch (error) {
    try {
      await editor.deleteContent(result.id, cleanupUser);
    } catch (cleanupError) {
      console.error('Failed to roll back generated H5P content:', cleanupError.message);
    }
    throw error;
  }
}
