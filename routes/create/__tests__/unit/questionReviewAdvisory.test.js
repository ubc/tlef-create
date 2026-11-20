import { expect, test } from '@jest/globals';
import { flaggedDraftFromReview, FLAGGED_REVIEW_STATUS } from '../../services/questionReviewAdvisory.js';

const draft = { questionText: 'Which forces form the action-reaction pair?', correctAnswer: 'A' };
const rejected = (reason, issues = ['A distractor mentions the floor.']) => Object.assign(new Error('Rejected'), {
  code: 'QUESTION_QUALITY_REVIEW', qualityFailureReason: reason, rejectedDraft: { issues } });

test.each(['EVIDENCE_INSUFFICIENT', 'ANSWER_INVALID', 'INSTRUCTION_MISMATCH', 'FEEDBACK_INVALID', 'REVIEW_UNAVAILABLE'])(
  'keeps the draft with reviewer notes for a semantic doubt: %s', reason => {
    expect(flaggedDraftFromReview(draft, rejected(reason))).toEqual({ ...draft, qualityReview: FLAGGED_REVIEW_STATUS,
      reviewFlags: { reason, issues: ['A distractor mentions the floor.'] } });
  });

test.each(['ARITHMETIC_FALSE_EQUALITY', 'REVIEW_LIMIT_REACHED', 'REVIEW_INPUT_LIMIT'])('keeps definite failures blocking: %s', reason => {
  expect(flaggedDraftFromReview(draft, rejected(reason))).toBeNull();
});

test('ignores unrelated errors and bounds the saved notes', () => {
  expect(flaggedDraftFromReview(draft, Object.assign(new Error('x'), { code: 'QUESTION_SAVE_FAILED' }))).toBeNull();
  const flagged = flaggedDraftFromReview(draft, rejected('ANSWER_INVALID', Array.from({ length: 12 }, () => 'x'.repeat(900))));
  expect(flagged.reviewFlags.issues).toHaveLength(8);
  expect(flagged.reviewFlags.issues[0]).toHaveLength(600);
  expect(flaggedDraftFromReview(draft, rejected('ANSWER_INVALID', [])).reviewFlags.issues).toEqual(['Rejected']);
});
