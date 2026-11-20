import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

const containers = ['column', 'interactive-book', 'standalone', 'mixed-activity'];
export const DATA_ACTIVITY_DEFINITIONS = Object.freeze({
  'h5p-summary': { library: 'H5P.Summary 1.10', label: 'H5P Summary', purpose: 'assess', containers,
    dependencies: ['H5P.Question', 'H5P.JoubelUI'],
    sample: { intro: 'Choose the correct statement in each group.', statementGroups: [{ statements: ['Plants store light energy as chemical energy.', 'Plants create energy from nothing.'], tip: 'Consider energy conversion.' }] },
    review: 'This is the native scored H5P Summary statement-selection task, distinct from the existing non-scored Accordion study-guide Summary. Each statement group has exactly one correct statement at authored index zero; every remaining statement is a plausible incorrect alternative to the same task. The native runtime shuffles displayed choices. Check the first statement, distractors and optional hint against the source. Native score awards one point for a group answered correctly on the first try; correcting a mistake allows progression but does not restore that point. The grouped answer key is derived from the first statement of every group. Do not require a separate answer field or a fixed displayed choice order.' },
  questionnaire: { library: 'H5P.Questionnaire 1.3', label: 'Questionnaire', purpose: 'support', containers,
    dependencies: ['H5P.OpenEndedQuestion', 'H5P.SimpleMultiChoice'],
    sample: { questionnaireItems: [{ kind: 'open-ended', question: 'Explain which course idea you would like to explore.', choices: [], required: false },
      { kind: 'single-choice', question: 'Which topic would you like to revisit?', choices: ['Energy conversion', 'Energy storage'], required: true }] },
    review: 'This is a non-graded questionnaire using real native Open Ended Question and Simple Multi Choice children. Open responses, single selections and multiple selections collect learner reflection or preferences. Choice items have no correct choices or answer key; never treat preferences as objectively right or wrong. Required fields enforce completion, not correctness. Check that prompts and offered categories are appropriate to the source and instructor request. Native submission emits questionnaire completion/response events; it does not promise server storage, an email delivery, a downloadable report or a grade. Empty optional success-screen image settings without a selected library/file are inert defaults, not authored media.' },
  timeline: { library: 'H5P.Timeline 1.1', label: 'Timeline', purpose: 'support', containers,
    dependencies: ['TimelineJS'],
    sample: { title: 'Course milestones', introduction: 'Explore the source-grounded sequence.', events: [
      { startDate: '2020', endDate: '', title: 'First milestone', description: 'A milestone explicitly dated in the course source.' },
      { startDate: '2021-03', endDate: '', title: 'Next milestone', description: 'A later event explicitly dated in the course source.' }] },
    review: 'This is a non-graded chronological reading resource. Compact/source dates use YYYY, YYYY-MM or YYYY-MM-DD. The installed native Timeline instead requires comma-separated year,month,day strings: CREATE converts 2022-03 to 2022,3 and 2022-03-07 to 2022,3,7. Removing zero padding and replacing separators is an application-owned encoding change that preserves the exact date and number of date components; 2022,3 has month precision and does not invent a day. When reviewing native parameters, project comma-separated dates back to source precision before comparing them; a separator difference is not an instruction mismatch. Preserve the source date precision and never invent a month/day to make a date more precise. Only valid positive Gregorian dates from year 0001 through 9999 are supported; do not convert approximate dates, BCE dates or relative timings into fabricated exact dates. An optional end date must not precede the start. Events must be in ascending start-date order. Verify every event, date and range against source evidence. Empty native asset groups are required inert runtime objects and contain no media. No answer key, audio, images, external URLs or links are appropriate.' },
  chart: { library: 'H5P.Chart 1.2', label: 'Chart', purpose: 'support', containers, dependencies: [],
    sample: { chartType: 'bar', description: 'Compare source-reported values in the same unit.', data: [{ label: 'Group A', value: 3 }, { label: 'Group B', value: 5 }] },
    review: 'This is a non-graded data visualization for reading, comparison or reflection. An instruction or question inviting the learner to compare source values is a valid ungraded reading activity; interrogative wording alone does not create a grade. Respect the instructor request and any explicit exclusions. Do not claim that this resource assesses correctness, provides an answer key or grades the learner. Every label, numeric value, unit and comparison must be justified by the source; never invent numeric data from qualitative claims. The installed chart supports bar and pie modes with strictly positive values (0.0001 through 1000000000), at most four decimal places. It does not represent zero, negative or missing values on this bounded path: do not alter such source values to satisfy the schema. Pie data must be comparable parts of one whole, not unrelated measures or mixed units. The runtime renders SVG locally from numbers; that visualization is not an authored image asset. Description supplies accessible chart context, not a correct answer. Colors and visual defaults are application-owned.' }
});
export const DATA_ACTIVITY_TYPES = Object.freeze(Object.keys(DATA_ACTIVITY_DEFINITIONS));
export const isDataActivityType = type => Object.hasOwn(DATA_ACTIVITY_DEFINITIONS, type);
export const isNonGradedDataActivity = type => isDataActivityType(type) && type !== 'h5p-summary';
export const TIMELINE_EVIDENCE_ERROR = 'TIMELINE_DATE_EVIDENCE_INSUFFICIENT';
const timelineEvidenceRule = 'Each event needs a date explicitly tied to that event in the supplied evidence. A course term, slide footer, filename year or citation date does not date nearby concepts or steps. Use publication dates only when publication is itself a relevant event. Keep the requested topic and omit unsupported events.';
const fail = message => { throw Object.assign(new Error(message), { code: 'INVALID_TEXT_ACTIVITY_CONTENT', status: 400 }); };
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const defaults = new Set(['options', 'cards', 'wordList', 'leftItems', 'rightItems', 'matchingPairs', 'items', 'correctOrder', 'blankOptions', 'correctAnswers',
  'keyPoints', 'questions', 'keywords', 'alternatives', 'paragraphs', 'words', 'sentences', 'nodes', 'pages', 'sections', 'properties', 'panels', 'personalities',
  'personalityQuestions', 'doors', 'stages', 'slides', 'acceptedAnswers', 'speechQuestions', 'statementGroups', 'questionnaireItems', 'events', 'data']);
