import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { describe, expect, test } from '@jest/globals';

// Run the actual DOM/editor once in Node22. Jest's CJS VM cannot load JSDOM's
// ESM dependency; a subprocess avoids replacing any DOM or widget behavior.
const root = path.resolve(fileURLToPath(new URL('../../../..', import.meta.url)));
const cases = [
  ...[
    ['ASCII maximum', 'a'.repeat(2000)],
    ['Chinese maximum', '文'.repeat(2000)],
    ['ampersand near maximum', 'a'.repeat(1994) + '&12345'],
    ['double quote near maximum', 'a'.repeat(1994) + '"12345'],
    ['apostrophe near maximum', 'a'.repeat(1994) + "'12345"],
    ['literal less-than near maximum', 'a'.repeat(1994) + '<12345'],
    ['all ampersands at maximum', '&'.repeat(2000)],
    ['all double quotes at maximum', '"'.repeat(2000)],
    ['all apostrophes at maximum', "'".repeat(2000)],
    ['all less-than characters at maximum', '<'.repeat(2000)],
    ['literal entity-like wording', 'Read the literal &amp; wording, then match the teacher pairs.'],
    ['Chinese and quoted source wording', '根据材料说明 "能量" 与糖的关系；按教师配对作答 & 保留所有图片。']
  ].map(([name, text]) => ({ name, kind: 'roundtrip', text, expected: text })),
  ...['\n', '\r', '\r\n'].map((separator, index) => ({
    name: `native description folds line break ${index + 1}; outer fields keep it`, kind: 'roundtrip',
    text: `Recall energy${separator}to sugar before using the teacher-defined pairs.`,
    expected: 'Recall energy to sugar before using the teacher-defined pairs.', outerMultiline: true
  })),
  { name: 'Retry=false preserves teacher fields through ordinary editing', kind: 'roundtrip', retry: false,
    text: 'Recall the source fact "energy" & match the unchanged teacher images.',
    expected: 'Recall the source fact "energy" & match the unchanged teacher images.' },
  ...['\n', '\r', '\r\n', '&#10;', '&#13;', '&#13;&#10;'].map((value, index) => ({
    name: `saved-source line break ${index + 1} is refused`, kind: 'source-refusal', text: `Energy${value}to sugar`
  })),
  { name: 'raw 2001-character slot is rejected', kind: 'raw-bound', text: 'a'.repeat(2001) },
  { name: 'raw bounds precede CRLF folding', kind: 'raw-bound', text: 'a'.repeat(1999) + '\r\n' },
  { name: 'ordinary vendor input rejects a 2001-character submission', kind: 'input-bound' },
  { name: 'provider slot schema is single-line while outer fields remain multiline', kind: 'schema' }
];

function officialTextWidget(field, value) {
  const dom = new JSDOM('<div id="official-editor"></div>', { runScripts: 'outside-only' });
  const window = dom.window;
  window.eval(vendorScripts[0]);
  // Supply only the parent-frame translation context and ordinary core trim.
  // Text markup, validation and change serialization are actual vendor code.
  window.H5PEditor = { t: (_library, key) => key };
  window.H5P.trim = text => String(text).trim();
  window.H5PIntegration = {};
  window.eval(vendorScripts[1]);
  window.eval(vendorScripts[2]);
  const OriginalText = window.H5PEditor.Text;
  window.eval(editorSemantics.imagePairEditorTextSupportScript());
  assert.equal(window.H5PEditor.Text, OriginalText);
  const Widget = window.H5PEditor.widgets[field.widget];
  assert.equal(typeof Widget, 'function');
  let submitted;
  const widget = new Widget({}, field, value, (_field, next) => { submitted = next; });
  assert.equal(widget instanceof OriginalText, true);
  assert.equal(widget.validate, OriginalText.prototype.validate);
  widget.appendTo(window.H5P.jQuery('#official-editor'));
  return { widget, close: () => window.close(), submit: text => {
    widget.$input.val(text).trigger('change'); return submitted;
  } };
}

