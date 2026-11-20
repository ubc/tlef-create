import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const AGAMOTTO_TYPE = 'agamotto';
export const AGAMOTTO_TEXT_LIMITS = Object.freeze({ title: 120, label: 60, description: 2000 });
export const AGAMOTTO_DEFINITION = Object.freeze({
  library: 'H5P.Agamotto 1.6', label: 'Agamotto', purpose: 'support', graded: false,
  containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'],
  dependencies: ['H5P.Agamotto'], requiresNativeTemplate: true,
  review: 'This is an ungraded reading resource using an instructor-owned immutable Agamotto image template. '
    + 'The draft changes only the heading and existing item labels/reading descriptions through the exact trusted opaque slot-ID set. '
    + 'Images, image alternative text and hover titles, audio, item count/order, child libraries and identities, slider/behaviour settings, translations, metadata and licenses are protected. '
    + 'The supplied slot inventory is existing text metadata, not image inspection. Ground the requested reading text, outer task and explanation in the selected course evidence. '
    + 'Do not infer unseen image content, associate source facts with an image solely from its position or filename, or claim to have verified what an image depicts. '
    + 'A text comparison/reflection prompt does not make this resource a graded question. correctAnswer is null; do not invent correct flags, an answer key, points or a grading rubric. '
    + 'Native completed means that the learner viewed every image, not that a scored answer was checked. '
    + 'Check the instructor request, source facts, exact slot IDs/counts and bounded reading text without penalizing the absence of assessment answers. '
    + 'The application validates exact patch membership and restricts materialization to those existing text fields; the semantic reviewer does not inspect or certify protected media. '
    + 'Blank text is permitted for optional native fields; the review must still verify that the requested source-grounded revision was actually supplied.'
});

export const isAgamottoType = type => type === AGAMOTTO_TYPE;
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
    fail('Agamotto accepts only an owned fixed version reference or its bounded text-slot draft.');
  }
}

export function normalizeAgamottoText(value, { label = 'Agamotto text', max = 2000, empty = false } = {}) {
  if (typeof value !== 'string' || value.length > max || !empty && !value.trim()
    || /<\/?[a-z!][^>]*>/i.test(value) || /(?:https?:|ftp:|mailto:|www\.|javascript:|data:|vbscript:|file:|blob:)/i.test(value)
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
    || Buffer.from(value, 'utf8').toString('utf8') !== value) {
    fail(`${label} requires well-formed plain text (maximum ${max} characters), without HTML or URLs.`);
  }
  const normalized = value.trim().normalize('NFC');
  if (normalized.length > max) fail(`${label} exceeds its ${max}-character plain text limit.`);
  return normalized;
}
export const normalizeAgamottoTask = value => normalizeAgamottoText(value, { label: 'Task' });
export const normalizeAgamottoExplanation = value => value === undefined ? undefined
  : normalizeAgamottoText(value, { label: 'Explanation', max: 5000, empty: true });
export function normalizeAgamottoVersionId(value, label = 'Agamotto version') {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) fail(`${label} must identify an owned immutable version.`);
  return value.toLowerCase();
}
export function normalizeAgamottoContent(content, { strict = true } = {}) {
  fields(content, ['nativeActivityVersionId'], !strict);
  return { nativeActivityVersionId: normalizeAgamottoVersionId(content.nativeActivityVersionId) };
}
export const deriveAgamottoAnswer = () => null;

