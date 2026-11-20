import { decodeHTML } from 'entities';
import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE = 'find-multiple-hotspots';
export const IMAGE_MULTIPLE_HOTSPOT_QUESTION_TEXT_LIMITS = Object.freeze({ description: 2000 });
export const IMAGE_MULTIPLE_HOTSPOT_QUESTION_TEMPLATE_LIMITS = Object.freeze({ minHotspots: 1, maxHotspots: 100, maxWrittenContext: 12000 });
export const IMAGE_MULTIPLE_HOTSPOT_QUESTION_REVIEW_CONTEXT_VERSION = 'find-multiple-hotspots-teacher-task-review-v1';
export const IMAGE_MULTIPLE_HOTSPOT_QUESTION_NATIVE_TASK_REVIEW_SCOPE = 'REPRESENTATION-SPECIFIC OWNED FIND MULTIPLE HOTSPOTS TASK REVIEW: '
  + 'Compare revised taskDescription with trustedBaselineTaskInstructions.originalTeacherTask and the selected course evidence. '
  + 'This is a wording-only revision of an existing teacher multiple-region identification task. The application preserves its background image, regions/order/correct flags, completion threshold, feedback, settings and full metadata. '
  + 'The inherited visual region key remains human-uncertified; lack of image inspection alone does not invalidate compatible written instructions. '
  + 'Reject changed visual targets, new unsupported visual claims, inherited visible text contradictions, incorrect calculations, misleading scoring promises and instructor violations. '
  + 'All six independent semantic verdicts remain fatal; never coerce or override a negative verdict.';
export const IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION = Object.freeze({
  library: 'H5P.ImageMultipleHotspotQuestion 1.0', label: 'Find Multiple Hotspots', purpose: 'gamify', graded: true,
  containers: ['standalone', 'mixed-activity'], dependencies: ['H5P.ImageMultipleHotspotQuestion'], requiresNativeTemplate: true,
  review: 'Revise only the one existing taskDescription slot of an immutable teacher-owned Find Multiple Hotspots template. '
    + 'Return single-line plain task wording, 1–2000 UTF-16 characters before and after NFC. Retain the original teacher visual target. '
    + 'This bounded AI lane admits1–100 regions and a complete written-context JSON block of at most12000 UTF-16 characters; native manual capacity is unchanged. Protect the teacher background image and all existing regions, source order, coordinates, shapes, correct flags, completion threshold, hotspot name and feedback, '
    + 'paths, bytes, dimensions, copyrights, native settings and complete teacher title/metadata/licenses. '
    + 'No image inspection, new media, inferred image meanings, new region key, threshold/name/feedback/geometry/settings edits or native executable IDs are authorized. '
    + 'correctAnswer is null because the teacher template owns the visual region key; the learner activity remains graded. '
    + 'Native hotspot clicks emit root answered with raw/max accumulated correct-region points; recalled source facts in instructions are not additional automatically scored answers. '
    + 'Review preserved written target and new course facts, explanation and instructor compliance; inherited visual correctness remains human-uncertified. '
    + 'Review ALL protected authored question title, hotspot name and region/empty/already-found feedback supplied as trusted written context. Contradictions between written requested counts and the derived native completion threshold reject, even when inherited. Visible inherited errors, new unsupported claims, incorrect calculations and every false semantic verdict still reject the candidate.'
});
export const IMAGE_MULTIPLE_HOTSPOT_QUESTION_NATIVE_REVIEW_GUIDANCE = IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.review
  + ' The reviewed native params are the application-merged teacher template, not compact textPatches. '
  + 'Do not require opaque slot IDs or a model-authored answer key in this merged representation. Native metadata/title remain the teacher values.';