async function actualEditorSave(params) {
  const Manager = LibraryManager.default || LibraryManager;
  const storage = new H5PServer.fsImplementations.FileLibraryStorage(path.join(root, 'routes/create/h5p-libs'));
  const manager = new Manager(storage), enforcer = new SemanticsEnforcer(manager);
  // The production response hook widens client input only; raw server
  // semantics must not clip entity-serialized text to 2,000 characters.
  const saved = structuredClone(params);
  await enforcer.enforceSemanticStructure(saved, library);
  const serverSemantics = await manager.getSemantics(library);
  assert.equal(Object.hasOwn(serverSemantics.find(field => field.name === 'taskDescription'), 'maxLength'), false);
  const clientSemantics = editorSemantics.imagePairEditorSemantics(library, serverSemantics, entry.descriptor);
  return { saved, field: clientSemantics.find(field => field.name === 'taskDescription') };
}

function protectedText(params) {
  const copy = structuredClone(params); delete copy.taskDescription;
  for (const card of copy.cards) for (const name of ['imageAlt', 'matchAlt']) {
    if (card[name] !== undefined) card[name] = decodeHTML(card[name]);
  }
  for (const name of Object.keys(copy.l10n)) copy.l10n[name] = decodeHTML(copy.l10n[name]);
  return copy;
}

async function roundTrip(item) {
  const { source } = imagePairOwnedFixture({ retry: item.retry ?? true }), before = structuredClone(source);
  const slots = policy.extractSlots(source.parameters, { idFactory: () => 'owned-required-description' });
  const draft = normalizeImagePairDraft({ questionText: 'Use the course source to guide the teacher-defined pairing task.',
    explanation: 'The teacher-defined pair associations remain protected.',
    content: { textPatches: [{ slotId: slots[0].id, text: item.text }] } }, { slots });
  const expected = draft.content.textPatches[0].text;
  assert.equal(expected, item.expected);
  if (item.outerMultiline) {
    assert.equal(normalizeImagePairTask(item.text), item.text);
    assert.equal(normalizeImagePairExplanation(item.text), item.text);
  }
  const patched = policy.mergeExactPatches(source.parameters, slots, draft.content.textPatches);
  assert.deepEqual(policy.stripProtected(patched), policy.stripProtected(source.parameters));
  assert.deepEqual(source, before);
  const first = await actualEditorSave(patched);
  const firstEditor = editorSemantics.prepareImagePairEditorParameters(source.library, first.saved, entry.descriptor);
  const initial = officialTextWidget(first.field, firstEditor.taskDescription);
  let submitted;
  try {
    assert.equal(initial.widget.$input.attr('type'), 'text');
    assert.equal(initial.widget.$input.attr('maxlength'), '2000');
    assert.equal(initial.widget.$input.val(), expected);
    assert.equal(initial.widget.validate(), expected);
    submitted = initial.submit(expected); assert.equal(typeof submitted, 'string');
  } finally { initial.close(); }
  // An ordinary POST/PATCH sends this real Text widget callback value.
  const second = await actualEditorSave({ ...first.saved, taskDescription: submitted });
  const secondEditor = editorSemantics.prepareImagePairEditorParameters(source.library, second.saved, entry.descriptor);
  const reopened = officialTextWidget(second.field, secondEditor.taskDescription);
  try {
    assert.equal(reopened.widget.$input.val(), expected);
    assert.equal(reopened.widget.validate(), expected);
    const current = policy.extractSlots(second.saved, { idFactory: () => slots[0].id });
    assert.equal(current[0].text, expected);
    const admitted = policy.validateSource({ library: source.library, parameters: second.saved, metadata: source.metadata }, catalog.libraries);
    assert.deepEqual(policy.mergeExactPatches(admitted.parameters, current, [{ slotId: slots[0].id, text: expected }]), second.saved);
    assert.deepEqual(protectedText(second.saved), protectedText(source.parameters));
    assert.equal(second.saved.behaviour, item.retry ?? true);
    assert.deepEqual(second.saved.cards.map(card => [card.image.path, card.match.path]), source.parameters.cards.map(card => [card.image.path, card.match.path]));
    assert.deepEqual(source.metadata, before.metadata);
    return { text: expected, actualInputMaximum: 2000, actualVendorTextWidget: true, actualLumiEnforcer: true,
      storedTemplateProtected: true, ordinaryCallbackReopened: true };
  } finally { reopened.close(); }
}

