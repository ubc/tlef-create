import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const IMAGE_JUXTAPOSITION_TYPE = 'image-juxtaposition';
export const IMAGE_JUXTAPOSITION_TEXT_LIMITS = Object.freeze({ description: 2000 });
export const IMAGE_JUXTAPOSITION_DEFINITION = Object.freeze({
  library: 'H5P.ImageJuxtaposition 1.5', label: 'Image Juxtaposition', purpose: 'support', graded: false,
  containers: ['standalone', 'mixed-activity'], dependencies: ['H5P.ImageJuxtaposition', 'H5P.Image'], requiresNativeTemplate: true,
  review: 'This is an ungraded comparison-reading resource using an instructor-owned immutable Image Juxtaposition template. '
    + 'Revise only its single existing task-description text slot through the exact trusted opaque slot ID. This optional native description may be cleared. '
    + 'Both teacher images and their before/after assignment, labels, alternative text, image titles, file bytes, dimensions, '
    + 'child libraries and identities, slider start/orientation/color, behavior, accessibility strings, metadata and licenses are protected. '
    + 'The supplied slot inventory is existing reading text, not image inspection. Ground the task, explanation and comparison reading in selected course evidence. '
    + 'Do not infer visual differences or factual before/after changes from image position, filename or teacher labels. '
    + 'Do not claim to have inspected the pictures, verified their contents or assessed a learner response. '
    + 'correctAnswer is null; do not invent an answer key, correctness flags, points, rubrics or completion after moving the slider. '
    + 'The native resource implements neither automatic scoring nor scored/completed xAPI for its comparison slider. '
    + 'The application verifies exact patch membership and materializes only this description into the immutable teacher template. '
    + 'Review source-grounded reading, the outer task and explanation and instructor compliance; do not demand image inspection or '
    + 'model-authored proof of protected images, labels, behavior or licensing. Optional empty description is valid, but a requested source revision must still be supplied.'
});

export const isImageJuxtapositionType = type => type === IMAGE_JUXTAPOSITION_TYPE;
const fail = message => { throw Object.assign(new Error(message), { code: 'H5P_MEDIA_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const emptyDefaults = new Set(['options', 'cards', 'wordList', 'leftItems', 'rightItems', 'matchingPairs', 'items', 'correctOrder',
  'blankOptions', 'correctAnswers', 'keyPoints', 'questions', 'keywords', 'alternatives', 'paragraphs', 'words', 'sentences', 'nodes',
  'pages', 'sections', 'properties', 'panels', 'personalities', 'personalityQuestions', 'doors', 'stages', 'slides', 'acceptedAnswers',
  'speechQuestions', 'statementGroups', 'questionnaireItems', 'events', 'data', 'dropPairs']);
function fields(value, allowed, readDefaults = false) {
  if (!object(value) || Object.entries(value).some(([key, child]) => !allowed.includes(key)
    && !(readDefaults && (emptyDefaults.has(key) && Array.isArray(child) && !child.length
      || key === 'selectionMode' && child === 'single')))) {
    fail('Image Juxtaposition accepts only an owned immutable version reference or its single text-slot draft.');
  }
}
export function normalizeImageJuxtapositionText(value, { label = 'Image Juxtaposition text', max = 2000, empty = false } = {}) {
  if (typeof value !== 'string' || value.length > max || !empty && !value.trim()
    || /<\/?[a-z!][^>]*>/i.test(value) || /(?:https?:|ftp:|mailto:|www\.|javascript:|data:|vbscript:|file:|blob:)/i.test(value)
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
    || Buffer.from(value, 'utf8').toString('utf8') !== value) {
    fail(label + ' requires well-formed plain text (maximum ' + max + ' characters), without HTML or URLs.');
  }
  const normalized = value.trim().normalize('NFC');
  if (normalized.length > max) fail(label + ' exceeds its ' + max + '-character plain text limit.');
  return normalized;
}
export function normalizeImageJuxtapositionSlotText(value, kind) {
  if (kind !== 'description') fail('Choose the existing comparison description slot.');
  return normalizeImageJuxtapositionText(value, { label: 'Comparison reading description',
    max: IMAGE_JUXTAPOSITION_TEXT_LIMITS.description, empty: true });
}
export const normalizeImageJuxtapositionTask = value => normalizeImageJuxtapositionText(value, { label: 'Task' });
export const normalizeImageJuxtapositionExplanation = value => value === undefined ? undefined
  : normalizeImageJuxtapositionText(value, { label: 'Explanation', max: 5000, empty: true });
export function normalizeImageJuxtapositionVersionId(value, label = 'Image Juxtaposition version') {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) fail(label + ' must identify an owned immutable version.');
  return value.toLowerCase();
}
export function normalizeImageJuxtapositionContent(content, { strict = true } = {}) {
  fields(content, ['nativeActivityVersionId'], !strict);
  return { nativeActivityVersionId: normalizeImageJuxtapositionVersionId(content.nativeActivityVersionId) };
}
export const deriveImageJuxtapositionAnswer = () => null;

