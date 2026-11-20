import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const IMAGE_HOTSPOTS_TYPE = 'image-hotspots';
export const IMAGE_HOTSPOTS_TEXT_LIMITS = Object.freeze({ header: 120, body: 2000 });
export const IMAGE_HOTSPOTS_TEMPLATE_LIMITS = Object.freeze({ hotspots: 20, textChildren: 40 });
export const IMAGE_HOTSPOTS_DEFINITION = Object.freeze({
  library: 'H5P.ImageHotspots 1.10', label: 'Image Hotspots', purpose: 'support', graded: false,
  containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'],
  // Popup children are selected dynamically in native content and therefore
  // are not listed in Image Hotspots' own preloadedDependencies descriptor.
  dependencies: ['H5P.ImageHotspots', 'H5P.Text', 'H5P.Image'], requiresNativeTemplate: true,
  review: 'This is an ungraded reading resource using an instructor-owned immutable Image Hotspots template. '
    + 'Revise only the existing popup headers and Text 1.1 reading bodies through the exact trusted opaque slot-ID set. '
    + 'Each admitted hotspot already has at least one meaningful Text 1.1 reading body. Bodies must remain nonempty; optional headers may be cleared. '
    + 'Admission limits of 1–20 hotspots, at most 40 reading bodies and 60 total text slots belong to this application, not to native H5P semantics. '
    + 'Background and popup image bytes, image alternative text and titles, coordinates, hotspot count/order, child count/order/libraries/identities, '
    + 'preset icons, colors, fullscreen behaviour, accessibility strings, metadata and licenses are protected. '
    + 'Uploaded hotspot icons, audio/video and external content are outside this initial reading lane. '
    + 'The supplied inventory is existing text metadata, not image inspection. Ground the task, explanation and reading text in selected course evidence. '
    + 'Do not infer what an image depicts or which visual object is at a hotspot coordinate; do not treat a teacher header as verified image evidence. '
    + 'correctAnswer is null; do not invent correctness flags, answer keys, points, rubrics or an all-hotspots-viewed completion requirement. '
    + 'The installed native resource does not expose automatic grading or scored/completed xAPI for opening its popups. '
    + 'The application verifies exact patch membership and merges only those existing text fields into the immutable teacher template. '
    + 'The reviewer must assess source-grounded reading, task, explanation and instructor compliance, without requiring image inspection or '
    + 'model-authored proof of protected media preservation.'
});

export const isImageHotspotsType = type => type === IMAGE_HOTSPOTS_TYPE;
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
    fail('Image Hotspots accepts only an owned immutable version reference or its bounded text-slot draft.');
  }
}
export function normalizeImageHotspotsText(value, { label = 'Image Hotspots text', max = 2000, empty = false } = {}) {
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
export function normalizeImageHotspotsSlotText(value, kind) {
  if (!Object.hasOwn(IMAGE_HOTSPOTS_TEXT_LIMITS, kind)) fail('Choose an existing popup header or reading-body slot.');
  return normalizeImageHotspotsText(value, { label: kind === 'header' ? 'Popup header' : 'Popup reading body',
    max: IMAGE_HOTSPOTS_TEXT_LIMITS[kind], empty: kind === 'header' });
}
export const normalizeImageHotspotsTask = value => normalizeImageHotspotsText(value, { label: 'Task' });
export const normalizeImageHotspotsExplanation = value => value === undefined ? undefined
  : normalizeImageHotspotsText(value, { label: 'Explanation', max: 5000, empty: true });
export function normalizeImageHotspotsVersionId(value, label = 'Image Hotspots version') {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) fail(label + ' must identify an owned immutable version.');
  return value.toLowerCase();
}
export function normalizeImageHotspotsContent(content, { strict = true } = {}) {
  fields(content, ['nativeActivityVersionId'], !strict);
  return { nativeActivityVersionId: normalizeImageHotspotsVersionId(content.nativeActivityVersionId) };
}
export const deriveImageHotspotsAnswer = () => null;

