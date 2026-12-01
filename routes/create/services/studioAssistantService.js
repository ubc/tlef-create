import { updateTeachingRequirements, teachingRequirementsPrompt, reconcileQuestionCount } from './authoring/teachingRequirements.js';
import { authoringOperation } from './authoring/authoringOperations.js';
import { studioQuestionContainer } from './authoring/authoringActivityCapabilities.js';
import { AuthoringSession } from '../models/StudioAuthoring.js';
import crypto from 'node:crypto';
import { resolveAuthoringContext } from './authoring/authoringContext.js';
import { allowedObjectiveSourceReferences } from './authoring/authoringTaskContext.js';
import { canReviseAssistantPlan } from './authoring/assistantRecovery.js';
import mongoose from 'mongoose';
import Session from '../models/StudioAssistantSession.js';
import Folder from '../models/Folder.js';
import Material from '../models/Material.js';
import Quiz from '../models/Quiz.js';
import LearningObjective from '../models/LearningObjective.js';
import Question from '../models/Question.js';
import H5PContent from '../models/H5PContent.js';
import QuestionGenerationJob from '../models/QuestionGenerationJob.js';
import RejectedQuestionDraft from '../models/RejectedQuestionDraft.js';
import studioJobs from './studioGenerationJobs.js';
import questionJobs, { serializeQuestionJob } from './questionGenerationJobs.js';
import { withQuestionMutation } from './questionPublication.js';
import { isMaterialReady } from '../utils/generationReadiness.js';
import { getH5PTypeAdapter } from '../config/h5pTypeAdapterRegistry.js';
import { buildH5PSourceFingerprint, saveNativeH5PDocumentAndRecord } from './h5pEditorService.js';
import { buildNativeH5PDocument } from './h5pExportService.js';
import { getEditor, initializeLumi, getSystemUser, toLumiUser, finalizeContentOwnership } from './lumiService.js';
import { buildAssistantContext, proposeAssistantObjectives, proposeAssistantPlan,
  validateAssistantApproval, validateAssistantObjectives, fingerprintAssistantMaterials } from './studioAssistantPlanning.js';
import { buildMaterialTeachingBrief, normalizePlanningSources, teachingObjectiveInstruction } from './studioTeachingBrief.js';
import { needsQuestionTaskReallocation, assertQuestionTaskAllocation } from './studioQuestionTaskPlan.js';
import { runAssistantGeneration } from './studioAssistantGeneration.js';
import { generateCourseObjectives } from './authoring/courseObjectiveService.js';

const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail = (message, status = 409, code = 'STUDIO_ASSISTANT_CONFLICT') => { throw Object.assign(new Error(message), { status, code }); };
const objectId = value => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
const requestIdValid = value => typeof value === 'string' && /^[a-zA-Z0-9-]{16,80}$/.test(value);
const assistantRunId = (sessionId, phase, requestId) => `asst-${sessionId}-${digest({ phase, requestId }).slice(0, 40)}`;
function matchesAssistantRun(session, phase, requestId) {
  if (session.phase !== phase) return false;
  if (session.currentJobId === assistantRunId(session._id, phase, requestId)) return true;
  // Older UUID receipts encoded the exact request ID. Keep replay recovery for
  // those IDs, but do not treat a truncated long-ID prefix as proof of identity.
  return requestId.length <= 40 && session.currentJobId === `asst-${session._id}-${requestId}`;
}
const event = (stage, message) => ({ stage, message, createdAt: new Date() });
const sourceChanged = () => fail('The course materials or learning object changed. Start a new assistant task to review an updated plan. Existing work is preserved.', 409, 'STUDIO_ASSISTANT_SOURCE_CHANGED');
const loadQuiz = (id, owner) => Quiz.findOne({ _id: id, createdBy: owner }).populate('learningObjectives').populate('questions');
const quizFingerprint = quiz => digest({ content: buildH5PSourceFingerprint(quiz), materials: quiz.materials.map(material => String(material._id || material)), settings: quiz.settings });
const settingsSignature = settings => digest(Object.entries(settings?.toObject?.() || settings || {}).sort(([a], [b]) => a.localeCompare(b)));
function assertCompatibleQuiz(quiz, targetFormat) {
  if ((quiz.questions || []).some(question => !getH5PTypeAdapter(question?.type)?.containers?.includes(targetFormat))) {
    fail('This learning object contains questions incompatible with the requested layout. Choose a compatible learning object or create a new one.',
      400, 'ASSISTANT_CONTAINER_INCOMPATIBLE');
  }
}
const safeError = error => {
  const safe = /^(?:STUDIO_ASSISTANT_|H5P_ASSISTANT_|H5P_AI_|QUESTION_EDIT_)/.test(error?.code || '')
    || ['MATERIALS_NOT_READY', 'NOT_FOUND', 'H5P_EDITOR_NOT_READY', 'ASSISTANT_QUESTION_BATCH_FAILED',
      'ASSISTANT_CONTAINER_INCOMPATIBLE', 'ASSISTANT_MATERIALS_CHANGED', 'ASSISTANT_OBJECTIVES_CHANGED',
      'ASSISTANT_PLAN_INVALID', 'GENERATION_SNAPSHOT_CHANGED', 'GENERATION_INTERRUPTED', 'REQUEST_ID_CONFLICT', 'MODEL_SERVICE_LIMIT_REACHED'].includes(error?.code);
  return {
    error: safe ? error.message : 'This step could not finish. Check your model/key and materials, then explicitly retry. Existing course questions are preserved.',
    errorCode: safe ? error.code : 'STUDIO_ASSISTANT_FAILED'
  };
};

export function serializeAssistantSession(session) {
  return {
    id: String(session._id), requestId: session.requestId, courseId: String(session.courseId),
    quizId: String(session.quizId), quizName: session.quizName, materialIds: session.materialIds.map(String),
    teachingRequirements: session.teachingRequirements, teachingBrief: session.teachingBrief || null,
    targetFormat: session.targetFormat,
    workflowTarget: session.workflowTarget || 'questions', instructions: session.instructions, promptBased: session.promptBased === true, revision: session.revision, status: session.status, phase: session.phase,
    objectives: session.objectives, plan: session.plan, outputs: session.outputs, events: session.events,
    error: session.error, errorCode: session.errorCode, currentJobId: session.currentJobId,
    approvedAt: session.approvedAt, createdAt: session.createdAt, updatedAt: session.updatedAt
  };
}

