import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import * as installedCatalog from '../../services/h5pStudioCatalog.js';
import { collectTemplateMedia, normalizeStudioParameters, validateStudioMediaTemplate } from '../../services/h5pStudioSemantics.js';
import { installImageSequencingEditorSemantics, prepareImageSequencingEditorParameters } from '../../services/imageSequencingEditorSemantics.js';
import { imageSequencingOwnedFixture } from '../fixtures/imageSequencingOwnedFixture.js';

const library = 'H5P.ImageSequencing 1.1';
const catalog = installedCatalog.getStudioCatalog();
const entry = catalog.libraries.get(library);
const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const clone = structuredClone;
let activeCatalog = catalog;
const createRecord = jest.fn(), findOne = jest.fn(), saveRecord = jest.fn();
const complete = jest.fn(), finalize = jest.fn();
const editor = { saveOrUpdateContentReturnMetaData: jest.fn(), deleteContent: jest.fn(), render: jest.fn(), getContent: jest.fn() };

// Simulate transport and persistence only. These are the actual registered
// handlers, payload parser, public native validator and client response hooks.
// No socket, database, model provider or actual SDK save is used by this suite.
jest.unstable_mockModule('../../services/h5pStudioCatalog.js', () => ({
  ...installedCatalog, getStudioCatalog: () => activeCatalog
}));
jest.unstable_mockModule('../../models/H5PContent.js', () => ({ default: {
  findOne, find: jest.fn(), create: createRecord, deleteOne: jest.fn()
} }));
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: { findOne: jest.fn() } }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (_req, _res, next) => next() }));
jest.unstable_mockModule('../../services/llmService.js', () => ({ default: { streamCompletion: complete } }));
jest.unstable_mockModule('../../services/h5pExportService.js', () => ({ buildNativeH5PDocument: jest.fn() }));
jest.unstable_mockModule('../../services/lumiService.js', () => ({
  getEditor: () => editor, toLumiUser: user => user, getSystemUser: () => ({ id: 'system' }),
  finalizeContentOwnership: finalize, getH5PExpressRouter: jest.fn(), importH5PContent: jest.fn(), renderContent: jest.fn()
}));
jest.unstable_mockModule('../../services/studioGenerationJobs.js', () => ({
  default: { get: jest.fn(), start: jest.fn() }, serializeStudioJob: value => value
}));
const { default: router } = await import('../../controllers/h5pEditorController.js');
const { createMediaVersionStore } = await import('../../services/h5pMediaVersionService.js');

function manualSource({ imageCount = 3, longTask = true, audio = true } = {}) {
  const source = imageSequencingOwnedFixture({ imageCount, audio }).source;
  if (longTask) source.parameters.taskDescription = 'Teacher "original" &amp; 中文 '.padEnd(2500, 'x');
  return source;
}
function ownedRecord() {
  return { _id: '333333333333333333333333', owner, lumiContentId: 'owned-sequence',
    title: 'Teacher image ordering activity', mainLibrary: 'H5P.ImageSequencing', source: 'editor', save: saveRecord };
}
async function invoke(method, routePath, source, user = owner) {
  const layer = router.stack.find(item => item.route?.path === routePath && item.route.methods[method]);
  expect(layer).toBeDefined();
  return new Promise((resolve, reject) => {
    const response = { statusCode: 200, status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body }); return this; } };
    const request = { user: { id: user }, params: { contentId: 'owned-sequence' },
      body: source && { library: source.library, params: { params: source.parameters, metadata: source.metadata } } };
    layer.route.stack.at(-1).handle(request, response, reject);
  });
}
beforeEach(() => {
  jest.clearAllMocks(); activeCatalog = catalog;
  findOne.mockResolvedValue(ownedRecord()); saveRecord.mockResolvedValue(undefined);
  createRecord.mockImplementation(async fields => ({ ...ownedRecord(), ...fields }));
  editor.saveOrUpdateContentReturnMetaData.mockImplementation(async (contentId, _parameters, metadata) => ({
    id: contentId || 'new-owned-sequence', metadata: { ...clone(metadata), mainLibrary: 'H5P.ImageSequencing' }
  }));
  editor.render.mockResolvedValue({ editorModelMarker: 'actual response path' });
});

