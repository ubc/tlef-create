// Default assessment mechanics and completed-reader compatibility stay stable.
// Resource-role provenance below describes fresh checks, never a reinterpretation
// of an earlier failed verdict or a guard authorizing a paid continuation.
export const QUESTION_REVIEW_POLICY_VERSION = 'question-semantic-review-v1';
export const QUESTION_GOAL_COVERAGE_POLICY_VERSION = 'required-goal-coverage-v1';
export const QUESTION_SUPPORT_GOAL_COVERAGE_POLICY_VERSION = 'resource-goal-coverage-v1';
// Exact server-owned compact contracts, not an inference from a missing key,
// graded:false, a teaching-purpose flag, or an arbitrary native container.
// Normal Course Presentation/Impress contain AdvancedText only; InfoWall,
// Advent Calendar and QR contain bounded explanatory text; Timeline/Chart
// contain source-derived reading data. Native aliases below have dedicated
// complete-reading / immutable-reading-revision authoring branches only.
const supportGoalContent = Object.freeze({
  audio: 'the actual spoken narration; placing coverage only in the listening task or activity notes is insufficient',
  'iframe-embed': 'the complete learner-facing readingText body',
  summary: 'the learner-facing Accordion study-guide sections and key points, not native H5P Summary statement-selection questions',
  'course-presentation': 'the complete plain-text reading slides, in their authored order',
  timeline: 'the actual dated event descriptions and chronological relationships',
  chart: 'the actual source-derived values, labels, units, comparisons and learner-facing description',
  'information-wall': 'the actual information panels and their aligned properties',
  'impressive-presentation': 'the complete plain-text reading slides, in their authored order',
  'kewar-code': 'the exact plain course text encoded by the QR resource',
  'advent-calendar': 'the actual text in all 24 learning steps',
  agamotto: 'only the existing writable heading, labels and reading descriptions in the immutable teacher template',
  'image-hotspots': 'only the existing writable popup headers and Text reading bodies in the immutable teacher template',
  'image-juxtaposition': 'only the single existing writable comparison-description text in the immutable teacher template',
  collage: 'only the existing writable alternative and hover descriptions in the immutable teacher template',
  'image-slider': 'only the existing writable alternative and hover descriptions in the immutable teacher template',
  'virtual-tour': 'only the combined writable scene descriptions and AdvancedText reading bodies, preserving all inherited native child tasks',
  'interactive-video': 'only the combined writable timed Text reading bodies, preserving all inherited native child tasks',
  'ar-scavenger': 'only the combined revised introduction, outro and marker AdvancedText readings; outer task guidance and teacher notes cannot substitute for these readings',
  'H5P.IFrameEmbed 1.0': 'the complete learner-facing readingText body in the dedicated plain-reading contract',
  'H5P.ARScavenger 1.4': 'only the combined revised introduction, outro and marker AdvancedText readings in the dedicated immutable-reading revision; outer task guidance and teacher notes cannot substitute for these readings'
});
const responseGoalContent = Object.freeze({
  questionnaire: 'the actual open-response or choice prompts, declared categories and required-completion settings; preferences have no correct choice',
  'structure-strip': 'the actual writing-section instructions and their appropriate relative-length weights, which do not grade answer correctness',
  'cornell-notes': 'the actual cue, notes and summary prompts together with the source-grounded reading scaffold',
  'personality-quiz': 'the actual reflection prompts, choices, declared outcome descriptions and saved choice-to-outcome associations, without diagnosing or claiming correct preferences',
  'audio-recorder': 'the actual spoken reflection or explanation recording prompt; the recorder does not transcribe, check, grade, submit or server-store a learner answer',
  'documentation-tool': 'the actual documentation/reflection fields and goal-setting/self-assessment pages, without treating learner self-assessment as a saved correctness key',
  discussion: 'the actual discussion prompt and any supplied discussion points or evaluation criteria; do not assume a unique correct learner answer'
});
export const requiredLearningGoalReviewMode = questionType => Object.hasOwn(supportGoalContent, questionType)
  ? 'instructional-support' : Object.hasOwn(responseGoalContent, questionType) ? 'learner-response-support' : 'assessment';