async function ownedMaterials(session) {
  if (!await Folder.exists({ _id: session.courseId, instructor: session.owner })) fail('Course not found.', 404, 'NOT_FOUND');
  const materials = await Material.find({ _id: { $in: session.materialIds }, folder: session.courseId, uploadedBy: session.owner });
  if (materials.length !== session.materialIds.length) fail('Selected materials are no longer available in this course.', 409, 'STUDIO_ASSISTANT_SOURCE_CHANGED');
  if (materials.some(material => !isMaterialReady(material))) fail('Wait for all selected materials to finish processing, or retry failed materials.', 409, 'MATERIALS_NOT_READY');
  return materials;
}

async function assertSources(session) {
  const materials = await ownedMaterials(session);
  if (session.materialSignature && fingerprintAssistantMaterials(materials) !== session.materialSignature) sourceChanged();
  if (!await Quiz.exists({ _id: session.quizId, createdBy: session.owner, folder: session.courseId })) fail('Learning object not found.', 404, 'NOT_FOUND');
  return materials;
}

async function ownedSession(owner, id) {
  if (!objectId(id)) fail('Assistant task not found.', 404, 'NOT_FOUND');
  const session = await Session.findOne({ _id: id, owner });
  if (!session) fail('Assistant task not found.', 404, 'NOT_FOUND');
  return session;
}

async function ensureQuiz(session) {
  let quiz = await loadQuiz(session.quizId, session.owner);
  if (!quiz && session.createdQuiz) {
    await Quiz.updateOne({ _id: session.quizId }, { $setOnInsert: {
      name: session.quizName, folder: session.courseId, createdBy: session.owner,
      materials: session.materialIds, status: 'materials-assigned', 'progress.materialsAssigned': session.materialIds.length > 0
    } }, { upsert: true, runValidators: true, setDefaultsOnInsert: true });
    quiz = await loadQuiz(session.quizId, session.owner);
  }
  if (!quiz || String(quiz.folder) !== String(session.courseId)) fail('Learning object not found in this course.', 404, 'NOT_FOUND');
  assertCompatibleQuiz(quiz, session.targetFormat);
  await Folder.updateOne({ _id: session.courseId, instructor: session.owner }, { $addToSet: { quizzes: session.quizId }, $set: { 'stats.lastActivity': new Date() } });
  await Folder.updateOne({ _id: session.courseId, instructor: session.owner }, { $set: {
    'stats.totalQuizzes': await Quiz.countDocuments({ folder: session.courseId, createdBy: session.owner })
  } });
  const sameMaterials = current => digest(current.materials.map(String).sort()) === digest(session.materialIds.map(String).sort());
  const rejectChangedSavedScope = current => {
    if (!sameMaterials(current) && current.questions.length) fail('This learning object already has saved questions. Start a new task and create a new Learning Object to use different materials.', 409, 'STUDIO_ASSISTANT_MATERIAL_SCOPE');
  };
  rejectChangedSavedScope(quiz);
  if (!sameMaterials(quiz)) await withQuestionMutation(Quiz, quiz._id, session.owner, async mutation => {
    const current = await loadQuiz(session.quizId, session.owner);
    if (!current || String(current.folder) !== String(session.courseId)) sourceChanged();
    rejectChangedSavedScope(current);
    if (!sameMaterials(current)) await mutation.writeQuiz({ $set: { materials: session.materialIds,
      'progress.materialsAssigned': session.materialIds.length > 0, 'progress.planGenerated': false, 'progress.planApproved': false } });
  });
  return loadQuiz(session.quizId, session.owner);
}

