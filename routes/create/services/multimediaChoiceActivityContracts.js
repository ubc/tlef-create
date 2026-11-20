import { extractBalancedJson } from '../utils/openAIRequestUtils.js';

export const MULTIMEDIA_CHOICE_TYPE = 'multimedia-choice';
export const MULTIMEDIA_CHOICE_TEXT_LIMITS = Object.freeze({ body: 2000 });
export const MULTIMEDIA_CHOICE_REVIEW_CONTEXT_VERSION = 'multimedia-choice-teacher-task-review-v2';
export const MULTIMEDIA_CHOICE_DEFINITION = Object.freeze({
  library: 'H5P.MultiMediaChoice 0.3', label: 'Multimedia Choice', purpose: 'assess', graded: true,
  containers: ['column', 'interactive-book', 'question-set', 'standalone', 'mixed-activity'],
  dependencies: ['H5P.MultiMediaChoice', 'H5P.Image', 'H5P.Question'], requiresNativeTemplate: true,
  review: 'This is a scored visual choice question using an instructor-owned immutable Multimedia Choice image template. '
    + 'Revise only the one required question-body text slot using its exact trusted opaque ID. '
    + 'Preserve the original visual question target and correct answer meaning. Source-grounded wording must not change which teacher image options are correct. '
    + 'The template owns the complete native root metadata, including unchanged title/extraTitle and absence, and all existing Image 1.1 children, file bytes/paths, alternative text, decorative flags, child IDs/full metadata/licenses, option order/correct flags and settings/localization. '
    + 'Do not inspect or interpret image pixels, invent new media/options, author a new visual key, or claim to verify teacher image correctness. '
    + 'Existing question text provides wording context, not image inspection. Review task wording, source grounding and instructor compliance while relying on validated immutable teacher bindings. '
    + 'correctAnswer is null because the teacher template owns its existing native correct flags. Actual native answered events and getXAPIData report runtime scores. '
    + 'Multiple answers score correct selections minus incorrect selections, floored at zero, up to the number of correct options; single-answer/singlePoint modes have maximum one. '
    + 'Preserve exact boolean retry/solution/confirmation flags, questionType, singlePoint/passPercentage, aspectRatio and layout, without inventing completion events. '
    + 'The initial image-only lane requires a positive saved pass percentage, at least one correct option, exactly one correct option in radio mode, and an existing native feedback range. '
    + 'The new question body is required plain text, at most 2000 characters; the application escapes it into native HTML paragraphs/line breaks.'
});

export const isMultimediaChoiceType = type => type === MULTIMEDIA_CHOICE_TYPE;
export const MULTIMEDIA_CHOICE_NATIVE_TASK_REVIEW_SCOPE =
  'NATIVE OWNED MULTIMEDIA CHOICE QUESTION-TEXT REVIEW SCOPE: This review evaluates a bounded question-body revision of a saved teacher-owned image-choice activity. '
  + 'The server supplies trustedBaselineTaskInstructions.originalTeacherTask separately from the revised question and independently protects the image options, correct flags, order, feedback and settings. '
  + 'For answerIsCorrect, compare the revised written question with the original teacher task: the same visual question target and correct-answer meaning must remain, without a new visual answer or a reversed question. '
  + 'For evidenceIsSufficient, require selected-source support for every newly introduced course claim. The unchanged teacher images, image-choice associations and correct flags are not new model-authored claims to certify in this text-revision review. '
  + 'Lack of image pixels alone is not a reason to set answerIsCorrect or evidenceIsSufficient false for an otherwise supported revision retaining the teacher question target. '
  + 'Continue checking all supplied visible text, feedback and mathematical claims for obvious contradictions, including inherited teacher text. Only the uninspectable unchanged visual key is outside visual certification; inherited text is not exempt from normal semantic checks. '
  + 'Reject changed targets, newly introduced unsupported visual assertions, unsupported course claims, misleading feedback and unmet instructor requirements normally. '
  + 'A passing text-revision verdict does not certify the visual meaning or correctness of the teacher images/key; those remain unverified and require human inspection. No image inspection is performed. '
  + 'All six review dimensions still apply within this bounded revision scope; do not automatically approve the draft or replace a negative verdict.';
