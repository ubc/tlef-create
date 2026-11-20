// Offline canonical normal-workflow/package/SDK integration. No provider,
// database, material-import RAG or real camera acceptance is claimed here.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, jest, test } from '@jest/globals';
import AdmZip from 'adm-zip';
import { H5P_CORE_API } from '../../config/h5pRuntime.js';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
import { admitArScavengerStoreInventory } from '../../services/arScavengerStoreInventory.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
const actualStore = await import('../../services/h5pMediaVersionService.js');
const owner = '1'.repeat(24), quizId = '2'.repeat(24), questionId = '3'.repeat(24), versionId = '4'.repeat(24);
async function saved(relativeImage = false) {
  const f = arScavengerOwnedFixture();
  if (relativeImage) {
    f.source.parameters.markers[3].model.file = { path: 'models/source.gltf', mime: 'model/gltf+json' };
    f.files.delete('models/triangle.glb');
    f.files.set('models/source.gltf', Buffer.from(JSON.stringify({ asset: { version: '2.0' },
      buffers: [{ uri: 'data:application/octet-stream;base64,AQIDBA==', byteLength: 4 }], images: [{ uri: '../textures/original.png' }] })));
    f.files.set('textures/original.png', Buffer.from(f.files.get('images/marker-0.png')));
  }
  const admitted = await admitArScavengerStoreInventory({ document: f.source, libraries: getStudioCatalog().libraries, readAsset: name => f.files.get(name) });
  return { id: versionId, digest: 'a'.repeat(64), ...f.source, files: f.files,
    assets: admitted.typedAssets, typedAssets: admitted.typedAssets, scoringPolicy: admitted.scoringPolicy };
}
const resolve = jest.fn(() => saved());
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore,
  resolveMediaActivityVersion: resolve, resolveMediaTemplate: resolve }));
const { default: Question } = await import('../../models/Question.js');
const { default: Quiz } = await import('../../models/Quiz.js');
const { getH5PTypeAdapter, listH5PTypeAdapters } = await import('../../config/h5pTypeAdapterRegistry.js');
const { isUngradedOwnedMediaActivityType } = await import('../../services/ownedMediaActivityContracts.js');
const { validateOwnedMediaPlanBindings } = await import('../../services/memoryGameGuards.js');
const { materializeMediaQuestions } = await import('../../services/h5pMediaMaterialization.js');
const { buildNativeH5PDocument, convertQuestionToH5P, createH5PPackage } = await import('../../services/h5pExportService.js');
const { saveNativeH5PDocument } = await import('../../services/h5pEditorService.js');
const { prepareArScavengerPreviewDocument } = await import('../../services/arScavengerPreviewPolicy.js');
const { structuredActivityQuestionBlocks, structuredActivityAnswerBlocks, isNonGradedStructuredActivity } = await import('../../services/structuredTextExport.js');
const { generateStudioActivity, proposeStudioQuestionPlan } = await import('../../services/h5pStudioAIService.js');
const question = () => ({ _id: questionId, createdBy: owner, quiz: quizId, type: 'ar-scavenger', difficulty: 'easy',
  questionText: 'Read the teacher safety relationships.', explanation: 'Compare the existing safety relationships.',
  correctAnswer: null, content: { nativeActivityVersionId: versionId } });
const quiz = () => ({ _id: quizId, createdBy: owner, name: 'Outer learning object name', questions: [question()],
  settings: { targetFormat: 'standalone' } });
const directories = [];
afterEach(async () => { resolve.mockImplementation(() => saved()); for (const directory of directories.splice(0)) await fs.rm(directory, { recursive: true, force: true }); });

