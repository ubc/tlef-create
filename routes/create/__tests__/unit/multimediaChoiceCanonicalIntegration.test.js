import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import { multimediaChoiceOwnedFixture } from '../fixtures/multimediaChoiceOwnedFixture.js';

process.env.RAG_SKIP_AUTO_INIT = 'true';
const type = 'multimedia-choice', library = 'H5P.MultiMediaChoice 0.3';
const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012';
const activityId = '507f1f77bcf86cd799439013', templateId = '507f1f77bcf86cd799439014';
const fixture = multimediaChoiceOwnedFixture({ header: true });
const version = id => ({ id, library, digest: 'a'.repeat(64), parameters: structuredClone(fixture.source.parameters),
  metadata: structuredClone(fixture.source.metadata), files: fixture.files,
  assets: [...fixture.files].map(([path, bytes]) => ({ path, bytes, mime: 'image/png' })) });
const resolveActivity = jest.fn(async id => version(id)), resolveTemplate = jest.fn(async id => version(id));
const generate = jest.fn(async () => ({ questionText: 'Answer the same teacher visual question.',
  content: { nativeActivityVersionId: activityId }, correctAnswer: null }));
const actualStore = await import('../../services/h5pMediaVersionService.js');
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore,
  resolveMediaActivityVersion: resolveActivity, resolveMediaTemplate: resolveTemplate }));
jest.unstable_mockModule('../../services/memoryGameGenerationService.js', () => ({ generateOwnedMediaQuestion: generate }));
const { default: Question } = await import('../../models/Question.js');
const { default: Quiz } = await import('../../models/Quiz.js');
const { default: SystemPromptTemplate } = await import('../../models/SystemPromptTemplate.js');
const { QUESTION_TYPES } = await import('../../config/constants.js');
const { getH5PTypeAdapter, listH5PTypeAdapters, getH5PTypesForContainer, getDirectStandaloneQuestionTypes,
  isH5PTypeAllowedInContainer } = await import('../../config/h5pTypeAdapterRegistry.js');
const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
const { formatContentForDatabase } = await import('../../services/questionContentService.js');
const { getQuestionTypeAvailability } = await import('../../utils/questionTypeAvailability.js');
const { getStudioCatalog } = await import('../../services/h5pStudioCatalog.js');
const { authoringActivityCapabilities } = await import('../../services/authoring/authoringActivityCapabilities.js');
const { blueprintTypeConstraints } = await import('../../services/blueprintTypeConstraints.js');
const { MultimediaChoiceOwnedTemplatePolicy } = await import('../../services/ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js');
const { OWNED_MEDIA_ACTIVITY_TYPES, isOwnedMediaActivityType, getOwnedMediaActivityDefinition, isUngradedOwnedMediaActivityType,
  normalizeOwnedMediaActivityContent, normalizeOwnedMediaActivityTask, normalizeOwnedMediaActivityExplanation,
  normalizeOwnedMediaActivityVersionId, deriveOwnedMediaActivityAnswer } = await import('../../services/ownedMediaActivityContracts.js');
const { normalizeOwnedMediaBinding, validateOwnedMediaPlanBindings, validateOwnedMediaQuestionContent,
  assertOwnedMediaContainer } = await import('../../services/memoryGameGuards.js');
const { materializeMediaQuestions } = await import('../../services/h5pMediaMaterialization.js');
const { H5P_QUESTION_ADAPTERS } = await import('../../services/h5pExportService.js');

const containers = ['column', 'interactive-book', 'question-set', 'standalone', 'mixed-activity'];
const content = id => ({ nativeActivityVersionId: id });
const plan = (questionType = type, id = templateId) => ({ type: questionType, nativeTemplateVersionId: id,
  learningObjective: null, customPrompt: 'Preserve the teacher visual target and use selected course wording.',
  useCustomPromptOnly: true, selectionMode: 'single', count: 1 });
const question = () => ({ _id: activityId, quiz: quizId, createdBy: owner, type, difficulty: 'easy',
  questionText: ' Preserve the teacher visual question target. ', explanation: ' The course source supports the wording. ',
  content: content(activityId), correctAnswer: ['client-invented image key'] });
beforeEach(() => {
  jest.clearAllMocks();
  resolveActivity.mockImplementation(async id => version(id)); resolveTemplate.mockImplementation(async id => version(id));
});

