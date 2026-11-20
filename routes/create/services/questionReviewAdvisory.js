// The AI reviewer is advisory on a question's final attempt: a semantic doubt
// keeps the draft and flags it for the instructor instead of discarding work.
// Definite failures stay blocking: the application's own arithmetic check,
// an exhausted model-service limit, and oversized review input.
export const ADVISORY_REVIEW_REASONS = new Set(['ANSWER_INVALID', 'RUBRIC_INVALID', 'INSTRUCTION_MISMATCH',
  'FEEDBACK_INVALID', 'FEEDBACK_TEXT_LIMIT', 'EVIDENCE_INSUFFICIENT', 'REVIEW_INVALID_RESPONSE', 'REVIEW_UNAVAILABLE']);

export const FLAGGED_REVIEW_STATUS = 'ai-review-flagged';

export function flaggedDraftFromReview(draft, error) {
  if (!draft || error?.code !== 'QUESTION_QUALITY_REVIEW' || !ADVISORY_REVIEW_REASONS.has(error.qualityFailureReason)) return null;
  const issues = (Array.isArray(error.rejectedDraft?.issues) ? error.rejectedDraft.issues : [])
    .map(issue => String(issue).trim().slice(0, 600)).filter(Boolean).slice(0, 8);
  return { ...draft, qualityReview: FLAGGED_REVIEW_STATUS,
    reviewFlags: { reason: error.qualityFailureReason, issues: issues.length ? issues
      : [String(error.message || 'The AI check could not confirm this question.').slice(0, 600)] } };
}
