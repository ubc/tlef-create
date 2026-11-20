import fs from 'node:fs/promises';
import vm from 'node:vm';
import { expect, test } from '@jest/globals';
import H5PServer from '@lumieducation/h5p-server';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { imageHotspotQuestionOwnedFixture } from '../fixtures/imageHotspotQuestionOwnedFixture.js';
import { imageHotspotQuestionEditorSemantics as customize, installImageHotspotQuestionEditorSemantics,
  prepareImageHotspotQuestionEditorParameters as prepare, imageHotspotQuestionEditorTextSupportScript } from '../../services/imageHotspotQuestionEditorSemantics.js';

const entry = getStudioCatalog().libraries.get('H5P.ImageHotspotQuestion 1.8');
const library = { machineName: 'H5P.ImageHotspotQuestion', majorVersion: 1, minorVersion: 8 };
const settings = value => value.imageHotspotQuestion.hotspotSettings;
function allText(fields, prefix = []) {
  return fields.flatMap(field => {
    const path = [...prefix, field.name];
    return field.type === 'text' ? [{ path: path.join('.'), field }]
      : field.type === 'group' ? allText(field.fields, path)
        : field.type === 'list' ? allText(field.field.fields, [...path, '*']) : [];
  });
}
test('only seven installed user-editable Text definitions use the exact-library client subtype and 255 limit', () => {
  const before = structuredClone(entry.semantics), changed = customize(library, entry.semantics, entry.descriptor);
  const text = allText(changed), fixed = text.filter(({ field }) => field.widget === 'createImageHotspotQuestionPlainText');
  expect(fixed).toHaveLength(7); expect(fixed.every(({ field }) => field.maxLength === 255)).toBe(true);
  expect(fixed.find(({ path }) => path.endsWith('taskDescription')).field.optional).toBe(true);
  expect(text.find(({ path }) => path.endsWith('computedSettings.figure')).field).not.toHaveProperty('widget');
  expect(entry.semantics).toEqual(before); expect(allText(entry.semantics).every(({ field }) => field.maxLength === undefined)).toBe(true);
  expect(customize(library, changed, entry.descriptor)).toBe(changed);
});
test.each(['machine', 'major', 'minor', 'descriptor-machine', 'patch', 'null-semantics', 'empty-semantics'])
('client semantics ignore unrelated or unknown input: %s', kind => {
  const name = { ...library }, descriptor = { ...entry.descriptor }; let semantics = structuredClone(entry.semantics);
  if (kind === 'machine') name.machineName = 'H5P.ImageHotspots';
  if (kind === 'major') name.majorVersion = 2;
  if (kind === 'minor') name.minorVersion = 9;
  if (kind === 'descriptor-machine') descriptor.machineName = 'H5P.ImageHotspots';
  if (kind === 'patch') descriptor.patchVersion = 23;
  if (kind === 'null-semantics') semantics = null;
  if (kind === 'empty-semantics') semantics = [];
  expect(customize(name, semantics, descriptor)).toBe(semantics);
});
test.each(['html', 'textarea', 'explicit-limit', 'wrong-type'])('does not replace a customized task field: %s', kind => {
  const semantics = structuredClone(entry.semantics), task = semantics[0].fields[1].fields[0];
  if (kind === 'html' || kind === 'textarea') task.widget = kind;
  if (kind === 'explicit-limit') task.maxLength = 400;
  if (kind === 'wrong-type') task.type = 'number';
  const result = customize(library, semantics, entry.descriptor);
  expect(result[0].fields[1].fields[0]).toBe(task);
});
test('response-only preparation clones just quoted Text branches, preserving media, geometry, absence and unknown fields', () => {
  const { source } = imageHotspotQuestionOwnedFixture(), params = source.parameters, hotspot = settings(params);
  hotspot.taskDescription = 'Find "teacher target" &amp; literal &amp;amp;.';
  hotspot.hotspot[0].userSettings.feedbackText = 'Teacher "correct" &amp; literal.';
  hotspot.noneSelectedFeedback = 'Teacher "outside"'; hotspot.l10n.closeText = 'Close "teacher"';
  params.scoreBarLabel = 'Teacher "points" :num / :total'; params.a11yRetry = 'Retry "teacher" task';
  params.unknownTeacherField = 'Do not encode "unknown"'; delete hotspot.l10n.retryText;
  const snapshot = structuredClone(params), prepared = prepare(source.library, params, entry.descriptor);
  expect(settings(prepared).taskDescription).toBe('Find &quot;teacher target&quot; &amp; literal &amp;amp;.');
  expect(settings(prepared).hotspot[0].userSettings.feedbackText).toBe('Teacher &quot;correct&quot; &amp; literal.');
  expect(prepared.unknownTeacherField).toBe(params.unknownTeacherField); expect(settings(prepared).l10n).not.toHaveProperty('retryText');
  expect(prepared.imageHotspotQuestion.backgroundImageSettings).toBe(params.imageHotspotQuestion.backgroundImageSettings);
  expect(settings(prepared).hotspot[0].computedSettings).toBe(hotspot.hotspot[0].computedSettings);
  expect(params).toEqual(snapshot); expect(prepare(source.library, prepared, entry.descriptor)).toBe(prepared);
  expect(prepare('H5P.ImageHotspots 1.10', params, entry.descriptor)).toBe(params);
  expect(prepare(source.library, params, { ...entry.descriptor, patchVersion: 23 })).toBe(params);
});
test('subtype registration is inactive without Text and idempotent without replacing the real Text constructor', () => {
  const context = { window: {} }; vm.runInNewContext(imageHotspotQuestionEditorTextSupportScript(), context);
  function Text() {} Text.prototype.validate = () => true;
  context.window.H5PEditor = { Text, widgets: {} }; vm.runInNewContext(imageHotspotQuestionEditorTextSupportScript(), context);
  const ctor = context.window.H5PEditor.widgets.createImageHotspotQuestionPlainText;
  expect(context.window.H5PEditor.Text).toBe(Text); expect(ctor.prototype.validate).toBe(Text.prototype.validate);
  vm.runInNewContext(imageHotspotQuestionEditorTextSupportScript(), context);
  expect(context.window.H5PEditor.widgets.createImageHotspotQuestionPlainText).toBe(ctor);
});
test('actual Lumi client data is specialized while raw server semantics and vendored files remain unchanged', async () => {
  const filename = new URL('../../h5p-libs/H5P.ImageHotspotQuestion-1.8/semantics.json', import.meta.url), before = await fs.readFile(filename, 'utf8');
  const storage = new H5PServer.fsImplementations.FileLibraryStorage(new URL('../../h5p-libs/', import.meta.url).pathname);
  const cache = { load: async () => undefined, save: async () => {} }, config = new H5PServer.H5PConfig(); config.coreApiVersion = { major: 1, minor: 28 };
  const editor = new H5PServer.H5PEditor(cache, config, storage, {}, {});
  installImageHotspotQuestionEditorSemantics(editor, () => entry.descriptor);
  const data = await editor.getLibraryData('H5P.ImageHotspotQuestion', 1, 8, 'en');
  expect(allText(data.semantics).filter(({ field }) => field.widget === 'createImageHotspotQuestionPlainText')).toHaveLength(7);
  const server = await editor.libraryManager.getSemantics(library);
  expect(server).toEqual(entry.semantics); expect(allText(server).every(({ field }) => field.maxLength === undefined && field.widget === undefined)).toBe(true);
  expect(await fs.readFile(filename, 'utf8')).toBe(before);
});