// New objectives are staged first and published by one Quiz manifest update.
// Existing objectives referenced by questions retain their identity and text.
async function saveBlueprint(session, proposed, expectedFingerprint, assertActive = async () => {}, { objectivesOnly = false, objectiveEditReceipt } = {}) {
  const normalized = objectivesOnly ? { objectives: validateAssistantObjectives(proposed.objectives, session.sources), plan: [] }
    : validateAssistantApproval(proposed, undefined, session.sources, session.targetFormat);
  const original = await loadQuiz(session.quizId, session.owner);
  if (!original || (expectedFingerprint && quizFingerprint(original) !== expectedFingerprint)) sourceChanged();
  assertCompatibleQuiz(original, session.targetFormat);
  const existing = new Map(original.learningObjectives.map(objective => [String(objective._id), objective]));
  const referenced = new Set(original.questions.map(question => String(question.learningObjective || '')));
  for (const id of referenced) {
    const before = existing.get(id);
    if (before && !normalized.objectives.some(objective => objective.id === id && objective.text === before.text)) {
      fail('An objective already used by course questions must be edited in Learning Objectives. Keep it here or start a new learning object.', 409, 'STUDIO_ASSISTANT_OBJECTIVE_IN_USE');
    }
  }
  const candidates = [];
  const mapping = new Map();
  const objectives = [];
  for (const objective of normalized.objectives) {
    const previous = existing.get(objective.id);
    if (previous && previous.text === objective.text) {
      mapping.set(objective.id, String(previous._id));
      objectives.push({ ...objective, id: String(previous._id), sourceReferences: allowedObjectiveSourceReferences(previous.generationMetadata?.sourceReferences, session.materialIds) });
    } else {
      const candidate = new LearningObjective({ quiz: session.quizId, createdBy: session.owner,
        text: objective.text, order: objectives.length, generatedFrom: session.materialIds,
        generationMetadata: { ...(session.objectives?.find(item => item.id === objective.id)?.metadata || previous?.generationMetadata?.toObject?.() || previous?.generationMetadata || {}),
          isAIGenerated: true, sourceReferences: objective.sourceReferences, generationPrompt: 'Studio assistant approved teaching brief' }
      });
      await candidate.validate(); candidates.push(candidate); mapping.set(objective.id, String(candidate._id));
      objectives.push({ ...objective, id: String(candidate._id) });
    }
  }
  const plan = normalized.plan.map(row => ({ ...row, objectiveIds: row.objectiveIds.map(id => mapping.get(id)) }));
  // Keep staged objectives if publication has an uncertain database outcome.
  // A delayed successful manifest write must never reference deleted records.
    for (const candidate of candidates) { await assertActive(); await candidate.save(); }
    await withQuestionMutation(Quiz, session.quizId, session.owner, async mutation => {
      await assertActive();
      const current = await loadQuiz(session.quizId, session.owner);
      if (quizFingerprint(current) !== quizFingerprint(original)) sourceChanged();
      await mutation.writeQuiz({ $set: {
        learningObjectives: objectives.map(objective => new mongoose.Types.ObjectId(objective.id)),
        ...(objectiveEditReceipt ? { objectiveEditReceipt: { ...objectiveEditReceipt, objectives, plan,
          contentFingerprint: buildH5PSourceFingerprint({ ...original.toObject(), learningObjectives: objectives.map(objective => ({ _id: objective.id, text: objective.text, order: objectives.indexOf(objective) })) }),
          settingsSignature: settingsSignature({ ...original.settings.toObject(), planMode: 'ai-auto', deliveryTarget: 'h5p-package', targetFormat: session.targetFormat, planItems: [] }) } } : {}),
        'settings.planMode': 'ai-auto', 'settings.deliveryTarget': 'h5p-package', 'settings.targetFormat': session.targetFormat,
        'settings.planItems': plan.map(row => ({ type: row.questionType, learningObjective: row.objectiveIds[0], count: row.count,
          customPrompt: row.instructions || '', difficulty: row.difficulty || 'moderate', pedagogicalIntent: 'support',
          ...(row.questionTasks ? { questionTasks: row.questionTasks } : {}),
          selectionMode: 'single', useCustomPromptOnly: session.promptBased === true, rationale: row.title })),
        'progress.objectivesSet': true, 'progress.planGenerated': !objectivesOnly, 'progress.planApproved': false,
        ...(current.questions.length ? {} : { status: objectivesOnly ? 'objectives-set' : 'plan-generated' })
      } });
    });
    const teachingBrief = session.teachingBrief ? { ...(session.teachingBrief.toObject?.() || session.teachingBrief),
      objectives: objectives.map(objective => {
        const references = normalizePlanningSources(objective.sourceReferences || []).filter(source => source.excerpt?.trim());
        return { id: objective.id, text: objective.text, sourceIds: references.map(source => source.id).slice(0, 16),
          grounding: references.length ? 'material-grounded' : 'instructor-brief' };
      }) } : undefined;
    return { objectives, plan, ...(teachingBrief ? { teachingBrief } : {}), quizFingerprint: quizFingerprint(await loadQuiz(session.quizId, session.owner)) };
}

async function patchActive(session, values, nextEvent) {
  const result = await Session.findOneAndUpdate({ _id: session._id, owner: session.owner,
    currentJobId: session.currentJobId, status: { $in: ['planning', 'generating'] } }, {
    $set: values, ...(nextEvent ? { $push: { events: { $each: [nextEvent], $slice: -80 } } } : {})
  }, { new: true });
  if (!result) fail('This assistant attempt is no longer active.', 409, 'H5P_AI_INTERRUPTED');
  return result;
}

