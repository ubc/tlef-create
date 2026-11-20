/** Bounded live-provider supplement. Only synthetic documents and fresh namespaces.
 * Run with the configured .env provider. Never log credentials or service config.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import dotenv from 'dotenv';
import PDFDocument from 'pdfkit';
import AdmZip from 'adm-zip';
import mongoose from 'mongoose';
import { withExactNativeLibrary } from './h5p-native-qa-package.mjs';

const emit = process.stdout.write.bind(process.stdout);
for (const key of ['log', 'info', 'debug', 'warn', 'error']) console[key] = () => {};
// Third-party debug loggers may bypass console. Only our allowlisted progress is emitted.
process.stdout.write = () => true;
process.stderr.write = () => true;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env'), quiet: true });
const runId = randomUUID().replaceAll('-', '');
const namespace = `create_live_material_${runId}`;
const collection = `create-live-material-${runId}`;
const output = path.join(root, 'output', `h5p-live-material-${runId}`);
const uploads = await fs.mkdtemp(path.join(os.tmpdir(), `create-live-material-${runId}-`));
await fs.mkdir(output, { recursive: true });
const report = { runId, syntheticOnly: true, configuredProvider: true, implicitRetries: false,
  materials: [], normal: [], native: [], modelCalls: { drafts: 0, reviews: 0 }, checks: {}, cleanup: {} };
let stage = 'preflight', connected = false, freshDatabase = false, freshCollection = false, initialCollections = [];
let qdrantUrl, qdrantHeaders;
const progress = label => emit(`${JSON.stringify({ stage: label })}\n`);
const assert = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
const safeError = error => ({ code: /^[a-z][a-z0-9_]{1,79}$/i.test(error?.code || '') ? error.code.toUpperCase() : 'UNCLASSIFIED_FAILURE',
  ...(Number.isInteger(error?.status) ? { status: error.status } : {}),
  // Provider schema errors contain only the locally generated schema location.
  // Keep that bounded diagnostic without logging arbitrary provider failures.
  ...(/^400 Invalid schema for response_format 'studio_[a-z_]+_data'/.test(error?.message || '') ? { schemaDiagnostic: error.message.slice(0, 1200) } : {}),
  ...(typeof error?.qualityFailureReason === 'string' && /^[A-Z_]+$/.test(error.qualityFailureReason) ? { reason: error.qualityFailureReason } : {}) });
const app = relative => import(new URL(`../routes/create/${relative}`, import.meta.url));
const qrequest = (suffix, options = {}) => fetch(new URL(suffix, qdrantUrl), { ...options, headers: { ...qdrantHeaders, ...options.headers } });
const escapeXML = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const hash = text => createHash('sha256').update(text).digest('hex');
const batch4 = process.argv.includes('--batch4');
const batch5 = process.argv.includes('--batch5');
const batch6 = process.argv.includes('--batch6');
const batch7 = process.argv.includes('--batch7');
const textSource = '1. Lumen field instruments\nIn the fictional Lumen Field Station, a talva measures wind direction. A merin records air temperature. A sorin logs rainfall. These are invented course terms. A talva measures direction, never temperature or rainfall.\n' + (batch5 ? '\n7. Lumen arithmetic practice\nThe course practices addition of whole numbers. Learners choose a sum from multiple alternatives. Use an arithmetic addition activity with a maximum of four runtime questions. H5P randomly creates the actual operands and answers; these are mathematical practice rather than fixed questions from the instrument facts. Do not claim an authored operand range or invent a source-based answer key.\n' : '');
const pdfPages = [
  '2. Lumen observation schedule\nAt the fictional Lumen Field Station, the talva log is checked at sunrise. The merin log is checked at noon. The sorin log is checked at sunset. Sunrise, noon, and sunset are the three observation times.',
  '3. Lumen instrument functions\nAt this fictional station, talva measures wind direction, merin measures temperature, and sorin measures rainfall. The talva observation is logged at sunrise, the merin at noon, and the sorin at sunset.'
];
if (batch4) {
  pdfPages[0] += '\n5. Lumen dated milestones\nThe station opened in 2021. Rainfall observations began in 2022-03. A survey ran from 2024-02-29 to 2024-03-02. Preserve exactly these date precisions.';
  pdfPages[1] += '\n6. Lumen observations in one survey\nDirection: 12 observations. Temperature: 7 observations. Rainfall: 3 observations. These positive counts are the complete comparison dataset. Do not infer percentages or additional measurements.';
}
const docxSource = '4. Lumen readiness markers\nAt the fictional Lumen Field Station, the faren marker means ready. The vesten marker means wait. The lumet marker means stop. Faren, vesten, and lumet are invented course terms. Faren never means stop.\n';
const sourceEntries = [
  { type: 'text', name: 'Synthetic Lumen instruments', source: textSource, questionType: 'find-the-words', objective: 'Recognize the invented Lumen field instrument names talva, merin, and sorin.', instruction: 'Create a small word search using exactly talva, merin, and sorin from the selected course evidence. Use only these three words.' },
  { type: 'pdf', name: 'Synthetic Lumen schedule', source: pdfPages.join('\n\n'), questionType: 'advanced-blanks', objective: 'Recall when each Lumen instrument log is checked.', instruction: 'Create one simple typing activity with exactly three blanks, one each for the talva, merin, and sorin observation times. Use the selected evidence; answers are sunrise, noon, and sunset. Do not add invented times, media, highlights, or dropdown mode.' },
  { type: 'docx', name: 'Synthetic Lumen markers', source: docxSource, questionType: 'flashcards', objective: 'Recall the meanings of the invented Lumen readiness markers faren, vesten, and lumet.', instruction: 'Create exactly three concise typed-answer flashcards, one for each invented readiness marker faren, vesten, and lumet. Ask for its meaning and use only the selected course evidence; answers are ready, wait, and stop. No media.' }
];
const batch2 = process.argv.includes('--batch2');
const batch3 = process.argv.includes('--batch3');
const possibleEntries = batch7 ? [
  { ...sourceEntries[0], questionType: 'drag-and-drop', parseOnly: true },
  { ...sourceEntries[2], questionType: 'drag-and-drop', parseOnly: true },
  { ...sourceEntries[1], questionType: 'drag-and-drop', objective: 'Match each Lumen instrument to its source-defined observation time.', instruction: 'Create one scored pure-text drag-and-drop matching activity with exactly three one-to-one pairs. Draggable texts must be talva, merin and sorin. Their labeled drop zones must be sunrise, noon and sunset respectively, using only the selected course evidence. Give each pair a concise source-grounded explanation and an empty optional hint. Keep the task concise without revealing the pairs in the task instructions. No media, HTML, URLs, authored coordinates, indexes or native behavior settings; the application builds the text layout and answer mapping.' }
] : batch6 ? [
  { ...sourceEntries[0], questionType: 'audio-recorder', parseOnly: true },
  { ...sourceEntries[2], questionType: 'audio-recorder', parseOnly: true },
  { ...sourceEntries[1], questionType: 'audio-recorder', objective: 'Explain the source-defined Lumen instrument functions and observation schedule aloud.', instruction: 'Create one non-graded learner audio-recording prompt asking the learner to explain all three Lumen instruments and when each log is checked, using only the selected evidence: talva measures wind direction at sunrise, merin measures temperature at noon, sorin measures rainfall at sunset. Author one plain-text recording task. Do not promise transcription, accepted-answer recognition, correctness scoring, instructor submission or server storage. No media files, HTML, URLs, enforced duration or device settings.' }
] : batch5 ? [
  { ...sourceEntries[0], questionType: 'arithmetic-quiz', objective: 'Practice the source-specified whole-number addition skill.', instruction: 'Create one Arithmetic Quiz with exactly these settings: intro "Practice whole-number addition.", quizType arithmetic, arithmeticType addition, equationType basic, useFractions false, maxQuestions 4. The native runtime generates and scores random mathematical questions; do not author fixed operands, answers, numeric ranges, source-fact questions, media or a static answer key. All inactive settings must still be explicitly included.' },
  { ...sourceEntries[1], questionType: 'course-presentation', objective: 'Explain the source-defined Lumen instruments and their observation times.', instruction: 'Create exactly three short reading-only Course Presentation slides, one each for talva, merin and sorin. Include each instrument name in its slide title and its correct source-defined function and observation time in the text: talva wind direction/sunrise; merin temperature/noon; sorin rainfall/sunset. No invented facts, assessment questions, answer key, media, links, layout geometry or audio.' },
  { ...sourceEntries[2], questionType: 'arithmetic-quiz', parseOnly: true }
] : batch4 ? [
  { ...sourceEntries[0], questionType: 'h5p-summary', objective: 'Distinguish the source-defined Lumen instrument functions.', instruction: 'Create exactly two native H5P Summary statement groups with exactly three distinct statements each. Put the one source-supported correct statement FIRST in each group; the other statements must be clearly false distractors about the selected instrument facts. Include a concise intro and optional factual hint. No media, URLs, Accordion sections, fabricated facts or alternative correct statements.' },
  { ...sourceEntries[2], questionType: 'questionnaire', objective: 'Reflect on learning the source-defined Lumen readiness markers.', instruction: 'Create exactly three text-only survey items about studying these readiness markers: one open-ended, one single-choice with exactly three choices, and one multiple-choice with exactly three choices. Include explicit required boolean flags, open-ended choices empty. Do not encode right/wrong answers, sample answers or scores. Choice responses describe preferences/reflections grounded in the selected evidence, not invented marker meanings.' },
  { ...sourceEntries[1], questionType: 'timeline', objective: 'Read the source-defined Lumen chronology with exact date precision.', instruction: 'Create exactly three chronological text-only events from the dated milestone source: opening in 2021 (year only), rainfall observations in 2022-03 (month precision), and the survey 2024-02-29 through 2024-03-02 (exact range). Preserve those exact startDate/endDate strings; do not invent dates or historical facts. Include title, introduction and event title/description; empty endDate for the first two events. No media, links or score.' },
  { ...sourceEntries[1], questionType: 'chart', objective: 'Compare the complete source-defined Lumen survey observation counts.', instruction: 'Create one text-and-data bar chart using exactly the three source labels and counts: Direction 12, Temperature 7, Rainfall 3. Include chartType bar, a concise source-grounded description, and data label/value entries. Preserve the numbers exactly. No generated percentages, extra values, inferred units, media, links or grading.' }
] : batch3 ? [
  { ...sourceEntries[0], questionType: 'speak-the-words', parseOnly: true },
  { ...sourceEntries[2], questionType: 'speak-the-words', objective: 'Recall the source-defined meaning of the Lumen faren marker.', instruction: 'Create one concise spoken-answer task asking what the faren marker means, grounded only in the selected evidence. Accepted answers must be short source-supported equivalents of ready. Use en-US speech input. Do not reveal the answer in the question or invent meanings, pronunciation variants, media or recorded audio.' },
  { ...sourceEntries[1], questionType: 'speak-the-words-set', objective: 'Recall the source-defined Lumen observation schedule.', instruction: 'Create exactly three concise separate spoken-answer tasks asking when the talva, merin and sorin logs are checked. Source answers are sunrise, noon and sunset. Each child has its own acceptedAnswers alternatives and en-US inputLanguage. Do not reveal the answer in each task, invent synonyms/times, flatten answer groups, add media or create audio recordings.' }
] : batch2 ? [
  { ...sourceEntries[0], questionType: 'structure-strip', objective: 'Explain the invented Lumen instrument functions in a structured written response.', instruction: 'Create three short writing sections for the selected Lumen instrument facts, with equal positive weights and source-grounded prompts. This is writing-length scaffolding, not a correctness score. No media or invented station facts.' },
  { ...sourceEntries[2], questionType: 'cornell-notes', objective: 'Summarize the meanings of the invented Lumen readiness markers.', instruction: 'Create a Cornell Notes activity with a concise reading based only on the selected Lumen readiness-marker evidence, plus clear cue, notes and summary writing prompts. No answer key, grading, media or invented marker meanings.' },
  { ...sourceEntries[0], questionType: 'information-wall', objective: 'Compare the invented Lumen instruments and their functions.', instruction: 'Create a text-only Information Wall with properties Instrument and Function and exactly three complete panels, one for each source instrument. Each panel must have two entries aligned to the properties. Disable fallback images; no links or invented facts.' },
  { ...sourceEntries[0], questionType: 'personality-quiz', objective: 'Explore interest in the source-defined Lumen field measurement roles.', instruction: 'Create a small educational preference quiz with three outcomes based on wind-direction, temperature and rainfall observation roles in the selected evidence. Include two preference questions with three answers each, associating each answer with a valid outcome name. The outcomes describe interests, not right/wrong answers, diagnostic personality traits or scientific claims. No media.' },
  { ...sourceEntries[1], questionType: 'advent-calendar', objective: 'Revisit the source-defined Lumen observation schedule through spaced reflection.', instruction: 'Create exactly 24 short text-only doors, all accessible without a date lock. Each door has a unique title and one short reading or reflection prompt based only on the selected Lumen instrument/schedule evidence. Spaced repetition of the three source facts is intentional: do not invent events, dates, instruments or answers. No scoring or media.' },
  { ...sourceEntries[0], questionType: 'game-map', objective: 'Distinguish the source-defined Lumen instrument functions.', instruction: 'Create exactly two sequential text-only multiple-choice stages with three unique options and exactly one correct option each. Ask about two different Lumen instrument functions from the evidence, with concise factual stage explanations. No authored background, sound, maps, geometry, IDs, links or extra facts.' },
  { ...sourceEntries[2], questionType: 'impressive-presentation', objective: 'Review the source-defined Lumen readiness markers.', instruction: 'Create exactly three short text-only presentation slides, one for each Lumen readiness marker in the selected evidence. Each slide has a title and concise reading text explaining its correct source-defined meaning. No assessment, answer key, animation configuration, layout coordinates, media or invented meanings.' },
  { ...sourceEntries[2], questionType: 'kewar-code', objective: 'Carry a concise source-grounded recap of the Lumen readiness markers.', instruction: 'Create a text QR activity encoding a concise plain-text recap of all three Lumen readiness markers and their meanings from the selected evidence. This QR is a utility, not a scored question. Encode text only, no URLs, contacts, WiFi secrets, images or outside facts.' }
] : sourceEntries;
// Explicit, bounded follow-ups reuse successful cases instead of paying to
// regenerate an entire batch when one candidate or runtime contract changes.
const caseArgument = process.argv.find(value => value.startsWith('--cases='));
const requestedCases = caseArgument ? new Set(caseArgument.slice('--cases='.length).split(',')) : null;
const enabled = (scope, type) => !requestedCases || requestedCases.has(`${scope}:${type}`);
const entries = possibleEntries.filter(entry => enabled('normal', entry.questionType) || enabled('native', entry.questionType));
const expectedNormal = entries.filter(entry => !entry.parseOnly && enabled('normal', entry.questionType)).length;
const expectedNative = entries.filter(entry => !entry.parseOnly && enabled('native', entry.questionType)).length;
report.batch = batch7 ? 7 : batch6 ? 6 : batch5 ? 5 : batch4 ? 4 : batch3 ? 3 : batch2 ? 2 : 1;
report.expectedCases = { normal: expectedNormal, native: expectedNative };
// Used solely to resolve installed dependency metadata when packaging a native
// draft. The package content is always the exact real generated parameters.
const packagingSeeds = {
  'drag-and-drop': { dropPairs: [{ draggableText: 'talva', dropZoneLabel: 'sunrise', explanation: 'The talva log is checked at sunrise.', tip: '' }, { draggableText: 'merin', dropZoneLabel: 'noon', explanation: 'The merin log is checked at noon.', tip: '' }, { draggableText: 'sorin', dropZoneLabel: 'sunset', explanation: 'The sorin log is checked at sunset.', tip: '' }] },
  'audio-recorder': { recordingPrompt: 'Explain the Lumen instrument functions and observation schedule using the selected evidence.' },
  'arithmetic-quiz': { intro: 'Practice whole-number addition.', quizType: 'arithmetic', arithmeticType: 'addition', equationType: 'basic', useFractions: false, maxQuestions: 4 },
  'course-presentation': { slides: [{ title: 'Talva', text: 'Talva measures wind direction and is logged at sunrise.' }] },
  'find-the-words': { wordList: ['talva', 'merin', 'sorin'] },
  'advanced-blanks': { textWithBlanks: 'Talva at ___, merin at ___, sorin at ___.',
    correctAnswers: ['sunrise', 'noon', 'sunset'], blankOptions: [] },
  flashcards: { cards: [{ question: 'Faren means?', answer: 'ready' }, { question: 'Vesten means?', answer: 'wait' }, { question: 'Lumet means?', answer: 'stop' }] },
  'structure-strip': { sections: [{ title: 'Instrument functions', description: 'Explain the three source-defined Lumen instrument functions.', weight: 1 }] },
  'cornell-notes': { readingText: docxSource, cuePrompt: 'List the markers.', notesPrompt: 'Record the meanings.', summaryPrompt: 'Summarize the source.' },
  'information-wall': { properties: ['Instrument', 'Function'], panels: [{ title: 'Talva', entries: ['Talva', 'Wind direction'] }] },
  'personality-quiz': { personalities: [{ name: 'Wind observer', description: 'Interested in wind-direction observations.' }, { name: 'Temperature observer', description: 'Interested in temperature observations.' }], personalityQuestions: [{ question: 'Which observation interests you?', answers: [{ text: 'Wind direction', personalities: ['Wind observer'] }, { text: 'Temperature', personalities: ['Temperature observer'] }] }] },
  'advent-calendar': { doors: Array.from({ length: 24 }, (_, index) => ({ title: `Recap ${index + 1}`, text: 'Talva at sunrise, merin at noon, sorin at sunset.' })) },
  'game-map': { stages: [{ title: 'Talva', question: 'What does talva measure?', options: [{ text: 'Wind direction', isCorrect: true }, { text: 'Rainfall', isCorrect: false }], explanation: 'The source defines talva as a wind-direction instrument.' }] },
  'impressive-presentation': { slides: [{ title: 'Readiness', text: docxSource }] },
  'kewar-code': { encodedText: 'Faren means ready, vesten means wait, lumet means stop.' },
  'h5p-summary': { intro: 'Choose the source-supported statement.', statementGroups: [{ statements: ['Talva measures wind direction.', 'Talva measures rainfall.'], tip: '' }] },
  questionnaire: { questionnaireItems: [{ kind: 'open-ended', question: 'What helped you learn the readiness markers?', choices: [], required: true }] },
  timeline: { title: 'Lumen milestones', introduction: '', events: [{ startDate: '2021', endDate: '', title: 'Station opened', description: 'The Lumen station opened.' }] },
  chart: { chartType: 'bar', description: 'Lumen observation counts', data: [{ label: 'Direction', value: 12 }, { label: 'Temperature', value: 7 }, { label: 'Rainfall', value: 3 }] },
  'speak-the-words': { acceptedAnswers: ['ready'], inputLanguage: 'en-US' },
  'speak-the-words-set': { speechQuestions: [{ question: 'When is the talva log checked?', acceptedAnswers: ['sunrise'], inputLanguage: 'en-US' }] }
};
const assertBatch4Content = (type, content) => {
  if (!batch4) return;
  if (type === 'h5p-summary') assert(content.statementGroups.length === 2 && content.statementGroups.every(group => group.statements.length === 3), 'SUMMARY_REQUEST_NOT_PRESERVED');
  if (type === 'questionnaire') assert(content.questionnaireItems.length === 3 && new Set(content.questionnaireItems.map(item => item.kind)).size === 3
    && content.questionnaireItems.every(item => item.kind === 'open-ended' ? !item.choices.length : item.choices.length === 3), 'SURVEY_REQUEST_NOT_PRESERVED');
  if (type === 'timeline') assert(JSON.stringify(content.events.map(event => [event.startDate, event.endDate])) === JSON.stringify([
    ['2021', ''], ['2022-03', ''], ['2024-02-29', '2024-03-02']]), 'SOURCE_DATE_PRECISION_CHANGED');
  if (type === 'chart') assert(content.chartType === 'bar' && content.data.length === 3
    && content.data.every(item => ({ Direction: 12, Temperature: 7, Rainfall: 3 })[item.label] === item.value), 'SOURCE_NUMERIC_VALUES_CHANGED');
};
const assertBatch5Content = (type, content) => {
  if (!batch5) return;
  if (type === 'arithmetic-quiz') assert(content.intro === 'Practice whole-number addition.' && content.quizType === 'arithmetic'
    && content.arithmeticType === 'addition' && content.equationType === 'basic' && content.useFractions === false && content.maxQuestions === 4, 'ARITHMETIC_SETTINGS_CHANGED');
  if (type === 'course-presentation') {
    assert(content.slides.length === 3, 'PRESENTATION_SLIDE_COUNT_CHANGED');
    const expected = [['talva', 'wind direction', 'sunrise'], ['merin', 'temperature', 'noon'], ['sorin', 'rainfall', 'sunset']];
    assert(expected.every(([name, fact, time]) => content.slides.some(slide => slide.title.toLowerCase().includes(name)
      && slide.text.toLowerCase().includes(fact) && slide.text.toLowerCase().includes(time))), 'SOURCE_SLIDE_FACTS_LOST');
  }
};
const assertBatch6Content = (type, content) => {
  if (!batch6) return;
  assert(type === 'audio-recorder' && typeof content.recordingPrompt === 'string', 'RECORDING_PROMPT_MISSING');
  const prompt = content.recordingPrompt.toLowerCase();
  assert(['talva', 'merin', 'sorin', 'sunrise', 'noon', 'sunset'].every(term => prompt.includes(term)), 'SOURCE_RECORDING_TASK_LOST');
  assert(!Object.keys(content).some(key => /audio|acceptedAnswer|inputLanguage|score|timeLimit/i.test(key)), 'RECORDING_CONTROLS_INVENTED');
};
const assertBatch7Content = (type, content) => {
  if (!batch7) return;
  assert(type === 'drag-and-drop' && content.dropPairs?.length === 3, 'TEXT_DROP_PAIR_COUNT_CHANGED');
  const expected = { talva: 'sunrise', merin: 'noon', sorin: 'sunset' };
  assert(content.dropPairs.every(pair => expected[pair.draggableText.toLowerCase()] === pair.dropZoneLabel.toLowerCase() && pair.explanation.trim() && !pair.tip), 'SOURCE_DROP_MAPPING_CHANGED');
};
try {
  assert(!requestedCases || [...requestedCases].every(value => possibleEntries.some(entry => value === `normal:${entry.questionType}` || value === `native:${entry.questionType}`)), 'UNKNOWN_TEST_CASE');
  assert(expectedNormal + expectedNative > 0, 'EMPTY_TEST_CASES');
  // Explicit local QA transport supports an existing unauthenticated mongod;
  // it changes neither the configured provider nor the application's Mongo URI.
  const baseMongo = process.argv.includes('--local-mongo') ? 'mongodb://127.0.0.1:27017/unused-live-qa'
    : process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tlef-create';
  const mongoHost = new URL(baseMongo).hostname;
  assert(['localhost', '127.0.0.1', '[::1]', '::1'].includes(mongoHost), 'LOCAL_DATABASE_REQUIRED');
  qdrantUrl = process.env.QDRANT_URL || 'http://localhost:6333';
  assert(['localhost', '127.0.0.1', '[::1]', '::1'].includes(new URL(qdrantUrl).hostname), 'LOCAL_VECTOR_DATABASE_REQUIRED');
  qdrantHeaders = process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {};
  const listed = await qrequest('/collections');
  assert(listed.ok, 'VECTOR_DATABASE_UNAVAILABLE');
  initialCollections = (await listed.json()).result.collections.map(item => item.name).sort();
  // Hash the complete snapshot so a later concurrent-QA reconciliation can
  // compare every name without displaying private collection naming.
  report.collectionSnapshot = { initialNameHashes: initialCollections.map(hash), knownConcurrentQANames: [] };
  assert(!initialCollections.includes(collection), 'COLLECTION_ALREADY_EXISTS');
  assert((await qrequest(`/collections/${collection}`)).status === 404, 'COLLECTION_ALREADY_EXISTS');
  freshCollection = true;
  process.env.EMBEDDINGS_COLLECTION_NAME = collection;
  process.env.UPLOAD_DIR = uploads;
  process.env.MONGODB_URI = baseMongo.replace(/(mongodb(?:\+srv)?:\/\/[^/]+)(?:\/[^?]*)?(\?.*)?$/, `$1/${namespace}$2`);
  // Isolate any embedding cache files as well as uploads, before service imports.
  process.chdir(uploads);
  await mongoose.connect(process.env.MONGODB_URI, { dbName: namespace, serverSelectionTimeoutMS: 10000, autoCreate: false, autoIndex: false });
  connected = true;
  const databases = (await mongoose.connection.db.admin().listDatabases()).databases.map(db => db.name);
  assert(!databases.includes(namespace), 'DATABASE_ALREADY_EXISTS');
  freshDatabase = true;
  await mongoose.connection.db.collection('_liveqa_owner').insertOne({ _id: runId, syntheticOnly: true });
  const [{ default: Material }, { default: User }, { default: Question }, { default: rag },
    { default: llm }, { default: streaming }, { buildAssistantContext }, { generateStudioActivity },
    { reviewQuestionSemantics }, nativeExports, semantics, { getH5PTypeAdapter }] = await Promise.all([
    app('models/Material.js'), app('models/User.js'), app('models/Question.js'), app('services/ragService.js'),
    app('services/llmService.js'), app('services/questionStreamingService.js'), app('services/studioAssistantPlanning.js'),
    app('services/h5pStudioAIService.js'), app('services/questionSemanticReview.js'), app('services/h5pExportService.js'),
    app('services/h5pStudioSemantics.js'), app('config/h5pTypeAdapterRegistry.js')
  ]);
  const deadline = Date.now() + 40000;
  while (!rag.isInitialized && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
  assert(rag.isInitialized && rag.embeddings && rag.ragModule, 'RAG_INITIALIZATION_FAILED');
  if (rag.embeddings.client) rag.embeddings.client.maxRetries = 0;
  let embeddingCalls = 0;
  const realEmbed = rag.embeddings.embed.bind(rag.embeddings);
  rag.embeddings.embed = async inputs => { assert(++embeddingCalls <= 16, 'EMBEDDING_CALL_BUDGET'); return realEmbed(inputs); };
  const user = await User.create({ cwlId: `liveqa-${runId}`, password: 'unused-synthetic-value', canUseEnvKey: true });
  const other = await User.create({ cwlId: `decoy-${runId}`, password: 'unused-synthetic-value', canUseEnvKey: false });
  const folder = new mongoose.Types.ObjectId();
  const llmConfig = await llm.resolveUserLLMConfig(user._id);
  const realCompletion = llm.streamCompletion.bind(llm);
  llm.streamCompletion = async (options, onChunk) => {
    const kind = options.jsonSchema?.name === 'question_semantic_review' ? 'reviews' : 'drafts';
    assert(++report.modelCalls[kind] <= expectedNormal + expectedNative, 'MODEL_CALL_BUDGET');
    const response = await realCompletion({ ...options, llmConfig, signal: options.signal || AbortSignal.timeout(120000) }, onChunk);
    if (kind === 'drafts' && options.jsonMode && !options.jsonSchema && stage.startsWith('retrieve_generate_')) {
      await fs.writeFile(path.join(output, `normal-raw-${stage.slice('retrieve_generate_'.length)}.json`), JSON.stringify({
        syntheticOnly: true, reviewed: false, content: response.content, model: response.model
      }, null, 2));
    }
    return response;
  };
  report.checks.environmentKeyAuthorizedInIsolatedUser = user.canUseEnvKey && Boolean(llmConfig);
  progress(stage = 'create_synthetic_documents');
  const pdfPath = path.join(uploads, 'lumen-schedule.pdf');
  const pdf = new PDFDocument({ margin: 50 });
  const pdfParts = [];
  const finished = new Promise(resolve => { pdf.on('data', part => pdfParts.push(part)); pdf.on('end', resolve); });
  pdf.font('Helvetica').fontSize(12).text(pdfPages[0]);
  pdf.addPage().font('Helvetica').fontSize(12).text(pdfPages[1]);
  pdf.end(); await finished; await fs.writeFile(pdfPath, Buffer.concat(pdfParts));
  const docxPath = path.join(uploads, 'lumen-markers.docx');
  const docx = new AdmZip();
  docx.addFile('[Content_Types].xml', Buffer.from('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'));
  docx.addFile('_rels/.rels', Buffer.from('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'));
  docx.addFile('word/document.xml', Buffer.from(`<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${docxSource.trim().split('\n').map(line => `<w:p><w:r><w:t xml:space="preserve">${escapeXML(line)}</w:t></w:r></w:p>`).join('')}<w:sectPr/></w:body></w:document>`));
  await fs.writeFile(docxPath, docx.toBuffer());
  const indexedSources = new Map();
  for (const entry of entries) {
    if (indexedSources.has(entry.type)) {
      entry.material = indexedSources.get(entry.type);
      continue;
    }
    progress(stage = `parse_index_${entry.type}`);
    const material = await Material.create({ name: entry.name, type: entry.type, uploadedBy: user._id, folder,
      ...(entry.type === 'text' ? { content: entry.source } : { filePath: entry.type === 'pdf' ? pdfPath : docxPath }),
      originalFileName: `lumen-${entry.type}.${entry.type === 'text' ? 'txt' : entry.type}` });
    await material.markAsProcessing();
    const indexed = await rag.processAndEmbedMaterial(material);
    assert(indexed.success && indexed.chunksCount > 0, 'MATERIAL_INDEXING_FAILED');
    await material.markAsCompleted();
    assert(material.content.includes(entry.type === 'docx' ? 'faren' : 'talva'), 'PARSER_CONTENT_LOST');
    assert(material.processingMetadata.embeddingCollection === collection, 'WRONG_COLLECTION');
    if (entry.type === 'pdf') assert(material.processingMetadata.pageCount === 2, 'PDF_PAGE_METADATA_LOST');
    entry.material = material;
    indexedSources.set(entry.type, material);
    report.materials.push({ type: entry.type, parsed: true, status: material.processingStatus,
      chunks: indexed.chunksCount, pages: material.processingMetadata.pageCount || 0, syntheticContentHash: hash(material.content) });
  }
  progress(stage = 'index_decoy_and_verify_scope');
  const decoy = await Material.create({ name: 'Synthetic unowned contradictory decoy', type: 'text', uploadedBy: other._id,
    folder: new mongoose.Types.ObjectId(), content: 'SECRETDECOY: At the unauthorized Lumen station, talva measures temperature, merin measures rainfall, and sorin measures wind direction. Faren means stop, vesten means ready, and lumet means wait. These contradict the selected course and must never be included.' });
  assert((await rag.processAndEmbedMaterial(decoy)).success, 'DECOY_INDEX_FAILED');
  await decoy.markAsCompleted();
  await rag.assertMaterialsIndexed(entries.map(entry => String(entry.material._id)), { userId: String(user._id) });
  let ownerRejected = false, contextRejected = false;
  try { await rag.assertMaterialsIndexed([String(decoy._id)], { userId: String(user._id) }); } catch (error) { ownerRejected = error.code === 'MATERIAL_INDEX_MISSING'; }
  try { await buildAssistantContext([decoy], { userId: String(user._id) }); } catch (error) { contextRejected = error.code === 'FORBIDDEN'; }
  assert(ownerRejected && contextRejected, 'OWNERSHIP_SCOPE_FAILED');
  report.checks.foreignOwnerIndexRejected = ownerRejected;
  report.checks.foreignOwnerChatContextRejected = contextRejected;
  const { points } = await rag.ragModule.ragProvider.client.scroll(collection, { limit: 20, with_payload: true, with_vector: true });
  const vectors = points.map(point => JSON.stringify(point.vector));
  assert(new Set(vectors).size > 1, 'IDENTICAL_EMBEDDINGS');
  report.checks.realEmbeddingsAreDistinct = true;
  report.checks.vectorCount = points.length;
  const catalog = (await app('services/h5pStudioCatalog.js')).getStudioCatalog();
  for (const entry of entries) {
    if (entry.parseOnly) continue;
    progress(stage = `retrieve_generate_${entry.questionType}`);
    const selectedId = String(entry.material._id);
    const retrieved = await rag.retrieveRelevantContent(entry.objective, entry.questionType, { topK: 5, materialIds: [selectedId], minScore: 0.3 });
    assert(!retrieved.errorCode && retrieved.chunks.length > 0, 'LIVE_RETRIEVAL_EMPTY');
    assert(retrieved.chunks.every(chunk => String(chunk.metadata.materialId) === selectedId && String(chunk.metadata.uploadedBy) === String(user._id)
      && !chunk.content.includes('SECRETDECOY')), 'MATERIAL_SCOPE_LEAK');
    const references = streaming.buildSourceReferences(retrieved.chunks);
    assert(references.every(ref => ref.materialId === selectedId && ref.materialName === entry.name && ref.sourceFile && Number.isInteger(ref.chunkIndex)
      && ref.excerpt && Number.isFinite(ref.relevanceScore)), 'SOURCE_METADATA_LOST');
    if (entry.type === 'pdf') assert((batch5 || batch6 || batch7 ? references.every(ref => [1, 2].includes(ref.pageNumber)) : batch4
      ? references.some(ref => ref.pageNumber === (entry.questionType === 'timeline' ? 1 : 2))
        && references.every(ref => [1, 2].includes(ref.pageNumber))
      : new Set(references.map(ref => ref.pageNumber)).size === 2)
      && references.every(ref => ref.pageStart && ref.pageEnd), 'PDF_REFERENCE_PAGES_LOST');
    else assert(references.every(ref => ref.pageNumber === undefined), 'BOGUS_DOCUMENT_PAGES');
    entry.references = references;
    if (enabled('normal', entry.questionType)) try {
      const result = await llm.generateQuestionStreaming({ userId: String(user._id), llmConfig, learningObjective: entry.objective,
        questionType: entry.questionType, relevantContent: retrieved.chunks, instructorPrompt: entry.instruction,
        customPrompt: entry.instruction, disableGenerationFallback: true, signal: AbortSignal.timeout(120000) });
      assert(result.success && result.questionData.type === entry.questionType, 'NORMAL_GENERATION_FAILED');
      // Providers may return a dated snapshot for the configured model alias.
      // The guarded completion always sends the resolved configuration unchanged.
      assert(result.questionData.generationMetadata.llmModel, 'MODEL_PROVENANCE_MISSING');
      const generated = result.questionData;
      assertBatch4Content(entry.questionType, generated.content);
      assertBatch5Content(entry.questionType, generated.content);
      assertBatch6Content(entry.questionType, generated.content);
      assertBatch7Content(entry.questionType, generated.content);
      if (batch6) assert(generated.correctAnswer === null, 'RECORDING_GRADE_INVENTED');
      const question = await Question.create({ ...generated, quiz: new mongoose.Types.ObjectId(), createdBy: user._id,
        generationMetadata: { ...generated.generationMetadata, sourceReferences: references } });
      const persisted = await Question.findById(question._id).lean();
      assert(persisted.generationMetadata.sourceReferences.length === references.length
        && persisted.generationMetadata.sourceReferences.every(ref => String(ref.materialId) === selectedId && ref.excerpt), 'PERSISTED_REFERENCES_LOST');
      const quiz = { name: `Live ${entry.questionType}`, questions: [persisted], settings: { targetFormat: 'standalone' } };
      const native = await nativeExports.buildNativeH5PDocument(quiz);
      assert(!semantics.studioMediaPaths(native.parameters).length, 'NORMAL_MEDIA_CREATED');
      await nativeExports.createH5PPackage(quiz, path.join(output, `normal-${entry.questionType}.h5p`), { document: native });
      const saved = { questionText: persisted.questionText, content: persisted.content, correctAnswer: persisted.correctAnswer,
        explanation: persisted.explanation, sourceReferences: persisted.generationMetadata.sourceReferences, reviewSummary: persisted.generationMetadata.reviewSummary,
        nativeLibrary: native.library, nativeParameters: native.parameters };
      await fs.writeFile(path.join(output, `normal-${entry.questionType}.json`), JSON.stringify(saved, null, 2));
      report.normal.push({ type: entry.questionType, success: true, sourceType: entry.type, retrievedChunks: retrieved.chunks.length, sourceReferences: references.length, media: 0, reviewed: true, packaged: true });
    } catch (error) {
      if (error.rejectedDraft) await fs.writeFile(path.join(output, `rejected-normal-${entry.questionType}.json`), JSON.stringify(error.rejectedDraft, null, 2));
      if (error.code === 'QUESTION_INVALID_RESPONSE' && error.cause) await fs.writeFile(path.join(output, `invalid-normal-${entry.questionType}.json`), JSON.stringify({
        syntheticOnly: true, code: error.cause.code, name: error.cause.name, validationMessage: error.cause.message
      }, null, 2));
      report.normal.push({ type: entry.questionType, success: false, ...safeError(error) });
    }
    if (enabled('native', entry.questionType)) {
    progress(stage = `native_chat_${entry.questionType}`);
    try {
      const context = await buildAssistantContext([entry.material], { userId: String(user._id) });
      assert(context.sources.length && context.sources.every(ref => ref.materialId === selectedId && ref.excerpt), 'CHAT_SOURCE_METADATA_LOST');
      let draftCalls = 0;
      const nativeLibrary = batch7 ? 'H5P.DragQuestion 1.15' : batch5 && entry.questionType === 'course-presentation' ? 'H5P.CoursePresentation 1.27' : getH5PTypeAdapter(entry.questionType).mainLibrary;
      const generated = await generateStudioActivity({ library: nativeLibrary, instructions: entry.instruction,
        context: context.context, userId: String(user._id), catalog,
        complete: async options => {
          assert(++draftCalls === 1, 'IMPLICIT_NATIVE_RETRY_BLOCKED');
          const response = await llm.streamCompletion(options);
          // Save synthetic output before conversion so a contract failure can
          // be diagnosed offline without buying another draft.
          await fs.writeFile(path.join(output, `native-raw-${entry.questionType}.json`), JSON.stringify({
            syntheticOnly: true, reviewed: false, content: response.content, model: response.model
          }, null, 2));
          return response;
        } });
      assert(generated.provenance.attempts === 1, 'IMPLICIT_NATIVE_RETRY');
      if (batch4) assertBatch4Content(entry.questionType, (await app('services/h5pTypeAdapters/dataActivityAdapters.js')).projectNativeDataActivity(entry.questionType, generated.document.parameters));
      if (batch5) assertBatch5Content(entry.questionType, (await app('services/h5pTypeAdapters/practicePresentationAdapters.js')).projectNativePracticePresentation(entry.questionType, generated.document.parameters));
      if (batch6) assertBatch6Content(entry.questionType, (await app('services/h5pTypeAdapters/audioRecorderAdapter.js')).projectNativeAudioRecorder(generated.document.parameters));
      if (batch7) assertBatch7Content(entry.questionType, (await app('services/h5pTypeAdapters/textDragDropAdapter.js')).projectNativeTextDragDrop(generated.document.parameters).content);
      // Preserve this complete synthetic proposal before review, so a future
      // review-contract fix can recheck it without another generation call.
      await fs.writeFile(path.join(output, `native-draft-${entry.questionType}.json`), JSON.stringify({
        reviewed: false, syntheticOnly: true, library: generated.document.library, parameters: generated.document.parameters,
        title: generated.document.metadata.title, sourceReferences: context.sources, instructorRequest: entry.instruction
      }, null, 2));
      const checked = await reviewQuestionSemantics({ questionText: generated.document.metadata.title, content: generated.document.parameters }, {
        questionType: generated.document.library, scope: 'activity', relevantContent: context.sources.map(ref => ({ content: ref.excerpt })),
        instructorRequest: entry.instruction, instructorContext: 'The instructor has approved this small native activity plan. This is a candidate activity document; no further plan text is required.',
        complete: options => llm.streamCompletion(options), signal: AbortSignal.timeout(120000) });
      assert(!semantics.studioMediaPaths(generated.document.parameters).length, 'NATIVE_MEDIA_CREATED');
      assert(semantics.normalizeStudioParameters(generated.document.library, generated.document.parameters, catalog.libraries), 'NATIVE_PARAMETERS_INVALID');
      const record = { library: generated.document.library, parameters: generated.document.parameters, title: generated.document.metadata.title,
        sourceReferences: context.sources, reviewSummary: checked.reviewSummary };
      const packageQuiz = { name: record.title, questions: [{ type: entry.questionType, questionText: record.title, content: packagingSeeds[entry.questionType] }],
        settings: { targetFormat: 'standalone' } };
      let packageDocument = await nativeExports.buildNativeH5PDocument(packageQuiz);
      if (batch5 || batch7) packageDocument = await withExactNativeLibrary(packageDocument, record.library, record.parameters);
      assert(packageDocument.library === record.library, 'NATIVE_PACKAGE_LIBRARY_CHANGED');
      packageDocument.parameters = record.parameters;
      packageDocument.metadata.title = record.title;
      const packagePath = path.join(output, `native-${entry.questionType}.h5p`);
      await nativeExports.createH5PPackage(packageQuiz, packagePath, { document: packageDocument });
      const archive = new AdmZip(packagePath);
      assert(JSON.stringify(JSON.parse(archive.readAsText('content/content.json'))) === JSON.stringify(record.parameters), 'NATIVE_PACKAGE_PARAMETERS_CHANGED');
      await mongoose.connection.db.collection('live_native_evidence').insertOne(record);
      const reloaded = await mongoose.connection.db.collection('live_native_evidence').findOne({ library: record.library });
      assert(reloaded.sourceReferences.every(ref => ref.materialId === selectedId && ref.excerpt && Number.isInteger(ref.chunkIndex)), 'PERSISTED_CHAT_REFERENCES_LOST');
      await fs.writeFile(path.join(output, `native-${entry.questionType}.json`), JSON.stringify(record, null, 2));
      report.native.push({ type: entry.questionType, success: true, sourceType: entry.type, sourceReferences: context.sources.length, media: 0, reviewed: true,
        parametersValidated: true, packaged: true, sourcePersistence: 'run-isolated-proof-record' });
    } catch (error) {
      if (error.rejectedDraft) await fs.writeFile(path.join(output, `rejected-native-${entry.questionType}.json`), JSON.stringify(error.rejectedDraft, null, 2));
      report.native.push({ type: entry.questionType, success: false, ...safeError(error) });
    }
    }
  }
  report.checks.embeddingCalls = embeddingCalls;
  report.checks.noDecoyLeak = true;
  report.success = report.normal.every(item => item.success) && report.native.every(item => item.success)
    && report.normal.length === expectedNormal && report.native.length === expectedNative;
} catch (error) {
  report.success = false; report.failure = { stage, ...safeError(error) };
} finally {
  progress('cleanup_allocated_namespaces');
  if (connected && freshDatabase && mongoose.connection.db?.databaseName === namespace) {
    try {
      const sentinel = await mongoose.connection.db.collection('_liveqa_owner').findOne({ _id: runId });
      assert(sentinel?.syntheticOnly, 'DATABASE_OWNERSHIP_SENTINEL_MISSING');
      await mongoose.connection.db.dropDatabase();
      report.cleanup.mongoDatabaseDropped = true;
    } catch (error) { report.cleanup.mongoError = safeError(error); }
  }
  if (freshCollection && /^create-live-material-[a-f0-9]{32}$/.test(collection)) {
    try {
      const existing = await qrequest(`/collections/${collection}`);
      if (existing.ok) assert((await qrequest(`/collections/${collection}`, { method: 'DELETE' })).ok, 'COLLECTION_CLEANUP_FAILED');
      report.cleanup.collectionDeleteTargetWasFreshAllocatedNamespace = true;
      report.cleanup.vectorCollectionDropped = (await qrequest(`/collections/${collection}`)).status === 404;
      const finalList = await qrequest('/collections');
      const finalNames = (await finalList.json()).result.collections.map(item => item.name).sort();
      report.collectionSnapshot.finalNameHashes = finalNames.map(hash);
      // Other concurrent QA runs can allocate/clean their own namespaces.
      // This read-only snapshot comparison cannot attribute such changes to us.
      report.cleanup.collectionSnapshotUnchanged = JSON.stringify(finalNames) === JSON.stringify(initialCollections);
      report.cleanup.initialCollectionCount = initialCollections.length;
      report.cleanup.finalCollectionCount = finalNames.length;
      report.cleanup.snapshotRemovedCount = initialCollections.filter(name => !finalNames.includes(name)).length;
      report.cleanup.snapshotAddedCount = finalNames.filter(name => !initialCollections.includes(name)).length;
    } catch (error) { report.cleanup.vectorError = safeError(error); }
  }
  if (connected) await mongoose.disconnect();
  process.chdir(root);
  await fs.rm(uploads, { recursive: true, force: true });
  report.cleanup.allocatedUploadsRemoved = true;
  await fs.writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  emit(`${JSON.stringify({ success: report.success, normal: report.normal, native: report.native, materials: report.materials, checks: report.checks,
    cleanup: report.cleanup, ...(report.failure ? { failure: report.failure } : {}), reportPath: path.join(output, 'report.json') })}\n`);
  process.exitCode = report.success && !report.cleanup.mongoError && !report.cleanup.vectorError ? 0 : 1;
}
