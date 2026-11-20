import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const TEXT_DRAG_DROP_TYPE = 'drag-and-drop';
export const isTextDragDropType = type => type === TEXT_DRAG_DROP_TYPE;
export const TEXT_DRAG_DROP_NATIVE_REVIEW_INSTRUCTION = 'VERIFIED NATIVE TEXT DRAG REPRESENTATION: CREATE has projected this media-free native document into its bounded plain-text association contract and verified it exactly matches the application converter, excluding regenerated child IDs. The native paragraph/line-break wrappers contain escaped literal task, label and hint text; they are runtime text encoding, not model-authored HTML. Native x/y positions, EM widths/heights, child library names/IDs, rotated bank order, drop-zone indexes and behavior defaults are application-produced runtime encoding, not model-authored coordinates, indexes or settings. An instructor prohibition on authored HTML, coordinates or indexes does not forbid this necessary encoding when the request says the application builds the layout/mapping. Compare the projected task and every pair, hint and explanation against the actual source and request, preserving exact requested texts, count, language and all other exclusions. Incorrect or ambiguous associations, fabricated facts, incorrect feedback, missing requested pairs, actual media/URLs, or an explicit request to alter the learner behavior remain failures. Keep assessing the complete original native document as well as the projection; do not rewrite either. This verified-encoding instruction does not apply to normal compact questions, malformed native documents, custom layouts or saved media templates.';
export const TEXT_DRAG_DROP_DEFINITION = Object.freeze({
  type: TEXT_DRAG_DROP_TYPE, label: 'Text Drag and Drop', library: 'H5P.DragQuestion 1.14',
  nativeLibraryAliases: ['H5P.DragQuestion 1.15'], purpose: 'gamify',
  review: 'This is a scored, text-only native Drag and Drop task with 2 through 6 one-to-one associations. Every draggable, labeled target, hint and explanation must be grounded in selected course evidence. The task is to associate the visible texts, not identify image regions; no background image or authored media is needed. Use a genuine instruction without announcing the correct pair mapping. Draggable texts and target labels must each be distinct, and each draggable has exactly one correct target. For fresh compact generation, CREATE owns element order, child IDs, coordinates, dimensions and index mappings; model output must never invent native geometry or executable library names. Saved native text-template edits preserve their valid layout and unrequested settings. Every target accepts every draggable but holds only one, so incorrect placements remain possible. Native scoring awards one point per correct placement, applies a one-point penalty per wrong placement and floors the score at zero; the maximum is the number of pairs. Retry clears placements and score. The bank is repositioned by the application; native displayed row order is not an answer key. Correct feedback explains the requested association; incorrect feedback says the placement does not match that association rather than declaring the draggable itself factually false. Overall 0–100 feedback is neutral. Native heading/paragraph markup is application-owned escaped plain text. Do not invent source facts, distractor associations, images, coordinates, file paths, media URLs or an independent answer key. Normal containers pin DragQuestion 1.14; latest native Studio uses 1.15, and saved native templates retain their exact installed minor. For an existing native saved media template, review only the source-grounded text changes and preservation of its real trusted media, native layout and associations. That separate media-template lane uses the installed native schema and may have broader mappings/counts; do not impose the fresh compact text-only count, caption or one-to-one layout rules on it. Preserved template media is permitted there, and text evidence does not establish visual content or permit claims of image inspection.' ,
  containers: ['column', 'interactive-book', 'question-set', 'standalone', 'mixed-activity'],
  sample: { dropPairs: [
    { draggableText: 'Talva', dropZoneLabel: 'Measures wind direction', tip: '', explanation: 'The course source identifies Talva as the wind-direction instrument.' },
    { draggableText: 'Merin', dropZoneLabel: 'Measures temperature', tip: '', explanation: 'The course source identifies Merin as the temperature instrument.' }
  ] }
});
const invalid = message => { throw Object.assign(new Error(message), { code: 'INVALID_TEXT_ACTIVITY_CONTENT', status: 400 }); };
const emptyArrayDefaults = new Set(['options', 'cards', 'wordList', 'leftItems', 'rightItems', 'matchingPairs', 'items', 'correctOrder', 'blankOptions', 'correctAnswers',
  'keyPoints', 'questions', 'keywords', 'alternatives', 'paragraphs', 'words', 'sentences', 'nodes', 'pages', 'sections', 'properties', 'panels', 'personalities',
  'personalityQuestions', 'doors', 'stages', 'slides', 'acceptedAnswers', 'speechQuestions', 'statementGroups', 'questionnaireItems', 'events', 'data']);
