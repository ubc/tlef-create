import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const QR_TEXT_MAX_UTF8_BYTES = 1200;

export const TEXT_LESSON_DEFINITIONS = Object.freeze({
  'structure-strip': { library: 'H5P.StructureStrip 1.0', label: 'Structure Strip', purpose: 'support',
    sample: { sections: [{ title: 'Claim', description: 'State a claim supported by the selected evidence.', weight: 1 }, { title: 'Evidence', description: 'Explain the evidence.', weight: 2 }] },
    review: 'This is a writing scaffold. The native feedback evaluates relative section lengths, not answer correctness. Check source-grounded writing instructions and suitable section weights; do not require a unique correct answer or fabricate a sample answer.' },
  'cornell-notes': { library: 'H5P.Cornell 0.3', label: 'Cornell Notes', purpose: 'support', dependencies: ['H5P.AdvancedText'],
    sample: { readingText: 'A concise reading grounded in the selected course material.', cuePrompt: 'Write key questions.', notesPrompt: 'Record evidence and definitions.', summaryPrompt: 'Summarize what you learned.' },
    review: 'This is a non-scored note-taking activity with course-grounded reading and cue, notes and summary prompts. Learner notes are open-ended; no unique answer key is appropriate. Notes persistence depends on the destination platform.' },
  'information-wall': { library: 'H5P.InfoWall 0.4', label: 'Information Wall', purpose: 'support',
    sample: { properties: ['Meaning', 'Example'], panels: [{ title: 'Key concept', entries: ['Explain the concept using course evidence.', 'Give a grounded example.'] }] },
    review: 'This is a non-scored searchable information wall. Check each panel fact, property alignment and coverage against the selected material; it has no correct-answer key.' },
  'personality-quiz': { library: 'H5P.PersonalityQuiz 1.0', label: 'Personality Quiz', purpose: 'gamify',
    sample: { personalities: [{ name: 'Planner', description: 'Prefers planning before action.' }, { name: 'Explorer', description: 'Prefers exploring alternatives.' }],
      personalityQuestions: [{ question: 'Which approach would you prefer?', answers: [{ text: 'Plan first.', personalities: ['Planner'] }, { text: 'Explore first.', personalities: ['Explorer'] }] }] },
    review: 'This is an outcome-association reflection, not a scored assessment or psychological diagnosis. Answers associate with declared categories and are not correct or incorrect. Check understandable, non-diagnostic outcome descriptions, valid associations and instructor/source alignment.' },
  'advent-calendar': { library: 'H5P.AdventCalendar 0.3', label: 'Advent Calendar', purpose: 'gamify', dependencies: ['H5P.AdvancedText'],
    sample: { doors: Array.from({ length: 24 }, (_, i) => ({ title: `Learning step ${i + 1}`, text: 'A concise course-grounded learning step.' })) },
    review: 'This is a non-scored sequence of exactly 24 text learning steps with unique titles. Declarative explanatory READING and open-ended reflection prompts are both valid; a reading can state the facts directly and does not require a hidden answer or question wording. The installed Advent Calendar runtime explicitly bypasses its December/date lock when behaviour.designMode is true; CREATE sets and validates this true value, so all 24 doors are accessible year-round. Treat that verified runtime rule as established, not as an unverified factual claim in the authored reading. No date, image or graded answer is required. Check all 24 entries are meaningful and source-grounded; never invent facts merely to fill the count. Empty optional audio groups or autoplay:false without audio files are inert interface defaults, not authored sound.' },
  'game-map': { library: 'H5P.GameMap 1.5', label: 'Game Map', purpose: 'gamify', dependencies: ['H5P.MultiChoice', 'H5P.Question'],
    sample: { stages: [{ title: 'Checkpoint', question: 'Which claim follows the evidence?', options: [{ text: 'Supported claim', isCorrect: true }, { text: 'Unsupported claim', isCorrect: false }], explanation: 'Explain why the first claim is supported.' }] },
    review: 'This is a scored linear map of native single-answer multiple-choice checkpoints. Check every stage key and explanation. Paths, stage IDs and coordinates are application-owned; root score aggregates the child questions. No images, audio, external links, timers, lives or arbitrary stage restrictions are required. Empty audio groups such as backgroundMusic:{muteDuringExercise:true} and ambient:{} contain NO sound files: they are inert native defaults and must not be classified as authored audio. Native UI animation settings control interface feedback, not an authored image/video/animation asset. Respect an explicit request to disable UI animation, but do not infer that request from a prohibition on authored media. An actual image/audio/video file path remains authored media and must be rejected on this text-only path.' },
  'impressive-presentation': { library: 'H5P.ImpressPresentation 1.0', label: 'Impressive Presentation', purpose: 'support', dependencies: ['H5P.AdvancedText'],
    sample: { slides: [{ title: 'Key idea', text: 'Explain a key idea using course evidence.' }, { title: 'Application', text: 'A grounded application or reflection prompt.' }] },
    review: 'This is a non-scored text presentation, not a quiz. Check source-grounded slide explanations and order. Native layout and slide positions are application-owned; no images or answer keys are appropriate.' },
  'kewar-code': { library: 'H5P.KewArCode 1.2', label: 'KewAr Code', purpose: 'support',
    sample: { encodedText: 'A concise course-derived reminder or learning instruction.' },
    review: 'This is a non-scored plain-text QR utility. The code encodes the exact course-derived text payload; no correct answer is appropriate. Keep the concise payload within 1,200 UTF-8 bytes, about 400 Chinese characters or 1,200 ASCII characters; use fewer characters for emoji or mixed scripts. Reject invented facts, URLs, contact details, commands or action payloads. The runtime renders the QR graphic locally; that generated graphic is not an authored image asset.' }
});
export const TEXT_LESSON_TYPES = Object.freeze(Object.keys(TEXT_LESSON_DEFINITIONS));
export const isTextLessonType = type => Object.hasOwn(TEXT_LESSON_DEFINITIONS, type);
export const isNonGradedTextLesson = type => isTextLessonType(type) && type !== 'game-map';
const fail = message => { throw Object.assign(new Error(message), { code: 'INVALID_TEXT_ACTIVITY_CONTENT', status: 400 }); };
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const schemaDefaults = new Set(['options', 'cards', 'wordList', 'leftItems', 'rightItems', 'matchingPairs', 'items', 'correctOrder', 'blankOptions', 'correctAnswers',
  'keyPoints', 'questions', 'keywords', 'alternatives', 'paragraphs', 'words', 'sentences', 'nodes', 'pages', 'sections', 'properties', 'panels', 'personalities', 'personalityQuestions', 'doors', 'stages', 'slides', 'acceptedAnswers', 'speechQuestions', 'statementGroups', 'questionnaireItems', 'events', 'data']);
