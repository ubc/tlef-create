import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { parseDocument } from 'htmlparser2';

export const AR_SCAVENGER_LIBRARY = 'H5P.ARScavenger 1.4';
export const AR_SCAVENGER_TYPE = 'ar-scavenger';
export const AR_SCAVENGER_LIMITS = Object.freeze({ body: 2000, aggregate: 12000,
  writtenContext: 12000, reviewContext: 16000, reviewEnvelope: 100000, markers: 100 });
export const AR_SCAVENGER_READING_REVIEW_SCOPE = 'This is a revision of existing AR readings, not a new learner-answer input. The outer questionText is activity guidance and explanation is teacher notes, not a new scored response task. CREATE correctAnswer:null is required and does not make AR ungraded. Scoring and any answers, rubrics and feedback remain in protected original native child tasks. Do not demand a new root answer, learner response field or rubric. Check the revised text against supplied evidence and inherited written questions, keys and feedback; reject contradictions, unsupported learner actions or invented assessment criteria. Judge required coverage in the combined actual reading patches, not merely in questionText or explanation. Appropriate absence of a new root answer or rubric is not itself a failure. All six false verdicts remain fatal; this text review does not certify native scoring, teacher keys or visual content.';
export const AR_SCAVENGER_DEFINITION = Object.freeze({ type: AR_SCAVENGER_TYPE,
  library: AR_SCAVENGER_LIBRARY, exactPatch: 1, label: 'AR Scavenger', purpose: 'support',
  scoringMode: 'source-native', requiresNativeTemplate: true,
  containers: ['standalone', 'mixed-activity'], accepted: true,
  review: 'Revise every server-selected existing enabled introduction/outro and marker-level AdvancedText reading. Preserve each original topic and every teacher marker, pattern, model and resource byte, geometry, native child question/answer/feedback, identity, title, metadata and setting. Author plain multiline text only; never native parameters, paths or keys. AI does not recognize markers, inspect images or models, infer spatial/visual meaning or certify teacher keys. Native root Quit answered grading, manual pending, zero maximum, Retry and saved state remain source-derived and require separate actual runtime evidence. All six false semantic verdicts are fatal. ' + AR_SCAVENGER_READING_REVIEW_SCOPE });
