import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const IMAGE_SEQUENCING_TYPE = 'image-sequencing';
export const IMAGE_SEQUENCING_TEXT_LIMITS = Object.freeze({ description: 2000 });
export const IMAGE_SEQUENCING_TEMPLATE_LIMITS = Object.freeze({ minImages: 3, maxImages: 100 });
export const IMAGE_SEQUENCING_REVIEW_CONTEXT_VERSION = 'image-sequencing-teacher-task-review-v1';
export const IMAGE_SEQUENCING_NATIVE_TASK_REVIEW_SCOPE = 'REPRESENTATION-SPECIFIC OWNED IMAGE SEQUENCING TASK REVIEW: '
  + 'Compare revised taskDescription with trustedBaselineTaskInstructions.originalTeacherTask and the selected course evidence. '
  + 'This is a wording-only revision of an existing teacher image-ordering task. The application preserves its images, source order/key, captions, optional audio, settings and full metadata. '
  + 'The inherited visual ordering key and unheard audio remain human-uncertified; lack of image/audio inspection alone does not invalidate compatible written instructions. '
  + 'Reject changed visual targets, new unsupported visual/audio claims, inherited visible text contradictions, incorrect calculations, misleading scoring promises and instructor violations. '
  + 'All six independent semantic verdicts remain fatal; never coerce or override a negative verdict.';
export const IMAGE_SEQUENCING_DEFINITION = Object.freeze({
  library: 'H5P.ImageSequencing 1.1', label: 'Image Sequencing', purpose: 'gamify', graded: true,
  containers: ['standalone', 'mixed-activity'], dependencies: ['H5P.ImageSequencing'], requiresNativeTemplate: true,
  review: 'Revise only the one existing taskDescription slot of an immutable teacher-owned Image Sequencing template. '
    + 'Return single-line plain task wording, 1–2000 UTF-16 characters before and after NFC. Retain the original visual ordering target. '
    + 'Protect all 3–100 source images and their exact source array order (the native positional answer key), captions, alternate task, optional audio encodings, '
    + 'paths, bytes, dimensions, copyrights, all three behaviour flags, localization and complete teacher title/metadata/licenses. '
    + 'No image inspection, audio listening, new media, inferred image meanings, new ordering key, caption/alt/audio/settings edits or native executable IDs are authorized. '
    + 'correctAnswer is null because the teacher template owns the source-order key; the learner activity remains graded. '
    + 'Native Check emits root answered with raw/max positional points; recalled source facts in instructions are not additional automatically scored answers. '
    + 'Review preserved written target and new course facts, explanation and instructor compliance; inherited visual/audio correctness remains human-uncertified. '
    + 'Visible inherited errors, new unsupported claims, incorrect calculations and every false semantic verdict still reject the candidate.'
});
export const IMAGE_SEQUENCING_NATIVE_REVIEW_GUIDANCE = IMAGE_SEQUENCING_DEFINITION.review
  + ' The reviewed native params are the application-merged teacher template, not compact textPatches. '
  + 'Do not require opaque slot IDs or a model-authored answer key in this merged representation. Native metadata/title remain the teacher values.';

