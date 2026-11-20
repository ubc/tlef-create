import { createHash } from 'node:crypto';
import { extractBalancedJson } from '../utils/openAIRequestUtils.js';
import { QUESTION_REVIEW_VERDICT_FIELDS, QUESTION_GOAL_COVERAGE_POLICY_VERSION,
  normalizeRequiredLearningGoals, assessLearningGoalCoverage } from './questionReviewContract.js';

export const MATERIAL_IMAGE_QUESTION_VERSION = 'material-image-single-choice-v1';
export const MATERIAL_IMAGE_LEGACY_REVIEW_POLICY_VERSION = 'material-image-vision-review-v1';
export const MATERIAL_IMAGE_REVIEW_POLICY_VERSION = 'material-image-vision-review-v2';
export const isReadableMaterialImageReviewPolicy = version => [MATERIAL_IMAGE_LEGACY_REVIEW_POLICY_VERSION, MATERIAL_IMAGE_REVIEW_POLICY_VERSION].includes(version);
export const MATERIAL_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
export const materialImageDigest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
export const materialImageSHA = bytes => createHash('sha256').update(bytes).digest('hex');
const failures = new WeakSet();
export const materialImageFailure = (message, code = 'MATERIAL_IMAGE_QUESTION_INVALID', status = 422) => {
  const result = Object.assign(new Error(message), { code, status, retryable: false }); failures.add(result); return result;
};
export const isMaterialImageQuestionFailure = error => failures.has(error);
const fail = message => { throw materialImageFailure(message); };
export const isMaterialImageHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
export const isMaterialImageObjectId = value => typeof value === 'string' && /^[a-f0-9]{24}$/u.test(value);
export function materialImagePlainText(value, label, limit = 2000) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)) fail(`${label} must be complete plain text within ${limit} characters.`);
  return value.trim();
}
export function normalizeMaterialImageReference(value, { generated = false } = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || !isMaterialImageObjectId(value.materialId) || typeof value.imageId !== 'string'
    || !/^[A-Za-z0-9_-]{1,100}$/u.test(value.imageId)
    || value.sha256 !== undefined && !isMaterialImageHash(value.sha256)) fail('Choose one available image from an owned processed material.');
  const result = { materialId: value.materialId, imageId: value.imageId, ...(value.sha256 && { sha256: value.sha256 }) };
  if (!generated) {
    if (Object.keys(value).some(key => !['materialId', 'imageId', 'sha256'].includes(key))) fail('A material image selection may contain identifiers only.');
    return result;
  }
  if (value.version !== MATERIAL_IMAGE_QUESTION_VERSION || !isMaterialImageHash(value.sha256)
    || !/^[a-f0-9]{32}$/u.test(value.generationReceiptId || '') || !['image/png', 'image/jpeg'].includes(value.mime)
    || !Number.isInteger(value.width) || value.width < 1 || value.width > 20000
    || !Number.isInteger(value.height) || value.height < 1 || value.height > 20000
    || Object.keys(value).some(key => !['materialId', 'imageId', 'sha256', 'version', 'generationReceiptId', 'mime', 'width', 'height', 'alt'].includes(key))) fail('The generated material image reference is incomplete.');
  return { ...result, version: value.version, generationReceiptId: value.generationReceiptId,
    mime: value.mime, width: value.width, height: value.height, alt: materialImagePlainText(value.alt, 'Image alternative text', 1000) };
}
const optionSchema = { type: 'object', additionalProperties: false,
  required: ['text', 'isCorrect', 'tip', 'chosenFeedback', 'notChosenFeedback'], properties: {
    text: { type: 'string', minLength: 1, maxLength: 1000 }, isCorrect: { type: 'boolean' },
    ...Object.fromEntries(['tip', 'chosenFeedback', 'notChosenFeedback'].map(key => [key, { type: 'string', minLength: 1, maxLength: 1500 }])) } };