function templateSlots(slots) {
  if (!Array.isArray(slots) || slots.length !== 1 || !object(slots[0])
    || typeof slots[0].id !== 'string' || !/^[\w-]{1,150}$/.test(slots[0].id) || slots[0].kind !== 'description') {
    fail('The fixed Image Juxtaposition template requires exactly one opaque comparison-description slot.');
  }
  // Native paths and before/after image associations remain policy-owned. The
  // model cannot establish them through its slot ID or patch properties.
  return slots;
}
export function normalizeImageJuxtapositionDraft(input, { slots } = {}) {
  let value;
  try { value = typeof input === 'string' ? JSON.parse(extractBalancedJson(input)) : input; }
  catch { fail('Image Juxtaposition requires one readable full question JSON object.'); }
  fields(value, ['questionText', 'content', 'explanation', 'correctAnswer']);
  if (value.correctAnswer !== undefined && value.correctAnswer !== null) fail('Image Juxtaposition is an ungraded resource without a model-authored answer key.');
  fields(value.content, ['textPatches']);
  const trusted = templateSlots(slots), patches = value.content.textPatches;
  if (!Array.isArray(patches) || patches.length !== 1) fail('Return the one existing description slot exactly once.');
  fields(patches[0], ['slotId', 'text']);
  if (patches[0].slotId !== trusted[0].id) fail('Retain the exact fixed template description slot ID.');
  return { questionText: normalizeImageJuxtapositionTask(value.questionText),
    content: { textPatches: [{ slotId: trusted[0].id, text: normalizeImageJuxtapositionSlotText(patches[0].text, 'description') }] },
    correctAnswer: null, explanation: normalizeImageJuxtapositionText(value.explanation, { label: 'Explanation', max: 5000 }) };
}
const string = (maxLength, minLength = 1) => ({ type: 'string', minLength, maxLength });
const schema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export function imageJuxtapositionDraftSchema({ slots } = {}) {
  const trusted = templateSlots(slots);
  return schema({ questionText: string(2000), explanation: string(5000), content: schema({ textPatches: {
    type: 'array', minItems: 1, maxItems: 1, items: schema({
      slotId: { type: 'string', enum: [trusted[0].id] }, text: string(IMAGE_JUXTAPOSITION_TEXT_LIMITS.description, 0)
    })
  } }) });
}
export function buildImageJuxtapositionGenerationPrompt({ template, questionConfig = {}, contentText, previousQuestionsText = '' } = {}) {
  const slots = templateSlots(template?.slots), chunks = questionConfig.relevantContent?.chunks || questionConfig.relevantContent;
  const evidence = contentText ?? (Array.isArray(chunks) ? chunks.map((chunk, index) =>
    '[Content ' + (index + 1) + ']\n' + (chunk.content || chunk.text || '')).join('\n\n') : '');
  const history = previousQuestionsText || (questionConfig.previousQuestions || []).map((question, index) =>
    (index + 1) + '. [' + (question.type || 'question') + '] ' + (question.questionText || '')
      + (question.explanation ? '\nExplanation: ' + question.explanation : '')).join('\n');
  return [
    'You author source-grounded plain comparison reading for a fixed instructor-owned Image Juxtaposition media template.',
    'QUESTION TYPE: image-juxtaposition', 'LEARNING OBJECTIVE: ' + (questionConfig.learningObjective?.text || questionConfig.learningObjective || ''),
    'COURSE CONTEXT: ' + (questionConfig.courseContext || ''), 'DIFFICULTY LEVEL: ' + (questionConfig.difficulty || 'medium'),
    'RELEVANT COURSE MATERIALS:\n' + evidence, 'PREVIOUS QUESTIONS (avoid repeating their task or narrow focus):\n' + (history || 'None'),
    'INSTRUCTOR REQUIREMENTS:\n' + (questionConfig.customPrompt || '') + '\n' + (questionConfig.instructorPrompt || ''),
    'FIXED TEMPLATE TEXT INVENTORY (existing reading text only; not image inspection):',
    JSON.stringify(slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text || '' }))),
    IMAGE_JUXTAPOSITION_DEFINITION.review, 'FULL OUTER RESPONSE JSON SCHEMA:\n' + JSON.stringify(imageJuxtapositionDraftSchema({ slots })),
    'Return exactly one JSON object containing questionText, content, explanation. content contains only textPatches with the exact existing slotId once.',
    'Return plain text only. The optional existing comparison description is at most 2000 characters and may be empty. The outer task and AI explanation remain required.',
    'Do not change before/after labels or image assignment, describe unseen visual differences, invent positions, grade the comparison or claim slider completion.',
    'Do not return nativeActivityVersionId, nativeTemplateVersionId, native params, paths, files, media, alternative text, labels, child IDs, settings, answer keys or a bare content object.'
  ].join('\n\n');
}
const protectedRequests = [
  /\b(?:replace|change|alter|edit|update|revise|set|adjust|remove|delete|add|generate|create|make)\s+(?:(?:the|a|an|existing|before|after|first|second|image|comparison|\d+)\s+){0,4}(?:labels?|alt(?:ernative)?\s+text|image\s+titles?|hover\s+titles?|accessibility|a11y|metadata|licenses?|authors?|translations?)\b/giu,
  /\b(?:replace|change|alter|edit|update|revise|set|adjust|remove|delete|add|generate|create|make)\s+(?:(?:the|a|an|new|another|additional|more|existing|any|all|both|these|those|first|second|\d+)\s+){0,4}(?:(?:before|after|first|second|image|comparison)\s+)?(?:images?|pictures?|labels?|alt(?:ernative)?\s+text|image\s+titles?|hover\s+titles?|accessibility|a11y|audio|videos?|media|assets?|files?|paths?|urls?|uris?|libraries|child\s+(?:libraries|identities)|identit(?:y|ies)|ids?|uuids?|metadata|licenses?|authors?|translations?|settings|behaviou?r|layout|geometry|coordinates|dimensions|positions?|colou?rs?|orientation|order|sequence|count)\b(?!\s+(?:reading\s+)?(?:descriptions?|instructions?|explanations?)\b)/giu,
  /\b(?:swap|switch|reverse|reorder|sort|shuffle|move|resize|reposition|crop|rotate|flip)\s+(?:(?:the|a|an|existing|any|all|both|these|those|before|after|\d+)\s+){0,4}(?:images?|pictures?|labels?|media|assets?|layout|before\s+and\s+after)\b/giu,
  /\b(?:rewrite|reword|rename)\s+(?:(?:the|a|an|existing|teacher|image|before|after)\s+){0,4}(?:labels?|image\s+titles?|alt(?:ernative)?\s+text|accessibility\s+strings?)\b/giu,
  /\b(?:set|adjust|change|alter|update|revise|increase|decrease)\s+(?:(?:the|a|an|existing)\s+){0,3}(?:slider\s+(?:start(?:ing)?(?:\s+position)?|position|orientation|colou?r|direction)|starting\s+position|before\s*\/?\s*after\s+assignment|image\s+assignment|image\s+size)\b/giu,
  /\b(?:turn\s+(?:on|off)|switch\s+(?:on|off)|enable|disable|toggle)\s+(?:the\s+)?(?:fullscreen|audio|sound|labels?|settings)\b/giu,
  /\b(?:inspect|analy[sz]e|recognize|interpret|look\s+at|compare)\s+(?:(?:the|these|those|existing|all|both|before|after)\s+){0,3}(?:images?|pictures?|media)\b/giu,
  /(?:替换|更换|新增|增加|添加|删除|生成|创建|修改|改变|调整|设置)(?:现有|原有|全部|所有|新的|新|这些|之前|之后|前后|第?[一二三四五六七八九十百\d]+[张个项幅]?){0,3}(?:图片替代文本|图像替代文本|图片标题|无障碍|图片|图像|标签|音频|视频|媒体|文件|路径|链接|数量|顺序|排列|布局|坐标|位置|尺寸|颜色|方向|设置|行为|元数据|许可|作者|翻译)(?!说明|解释|描述|比较说明|阅读文字|文字)/gu,
  /(?:替换|更换|删除|修改|改变|调整|设置)(?:现有|原有|全部|所有|这些|之前|之后|前后)?(?:标签|图片替代文本|图像替代文本|图片标题|无障碍|元数据|许可|作者|翻译)/gu,
  /(?:交换|互换|重排|重新排序|排序|移动|裁剪|旋转|缩放|打乱)(?:现有|原有|全部|所有|这些|前后|之前|之后)?(?:图片|图像|标签|布局)|(?:关闭|开启|启用|停用|禁用|切换)(?:全屏|标签|声音|音频|设置)|(?:查看|分析|识别|解读|比较)(?:这些|现有|所有|前后)?(?:图片|图像)|(?:改变|修改|调整|设置)(?:滑块|滑条)(?:起始位置|方向|颜色)/gu
];
export function imageJuxtapositionRequestChangesProtectedFields(instructions) {
  const text = String(instructions || '');
  return protectedRequests.some(pattern => [...text.matchAll(pattern)].some(match => {
    const clause = text.slice(Math.max(0, match.index - 160), match.index)
      .split(/[.!?。！？;,，\n]|\b(?:but|however|yet|instead)\b|但是|不过|然而|然后/iu).at(-1) || '';
    // A learner comparison instruction does not ask the model to inspect
    // pixels. Exempt only that comparison phrase, never other protected edits.
    if (/^compare\b/iu.test(match[0])
      && /\b(?:ask|invite|instruct|tell|prompt|encourage)\s+(?:(?:the|our|your)\s+)?(?:learners?|students?)\s+to\s*$/iu.test(clause)
      || /^比较/u.test(match[0]) && /(?:让|邀请|要求|指导)(?:学生|学习者)\s*$/u.test(clause)) return false;
    return !/(?:\b(?:do not|don't|never|without|avoid|must not|rather than)\b|不要|不需要|避免|无需|禁止|不能|不允许)/iu.test(clause);
  }));
}
const strategyVersion = 'image-juxtaposition-owned-reading-template-v1';
export function createImageJuxtapositionQuestionStrategy() {
  return { id: strategyVersion,
    prompt({ slots, template } = {}) {
      return IMAGE_JUXTAPOSITION_DEFINITION.review + '\nFULL OUTER RESPONSE JSON SCHEMA:\n'
        + JSON.stringify(imageJuxtapositionDraftSchema({ slots: slots || template?.slots }));
    },
    validateNormalize({ responseContent, slots, template } = {}) {
      return normalizeImageJuxtapositionDraft(responseContent, { slots: slots || template?.slots });
    },
    async generate(context) {
      if (context?.questionConfig?.questionType !== IMAGE_JUXTAPOSITION_TYPE) fail('Choose the Image Juxtaposition owned-template generation strategy.');
      const { generateOwnedMediaQuestion } = await import('./memoryGameGenerationService.js');
      return generateOwnedMediaQuestion(context);
    }
  };
}
export const imageJuxtapositionGenerationContract = Object.freeze({
  type: IMAGE_JUXTAPOSITION_TYPE, definition: IMAGE_JUXTAPOSITION_DEFINITION, strategyVersion,
  schemaName: 'image_juxtaposition_reading_text', maxDraftCharacters: 60000,
  schema: template => imageJuxtapositionDraftSchema({ slots: template.slots }),
  normalize: (raw, template) => normalizeImageJuxtapositionDraft(raw, { slots: template.slots }),
  prompt: buildImageJuxtapositionGenerationPrompt, patches: draft => draft.content.textPatches,
  changesProtected: imageJuxtapositionRequestChangesProtectedFields,
  reviewContext(template) {
    const inventory = templateSlots(template.slots).map(slot => ({ slotId: slot.id, kind: slot.kind, minLength: 0,
      maxLength: IMAGE_JUXTAPOSITION_TEXT_LIMITS.description }));
    return 'TRUSTED EXISTING TEXT SLOT INVENTORY (server-provided task data):\n' + JSON.stringify(inventory) + '\n'
      + 'The application validated the one exact description ID and its plain-text limit before review. The optional description may be empty; '
      + 'the requested source-grounded revision must still be satisfied. Immutable materialization independently restricts the merge to this text slot '
      + 'and revalidates before/after image assignment, labels, image bytes, child identities, behavior, accessibility and licenses. '
      + 'No image inspection is performed. Review only reading text, the outer task/explanation and instructor compliance; do not demand '
      + 'model-authored media proof, correct answers, scores or a slider-completed event.';
  }
});
