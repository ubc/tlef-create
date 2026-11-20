import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import { imageHotspotsOwnedFixture } from '../../../../e2e/support/imageHotspotsFixtures.mjs';

process.env.RAG_SKIP_AUTO_INIT = 'true';
const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012';
const activityId = '507f1f77bcf86cd799439013', templateId = '507f1f77bcf86cd799439014', questionId = '507f1f77bcf86cd799439015';
const actualStore = await import('../../services/h5pMediaVersionService.js');
const fixture = imageHotspotsOwnedFixture();
const version = id => ({ id, library: fixture.library, digest: 'a'.repeat(64), parameters: structuredClone(fixture.params),
  metadata: structuredClone(fixture.metadata), files: new Map([...fixture.images].map(([filename, bytes]) => [filename, Buffer.from(bytes)])),
  assets: fixture.media.map(asset => ({ path: asset.filename, mime: 'image/png', sha256: asset.sha256 })) });
const resolveActivity = jest.fn(async id => version(id)), resolveTemplate = jest.fn(async id => version(id));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore,
  resolveMediaActivityVersion: resolveActivity, resolveMediaTemplate: resolveTemplate }));
const { default: Question } = await import('../../models/Question.js');
const { default: Quiz } = await import('../../models/Quiz.js');
const { QUESTION_TYPES } = await import('../../config/constants.js');
const { default: LIBRARY_REGISTRY, getNeededLibraries } = await import('../../config/h5pLibraryRegistry.js');
const { getH5PTypeAdapter, listH5PTypeAdapters, getH5PTypesForContainer, isH5PTypeAllowedInContainer }
  = await import('../../config/h5pTypeAdapterRegistry.js');
const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
const { formatContentForDatabase } = await import('../../services/questionContentService.js');
const { getQuestionTypeAvailability } = await import('../../utils/questionTypeAvailability.js');
const { authoringActivityCapabilities } = await import('../../services/authoring/authoringActivityCapabilities.js');
const { blueprintTypeConstraints } = await import('../../services/blueprintTypeConstraints.js');
const { OWNED_MEDIA_ACTIVITY_TYPES, isOwnedMediaActivityType, getOwnedMediaActivityDefinition, isUngradedOwnedMediaActivityType,
  normalizeOwnedMediaActivityContent, normalizeOwnedMediaActivityTask, normalizeOwnedMediaActivityExplanation,
  normalizeOwnedMediaActivityVersionId, deriveOwnedMediaActivityAnswer } = await import('../../services/ownedMediaActivityContracts.js');
const { normalizeMemoryGameBinding, normalizeOwnedMediaBinding, validateOwnedMediaPlanBindings,
  validateMemoryGameQuestionContent, validateOwnedMediaQuestionContent, assertMemoryGameContainer, assertOwnedMediaContainer }
  = await import('../../services/memoryGameGuards.js');
const { convertImageHotspotsToH5P } = await import('../../services/h5pTypeAdapters/imageHotspotsAdapter.js');
const { materializeMediaQuestions } = await import('../../services/h5pMediaMaterialization.js');

const content = id => ({ nativeActivityVersionId: id });
const question = (type = 'image-hotspots', id = activityId) => ({ _id: questionId, quiz: quizId, createdBy: owner, type,
  difficulty: 'easy', questionText: ' Read the selected popup notes. ', explanation: ' Reflect on the source relationships. ',
  content: content(id), correctAnswer: ['stale'] });
const plan = (type = 'image-hotspots', id = templateId) => ({ type, nativeTemplateVersionId: id, learningObjective: null,
  customPrompt: 'Use selected course evidence.', useCustomPromptOnly: true, selectionMode: 'single', count: 1 });
beforeEach(() => { jest.clearAllMocks(); resolveActivity.mockImplementation(async id => version(id)); resolveTemplate.mockImplementation(async id => version(id)); });