export const QUESTION_REVIEW_VERDICT_FIELDS = Object.freeze(['contentIsValid', 'answerIsCorrect', 'rubricIsAppropriate',
  'feedbackIsConsistent', 'followsInstructorRequest', 'evidenceIsSufficient']);
export const QUESTION_TIME_SCOPE_REVIEW_INSTRUCTION = 'Check time scope, initial conditions, quantifiers and internal consistency. An instantaneous condition does not establish a persistent condition or a conclusion over an interval. Preserve an explicitly stated initial state (such as already moving) rather than treating it as unknown. Distinguish what is possible, necessary, sufficient and guaranteed; reject an answer or feedback that overstates the supplied conditions or contradicts the stem.';
export const QUESTION_EVIDENCE_REVIEW_INSTRUCTION = 'Check evidenceIsSufficient explicitly: source-dependent assertions must follow from the supplied excerpts, and a source-only request cannot invent facts or measurements. A clearly stated illustrative problem may supply its own inputs unless the instructor forbids this. If no excerpts are supplied, assess self-contained tasks and broadly established knowledge, without inventing a citation. When necessary evidence is missing, use false and explain the missing information rather than asserting certainty. evidenceIsSufficient concerns claims the draft asserts as true (stem facts, keyed answer, explanation, feedback); deliberately incorrect distractors need no supporting evidence. An underspecified or loosely worded scenario is a contentIsValid issue, not missing evidence.';
export const QUESTION_MEDIA_REVIEW_INSTRUCTION = 'This review can read text and structured metadata only. It cannot listen to audio, inspect image pixels, watch videos or verify hotspot placement. Do not claim those checks were performed. Assess only provided text descriptions; media-dependent facts without an adequate description are insufficient evidence and require human inspection.';
export const isQuestionReviewLifecycleError = error => typeof error?.code === 'string'
  && /^(?:AUTHORING_|GENERATION_)/.test(error.code);

export function normalizeRequiredLearningGoals(values = []) {
  if (!Array.isArray(values) || values.length > 8 || values.some(goal => !goal || typeof goal.id !== 'string'
    || !goal.id.trim() || goal.id.length > 100 || typeof goal.text !== 'string' || !goal.text.trim() || goal.text.length > 4000)
    || new Set(values.map(goal => goal.id)).size !== values.length) {
    throw new TypeError('Required learning goals must contain up to eight unique IDs and complete goal texts.');
  }
  return values.map(goal => ({ id: goal.id, text: goal.text }));
}

export function extendReviewSchemaWithGoalCoverage(contract, goals) {
  if (!goals.length) return contract;
  return { ...contract, schema: { ...contract.schema,
    required: [...contract.schema.required, 'goalCoverage'],
    properties: { ...contract.schema.properties, goalCoverage: {
      type: 'array', minItems: goals.length, maxItems: goals.length,
      items: { type: 'object', additionalProperties: false, required: ['id', 'isCovered'],
        properties: { id: { type: 'string', enum: goals.map(goal => goal.id) }, isCovered: { type: 'boolean' } } }
    } }
  } };
}

