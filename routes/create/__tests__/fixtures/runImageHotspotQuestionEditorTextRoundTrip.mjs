import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { decodeHTML } from 'entities';
import H5PServer from '@lumieducation/h5p-server';
import LibraryManager from '@lumieducation/h5p-server/build/src/LibraryManager.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { imageHotspotQuestionOwnedFixture } from './imageHotspotQuestionOwnedFixture.js';
import * as helper from '../../services/imageHotspotQuestionEditorSemantics.js';
import { ImageHotspotQuestionOwnedTemplatePolicy as policy } from '../../services/ownedMediaPolicies/imageHotspotQuestionOwnedTemplatePolicy.js';
import { normalizeImageHotspotQuestionSlotText, normalizeImageHotspotQuestionTask,
  normalizeImageHotspotQuestionExplanation, imageHotspotQuestionDraftSchema } from '../../services/imageHotspotQuestionActivityContracts.js';

const root = path.resolve(fileURLToPath(new URL('../../../..', import.meta.url)));
const library = { machineName: 'H5P.ImageHotspotQuestion', majorVersion: 1, minorVersion: 8 };
const libraryName = 'H5P.ImageHotspotQuestion 1.8';
const tail = ' "teacher target" & literal &amp; 中文 2 < 3 > 1.';
const boundary = prefix => prefix.repeat(255).slice(0, 255 - tail.length).trimEnd().padEnd(255 - tail.length, '.') + tail;
const pathToTask = ['imageHotspotQuestion', 'hotspotSettings', 'taskDescription'];
const textFields = [
  pathToTask,
  ...[0, 1].map(index => ['imageHotspotQuestion', 'hotspotSettings', 'hotspot', index, 'userSettings', 'feedbackText']),
  ['imageHotspotQuestion', 'hotspotSettings', 'noneSelectedFeedback'],
  ...['retryText', 'closeText'].map(name => ['imageHotspotQuestion', 'hotspotSettings', 'l10n', name]),
  ['scoreBarLabel'], ['a11yRetry']
];
const readAt = (value, keys) => keys.reduce((current, key) => current?.[key], value);
const assignAt = (value, keys, next) => {
  const owner = readAt(value, keys.slice(0, -1));
  if (next === undefined) delete owner[keys.at(-1)]; else owner[keys.at(-1)] = next;
};
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#039;');

export const editorRoundTripCases = [
  ...[
    ['ASCII maximum', 'a'.repeat(255)], ['Chinese maximum', '文'.repeat(255)],
    ['emoji maximum in native UTF16 units', '🙂'.repeat(127) + 'x'],
    ['ampersand maximum', '&'.repeat(255)], ['less-than maximum', '<'.repeat(255)],
    ['double-quote maximum', '"'.repeat(255)], ['apostrophe maximum', "'".repeat(255)],
    ['literal entity and quoted math at maximum', boundary('Follow the teacher target. ')]
  ].map(([name, text]) => ({ name, kind: 'roundtrip', text, expected: text })),
  { name: 'ordinary edit changes the task while preserving every protected text', kind: 'roundtrip',
    text: 'Find the "teacher target" & use source evidence.', edit: boundary('Use the same teacher target. '), expected: boundary('Use the same teacher target. ') },
  { name: 'popup setting remains true through both saves', kind: 'roundtrip', popup: true,
    text: 'Find "teacher target" & literal &amp; source wording.', expected: 'Find "teacher target" & literal &amp; source wording.' },
  { name: 'model task NFC normalization is explicit', kind: 'roundtrip', text: 'e\u0301'.repeat(127) + 'x', expected: 'é'.repeat(127) + 'x' },
  { name: 'protected NFD codepoints remain unchanged within native raw bound', kind: 'roundtrip', protectedNfd: true,
    text: 'Find the teacher target using source evidence.', expected: 'Find the teacher target using source evidence.' },
  ...['\n', '\r', '\r\n'].map((separator, index) => ({ name: `model task folds line break ${index + 1} only`, kind: 'roundtrip',
    text: `Find the teacher${separator}target using source evidence.`, expected: 'Find the teacher target using source evidence.', outerMultiline: true })),
  { name: 'optional native field can clear but cleared source is AI-ineligible', kind: 'optional-clear' },
  { name: 'actual native Text validator rejects a 256-character input', kind: 'input-bound' },
  { name: 'model raw bound rejects 256 before line folding', kind: 'raw-bound' },
  { name: 'model schema and outer multiline limits are distinct', kind: 'schema' },
  ...['\n', '\r', '\r\n', '&#10;', '&#13;', '&#13;&#10;'].map((separator, index) => ({
    name: `saved task line break ${index + 1} is refused`, kind: 'source-refusal', value: `Teacher${separator}target`, fieldIndex: 0 })),
  ...[
    ['explicit null protected feedback', null, 1], ['empty protected feedback', '', 2],
    ['trim-unstable none-selected feedback', ' Teacher feedback ', 3],
    ['protected retry line break', 'Retry\nteacher task', 4],
    ['protected close decoded line break', 'Close&#13;feedback', 5],
    ['protected score raw NFD exceeds native bound', 'e\u0301'.repeat(255), 6],
    ['protected accessibility NFC expansion exceeds bound', '\u0344'.repeat(128), 7],
    ['required AI task absent', undefined, 0], ['required AI task null', null, 0], ['required AI task blank', ' ', 0]
  ].map(([name, value, fieldIndex]) => ({ name, kind: 'source-refusal', value, fieldIndex }))
];