function templateSlots(slots) {
  if (!Array.isArray(slots) || slots.some(slot => !object(slot) || typeof slot.id !== 'string'
    || !/^[\w-]{1,150}$/.test(slot.id) || !Object.hasOwn(IMAGE_HOTSPOTS_TEXT_LIMITS, slot.kind))
    || new Set(slots.map(slot => slot.id)).size !== slots.length) {
    fail('The fixed Image Hotspots template requires unique opaque text-slot IDs and known slot kinds.');
  }
  const headers = slots.filter(slot => slot.kind === 'header').length, bodies = slots.length - headers;
  if (headers < 1 || headers > IMAGE_HOTSPOTS_TEMPLATE_LIMITS.hotspots
    || bodies < headers || bodies > IMAGE_HOTSPOTS_TEMPLATE_LIMITS.textChildren || slots.length > 60) {
    fail('Admit 1–20 hotspots with at least one existing reading body each, at most 40 bodies and 60 total text slots.');
  }
  // The owning policy validates each body's actual parent association. Neither
  // model-authored paths nor opaque ID naming may establish that association.
  return slots;
}
export function normalizeImageHotspotsDraft(input, { slots } = {}) {
  let value;
  try { value = typeof input === 'string' ? JSON.parse(extractBalancedJson(input)) : input; }
  catch { fail('Image Hotspots requires one readable full question JSON object.'); }
  fields(value, ['questionText', 'content', 'explanation', 'correctAnswer']);
  if (value.correctAnswer !== undefined && value.correctAnswer !== null) fail('Image Hotspots is an ungraded resource without a model-authored answer key.');
  fields(value.content, ['textPatches']);
  const trusted = templateSlots(slots), patches = value.content.textPatches;
  if (!Array.isArray(patches) || patches.length !== trusted.length) fail('Return every existing text slot exactly once; do not add or remove slots.');
  const byId = new Map(trusted.map(slot => [slot.id, slot])), normalized = new Map();
  for (const patch of patches) {
    fields(patch, ['slotId', 'text']);
    const slot = typeof patch.slotId === 'string' ? byId.get(patch.slotId) : null;
    if (!slot || normalized.has(patch.slotId)) fail('Text patches must retain the exact fixed template slot IDs.');
    normalized.set(slot.id, normalizeImageHotspotsSlotText(patch.text, slot.kind));
  }
  return { questionText: normalizeImageHotspotsTask(value.questionText),
    content: { textPatches: trusted.map(slot => ({ slotId: slot.id, text: normalized.get(slot.id) })) },
    correctAnswer: null, explanation: normalizeImageHotspotsText(value.explanation, { label: 'Explanation', max: 5000 }) };
}
const string = (maxLength, minLength = 1) => ({ type: 'string', minLength, maxLength });
const schema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export function imageHotspotsDraftSchema({ slots } = {}) {
  const trusted = templateSlots(slots);
  const variants = Object.entries(IMAGE_HOTSPOTS_TEXT_LIMITS).map(([kind, maxLength]) => schema({
    slotId: { type: 'string', enum: trusted.filter(slot => slot.kind === kind).map(slot => slot.id) },
    text: string(maxLength, kind === 'header' ? 0 : 1)
  }));
  return schema({ questionText: string(2000), explanation: string(5000), content: schema({ textPatches: {
    type: 'array', minItems: trusted.length, maxItems: trusted.length, items: { anyOf: variants }
  } }) });
}
export function buildImageHotspotsGenerationPrompt({ template, questionConfig = {}, contentText, previousQuestionsText = '' } = {}) {
  const slots = templateSlots(template?.slots), chunks = questionConfig.relevantContent?.chunks || questionConfig.relevantContent;
  const evidence = contentText ?? (Array.isArray(chunks) ? chunks.map((chunk, index) =>
    '[Content ' + (index + 1) + ']\n' + (chunk.content || chunk.text || '')).join('\n\n') : '');
  const history = previousQuestionsText || (questionConfig.previousQuestions || []).map((question, index) =>
    (index + 1) + '. [' + (question.type || 'question') + '] ' + (question.questionText || '')
      + (question.explanation ? '\nExplanation: ' + question.explanation : '')).join('\n');
  return [
    'You author source-grounded plain reading text for a fixed instructor-owned Image Hotspots media template.',
    'QUESTION TYPE: image-hotspots', 'LEARNING OBJECTIVE: ' + (questionConfig.learningObjective?.text || questionConfig.learningObjective || ''),
    'COURSE CONTEXT: ' + (questionConfig.courseContext || ''), 'DIFFICULTY LEVEL: ' + (questionConfig.difficulty || 'medium'),
    'RELEVANT COURSE MATERIALS:\n' + evidence, 'PREVIOUS QUESTIONS (avoid repeating their task or narrow focus):\n' + (history || 'None'),
    'INSTRUCTOR REQUIREMENTS:\n' + (questionConfig.customPrompt || '') + '\n' + (questionConfig.instructorPrompt || ''),
    'FIXED TEMPLATE TEXT INVENTORY (existing reading text only; not image inspection):',
    JSON.stringify(slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text || '' }))),
    IMAGE_HOTSPOTS_DEFINITION.review, 'FULL OUTER RESPONSE JSON SCHEMA:\n' + JSON.stringify(imageHotspotsDraftSchema({ slots })),
    'Return exactly one JSON object containing questionText, content, explanation. content contains only textPatches with every exact slotId once.',
    'Return plain text only: each optional header at most 120 characters; each required meaningful reading body at most 2000. Headers may be empty; bodies must not be blank.',
    'Revise only existing source-grounded reading fields. Do not add bodies or hotspots, map facts to unseen visual objects, invent correct locations, or claim every popup was viewed.',
    'Do not return nativeActivityVersionId, nativeTemplateVersionId, native params, paths, files, coordinates, media, image alternatives, child indexes, slot paths, settings, answer keys or a bare content object.'
  ].join('\n\n');
}
const protectedRequests = [
  /\b(?:replace|change|alter|edit|update|revise|set|adjust|remove|delete|add|generate|create|make)\s+(?:(?:the|a|an|new|another|additional|more|existing|any|all|these|those|\d+)\s+){0,4}(?:background(?:\s+image)?|image\s+alt(?:ernative)?(?:\s+text)?|image\s+titles?|alternative\s+text|alt\s+text|accessibility|a11y|audio|videos?|media|assets?|files?|paths?|urls?|uris?|libraries|child\s+(?:libraries|identities)|identit(?:y|ies)|ids?|uuids?|metadata|licenses?|authors?|translations?|settings|behaviou?r|layout|geometry|coordinates|dimensions|positions?|icons?|colou?rs?|order|sequence|count)\b/giu,
  /\b(?:replace|change|alter|edit|update|revise|remove|delete|add|generate|create|make)\s+(?:(?:the|a|an|new|another|additional|more|existing|any|all|these|those|first|second|third|\d+)\s+){0,4}(?:images?|pictures?|hotspots?|popups?|children|slots?)\b(?!\s+(?:headers?|descriptions?|explanations?|reading\s+text|text|labels?|captions?|notes|bodies)\b)/giu,
  /\b(?:add|create|remove|delete)\s+(?:(?:the|a|an|new|another|additional|more|existing|\d+)\s+){0,4}(?:(?:text|reading|popup)\s+)?(?:bodies|body|content\s+items?|text\s+children)\b/giu,
  /\b(?:reorder|sort|shuffle|move|resize|reposition|crop|rotate|flip)\s+(?:(?:the|a|an|existing|any|all|these|those|\d+)\s+){0,4}(?:images?|pictures?|hotspots?|popups?|children|slots?|media|assets?|layout)\b/giu,
  /\b(?:set|adjust|change|increase|decrease)\s+(?:(?:the|a|an|existing)\s+){0,3}(?:number\s+of\s+(?:hotspots?|bodies|children)|hotspot\s+count|popup\s+count|x(?:\s+coordinate)?|y(?:\s+coordinate)?|fullscreen|icon\s+type|icon\s+image)\b/giu,
  /\b(?:set|adjust|change|alter|update|revise)\s+(?:(?:the|an?|existing|first|second|third|\d+)\s+){0,4}(?:hotspot|popup)\s+(?:coordinates?|positions?|x(?:\s+coordinate)?|y(?:\s+coordinate)?|icons?|colou?rs?|fullscreen|settings|behaviou?r)\b/giu,
  /\b(?:turn\s+(?:on|off)|switch\s+(?:on|off)|enable|disable|toggle)\s+(?:the\s+)?(?:fullscreen|audio|sound|icons?|settings)\b/giu,
  /\b(?:inspect|analy[sz]e|recognize|interpret|look\s+at)\s+(?:(?:the|these|those|existing|all)\s+){0,3}(?:images?|pictures?|media)\b/giu,
  /(?:替换|更换|新增|增加|添加|删除|生成|创建|修改|改变|调整|设置)(?:现有|原有|全部|所有|新的|新|这些|第?[一二三四五六七八九十百\d]+[张个项幅]?){0,3}(?:图片替代文本|图像替代文本|图片标题|无障碍|背景图片|背景|图片|图像|音频|视频|媒体|文件|路径|链接|热点|弹窗|子项|数量|顺序|排列|布局|坐标|位置|尺寸|图标|颜色|设置|行为|元数据|许可|作者|翻译)(?!说明|解释|描述|标题|标签|阅读文字|文字)/gu,
  /(?:新增|增加|添加|删除|创建)(?:现有|原有|新的|新)?(?:阅读正文|正文子项|文字子项)|(?:重排|重新排序|排序|移动|裁剪|旋转|缩放|打乱)(?:现有|原有|全部|所有|这些)?(?:图片|图像|热点|弹窗|子项|布局)|(?:关闭|开启|启用|停用|禁用|切换)(?:全屏|图标|声音|音频|设置)|(?:查看|分析|识别|解读)(?:这些|现有|所有)?(?:图片|图像)/gu
];
export function imageHotspotsRequestChangesProtectedFields(instructions) {
  const text = String(instructions || '');
  return protectedRequests.some(pattern => [...text.matchAll(pattern)].some(match => {
    const clause = text.slice(Math.max(0, match.index - 160), match.index)
      .split(/[.!?。！？;,，\n]|\b(?:but|however|yet|instead)\b|但是|不过|然而|然后/iu).at(-1) || '';
    return !/(?:\b(?:do not|don't|never|without|avoid|must not|rather than)\b|不要|不需要|避免|无需|禁止|不能|不允许)/iu.test(clause);
  }));
}
const strategyVersion = 'image-hotspots-owned-reading-template-v1';
export function createImageHotspotsQuestionStrategy() {
  return { id: strategyVersion,
    prompt({ slots, template } = {}) {
      return IMAGE_HOTSPOTS_DEFINITION.review + '\nFULL OUTER RESPONSE JSON SCHEMA:\n'
        + JSON.stringify(imageHotspotsDraftSchema({ slots: slots || template?.slots }));
    },
    validateNormalize({ responseContent, slots, template } = {}) {
      return normalizeImageHotspotsDraft(responseContent, { slots: slots || template?.slots });
    },
    async generate(context) {
      if (context?.questionConfig?.questionType !== IMAGE_HOTSPOTS_TYPE) fail('Choose the Image Hotspots owned-template generation strategy.');
      const { generateOwnedMediaQuestion } = await import('./memoryGameGenerationService.js');
      return generateOwnedMediaQuestion(context);
    }
  };
}
export const imageHotspotsGenerationContract = Object.freeze({
  type: IMAGE_HOTSPOTS_TYPE, definition: IMAGE_HOTSPOTS_DEFINITION, strategyVersion,
  schemaName: 'image_hotspots_reading_text', maxDraftCharacters: 120000,
  schema: template => imageHotspotsDraftSchema({ slots: template.slots }),
  normalize: (raw, template) => normalizeImageHotspotsDraft(raw, { slots: template.slots }),
  prompt: buildImageHotspotsGenerationPrompt, patches: draft => draft.content.textPatches,
  changesProtected: imageHotspotsRequestChangesProtectedFields,
  reviewContext(template) {
    const inventory = templateSlots(template.slots).map(slot => ({ slotId: slot.id, kind: slot.kind,
      maxLength: IMAGE_HOTSPOTS_TEXT_LIMITS[slot.kind], minLength: slot.kind === 'header' ? 0 : 1 }));
    return 'TRUSTED EXISTING TEXT SLOT INVENTORY (server-provided task data):\n' + JSON.stringify(inventory) + '\n'
      + 'The application validated every exact ID once and the fixed per-kind limits before review. The owning policy validated at least one '
      + 'existing Text 1.1 body per admitted hotspot; it owns all parent associations. Bodies must contain meaningful source-grounded text. '
      + 'Immutable materialization independently restricts the merge to these text slots and revalidates the original images, coordinates, '
      + 'child identities, native settings and licenses. No image inspection is performed. Review the task, explanation, reading text and instructor request; '
      + 'do not demand model-authored proof of protected media, correct answers, scores or an all-popup completion event.';
  }
});