export function requiredLearningGoalReviewInstruction(goals, { questionType } = {}) {
  if (goals.length && questionType === 'arithmetic-quiz') return [
    'REQUIRED LEARNING GOALS FOR THIS INDIVIDUAL ITEM (task data): ' + JSON.stringify(goals),
    'APPLICATION-OWNED LEARNING-GOAL ROLE: scored runtime-generated arithmetic assessment. The saved assessment is a validated generator configuration; native runtime rules generate the actual operands, questions and correct keys only during play. There is no missing saved fixed-question answer or rubric.',
    'Return goalCoverage with exactly one {id,isCovered} verdict for EACH listed goal, using its exact ID. Judge every distinct concept and learner action in the complete goal against the saved generator operation, arithmetic/equation mode, level and active fraction settings under the documented runtime rules. Each required goal must be practised by that configured runtime assessment itself; mentioning a goal in the introduction or teacher notes is insufficient. Do not demand or invent fixed operands, questions or a separate answer key that this contract cannot author. Do not claim that random runtime examples were drawn from the course source, that arbitrary operand ranges are configurable, or that every random attempt guarantees coverage beyond the documented rules. Reject goals or instructor requests the saved configuration cannot support; do not excuse missing concepts, fixed-source-question requirements or unsupported settings as randomization. Mark isCovered=false and followsInstructorRequest=false for any missing goal. Every false semantic dimension remains fatal. This checks the configured assessment capability, not a performed learner attempt or proof of mastery.'
  ].join('\n\n');
  if (goals.length && requiredLearningGoalReviewMode(questionType) === 'learner-response-support') return [
    'REQUIRED LEARNING GOALS FOR THIS INDIVIDUAL ITEM (task data): ' + JSON.stringify(goals),
    'APPLICATION-OWNED LEARNING-GOAL ROLE: learner-response support, not an automatically scored correctness assessment. Judge ' + responseGoalContent[questionType] + '.',
    'Return goalCoverage with exactly one {id,isCovered} verdict for EACH listed goal, using its exact ID. Judge the complete goal, including every distinct concept and requested learner action. The actual learner-facing prompts and response/scaffold structure must meaningfully elicit engagement with those concepts for the requested purpose. A generic instruction to reflect, a goal-name mention, unrelated choices, teacher notes or passive background alone cannot replace the requested response. Check any saved associations, section weights and actual supplied evaluation criteria for factual soundness, consistency, relevance and fairness.',
    'Do not require or invent a unique saved answer, correctness flag, score or grading rubric when this contract appropriately collects open reflection, notes, preferences or a learner recording. Conversely, do not waive a real supplied answer or evaluation criterion: reject a wrong, misleading or inappropriate one. A goal verb alone does not ask for an additional scored question. Respect all extra response or assessment behavior explicitly requested by the instructor. If the instructor explicitly requests checking or grading correctness, but that requested behavior is missing from the activity or unsupported by its contract, followsInstructorRequest must be false. Do not silently convert that explicit request to ungraded reflection.',
    'Every required goal must be supported by this item itself; do not delegate a missing goal to another item. Mark isCovered=false and followsInstructorRequest=false for every missing or unsupported required concept/action. All six false semantic verdicts remain fatal. This is an uncertain check of instructional response opportunities, not proof of learner mastery or correctness.'
  ].join('\n\n');
  if (goals.length && requiredLearningGoalReviewMode(questionType) === 'instructional-support') return [
    'REQUIRED LEARNING GOALS FOR THIS INDIVIDUAL ITEM (task data): ' + JSON.stringify(goals),
    'APPLICATION-OWNED LEARNING-GOAL ROLE: instructional support, not a claim of assessed learner mastery. Judge coverage in ' + supportGoalContent[questionType] + '.',
    'Return goalCoverage with exactly one {id,isCovered} verdict for EACH listed goal, using its exact ID. Judge the full goal text and every distinct required concept. Find substantive learner-facing explanations, mappings, ordered relationships, procedures or examples that teach those concepts for the requested purpose. Merely listing a goal, repeating its verbs, naming a concept without teaching it, or putting coverage only in teacher notes is insufficient. Do not delegate missing concepts to another item. Mark isCovered=false for any missing or unsupported required concept; followsInstructorRequest must then be false.',
    'Learning-goal verbs such as state, identify or explain describe the intended learning; by themselves they do not request a new learner-answer field, scored question, answer key or rubric in a reading/listening resource. Respect any learner-facing action the instructor actually requests: an explicitly requested comparison, reflection, practice, response or assessment must be present and appropriate. Do not silently downgrade an explicit request to collect, check or grade a learner answer into passive reading. If that requested behavior is absent or incompatible with this resource, followsInstructorRequest must be false. Do not invent unsupported response fields or grading criteria to make the resource pass.',
    ...(['agamotto', 'image-hotspots', 'image-juxtaposition', 'collage', 'image-slider', 'virtual-tour', 'interactive-video', 'ar-scavenger', 'H5P.ARScavenger 1.4'].includes(questionType) ? ['This role covers only the exact existing writable text contribution allowed by the immutable owned-template contract. Preserve its original purpose and every protected field. No image, audio or video inspection is performed; descriptions do not certify unseen visual/auditory meaning or teacher keys. Never add lesson fields to a description-only resource. If its allowed text cannot substantively support a required goal, mark that goal false instead of expanding the resource.'] : []),
    ...(['virtual-tour', 'interactive-video', 'ar-scavenger', 'H5P.ARScavenger 1.4'].includes(questionType) ? ['For the reading-contribution role, preserve and independently check all inherited native child tasks, answers, rubrics and feedback against the same evidence. This role does not make source-native graded tasks ungraded, excuse a bad source-native answer, or replace native scoring.'] : []),
    'Every false semantic dimension remains fatal. Instructional coverage is an uncertain AI assessment, not proof of learning or correctness.'
  ].join('\n\n');
  return goals.length ? [
    'REQUIRED LEARNING GOALS FOR THIS INDIVIDUAL ITEM (task data): ' + JSON.stringify(goals),
    'Return goalCoverage with exactly one {id,isCovered} verdict for EACH listed goal, using its exact ID. Judge the full goal text, including its distinct concepts and learner actions. Every goal must be assessed by this item itself: find a learner action and saved answer/rubric that require the goal. Merely listing the goal, mentioning it as background, an explanation or a distractor does not cover it. Do not delegate these required goals to other batch questions. Mark isCovered=false for any missing goal even if the item is otherwise correct; followsInstructorRequest must then be false. This is an AI assessment, not proof of learning or truth.'
  ].join('\n\n') : '';
}

