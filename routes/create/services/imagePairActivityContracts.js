import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const IMAGE_PAIR_TYPE = 'image-pair';
export const IMAGE_PAIR_TEXT_LIMITS = Object.freeze({ description: 2000 });
export const IMAGE_PAIR_DEFINITION = Object.freeze({
  library: 'H5P.ImagePair 1.4', label: 'Image Pair', purpose: 'gamify', graded: true,
  containers: ['standalone', 'mixed-activity'], dependencies: ['H5P.ImagePair'], requiresNativeTemplate: true,
  review: 'This is a scored image-pairing game using an instructor-owned immutable Image Pair template. '
    + 'Revise only its single required task-description text slot through the exact trusted opaque slot ID. Use single-line task instructions. '
    + 'The fixed teacher cards, image and optional matching-image associations, source order, file bytes, dimensions, '
    + 'alternative text, copyright, full metadata/licenses, native settings and localization are protected. '
    + 'The supplied slot inventory is task wording, not image inspection; do not infer image contents, pair answers or visual relations. '
    + 'Ground the outer task, explanation and instructions in selected course evidence without inventing image meaning. '
    + 'correctAnswer is null because the teacher template already owns the matching answer; do not create a new key, pair map or correctness flags. '
    + 'The native root completed xAPI event reports actual raw/max points after Check. Maximum is the valid teacher card count. '
    + 'It has public retry/showSolution/displayResult, but no getScore/getMaxScore/resetTask API. '
    + 'The installed editor flattens behaviour to a boolean: true exposes Retry, false suppresses it. Preserve that exact setting. '
    + 'No model-authored media proof is needed; review source-grounded task wording, explanation and instructor compliance. '
    + 'This bounded owned-template lane generates task-description wording only; runtime grading uses the preserved teacher matching contract.'
});

export const isImagePairType = type => type === IMAGE_PAIR_TYPE;
export const IMAGE_PAIR_NATIVE_REVIEW_GUIDANCE = 'This native Image Pair candidate revises the task wording of an existing owned teacher template. '
  + 'The application has already validated and preserved its flat images, matching associations, order, alternative text, byte/dimension/copyright metadata, retry boolean, localization and root licenses. '
  + 'Review the source-grounded native taskDescription and activity title against the instructor request. Native parameters contain the merged teacher template, not the earlier compact textPatches; do not require opaque slot IDs or an authored correctAnswer field in this representation. '
  + 'The teacher-defined pairs remain the existing matching answer contract. Their visual correctness still requires human inspection; this text-only review cannot inspect pixels or certify teacher image meaning. '
  + 'Do not infer visual relationships from filenames or invent a new matching key. Source facts recalled in the task instructions are not themselves automatically graded. '
  + 'Native Check scores the learner matches through its actual root completed raw/max event; Retry is shown only when the preserved boolean is true. There are no getScore/getMaxScore/resetTask APIs. '
  + 'Reject unsupported source claims, contradictory task instructions, misleading grading promises or instructor-request violations. This preserves the usual independent semantic verdict checks.';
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
    fail('Image Pair accepts only an owned immutable version reference or its single text-slot draft.');
  }
}
export function normalizeImagePairText(value, { label = 'Image Pair text', max = 2000, empty = false } = {}) {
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
export function normalizeImagePairSlotText(value, kind) {
  if (kind !== 'description') fail('Choose the existing pairing task-description slot.');
  return normalizeImagePairText(value, { label: 'Pairing task instructions',
    max: IMAGE_PAIR_TEXT_LIMITS.description }).replace(/\r\n?|\n/g, ' ');
}
export const normalizeImagePairTask = value => normalizeImagePairText(value, { label: 'Task' });
export const normalizeImagePairExplanation = value => value === undefined ? undefined
  : normalizeImagePairText(value, { label: 'Explanation', max: 5000, empty: true });
export function normalizeImagePairVersionId(value, label = 'Image Pair version') {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) fail(label + ' must identify an owned immutable version.');
  return value.toLowerCase();
}
export function normalizeImagePairContent(content, { strict = true } = {}) {
  fields(content, ['nativeActivityVersionId'], !strict);
  return { nativeActivityVersionId: normalizeImagePairVersionId(content.nativeActivityVersionId) };
}
export const deriveImagePairAnswer = () => null;

