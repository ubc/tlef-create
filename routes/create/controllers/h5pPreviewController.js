import { createMaterialImageQuestionPreviewURLs, resolveMaterialImageQuestionPreviewAsset } from '../services/materialImageQuestionPreviewAssets.js';
import { renderLegacyH5PPreview } from '../services/h5pLegacyPreviewService.js';
import { interactiveVideoMixedScoringAttributes } from '../services/interactiveVideoScoringPolicy.js';
import { arScavengerMixedScoringAttributes } from '../services/arScavengerScoringPolicy.js';
import { AR_SCAVENGER_TYPE } from '../services/arScavengerActivityContracts.js';
import { prepareArScavengerPreviewDocument, arScavengerPreviewPermissionsPolicy, arScavengerPreviewSandbox } from '../services/arScavengerPreviewPolicy.js';
import { createArScavengerPreviewURLs, resolveArScavengerPreviewAsset } from '../services/arScavengerPreviewAssets.js';
import { getPreviewStylesheet, previewStylesRevision } from '../services/h5pPreviewStylesService.js';
import express from 'express';
import { isOwnedMediaActivityType, isUngradedOwnedMediaActivityType } from '../services/ownedMediaActivityContracts.js';
import multer from 'multer';
import AdmZip from 'adm-zip';
import path from 'path';
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import { v4 as uuidv4 } from 'uuid';
import { successResponse, errorResponse } from '../utils/responseFormatter.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HTTP_STATUS } from '../config/constants.js';
import { authenticateToken } from '../middleware/auth.js';
import { validateQuizId } from '../middleware/validator.js';
import { allowSandboxedH5PAsset } from '../middleware/h5pAssetHeaders.js';
import Quiz from '../models/Quiz.js';
import Question from '../models/Question.js';
import { readMediaAsset } from '../services/h5pMediaVersionService.js';
import { sendOwnedMediaResponse } from '../utils/ownedMediaResponse.js';
import { createMediaPreviewURLs } from '../services/h5pMediaMaterialization.js';
import { verifyH5PMediaToken } from '../utils/h5pMediaToken.js';
import { AUDIO_NARRATION_TYPE } from '../services/audioNarrationContracts.js';
import { IFRAME_TEXT_TYPE } from '../services/iframeTextContracts.js';
import { projectIFrameTextPreviewDocument, resolveIFrameTextPreviewAsset } from '../services/iframeTextPreviewAssets.js';
import { sendVerifiedIFrameTextResponse } from '../services/iframeTextPreviewResponse.js';
import { createAudioNarrationPreviewURLs, resolveAudioNarrationPreviewAsset } from '../services/audioNarrationPreviewAssets.js';
import { buildNativeH5PDocument } from '../services/h5pExportService.js';
import { renderNativeH5PPreview, renderMixedActivityPreview } from '../services/h5pNativePreviewService.js';
import { documentContainsAudioRecorder, generatedPreviewContentSecurityPolicy } from '../services/h5pAudioRecorderPreviewPolicy.js';
import { getH5PTypeAdapter } from '../config/h5pTypeAdapterRegistry.js';
import { isTextActivityQuestionType } from '../services/textActivityQuestionStrategy.js';
import { isNonGradedTextLesson } from '../services/textLessonContracts.js';
import { isNonGradedDataActivity } from '../services/dataActivityContracts.js';
import { isNonGradedPracticePresentation } from '../services/practicePresentationContracts.js';
import { isAudioRecorderType } from '../services/audioRecorderContracts.js';
import { isSpeechH5PLibrary, isSpeechQuestionType } from '../services/h5pSpeechSupport.js';
import { createH5PPreviewToken, verifyH5PPreviewToken } from '../utils/h5pPreviewToken.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// Upload directory for extracted H5P previews
const UPLOAD_BASE = path.join(__dirname, '..', 'uploads', 'h5p-preview');
const H5P_LIBS_DIR = path.join(__dirname, '..', 'h5p-libs');
const MAX_AGE_MS = 60 * 60 * 1000; // 1 hour TTL for extracted files