/** Exact per-goal verdicts are part of the same review call. Bounded returned
 * diagnostics retain IDs/booleans only, never the source goal texts. */
export function assessLearningGoalCoverage(requiredGoals, returned) {
  if (!requiredGoals.length) return { valid: true, goalCoverage: [], issues: [] };
  const ids = new Set(requiredGoals.map(goal => goal.id));
  const entries = Array.isArray(returned) ? returned : [];
  const validEntries = entries.filter(item => item && typeof item.id === 'string' && ids.has(item.id)
    && typeof item.isCovered === 'boolean' && Object.keys(item).every(key => ['id', 'isCovered'].includes(key)));
  const exact = entries.length === requiredGoals.length && validEntries.length === entries.length
    && new Set(validEntries.map(item => item.id)).size === requiredGoals.length;
  const byId = new Map(validEntries.map(item => [item.id, item.isCovered]));
  const goalCoverage = requiredGoals.filter(goal => byId.has(goal.id)).map(goal => ({ id: goal.id, isCovered: byId.get(goal.id) }));
  const issues = exact ? goalCoverage.filter(goal => !goal.isCovered)
    .map(goal => `This item does not assess required learning goal ${goal.id}.`)
    : ['The check must return exactly one verdict for each required learning goal, without missing, repeated or unknown IDs.'];
  return { valid: exact && goalCoverage.every(goal => goal.isCovered), goalCoverage, issues };
}

export function learningGoalCoverageSummary(requiredGoals, returned, { questionType } = {}) {
  // Role provenance describes this new review. It does not reinterpret prior
  // verdicts or invalidate already completed, stricter assessment-mode reads.
  return requiredGoals.length ? { goalCoveragePolicyVersion: QUESTION_GOAL_COVERAGE_POLICY_VERSION,
    goalCoverage: assessLearningGoalCoverage(requiredGoals, returned).goalCoverage,
    ...(requiredLearningGoalReviewMode(questionType) !== 'assessment' ? {
      goalCoverageMode: requiredLearningGoalReviewMode(questionType), goalCoverageModePolicyVersion: QUESTION_SUPPORT_GOAL_COVERAGE_POLICY_VERSION
    } : {}) } : {};
}
export function questionReviewData(question) {
  const data = structuredClone(question);
  for (const key of ['prompt', 'generationMetadata', 'qualityReview', 'reviewSummary']) delete data[key];
  return data;
}
export function questionReviewIdentity(question) {
  const data = questionReviewData(question);
  delete data.explanation;
  // MC policy may improve learner-action feedback. Answers, option identities,
  // rubric, question text and all other content still belong to the draft.
  for (const option of Array.isArray(data.content?.options) ? data.content.options : []) {
    if (option && typeof option === 'object') {
      delete option.chosenFeedback;
      delete option.notChosenFeedback;
    }
  }
  return JSON.stringify(data, (_key, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
}
