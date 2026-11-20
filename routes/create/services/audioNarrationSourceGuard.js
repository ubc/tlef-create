import { createHash } from 'node:crypto';
import Quiz from '../models/Quiz.js';
import { resolveAuthoringContext } from './authoring/authoringContext.js';
import { isMaterialReady } from '../utils/generationReadiness.js';

const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const digest = value => createHash('sha256').update(JSON.stringify(canonical(JSON.parse(JSON.stringify(value))))).digest('hex');
const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/u.test(value);
const sortedIds = values => [...values].map(String).sort();
const failure = () => Object.assign(new Error('The owned materials, learning objectives or plan changed. Review the current sources before generating Audio.'),
  { code: 'AUDIO_NARRATION_SOURCE_CHANGED', status: 409 });
function active(signal) { if (signal?.aborted) throw Object.assign(new Error('Audio generation was cancelled.'), { code: 'AUDIO_NARRATION_ABORTED', status: 499 }); }
function withSignal(invoke, signal) {
  active(signal);
  if (!signal) return Promise.resolve().then(invoke);
  return new Promise((resolve, reject) => {
    const abort = () => { try { active(signal); } catch (caught) { reject(caught); } };
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve().then(() => { active(signal); return invoke(); }).then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort));
  });
}
async function readOwnedSnapshot({ owner, quizId, materialIds, objectiveIds }) {
  const quiz = await Quiz.findOne({ _id: quizId, createdBy: owner })
    .select('createdBy folder materials learningObjectives questionRevision containerMode settings.planItems settings.deliveryTarget settings.targetFormat').lean();
  if (!quiz || materialIds.some(id => !quiz.materials.map(String).includes(id))
    || objectiveIds.some(id => !quiz.learningObjectives.map(String).includes(id))) throw failure();
  const context = await resolveAuthoringContext(owner, { courseId: String(quiz.folder), materialIds, objectiveIds });
  return { quiz, context };
}
function snapshotDigest(snapshot, scope) {
  const quiz = snapshot?.quiz, context = snapshot?.context;
  if (!quiz || String(quiz._id) !== scope.quizId || String(quiz.createdBy) !== scope.owner
    || !id(String(quiz.folder)) || String(context?.course?._id) !== String(quiz.folder)
    || String(context.course.instructor) !== scope.owner || !Array.isArray(quiz.materials) || !Array.isArray(quiz.learningObjectives)
    || !Array.isArray(context.materials) || !Array.isArray(context.objectives)
    || JSON.stringify(sortedIds(context.materials.map(item => item._id))) !== JSON.stringify(scope.materialIds)
    || JSON.stringify(sortedIds(context.objectives.map(item => item._id))) !== JSON.stringify(scope.objectiveIds)
    || context.materials.some(item => String(item.uploadedBy) !== scope.owner || String(item.folder) !== String(quiz.folder) || !isMaterialReady(item))
    || context.objectives.some(item => String(item.createdBy) !== scope.owner || String(item.quiz) !== scope.quizId)
    || scope.materialIds.some(id => !quiz.materials.map(String).includes(id))
    || scope.objectiveIds.some(id => !quiz.learningObjectives.map(String).includes(id))) throw failure();
  return digest({ version: 'audio-normal-source-v1', scope,
    quiz: { folder: String(quiz.folder), materialIds: sortedIds(quiz.materials), objectiveIds: sortedIds(quiz.learningObjectives),
      containerMode: quiz.containerMode, settings: quiz.settings || {} },
    materials: context.materials.map(item => ({ id: String(item._id), updatedAt: item.updatedAt?.toISOString?.() || item.updatedAt,
      name: item.name, checksum: item.checksum, contentHash: digest(String(item.content || '')), processingStatus: item.processingStatus }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    objectives: context.objectives.map(item => ({ id: String(item._id), updatedAt: item.updatedAt?.toISOString?.() || item.updatedAt,
      contentHash: digest({ text: item.text, subpoints: item.subpoints, metadataSubpoints: item.generationMetadata?.subpoints }) }))
      .sort((a, b) => a.id.localeCompare(b.id)) });
}

/** Capture before drafting; invoke guard immediately before and after speech,
 * and again at publication. Only opaque hashes cross the receipt boundary.
 * Caller-supplied excerpts and timestamps cannot establish current ownership. */
export function createAudioNarrationSourceGuard({ readSnapshot = readOwnedSnapshot } = {}) {
  return async function capture({ owner, quizId, materialIds = [], objectiveIds = [], assertActive, signal } = {}) {
    if (!id(owner) || !id(quizId) || typeof assertActive !== 'function'
      || ![materialIds, objectiveIds].every(values => Array.isArray(values) && values.length <= 20
        && values.every(id) && new Set(values).size === values.length) || objectiveIds.length > 8
      || signal !== undefined && !(signal instanceof AbortSignal)) throw failure();
    const scope = { owner, quizId, materialIds: sortedIds(materialIds), objectiveIds: sortedIds(objectiveIds) };
    const current = async () => {
      await withSignal(assertActive, signal); active(signal);
      const snapshot = await withSignal(() => readSnapshot(scope), signal);
      const fingerprint = snapshotDigest(snapshot, scope), questionRevision = snapshot.quiz.questionRevision || 0;
      if (!Number.isSafeInteger(questionRevision) || questionRevision < 0) throw failure();
      await withSignal(assertActive, signal); active(signal);
      return { fingerprint, questionRevision };
    };
    const captured = await current(), sourceContractSignature64 = captured.fingerprint;
    return { sourceContractSignature64, baseQuestionRevision: captured.questionRevision, guard: async () => {
      const latest = await current();
      if (latest.fingerprint !== sourceContractSignature64 || latest.questionRevision !== captured.questionRevision) throw failure();
      return true;
    } };
  };
}
export const captureAudioNarrationSourceGuard = createAudioNarrationSourceGuard();
