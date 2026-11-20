import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const AUDIO_RECORDER_TYPE = 'audio-recorder';
export const AUDIO_RECORDER_DEFINITION = Object.freeze({
  library: 'H5P.AudioRecorder 1.0', label: 'Audio Recorder', purpose: 'support',
  containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'], dependencies: [],
  sample: { recordingPrompt: 'Record a short explanation of the process using the selected course evidence.' },
  review: 'This is a non-graded learner audio-recording activity, not speech recognition or an automatically scored spoken-answer question. CREATE authors only a source-grounded recording prompt. The learner uses their browser microphone to record, pause, continue, finish, listen to, retry and download their own WAV file. No model-generated or uploaded audio is required. The current runtime does not transcribe, compare accepted answers, grade, upload the recording to CREATE, submit it to the instructor or permanently store it on the server. Do not promise any of these behaviors. The stored answer key is null; there is no missing-answer penalty. Ground the requested spoken reflection/explanation and all facts in the selected course evidence, without revealing a fabricated fixed answer or inventing source claims. An instruction such as speaking for about one minute may guide the learner, but the installed recorder has no author-configurable duration limit, timeout, file format, sample rate or automatic submission setting. Do not author such settings, language/recognition controls, correctness flags, audio paths, URLs, images or media. Native title is the recording task; l10n fields are interface labels, not a rubric or answer key. Recording and local waveform/audio playback are learner-created runtime data, not AI-authored media assets. Actual microphone permission, secure device access and local download require a supported browser; a generated prompt cannot assert they succeeded.'
});
export const isAudioRecorderType = type => type === AUDIO_RECORDER_TYPE;
const fail = message => { throw Object.assign(new Error(message), { code: 'INVALID_TEXT_ACTIVITY_CONTENT', status: 400 }); };
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const emptyArrayDefaults = new Set(['options', 'cards', 'wordList', 'leftItems', 'rightItems', 'matchingPairs', 'items', 'correctOrder', 'blankOptions', 'correctAnswers',
  'keyPoints', 'questions', 'keywords', 'alternatives', 'paragraphs', 'words', 'sentences', 'nodes', 'pages', 'sections', 'properties', 'panels', 'personalities',
  'personalityQuestions', 'doors', 'stages', 'slides', 'acceptedAnswers', 'speechQuestions', 'statementGroups', 'questionnaireItems', 'events', 'data']);
function fields(value, allowed, root = false) {
  if (!object(value) || Object.entries(value).some(([key, child]) => !allowed.includes(key)
    && !(root && (emptyArrayDefaults.has(key) && Array.isArray(child) && !child.length || key === 'selectionMode' && child === 'single'))))
    fail('Audio Recorder supports only its recording prompt; recording/recognition/media settings are unsupported.');
}
export function normalizeAudioRecorderText(value, { label = 'Recording text', max = 2000, empty = false } = {}) {
  if (typeof value !== 'string' || value.length > max || !empty && !value.trim() || /<\/?[a-z!][^>]*>/i.test(value)
    || /(?:https?:\/\/|www\.|javascript:|data:|vbscript:|file:\/\/)/i.test(value) || Buffer.from(value, 'utf8').toString('utf8') !== value)
    fail(`${label} requires well-formed plain text (maximum ${max} characters), without HTML or URLs.`);
  return value.trim().normalize('NFC');
}
export const normalizeAudioRecorderTask = value => normalizeAudioRecorderText(value, { label: 'Task' });
export const normalizeAudioRecorderExplanation = value => value === undefined ? undefined : normalizeAudioRecorderText(value, { label: 'Explanation', max: 5000, empty: true });
export function normalizeAudioRecorderContent(content) {
  fields(content, ['recordingPrompt'], true);
  return { recordingPrompt: normalizeAudioRecorderText(content.recordingPrompt, { label: 'Recording prompt' }) };
}
export const deriveAudioRecorderAnswer = () => null;
const string = maxLength => ({ type: 'string', minLength: 1, maxLength });
const schema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export const audioRecorderContentSchema = () => schema({ recordingPrompt: string(2000) });
export const audioRecorderQuestionSchema = () => schema({ questionText: string(2000), content: audioRecorderContentSchema(), explanation: string(5000) });
export function createAudioRecorderQuestionStrategy() {
  return { id: 'audio-recorder-recording-v1',
    prompt() { return `${AUDIO_RECORDER_DEFINITION.review}

REQUIRED COMPLETE RESPONSE EXAMPLE:
${JSON.stringify({ questionText: 'Record a source-grounded explanation.', content: AUDIO_RECORDER_DEFINITION.sample, explanation: 'Explain the instructional purpose and source grounding.' })}

FULL RESPONSE JSON SCHEMA (applies to the entire response, not just content):
${JSON.stringify(audioRecorderQuestionSchema())}

Return exactly one JSON object with all three required outer fields: questionText, content, explanation. Keep recordingPrompt nested inside content. Do not flatten content fields or return a bare content object or Studio params wrapper. Do not return a separate correctAnswer; the application derives null. All authored text must be plain text without HTML, URLs or media.`; },
    buildPrompt({ learningObjective, courseContext, difficulty, contentText, relevantContent = [], previousQuestionsText = '', customPrompt, instructorPrompt }) {
      return `You author a source-grounded, non-graded learner recording prompt for instructor review. The browser records the learner's own audio; the AI authors no audio and supplies no grading or speech-recognition answer key.

${learningObjective ? `LEARNING OBJECTIVE:\n${learningObjective}` : `TASK CONTEXT (provided by instructor):\n${customPrompt || ''}`}

COURSE CONTEXT:\n${courseContext || 'General academic course'}

RELEVANT COURSE MATERIALS:\n${contentText ?? relevantContent.map((chunk, index) => `[Content ${index + 1}]\n${chunk.content}`).join('\n\n')}

DIFFICULTY LEVEL: ${difficulty}
QUESTION TYPE: audio-recorder
${previousQuestionsText}

INSTRUCTIONS:
${customPrompt && learningObjective ? `ADDITIONAL USER REQUIREMENTS (MUST FOLLOW): ${customPrompt}\n` : ''}
Use the supplied evidence to invite a spoken explanation or reflection. Preserve the requested topic, audience and exclusions. Do not invent factual source claims or native recording controls. A suggested speaking duration is learner guidance rather than an enforced timer. Do not promise transcription, scoring, instructor submission or server storage.
${instructorPrompt ? `REQUEST-SPECIFIC INSTRUCTOR INSTRUCTIONS:\n${instructorPrompt}` : ''}

RESPONSE FORMAT:\n${this.prompt()}`;
    },
    validateNormalize({ responseContent }) { const parsed = JSON.parse(extractBalancedJson(responseContent)); fields(parsed, ['questionText', 'content', 'explanation', 'correctAnswer']);
      if (parsed.correctAnswer !== undefined && parsed.correctAnswer !== null) fail('Audio Recorder has no graded answer key.');
      return { questionText: normalizeAudioRecorderTask(parsed.questionText), content: normalizeAudioRecorderContent(parsed.content), correctAnswer: null,
        explanation: normalizeAudioRecorderText(parsed.explanation, { label: 'Explanation', max: 5000 }) }; }
  };
}
