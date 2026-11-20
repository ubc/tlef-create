// Test-only transport replay. No credential, database or service is accessed
// merely by importing this module. A successful SECOND live run is mandatory.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { inspectSynthesizedWav, assertReviewedAudioScript, AUDIO_SYNTHESIS_POLICY_VERSION, AUDIO_AI_VOICE_DISCLOSURE } from '../../routes/create/services/audioSynthesisService.js';
import { normalizeAudioNarrationDraft, audioNarrationReviewedScript, AUDIO_NARRATION_CONTRACT_VERSION } from '../../routes/create/services/audioNarrationContracts.js';
import { questionReviewData, normalizeRequiredLearningGoals, assessLearningGoalCoverage,
  QUESTION_REVIEW_POLICY_VERSION, QUESTION_GOAL_COVERAGE_POLICY_VERSION } from '../../routes/create/services/questionReviewContract.js';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const sha = value => createHash('sha256').update(value).digest('hex');
export const requireReplay = (condition, code) => { if (!condition) throw Object.assign(new Error(code), { code }); };
export const source = Object.freeze({
  text: 'Lumen field instruments\nIn this fictional course a talva measures wind direction, a merin records temperature, and a sorin logs rainfall. These three invented names describe distinct instrument functions.',
  pdfPages: ['Lumen observation schedule\nThe talva wind-direction log is checked at sunrise. The merin temperature log is checked at noon.',
    'Lumen observation schedule continued\nThe sorin rainfall log is checked at sunset. The three checks occur in the order sunrise, noon, sunset.'],
  docx: 'Lumen readiness markers\nThe faren marker means ready. The vesten marker means wait. The lumet marker means stop. These are invented terms used only in this fictional course.'
});
export const normalInstruction = 'AUDIO_UI_NORMAL. Create one complete ungraded listening recap, about 45 to 65 words excluding the application disclosure. Explain all three Lumen instrument functions and observation times and all three readiness marker meanings from all three selected materials. No questions, key, microphone, invented facts, URLs or grading.';
export const nativeInstruction = 'AUDIO_UI_NATIVE. Create exactly one native H5P.Audio 1.5 activity for introductory adult learners. Use the selected saved learning objective and all three attached fictional Lumen materials only. Its purpose is an ungraded listening recap. Explain all three instrument functions and observation times and all three readiness marker meanings in one complete narration of about 45 to 65 words excluding the application disclosure. No questions, answer key, score, microphone, recording, recognition, external links or invented facts. Show the native Audio plan for explicit approval before generation.';
export const caps = Object.freeze({ profile: 1, digest: 1, objectives: 1, blueprint: 1, requirements: 1,
  agent: 5, normalDraft: 1, normalReview: 1, nativeDraft: 1, nativeReview: 1, normalSpeech: 1, nativeSpeech: 1, embedding: 64 });