async function planSession(session, assertActive) {
  await assertActive();
  const materials = await ownedMaterials(session);
  const quiz = await ensureQuiz(session);
  const before = quizFingerprint(quiz);
  await patchActive(session, {}, event('materials', materials.length ? 'Reading the selected course materials and their source evidence.' : 'Developing the teaching idea from your brief. No source materials attached.'));
  const context = materials.length ? await authoringOperation('retrieve_materials', 'Read selected course evidence', () => buildAssistantContext(materials, { userId: String(session.owner) })) : { context: 'Brainstorming specification from the instructor brief. No course material evidence is available. Do not invent citations.', sources: [], materialFingerprint: 'prompt-only' };
  await assertActive();
  const selectedContext = await resolveAuthoringContext(String(session.owner), { courseId: String(session.courseId), objectiveIds: (session.objectiveIds || []).map(String) });
  const selectedObjectives = session.objectiveIds?.length ? selectedContext.objectives : quiz.learningObjectives;
  const reused = selectedObjectives.map(objective => ({ id: String(objective._id), text: objective.text,
    sourceReferences: allowedObjectiveSourceReferences(objective.generationMetadata?.sourceReferences, session.materialIds) }));
  const staged = !reused.length && session.objectives.length && session.materialSignature === fingerprintAssistantMaterials(materials)
    ? validateAssistantObjectives(session.objectives, session.sources) : [];
  const sources = [...context.sources, ...reused.flatMap(objective => objective.sourceReferences), ...staged.flatMap(objective => objective.sourceReferences || [])];
  session = await patchActive(session, { sources, materialSignature: fingerprintAssistantMaterials(materials), materialFingerprint: context.materialFingerprint },
    event('objectives', reused.length ? 'Reusing the learning objectives already saved in this learning object.' : session.promptBased ? 'Brainstorming learning objectives from the teaching brief.' : 'Drafting learning objectives from the selected materials.'));
  const objectives = reused.length ? reused : staged.length ? staged : session.canonicalObjectives
    ? await authoringOperation('propose_objectives', 'Generate evidence-linked learning objectives', () => generateCourseObjectives({ materials, quiz, owner: String(session.owner), instructions: `${session.instructions}\n\n${teachingObjectiveInstruction}` }))
    : await authoringOperation('propose_objectives', 'Brainstorm observable learning objectives', () => proposeAssistantObjectives({ instructions: session.instructions, context: context.context, sources, userId: String(session.owner), promptBased: session.promptBased }));
  // Canonical LO generation may cite inventory chunks outside the small chat
  // sample. These references came from the server-owned generation pipeline.
  if (session.canonicalObjectives) sources.push(...allowedObjectiveSourceReferences(objectives.flatMap(objective => objective.sourceReferences || []), session.materialIds));
  session.objectives = objectives;
  session.sources = normalizePlanningSources(sources);
  await assertActive();
  const teachingBrief = await authoringOperation('classify_materials', 'Classify materials and summarize teaching goals', async () => buildMaterialTeachingBrief({ materials, objectives,
    sources: session.sources, instructions: session.instructions, teachingRequirements: session.teachingRequirements, userId: String(session.owner) }));
  session = await patchActive(session, { objectives, sources: session.sources, teachingBrief },
    event('objectives-ready', 'Learning objectives and the teaching overview are ready to inspect.'));
  if (session.workflowTarget === 'objectives') {
    await assertActive(); await assertSources(session);
    const saved = await authoringOperation('save_objectives', 'Save learning objectives', () => saveBlueprint(session, { objectives }, before, assertActive, { objectivesOnly: true }));
    await patchActive(session, { ...saved, status: 'objectives_ready', error: '', errorCode: '' },
      event('objectives-completed', 'Your requested learning objectives are saved. Question planning and generation have not started.'));
    return;
  }
  await patchActive(session, {}, event('plan', 'Recommending question types and quantities for the learning objectives.'));
  const proposed = await authoringOperation('propose_plan', 'Plan distinct question tasks', () => proposeAssistantPlan({ instructions: `${session.instructions}\n${teachingRequirementsPrompt(session.teachingRequirements)}`, objectives,
    context: context.context, sources: session.sources, teachingBrief, userId: String(session.owner), onTeachingBrief: async value => {
      await assertActive(); session = await patchActive(session, { teachingBrief: value }, event('teaching-overview', 'Updated the teaching overview from the selected material evidence.'));
    }, targetFormat: session.targetFormat, targetQuestionCount: session.teachingRequirements?.fields?.questionCount?.value,
    targetQuestionTypeCount: session.teachingRequirements?.fields?.questionTypeCount?.value,
    onCountMismatch: async mismatch => {
      await Session.updateOne({ _id: session._id, owner: session.owner, currentJobId: session.currentJobId },
        { $set: { planningProposal: { attempt: mismatch.attempt, targetCount: mismatch.targetCount, actualCount: mismatch.actualCount, plan: mismatch.plan } } });
      await assertActive(); await patchActive(session, {}, event('plan-count-check',
      `The proposed total was ${mismatch.actualCount}; rebuilding distinct question tasks for the confirmed ${mismatch.targetCount} questions.`)); }
  }));
  const plan = proposed.some(row => row.questionTasks) ? proposed : reconcileQuestionCount(proposed, session.teachingRequirements);
  await assertActive(); await assertSources(session);
  const saved = await authoringOperation('save_plan', 'Save objectives and the proposed question plan', () => saveBlueprint(session, { objectives, plan }, before, assertActive));
  await patchActive(session, { ...saved, status: 'awaiting_approval', error: '', errorCode: '' },
    event('approval', session.continueAfterPlan
      ? 'Learning objectives and the question plan are saved. Starting question generation.'
      : 'Learning objectives and the blueprint are saved in your course. Review or edit them, then approve question generation.'));
}

async function saveFinalContent(session, user, document, quiz, assertActive) {
  const existing = await H5PContent.findOne({ owner: session.owner, assistantSessionId: session._id });
  if (existing) return existing;
  // Right after a server start the shared H5P runtime may still be booting;
  // wait for that same initialization instead of failing checked questions.
  if (!getEditor()) await initializeLumi().catch(() => null);
  const editor = getEditor();
  if (!editor) fail('The H5P editor is still starting. Retry to prepare the saved questions for Studio.', 503, 'H5P_EDITOR_NOT_READY');
  await H5PContent.init(); await assertActive();
  try {
    const saved = await saveNativeH5PDocumentAndRecord({ editor, document, user: toLumiUser(user), cleanupUser: getSystemUser(),
      createRecord: async result => {
        await assertActive();
        return H5PContent.create({ owner: session.owner, folder: session.courseId, quiz: session.quizId,
          assistantSessionId: session._id, lumiContentId: result.id, title: document.metadata.title,
          mainLibrary: document.library.split(' ')[0], source: 'generated', status: 'draft',
          sourceFingerprint: buildH5PSourceFingerprint(quiz), sourceQuizUpdatedAt: quiz.updatedAt });
      }
    });
    finalizeContentOwnership(saved.result.id);
    return saved.record;
  } catch (error) {
    if (error.code === 11000) {
      const record = await H5PContent.findOne({ owner: session.owner, assistantSessionId: session._id });
      if (record) return record;
    }
    throw error;
  }
}

async function generateSession(session, user, assertActive) {
  await assertSources(session); await assertActive();
  await patchActive(session, {}, event('generating', `${session.promptBased ? 'Generating questions from your teaching brief' : 'Retrieving evidence and generating questions'}, then checking feedback. A rejected draft gets one automatic rework; checked questions remain usable even if another item fails.`));
  const result = await runAssistantGeneration({ user, quizId: String(session.quizId), requestId: session.questionJobRequestId, promptBased: session.promptBased === true,
    targetFormat: session.targetFormat,
    retryFromRequestId: session.questionJobRetryFromRequestId,
    materialIds: session.materialIds.map(String), trustedSources: session.sources || [],
    assertQuizSnapshot: quiz => { if (quizFingerprint(quiz) !== session.quizFingerprint) sourceChanged(); },
    assertActive: async () => { await assertActive(); await assertSources(session); },
    onProgress: async progress => {
      await assertActive();
      const activeItems = progress.items.filter(item => item.status === 'generating');
      const tools = { retrieve_evidence: 'Retrieve source evidence', generate_and_review: 'Generate question and run checks', rework_and_review: 'Rework rejected question and review again' };
      const detail = activeItems.map(item => `Question ${item.index + 1}: ${tools[item.phase] || 'Generate question'}`).join(' · ');
      await patchActive(session, {}, event(progress.stage || 'generating', `${progress.readyCount}/${progress.totalQuestions} checked. ${detail || progress.message || 'Saving checked results.'}`));
    }
  });
  await assertActive();
  if (result.job.status === 'partial') {
    await patchActive(session, { quizFingerprint: quizFingerprint(result.quiz) });
    throw Object.assign(new Error(`${result.job.completedQuestions} of ${result.job.totalQuestions} checked questions are saved in the course and available in Question set preview. The remaining questions still need attention after automatic rework. Resume task retries only unfinished items and may use additional AI credits.`), { code: 'ASSISTANT_QUESTION_BATCH_FAILED' });
  }
  await patchActive(session, {}, event('studio', 'Questions are saved in the course. Preparing the official H5P editor draft.'));
  const content = await authoringOperation('package_h5p', 'Create the H5P activity', () => saveFinalContent(session, user, result.document, result.quiz, assertActive));
  await patchActive(session, { status: 'completed', error: '', errorCode: '', outputs: [{
    contentId: content.lumiContentId, title: content.title, planItemId: 'approved-plan', index: 0
  }] }, event('completed', 'The course questions and Studio draft are ready. Open the official editor to continue editing.'));
}