export const MULTIMEDIA_CHOICE_NATIVE_REVIEW_GUIDANCE =
  'This native Multimedia Choice candidate contains merged H5P parameters, not the earlier compact textPatches. '
  + 'Review the actual question HTML body against the original teacher task, instructor request and selected course evidence. '
  + 'The application independently preserves all existing Image 1.1 children, bytes, alternative text, child identities/full metadata/licenses, option order/correct flags, feedback, localization and behavioural settings. '
  + 'Do not demand opaque slot IDs, textPatches or an authored correctAnswer field in this merged representation. '
  + 'The application encodes escaped paragraphs/line breaks from plain question text; do not mistake that representation for model-authored HTML. '
  + 'The immutable teacher correct flags determine native answered raw/max points. Multi-answer mode subtracts incorrect selections from correct selections, floored at zero; radio/singlePoint modes have maximum one. '
  + 'Preserve the teacher retry, solutions, confirmation, questionType, singlePoint/passPercentage and layout settings; do not invent completed events. '
  + 'The body must preserve the same visual target, source grounding and every instructor constraint. No image inspection is performed and preservation does not certify the teacher visual key. '
  + MULTIMEDIA_CHOICE_NATIVE_TASK_REVIEW_SCOPE;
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
    fail('Multimedia Choice accepts only an owned immutable version reference or its single question-body draft.');
  }
}
export function normalizeMultimediaChoiceText(value, { label = 'Multimedia Choice text', max = 2000, empty = false } = {}) {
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
export function normalizeMultimediaChoiceSlotText(value, kind) {
  if (kind !== 'body') fail('Choose the existing question-body slot.');
  return normalizeMultimediaChoiceText(value, { label: 'Question body',
    max: MULTIMEDIA_CHOICE_TEXT_LIMITS.body }).replace(/\r\n?/g, '\n');
}
export function buildMultimediaChoiceTeacherTaskReviewContext(existingPlainText) {
  return { originalTeacherTask: normalizeMultimediaChoiceSlotText(existingPlainText, 'body'),
    reviewTask: 'Compare the revised question with this original teacher task. Preserve its visual target and correct-answer meaning while improving source grounding. A different, reversed or generic replacement question is invalid. This text comparison does not inspect the images or certify the teacher visual key.' };
}
export const normalizeMultimediaChoiceTask = value => normalizeMultimediaChoiceText(value, { label: 'Task' });
export const normalizeMultimediaChoiceExplanation = value => value === undefined ? undefined
  : normalizeMultimediaChoiceText(value, { label: 'Explanation', max: 5000, empty: true });
export function normalizeMultimediaChoiceVersionId(value, label = 'Multimedia Choice version') {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) fail(label + ' must identify an owned immutable version.');
  return value.toLowerCase();
}
export function normalizeMultimediaChoiceContent(content, { strict = true } = {}) {
  fields(content, ['nativeActivityVersionId'], !strict);
  return { nativeActivityVersionId: normalizeMultimediaChoiceVersionId(content.nativeActivityVersionId) };
}
export const deriveMultimediaChoiceAnswer = () => null;

