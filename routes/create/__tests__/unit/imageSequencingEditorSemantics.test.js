import fs from 'node:fs/promises';
import vm from 'node:vm';
import { expect, jest, test } from '@jest/globals';
import H5PServer from '@lumieducation/h5p-server';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { imageSequencingEditorFixture } from '../fixtures/imageSequencingEditorFixture.js';
import { imageSequencingEditorSemantics as client, prepareImageSequencingEditorParameters as prepare,
  imageSequencingEditorTextSupportScript as script, installImageSequencingEditorSemantics as install }
  from '../../services/imageSequencingEditorSemantics.js';

const entry = getStudioCatalog().libraries.get('H5P.ImageSequencing 1.1');
const library = { machineName: 'H5P.ImageSequencing', majorVersion: 1, minorVersion: 1 };
function fields(items, path = []) {
  return items.flatMap(field => {
    const next = [...path, field.name];
    return field.type === 'group' ? fields(field.fields, next) : field.type === 'list'
      ? fields(field.field.fields, [...next, '*']) : [{ path: next.join('.'), field }];
  });
}
test('exact client uses task2000, protected255 and actual AV without mutating native semantics', () => {
  const before = structuredClone(entry.semantics), actual = client(library, entry.semantics, entry.descriptor);
  const plain = fields(actual).filter(({ field }) => field.widget === 'createImageSequencingPlainText');
  expect(plain).toHaveLength(14);
  expect(plain.find(x => x.path === 'taskDescription').field.maxLength).toBe(2000);
  expect(plain.filter(x => x.path !== 'taskDescription').every(x => x.field.maxLength === 255)).toBe(true);
  expect(fields(actual).find(x => x.path === 'sequenceImages.*.audio').field).toMatchObject({ type: 'audio', optional: true, widget: 'createImageSequencingAudio' });
  expect(actual.find(x => x.name === 'l10n').common).toBe(false);
  expect(actual.find(x => x.name === 'l10n').fields.every(x => x.common !== true)).toBe(true);
  expect(entry.semantics).toEqual(before); expect(client(library, actual, entry.descriptor)).toBe(actual);
  expect(fields(entry.semantics).filter(x => x.field.type === 'text').every(x => x.field.maxLength === undefined)).toBe(true);
});
test.each(['wrong-machine', 'wrong-major', 'wrong-minor', 'wrong-patch', 'missing-descriptor', 'no-semantics'])('other native data remains unchanged: %s', kind => {
  const name = { ...library }, descriptor = { ...entry.descriptor };
  let semantics = entry.semantics, target = descriptor;
  if (kind === 'wrong-machine') name.machineName = 'H5P.Dictation';
  if (kind === 'wrong-major') name.majorVersion = 2;
  if (kind === 'wrong-minor') name.minorVersion = 2;
  if (kind === 'wrong-patch') descriptor.patchVersion = 1;
  if (kind === 'missing-descriptor') target = undefined;
  if (kind === 'no-semantics') semantics = null;
  expect(client(name, semantics, target)).toBe(semantics);
});
test('response quotes only known plain values and leaves all root/flat image/audio attribution untouched', () => {
  const source = imageSequencingEditorFixture(); source.parameters.taskDescription = 'Teacher "task" &amp; literal &amp;amp;';
  source.parameters.sequenceImages[0].imageDescription = 'Teacher "caption"';
  const before = structuredClone(source.parameters), actual = prepare(source.library, source.parameters, entry.descriptor);
  expect(actual.taskDescription).toBe('Teacher &quot;task&quot; &amp; literal &amp;amp;');
  expect(actual.sequenceImages[0].imageDescription).toBe('Teacher &quot;caption&quot;');
  expect(actual.sequenceImages[0].image).toBe(source.parameters.sequenceImages[0].image);
  expect(actual.sequenceImages[0].audio).toBe(source.parameters.sequenceImages[0].audio);
  expect(source.parameters).toEqual(before); expect(prepare(source.library, actual, entry.descriptor)).toBe(actual);
});
test.each(['H5P.Column 1.18', 'H5P.InteractiveVideo 1.28'])('native response recursion in %s does not establish a supported container', root => {
  const fixture = imageSequencingEditorFixture(); fixture.parameters.taskDescription = 'Teacher "task"';
  const child = { library: fixture.library, params: fixture.parameters, metadata: fixture.metadata, subContentId: 'teacher-child' };
  const source = { children: [child], metadata: { native: child }, copyright: { native: child },
    unrelated: { ...child, library: 'H5P.ImageSequencing 1.2' } };
  const actual = prepare(root, source, entry.descriptor);
  expect(actual.children[0].params.taskDescription).toBe('Teacher &quot;task&quot;');
  expect(actual.children[0].metadata).toBe(child.metadata); expect(actual.metadata).toBe(source.metadata);
  expect(actual.copyright).toBe(source.copyright); expect(actual.unrelated).toBe(source.unrelated);
});
test.each([undefined, { ...entry.descriptor, patchVersion: 1 }])('response preparation ignores nonexact descriptors', descriptor => {
  const source = imageSequencingEditorFixture().parameters;
  expect(prepare('H5P.ImageSequencing 1.1', source, descriptor)).toBe(source);
});
test('support script installs distinct idempotent Text/AV subtypes without changing native constructors or prototypes', () => {
  const context = { window: {} }; vm.runInNewContext(script(), context);
  function Text() {} function AV() {}
  Text.prototype.validate = () => true; AV.prototype.setCopyright = () => {};
  const nativeValidate = Text.prototype.validate, nativeCopyright = AV.prototype.setCopyright;
  context.window.H5PEditor = { Text, AV, widgets: { text: Text, audio: AV } };
  vm.runInNewContext(script(), context); const ns = context.window.H5PEditor;
  const text = ns.widgets.createImageSequencingPlainText, audio = ns.widgets.createImageSequencingAudio;
  expect(Object.getPrototypeOf(text.prototype)).toBe(Text.prototype); expect(Object.getPrototypeOf(audio.prototype)).toBe(AV.prototype);
  expect(ns.Text).toBe(Text); expect(ns.AV).toBe(AV); expect(ns.widgets.text).toBe(Text); expect(ns.widgets.audio).toBe(AV);
  expect(Text.prototype.validate).toBe(nativeValidate); expect(AV.prototype.setCopyright).toBe(nativeCopyright);
  vm.runInNewContext(script(), context); expect(ns.widgets.createImageSequencingPlainText).toBe(text); expect(ns.widgets.createImageSequencingAudio).toBe(audio);
});
test('per-editor installer preserves receiver/arguments/results/errors and never wraps save or ContentManager/import', async () => {
  const data = { name: library.machineName, version: { major: 1, minor: 1 }, semantics: entry.semantics };
  const failure = new Error('native failure'), args = ['H5P.ImageSequencing', 1, 1, 'fr'];
  const original = jest.fn(async function (...values) { expect(this).toBe(editor); if (values[0] === 'fail') throw failure; expect(values).toEqual(args); return data; });
  const nativeSave = jest.fn(), nativeStore = jest.fn(), editor = { getLibraryData: original,
    saveOrUpdateContentReturnMetaData: nativeSave, contentManager: { createOrUpdateContent: nativeStore } };
  install(editor, () => entry.descriptor); const wrapped = editor.getLibraryData; install(editor, entry.descriptor);
  expect(editor.getLibraryData).toBe(wrapped); expect(editor.saveOrUpdateContentReturnMetaData).toBe(nativeSave);
  expect(editor.contentManager.createOrUpdateContent).toBe(nativeStore);
  const result = await editor.getLibraryData(...args);
  expect(result.semantics).not.toBe(data.semantics); expect(result.name).toBe(data.name);
  expect(result.semantics.find(x => x.name === 'taskDescription').maxLength).toBe(2000);
  await expect(editor.getLibraryData('fail')).rejects.toBe(failure);
});
test('actual LibraryManager and SDK client have separate semantics without a new raw server ceiling', async () => {
  const location = new URL('../../h5p-libs/', import.meta.url).pathname;
  const filename = new URL('../../h5p-libs/H5P.ImageSequencing-1.1/semantics.json', import.meta.url);
  const before = await fs.readFile(filename, 'utf8');
  const editor = new H5PServer.H5PEditor({ load: async () => undefined, save: async () => {} },
    new H5PServer.H5PConfig(), new H5PServer.fsImplementations.FileLibraryStorage(location), {}, {}, undefined, undefined);
  install(editor, entry.descriptor);
  const raw = await editor.libraryManager.getSemantics(library), visible = await editor.getLibraryData(library.machineName, 1, 1, 'en');
  expect(raw.find(x => x.name === 'taskDescription').maxLength).toBeUndefined();
  expect(visible.semantics.find(x => x.name === 'taskDescription').maxLength).toBe(2000);
  expect(await fs.readFile(filename, 'utf8')).toBe(before);
});
