import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const IMAGE_HOTSPOT_QUESTION_TYPE = 'find-the-hotspot';
// The installed plain Text editor defaults its input maxlength to 255 when
// semantics has no explicit maximum. The owned-template AI lane requires a
// useful teacher task even though the native field itself is optional.
export const IMAGE_HOTSPOT_QUESTION_TEXT_LIMITS = Object.freeze({ description: 255 });
export const IMAGE_HOTSPOT_QUESTION_REVIEW_CONTEXT_VERSION = 'find-the-hotspot-teacher-task-review-v2';
export const IMAGE_HOTSPOT_QUESTION_DEFINITION = Object.freeze({
  library: 'H5P.ImageHotspotQuestion 1.8', label: 'Find the Hotspot', purpose: 'gamify', graded: true,
  containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'], dependencies: ['H5P.ImageHotspotQuestion', 'H5P.Question'], requiresNativeTemplate: true,
  review: 'This is a scored visual hotspot question using an instructor-owned immutable Find the Hotspot template. '
    + 'Revise only its single required AI taskDescription text slot through the exact trusted opaque ID. '
    + 'The teacher background image/file bytes, dimensions and copyright, hotspot figures/coordinates/order/correct flags, '
    + 'feedback, popup setting, localization, full metadata/licenses and accessibility strings are protected. '
    + 'Existing task text is not image inspection; do not infer image meaning, locate a target or invent a new visual answer. '
    + 'The task must preserve its teacher-authored visual target; a generic replacement question about a different topic is invalid. '
    + 'Ground course wording and explanation in selected course evidence without claiming to inspect the image or verify the visual key. '
    + 'correctAnswer is null because the immutable teacher template owns its correct regions. Native emitted answered reports actual 0/1 or 1/1 points. '
    + 'getScore/getMaxScore/resetTask/getAnswerGiven are actual native methods; do not invent completed events or a hotspot-count maximum. '
    + 'The native description is optional, but this AI lane requires existing meaningful teacher task instructions and a useful revision. '
    + 'Native retry uses fixed runtime defaults, not a model-editable installed-semantics behaviour setting. '
    + 'Direct keyboard hotspot answering and getXAPIData success correctness require separate runtime acceptance; do not claim these capabilities here.'
});

// Native candidate review receives merged H5P parameters after the independent
// source-protection gate. It must not demand the earlier compact patch object.
export const IMAGE_HOTSPOT_QUESTION_NATIVE_TASK_REVIEW_SCOPE =
  'NATIVE OWNED FIND THE HOTSPOT TASK-TEXT REVIEW SCOPE: This review evaluates a bounded task-text revision of a saved teacher-owned activity. '
  + 'The server supplies trustedBaselineTaskInstructions.originalTeacherTask separately from the revised task, and independently protects the existing background, regions, correct flags, feedback and settings. '
  + 'For answerIsCorrect, compare the revised written instructions with that original teacher task: the teacher-defined visual target must stay the same, and new wording must not contradict the task or invent a visual answer. '
  + 'For evidenceIsSufficient, require selected-source support for all newly introduced course claims. The unchanged teacher image, region placement and correct flags are not new model-authored claims to certify in this text-revision review. '
  + 'Lack of image pixels alone is not a reason to set answerIsCorrect or evidenceIsSufficient false for an otherwise supported revision that retains the original teacher target. '
  + 'Continue checking all supplied visible text, feedback and mathematical claims for obvious contradictions, including inherited teacher text. Only the uninspectable unchanged visual key is outside visual certification; inherited text is not exempt from normal semantic checks. '
  + 'Reject changed targets, newly introduced unsupported visual assertions, unsupported course claims and other invalid wording normally; do not excuse them as protected teacher content. '
  + 'A passing text-revision verdict does not certify the visual meaning, placement or correctness of the teacher image/key. Those remain unverified and require human inspection. No image inspection is performed. '
  + 'All six review dimensions still apply within this bounded revision scope; do not automatically approve the draft or replace a negative verdict.';
