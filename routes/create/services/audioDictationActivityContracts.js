import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const AUDIO_DICTATION_TYPE = 'audio-dictation';
export const AUDIO_DICTATION_TEXT_LIMITS = Object.freeze({ description: 2000 });
export const AUDIO_DICTATION_REVIEW_CONTEXT_VERSION = 'audio-dictation-teacher-task-review-v1';
export const AUDIO_DICTATION_NATIVE_TASK_REVIEW_SCOPE = 'REPRESENTATION-SPECIFIC OWNED DICTATION TASK REVIEW: '
  + 'This is an instruction-only revision of an existing teacher-owned audio/transcript activity, not a newly authored audio question. '
  + 'Compare taskDescription with trustedBaselineTaskInstructions.originalTeacherTask and the actual selected course evidence. '
  + 'Retain the original listening/transcription target and check every new source claim, grading promise and instructor requirement. '
  + 'Protected inherited audio/transcripts are not model-authored and their unheard alignment remains human-uncertified; lack of audio listening alone is not a reason to reject a compatible instruction revision. '
  + 'Do reject new unsupported claims about what the recording says, changed targets, transcript/hint/feedback edits, inherited visible contradictions or incorrect calculations. '
  + 'Do not treat application-merged native audio/answer/settings fields as a request for AI to invent them. '
  + 'All six independent semantic verdicts remain binding: any false verdict rejects the candidate; never coerce, hide or override a negative finding.';
export const AUDIO_DICTATION_DEFINITION = Object.freeze({ library: 'H5P.Dictation 1.3', label: 'Dictation', purpose: 'assess',
  graded: true, containers: ['standalone', 'mixed-activity'], dependencies: ['H5P.Dictation'], requiresNativeTemplate: true,
  review: 'Revise only the existing task instructions of an immutable teacher-owned Dictation audio template. '
    + 'Preserve the original listening/transcription target. All sentence audio, slower recordings, transcripts and spelling alternatives, '
    + 'sentence descriptions, order, feedback, scoring, retry, punctuation/typo/word-separator settings, localization and full metadata/licenses are protected. '
    + 'The written original task is context, not evidence that AI listened to the audio. No audio inspection, transcription, generated audio, '
    + 'new answer keys, hints or feedback changes are allowed. Source facts in instructions are not additional automatically scored answers. '
    + 'correctAnswer is null because native scoring uses the fixed teacher transcripts; the activity remains graded. '
    + 'A learner listens and types; no microphone or speech recognition is required. Native Check emits answered with actual raw/max; Retry follows preserved settings. '
    + 'Review new text, source facts, original target and instructor compliance. Teacher audio/transcript alignment remains human-unverified; '
    + 'lack of audio inspection alone does not invalidate a text-only revision, but inherited visible text errors, unsupported new audio claims, '
    + 'target changes, incorrect calculations or negative semantic verdicts still require rejection.' });
export const AUDIO_DICTATION_NATIVE_REVIEW_GUIDANCE = AUDIO_DICTATION_DEFINITION.review
  + ' This native representation is the application-merged teacher template, not compact textPatches. '
  + 'Assess taskDescription against the separately trusted original teacher task. Do not require opaque slot IDs or a model-authored answer key in merged native params. '
  + 'Existing audio paths/transcripts/settings are protected inherited data, not proof the model heard or authored audio. Native activity title and all metadata remain unchanged.';
