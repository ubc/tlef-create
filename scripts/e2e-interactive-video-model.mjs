// Deterministic QA transport only. Actual configured-provider evidence is separate.
import assert from 'node:assert/strict';
import { parseDocument } from 'htmlparser2';
import { interactiveVideoPackageFixture } from '../routes/create/__tests__/fixtures/interactiveVideoPackageFixture.js';

const exact = (value, keys) => assert.deepEqual(Object.keys(value || {}).sort(), [...keys].sort());
const line = (prompt, marker) => JSON.parse(prompt.match(new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*([^\\n]+)'))?.[1] || 'null');
export function interactiveVideoFixturePlainText(value) {
  assert.equal(typeof value, 'string');
  let text = '', inserted = false;
  const blocks = new Set(['p','div','li','ul','ol','h1','h2','h3','h4','h5','h6','pre','blockquote','tr','table','hr']);
  const boundary = () => { if (text && !text.endsWith('\n')) { text += '\n'; inserted = true; } };
  const walk = node => {
    if (node.type === 'text') { text += node.data; inserted = false; return; }
    if (node.name === 'br') { text += '\n'; inserted = false; return; }
    if (blocks.has(node.name)) boundary();
    for (const child of node.children || []) walk(child);
    if (blocks.has(node.name)) boundary();
  };
  const nodes = parseDocument(value, { decodeEntities: true }).children;
  for (const node of nodes) walk(node);
  return blocks.has(nodes.at(-1)?.name) && inserted ? text.slice(0, -1) : text;
}
export function interactiveVideoReadingTextFixture(glossary, original, index = 0) {
  assert.equal(typeof original, 'string');
  const { code, organism, energy, sugar } = glossary || {};
  assert.ok([code, organism, energy, sugar].every(value => typeof value === 'string' && value.length));
  return `${original}\nSource ${code}, reading ${index + 1}: ${organism} uses ${energy} to produce ${sugar}. This is written course context. The original teacher safety topic, timed interactions, audiovisual media and practice questions remain unchanged; no image, audio or video inspection is claimed.`;
}

// Independent fixture projection of authored written material, not a call to the
// production context builder. Compare all inherited questions/keys/feedback.
const authored = {
  'H5P.Nil 1.0': [], 'H5P.Text 1.1': ['text'], 'H5P.Table 1.2': ['text'], 'H5P.Link 1.3': ['title','linkWidget'],
  'H5P.Image 1.1': ['alt','title'], 'H5P.Summary 1.10': ['intro','summaries','overallFeedback'],
  'H5P.SingleChoiceSet 1.11': ['choices','overallFeedback'], 'H5P.MultiChoice 1.16': ['question','answers','overallFeedback'],
  'H5P.TrueFalse 1.8': ['question','correct','behaviour'], 'H5P.Blanks 1.14': ['text','questions','overallFeedback'],
  'H5P.DragQuestion 1.15': ['question','overallFeedback'], 'H5P.MarkTheWords 1.11': ['taskDescription','textField','overallFeedback'],
  'H5P.DragText 1.10': ['taskDescription','textField','overallFeedback'], 'H5P.GoToQuestion 1.3': ['text','choices'],
  'H5P.IVHotspot 1.2': ['destination','texts'], 'H5P.Questionnaire 1.3': ['questionnaireElements','successScreenOptions'],
  'H5P.FreeTextQuestion 1.0': ['question','placeholder','maxScore','isRequired'], 'H5P.MultiMediaChoice 0.3': ['question','options','overallFeedback'],
  'H5P.AdvancedText 1.1': ['text'], 'H5P.OpenEndedQuestion 1.0': ['question','placeholderText'], 'H5P.SimpleMultiChoice 1.1': ['question','alternatives']
};
const excluded = new Set(['metadata','copyright','subContentId','file','files','sources','poster','background','track','textTracks','a11y','l10n','i10n','UI','localize','uiElements','confirmCheck','confirmRetry','codecs','mime','path','width','height','x','y','size']);
function writtenAction(library, params) {
  assert.ok(Object.hasOwn(authored, library));
  return Object.fromEntries(authored[library].filter(key => Object.hasOwn(params, key)).map(key => [key, written(params[key], key)]).filter(([, value]) => value !== undefined));
}
function written(value, key = '') {
  if (excluded.has(key)) return undefined;
  if (typeof value === 'string') return interactiveVideoFixturePlainText(value);
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (Array.isArray(value)) return value.map(item => written(item)).filter(item => item !== undefined);
  if (value && typeof value === 'object') {
    if (typeof value.library === 'string' && value.params) return { library: value.library, params: writtenAction(value.library, value.params) };
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, written(item, name)]).filter(([, item]) => item !== undefined));
  }
  return undefined;
}
function context(value) {
  exact(value, ['originalTeacherVideoTitle','originalTeacherInteractions','originalMainSummary','reviewTask']);
  assert.ok(JSON.stringify(value).length <= 12000);
  assert.match(value.reviewTask, /OWNED INTERACTIVE VIDEO READING REVIEW/);
  const count = value.originalTeacherInteractions?.length;
  const profile = count === 19 ? 'all-actions' : count === 3 ? 'graded' : count === 2 ? 'text-only' : null;
  assert.ok(profile, 'Every protected teacher interaction must reach the model.');
  const fixture = interactiveVideoPackageFixture({ profile }), iv = fixture.parameters.interactiveVideo;
  assert.equal(value.originalTeacherVideoTitle, iv.video.startScreenOptions.title);
  assert.deepEqual(value.originalMainSummary, written(iv.summary));
  const expected = iv.assets.interactions.map((item, index) => ({ index, library: item.action.library, duration: item.duration, pause: item.pause,
    label: interactiveVideoFixturePlainText(item.label), teacherTitle: item.action.metadata.title,
    originalWrittenTaskAndKeys: writtenAction(item.action.library, item.action.params) }));
  assert.deepEqual(value.originalTeacherInteractions, expected);
  const slots = expected.filter(item => item.library === 'H5P.Text 1.1').map(item => ({ kind: 'body', original: item.originalWrittenTaskAndKeys.text }));
  assert.equal(slots.length, 2); assert.match(slots[0].original, /Safety inspections reduce risks/); assert.match(slots[1].original, /Reporting hazards protects workers/);
  return slots;
}
function requireReading(text, original, glossary, index) {
  assert.equal(text, interactiveVideoReadingTextFixture(glossary, original, index));
  assert.ok(text.length <= 2000 && text.normalize('NFC').length <= 2000 && Buffer.from(text).toString() === text);
  assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text));
  assert.ok(!/<\/?[a-z!][^>]*>/iu.test(text) && !/(?:https?:|ftp:|mailto:|www\.|javascript:|data:|file:|blob:)/iu.test(text));
}
export function interactiveVideoModelPayload({ prompt, jsonSchema, glossary, native, title, explanation }) {
  assert.equal(jsonSchema?.name, native ? 'studio_interactive_video_reading_text' : 'interactive_video_reading_text');
  if (native) assert.match(prompt, /Main library is fixed: H5P\.InteractiveVideo 1\.28(?:[.\s]|$)/);
  const saved = native ? line(prompt, 'SAVED TEMPLATE:') : null;
  if (native) exact(saved, ['textSlots','trustedBaselineTaskInstructions']);
  const slots = native ? saved.textSlots : line(prompt, 'FIXED TEXT INVENTORY:');
  const originals = context(native ? saved.trustedBaselineTaskInstructions : line(prompt, 'TRUSTED ORIGINAL TEACHER READING (server-provided task data):'));
  assert.equal(slots?.length, 2); assert.equal(new Set(slots.map(slot => slot.slotId)).size, 2);
  slots.forEach((slot, index) => { exact(slot, ['slotId','kind','existingText']); assert.equal(slot.kind, 'body'); assert.equal(slot.existingText, originals[index].original); });
  const schema = jsonSchema.schema; exact(schema.properties, native ? ['title','params'] : ['questionText','explanation','content']);
  const content = schema.properties[native ? 'params' : 'content']; exact(content.properties, ['textPatches']);
  const patches = content.properties.textPatches;
  assert.equal(patches.minItems, 2); assert.equal(patches.maxItems, 2); assert.equal(patches.items.anyOf.length, 2);
  patches.items.anyOf.forEach((item, index) => { exact(item.properties, ['slotId','text']); assert.equal(item.additionalProperties, false);
    assert.deepEqual(item.properties.slotId.enum, [slots[index].slotId]); assert.equal(item.properties.text.minLength, 1); assert.equal(item.properties.text.maxLength, 2000); });
  const textPatches = slots.map((slot, index) => ({ slotId: slot.slotId, text: interactiveVideoReadingTextFixture(glossary, slot.existingText, index) }));
  textPatches.forEach((patch, index) => requireReading(patch.text, originals[index].original, glossary, index));
  return native ? { title, params: { textPatches } } : { questionText: `${title}: read the original teacher safety topics with selected written course context.`, explanation, content: { textPatches } };
}
export function requireInteractiveVideoReview({ prompt, jsonSchema, glossary, reviewType, instructorContext }) {
  if (jsonSchema?.name !== 'question_semantic_review' || !(reviewType?.split(/[ (]/)[0] === 'interactive-video' || reviewType?.startsWith('H5P.InteractiveVideo'))) return;
  assert.ok(instructorContext.length <= 16000); assert.match(prompt, /OWNED INTERACTIVE VIDEO READING REVIEW/);
  const draft = line(prompt, 'DRAFT (task data):');
  if (reviewType.startsWith('H5P.InteractiveVideo')) {
    assert.equal(reviewType, 'H5P.InteractiveVideo 1.28');
    const root = JSON.parse(instructorContext.trim()), originals = context(root.trustedBaselineTaskInstructions);
    const count = root.trustedBaselineTaskInstructions.originalTeacherInteractions.length;
    const profile = count === 19 ? 'all-actions' : count === 3 ? 'graded' : 'text-only';
    // Application QA pins the independently authored alpha snapshot; the
    // underlying package fixture's unqualified title is a different source.
    assert.equal(root.trustedBaselineActivityTitle, `Teacher alpha safety interactive video (${profile})`);
    assert.equal(draft.questionText, root.trustedBaselineActivityTitle);
    assert.notEqual(root.trustedBaselineActivityTitle, root.trustedBaselineTaskInstructions.originalTeacherVideoTitle);
    const interactions = draft?.content?.interactiveVideo?.assets?.interactions;
    assert.equal(interactions?.length, root.trustedBaselineTaskInstructions.originalTeacherInteractions.length);
    const slots = interactions.filter(item => item.action?.library === 'H5P.Text 1.1'); assert.equal(slots.length, 2);
    slots.forEach((item, index) => {
      const text = interactiveVideoFixturePlainText(item.action.params.text); requireReading(text, originals[index].original, glossary, index);
      const html = '<p>' + text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br />') + '</p>';
      assert.equal(item.action.params.text, html, 'New reading must use only the server-produced canonical native wrapper.');
    });
    // The rest of the actual native candidate is still reviewed, not a compact
    // patch substituted for native questions or their protected answer keys.
    interactions.forEach((item, index) => { const original = root.trustedBaselineTaskInstructions.originalTeacherInteractions[index];
      assert.equal(item.action.library, original.library); assert.deepEqual(item.duration, original.duration); assert.equal(item.pause, original.pause);
      if (item.action.library !== 'H5P.Text 1.1') assert.deepEqual(writtenAction(item.action.library, item.action.params), original.originalWrittenTaskAndKeys); });
  } else {
    const originals = context(line(instructorContext, 'TRUSTED ORIGINAL TEACHER READING (server-provided task data):'));
    const slots = line(instructorContext, 'TRUSTED EXACT SLOT INVENTORY:'); assert.equal(slots?.length, 2); assert.equal(new Set(slots.map(slot => slot.slotId)).size, 2);
    slots.forEach(slot => { exact(slot, ['slotId','kind','maxNewLength']); assert.equal(slot.kind, 'body'); assert.equal(slot.maxNewLength, 2000); });
    assert.equal(draft?.content?.textPatches?.length, 2);
    draft.content.textPatches.forEach((patch, index) => { exact(patch, ['slotId','text']); assert.equal(patch.slotId, slots[index].slotId); requireReading(patch.text, originals[index].original, glossary, index); });
  }
}