function fields(value, allowed, root = false) {
  if (!object(value) || Object.entries(value).some(([key, child]) => !allowed.includes(key)
    && !(root && (schemaDefaults.has(key) && Array.isArray(child) && !child.length || key === 'selectionMode' && child === 'single')))) fail('Unexpected text-activity fields.');
}
function text(value, label, max = 2000) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /<\/?[a-z!][^>]*>/i.test(value)
    || /(?:https?:\/\/|javascript:|data:|vbscript:|file:\/\/)/i.test(value)) fail(`${label} requires plain text (maximum ${max} characters), without HTML or URLs.`);
  return value.trim().normalize('NFC');
}
function list(value, label, min = 1, max = 8) {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(`${label} requires ${min}–${max} entries.`);
  return value;
}
const unique = values => new Set(values.map(value => value.toLowerCase())).size === values.length;
export function normalizeTextLessonContent(type, content, { strict = true } = {}) {
  const spec = TEXT_LESSON_DEFINITIONS[type]; if (!spec) fail('Unknown text lesson.');
  if (strict) fields(content, Object.keys(spec.sample), true);
  if (!object(content)) fail('Activity content must be an object.');
  // Recursively reject media/URL/library keys even after a Mongoose hydration.
  const inspect = value => { if (!value || typeof value !== 'object') return; for (const [key, child] of Object.entries(value)) {
    if (/^(image|images|imageUrl|audio|video|media|file|files|url|path|library)$/i.test(key)) fail('This activity supports authored text only.'); inspect(child);
  } }; inspect(content);
  switch (type) {
    case 'structure-strip': return { sections: list(content.sections, 'Sections').map(section => { fields(section, ['title', 'description', 'weight']);
      if (!Number.isFinite(section.weight) || section.weight < 1 || section.weight > 10) fail('Section weights must be between 1 and 10.');
      return { title: text(section.title, 'Section title', 120), description: text(section.description, 'Section instructions'), weight: section.weight }; }) };
    case 'cornell-notes': {
      const prompt = (value, fallback, label) => text(value == null || typeof value === 'string' && !value.trim() ? fallback : value, label);
      return { readingText: text(content.readingText, 'Reading', 16000), cuePrompt: prompt(content.cuePrompt, 'Write key questions.', 'Cue prompt'),
        notesPrompt: prompt(content.notesPrompt, 'Record evidence and definitions.', 'Notes prompt'), summaryPrompt: prompt(content.summaryPrompt, 'Summarize what you learned.', 'Summary prompt') };
    }
    case 'information-wall': {
      const properties = list(content.properties, 'Properties').map(value => text(value, 'Property label', 120)); if (!unique(properties)) fail('Property labels must be unique.');
      return { properties, panels: list(content.panels, 'Panels', 1, 12).map(panel => { fields(panel, ['title', 'entries']);
        if (!Array.isArray(panel.entries) || panel.entries.length !== properties.length) fail('Each panel needs one entry for every property.');
        return { title: text(panel.title, 'Panel title', 120), entries: panel.entries.map(value => text(value, 'Panel entry')) }; }) };
    }
    case 'personality-quiz': {
      const personalities = list(content.personalities, 'Outcomes', 2, 6).map(item => { fields(item, ['name', 'description']);
        const name = text(item.name, 'Outcome name', 80); if (name.includes(',')) fail('Outcome names cannot contain commas.');
        return { name, description: text(item.description, 'Outcome description', 450) }; });
      const names = personalities.map(item => item.name); if (!unique(names)) fail('Outcome names must be unique.'); const used = new Set();
      const personalityQuestions = list(content.personalityQuestions, 'Reflection questions').map(item => { fields(item, ['question', 'answers']);
        const answers = list(item.answers, 'Answers', 2, 6).map(answer => { fields(answer, ['text', 'personalities']);
          const associations = list(answer.personalities, 'Outcome associations', 1, 6).map(name => text(name, 'Associated outcome', 80));
          if (!unique(associations) || associations.some(name => !names.includes(name))) fail('Answers must associate with declared outcome names exactly.');
          associations.forEach(name => used.add(name)); return { text: text(answer.text, 'Answer', 500), personalities: associations }; });
        if (!unique(answers.map(answer => answer.text))) fail('Reflection answer choices must be unique.');
        return { question: text(item.question, 'Reflection question'), answers }; });
      if (used.size !== names.length) fail('Every outcome needs an associated answer.'); return { personalities, personalityQuestions };
    }
    case 'advent-calendar': {
      const doors = list(content.doors, 'Text doors', 24, 24).map(door => { fields(door, ['title', 'text']);
        return { title: text(door.title, 'Door title', 120), text: text(door.text, 'Door text') }; });
      if (!unique(doors.map(door => door.title))) fail('All 24 calendar doors need unique titles. Number them Door 1 through Door 24.'); return { doors };
    }
    case 'game-map': return { stages: list(content.stages, 'Stages').map(stage => { fields(stage, ['title', 'question', 'options', 'explanation']);
      const options = list(stage.options, 'Checkpoint choices', 2, 6).map(option => { fields(option, ['text', 'isCorrect']);
        if (typeof option.isCorrect !== 'boolean') fail('Checkpoint correctness must be true or false.'); return { text: text(option.text, 'Checkpoint choice', 500), isCorrect: option.isCorrect }; });
      if (options.filter(option => option.isCorrect).length !== 1 || !unique(options.map(option => option.text))) fail('Each checkpoint requires exactly one correct, distinct choice.');
      return { title: text(stage.title, 'Stage title', 120), question: text(stage.question, 'Checkpoint question'), options, explanation: text(stage.explanation, 'Checkpoint explanation') }; }) };
    case 'impressive-presentation': return { slides: list(content.slides, 'Slides').map(slide => { fields(slide, ['title', 'text']);
      return { title: text(slide.title, 'Slide title', 120), text: text(slide.text, 'Slide text', 4000) }; }) };
    case 'kewar-code': {
      const encodedText = text(content.encodedText, 'QR text', 1200);
      if (Buffer.from(encodedText, 'utf8').toString('utf8') !== encodedText) fail('QR text requires well-formed Unicode characters.');
      if (Buffer.byteLength(encodedText, 'utf8') > QR_TEXT_MAX_UTF8_BYTES) fail('QR text must fit within 1,200 UTF-8 bytes (about 400 Chinese characters).');
      if (/^\s*(?:mailto|tel|sms|geo|wifi|begin|mecard|matmsg|intent|ftp|ssh):/i.test(encodedText) || /www\./i.test(encodedText)) fail('QR generation supports plain course text, not URLs or action payloads.');
      return { encodedText };
    }
  }
}
export const deriveTextLessonAnswer = (type, content) => type === 'game-map' ? content.stages.map(stage => stage.options.find(option => option.isCorrect).text) : null;
const stringSchema = maxLength => ({ type: 'string', minLength: 1, maxLength });
const objectSchema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const listSchema = (items, minItems = 1, maxItems = 8) => ({ type: 'array', minItems, maxItems, items });
export function textLessonContentSchema(type) {
  const title = stringSchema(120), body = stringSchema(2000);
  switch (type) {
    case 'structure-strip': return objectSchema({ sections: listSchema(objectSchema({ title, description: body, weight: { type: 'number', minimum: 1, maximum: 10 } })) });
    case 'cornell-notes': return objectSchema({ readingText: stringSchema(16000), cuePrompt: { type: 'string', maxLength: 2000, default: 'Write key questions.' },
      notesPrompt: { type: 'string', maxLength: 2000, default: 'Record evidence and definitions.' }, summaryPrompt: { type: 'string', maxLength: 2000, default: 'Summarize what you learned.' } });
    case 'information-wall': return objectSchema({ properties: listSchema(stringSchema(120)), panels: listSchema(objectSchema({ title, entries: listSchema(body) }), 1, 12) });
    case 'personality-quiz': return objectSchema({ personalities: listSchema(objectSchema({ name: stringSchema(80), description: stringSchema(450) }), 2, 6),
      personalityQuestions: listSchema(objectSchema({ question: body, answers: listSchema(objectSchema({ text: stringSchema(500), personalities: listSchema(stringSchema(80), 1, 6) }), 2, 6) })) });
    case 'advent-calendar': return objectSchema({ doors: listSchema(objectSchema({ title, text: body }), 24, 24) });
    case 'game-map': return objectSchema({ stages: listSchema(objectSchema({ title, question: body, options: listSchema(objectSchema({ text: stringSchema(500), isCorrect: { type: 'boolean' } }), 2, 6), explanation: body })) });
    case 'impressive-presentation': return objectSchema({ slides: listSchema(objectSchema({ title, text: stringSchema(4000) })) });
    case 'kewar-code': return objectSchema({ encodedText: { ...stringSchema(1200), description: 'Exact plain course text, at most 1,200 UTF-8 bytes (about 400 Chinese characters). Multibyte characters count by encoded bytes.' } });
  }
  fail('Unknown text lesson schema.');
}
export function createTextLessonQuestionStrategy(type) {
  const spec = TEXT_LESSON_DEFINITIONS[type];
  return { id: `${type}-text-v1`, prompt() { return `Return JSON {"questionText":"A concise instructor-visible task or introduction","content":${JSON.stringify(spec.sample)},"explanation":"Explain the educational purpose and source grounding."}. Use this exact bounded content schema: ${JSON.stringify(textLessonContentSchema(type))}. ${spec.review} All authored fields are plain text; never add media, HTML, URLs or library objects. Do not return correctAnswer; the application derives it (${type === 'game-map' ? 'from the checkpoint keys' : 'null for this non-scored activity'}). Generate only facts and scaffolds supported by the selected course evidence. ${type === 'advent-calendar' ? 'Exactly 24 doors are required. Give each a unique numbered title: Door 1: ..., Door 2: ..., through Door 24: ... . Each door must contain meaningful source-grounded reading or reflection text.' : ''}`; },
    ...(type === 'information-wall' && {
      buildPrompt({ learningObjective, courseContext, customPrompt, instructorPrompt, contentText, previousQuestionsText }) {
        return [
          'Create a searchable Information Wall. Write a short learner-facing introduction in questionText and organize the source material into reference panels.',
          learningObjective && `Learning objective:\n${learningObjective}`,
          courseContext && `Course context:\n${courseContext}`,
          customPrompt && `Teaching context:\n${customPrompt}`,
          instructorPrompt && instructorPrompt !== customPrompt && `Current instructor instructions:\n${instructorPrompt}`,
          contentText && `Course evidence:\n${contentText}`,
          previousQuestionsText,
          'Choose unique property labels that apply to every panel. Each panel must contain exactly one nonempty entry for each property, in the same order as the labels. Use a smaller set of properties or panels if the sources do not support all entries. Put source-grounded reading in the entries. The explanation should describe the teaching purpose and grounding.',
          this.prompt()
        ].filter(Boolean).join('\n\n');
      }
    }),
    validateNormalize({ responseContent }) { const parsed = JSON.parse(extractBalancedJson(responseContent)); fields(parsed, ['questionText', 'content', 'explanation', 'correctAnswer']);
      const content = normalizeTextLessonContent(type, parsed.content); const correctAnswer = deriveTextLessonAnswer(type, content);
      if (parsed.correctAnswer !== undefined && JSON.stringify(parsed.correctAnswer) !== JSON.stringify(correctAnswer)) fail('The answer key does not match this activity grading contract.');
      return { questionText: text(parsed.questionText, 'Task'), explanation: text(parsed.explanation, 'Explanation', 5000), content, correctAnswer }; } };
}

export function informationWallQuestionSchema() {
  return objectSchema({
    questionText: stringSchema(2000),
    content: textLessonContentSchema('information-wall'),
    explanation: stringSchema(5000)
  });
}