// A background caller passes waitForSlot ({ assertActive }) to queue behind
// the owner's other running Studio generation instead of failing as busy.
const MAX_SLOT_RACES = 5;
async function launch(session, user, phase, requestId, { waitForSlot } = {}) {
  if (!requestIdValid(requestId)) fail('A valid request ID is required.', 400, 'VALIDATION_ERROR');
  const runId = assistantRunId(session._id, phase, requestId);
  for (let race = 0; ; race++) {
    if (waitForSlot) await studioJobs.waitForSlot(String(session.owner), waitForSlot);
    const claimed = await Session.findOneAndUpdate({ _id: session._id, owner: session.owner, revision: session.revision,
      status: session.status, currentJobId: session.currentJobId || { $exists: false } }, {
      $set: { status: phase, phase, currentJobId: runId, error: '', errorCode: '' }, $inc: { revision: 1, attempt: 1 }
    }, { new: true });
    if (!claimed) fail('This task changed in another tab. Reload the saved task before continuing.');
    try {
      await startJob(claimed, user, phase, runId);
      break;
    } catch (error) {
      if (!['H5P_AI_BUSY', 'H5P_AI_RATE_LIMIT'].includes(error.code)) throw error;
      if (!waitForSlot || race >= MAX_SLOT_RACES) {
        await Session.updateOne({ _id: claimed._id, currentJobId: runId, status: phase }, { $set: { status: 'failed', ...safeError(error) } });
        throw error;
      }
      // Another generation won the slot between the wait and the claim. Undo
      // only this claim so the next attempt starts from the same saved state.
      const restored = await Session.findOneAndUpdate({ _id: claimed._id, owner: claimed.owner, currentJobId: runId, status: phase }, {
        $set: { status: session.status, phase: session.phase, error: session.error || '', errorCode: session.errorCode || '',
          ...(session.currentJobId ? { currentJobId: session.currentJobId } : {}) },
        ...(session.currentJobId ? {} : { $unset: { currentJobId: '' } }), $inc: { attempt: -1 }
      }, { new: true });
      if (!restored) throw error;
      session = restored;
    }
  }
  return readAssistantSession(String(session.owner), String(session._id));
}

async function startJob(claimed, user, phase, runId) {
  try {
    await studioJobs.start(String(claimed.owner), runId, async checkJob => {
      const active = async () => {
        await checkJob();
        if (!await Session.exists({ _id: claimed._id, owner: claimed.owner, currentJobId: runId, status: phase })) fail('This assistant attempt is no longer active.', 409, 'H5P_AI_INTERRUPTED');
      };
      try {
        if (phase === 'planning') await planSession(claimed, active);
        else await generateSession(claimed, user, active);
        return undefined;
      } catch (error) {
        await Session.updateOne({ _id: claimed._id, currentJobId: runId, status: phase }, {
          $set: { status: error.code === 'H5P_AI_INTERRUPTED' ? 'interrupted' : 'failed', ...safeError(error) },
          $push: { events: { $each: [event('error', safeError(error).error)], $slice: -80 } }
        });
        throw error;
      }
    });
  } catch (error) {
    // A lost slot or rate-window race is left to launch, which restores the previous state.
    if (!['H5P_AI_BUSY', 'H5P_AI_RATE_LIMIT'].includes(error.code)) {
      await Session.updateOne({ _id: claimed._id, currentJobId: runId, status: phase }, { $set: { status: 'failed', ...safeError(error) } });
    }
    throw error;
  }
}

export async function readAssistantSession(owner, id) {
  let session = await ownedSession(owner, id);
  if (['planning', 'generating'].includes(session.status)) {
    const job = session.currentJobId ? await studioJobs.get(owner, session.currentJobId) : null;
    if ((job && ['failed', 'interrupted'].includes(job.status))
      || ((!job || job.status === 'succeeded') && Date.now() - +session.updatedAt > 120000)) {
      await Session.updateOne({ _id: session._id, currentJobId: session.currentJobId, status: session.status }, { $set: {
        status: 'interrupted', error: 'This task was interrupted. Review the saved progress and explicitly retry to continue.', errorCode: 'H5P_AI_INTERRUPTED'
      } });
      session = await ownedSession(owner, id);
    }
  }
  const value = serializeAssistantSession(session);
  if (session.questionJobRequestId) {
    const job = await questionJobs.get(owner, session.questionJobRequestId);
    if (job && String(job.quiz) === String(session.quizId)) {
      const serialized = serializeQuestionJob(job);
      value.generation = { ...serialized, totalQuestions: job.items.length, readyCount: job.items.filter(item => item.status === 'ready').length };
      const rejected = await RejectedQuestionDraft.find({ owner, quiz: session.quizId, job: job._id,
        index: { $in: job.items.filter(item => item.status === 'failed').map(item => item.index) }
      }).select('index questionText correctAnswer options issues reason calculationCheck contentSummary reviewSummary novelty').lean();
      value.generation.items = value.generation.items.map(item => {
        const draft = rejected.find(entry => entry.index === item.index);
        return draft ? { ...item, review: { questionText: draft.questionText, correctAnswer: draft.correctAnswer,
          options: draft.options, issues: draft.issues, calculationCheck: draft.calculationCheck,
          contentSummary: draft.contentSummary, reviewSummary: draft.reviewSummary, novelty: draft.novelty } } : item;
      });
      const checked = await Question.find({ _id: { $in: job.items.filter(item => item.status === 'ready').map(item => item.savedQuestionId) },
        quiz: session.quizId, createdBy: owner, generationJob: job._id }).select('questionText type explanation generationMetadata.sourceReferences generationMetadata.reviewSummary generationMetadata.reviewFlags').lean();
      value.generation.questions = job.items.filter(item => item.status === 'ready').flatMap(item => {
        const question = checked.find(entry => String(entry._id) === String(item.savedQuestionId));
        return question ? [{ id: String(question._id), index: item.index + 1, type: question.type, text: question.questionText,
          explanation: question.explanation, sourceReferences: question.generationMetadata?.sourceReferences || [],
          reviewSummary: question.generationMetadata?.reviewSummary,
          ...(question.generationMetadata?.reviewFlags?.issues?.length ? { reviewFlags: question.generationMetadata.reviewFlags } : {}) }] : [];
      });
      value.previewVersion = value.generation.readyCount;
    }
  }
  return value;
}