function templateSlots(slots) {
  if (!Array.isArray(slots) || slots.some(slot => !object(slot) || typeof slot.id !== 'string'
    || !slot.id.trim() || slot.id !== slot.id.trim() || slot.id.length > 150
    || Buffer.from(slot.id, 'utf8').toString('utf8') !== slot.id || !Object.hasOwn(AGAMOTTO_TEXT_LIMITS, slot.kind))
    || new Set(slots.map(slot => slot.id)).size !== slots.length) {
    fail('The fixed Agamotto template requires unique opaque text-slot IDs and known slot kinds.');
  }
  const counts = Object.fromEntries(Object.keys(AGAMOTTO_TEXT_LIMITS).map(kind => [kind, slots.filter(slot => slot.kind === kind).length]));
  if (counts.title !== 1 || counts.label < 2 || counts.label > 50 || counts.description !== counts.label) {
    fail('The fixed Agamotto template requires one heading and two text slots for each of 2–50 image items.');
  }
  // Kind determines the application limit. A caller cannot enlarge the schema
  // by changing an inventory's descriptive maxLength or native path metadata.
  return slots;
}
export function normalizeAgamottoDraft(input, { slots } = {}) {
  let value;
  try { value = typeof input === 'string' ? JSON.parse(extractBalancedJson(input)) : input; }
  catch { fail('Agamotto requires one readable full question JSON object.'); }
  fields(value, ['questionText', 'content', 'explanation', 'correctAnswer']);
  if (value.correctAnswer !== undefined && value.correctAnswer !== null) fail('Agamotto is an ungraded resource without a model-authored answer key.');
  fields(value.content, ['textPatches']);
  const trusted = templateSlots(slots), patches = value.content.textPatches;
  if (!Array.isArray(patches) || patches.length !== trusted.length) fail('Return every existing text slot exactly once; do not add or remove slots.');
  const byId = new Map(trusted.map(slot => [slot.id, slot])), normalized = new Map();
  for (const patch of patches) {
    fields(patch, ['slotId', 'text']);
    const slot = typeof patch.slotId === 'string' ? byId.get(patch.slotId) : null;
    if (!slot || normalized.has(patch.slotId)) fail('Text patches must retain the exact fixed template slot IDs.');
    normalized.set(slot.id, normalizeAgamottoText(patch.text, {
      label: slot.kind === 'title' ? 'Heading' : slot.kind === 'label' ? 'Item label' : 'Reading description',
      max: AGAMOTTO_TEXT_LIMITS[slot.kind], empty: true
    }));
  }
  return { questionText: normalizeAgamottoTask(value.questionText),
    content: { textPatches: trusted.map(slot => ({ slotId: slot.id, text: normalized.get(slot.id) })) },
    correctAnswer: null, explanation: normalizeAgamottoText(value.explanation, { label: 'Explanation', max: 5000 }) };
}

const string = (maxLength, minLength = 1) => ({ type: 'string', minLength, maxLength });
const schema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export function agamottoDraftSchema({ slots } = {}) {
  const trusted = templateSlots(slots);
  const variants = Object.entries(AGAMOTTO_TEXT_LIMITS).map(([kind, maxLength]) => schema({
    slotId: { type: 'string', enum: trusted.filter(slot => slot.kind === kind).map(slot => slot.id) },
    text: string(maxLength, 0)
  }));
  return schema({ questionText: string(2000), explanation: string(5000), content: schema({ textPatches: {
    type: 'array', minItems: trusted.length, maxItems: trusted.length, items: { anyOf: variants }
  } }) });
}

