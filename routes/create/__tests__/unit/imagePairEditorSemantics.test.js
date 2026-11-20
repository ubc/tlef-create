import fs from 'node:fs/promises';
import { expect, test } from '@jest/globals';
import H5PServer from '@lumieducation/h5p-server';
import LibraryManager from '@lumieducation/h5p-server/build/src/LibraryManager.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { imagePairEditorSemantics as customize, installImagePairEditorSemantics,
  prepareImagePairEditorParameters } from '../../services/imagePairEditorSemantics.js';
const entry = getStudioCatalog().libraries.get('H5P.ImagePair 1.4');
const library = { machineName: 'H5P.ImagePair', majorVersion: 1, minorVersion: 4 };
test('editor-only quote encoding is scoped and idempotent without changing stored native parameters', () => {
  const original = { taskDescription: 'Read "energy" &amp; teacher pairs.', cards: [{ image: { path: 'teacher.png' } }], behaviour: false };
  const before = structuredClone(original), prepared = prepareImagePairEditorParameters('H5P.ImagePair 1.4', original, entry.descriptor);
  expect(prepared.taskDescription).toBe('Read &quot;energy&quot; &amp; teacher pairs.');
  expect(prepareImagePairEditorParameters('H5P.ImagePair 1.4', prepared, entry.descriptor)).toBe(prepared);
  expect(prepareImagePairEditorParameters('H5P.ImageHotspots 1.10', original, entry.descriptor)).toBe(original);
  expect(prepareImagePairEditorParameters('H5P.ImagePair 1.4', original, { ...entry.descriptor, patchVersion: 1 })).toBe(original);
  expect(prepared.cards).toEqual(original.cards); expect(prepared.behaviour).toBe(false); expect(original).toEqual(before);
});
test('only the installed required plain task field gets the generation limit without mutating raw semantics', () => {
  const before = structuredClone(entry.semantics), changed = customize(library, entry.semantics, entry.descriptor);
  const task = changed.find(field => field.name === 'taskDescription');
  expect(task).toMatchObject({ type: 'text', maxLength: 2000, widget: 'createImagePairTaskText' });
  expect(entry.semantics).toEqual(before);
  expect(changed.filter(field => field.name !== 'taskDescription')).toEqual(before.filter(field => field.name !== 'taskDescription'));
  expect(entry.semantics.find(field => field.name === 'taskDescription')).not.toHaveProperty('maxLength');
});
test.each(['other-library', 'old-major', 'old-minor', 'patch', 'html', 'optional', 'explicit-bound', 'missing-task'])
('does not widen %s editor semantics', kind => {
  const name = { ...library }, descriptor = { ...entry.descriptor }, semantics = structuredClone(entry.semantics);
  const task = semantics.find(field => field.name === 'taskDescription');
  if (kind === 'other-library') name.machineName = 'H5P.MemoryGame';
  if (kind === 'old-major') name.majorVersion = 0;
  if (kind === 'old-minor') name.minorVersion = 3;
  if (kind === 'patch') descriptor.patchVersion = 1;
  if (kind === 'html') task.widget = 'html';
  if (kind === 'optional') task.optional = true;
  if (kind === 'explicit-bound') task.maxLength = 255;
  if (kind === 'missing-task') semantics.splice(semantics.indexOf(task), 1);
  expect(customize(name, semantics, descriptor)).toBe(semantics);
});
test('actual Lumi client library-data response gets 2000 while server LibraryManager and vendor semantics retain the original unbounded entity representation', async () => {
  const filename = new URL('../../h5p-libs/H5P.ImagePair-1.4/semantics.json', import.meta.url);
  const before = await fs.readFile(filename, 'utf8');
  const storage = new H5PServer.fsImplementations.FileLibraryStorage(new URL('../../h5p-libs/', import.meta.url).pathname);
  const cache = { load: async () => undefined, save: async () => {} }, config = new H5PServer.H5PConfig();
  config.coreApiVersion = { major: 1, minor: 28 };
  const editor = new H5PServer.H5PEditor(cache, config, storage, {}, {});
  installImagePairEditorSemantics(editor, entry.descriptor);
  const actual = await editor.getLibraryData('H5P.ImagePair', 1, 4, 'en');
  expect(actual.semantics.find(field => field.name === 'taskDescription').maxLength).toBe(2000);
  const serverSemantics = await editor.libraryManager.getSemantics(library);
  expect(serverSemantics.find(field => field.name === 'taskDescription')).not.toHaveProperty('maxLength');
  expect(actual.semantics.find(field => field.name === 'behaviour')).toEqual(entry.semantics.find(field => field.name === 'behaviour'));
  expect(await fs.readFile(filename, 'utf8')).toBe(before);
});