export async function listAssistantSessions(owner) {
  const sessions = await Session.find({ owner }).sort({ updatedAt: -1 }).limit(30);
  return sessions.map(serializeAssistantSession);
}

export async function createAssistantSession(user, body, internal = {}) {
  const owner = String(user.id);
  if (!requestIdValid(body.requestId) || !objectId(body.courseId) || (body.quizId && !objectId(body.quizId))
    || !Array.isArray(body.materialIds) || (!body.materialIds.length && body.promptBased !== true) || body.materialIds.length > 20
    || body.materialIds.some(id => !objectId(id)) || new Set(body.materialIds).size !== body.materialIds.length
    || typeof body.instructions !== 'string' || body.instructions.trim().length < 10 || body.instructions.length > 12000) {
    fail('Describe the task in 10–12,000 characters and choose up to 20 processed materials, or use prompt-only brainstorming.', 400, 'VALIDATION_ERROR');
  }
  await resolveAuthoringContext(owner, { courseId: body.courseId, materialIds: body.materialIds, objectiveIds: body.objectiveIds || [] });
  const workflowTarget = internal.workflowTarget === 'objectives' ? 'objectives' : 'questions';
  const teachingRequirements = internal.teachingRequirements || updateTeachingRequirements(null, body.instructions, body.requestId);
  const targetFormat = studioQuestionContainer(teachingRequirements.fields?.container?.value);
  const requestHash = digest({ ...(workflowTarget === 'objectives' ? { workflowTarget } : {}), ...(targetFormat !== 'column' ? { targetFormat } : {}), ...(body.promptBased ? { promptBased: true } : {}), ...((body.objectiveIds || []).length ? { objectiveIds: [...body.objectiveIds].sort() } : {}), courseId: body.courseId, quizId: body.quizId || null, materialIds: [...body.materialIds].sort(), instructions: body.instructions.trim() });
  const previous = await Session.findOne({ owner, requestId: body.requestId });
  if (previous) {
    if (previous.requestHash !== requestHash) fail('This request ID belongs to different instructions.', 409, 'REQUEST_ID_CONFLICT');
    return readAssistantSession(owner, String(previous._id));
  }
  const draft = { owner, courseId: body.courseId, materialIds: body.materialIds };
  await ownedMaterials(draft);
  // Queue before the planning record exists, so it never sits unclaimed.
  if (internal.waitForSlot) await studioJobs.waitForSlot(owner, internal.waitForSlot);
  const existingQuiz = body.quizId ? await loadQuiz(body.quizId, owner) : null;
  if (body.quizId && (!existingQuiz || String(existingQuiz.folder) !== body.courseId)) fail('Learning object not found in this course.', 404, 'NOT_FOUND');
  if (existingQuiz) assertCompatibleQuiz(existingQuiz, targetFormat);
  const id = new mongoose.Types.ObjectId();
  await Session.init();
  let session;
  try {
    session = await Session.create({ ...draft, _id: id, requestId: body.requestId, requestHash,
      quizId: existingQuiz?._id || new mongoose.Types.ObjectId(), createdQuiz: !existingQuiz,
      quizName: existingQuiz?.name || `Studio learning object ${String(id).slice(-6)}`,
      teachingRequirements, workflowTarget, targetFormat, continueAfterPlan: internal.continueAfterPlan === true,
      instructions: body.instructions.trim(), promptBased: body.promptBased === true && !body.materialIds.length, objectiveIds: body.objectiveIds || [], canonicalObjectives: body.canonicalObjectives === true,
      status: 'planning', phase: 'planning', events: [event('started', 'Preparing the course workspace.')] });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const duplicate = await Session.findOne({ owner, requestId: body.requestId });
    if (!duplicate || duplicate.requestHash !== requestHash) fail('This request ID belongs to different instructions.', 409, 'REQUEST_ID_CONFLICT');
    return readAssistantSession(owner, String(duplicate._id));
  }
  await ensureQuiz(session);
  return launch(session, user, 'planning', body.requestId, { waitForSlot: internal.waitForSlot });
}

