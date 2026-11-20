import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import * as installedCatalog from '../../services/h5pStudioCatalog.js';
import { collectTemplateMedia, normalizeStudioParameters, validateStudioMediaTemplate } from '../../services/h5pStudioSemantics.js';
import { installImageMultipleHotspotQuestionEditorSemantics, prepareImageMultipleHotspotQuestionEditorParameters } from '../../services/imageMultipleHotspotQuestionEditorSemantics.js';
import { imageMultipleHotspotQuestionOwnedFixture } from '../fixtures/imageMultipleHotspotQuestionOwnedFixture.js';

const library = 'H5P.ImageMultipleHotspotQuestion 1.0';
const catalog = installedCatalog.getStudioCatalog();
const entry = catalog.libraries.get(library);
const settings = parameters => parameters.imageMultipleHotspotQuestion.hotspotSettings;
const background = parameters => parameters.imageMultipleHotspotQuestion.backgroundImageSettings;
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

function manualSource({ regionCount = 3, taskLength = 2500 } = {}) {
  const source = imageMultipleHotspotQuestionOwnedFixture({ regionCount }).source;
  settings(source.parameters).taskDescription = 'Teacher "original" &amp; 中文 '.padEnd(taskLength, 'x');
  return source;
}
function ownedRecord() {
  return { _id: '333333333333333333333333', owner, lumiContentId: 'owned-multiple-hotspots',
    title: 'Teacher image ordering activity', mainLibrary: 'H5P.ImageMultipleHotspotQuestion', source: 'editor', save: saveRecord };
}
async function invoke(method, routePath, source, user = owner) {
  const layer = router.stack.find(item => item.route?.path === routePath && item.route.methods[method]);
  expect(layer).toBeDefined();
  return new Promise((resolve, reject) => {
    const response = { statusCode: 200, status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body }); return this; } };
    const request = { user: { id: user }, params: { contentId: 'owned-multiple-hotspots' },
      body: source && { library: source.library, params: { params: source.parameters, metadata: source.metadata } } };
    layer.route.stack.at(-1).handle(request, response, reject);
  });
}
beforeEach(() => {
  jest.clearAllMocks(); activeCatalog = catalog;
  findOne.mockResolvedValue(ownedRecord()); saveRecord.mockResolvedValue(undefined);
  createRecord.mockImplementation(async fields => ({ ...ownedRecord(), ...fields }));
  editor.saveOrUpdateContentReturnMetaData.mockImplementation(async (contentId, _parameters, metadata) => ({
    id: contentId || 'new-owned-multiple-hotspots', metadata: { ...clone(metadata), mainLibrary: 'H5P.ImageMultipleHotspotQuestion' }
  }));
  editor.render.mockResolvedValue({ editorModelMarker: 'actual response path' });
});

const temporaryRoots = [];
afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(root => fs.rm(root, { recursive: true, force: true })));
});

