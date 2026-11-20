// Pure checks over the final synthetic app snapshot; no database or media I/O.
import { isDeepStrictEqual } from 'node:util';
import { sha, requireReplay } from './audioNarrationReplay.mjs';
import { audioNarrationReviewedScript, AUDIO_NARRATION_CONTRACT_VERSION } from '../../routes/create/services/audioNarrationContracts.js';
import { AUDIO_SYNTHESIS_POLICY_VERSION } from '../../routes/create/services/audioSynthesisService.js';
import { questionReviewData, QUESTION_REVIEW_POLICY_VERSION, QUESTION_GOAL_COVERAGE_POLICY_VERSION,
  normalizeRequiredLearningGoals, assessLearningGoalCoverage } from '../../routes/create/services/questionReviewContract.js';

export function assertAudioLocalSavedReceipts(snapshot, fixture) {
  const rows = snapshot?.collections, sample = fixture?.samples?.normal;
  requireReplay(snapshot?.syntheticOnly === true && fixture?.mode === 'audio-local-ui-fixture-v1'
    && fixture.nativeProviderAccepted === false && sample?.scriptSHA256 === sha(sample.text)
    && sample.audioSHA256 === sha(sample.wav), 'AUDIO_LOCAL_SNAPSHOT_SCOPE');
  const generation = rows?.audionarrationgenerationreceipts, synthesis = rows?.audiosynthesisreceipts;
  requireReplay(Array.isArray(generation) && generation.length === 2 && Array.isArray(synthesis) && synthesis.length === 2
    && new Set(generation.map(row => row._id)).size === 2 && new Set(synthesis.map(row => row._id)).size === 2
    && new Set(generation.map(row => row.scopeKind)).size === 2
    && generation.every(row => ['quiz', 'authoring-session'].includes(row.scopeKind)), 'AUDIO_LOCAL_TWO_FRESH_RECEIPTS');
  const lanes = {};
  for (const row of generation) {
    const audio = synthesis.find(value => String(value._id) === row.audioSynthesisReceiptId);
    requireReplay(row.phase === 'completed' && audio?.phase === 'completed'
      && String(row.owner) === String(audio.owner) && String(row.scopeId) === String(audio.scopeId)
      && row.scopeKind === audio.scopeKind && audio.operationId === 'audio-narration:' + row._id
      && audio.generationSignature === row.inputHash && row.preReviewScriptSHA256 === sample.scriptSHA256
      && row.contractVersion === AUDIO_NARRATION_CONTRACT_VERSION && row.reviewPolicyVersion === QUESTION_REVIEW_POLICY_VERSION
      && row.goalPolicyVersion === QUESTION_GOAL_COVERAGE_POLICY_VERSION
      && audio.scriptSHA256 === sample.scriptSHA256, 'AUDIO_LOCAL_RECEIPT_BINDING');
    requireReplay(isDeepStrictEqual(row.preReviewDraft, sample.draft)
      && isDeepStrictEqual(questionReviewData(row.reviewedDraft), sample.draft)
      && row.reviewedDraft.qualityReview === 'ai-semantic-reviewed', 'AUDIO_LOCAL_EXACT_REVIEWED_DRAFT');
    audioNarrationReviewedScript(row.reviewedDraft, sample.scriptSHA256);
    requireReplay(assessLearningGoalCoverage(normalizeRequiredLearningGoals(row.requirements.requiredLearningGoals),
      row.reviewedDraft.reviewSummary.goalCoverage).valid, 'AUDIO_LOCAL_GOAL_COVERAGE');
    const content = row.result?.questionData?.content;
    requireReplay(content?.narrationText === sample.text && content.audioSynthesisReceiptId === String(audio._id)
      && audio.asset?.sha256 === sample.audioSHA256 && audio.asset.bytes === sample.wav.length
      && audio.asset.metadata?.scriptSHA256 === sample.scriptSHA256
      && audio.asset.metadata.policyVersion === AUDIO_SYNTHESIS_POLICY_VERSION
      && audio.asset.metadata.model === 'gpt-4o-mini-tts' && audio.asset.metadata.voice === 'coral'
      && audio.asset.metadata.requestCount === 1 && audio.asset.metadata.retries === 0, 'AUDIO_LOCAL_RESULT_WAV_BINDING');
    if (row.scopeKind === 'quiz') {
      requireReplay(rows.questions?.length === 1 && rows.questions.some(question => question.type === 'audio'
        && String(question.quiz) === String(row.scopeId) && String(question.createdBy) === String(row.owner)
        && isDeepStrictEqual(question.content, content) && question.correctAnswer === null), 'AUDIO_LOCAL_SAVED_NORMAL_QUESTION');
    } else {
      const session = rows.studioauthoringsessions?.find(value => String(value._id) === String(row.scopeId));
      const version = rows.studioauthoringversions?.find(value => String(value._id) === String(session?.currentVersionId));
      const contract = version?.nativeSourceContract?.audioNarration;
      const approval = rows.studioauthoringruns?.filter(value => value.kind === 'approve'
        && String(value.sessionId) === String(session?._id));
      requireReplay(session && session.autoApprove === false && !session.candidateVersionId
        && String(session.owner) === String(row.owner) && version?.state === 'accepted'
        && String(version.owner) === String(row.owner) && String(version.sessionId) === String(session._id)
        && version.library === 'H5P.Audio 1.5' && contract?.generationReceiptId === String(row._id)
        && contract.audioSynthesisReceiptId === String(audio._id) && contract.scriptSHA256 === sample.scriptSHA256
        && approval?.length === 1 && approval[0].status === 'succeeded'
        && String(version.runId) === String(approval[0]._id), 'AUDIO_LOCAL_ACCEPTED_NATIVE_APPROVAL');
    }
    lanes[row.scopeKind] = { generationReceiptId: String(row._id), synthesisReceiptId: String(audio._id),
      scriptSHA256: sample.scriptSHA256, audioSHA256: sample.audioSHA256, bytes: sample.wav.length, completed: true };
  }
  return { fixtureMode: fixture.mode, nativeProviderAccepted: false, exactNormalSampleInBothLanes: true,
    twoFreshAppReceiptScopes: true, explicitNativeApprovalAndAcceptance: true, lanes };
}