const previewMediaURLs = (document, scope) => ({ ...createMediaPreviewURLs(document, scope),
  ...createAudioNarrationPreviewURLs(document, scope), ...createMaterialImageQuestionPreviewURLs(document, scope), ...createArScavengerPreviewURLs(document, scope) });

const previewTextDocument = (document, scope) => document.packaging?.textAssets?.length
  ? projectIFrameTextPreviewDocument(document, scope) : document;

router.get('/content/:contentId/iframe-text/:token/reading-:fileSHA256.txt', allowSandboxedH5PAsset, asyncHandler(async (req, res) => {
  try {
    const file = await resolveIFrameTextPreviewAsset(req.params.token, {
      contentId: req.params.contentId, fileSHA256: req.params.fileSHA256
    });
    return sendVerifiedIFrameTextResponse(req, res, file);
  } catch (error) {
    return res.status(error.status === 403 ? 403 : 404).send('Saved reading is unavailable. Reopen Preview after checking the activity.');
  }
}));

router.get('/material-image-assets/:receiptId/image', allowSandboxedH5PAsset, asyncHandler(async (req, res) => {
  try {
    const file = await resolveMaterialImageQuestionPreviewAsset(req.query.token, { receiptId: req.params.receiptId });
    return sendOwnedMediaResponse(req, res, file);
  } catch (error) {
    return res.status(error.status === 403 ? 403 : 404).send('Saved image unavailable. Reopen Preview.');
  }
}));

router.get('/audio-assets/:receiptId/narration.wav', allowSandboxedH5PAsset, asyncHandler(async (req, res) => {
  try {
    const file = await resolveAudioNarrationPreviewAsset(req.query.token, { receiptId: req.params.receiptId });
    return sendOwnedMediaResponse(req, res, file);
  } catch (error) {
    return res.status(error.status === 403 ? 403 : 404).send('Saved audio is unavailable. Reopen Preview after checking the activity.');
  }
}));

// Keep the closure capability in the directory so a glTF's relative image
// requests retain it. The resolver checks ownership and every immutable byte.
router.get('/ar-assets/:versionId/:token/*', allowSandboxedH5PAsset, asyncHandler(async (req, res) => {
  try {
    const file = await resolveArScavengerPreviewAsset(req.params.token, {
      versionId: req.params.versionId, filename: req.params[0]
    });
    return sendOwnedMediaResponse(req, res, file);
  } catch (error) {
    return res.status(error.status === 403 ? 403 : 404).send('Saved AR resources are unavailable. Reopen Preview after checking the activity.');
  }
}));

// An opaque player sends no login cookie. Its short-lived capability binds the
// exact owned question/version/digest/file and cannot access the private store.
router.get('/media-assets/:versionId/*', allowSandboxedH5PAsset, asyncHandler(async (req, res) => {
  const token = verifyH5PMediaToken(req.query.token, { versionId: req.params.versionId, assetPath: req.params[0] });
  if (!token) return res.status(403).send('Media access expired or invalid.');
  const current = await Question.exists({ _id: token.questionId, quiz: token.quizId, createdBy: token.userId,
    'content.nativeActivityVersionId': token.versionId });
  if (!current) {
    const quiz = await Quiz.findOne({ _id: token.quizId, createdBy: token.userId }).select('exports');
    const published = quiz?.exports?.some(entry => entry.canvasExport?.mixedActivitySnapshot?.questions?.some(question =>
      String(question._id) === token.questionId && String(question.content?.nativeActivityVersionId) === token.versionId));
    if (!published) return res.status(404).send('Media file not found.');
  }
  try {
    const file = await readMediaAsset({ versionId: token.versionId, owner: token.userId, quizId: token.quizId,
      digest: token.versionDigest, filename: token.assetPath });
    return sendOwnedMediaResponse(req, res, file);
  } catch (error) {
    return res.status(error.status || 404).send('Media file unavailable. Reopen Preview after checking the activity.');
  }
}));