describe('manual native editor capacity remains separate from bounded AI admission', () => {
  test('exact1.0.1 is healthy template-only and uses client Text helpers', () => {
    expect(entry.descriptor).toMatchObject({ machineName: 'H5P.ImageMultipleHotspotQuestion', majorVersion: 1, minorVersion: 0, patchVersion: 1 });
    expect(catalog.types.find(type => type.library === library)).toMatchObject({ mode: 'template', category: 'Media activities', problems: [] });
  });
  test('manual2500 instructions,101 regions and malformed historical threshold retain identity', () => {
    const source = manualSource({ regionCount: 101 }), before = clone(source);
    expect(validateStudioMediaTemplate(library, source.parameters, catalog)).toBe(source.parameters);
    for (const value of [null, '', '2', -1, 1.5]) {
      settings(source.parameters).numberHotspots = value;
      expect(validateStudioMediaTemplate(library, source.parameters, catalog)).toBe(source.parameters);
      expect(settings(source.parameters).numberHotspots).toBe(value);
    }
    settings(source.parameters).numberHotspots = before.parameters.imageMultipleHotspotQuestion.hotspotSettings.numberHotspots;
    expect(source).toEqual(before);
    expect(() => normalizeStudioParameters(library, source.parameters, catalog.libraries,
      collectTemplateMedia(library, source.parameters, catalog.libraries, 'owned-multiple-hotspots')))
      .toThrow(expect.objectContaining({ code: 'H5P_AI_INVALID' }));
  });
  test.each([
    ['post', '/contents', { regionCount: 3 }], ['patch', '/contents/:contentId', { regionCount: 3 }],
    ['post', '/contents', { regionCount: 101, taskLength: 100 }], ['patch', '/contents/:contentId', { regionCount: 101, taskLength: 100 }],
    ['post', '/contents', { regionCount: 101 }], ['patch', '/contents/:contentId', { regionCount: 101 }]
  ])('%s %s forwards original manual content to the existing SDK boundary %#', async (method, routePath, options) => {
    const source = manualSource(options), before = clone(source);
    settings(source.parameters).numberHotspots = null;
    const result = await invoke(method, routePath, source);
    expect(result.status).toBe(method === 'post' ? 201 : 200); expect(result.body.success).toBe(true);
    expect(editor.saveOrUpdateContentReturnMetaData).toHaveBeenCalledTimes(1);
    const [id, parameters, metadata, actualLibrary, user] = editor.saveOrUpdateContentReturnMetaData.mock.calls[0];
    expect(id).toBe(method === 'post' ? undefined : 'owned-multiple-hotspots');
    expect(parameters).toBe(source.parameters); expect(metadata).toBe(source.metadata);
    expect(actualLibrary).toBe(library); expect(user).toEqual({ id: owner });
    expect(settings(parameters).hotspot).toEqual(settings(before.parameters).hotspot);
    expect(settings(parameters).numberHotspots).toBeNull();
    expect(complete).not.toHaveBeenCalled();
    expect(method === 'post' ? createRecord : saveRecord).toHaveBeenCalledTimes(1);
    if (method === 'patch') expect(findOne).toHaveBeenCalledWith({ lumiContentId: 'owned-multiple-hotspots', owner });
  });
  test('editor-model response only prepares attribute quote transport, preserving longer source and full metadata', async () => {
    const source = manualSource({ regionCount: 101 });
    background(source.parameters).questionTitle = 'Teacher "question title" ' + '中'.repeat(300);
    const before = clone(source);
    const expected = prepareImageMultipleHotspotQuestionEditorParameters(library, source.parameters, entry.descriptor);
    editor.getContent.mockResolvedValue({ library, params: { params: source.parameters, metadata: source.metadata } });
    const result = await invoke('get', '/editor-model/:contentId');
    expect(result.status).toBe(200); expect(result.body.data.model.params).toEqual(expected);
    expect(settings(result.body.data.model.params).taskDescription).toContain('&quot;original&quot;');
    expect(background(result.body.data.model.params).questionTitle).toContain('&quot;question title&quot;');
    expect(settings(result.body.data.model.params).hotspot).toHaveLength(101);
    expect(result.body.data.model.metadata).toBe(source.metadata);
    expect(source).toEqual(before); expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
  test('per-editor hook clones client Text definitions without changing installed semantics or server capacity', async () => {
    const originalSemantics = clone(entry.semantics);
    const getLibraryData = jest.fn(async () => ({ name: 'H5P.ImageMultipleHotspotQuestion', version: { major: 1, minor: 0 }, semantics: entry.semantics }));
    const nativeEditor = { getLibraryData };
    installImageMultipleHotspotQuestionEditorSemantics(nativeEditor, () => entry.descriptor);
    const data = await nativeEditor.getLibraryData(library);
    expect(getLibraryData).toHaveBeenCalledWith(library);
    expect(data.semantics[0].fields[1].fields.find(field => field.name === 'taskDescription'))
      .toMatchObject({ widget: 'createImageMultipleHotspotQuestionPlainText', maxLength: 2000 });
    expect(entry.semantics).toEqual(originalSemantics);
    expect(entry.semantics[0].fields[1].fields.find(field => field.name === 'taskDescription').maxLength).toBeUndefined();
    expect(settings(validateStudioMediaTemplate(library, manualSource().parameters, catalog)).taskDescription).toHaveLength(2500);
  });
  test('registered support route serves the actual targeted script', async () => {
    const layer = router.stack.find(item => item.route?.path === '/support/image-multiple-hotspot-question-plain-text.js');
    expect(layer).toBeDefined();
    const response = { type: jest.fn().mockReturnThis(), set: jest.fn().mockReturnThis(), send: jest.fn() };
    layer.route.stack.at(-1).handle({}, response);
    expect(response.type).toHaveBeenCalledWith('application/javascript');
    expect(response.send.mock.calls[0][0]).toContain('createImageMultipleHotspotQuestionPlainText');
    expect(response.send.mock.calls[0][0]).not.toContain('ImageSequencing');
  });
});

describe('exact version, ownership and typed AI source gates', () => {
  test.each([['post', '/contents'], ['patch', '/contents/:contentId']])('nonexact installed patch is not bypassed by %s', async (method, routePath) => {
    const libraries = new Map(catalog.libraries);
    libraries.set(library, { ...entry, descriptor: { ...entry.descriptor, patchVersion: 2 } });
    activeCatalog = { ...catalog, libraries };
    const source = manualSource({ regionCount: 101 }), before = clone(source);
    const result = await invoke(method, routePath, source);
    expect(result.status).toBe(400); expect(result.body.error.code).toBe('H5P_AI_INVALID');
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
    expect(createRecord).not.toHaveBeenCalled(); expect(saveRecord).not.toHaveBeenCalled(); expect(source).toEqual(before);
    expect(prepareImageMultipleHotspotQuestionEditorParameters(library, source.parameters, libraries.get(library).descriptor)).toBe(source.parameters);
  });
  test('foreign update and editor-model requests fail before SDK access', async () => {
    findOne.mockResolvedValue(null);
    const source = manualSource({ regionCount: 101 });
    for (const [method, route] of [['patch', '/contents/:contentId'], ['get', '/editor-model/:contentId']]) {
      const result = await invoke(method, route, source, '444444444444444444444444');
      expect(result.status).toBe(404); expect(result.body.success).toBe(false);
    }
    expect(findOne).toHaveBeenCalledWith({ lumiContentId: 'owned-multiple-hotspots', owner: '444444444444444444444444' });
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled(); expect(editor.getContent).not.toHaveBeenCalled();
    expect(createRecord).not.toHaveBeenCalled(); expect(saveRecord).not.toHaveBeenCalled();
  });
  test.each(['task2001', 'task2500', 'regions101', 'nullThreshold', 'writtenContext'])('typed AI pin refuses %s before copies, writes or model work', async variant => {
    const source = imageMultipleHotspotQuestionOwnedFixture({ regionCount: variant === 'regions101' ? 101 : 3 }).source;
    if (variant.startsWith('task')) settings(source.parameters).taskDescription = 'x'.repeat(Number(variant.slice(4)));
    if (variant === 'nullThreshold') settings(source.parameters).numberHotspots = null;
    if (variant === 'writtenContext') settings(source.parameters).hotspot[0].userSettings.feedbackText = 'x'.repeat(12000);
    const before = clone(source), readContent = jest.fn(async () => source), readAsset = jest.fn();
    const Version = { init: jest.fn(async () => {}), findOne: jest.fn(async () => null), create: jest.fn() };
    const storageRoot = path.join(os.tmpdir(), 'multiple-hotspots-http-pin-' + randomUUID()); temporaryRoots.push(storageRoot);
    const store = createMediaVersionStore({ Version, storageRoot, readContent, readAsset, catalog: () => catalog,
      ownedQuiz: async (actor, quiz) => actor === owner && quiz === quizId });
    await expect(store.pinMediaTemplate({ owner, quizId, type: 'find-multiple-hotspots', contentId: 'owned-multiple-hotspots', requestId: 'ai-pin-' + variant }))
      .rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    expect(readContent).toHaveBeenCalledTimes(1); expect(readAsset).not.toHaveBeenCalled(); expect(Version.create).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled(); expect(source).toEqual(before);
    await expect(fs.access(storageRoot)).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
