import { createHash } from 'node:crypto';
import { extractBalancedJson } from '../utils/openAIRequestUtils.js';
import { AUDIO_AI_VOICE_DISCLOSURE, AUDIO_SYNTHESIS_LIMITS, assertReviewedAudioScript } from './audioSynthesisService.js';

// Not registered until both workflows can materialize verified audio assets.
export const AUDIO_NARRATION_TYPE = 'audio';
export const AUDIO_NARRATION_LIBRARY = 'H5P.Audio 1.5';
export const AUDIO_NARRATION_CONTRACT_VERSION = 'grounded-audio-narration-v1';
export const AUDIO_NARRATION_BODY_LIMIT = 3800;
export const AUDIO_NARRATION_TEXT_REVIEW_POLICY_VERSION = 'audio-listening-support-review-v1';
export const AUDIO_NARRATION_LEARNING_SUPPORT_GUIDANCE = 'Audio is an ungraded learning-support resource, not an assessment. For each required learning goal, inspect the actual spoken narration for substantive explanations, mappings, ordered relationships or examples that support every distinct concept in that goal for the requested listening purpose. Merely naming the goal, repeating its verbs, mentioning a concept without teaching its meaning, or placing coverage only in the listening task or activity notes is insufficient. Do not require assessment questions, a learner response, an answer key, a correctness score or a rubric when the instructor requests an ungraded listening recap. Do not invent these fields to satisfy a goal. Missing or unsupported required concepts must still receive isCovered=false and followsInstructorRequest=false. This checks instructional content coverage, not demonstrated learner mastery or proof of learning.';
export const APPROVED_NATIVE_AUDIO_REVIEW_SCOPE_VERSION = 'approved-native-audio-review-v1';
export const APPROVED_NATIVE_AUDIO_REVIEW_GUIDANCE = 'CREATE has already displayed this native Audio plan and received the instructor\'s explicit Accept plan & generate approval for its current revision, before drafting this candidate. The complete candidate contains the listening task, spoken narration and activity notes. A request to show a plan for approval is an application workflow prerequisite already fulfilled outside those learner-facing fields; do not require the earlier plan, approval card or approval dialogue inside the narration or notes. This workflow fact is not a content approval: independently check every retained audience, language, length, coverage, sequence, evidence, learning-goal and exclusion requirement in the unchanged instructor request. Any failed semantic dimension must still be false.';
const approvedNativeAudioScopes = new WeakMap();
const scopeId = value => /^[a-f0-9]{24}$/u.test(String(value || ''));
const scopeHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);

/** Server-only capability, issued after the native parent's fresh source/lease
 * guard. Serialized course text, request flags and model output cannot mint it. */
export function issueApprovedNativeAudioReviewScope({ session, run, plan }) {
  if (!scopeId(session?._id) || !scopeId(session?.owner) || !scopeId(run?._id)
    || String(run.owner) !== String(session.owner) || String(run.sessionId) !== String(session._id)
    || run.kind !== 'approve' || run.status !== 'running' || typeof run.leaseToken !== 'string' || !run.leaseToken
    || plan?.kind === 'revision' || plan?.library !== AUDIO_NARRATION_LIBRARY || plan.status !== 'generating'
    || !Number.isSafeInteger(plan.revision) || plan.revision < 1 || run.input?.planRevision !== plan.revision
    || session.nativePlan?.status !== 'generating' || session.nativePlan.library !== AUDIO_NARRATION_LIBRARY
    || session.nativePlan.revision !== plan.revision || session.nativePlan.sourceSignature !== plan.sourceSignature
    || !scopeHash(plan.sourceSignature)) throw Object.assign(new Error('The current native Audio plan has no verified explicit approval.'), { code: 'AUDIO_NARRATION_REVIEW_SCOPE', status: 409 });
  const capability = Object.freeze({});
  approvedNativeAudioScopes.set(capability, Object.freeze({ version: APPROVED_NATIVE_AUDIO_REVIEW_SCOPE_VERSION,
    stage: 'approved-native-audio-plan-candidate', owner: String(session.owner), scopeKind: 'authoring-session',
    scopeId: String(session._id), sourceContractSignature64: plan.sourceSignature,
    approvedPlanRevision: plan.revision, approvalRunId: String(run._id) }));
  return capability;
}