function applyGeneratedPreviewHeaders(res, { nested = false, microphone = false, recording = false, camera = false, arNative = false, popups = false } = {}) {
  if (nested) {
    // Mixed Activity children sit inside the already sandboxed, same-site
    // preview shell. X-Frame-Options compares the child's opaque sandbox
    // ancestor and blocks it even though the top-level CREATE page is same-site.
    res.removeHeader('X-Frame-Options');
  } else {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  }
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Permissions-Policy', camera && arNative ? arScavengerPreviewPermissionsPolicy(recording)
    : `camera=${camera ? '(self)' : '()'}, ${microphone ? 'microphone=*' : 'microphone=()'}`);
  const popupTokens = camera && popups === true ? ' allow-popups allow-popups-to-escape-sandbox' : '';
  const appendPopups = policy => policy.replace(/^(sandbox [^;]+)(;|$)/u, '$1' + popupTokens + '$2');
  res.setHeader(
    'Content-Security-Policy',
    // AR's pinned AFrame runtime compiles generated programs. Its own sealed
    // root uses the same sandbox as owned Studio playback; ordinary players
    // and the Mixed shell retain their existing resource restrictions.
    arNative && camera ? `sandbox ${arScavengerPreviewSandbox(recording, popups)}`
      : camera && !recording
        ? appendPopups(generatedPreviewContentSecurityPolicy(false).replace('sandbox allow-scripts;', 'sandbox allow-scripts allow-same-origin;'))
        : appendPopups(generatedPreviewContentSecurityPolicy(recording))
  );
}

async function renderIsolatedQuizPreview(res, { quiz, quizId, owner, questions }) {
  const items = await Promise.all(questions.map(async (question, index) => {
    const questionId = question._id.toString();
    const token = createH5PPreviewToken({ userId: owner, quizId, questionId });
    let arProfile = { camera: false, recording: false, popups: false };
    if (question.type === AR_SCAVENGER_TYPE) {
      const source = quiz.toObject();
      source.questions = [question.toObject?.() || question];
      const document = await buildNativeH5PDocument(source, { containerMode: 'standalone',
        mediaOwner: owner, mediaQuizId: quizId });
      arProfile = prepareArScavengerPreviewDocument(document);
    }
    return {
      title: `Activity ${index + 1}: ${getH5PTypeAdapter(question.type)?.label || question.type}`,
      scored: ![AUDIO_NARRATION_TYPE, IFRAME_TEXT_TYPE].includes(question.type) && !isNonGradedTextLesson(question.type) && !isNonGradedDataActivity(question.type) && !isNonGradedPracticePresentation(question.type) && !isAudioRecorderType(question.type) && !isUngradedOwnedMediaActivityType(question.type),
      ...interactiveVideoMixedScoringAttributes(question, { contentId: `mixed-${questionId}` }),
      ...arScavengerMixedScoringAttributes(question, { contentId: `mixed-${questionId}` }),
      camera: arProfile.camera,
      popups: arProfile.camera && arProfile.popups,
      microphone: isSpeechQuestionType(question.type) || question.type === 'audio-recorder' || arProfile.recording,
      recording: question.type === 'audio-recorder' || arProfile.recording,
      url: `/api/create/h5p-preview/quiz/${encodeURIComponent(quizId)}/render-item/${encodeURIComponent(questionId)}?token=${encodeURIComponent(token)}`
    };
  }));
  const recording = items.some(item => item.recording);
  // The shell contains only escaped titles and isolated player URLs. Each
  // recorder child is validated separately before its header permits origin.
  applyGeneratedPreviewHeaders(res, { microphone: items.some(item => item.microphone), recording,
    camera: items.some(item => item.camera), popups: items.some(item => item.camera && item.popups) });
  return res.type('text/html').send(renderMixedActivityPreview({ title: quiz.name, items }));
}

