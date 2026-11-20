import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters, validateStudioMediaTemplate } from '../../services/h5pStudioSemantics.js';
import { audioDictationValidationLibraries } from '../../services/audioDictationEditorSemantics.js';
import { audioDictationOwnedFixture } from '../fixtures/audioDictationOwnedFixture.js';

const library = 'H5P.Dictation 1.3';
const catalog = getStudioCatalog();
const nativeEntry = catalog.libraries.get(library);
const clone = structuredClone;
const transcriptField = entry => entry.semantics.find(field => field.name === 'sentences')
  .field.fields.find(field => field.name === 'text');
const references = parameters => new Map(parameters.sentences.flatMap(sentence =>
  [...sentence.sample, ...(sentence.sampleAlternative || [])].map(file => [file.path, file])));
function source(text) {
  const fixture = audioDictationOwnedFixture();
  fixture.source.parameters.sentences[0].text = text;
  return fixture.source;
}

describe('the real Studio media validation boundary for exact Dictation1.3.9', () => {
  test.each([
    '&amp;'.repeat(1000), '&quot;'.repeat(1000), '"'.repeat(1000), '汉'.repeat(1000),
    '🙂'.repeat(500), 'e\u0301'.repeat(500), '\u0344'.repeat(500),
    'Literal &amp;quot; entity and raw "quotes" &amp; source'
  ])('public validation retains valid visible transcript and original parameters %#', text => {
    const value = source(text), before = clone(value), semanticsBefore = clone(nativeEntry.semantics);
    const result = validateStudioMediaTemplate(library, value.parameters, catalog);
    expect(result).toBe(value.parameters);
    expect(result.sentences[0].text).toBe(text);
    expect(value).toEqual(before);
    expect(nativeEntry.semantics).toEqual(semanticsBefore);
  });

  test('raw generic normalization still rejects encoded1000 while the actual editor boundary validates without rewriting it', () => {
    const value = source('&amp;'.repeat(1000)), before = clone(value.parameters);
    expect(() => normalizeStudioParameters(library, value.parameters, catalog.libraries, references(value.parameters)))
      .toThrow(expect.objectContaining({ code: 'H5P_AI_INVALID', message: 'Invalid text: params.sentences[0].text' }));
    expect(validateStudioMediaTemplate(library, value.parameters, catalog)).toBe(value.parameters);
    expect(value.parameters).toEqual(before);
    expect(value.parameters.sentences[0].text).toHaveLength(5000);
    expect(transcriptField(nativeEntry).maxLength).toBe(1000);
  });

  test.each([
    '&amp;'.repeat(1001), '"'.repeat(1001), '汉'.repeat(1001), 'e\u0301'.repeat(501),
    '\u0344'.repeat(501), '\ud800', '\udc00', 'legal prefix\ud800', '&amp;'.repeat(1000) + ' '
  ])('public validation rejects visible/pre-NFC/post-NFC/Unicode overflow before normalization %#', text => {
    const value = source(text), before = clone(value.parameters);
    expect(() => validateStudioMediaTemplate(library, value.parameters, catalog))
      .toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
    expect(value.parameters).toEqual(before);
  });

  test('the helper changes only the detached transcript schema and leaves every catalog entry and source byte representation intact', () => {
    const value = source('&amp;'.repeat(1000)), before = clone(value);
    const catalogBefore = JSON.stringify([...catalog.libraries]);
    const expectedSemantics = clone(nativeEntry.semantics);
    delete transcriptField({ semantics: expectedSemantics }).maxLength;
    const result = audioDictationValidationLibraries(library, value.parameters, catalog.libraries);
    expect(result).not.toBe(catalog.libraries);
    expect(result.size).toBe(catalog.libraries.size);
    expect(result.get(library).semantics).toEqual(expectedSemantics);
    expect(result.get(library).descriptor).toEqual(nativeEntry.descriptor);
    for (const [name, entry] of catalog.libraries) if (name !== library) expect(result.get(name)).toBe(entry);
    expect(JSON.stringify([...catalog.libraries])).toBe(catalogBefore);
    expect(value).toEqual(before);
  });

  test.each([8, 10])('nonexact patch1.3.%s keeps the original encoded cap', patchVersion => {
    const libraries = new Map(catalog.libraries);
    libraries.set(library, { ...nativeEntry, descriptor: { ...nativeEntry.descriptor, patchVersion } });
    const value = source('&amp;'.repeat(1000)), before = clone(value.parameters);
    expect(audioDictationValidationLibraries(library, value.parameters, libraries)).toBe(libraries);
    expect(() => validateStudioMediaTemplate(library, value.parameters, { ...catalog, libraries }))
      .toThrow(expect.objectContaining({ code: 'H5P_AI_INVALID', message: 'Invalid text: params.sentences[0].text' }));
    expect(value.parameters).toEqual(before);
    expect(transcriptField(libraries.get(library)).maxLength).toBe(1000);
  });

  test.each(['H5P.Dictation 1.4', 'H5P.MultiMediaChoice 0.3'])('legacy/unrelated %s gets no map relaxation', otherLibrary => {
    const value = source('&amp;'.repeat(1001)), before = clone(value.parameters);
    expect(audioDictationValidationLibraries(otherLibrary, value.parameters, catalog.libraries)).toBe(catalog.libraries);
    expect(value.parameters).toEqual(before);
    expect(transcriptField(nativeEntry).maxLength).toBe(1000);
    if (otherLibrary === 'H5P.Dictation 1.4') expect(transcriptField(catalog.libraries.get(otherLibrary)).maxLength).toBe(1000);
  });

  test('other native text limits remain strict even when the transcript legitimately needs encoded expansion', () => {
    const libraries = new Map(catalog.libraries), entry = { ...nativeEntry, semantics: clone(nativeEntry.semantics) };
    entry.semantics.find(field => field.name === 'sentences').field.fields.find(field => field.name === 'description').maxLength = 3;
    libraries.set(library, entry);
    const value = source('&amp;'.repeat(1000)); value.parameters.sentences[0].description = 'four';
    expect(() => validateStudioMediaTemplate(library, value.parameters, { ...catalog, libraries }))
      .toThrow(expect.objectContaining({ code: 'H5P_AI_INVALID', message: 'Invalid text: params.sentences[0].description' }));
    expect(entry.semantics.find(field => field.name === 'sentences').field.fields.find(field => field.name === 'description').maxLength).toBe(3);
  });

  test.each([
    params => { params.behaviour.scoring.typoFactor = 'unsupported'; },
    params => { params.sentences[0].description = 'x'.repeat(50001); },
    params => { params.sentences[0].sample = []; }
  ])('transcript exception does not loosen other native fields %#', change => {
    const value = source('&amp;'.repeat(1000)); change(value.parameters);
    const before = clone(value.parameters);
    expect(() => validateStudioMediaTemplate(library, value.parameters, catalog))
      .toThrow(expect.objectContaining({ code: 'H5P_AI_INVALID' }));
    expect(value.parameters).toEqual(before);
  });
});

