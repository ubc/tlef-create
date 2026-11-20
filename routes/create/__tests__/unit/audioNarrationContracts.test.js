import { describe, expect, test } from '@jest/globals';
import { createHash } from 'node:crypto';
import { AUDIO_AI_VOICE_DISCLOSURE } from '../../services/audioSynthesisService.js';
import { QUESTION_REVIEW_POLICY_VERSION, QUESTION_REVIEW_VERDICT_FIELDS } from '../../services/questionReviewContract.js';
import { normalizeAudioNarrationText, normalizeAudioNarrationDraft, normalizeAudioNarrationContent,
  audioNarrationReviewedScript, audioNarrationBody, assertAudioNarrationAssetBinding,
  audioNarrationTextReviewFacts } from '../../services/audioNarrationContracts.js';
const raw = () => ({ questionText: 'Listen to the course recap.', content: { narrationText: 'Glideleaf uses Glidelux as its energy input. 中文与 café 🌿。' },
  explanation: 'A listening recap of the selected source facts.' });
const reviewed = () => ({ ...normalizeAudioNarrationDraft(JSON.stringify(raw())), reviewSummary: {
  kind: 'semantic', policyVersion: QUESTION_REVIEW_POLICY_VERSION, mediaInspection: 'not-performed',
  checks: Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(key => [key, true]))
} });
const checkpoint = draft => createHash('sha256').update(draft.content.narrationText).digest('hex');
describe('grounded Audio narration contracts before registration', () => {
  test('derived body facts count only actual whitespace tokens and exclude only the exact opening disclosure', () => {
    const body = 'One\ttwo\nthree\u00a0four. 中文没有空格';
    const plain = audioNarrationTextReviewFacts({ content: { narrationText: body } });
    const disclosed = audioNarrationTextReviewFacts({ content: { narrationText: AUDIO_AI_VOICE_DISCLOSURE + '\n\n' + body } });
    expect(plain).toMatchObject({ method: 'unicode-whitespace-tokens-v1', bodyWhitespaceTokenCount: 5, openingDisclosureExcluded: false });
    expect(disclosed).toEqual({ ...plain, openingDisclosureExcluded: true });
    expect(disclosed.narrationBodySHA256).toBe(createHash('sha256').update(body).digest('hex'));
    expect(audioNarrationTextReviewFacts({ content: { narrationText: body + '\n' + AUDIO_AI_VOICE_DISCLOSURE } }).bodyWhitespaceTokenCount).toBe(11);
    expect(() => audioNarrationTextReviewFacts({ content: { narrationText: '' } })).toThrow();
  });
  test('spoken disclosure is canonical before review, retained in the script and idempotent on edit/read round trips', () => {
    const draft = reviewed(), script = audioNarrationReviewedScript(draft, checkpoint(draft));
    expect(script.text).toBe(AUDIO_AI_VOICE_DISCLOSURE + '\n\n' + raw().content.narrationText);
    expect(normalizeAudioNarrationText(script.text)).toBe(script.text);
    expect(audioNarrationBody(script.text)).toBe(raw().content.narrationText);
    expect(script.sha256).toBe(createHash('sha256').update(script.text).digest('hex'));
  });
  test('normalization occurs before review; a later unnormalized or changed script cannot inherit the review', () => {
    const draft = reviewed(), original = checkpoint(draft); draft.content.narrationText = raw().content.narrationText;
    expect(() => audioNarrationReviewedScript(draft, original)).toThrow('exact canonical');
    draft.content.narrationText = normalizeAudioNarrationText('A different canonical narration.');
    expect(() => audioNarrationReviewedScript(draft, original)).toThrow('saved review checkpoint');
    const composed = normalizeAudioNarrationText('cafe\u0301'); expect(composed).toContain('café');
  });
  test.each(['image', 'audio', 'path', 'files', 'audioSynthesisReceiptId'])('the model cannot author %s references', field => {
    const draft = raw(); draft.content[field] = 'invented';
    expect(() => normalizeAudioNarrationDraft(JSON.stringify(draft))).toThrow();
  });
  test.each(['<img src=x>', '\ud800', 'x'.repeat(3801), '\u0000'])('invalid narration %j is rejected before synthesis', text => {
    expect(() => normalizeAudioNarrationText(text)).toThrow();
  });
  test('pending drafts cannot be published, and valid IDs alone do not establish an asset binding', () => {
    const draft = reviewed(); expect(() => normalizeAudioNarrationContent(draft.content)).toThrow('Generate and save');
    draft.content.audioSynthesisReceiptId = 'a'.repeat(32);
    const script = audioNarrationReviewedScript(draft, checkpoint(draft));
    const receipt = { _id: draft.content.audioSynthesisReceiptId, phase: 'completed', scriptSHA256: script.sha256,
      asset: { metadata: { scriptSHA256: script.sha256 } } };
    expect(assertAudioNarrationAssetBinding(draft, receipt)).toEqual(draft.content);
    expect(() => assertAudioNarrationAssetBinding(draft, { ...receipt, scriptSHA256: 'b'.repeat(64) })).toThrow('current narration');
    expect(() => assertAudioNarrationAssetBinding(draft, { ...receipt, phase: 'requesting' })).toThrow();
  });
  test('failed semantic review and authored score keys cannot reach synthesis', () => {
    const draft = reviewed(); draft.reviewSummary.checks[QUESTION_REVIEW_VERDICT_FIELDS[0]] = false;
    expect(() => audioNarrationReviewedScript(draft, checkpoint(draft))).toThrow('successful current semantic review');
    expect(() => normalizeAudioNarrationDraft(JSON.stringify({ ...raw(), correctAnswer: 'yes' }))).toThrow('no answer key');
  });
});