export async function updateAssistantPlan(user, id, body, internal = {}) {
  const session = await ownedSession(String(user.id), id);
  if (!canReviseAssistantPlan(session) || session.revision !== body.revision) fail('Reload the current plan before saving.');
  await assertSources(session);
  if (session.status === 'failed') {
    const job = session.questionJobRequestId ? await questionJobs.get(String(user.id), session.questionJobRequestId) : null;
    if (!job || job.active || !['failed', 'partial'].includes(job.status) || String(job.quiz) !== String(session.quizId)) {
      fail('Only a stopped question batch can return to plan editing. Check task status first.');
    }
  }
  // Reserve this edit before changing the shared learning object. Approval and
  // concurrent saves cannot run against the previous plan while it is saving.
  const reserved = await Session.findOneAndUpdate({ _id: session._id, owner: session.owner, revision: body.revision, status: session.status }, {
    $set: { status: 'planning' }, $inc: { revision: 1 }
  }, { new: true });
  if (!reserved) fail('This plan is already being changed. Reload it before continuing.');
  try {
    if (needsQuestionTaskReallocation(body.plan)) {
      // Validate the instructor's allocation without treating stale task text as
      // a newly approved per-question plan. The model must rebuild distinct tasks.
      const requested = { ...body, plan: body.plan.map(({ questionTasks, ...row }) => row) };
      validateAssistantApproval(requested, undefined, session.sources, session.targetFormat);
      const materials = await ownedMaterials(reserved);
      const context = materials.length ? await buildAssistantContext(materials, { userId: String(session.owner) })
        : { context: 'Brainstorming from the saved teaching brief. No source materials were supplied.' };
      const targetCount = body.plan.reduce((sum, row) => sum + row.count, 0);
      const rebuilt = await authoringOperation('rebuild_question_tasks', 'Rebuild the edited question allocation',
        () => proposeAssistantPlan({ instructions: session.instructions, objectives: body.objectives,
          sources: session.sources, context: context.context, teachingBrief: session.teachingBrief, userId: String(session.owner),
          currentPlan: requested.plan, targetFormat: session.targetFormat, targetQuestionCount: targetCount,
          revisionRequest: `Use exactly this instructor-edited allocation, in the same row order, without changing objectives, types, difficulty or counts. Rebuild every distinct per-question task. ${JSON.stringify(requested.plan)}` }));
      body = { ...body, plan: assertQuestionTaskAllocation(requested.plan, rebuilt) };
    }
    validateAssistantApproval(body, undefined, session.sources, session.targetFormat);
    const total = (body.plan || []).reduce((n, row) => n + row.count, 0);
    const spec = internal.teachingRequirements || updateTeachingRequirements(session.teachingRequirements, `${total} questions`, `plan-edit-${reserved.revision}`);
    if (!internal.teachingRequirements && spec.fields?.questionCount) spec.fields.questionCount.source = 'plan-edit';
    if (spec.countIssue || reconcileQuestionCount(body.plan, spec).some((row, i) => row.count !== body.plan[i].count)) fail('The plan does not match the saved question count.', 422, 'STUDIO_ASSISTANT_REQUIREMENTS');
    const saved = await saveBlueprint(reserved, body, session.quizFingerprint);
    saved.teachingRequirements = spec;
    await AuthoringSession.updateOne({ assistantId: session._id, owner: session.owner }, { $set: { teachingRequirements: spec } });
    await Session.updateOne({ _id: session._id, revision: reserved.revision, status: 'planning' }, { $set: { ...saved, status: 'awaiting_approval', error: '', errorCode: null },
      $unset: { approvedAt: '', approvedRevision: '', approvedPlanHash: '', questionJobRequestId: '', questionJobRetryFromRequestId: '' } });
  } catch (error) {
    await Session.updateOne({ _id: session._id, revision: reserved.revision, status: 'planning' }, { $set: { status: session.status } });
    throw error;
  }
  return readAssistantSession(String(user.id), id);
}

export async function updateAssistantObjectives(user, id, body) {
  const session = await ownedSession(String(user.id), id);
  if (!requestIdValid(body.requestId)) fail('A valid edit request ID is required.', 400, 'VALIDATION_ERROR');
  const editHash = digest({ objectives: body.objectives.map(({ id: objectiveId, text }) => ({ id: objectiveId, text })).sort((a, b) => a.id.localeCompare(b.id)) });
  if (session.objectiveEditReceipt?.requestId === body.requestId) {
    if (session.objectiveEditReceipt.hash !== editHash) fail('This request ID belongs to different objective edits.', 409, 'REQUEST_ID_CONFLICT');
    return readAssistantSession(String(user.id), id);
  }
  const materials = await assertSources(session);
  const quiz = await loadQuiz(session.quizId, session.owner);
  const receipt = quiz.objectiveEditReceipt?.requestId === body.requestId ? quiz.objectiveEditReceipt : null;
  if (receipt && receipt.hash !== editHash) fail('This request ID belongs to different objective edits.', 409, 'REQUEST_ID_CONFLICT');
  const finish = async (reserved, saved) => {
    const teachingBrief = buildMaterialTeachingBrief({ materials, objectives: saved.objectives, sources: reserved.sources,
      instructions: reserved.instructions, teachingRequirements: reserved.teachingRequirements, userId: String(session.owner) });
    const completed = await Session.updateOne({ _id: session._id, owner: session.owner, revision: reserved.revision },
      { $set: { ...saved, teachingBrief, objectiveEditReceipt: { requestId: body.requestId, hash: editHash },
        status: 'objectives_ready', workflowTarget: 'objectives', error: '', errorCode: '' } });
    if (!completed.matchedCount) fail('The objective edit committed, but the assistant changed. Reload the task.');
    return readAssistantSession(String(user.id), id);
  };
  if (receipt) {
    if (receipt.contentFingerprint !== buildH5PSourceFingerprint(quiz) || receipt.settingsSignature !== settingsSignature(quiz.settings)) sourceChanged();
    return finish(session, { objectives: receipt.objectives, plan: receipt.plan, quizFingerprint: quizFingerprint(quiz) });
  }
  if (!['objectives_ready', 'awaiting_approval', 'failed', 'interrupted'].includes(session.status)
    || body.revision !== session.revision) fail('Pause the task and reload its current objectives before editing.');
  if (quizFingerprint(quiz) !== session.quizFingerprint) sourceChanged();
  const normalized = validateAssistantObjectives(body.objectives, session.sources);
  const reserved = await Session.findOneAndUpdate({ _id: session._id, owner: session.owner, revision: session.revision, status: session.status },
    { $set: { status: 'planning' }, $inc: { revision: 1 } }, { new: true });
  if (!reserved) fail('The learning objectives changed before this edit was accepted.');
  try {
    const saved = await saveBlueprint(reserved, { objectives: normalized }, session.quizFingerprint,
      body.assertActive || (async () => {}), { objectivesOnly: true, objectiveEditReceipt: { requestId: body.requestId, hash: editHash } });
    return finish(reserved, saved);
  } catch (error) {
    await Session.updateOne({ _id: session._id, owner: session.owner, revision: reserved.revision, status: 'planning' },
      { $set: { status: session.status } });
    throw error;
  }
}