export async function runImageHotspotQuestionEditorTextRoundTrip() {
  assert.equal(process.env.RAG_SKIP_AUTO_INIT, 'true');
  const catalog = getStudioCatalog(), entry = catalog.libraries.get(libraryName);
  assert.equal(entry.descriptor.patchVersion, 22);
  const Manager = LibraryManager.default || LibraryManager;
  const storage = new H5PServer.fsImplementations.FileLibraryStorage(path.join(root, 'routes/create/h5p-libs'));
  const manager = new Manager(storage), Enforcer = createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
  const enforcer = new Enforcer(manager), rawSemantics = await manager.getSemantics(library);
  const clientSemantics = helper.imageHotspotQuestionEditorSemantics(library, rawSemantics, entry.descriptor);
  const scriptPaths = ['routes/create/h5p-core/js/jquery.js', 'routes/create/h5p-editor-core/scripts/h5peditor.js',
    'routes/create/h5p-editor-core/scripts/h5peditor-text.js'];
  const vendorScripts = await Promise.all(scriptPaths.map(filename => fs.readFile(path.join(root, filename), 'utf8')));
  const sourcePaths = [...scriptPaths, 'routes/create/h5p-libs/H5P.ImageHotspotQuestion-1.8/semantics.json',
    'routes/create/h5p-libs/H5P.ImageHotspotQuestion-1.8/library.json'];
  const hashes = async () => Object.fromEntries(await Promise.all(sourcePaths.map(async filename =>
    [filename, createHash('sha256').update(await fs.readFile(path.join(root, filename))).digest('hex')])));
  const beforeHashes = await hashes();
  const semanticField = keys => {
    let fields = clientSemantics, field;
    for (const key of keys) {
      if (typeof key === 'number') { field = field.field; fields = field.fields; continue; }
      field = fields.find(candidate => candidate.name === key); assert.ok(field, `Installed native field ${key} exists.`);
      fields = field.fields;
    }
    return structuredClone(field);
  };
  const enforce = async params => { const next = structuredClone(params); await enforcer.enforceSemanticStructure(next, library); return next; };
  const editor = () => {
    const dom = new JSDOM('<div id="official-editor"></div>', { runScripts: 'outside-only' }), window = dom.window;
    window.eval(vendorScripts[0]); window.H5PEditor = { t: (_library, key) => key };
    window.H5P.trim = value => String(value ?? '').trim(); window.H5PIntegration = {};
    window.eval(vendorScripts[1]); window.eval(vendorScripts[2]);
    const OriginalText = window.H5PEditor.Text; window.eval(helper.imageHotspotQuestionEditorTextSupportScript());
    assert.equal(window.H5PEditor.Text, OriginalText);
    return { close: () => window.close(), field: (keys, value) => {
      const field = semanticField(keys), Widget = window.H5PEditor.widgets[window.H5PEditor.getWidgetName(field)];
      assert.equal(typeof Widget, 'function'); let writes = [];
      const instance = new Widget({}, field, value, (_field, next) => writes.push(next));
      assert.equal(instance instanceof OriginalText, true); assert.equal(instance.validate, OriginalText.prototype.validate);
      instance.appendTo(window.H5P.jQuery('#official-editor'));
      return { instance, submit: value => { instance.$input.val(value).trigger('change'); return writes.at(-1); }, writes };
    } };
  };
  const protectedFixture = item => {
    const fixture = imageHotspotQuestionOwnedFixture({ popup: item.popup ?? false });
    for (const [index, keys] of textFields.entries()) assignAt(fixture.source.parameters, keys, escape(index === 0
      ? normalizeImageHotspotQuestionSlotText(item.text, 'description')
      : item.protectedNfd && index === 6 ? 'e\u0301'.repeat(120) + ' :num / :total'
        : `Teacher "protected ${index}" & literal &amp; 中文 2 < 3 > 1 :num / :total`));
    return fixture;
  };
  const assertServerSemantics = async () => {
    const semantics = await manager.getSemantics(library);
    assert.deepEqual(semantics, rawSemantics);
    const walk = fields => { for (const field of fields) {
      if (field.type === 'text') assert.equal(Object.hasOwn(field, 'maxLength'), false);
      if (field.fields) walk(field.fields); if (field.field?.fields) walk(field.field.fields);
    } }; walk(semantics);
  };
  const runCase = async item => {
    if (item.kind === 'roundtrip') {
      const fixture = protectedFixture(item), sourceBefore = structuredClone(fixture.source);
      let saved = await enforce(fixture.source.parameters), firstSaved = structuredClone(saved), valueLengths;
      policy.validateSource({ ...fixture.source, parameters: saved }, catalog.libraries);
      const target = item.edit ?? normalizeImageHotspotQuestionSlotText(item.text, 'description'); assert.equal(target, item.expected);
      if (item.outerMultiline) { assert.equal(normalizeImageHotspotQuestionTask(item.text), item.text); assert.equal(normalizeImageHotspotQuestionExplanation(item.text), item.text); }
      for (let cycle = 0; cycle < 2; cycle++) {
        const response = helper.prepareImageHotspotQuestionEditorParameters(libraryName, saved, entry.descriptor), input = editor(), submitted = structuredClone(saved);
        valueLengths = [];
        try {
          for (const [index, keys] of textFields.entries()) {
            const visible = decodeHTML(readAt(saved, keys)), widget = input.field(keys, readAt(response, keys));
            assert.equal(widget.instance.$input.attr('type'), 'text'); assert.equal(widget.instance.$input.attr('maxlength'), '255');
            assert.equal(widget.instance.$input.val(), visible); assert.equal(widget.instance.validate(), visible);
            const nextVisible = index === 0 ? target : visible, callback = widget.submit(nextVisible);
            assert.equal(callback, escape(nextVisible)); assert.equal(widget.writes.length, 1);
            assignAt(submitted, keys, callback); valueLengths.push({ path: keys, visible: nextVisible.length, callback: callback.length });
          }
        } finally { input.close(); }
        const next = await enforce(submitted), expected = structuredClone(firstSaved);
        assignAt(expected, pathToTask, escape(target).replaceAll('&quot;', '"').replaceAll('&#039;', "'"));
        assert.deepEqual(next, expected); policy.validateSource({ ...fixture.source, parameters: next }, catalog.libraries); saved = next;
      }
      const response = helper.prepareImageHotspotQuestionEditorParameters(libraryName, saved, entry.descriptor), reopened = editor();
      try { for (const keys of textFields) assert.equal(reopened.field(keys, readAt(response, keys)).instance.$input.val(), decodeHTML(readAt(saved, keys))); }
      finally { reopened.close(); }
      assert.deepEqual(fixture.source, sourceBefore); await assertServerSemantics();
      return { actualVendorTextConstructor: true, actualNativeValidation: true, actualLumiEnforcer: true,
        realChangeCallbacks: 16, reopenedAllFields: 8, editorSaveCycles: 2, taskVisible: target,
        taskVisibleLength: target.length, inputMaximum: 255, valueLengths, fullProtectedParametersPreserved: true,
        fullSourceMetadataUnchanged: true, backgroundSha256: createHash('sha256').update([...fixture.files.values()][0]).digest('hex') };
    }
    const { source } = imageHotspotQuestionOwnedFixture();
    if (item.kind === 'source-refusal') {
      assignAt(source.parameters, textFields[item.fieldIndex], item.value);
      assert.throws(() => policy.validateSource(source, catalog.libraries));
    } else if (item.kind === 'raw-bound') assert.throws(() => normalizeImageHotspotQuestionSlotText('a'.repeat(254) + '\r\n', 'description'));
    else if (item.kind === 'schema') {
      const slots = policy.extractSlots(source.parameters, { idFactory: () => 'inactive-hotspot-description' });
      const schema = imageHotspotQuestionDraftSchema({ slots }), text = schema.properties.content.properties.textPatches.items.properties.text;
      assert.equal(text.minLength, 1); assert.equal(text.maxLength, 255); assert.equal(new RegExp(text.pattern).test('Teacher\ntarget'), false);
      assert.equal(Object.hasOwn(schema.properties.questionText, 'pattern'), false);
    } else {
      const saved = await enforce(source.parameters), prepared = helper.prepareImageHotspotQuestionEditorParameters(libraryName, saved, entry.descriptor), input = editor();
      try {
        const widget = input.field(pathToTask, readAt(prepared, pathToTask));
        if (item.kind === 'input-bound') {
          widget.submit('a'.repeat(256)); assert.equal(widget.writes.length, 0); assert.equal(widget.instance.validate(), false); assert.equal(widget.instance.$input.hasClass('error'), true);
        } else {
          assert.equal(widget.instance.field.optional, true); const value = widget.submit(''); assert.equal(widget.writes.length, 1); assert.equal(value, undefined);
          assignAt(saved, pathToTask, value); const cleared = await enforce(saved);
          assert.equal(readAt(cleared, pathToTask), undefined); assert.throws(() => policy.validateSource({ ...source, parameters: cleared }, catalog.libraries));
        }
      } finally { input.close(); }
    }
    return { actualBoundaryChecked: true };
  };
  const cases = [];
  for (const item of editorRoundTripCases) {
    try { cases.push({ name: item.name, kind: item.kind, passed: true, ...await runCase(item) }); }
    catch (error) { cases.push({ name: item.name, kind: item.kind, passed: false, error: error.message, stack: error.stack }); }
  }
  const afterHashes = await hashes(); assert.deepEqual(afterHashes, beforeHashes);
  return { complete: cases.every(item => item.passed), mode: 'inactive exact-library editor helper; no shared wiring', library: `${libraryName}.22`,
    cases, passed: cases.filter(item => item.passed).length, failed: cases.filter(item => !item.passed).length,
    actualVendorHashesUnchanged: true, beforeHashes, afterHashes, providerCalls: 0, appServices: 0, DBQConnections: 0,
    qualification: 'Actual native Text fields and callbacks plus actual raw Lumi server enforcer. Does not claim complete hotspot wizard, browser pointer, keyboard answering, getXAPIData repair or grading changes.' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await runImageHotspotQuestionEditorTextRoundTrip();
  if (process.argv[2]) {
    const destination = path.resolve(process.argv[2]); assert.ok(destination.startsWith(path.join(root, 'output/h5p-ai-batch13') + path.sep));
    await fs.writeFile(destination, JSON.stringify(result, null, 2), { flag: 'wx' });
  }
  process.stdout.write(JSON.stringify(result)); if (!result.complete) process.exitCode = 1;
}