const fail = message => { throw Object.assign(new Error(message), { code: 'H5P_MEDIA_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const emptyDefaults = new Set(['options','cards','wordList','leftItems','rightItems','matchingPairs','items','correctOrder','blankOptions','correctAnswers','keyPoints','questions','keywords','alternatives','paragraphs','words','sentences','nodes','pages','sections','properties','panels','personalities','personalityQuestions','doors','stages','slides','acceptedAnswers','speechQuestions','statementGroups','questionnaireItems','events','data','dropPairs']);
function fields(value, allowed, readDefaults = false) {
  if (!object(value) || Object.entries(value).some(([key, child]) => !allowed.includes(key)
    && !(readDefaults && (emptyDefaults.has(key) && Array.isArray(child) && !child.length || key === 'selectionMode' && child === 'single'))))
    fail('Find Multiple Hotspots accepts only its private owned version reference or exact task-text patch.');
}
export function normalizeImageMultipleHotspotQuestionText(value, { label = 'Find Multiple Hotspots text', max = 2000, empty = false,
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
export const normalizeImageMultipleHotspotQuestionTask = value => normalizeImageMultipleHotspotQuestionText(value, { label: 'Task' });
export const normalizeImageMultipleHotspotQuestionExplanation = value => value === undefined ? undefined
  : normalizeImageMultipleHotspotQuestionText(value, { label: 'Explanation', max: 5000, empty: true });
export function normalizeImageMultipleHotspotQuestionSlotText(value, kind) {
  if (kind !== 'description') fail('Choose the existing multiple-hotspot task-description slot.');
  return normalizeImageMultipleHotspotQuestionText(value, { label: 'Multiple-hotspot instructions', singleLine: true });
}
export function normalizeImageMultipleHotspotQuestionVersionId(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) fail('Choose an owned immutable Find Multiple Hotspots version.');
  return value.toLowerCase();
}
export const isImageMultipleHotspotQuestionType = type => type === IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE;
export function normalizeImageMultipleHotspotQuestionContent(content, { strict = true } = {}) {
  fields(content, ['nativeActivityVersionId'], !strict);
  return { nativeActivityVersionId: normalizeImageMultipleHotspotQuestionVersionId(content.nativeActivityVersionId) };
}
export const deriveImageMultipleHotspotQuestionAnswer = () => null;
function trustedSlots(slots) {
  if (!Array.isArray(slots) || slots.length !== 1 || !object(slots[0]) || slots[0].kind !== 'description'
    || typeof slots[0].id !== 'string' || !/^[\w-]{1,150}$/.test(slots[0].id)) fail('The teacher multiple-hotspot template requires exactly one trusted opaque task slot.');
  return slots;
}
export function normalizeImageMultipleHotspotQuestionDraft(input, { slots } = {}) {
  let value;
  try { value = typeof input === 'string' ? JSON.parse(extractBalancedJson(input)) : input; }
  catch { fail('Return one readable full Find Multiple Hotspots question JSON object.'); }
  fields(value, ['questionText','content','explanation','correctAnswer']); fields(value.content, ['textPatches']);
  if (value.correctAnswer !== undefined && value.correctAnswer !== null) fail('Keep the teacher region key; do not author a new answer.');
  const [slot] = trustedSlots(slots), patches = value.content.textPatches;
  if (!Array.isArray(patches) || patches.length !== 1) fail('Revise the exact existing task slot once.');
  fields(patches[0], ['slotId','text']);
  if (patches[0].slotId !== slot.id) fail('Retain the trusted Find Multiple Hotspots task-slot ID.');
  return { questionText: normalizeImageMultipleHotspotQuestionTask(value.questionText),
    explanation: normalizeImageMultipleHotspotQuestionText(value.explanation, { label: 'Explanation', max: 5000 }),
    content: { textPatches: [{ slotId: slot.id, text: normalizeImageMultipleHotspotQuestionSlotText(patches[0].text, 'description') }] }, correctAnswer: null };
}
const objectSchema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const stringSchema = maxLength => ({ type: 'string', minLength: 1, maxLength });
export function imageMultipleHotspotQuestionDraftSchema({ slots } = {}) {
  const [slot] = trustedSlots(slots);
  return objectSchema({ questionText: stringSchema(2000), explanation: stringSchema(5000), content: objectSchema({ textPatches: {
    type: 'array', minItems: 1, maxItems: 1, items: objectSchema({ slotId: { type: 'string', enum: [slot.id] },
      text: { ...stringSchema(2000), pattern: '^[^\\r\\n\\u2028\\u2029]*$' } })
  } }) });
}
// This is trusted task DATA, not new model output: retain every existing
// authored feedback/name/title string and do not silently normalize or truncate.
const contextText = (value, { max = 50000, empty = true } = {}) => {
  if (typeof value !== 'string' || value.length > max || value.normalize('NFC').length > max
    || !empty && !value.trim() || value !== value.trim() || /[\r\n\u2028\u2029\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)
    || Buffer.from(value,'utf8').toString('utf8') !== value) fail('Retain complete stable native teacher text before requesting task revisions.');
  return value;
};
export function assertImageMultipleHotspotQuestionWrittenContextBound(context) {
  if (JSON.stringify(context).length > IMAGE_MULTIPLE_HOTSPOT_QUESTION_TEMPLATE_LIMITS.maxWrittenContext)
    fail('The complete teacher written context exceeds this bounded AI review lane. Shorten it in the official editor, save/reload, then pin a new copy; no text will be truncated.');
  return context;
}
export function buildImageMultipleHotspotQuestionTeacherTaskReviewContext(originalTeacherTask, protectedTeacherText = {}, completion) {
  const protectedText = {};
  if (!object(protectedTeacherText) || Object.keys(protectedTeacherText).some(key => !['questionTitle','hotspotName','hotspotFeedback','noneSelectedFeedback','alreadySelectedFeedback'].includes(key)))
    fail('Use only the trusted teacher written-context fields.');
  for (const [key,value] of Object.entries(protectedTeacherText)) {
    if (key === 'hotspotFeedback') {
      if (!Array.isArray(value) || value.length > 100) fail('Keep the exact existing teacher region feedback inventory.');
      protectedText[key] = value.map(text => text === null ? null : contextText(text));
    } else protectedText[key] = contextText(value);
  }
  if (!object(completion) || !Number.isSafeInteger(completion.correctRegionCount) || completion.correctRegionCount < 1
    || !Number.isSafeInteger(completion.effectiveRequiredCount) || completion.effectiveRequiredCount < 1 || completion.effectiveRequiredCount > completion.correctRegionCount
    || Object.keys(completion).some(key => !['correctRegionCount','authoredNumberHotspots','effectiveRequiredCount'].includes(key))
    || Object.hasOwn(completion,'authoredNumberHotspots') && (!Number.isSafeInteger(completion.authoredNumberHotspots) || completion.authoredNumberHotspots < 0))
    fail('Use the server-derived teacher completion rule.');
  const effective = completion.authoredNumberHotspots > 0 && completion.authoredNumberHotspots <= completion.correctRegionCount ? completion.authoredNumberHotspots : completion.correctRegionCount;
  if (completion.effectiveRequiredCount !== effective) fail('The teacher completion rule changed.');
  return assertImageMultipleHotspotQuestionWrittenContextBound({ completion: {...completion}, originalTeacherTask: contextText(originalTeacherTask,{max:2000,empty:false}),
    protectedTeacherText: protectedText,
    reviewTask: 'Assess revised instructions against the original written visual target, ALL inherited teacher feedback/name/title and selected course facts. Preserve teacher regions/key/threshold; no visual correctness certification. Reject visible contradictions, including instructions that contradict the effective required region count, and every negative verdict.' });
}
export function imageMultipleHotspotQuestionWrittenContext(parameters) {
  const root = parameters?.imageMultipleHotspotQuestion, settings = root?.hotspotSettings;
  if (!object(root) || !object(settings) || !Array.isArray(settings.hotspot)) fail('Use the trusted native multiple-hotspot task structure.');
  const nativeText = value => { if (typeof value !== 'string') fail('Keep native teacher written fields as saved strings.'); return decodeHTML(value); };
  const written = { hotspotFeedback: settings.hotspot.map(hotspot => Object.hasOwn(hotspot?.userSettings || {},'feedbackText') ? nativeText(hotspot.userSettings.feedbackText) : null) };
  if (Object.hasOwn(root.backgroundImageSettings || {},'questionTitle')) written.questionTitle = nativeText(root.backgroundImageSettings.questionTitle);
  for (const key of ['hotspotName','noneSelectedFeedback','alreadySelectedFeedback']) if (Object.hasOwn(settings,key)) written[key] = nativeText(settings[key]);
  if (settings.hotspot.some(hotspot => typeof hotspot?.userSettings?.correct !== 'boolean')) fail('Keep explicit teacher correct-region flags.');
  const correctRegionCount = settings.hotspot.filter(hotspot => hotspot.userSettings.correct).length;
  const authoredNumberHotspots = settings.numberHotspots;
  return buildImageMultipleHotspotQuestionTeacherTaskReviewContext(nativeText(settings.taskDescription),written,{correctRegionCount,
    ...(Object.hasOwn(settings,'numberHotspots') && {authoredNumberHotspots}),
    effectiveRequiredCount: authoredNumberHotspots > 0 && authoredNumberHotspots <= correctRegionCount ? authoredNumberHotspots : correctRegionCount});
}
export function buildImageMultipleHotspotQuestionGenerationPrompt({ template, questionConfig = {}, contentText, previousQuestionsText = '' } = {}) {
  const slots = trustedSlots(template?.slots), chunks = questionConfig.relevantContent?.chunks || questionConfig.relevantContent;
  const evidence = contentText ?? (Array.isArray(chunks) ? chunks.map((chunk, index) => `[Content ${index + 1}]\n${chunk.content || chunk.text || ''}`).join('\n\n') : '');
  const history = previousQuestionsText || (questionConfig.previousQuestions || []).map(question => `[${question.type || 'question'}] ${question.questionText || ''}${question.explanation ? '\nExplanation: ' + question.explanation : ''}`).join('\n');
  return ['You author source-grounded plain task instructions for an existing teacher-owned Find Multiple Hotspots template.',
    'QUESTION TYPE: find-multiple-hotspots',
    'TRUSTED ORIGINAL TEACHER TASK (server-provided task data):\n' + JSON.stringify(imageMultipleHotspotQuestionWrittenContext(template.parameters)),
    'LEARNING OBJECTIVE: ' + (questionConfig.learningObjective?.text || questionConfig.learningObjective || ''),
    'COURSE CONTEXT: ' + (questionConfig.courseContext || ''), 'RELEVANT COURSE MATERIALS:\n' + evidence,
    'PREVIOUS QUESTIONS (avoid repetition):\n' + (history || 'None'),
    'INSTRUCTOR REQUIREMENTS:\n' + (questionConfig.customPrompt || '') + '\n' + (questionConfig.instructorPrompt || ''),
    'FIXED TEMPLATE TEXT INVENTORY (task wording only; no image/region/key inspection):',
    JSON.stringify(slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text }))), IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.review,
    'FULL OUTER RESPONSE JSON SCHEMA:\n' + JSON.stringify(imageMultipleHotspotQuestionDraftSchema({ slots })),
    'Return one full JSON object with questionText, explanation and content.textPatches; never flatten to a bare content/native params object.',
    'One exact opaque slot, single-line1–2000 plain characters. Do not output regions, coordinates, shapes, counts, hotspot names, feedback, paths, files, media, settings, metadata, native IDs or an answer key.'].join('\n\n');
}
const protectedActions = [
  /\b(?:change|modify|replace|alter|edit|revise|rewrite|update|set|adjust|increase|decrease|add|remove|delete|generate|create|rename|inspect|analy[sz]e|identify|infer|determine|describe|interpret|recogni[sz]e|look\s+at)\s+(?:(?:the|a|an|new|existing|original|teacher|saved|native|activity|content|question|any|all|these|those|first|second|correct|source|visual|background)\s+){0,5}(?:images?|pictures?|photos?|regions?|hotspots?|coordinates?|positions?|shapes?|figures?|dimensions?|width|height|thresholds?|numberHotspots|hotspotName|backgroundImageSettings|backgroundImage|hotspotSettings(?!\.taskDescription\b)|userSettings|computedSettings|questionTitle|feedbackText|noneSelectedFeedback|alreadySelectedFeedback|correct(?:ness|\s+flags?)?|flags?|(?:required\s+)?(?:number|count)\s+of\s+(?:correct\s+)?(?:hotspots?|regions?)|hotspot\s+names?|completion\s+(?:counts?|thresholds?)|counts?|answers?|keys?|targets?|order|feedback|settings|behaviou?r|retry|solutions?|localization|translations?|metadata|titles?|licenses?|copyright|authors?|files?|paths?|urls?|ids?|uuids?)\b(?!\s+(?:task\s+)?(?:instructions?|wording)\b)/giu,
  /\brename\s+(?:(?:the|this|existing|original|teacher|saved|native)\s+){0,4}(?:activity|content)\b|(?:重命名|改名)(?:现有|原有|教师|原生)?(?:活动|内容|标题)/giu,
  /\b(?:reorder|shuffle|swap|reverse|sort|arrange|move|crop|rotate|resize)\s+(?:(?:the|existing|original|teacher|saved|all|these|those|source)\s+){0,4}(?:images?|pictures?|regions?|hotspots?|order)\b/giu,
  /\b(?:turn\s+(?:on|off)|enable|disable|toggle)\s+(?:the\s+)?(?:retry|solutions?|settings)\b/giu,
  /(?:修改|更改|编辑|改写|改变|替换|更换|生成|创建|新增|添加|增加|减少|删除|重写|调整|设置|识别|分析|查看)(?:现有|原有|原始|教师|全部|所有|新的|新|正确|来源|源|图片|视觉){0,4}(?:图片|图像|照片|热点|区域|坐标|位置|形状|尺寸|数量|阈值|名称|答案|顺序|目标|反馈|设置|行为|重试|标题|元数据|文件|路径|许可|版权|翻译)|(?:重排|打乱|交换|排序|排列|移动|裁剪|旋转|缩放)(?:现有|原有|教师|这些|所有)?(?:图片|图像|热点|区域|顺序)|(?:启用|禁用|关闭|开启)(?:重试|答案|设置)/gu
];
export function imageMultipleHotspotQuestionRequestChangesProtectedFields(instructions) {
  const text = String(instructions || '');
  return protectedActions.some(pattern => [...text.matchAll(pattern)].some(match => {
    const prefix = text.slice(Math.max(0, match.index - 180), match.index).split(/[.!?。！？;；\n]|\b(?:but|then|however|instead)\b|但是|然后|不过/iu).at(-1) || '';
    const parts = prefix.split(/[,，]/u), latest = parts.at(-1) || '';
    const negative = /(?:\b(?:do not|don't|never|without|avoid|must not)\b|不要|无需|避免|禁止|不能|不得)/iu;
    return !negative.test(latest) && !(parts.length > 1 && /\bor\b|或(?:者)?/iu.test(latest) && negative.test(prefix));
  }));
}
const strategyVersion = 'find-multiple-hotspots-owned-task-template-v1';
export function createImageMultipleHotspotQuestionStrategy() {
  return { id: strategyVersion,
    prompt: ({ slots, template } = {}) => IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.review + '\nFULL OUTER RESPONSE JSON SCHEMA:\n' + JSON.stringify(imageMultipleHotspotQuestionDraftSchema({ slots: slots || template?.slots })),
    validateNormalize: ({ responseContent, slots, template } = {}) => normalizeImageMultipleHotspotQuestionDraft(responseContent, { slots: slots || template?.slots }),
    async generate(context) {
      if (context?.questionConfig?.questionType !== IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE) fail('Choose the Find Multiple Hotspots owned-template strategy.');
      const { generateOwnedMediaQuestion } = await import('./memoryGameGenerationService.js'); return generateOwnedMediaQuestion(context);
    } };
}
export const imageMultipleHotspotQuestionGenerationContract = Object.freeze({ type: IMAGE_MULTIPLE_HOTSPOT_QUESTION_TYPE, definition: IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION, strategyVersion,
  schemaName: 'image_multiple_hotspot_question_task_text', maxDraftCharacters: 60000,
  schema: template => imageMultipleHotspotQuestionDraftSchema({ slots: template.slots }), normalize: (raw, template) => normalizeImageMultipleHotspotQuestionDraft(raw, { slots: template.slots }),
  prompt: buildImageMultipleHotspotQuestionGenerationPrompt, patches: draft => draft.content.textPatches, changesProtected: imageMultipleHotspotQuestionRequestChangesProtectedFields,
  reviewContext(template) { const [slot] = trustedSlots(template.slots); return 'TRUSTED ORIGINAL TEACHER TASK (server-provided task data):\n'
    + JSON.stringify(imageMultipleHotspotQuestionWrittenContext(template.parameters)) + '\nTRUSTED EXISTING TEXT SLOT INVENTORY (server-provided task data):\n'
    + JSON.stringify([{ slotId: slot.id, kind: slot.kind, minLength: 1, maxLength: 2000 }]) + '\n' + IMAGE_MULTIPLE_HOTSPOT_QUESTION_DEFINITION.review; }
});
