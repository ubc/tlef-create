import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, expect, jest, test } from '@jest/globals';
import H5PEditorModule from '@lumieducation/h5p-server/build/src/H5PEditor.js';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import H5PContent from '../../models/H5PContent.js';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import { imageJuxtapositionOwnedFixture } from '../../../../e2e/support/imageJuxtapositionFixtures.mjs';
import { buildImageJuxtapositionPinInput } from '../../../../scripts/h5p-live-image-juxtaposition-smoke.mjs';

const H5PEditor = H5PEditorModule.default || H5PEditorModule;
let editor;
const actualLumi = await import('../../services/lumiService.js');
jest.unstable_mockModule('../../services/lumiService.js', () => ({ ...actualLumi, getEditor: () => editor }));
const { createMediaVersionStore } = await import('../../services/h5pMediaVersionService.js');
const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const roots = [];
afterEach(async () => { jest.restoreAllMocks(); await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))); });
async function setup(change = () => {}) {
  const fixture = imageJuxtapositionOwnedFixture({ variant: 'alpha', orientation: 'vertical', startingPosition: 0 }), importedId = 1234567890;
  const source = new H5PContent({ owner, quiz: quizId, lumiContentId: importedId, title: fixture.title, mainLibrary: 'H5P.ImageJuxtaposition', source: 'import' });
  await source.validate();
  const metadata = new ContentMetadata({ ...structuredClone(fixture.metadata), title: fixture.title, mainLibrary: 'H5P.ImageJuxtaposition',
    preloadedDependencies: [{ machineName: 'H5P.ImageJuxtaposition', majorVersion: 1, minorVersion: 5 }] });
  const parameters = structuredClone(fixture.params); change({ metadata, parameters });
  editor = { contentManager: {
    getContentMetadata: jest.fn(async () => metadata), getContentParameters: jest.fn(async () => parameters),
    getContentFileStream: jest.fn(async (id, filename, actor) => {
      if (id !== source.lumiContentId || String(actor.id) !== owner) throw Object.assign(new Error('Unavailable.'), { status: 404 });
      return Readable.from([fixture.images.get(filename)]);
    })
  }, getContent: (id, actor) => H5PEditor.prototype.getContent.call(editor, id, actor) };
  const exists = jest.spyOn(H5PContent, 'exists').mockImplementation(async filter => filter.lumiContentId === source.lumiContentId && String(filter.owner) === owner);
  const storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'image-juxtaposition-live-sdk-pin-')); roots.push(storageRoot);
  const records = [], Model = { init: jest.fn(), findOne: jest.fn(async query => records.find(record => Object.entries(query)
    .every(([key, value]) => String(record[key]) === String(value))) || null), create: jest.fn(async input => {
      const record = new H5PMediaVersion(input); await record.validate(); records.push(record); return record;
    }) };
  const store = createMediaVersionStore({ Version: Model, storageRoot, ownedQuiz: async (actor, id) => actor === owner && id === quizId });
  return { fixture, source, metadata, parameters, Model, store, exists, importedId };
}
test('actual installed SDK getContent metadata has optional own undefined fields; typed pin serializes only JSON presence without altering native fields/bytes', async () => {
  const value = await setup(), raw = await editor.getContent(value.source.lumiContentId, actualLumi.toLumiUser({ id: owner }));
  expect(raw.params.metadata).toBeInstanceOf(ContentMetadata); expect(Object.hasOwn(raw.params.metadata, 'authorComments')).toBe(true);
  expect(raw.params.metadata.authorComments).toBeUndefined(); expect(raw.library).toBe('H5P.ImageJuxtaposition 1.5');
  const input = buildImageJuxtapositionPinInput({ owner, quizId, contentId: value.importedId, requestId: 'sdk-pin-1234567890' });
  const pinned = await value.store.pinMediaTemplate(input), replay = await value.store.pinMediaTemplate(input);
  expect(input).toMatchObject({ type: 'image-juxtaposition', contentId: String(value.importedId) });
  expect(value.exists).toHaveBeenCalledWith({ owner, lumiContentId: String(value.importedId) });
  expect(pinned.library).toBe('H5P.ImageJuxtaposition 1.5'); expect(pinned.slots).toHaveLength(1); expect(pinned.cards).toEqual([]);
  expect(pinned.parameters).toEqual(value.fixture.params); expect(pinned.metadata).toMatchObject({ ...value.fixture.metadata, title: value.fixture.title });
  expect(pinned.metadata).not.toHaveProperty('authorComments'); expect([pinned.parameters.imageBefore.imageBefore.subContentId, pinned.parameters.imageAfter.imageAfter.subContentId])
    .toEqual([value.fixture.params.imageBefore.imageBefore.subContentId, value.fixture.params.imageAfter.imageAfter.subContentId]);
  expect(pinned.parameters.behavior.startingPosition).toBe(0); expect(pinned.parameters.a11y).not.toHaveProperty('Dummy');
  for (const [filename, bytes] of value.fixture.images) expect(pinned.files.get(filename)).toEqual(bytes);
  expect(replay.id).toBe(pinned.id); expect(value.Model.create).toHaveBeenCalledTimes(1);
});
test('omitting explicit ImageJuxtaposition type would select the old Memory default and reject before private record/file writes', async () => {
  const value = await setup();
  await expect(value.store.pinMediaTemplate({ owner, quizId, contentId: String(value.importedId), requestId: 'missing-type-1234567890' }))
    .rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
  expect(value.Model.create).not.toHaveBeenCalled(); expect(editor.contentManager.getContentFileStream).not.toHaveBeenCalled();
});
test.each(['metadata-function', 'metadata-array-undefined', 'params-function', 'params-array-undefined'])('SDK optional-object handling does not accept %s', async kind => {
  const value = await setup(({ metadata, parameters }) => {
    if (kind === 'metadata-function') metadata.authorComments = () => 'Unsupported';
    if (kind === 'metadata-array-undefined') metadata.authors.push(undefined);
    if (kind === 'params-function') parameters.taskDescription = () => 'Unsupported';
    if (kind === 'params-array-undefined') parameters.imageBefore.imageBefore.metadata.authors.push(undefined);
  });
  await expect(value.store.pinMediaTemplate(buildImageJuxtapositionPinInput({ owner, quizId, contentId: value.importedId, requestId: 'invalid-sdk-1234567890' })))
    .rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
  expect(value.Model.create).not.toHaveBeenCalled(); expect(editor.contentManager.getContentFileStream).not.toHaveBeenCalled();
});