const fail = message => { throw Object.assign(new Error(message), { code: 'H5P_MEDIA_CONTENT', status: 400 }); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value || {}, key);
const wellFormed = value => Buffer.from(value, 'utf8').toString('utf8') === value;
const copy = value => structuredClone(value);
function fields(value, names) {
  if (!object(value) || Object.keys(value).some(key => !names.includes(key))) fail('Use exact AR reading fields.');
}
export function arScavengerPlainText(html) {
  if (typeof html !== 'string' || !wellFormed(html)) fail('Keep well-formed teacher HTML.');
  const block = new Set(['p', 'div', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'blockquote', 'tr', 'table', 'hr']);
  let out = '', inserted = false;
  const boundary = () => { if (out && !out.endsWith('\n')) { out += '\n'; inserted = true; } };
  function visit(node) {
    if (node.type === 'text') { out += node.data; inserted = false; return; }
    if (node.name === 'br') { out += '\n'; inserted = false; return; }
    if (block.has(node.name)) boundary();
    for (const child of node.children || []) visit(child);
    if (block.has(node.name)) boundary();
  }
  const nodes = parseDocument(html, { decodeEntities: true }).children;
  nodes.forEach(visit);
  if (block.has(nodes.at(-1)?.name) && inserted && out.endsWith('\n')) out = out.slice(0, -1);
  return out;
}
export function normalizeArScavengerPlain(value, { max = 2000, empty = false } = {}) {
  if (typeof value !== 'string' || !wellFormed(value) || value.length > max || !empty && !value.trim()
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)
    || /<\/?[a-z!][^>]*>/iu.test(value)
    || /(?:https?:|ftp:|mailto:|www\.|javascript:|data:|vbscript:|file:|blob:)/iu.test(value)) fail('Use well-formed plain reading text without authored HTML or URLs.');
  const out = value.trim().normalize('NFC');
  if (out.length > max) fail('Reading exceeds its NFC length limit.');
  return out;
}
export function normalizeArScavengerSlotText(value, { originalText } = {}) {
  if (typeof value === 'string' && value === originalText) return value;
  return normalizeArScavengerPlain(value);
}
export function normalizeArScavengerContent(content) {
  fields(content, ['nativeActivityVersionId']);
  if (typeof content.nativeActivityVersionId !== 'string' || !/^[a-f\d]{24}$/iu.test(content.nativeActivityVersionId)) fail('Choose an owned immutable AR template.');
  return { nativeActivityVersionId: content.nativeActivityVersionId.toLowerCase() };
}
export function extractArScavengerSlots(parameters, { idFactory = randomUUID } = {}) {
  if (!object(parameters) || !Array.isArray(parameters.markers)) fail('Use the native flattened marker list.');
  const slots = [];
  const add = (kind, path, raw, label) => {
    if (raw === undefined || raw === null || raw === '') return;
    const text = arScavengerPlainText(raw);
    if (!text.trim()) return;
    slots.push({ id: idFactory(), kind, path, text, label, maxLength: 2000 });
  };
  if (parameters.showTitleScreen === true) add('introduction', ['titleScreen', 'titleScreenIntroduction'], parameters.titleScreen?.titleScreenIntroduction, 'Start introduction');
  parameters.markers.forEach((marker, index) => {
    const child = marker?.interaction?.interaction;
    if (marker?.actionType === 'h5p' && child?.library === 'H5P.AdvancedText 1.1') {
      add('body', ['markers', index, 'interaction', 'interaction', 'params', 'text'], child.params?.text, `Marker ${index + 1} reading`);
    }
  });
  if (parameters.showEndScreen === true) add('outro', ['endScreen', 'endScreenOutro'], parameters.endScreen?.endScreenOutro, 'End outro');
  if (!slots.length || slots.some(s => typeof s.id !== 'string' || !/^[\w-]{1,150}$/u.test(s.id)) || new Set(slots.map(s => s.id)).size !== slots.length) fail('Keep at least one useful existing enabled AR reading and unique trusted slot IDs.');
  if (slots.reduce((n, s) => n + s.text.length, 0) > AR_SCAVENGER_LIMITS.aggregate) fail('Full original reading exceeds the separate AI aggregate budget.');
  return slots;
}
const put = (root, path, value) => { const parent = path.slice(0, -1).reduce((out, key) => out[key], root); parent[path.at(-1)] = value; };
const erase = (root, path) => { const parent = path.slice(0, -1).reduce((out, key) => out?.[key], root); if (parent) delete parent[path.at(-1)]; };
export function stripArScavengerWritableFields(parameters) {
  const out = copy(parameters);
  for (const slot of extractArScavengerSlots(parameters)) erase(out, slot.path);
  return out;
}
export function mergeArScavengerExactPatches(parameters, slots, patches) {
  let index = 0;
  const expected = extractArScavengerSlots(parameters, { idFactory: () => slots?.[index++]?.id });
  if (!isDeepStrictEqual(slots, expected) || !Array.isArray(patches) || patches.length !== expected.length) fail('Retain the complete trusted AR reading inventory.');
  const result = copy(parameters);
  let total = 0;
  patches.forEach((patch, index) => {
    fields(patch, ['slotId', 'text']);
    const slot = expected[index];
    if (patch.slotId !== slot.id || !own(patch, 'text')) fail('Use every exact existing slot once in trusted order.');
    const value = normalizeArScavengerSlotText(patch.text, { originalText: slot.text });
    if ((total += value.length) > AR_SCAVENGER_LIMITS.aggregate) fail('Full AR reading exceeds the aggregate budget.');
    if (value === slot.text) return;
    const escaped = value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\r\n', '\n').replaceAll('\r', '\n').replaceAll('\n', '<br />');
    put(result, slot.path, '<p>' + escaped + '</p>');
  });
  if (!isDeepStrictEqual(stripArScavengerWritableFields(parameters), stripArScavengerWritableFields(result))) fail('A reading patch changed protected teacher content.');
  if (JSON.stringify({ questionText: 'x'.repeat(2000), explanation: 'x'.repeat(5000), content: result }).length > AR_SCAVENGER_LIMITS.reviewEnvelope) fail('Full AR candidate exceeds the review envelope.');
  return result;
}
// Preserve inherited written keys/feedback in review. This is not source admission:
// installed semantics and native Save stability must validate every selected child.
const nonWritten = new Set(['metadata', 'copyright', 'subContentId', 'path', 'file', 'files', 'sources', 'poster', 'markerPattern', 'markerImage', 'model', 'geometry', 'a11y', 'l10n', 'mime', 'width', 'height', 'x', 'y', 'z']);
function written(value, key = '') {
  if (nonWritten.has(key)) return undefined;
  if (typeof value === 'string') return arScavengerPlainText(value);
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (Array.isArray(value)) return value.map(x => written(x)).filter(x => x !== undefined);
  if (object(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, written(v, k)]).filter(([, v]) => v !== undefined));
  return undefined;
}
export function arScavengerWrittenContext(parameters, metadata) {
  if (typeof metadata?.title !== 'string' || !metadata.title.trim()) fail('Supply the separate trusted root activity title.');
  const context = { trustedBaselineActivityTitle: metadata.title,
    originalIntroduction: parameters.titleScreen?.titleScreenIntroduction === undefined ? undefined : arScavengerPlainText(parameters.titleScreen.titleScreenIntroduction),
    originalOutro: parameters.endScreen?.endScreenOutro === undefined ? undefined : arScavengerPlainText(parameters.endScreen.endScreenOutro),
    showTitleScreen: parameters.showTitleScreen, showEndScreen: parameters.showEndScreen,
    markers: parameters.markers.map((marker, index) => ({ index, actionType: marker.actionType,
      ...(marker.actionType === 'h5p' && { library: marker.interaction?.interaction?.library,
        teacherTitle: marker.interaction?.interaction?.metadata?.title,
        originalWrittenTaskAndKeys: written(marker.interaction?.interaction?.params) }) })),
    originalOverallFeedback: written(parameters.endScreen?.overallFeedback), reviewTask: AR_SCAVENGER_DEFINITION.review };
  if (JSON.stringify(context).length > AR_SCAVENGER_LIMITS.writtenContext) fail('Full original AR written context exceeds its budget; never truncate inherited keys.');
  return context;
}
export function normalizeArScavengerDraft(value, { parameters, metadata, slots } = {}) {
  fields(value, ['questionText', 'explanation', 'content', 'correctAnswer']); fields(value.content, ['textPatches']);
  if (value.correctAnswer !== undefined && value.correctAnswer !== null) fail('Do not invent an AR answer key.');
  const questionText = normalizeArScavengerPlain(value.questionText);
  const explanation = value.explanation === undefined ? undefined : normalizeArScavengerPlain(value.explanation, { max: 5000, empty: true });
  arScavengerWrittenContext(parameters, metadata);
  mergeArScavengerExactPatches(parameters, slots, value.content.textPatches);
  return { questionText, explanation, correctAnswer: null, content: { textPatches: value.content.textPatches.map((p, i) => ({ slotId: p.slotId, text: normalizeArScavengerSlotText(p.text, { originalText: slots[i].text }) })) } };
}
export function buildArScavengerGenerationPrompt({ template, contentText = '', questionConfig = {} } = {}) {
  const { parameters, metadata, slots } = template;
  return [AR_SCAVENGER_DEFINITION.review, 'TRUSTED ORIGINAL TEACHER CONTEXT:\n' + JSON.stringify(arScavengerWrittenContext(parameters, metadata)),
    'SELECTED COURSE EVIDENCE:\n' + contentText, 'INSTRUCTOR REQUIREMENTS:\n' + (questionConfig.customPrompt || '') + '\n' + (questionConfig.instructorPrompt || ''),
    'COVERAGE OF THIS ONE AR READING REVISION: Retain every original topic. Put every instructor- or objective-required detail supported by the selected evidence in the combined textPatches. Restating an objective only in questionText or explanation does not supply the reading. No later activity or generation call fills missing reading details.',
    'TRUSTED EXISTING SLOTS:\n' + JSON.stringify(slots.map(({ id, kind, text }) => ({ slotId: id, kind, existingText: text }))),
    'Return one JSON object: questionText, explanation, correctAnswer:null, content:{textPatches:[{slotId,text}]}. Preserve exact slot count/order. No native parameters, media claims or answer changes.'].join('\n\n');
}