const words = ['talva', 'merin', 'sorin', 'wind', 'temperature', 'rainfall', 'sunrise', 'noon', 'sunset', 'faren', 'vesten', 'lumet', 'ready', 'wait', 'stop'];
const hasEvidence = value => words.every(word => value.toLowerCase().includes(word)) && !value.includes('DECOYQA');
async function boundedFile(directory, name, maximum) {
  const filename = path.join(directory, name), stat = await fs.lstat(filename);
  requireReplay(stat.isFile() && !stat.isSymbolicLink() && stat.size > 0 && stat.size <= maximum, 'REPLAY_FILE_BOUNDARY');
  return fs.readFile(filename);
}
export async function loadReplayStage({ directory, reportSHA256, kind } = {}) {
  requireReplay(['normal', 'native'].includes(kind), 'REPLAY_STAGE_REQUIRED');
  requireReplay(typeof directory === 'string' && /^[a-f0-9]{64}$/u.test(reportSHA256 || ''), 'SECOND_REPORT_BINDING_REQUIRED');
  const absolute = path.resolve(directory), base = path.join(root, kind === 'normal'
    ? 'output/h5p-audio-live-acceptance' : 'output/h5p-audio-native-live-acceptance');
  requireReplay(path.dirname(absolute) === base && /^[a-f0-9]{32}$/u.test(path.basename(absolute))
    && await fs.realpath(absolute) === absolute, 'SECOND_RUN_DIRECTORY_REQUIRED');
  const reportBytes = await boundedFile(absolute, 'report.json', 1024 * 1024);
  requireReplay(sha(reportBytes) === reportSHA256, 'SECOND_REPORT_SHA_CHANGED');
  const report = JSON.parse(reportBytes);
  const authorizedNormalPartial = kind === 'normal' && path.basename(absolute) === '61a39c39d9c24c60ae1ecd033e424009'
    && report.version === 'audio-live-material-acceptance-v2' && report.success === false
    && report.firstFailure?.stage === 'native_authoring_create_and_plan' && report.calls?.normalTts === 1 && report.calls?.nativeTts === 0 && report.calls.tts === 1;
  const nativeSuccess = kind === 'native' && report.version === 'audio-native-live-material-acceptance-v1' && report.nativeOnly === true
    && report.success === true && !report.firstFailure && report.calls?.nativeTts === 1 && report.calls.normalTts === 0
    && report.calls.tts === 1 && report.calls.lo === 0 && report.calls.normal === 0;
  requireReplay((authorizedNormalPartial || nativeSuccess) && report.cleanup?.artifactPreservation?.complete === true
    && report.cleanup.ownDatabaseDropped === true && report.cleanup.ownCollectionDropped === true
    && report.cleanup.workersDrained === true && report.cleanup.loopbackClosed === true && report.cleanup.ownTemporaryRemoved === true,
  'QUALIFIED_STAGE_EVIDENCE_REQUIRED');
  const files = [{ name: 'report.json', sha256: sha(reportBytes) }];
  {
    const narrationBytes = await boundedFile(absolute, kind + '-reviewed-narration.json', 256 * 1024);
    const textBytes = await boundedFile(absolute, kind + '-narration.txt', 12000);
    const wav = await boundedFile(absolute, kind + '-audio.wav', 10 * 1024 * 1024);
    const narration = JSON.parse(narrationBytes), text = textBytes.toString('utf8'), question = narration.questionData;
    requireReplay(Buffer.from(text).equals(textBytes) && question?.content?.narrationText === text
      && narration.scriptSHA256 === sha(textBytes), 'SECOND_SCRIPT_MISMATCH');
    assertReviewedAudioScript({ text, sha256: narration.scriptSHA256, reviewSummary: question.reviewSummary });
    const snapshotBytes = await boundedFile(absolute, 'private-paid-checkpoints-final.json', 2 * 1024 * 1024);
    const preservationBytes = await boundedFile(absolute, 'paid-artifact-preservation.json', 256 * 1024);
    const snapshot = JSON.parse(snapshotBytes), preservation = JSON.parse(preservationBytes);
    requireReplay(preservation.complete === true && isDeepStrictEqual(preservation, report.cleanup.artifactPreservation), 'STAGE_PRESERVATION_MISMATCH');
    const generation = snapshot.generation.find(item => String(item._id) === narration.receiptId);
    const synthesis = snapshot.synthesis.find(item => String(item._id) === question.content.audioSynthesisReceiptId);
    requireReplay(generation?.phase === 'completed' && synthesis?.phase === 'completed'
      && generation.contractVersion === AUDIO_NARRATION_CONTRACT_VERSION && generation.reviewPolicyVersion === QUESTION_REVIEW_POLICY_VERSION
      && generation.goalPolicyVersion === QUESTION_GOAL_COVERAGE_POLICY_VERSION
      && generation.scopeKind === (kind === 'normal' ? 'quiz' : 'authoring-session') && synthesis.scopeKind === generation.scopeKind
      && String(generation.owner) === String(synthesis.owner) && String(generation.scopeId) === String(synthesis.scopeId)
      && synthesis.operationId === 'audio-narration:' + generation._id && synthesis.generationSignature === generation.inputHash
      && generation.audioSynthesisReceiptId === String(synthesis._id) && generation.preReviewScriptSHA256 === sha(textBytes)
      && synthesis.scriptSHA256 === sha(textBytes) && narration.sourceContractSignature64 === generation.sourceContractSignature64
      && narration.generationSignature === generation.inputHash, 'STAGE_COMPLETED_OWNED_RECEIPTS_REQUIRED');
    const normalized = normalizeAudioNarrationDraft(JSON.stringify(generation.preReviewDraft));
    requireReplay(isDeepStrictEqual(normalized, generation.preReviewDraft)
      && isDeepStrictEqual(questionReviewData(generation.reviewedDraft), generation.preReviewDraft)
      && generation.reviewedDraft.qualityReview === 'ai-semantic-reviewed', 'STAGE_ORIGINAL_REVIEW_CHANGED');
    audioNarrationReviewedScript(generation.reviewedDraft, generation.preReviewScriptSHA256);
    const goals = normalizeRequiredLearningGoals(generation.requirements.requiredLearningGoals);
    requireReplay(assessLearningGoalCoverage(goals, generation.reviewedDraft.reviewSummary.goalCoverage).valid, 'STAGE_REQUIRED_GOALS_CHANGED');
    requireReplay(generation.result.questionData.content.narrationText === text
      && generation.result.questionData.content.audioSynthesisReceiptId === String(synthesis._id)
      && generation.reviewedDraft.questionText === question.questionText && generation.reviewedDraft.explanation === question.explanation,
    'STAGE_RESULT_CHANGED');
    const inspected = inspectSynthesizedWav(wav);
    const checkpoint = report.checkpoints.find(item => item.name === (kind === 'normal'
      ? 'normal_review_novelty_saved_published_reload_export' : 'native_actual_session_approve_review_tts_version_accept_reload_export'));
    requireReplay(checkpoint?.scriptSHA256 === sha(textBytes) && checkpoint.audioSHA256 === inspected.sha256
      && checkpoint.audioBytes === wav.length && question.correctAnswer === null, 'SECOND_WAV_CHECKPOINT_MISMATCH');
    const packageFile = await boundedFile(absolute, kind + '-audio.h5p', 30 * 1024 * 1024);
    requireReplay(sha(packageFile) === checkpoint.packageSHA256, 'STAGE_NATIVE_PACKAGE_CHANGED');
    files.push({ name: kind + '-audio.h5p', sha256: sha(packageFile) });
    requireReplay(synthesis.asset?.sha256 === inspected.sha256 && synthesis.asset.bytes === wav.length
      && synthesis.asset.metadata?.policyVersion === AUDIO_SYNTHESIS_POLICY_VERSION
      && synthesis.asset.metadata?.scriptSHA256 === sha(textBytes) && synthesis.asset.metadata.model === 'gpt-4o-mini-tts'
      && synthesis.asset.metadata.voice === 'coral' && synthesis.asset.metadata.requestCount === 1 && synthesis.asset.metadata.retries === 0,
    'STAGE_RECEIPT_WAV_RECIPE_MISMATCH');
    const preserved = preservation.audio.find(item => item.synthesisReceiptId === String(synthesis._id)
      && item.generationReceiptId === String(generation._id) && item.verifiedOwnedReceipt === true);
    requireReplay(preserved?.scriptSHA256 === sha(textBytes) && preserved.sha256 === inspected.sha256 && preserved.bytes === wav.length
      && /^[A-Za-z0-9._-]+$/u.test(preserved.filename), 'STAGE_OWNED_PRESERVATION_REQUIRED');
    const preservedWav = await boundedFile(absolute, preserved.filename, 10 * 1024 * 1024);
    requireReplay(preservedWav.equals(wav), 'STAGE_PRESERVED_WAV_CHANGED');
    if (kind === 'normal') requireReplay(snapshot.questions.some(item => item.type === 'audio'
      && String(item.createdBy) === String(generation.owner) && String(item.quiz) === String(generation.scopeId)
      && item.content?.narrationText === text && item.content.audioSynthesisReceiptId === String(synthesis._id)), 'STAGE_SAVED_QUESTION_REQUIRED');
    if (kind === 'native') {
      requireReplay(snapshot.generation.length === 1 && snapshot.synthesis.length === 1 && snapshot.questions.length === 0,
        'NATIVE_ONLY_RECEIPTS_REQUIRED');
      const publicCheckpoint = report.checkpoints.find(item => item.name === 'native_http_verified_narration_projection');
      const noNormal = report.checkpoints.find(item => item.name === 'native_only_no_normal_or_lo_generation');
      requireReplay(publicCheckpoint?.candidateAvailable === true && publicCheckpoint.acceptedAvailable === true
        && publicCheckpoint.reloadedAvailable === true && publicCheckpoint.taskScriptNotesDisclosureExact === true
        && publicCheckpoint.safeFieldsOnly === true && publicCheckpoint.zeroPaidReadsAndExport === true
        && noNormal?.newNormalJobs === 0 && noNormal.newQuestions === 0 && noNormal.newLoModelCalls === 0 && noNormal.newNativeAudio === 1,
      'NATIVE_ONLY_HTTP_CHECKPOINTS_REQUIRED');
      const projectionBytes = await boundedFile(absolute, 'native-http-narration-projection.json', 256 * 1024);
      const projection = JSON.parse(projectionBytes);
      const expected = { available: true, questionText: question.questionText, narrationText: text, explanation: question.explanation,
        aiGeneratedVoice: true, disclosure: AUDIO_AI_VOICE_DISCLOSURE };
      requireReplay(['candidate', 'accepted', 'reloaded'].every(name => isDeepStrictEqual(projection[name], expected))
        && projection.exactReviewedDraft === true && projection.noPrivateProjectionFields === true && projection.zeroPaidReadsAndExport === true,
      'NATIVE_HTTP_PROJECTION_CHANGED');
      for (const [name, state] of [['native-candidate-session.json', 'candidate'], ['native-accepted-session.json', 'accepted']]) {
        const bytes = await boundedFile(absolute, name, 1024 * 1024), session = JSON.parse(bytes);
        const version = session.versions.find(item => item.id === projection.versionId);
        requireReplay(version?.state === state && isDeepStrictEqual(version.audioNarration, expected)
          && (state === 'candidate' ? session.candidateVersionId === projection.versionId
            : session.currentVersionId === projection.versionId && session.candidateVersionId === null), 'NATIVE_SAVED_VERSION_CHANGED');
        files.push({ name, sha256: sha(bytes) });
      }
      files.push({ name: 'native-http-narration-projection.json', sha256: sha(projectionBytes) });
    }
    for (const [name, bytes] of [[kind + '-reviewed-narration.json', narrationBytes], [kind + '-narration.txt', textBytes], [kind + '-audio.wav', wav]]) files.push({ name, sha256: sha(bytes) });
    for (const [name, bytes] of [['private-paid-checkpoints-final.json', snapshotBytes], ['paid-artifact-preservation.json', preservationBytes], [preserved.filename, preservedWav]]) files.push({ name, sha256: sha(bytes) });
    let objective;
    if (kind === 'normal') {
      const objectiveBytes = await boundedFile(absolute, 'learning-objective.json', 256 * 1024); objective = JSON.parse(objectiveBytes);
      requireReplay(typeof objective.text === 'string' && objective.text.length > 0 && objective.text.length <= 500, 'SECOND_OBJECTIVE_REQUIRED');
      files.push({ name: 'learning-objective.json', sha256: sha(objectiveBytes) });
    }
    return { directory: absolute, reportSHA256, files, objective,
      qualification: { stage: kind, overallRunSuccess: report.success, exactStageCheckpoint: checkpoint.name, completedOwnedReceipt: true },
      sample: { text, scriptSHA256: sha(textBytes), wav, audioSHA256: inspected.sha256, durationSeconds: inspected.durationSeconds,
        draft: { questionText: question.questionText, content: { narrationText: text }, explanation: question.explanation, correctAnswer: null } } };
  }
}
export async function loadReplayRun({ normalDirectory = process.env.CREATE_AUDIO_UI_NORMAL_RUN,
  normalReportSHA256 = process.env.CREATE_AUDIO_UI_NORMAL_REPORT_SHA256, nativeDirectory = process.env.CREATE_AUDIO_UI_NATIVE_RUN,
  nativeReportSHA256 = process.env.CREATE_AUDIO_UI_NATIVE_REPORT_SHA256 } = {}) {
  const normal = await loadReplayStage({ directory: normalDirectory, reportSHA256: normalReportSHA256, kind: 'normal' });
  const native = await loadReplayStage({ directory: nativeDirectory, reportSHA256: nativeReportSHA256, kind: 'native' });
  return { reportSHA256: sha(normal.reportSHA256 + '\n' + native.reportSHA256),
    stages: { normal: { directory: normal.directory, reportSHA256: normal.reportSHA256, qualification: normal.qualification },
      native: { directory: native.directory, reportSHA256: native.reportSHA256, qualification: native.qualification } },
    files: [...normal.files.map(file => ({ ...file, stage: 'normal' })), ...native.files.map(file => ({ ...file, stage: 'native' }))],
    objective: normal.objective, samples: { normal: normal.sample, native: native.sample } };
}