function templateSlots(slots) {
  if (!Array.isArray(slots) || slots.length !== 1 || !object(slots[0])
    || typeof slots[0].id !== 'string' || !/^[\w-]{1,150}$/.test(slots[0].id) || slots[0].kind !== 'description') {
    fail('The fixed Image Pair template requires exactly one opaque pairing-description slot.');
  }
  // Native paths and image/match associations remain policy-owned. The
  // model cannot establish them through its slot ID or patch properties.
  return slots;
}
export function normalizeImagePairDraft(input, { slots } = {}) {
  let value;
  try { value = typeof input === 'string' ? JSON.parse(extractBalancedJson(input)) : input; }
  catch { fail('Image Pair requires one readable full question JSON object.'); }
  fields(value, ['questionText', 'content', 'explanation', 'correctAnswer']);
  if (value.correctAnswer !== undefined && value.correctAnswer !== null) fail('Image Pair retains the teacher-owned pairs; do not supply a model-authored answer key.');
  fields(value.content, ['textPatches']);
  const trusted = templateSlots(slots), patches = value.content.textPatches;
  if (!Array.isArray(patches) || patches.length !== 1) fail('Return the one existing description slot exactly once.');
  fields(patches[0], ['slotId', 'text']);
  if (patches[0].slotId !== trusted[0].id) fail('Retain the exact fixed template description slot ID.');
  return { questionText: normalizeImagePairTask(value.questionText),
    content: { textPatches: [{ slotId: trusted[0].id, text: normalizeImagePairSlotText(patches[0].text, 'description') }] },
    correctAnswer: null, explanation: normalizeImagePairText(value.explanation, { label: 'Explanation', max: 5000 }) };
}
const string = (maxLength, minLength = 1) => ({ type: 'string', minLength, maxLength });
const schema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export function imagePairDraftSchema({ slots } = {}) {
  const trusted = templateSlots(slots);
  return schema({ questionText: string(2000), explanation: string(5000), content: schema({ textPatches: {
    type: 'array', minItems: 1, maxItems: 1, items: schema({
      slotId: { type: 'string', enum: [trusted[0].id] }, text: { ...string(IMAGE_PAIR_TEXT_LIMITS.description), pattern: '^[^\\r\\n]*$' }
    })
  } }) });
}
export function buildImagePairGenerationPrompt({ template, questionConfig = {}, contentText, previousQuestionsText = '' } = {}) {
  const slots = templateSlots(template?.slots), chunks = questionConfig.relevantContent?.chunks || questionConfig.relevantContent;
  const evidence = contentText ?? (Array.isArray(chunks) ? chunks.map((chunk, index) =>
    '[Content ' + (index + 1) + ']\n' + (chunk.content || chunk.text || '')).join('\n\n') : '');
  const history = previousQuestionsText || (questionConfig.previousQuestions || []).map((question, index) =>
    (index + 1) + '. [' + (question.type || 'question') + '] ' + (question.questionText || '')
      + (question.explanation ? '\nExplanation: ' + question.explanation : '')).join('\n');
  return [
    'You author source-grounded plain image-pairing task instructions for a fixed instructor-owned Image Pair media template.',
    'QUESTION TYPE: image-pair', 'LEARNING OBJECTIVE: ' + (questionConfig.learningObjective?.text || questionConfig.learningObjective || ''),
    'COURSE CONTEXT: ' + (questionConfig.courseContext || ''), 'DIFFICULTY LEVEL: ' + (questionConfig.difficulty || 'medium'),
    'RELEVANT COURSE MATERIALS:\n' + evidence, 'PREVIOUS QUESTIONS (avoid repeating their task or narrow focus):\n' + (history || 'None'),
    'INSTRUCTOR REQUIREMENTS:\n' + (questionConfig.customPrompt || '') + '\n' + (questionConfig.instructorPrompt || ''),
    'FIXED TEMPLATE TEXT INVENTORY (existing task text only; not image inspection):',
    JSON.stringify(slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text || '' }))),
    IMAGE_PAIR_DEFINITION.review, 'FULL OUTER RESPONSE JSON SCHEMA:\n' + JSON.stringify(imagePairDraftSchema({ slots })),
    'Return exactly one JSON object containing questionText, content, explanation. content contains only textPatches with the exact existing slotId once.',
    'Return plain text only. The existing pairing task instructions are required single-line plain text, at most 2000 characters; do not insert line breaks in that native text-input slot. The outer task and AI explanation remain required.',
    'Do not change image pairing or order, describe unseen images, invent an answer key, alter retry/localization settings or fabricate score APIs.',
    'Do not return nativeActivityVersionId, nativeTemplateVersionId, native params, paths, files, media, alternative text, labels, child IDs, settings, answer keys or a bare content object.'
  ].join('\n\n');
}
const protectedRequests = [
  /\b(?:replace|change|alter|edit|update|revise|set|adjust|remove|delete|add|generate|create|make|rewrite|reword|rename)\s+(?:(?:the|a|an|new|another|additional|more|existing|any|all|both|these|those|first|second|teacher|matching|correct|image|card|\d+)\s+){0,5}(?:images?|pictures?|pairs?|pair\s+(?:maps?|bindings?|associations?)|matches|matching\s+(?:pairs?|answers?|keys?)|answer\s+keys?|alt(?:ernative)?\s+text|labels?|metadata|licenses?|authors?|copyright|translations?|localization|settings|behaviou?r|layout|files?|paths?|urls?|uris?|ids?|uuids?)\b(?!\s+(?:task\s+)?(?:instructions?|wording)\b)/giu,
  /\b(?:swap|switch|reverse|reorder|sort|shuffle|move|resize|reposition|crop|rotate|flip)\s+(?:(?:the|a|an|existing|any|all|both|these|those|matching|teacher|\d+)\s+){0,4}(?:images?|pictures?|pairs?|cards?|matches|media|assets?|layout)\b/giu,
  /\b(?:turn\s+(?:on|off)|switch\s+(?:on|off)|enable|disable|toggle)\s+(?:the\s+)?(?:retry|retries|show\s+solution|settings)\b/giu,
  /\b(?:inspect|analy[sz]e|recognize|interpret|look\s+at|match|pair)\s+(?:(?:the|these|those|existing|all|both|teacher)\s+){0,3}(?:images?|pictures?|media)\b/giu,
  /(?:替换|更换|新增|增加|添加|删除|生成|创建|修改|改变|调整|设置|重写)(?:现有|原有|全部|所有|新的|新|这些|正确|教师|匹配|第?[一二三四五六七八九十百\d]+[张个项幅]?){0,3}(?:图片|图像|配对|匹配关系|匹配答案|答案|替代文本|标签|文件|路径|链接|顺序|排列|布局|设置|行为|元数据|许可|版权|作者|翻译)(?!任务说明|说明文字)/gu,
  /(?:交换|互换|重排|重新排序|排序|移动|裁剪|旋转|缩放|打乱)(?:现有|原有|全部|所有|这些|教师)?(?:图片|图像|配对|匹配|布局)|(?:关闭|开启|启用|停用|禁用|切换)(?:重试|再试|显示答案|设置)|(?:查看|分析|识别|解读|配对|匹配)(?:这些|现有|所有|教师)?(?:图片|图像)/gu
];
export function imagePairRequestChangesProtectedFields(instructions) {
  const text = String(instructions || '');
  return protectedRequests.some(pattern => [...text.matchAll(pattern)].some(match => {
    const clause = text.slice(Math.max(0, match.index - 160), match.index)
      .split(/[.!?。！？;,，\n]|\b(?:but|however|yet|instead)\b|但是|不过|然而|然后/iu).at(-1) || '';
    // Asking learners to use the unchanged teacher pairs is task wording,
    // never permission for the model to inspect images or establish a new key.
    if (/^(?:match|pair)\b/iu.test(match[0])
      && /\b(?:ask|invite|instruct|tell|prompt|encourage)\s+(?:(?:the|our|your)\s+)?(?:learners?|students?)\s+to\s*$/iu.test(clause)
      || /^(?:配对|匹配)/u.test(match[0]) && /(?:让|邀请|要求|指导)(?:学生|学习者)\s*$/u.test(clause)) return false;
    return !/(?:\b(?:do not|don't|never|without|avoid|must not|rather than)\b|不要|不需要|避免|无需|禁止|不能|不允许)/iu.test(clause);
  }));
}
const strategyVersion = 'image-pair-owned-task-template-v1';
export function createImagePairQuestionStrategy() {
  return { id: strategyVersion,
    prompt({ slots, template } = {}) {
      return IMAGE_PAIR_DEFINITION.review + '\nFULL OUTER RESPONSE JSON SCHEMA:\n'
        + JSON.stringify(imagePairDraftSchema({ slots: slots || template?.slots }));
    },
    validateNormalize({ responseContent, slots, template } = {}) {
      return normalizeImagePairDraft(responseContent, { slots: slots || template?.slots });
    },
    async generate(context) {
      if (context?.questionConfig?.questionType !== IMAGE_PAIR_TYPE) fail('Choose the Image Pair owned-template generation strategy.');
      const { generateOwnedMediaQuestion } = await import('./memoryGameGenerationService.js');
      return generateOwnedMediaQuestion(context);
    }
  };
}
export const imagePairGenerationContract = Object.freeze({
  type: IMAGE_PAIR_TYPE, definition: IMAGE_PAIR_DEFINITION, strategyVersion,
  schemaName: 'image_pair_task_text', maxDraftCharacters: 60000,
  schema: template => imagePairDraftSchema({ slots: template.slots }),
  normalize: (raw, template) => normalizeImagePairDraft(raw, { slots: template.slots }),
  prompt: buildImagePairGenerationPrompt, patches: draft => draft.content.textPatches,
  changesProtected: imagePairRequestChangesProtectedFields,
  reviewContext(template) {
    const inventory = templateSlots(template.slots).map(slot => ({ slotId: slot.id, kind: slot.kind, minLength: 1,
      maxLength: IMAGE_PAIR_TEXT_LIMITS.description }));
    return 'TRUSTED EXISTING TEXT SLOT INVENTORY (server-provided task data):\n' + JSON.stringify(inventory) + '\n'
      + 'The application validates one exact required task-description ID and its plain-text limit before review. '
      + 'Immutable materialization preserves teacher image/match bindings, alternative text, source order, bytes, full metadata/licenses and localization. '
      + 'No image inspection is performed; do not ask the model to infer pair answers or invent a key. '
      + 'Review the task instructions, outer task/explanation, source grounding and instructor compliance. Native completed raw/max points are learner runtime behavior, '
      + 'not authored correctAnswer values. Preserve the exact native boolean retry setting; no fake score getters or resetTask API.';
  }
});