export function buildAgamottoGenerationPrompt({ template, questionConfig = {}, contentText, previousQuestionsText = '' } = {}) {
  const slots = templateSlots(template?.slots), chunks = questionConfig.relevantContent?.chunks || questionConfig.relevantContent;
  const evidence = contentText ?? (Array.isArray(chunks) ? chunks.map((chunk, index) =>
    `[Content ${index + 1}]\n${chunk.content || chunk.text || ''}`).join('\n\n') : '');
  const history = previousQuestionsText || (questionConfig.previousQuestions || []).map((question, index) =>
    `${index + 1}. [${question.type || 'question'}] ${question.questionText || ''}${question.explanation ? `\nExplanation: ${question.explanation}` : ''}`).join('\n');
  return `You author source-grounded plain reading text for a fixed instructor-owned Agamotto media template.

QUESTION TYPE: agamotto
LEARNING OBJECTIVE: ${questionConfig.learningObjective?.text || questionConfig.learningObjective || ''}
COURSE CONTEXT: ${questionConfig.courseContext || ''}
DIFFICULTY LEVEL: ${questionConfig.difficulty || 'medium'}
RELEVANT COURSE MATERIALS:\n${evidence}
PREVIOUS QUESTIONS (avoid repeating their task or narrow focus):\n${history || 'None'}
INSTRUCTOR REQUIREMENTS:\n${questionConfig.customPrompt || ''}\n${questionConfig.instructorPrompt || ''}

FIXED TEMPLATE TEXT INVENTORY (existing reading text only; no image inspection):
${JSON.stringify(slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text || '' })))}

${AGAMOTTO_DEFINITION.review}

FULL OUTER RESPONSE JSON SCHEMA:\n${JSON.stringify(agamottoDraftSchema({ slots }))}
Return exactly one JSON object containing questionText, content, explanation. content contains only textPatches, with every exact slotId once.
Return plain text only: heading at most 120 characters, each short item label at most 60, and each reading description at most 2000. Optional slot text may be empty; satisfy the instructor's requested reading revision and selected source facts.
Do not return nativeActivityVersionId, nativeTemplateVersionId, native params, paths, files, media, image alternatives, item indexes, slot paths, settings, a separate answer key or a bare content object. Never infer unseen visual details or claim to have checked images. If the request requires protected media/order/count/settings changes, do not pretend those changes were made.`;
}