test('54th type is template-required source-native SUPPORT with exact root/container support', () => {
  expect(listH5PTypeAdapters({ aiEnabled: true })).toHaveLength(54);
  expect(getH5PTypeAdapter('ar-scavenger')).toMatchObject({ mainLibrary: 'H5P.ARScavenger 1.4', purpose: 'support',
    requiresNativeTemplate: true, scoringMode: 'source-native', containers: ['standalone', 'mixed-activity'] });
  expect(getH5PTypeAdapter('ar-scavenger')).not.toHaveProperty('graded');
  expect(isUngradedOwnedMediaActivityType('ar-scavenger')).toBe(false);
  expect(getStudioCatalog().types.find(type => type.library === 'H5P.ARScavenger 1.4')).toMatchObject({ mode: 'template', version: '1.4.1' });
});
test('reference-only Mongoose question/Blueprint preserve null custom LO and pin without defining a grade', async () => {
  const model = new Question({ ...question(), correctAnswer: 'stale' }); await model.validate();
  expect(model.toJSON().content).toEqual({ nativeActivityVersionId: versionId }); expect(model.correctAnswer).toBeNull();
  const object = new Quiz({ name: 'AR', folder: quizId, createdBy: owner, settings: { targetFormat: 'standalone', planItems: [{
    type: 'ar-scavenger', count: 1, learningObjective: null, customPrompt: 'Revise the existing readings.',
    nativeTemplateVersionId: versionId, useCustomPromptOnly: true
  }] } });
  expect(object.settings.planItems[0]).toMatchObject({ type: 'ar-scavenger', learningObjective: null, nativeTemplateVersionId: versionId });
});
test.each(['standalone', 'mixed-activity'])('owned immutable pin is verified for %s', async container => {
  const row = { type: 'ar-scavenger', count: 1, learningObjective: null, customPrompt: 'Revise existing readings.', nativeTemplateVersionId: versionId };
  expect(await validateOwnedMediaPlanBindings([row], { owner, quizId, container, resolveTemplate: resolve })).toEqual([row]);
  expect(resolve).toHaveBeenCalledWith(versionId, { owner, quizId });
});
test.each(['column', 'interactive-book', 'question-set'])('%s refuses AR before template lookup', async container => {
  resolve.mockClear();
  await expect(validateOwnedMediaPlanBindings([{ type: 'ar-scavenger', nativeTemplateVersionId: versionId }],
    { owner, quizId, container, resolveTemplate: resolve })).rejects.toThrow('delivery format');
  expect(resolve).not.toHaveBeenCalled();
  await expect(buildNativeH5PDocument(quiz(), { containerMode: container })).rejects.toMatchObject({ code: 'INCOMPATIBLE_H5P_CONTAINER' });
});
test('private materialization preserves original hierarchy and cannot be copied into converter authority', async () => {
  expect(() => convertQuestionToH5P(question())).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
  const source = await saved(), materialized = await materializeMediaQuestions(quiz());
  const actual = convertQuestionToH5P(materialized.quiz.questions[0]);
  expect(actual.params).toEqual(source.parameters); expect(actual.metadata).toEqual(source.metadata);
  expect(materialized.assets).toEqual([]);
  expect(() => convertQuestionToH5P({ ...materialized.quiz.questions[0] })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
});
test.each([false, true])('normal typed package includes full unchanged original-path closure (relative glTF=%s)', async relativeImage => {
  const source = await saved(relativeImage); resolve.mockResolvedValue(source);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ar-normal-package-')); directories.push(directory);
  const document = await buildNativeH5PDocument(quiz());
  expect(document.parameters).toEqual(source.parameters);
  for (const [key, value] of Object.entries(source.metadata)) expect(document.metadata[key]).toEqual(value);
  expect(prepareArScavengerPreviewDocument(document)).toMatchObject({ camera: true, recording: false });
  expect(document.packaging.arAssets).toHaveLength(source.files.size);
  const filename = path.join(directory, 'ar.h5p'); await createH5PPackage(quiz(), filename, { document });
  const zip = new AdmZip(filename);
  expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(source.parameters);
  for (const [name, bytes] of source.files) expect(zip.readFile('content/' + name)).toEqual(bytes);
  expect(zip.getEntries().some(entry => entry.entryName.startsWith('content/media/'))).toBe(false);
  expect(zip.getEntry('H5P.Column-1.18/library.json')).toBeNull();
  for (const library of document.metadata.preloadedDependencies) {
    const descriptor = JSON.parse(zip.readAsText(`${library.machineName}-${library.majorVersion}.${library.minorVersion}/library.json`));
    for (const asset of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])])
      expect(zip.getEntry(`${library.machineName}-${library.majorVersion}.${library.minorVersion}/${asset.path}`)).not.toBeNull();
  }
  if (relativeImage) expect(JSON.parse(zip.readAsText('content/models/source.gltf')).images[0].uri).toBe('../textures/original.png');
}, 30000);
test('public native saver materializes a genuine normal document with exact permanent files before ordinary Save', async () => {
  const require = createRequire(import.meta.url), H5P = require('@lumieducation/h5p-server');
  const source = await saved(true); resolve.mockResolvedValue(source);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ar-normal-public-save-')); directories.push(directory);
  const config = new H5P.H5PConfig(); config.sendUsageStatistics = false; config.coreApiVersion = { ...H5P_CORE_API };
  const editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config,
    new H5P.fsImplementations.FileLibraryStorage(fileURLToPath(new URL('../../h5p-libs/', import.meta.url))),
    new H5P.fsImplementations.FileContentStorage(path.join(directory, 'content')),
    new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(directory, 'temp')), undefined, undefined,
    { permissionSystem: { checkForContent: async () => true, checkForTemporaryFile: async () => true, checkForGeneralAction: async () => false } });
  const user = { id: owner, type: 'local', name: 'Offline AR teacher' }, document = await buildNativeH5PDocument(quiz());
  const stored = await saveNativeH5PDocument(editor, document, user);
  let actual = await editor.getContent(stored.id, user);
  expect(actual.params.params).toEqual(source.parameters);
  await editor.saveOrUpdateContentReturnMetaData(stored.id, actual.params.params, actual.params.metadata, actual.library, user);
  actual = await editor.getContent(stored.id, user); expect(actual.params.params).toEqual(source.parameters);
  for (const [name, bytes] of source.files) {
    const chunks = []; for await (const chunk of await editor.contentStorage.getFileStream(stored.id, name, user)) chunks.push(chunk);
    expect(Buffer.concat(chunks)).toEqual(bytes);
  }
}, 30000);
test.each([[], undefined])('explicit malformed typed AR manifest is refused before public allocation (%j)', async arAssets => {
  const document = await buildNativeH5PDocument(quiz()), editor = { saveOrUpdateContentReturnMetaData: jest.fn() };
  document.packaging.arAssets = arAssets;
  await expect(saveNativeH5PDocument(editor, document, {})).rejects.toMatchObject({ code: 'AR_NATIVE_DOCUMENT' });
  expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
});
test.each(['metadata', 'missing manifest', 'missing selected library'])('ZIP refuses changed final %s before writing a package', async kind => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ar-package-integrity-')); directories.push(directory);
  const document = await buildNativeH5PDocument(quiz()), filename = path.join(directory, 'invalid.h5p');
  if (kind === 'metadata') document.metadata.license = 'U';
  if (kind === 'missing manifest') delete document.packaging.arScavenger;
  if (kind === 'missing selected library') document.packaging.allLibs.delete('H5P.AdvancedText-1.1');
  await expect(createH5PPackage(quiz(), filename, { document })).rejects.toThrow();
  await expect(fs.stat(filename)).rejects.toMatchObject({ code: 'ENOENT' });
});
test('print exports retain outer task/notes and source scoring limits without leaking teacher keys/assets', () => {
  expect(isNonGradedStructuredActivity('ar-scavenger')).toBe(false);
  const text = JSON.stringify([structuredActivityQuestionBlocks(question()), structuredActivityAnswerBlocks(question())]);
  expect(text).toContain('Read the teacher safety relationships.'); expect(text).toContain('Compare the existing safety relationships.');
  expect(text).toContain('Quit'); expect(text).toContain('Manual');
  for (const hidden of [versionId, 'Ignoring hazards', 'models/', 'patterns/']) expect(text).not.toContain(hidden);
});
test('legacy Quick/collection generation refuses before model transport', async () => {
  const complete = jest.fn();
  await expect(generateStudioActivity({ library: 'H5P.ARScavenger 1.4', instructions: 'Revise readings.', complete }))
    .rejects.toMatchObject({ code: 'H5P_AI_AUTHORING_REQUIRED' });
  await expect(proposeStudioQuestionPlan({ library: 'H5P.Column 1.18', kind: 'collection',
    selectedQuestionTypes: ['ar-scavenger'], instructions: 'Revise readings.', complete }))
    .rejects.toMatchObject({ code: 'H5P_AI_AUTHORING_REQUIRED' });
  expect(complete).not.toHaveBeenCalled();
});
