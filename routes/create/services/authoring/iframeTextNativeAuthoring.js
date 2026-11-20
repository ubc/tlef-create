import { createHash } from 'node:crypto';
import { IFRAME_TEXT_LIBRARY, IFRAME_TEXT_CONTRACT_VERSION, IFRAME_TEXT_REVIEW_GUIDANCE,
  createIFrameTextQuestionStrategy, iframeTextDraftSchema, normalizeIFrameTextDraft } from '../iframeTextContracts.js';
import { buildIFrameTextDocument, materializeIFrameTextDocument, sameIFrameTextJSON as isDeepStrictEqual } from '../iframeTextDocumentService.js';
import { reviewQuestionSemantics } from '../questionSemanticReview.js';
import { QUESTION_REVIEW_POLICY_VERSION, QUESTION_REVIEW_VERDICT_FIELDS, assessLearningGoalCoverage } from '../questionReviewContract.js';
import { fail } from './authoringContracts.js';

export const IFRAME_NATIVE_REFERENCE_VERSION = 'native-reviewed-iframe-text-v1';
export const isIFrameTextLibrary = library => library === IFRAME_TEXT_LIBRARY;
const sha = value => createHash('sha256').update(value).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));
const invalid = () => fail('The saved reading no longer matches its reviewed text. Request a new proposal.', 409, 'AUTHORING_IFRAME_TEXT_CONTRACT');
function reviewed(summary) {
  return summary?.kind === 'semantic' && summary.policyVersion === QUESTION_REVIEW_POLICY_VERSION
    && QUESTION_REVIEW_VERDICT_FIELDS.every(field => summary.checks?.[field] === true);
}
export function assertIFrameTextNativeReference({ session, contract, document }) {
  const reference = contract?.iframeText;
  if (contract?.library !== IFRAME_TEXT_LIBRARY || reference?.version !== IFRAME_NATIVE_REFERENCE_VERSION
    || reference.textContractVersion !== IFRAME_TEXT_CONTRACT_VERSION || reference.owner !== String(session.owner)
    || reference.sessionId !== String(session._id) || !reviewed(reference.reviewSummary)
    || Object.keys(reference).sort().join(',') !== 'fileSHA256,owner,questionData,questionSHA256,reviewSummary,sessionId,textContractVersion,textSHA256,version') invalid();
  let question;
  try { question = normalizeIFrameTextDraft(reference.questionData); } catch { invalid(); }
  if (!isDeepStrictEqual(question, reference.questionData) || reference.questionSHA256 !== sha(JSON.stringify(question))) invalid();
  const expected = buildIFrameTextDocument({ content: question.content });
  if (reference.fileSHA256 !== expected.packaging.iframeText.sha256 || reference.textSHA256 !== expected.packaging.iframeText.textSHA256
    || document !== undefined && !isDeepStrictEqual(document, expected)) invalid();
  return reference;
}
export const validateIFrameTextNativeContract = options => assertIFrameTextNativeReference(options);

/** Draft and independent review both see the entire plain body. A native path
 * and typed file are created only after the original exact draft passes review. */
export function createIFrameTextNativeAuthoring({ review = reviewQuestionSemantics, buildDocument = buildIFrameTextDocument } = {}) {
  return async function buildIFrameTextNativeCandidate({ session, plan, context, completeDraft, completeReview, fresh, signal }) {
    if (!isIFrameTextLibrary(plan.library) || plan.kind === 'revision') {
      fail('Create a new plain reading activity. Imported iframe pages cannot supply a trusted reading revision.', 422, 'AUTHORING_IFRAME_TEXT_INPUT');
    }
    const relevantContent = context.sources.map(source => ({ content: source.excerpt || '' }));
    const evidence = relevantContent.map(chunk => chunk.content).join('\n\n');
    const instructorContext = `${IFRAME_TEXT_REVIEW_GUIDANCE}\n\nThe instructor has already approved this native activity plan in CREATE. Review the actual complete reading against the retained requirements, not another approval card.\n${JSON.stringify(context.objectives)}`;
    if (evidence.length > 16000 || instructorContext.length > 16000 || String(plan.instructions).length > 12000) {
      fail('Refine the reading evidence and requirements before generation; the complete review context is too large.', 400, 'AUTHORING_IFRAME_TEXT_INPUT');
    }
    await fresh(); signal?.throwIfAborted();
    const strategy = createIFrameTextQuestionStrategy();
    const response = await completeDraft({ prompt: strategy.buildPrompt({ learningObjective: context.objectives.map(item => item.text).join('\n\n'),
      customPrompt: plan.instructions, relevantContent, difficulty: 'moderate' }), temperature: 0.2, maxTokens: 12000, jsonMode: true,
      jsonSchema: { name: 'iframe_text_draft', schema: iframeTextDraftSchema() }, signal });
    const draft = normalizeIFrameTextDraft(response?.content), original = clone(draft);
    await fresh(); signal?.throwIfAborted();
    const requiredLearningGoals = context.objectives.map(item => ({ id: item.id, text: item.text }));
    const checked = await review(clone(draft), { questionType: IFRAME_TEXT_LIBRARY, scope: 'activity', relevantContent,
      instructorContext, instructorRequest: plan.instructions, requiredLearningGoals,
      complete: async options => { await fresh(); return completeReview(options); }, signal });
    const checkedDraft = normalizeIFrameTextDraft({ questionText: checked?.questionText, content: checked?.content,
      correctAnswer: checked?.correctAnswer, explanation: checked?.explanation });
    if (!isDeepStrictEqual(original, checkedDraft) || !reviewed(checked?.reviewSummary)
      || !assessLearningGoalCoverage(requiredLearningGoals, checked.reviewSummary.goalCoverage).valid) invalid();
    await fresh(); signal?.throwIfAborted();
    const document = buildDocument({ content: original.content });
    const iframeText = { version: IFRAME_NATIVE_REFERENCE_VERSION, textContractVersion: IFRAME_TEXT_CONTRACT_VERSION,
      owner: String(session.owner), sessionId: String(session._id), questionData: original, questionSHA256: sha(JSON.stringify(original)),
      textSHA256: document.packaging.iframeText.textSHA256, fileSHA256: document.packaging.iframeText.sha256,
      reviewSummary: clone(checked.reviewSummary) };
    assertIFrameTextNativeReference({ session, contract: { library: IFRAME_TEXT_LIBRARY, iframeText }, document });
    await fresh();
    return { document, iframeText, reviewSummary: checked.reviewSummary };
  };
}
export const buildIFrameTextNativeCandidate = createIFrameTextNativeAuthoring();
export async function materializeIFrameTextForVersion({ document, session, contract, fresh }) {
  assertIFrameTextNativeReference({ session, contract, document });
  await fresh();
  const result = materializeIFrameTextDocument(document);
  await fresh(); return result;
}