const protectedRequests = [
  /\b(?:replace|change|alter|edit|update|revise|remove|delete|add|generate|create|make)\s+(?:(?:the|a|an|new|another|additional|more|existing|any|all|these|those|\d+)\s+){0,4}(?:image\s+alt(?:ernative)?(?:\s+text)?|image\s+hover\s+titles?|hover\s+titles?|alternative\s+text|alt\s+text|accessibility|a11y|audio|videos?|media|assets?|files?|paths?|urls?|uris?|libraries|child\s+libraries|identit(?:y|ies)|ids?|uuids?|metadata|licenses?|authors?|translations?|settings|behaviou?r|layout|geometry|coordinates|dimensions|order|sequence|count)\b/giu,
  /\b(?:replace|change|alter|edit|update|revise|remove|delete|add|generate|create|make)\s+(?:(?:the|a|an|new|another|additional|more|existing|any|all|these|those|first|second|third|\d+)\s+){0,4}(?:images?|pictures?|items?|slides?|slots?)\b(?!\s+(?:descriptions?|explanations?|reading\s+text|text|labels?|captions?|notes)\b)/giu,
  /\b(?:reorder|sort|shuffle|move|resize|reposition|crop|rotate|flip)\s+(?:(?:the|a|an|existing|any|all|these|those|\d+)\s+){0,4}(?:images?|pictures?|items?|slides?|slots?|media|assets?|layout)\b/giu,
  /\b(?:change|alter|increase|decrease|set|adjust)\s+(?:(?:the|a|an|existing)\s+){0,3}(?:number\s+of\s+(?:images?|items?)|image\s+count|item\s+count|start\s+image|snap(?:\s+slider)?|tick\s+marks?|display\s+(?:labels?|ticks?)|label\s+visibility|labels?\s+setting|transparency(?:\s+replacement)?\s+colou?r|images?\s+descriptions?\s+ratio|fullscreen|slider\s+settings)\b/giu,
  /\b(?:turn\s+(?:on|off)|switch\s+(?:on|off)|enable|disable|toggle)\s+(?:the\s+)?(?:labels?|ticks?|snap(?:\s+slider)?|fullscreen|audio|sound|settings)\b|\b(?:turn|switch)\s+(?:the\s+)?(?:labels?|ticks?|snap(?:\s+slider)?|fullscreen|audio|sound)\s+(?:on|off)\b/giu,
  /\b(?:inspect|analy[sz]e|recognize|interpret|look\s+at)\s+(?:(?:the|these|those|existing|all)\s+){0,3}(?:images?|pictures?|media)\b/giu,
  /(?:替换|更换|新增|增加|添加|删除|生成|创建|修改|改变|调整|设置)(?:现有|原有|全部|所有|新的|新|这些|第?[一二三四五六七八九十百\d]+[张个项幅]?){0,3}(?:图片替代文本|图像替代文本|图片悬停标题|无障碍|图片|图像|音频|视频|媒体|文件|路径|链接|项目|条目|数量|顺序|排列|布局|坐标|尺寸|设置|行为|元数据|许可|作者|翻译)(?!说明|解释|描述|标签|阅读文字|文字)/gu,
  /(?:重排|重新排序|排序|移动|裁剪|旋转|缩放|打乱)(?:现有|原有|全部|所有|这些)?(?:图片|图像|项目|条目|顺序|布局)|(?:关闭|开启|启用|停用|禁用|切换)(?:标签显示|刻度|吸附|全屏|声音|音频|设置)|(?:查看|分析|识别|解读)(?:这些|现有|所有)?(?:图片|图像)/gu
];
export function agamottoRequestChangesProtectedFields(instructions) {
  const text = String(instructions || '');
  return protectedRequests.some(pattern => [...text.matchAll(pattern)].some(match => {
    const clause = text.slice(Math.max(0, match.index - 160), match.index)
      .split(/[.!?。！？;,，\n]|\b(?:but|however|yet|instead)\b|但是|不过|然而|然后/iu).at(-1) || '';
    return !/(?:\b(?:do not|don't|never|without|avoid|must not|rather than)\b|不要|不需要|避免|无需|禁止|不能|不允许)/iu.test(clause);
  }));
}

export function createAgamottoQuestionStrategy() {
  return { id: 'agamotto-owned-reading-template-v2',
    prompt({ slots, template } = {}) {
      return `${AGAMOTTO_DEFINITION.review}\nFULL OUTER RESPONSE JSON SCHEMA:\n${JSON.stringify(agamottoDraftSchema({ slots: slots || template?.slots }))}`;
    },
    validateNormalize({ responseContent, slots, template } = {}) {
      return normalizeAgamottoDraft(responseContent, { slots: slots || template?.slots });
    },
    async generate(context) {
      if (context?.questionConfig?.questionType !== AGAMOTTO_TYPE) fail('Choose the Agamotto owned-template generation strategy.');
      const { generateOwnedMediaQuestion } = await import('./memoryGameGenerationService.js');
      return generateOwnedMediaQuestion(context);
    }
  };
}
export const agamottoGenerationContract = Object.freeze({
  type: AGAMOTTO_TYPE, definition: AGAMOTTO_DEFINITION, strategyVersion: 'agamotto-owned-reading-template-v2',
  schemaName: 'agamotto_reading_text', maxDraftCharacters: 120000, schema: template => agamottoDraftSchema({ slots: template.slots }),
  normalize: (raw, template) => normalizeAgamottoDraft(raw, { slots: template.slots }), prompt: buildAgamottoGenerationPrompt,
  patches: draft => draft.content.textPatches, changesProtected: agamottoRequestChangesProtectedFields,
  reviewContext(template) {
    const inventory = templateSlots(template.slots).map(slot => ({ slotId: slot.id, kind: slot.kind,
      maxLength: AGAMOTTO_TEXT_LIMITS[slot.kind] }));
    return 'TRUSTED EXISTING TEXT SLOT INVENTORY (server-provided task data):\n'
      + JSON.stringify(inventory) + '\n'
      + 'The application already validated this draft against the exact existing slot set and these text limits. '
      + 'It restricts the result merge to these text slots and revalidates the immutable template and media bytes before publishing a result. '
      + 'No image content is available for semantic inspection. Assess the source-grounded reading, task, explanation and instructor request; '
      + 'do not require image inspection or model-authored proof of unchanged media, settings or licensing.';
  }
});