const text = (value, label, max, empty = false) => {
  if (typeof value !== 'string' || !empty && !value.trim() || value.length > max || /<\/?[a-z!][^>]*>/i.test(value)
    || /(?:https?:\/\/|www\.|javascript:|data:|file:\/\/)/i.test(value) || Buffer.from(value, 'utf8').toString('utf8') !== value)
    invalid(`${label} requires well-formed plain text without media/URLs (maximum ${max} characters).`);
  return value.trim().normalize('NFC');
};
export const normalizeTextDragDropTask = value => text(value, 'Task instructions', 2000);
export const normalizeTextDragDropExplanation = value => value === undefined ? undefined : text(value, 'Explanation', 5000, true);
export function normalizeTextDragDropContent(content) {
  if (!content || typeof content !== 'object' || Array.isArray(content) || Object.entries(content).some(([key, child]) => key !== 'dropPairs'
    && !(emptyArrayDefaults.has(key) && Array.isArray(child) && !child.length || key === 'selectionMode' && child === 'single'))
    || !Array.isArray(content.dropPairs) || content.dropPairs.length < 2 || content.dropPairs.length > 6)
    invalid('Text Drag and Drop requires 2–6 one-to-one pairs.');
  const dropPairs = content.dropPairs.map(pair => {
    if (!pair || typeof pair !== 'object' || Array.isArray(pair) || Object.keys(pair).some(key => !['draggableText', 'dropZoneLabel', 'tip', 'explanation'].includes(key))) invalid('Invalid pair fields.');
    return { draggableText: text(pair.draggableText, 'Draggable', 120), dropZoneLabel: text(pair.dropZoneLabel, 'Drop-zone label', 160),
      tip: text(pair.tip ?? '', 'Hint', 500, true), explanation: text(pair.explanation, 'Pair explanation', 1000) };
  });
  for (const key of ['draggableText', 'dropZoneLabel']) if (new Set(dropPairs.map(pair => pair[key].toLowerCase())).size !== dropPairs.length)
    invalid('Draggable texts and drop-zone labels must each be unique.');
  return { dropPairs };
}
export const deriveTextDragDropAnswer = content => content.dropPairs.map(pair => [pair.draggableText, pair.dropZoneLabel]);
const string = (maxLength, empty = false) => ({ type: 'string', minLength: empty ? 0 : 1, maxLength });
const schema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export const textDragDropContentSchema = () => schema({ dropPairs: { type: 'array', minItems: 2, maxItems: 6, items: schema({
  draggableText: string(120), dropZoneLabel: string(160), tip: string(500, true), explanation: string(1000) }) } });
export const textDragDropQuestionSchema = () => schema({ questionText: string(2000), content: textDragDropContentSchema(), explanation: string(5000) });
export const textDragDropNativeContentSchema = () => schema({ question: string(2000), dropPairs: textDragDropContentSchema().properties.dropPairs });
export function createTextDragDropQuestionStrategy() {
  return { id: 'drag-and-drop-text-v1',
    prompt() { return `${TEXT_DRAG_DROP_DEFINITION.review}

REQUIRED COMPLETE RESPONSE EXAMPLE:
${JSON.stringify({ questionText: 'Match each instrument to its source-reported function.', content: TEXT_DRAG_DROP_DEFINITION.sample, explanation: 'Explain the source-supported associations and instructional purpose.' })}

FULL RESPONSE JSON SCHEMA (applies to the entire response, not just content):
${JSON.stringify(textDragDropQuestionSchema())}

Return exactly one JSON object with all three required outer fields: questionText, content, explanation. Keep dropPairs nested inside content. Do not flatten fields, omit the actual task/explanation or return a Studio params wrapper. Do not return a separate correctAnswer; CREATE derives one [draggableText,dropZoneLabel] array for each pair. All authored strings must be plain text.`; },
    buildPrompt({ learningObjective, courseContext, difficulty, contentText, relevantContent = [], previousQuestionsText = '', customPrompt, instructorPrompt }) {
      return `You author a source-grounded, scored text association task for instructor review. Every item has exactly one correct labeled target.

${learningObjective ? `LEARNING OBJECTIVE:\n${learningObjective}` : `TASK CONTEXT (provided by instructor):\n${customPrompt || ''}`}

COURSE CONTEXT:\n${courseContext || 'General academic course'}
RELEVANT COURSE MATERIALS:\n${contentText ?? relevantContent.map((chunk, index) => `[Content ${index + 1}]\n${chunk.content}`).join('\n\n')}
DIFFICULTY LEVEL: ${difficulty}
QUESTION TYPE: drag-and-drop
${previousQuestionsText}

INSTRUCTIONS:
${customPrompt && learningObjective ? `ADDITIONAL USER REQUIREMENTS (MUST FOLLOW): ${customPrompt}\n` : ''}
Use only evidence-supported associations. Preserve requested count, audience, topic and exclusions. Solve every proposed pair from the evidence before authoring it. Avoid ambiguous, synonymous or duplicate targets. Write a genuine matching task without revealing the answer mapping in the instruction. Optional hints remain empty unless useful and permitted. Incorrect feedback must be relative to the requested association, not a claim that a true item is false. Layout and item index mappings are owned by the application.
${instructorPrompt ? `REQUEST-SPECIFIC INSTRUCTOR INSTRUCTIONS:\n${instructorPrompt}` : ''}

RESPONSE FORMAT:\n${this.prompt()}`;
    },
    validateNormalize({ responseContent }) {
      const parsed = JSON.parse(extractBalancedJson(responseContent));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).some(key => !['questionText', 'content', 'explanation', 'correctAnswer'].includes(key))) invalid('Unexpected generated task fields.');
      const content = normalizeTextDragDropContent(parsed.content), correctAnswer = deriveTextDragDropAnswer(content);
      if (parsed.correctAnswer !== undefined && JSON.stringify(parsed.correctAnswer) !== JSON.stringify(correctAnswer)) invalid('The answer key must match every source-supported pair.');
      return { questionText: normalizeTextDragDropTask(parsed.questionText), content, correctAnswer, explanation: text(parsed.explanation, 'Explanation', 5000) };
    }
  };
}