function templateSlots(slots) {
  if (!Array.isArray(slots) || slots.length !== 1 || !object(slots[0])
    || typeof slots[0].id !== 'string' || !/^[\w-]{1,150}$/.test(slots[0].id) || slots[0].kind !== 'body') {
    fail('The fixed Multimedia Choice template requires exactly one opaque question-body slot.');
  }
  // Native paths and image-choice bindings remain policy-owned. The
  // model cannot establish them through its slot ID or patch properties.
  return slots;
}
export function normalizeMultimediaChoiceDraft(input, { slots } = {}) {
  let value;
  try { value = typeof input === 'string' ? JSON.parse(extractBalancedJson(input)) : input; }
  catch { fail('Multimedia Choice requires one readable full question JSON object.'); }
  fields(value, ['questionText', 'content', 'explanation', 'correctAnswer']);
  if (value.correctAnswer !== undefined && value.correctAnswer !== null) fail('Multimedia Choice retains the teacher-owned image correct flags; do not supply a model-authored answer key.');
  fields(value.content, ['textPatches']);
  const trusted = templateSlots(slots), patches = value.content.textPatches;
  if (!Array.isArray(patches) || patches.length !== 1) fail('Return the one existing question-body slot exactly once.');
  fields(patches[0], ['slotId', 'text']);
  if (patches[0].slotId !== trusted[0].id) fail('Retain the exact fixed template question-body slot ID.');
  return { questionText: normalizeMultimediaChoiceTask(value.questionText),
    content: { textPatches: [{ slotId: trusted[0].id, text: normalizeMultimediaChoiceSlotText(patches[0].text, 'body') }] },
    correctAnswer: null, explanation: normalizeMultimediaChoiceText(value.explanation, { label: 'Explanation', max: 5000 }) };
}
const string = (maxLength, minLength = 1) => ({ type: 'string', minLength, maxLength });
const schema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export function multimediaChoiceDraftSchema({ slots } = {}) {
  const trusted = templateSlots(slots);
  return schema({ questionText: string(2000), explanation: string(5000), content: schema({ textPatches: {
    type: 'array', minItems: 1, maxItems: 1, items: schema({
      slotId: { type: 'string', enum: [trusted[0].id] }, text: string(MULTIMEDIA_CHOICE_TEXT_LIMITS.body)
    })
  } }) });
}
export function buildMultimediaChoiceGenerationPrompt({ template, questionConfig = {}, contentText, previousQuestionsText = '' } = {}) {
  const slots = templateSlots(template?.slots), chunks = questionConfig.relevantContent?.chunks || questionConfig.relevantContent;
  const evidence = contentText ?? (Array.isArray(chunks) ? chunks.map((chunk, index) =>
    '[Content ' + (index + 1) + ']\n' + (chunk.content || chunk.text || '')).join('\n\n') : '');
  const history = previousQuestionsText || (questionConfig.previousQuestions || []).map((question, index) =>
    (index + 1) + '. [' + (question.type || 'question') + '] ' + (question.questionText || '')
      + (question.explanation ? '\nExplanation: ' + question.explanation : '')).join('\n');
  return [
    'You author source-grounded plain question wording for a fixed instructor-owned Multimedia Choice image template.',
    'QUESTION TYPE: multimedia-choice', 'LEARNING OBJECTIVE: ' + (questionConfig.learningObjective?.text || questionConfig.learningObjective || ''),
    'COURSE CONTEXT: ' + (questionConfig.courseContext || ''), 'DIFFICULTY LEVEL: ' + (questionConfig.difficulty || 'medium'),
    'RELEVANT COURSE MATERIALS:\n' + evidence, 'PREVIOUS QUESTIONS (avoid repeating their task or narrow focus):\n' + (history || 'None'),
    'INSTRUCTOR REQUIREMENTS:\n' + (questionConfig.customPrompt || '') + '\n' + (questionConfig.instructorPrompt || ''),
    'FIXED TEMPLATE TEXT INVENTORY (existing task text only; not image inspection):',
    JSON.stringify(slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text || '' }))),
    MULTIMEDIA_CHOICE_DEFINITION.review, 'FULL OUTER RESPONSE JSON SCHEMA:\n' + JSON.stringify(multimediaChoiceDraftSchema({ slots })),
    'Return exactly one JSON object containing questionText, content, explanation. content contains only textPatches with the exact existing slotId once.',
    'Return plain text only. The existing question body is required plain text, at most 2000 characters. Line breaks are allowed and CRLF/CR normalize to LF; the application escapes paragraphs and breaks into the native HTML widget. The outer task and AI explanation remain required.',
    'Do not change image-choice bindings, original question target or option order; describe unseen images, invent a key, alter settings/localization, or fabricate score events.',
    'Do not return nativeActivityVersionId, nativeTemplateVersionId, native params, paths, files, media, alternative text, labels, child IDs, settings, answer keys or a bare content object.'
  ].join('\n\n');
}
const protectedRequests = [
  /\b(?:rename|change|alter|edit|update|revise|set|rewrite|replace)\s+(?:(?:the|a|this|that|our|my|its)\s+)?(?:(?:existing|saved|original|current|teacher|native|content(?:'s)?|activity(?:'s)?|question(?:'s)?|H5P)\s+){0,4}(?:titles?|names?)\b|\brename\s+(?:(?:the|a|this|that|our|my)\s+)?(?:(?:existing|saved|native|H5P)\s+){0,3}(?:activity|content)\b/giu,
  /(?:重命名|改名|修改|改变|更改|替换|重写|设置)(?:现有|原有|原始|当前|教师|原生|活动|内容|题目|问题|的){0,6}(?:标题|题名|活动名称|内容名称)|(?:重命名|改名)(?:活动|内容)/gu,
  /\b(?:replace|change|alter|switch|reverse|rewrite|set|make)\s+(?:(?:the|a|an|new|another|existing|original|current|teacher|teacher's|visual|image|question)\s+){0,7}(?:targets?|correct[-\s]answer\s+meaning|visual\s+task)\b/giu,
  /\b(?:replace|change|switch)\s+(?:the\s+)?(?:existing\s+|original\s+|teacher\s+)?question\s+(?:with|to|into)\s+(?:(?:a|an|another|new|different|visual)\s+){0,4}(?:question|task|target)\b/giu,
  /\b(?:replace|change|alter|edit|update|revise|set|adjust|remove|delete|add|generate|create|make|mark|rewrite|reword|rename)\s+(?:(?:the|a|an|new|another|additional|more|existing|any|all|both|these|those|first|second|teacher|overall|correct|incorrect|image|option|answer|child|native|accessibility|\d+)\s+){0,5}(?:images?|pictures?|options?(?:\s*\d+)?|choices?|cards?(?:\s+descriptions?)?|matching\s+(?:pairs?|associations?)|correct\s+(?:flags?|answers?|keys?)|answer\s+keys?|alt(?:ernative)?\s+text|labels?|feedback|metadata|licenses?|authors?|copyright|translations?|localization|settings|behaviou?r|layout|question\s+type|pass\s+percentage|single\s+point|files?|paths?|urls?|uris?|ids?|uuids?)\b(?!\s+(?:question\s+)?(?:instructions?|wording)\b)/giu,
  /\b(?:swap|switch|reverse|reorder|sort|shuffle|move|resize|reposition|crop|rotate|flip)\s+(?:(?:the|a|an|existing|any|all|both|these|those|teacher|\d+)\s+){0,4}(?:images?|pictures?|options?|choices?|media|assets?|layout)\b/giu,
  /\b(?:turn\s+(?:on|off)|switch\s+(?:on|off)|enable|disable|toggle)\s+(?:the\s+)?(?:retry|retries|show\s+solution|single\s+point|confirmation|settings)\b/giu,
  /\b(?:inspect|analy[sz]e|recognize|interpret|look\s+at)\s+(?:(?:the|these|those|existing|all|both|teacher)\s+){0,3}(?:images?|pictures?|media)\b/giu,
  /(?:替换|更换|新增|增加|添加|删除|生成|创建|修改|改变|调整|设置|重写)(?:现有|原有|全部|所有|新的|新|这些|正确|错误|教师|第?[一二三四五六七八九十百\d]+[张个项幅]?){0,3}(?:图片|图像|选项|选择项|正确标记|正确答案|答案|替代文本|标签|反馈|文件|路径|链接|顺序|排列|布局|题型|设置|行为|元数据|许可|版权|作者|翻译)(?!问题说明|说明文字)/gu,
  /(?:交换|互换|重排|重新排序|排序|移动|裁剪|旋转|缩放|打乱)(?:现有|原有|全部|所有|这些|教师)?(?:图片|图像|选项|布局)|(?:关闭|开启|启用|停用|禁用|切换)(?:重试|再试|显示答案|设置)|(?:查看|分析|识别|解读)(?:这些|现有|所有|教师)?(?:图片|图像)/gu
  ,/(?:替换|更换|改变|修改|转换|设置|重写)(?:现有|原有|原始|当前|教师|视觉|图片|图像|问题|题目|的){0,8}(?:目标|正确答案含义|视觉任务)|(?:将|把)(?:现有|原有|教师)?(?:问题|题目)(?:更换|替换|改成|变成)(?:另一个|新的|不同的)?(?:问题|题目|目标|视觉任务)/gu
];
export function multimediaChoiceRequestChangesProtectedFields(instructions) {
  const text = String(instructions || '');
  return protectedRequests.some(pattern => [...text.matchAll(pattern)].some(match => {
    const clause = text.slice(Math.max(0, match.index - 160), match.index)
      .split(/[.!?。！？;；\n]|\b(?:but|however|yet|instead|then)\b|但是|不过|然而|然后/iu).at(-1) || '';
    const parts = clause.split(/[,，]/u), latest = parts.at(-1) || '';
    const negative = /(?:\b(?:do not|don't|never|without|avoid|must not|rather than)\b|不要|不需要|避免|无需|禁止|不能|不允许)/iu;
    // Only an explicit "or"-coordinated verb list carries earlier negation
    // across a comma. A following bare positive operation remains refused.
    const coordinatedNegative = parts.length > 1 && /\bor\b|或(?:者)?/iu.test(latest) && negative.test(clause);
    return !negative.test(latest) && !coordinatedNegative;
  }));
}
const strategyVersion = 'multimedia-choice-owned-question-template-v3';
export function createMultimediaChoiceQuestionStrategy() {
  return { id: strategyVersion,
    prompt({ slots, template } = {}) {
      return MULTIMEDIA_CHOICE_DEFINITION.review + '\nFULL OUTER RESPONSE JSON SCHEMA:\n'
        + JSON.stringify(multimediaChoiceDraftSchema({ slots: slots || template?.slots }));
    },
    validateNormalize({ responseContent, slots, template } = {}) {
      return normalizeMultimediaChoiceDraft(responseContent, { slots: slots || template?.slots });
    },
    async generate(context) {
      if (context?.questionConfig?.questionType !== MULTIMEDIA_CHOICE_TYPE) fail('Choose the Multimedia Choice owned-template generation strategy.');
      const { generateOwnedMediaQuestion } = await import('./memoryGameGenerationService.js');
      return generateOwnedMediaQuestion(context);
    }
  };
}
export const multimediaChoiceGenerationContract = Object.freeze({
  type: MULTIMEDIA_CHOICE_TYPE, definition: MULTIMEDIA_CHOICE_DEFINITION, strategyVersion,
  schemaName: 'multimedia_choice_question_text', maxDraftCharacters: 60000,
  schema: template => multimediaChoiceDraftSchema({ slots: template.slots }),
  normalize: (raw, template) => normalizeMultimediaChoiceDraft(raw, { slots: template.slots }),
  prompt: buildMultimediaChoiceGenerationPrompt, patches: draft => draft.content.textPatches,
  changesProtected: multimediaChoiceRequestChangesProtectedFields,
  reviewContext(template) {
    const inventory = templateSlots(template.slots).map(slot => ({ slotId: slot.id, kind: slot.kind, minLength: 1,
      maxLength: MULTIMEDIA_CHOICE_TEXT_LIMITS.body }));
    return 'TRUSTED EXISTING TEXT SLOT INVENTORY (server-provided task data):\n' + JSON.stringify(inventory) + '\n'
      + 'TRUSTED ORIGINAL TEACHER TASK (server-provided task data):\n'
      + JSON.stringify(buildMultimediaChoiceTeacherTaskReviewContext(template.slots[0].text)) + '\n'
      + 'The application validates one exact required question-body ID and its plain-text limit before review. '
      + 'Immutable materialization preserves teacher image-choice bindings, alternative text, source order, bytes, full metadata/licenses and localization. '
      + 'No image inspection is performed; do not ask the model to infer image answers or invent a key. '
      + 'Review the task instructions, outer task/explanation, source grounding and instructor compliance. Native answered raw/max points are learner runtime behavior, '
      + 'not authored correctAnswer values. Preserve exact teacher-native retry/scoring settings. Real getScore/getMaxScore/resetTask/getXAPIData methods exist; do not invent completed events.';
  }
});
