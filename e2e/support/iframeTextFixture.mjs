// Pure deterministic model/embedding fixtures. Importing this module does not
// start a server, read environment files or access application persistence.
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { normalizeIFrameTextDraft } from '../../routes/create/services/iframeTextContracts.js';

export const sha = value => createHash('sha256').update(value).digest('hex');
export const requireFixture = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
export function orderIFrameUploadedMaterials(materials, expectedFiles) {
  requireFixture(Array.isArray(materials) && Array.isArray(expectedFiles) && materials.length === expectedFiles.length
    && expectedFiles.length === 2 && new Set(expectedFiles.map(file => file.name)).size === expectedFiles.length,
  'IFRAME_UI_UPLOAD_INVENTORY');
  const ids = new Set(), names = new Set();
  for (const material of materials) {
    const expected = expectedFiles.find(file => file.name === material?.originalFileName);
    requireFixture(expected && /^[a-f0-9]{24}$/u.test(material?._id || '') && !ids.has(material._id)
      && !names.has(material.originalFileName) && material.type === (expected.name.endsWith('.pdf') ? 'pdf' : 'docx'),
    'IFRAME_UI_UPLOAD_IDENTITY');
    ids.add(material._id); names.add(material.originalFileName);
  }
  return expectedFiles.map(file => materials.find(material => material.originalFileName === file.name));
}
export const source = Object.freeze({
  text: 'Cedar field instruments\nIn this fictional course a nira measures wind direction, a vesta records temperature, and a loren logs rainfall. These invented names describe three different instrument functions.',
  pdfPages: ['Cedar observation schedule\nThe nira wind-direction log is checked at sunrise. The vesta temperature log is checked at noon.',
    'Cedar observation schedule continued\nThe loren rainfall log is checked at sunset. The three checks occur in the order sunrise, noon, sunset.'],
  docx: 'Cedar readiness and literal notation\nThe arlen marker means ready. The veska marker means wait. The noren marker means stop.\nRead literally: 中文 café 🧠; 2 < 3; <script>plain text only</script>; https://example.invalid/lesson.'
});
export const objective = 'Explain the Cedar instruments, observation schedule and readiness meanings, and recognize the supplied literal notation as reading text.';
export const normalInstruction = 'IFRAME_UI_NORMAL. Create one ungraded IFrame Embed reading from all three selected Cedar materials. Include all instrument functions, observation times and readiness meanings. Include the supplied Unicode, comparison, code-like notation and URL literally as inert text. Include all learner instructions inside the complete reading body. No media, remote iframe source, template, answer key, microphone or grading.';
export const normalFocus = 'IFRAME_UI_NORMAL. One complete ungraded Cedar reading covering all three selected materials: instrument functions, observation times and readiness meanings. Preserve supplied Unicode, comparison, code-like notation and URL as inert literal text; include learner instructions.';
export const nativeInstruction = 'IFRAME_UI_NATIVE. Build exactly one new native H5P.IFrameEmbed 1.0 plain-text reading for introductory adult learners from the three selected Cedar materials and saved objective. Include all instrument functions, observation times, readiness meanings and supplied literal Unicode, comparison, code-like notation and URL inside the complete reading. No external page, image, audio, media template, answer key or grading. Show the native plan for explicit approval before generation.';
const facts = 'A nira measures wind direction and its log is checked at sunrise. A vesta records temperature and its log is checked at noon. A loren logs rainfall and its log is checked at sunset. Check the logs in the order sunrise, noon, sunset. Arlen means ready, veska means wait, and noren means stop.';
const notation = 'Read these supplied examples literally: 中文 café 🧠; 2 < 3; <script>plain text only</script>; https://example.invalid/lesson. The notation is course text and does not execute code or open a website.';
function draft(kind) {
  const readingText = [kind === 'normal' ? 'Read the complete Cedar field-procedure recap.' : 'Read this Cedar study reading before reviewing the field procedures.',
    facts, notation, ...Array.from({ length: 6 }, (_, index) => `Review ${index + 1}. ${facts}`),
    'END OF CEDAR READING — Recheck the three functions, three observation times and three readiness meanings.'].join('\n\n');
  return normalizeIFrameTextDraft({ questionText: `${kind === 'normal' ? 'Normal' : 'Studio'} Cedar reading <task>`,
    content: { readingText }, explanation: 'Teacher notes: compare the complete reading with all three selected Cedar source materials. Literal <notes> stay text.' });
}
export const samples = Object.freeze({ normal: draft('normal'), native: draft('native') });
export const editedNormal = Object.freeze({ ...samples.normal, content: { readingText: samples.normal.content.readingText
  + '\n\nTeacher edit: Recheck all three readiness meanings before continuing.' } });