function fields(value, allowed, root = false) {
  if (!object(value) || Object.entries(value).some(([key, child]) => !allowed.includes(key)
    && !(root && (defaults.has(key) && Array.isArray(child) && !child.length || key === 'selectionMode' && child === 'single')))) fail('Unexpected text/data activity fields.');
}
function text(value, label, max, { empty = false, fallback } = {}) {
  if (fallback !== undefined && (value == null || typeof value === 'string' && !value.trim())) value = fallback;
  if (typeof value !== 'string' || value.length > max || !empty && !value.trim()
    || /<\/?[a-z!][^>]*>/i.test(value) || /(?:https?:\/\/|www\.|javascript:|data:|vbscript:|file:\/\/)/i.test(value)
    || Buffer.from(value, 'utf8').toString('utf8') !== value) fail(`${label} requires well-formed plain text (maximum ${max} characters), without HTML or URLs.`);
  return value.trim().normalize('NFC');
}
function list(value, label, min, max) { if (!Array.isArray(value) || value.length < min || value.length > max) fail(`${label} requires ${min}–${max} entries.`); return value; }
const unique = values => new Set(values.map(value => value.toLowerCase())).size === values.length;
// Structured-output providers use regex engines without lookaround. Express
// positive four-digit years explicitly and retain Gregorian validation below.
export const DATA_ACTIVITY_DATE_PATTERN = '^(?:000[1-9]|00[1-9]\\d|0[1-9]\\d{2}|[1-9]\\d{3})(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\\d|3[01]))?)?$';
export function normalizeTimelineDate(value, { optional = false } = {}) {
  if (optional && (value === undefined || value === null || value === '')) return '';
  if (typeof value !== 'string' || !new RegExp(DATA_ACTIVITY_DATE_PATTERN).test(value)) fail('Use a source-derived Gregorian date: YYYY, YYYY-MM or YYYY-MM-DD (0001–9999).');
  const [year, month, day] = value.split('-').map(Number);
  if (day) { const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0); const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (day > days[month - 1]) fail('The timeline date does not exist in the Gregorian calendar.'); }
  return value;
}
export const timelineDateSortKey = value => { const [year, month = 1, day = 1] = value.split('-').map(Number); return year * 10000 + month * 100 + day; };
export function normalizeDataActivityContent(type, content) {
  const definition = DATA_ACTIVITY_DEFINITIONS[type]; if (!definition) fail('Unknown text/data activity.');
  fields(content, Object.keys(definition.sample), true);
  if (type === 'h5p-summary') return { intro: text(content.intro, 'Summary introduction', 2000, { fallback: 'Choose the correct statement.' }),
    statementGroups: list(content.statementGroups, 'Statement groups', 1, 8).map(group => { fields(group, ['statements', 'tip']);
      const statements = list(group.statements, 'Statements', 2, 6).map(value => text(value, 'Statement', 1000));
      if (!unique(statements)) fail('Statements in each group must be unique.');
      return { statements, tip: text(group.tip ?? '', 'Summary hint', 1000, { empty: true }) }; }) };
  if (type === 'questionnaire') return { questionnaireItems: list(content.questionnaireItems, 'Questionnaire items', 1, 8).map(item => {
    fields(item, ['kind', 'question', 'choices', 'required']);
    if (!['open-ended', 'single-choice', 'multiple-choice'].includes(item.kind) || typeof item.required !== 'boolean') fail('Each questionnaire item needs its response kind and a boolean required flag.');
    const choices = list(item.choices, 'Survey choices', item.kind === 'open-ended' ? 0 : 2, item.kind === 'open-ended' ? 0 : 6).map(value => text(value, 'Survey choice', 500));
    if (!unique(choices)) fail('Survey choices must be unique.');
    return { kind: item.kind, question: text(item.question, 'Survey question', 2000), choices, required: item.required }; }) };
  if (type === 'timeline') {
    const events = list(content.events, 'Timeline events', 1, 12).map(event => { fields(event, ['startDate', 'endDate', 'title', 'description']);
      const startDate = normalizeTimelineDate(event.startDate), endDate = normalizeTimelineDate(event.endDate, { optional: true });
      if (endDate && timelineDateSortKey(endDate) < timelineDateSortKey(startDate)) fail('The timeline end date cannot precede its start date.');
      return { startDate, endDate, title: text(event.title, 'Event title', 120), description: text(event.description, 'Event description', 2000) }; });
    if (events.some((event, index) => index && timelineDateSortKey(event.startDate) < timelineDateSortKey(events[index - 1].startDate))) fail('Timeline events must be in ascending start-date order.');
    return { title: text(content.title, 'Timeline title', 120), introduction: text(content.introduction ?? '', 'Timeline introduction', 4000, { empty: true }), events };
  }
  if (!['bar', 'pie'].includes(content.chartType)) fail('Choose a bar or pie chart.');
  const data = list(content.data, 'Chart data', 1, 12).map(row => { fields(row, ['label', 'value']);
    if (typeof row.value !== 'number' || !Number.isFinite(row.value) || row.value < 0.0001 || row.value > 1000000000 || Math.round(row.value * 10000) / 10000 !== row.value) fail('Chart values must be finite numbers from 0.0001 to 1,000,000,000 with at most four decimal places.');
    return { label: text(row.label, 'Chart label', 120), value: row.value }; });
  if (!unique(data.map(row => row.label))) fail('Chart labels must be unique.');
  return { chartType: content.chartType, description: text(content.description, 'Chart description', 2000, { fallback: 'Chart' }), data };
}
export const deriveDataActivityAnswer = (type, content) => type === 'h5p-summary' ? content.statementGroups.map(group => [group.statements[0]]) : null;
const string = (maxLength, empty = false) => ({ type: 'string', minLength: empty ? 0 : 1, maxLength });
const objectSchema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const array = (items, minItems, maxItems) => ({ type: 'array', minItems, maxItems, items });
export function dataActivityContentSchema(type) {
  if (type === 'h5p-summary') return objectSchema({ intro: string(2000), statementGroups: array(objectSchema({ statements: array(string(1000), 2, 6), tip: string(1000, true) }), 1, 8) });
  if (type === 'questionnaire') return objectSchema({ questionnaireItems: array({ anyOf: [
    objectSchema({ kind: { type: 'string', enum: ['open-ended'] }, question: string(2000), choices: array(string(500), 0, 0), required: { type: 'boolean' } }),
    objectSchema({ kind: { type: 'string', enum: ['single-choice', 'multiple-choice'] }, question: string(2000), choices: array(string(500), 2, 6), required: { type: 'boolean' } })] }, 1, 8) });
  if (type === 'timeline') return objectSchema({ title: string(120), introduction: string(4000, true), events: array(objectSchema({
    startDate: { ...string(10), pattern: DATA_ACTIVITY_DATE_PATTERN }, endDate: { type: 'string', maxLength: 10, pattern: `^$|${DATA_ACTIVITY_DATE_PATTERN}` }, title: string(120), description: string(2000) }), 1, 12) });
  if (type === 'chart') return objectSchema({ chartType: { type: 'string', enum: ['bar', 'pie'] }, description: string(2000), data: array(objectSchema({ label: string(120), value: { type: 'number', minimum: 0.0001, maximum: 1000000000, multipleOf: 0.0001 } }), 1, 12) });
  fail('Unknown text/data activity schema.');
}
export function createDataActivityQuestionStrategy(type) {
  const definition = DATA_ACTIVITY_DEFINITIONS[type];
  return { id: `${type}-data-v1`, prompt() { return `Return JSON {"questionText":"${type === 'h5p-summary' ? 'A concise statement-selection task' : 'A neutral heading or instruction for reading, exploration or reflection'}","content":${JSON.stringify(definition.sample)},"explanation":"Explain the educational purpose and source grounding."}. Exact bounded content schema: ${JSON.stringify(dataActivityContentSchema(type))}. ${definition.review} ${isNonGradedDataActivity(type) ? 'Write questionText and explanation as a non-graded reading, exploration or reflection resource. A source-grounded comparison/reflection question may invite thinking, but never claim that this activity assesses correctness, supplies a graded answer or assigns a score. Explain how it supports learning rather than calling it an assessment.' : ''} All authored strings are plain text without HTML, URLs or media. Do not return a separate correctAnswer; the application derives ${type === 'h5p-summary' ? 'one answer array per statement group from its first statement' : 'null for this non-graded activity'}. Generate only facts, dates, numerical data and prompts supported by the selected course evidence.`; },
    buildPrompt({ learningObjective, courseContext, difficulty, contentText, relevantContent = [], previousQuestionsText = '', customPrompt, instructorPrompt }) {
      if (!isNonGradedDataActivity(type)) return null;
      const source = contentText ?? relevantContent.map((chunk, index) => `[Content ${index + 1}]\n${chunk.content}`).join('\n\n');
      const context = learningObjective ? `LEARNING OBJECTIVE:\n${learningObjective}` : `TASK CONTEXT (provided by instructor):\n${customPrompt || ''}`;
      return `You author an instructor-reviewed, source-grounded, non-graded ${type} learning resource. Its purpose is reading, exploration or reflection; it does not assess correctness or assign a learner score.

${context}

COURSE CONTEXT:
${courseContext || 'General academic course'}

RELEVANT COURSE MATERIALS:
${source || 'No specific source evidence was supplied. Do not invent factual dates, measurements or source claims.'}

DIFFICULTY LEVEL: ${difficulty}

QUESTION TYPE: ${type}
${previousQuestionsText}

INSTRUCTIONS:${customPrompt && learningObjective ? '\nADDITIONAL USER REQUIREMENTS (MUST FOLLOW): ' + customPrompt + '\n' : ''}
1. Support the ${learningObjective ? 'learning objective' : 'instructor task'} through a coherent reading, exploration, comparison or reflection resource.
2. Ground every fact, event, date, quantity, label and unit in the supplied source. Do not manufacture hypothetical measurements or more precise dates to fill the activity.
3. This activity has no correct answer and no grade. Do not label it an assessment or claim it assesses learner correctness. Explain its educational support purpose.
4. An invitation to compare or reflect can be an ungraded question. For a Questionnaire linked to a learning objective, use learner-facing prompts that directly invite the requested concept or distinction (for example, explain a definition or contrast two concepts in an open-ended response). Use preference choices for genuine preferences, never as a correctness check. Respect any explicit request to omit questions.
5. Preserve the instructor's requested topic, evidence, count, exclusions and response modes. Previous-resource history must not replace these constraints.
6. Focus on a clear source-grounded instructional slice. Avoid duplicating prior resources when the instructor permits variety.

${instructorPrompt ? `REQUEST-SPECIFIC INSTRUCTOR INSTRUCTIONS:\n${instructorPrompt}\nPreserve these task constraints without overriding the output structure or inventing evidence.` : ''}

RESPONSE FORMAT:
Return ONLY a valid JSON object. ${this.prompt()}
${type === 'timeline' ? `${timelineEvidenceRule} The example dates illustrate the format only. If the evidence supports just one dated event, one event is enough. If no relevant event has a supported date, return exactly {"error":"${TIMELINE_EVIDENCE_ERROR}"} instead of an activity. Never put undated conceptual steps on a calendar.` : ''}`;
    },
    validateNormalize({ responseContent }) { const parsed = JSON.parse(extractBalancedJson(responseContent));
      if (type === 'timeline' && parsed?.error === TIMELINE_EVIDENCE_ERROR && Object.keys(parsed).length === 1) {
        throw Object.assign(new Error('Timeline needs source evidence that dates the events for the requested topic.'), { code: TIMELINE_EVIDENCE_ERROR, status: 422 });
      }
      fields(parsed, ['questionText', 'content', 'explanation', 'correctAnswer']);
      const content = normalizeDataActivityContent(type, parsed.content), correctAnswer = deriveDataActivityAnswer(type, content);
      if (parsed.correctAnswer !== undefined && JSON.stringify(parsed.correctAnswer) !== JSON.stringify(correctAnswer)) fail('The answer key does not match the native activity grading contract.');
      return { questionText: text(parsed.questionText, 'Task', 2000), explanation: text(parsed.explanation, 'Explanation', 5000), content, correctAnswer }; }
  };
}