export const IMAGE_HOTSPOT_QUESTION_NATIVE_REVIEW_GUIDANCE =
  'This native Find the Hotspot candidate contains merged H5P parameters, not the earlier compact text-patch draft. '
  + 'Review the actual imageHotspotQuestion.hotspotSettings.taskDescription against the existing teacher task, instructor request and selected course evidence. '
  + 'The task must retain the same teacher-defined visual target; changing to a different source question is invalid even if geometry was preserved. '
  + 'The application independently preserves the original local background bytes, hotspot geometry/order/correct flags, feedback, localization and full metadata/licenses. '
  + 'Do not demand opaque slot IDs, textPatches or a generated correctAnswer in this merged representation. '
  + 'Task instructions and the AI explanation are not themselves automatically graded; the immutable teacher regions determine actual native root answered0/1 or1/1 points. '
  + 'Do not demand a completed verb, keyboard answering, a hotspot-count maximum or an invented behaviour setting. '
  + 'The actual emitted answered score/max and success are authoritative for CREATE. The installed native getXAPIData snapshot hardcodes success:true, so do not use that snapshot to certify success. '
  + 'No image inspection is performed. The visual meaning and teacher correct region require human inspection; preservation does not certify their instructional correctness. '
  + 'Reject invalid wording, a changed visual target, weak source grounding or an unmet instructor request normally. '
  + IMAGE_HOTSPOT_QUESTION_NATIVE_TASK_REVIEW_SCOPE;

export const isImageHotspotQuestionType = type => type === IMAGE_HOTSPOT_QUESTION_TYPE;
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
    fail('Find the Hotspot accepts only an owned immutable version reference or its single text-slot draft.');
  }
}
export function normalizeImageHotspotQuestionText(value, { label = 'Find the Hotspot text', max = 2000, empty = false } = {}) {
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
export function normalizeImageHotspotQuestionSlotText(value, kind) {
  if (kind !== 'description') fail('Choose the existing hotspot task-description slot.');
  return normalizeImageHotspotQuestionText(value, { label: 'Hotspot task instructions',
    max: IMAGE_HOTSPOT_QUESTION_TEXT_LIMITS.description }).replace(/\r\n?|\n/g, ' ');
}
export function buildImageHotspotQuestionTeacherTaskReviewContext(existingPlainText) {
  return {
    originalTeacherTask: normalizeImageHotspotQuestionSlotText(existingPlainText, 'description'),
    reviewTask: 'Compare the revised task with this original teacher task. Preserve the same teacher-defined visual target while improving source grounding. A different target or generic replacement question is invalid. This text comparison does not inspect the image or certify the visual key.'
  };
}
export const normalizeImageHotspotQuestionTask = value => normalizeImageHotspotQuestionText(value, { label: 'Task' });
export const normalizeImageHotspotQuestionExplanation = value => value === undefined ? undefined
  : normalizeImageHotspotQuestionText(value, { label: 'Explanation', max: 5000, empty: true });
export function normalizeImageHotspotQuestionVersionId(value, label = 'Find the Hotspot version') {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) fail(label + ' must identify an owned immutable version.');
  return value.toLowerCase();
}
export function normalizeImageHotspotQuestionContent(content, { strict = true } = {}) {
  fields(content, ['nativeActivityVersionId'], !strict);
  return { nativeActivityVersionId: normalizeImageHotspotQuestionVersionId(content.nativeActivityVersionId) };
}
export const deriveImageHotspotQuestionAnswer = () => null;

