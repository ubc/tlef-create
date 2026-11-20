import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { loadAudioLocalRun, normalEvidence } from './audioLocalFixture.mjs';
import { assertAudioLocalSavedReceipts } from './audioLocalReceiptProof.mjs';

// Unit-only constructed state is never written as an acceptance artifact.
async function unitSnapshot() {
  const fixture = await loadAudioLocalRun();
  const old = JSON.parse(await fs.readFile(normalEvidence.directory + '/private-paid-checkpoints-final.json'));
  const generation = structuredClone(old.generation.filter(row => row.scopeKind === 'quiz'));
  const synthesis = structuredClone(old.synthesis.filter(row => row.scopeKind === 'quiz'));
  assert.equal(generation.length, 1); assert.equal(synthesis.length, 1);
  const native = structuredClone(generation[0]), audio = structuredClone(synthesis[0]);
  const session = { _id: 'e'.repeat(24), owner: native.owner, autoApprove: false, currentVersionId: 'f'.repeat(24), candidateVersionId: null };
  const approval = { _id: 'b'.repeat(24), sessionId: session._id, owner: native.owner, kind: 'approve', status: 'succeeded' };
  native._id = 'c'.repeat(32); native.scopeKind = 'authoring-session'; native.scopeId = session._id;
  native.audioSynthesisReceiptId = 'd'.repeat(32); audio._id = native.audioSynthesisReceiptId;
  audio.scopeKind = native.scopeKind; audio.scopeId = session._id; audio.operationId = 'audio-narration:' + native._id;
  native.result.questionData.content.audioSynthesisReceiptId = audio._id;
  const version = { _id: session.currentVersionId, sessionId: session._id, owner: native.owner, runId: approval._id,
    state: 'accepted', library: 'H5P.Audio 1.5', nativeSourceContract: { audioNarration: {
      generationReceiptId: native._id, audioSynthesisReceiptId: audio._id, scriptSHA256: native.preReviewScriptSHA256 } } };
  generation.push(native); synthesis.push(audio);
  return { fixture, state: { syntheticOnly: true, collections: { audionarrationgenerationreceipts: generation,
    audiosynthesisreceipts: synthesis, questions: old.questions.filter(row => row.type === 'audio'),
    studioauthoringsessions: [session], studioauthoringversions: [version], studioauthoringruns: [approval] } } };
}
test('pure receipt verifier requires two completed independent scopes and exact immutable source script/WAV', async () => {
  const { state, fixture } = await unitSnapshot(); const proof = assertAudioLocalSavedReceipts(state, fixture);
  assert.equal(proof.nativeProviderAccepted, false); assert.equal(proof.twoFreshAppReceiptScopes, true);
  assert.notEqual(proof.lanes.quiz.synthesisReceiptId, proof.lanes['authoring-session'].synthesisReceiptId);
});
test('changed source, receipt binding, review checkpoint, native acceptance or approval never qualifies', async () => {
  const { state, fixture } = await unitSnapshot();
  for (const corrupt of [
    row => { row.collections.audionarrationgenerationreceipts[1].phase = 'review-completed'; },
    row => { row.collections.audiosynthesisreceipts[1].scopeId = '0'.repeat(24); },
    row => { row.collections.audiosynthesisreceipts[1].asset.metadata.requestCount = 2; },
    row => { row.collections.audionarrationgenerationreceipts[1].preReviewDraft.content.narrationText += ' Changed'; },
    row => { row.collections.audiosynthesisreceipts[1].asset.sha256 = '0'.repeat(64); },
    row => { row.collections.studioauthoringsessions[0].autoApprove = true; },
    row => { row.collections.studioauthoringversions[0].state = 'candidate'; },
    row => { row.collections.studioauthoringruns = []; },
    row => { row.collections.studioauthoringruns[0].status = 'failed'; },
    row => { row.collections.audiosynthesisreceipts.pop(); }
  ]) { const changed = structuredClone(state); corrupt(changed); assert.throws(() => assertAudioLocalSavedReceipts(changed, fixture)); }
});