export function createReplayRouter(run) {
  const counts = Object.fromEntries(Object.keys(caps).map(key => [key, 0])), requests = [], violations = [];
  const charge = (kind, input) => {
    requireReplay(kind in caps && ++counts[kind] <= caps[kind], 'REPLAY_DISPATCH_BUDGET');
    requests.push({ kind, inputSHA256: sha(JSON.stringify(input)) });
  };
  const fail = code => { violations.push(code); requireReplay(false, code); };
  const sections = prompt => [...new Set(prompt.match(/\bM\d+-S\d+\b/gu) || [])];
  const goalIds = prompt => {
    const schema = JSON.parse(prompt.split('OUTPUT SCHEMA: ')[1]?.split('\n\nQUESTION TYPE')[0] || '{}');
    return schema.properties?.goalCoverage?.items?.properties?.id?.enum || [];
  };
  function completion(body) {
    requireReplay(body.model === 'gpt-4o-mini', 'REPLAY_COMPLETION_MODEL');
    requireReplay(Array.isArray(body.messages) && body.messages.length <= 8 && body.messages.every(message => typeof message.content === 'string'), 'REPLAY_MESSAGES');
    const prompt = body.messages.map(message => message.content).join('\n');
    requireReplay(prompt.length > 0 && prompt.length <= 200000, 'REPLAY_PROMPT_BOUND');
    let kind, payload;
    if (prompt.startsWith('Analyze this deterministic course-material inventory')) {
      kind = 'profile'; requireReplay(hasEvidence(prompt), 'REPLAY_PROFILE_EVIDENCE');
      payload = { clusters: [{ title: 'Lumen field procedures', role: 'concept', sectionIds: sections(prompt),
        keyConcepts: words, assessableSkills: ['Explain the functions, observation times and readiness markers.'], assessmentSignals: [] }] };
    } else if (prompt.startsWith('Create an instructional digest from potentially noisy course material.')) {
      kind = 'digest'; requireReplay(hasEvidence(prompt), 'REPLAY_DIGEST_EVIDENCE');
      payload = { materialQuality: 'structured', ignoredNoise: [], recommendedObjectiveCount: 1, instructionalTopics: [{
        topic: 'Lumen field procedures', sourceSectionIds: sections(prompt), subtopics: ['Instrument functions', 'Observation schedule', 'Readiness markers'],
        teachableConcepts: words, assessableSkills: ['Explain the supplied procedures.'], backgroundOnly: false }], coverageNotes: 'All three supplied source sections.' };
    } else if (prompt.startsWith('You are an educational design expert helping instructors create learning objectives from course materials.')) {
      kind = 'objectives'; requireReplay(hasEvidence(prompt), 'REPLAY_LO_EVIDENCE');
      payload = { generationSummary: ['One goal covers the three supplied fictional Lumen sections.'], objectives: [{
        title: 'Explain Lumen field procedures', text: run.objective.text, topic: 'Lumen field procedures', sourceOutlineSection: 'Lumen field procedures',
        sourceSectionIds: sections(prompt), subpoints: ['Explain talva, merin and sorin instrument functions.', 'Explain sunrise, noon and sunset observation times.',
          'Explain the faren ready, vesten wait and lumet stop markers.'], bloomLevel: 'understand', rationale: 'Uses all three selected fictional source sections.' }] };
    } else if (prompt.includes('AUDIO_UI_BLUEPRINT_REPLAY') && prompt.includes('"planItems"')) {
      kind = 'blueprint'; requireReplay(prompt.includes(run.objective.text), 'REPLAY_BLUEPRINT_OBJECTIVE');
      payload = { recommendedTotalQuestions: 1, totalQuestionRationale: 'One ungraded listening resource.', planItems: [{ type: 'audio',
        learningObjectiveIndex: 0, count: 1, difficulty: 'moderate', bloomLevel: 'understand', focusArea: 'AUDIO_UI_NORMAL. Lumen field procedures',
        rationale: 'Recap all supplied source facts.' }] };
    } else if (prompt.startsWith('Assess whether an instructor brief is clear enough')) {
      kind = 'requirements'; requireReplay(prompt.includes(nativeInstruction), 'REPLAY_NATIVE_REQUIREMENTS');
      payload = { ready: true, reply: 'The selected Lumen materials and ungraded Audio request are ready for a plan.', clarification: [] };
    } else if (prompt.includes('END OF TASK DATA. Respond with one action decision')) {
      kind = 'agent'; requireReplay(prompt.includes('AUDIO_UI_NATIVE') && prompt.includes('H5P.Audio 1.5'), 'REPLAY_NATIVE_AGENT');
      const dataStart = prompt.lastIndexOf('\n{"mode":'), dataEnd = prompt.indexOf('\nEND OF TASK DATA.', dataStart);
      const data = JSON.parse(prompt.slice(dataStart + 1, dataEnd));
      requireReplay(data.courseScope === 'Only instructor-selected material and objective IDs' && data.selectedMaterialIds.length === 3
        && data.selectedObjectiveIds.length === 1 && data.buildAuthorized === true, 'REPLAY_NATIVE_SCOPE');
      const lookup = data.observations.filter(item => item.tool === 'list_activity_types').at(-1)?.result;
      if (lookup?.types?.some(item => item.library === 'H5P.Audio 1.5' && item.mode === 'generate')) payload = {
        action: 'build_native_plan', library: 'H5P.Audio 1.5', reply: 'Review the source-grounded ungraded Audio plan before generation.', clarification: [] };
      else { requireReplay(!lookup || Number.isInteger(lookup.nextOffset), 'REPLAY_AUDIO_CAPABILITY_MISSING'); payload = {
        action: 'tool', tool: 'list_activity_types', arguments: { representation: 'native-h5p', container: 'standalone', offset: lookup?.nextOffset || 0, limit: 20 } }; }
    } else if (prompt.startsWith('Audio is an ungraded listening resource.') && prompt.includes('Treat the following JSON as course/instructor task data')) {
      const context = JSON.parse(prompt.slice(prompt.lastIndexOf('\n\n{') + 2));
      const selected = context.instructorRequest.includes('AUDIO_UI_NORMAL') ? 'normal' : context.instructorRequest.includes('AUDIO_UI_NATIVE') ? 'native' : null;
      requireReplay(selected && hasEvidence(JSON.stringify(context.evidence)), 'REPLAY_AUDIO_DRAFT_EVIDENCE');
      kind = selected + 'Draft'; payload = run.samples[selected].draft;
    } else if (prompt.startsWith('Independently assess exactly ONE existing learning activity draft.') && prompt.includes('QUESTION TYPE (task data): audio\n')) {
      const draft = JSON.parse(prompt.split('DRAFT (task data): ').at(-1));
      const instructor = prompt.split('CURRENT INSTRUCTOR REQUEST (task data): ')[1]?.split('\n\nPREVIOUS CHECK')[0] || '';
      const selected = instructor.includes('AUDIO_UI_NORMAL') ? 'normal' : instructor.includes('AUDIO_UI_NATIVE') ? 'native' : null;
      const evidence = prompt.split('SOURCE EXCERPTS (task data): ')[1]?.split('\n\nINSTRUCTOR CONTEXT')[0] || '';
      requireReplay(selected && isDeepStrictEqual(draft, run.samples[selected].draft) && hasEvidence(evidence), 'REPLAY_AUDIO_REVIEW_EXACT_DRAFT');
      kind = selected + 'Review'; payload = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true,
        feedbackIsConsistent: true, followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [],
        goalCoverage: goalIds(prompt).map(id => ({ id, isCovered: true })) };
    } else return fail('REPLAY_UNEXPECTED_MODEL_REQUEST');
    charge(kind, body); return payload;
  }
  function speech(body) {
    requireReplay(Object.keys(body).sort().join(',') === 'input,model,response_format,voice' && body.model === 'gpt-4o-mini-tts'
      && body.voice === 'coral' && body.response_format === 'wav' && typeof body.input === 'string', 'REPLAY_SPEECH_RECIPE');
    const selected = ['normal', 'native'].find(name => counts[name + 'Review'] === 1 && counts[name + 'Speech'] === 0
      && body.input === run.samples[name].text && sha(body.input) === run.samples[name].scriptSHA256);
    requireReplay(selected && counts[selected + 'Review'] === 1, 'REPLAY_SPEECH_SCRIPT_MISMATCH');
    charge(selected + 'Speech', body); return run.samples[selected].wav;
  }
  function embedding(body) {
    requireReplay(body.model === 'text-embedding-3-small', 'REPLAY_EMBEDDING_MODEL');
    const values = Array.isArray(body.input) ? body.input : [body.input];
    requireReplay(values.length > 0 && values.length <= 32 && values.every(value => typeof value === 'string' && value.length > 0 && value.length <= 30000), 'REPLAY_EMBEDDING_INPUT');
    charge('embedding', body);
    return { object: 'list', data: values.map((value, index) => {
      const vector = new Array(1536).fill(0); vector[0] = 1;
      for (const word of value.toLowerCase().match(/[a-z]+/gu) || []) vector[1 + parseInt(sha(word).slice(0, 6), 16) % 1535] += 0.1;
      return { object: 'embedding', index, embedding: vector };
    }), usage: { prompt_tokens: 1, total_tokens: 1 } };
  }
  return { completion, speech, embedding, counts, requests, violations, noteViolation: code => violations.push(code),
    proof: () => ({ fixtureOnly: true, externalProviderRequests: 0, reportSHA256: run.reportSHA256, counts: { ...counts },
      requests: [...requests], violations: [...violations], samples: Object.fromEntries(Object.entries(run.samples).map(([kind, sample]) =>
        [kind, { scriptSHA256: sample.scriptSHA256, audioSHA256: sample.audioSHA256, bytes: sample.wav.length }])) }) };
}