const temporaryRoots = [];
afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })));
});

describe('manual ordinary editor capacity is separate from the AI source contract', () => {
  test('the registered exact1.1.0 media-template lane reaches the intended public boundary', () => {
    expect(entry.descriptor).toMatchObject({ machineName: 'H5P.ImageSequencing', majorVersion: 1, minorVersion: 1, patchVersion: 0 });
    expect(catalog.types.find(type => type.library === library)).toMatchObject({ mode: 'template', category: 'Media activities', problems: [] });
  });
  test('manual2500 instructions,101 images and explicit audio[] retain identity without weakening the generic AI normalizer', () => {
    const source = manualSource({ imageCount: 101 }), before = clone(source), catalogBefore = JSON.stringify([...catalog.libraries]);
    expect(source.parameters.taskDescription).toHaveLength(2500);
    expect(source.parameters.sequenceImages[1].audio).toEqual([]);
    expect(validateStudioMediaTemplate(library, source.parameters, catalog)).toBe(source.parameters);
    const references = collectTemplateMedia(library, source.parameters, catalog.libraries, 'owned-sequence');
    expect(() => normalizeStudioParameters(library, source.parameters, catalog.libraries, references))
      .toThrow(expect.objectContaining({ code: 'H5P_AI_INVALID' }));
    expect(source).toEqual(before); expect(JSON.stringify([...catalog.libraries])).toBe(catalogBefore);
  });
  test.each([
    ['post', '/contents', { imageCount: 3 }], ['patch', '/contents/:contentId', { imageCount: 3 }],
    ['post', '/contents', { imageCount: 101, longTask: false, audio: false }],
    ['patch', '/contents/:contentId', { imageCount: 101, longTask: false, audio: false }],
    ['post', '/contents', { imageCount: 101 }], ['patch', '/contents/:contentId', { imageCount: 101 }]
  ])('%s %s forwards original manual content to the SDK %#', async (method, routePath, options) => {
    const source = manualSource(options), before = clone(source);
    const result = await invoke(method, routePath, source);
    expect(result.status).toBe(method === 'post' ? 201 : 200); expect(result.body.success).toBe(true);
    expect(editor.saveOrUpdateContentReturnMetaData).toHaveBeenCalledTimes(1);
    const [id, parameters, metadata, actualLibrary, user] = editor.saveOrUpdateContentReturnMetaData.mock.calls[0];
    expect(id).toBe(method === 'post' ? undefined : 'owned-sequence');
    expect(parameters).toBe(source.parameters); expect(metadata).toBe(source.metadata);
    expect(actualLibrary).toBe(library); expect(user).toEqual({ id: owner });
    expect(parameters.sequenceImages).toEqual(before.parameters.sequenceImages);
    expect(source).toEqual(before); expect(complete).not.toHaveBeenCalled();
    expect(method === 'post' ? createRecord : saveRecord).toHaveBeenCalledTimes(1);
    if (method === 'patch') expect(findOne).toHaveBeenCalledWith({ lumiContentId: 'owned-sequence', owner });
  });
  test('the actual editor-model route prepares only client quote transport and keeps longer content plus metadata intact', async () => {
    const source = manualSource({ imageCount: 101 }), before = clone(source);
    source.parameters.sequenceImages[0].imageDescription = 'Teacher "caption" ' + '中'.repeat(300);
    const expected = prepareImageSequencingEditorParameters(library, source.parameters, entry.descriptor);
    editor.getContent.mockResolvedValue({ library, params: { params: source.parameters, metadata: source.metadata } });
    const result = await invoke('get', '/editor-model/:contentId');
    expect(result.status).toBe(200); expect(result.body.data.model.params).toEqual(expected);
    expect(result.body.data.model.params.taskDescription).toContain('&quot;original&quot;');
    expect(result.body.data.model.params.sequenceImages).toHaveLength(101);
    expect(result.body.data.model.params.sequenceImages[1].audio).toEqual([]);
    expect(result.body.data.model.metadata).toBe(source.metadata);
    expect(source.parameters.taskDescription).toBe(before.parameters.taskDescription);
    expect(source.parameters.sequenceImages[0].imageDescription).toContain('"caption"');
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
  test('the installed per-editor client hook clones Text definitions only and does not create a new server cap', async () => {
    const originalSemantics = clone(entry.semantics);
    const getLibraryData = jest.fn(async () => ({ name: 'H5P.ImageSequencing', version: { major: 1, minor: 1 }, semantics: entry.semantics }));
    const nativeEditor = { getLibraryData, marker: 'same editor' };
    installImageSequencingEditorSemantics(nativeEditor, () => entry.descriptor);
    const data = await nativeEditor.getLibraryData(library);
    expect(getLibraryData).toHaveBeenCalledWith(library);
    expect(data.semantics.find(field => field.name === 'taskDescription')).toMatchObject({ widget: 'createImageSequencingPlainText', maxLength: 2000 });
    expect(entry.semantics).toEqual(originalSemantics);
    expect(entry.semantics.find(field => field.name === 'taskDescription').maxLength).toBeUndefined();
    expect(validateStudioMediaTemplate(library, manualSource().parameters, catalog).taskDescription).toHaveLength(2500);
  });
});

describe('the exact compatibility branch preserves scope and version guards', () => {
  test.each([['post', '/contents'], ['patch', '/contents/:contentId']])('nonexact installed patch is not bypassed by %s', async (method, routePath) => {
    const libraries = new Map(catalog.libraries);
    libraries.set(library, { ...entry, descriptor: { ...entry.descriptor, patchVersion: 1 } });
    activeCatalog = { ...catalog, libraries };
    const source = manualSource({ imageCount: 101 }), before = clone(source);
    const result = await invoke(method, routePath, source);
    expect(result.status).toBe(400); expect(result.body.error.code).toBe('H5P_AI_INVALID');
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
    expect(createRecord).not.toHaveBeenCalled(); expect(saveRecord).not.toHaveBeenCalled(); expect(source).toEqual(before);
    expect(prepareImageSequencingEditorParameters(library, source.parameters, libraries.get(library).descriptor)).toBe(source.parameters);
  });
  test('foreign update and editor-model requests stay unavailable before SDK access', async () => {
    findOne.mockResolvedValue(null);
    const source = manualSource({ imageCount: 101 });
    for (const [method, route] of [['patch', '/contents/:contentId'], ['get', '/editor-model/:contentId']]) {
      const result = await invoke(method, route, source, '444444444444444444444444');
      expect(result.status).toBe(404); expect(result.body.success).toBe(false);
    }
    expect(findOne).toHaveBeenCalledWith({ lumiContentId: 'owned-sequence', owner: '444444444444444444444444' });
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled(); expect(editor.getContent).not.toHaveBeenCalled();
    expect(createRecord).not.toHaveBeenCalled(); expect(saveRecord).not.toHaveBeenCalled();
  });
  test.each(['task2001', 'task2500', 'images101'])('the actual typed AI pin refuses %s before file copies, version writes or model work', async variant => {
    const source = imageSequencingOwnedFixture({ imageCount: variant === 'images101' ? 101 : 3 }).source;
    if (variant !== 'images101') source.parameters.taskDescription = 'x'.repeat(variant === 'task2001' ? 2001 : 2500);
    const before = clone(source), readContent = jest.fn(async () => source), readAsset = jest.fn();
    const Version = { init: jest.fn(async () => {}), findOne: jest.fn(async () => null), create: jest.fn() };
    const storageRoot = path.join(os.tmpdir(), 'image-sequencing-http-pin-' + randomUUID()); temporaryRoots.push(storageRoot);
    const store = createMediaVersionStore({ Version, storageRoot, readContent, readAsset, catalog: () => catalog,
      ownedQuiz: async (actor, quiz) => actor === owner && quiz === quizId });
    await expect(store.pinMediaTemplate({ owner, quizId, type: 'image-sequencing', contentId: 'owned-sequence', requestId: 'ai-pin-' + variant }))
      .rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    expect(readContent).toHaveBeenCalledTimes(1); expect(readAsset).not.toHaveBeenCalled(); expect(Version.create).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled(); expect(source).toEqual(before);
    await expect(fs.access(storageRoot)).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