// This reserve is checked before paid authoring; no inherited reading/key is
// truncated to make a source fit. Native manual authoring limits are unchanged.
export function assertArScavengerOutputBudget(parameters, metadata, slots = extractArScavengerSlots(parameters)) {
  const protectedParameters = stripArScavengerWritableFields(parameters);
  const originalEnvelope = JSON.stringify({ questionText: 'x'.repeat(2000), explanation: 'x'.repeat(5000), content: parameters }).length;
  const protectedEnvelope = JSON.stringify({ questionText: 'x'.repeat(2000), explanation: 'x'.repeat(5000), content: protectedParameters }).length;
  const maximumGeneratedText = Math.min(AR_SCAVENGER_LIMITS.aggregate, slots.length * AR_SCAVENGER_LIMITS.body);
  const maximumEnvelope = Math.max(originalEnvelope, protectedEnvelope + maximumGeneratedText * 6 + slots.length * 7);
  if (maximumEnvelope > AR_SCAVENGER_LIMITS.reviewEnvelope) fail('The complete AR candidate cannot fit the reviewer envelope; save a smaller template before pinning.');
  arScavengerWrittenContext(parameters, metadata);
  return { originalEnvelope, maximumEnvelope, maximumGeneratedText };
}
export const AR_SCAVENGER_NATIVE_REVIEW_GUIDANCE = AR_SCAVENGER_DEFINITION.review
  + ' New input is plain multiline textPatches. The server escapes text nodes and stores native <p> paragraphs with <br /> line breaks. Review decoded reading, not those server-produced wrappers as authored HTML. Compare the full original written topics, inherited questions/keys and selected evidence. Existing raw native-valid no-op HTML stays unchanged. All six false review verdicts remain fatal.';
export function arScavengerDraftSchema({ slots } = {}) {
  if (!Array.isArray(slots) || !slots.length) fail('Use the trusted server-selected AR slots.');
  const objectSchema = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
  return objectSchema({ questionText: { type: 'string', minLength: 1, maxLength: 2000 }, explanation: { type: 'string', maxLength: 5000 },
    content: objectSchema({ textPatches: { type: 'array', minItems: slots.length, maxItems: slots.length,
      items: { anyOf: slots.map(slot => objectSchema({ slotId: { type: 'string', enum: [slot.id] }, text: slot.text.length > 2000
        ? { anyOf: [{ type: 'string', enum: [slot.text] }, { type: 'string', minLength: 1, maxLength: 2000 }] }
        : { type: 'string', minLength: 1, maxLength: 2000 } })) } } }) });
}
