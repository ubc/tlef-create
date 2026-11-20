import { normalizeOptionLabels } from './exportUtils.js';
import { SPEECH_LANGUAGE_OPTIONS } from './speechActivityContracts.js';
import { createHash } from 'node:crypto';
import { isPracticePresentationType, normalizePracticePresentationReadContent } from './practicePresentationContracts.js';
import { AUDIO_NARRATION_TYPE, normalizeAudioNarrationContent } from './audioNarrationContracts.js';
import { IFRAME_TEXT_TYPE, normalizeIFrameTextContent } from './iframeTextContracts.js';
import { AR_SCAVENGER_TYPE } from './arScavengerActivityContracts.js';

const types = new Set([AUDIO_NARRATION_TYPE, IFRAME_TEXT_TYPE, AR_SCAVENGER_TYPE, 'structure-strip', 'cornell-notes', 'information-wall', 'personality-quiz',
  'advent-calendar', 'game-map', 'impressive-presentation', 'kewar-code', 'speak-the-words', 'speak-the-words-set',
  'h5p-summary', 'questionnaire', 'timeline', 'chart', 'arithmetic-quiz', 'course-presentation', 'audio-recorder', 'drag-and-drop', 'memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation', 'image-sequencing', 'find-multiple-hotspots', 'virtual-tour', 'interactive-video', 'collage', 'image-slider']);
