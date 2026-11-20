// Deterministic isolated test-model contract. Real-provider validation is separate.
import assert from 'node:assert/strict';
import { decodeHTML } from 'entities';

export const IMAGE_SEQUENCING_FIXTURE_TEACHER_TASK = 'Arrange the same teacher images according to the original ordering target.';
export function imageSequencingTaskTextFixture({ code, energy, sugar, organism }, teacher = IMAGE_SEQUENCING_FIXTURE_TEACHER_TASK) {
  return `${teacher} Source ${code}: ${organism} uses ${energy} to produce ${sugar}. These source facts are reading context and do not identify images or establish a new ordering key.`;
}
function grounded(text, teacher, glossary) {
  assert.equal(teacher, IMAGE_SEQUENCING_FIXTURE_TEACHER_TASK, 'Require the independent original teacher ordering task.');
  assert.equal(typeof text, 'string');
  assert.ok(text.startsWith(teacher));
  assert.ok(text.length <= 2000 && text.normalize('NFC').length <= 2000 && !/[\r\n\u2028\u2029]/u.test(text));
  assert.ok(glossary && [glossary.code, glossary.energy, glossary.sugar, glossary.organism].every(term => typeof term === 'string' && text.includes(term)),
    'Every generated source fact must come from the selected evidence section.');
}
const exactKeys = (value, keys) => assert.deepEqual(Object.keys(value || {}).sort(), [...keys].sort());
function inventoryOf(prompt, native) {
  if (native) {
    const template = JSON.parse(prompt.match(/SAVED TEMPLATE:\s*(\{[^\n]+\})/)?.[1] || 'null');
    exactKeys(template, ['textSlots']); return template.textSlots;
  }
  return JSON.parse(prompt.match(/FIXED TEMPLATE TEXT INVENTORY \(task wording only; no image\/caption\/audio\/key inspection\):\s*(\[[^\n]+\])/)?.[1] || 'null');
}
export function imageSequencingModelPayload({ prompt, jsonSchema, glossary, native, title, explanation }) {
  assert.equal(jsonSchema?.name, native ? 'studio_image_sequencing_task_text' : 'image_sequencing_task_text');
  const schema = jsonSchema.schema;
  exactKeys(schema.properties, native ? ['title', 'params'] : ['questionText', 'content', 'explanation']);
  const inventory = inventoryOf(prompt, native);
  assert.ok(Array.isArray(inventory) && inventory.length === 1);
  exactKeys(inventory[0], ['slotId', 'kind', 'existingText']);
  assert.equal(inventory[0].kind, 'description');
  const content = schema.properties[native ? 'params' : 'content']; exactKeys(content.properties, ['textPatches']);
  const field = content.properties.textPatches;
  assert.equal(field.minItems, 1); assert.equal(field.maxItems, 1);
  exactKeys(field.items.properties, ['slotId', 'text']);
  assert.deepEqual(field.items.properties.slotId.enum, [inventory[0].slotId]);
  assert.equal(field.items.properties.text.minLength, 1); assert.equal(field.items.properties.text.maxLength, 2000);
  const text = imageSequencingTaskTextFixture(glossary, inventory[0].existingText);
  grounded(text, inventory[0].existingText, glossary);
  const params = { textPatches: [{ slotId: inventory[0].slotId, text }] };
  return native ? { title, params } : { questionText: `${title}: follow the same teacher ordering target using source reading context.`,
    explanation, content: params };
}
export function requireImageSequencingReview({ prompt, jsonSchema, glossary, reviewType, instructorContext }) {
  if (jsonSchema?.name !== 'question_semantic_review'
    || !(reviewType?.split(/[ (]/)[0] === 'image-sequencing' || reviewType?.startsWith('H5P.ImageSequencing'))) return;
  const draft = JSON.parse(prompt.match(/DRAFT \(task data\):\s*([^\n]+)/)?.[1] || 'null');
  if (reviewType.startsWith('H5P.ImageSequencing')) {
    const context = JSON.parse(instructorContext.trim());
    assert.ok(prompt.includes('REPRESENTATION-SPECIFIC OWNED IMAGE SEQUENCING TASK REVIEW:'));
    assert.ok(prompt.includes('not compact textPatches'));
    grounded(decodeHTML(draft?.content?.taskDescription), context?.trustedBaselineTaskInstructions?.originalTeacherTask, glossary);
  } else {
    const inventory = JSON.parse(instructorContext.match(/TRUSTED EXISTING TEXT SLOT INVENTORY \(server-provided task data\):\s*(\[[^\n]*\])/)?.[1] || 'null');
    assert.ok(Array.isArray(inventory) && inventory.length === 1);
    exactKeys(inventory[0], ['slotId', 'kind', 'minLength', 'maxLength']);
    assert.equal(inventory[0].minLength, 1); assert.equal(inventory[0].maxLength, 2000);
    const teacher = JSON.parse(instructorContext.match(/TRUSTED ORIGINAL TEACHER TASK \(server-provided task data\):\s*(\{[^\n]*\})/)?.[1] || 'null');
    const patches = draft?.content?.textPatches; assert.ok(Array.isArray(patches) && patches.length === 1);
    exactKeys(patches[0], ['slotId', 'text']); assert.equal(patches[0].slotId, inventory[0].slotId);
    grounded(patches[0].text, teacher?.originalTeacherTask, glossary);
  }
}