const fail = message => { throw Object.assign(new Error(message), { code: 'H5P_MEDIA_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const emptyDefaults = new Set(['options','cards','wordList','leftItems','rightItems','matchingPairs','items','correctOrder','blankOptions','correctAnswers','keyPoints','questions','keywords','alternatives','paragraphs','words','sentences','nodes','pages','sections','properties','panels','personalities','personalityQuestions','doors','stages','slides','acceptedAnswers','speechQuestions','statementGroups','questionnaireItems','events','data','dropPairs']);
function fields(value, allowed, readDefaults = false) {
  if (!object(value) || Object.entries(value).some(([key, child]) => !allowed.includes(key)
    && !(readDefaults && (emptyDefaults.has(key) && Array.isArray(child) && !child.length || key === 'selectionMode' && child === 'single'))))
    fail('Dictation accepts only its private owned version reference or the exact existing instruction text patch.');
}
export function normalizeAudioDictationText(value, { label = 'Dictation text', max = 2000, empty = false, allowUrls = false } = {}) {
  if (typeof value !== 'string' || value.length > max || !empty && !value.trim()
    || /<\/?[a-z!][^>]*>/i.test(value) || !allowUrls && /(?:https?:|ftp:|mailto:|www\.|javascript:|data:|vbscript:|file:|blob:)/i.test(value)
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value) || Buffer.from(value,'utf8').toString('utf8') !== value)
    fail(label + ' requires well-formed plain text within ' + max + ' characters, without authored HTML or URLs.');
  const result = value.trim().normalize('NFC').replace(/\r\n?/g,'\n');
  if (result.length > max) fail(label + ' exceeds its plain-text limit.');
  return result;
}
export const normalizeAudioDictationTask = value => normalizeAudioDictationText(value, { label: 'Task' });
export const normalizeAudioDictationExplanation = value => value === undefined ? undefined
  : normalizeAudioDictationText(value, { label: 'Explanation', max: 5000, empty: true });
export function normalizeAudioDictationSlotText(value, kind) {
  if (kind !== 'description') fail('Choose the existing Dictation task-description slot.');
  return normalizeAudioDictationText(value, { label: 'Dictation instructions' });
}
export function normalizeAudioDictationVersionId(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) fail('Choose an owned immutable Dictation version.');
  return value.toLowerCase();
}
export const isAudioDictationType = type => type === AUDIO_DICTATION_TYPE;
export function normalizeAudioDictationContent(content, { strict = true } = {}) {
  fields(content, ['nativeActivityVersionId'], !strict);
  return { nativeActivityVersionId: normalizeAudioDictationVersionId(content.nativeActivityVersionId) };
}
export const deriveAudioDictationAnswer = () => null;
function trustedSlots(slots) {
  if (!Array.isArray(slots) || slots.length !== 1 || !object(slots[0]) || slots[0].kind !== 'description'
    || typeof slots[0].id !== 'string' || !/^[\w-]{1,150}$/.test(slots[0].id)) fail('The teacher Dictation requires one trusted opaque instruction slot.');
  return slots;
}
export function normalizeAudioDictationDraft(input, { slots } = {}) {
  let value;
  try { value = typeof input === 'string' ? JSON.parse(extractBalancedJson(input)) : input; }
  catch { fail('Return a readable full Dictation question JSON object.'); }
  fields(value, ['questionText','content','explanation','correctAnswer']); fields(value.content, ['textPatches']);
  if (value.correctAnswer !== undefined && value.correctAnswer !== null) fail('Keep the teacher transcript key; do not author an answer key.');
  const [slot] = trustedSlots(slots), patches = value.content.textPatches;
  if (!Array.isArray(patches) || patches.length !== 1) fail('Revise the exact one existing instruction slot once.');
  fields(patches[0], ['slotId','text']);
  if (patches[0].slotId !== slot.id) fail('Retain the trusted Dictation instruction slot ID.');
  return { questionText: normalizeAudioDictationTask(value.questionText), explanation: normalizeAudioDictationText(value.explanation, { label:'Explanation',max:5000 }),
    content: { textPatches: [{ slotId: slot.id, text: normalizeAudioDictationSlotText(patches[0].text,'description') }] }, correctAnswer: null };
}
const objectSchema = properties => ({ type:'object',additionalProperties:false,required:Object.keys(properties),properties });
const textSchema = maxLength => ({ type:'string',minLength:1,maxLength });
export function audioDictationDraftSchema({ slots } = {}) {
  const [slot] = trustedSlots(slots);
  return objectSchema({ questionText:textSchema(2000),explanation:textSchema(5000),content:objectSchema({textPatches:{type:'array',minItems:1,maxItems:1,
    items:objectSchema({slotId:{type:'string',enum:[slot.id]},text:textSchema(2000)})}}) });
}
export function buildAudioDictationTeacherTaskReviewContext(originalTeacherTask) {
  return { originalTeacherTask: normalizeAudioDictationText(originalTeacherTask,{label:'Original teacher instructions',allowUrls:true}),
    reviewTask:'Assess the revised instructions against this original written listening/transcription task and selected source facts. Preserve target and protected transcripts/audio; their audio alignment is not certified by this text-only review.' };
}
export function buildAudioDictationGenerationPrompt({ template, questionConfig = {}, contentText, previousQuestionsText = '' } = {}) {
  const slots = trustedSlots(template?.slots), chunks = questionConfig.relevantContent?.chunks || questionConfig.relevantContent;
  const evidence = contentText ?? (Array.isArray(chunks) ? chunks.map((c,i)=>`[Content ${i+1}]\n${c.content || c.text || ''}`).join('\n\n') : '');
  const previous = previousQuestionsText || (questionConfig.previousQuestions || []).map(q=>q.questionText || '').join('\n');
  return ['You author source-grounded plain instructions for a fixed instructor-owned Dictation listening/transcription template.',
    'QUESTION TYPE: audio-dictation','LEARNING OBJECTIVE: '+(questionConfig.learningObjective?.text || questionConfig.learningObjective || ''),
    'COURSE CONTEXT: '+(questionConfig.courseContext || ''),'RELEVANT COURSE MATERIALS:\n'+evidence,
    'PREVIOUS QUESTIONS (avoid repetition):\n'+(previous || 'None'),'INSTRUCTOR REQUIREMENTS:\n'+(questionConfig.customPrompt || '')+'\n'+(questionConfig.instructorPrompt || ''),
    'FIXED TEMPLATE TEXT INVENTORY (written instructions only; no audio/transcript/answer inspection):',
    JSON.stringify(slots.map(s=>({slotId:s.id,kind:s.kind,existingText:s.text || ''}))),AUDIO_DICTATION_DEFINITION.review,
    'FULL OUTER RESPONSE JSON SCHEMA:\n'+JSON.stringify(audioDictationDraftSchema({slots})),
    'Return one full JSON object with questionText, explanation and content.textPatches. Do not flatten to a bare content object or native params.',
    'Return only plain instructions in the one exact opaque slot. No media paths, audio, transcripts, sentence descriptions, hints, feedback, answers, settings, metadata or URLs.'].join('\n\n');
}
const protectedActions = [
  /\b(?:add|remove|delete|change|modify|replace|rewrite|alter|set|adjust|generate|create|edit|revise|update|rename|transcribe|record|synthesize|inspect|analy[sz]e|listen\s+to)\s+(?:(?:the|a|an|new|existing|original|teacher|saved|native|activity|content|question|any|all|both|these|those|first|second|correct|sentence|slow|slower)\s+){0,5}(?:audio|recordings?|transcripts?|transcription(?:\s+(?:answers?|keys?|words?|text|responses?))?|(?:dictated|spoken|expected|dictation)\s+(?:answers?|keys?|words?|text|responses?)|answers?|keys?|alternatives?|hints?|sentence\s+descriptions?|feedback|order|scoring|settings|behaviou?r|retry|punctuation|word\s+separators?|metadata|titles?|licenses?|files?|paths?|urls?)\b/giu,
  /\b(?:reorder|shuffle|swap|reverse|sort)\s+(?:(?:the|existing|teacher|all)\s+){0,3}(?:sentences|audio|recordings|transcripts)\b/giu,
  /\b(?:enable|disable|toggle|turn\s+(?:on|off))\s+(?:the\s+)?(?:retry|solutions?|settings|punctuation|scoring)\b/giu,
  /(?:修改|更改|编辑|改写|改变|替换|更换|生成|创建|新增|添加|删除|重写|调整|设置|录制|合成|转录|聆听|分析)(?:现有|原有|原始|教师|全部|所有|新的|新|正确|标准|预期|句子|听写的|听写|誊写|慢速){0,3}(?:音频|录音|转录|答案|拼写替代|提示|句子描述|句子说明|反馈|顺序|评分|设置|行为|标题|元数据|文件|路径|许可|版权)|(?:重排|打乱|交换)(?:句子|音频|录音)|(?:启用|禁用|关闭|开启)(?:重试|答案|评分|设置)/gu
];
export function audioDictationRequestChangesProtectedFields(instructions) {
  const text = String(instructions || '');
  return protectedActions.some(pattern=>[...text.matchAll(pattern)].some(match=>{
    const prefix = text.slice(Math.max(0,match.index-180),match.index).split(/[.!?。！？;,，\n]|\b(?:but|then|however|instead)\b|但是|然后|不过/iu).at(-1) || '';
    if (/^listen\s+to/iu.test(match[0]) && /\b(?:ask|tell|instruct|invite)\s+(?:the\s+)?(?:learners?|students?)\s+to\s*$/iu.test(prefix)) return false;
    return !/(?:\b(?:do not|don't|never|without|avoid|must not)\b|不要|无需|避免|禁止|不能|不得)/iu.test(prefix);
  }));
}
const strategyVersion='audio-dictation-owned-task-template-v1';
export function createAudioDictationQuestionStrategy() {
  return { id:strategyVersion,prompt:({slots,template}={})=>AUDIO_DICTATION_DEFINITION.review+'\nFULL OUTER RESPONSE JSON SCHEMA:\n'+JSON.stringify(audioDictationDraftSchema({slots:slots || template?.slots})),
    validateNormalize:({responseContent,slots,template}={})=>normalizeAudioDictationDraft(responseContent,{slots:slots || template?.slots}),
    async generate(context) { if(context?.questionConfig?.questionType!==AUDIO_DICTATION_TYPE) fail('Choose the owned-audio Dictation strategy.');
      const {generateOwnedMediaQuestion}=await import('./memoryGameGenerationService.js');return generateOwnedMediaQuestion(context); } };
}
export const audioDictationGenerationContract=Object.freeze({type:AUDIO_DICTATION_TYPE,definition:AUDIO_DICTATION_DEFINITION,strategyVersion,
  schemaName:'audio_dictation_task_text',maxDraftCharacters:60000,schema:template=>audioDictationDraftSchema({slots:template.slots}),
  normalize:(raw,template)=>normalizeAudioDictationDraft(raw,{slots:template.slots}),prompt:buildAudioDictationGenerationPrompt,
  patches:draft=>draft.content.textPatches,changesProtected:audioDictationRequestChangesProtectedFields,
  reviewContext(template) { const [slot]=trustedSlots(template.slots);return 'TRUSTED EXISTING TEXT SLOT INVENTORY (server-provided task data):\n'
    +JSON.stringify([{slotId:slot.id,kind:slot.kind,minLength:1,maxLength:2000}])+'\nTRUSTED ORIGINAL TEACHER TASK (server-provided task data):\n'
    +JSON.stringify(buildAudioDictationTeacherTaskReviewContext(slot.text))+'\n'+AUDIO_DICTATION_DEFINITION.review; } });