export const isNonGradedStructuredActivity = type => types.has(type) && ![AR_SCAVENGER_TYPE, 'game-map', 'speak-the-words', 'speak-the-words-set', 'h5p-summary', 'arithmetic-quiz', 'drag-and-drop', 'memory-game', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation', 'image-sequencing', 'find-multiple-hotspots', 'interactive-video'].includes(type);
export const usesStructuredActivityNotes = type => [AR_SCAVENGER_TYPE, 'memory-game', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation', 'image-sequencing', 'find-multiple-hotspots', 'interactive-video'].includes(type) || isNonGradedStructuredActivity(type);
export const structuredActivityLabels = {
  [AR_SCAVENGER_TYPE]: 'AR Scavenger',
  [IFRAME_TEXT_TYPE]: 'IFrame Embed',
  [AUDIO_NARRATION_TYPE]: 'Audio (AI narration)',
  collage: 'Collage', 'image-slider': 'Image Slider',
  'interactive-video': 'Interactive Video',
  'virtual-tour': 'Virtual Tour (360)', 'audio-dictation': 'Dictation', 'image-sequencing': 'Image Sequencing', 'find-multiple-hotspots': 'Find Multiple Hotspots',
  'structure-strip': 'Structure Strip', 'cornell-notes': 'Cornell Notes', 'information-wall': 'Information Wall',
  'personality-quiz': 'Personality Quiz', 'advent-calendar': 'Advent Calendar', 'game-map': 'Game Map',
  'impressive-presentation': 'Impressive Presentation', 'kewar-code': 'KewAr Code',
  'speak-the-words': 'Speak the Words', 'speak-the-words-set': 'Speak the Words Set',
  'h5p-summary': 'H5P Summary', questionnaire: 'Questionnaire', timeline: 'Timeline', chart: 'Chart',
  'arithmetic-quiz': 'Arithmetic Quiz', 'course-presentation': 'Course Presentation', 'audio-recorder': 'Audio Recorder', 'drag-and-drop': 'Text Drag and Drop', 'memory-game': 'Memory Game', agamotto: 'Agamotto', 'image-hotspots': 'Image Hotspots', 'image-juxtaposition': 'Image Juxtaposition', 'image-pair': 'Image Pair', 'find-the-hotspot': 'Find the Hotspot', 'multimedia-choice': 'Multimedia Choice'
};
const speechLanguage = value => `${SPEECH_LANGUAGE_OPTIONS.find(option => option.value === value)?.label || value || 'English(US)'} (${value || 'en-US'})`;
const speechInstructions = 'In the interactive activity, allow microphone access and use a speech-recognition browser such as Chrome. This printable version does not listen to or score audio.';
const recordingInstructions = [
  'Use the interactive H5P activity in a supported browser on HTTPS or localhost. Allow microphone access, then use Record, Pause, Continue and Done.',
  'Listen to the recording and choose Download to keep the local PCM16 WAV file. Retry asks for confirmation and clears the current recording.',
  'This printable prompt does not record or play audio. The activity does not transcribe speech, check answers, award a grade, upload to CREATE or automatically submit the recording. Download before retrying or leaving the page.'
];
// Native Summary stores the correct statement first and shuffles at playback.
// Print a stable permutation so a handout does not expose that storage position.
const printedStatements = (question, group, index) => [...(group.statements || [])].sort((a, b) => {
  const digest = value => createHash('sha256').update(`${question.questionText || ''}\n${index}\n${value}`).digest('hex');
  return digest(a).localeCompare(digest(b));
});
const timelineLines = content => (content.events || []).map(event => ({ title: `${event.startDate}${event.endDate ? ` — ${event.endDate}` : ''}: ${event.title}`, lines: [event.description] }));
const chartLines = content => [{ title: `${content.chartType === 'pie' ? 'Pie' : 'Bar'} chart data`,
  lines: [content.description, ...(content.data || []).map(item => `${item.label}: ${item.value}`)] }];
// Mirror the native bank rotation without placing each target beside its answer.
const printedDropBank = pairs => pairs.map((_, index) => (index + 1) % pairs.length);

// Both print formats share substantive text and explicit non-graded notes.
// Native media, layouts and QR graphics are not recreated in these snapshots.
export function structuredActivityQuestionBlocks(question) {
  if (!types.has(question.type)) return null;
  if (question.type === AR_SCAVENGER_TYPE) return [{ title: 'Saved AR activity', lines: [
    'Open the native AR activity in a supported browser and allow camera access to use the teacher markers.',
    'This handout preserves the task and activity notes. Use the interactive activity for marker readings, models, native questions, feedback and Retry.'
  ] }];
  if (question.type === IFRAME_TEXT_TYPE) return [{ title: 'Reading text', lines: [normalizeIFrameTextContent(question.content).readingText] },
    { title: 'Reading activity', lines: ['The interactive activity embeds this complete reading as a local text file. Reading is ungraded and does not require images, an external website or a microphone.'] }];
  if (question.type === AUDIO_NARRATION_TYPE) {
    const content = normalizeAudioNarrationContent(question.content, { strict: false });
    if (content.narrationText !== question.content.narrationText) throw Object.assign(new Error('The saved Audio transcript is not canonical.'), { code: 'AUDIO_NARRATION_CONTENT' });
    return [{ title: 'Narration transcript', lines: [content.narrationText] }, { title: 'Listening resource', lines: [
      'The interactive H5P activity plays a saved AI-generated voice. Use its Play and Pause controls, or move the progress control to the beginning to listen again.',
      'This printable transcript does not play or embed audio. Listening is ungraded; no microphone, speech recognition or correct answer is required.'
    ] }];
  }
  if (question.type === 'collage' || question.type === 'image-slider') return [{ title: 'Saved image-description activity', lines: [
    `Open the native ${structuredActivityLabels[question.type]} to view the teacher images and their existing alternative and hover text.`,
    'This handout retains the outer task and activity notes. Use the interactive activity for the images and saved descriptions.'
  ] }];
  if (question.type === 'interactive-video') return [{ title: 'Saved video-reading activity', lines: [
    'Play the native Interactive Video to read its existing text and use the teacher-provided interactions.',
    'This handout retains the outer task and activity notes. Use the interactive video for media, timing, questions, feedback and submission.'
  ] }];
  if (question.type === 'virtual-tour') return [{ title: 'Saved scene-reading activity', lines: [
    'Open the native Virtual Tour to navigate its teacher-owned scenes and read the scene descriptions and existing text popups.',
    'This handout retains the outer task and activity notes. Use the interactive tour for its images, navigation, recordings, videos, text tracks and any existing practice.'
  ] }];
  if (question.type === 'find-multiple-hotspots') return [{ title: 'Saved multiple-hotspot activity', lines: [
    'Click the teacher-defined regions in the native image activity. Each newly found correct region adds one point up to the saved required count.',
    'This handout retains the outer task and activity notes. Open the interactive activity for the image, saved task, regions and feedback.'
  ] }];
  if (question.type === 'image-sequencing') return [{ title: 'Saved image-ordering activity', lines: [
    'Arrange the teacher images in the native Image Sequencing activity, then use Check.',
    'This handout retains the outer task and activity notes. Open the interactive activity for its images, optional recordings, saved instructions and feedback.'
  ] }];
  if (question.type === 'audio-dictation') return [{ title: 'Saved listening activity', lines: [
    'Listen to the teacher recordings, type the words and use Check in the native Dictation activity.',
    'This handout retains the outer task and activity notes. Open the interactive activity for its recordings, saved listening instructions and feedback. No microphone or speech recognition is required.'
  ] }];
  if (question.type === 'multimedia-choice') return [{ title: 'Saved image-choice question', lines: [
    'Select the teacher-defined image choices in the native Multimedia Choice activity, then use Check to submit your answer.',
    'This paper handout preserves the outer task and activity notes. Open the interactive activity for its images, saved question body, choices and feedback.'
  ] }];
  if (question.type === 'find-the-hotspot') return [{ title: 'Saved visual hotspot question', lines: [
    'Open the native Find the Hotspot activity and select a location in the teacher diagram to submit your answer.',
    'Use the interactive activity for the background image, teacher task instructions, feedback and Retry. This paper handout does not reproduce its visual answer regions.'
  ] }];
  if (question.type === 'image-pair') return [{ title: 'Saved image-pairing activity', lines: [
    'Match the teacher-selected images in the native Image Pair activity, then use Check to submit your matches.',
    'This paper handout preserves the task and activity notes. Open the interactive activity for the images, task instructions and matching answers.'
  ] }];
  if (question.type === 'image-juxtaposition') return [{ title: 'Saved comparison reading activity', lines: [
    'Open the native Image Juxtaposition activity to move its comparison slider and read the saved source instructions.',
    'This paper handout preserves the task and activity notes. Use the interactive activity for the two teacher images, comparison labels and native reading text.'
  ] }];
  if (question.type === 'image-hotspots') return [{ title: 'Saved popup reading activity', lines: [
    'Open the native Image Hotspots activity and activate its existing image regions to read the saved popup text.',
    'This paper handout preserves the task and activity notes. Use the interactive activity for the background, popup text and images.'
  ] }];
  if (question.type === 'agamotto') return [{ title: 'Saved image-reading activity', lines: [
    'Use the slider in the native Agamotto activity to view the teacher-selected images, labels and reading descriptions.',
    'This paper handout preserves the task and activity notes. Open the interactive activity for its images and native reading text.'
  ] }];
  if (question.type === 'memory-game') return [{ title: 'Saved media activity', lines: [
    'Find matching image cards in the interactive Memory Game. Its saved template supplies the images and pair associations.',
    'This paper handout does not reproduce the media matching game. Open the native preview to play.'
  ] }];
  const content = isPracticePresentationType(question.type) ? normalizePracticePresentationReadContent(question.type, question.content) : question.content || {};
  if (question.type === 'drag-and-drop') {
    const pairs = content.dropPairs || [];
    return [{ title: 'Text to place', lines: printedDropBank(pairs).map((pairIndex, index) => `${String.fromCharCode(65 + index)}. ${pairs[pairIndex].draggableText}`) },
      { title: 'Labelled targets', lines: pairs.flatMap((pair, index) => [`${index + 1}. ${pair.dropZoneLabel}`, ...(pair.tip ? [`Hint: ${pair.tip}`] : [])]) },
      { title: 'Your matches', lines: ['Match each letter to one target number: ______________________________', 'This print version preserves the text and hints. Use native Preview for dragging, Check feedback, scoring and Retry.'] }];
  }
  if (question.type === 'audio-recorder') return [{ title: 'Recording prompt', lines: [content.recordingPrompt, ...recordingInstructions] }];
  if (question.type === 'arithmetic-quiz') return [{ title: 'Interactive practice settings', lines: [content.intro,
    content.quizType === 'linearEquation' ? `Linear equation level: ${content.equationType}. Fractions: ${content.useFractions ? 'enabled' : 'disabled'}.` : `Arithmetic operation: ${content.arithmeticType}.`,
    `Maximum runtime questions: ${content.maxQuestions}.`,
    'The H5P runtime randomly generates and scores the actual problems. This settings sheet does not reproduce a fixed worksheet or answer key.'
  ] }];
  if (question.type === 'course-presentation') return (content.slides || []).map((slide, index) => ({ title: `Slide ${index + 1}: ${slide.title}`, lines: [slide.text] }));
  if (question.type === 'h5p-summary') return [{ title: 'Instructions', lines: [content.intro] },
    ...(content.statementGroups || []).map((group, index) => ({ title: `Statement group ${index + 1}`, lines: [
      ...printedStatements(question, group, index).map((statement, optionIndex) => `${String.fromCharCode(65 + optionIndex)}. ${statement}`),
      ...(group.tip ? [`Hint: ${group.tip}`] : [])
    ] }))];
  if (question.type === 'questionnaire') return (content.questionnaireItems || []).map((item, index) => ({ title: `Survey question ${index + 1}${item.required ? ' (required)' : ''}`,
    lines: [item.question, item.kind === 'open-ended' ? 'Written response: ______________________________' : item.kind === 'multiple-choice' ? 'Select all responses that apply.' : 'Select one response.',
      ...(item.choices || []).map((choice, optionIndex) => `${String.fromCharCode(65 + optionIndex)}. ${choice}`)] }));
  if (question.type === 'timeline') return [{ title: content.title, lines: [content.introduction] }, ...timelineLines(content)];
  if (question.type === 'chart') return chartLines(content);
  if (question.type === 'speak-the-words') return [{ title: 'Spoken response', lines: [`Recognition language: ${speechLanguage(content.inputLanguage)}`, 'Spoken or written response: ______________________________', speechInstructions] }];
  if (question.type === 'speak-the-words-set') return (content.speechQuestions || []).map((item, index) => ({ title: `Speech question ${index + 1}`,
    lines: [item.question, `Recognition language: ${speechLanguage(item.inputLanguage)}`, 'Spoken or written response: ______________________________', speechInstructions] }));
  if (question.type === 'structure-strip') return (content.sections || []).map((section, index) => ({
    title: `Section ${index + 1}: ${section.title}`, lines: [section.description, `Relative length weight: ${section.weight}`, 'Written response: ______________________________']
  }));
  if (question.type === 'cornell-notes') return [
    { title: 'Reading', lines: [content.readingText] },
    { title: 'Cue', lines: [content.cuePrompt || 'Identify comments, questions and the main idea.', 'Written response: ______________________________'] },
    { title: 'Notes', lines: [content.notesPrompt || 'Record details, definitions and examples.', 'Written response: ______________________________'] },
    { title: 'Summary', lines: [content.summaryPrompt || 'Summarize what you learned.', 'Written response: ______________________________'] }
  ];
  if (question.type === 'information-wall') return (content.panels || []).map((panel, index) => ({
    title: `Panel ${index + 1}: ${panel.title}`, lines: (content.properties || []).map((property, propertyIndex) => `${property}: ${panel.entries[propertyIndex] || ''}`)
  }));
  if (question.type === 'personality-quiz') return (content.personalityQuestions || []).map((item, index) => ({
    title: `Question ${index + 1}`, lines: [item.question, ...item.answers.map((answer, answerIndex) => `${String.fromCharCode(65 + answerIndex)}. ${answer.text}`)]
  }));
  if (question.type === 'advent-calendar') return (content.doors || []).map((door, index) => ({ title: `Door ${index + 1}: ${door.title}`, lines: [door.text] }));
  if (question.type === 'game-map') return (content.stages || []).map((stage, index) => ({
    title: `Stage ${index + 1}: ${stage.title}`, lines: [stage.question, ...normalizeOptionLabels(stage.options.map(option => option.text)).map((text, optionIndex) => `${String.fromCharCode(65 + optionIndex)}. ${text}`)]
  }));
  if (question.type === 'impressive-presentation') return (content.slides || []).map((slide, index) => ({ title: `Slide ${index + 1}: ${slide.title}`, lines: [slide.text] }));
  return [{ title: 'QR encoded text', lines: [content.encodedText, 'The interactive H5P activity generates the QR graphic for this text.'] }];
}

export function structuredActivityAnswerBlocks(question) {
  if (!types.has(question.type)) return null;
  if (question.type === AR_SCAVENGER_TYPE) return [{ title: 'AR activity notes', lines: [question.questionText,
    'The saved teacher activity supplies its native questions, answer keys and grading. AI revises existing reading only; it does not recognize images or models or certify those keys.',
    'Use the native Quit evaluation and Retry where enabled. Manual grading, zero-score and no-Quit activities are excluded from the automatic Mixed score.',
    ...(question.explanation ? [question.explanation] : [])] }];
  if (question.type === 'collage' || question.type === 'image-slider') return [{ title: `${structuredActivityLabels[question.type]} activity notes`, lines: [
    question.questionText,
    'This is an ungraded image resource with no written answer key or automatic score.',
    'AI refines existing teacher alternative and hover text. Image files, layout, crop, order, decorative settings and complete metadata remain as saved. Review the actual descriptions in Review & Edit and native Preview.',
    ...(question.explanation ? [question.explanation] : [])
  ] }];
  if (question.type === 'interactive-video') return [{ title: 'Interactive Video activity notes', lines: [
    question.questionText,
    'Scoring depends on the saved teacher activity. Reading-only videos do not earn points; use its native questions and Submit answers screen for automatic scores. Responses requiring manual grading do not supply an automatic grade.',
    ...(question.explanation ? [question.explanation] : [])
  ] }];
  if (question.type === 'virtual-tour') return [{ title: 'Virtual Tour activity notes', lines: [
    question.questionText,
    'This is an ungraded reading resource. No separate root score, answer key or automatic all-scenes-viewed completion is generated.',
    'AI revises existing scene and popup reading only. Scenes, routes, camera, child practice questions and answers, media, settings and full metadata remain teacher supplied. Review them in native Preview.',
    ...(question.explanation ? [question.explanation] : [])
  ] }];
  if (question.type === 'find-multiple-hotspots') return [{ title: 'Multiple-hotspot activity notes', lines: [
    question.questionText,
    'The native player immediately reports accumulated correct-region points and can award partial credit. Use Retry to begin a fresh attempt.',
    'AI revises only the existing task instructions. The background, region shapes and positions, correct flags, order, completion threshold, names, feedback, settings and licenses remain teacher supplied. Check the visual answers in Preview.',
    ...(question.explanation ? [question.explanation] : [])
  ] }];
  if (question.type === 'image-sequencing') return [{ title: 'Image-ordering activity notes', lines: [
    question.questionText,
    'The native player scores each image in its teacher-defined source position. Retry, Resume and Show Solution follow the saved settings.',
    'AI revises only the existing task instructions. Images, the correct order, captions, optional audio, settings and licenses remain teacher supplied. Check the visual answer in Preview.',
    ...(question.explanation ? [question.explanation] : [])
  ] }];
  if (question.type === 'audio-dictation') return [{ title: 'Listening activity notes', lines: [
    question.questionText,
    'The native player scores typed words against the fixed teacher transcripts and spelling alternatives. Partial credit, typo and punctuation rules, Retry and Show Solution follow the saved settings.',
    'AI revises only the existing listening task instructions. Recordings, slower variants, transcription answers, sentence descriptions, feedback, settings and licenses remain teacher supplied; AI does not listen to or generate audio.',
    'This paper version does not include recordings, teacher transcripts or a fabricated answer key. Review each recording and its transcription in the native activity before sharing.'
  ] }];
  if (question.type === 'multimedia-choice') return [{ title: 'Image-choice activity notes', lines: [
    question.questionText,
    'The native player scores the teacher-defined image choices. Checkbox questions may award partial credit; radio and single-point questions have a maximum of 1. Retry appears when enabled by the teacher.',
    'AI adapts only the existing question body and preserves the visual target, image choices, correct flags, order, alternative text, child metadata, feedback, scoring, retry settings and full licenses. It does not inspect images or certify the visual key.',
    'There is no separate written answer key. Review the actual teacher images and correct choices in the native activity before sharing.'
  ] }];
  if (question.type === 'find-the-hotspot') return [{ title: 'Visual hotspot activity notes', lines: [
    question.questionText,
    'The native activity awards 0/1 or 1/1 from the existing teacher-defined correct regions immediately after a selection. Retry starts a new attempt.',
    'AI adapts only the task instructions and preserves the teacher background, coordinates, correct flags, order, feedback, settings and licenses. It does not inspect the image or certify the visual key.',
    'There is no separate written answer key. Review and play the actual teacher visual task before sharing. The installed native activity uses pointer selection and does not provide keyboard hotspot answering.'
  ] }];
  if (question.type === 'image-pair') return [{ title: 'Image-pairing activity notes', lines: [
    question.questionText,
    'The native activity scores submitted matches against the teacher-defined pairs. Its Retry button is available when the teacher enabled retry.',
    'AI revises the task instructions without inspecting the images or changing their pairing answers, order, alternative text, settings or licenses.',
    'There is no separate written answer key. Review and play the actual teacher-defined pairs in the native preview before sharing.'
  ] }];
  if (question.type === 'image-juxtaposition') return [{ title: 'Comparison reading activity notes', lines: [
    question.questionText,
    'This reading resource is ungraded and has no written answer key or automatic slider-completed event.',
    'The saved template retains both images, before/after assignments, labels, alternative text, identities, slider settings and licenses. AI revises comparison instructions without inspecting the images.'
  ] }];
  if (question.type === 'image-hotspots') return [{ title: 'Popup reading activity notes', lines: [
    question.questionText,
    'This reading resource is ungraded and has no written answer key or automatic all-popup completion event.',
    'The saved template retains its image regions, coordinates, child identities and licenses. AI revises existing reading text without inspecting the images.'
  ] }];
  if (question.type === 'agamotto') return [{ title: 'Image-reading activity notes', lines: [
    question.questionText,
    'This reading resource is ungraded and has no written answer key. Viewing every image is completion, not a scored answer.',
    'The saved media version preserves its images, alternatives, order, settings and licenses. AI revises reading text without inspecting the images.'
  ] }];
  if (question.type === 'memory-game') return [{ title: 'Template-based pair matching', lines: [
    question.questionText,
    'The saved media version preserves its images, pair associations, alternative text and settings. AI adapts existing card descriptions without inspecting the images.',
    'The native game records completion as 1/1 when all pairs are found. Reset starts a new game.',
    'There is no separate written answer key. Review the actual media pairs in the native player before sharing.'
  ] }];
  const content = isPracticePresentationType(question.type) ? normalizePracticePresentationReadContent(question.type, question.content) : question.content || {};
  if (question.type === 'drag-and-drop') {
    const pairs = content.dropPairs || [], bank = printedDropBank(pairs);
    return pairs.map((pair, index) => ({ title: `Pair ${index + 1}`, lines: [
      `Correct match: ${String.fromCharCode(65 + bank.indexOf(index))}. ${pair.draggableText} -> ${index + 1}. ${pair.dropZoneLabel}`,
      pair.explanation, ...(pair.tip ? [`Hint: ${pair.tip}`] : [])
    ] }));
  }
  if (question.type === 'arithmetic-quiz') return [{ title: 'Runtime answer key', lines: [
    'The native player computes the correct answer for each randomly generated mathematical problem. No fixed problems or authored answer key are stored.',
    'Complete the interactive practice to see the score, then use Retry to attempt it again.',
    'The question count is a maximum: multiplication and division draw from an 81-problem native pool.'
  ] }];
  if (question.type === 'h5p-summary') return (content.statementGroups || []).map((group, index) => {
    const statements = printedStatements(question, group, index);
    return { title: `Statement group ${index + 1}`, lines: [`Correct statement: ${String.fromCharCode(65 + statements.indexOf(group.statements[0]))}. ${group.statements[0]}`] };
  });
  if (question.type === 'speak-the-words') return [{ title: 'Accepted spoken answers', lines: content.acceptedAnswers || [] }];
  if (question.type === 'speak-the-words-set') return (content.speechQuestions || []).map((item, index) => ({ title: `Speech question ${index + 1}: ${item.question}`, lines: ['Accepted alternatives:', ...item.acceptedAnswers] }));
  if (question.type === 'game-map') return (content.stages || []).map((stage, index) => {
    const answerIndex = stage.options.findIndex(option => option.isCorrect);
    const labels = normalizeOptionLabels(stage.options.map(option => option.text));
    return { title: `Stage ${index + 1}: ${stage.title}`, lines: [`Correct answer: ${String.fromCharCode(65 + answerIndex)}. ${labels[answerIndex] || ''}`, stage.explanation] };
  });
  const notes = [{ title: 'Facilitation notes', lines: ['This activity has no right/wrong answer key.'] }];
  if (question.type === AUDIO_NARRATION_TYPE) {
    notes[0].lines.push('The narration is an ungraded listening resource. Its saved AI-generated voice is separate from this transcript.');
    notes.push(...structuredActivityQuestionBlocks(question));
  }
  if (question.type === 'audio-recorder') {
    notes[0].lines.push('Review the spoken explanation or reflection against the source task separately. The recorder provides no automated assessment or speech recognition.');
    notes.push(...structuredActivityQuestionBlocks(question));
  }
  if (question.type === 'course-presentation') {
    notes[0].lines.push('These reading-only slides are an ungraded information resource. Navigate every slide in the native preview.');
    notes.push(...structuredActivityQuestionBlocks(question));
  }
  if (question.type === 'questionnaire') {
    notes[0].lines.push('Survey responses reflect learner views or reflections. Required responses control submission, not correctness.');
    notes.push(...structuredActivityQuestionBlocks(question));
  }
  if (question.type === 'timeline') {
    notes[0].lines.push('This is a dated information resource. Preserve the source date precision; navigation is not graded.');
    notes.push(...structuredActivityQuestionBlocks(question));
  }
  if (question.type === 'chart') {
    notes[0].lines.push('This is a data visualization. The printable data table preserves the authored labels and values; it does not grade answers.');
    notes.push(...chartLines(content));
  }
  if (question.type === 'structure-strip') notes[0].lines.push('Review learner writing against the teaching task. Section-length feedback checks proportions, not factual correctness.');
  if (question.type === 'cornell-notes') notes[0].lines.push('Learner cues, notes and summaries will vary. Review their evidence and understanding.');
  if (question.type === 'information-wall') notes[0].lines.push('This is a searchable information resource, not a scored assessment.');
  if (question.type === 'advent-calendar') notes[0].lines.push('The 24 doors reveal authored text. Opening a door does not certify an answer.');
  if (question.type === 'impressive-presentation') notes[0].lines.push('This is a sequence of text slides, not a scored assessment.');
  if (question.type === 'kewar-code') notes[0].lines.push(`Encoded text: ${content.encodedText || ''}`, 'The QR code carries text; it is not an answer checker or external-link activity.');
  if (question.type === 'personality-quiz') {
    notes[0].lines.push('Outcomes reflect answer associations, not correctness, diagnosis or proficiency.');
    notes.push(...(content.personalities || []).map(outcome => ({ title: `Outcome: ${outcome.name}`, lines: [outcome.description] })));
    notes.push(...(content.personalityQuestions || []).map((item, index) => ({ title: `Question ${index + 1} outcome associations`,
      lines: item.answers.map((answer, answerIndex) => `${String.fromCharCode(65 + answerIndex)}. ${answer.text} -> ${answer.personalities.join(', ')}`) })));
  }
  return notes;
}