describe('canonical Image Hotspots owned-reading integration', () => {
  test('registers exact library/support/ungraded/template-required discovery while preserving Hotspot containers', () => {
    expect(QUESTION_TYPES.IMAGE_HOTSPOTS).toBe('image-hotspots');
    expect(Object.values(QUESTION_TYPES)).toContain('image-juxtaposition');
    expect(listH5PTypeAdapters({ aiEnabled: true })).toHaveLength(52);
    expect(getH5PTypeAdapter('image-hotspots')).toMatchObject({ mainLibrary: 'H5P.ImageHotspots 1.10', purpose: 'support', graded: false,
      aiEnabled: true, requiresNativeTemplate: true, directStandaloneExport: true, convertible: true,
      containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'] });
    expect(getH5PTypeAdapter('image-juxtaposition').containers).toEqual(['standalone', 'mixed-activity']);
    expect(LIBRARY_REGISTRY['H5P.ImageHotspots']).toEqual({ majorVersion: 1, minorVersion: 10, dirName: 'H5P.ImageHotspots-1.10' });
    expect([...getNeededLibraries(new Set(['image-hotspots']))]).toContain('H5P.ImageHotspots');
    expect(getQuestionTypeAvailability('image-hotspots')).toEqual({ available: true });
  });
  test.each(['column', 'interactive-book', 'standalone', 'mixed-activity'])('exact supported format %s requires a template', container => {
    expect(isH5PTypeAllowedInContainer('image-hotspots', container)).toBe(true);
    expect(getH5PTypesForContainer(container)).toContain('image-hotspots');
    expect(authoringActivityCapabilities.resolve({ questionType: 'image-hotspots', container }))
      .toMatchObject({ available: true, needsTemplate: true, mode: 'template' });
    expect(() => assertOwnedMediaContainer('image-hotspots', container)).not.toThrow();
  });
  test('Question Set rejects the type before ownership resolution or generation', async () => {
    expect(isH5PTypeAllowedInContainer('image-hotspots', 'question-set')).toBe(false);
    expect(authoringActivityCapabilities.resolve({ questionType: 'image-hotspots', container: 'question-set' }).available).toBe(false);
    await expect(validateOwnedMediaPlanBindings([plan()], { owner, quizId, container: 'question-set', resolveTemplate })).rejects.toThrow('delivery format');
    expect(resolveTemplate).not.toHaveBeenCalled();
  });
  test('automatic Blueprint recommendations cannot invent an owned pin, including explicit custom allowed types', () => {
    const result = blueprintTypeConstraints({ targetFormat: 'column', approach: 'support', allowedTypes: ['image-hotspots', 'discussion'] });
    expect(result.types).toContain('discussion'); expect(result.types).not.toContain('image-hotspots');
    expect(blueprintTypeConstraints({ targetFormat: 'column', approach: 'support', allowedTypes: ['image-hotspots', 'discussion'], customRules: true }).types)
      .toEqual(['discussion']);
    expect(() => blueprintTypeConstraints({ targetFormat: 'column', approach: 'support', allowedTypes: ['image-hotspots'], customRules: true })).toThrow('no compatible activity');
    expect(questionAuthoringStrategies.resolve('image-hotspots')).toMatchObject({ id: 'image-hotspots-owned-reading-template-v1', generate: expect.any(Function) });
    expect(questionAuthoringStrategies.resolve('image-juxtaposition')).toMatchObject({ id: 'image-juxtaposition-owned-reading-template-v1' });
  });
  test('typed helper defaults preserve old Memory error/answer identities while classifying Hotspots as ungraded', () => {
    expect(OWNED_MEDIA_ACTIVITY_TYPES).toEqual(['collage', 'image-slider', 'interactive-video', 'memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation', 'image-sequencing', 'find-multiple-hotspots', 'virtual-tour']);
    expect(getOwnedMediaActivityDefinition().library).toBe('H5P.MemoryGame 1.3'); expect(deriveOwnedMediaActivityAnswer()).toBeNull();
    expect(isUngradedOwnedMediaActivityType('memory-game')).toBe(false);
    for (const type of ['agamotto', 'image-hotspots']) expect(isUngradedOwnedMediaActivityType(type)).toBe(true);
    expect(normalizeOwnedMediaActivityVersionId('image-hotspots', activityId.toUpperCase())).toBe(activityId);
    expect(normalizeOwnedMediaActivityTask('image-hotspots', ' Cafe\u0301 ')).toBe('Café');
    expect(normalizeOwnedMediaActivityExplanation('image-hotspots', undefined)).toBeUndefined();
    expect(normalizeOwnedMediaActivityExplanation('image-hotspots', ' ')).toBe('');
    expect(normalizeOwnedMediaActivityContent('image-hotspots', content(activityId))).toEqual(content(activityId));
    expect(() => normalizeOwnedMediaActivityContent('memory-game', {})).toThrow(expect.objectContaining({ code: 'INVALID_MEMORY_GAME_CONTENT', status: 400 }));
    expect(() => normalizeOwnedMediaActivityContent('image-hotspots', {})).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
  });
  test.each([null, 1, true, [], ['image-hotspots'], new String('image-hotspots'), {}, '__proto__', 'constructor', 'future-owned-activity'])
  ('public typed helpers refuse unsupported primitive/coercible input %#', type => {
    expect(isOwnedMediaActivityType(type)).toBe(false); expect(getOwnedMediaActivityDefinition(type)).toBeNull();
    expect(isUngradedOwnedMediaActivityType(type)).toBe(false);
    expect(() => normalizeOwnedMediaActivityTask(type, 'Source reading')).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
  });
  test('type lookup never executes object coercion before refusing it', () => {
    const convert = jest.fn(() => { throw new Error('Unexpected coercion'); }), type = { [Symbol.toPrimitive]: convert, toString: convert };
    expect(isOwnedMediaActivityType(type)).toBe(false); expect(getOwnedMediaActivityDefinition(type)).toBeNull();
    expect(getH5PTypeAdapter(type)).toBeNull(); expect(getH5PTypeAdapter('__proto__')).toBeNull();
    expect(() => normalizeOwnedMediaActivityContent(type, content(activityId))).toThrow('supported owned-media');
    expect(convert).not.toHaveBeenCalled();
  });
  test('database formatting stores only canonical immutable ref and keeps ordinary content unchanged', () => {
    expect(formatContentForDatabase({ content: { ...content(activityId), cards: [], selectionMode: 'single' } }, 'image-hotspots')).toEqual(content(activityId));
    expect(() => formatContentForDatabase({ content: { ...content(activityId), description: 'forged reading' } }, 'image-hotspots')).toThrow();
    expect(formatContentForDatabase({ content: { front: 'Question', back: 'Answer' } }, 'flashcard')).toMatchObject({ front: 'Question', back: 'Answer' });
  });
  test('actual new/hydrated Question preserves ref/source/usage/template metadata and derives null key', async () => {
    const source = { materialId: templateId, materialName: 'Reading.pdf', sourceFile: 'Reading.pdf', chunkIndex: 2, pageNumber: 3,
      pageStart: 3, pageEnd: 3, excerpt: 'Energy supports the process.', relevanceScore: 0.91, section: 'Energy', sectionId: 'source-energy' };
    const model = new Question({ ...question(), generationMetadata: { nativeTemplateVersionId: templateId, sourceReferences: [source],
      generatedFrom: [templateId], usage: { promptTokens: 120, completionTokens: 32, totalTokens: 152 } } });
    await model.validate(); const restored = Question.hydrate(model.toObject()); await restored.validate();
    const value = restored.toJSON(); expect(value.content).toEqual(content(activityId)); expect(value.correctAnswer).toBeNull();
    expect(value.questionText).toBe('Read the selected popup notes.'); expect(value.explanation).toBe('Reflect on the source relationships.');
    expect(value.generationMetadata).toMatchObject({ nativeTemplateVersionId: templateId, sourceReferences: [{ ...source, materialId: expect.any(mongoose.Types.ObjectId) }],
      usage: { promptTokens: 120, completionTokens: 32, totalTokens: 152 } });
    expect(resolveActivity).toHaveBeenCalledWith(activityId, { owner, quizId });
  });
  test.each([{ questionText: '<img src=x>' }, { questionText: 'Read https://example.test' }, { questionText: '\uD800' },
    { questionText: 'x'.repeat(2001) }, { explanation: '<audio src=x>' }, { explanation: 'x'.repeat(5001) },
    { content: { nativeActivityVersionId: 'invalid' } }, { content: { nativeActivityVersionId: activityId, description: 'model body' } }])
  ('actual Mongoose model rejects unsafe known authoring field %#', async change =>
    expect(new Question({ ...question(), ...change }).validate()).rejects.toThrow('content'));
  test.each([undefined, 'H5P.MemoryGame 1.3', 'H5P.Agamotto 1.6', 'H5P.ImageHotspots 1.9', 'H5P.ImageHotspots 1.10.17'])
  ('actual model requires owned exact native minor, refusing %j', async library => {
    resolveActivity.mockResolvedValueOnce({ ...version(activityId), library });
    await expect(new Question(question()).validate()).rejects.toThrow('another activity type');
  });
  test('missing owner-resolved version fails safe; invalid historical data remains visible for repair', async () => {
    resolveActivity.mockRejectedValueOnce(Object.assign(new Error('Owned version unavailable.'), { code: 'H5P_MEDIA_NOT_FOUND', status: 404 }));
    await expect(new Question(question()).validate()).rejects.toThrow('unavailable');
    const historical = Question.hydrate({ ...question(), content: { nativeActivityVersionId: 'invalid' }, correctAnswer: 'historic' });
    expect(historical.toJSON().content.nativeActivityVersionId).toBe('invalid'); expect(historical.toJSON().correctAnswer).toBe('historic');
  });
  test('actual Quiz pin save/restore preserves custom-only rows and rejects missing or wrong-format bindings', async () => {
    const input = { _id: quizId, name: 'Owned hotspot readings', folder: activityId, createdBy: owner,
      settings: { targetFormat: 'column', planItems: [plan()] } };
    const model = new Quiz(input); await model.validate(); const restored = Quiz.hydrate(model.toObject()); await restored.validate();
    expect(restored.toJSON().settings.planItems[0]).toMatchObject(plan());
    expect(resolveTemplate).toHaveBeenCalledWith(templateId, { owner, quizId });
    await expect(new Quiz({ ...input, settings: { targetFormat: 'column', planItems: [{ ...plan(), nativeTemplateVersionId: undefined }] } }).validate()).rejects.toThrow('template');
    model.settings.targetFormat = 'question-set'; await expect(model.validate()).rejects.toThrow('delivery format');
  });
  test('WeakMap converter refuses forged raw JSON or object clones; genuine materialization preserves bytes/child settings/metadata', async () => {
    const raw = { ...question(), nativeParams: fixture.params, materialized: { library: fixture.library, params: fixture.params } };
    expect(() => convertImageHotspotsToH5P(raw)).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED', status: 422 }));
    const result = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [question()] });
    const materialized = result.quiz.questions[0], runnable = convertImageHotspotsToH5P(materialized);
    expect(runnable.library).toBe('H5P.ImageHotspots 1.10'); expect(runnable.metadata).toEqual(fixture.metadata);
    const expected = structuredClone(fixture.params); expected.image.path = 'media/' + activityId + '/' + expected.image.path;
    for (const hotspot of expected.hotspots) for (const child of hotspot.content) if (child.library === 'H5P.Image 1.1')
      child.params.file.path = 'media/' + activityId + '/' + child.params.file.path;
    expect(runnable.params).toEqual(expected);
    for (const asset of result.assets) {
      expect(asset).toMatchObject({ versionId: activityId, questionId, path: 'media/' + activityId + '/' + asset.sourcePath });
      expect(asset.bytes).toEqual(fixture.images.get(asset.sourcePath));
    }
    runnable.params.hotspots[0].position.x = 99;
    expect(convertImageHotspotsToH5P(materialized).params.hotspots[0].position.x).toBe(fixture.params.hotspots[0].position.x);
    expect(() => convertImageHotspotsToH5P({ ...materialized })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
  });
});

describe('Hotspot private binding guards with old Memory API compatibility', () => {
  test('old names/defaults and typed aliases resolve exact owner/quiz only and retain stable custom-only settings', async () => {
    expect(normalizeOwnedMediaBinding).toBe(normalizeMemoryGameBinding); expect(validateOwnedMediaQuestionContent).toBe(validateMemoryGameQuestionContent);
    const row = plan('image-hotspots', templateId.toUpperCase());
    expect(normalizeMemoryGameBinding(row)).toEqual({ ...row, nativeTemplateVersionId: templateId });
    expect(await validateOwnedMediaPlanBindings([row, row], { owner, quizId, container: 'column', resolveTemplate }))
      .toEqual([{ ...row, nativeTemplateVersionId: templateId }, { ...row, nativeTemplateVersionId: templateId }]);
    expect(resolveTemplate).toHaveBeenCalledTimes(1); expect(resolveTemplate).toHaveBeenCalledWith(templateId, { owner, quizId });
    expect(await validateOwnedMediaQuestionContent(content(activityId), { type: 'image-hotspots', owner, quizId, resolveActivity })).toEqual(content(activityId));
    expect(() => assertMemoryGameContainer('question-set')).toThrow(expect.objectContaining({ code: 'INVALID_MEMORY_GAME_CONTENT', status: 400 }));
  });
  test.each(['params', 'parameters', 'files', 'cards', 'cardDescriptions', 'textPatches', 'items', 'slots', 'images', 'audio', 'media', 'path', 'nativeLibrary',
    'nativeActivityVersionId', 'hotspots', 'position', 'coordinates', 'image', 'iconType', 'iconImage', 'header', 'content', 'a11y', 'metadata'])
  ('Blueprint cannot smuggle native %s beside a valid pin', key =>
    expect(() => normalizeOwnedMediaBinding({ ...plan(), [key]: [] })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 })));
  test.each(['memory-game', 'agamotto'])('cache cannot reuse an already-resolved %s pin for Hotspots under the same ID', async type => {
    const library = type === 'memory-game' ? 'H5P.MemoryGame 1.3' : 'H5P.Agamotto 1.6';
    resolveTemplate.mockResolvedValue({ id: templateId, library });
    await expect(validateOwnedMediaPlanBindings([plan(type), plan()], { owner, quizId, container: 'column', resolveTemplate }))
      .rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(resolveTemplate).toHaveBeenCalledTimes(2);
  });
  test('missing pin fails before resolution; foreign/unavailable refs keep safe404 rather than inventing a native activity', async () => {
    await expect(validateOwnedMediaPlanBindings([{ ...plan(), nativeTemplateVersionId: undefined }], { owner, quizId, resolveTemplate })).rejects.toThrow('template');
    expect(resolveTemplate).not.toHaveBeenCalled();
    resolveTemplate.mockRejectedValueOnce(Object.assign(new Error('Owned version unavailable.'), { code: 'H5P_MEDIA_NOT_FOUND', status: 404 }));
    await expect(validateOwnedMediaPlanBindings([plan()], { owner, quizId, resolveTemplate })).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND', status: 404 });
    const plain = { type: 'discussion', customPrompt: 'Source text' }; expect(normalizeOwnedMediaBinding(plain)).toBe(plain);
    expect(() => normalizeOwnedMediaBinding({ ...plain, nativeTemplateVersionId: templateId })).toThrow();
  });
});