async function runCase(item) {
  if (item.kind === 'roundtrip') return roundTrip(item);
  const { source } = imagePairOwnedFixture();
  if (item.kind === 'source-refusal') {
    source.parameters.taskDescription = item.text;
    assert.throws(() => policy.validateSource(source, catalog.libraries));
  } else if (item.kind === 'raw-bound') assert.throws(() => normalizeImagePairSlotText(item.text, 'description'));
  else if (item.kind === 'input-bound') {
    const { field, saved } = await actualEditorSave(source.parameters);
    const client = editorSemantics.prepareImagePairEditorParameters(source.library, saved, entry.descriptor);
    const input = officialTextWidget(field, client.taskDescription);
    try {
      assert.equal(input.submit('a'.repeat(2001)), undefined);
      assert.equal(input.widget.validate(), false);
      assert.equal(input.widget.$input.hasClass('error'), true);
    } finally { input.close(); }
  } else {
    const slots = policy.extractSlots(source.parameters, { idFactory: () => 'description-slot' });
    const schema = imagePairDraftSchema({ slots }), text = schema.properties.content.properties.textPatches.items.properties.text;
    assert.equal(text.maxLength, 2000); assert.equal(typeof text.pattern, 'string');
    assert.equal(new RegExp(text.pattern).test('energy\nto sugar'), false);
    assert.equal(new RegExp(text.pattern).test('energy to sugar'), true);
    assert.equal(Object.hasOwn(schema.properties.questionText, 'pattern'), false);
    assert.equal(Object.hasOwn(schema.properties.explanation, 'pattern'), false);
  }
  return { actualBoundaryChecked: true };
}

const imports = `import fs from 'node:fs/promises'; import path from 'node:path'; import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { JSDOM } from 'jsdom'; import { decodeHTML } from 'entities';
import H5PServer from '@lumieducation/h5p-server'; import LibraryManager from '@lumieducation/h5p-server/build/src/LibraryManager.js';
import { getStudioCatalog } from './routes/create/services/h5pStudioCatalog.js';
import * as editorSemantics from './routes/create/services/imagePairEditorSemantics.js';
import { normalizeImagePairDraft, normalizeImagePairSlotText, normalizeImagePairTask, normalizeImagePairExplanation,
  imagePairDraftSchema } from './routes/create/services/imagePairActivityContracts.js';
import { ImagePairOwnedTemplatePolicy as policy } from './routes/create/services/ownedMediaPolicies/imagePairOwnedTemplatePolicy.js';
import { imagePairOwnedFixture } from './routes/create/__tests__/fixtures/imagePairOwnedFixture.js';
const root=${JSON.stringify(root)}, library={machineName:'H5P.ImagePair',majorVersion:1,minorVersion:4};
const catalog=getStudioCatalog(),entry=catalog.libraries.get('H5P.ImagePair 1.4');
const SemanticsEnforcer=createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
const vendorScripts=await Promise.all(['routes/create/h5p-core/js/jquery.js','routes/create/h5p-editor-core/scripts/h5peditor.js',
  'routes/create/h5p-editor-core/scripts/h5peditor-text.js'].map(filename=>fs.readFile(path.join(root,filename),'utf8')));`;
const script = `${imports}\n${[officialTextWidget, actualEditorSave, protectedText, roundTrip, runCase].map(fn => fn.toString()).join('\n')}
const evidence=[];for(const item of ${JSON.stringify(cases)}){try{evidence.push({name:item.name,passed:true,...await runCase(item)});}
catch(error){evidence.push({name:item.name,passed:false,error:error.message,stack:error.stack});}}
process.stdout.write(JSON.stringify(evidence));`;
const result = spawnSync(process.execPath, ['--input-type=module'], { cwd: root, input: script, encoding: 'utf8',
  timeout: 30000, maxBuffer: 2 * 1024 * 1024, env: { ...process.env, RAG_SKIP_AUTO_INIT: 'true' } });
const evidence = result.status === 0 ? JSON.parse(result.stdout) : [];

describe('Image Pair required native text preserves actual editor/save round trips', () => {
  test.each(cases)('$name', item => {
    expect(result.error).toBeUndefined(); expect(result.status).toBe(0); expect(result.stderr).toBe('');
    expect(evidence).toHaveLength(cases.length);
    const proof = evidence.find(value => value.name === item.name);
    expect(proof?.error).toBeUndefined(); expect(proof?.passed).toBe(true);
    if (item.kind === 'roundtrip') expect(proof).toMatchObject({ text: item.expected,
      actualInputMaximum: 2000, actualVendorTextWidget: true, actualLumiEnforcer: true,
      storedTemplateProtected: true, ordinaryCallbackReopened: true });
    else expect(proof?.actualBoundaryChecked).toBe(true);
  });
});
