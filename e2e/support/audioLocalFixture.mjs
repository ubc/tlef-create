// Source-only import: the normal stage is qualified from saved synthetic files.
// Native uses that EXACT normal text/WAV as an explicitly local UI fixture.
// This never manufactures a native live report or weakens its separate loader.
import { isDeepStrictEqual } from 'node:util';
import { loadReplayStage, sha, source, normalInstruction, nativeInstruction, caps, requireReplay, root } from './audioNarrationReplay.mjs';
export { assertAudioLocalSavedReceipts } from './audioLocalReceiptProof.mjs';
export { sha, source, normalInstruction, nativeInstruction, caps, requireReplay, root };
export const requireFixture = requireReplay;
export const normalFocus = 'AUDIO_UI_NORMAL. Create one ungraded listening recap covering all three Lumen instrument functions and observation times, in order, and faren/vesten/lumet readiness meanings from all three selected materials. No questions, key, microphone, links or invented facts.';
export const normalEvidence = Object.freeze({ directory: root + '/output/h5p-audio-live-acceptance/61a39c39d9c24c60ae1ecd033e424009',
  reportSHA256: '67bed16ce879b16eed838106cf2eaf502723c3992b954bac592f7637cbbde418' });
const words = ['talva', 'merin', 'sorin', 'wind', 'temperature', 'rainfall', 'sunrise', 'noon', 'sunset', 'faren', 'vesten', 'lumet', 'ready', 'wait', 'stop'];
const hasEvidence = value => words.every(word => value.toLowerCase().includes(word)) && !value.includes('DECOYQA');
export async function loadAudioLocalRun() {
  const normal = await loadReplayStage({ ...normalEvidence, kind: 'normal' });
  return { mode: 'audio-local-ui-fixture-v1', nativeProviderAccepted: false, externalProviderRequests: 0,
    reportSHA256: normal.reportSHA256, files: normal.files, objective: normal.objective,
    qualification: { normalSource: normal.qualification, nativeSource: 'Exact same qualified normal WAV/text fixture; no native provider result exists.' },
    samples: { normal: normal.sample, native: { ...normal.sample, draft: structuredClone(normal.sample.draft) } } };
}
export function createAudioLocalRouter(run) {
  const counts = Object.fromEntries(Object.keys(caps).map(key => [key, 0])), requests = [], violations = [];
  const charge = (kind, input) => {
    requireReplay(kind in caps && ++counts[kind] <= caps[kind], 'REPLAY_DISPATCH_BUDGET');
    requests.push({ kind, inputSHA256: sha(JSON.stringify(input)) });
  };
  const fail = code => { violations.push(code); requireReplay(false, code); };
  const sections = prompt => [...new Set(prompt.match(/\bM\d+-S\d+\b/gu) || [])];
  const reviewGoals = prompt => {
    const schema = JSON.parse(prompt.split('OUTPUT SCHEMA: ')[1]?.split('\n\nQUESTION TYPE')[0] || '{}');
    requireReplay(Array.isArray(schema.required), 'AUDIO_LOCAL_REVIEW_SCHEMA_REQUIRED');
    if (!schema.required.includes('goalCoverage')) return {};
    const ids = schema.properties?.goalCoverage?.items?.properties?.id?.enum;
    requireReplay(Array.isArray(ids) && ids.length > 0 && ids.length <= 12 && new Set(ids).size === ids.length
      && ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= 120), 'AUDIO_LOCAL_REVIEW_GOALS_INVALID');
    return { goalCoverage: ids.map(id => ({ id, isCovered: true })) };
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
        learningObjectiveIndex: 0, count: 1, difficulty: 'moderate', bloomLevel: 'understand', focusArea: normalFocus,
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
        ...reviewGoals(prompt) };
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
    proof: () => ({ fixtureOnly: true, nativeProviderAccepted: false, fixtureMode: 'audio-local-ui-fixture-v1', externalProviderRequests: 0, reportSHA256: run.reportSHA256, counts: { ...counts },
      requests: [...requests], violations: [...violations], samples: Object.fromEntries(Object.entries(run.samples).map(([kind, sample]) =>
        [kind, { scriptSHA256: sample.scriptSHA256, audioSHA256: sample.audioSHA256, bytes: sample.wav.length }])) }) };
}

export function orderAudioLocalUploadedMaterials(materials, expectedFiles) {
  requireFixture(Array.isArray(materials) && Array.isArray(expectedFiles) && materials.length === expectedFiles.length
    && expectedFiles.length === 2 && new Set(expectedFiles.map(file => file.name)).size === expectedFiles.length,
  'AUDIO_LOCAL_UI_UPLOAD_INVENTORY');
  const ids = new Set(), names = new Set();
  for (const material of materials) {
    const expected = expectedFiles.find(file => file.name === material?.originalFileName);
    requireFixture(expected && /^[a-f0-9]{24}$/u.test(material?._id || '') && !ids.has(material._id)
      && !names.has(material.originalFileName) && material.type === (expected.name.endsWith('.pdf') ? 'pdf' : 'docx'),
    'AUDIO_LOCAL_UI_UPLOAD_IDENTITY');
    ids.add(material._id); names.add(material.originalFileName);
  }
  return expectedFiles.map(file => materials.find(material => material.originalFileName === file.name));
}
