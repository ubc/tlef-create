// Deterministic HTTP model fixtures only. Importing starts no I/O or application.
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { arScavengerOwnedFixture } from '../../routes/create/__tests__/fixtures/arScavengerOwnedFixture.js';
export const sha = value => createHash('sha256').update(value).digest('hex');
export const requireFixture = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
export const source = Object.freeze({
  text: 'Cedar field safety\nSafety inspections reduce risks. Reporting hazards protects workers. A nira measures wind direction, a vesta records temperature, and a loren logs rainfall.',
  pdfPages: ['Cedar inspection schedule\nInspect the nira wind-direction log at sunrise and the vesta temperature log at noon.',
    'Cedar inspection schedule continued\nInspect the loren rainfall log at sunset. Follow the order sunrise, noon, sunset.'],
  docx: 'Cedar readiness\nThe arlen marker means ready, the veska marker means wait, and the noren marker means stop.\nTeacher reading: 中文 café.'
});
export const objective = 'Explain how Cedar inspections and hazard reporting protect workers, including instrument functions, inspection times and readiness meanings.';
export const normalInstruction = 'AR_UI_NORMAL. Revise every enabled existing introduction, marker AdvancedText reading and outro using all three selected Cedar materials. Retain each teacher topic. Preserve every marker, pattern, model resource byte, geometry, child question, answer, feedback, setting, identity, title and metadata. Do not inspect images or models. Do not recognize markers. Use plain reading text only.';
export const normalRowInstruction = 'AR_UI_NORMAL. Revise all existing enabled Cedar safety readings from the three selected materials. Retain each original topic; preserve teacher markers, models, questions, keys and settings. Plain reading only; do not inspect images or models.';
export const nativeInstruction = normalInstruction.replace('AR_UI_NORMAL', 'AR_UI_NATIVE') + ' Generate a proposed reading-only revision of this current saved native activity for later Accept changes.';
export const facts = 'Safety inspections reduce risks. Reporting hazards protects workers. A nira measures wind direction and is inspected at sunrise. A vesta records temperature and is inspected at noon. A loren logs rainfall and is inspected at sunset. Follow sunrise, noon, sunset. Arlen means ready, veska means wait, and noren means stop. Teacher reading: 中文 café.';
export const caps = Object.freeze({ profile: 1, digest: 1, objectives: 1, blueprint: 0, agent: 1,
  normalDraft: 1, normalReview: 1, nativeDraft: 1, nativeReview: 1, embedding: 64 });
const words = ['inspections', 'hazards', 'nira', 'vesta', 'loren', 'wind', 'temperature', 'rainfall', 'sunrise', 'noon', 'sunset', 'arlen', 'veska', 'noren', 'ready', 'wait', 'stop'];
const hasEvidence = value => words.every(word => value.toLowerCase().includes(word)) && !value.includes('DECOYQA');
const sections = prompt => [...new Set(prompt.match(/\bM\d+-S\d+\b/gu) || [])];
export function makeTeacherSource(generated, linkURL) {
  requireFixture(generated?.markers?.length === 4, 'AR_UI_MARKERS');
  const fixture = arScavengerOwnedFixture();
  for (const item of generated.markers) {
    fixture.files.set(`images/marker-${item.index}.png`, Buffer.from(item.original.split(',')[1], 'base64'));
    fixture.files.set(`patterns/placeholder-${item.index}.txt`, Buffer.from(item.pattern));
  }
  for (const marker of fixture.source.parameters.markers) Object.assign(marker.markerImage.copyright, { license: 'PD', version: 'CC0 1.0' });
  fixture.source.parameters.titleScreen.titleScreenIntroduction = '<p>Find the teacher markers. Review Cedar field safety.</p>';
  fixture.source.parameters.markers[0].interaction.interaction.params.text = '<p>Cedar field safety. Safety inspections reduce risks. Reporting hazards protects workers. Teacher reading &amp; 中文.</p>';
  for (const index of [1, 2]) fixture.source.parameters.markers[index].interaction.interaction.params.choices = [{
    question: `<p>Safety relationship ${index}?</p>`, answers: ['Reporting hazards protects workers.', 'Ignoring hazards protects workers.'] }];
  fixture.source.metadata.title = linkURL ? 'Cedar teacher AR local Link' : 'Cedar teacher AR model';
  if (linkURL) {
    const url = new URL(linkURL);
    requireFixture(url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.pathname === '/ar-link-sink'
      && !url.search && !url.hash && !url.username && !url.password, 'AR_UI_LOCAL_LINK_ONLY');
    const marker = fixture.source.parameters.markers[3]; delete marker.model; marker.actionType = 'h5p';
    marker.interaction = { interaction: { library: 'H5P.Link 1.3', subContentId: '21000000-0000-4000-8000-000000000004',
      metadata: { ...structuredClone(fixture.source.metadata), title: 'Teacher local reference' },
      params: { title: 'Open local safety reference', linkWidget: { protocol: 'other', url: linkURL } } } };
    fixture.files.delete('models/triangle.glb');
  }
  return fixture;
}
export const patchText = (kind, selected) => [kind === 'introduction' ? 'Find the teacher markers. Review Cedar field safety.'
  : kind === 'outro' ? 'Review the safety relationships.' : 'Cedar field safety. Safety inspections reduce risks. Reporting hazards protects workers. Teacher reading & 中文.',
  facts, selected === 'normal' ? 'Normal reading recap.' : 'Studio reading recap.'].join('\n\n');
