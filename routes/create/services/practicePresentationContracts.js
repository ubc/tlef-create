import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const PRACTICE_PRESENTATION_DEFINITIONS = Object.freeze({
  'arithmetic-quiz': { library: 'H5P.ArithmeticQuiz 1.1', label: 'Arithmetic Quiz', purpose: 'gamify',
    containers: ['standalone', 'mixed-activity'], dependencies: [],
    sample: { intro: 'Practise addition.', quizType: 'arithmetic', arithmeticType: 'addition', equationType: 'intermediate', useFractions: false, maxQuestions: 10 },
    review: 'This is a scored native runtime-generated mathematics practice activity. CREATE authors generator settings, never fixed source questions, answer alternatives, operands or an answer key. The stored correctAnswer is null because the native runtime generates its own questions and answers; null does not make this activity ungraded. Ground the active arithmetic operation or linear-equation level and fraction setting in the mathematics skill taught by the course evidence and instructor task. Inactive arithmeticType/equationType settings may retain valid native defaults and do not claim extra source skills. maxQuestions is an instructor-selected integer ceiling from 2 through 100, not a source statistic or a promise of exact source-derived questions. The runtime has fixed operand pools: addition/subtraction cover nonnegative integers through 100, multiplication/division use factors 1 through 9 (81 candidate questions). It does not offer an authored operand range, difficulty range or source-specific arithmetic facts. Never invent maxNumber, equations, questions, choices, correct answers or claim that runtime-random examples came from the source. Fractions apply only to linear equations. Native bundled success/error sounds are interface feedback, not AI-authored audio or course media. Intro text may be empty or at most 100 plain-text characters. Preserve the requested operation, mode, equation level, fractions and count ceiling.' },
  'course-presentation': { library: 'H5P.CoursePresentation 1.26', label: 'Course Presentation', purpose: 'support',
    nativeLibraryAliases: ['H5P.CoursePresentation 1.27'],
    containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'], dependencies: ['H5P.AdvancedText'],
    sample: { slides: [{ title: 'Key idea', text: 'Explain a key idea using the selected course evidence.' }, { title: 'Application', text: 'Describe a source-grounded application or invite reflection.' }] },
    review: 'This bounded Course Presentation is a non-graded reading presentation with 1 through 8 pure-text slides. Every slide title and body must be grounded in selected course evidence and preserve the requested sequence and count. Comparison or reflection prompts may invite thinking but do not assess correctness, assign grades or require a fabricated answer key. The application creates only native AdvancedText reading elements, stable slide layout, IDs and navigation; it does not generate quiz children, images, audio, video, links or authored HTML. Empty optional background/settings objects are inert native defaults, not authored media. Normal workflow pins installed CoursePresentation 1.26 for Column 1.18 and Interactive Book 1.11; Studio uses the explicitly selected installed 1.26 or 1.27 version with equivalent pure-text content. Native heading HTML and colors/layout are application-owned presentation structure. Preserve all unrequested text, accepted layout, interface settings and source library version when editing a text-only native template.' }
});
export const PRACTICE_PRESENTATION_TYPES = Object.freeze(Object.keys(PRACTICE_PRESENTATION_DEFINITIONS));
export const isPracticePresentationType = type => Object.hasOwn(PRACTICE_PRESENTATION_DEFINITIONS, type);
export const isNonGradedPracticePresentation = type => type === 'course-presentation';
const fail = message => { throw Object.assign(new Error(message), { code: 'INVALID_TEXT_ACTIVITY_CONTENT', status: 400 }); };
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const emptyArrayDefaults = new Set(['options', 'cards', 'wordList', 'leftItems', 'rightItems', 'matchingPairs', 'items', 'correctOrder', 'blankOptions', 'correctAnswers',
  'keyPoints', 'questions', 'keywords', 'alternatives', 'paragraphs', 'words', 'sentences', 'nodes', 'pages', 'sections', 'properties', 'panels', 'personalities',
  'personalityQuestions', 'doors', 'stages', 'slides', 'acceptedAnswers', 'speechQuestions', 'statementGroups', 'questionnaireItems', 'events', 'data']);
