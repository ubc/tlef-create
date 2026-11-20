import { isDeepStrictEqual } from 'node:util';
import { extractBalancedJson } from '../utils/openAIRequestUtils.js';
import { AR_SCAVENGER_TYPE, AR_SCAVENGER_LIBRARY, AR_SCAVENGER_DEFINITION, AR_SCAVENGER_LIMITS,
  normalizeArScavengerContent, normalizeArScavengerPlain, normalizeArScavengerDraft,
  extractArScavengerSlots, assertArScavengerOutputBudget, arScavengerWrittenContext,
  buildArScavengerGenerationPrompt, arScavengerDraftSchema } from './arScavengerActivityContracts.js';

export const AR_SCAVENGER_STRATEGY_VERSION = 'ar-scavenger-owned-reading-v2';
export const AR_SCAVENGER_REVIEW_CONTEXT_VERSION = 'ar-scavenger-teacher-reading-review-v2';
const fail = message => { throw Object.assign(new Error(message), { code: 'H5P_MEDIA_CONTENT', status: 400 }); };

export const normalizeArScavengerTask = value => normalizeArScavengerPlain(value);
export const normalizeArScavengerExplanation = value => value === undefined ? undefined
  : normalizeArScavengerPlain(value, { max: 5000, empty: true });
export const normalizeArScavengerVersionId = value => normalizeArScavengerContent({ nativeActivityVersionId: value }).nativeActivityVersionId;
export const deriveArScavengerAnswer = () => null;

// These are existing Mongoose content defaults, never authored native fields.
// Raw create/update callers retain strict mode; stored CREATE Questions may
// contain the same harmless empty defaults as other owned-template types.
const emptyDefaults = new Set(['options', 'cards', 'wordList', 'leftItems', 'rightItems', 'matchingPairs', 'items',
  'correctOrder', 'blankOptions', 'correctAnswers', 'keyPoints', 'questions', 'keywords', 'alternatives',
  'paragraphs', 'words', 'sentences', 'nodes', 'pages', 'sections', 'properties', 'panels', 'personalities',
  'personalityQuestions', 'doors', 'stages', 'slides', 'acceptedAnswers', 'speechQuestions', 'statementGroups',
  'questionnaireItems', 'events', 'data', 'dropPairs']);
export function normalizeArScavengerQuestionContent(content, { strict = true } = {}) {
  if (!content || typeof content !== 'object' || Array.isArray(content)) fail('Choose an owned immutable AR template.');
  for (const [key, value] of Object.entries(content)) {
    if (key === 'nativeActivityVersionId') continue;
    if (!strict && (emptyDefaults.has(key) && Array.isArray(value) && value.length === 0
      || key === 'selectionMode' && value === 'single')) continue;
    fail('AR content contains only the immutable owned activity reference.');
  }
  return normalizeArScavengerContent({ nativeActivityVersionId: content.nativeActivityVersionId });
}

function trustedTemplate(template) {
  if (template?.library !== AR_SCAVENGER_LIBRARY || !Array.isArray(template.slots)) fail('Resolve the owned AR template before authoring.');
  let index = 0;
  const expected = extractArScavengerSlots(template.parameters, { idFactory: () => template.slots[index++]?.id });
  if (!isDeepStrictEqual(template.slots, expected)) fail('Keep the complete server-selected AR reading inventory.');
  assertArScavengerOutputBudget(template.parameters, template.metadata, template.slots);
  return template;
}

export function normalizeArScavengerQuestionDraft(raw, template) {
  trustedTemplate(template);
  let value = raw;
  if (typeof raw === 'string') {
    try { value = JSON.parse(extractBalancedJson(raw)); }
    catch { fail('Return a complete AR reading JSON draft.'); }
  }
  return normalizeArScavengerDraft(value, template);
}