describe('Multimedia Choice canonical image-template boundaries', () => {
  test('registers the healthy exact case-sensitive native pin as scored ASSESS without a model-authored key', () => {
    expect(QUESTION_TYPES.MULTIMEDIA_CHOICE).toBe(type);
    expect(listH5PTypeAdapters({ aiEnabled: true })).toHaveLength(52);
    expect(getH5PTypeAdapter(type)).toMatchObject({ mainLibrary: library, purpose: 'assess', graded: true, aiEnabled: true,
      requiresNativeTemplate: true, convertible: true, directStandaloneExport: true, containers,
      dependencies: ['H5P.MultiMediaChoice', 'H5P.Image', 'H5P.Question'] });
    expect(getDirectStandaloneQuestionTypes()).toContain(type); expect(getQuestionTypeAvailability(type)).toEqual({ available: true });
    expect(getStudioCatalog().libraries.get(library).descriptor.patchVersion).toBe(44);
    expect(isUngradedOwnedMediaActivityType(type)).toBe(false); expect(deriveOwnedMediaActivityAnswer(type)).toBeNull();
    expect(OWNED_MEDIA_ACTIVITY_TYPES).toEqual(['collage', 'image-slider', 'interactive-video', 'memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot', type, 'audio-dictation', 'image-sequencing', 'find-multiple-hotspots', 'virtual-tour']);
    for (const previous of OWNED_MEDIA_ACTIVITY_TYPES.filter(previous => previous !== type)) expect(getH5PTypeAdapter(previous).aiEnabled).toBe(true);
  });
  test.each(containers)('%s requires an explicit owned template, including Question Set', async container => {
    expect(isH5PTypeAllowedInContainer(type, container)).toBe(true); expect(getH5PTypesForContainer(container)).toContain(type);
    expect(authoringActivityCapabilities.resolve({ questionType: type, container })).toMatchObject({ available: true, needsTemplate: true, mode: 'template' });
    expect(() => assertOwnedMediaContainer(type, container)).not.toThrow();
    expect(await validateOwnedMediaPlanBindings([plan()], { owner, quizId, container, resolveTemplate })).toEqual([plan()]);
    expect(resolveTemplate).toHaveBeenCalledWith(templateId, { owner, quizId });
  });
  test.each(containers)('automatic %s Blueprint cannot invent a template binding', targetFormat => {
    expect(blueprintTypeConstraints({ targetFormat, approach: 'assess', allowedTypes: ['multiple-choice', type] }).types).not.toContain(type);
    expect(() => blueprintTypeConstraints({ targetFormat, approach: 'assess', allowedTypes: [type], customRules: true })).toThrow('no compatible activity');
  });
  test('unavailable Image/runtime assets fail closed while existing records remain readable', () => {
    const libraries = getStudioCatalog().libraries, image = libraries.get('H5P.Image 1.1');
    try {
      libraries.delete('H5P.Image 1.1');
      expect(getQuestionTypeAvailability(type)).toMatchObject({ available: false, status: 503, code: 'QUESTION_TYPE_UNAVAILABLE' });
    } finally { libraries.set('H5P.Image 1.1', image); }
    expect(getQuestionTypeAvailability(type)).toEqual({ available: true });
  });
  test('registered v2 strategy validates the full outer draft and delegates the unchanged scoped generation context', async () => {
    const slots = MultimediaChoiceOwnedTemplatePolicy.extractSlots(fixture.source.parameters, { idFactory: () => 'opaque-teacher-question' });
    const strategy = questionAuthoringStrategies.resolve(type);
    expect(strategy.id).toBe('multimedia-choice-owned-question-template-v3'); expect(strategy.prompt({ slots })).toContain(slots[0].id);
    const draft = { questionText: 'Answer the same teacher visual question.', explanation: 'The source supports the same target wording.',
      content: { textPatches: [{ slotId: slots[0].id, text: 'Use source context with the unchanged teacher visual question.' }] } };
    expect(strategy.validateNormalize({ responseContent: JSON.stringify(draft), slots })).toEqual({ ...draft, correctAnswer: null });
    for (const raw of [{ ...draft, correctAnswer: [0, 2] }, { ...draft, content: { ...draft.content, options: [] } },
      { ...draft, content: { textPatches: [{ slotId: 'foreign', text: 'Wrong slot' }] } }, draft.content])
      expect(() => strategy.validateNormalize({ responseContent: JSON.stringify(raw), slots })).toThrow(expect.objectContaining({ code: 'QUESTION_INVALID_RESPONSE' }));
    const context = { questionConfig: { questionType: type, nativeTemplateVersionId: templateId,
      userId: owner, quizId, requestId: 'stable-request-123456789', questionId: activityId }, streaming: true };
    await expect(strategy.generate(context)).resolves.toMatchObject({ content: content(activityId), correctAnswer: null });
    expect(generate).toHaveBeenCalledTimes(1); expect(generate).toHaveBeenCalledWith(context);
    await expect(strategy.generate({ questionConfig: { questionType: 'multiple-choice' } })).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    expect(generate).toHaveBeenCalledTimes(1);
  });
  test('generic ref-only normalization accepts only known persisted empty defaults, never native choices or a forged key', () => {
    expect(isOwnedMediaActivityType(type)).toBe(true); expect(getOwnedMediaActivityDefinition(type).library).toBe(library);
    expect(normalizeOwnedMediaActivityContent(type, content(activityId))).toEqual(content(activityId));
    expect(normalizeOwnedMediaActivityVersionId(type, activityId.toUpperCase())).toBe(activityId);
    expect(normalizeOwnedMediaActivityTask(type, ' Cafe\u0301\nTeacher task ')).toBe('Café\nTeacher task');
    expect(normalizeOwnedMediaActivityExplanation(type, undefined)).toBeUndefined();
    expect(formatContentForDatabase({ content: { ...content(activityId), options: [], cards: [], selectionMode: 'single' } }, type)).toEqual(content(activityId));
    for (const native of [{ options: [] }, { params: {} }, { correct: [true] }, { textPatches: [] }, { media: {} }, { file: 'images/forged.png' }])
      expect(() => normalizeOwnedMediaActivityContent(type, { ...content(activityId), ...native })).toThrow();
    expect(getOwnedMediaActivityDefinition().library).toBe('H5P.MemoryGame 1.3');
  });
  test('only server materialization reaches the adapter; copied params/ref fields cannot forge its WeakMap identity', async () => {
    const original = question(), converter = H5P_QUESTION_ADAPTERS[type].toH5P;
    expect(() => converter({ ...original, parameters: fixture.source.parameters })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
    const result = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [original] });
    const native = converter(result.quiz.questions[0]); expect(native.library).toBe(library);
    expect(native.params.options.map(option => option.correct)).toEqual([true, false, true]);
    expect(native.params.options.map(option => option.media.subContentId)).toEqual(fixture.source.parameters.options.map(option => option.media.subContentId));
    expect(native.metadata).toEqual(fixture.source.metadata); expect(result.assets).toHaveLength(3);
    for (const option of native.params.options) expect(option.media.params.file.path).toMatch(new RegExp(`^media/${activityId}/images/`));
    expect(() => converter({ ...result.quiz.questions[0] })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
    native.params.options[0].correct = false; expect(converter(result.quiz.questions[0]).params.options[0].correct).toBe(true);
    expect(original.content).toEqual(content(activityId)); expect(resolveActivity).toHaveBeenCalledWith(activityId, { owner, quizId });
  });
});