// Invoke the real registered route handler without opening a socket. Persistence
// and authentication transport are simulated; the public validator is actual.
const owner = '507f1f77bcf86cd799439011';
const createRecord = jest.fn(), findOne = jest.fn(), saveRecord = jest.fn();
const editor = { saveOrUpdateContentReturnMetaData: jest.fn(), deleteContent: jest.fn() };
jest.unstable_mockModule('../../models/H5PContent.js', () => ({ default: {
  findOne, find: jest.fn(), create: createRecord, deleteOne: jest.fn()
} }));
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: { findOne: jest.fn() } }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (_req, _res, next) => next() }));
jest.unstable_mockModule('../../services/llmService.js', () => ({ default: { streamCompletion: jest.fn() } }));
jest.unstable_mockModule('../../services/h5pExportService.js', () => ({ buildNativeH5PDocument: jest.fn() }));
jest.unstable_mockModule('../../services/lumiService.js', () => ({
  getEditor: () => editor, toLumiUser: user => user, getSystemUser: () => ({ id: 'system' }),
  finalizeContentOwnership: jest.fn(), getH5PExpressRouter: jest.fn(), importH5PContent: jest.fn(), renderContent: jest.fn()
}));
jest.unstable_mockModule('../../services/studioGenerationJobs.js', () => ({
  default: { get: jest.fn(), start: jest.fn() }, serializeStudioJob: value => value
}));
const { default: router } = await import('../../controllers/h5pEditorController.js');
async function invokeRoute(method, routePath, value) {
  const layer = router.stack.find(layer => layer.route?.path === routePath && layer.route.methods[method]);
  expect(layer).toBeDefined();
  const handler = layer.route.stack.at(-1).handle;
  return new Promise((resolve, reject) => {
    const response = { statusCode: 200, status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body }); return this; } };
    handler({ user: { id: owner }, params: { contentId: 'owned-audio' },
      body: { library, params: { params: value.parameters, metadata: value.metadata } } }, response, reject);
  });
}

describe('actual ordinary create/update handlers reject before any content write', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    findOne.mockResolvedValue({ _id: '507f1f77bcf86cd799439012', owner, lumiContentId: 'owned-audio', save: saveRecord });
  });
  test.each([['post', '/contents'], ['patch', '/contents/:contentId']])('%s %s uses the visible guard before SDK/record writes', async (method, routePath) => {
    const value = source('&amp;'.repeat(1001)), before = clone(value);
    const response = await invokeRoute(method, routePath, value);
    expect(response.status).toBe(400); expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('H5P_MEDIA_CONTENT');
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
    expect(createRecord).not.toHaveBeenCalled(); expect(saveRecord).not.toHaveBeenCalled();
    expect(value).toEqual(before);
  });
});