export const caps = Object.freeze({ profile: 1, digest: 1, objectives: 1, blueprint: 1, requirements: 1,
  agent: 6, normalDraft: 1, normalReview: 1, nativeDraft: 1, nativeReview: 1, embedding: 64 });
const evidenceWords = ['nira', 'vesta', 'loren', 'wind', 'temperature', 'rainfall', 'sunrise', 'noon', 'sunset', 'arlen', 'veska', 'noren', 'ready', 'wait', 'stop'];
const hasEvidence = value => evidenceWords.every(word => value.toLowerCase().includes(word)) && !value.includes('DECOYQA');
const hasReadingEvidence = value => hasEvidence(value) && ['中文 café 🧠', '2 < 3', '<script>plain text only</script>',
  'https://example.invalid/lesson'].every(literal => value.includes(literal));
const sections = prompt => [...new Set(prompt.match(/\bM\d+-S\d+\b/gu) || [])];
function goalCoverageFields(prompt) {
  const schema = JSON.parse(prompt.split('OUTPUT SCHEMA: ')[1]?.split('\n\nQUESTION TYPE')[0] || '{}');
  requireFixture(Array.isArray(schema.required), 'IFRAME_FIXTURE_REVIEW_SCHEMA');
  if (!schema.required.includes('goalCoverage')) return {};
  const ids = schema.properties?.goalCoverage?.items?.properties?.id?.enum;
  requireFixture(Array.isArray(ids) && ids.length > 0 && ids.length <= 8 && new Set(ids).size === ids.length
    && ids.every(id => typeof id === 'string' && id.trim() && id.length <= 100), 'IFRAME_FIXTURE_REVIEW_GOAL_IDS');
  return { goalCoverage: ids.map(id => ({ id, isCovered: true })) };
}
export function createIFrameTextFixtureRouter() {
  const counts = Object.fromEntries(Object.keys(caps).map(kind => [kind, 0])), requests = [], violations = [], draftChecks = [];
  const fail = code => { violations.push(code); requireFixture(false, code); };
  const charge = (kind, input) => { if (!(kind in caps) || ++counts[kind] > caps[kind]) fail('IFRAME_FIXTURE_DISPATCH_CAP');
    requests.push({ kind, requestSHA256: sha(JSON.stringify(input)) }); };
  function completion(body) {
    requireFixture(body?.model === 'gpt-4o-mini' && Array.isArray(body.messages) && body.messages.length <= 8
      && body.messages.every(message => typeof message.content === 'string'), 'IFRAME_FIXTURE_COMPLETION_SHAPE');
    const prompt = body.messages.map(message => message.content).join('\n');
    requireFixture(prompt.length > 0 && prompt.length <= 200000, 'IFRAME_FIXTURE_PROMPT_BOUND');
    let kind, payload;
    if (prompt.startsWith('Analyze this deterministic course-material inventory')) {
      kind = 'profile'; requireFixture(hasEvidence(prompt), 'IFRAME_FIXTURE_PROFILE_EVIDENCE');
      payload = { clusters: [{ title: 'Cedar field procedures', role: 'concept', sectionIds: sections(prompt), keyConcepts: evidenceWords,
        assessableSkills: ['Explain all supplied Cedar procedures and notation.'], assessmentSignals: [] }] };
    } else if (prompt.startsWith('Create an instructional digest from potentially noisy course material.')) {
      kind = 'digest'; requireFixture(hasEvidence(prompt), 'IFRAME_FIXTURE_DIGEST_EVIDENCE');
      payload = { materialQuality: 'structured', ignoredNoise: [], recommendedObjectiveCount: 1, instructionalTopics: [{ topic: 'Cedar field procedures',
        sourceSectionIds: sections(prompt), subtopics: ['Instrument functions', 'Observation schedule', 'Readiness meanings and literal notation'],
        teachableConcepts: evidenceWords, assessableSkills: ['Explain the supplied procedures.'], backgroundOnly: false }], coverageNotes: 'All three supplied source sections.' };
    } else if (prompt.startsWith('You are an educational design expert helping instructors create learning objectives from course materials.')) {
      kind = 'objectives'; requireFixture(hasEvidence(prompt), 'IFRAME_FIXTURE_OBJECTIVE_EVIDENCE');
      payload = { generationSummary: ['One goal covers all three selected Cedar source sections.'], objectives: [{ title: 'Explain Cedar field procedures',
        text: objective, topic: 'Cedar field procedures', sourceOutlineSection: 'Cedar field procedures', sourceSectionIds: sections(prompt),
        subpoints: ['Explain the three instrument functions.', 'Explain sunrise, noon and sunset checks.', 'Explain readiness meanings and literal notation.'],
        bloomLevel: 'understand', rationale: 'Uses all three selected fictional source sections.' }] };
    } else if (prompt.includes('IFRAME_UI_BLUEPRINT') && prompt.includes('"planItems"')) {
      kind = 'blueprint'; requireFixture(prompt.includes(objective), 'IFRAME_FIXTURE_BLUEPRINT_OBJECTIVE');
      payload = { recommendedTotalQuestions: 1, totalQuestionRationale: 'One complete ungraded reading.', planItems: [{ type: 'iframe-embed', learningObjectiveIndex: 0,
        count: 1, difficulty: 'moderate', bloomLevel: 'understand', focusArea: normalInstruction, rationale: 'Cover all three supplied sources.' }] };
    } else if (prompt.startsWith('Assess whether an instructor brief is clear enough')) {
      kind = 'requirements'; requireFixture(prompt.includes(nativeInstruction), 'IFRAME_FIXTURE_NATIVE_REQUIREMENTS');
      payload = { ready: true, reply: 'The selected sources and plain-text reading request are ready for a plan.', clarification: [] };
    } else if (prompt.includes('END OF TASK DATA. Respond with one action decision')) {
      kind = 'agent'; requireFixture(prompt.includes('IFRAME_UI_NATIVE') && prompt.includes('H5P.IFrameEmbed 1.0'), 'IFRAME_FIXTURE_NATIVE_REQUEST');
      const start = prompt.lastIndexOf('\n{"mode":'), end = prompt.indexOf('\nEND OF TASK DATA.', start);
      const data = JSON.parse(prompt.slice(start + 1, end));
      requireFixture(data.courseScope === 'Only instructor-selected material and objective IDs' && data.selectedMaterialIds.length === 3
        && data.selectedObjectiveIds.length === 1 && data.buildAuthorized === true, 'IFRAME_FIXTURE_NATIVE_SCOPE');
      const lookup = data.observations.filter(item => item.tool === 'list_activity_types').at(-1)?.result;
      if (lookup?.types?.some(item => item.library === 'H5P.IFrameEmbed 1.0' && item.mode === 'generate')) payload = {
        action: 'build_native_plan', library: 'H5P.IFrameEmbed 1.0', reply: 'Review the complete source-grounded reading plan before generation.', clarification: [] };
      else { requireFixture(!lookup || Number.isInteger(lookup.nextOffset), 'IFRAME_FIXTURE_CAPABILITY_MISSING');
        payload = { action: 'tool', tool: 'list_activity_types', arguments: { representation: 'native-h5p', container: 'standalone', offset: lookup?.nextOffset || 0, limit: 20 } }; }
    } else if (prompt.startsWith('Author one complete source-grounded ungraded reading resource.')) {
      const selected = prompt.includes('IFRAME_UI_NORMAL') ? 'normal' : prompt.includes('IFRAME_UI_NATIVE') ? 'native' : null;
      const evidence = prompt.split('RELEVANT COURSE MATERIALS:\n')[1]?.split('\n\nDIFFICULTY:')[0] || '';
      if (draftChecks.length < 4) draftChecks.push({ normalMarkerPresent: prompt.includes('IFRAME_UI_NORMAL'),
        nativeMarkerPresent: prompt.includes('IFRAME_UI_NATIVE'), allFactsPresent: hasEvidence(evidence),
        literalUnicodePresent: evidence.includes('中文 café 🧠'), literalComparisonPresent: evidence.includes('2 < 3'),
        literalCodePresent: evidence.includes('<script>plain text only</script>'), literalURLPresent: evidence.includes('https://example.invalid/lesson'),
        combinedGatePassed: !!selected && hasReadingEvidence(evidence) });
      requireFixture(selected && hasReadingEvidence(evidence), 'IFRAME_FIXTURE_DRAFT_EVIDENCE'); kind = selected + 'Draft';
      const { correctAnswer, ...draftValue } = samples[selected]; payload = draftValue;
    } else if (prompt.startsWith('Independently assess exactly ONE existing learning activity draft.')
      || prompt.startsWith('Independently assess the ENTIRE existing activity document, including every page, card, question and branch.')) {
      const instructor = prompt.split('CURRENT INSTRUCTOR REQUEST (task data): ')[1]?.split('\n\nPREVIOUS CHECK')[0] || '';
      const selected = instructor.includes('IFRAME_UI_NORMAL') ? 'normal' : instructor.includes('IFRAME_UI_NATIVE') ? 'native' : null;
      const reviewType = prompt.match(/QUESTION TYPE \(task data\): ([^\n]+)/u)?.[1];
      requireFixture(selected && reviewType === (selected === 'normal' ? 'iframe-embed' : 'H5P.IFrameEmbed 1.0'), 'IFRAME_FIXTURE_REVIEW_TYPE');
      requireFixture(prompt.startsWith(selected === 'normal' ? 'Independently assess exactly ONE existing learning activity draft.'
        : 'Independently assess the ENTIRE existing activity document, including every page, card, question and branch.'), 'IFRAME_FIXTURE_REVIEW_SCOPE');
      const draftValue = JSON.parse(prompt.split('DRAFT (task data): ').at(-1));
      const evidence = prompt.split('SOURCE EXCERPTS (task data): ')[1]?.split('\n\nINSTRUCTOR CONTEXT')[0] || '';
      requireFixture(isDeepStrictEqual(normalizeIFrameTextDraft(draftValue), samples[selected]) && hasReadingEvidence(evidence), 'IFRAME_FIXTURE_REVIEW_DRAFT_OR_EVIDENCE');
      kind = selected + 'Review'; payload = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
        followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [], ...goalCoverageFields(prompt) };
    } else return fail('IFRAME_FIXTURE_UNEXPECTED_COMPLETION');
    charge(kind, body); return payload;
  }
  function embedding(body) {
    requireFixture(body?.model === 'text-embedding-3-small', 'IFRAME_FIXTURE_EMBEDDING_MODEL');
    const values = Array.isArray(body.input) ? body.input : [body.input];
    requireFixture(values.length > 0 && values.length <= 32 && values.every(value => typeof value === 'string' && value.length > 0 && value.length <= 30000), 'IFRAME_FIXTURE_EMBEDDING_INPUT');
    charge('embedding', body);
    return { object: 'list', data: values.map((value, index) => { const vector = new Array(1536).fill(0); vector[0] = 1;
      for (const word of value.toLowerCase().match(/[a-z]+/gu) || []) vector[1 + parseInt(sha(word).slice(0, 6), 16) % 1535] += 0.1;
      return { object: 'embedding', index, embedding: vector }; }), usage: { prompt_tokens: 1, total_tokens: 1 } };
  }
  return { completion, embedding, noteViolation: code => violations.push(code), proof: () => ({ fixtureOnly: true, externalProviderRequests: 0,
    counts: { ...counts }, requests: [...requests], violations: [...violations], draftChecks: structuredClone(draftChecks),
    sampleSHA256: Object.fromEntries(Object.entries(samples).map(([kind, sample]) => [kind, sha(JSON.stringify(sample))])) }) };
}