function fields(value, allowed, root = false) {
  if (!object(value) || Object.entries(value).some(([key, child]) => !allowed.includes(key)
    && !(root && (emptyArrayDefaults.has(key) && Array.isArray(child) && !child.length || key === 'selectionMode' && child === 'single')))) fail('Unexpected mathematics/presentation fields.');
}
function text(value, label, max, empty = false) {
  if (typeof value !== 'string' || value.length > max || !empty && !value.trim() || /<\/?[a-z!][^>]*>/i.test(value)
    || /(?:https?:\/\/|www\.|javascript:|data:|vbscript:|file:\/\/)/i.test(value) || Buffer.from(value, 'utf8').toString('utf8') !== value)
    fail(`${label} requires well-formed plain text (maximum ${max} characters), without HTML or URLs.`);
  return value.trim().normalize('NFC');
}
export const normalizePracticePresentationTask = value => text(value, 'Task', 2000);
export const normalizePracticePresentationExplanation = value => value === undefined ? undefined : text(value, 'Explanation', 5000, true);
export function normalizePracticePresentationContent(type, content) {
  const definition = PRACTICE_PRESENTATION_DEFINITIONS[type]; if (!definition) fail('Unknown mathematics/presentation activity.');
  fields(content, Object.keys(definition.sample), true);
  if (type === 'arithmetic-quiz') {
    if (!['arithmetic', 'linearEquation'].includes(content.quizType) || !['addition', 'subtraction', 'multiplication', 'division'].includes(content.arithmeticType)
      || !['basic', 'intermediate', 'advanced'].includes(content.equationType) || typeof content.useFractions !== 'boolean'
      || content.quizType === 'arithmetic' && content.useFractions || !Number.isInteger(content.maxQuestions) || content.maxQuestions < 2 || content.maxQuestions > 100)
      fail('Choose native mathematics settings and an integer question ceiling from 2 through 100. Fractions apply only to linear equations.');
    return { intro: text(content.intro ?? '', 'Arithmetic introduction', 100, true), quizType: content.quizType, arithmeticType: content.arithmeticType,
      equationType: content.equationType, useFractions: content.useFractions, maxQuestions: content.maxQuestions };
  }
  if (!Array.isArray(content.slides) || !content.slides.length || content.slides.length > 8) fail('Course Presentation requires 1–8 slides.');
  const slides = content.slides.map(slide => { fields(slide, ['title', 'text']); return { title: text(slide.title, 'Slide title', 120), text: text(slide.text, 'Slide text', 4000) }; });
  if (new Set(slides.map(slide => slide.title.toLowerCase())).size !== slides.length) fail('Slide titles must be unique.');
  return { slides };
}
export const derivePracticePresentationAnswer = () => null;
/** Historical disabled Arithmetic records used quizType for the operation.
 * This conversion is for read/export only; raw authoring remains strict. */