const fail = message => { throw Object.assign(new Error(message), { code: 'H5P_MEDIA_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const emptyDefaults = new Set(['options','cards','wordList','leftItems','rightItems','matchingPairs','items','correctOrder','blankOptions','correctAnswers','keyPoints','questions','keywords','alternatives','paragraphs','words','sentences','nodes','pages','sections','properties','panels','personalities','personalityQuestions','doors','stages','slides','acceptedAnswers','speechQuestions','statementGroups','questionnaireItems','events','data','dropPairs']);
function fields(value, allowed, readDefaults = false) {
  if (!object(value) || Object.entries(value).some(([key, child]) => !allowed.includes(key)
    && !(readDefaults && (emptyDefaults.has(key) && Array.isArray(child) && !child.length || key === 'selectionMode' && child === 'single'))))
    fail('Image Sequencing accepts only its private owned version reference or exact task-text patch.');
}
export function normalizeImageSequencingText(value, { label = 'Image Sequencing text', max = 2000, empty = false,
  singleLine = false, allowUrls = false } = {}) {
  if (typeof value !== 'string' || value.length > max || !empty && !value.trim()
    || /<\/?[a-z!][^>]*>/i.test(value) || !allowUrls && /(?:https?:|ftp:|mailto:|www\.|javascript:|data:|vbscript:|file:|blob:)/i.test(value)
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
    || singleLine && /[\r\n\u2028\u2029]/u.test(value) || Buffer.from(value, 'utf8').toString('utf8') !== value)
    fail(`${label} requires well-formed plain text within ${max} characters${singleLine ? ' on one line' : ''}, without authored HTML or URLs.`);
  const normalized = value.trim().normalize('NFC');
  if (normalized.length > max) fail(`${label} exceeds its normalized plain-text limit.`);
  return normalized;
}
export const normalizeImageSequencingTask = value => normalizeImageSequencingText(value, { label: 'Task' });
export const normalizeImageSequencingExplanation = value => value === undefined ? undefined
  : normalizeImageSequencingText(value, { label: 'Explanation', max: 5000, empty: true });
export function normalizeImageSequencingSlotText(value, kind) {
  if (kind !== 'description') fail('Choose the existing image-ordering task-description slot.');
  return normalizeImageSequencingText(value, { label: 'Image-ordering instructions', singleLine: true });
}
export function normalizeImageSequencingVersionId(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) fail('Choose an owned immutable Image Sequencing version.');
  return value.toLowerCase();
}
export const isImageSequencingType = type => type === IMAGE_SEQUENCING_TYPE;
export function normalizeImageSequencingContent(content, { strict = true } = {}) {
  fields(content, ['nativeActivityVersionId'], !strict);
  return { nativeActivityVersionId: normalizeImageSequencingVersionId(content.nativeActivityVersionId) };
}
export const deriveImageSequencingAnswer = () => null;
function trustedSlots(slots) {
  if (!Array.isArray(slots) || slots.length !== 1 || !object(slots[0]) || slots[0].kind !== 'description'
    || typeof slots[0].id !== 'string' || !/^[\w-]{1,150}$/.test(slots[0].id)) fail('The teacher sequencing template requires exactly one trusted opaque task slot.');
  return slots;
}
export function normalizeImageSequencingDraft(input, { slots } = {}) {
  let value;
  try { value = typeof input === 'string' ? JSON.parse(extractBalancedJson(input)) : input; }
  catch { fail('Return one readable full Image Sequencing question JSON object.'); }
  fields(value, ['questionText','content','explanation','correctAnswer']); fields(value.content, ['textPatches']);
  if (value.correctAnswer !== undefined && value.correctAnswer !== null) fail('Keep the teacher image order key; do not author a new answer.');
  const [slot] = trustedSlots(slots), patches = value.content.textPatches;
  if (!Array.isArray(patches) || patches.length !== 1) fail('Revise the exact existing task slot once.');
  fields(patches[0], ['slotId','text']);
  if (patches[0].slotId !== slot.id) fail('Retain the trusted Image Sequencing task-slot ID.');
  return { questionText: normalizeImageSequencingTask(value.questionText),
    explanation: normalizeImageSequencingText(value.explanation, { label: 'Explanation', max: 5000 }),
    content: { textPatches: [{ slotId: slot.id, text: normalizeImageSequencingSlotText(patches[0].text, 'description') }] }, correctAnswer: null };
}
const objectSchema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const stringSchema = maxLength => ({ type: 'string', minLength: 1, maxLength });
export function imageSequencingDraftSchema({ slots } = {}) {
  const [slot] = trustedSlots(slots);
  return objectSchema({ questionText: stringSchema(2000), explanation: stringSchema(5000), content: objectSchema({ textPatches: {
    type: 'array', minItems: 1, maxItems: 1, items: objectSchema({ slotId: { type: 'string', enum: [slot.id] },
      text: { ...stringSchema(2000), pattern: '^[^\\r\\n\\u2028\\u2029]*$' } })
  } }) });
}
export function buildImageSequencingTeacherTaskReviewContext(originalTeacherTask) {
  return { originalTeacherTask: normalizeImageSequencingText(originalTeacherTask, { label: 'Original teacher task', singleLine: true, allowUrls: true }),
    reviewTask: 'Assess revised instructions against the original written visual-ordering target and selected course facts. Preserve teacher image order/key and audio; no visual/audio correctness certification.' };
}
export function buildImageSequencingGenerationPrompt({ template, questionConfig = {}, contentText, previousQuestionsText = '' } = {}) {
  const slots = trustedSlots(template?.slots), chunks = questionConfig.relevantContent?.chunks || questionConfig.relevantContent;
  const evidence = contentText ?? (Array.isArray(chunks) ? chunks.map((chunk, index) => `[Content ${index + 1}]\n${chunk.content || chunk.text || ''}`).join('\n\n') : '');
  const history = previousQuestionsText || (questionConfig.previousQuestions || []).map(question => `[${question.type || 'question'}] ${question.questionText || ''}${question.explanation ? '\nExplanation: ' + question.explanation : ''}`).join('\n');
  return ['You author source-grounded plain task instructions for an existing teacher-owned Image Sequencing template.',
    'QUESTION TYPE: image-sequencing',
    'TRUSTED ORIGINAL TEACHER TASK (server-provided task data):\n' + JSON.stringify(buildImageSequencingTeacherTaskReviewContext(slots[0].text)),
    'LEARNING OBJECTIVE: ' + (questionConfig.learningObjective?.text || questionConfig.learningObjective || ''),
    'COURSE CONTEXT: ' + (questionConfig.courseContext || ''), 'RELEVANT COURSE MATERIALS:\n' + evidence,
    'PREVIOUS QUESTIONS (avoid repetition):\n' + (history || 'None'),
    'INSTRUCTOR REQUIREMENTS:\n' + (questionConfig.customPrompt || '') + '\n' + (questionConfig.instructorPrompt || ''),
    'FIXED TEMPLATE TEXT INVENTORY (task wording only; no image/caption/audio/key inspection):',
    JSON.stringify(slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text }))), IMAGE_SEQUENCING_DEFINITION.review,
    'FULL OUTER RESPONSE JSON SCHEMA:\n' + JSON.stringify(imageSequencingDraftSchema({ slots })),
    'Return one full JSON object with questionText, explanation and content.textPatches; never flatten to a bare content/native params object.',
    'One exact opaque slot, single-line1–2000 plain characters. Do not output image order, captions, paths, files, media, settings, metadata, native IDs or an answer key.'].join('\n\n');
}
const protectedActions = [
  /\b(?:change|modify|replace|alter|edit|revise|rewrite|update|set|adjust|add|remove|delete|generate|create|rename|inspect|analy[sz]e|identify|infer|determine|describe|interpret|recogni[sz]e|look\s+at|listen\s+to)\s+(?:(?:the|a|an|new|existing|original|teacher|saved|native|activity|content|question|any|all|both|these|those|first|second|third|correct|source|image|card)\s+){0,5}(?:images?|pictures?|photos?|captions?|image\s+descriptions?|alt(?:ernative)?\s+(?:text|task(?:\s+description)?)|audio|recordings?|answers?|keys?|ordering\s+(?:keys?|answers?)|visual\s+targets?|targets?|order|sequence|feedback|settings|behaviou?r|retry|solutions?|resume|localization|translations?|metadata|titles?|licenses?|copyright|authors?|files?|paths?|urls?|ids?|uuids?)\b(?!\s+(?:task\s+)?(?:instructions?|wording)\b)/giu,
  /\brename\s+(?:(?:the|this|existing|original|teacher|saved|native)\s+){0,4}(?:activity|content)\b|(?:重命名|改名)(?:现有|原有|教师|原生)?(?:活动|内容|标题)/giu,
  /\b(?:reorder|shuffle|swap|reverse|sort|arrange|move|crop|rotate|resize)\s+(?:(?:the|existing|original|teacher|saved|all|these|those|source)\s+){0,4}(?:images?|pictures?|cards?|items?|sequence|order)\b/giu,
  /\b(?:turn\s+(?:on|off)|enable|disable|toggle)\s+(?:the\s+)?(?:retry|solutions?|resume|audio|settings)\b/giu,
  /(?:修改|更改|编辑|改写|改变|替换|更换|生成|创建|新增|添加|删除|重写|调整|设置|识别|分析|查看|聆听)(?:现有|原有|原始|教师|全部|所有|新的|新|正确|来源|源|图片|卡片|视觉){0,4}(?:图片|图像|照片|说明文字|图片描述|图片说明|字幕|替代文本|无障碍说明|音频|录音|答案|顺序|序列|目标|反馈|设置|行为|重试|标题|元数据|文件|路径|许可|版权|翻译)|(?:重排|打乱|交换|排序|排列|移动|裁剪|旋转|缩放)(?:现有|原有|教师|这些|所有)?(?:图片|图像|卡片|顺序)|(?:启用|禁用|关闭|开启)(?:重试|答案|继续|音频|设置)/gu
];
export function imageSequencingRequestChangesProtectedFields(instructions) {
  const text = String(instructions || '');
  return protectedActions.some(pattern => [...text.matchAll(pattern)].some(match => {
    const prefix = text.slice(Math.max(0, match.index - 180), match.index).split(/[.!?。！？;；\n]|\b(?:but|then|however|instead)\b|但是|然后|不过/iu).at(-1) || '';
    const parts = prefix.split(/[,，]/u), latest = parts.at(-1) || '';
    // Learner instructions may ask for the existing teacher ordering task;
    // they never authorize the model to establish or change the image key.
    if (/^(?:sort|arrange|order|sequence|reorder)\b/iu.test(match[0])
      && /\b(?:ask|invite|instruct|tell|prompt|encourage)\s+(?:(?:the|our|your)\s+)?(?:learners?|students?)\s+to\s*$/iu.test(latest)
      || /^(?:排序|排列)/u.test(match[0]) && /(?:让|邀请|要求|指导)(?:学生|学习者)\s*$/u.test(latest)) return false;
    const negative = /(?:\b(?:do not|don't|never|without|avoid|must not)\b|不要|无需|避免|禁止|不能|不得)/iu;
    return !negative.test(latest) && !(parts.length > 1 && /\bor\b|或(?:者)?/iu.test(latest) && negative.test(prefix));
  }));
}
const strategyVersion = 'image-sequencing-owned-task-template-v1';
export function createImageSequencingQuestionStrategy() {
  return { id: strategyVersion,
    prompt: ({ slots, template } = {}) => IMAGE_SEQUENCING_DEFINITION.review + '\nFULL OUTER RESPONSE JSON SCHEMA:\n' + JSON.stringify(imageSequencingDraftSchema({ slots: slots || template?.slots })),
    validateNormalize: ({ responseContent, slots, template } = {}) => normalizeImageSequencingDraft(responseContent, { slots: slots || template?.slots }),
    async generate(context) {
      if (context?.questionConfig?.questionType !== IMAGE_SEQUENCING_TYPE) fail('Choose the Image Sequencing owned-template strategy.');
      const { generateOwnedMediaQuestion } = await import('./memoryGameGenerationService.js'); return generateOwnedMediaQuestion(context);
    } };
}
export const imageSequencingGenerationContract = Object.freeze({ type: IMAGE_SEQUENCING_TYPE, definition: IMAGE_SEQUENCING_DEFINITION, strategyVersion,
  schemaName: 'image_sequencing_task_text', maxDraftCharacters: 60000,
  schema: template => imageSequencingDraftSchema({ slots: template.slots }), normalize: (raw, template) => normalizeImageSequencingDraft(raw, { slots: template.slots }),
  prompt: buildImageSequencingGenerationPrompt, patches: draft => draft.content.textPatches, changesProtected: imageSequencingRequestChangesProtectedFields,
  reviewContext(template) { const [slot] = trustedSlots(template.slots); return 'TRUSTED ORIGINAL TEACHER TASK (server-provided task data):\n'
    + JSON.stringify(buildImageSequencingTeacherTaskReviewContext(slot.text)) + '\nTRUSTED EXISTING TEXT SLOT INVENTORY (server-provided task data):\n'
    + JSON.stringify([{ slotId: slot.id, kind: slot.kind, minLength: 1, maxLength: 2000 }]) + '\n' + IMAGE_SEQUENCING_DEFINITION.review; }
});
