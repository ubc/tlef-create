import fs from 'node:fs/promises';
import vm from 'node:vm';
import { expect, jest, test } from '@jest/globals';
import H5PServer from '@lumieducation/h5p-server';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { audioDictationEditorFixture } from '../fixtures/audioDictationEditorFixture.js';
import { audioDictationEditorSemantics as client, audioDictationServerSemantics as server,
  validateAudioDictationEditorParameters as validate, prepareAudioDictationEditorParameters as prepare,
  audioDictationEditorTextSupportScript as script, installAudioDictationEditorSemantics as install }
  from '../../services/audioDictationEditorSemantics.js';

const entry = getStudioCatalog().libraries.get('H5P.Dictation 1.3');
const library = { machineName: 'H5P.Dictation', majorVersion: 1, minorVersion: 3 };
function fields(items, path = []) {
  return items.flatMap(field => {
    const next = [...path, field.name];
    return field.type === 'group' ? fields(field.fields, next) : field.type === 'list'
      ? fields(field.field.fields, [...next, '*']) : [{ path: next.join('.'), field }];
  });
}
test('exact Dictation client specializes all46 native plain Text paths while rich HTML and input constructors stay native', () => {
  const before = structuredClone(entry.semantics), result = client(library, entry.semantics, entry.descriptor);
  const texts = fields(result).filter(({ field }) => field.type === 'text' && field.widget?.startsWith('createAudioDictation'));
  expect(texts).toHaveLength(46);
  expect(texts.find(({ path }) => path === 'sentences.*.text').field.maxLength).toBe(1000);
  expect(texts.filter(({ path }) => path !== 'sentences.*.text').every(({ field }) => field.maxLength === 255)).toBe(true);
  expect(texts.find(({ path }) => path === 'behaviour.textual.wordSeparator').field.widget).toBe('createAudioDictationWordSeparator');
  const task = result.find(field => field.name === 'taskDescription');
  expect(task.widget).toBe('html'); expect(task.maxLength).toBeUndefined();
  expect(task.tags).toEqual([...new Set([...entry.semantics.find(field => field.name === 'taskDescription').tags, 'div', 'span', 'p', 'b', 'i', 'li'])]);
  expect(result.find(field => field.name === 'l10n').common).toBe(false);
  expect(result.find(field => field.name === 'a11y').common).toBe(false);
  expect(entry.semantics).toEqual(before); expect(client(library, result, entry.descriptor)).toBe(result);
});
test('server removes only transcript serialized ceiling; client restores its visible bound without changing raw source semantics', () => {
  const result = server(library, entry.semantics, entry.descriptor);
  expect(fields(result).find(({ path }) => path === 'sentences.*.text').field.maxLength).toBeUndefined();
  expect(fields(entry.semantics).find(({ path }) => path === 'sentences.*.text').field.maxLength).toBe(1000);
  const changed = fields(result).filter(({ field }, index) => field !== fields(entry.semantics)[index].field);
  expect(changed.map(({ path }) => path)).toEqual(['sentences.*.text']);
  expect(server(library, result, entry.descriptor)).toBe(result);
  expect(fields(client(library, result, entry.descriptor)).find(({ path }) => path === 'sentences.*.text').field.maxLength).toBe(1000);
});
test('client selects per-instance AV and feedback compatibility without changing native audio fields or global blank-list bounds', () => {
  const result = client(library, entry.semantics, entry.descriptor);
  const plain = fields(result), raw = fields(entry.semantics);
  for (const path of ['sentences.*.sample', 'sentences.*.sampleAlternative']) {
    const field = plain.find(item => item.path === path).field, original = raw.find(item => item.path === path).field;
    expect(field.widget).toBe('createAudioDictationAudio');
    expect(field.type).toBe('audio'); expect(field.widgetExtensions).toBe(original.widgetExtensions);
  }
  const list = result.find(field => field.name === 'overallFeedback').fields[0];
  expect(list.widget).toBe('createAudioDictationFeedbackList');
  expect(list.min).toBe(1); expect(list.defaultNum).toBe(1);
  expect(list.widgets).toEqual([{ name: 'RangeList', label: 'Default' }]);
});
test.each(['wrong-machine', 'wrong-major', 'legacy1.4', 'wrong-patch', 'null'])('exact semantics helpers leave other versions untouched: %s', kind => {
  const name = { ...library }, descriptor = { ...entry.descriptor };
  let semantics = entry.semantics;
  if (kind === 'wrong-machine') name.machineName = 'H5P.MultiMediaChoice';
  if (kind === 'wrong-major') name.majorVersion = 2;
  if (kind === 'legacy1.4') name.minorVersion = descriptor.minorVersion = 4;
  if (kind === 'wrong-patch') descriptor.patchVersion = 10;
  if (kind === 'null') semantics = null;
  expect(client(name, semantics, descriptor)).toBe(semantics); expect(server(name, semantics, descriptor)).toBe(semantics);
});
test('response-only preparation clones known Text quotes, preserving answers/media/metadata/HTML and optional absence in source', () => {
  const source = audioDictationEditorFixture(), before = structuredClone(source.parameters);
  source.parameters.sentences[0].text = 'Teacher "answer" &amp; literal &amp;amp;';
  source.parameters.behaviour.textual.wordSeparator = ' ';
  const paramsBefore = structuredClone(source.parameters), result = prepare(source.library, source.parameters, entry.descriptor);
  expect(result.sentences[0].text).toBe('Teacher &quot;answer&quot; &amp; literal &amp;amp;');
  expect(result.sentences[0].sample).toBe(source.parameters.sentences[0].sample);
  expect(result.taskDescription).toBe(source.parameters.taskDescription);
  expect(result.behaviour.textual.wordSeparator).toBe(' ');
  expect(result.sentences[1]).not.toHaveProperty('sampleAlternative');
  expect(source.parameters).toEqual(paramsBefore); expect(prepare(source.library, result, entry.descriptor)).toBe(result);
  expect(before.sentences).toHaveLength(2);
});
test.each(['H5P.BranchingScenario 1.10', 'H5P.InteractiveVideo 1.28'])('actual native child recursion is scoped while metadata/copyright remain opaque: %s', root => {
  const fixture = audioDictationEditorFixture(); fixture.parameters.sentences[0].text = 'Teacher "answer"';
  const child = { library: fixture.library, params: fixture.parameters, metadata: fixture.metadata, subContentId: '11111111-aaaa-4bbb-8ccc-123456789abc' };
  const params = { children: [child], metadata: { fake: child }, copyright: { fake: child }, unrelated: { library: 'H5P.Dictation 1.4', params: fixture.parameters } };
  const result = prepare(root, params, entry.descriptor);
  expect(result.children[0].params.sentences[0].text).toBe('Teacher &quot;answer&quot;');
  expect(result.children[0].metadata).toBe(child.metadata); expect(result.metadata).toBe(params.metadata); expect(result.copyright).toBe(params.copyright);
  expect(result.unrelated).toBe(params.unrelated);
});
test.each(['&amp;', '&quot;', '&#039;', '汉', '🙂'])('full native transcript visible boundary accepts serialized expansion: %s', token => {
  const params = audioDictationEditorFixture().parameters;
  const text = token === '🙂' ? token.repeat(500) : token.repeat(1000);
  params.sentences[0].text = text;
  expect(validate('H5P.Dictation 1.3', params, entry.descriptor)).toBe(params);
  params.sentences[0].text += 'x';
  expect(() => validate('H5P.Dictation 1.3', params, entry.descriptor)).toThrow(/1,000 visible/);
});
test.each(['x'.repeat(1001), '\u0344'.repeat(501), '\ud800', 12, null])('invalid visible transcript fails without normalization: %s', value => {
  const params = audioDictationEditorFixture().parameters; params.sentences[0].text = value;
  expect(() => validate('H5P.Dictation 1.3', params, entry.descriptor)).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
  expect(params.sentences[0].text).toBe(value);
});
test('save guard validates actual nested Dictation but ignores metadata references, unrelated versions and descriptor mismatches', () => {
  const params = audioDictationEditorFixture().parameters; params.sentences[0].text = 'x'.repeat(1001);
  const child = { library: 'H5P.Dictation 1.3', params };
  expect(() => validate('H5P.BranchingScenario 1.10', { children: [child] }, entry.descriptor)).toThrow();
  const opaque = { metadata: child, copyright: child, legacy: { ...child, library: 'H5P.Dictation 1.4' } };
  expect(validate('H5P.BranchingScenario 1.10', opaque, entry.descriptor)).toBe(opaque);
  expect(validate('H5P.Dictation 1.4', params, entry.descriptor)).toBe(params);
  expect(validate('H5P.Dictation 1.3', params, { ...entry.descriptor, patchVersion: 10 })).toBe(params);
});
test('client script retains installed Text constructor/prototype and idempotently registers separate SPACE widget', () => {
  const context = { window: {} }; vm.runInNewContext(script(), context);
  function Text() {} Text.prototype.validate = () => true;
  context.window.H5PEditor = { Text, widgets: { text: Text } };
  vm.runInNewContext(script(), context); const ns = context.window.H5PEditor, first = ns.widgets.createAudioDictationPlainText;
  expect(Object.getPrototypeOf(first.prototype)).toBe(Text.prototype); expect(ns.Text).toBe(Text);
  expect(ns.widgets.createAudioDictationWordSeparator).not.toBe(first);
  vm.runInNewContext(script(), context); expect(ns.widgets.createAudioDictationPlainText).toBe(first);
});
test('installer guards every underlying native save before work, preserves this/args/result/errors, and remains idempotent', async () => {
  const fixture = audioDictationEditorFixture(), result = { id: 'teacher-content', metadata: fixture.metadata }, failure = new Error('native save failure');
  const data = { name: 'H5P.Dictation', version: { major: 1, minor: 3 }, semantics: entry.semantics };
  const editor = { getLibraryData: jest.fn(async function (...args) { expect(this).toBe(editor); expect(args).toEqual(['test']); return data; }),
    saveOrUpdateContentReturnMetaData: jest.fn(async function (...args) { expect(this).toBe(editor); if (args[0] === 'fail') throw failure; return result; }) };
  const nativeSave = editor.saveOrUpdateContentReturnMetaData;
  install(editor, () => entry.descriptor); const save = editor.saveOrUpdateContentReturnMetaData, libraryData = editor.getLibraryData;
  install(editor, () => entry.descriptor); expect(editor.saveOrUpdateContentReturnMetaData).toBe(save); expect(editor.getLibraryData).toBe(libraryData);
  const args = [undefined, fixture.parameters, fixture.metadata, fixture.library, { id: 'teacher' }];
  expect(await editor.saveOrUpdateContentReturnMetaData(...args)).toBe(result);
  fixture.parameters.sentences[0].text = 'x'.repeat(1001);
  await expect(editor.saveOrUpdateContentReturnMetaData(...args)).rejects.toThrow(/1,000 visible/);
  expect(nativeSave).toHaveBeenCalledTimes(1); expect(nativeSave).toHaveBeenCalledWith(...args);
  expect(editor.saveOrUpdateContentReturnMetaData).toBe(save);
  fixture.parameters.sentences[0].text = 'teacher';
  await expect(editor.saveOrUpdateContentReturnMetaData('fail', ...args.slice(1))).rejects.toBe(failure);
  const actual = await editor.getLibraryData('test');
  expect(fields(actual.semantics).find(({ path }) => path === 'sentences.*.text').field.maxLength).toBe(1000);
  expect(data.semantics).toBe(entry.semantics);
});
test('actual Lumi manager customization and editor client data compose without editing installed JSON or legacy1.4', async () => {
  const storage = new H5PServer.fsImplementations.FileLibraryStorage(new URL('../../h5p-libs/', import.meta.url).pathname);
  const file = new URL('../../h5p-libs/H5P.Dictation-1.3/semantics.json', import.meta.url), before = await fs.readFile(file, 'utf8');
  const editor = new H5PServer.H5PEditor({ load: async () => undefined, save: async () => {} }, new H5PServer.H5PConfig(), storage, {}, {}, undefined, undefined,
    { customization: { alterLibrarySemantics: (name, semantics) => server(name, semantics, entry.descriptor) } });
  install(editor, entry.descriptor);
  const raw = await editor.libraryManager.getSemantics(library), visible = await editor.getLibraryData('H5P.Dictation', 1, 3, 'en');
  expect(fields(raw).find(({ path }) => path === 'sentences.*.text').field.maxLength).toBeUndefined();
  expect(fields(visible.semantics).find(({ path }) => path === 'sentences.*.text').field.maxLength).toBe(1000);
  const legacy = await editor.libraryManager.getSemantics({ ...library, minorVersion: 4 });
  expect(fields(legacy).find(({ path }) => path === 'sentences.*.text').field.maxLength).toBe(1000);
  expect(await fs.readFile(file, 'utf8')).toBe(before);
});