describe('Multimedia Choice Mongoose persistence and ownership boundaries', () => {
  test('actual new/hydrated Question canonicalizes text/ref/null key and preserves source lineage plus all six usage fields', async () => {
    const source = { materialId: templateId, materialName: 'Source.pdf', sourceFile: 'Source.pdf', chunkIndex: 1,
      pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'Course wording for the existing teacher target.', relevanceScore: 0.91, section: 'Teacher task', sectionId: 'target' };
    const usage = { promptTokens: 120, completionTokens: 30, totalTokens: 150, cachedTokens: 10, cacheWriteTokens: 4, reasoningTokens: 3 };
    const model = new Question({ ...question(), generationMetadata: { nativeTemplateVersionId: templateId,
      generatedFrom: [templateId], sourceReferences: [source], usage } });
    await model.validate(); const hydrated = Question.hydrate(model.toObject()); await hydrated.validate(); const actual = hydrated.toJSON();
    expect(actual.content).toEqual(content(activityId)); expect(actual.correctAnswer).toBeNull();
    expect(actual.questionText).toBe('Preserve the teacher visual question target.'); expect(actual.explanation).toBe('The course source supports the wording.');
    expect(actual.generationMetadata).toMatchObject({ nativeTemplateVersionId: templateId, usage,
      sourceReferences: [{ ...source, materialId: expect.any(mongoose.Types.ObjectId) }] });
    expect(resolveActivity).toHaveBeenCalledWith(activityId, { owner, quizId });
  });
  test.each([{ questionText: '' }, { questionText: '<img src=x>' }, { questionText: 'Read https://example.invalid' }, { questionText: '\uD800' },
    { questionText: 'x'.repeat(2001) }, { explanation: '<video src=x>' }, { explanation: 'x'.repeat(5001) },
    { content: { nativeActivityVersionId: 'invalid' } }, { content: { ...content(activityId), options: [{ text: 'Native injection' }] } }])
  ('unsafe authoring fields fail before owned resolution %#', async change => {
    await expect(new Question({ ...question(), ...change }).validate()).rejects.toThrow(); expect(resolveActivity).not.toHaveBeenCalled();
  });
  test.each([undefined, 'H5P.MemoryGame 1.3', 'H5P.Agamotto 1.6', 'H5P.ImageHotspots 1.10', 'H5P.ImageJuxtaposition 1.5',
    'H5P.ImagePair 1.4', 'H5P.ImageHotspotQuestion 1.8', 'H5P.MultiChoice 1.16', 'H5P.MultimediaChoice 0.3', 'H5P.MultiMediaChoice 0.4', 'H5P.MultiMediaChoice 0.3.44'])
  ('a same-shaped activity with native library %j cannot be used', async wrongLibrary => {
    resolveActivity.mockResolvedValueOnce({ ...version(activityId), library: wrongLibrary });
    await expect(new Question(question()).validate()).rejects.toThrow('another activity type');
  });
  test.each(['foreign owner', 'another quiz', 'deleted version'])('%s stays404 rather than admitting a ref-only lookalike', async reason => {
    const denied = Object.assign(new Error('Owned activity unavailable.'), { code: 'H5P_MEDIA_NOT_FOUND', status: 404 });
    resolveActivity.mockRejectedValueOnce(denied);
    await expect(validateOwnedMediaQuestionContent(content(activityId), { type, owner, quizId, resolveActivity })).rejects.toBe(denied);
    expect(resolveActivity).toHaveBeenCalledWith(activityId, { owner, quizId }); expect(generate).not.toHaveBeenCalled();
  });
  test.each(containers)('actual Quiz retains a custom-only nullLO and pin in %s across save-shaped hydration', async targetFormat => {
    const model = new Quiz({ _id: quizId, name: 'Teacher image choice', folder: activityId, createdBy: owner,
      settings: { targetFormat, planItems: [plan()], questionTypes: [{ type, count: 1, nativeTemplateVersionId: templateId }] } });
    await model.validate(); const hydrated = Quiz.hydrate(model.toObject()); await hydrated.validate();
    expect(hydrated.toJSON().settings.planItems[0]).toMatchObject(plan());
    expect(hydrated.toJSON().settings.questionTypes[0]).toMatchObject({ type, count: 1, nativeTemplateVersionId: templateId });
    expect(resolveTemplate).toHaveBeenCalledWith(templateId, { owner, quizId });
  });
  test('missing pin and nullLO without custom instructions fail; malformed historic content remains visible for repair', async () => {
    const input = { _id: quizId, name: 'Teacher image choice', folder: activityId, createdBy: owner };
    for (const row of [{ ...plan(), nativeTemplateVersionId: undefined }, { ...plan(), customPrompt: '' }])
      await expect(new Quiz({ ...input, settings: { targetFormat: 'question-set', planItems: [row] } }).validate()).rejects.toThrow();
    const old = Question.hydrate({ ...question(), content: { nativeActivityVersionId: 'broken' }, correctAnswer: 'historic key' });
    expect(old.toJSON()).toMatchObject({ content: { nativeActivityVersionId: 'broken' }, correctAnswer: 'historic key' });
  });
});