export function normalizePracticePresentationReadContent(type, content) {
  if (type !== 'arithmetic-quiz' || !['addition', 'subtraction', 'multiplication', 'division'].includes(content?.quizType))
    return normalizePracticePresentationContent(type, content);
  fields(content, ['quizType', 'numQuestions', 'maxNumber'], true);
  if (!Number.isInteger(content.numQuestions) || content.numQuestions < 2 || content.numQuestions > 100
    || content.maxNumber !== undefined && (typeof content.maxNumber !== 'number' || !Number.isFinite(content.maxNumber)))
    fail('The historical Arithmetic settings are invalid. Edit the activity before exporting.');
  // maxNumber never reached the native generator in the old converter.
  return normalizePracticePresentationContent(type, { intro: '', quizType: 'arithmetic', arithmeticType: content.quizType,
    equationType: 'intermediate', useFractions: false, maxQuestions: content.numQuestions });
}
const string = (maxLength, empty = false) => ({ type: 'string', minLength: empty ? 0 : 1, maxLength });
const schema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export function practicePresentationContentSchema(type) {
  if (type === 'arithmetic-quiz') return schema({ intro: string(100, true), quizType: { type: 'string', enum: ['arithmetic', 'linearEquation'] },
    arithmeticType: { type: 'string', enum: ['addition', 'subtraction', 'multiplication', 'division'] }, equationType: { type: 'string', enum: ['basic', 'intermediate', 'advanced'] },
    useFractions: { type: 'boolean' }, maxQuestions: { type: 'integer', minimum: 2, maximum: 100 } });
  if (type === 'course-presentation') return schema({ slides: { type: 'array', minItems: 1, maxItems: 8, items: schema({ title: string(120), text: string(4000) }) } });
  fail('Unknown mathematics/presentation schema.');
}
export const practicePresentationQuestionSchema = type => schema({
  questionText: string(2000), content: practicePresentationContentSchema(type), explanation: string(5000)
});
export function createPracticePresentationQuestionStrategy(type) {
  const definition = PRACTICE_PRESENTATION_DEFINITIONS[type];
  return { id: `${type}-practice-presentation-v1`,
    prompt() { return `${definition.review} All authored strings are plain text. Do not return an independent correctAnswer; the application stores null. ${type === 'arithmetic-quiz' ? 'The native runtime scores its generated examples. Author generator settings only.' : 'This presentation is non-graded and has no answer key.'}

REQUIRED COMPLETE RESPONSE EXAMPLE:
${JSON.stringify({ questionText: `A concise ${type === 'arithmetic-quiz' ? 'mathematics practice instruction' : 'reading presentation heading'}`, content: definition.sample, explanation: 'Explain the learning purpose and course grounding.' })}

FULL RESPONSE JSON SCHEMA (applies to the entire response, not just content):
${JSON.stringify(practicePresentationQuestionSchema(type))}

Return exactly one complete JSON object with all three required outer fields: questionText, content, explanation. Keep ${type === 'arithmetic-quiz' ? 'intro, quizType, arithmeticType, equationType, useFractions and maxQuestions' : 'slides'} nested inside content. Do not flatten content fields into the response root. Do not return a bare content object or a Studio params wrapper. Never omit questionText or explanation.`; },
    buildPrompt({ learningObjective, courseContext, difficulty, contentText, relevantContent = [], previousQuestionsText = '', customPrompt, instructorPrompt }) {
      return `You author a source-grounded ${type === 'arithmetic-quiz' ? 'native mathematics practice generator configuration' : 'non-graded reading presentation'} for instructor review.

${learningObjective ? `LEARNING OBJECTIVE:\n${learningObjective}` : `TASK CONTEXT (provided by instructor):\n${customPrompt || ''}`}

COURSE CONTEXT:\n${courseContext || 'General academic course'}

RELEVANT COURSE MATERIALS:\n${contentText ?? relevantContent.map((chunk, index) => `[Content ${index + 1}]\n${chunk.content}`).join('\n\n')}

DIFFICULTY LEVEL: ${difficulty}

QUESTION TYPE: ${type}
${previousQuestionsText}

INSTRUCTIONS:
${customPrompt && learningObjective ? `ADDITIONAL USER REQUIREMENTS (MUST FOLLOW): ${customPrompt}\n` : ''}
Ground the authored content and active settings in the supplied evidence. Preserve requested mode, topic, sequence, count and exclusions. ${type === 'arithmetic-quiz' ? 'Do not author fixed questions or claim that random runtime operands/answers came from the source. The native fixed operand pools cannot be customized. maxQuestions is a selected ceiling, not a source measurement.' : 'Support reading and reflection without claiming to assess correctness or assigning grades. Do not add interactive question children or invented evidence.'}
${instructorPrompt ? `REQUEST-SPECIFIC INSTRUCTOR INSTRUCTIONS:\n${instructorPrompt}` : ''}

RESPONSE FORMAT:\nReturn ONLY a valid JSON object. ${this.prompt()}`;
    },
    validateNormalize({ responseContent }) { const parsed = JSON.parse(extractBalancedJson(responseContent)); fields(parsed, ['questionText', 'content', 'explanation', 'correctAnswer']);
      if (parsed.correctAnswer !== undefined && parsed.correctAnswer !== null) fail('This authored configuration has no fixed answer key.');
      return { questionText: normalizePracticePresentationTask(parsed.questionText), explanation: text(parsed.explanation, 'Explanation', 5000),
        content: normalizePracticePresentationContent(type, parsed.content), correctAnswer: null }; }
  };
}