export const materialImageQuestionDraftSchema = {
  name: 'material_image_single_choice', schema: { type: 'object', additionalProperties: false,
    required: ['questionText', 'options', 'correctAnswer', 'explanation', 'alt'], properties: {
      questionText: { type: 'string', minLength: 1, maxLength: 4000 },
      options: { type: 'array', minItems: 2, maxItems: 6, items: optionSchema },
      correctAnswer: { type: 'string', minLength: 1, maxLength: 1000 },
      explanation: { type: 'string', minLength: 1, maxLength: 6000 }, alt: { type: 'string', minLength: 1, maxLength: 1000 }
    } }
};
function parse(value) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(extractBalancedJson(value)); } catch { fail('The visual question response was incomplete.'); }
}
export function normalizeMaterialImageDraft(value) {
  const raw = parse(value);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)
    || Object.keys(raw).sort().join(',') !== 'alt,correctAnswer,explanation,options,questionText'
    || !Array.isArray(raw.options) || raw.options.length < 2 || raw.options.length > 6) fail('A visual question requires 2–6 text options and one answer.');
  const options = raw.options.map((option, index) => {
    if (!option || typeof option !== 'object' || Object.keys(option).sort().join(',') !== 'chosenFeedback,isCorrect,notChosenFeedback,text,tip'
      || typeof option.isCorrect !== 'boolean') fail('Every visual question option requires its answer flag and complete feedback.');
    return { text: materialImagePlainText(option.text, 'Option', 1000), isCorrect: option.isCorrect, order: index,
      tip: materialImagePlainText(option.tip, 'Hint', 1500), chosenFeedback: materialImagePlainText(option.chosenFeedback, 'Selected feedback', 1500),
      notChosenFeedback: materialImagePlainText(option.notChosenFeedback, 'Unselected feedback', 1500) };
  });
  const correct = options.filter(option => option.isCorrect);
  if (correct.length !== 1 || new Set(options.map(option => option.text.toLocaleLowerCase())).size !== options.length
    || raw.correctAnswer !== correct[0].text) fail('The visual question needs one unambiguous correct text option and an exact matching answer.');
  return { questionText: materialImagePlainText(raw.questionText, 'Question', 4000),
    content: { options, selectionMode: 'single' }, correctAnswer: correct[0].text,
    explanation: materialImagePlainText(raw.explanation, 'Explanation', 6000), alt: materialImagePlainText(raw.alt, 'Alternative text', 1000) };
}
export function materialImageQuestionIdentity(question) {
  const content = question?.content;
  if (!question || question.type !== 'multiple-choice' || content?.selectionMode !== 'single' || !Array.isArray(content.options)) fail('The visual question changed its type or answer mode.');
  return materialImageDigest({ type: 'multiple-choice', questionText: question.questionText,
    correctAnswer: question.correctAnswer, explanation: question.explanation,
    content: { selectionMode: 'single', options: content.options.map(option => ({
      text: option.text, isCorrect: option.isCorrect, order: option.order,
      tip: option.tip, chosenFeedback: option.chosenFeedback, notChosenFeedback: option.notChosenFeedback })),
      materialImage: normalizeMaterialImageReference(content.materialImage, { generated: true }) } });
}
export function normalizeMaterialImageOptionFeedbackChecks(values, optionCount) {
  if (!Number.isInteger(optionCount) || optionCount < 2 || optionCount > 6 || !Array.isArray(values) || values.length !== optionCount
    || values.some(value => !value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).sort().join(',') !== 'chosenFeedbackIsConsistent,notChosenFeedbackIsConsistent,optionIndex'
      || !Number.isInteger(value.optionIndex) || value.optionIndex < 0 || value.optionIndex >= optionCount
      || typeof value.chosenFeedbackIsConsistent !== 'boolean' || typeof value.notChosenFeedbackIsConsistent !== 'boolean')
    || new Set(values.map(value => value.optionIndex)).size !== optionCount) fail('The independent review must check both feedback branches for every exact option index.');
  if (values.some(value => !value.chosenFeedbackIsConsistent || !value.notChosenFeedbackIsConsistent)) {
    throw materialImageFailure('The selected or unselected feedback contradicts an option or its answer. Start a new explicit generation after changing its requirements.', 'MATERIAL_IMAGE_QUESTION_REVIEW');
  }
  return [...values].sort((a, b) => a.optionIndex - b.optionIndex).map(value => ({ optionIndex: value.optionIndex,
    chosenFeedbackIsConsistent: true, notChosenFeedbackIsConsistent: true }));
}
export function materialImageQuestionReviewSchema(requiredGoals = [], options = []) {
  const goals = normalizeRequiredLearningGoals(requiredGoals);
  if (!Array.isArray(options) || options.length < 2 || options.length > 6) fail('The review requires the exact draft options.');
  return { name: 'material_image_question_review', schema: { type: 'object', additionalProperties: false,
    required: [...QUESTION_REVIEW_VERDICT_FIELDS, 'imageIsReadable', 'questionRequiresImage', 'answerIsUnambiguous', 'issues', 'goalCoverage', 'optionFeedbackChecks'],
    properties: { ...Object.fromEntries([...QUESTION_REVIEW_VERDICT_FIELDS, 'imageIsReadable', 'questionRequiresImage', 'answerIsUnambiguous'].map(key => [key, { type: 'boolean' }])),
      optionFeedbackChecks: { type: 'array', minItems: options.length, maxItems: options.length, items: { type: 'object', additionalProperties: false,
        required: ['optionIndex', 'chosenFeedbackIsConsistent', 'notChosenFeedbackIsConsistent'], properties: {
          optionIndex: { type: 'integer', enum: options.map((_option, index) => index) },
          chosenFeedbackIsConsistent: { type: 'boolean' }, notChosenFeedbackIsConsistent: { type: 'boolean' } } } },
      issues: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 2000 } },
      goalCoverage: { type: 'array', minItems: goals.length, maxItems: goals.length,
        items: { type: 'object', additionalProperties: false, required: ['id', 'isCovered'], properties: {
          id: { type: 'string', ...(goals.length && { enum: goals.map(goal => goal.id) }) }, isCovered: { type: 'boolean' } } } } } } };
}
export function normalizeMaterialImageReview(value, { requiredGoals = [], imageSHA256, receiptId, options = [] } = {}) {
  const review = parse(value), goals = normalizeRequiredLearningGoals(requiredGoals);
  const keys = [...QUESTION_REVIEW_VERDICT_FIELDS, 'imageIsReadable', 'questionRequiresImage', 'answerIsUnambiguous', 'issues', 'goalCoverage', 'optionFeedbackChecks'];
  if (!review || typeof review !== 'object' || Array.isArray(review) || Object.keys(review).sort().join(',') !== keys.sort().join(',')
    || keys.filter(key => !['issues', 'goalCoverage', 'optionFeedbackChecks'].includes(key)).some(key => typeof review[key] !== 'boolean')
    || !Array.isArray(review.issues) || review.issues.length > 8 || review.issues.some(issue => typeof issue !== 'string' || issue.length > 2000)) fail('The independent visual review was incomplete.');
  if (!Array.isArray(review.goalCoverage) || !goals.length && review.goalCoverage.length) fail('The independent visual review returned unexpected learning-goal checks.');
  const coverage = assessLearningGoalCoverage(goals, review.goalCoverage);
  const optionFeedbackChecks = normalizeMaterialImageOptionFeedbackChecks(review.optionFeedbackChecks, options.length);
  if (QUESTION_REVIEW_VERDICT_FIELDS.some(key => review[key] !== true) || review.imageIsReadable !== true
    || review.questionRequiresImage !== true || review.answerIsUnambiguous !== true || !coverage.valid) {
    throw materialImageFailure('The image question did not pass independent visual, answer, evidence and learning-goal checks. Start a new explicit generation after changing its requirements.', 'MATERIAL_IMAGE_QUESTION_REVIEW');
  }
  return { kind: 'semantic', policyVersion: MATERIAL_IMAGE_REVIEW_POLICY_VERSION, mediaInspection: 'vision-performed',
    imageSHA256, materialImageGenerationReceiptId: receiptId, checks: Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(key => [key, true])),
    visualChecks: { imageIsReadable: true, questionRequiresImage: true, answerIsUnambiguous: true }, optionFeedbackChecks,
    goalCoveragePolicyVersion: QUESTION_GOAL_COVERAGE_POLICY_VERSION, goalCoverage: coverage.goalCoverage };
}
