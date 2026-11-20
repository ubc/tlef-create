import { describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import { materialImageQuestionReviewSchema, normalizeMaterialImageReview,
  MATERIAL_IMAGE_QUESTION_VERSION, MATERIAL_IMAGE_REVIEW_POLICY_VERSION } from '../../services/materialImageQuestionContracts.js';
import { questionReviewSummarySchema } from '../../models/questionReviewSummarySchema.js';
import { createNativeActivityAuthoring } from '../../services/authoring/nativeActivityAuthoring.js';

const options = [{ text: 'Green', isCorrect: true }, { text: 'Blue', isCorrect: false }];
const checks = () => options.map((_option, optionIndex) => ({ optionIndex, chosenFeedbackIsConsistent: true, notChosenFeedbackIsConsistent: true }));
const verdict = () => ({ contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
  followsInstructorRequest: true, evidenceIsSufficient: true, imageIsReadable: true, questionRequiresImage: true,
  answerIsUnambiguous: true, issues: [], goalCoverage: [], optionFeedbackChecks: checks() });
const normalize = value => normalizeMaterialImageReview(value, { options, imageSHA256: 'a'.repeat(64), receiptId: 'b'.repeat(32) });

describe('v2 checks each actual selected and omitted option-feedback branch', () => {
  test('the question format stays v1 while only the review policy becomes v2', () => {
    expect(MATERIAL_IMAGE_QUESTION_VERSION).toBe('material-image-single-choice-v1');
    expect(MATERIAL_IMAGE_REVIEW_POLICY_VERSION).toBe('material-image-vision-review-v2');
    const schema = materialImageQuestionReviewSchema([], options).schema;
    expect(schema.required).toContain('optionFeedbackChecks');
    expect(schema.properties.optionFeedbackChecks).toMatchObject({ minItems: 2, maxItems: 2, items: {
      additionalProperties: false, required: ['optionIndex', 'chosenFeedbackIsConsistent', 'notChosenFeedbackIsConsistent'],
      properties: { optionIndex: { type: 'integer', enum: [0, 1] } } } });
  });
  test('complete independently true checks normalize by exact canonical option index', () => {
    const value = verdict(); value.optionFeedbackChecks.reverse();
    expect(normalize(value)).toMatchObject({ policyVersion: MATERIAL_IMAGE_REVIEW_POLICY_VERSION, optionFeedbackChecks: checks() });
  });
  test.each([
    ['missing', undefined], ['omitted option', checks().slice(0, 1)], ['duplicate', [checks()[0], checks()[0]]],
    ['out of range', [checks()[0], { ...checks()[1], optionIndex: 2 }]],
    ['negative', [{ ...checks()[0], optionIndex: -1 }, checks()[1]]],
    ['fractional', [{ ...checks()[0], optionIndex: 0.5 }, checks()[1]]],
    ['string index', [{ ...checks()[0], optionIndex: '0' }, checks()[1]]],
    ['string verdict', [{ ...checks()[0], chosenFeedbackIsConsistent: 'true' }, checks()[1]]],
    ['extra key', [{ ...checks()[0], invented: true }, checks()[1]]],
    ['extra option', [...checks(), { optionIndex: 2, chosenFeedbackIsConsistent: true, notChosenFeedbackIsConsistent: true }]]
  ])('%s checks cannot be accepted through the aggregate true verdict', (_label, optionFeedbackChecks) => {
    expect(() => normalize({ ...verdict(), optionFeedbackChecks })).toThrow();
  });
  test.each(['chosenFeedbackIsConsistent', 'notChosenFeedbackIsConsistent'])('one false %s rejects the question even when all aggregate checks are true', field => {
    const value = verdict(); value.optionFeedbackChecks[0][field] = false;
    expect(() => normalize(value)).toThrow(expect.objectContaining({ code: 'MATERIAL_IMAGE_QUESTION_REVIEW' }));
  });
  test('a true branch array cannot override aggregate feedback failure', () => {
    expect(() => normalize({ ...verdict(), feedbackIsConsistent: false })).toThrow(expect.objectContaining({ code: 'MATERIAL_IMAGE_QUESTION_REVIEW' }));
  });
  test('schema persistence retains v2 per-option checks and leaves genuine v1 reviews without invented checks', async () => {
    const Model = mongoose.models.MaterialImageFeedbackSchemaProbe || mongoose.model('MaterialImageFeedbackSchemaProbe', new mongoose.Schema({ review: questionReviewSummarySchema }));
    const review = normalize(verdict()), doc = new Model({ review }); await expect(doc.validate()).resolves.toBeUndefined();
    expect(doc.toObject().review.optionFeedbackChecks).toEqual(checks());
    const legacy = new Model({ review: { ...review, policyVersion: 'material-image-vision-review-v1', optionFeedbackChecks: undefined } });
    expect(legacy.toObject().review.optionFeedbackChecks).toBeUndefined();
    const tooMany = new Model({ review: { ...review, optionFeedbackChecks: Array.from({ length: 7 }, (_, optionIndex) => ({ optionIndex: optionIndex % 6, chosenFeedbackIsConsistent: true, notChosenFeedbackIsConsistent: true })) } });
    await expect(tooMany.validate()).rejects.toThrow();
  });
  test.each([false, true])('an old native image plan cannot start or replay generation (resume:%s)', async explicitResume => {
    const complete = jest.fn(), generate = jest.fn(), persistPaid = jest.fn(), resolveContext = jest.fn(), guard = jest.fn();
    const build = createNativeActivityAuthoring({ complete, generate, persistPaid, resolveContext });
    await expect(build({ session: {}, run: {}, plan: { materialImage: {}, reviewPolicyVersion: 'material-image-vision-review-v1' }, guard,
      explicitResume, resumeState: explicitResume ? { phase: 'completed' } : undefined })).rejects.toMatchObject({ code: 'AUTHORING_CONTRACT_CHANGED' });
    for (const work of [complete, generate, persistPaid, resolveContext, guard]) expect(work).not.toHaveBeenCalled();
  });
});
