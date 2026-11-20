import { afterEach, expect, jest, test } from '@jest/globals';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import AdmZip from 'adm-zip';
import { H5PConfig } from '@lumieducation/h5p-server';
import { H5P_CORE_API } from '../../config/h5pRuntime.js';
import { imageMultipleHotspotQuestionOwnedFixture } from '../fixtures/imageMultipleHotspotQuestionOwnedFixture.js';

const owner = '11'.repeat(12), quizId = '22'.repeat(12), versionId = '33'.repeat(12);
const fixture = imageMultipleHotspotQuestionOwnedFixture(), clone = structuredClone;
const version = () => ({ id: versionId, library: fixture.source.library, digest: 'a'.repeat(64),
  parameters: clone(fixture.source.parameters), metadata: clone(fixture.source.metadata), files: new Map(fixture.files),
  assets: [...fixture.files].map(([name, bytes]) => ({ path: name, mime: name.endsWith('.png') ? 'image/png' : 'audio/wav',
    bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') })) });
const actualStore = await import('../../services/h5pMediaVersionService.js');
const resolve = jest.fn(async () => version());
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore,
  resolveMediaActivityVersion: resolve, resolveMediaTemplate: resolve }));
const { default: Question } = await import('../../models/Question.js');
const { default: Quiz } = await import('../../models/Quiz.js');
const { QUESTION_TYPES } = await import('../../config/constants.js');
const { default: libraries } = await import('../../config/h5pLibraryRegistry.js');
const { getH5PTypeAdapter, listH5PTypeAdapters } = await import('../../config/h5pTypeAdapterRegistry.js');
const { getQuestionTypeAvailability } = await import('../../utils/questionTypeAvailability.js');
const { getStudioCatalog } = await import('../../services/h5pStudioCatalog.js');
const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
const { materializeMediaQuestions } = await import('../../services/h5pMediaMaterialization.js');
const { convertImageMultipleHotspotQuestionToH5P } = await import('../../services/h5pTypeAdapters/imageMultipleHotspotQuestionAdapter.js');
const { buildNativeH5PDocument, createH5PPackage } = await import('../../services/h5pExportService.js');
const { renderNativeH5PPreview } = await import('../../services/h5pNativePreviewService.js');
const { assertOwnedMediaContainer, normalizeOwnedMediaBinding } = await import('../../services/memoryGameGuards.js');
const question = () => ({ _id: '44'.repeat(12), quiz: quizId, createdBy: owner, type: 'find-multiple-hotspots', difficulty: 'easy',
  questionText: 'Find the original teacher hazard regions.', content: { nativeActivityVersionId: versionId }, correctAnswer: null });
const object = () => ({ _id: quizId, createdBy: owner, name: 'Outer learning object label', questions: [question()],
  settings: { deliveryTarget: 'h5p-package', targetFormat: 'standalone' } });
const directories = [];
afterEach(async () => { resolve.mockImplementation(async () => version());
  await Promise.all(directories.splice(0).map(directory => fs.rm(directory, { recursive: true, force: true }))); });

test('canonical template-only identity uses GAMIFY and exact root dependency without changing shared Question1.5', () => {
  expect(QUESTION_TYPES.IMAGE_MULTIPLE_HOTSPOT_QUESTION).toBe('find-multiple-hotspots');
  expect(listH5PTypeAdapters({ aiEnabled: true })).toHaveLength(52);
  expect(getH5PTypeAdapter('find-multiple-hotspots')).toMatchObject({ mainLibrary: 'H5P.ImageMultipleHotspotQuestion 1.0',
    purpose: 'gamify', graded: true, requiresNativeTemplate: true, dependencies: ['H5P.ImageMultipleHotspotQuestion'],
    containers: ['standalone', 'mixed-activity'] });
  expect(libraries['H5P.Audio'].minorVersion).toBe(5);
  expect(getQuestionTypeAvailability('find-multiple-hotspots')).toEqual({ available: true });
  expect(questionAuthoringStrategies.resolve('find-multiple-hotspots').id).toBe('find-multiple-hotspots-owned-task-template-v1');
  expect(getStudioCatalog().types.find(type => type.machineName === 'H5P.ImageMultipleHotspotQuestion')).toMatchObject({ mode: 'template' });
  expect(getH5PTypeAdapter('ordering').mainLibrary).toBe('H5P.DragText 1.10');
  expect(getH5PTypeAdapter('sort-paragraphs').mainLibrary).toBe('H5P.SortParagraphs 0.11');
});

test.each(['column', 'interactive-book', 'question-set'])('actual %s export and binding admission reject the unsupported child', async container => {
  expect(() => assertOwnedMediaContainer('find-multiple-hotspots', container)).toThrow();
  await expect(buildNativeH5PDocument(object(), { containerMode: container })).rejects.toThrow();
});

test.each(['imageMultipleHotspotQuestion','backgroundImageSettings','backgroundImage','questionTitle','taskDescription','hotspot','hotspotName','numberHotspots','userSettings','computedSettings','feedbackText','correct','figure','x','y','width','height','noneSelectedFeedback','alreadySelectedFeedback','behaviour','l10n','metadata'])(
  'Blueprint cannot supply protected native %s', key => {
    expect(() => normalizeOwnedMediaBinding({ type: 'find-multiple-hotspots', nativeTemplateVersionId: versionId, [key]: [] })).toThrow();
  });

test('actual Question and Blueprint schema roundtrips preserve private refs, null LO/custom prompt, evidence and token usage', async () => {
  const source = { materialId: versionId, materialName: 'Ordering.pdf', sourceFile: 'Ordering.pdf', chunkIndex: 2,
    pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'Original ordering task.', relevanceScore: 0.9, section: 'Process', sectionId: 'process' };
  const usage = { promptTokens: 100, completionTokens: 20, totalTokens: 120, cachedTokens: 3, cacheWriteTokens: 1, reasoningTokens: 2 };
  const q = new Question({ ...question(), generationMetadata: { nativeTemplateVersionId: versionId, sourceReferences: [source], usage } });
  await q.validate(); const restored = Question.hydrate(q.toObject()); await restored.validate();
  expect(restored.toJSON()).toMatchObject({ content: { nativeActivityVersionId: versionId }, correctAnswer: null,
    generationMetadata: { usage, sourceReferences: [{ ...source, materialId: expect.anything() }] } });
  const quiz = new Quiz({ name: 'Ordering', folder: quizId, createdBy: owner,
    settings: { deliveryTarget: 'h5p-package', targetFormat: 'standalone', planItems: [{ type: 'find-multiple-hotspots',
      learningObjective: null, customPrompt: 'Use selected source instructions.', useCustomPromptOnly: true,
      count: 1, nativeTemplateVersionId: versionId }] } });
  expect(quiz.settings.planItems[0]).toMatchObject({ learningObjective: null, customPrompt: 'Use selected source instructions.',
    useCustomPromptOnly: true, nativeTemplateVersionId: versionId });
});

test.each([undefined, 'H5P.ImageMultipleHotspotQuestion 1.1', 'H5P.ImageMultipleHotspotQuestion 1.0.1', 'H5P.ImagePair 1.4'])(
  'unresolved or wrong exact version %j fails closed', async library => {
    resolve.mockResolvedValue({ ...version(), library });
    await expect(new Question(question()).validate()).rejects.toThrow();
    await expect(materializeMediaQuestions(object())).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
  });

test.each([true, false])('actual strict-validated ZIP preserves source order, every image/audio byte and teacher metadata; alias=%s', async alias => {
  const saved = version(); if (!alias) delete saved.metadata.extraTitle; resolve.mockResolvedValue(saved);
  expect(() => convertImageMultipleHotspotQuestionToH5P({ ...question(), nativeParams: saved.parameters })).toThrow();
  const materialized = await materializeMediaQuestions(object()), hydrated = materialized.quiz.questions[0];
  expect(convertImageMultipleHotspotQuestionToH5P(hydrated).metadata).toEqual(saved.metadata);
  expect(() => convertImageMultipleHotspotQuestionToH5P({ ...hydrated })).toThrow();
  const document = await buildNativeH5PDocument(object(), { containerMode: 'standalone' });
  expect(document.library).toBe(saved.library);
  expect(document.parameters.imageMultipleHotspotQuestion.hotspotSettings).toEqual(saved.parameters.imageMultipleHotspotQuestion.hotspotSettings);
  expect(document.parameters.imageMultipleHotspotQuestion.backgroundImageSettings.questionTitle).toBe(saved.parameters.imageMultipleHotspotQuestion.backgroundImageSettings.questionTitle);
  expect(document.metadata.title).toBe(saved.metadata.title);
  expect(Object.hasOwn(document.metadata, 'extraTitle')).toBe(alias);
  for (const [key, value] of Object.entries(saved.metadata)) expect(document.metadata[key]).toEqual(value);
  const resolved = [...document.packaging.allLibs.values()];
  expect(resolved.filter(lib => lib.machineName === 'H5P.Question').map(lib => lib.minorVersion)).toEqual([4]);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'find-multiple-hotspots-package-')); directories.push(directory);
  const filename = path.join(directory, 'owned.h5p'); await createH5PPackage(object(), filename, { document });
  const zip = new AdmZip(await fs.readFile(filename));
  expect(JSON.parse(zip.readAsText('H5P.ImageMultipleHotspotQuestion-1.0/library.json')).patchVersion).toBe(1);
  expect(zip.getEntry('H5P.Question-1.5/library.json')).toBeNull();
  for (const lib of resolved) {
    const descriptor = JSON.parse(zip.readAsText(`${lib.dirName}/library.json`));
    for (const asset of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])]) expect(zip.getEntry(`${lib.dirName}/${asset.path}`)).not.toBeNull();
  }
  const params = JSON.parse(zip.readAsText('content/content.json'));
  const file=params.imageMultipleHotspotQuestion.backgroundImageSettings.backgroundImage;
  expect(zip.readFile(`content/${file.path}`)).toEqual(saved.files.get(file.path.replace(`media/${versionId}/`,'')));
  expect(params.imageMultipleHotspotQuestion.hotspotSettings).toEqual(saved.parameters.imageMultipleHotspotQuestion.hotspotSettings);
  const extracted = path.join(directory, 'validate'); zip.extractAllTo(extracted, true);
  const PackageValidator = createRequire(import.meta.url)('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
  const config = new H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
  await expect(new PackageValidator(config, { libraryExists: async () => false }).validateExtractedPackage(extracted, true, true, false)).resolves.toBe(true);
});

test('native preview uses exact pinned runtime and forwards actual root answered only', async () => {
  const document = await buildNativeH5PDocument(object(), { containerMode: 'standalone' });
  const html = await renderNativeH5PPreview(document, { contentId: 'owned-sequencing-preview', xapiBridge: { questionId: question()._id } });
  expect(html).toContain('H5P.ImageMultipleHotspotQuestion-1.0/image-multiple-hotspot-question.js');
  expect(html).toContain('H5P.Question-1.4/scripts/question.js');
  expect(html).not.toContain('H5P.Question-1.5/scripts/question.js');
  expect(html).toContain('"rootScoreOnly":true,"rootScoreVerb":"answered"');
  expect(html).toContain('rootId !== runnable.subContentId');
  expect(html).not.toContain('instance.getXAPIData');
});
