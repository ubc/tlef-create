import fs from 'node:fs/promises';
import vm from 'node:vm';
import { expect, jest, test } from '@jest/globals';
import H5PServer from '@lumieducation/h5p-server';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { imageMultipleHotspotQuestionEditorFixture } from '../fixtures/imageMultipleHotspotQuestionEditorFixture.js';
import { imageMultipleHotspotQuestionEditorSemantics as client,
  prepareImageMultipleHotspotQuestionEditorParameters as prepare,
  imageMultipleHotspotQuestionEditorTextSupportScript as script,
  installImageMultipleHotspotQuestionEditorSemantics as install }
  from '../../services/imageMultipleHotspotQuestionEditorSemantics.js';
const entry = getStudioCatalog().libraries.get('H5P.ImageMultipleHotspotQuestion 1.0');
const library = { machineName: 'H5P.ImageMultipleHotspotQuestion', majorVersion: 1, minorVersion: 0 };
function fields(items, path = []) {
  return items.flatMap(field => {
    const next = [...path, field.name];
    return [{ path: next.join('.'), field }, ...(Array.isArray(field.fields) ? fields(field.fields, next) : []),
      ...(field.type === 'list' && field.field?.fields ? fields(field.field.fields, [...next, '*']) : [])];
  });
}
test('exact client semantics specialize six actual Text definitions only, keeping native wizard/drawing/number/geometry intact', () => {
  const before = structuredClone(entry.semantics), actual = client(library, entry.semantics, entry.descriptor);
  const plain = fields(actual).filter(({ field }) => field.widget === 'createImageMultipleHotspotQuestionPlainText');
  expect(plain).toHaveLength(6);
  expect(plain.find(x => x.path.endsWith('.taskDescription')).field.maxLength).toBe(2000);
  expect(plain.filter(x => !x.path.endsWith('.taskDescription')).every(x => x.field.maxLength === 255)).toBe(true);
  expect(actual[0].widget).toBe('wizard');
  const all = fields(actual);
  expect(all.find(x => x.path.endsWith('.hotspotSettings')).field.widget).toBe('imageMultipleHotspotQuestion');
  expect(all.find(x => x.path.endsWith('.numberHotspots')).field).toEqual(fields(entry.semantics).find(x => x.path.endsWith('.numberHotspots')).field);
  expect(all.find(x => x.path.endsWith('.computedSettings')).field).toBe(fields(entry.semantics).find(x => x.path.endsWith('.computedSettings')).field);
  expect(entry.semantics).toEqual(before); expect(client(library, actual, entry.descriptor)).toBe(actual);
  expect(fields(entry.semantics).filter(x => x.field.type === 'text').every(x => x.field.maxLength === undefined)).toBe(true);
});
test.each(['wrong-machine', 'wrong-major', 'wrong-minor', 'wrong-patch', 'missing-descriptor', 'no-semantics'])('unrelated native data remains identity: %s', kind => {
  const name = { ...library }, descriptor = { ...entry.descriptor };
  let semantics = entry.semantics, target = descriptor;
  if (kind === 'wrong-machine') name.machineName = 'H5P.ImageHotspotQuestion';
  if (kind === 'wrong-major') name.majorVersion = 2;
  if (kind === 'wrong-minor') name.minorVersion = 1;
  if (kind === 'wrong-patch') descriptor.patchVersion = 2;
  if (kind === 'missing-descriptor') target = undefined;
  if (kind === 'no-semantics') semantics = null;
  expect(client(name, semantics, target)).toBe(semantics);
});
test('response quotes only known Text values without flattening background group or touching threshold/key/media/copyright', () => {
  const fixture = imageMultipleHotspotQuestionEditorFixture(), source = fixture.parameters;
  const before = structuredClone(source), actual = prepare(fixture.library, source, entry.descriptor);
  const from = source.imageMultipleHotspotQuestion, to = actual.imageMultipleHotspotQuestion;
  expect(to.backgroundImageSettings.questionTitle).toContain('&quot;statistics&quot;');
  expect(to.backgroundImageSettings.backgroundImage).toBe(from.backgroundImageSettings.backgroundImage);
  expect(to.hotspotSettings.taskDescription).toContain('&quot;targets&quot;');
  expect(to.hotspotSettings.hotspotName).toContain('&quot;target name&quot;');
  for (const [i, region] of to.hotspotSettings.hotspot.entries()) {
    expect(region.userSettings.feedbackText).toContain('&quot;feedback&quot;');
    expect(region.computedSettings).toBe(from.hotspotSettings.hotspot[i].computedSettings);
    expect(region.userSettings.correct).toBe(from.hotspotSettings.hotspot[i].userSettings.correct);
  }
  expect(to.hotspotSettings.numberHotspots).toBe(from.hotspotSettings.numberHotspots);
  expect(source).toEqual(before); expect(prepare(fixture.library, actual, entry.descriptor)).toBe(actual);
});
test.each(['H5P.Column 1.18', 'H5P.InteractiveVideo 1.28'])('only actual typed nested native children are prepared in %s; no parent support implied', root => {
  const fixture = imageMultipleHotspotQuestionEditorFixture();
  const child = { library: fixture.library, params: fixture.parameters, metadata: fixture.metadata, subContentId: 'teacher-child' };
  const source = { children: [child], metadata: { native: child }, copyright: { native: child },
    unrelated: { ...child, library: 'H5P.ImageMultipleHotspotQuestion 1.1' } };
  const actual = prepare(root, source, entry.descriptor);
  expect(actual.children[0].params.imageMultipleHotspotQuestion.hotspotSettings.taskDescription).toContain('&quot;');
  expect(actual.children[0].metadata).toBe(child.metadata); expect(actual.metadata).toBe(source.metadata);
  expect(actual.copyright).toBe(source.copyright); expect(actual.unrelated).toBe(source.unrelated);
});
test.each([undefined, { ...entry.descriptor, patchVersion: 2 }])('preparation requires exact installed descriptor', descriptor => {
  const source = imageMultipleHotspotQuestionEditorFixture().parameters;
  expect(prepare('H5P.ImageMultipleHotspotQuestion 1.0', source, descriptor)).toBe(source);
});
test('support script installs an idempotent real Text subtype without changing Text/AV/Image/Wizard/hotspot constructors or prototypes', () => {
  const context = { window: {} }; vm.runInNewContext(script(), context);
  function Text() {} function Image() {} function Wizard() {} function Hotspots() {} function AV() {}
  Text.prototype.validate = () => true; const nativeValidate = Text.prototype.validate;
  context.window.H5PEditor = { Text, AV, Wizard, ImageMultipleHotspotQuestion: Hotspots, widgets: { text: Text, image: Image } };
  vm.runInNewContext(script(), context); const ns = context.window.H5PEditor, subtype = ns.widgets.createImageMultipleHotspotQuestionPlainText;
  expect(Object.getPrototypeOf(subtype.prototype)).toBe(Text.prototype);
  expect(ns.Text).toBe(Text); expect(ns.widgets.text).toBe(Text); expect(ns.widgets.image).toBe(Image);
  expect(ns.Wizard).toBe(Wizard); expect(ns.ImageMultipleHotspotQuestion).toBe(Hotspots); expect(ns.AV).toBe(AV);
  expect(Text.prototype.validate).toBe(nativeValidate);
  vm.runInNewContext(script(), context); expect(ns.widgets.createImageMultipleHotspotQuestionPlainText).toBe(subtype);
});
test('per-editor installer preserves receiver/arguments/results/errors and leaves all save/import boundaries unwrapped', async () => {
  const data = { name: library.machineName, version: { major: 1, minor: 0 }, semantics: entry.semantics };
  const failure = new Error('native failure'), args = ['H5P.ImageMultipleHotspotQuestion', 1, 0, 'fr'];
  const original = jest.fn(async function (...values) { expect(this).toBe(editor); if (values[0] === 'fail') throw failure; expect(values).toEqual(args); return data; });
  const nativeSave = jest.fn(), nativeStore = jest.fn(), editor = { getLibraryData: original,
    saveOrUpdateContentReturnMetaData: nativeSave, contentManager: { createOrUpdateContent: nativeStore } };
  install(editor, () => entry.descriptor); const wrapped = editor.getLibraryData; install(editor, entry.descriptor);
  expect(editor.getLibraryData).toBe(wrapped); expect(editor.saveOrUpdateContentReturnMetaData).toBe(nativeSave);
  expect(editor.contentManager.createOrUpdateContent).toBe(nativeStore);
  const result = await editor.getLibraryData(...args);
  expect(result.semantics).not.toBe(data.semantics); expect(result.name).toBe(data.name);
  expect(fields(result.semantics).find(x => x.path.endsWith('.taskDescription')).field.maxLength).toBe(2000);
  await expect(editor.getLibraryData('fail')).rejects.toBe(failure);
});
test('actual installed SDK client semantics are separate from the raw library manager without introducing a native server ceiling', async () => {
  const filename = new URL('../../h5p-libs/H5P.ImageMultipleHotspotQuestion-1.0/semantics.json', import.meta.url);
  const before = await fs.readFile(filename, 'utf8');
  const editor = new H5PServer.H5PEditor({ load: async () => undefined, save: async () => {} },
    new H5PServer.H5PConfig(), new H5PServer.fsImplementations.FileLibraryStorage(new URL('../../h5p-libs/', import.meta.url).pathname), {}, {}, undefined, undefined);
  install(editor, entry.descriptor);
  const raw = await editor.libraryManager.getSemantics(library), visible = await editor.getLibraryData(library.machineName, 1, 0, 'en');
  expect(fields(raw).find(x => x.path.endsWith('.taskDescription')).field.maxLength).toBeUndefined();
  expect(fields(visible.semantics).find(x => x.path.endsWith('.taskDescription')).field.maxLength).toBe(2000);
  expect(await fs.readFile(filename, 'utf8')).toBe(before);
});