describe('Multimedia Choice raw Blueprint authority and prompt defaults', () => {
  test.each(['parameters', 'params', 'files', 'cards', 'cardDescriptions', 'textPatches', 'items', 'slots', 'images', 'media', 'audio', 'video',
    'path', 'paths', 'nativeActivityVersionId', 'nativeParams', 'nativeLibrary', 'question', 'description', 'options', 'option', 'choices',
    'correct', 'correctAnswer', 'poster', 'singlePoint', 'passPercentage', 'overallFeedback', 'feedback', 'behavior', 'behaviour',
    'enableRetry', 'enableSolutionsButton', 'confirmCheckDialog', 'confirmRetryDialog', 'showSolutionsRequiresInput', 'aspectRatio',
    'maxAlternativesPerRow', 'disableImageZooming', 'image', 'file', 'mime', 'width', 'height', 'alt', 'decorative', 'copyright', 'license',
    'licenseVersion', 'authors', 'title', 'l10n', 'localization', 'a11y', 'subContentId', 'metadata', 'content'])
  ('raw Blueprint cannot smuggle native %s beside a valid immutable pin', field => {
    expect(() => normalizeOwnedMediaBinding({ ...plan(), [field]: [] })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
  });
  test('both normal row discriminators and scoped duplicate lookup retain the exact canonical type/pin', async () => {
    expect(normalizeOwnedMediaBinding(plan(type, templateId.toUpperCase()))).toEqual(plan());
    expect(normalizeOwnedMediaBinding({ ...plan(), questionType: type })).toMatchObject(plan());
    expect(await validateOwnedMediaPlanBindings([plan(), plan()], { owner, quizId, container: 'question-set', resolveTemplate })).toEqual([plan(), plan()]);
    expect(resolveTemplate).toHaveBeenCalledTimes(1); expect(resolveTemplate).toHaveBeenCalledWith(templateId, { owner, quizId });
  });
  test.each([undefined, 'H5P.MemoryGame 1.3', 'H5P.Agamotto 1.6', 'H5P.ImageHotspots 1.10', 'H5P.ImageJuxtaposition 1.5', 'H5P.ImagePair 1.4',
    'H5P.ImageHotspotQuestion 1.8', 'H5P.MultiChoice 1.16', 'H5P.MultimediaChoice 0.3', 'H5P.MultiMediaChoice 0.4'])
  ('template library %j refuses before any generation hook is called', async wrongLibrary => {
    resolveTemplate.mockResolvedValueOnce({ ...version(templateId), library: wrongLibrary });
    await expect(validateOwnedMediaPlanBindings([plan()], { owner, quizId, container: 'question-set', resolveTemplate })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(generate).not.toHaveBeenCalled();
  });
  test('the per-type cache cannot borrow another owned activity type with the same reference', async () => {
    resolveTemplate.mockResolvedValue({ id: templateId, library: 'H5P.ImagePair 1.4' });
    await expect(validateOwnedMediaPlanBindings([plan('image-pair'), plan()], { owner, quizId, container: 'mixed-activity', resolveTemplate }))
      .rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 }); expect(resolveTemplate).toHaveBeenCalledTimes(2);
  });
  test('fresh ASSESS defaults mention the required pin, while automatic planning still excludes the type', async () => {
    const count = jest.spyOn(SystemPromptTemplate, 'countDocuments').mockResolvedValue(0);
    const find = jest.spyOn(SystemPromptTemplate, 'find').mockReturnValue({ lean: async () => [] });
    const create = jest.spyOn(SystemPromptTemplate, 'create').mockImplementation(async input => input);
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const { initializePromptTemplates } = await import('../../services/promptTemplateInitializer.js'); await initializePromptTemplates();
      const assess = create.mock.calls.map(([value]) => value).find(value => value.approach === 'assess');
      expect(assess.questionTypeRules.allowedTypes).toContain(type); expect(assess.innerPrompt).toContain('explicitly selected instructor-owned immutable image template');
      expect(blueprintTypeConstraints({ targetFormat: 'question-set', approach: 'assess', allowedTypes: assess.questionTypeRules.allowedTypes }).types).not.toContain(type);
    } finally { count.mockRestore(); find.mockRestore(); create.mockRestore(); log.mockRestore(); }
  });
});