export async function approveAssistantPlan(user, id, body, { waitForSlot } = {}) {
  let session = await ownedSession(String(user.id), id);
  if (!requestIdValid(body.requestId)) fail('A valid request ID is required.', 400, 'VALIDATION_ERROR');
  if (matchesAssistantRun(session, 'generating', body.requestId)) return readAssistantSession(String(user.id), id);
  if (session.status !== 'awaiting_approval' || session.revision !== body.revision) fail('Review and save the current plan before approving it.');
  const authoring = await AuthoringSession.findOne({ assistantId: session._id, owner: session.owner }).select('teachingRequirements').lean();
  const counted = reconcileQuestionCount(session.plan, authoring?.teachingRequirements || session.teachingRequirements);
  if (counted.some((row, index) => row.count !== session.plan[index].count)) fail('The plan no longer matches your requested question count. Revise and review it before approval.', 422, 'STUDIO_ASSISTANT_REQUIREMENTS');
  await assertSources(session);
  const quiz = await loadQuiz(session.quizId, session.owner);
  if (quizFingerprint(quiz) !== session.quizFingerprint) sourceChanged();
  validateAssistantApproval(session, undefined, session.sources, session.targetFormat);
  const requestedTypes = (authoring?.teachingRequirements || session.teachingRequirements)?.fields?.questionTypeCount?.value;
  if (requestedTypes != null && new Set(session.plan.map(row => row.questionType)).size !== requestedTypes) {
    fail(`The plan must include ${requestedTypes} distinct question types before generation.`, 422, 'STUDIO_ASSISTANT_REQUIREMENTS');
  }
  session = await Session.findOneAndUpdate({ _id: session._id, owner: session.owner, revision: body.revision, status: 'awaiting_approval' }, {
    $set: { approvedRevision: session.revision, approvedAt: new Date(), approvedPlanHash: digest({ objectives: session.objectives, plan: session.plan }),
      questionJobRequestId: `asst-q-${session._id}-${session.attempt + 1}` }, $inc: { revision: 1 }
  }, { new: true });
  if (!session) fail('This plan changed before approval. Reload it.');
  await withQuestionMutation(Quiz, session.quizId, session.owner, async mutation => {
    const current = await loadQuiz(session.quizId, session.owner);
    if (quizFingerprint(current) !== session.quizFingerprint) sourceChanged();
    await mutation.writeQuiz({ $set: { 'progress.planApproved': true, ...(current.questions.length ? {} : { status: 'plan-approved' }) } });
  });
  return launch(session, user, 'generating', body.requestId, { waitForSlot });
}

export async function resumeAssistantSession(user, id, body, { waitForSlot } = {}) {
  let session = await ownedSession(String(user.id), id);
  if (!requestIdValid(body.requestId)) fail('A valid request ID is required.', 400, 'VALIDATION_ERROR');
  if (matchesAssistantRun(session, session.phase, body.requestId)) return readAssistantSession(String(user.id), id);
  if (!['failed', 'interrupted'].includes(session.status) || session.revision !== body.revision) fail('Reload the current task before retrying.');
  await assertSources(session);
  if (session.phase === 'generating') {
    if (!session.approvedAt || digest({ objectives: session.objectives, plan: session.plan }) !== session.approvedPlanHash) fail('This task needs a newly approved plan.');
    const previous = await questionJobs.get(String(user.id), session.questionJobRequestId);
    if (!previous || !['running', 'succeeded'].includes(previous.status)) {
      const quiz = await loadQuiz(session.quizId, session.owner);
      if (quizFingerprint(quiz) !== session.quizFingerprint) {
        if (previous?.status !== 'partial' || String(quiz.lastQuestionGenerationJob) !== String(previous._id)
          || quiz.__v !== previous.baseQuizVersion + 1 || quiz.questionRevision !== previous.baseRevision + 1) sourceChanged();
        session.quizFingerprint = quizFingerprint(quiz);
      }
      session.questionJobRetryFromRequestId = ['failed', 'partial'].includes(previous?.status) ? session.questionJobRequestId : undefined;
      session.questionJobRequestId = `asst-q-${session._id}-${session.attempt + 1}`;
      const saved = await Session.findOneAndUpdate({ _id: session._id, owner: session.owner, revision: session.revision, status: session.status }, {
        $set: { quizFingerprint: session.quizFingerprint, questionJobRequestId: session.questionJobRequestId,
          questionJobRetryFromRequestId: session.questionJobRetryFromRequestId || null }, $inc: { revision: 1 }
      }, { new: true });
      if (!saved) fail('This task changed before retry.');
      session = saved;
    }
  }
  return launch(session, user, session.phase, body.requestId, { waitForSlot });
}

export async function assistantPreviewDocument(owner, id) {
  const session = await ownedSession(owner, id);
  const quiz = await loadQuiz(session.quizId, owner);
  if (!quiz) fail('Learning object not found.', 404, 'NOT_FOUND');
  const job = session.questionJobRequestId ? await QuestionGenerationJob.findOne({ owner, requestId: session.questionJobRequestId, quiz: session.quizId }) : null;
  if (!job) fail('No generated questions are ready to preview yet.', 404, 'NOT_FOUND');
  const readyIds = job.items.filter(item => item.status === 'ready').map(item => item.savedQuestionId);
  const questions = await Question.find({ _id: { $in: readyIds }, quiz: session.quizId, createdBy: owner, generationJob: job._id }).sort({ order: 1 });
  if (!questions.length) fail('No generated questions are ready to preview yet.', 404, 'NOT_FOUND');
  return buildNativeH5PDocument({ ...quiz.toObject(), questions }, { containerMode: session.targetFormat });
}