function draft(prompt, selected) {
  const raw = prompt.split('TRUSTED EXISTING SLOTS:\n')[1]?.split('\n')[0];
  const slots = JSON.parse(raw || 'null');
  requireFixture(Array.isArray(slots) && slots.length === 3 && slots.map(slot => slot.kind).join(',') === 'introduction,body,outro'
    && slots.every(slot => typeof slot.slotId === 'string' && /^[\w-]{1,150}$/u.test(slot.slotId) && typeof slot.existingText === 'string')
    && new Set(slots.map(slot => slot.slotId)).size === 3, 'AR_FIXTURE_ACTUAL_SLOT_INVENTORY');
  requireFixture(slots[0].existingText.includes('Find the teacher markers.') && slots[1].existingText.includes('Safety inspections reduce risks.')
    && slots[2].existingText.includes('Review the safety relationships.'), 'AR_FIXTURE_ORIGINAL_TOPICS');
  const evidence = prompt.split('SELECTED COURSE EVIDENCE:\n')[1]?.split('\n\nINSTRUCTOR REQUIREMENTS:')[0] || '';
  requireFixture(hasEvidence(evidence), 'AR_FIXTURE_DRAFT_ALL_EVIDENCE');
  requireFixture(prompt.includes('Reporting hazards protects workers.') && prompt.includes('Ignoring hazards protects workers.'), 'AR_FIXTURE_INHERITED_KEYS');
  return { questionText: `${selected === 'normal' ? 'Normal' : 'Studio'} Cedar AR reading revision`, explanation: 'Compare every reading with the three selected materials. Teacher keys and assets remain unchanged.',
    correctAnswer: null, content: { textPatches: slots.map(slot => ({ slotId: slot.slotId, text: patchText(slot.kind, selected) })) } };
}
const goals = prompt => {
  const raw = prompt.split('OUTPUT SCHEMA: ')[1]?.split('\n\nQUESTION TYPE')[0];
  const schema = JSON.parse(raw || 'null');
  requireFixture(schema && Array.isArray(schema.required) && schema.properties, 'AR_FIXTURE_REVIEW_SCHEMA');
  const required = schema.required.includes('goalCoverage');
  requireFixture(Object.hasOwn(schema.properties, 'goalCoverage') === required, 'AR_FIXTURE_REVIEW_GOAL_SCHEMA');
  if (!required) return undefined;
  const ids = schema.properties.goalCoverage?.items?.properties?.id?.enum;
  requireFixture(Array.isArray(ids) && ids.length > 0 && ids.every(id => typeof id === 'string' && id)
    && new Set(ids).size === ids.length, 'AR_FIXTURE_REVIEW_GOAL_SCHEMA');
  return ids;
};
export function createARFixtureRouter() {
  const counts = Object.fromEntries(Object.keys(caps).map(key => [key, 0])), requests = [], violations = [], drafts = {};
  const fail = code => { violations.push(code); requireFixture(false, code); };
  const charge = (kind, body) => { if (!(kind in caps) || ++counts[kind] > caps[kind]) fail('AR_FIXTURE_DISPATCH_CAP'); requests.push({ kind, requestSHA256: sha(JSON.stringify(body)) }); };
  const completion = body => {
    requireFixture(body?.model === 'gpt-4o-mini' && Array.isArray(body.messages) && body.messages.length <= 8
      && body.messages.every(message => typeof message.content === 'string'), 'AR_FIXTURE_REQUEST_SHAPE');
    const prompt = body.messages.map(message => message.content).join('\n');
    requireFixture(prompt.length > 0 && prompt.length <= 200000, 'AR_FIXTURE_PROMPT_BUDGET');
    let kind, payload;
    if (prompt.startsWith('Analyze this deterministic course-material inventory')) {
      kind = 'profile'; requireFixture(hasEvidence(prompt), 'AR_FIXTURE_PROFILE_EVIDENCE');
      payload = { clusters: [{ title: 'Cedar field safety', role: 'concept', sectionIds: sections(prompt), keyConcepts: words,
        assessableSkills: ['Explain the complete safety procedure.'], assessmentSignals: [] }] };
    } else if (prompt.startsWith('Create an instructional digest from potentially noisy course material.')) {
      kind = 'digest'; requireFixture(hasEvidence(prompt), 'AR_FIXTURE_DIGEST_EVIDENCE');
      payload = { materialQuality: 'structured', ignoredNoise: [], recommendedObjectiveCount: 1, instructionalTopics: [{ topic: 'Cedar field safety', sourceSectionIds: sections(prompt),
        subtopics: ['Safety actions', 'Instruments and inspection schedule', 'Readiness'], teachableConcepts: words, assessableSkills: ['Explain field safety.'], backgroundOnly: false }], coverageNotes: 'All three selected materials.' };
    } else if (prompt.startsWith('You are an educational design expert helping instructors create learning objectives from course materials.')) {
      kind = 'objectives'; requireFixture(hasEvidence(prompt), 'AR_FIXTURE_LO_EVIDENCE');
      payload = { generationSummary: ['One goal covers all three field-safety materials.'], objectives: [{ title: 'Explain Cedar field safety', text: objective, topic: 'Cedar field safety',
        sourceOutlineSection: 'Cedar field safety', sourceSectionIds: sections(prompt), subpoints: ['Explain safety actions.', 'Explain instrument functions and inspection times.', 'Explain readiness meanings.'], bloomLevel: 'understand', rationale: 'Uses all three sources.' }] };
    } else if (prompt.includes('AR_UI_BLUEPRINT') && prompt.includes('"planItems"')) {
      return fail('AR_FIXTURE_AUTOBLUEPRINT_UNSUPPORTED');
    } else if (prompt.includes('END OF TASK DATA. Respond with one action decision')) {
      kind = 'agent'; const start = prompt.lastIndexOf('\n{"mode":'), end = prompt.indexOf('\nEND OF TASK DATA.', start), data = JSON.parse(prompt.slice(start + 1, end));
      requireFixture(prompt.includes('AR_UI_NATIVE') && prompt.includes('H5P.ARScavenger 1.4') && data.selectedMaterialIds.length === 3
        && data.selectedObjectiveIds.length === 1 && data.materialSelectionAvailable === false && data.courseScope === 'Only instructor-selected material and objective IDs', 'AR_FIXTURE_CURRENT_NATIVE_SCOPE');
      payload = { action: 'revise_activity', reply: 'I will propose revisions of all existing readings while preserving teacher assets and keys.', clarification: [] };
    } else if (prompt.startsWith('Revise every server-selected existing enabled introduction/outro and marker-level AdvancedText reading.')) {
      const selected = prompt.includes('AR_UI_NORMAL') ? 'normal' : prompt.includes('AR_UI_NATIVE') ? 'native' : null;
      requireFixture(selected, 'AR_FIXTURE_DRAFT_SCOPE'); kind = selected + 'Draft'; payload = draft(prompt, selected); drafts[selected] = structuredClone(payload);
    } else if (prompt.startsWith('Independently assess exactly ONE existing learning activity draft.')
      || prompt.startsWith('Independently assess the ENTIRE existing activity document, including every page, card, question and branch.')) {
      const instruction = prompt.split('CURRENT INSTRUCTOR REQUEST (task data): ')[1]?.split('\n\nPREVIOUS CHECK')[0] || '';
      const selected = instruction.includes('AR_UI_NORMAL') ? 'normal' : instruction.includes('AR_UI_NATIVE') ? 'native' : null;
      requireFixture(selected && drafts[selected], 'AR_FIXTURE_REVIEW_DISPATCH');
      const actual = JSON.parse(prompt.split('DRAFT (task data): ').at(-1));
      const evidence = prompt.split('SOURCE EXCERPTS (task data): ')[1]?.split('\n\nINSTRUCTOR CONTEXT')[0] || '';
      requireFixture(hasEvidence(evidence) && prompt.includes('Reporting hazards protects workers.') && prompt.includes('Ignoring hazards protects workers.'), 'AR_FIXTURE_REVIEW_ALL_EVIDENCE_KEYS');
      const type = prompt.match(/QUESTION TYPE \(task data\): ([^\n]+)/u)?.[1];
      requireFixture(type === (selected === 'normal' ? 'ar-scavenger' : 'H5P.ARScavenger 1.4'), 'AR_FIXTURE_REVIEW_TYPE');
      requireFixture(actual.questionText === drafts[selected].questionText && actual.explanation === drafts[selected].explanation && actual.correctAnswer === null, 'AR_FIXTURE_REVIEW_OUTER');
      if (selected === 'normal') requireFixture(isDeepStrictEqual(actual.content, drafts.normal.content), 'AR_FIXTURE_NORMAL_REVIEW_EXACT_DRAFT');
      else {
        requireFixture(prompt.startsWith('Independently assess the ENTIRE') && actual.content.markers?.length === 4
          && actual.content.markers[3].actionType === 'model' && actual.content.markers[3].model.file.path === 'models/triangle.glb'
          && [1, 2].every(index => actual.content.markers[index].interaction.interaction.library === 'H5P.SingleChoiceSet 1.11'
            && isDeepStrictEqual(actual.content.markers[index].interaction.interaction.params.choices[0].answers, ['Reporting hazards protects workers.', 'Ignoring hazards protects workers.']))
          && [actual.content.titleScreen.titleScreenIntroduction, actual.content.markers[0].interaction.interaction.params.text, actual.content.endScreen.endScreenOutro]
            .every(value => hasEvidence(value)), 'AR_FIXTURE_NATIVE_WHOLE_REVIEW');
      }
      const goalIDs = goals(prompt);
      kind = selected + 'Review'; payload = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
        followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [],
        ...(goalIDs === undefined ? {} : { goalCoverage: goalIDs.map(id => ({ id, isCovered: true })) }) };
    } else return fail('AR_FIXTURE_UNEXPECTED_COMPLETION');
    charge(kind, body); return payload;
  };
  const embedding = body => {
    requireFixture(body?.model === 'text-embedding-3-small', 'AR_FIXTURE_EMBEDDING_MODEL');
    const values = Array.isArray(body.input) ? body.input : [body.input];
    requireFixture(values.length > 0 && values.length <= 32 && values.every(value => typeof value === 'string' && value.length > 0 && value.length <= 30000), 'AR_FIXTURE_EMBEDDING_INPUT');
    charge('embedding', body); return { object: 'list', data: values.map((value, index) => { const vector = new Array(1536).fill(0); vector[0] = 1;
      for (const word of value.toLowerCase().match(/[a-z]+/gu) || []) vector[1 + parseInt(sha(word).slice(0, 6), 16) % 1535] += 0.1;
      return { object: 'embedding', index, embedding: vector }; }), usage: { prompt_tokens: 1, total_tokens: 1 } };
  };
  return { completion, embedding, noteViolation: code => violations.push(code), proof: () => ({ fixtureOnly: true, realProviderAcceptance: false,
    externalProviderRequests: 0, counts: { ...counts }, requests: [...requests], violations: [...violations], drafts: structuredClone(drafts) }) };
}