export function resolveApprovedNativeAudioReviewScope(capability, expected = {}) {
  const value = capability && typeof capability === 'object' ? approvedNativeAudioScopes.get(capability) : null;
  if (!value || Object.entries(expected).some(([key, selected]) => value[key] !== selected)) {
    throw Object.assign(new Error('The native Audio review scope is not authorized for this operation.'), { code: 'AUDIO_NARRATION_REVIEW_SCOPE', status: 409 });
  }
  return value;
}
export const AUDIO_NARRATION_REVIEW_GUIDANCE = 'Audio is an ungraded listening resource. Review the complete narration against selected evidence and the instructor request. It has no answer key or learner score. The fixed opening disclosure about an AI-generated voice is application text and does not need course evidence. Check all narration facts, exclusions, language, requested coverage and explanation. Do not claim speech intelligibility, pronunciation, timing or audio/script alignment was inspected. No images, recording input, external links or invented audio files are authored by the model. Native file paths and player settings are application-owned.';
const disclosure = AUDIO_AI_VOICE_DISCLOSURE + '\n\n';
const fail = message => { throw Object.assign(new Error(message), { code: 'AUDIO_NARRATION_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const sha = value => createHash('sha256').update(value).digest('hex');
function exactFields(value, fields, label) {
  if (!object(value) || Object.keys(value).some(key => !fields.includes(key))) fail(`Use only supported ${label} fields.`);
}
function plain(value, label, maximum) {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)
    || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)
    || /<\/?[a-z!][^>]*>/iu.test(value)) fail(`${label} must be complete plain text within ${maximum} characters.`);
  const normalized = value.trim().normalize('NFC');
  if (normalized.length > maximum) fail(`${label} exceeds its normalized text limit.`);
  return normalized;
}

/** Canonical narration includes a spoken disclosure so an exported native
 * Audio package can disclose its voice without depending on an external host's
 * title rendering. Canonicalization occurs before semantic review and is
 * idempotent; no prefix is appended after the exact script has been reviewed. */
export function normalizeAudioNarrationText(value) {
  if (typeof value !== 'string') fail('Provide a narration.');
  const body = value.startsWith(disclosure) ? value.slice(disclosure.length) : value;
  const text = disclosure + plain(body, 'Narration', AUDIO_NARRATION_BODY_LIMIT);
  if (text.length > AUDIO_SYNTHESIS_LIMITS.scriptCharacters || Buffer.byteLength(text) > AUDIO_SYNTHESIS_LIMITS.scriptUtf8Bytes) {
    fail('The complete spoken narration exceeds the synthesis limit.');
  }
  return text;
}
export function audioNarrationBody(value) {
  const text = normalizeAudioNarrationText(value);
  return text.slice(disclosure.length);
}
export function audioNarrationTextReviewFacts(question) {
  const text = question?.content?.narrationText;
  if (typeof text !== 'string' || !text.trim()) fail('Provide the complete narration for the text review.');
  const openingDisclosureExcluded = text.startsWith(disclosure);
  const body = openingDisclosureExcluded ? text.slice(disclosure.length) : text;
  return { method: 'unicode-whitespace-tokens-v1', openingDisclosureExcluded,
    bodyWhitespaceTokenCount: body.trim() ? body.trim().split(/\s+/u).length : 0,
    narrationBodySHA256: sha(body) };
}
export function audioNarrationLearningGoalReviewInstruction(goals) {
  return goals.length ? [
    'REQUIRED LEARNING GOALS FOR THIS INDIVIDUAL ITEM (task data): ' + JSON.stringify(goals),
    'Return goalCoverage with exactly one {id,isCovered} verdict for EACH listed goal, using its exact ID. ' + AUDIO_NARRATION_LEARNING_SUPPORT_GUIDANCE,
    'Judge every goal in this complete narration; do not delegate missing concepts to another item. Every returned false verdict remains fatal.'
  ].join('\n\n') : '';
}
export function audioNarrationNoveltyText(question) {
  return [question.questionText, audioNarrationBody(question.content?.narrationText)].filter(Boolean).join('\n\n');
}
export function normalizeAudioNarrationContent(content, { allowPending = false, strict = true } = {}) {
  if (!object(content)) fail('Provide an Audio narration object.');
  if (strict) exactFields(content, ['narrationText', 'audioSynthesisReceiptId'], 'Audio');
  const narrationText = normalizeAudioNarrationText(content.narrationText);
  const receipt = content.audioSynthesisReceiptId;
  if (receipt === undefined && allowPending) return { narrationText };
  if (typeof receipt !== 'string' || !/^[a-f0-9]{32}$/u.test(receipt)) {
    fail('Generate and save audio for this narration before publishing it.');
  }
  // A syntactically valid ID is not an ownership check. The publication and
  // materialization boundaries must resolve its owner/scope/script binding.
  return { narrationText, audioSynthesisReceiptId: receipt };
}