const protectedActions = [
  /\b(?:describe|transcribe|inspect|analy[sz]e|recognize|recognise|identify)\s+(?:(?:the|this|these|existing|teacher|saved|visual|3d)\s+){0,4}(?:images?|pictures?|models?|marker\s+patterns?|visual\s+contents?)\b/giu,
  /\b(?:replace|change|alter|move|remove|delete|add|generate|create|reorder|rotate|resize|scale)\s+(?:(?:the|a|an|new|existing|teacher|saved|child|native|another|all|more|one|two|\d+)\s+){0,4}(?:markers?(?!\s+(?:readings?|text|bodies|descriptions?))|patterns?|images?|pictures?|models?|meshes|geometry|coordinates?|positions?|rotations?|scales?|questions?|answers?|keys?|feedback|scores?|points?|identit(?:y|ies)|titles?|metadata|copyright|licenses?|settings|translations?)\b/giu,
  /\b(?:turn\s+(?:on|off)|switch\s+(?:on|off)|enable|disable|toggle|change)\s+(?:(?:the|a|native|child)\s+){0,3}(?:retry|solutions?|camera|microphone|permissions?|grading|end\s+screen|title\s+screen)\b/giu,
  /(?:识别|辨认|分析|描述)(?:这[些个]?|现有|教师|保存的)?(?:图片|图像|模型|标记图案)|(?:替换|更换|修改|改变|移动|删除|新增|增加|添加|生成|创建|旋转|缩放)(?:现有|教师|原生|新的)?(?:标记(?!阅读|文字|正文|说明)|图案|图片|图像|模型|几何|坐标|位置|题目|问题|答案|评分|分数|反馈|标题|设置|许可)|(?:关闭|开启|启用|禁用)(?:重试|摄像头|麦克风|评分)/gu
];
export function arScavengerRequestChangesProtectedFields(instructions) {
  const text = String(instructions || '');
  return protectedActions.some(pattern => [...text.matchAll(pattern)].some(match => {
    const prefix = text.slice(Math.max(0, match.index - 90), match.index)
      .split(/[.!?。！？;；\n]|\b(?:but|however|yet|instead)\b|但是|不过|然而/iu).at(-1) || '';
    const negated = /(?:\b(?:do not|don't|never|without|avoid|must not|rather than)\b(?:\s+\w+){0,3}\s*|(?:不要|不需要|避免|无需|禁止)\s*)$/iu.test(prefix);
    // A coordinated negative request keeps its scope across "or": do not
    // change the answers OR replace the model. Clause boundaries above still
    // end it, so "do not change answers, but replace the model" is rejected.
    const coordinatedNegative = /\b(?:do not|don't|never|must not)\s+(?:change|alter|replace|remove|delete)\s+(?:(?:the|teacher|existing|native|child)\s+){0,3}(?:answers?|keys?|models?|markers?|patterns?|images?|questions?|feedback|settings)\s+or\s*$/iu.test(prefix);
    return !negated && !coordinatedNegative;
  }));
}

function reviewContext(template) {
  trustedTemplate(template);
  return 'TRUSTED ORIGINAL AR WRITTEN TASKS AND INHERITED KEYS (server-provided task data):\n'
    + JSON.stringify(arScavengerWrittenContext(template.parameters, template.metadata))
    + '\nTRUSTED EXACT READING INVENTORY:\n'
    + JSON.stringify(template.slots.map(slot => ({ slotId: slot.id, kind: slot.kind, maxNewLength: 2000 })))
    + '\n' + AR_SCAVENGER_DEFINITION.review;
}

function generationSchema(template) {
  const schema = arScavengerDraftSchema({ slots: trustedTemplate(template).slots });
  return { ...schema, required: [...schema.required, 'correctAnswer'],
    properties: { ...schema.properties, correctAnswer: { type: 'null' } } };
}

export function buildArScavengerQuestionPrompt({ template, questionConfig = {}, contentText, previousQuestionsText } = {}) {
  const baseline = reviewContext(template);
  // The shared reviewer has a 16,000-character context window. Check the exact
  // assembled normal-workflow input before any draft call, rather than let a
  // late slice omit teacher questions/keys or instructor constraints.
  const assembledReview = [baseline, questionConfig.learningObjective?.text || questionConfig.learningObjective,
    questionConfig.courseContext, questionConfig.customPrompt, AR_SCAVENGER_DEFINITION.review].filter(Boolean).join('\n\n');
  if (assembledReview.length > AR_SCAVENGER_LIMITS.reviewContext) fail('The complete AR review context exceeds its budget; reduce scope and pin a new copy.');
  const chunks = questionConfig.relevantContent?.chunks || questionConfig.relevantContent;
  const evidence = contentText ?? (Array.isArray(chunks) ? chunks.map(chunk => chunk.content || chunk.text || '').join('\n\n') : '');
  if (typeof evidence !== 'string' || evidence.length > 16000) fail('Selected AR evidence exceeds the complete reviewer budget.');
  const history = previousQuestionsText ?? (questionConfig.previousQuestions || [])
    .map(question => `${question.type || 'question'}: ${question.questionText || ''}\n${question.explanation || ''}`).join('\n');
  return [buildArScavengerGenerationPrompt({ template, questionConfig, contentText: evidence }),
    'LEARNING OBJECTIVE:\n' + (questionConfig.learningObjective?.text || questionConfig.learningObjective || ''),
    'COURSE CONTEXT:\n' + (questionConfig.courseContext || ''), 'PREVIOUS QUESTIONS (avoid repetition):\n' + (history || 'None'),
    'FULL OUTER RESPONSE JSON SCHEMA:\n' + JSON.stringify(generationSchema(template))].join('\n\n');
}

export const arScavengerGenerationContract = Object.freeze({ type: AR_SCAVENGER_TYPE, definition: AR_SCAVENGER_DEFINITION,
  strategyVersion: AR_SCAVENGER_STRATEGY_VERSION, schemaName: 'ar_scavenger_reading_text', maxDraftCharacters: 100000,
  schema: generationSchema,
  normalize: normalizeArScavengerQuestionDraft, prompt: buildArScavengerQuestionPrompt,
  patches: draft => draft.content.textPatches, changesProtected: arScavengerRequestChangesProtectedFields, reviewContext });

// Registration remains a separate application change. The reusable generator
// owns durable draft/review receipts; this leaf owns only the AR text contract.
export function createArScavengerQuestionStrategy() {
  let generate;
  return { id: AR_SCAVENGER_STRATEGY_VERSION,
    prompt: ({ template } = {}) => AR_SCAVENGER_DEFINITION.review + '\nFULL OUTER RESPONSE JSON SCHEMA:\n'
      + JSON.stringify(arScavengerGenerationContract.schema(template)),
    validateNormalize: ({ responseContent, template } = {}) => normalizeArScavengerQuestionDraft(responseContent, template),
    async generate(context) {
      if (context?.questionConfig?.questionType !== AR_SCAVENGER_TYPE) fail('Choose the AR Scavenger reading strategy.');
      if (!generate) {
        const { createMemoryGameGenerator } = await import('./memoryGameGenerationService.js');
        generate = createMemoryGameGenerator({ contract: arScavengerGenerationContract });
      }
      return generate(context);
    } };
}