function templateSlots(slots) {
  if (!Array.isArray(slots) || slots.length !== 1 || !object(slots[0])
    || typeof slots[0].id !== 'string' || !/^[\w-]{1,150}$/.test(slots[0].id) || slots[0].kind !== 'description') {
    fail('The fixed Find the Hotspot template requires exactly one opaque hotspot-description slot.');
  }
  // Native paths and hotspot answer associations remain policy-owned. The
  // model cannot establish them through its slot ID or patch properties.
  return slots;
}
export function normalizeImageHotspotQuestionDraft(input, { slots } = {}) {
  let value;
  try { value = typeof input === 'string' ? JSON.parse(extractBalancedJson(input)) : input; }
  catch { fail('Find the Hotspot requires one readable full question JSON object.'); }
  fields(value, ['questionText', 'content', 'explanation', 'correctAnswer']);
  if (value.correctAnswer !== undefined && value.correctAnswer !== null) fail('Find the Hotspot retains the teacher-owned correct hotspots; do not supply a model-authored answer key.');
  fields(value.content, ['textPatches']);
  const trusted = templateSlots(slots), patches = value.content.textPatches;
  if (!Array.isArray(patches) || patches.length !== 1) fail('Return the one existing description slot exactly once.');
  fields(patches[0], ['slotId', 'text']);
  if (patches[0].slotId !== trusted[0].id) fail('Retain the exact fixed template description slot ID.');
  return { questionText: normalizeImageHotspotQuestionTask(value.questionText),
    content: { textPatches: [{ slotId: trusted[0].id, text: normalizeImageHotspotQuestionSlotText(patches[0].text, 'description') }] },
    correctAnswer: null, explanation: normalizeImageHotspotQuestionText(value.explanation, { label: 'Explanation', max: 5000 }) };
}
const string = (maxLength, minLength = 1) => ({ type: 'string', minLength, maxLength });
const schema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export function imageHotspotQuestionDraftSchema({ slots } = {}) {
  const trusted = templateSlots(slots);
  return schema({ questionText: string(2000), explanation: string(5000), content: schema({ textPatches: {
    type: 'array', minItems: 1, maxItems: 1, items: schema({
      slotId: { type: 'string', enum: [trusted[0].id] }, text: {
        ...string(IMAGE_HOTSPOT_QUESTION_TEXT_LIMITS.description), pattern: '^[^\\r\\n]*$'
      }
    })
  } }) });
}
export function buildImageHotspotQuestionGenerationPrompt({ template, questionConfig = {}, contentText, previousQuestionsText = '' } = {}) {
  const slots = templateSlots(template?.slots), chunks = questionConfig.relevantContent?.chunks || questionConfig.relevantContent;
  const evidence = contentText ?? (Array.isArray(chunks) ? chunks.map((chunk, index) =>
    '[Content ' + (index + 1) + ']\n' + (chunk.content || chunk.text || '')).join('\n\n') : '');
  const history = previousQuestionsText || (questionConfig.previousQuestions || []).map((question, index) =>
    (index + 1) + '. [' + (question.type || 'question') + '] ' + (question.questionText || '')
      + (question.explanation ? '\nExplanation: ' + question.explanation : '')).join('\n');
  return [
    'You author source-grounded plain hotspot task instructions for a fixed instructor-owned Find the Hotspot media template.',
    'QUESTION TYPE: find-the-hotspot', 'LEARNING OBJECTIVE: ' + (questionConfig.learningObjective?.text || questionConfig.learningObjective || ''),
    'COURSE CONTEXT: ' + (questionConfig.courseContext || ''), 'DIFFICULTY LEVEL: ' + (questionConfig.difficulty || 'medium'),
    'RELEVANT COURSE MATERIALS:\n' + evidence, 'PREVIOUS QUESTIONS (avoid repeating their task or narrow focus):\n' + (history || 'None'),
    'INSTRUCTOR REQUIREMENTS:\n' + (questionConfig.customPrompt || '') + '\n' + (questionConfig.instructorPrompt || ''),
    'FIXED TEMPLATE TEXT INVENTORY (existing task text only; not image inspection):',
    JSON.stringify(slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text || '' }))),
    IMAGE_HOTSPOT_QUESTION_DEFINITION.review, 'FULL OUTER RESPONSE JSON SCHEMA:\n' + JSON.stringify(imageHotspotQuestionDraftSchema({ slots })),
    'Return exactly one JSON object containing questionText, content, explanation. content contains only textPatches with the exact existing slotId once.',
    'Return plain text only. The existing hotspot task description must be useful single-line plain text, 1–255 characters. Do not insert line breaks or clear the teacher task. The outer task and AI explanation remain required.',
    'Do not change image/figure/coordinates/correct regions/order/feedback/localization, infer the pictured answer or introduce unsupported behaviour settings.',
    'Do not return nativeActivityVersionId, nativeTemplateVersionId, native params, paths, files, media, alternative text, labels, child IDs, settings, answer keys or a bare content object.'
  ].join('\n\n');
}
const protectedRequests = [
  /\b(?:replace|change|alter|edit|update|revise|set|adjust|remove|delete|add|generate|create|make|mark|rewrite|reword|rename)\s+(?:(?:the|a|an|new|another|additional|more|existing|any|all|both|these|those|first|second|teacher|accessibility|background|correct|incorrect|image|hotspot|\d+)\s+){0,5}(?:images?|pictures?|hotspots?|regions?|figures?|shapes?|coordinates|positions?|dimensions|width|height|correct\s+(?:flags?|answers?|keys?|regions?)|answer\s+keys?|alt(?:ernative)?\s+text|labels?|feedback|metadata|licenses?|authors?|copyright|translations?|localization|settings|behaviou?r|layout|files?|paths?|urls?|uris?|ids?|uuids?)\b(?!\s+(?:task\s+)?(?:instructions?|wording)\b)/giu,
  /\b(?:swap|switch|reverse|reorder|sort|shuffle|move|resize|reposition|crop|rotate|flip)\s+(?:(?:the|a|an|existing|any|all|these|those|teacher|background|correct|incorrect|\d+)\s+){0,4}(?:images?|pictures?|hotspots?|regions?|figures?|shapes?|media|assets?|layout)\b/giu,
  /\b(?:turn\s+(?:on|off)|switch\s+(?:on|off)|enable|disable|toggle)\s+(?:the\s+)?(?:retry|retries|popup|feedback|settings)\b/giu,
  /\b(?:inspect|analy[sz]e|recognize|interpret|look\s+at|locate|find)\s+(?:(?:the|these|those|existing|all|teacher|correct)\s+){0,3}(?:images?|pictures?|hotspots?|regions?|targets?)\b/giu,
  /(?:替换|更换|新增|增加|添加|删除|生成|创建|修改|改变|调整|设置|重写)(?:现有|原有|全部|所有|新的|新|这些|正确|错误|教师|背景|第?[一二三四五六七八九十百\d]+[张个项幅]?){0,3}(?:图片|图像|热点|区域|图形|形状|坐标|位置|尺寸|宽度|高度|正确标记|答案|替代文本|标签|反馈|文件|路径|链接|顺序|排列|布局|设置|行为|元数据|许可|版权|作者|翻译)(?!任务说明|说明文字)/gu,
  /(?:交换|互换|重排|重新排序|排序|移动|裁剪|旋转|缩放|打乱)(?:现有|原有|全部|所有|这些|教师|背景|正确|错误)?(?:图片|图像|热点|区域|图形|布局)|(?:关闭|开启|启用|停用|禁用|切换)(?:重试|再试|弹窗|反馈|设置)|(?:查看|分析|识别|解读|查找|定位)(?:这些|现有|所有|教师|正确)?(?:图片|图像|热点|区域)/gu
];
export function imageHotspotQuestionRequestChangesProtectedFields(instructions) {
  const text = String(instructions || '');
  return protectedRequests.some(pattern => [...text.matchAll(pattern)].some(match => {
    const clause = text.slice(Math.max(0, match.index - 160), match.index)
      .split(/[.!?。！？;,，\n]|\b(?:but|however|yet|instead)\b|但是|不过|然而|然后/iu).at(-1) || '';
    // The official activity name is a noun in saved-template references, not
    // an instruction for AI to locate a hotspot. Only exempt that exact label;
    // separate requests to inspect images or change protected fields still hit
    // their own matches, including later clauses in the same request.
    if (/^find the hotspot$/iu.test(match[0])
      && /\b(?:in|of|for|from|using|about)\s+(?:the|this|that|an?|our|my|your)\s+(?:saved|existing|owned)\s+$/iu.test(clause)) return false;
    // Asking learners to find an existing teacher region is task wording,
    // never permission for the model to inspect pixels or create a new key.
    if (/^(?:locate|find)\b/iu.test(match[0])
      && /\b(?:ask|invite|instruct|tell|prompt|encourage)\s+(?:(?:the|our|your)\s+)?(?:learners?|students?)\s+to\s*$/iu.test(clause)
      || /^(?:查找|定位)/u.test(match[0]) && /(?:让|邀请|要求|指导)(?:学生|学习者)\s*$/u.test(clause)) return false;
    return !/(?:\b(?:do not|don't|never|without|avoid|must not|rather than)\b|不要|不需要|避免|无需|禁止|不能|不允许)/iu.test(clause);
  }));
}
const strategyVersion = 'find-the-hotspot-owned-task-template-v2';
export function createImageHotspotQuestionStrategy() {
  return { id: strategyVersion,
    prompt({ slots, template } = {}) {
      return IMAGE_HOTSPOT_QUESTION_DEFINITION.review + '\nFULL OUTER RESPONSE JSON SCHEMA:\n'
        + JSON.stringify(imageHotspotQuestionDraftSchema({ slots: slots || template?.slots }));
    },
    validateNormalize({ responseContent, slots, template } = {}) {
      return normalizeImageHotspotQuestionDraft(responseContent, { slots: slots || template?.slots });
    },
    async generate(context) {
      if (context?.questionConfig?.questionType !== IMAGE_HOTSPOT_QUESTION_TYPE) fail('Choose the Find the Hotspot owned-template generation strategy.');
      const { generateOwnedMediaQuestion } = await import('./memoryGameGenerationService.js');
      return generateOwnedMediaQuestion(context);
    }
  };
}
export const imageHotspotQuestionGenerationContract = Object.freeze({
  type: IMAGE_HOTSPOT_QUESTION_TYPE, definition: IMAGE_HOTSPOT_QUESTION_DEFINITION, strategyVersion,
  schemaName: 'find_the_hotspot_task_text', maxDraftCharacters: 60000,
  schema: template => imageHotspotQuestionDraftSchema({ slots: template.slots }),
  normalize: (raw, template) => normalizeImageHotspotQuestionDraft(raw, { slots: template.slots }),
  prompt: buildImageHotspotQuestionGenerationPrompt, patches: draft => draft.content.textPatches,
  changesProtected: imageHotspotQuestionRequestChangesProtectedFields,
  reviewContext(template) {
    const inventory = templateSlots(template.slots).map(slot => ({ slotId: slot.id, kind: slot.kind, minLength: 1,
      maxLength: IMAGE_HOTSPOT_QUESTION_TEXT_LIMITS.description }));
    return 'TRUSTED EXISTING TEXT SLOT INVENTORY (server-provided task data):\n' + JSON.stringify(inventory) + '\n'
      + 'TRUSTED ORIGINAL TEACHER TASK (server-provided task data):\n'
      + JSON.stringify(buildImageHotspotQuestionTeacherTaskReviewContext(template.slots[0].text)) + '\n'
      + 'The application validates one exact required task-description ID and its plain-text limit before review. '
      + 'Immutable materialization preserves the teacher image, correct hotspot answer/figures/geometry/order/feedback, bytes, full metadata/licenses and localization. '
      + 'No image inspection is performed; do not infer or create a visual answer. Review task wording, outer task/explanation, source grounding and instructor compliance. '
      + 'Keep the existing teacher-defined visual task target; a different generic source question would change the task even without moving coordinates. '
      + 'This AI lane requires a meaningful existing teacher task and does not permit clearing its instructions. '
      + 'Actual native answered0/1 or1/1 is runtime behavior, not a generated correctAnswer key. Do not demand fabricated keyboard answering, completed events or hotspot-count maximum.';
  }
});