function renderPreviewMessage(title, message) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
body { margin:0; padding:40px; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; color:#475569; text-align:center; background:#f8fafc; }
.preview-message { max-width:640px; margin:60px auto; padding:28px; border:1px solid #e2e8f0; border-radius:12px; background:#fff; }
h1 { margin:0 0 10px; color:#172033; font-size:20px; } p { margin:0; line-height:1.55; }
</style></head><body><main class="preview-message"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p></main></body></html>`;
}

// Configure multer for .h5p file uploads (in-memory, max 50MB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.originalname.endsWith('.h5p') || file.mimetype === 'application/zip') {
      cb(null, true);
    } else {
      cb(new Error('Only .h5p files are allowed'));
    }
  }
});

// Device permission follows the owned, revalidated immutable document, never
// a client-supplied type name. This runs before the outer iframe gains origin.
router.get('/quiz/:quizId/device-profile', authenticateToken, validateQuizId, asyncHandler(async (req, res) => {
  const raw = typeof req.query.ids === 'string' ? req.query.ids.split(',') : [];
  if (!raw.length || raw.length > 100 || new Set(raw).size !== raw.length
    || raw.some(value => !/^[a-f\d]{24}$/iu.test(value))) {
    return errorResponse(res, 'Choose the saved activities to preview.', 'INVALID_PREVIEW_ACTIVITIES', HTTP_STATUS.BAD_REQUEST);
  }
  const quiz = await Quiz.findOne({ _id: req.params.quizId, createdBy: req.user.id }).populate('questions');
  if (!quiz) return errorResponse(res, 'Quiz not found', 'NOT_FOUND', HTTP_STATUS.NOT_FOUND);
  const wanted = new Set(raw.map(value => value.toLowerCase()));
  const questions = (quiz.questions || []).filter(question => wanted.has(String(question._id)));
  if (questions.length !== wanted.size) return errorResponse(res, 'Activity unavailable', 'NOT_FOUND', HTTP_STATUS.NOT_FOUND);
  let camera = false, recording = false, popups = false;
  try {
    for (const question of questions) {
      if (question.type !== AR_SCAVENGER_TYPE) continue;
      const source = quiz.toObject();
      source.questions = [question.toObject?.() || question];
      const document = await buildNativeH5PDocument(source, { containerMode: 'standalone',
        mediaOwner: req.user.id, mediaQuizId: req.params.quizId });
      const profile = prepareArScavengerPreviewDocument(document);
      camera ||= profile.camera;
      recording ||= profile.recording;
      popups ||= profile.camera && profile.popups;
    }
    return successResponse(res, { camera, recording, popups }, 'Preview device profile');
  } catch {
    return errorResponse(res, 'Check the saved AR template before opening Preview.', 'AR_PREVIEW_UNAVAILABLE', HTTP_STATUS.BAD_REQUEST);
  }
}));

/**
 * POST /upload — Accept .h5p file, extract, return metadata
 */
router.post('/upload', upload.single('h5pFile'), asyncHandler(async (req, res) => {
  if (!req.file) {
    return errorResponse(res, 'No .h5p file provided', 'NO_FILE', HTTP_STATUS.BAD_REQUEST);
  }

  const id = uuidv4();
  const extractDir = path.join(UPLOAD_BASE, id);

  // Ensure upload directory exists
  await fs.mkdir(extractDir, { recursive: true });

  // Extract the .h5p ZIP
  const zip = new AdmZip(req.file.buffer);
  zip.extractAllTo(extractDir, true);

  // Parse h5p.json
  const h5pJsonPath = path.join(extractDir, 'h5p.json');
  let h5pJson;
  try {
    const raw = await fs.readFile(h5pJsonPath, 'utf-8');
    h5pJson = JSON.parse(raw);
  } catch (e) {
    // Clean up on failure
    await fs.rm(extractDir, { recursive: true, force: true });
    return errorResponse(res, 'Invalid .h5p file: missing or malformed h5p.json', 'INVALID_H5P', HTTP_STATUS.BAD_REQUEST);
  }

  // Run cleanup of old extracted dirs (fire-and-forget)
  cleanupOldPreviews().catch(() => {});

  return successResponse(res, {
    id,
    title: h5pJson.title || 'Untitled',
    mainLibrary: h5pJson.mainLibrary,
    preloadedDependencies: h5pJson.preloadedDependencies || []
  }, 'H5P file uploaded and extracted');
}));

/**
 * GET /core/h5p-core.js — Serve the minimal H5P runtime
 */
router.get('/core/h5p-core.js', allowSandboxedH5PAsset, asyncHandler(async (req, res) => {
  const corePath = path.join(__dirname, '..', 'h5p-core', 'h5p-core.js');
  res.type('application/javascript').sendFile(corePath);
}));

router.get('/core/js/jquery.js', allowSandboxedH5PAsset, asyncHandler(async (_req, res) => {
  const jqueryPath = path.join(__dirname, '..', 'h5p-core', 'js', 'jquery.js');
  res.type('application/javascript').sendFile(jqueryPath);
}));

router.get('/core/styles/preview.css', allowSandboxedH5PAsset, asyncHandler(async (req, res) => {
  res.set('Cache-Control', req.query.createRevision === previewStylesRevision
    ? 'public, max-age=31536000, immutable'
    : 'public, max-age=0, must-revalidate');
  res.type('text/css').send(await getPreviewStylesheet());
}));

// Serve the same pinned official core used by Studio, including fonts/theme CSS.
router.use('/core', allowSandboxedH5PAsset, express.static(path.join(__dirname, '..', 'h5p-core'), {
  dotfiles: 'deny', index: false, fallthrough: false
}));

/**
 * GET /libs/* — Serve H5P library files (JS, CSS, fonts, images).
 * Uses the existing /api/create/h5p-preview/ route so no nginx config is needed.
 */
router.get('/libs/*', allowSandboxedH5PAsset, (req, res) => {
  const requestedPath = req.params[0];

  // Security: prevent directory traversal
  if (requestedPath.includes('..')) {
    console.log('[H5P-LIBS] BLOCKED traversal attempt:', requestedPath);
    return res.status(400).send('Invalid path');
  }

  const filePath = path.join(H5P_LIBS_DIR, requestedPath);
  res.sendFile(filePath, (err) => {
    if (err) {
      res.status(404).send('Library file not found');
    }
  });
});

/**
 * GET /quiz/:quizId/render — Render the same native H5P document used by
 * package export and H5P Studio, without persisting a Studio draft.
 * Supports ?lo=<loId> to filter by a specific learning objective.
 */
router.get('/quiz/:quizId/render-item/:questionId', validateQuizId, asyncHandler(async (req, res) => {
  const token = verifyH5PPreviewToken(req.query.token, {
    quizId: req.params.quizId,
    questionId: req.params.questionId
  });
  if (!token) {
    applyGeneratedPreviewHeaders(res, { nested: true });
    return res.status(HTTP_STATUS.UNAUTHORIZED).type('text/html').send(renderPreviewMessage('Preview expired', 'Return to CREATE and open Preview again.'));
  }

  const quiz = await Quiz.findOne({ _id: req.params.quizId, createdBy: token.userId })
    .populate({ path: 'questions', options: { sort: { order: 1 } } });

  if (!quiz) {
    return res.status(HTTP_STATUS.NOT_FOUND).type('text/html').send(renderPreviewMessage('Activity unavailable', 'This Learning Object could not be found.'));
  }

  const isColumnGroup = req.params.questionId.startsWith('column-group-');
  const requestedIds = isColumnGroup
    ? String(req.query.ids || '').split(',').filter(Boolean).slice(0, 100)
    : [req.params.questionId];
  const requestedIdSet = new Set(requestedIds);
  const selectedQuestions = quiz.questions.filter(item => requestedIdSet.has(item._id.toString()));
  const validColumnGroup = isColumnGroup
    && selectedQuestions.length === requestedIdSet.size
    && selectedQuestions.every(item => getH5PTypeAdapter(item.type)?.containers.includes('column'));
  const question = selectedQuestions[0];
  if ((!isColumnGroup && !question) || (isColumnGroup && !validColumnGroup)) {
    return res.status(HTTP_STATUS.NOT_FOUND).type('text/html').send(renderPreviewMessage('Activity unavailable', 'This question is no longer part of the Learning Object.'));
  }

  const adapter = getH5PTypeAdapter(question.type);
  const itemContainer = isColumnGroup
    ? 'column'
    : (adapter?.containers.includes('standalone') ? 'standalone' : 'column');
  const itemQuiz = quiz.toObject();
  itemQuiz.questions = isColumnGroup ? selectedQuestions : [question];

  try {
    const document = await buildNativeH5PDocument(itemQuiz, { containerMode: itemContainer, mediaOwner: token.userId, mediaQuizId: req.params.quizId });
    const contentId = `mixed-${req.params.questionId}`;
    const projected = previewTextDocument(document, { owner: token.userId, quizId: req.params.quizId, contentId });
    const html = await renderNativeH5PPreview(projected, { contentId,
      xapiBridge: { questionId: req.params.questionId },
      mediaUrls: previewMediaURLs(document, { owner: token.userId, quizId: req.params.quizId }) });
    const arProfile = prepareArScavengerPreviewDocument(document);
    const recording = arProfile.camera ? arProfile.recording : documentContainsAudioRecorder(document);
    applyGeneratedPreviewHeaders(res, { nested: true, microphone: isSpeechH5PLibrary(document.library) || recording,
      recording, camera: arProfile.camera, arNative: arProfile.camera, popups: arProfile.popups });
    return res.type('text/html').send(html);
  } catch (error) {
    console.error('[H5P Preview] Mixed activity item failed', { type: question.type, code: error.code, message: error.message });
    applyGeneratedPreviewHeaders(res, { nested: true });
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).type('text/html').send(renderPreviewMessage(
      'Question could not be rendered',
      error.code === 'QUESTION_TYPE_UNAVAILABLE' ? error.message : 'A required H5P component could not be loaded.'
    ));
  }
}));

router.get('/quiz/:quizId/render', authenticateToken, validateQuizId, asyncHandler(async (req, res) => {
  const { quizId } = req.params;
  const loFilter = req.query.lo || null;
  const supportedContainerModes = new Set(['column', 'question-set', 'interactive-book', 'standalone', 'mixed-activity']);
  const requestedContainerMode = String(req.query.containerMode || '');
  if (requestedContainerMode && !supportedContainerModes.has(requestedContainerMode)) {
    return errorResponse(
      res,
      'Choose a supported H5P preview format.',
      'INVALID_H5P_PREVIEW_FORMAT',
      HTTP_STATUS.BAD_REQUEST
    );
  }
  const containerMode = requestedContainerMode || null;

  const quiz = await Quiz.findOne({ _id: quizId, createdBy: req.user.id })
    .populate({
      path: 'questions',
      populate: { path: 'learningObjective', select: 'text order' },
      options: { sort: { order: 1 } }
    })
    .populate('learningObjectives', 'text order generationMetadata.title');

  if (!quiz) {
    return errorResponse(res, 'Quiz not found', 'NOT_FOUND', HTTP_STATUS.NOT_FOUND);
  }

  let questions = quiz.questions || [];
  const questionId = req.query.questionId;
  if (questionId !== undefined) {
    if ((containerMode || quiz.settings?.targetFormat || quiz.containerMode) !== 'standalone'
      || typeof questionId !== 'string' || !/^[a-f\d]{24}$/iu.test(questionId)) {
      return errorResponse(res, 'Select a valid Standalone activity to preview.', 'INVALID_PREVIEW_ACTIVITY', HTTP_STATUS.BAD_REQUEST);
    }
    questions = questions.filter(question => String(question._id) === questionId.toLowerCase());
    if (!questions.length) return errorResponse(res, 'Activity not found', 'NOT_FOUND', HTTP_STATUS.NOT_FOUND);
  }
  let filteredByObjective = false;

  if (loFilter && loFilter !== 'null') {
    const filterValue = String(loFilter);
    let targetObjective = quiz.learningObjectives?.find(
      objective => objective._id.toString() === filterValue
    );

    // Keep old index-based preview URLs working while the UI migrates to ids.
    if (!targetObjective && /^\d+$/.test(filterValue)) {
      targetObjective = quiz.learningObjectives?.[Number.parseInt(filterValue, 10)];
    }

    if (!targetObjective) {
      return errorResponse(
        res,
        'The selected Learning Objective is no longer available.',
        'LEARNING_OBJECTIVE_NOT_FOUND',
        HTTP_STATUS.BAD_REQUEST
      );
    }

    const targetObjectiveId = targetObjective._id.toString();
    questions = questions.filter(
      question => question.learningObjective?._id?.toString() === targetObjectiveId
    );
    filteredByObjective = true;
  }

  if (questions.length === 0) {
    applyGeneratedPreviewHeaders(res);
    return res.type('text/html').send(renderPreviewMessage(
      'No questions to preview',
      'Add a question or choose another Learning Objective.'
    ));
  }

  // Image-backed Multiple Choice still uses the ordinary question type, but
  // must resolve its private reviewed pixels before the synchronous converter.
  const requiresNativeDocument = question => Boolean(question.content?.materialImage)
    || question.type === AUDIO_NARRATION_TYPE || isTextActivityQuestionType(question.type) || isOwnedMediaActivityType(question.type);
  const textActivityFormat = containerMode || quiz.settings?.targetFormat || 'column';
  if (textActivityFormat === 'mixed-activity') {
    // Match the published CREATE runtime: composite activities need isolated
    // official core instances, including native child xAPI identifiers.
    return renderIsolatedQuizPreview(res, { quiz, quizId, owner: req.user.id, questions });
  }
  const previewOneStandalone = textActivityFormat === 'standalone' && (questionId !== undefined || questions.length > 1);
  if (previewOneStandalone) questions = questions.slice(0, 1);
  const containsTextActivity = questions.some(requiresNativeDocument);
  const incompatibleTextActivity = questions.find(question => requiresNativeDocument(question)
    && !getH5PTypeAdapter(question.type)?.containers.includes(textActivityFormat));
  if (incompatibleTextActivity) {
    applyGeneratedPreviewHeaders(res);
    return res.status(HTTP_STATUS.BAD_REQUEST).type('text/html').send(renderPreviewMessage(
      'Choose a compatible layout',
      `${getH5PTypeAdapter(incompatibleTextActivity.type)?.label || 'This activity'} is not supported by the selected layout. Choose a compatible layout before opening Preview.`
    ));
  }
  if (containsTextActivity || previewOneStandalone) {
    try {
      const source = { ...quiz.toObject(), questions: questions.map(question => question.toObject?.() || question) };
      const document = await buildNativeH5PDocument(source, { containerMode: textActivityFormat });
      const contentId = `text-${quizId}`;
      const projected = previewTextDocument(document, { owner: req.user.id, quizId, contentId });
      const html = await renderNativeH5PPreview(projected, { contentId,
        mediaUrls: previewMediaURLs(document, { owner: req.user.id, quizId }) });
      const arProfile = prepareArScavengerPreviewDocument(document);
      const recording = arProfile.camera ? arProfile.recording : documentContainsAudioRecorder(document);
      applyGeneratedPreviewHeaders(res, { microphone: isSpeechH5PLibrary(document.library) || recording,
        recording, camera: arProfile.camera, arNative: arProfile.camera, popups: arProfile.popups });
      return res.type('text/html').send(html);
    } catch (error) {
      // Give the recorder its own verified native player and keep its
      // companions sandboxed. The saved layout still controls H5P export.
      if (textActivityFormat === 'column' && error.code === 'AUDIO_RECORDER_PREVIEW_UNSAFE') {
        return renderIsolatedQuizPreview(res, { quiz, quizId, owner: req.user.id, questions });
      }
      console.error('[H5P Preview] Text activity could not render', { type: questions[0].type, code: error.code });
      applyGeneratedPreviewHeaders(res);
      return res.status(HTTP_STATUS.BAD_REQUEST).type('text/html').send(renderPreviewMessage(
        'Activity needs review', 'Check the activity content in Review & Edit. A required H5P component or valid activity could not be loaded.'
      ));
    }
  }

  if (containerMode === 'standalone' && questions.length === 1 && questions[0].type === 'branching-scenario') {
    try {
      const source = quiz.toObject();
      source.questions = questions.map(question => question.toObject?.() || question);
      const document = await buildNativeH5PDocument(source, { containerMode: 'standalone' });
      const html = await renderNativeH5PPreview(document, { contentId: `branching-${quizId}` });
      applyGeneratedPreviewHeaders(res);
      return res.type('text/html').send(html);
    } catch (error) {
      console.error('[H5P Preview] Branching Scenario could not render', { code: error.code, message: error.message });
      applyGeneratedPreviewHeaders(res);
      return res.status(HTTP_STATUS.BAD_REQUEST).type('text/html').send(renderPreviewMessage(
        'Branching Scenario needs review',
        error.code === 'INVALID_BRANCHING_SCENARIO_CONTENT'
          ? error.message
          : 'A required H5P component could not be loaded. Please contact support.'
      ));
    }
  }

  const html = await renderLegacyH5PPreview(quiz.toObject(), questions, textActivityFormat);
  applyGeneratedPreviewHeaders(res);
  return res.type('text/html').send(html);
}));

/**
 * GET /:id/render — Render an uploaded and extracted H5P package.
 */
router.get('/:id/render', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const extractDir = path.join(UPLOAD_BASE, id);

  // Verify the extracted directory exists
  try {
    await fs.access(extractDir);
  } catch {
    return errorResponse(res, 'Preview not found. It may have expired.', 'NOT_FOUND', HTTP_STATUS.NOT_FOUND);
  }

  // Read h5p.json
  const h5pJson = JSON.parse(await fs.readFile(path.join(extractDir, 'h5p.json'), 'utf-8'));

  // Read content.json
  let contentJson;
  try {
    contentJson = JSON.parse(await fs.readFile(path.join(extractDir, 'content', 'content.json'), 'utf-8'));
  } catch {
    return errorResponse(res, 'Missing content/content.json in H5P package', 'INVALID_H5P', HTTP_STATUS.BAD_REQUEST);
  }

  const mainLib = h5pJson.mainLibrary;
  const mainDependency = (h5pJson.preloadedDependencies || []).find(
    dependency => dependency.machineName === mainLib
  );
  if (!mainDependency) {
    return errorResponse(res, 'The package does not declare its main H5P library.', 'INVALID_H5P', HTTP_STATUS.BAD_REQUEST);
  }

  // A package must contain its own matching runtime assets. Do not silently
  // fill missing files with a different installed patch of the same library.
  const basePath = `/h5p-preview-files/${id}`;
  applyGeneratedPreviewHeaders(res);
  try {
    const html = await renderNativeH5PPreview({
      library: `${mainLib} ${mainDependency.majorVersion}.${mainDependency.minorVersion}`,
      metadata: h5pJson,
      parameters: contentJson
    }, {
      libraryPath: extractDir,
      libraryBasePath: basePath,
      contentBasePath: `${basePath}/content`,
      contentId: id
    });
    return res.type('text/html').send(html);
  } catch (error) {
    console.error('[H5P Preview] Uploaded package preview failed', { code: error.code, message: error.message });
    return res.status(HTTP_STATUS.BAD_REQUEST).type('text/html').send(renderPreviewMessage(
      'Preview could not be created',
      'This package is missing a required H5P component. Export a complete package from its authoring tool and try again.'
    ));
  }
}));

/**
 * Clean up extracted preview directories older than MAX_AGE_MS
 */
async function cleanupOldPreviews() {
  try {
    await fs.access(UPLOAD_BASE);
  } catch {
    return; // Directory doesn't exist yet
  }

  const entries = await fs.readdir(UPLOAD_BASE, { withFileTypes: true });
  const now = Date.now();

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dirPath = path.join(UPLOAD_BASE, entry.name);
    try {
      const stat = await fs.stat(dirPath);
      if (now - stat.mtimeMs > MAX_AGE_MS) {
        await fs.rm(dirPath, { recursive: true, force: true });
      }
    } catch {
      // Ignore errors during cleanup
    }
  }
}

/**
 * Simple HTML escape
 */
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default router;
