import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, expect, jest, test } from '@jest/globals';
import H5PEditorModule from '@lumieducation/h5p-server/build/src/H5PEditor.js';
import { ContentMetadata } from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import H5PContent from '../../models/H5PContent.js';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import { imageMultipleHotspotQuestionOwnedFixture, buildImageMultipleHotspotQuestionPinInput } from '../../../../scripts/h5p-live-multiple-hotspots-smoke.mjs';

const H5PEditor = H5PEditorModule.default || H5PEditorModule;
let editor;
const actualLumi = await import('../../services/lumiService.js');
jest.unstable_mockModule('../../services/lumiService.js', () => ({ ...actualLumi, getEditor: () => editor }));
const { createMediaVersionStore } = await import('../../services/h5pMediaVersionService.js');
const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const roots = [];
afterEach(async () => { jest.restoreAllMocks(); await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))); });
async function setup(change = () => {}) {
  const fixture = await imageMultipleHotspotQuestionOwnedFixture(), importedId = 1234567890;
  const source = new H5PContent({ owner, quiz: quizId, lumiContentId: importedId, title: fixture.title, mainLibrary: 'H5P.ImageMultipleHotspotQuestion', source: 'import' });
  await source.validate();
  const metadata = new ContentMetadata({ ...structuredClone(fixture.metadata), title: fixture.title, mainLibrary: 'H5P.ImageMultipleHotspotQuestion',
    preloadedDependencies: [{ machineName: 'H5P.ImageMultipleHotspotQuestion', majorVersion: 1, minorVersion: 0 }] });
  const parameters = structuredClone(fixture.params); change({ metadata, parameters });
  editor = { contentManager: {
    getContentMetadata: jest.fn(async () => metadata), getContentParameters: jest.fn(async () => parameters),
    getContentFileStream: jest.fn(async (id, filename, actor) => {
      if (id !== source.lumiContentId || String(actor.id) !== owner) throw Object.assign(new Error('Unavailable.'), { status: 404 });
      return Readable.from([fixture.files.get(filename)]);
    })
  }, getContent: (id, actor) => H5PEditor.prototype.getContent.call(editor, id, actor) };
  const exists = jest.spyOn(H5PContent, 'exists').mockImplementation(async filter => filter.lumiContentId === source.lumiContentId && String(filter.owner) === owner);
  const storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'multiple-hotspots-live-sdk-pin-')); roots.push(storageRoot);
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
  expect(raw.params.metadata.authorComments).toBeUndefined(); expect(raw.library).toBe('H5P.ImageMultipleHotspotQuestion 1.0');
  const input = buildImageMultipleHotspotQuestionPinInput({ owner, quizId, contentId: value.importedId, requestId: 'sdk-pin-1234567890' });
  const pinned = await value.store.pinMediaTemplate(input), replay = await value.store.pinMediaTemplate(input);
  expect(input).toMatchObject({ type: 'find-multiple-hotspots', contentId: String(value.importedId) });
  expect(value.exists).toHaveBeenCalledWith({ owner, lumiContentId: String(value.importedId) });
  expect(pinned.library).toBe('H5P.ImageMultipleHotspotQuestion 1.0'); expect(pinned.slots).toHaveLength(1); expect(pinned.cards).toEqual([]);
  expect(pinned.parameters).toEqual(value.fixture.params); expect(pinned.metadata).toMatchObject({ ...value.fixture.metadata, title: value.fixture.title });
  expect(pinned.metadata).not.toHaveProperty('authorComments'); expect(pinned.parameters.imageMultipleHotspotQuestion).toEqual(value.fixture.params.imageMultipleHotspotQuestion);
  expect(pinned.parameters.imageMultipleHotspotQuestion.hotspotSettings.hotspot).toHaveLength(3);
  expect(pinned.parameters.imageMultipleHotspotQuestion.backgroundImageSettings.backgroundImage.path).toBe(value.fixture.params.imageMultipleHotspotQuestion.backgroundImageSettings.backgroundImage.path);
  expect(pinned.assets).toHaveLength(1);
  for (const [filename, bytes] of value.fixture.files) expect(pinned.files.get(filename)).toEqual(bytes);
  expect(replay.id).toBe(pinned.id); expect(value.Model.create).toHaveBeenCalledTimes(1);
});
test('omitting explicit ImageMultipleHotspotQuestion type would select the old Memory default and reject before private record/file writes', async () => {
  const value = await setup();
  await expect(value.store.pinMediaTemplate({ owner, quizId, contentId: String(value.importedId), requestId: 'missing-type-1234567890' }))
    .rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
  expect(value.Model.create).not.toHaveBeenCalled(); expect(editor.contentManager.getContentFileStream).not.toHaveBeenCalled();
});
test.each(['metadata-function', 'metadata-array-undefined', 'params-function', 'params-array-undefined'])('SDK optional-object handling does not accept %s', async kind => {
  const value = await setup(({ metadata, parameters }) => {
    if (kind === 'metadata-function') metadata.authorComments = () => 'Unsupported';
    if (kind === 'metadata-array-undefined') metadata.authors.push(undefined);
    if (kind === 'params-function') parameters.imageMultipleHotspotQuestion.hotspotSettings.taskDescription = () => 'Unsupported';
    if (kind === 'params-array-undefined') parameters.imageMultipleHotspotQuestion.hotspotSettings.hotspot.push(undefined);
  });
  await expect(value.store.pinMediaTemplate(buildImageMultipleHotspotQuestionPinInput({ owner, quizId, contentId: value.importedId, requestId: 'invalid-sdk-1234567890' })))
    .rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
  expect(value.Model.create).not.toHaveBeenCalled(); expect(editor.contentManager.getContentFileStream).not.toHaveBeenCalled();
});
test.each(['Teacher "quoted"','Teacher &amp; literal','Teacher &amp;amp; literal','&quot;'.repeat(43)])(
  'real SDK pin refuses unstable/non-exportable root title %s before bytes or persistence',async title=>{
    const value=await setup(({metadata})=>{metadata.title=title;});
    await expect(value.store.pinMediaTemplate(buildImageMultipleHotspotQuestionPinInput({owner,quizId,contentId:value.importedId,requestId:'unstable-native-root-metadata'})))
      .rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400});
    expect(value.Model.create).not.toHaveBeenCalled();expect(editor.contentManager.getContentFileStream).not.toHaveBeenCalled();
  });
test('real SDK pin never silently synchronizes an existing teacher extraTitle',async()=>{
  const value=await setup(({metadata})=>{metadata.extraTitle='Other existing alias';});
  await expect(value.store.pinMediaTemplate(buildImageMultipleHotspotQuestionPinInput({owner,quizId,contentId:value.importedId,requestId:'mismatched-native-root-alias'})))
    .rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400});
  expect(value.Model.create).not.toHaveBeenCalled();expect(editor.contentManager.getContentFileStream).not.toHaveBeenCalled();
});
