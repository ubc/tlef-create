import { readMaterialImageQuestionSnapshot } from './materialImageQuestionGenerationService.js';
import { materialImageDigest, materialImageFailure, materialImageQuestionIdentity, materialImagePlainText } from './materialImageQuestionContracts.js';

export const MATERIAL_IMAGE_NATIVE_DOCUMENT_VERSION = 'owned-material-image-question-document-v1';
const materializedMedia = new WeakMap();
const fail = message => { throw materialImageFailure(message, 'MATERIAL_IMAGE_QUESTION_DOCUMENT'); };
const copy = value => JSON.parse(JSON.stringify(value));
function mediaFor(image, reference) {
  return { type: { library: 'H5P.Image 1.1', params: {
    file: { path: `media/material-images/${reference.generationReceiptId}-${image.sha256}.${image.mime === 'image/jpeg' ? 'jpg' : 'png'}`,
      mime: image.mime, width: image.width, height: image.height },
    decorative: false, alt: reference.alt, title: '', contentName: 'Image', expandImage: 'Expand image', minimizeImage: 'Minimize image'
  }, metadata: { title: 'Course material image', license: 'U' } }, disableImageZooming: false };
}
/** A synchronous converter accepts only server-resolved object identity. Raw
 * Question JSON and model-supplied paths cannot manufacture this binding. */
export function getMaterializedMaterialImageMedia(question) {
  if (!question?.content?.materialImage) return { disableImageZooming: false };
  const media = materializedMedia.get(question);
  if (!media) fail('Resolve this question’s owned immutable image before rendering it.');
  return structuredClone(media);
}
export function createMaterialImageQuestionDocumentService({ readSnapshot = readMaterialImageQuestionSnapshot } = {}) {
  async function resolve(question, scope) {
    const value = question?.toObject?.() || copy(question);
    const saved = await readSnapshot({ ...scope, content: value.content, question: value });
    const media = mediaFor(saved.image, value.content.materialImage);
    materializedMedia.set(value, media);
    return { question: value, saved, media };
  }
  async function materializeMaterialImageQuestions(quiz, { owner = quiz?.createdBy, quizId = quiz?._id } = {}) {
    if (!Array.isArray(quiz?.questions)) fail('Choose a saved learning object with questions.');
    if (!quiz.questions.some(question => question.content?.materialImage)) return { quiz, assets: [] };
    const scope = { owner: String(owner || ''), scopeKind: 'quiz', scopeId: String(quizId || '') };
    const questions = [], assets = new Map(); let total = 0;
    for (const original of quiz.questions) {
      if (!original.content?.materialImage) { questions.push(original); continue; }
      const { question, saved, media } = await resolve(original, scope);
      const path = media.type.params.file.path;
      if (!assets.has(path)) {
        total += saved.bytes.length;
        if (total > 45 * 1024 * 1024) fail('The saved question images exceed this package’s media size limit.');
        assets.set(path, { path, bytes: Buffer.from(saved.bytes), mime: saved.image.mime, sha256: saved.sha256,
          materialImageReceiptId: saved.receiptId, scopeKind: scope.scopeKind, scopeId: scope.scopeId, questionId: String(question._id || '') });
      }
      questions.push(question);
    }
    return { quiz: { ...(quiz.toObject?.() || quiz), questions }, assets: [...assets.values()] };
  }
  async function buildMaterialImageNativeDocument({ question, owner, scopeKind, scopeId, title } = {}) {
    const scope = { owner, scopeKind, scopeId };
    const { question: resolved, saved } = await resolve(question, scope);
    const { convertQuestionToH5P } = await import('./h5pExportService.js');
    const runnable = convertQuestionToH5P(resolved, {});
    const safeTitle = materialImagePlainText(title || 'Material image question', 'Activity title', 200);
    return { library: 'H5P.MultiChoice 1.16', parameters: runnable.params,
      metadata: { title: safeTitle, mainLibrary: 'H5P.MultiChoice', language: 'en', license: 'U', embedTypes: ['iframe'],
        preloadedDependencies: [{ machineName: 'H5P.MultiChoice', majorVersion: 1, minorVersion: 16 },
          { machineName: 'H5P.Image', majorVersion: 1, minorVersion: 1 }] },
      packaging: { materialImageQuestion: { version: MATERIAL_IMAGE_NATIVE_DOCUMENT_VERSION, scopeKind, scopeId,
        receiptId: saved.receiptId, questionHash: materialImageQuestionIdentity(resolved), question: copy(resolved) } } };
  }
  async function materializeMaterialImageNativeDocument(document, scope = {}) {
    const reference = document?.packaging?.materialImageQuestion;
    if (reference?.version !== MATERIAL_IMAGE_NATIVE_DOCUMENT_VERSION || reference.scopeKind !== scope.scopeKind
      || reference.scopeId !== scope.scopeId || reference.receiptId !== reference.question?.content?.materialImage?.generationReceiptId
      || reference.questionHash !== materialImageQuestionIdentity(reference.question)
      || Object.keys(document.packaging).join(',') !== 'materialImageQuestion') fail('The native image question reference changed.');
    const rebuilt = await buildMaterialImageNativeDocument({ question: reference.question, ...scope, title: document.metadata?.title });
    if (materialImageDigest(rebuilt) !== materialImageDigest(document)) fail('The image question document changed after its visual review.');
    const saved = await readSnapshot({ ...scope, content: reference.question.content, question: reference.question });
    const path = rebuilt.parameters.media.type.params.file.path;
    return { ...copy(document), packaging: { ...copy(document.packaging), mediaAssets: [{ path, bytes: Buffer.from(saved.bytes),
      mime: saved.image.mime, sha256: saved.sha256, materialImageReceiptId: saved.receiptId, scopeKind: scope.scopeKind, scopeId: scope.scopeId }] } };
  }
  return { materializeMaterialImageQuestions, buildMaterialImageNativeDocument, materializeMaterialImageNativeDocument };
}
export const { materializeMaterialImageQuestions, buildMaterialImageNativeDocument,
  materializeMaterialImageNativeDocument } = createMaterialImageQuestionDocumentService();