export function normalizeAudioNarrationDraft(responseContent) {
  let raw;
  try { raw = JSON.parse(extractBalancedJson(responseContent)); }
  catch { fail('The model returned an incomplete narration draft.'); }
  exactFields(raw, ['questionText', 'content', 'explanation', 'correctAnswer'], 'draft');
  exactFields(raw.content, ['narrationText'], 'model-authored narration');
  if (raw.correctAnswer !== undefined && raw.correctAnswer !== null) fail('Audio narration is ungraded and has no answer key.');
  return { questionText: plain(raw.questionText, 'Listening task', 2000),
    content: normalizeAudioNarrationContent(raw.content, { allowPending: true }), correctAnswer: null,
    explanation: plain(raw.explanation, 'Activity notes', 5000) };
}
export function audioNarrationDraftSchema() {
  return { type: 'object', additionalProperties: false, required: ['questionText', 'content', 'explanation'], properties: {
    questionText: { type: 'string', minLength: 1, maxLength: 2000 },
    content: { type: 'object', additionalProperties: false, required: ['narrationText'], properties: {
      narrationText: { type: 'string', minLength: 1, maxLength: AUDIO_NARRATION_BODY_LIMIT }
    } }, explanation: { type: 'string', minLength: 1, maxLength: 5000 }
  } };
}
export function audioNarrationPrompt() {
  return `${AUDIO_NARRATION_REVIEW_GUIDANCE}\n${AUDIO_NARRATION_LEARNING_SUPPORT_GUIDANCE}\nReturn one complete JSON object: {"questionText":"A short listening task","content":{"narrationText":"Complete course-grounded narration"},"explanation":"Explain its learning purpose and source grounding."}. Narration must contain at most ${AUDIO_NARRATION_BODY_LIMIT} plain-text characters. Do not return file paths, URLs, media, player configuration, receipt IDs or an answer key. CREATE adds the fixed spoken AI-voice disclosure before semantic review; do not add one yourself. Preserve requested subject, audience, language, coverage, sequence and exclusions. Do not claim to narrate facts absent from the supplied evidence.`;
}
/** expectedScriptSHA256 comes from the immutable checkpoint taken before the
 * semantic call, never from a request or a digest recomputed after an edit. */
export function audioNarrationReviewedScript(draft, expectedScriptSHA256) {
  const narrationText = normalizeAudioNarrationContent(draft?.content, { allowPending: true }).narrationText;
  if (draft.content.narrationText !== narrationText || draft.correctAnswer !== null) {
    fail('Review the exact canonical ungraded narration before synthesis.');
  }
  if (!/^[a-f0-9]{64}$/u.test(expectedScriptSHA256 || '') || sha(narrationText) !== expectedScriptSHA256) {
    fail('The narration changed after its saved review checkpoint. Review the new narration before synthesis.');
  }
  const reviewed = { text: narrationText, sha256: expectedScriptSHA256, reviewSummary: draft.reviewSummary };
  assertReviewedAudioScript(reviewed);
  return reviewed;
}

export function assertAudioNarrationAssetBinding(draft, receipt) {
  const content = normalizeAudioNarrationContent(draft.content), scriptSHA256 = sha(content.narrationText);
  if (String(receipt?._id) !== content.audioSynthesisReceiptId || receipt.phase !== 'completed'
    || receipt.scriptSHA256 !== scriptSHA256 || receipt.asset?.metadata?.scriptSHA256 !== scriptSHA256) {
    fail('The saved audio does not belong to the current narration. Regenerate the narration and audio together.');
  }
  return content;
}
