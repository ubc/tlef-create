import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import { imageHotspotQuestionOwnedFixture } from '../fixtures/imageHotspotQuestionOwnedFixture.js';

process.env.RAG_SKIP_AUTO_INIT = 'true';
const type = 'find-the-hotspot', library = 'H5P.ImageHotspotQuestion 1.8';
const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012';
const activityId = '507f1f77bcf86cd799439013', templateId = '507f1f77bcf86cd799439014';
const fixture = imageHotspotQuestionOwnedFixture();
const version = id => ({ id, library, digest: 'a'.repeat(64), parameters: structuredClone(fixture.source.parameters),
  metadata: structuredClone(fixture.source.metadata) });
const resolveActivity = jest.fn(async id => version(id)), resolveTemplate = jest.fn(async id => version(id));
const generate = jest.fn(async () => ({ questionText: 'Reviewed teacher-target task.', content: { nativeActivityVersionId: activityId }, correctAnswer: null }));
const actualStore = await import('../../services/h5pMediaVersionService.js');
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore,
  resolveMediaActivityVersion: resolveActivity, resolveMediaTemplate: resolveTemplate }));
jest.unstable_mockModule('../../services/memoryGameGenerationService.js', () => ({ generateOwnedMediaQuestion: generate }));
const { default: Question } = await import('../../models/Question.js');
const { default: Quiz } = await import('../../models/Quiz.js');
const { QUESTION_TYPES } = await import('../../config/constants.js');
const { getH5PTypeAdapter, listH5PTypeAdapters, getH5PTypesForContainer, getDirectStandaloneQuestionTypes,
  isH5PTypeAllowedInContainer } = await import('../../config/h5pTypeAdapterRegistry.js');
const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
const { formatContentForDatabase } = await import('../../services/questionContentService.js');
const { getQuestionTypeAvailability } = await import('../../utils/questionTypeAvailability.js');
const { getStudioCatalog } = await import('../../services/h5pStudioCatalog.js');
const { authoringActivityCapabilities } = await import('../../services/authoring/authoringActivityCapabilities.js');
const { blueprintTypeConstraints } = await import('../../services/blueprintTypeConstraints.js');
const { ImageHotspotQuestionOwnedTemplatePolicy } = await import('../../services/ownedMediaPolicies/imageHotspotQuestionOwnedTemplatePolicy.js');
const { OWNED_MEDIA_ACTIVITY_TYPES, isOwnedMediaActivityType, getOwnedMediaActivityDefinition, isUngradedOwnedMediaActivityType,
  normalizeOwnedMediaActivityContent, normalizeOwnedMediaActivityTask, normalizeOwnedMediaActivityExplanation,
  normalizeOwnedMediaActivityVersionId, deriveOwnedMediaActivityAnswer } = await import('../../services/ownedMediaActivityContracts.js');
const { normalizeMemoryGameBinding, normalizeOwnedMediaBinding, validateOwnedMediaPlanBindings,
  validateOwnedMediaQuestionContent, assertMemoryGameContainer, assertOwnedMediaContainer } = await import('../../services/memoryGameGuards.js');

const content = id => ({ nativeActivityVersionId: id });
const plan = (questionType = type, id = templateId) => ({ type: questionType, nativeTemplateVersionId: id,
  learningObjective: null, customPrompt: 'Retain the teacher target and use the selected source wording.',
  useCustomPromptOnly: true, selectionMode: 'single', count: 1 });
const question = () => ({ quiz: quizId, createdBy: owner, type, difficulty: 'easy',
  questionText: ' Retain the supplied teacher-defined visual target. ', explanation: ' Course wording supports the same teacher task. ',
  content: content(activityId), correctAnswer: ['client-invented region'] });
beforeEach(() => {
  jest.clearAllMocks();
  resolveActivity.mockImplementation(async id => version(id)); resolveTemplate.mockImplementation(async id => version(id));
});

describe('Find the Hotspot canonical owned-template boundaries', () => {
  test('registers exact1.8.22, runtime grading and direct Standalone alongside all current canonical types', () => {
    expect(QUESTION_TYPES.FIND_THE_HOTSPOT).toBe(type);
    expect(listH5PTypeAdapters({ aiEnabled: true })).toHaveLength(52);
    expect(getH5PTypeAdapter(type)).toMatchObject({ mainLibrary: library, purpose: 'gamify', graded: true, aiEnabled: true,
      requiresNativeTemplate: true, convertible: true, directStandaloneExport: true,
      dependencies: ['H5P.ImageHotspotQuestion', 'H5P.Question'], containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'] });
    expect(getDirectStandaloneQuestionTypes()).toContain(type);
    expect(getQuestionTypeAvailability(type)).toEqual({ available: true });
    expect(getStudioCatalog().libraries.get(library).descriptor.patchVersion).toBe(22);
    for (const previous of ['memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'arithmetic-quiz', 'course-presentation'])
      expect(getH5PTypeAdapter(previous).aiEnabled).toBe(true);
  });
  test.each(['column', 'interactive-book', 'standalone', 'mixed-activity'])('%s exposes an owned-template-required activity', container => {
    expect(isH5PTypeAllowedInContainer(type, container)).toBe(true); expect(getH5PTypesForContainer(container)).toContain(type);
    expect(authoringActivityCapabilities.resolve({ questionType: type, container })).toMatchObject({ available: true, needsTemplate: true, mode: 'template' });
    expect(() => assertOwnedMediaContainer(type, container)).not.toThrow();
  });
  test('Question Set rejects before resolving any owned template', async () => {
    expect(isH5PTypeAllowedInContainer(type, 'question-set')).toBe(false);
    expect(getH5PTypesForContainer('question-set')).not.toContain(type);
    expect(authoringActivityCapabilities.resolve({ questionType: type, container: 'question-set' }).available).toBe(false);
    await expect(validateOwnedMediaPlanBindings([plan()], { owner, quizId, container: 'question-set', resolveTemplate })).rejects.toThrow('delivery format');
    expect(resolveTemplate).not.toHaveBeenCalled();
  });
  test('automatic Blueprint cannot allocate a hotspot activity without an authorized teacher template', () => {
    for (const targetFormat of ['column', 'interactive-book', 'standalone', 'mixed-activity']) {
      expect(blueprintTypeConstraints({ targetFormat, approach: 'gamify', allowedTypes: [type] }).types).not.toContain(type);
      expect(() => blueprintTypeConstraints({ targetFormat, approach: 'gamify', allowedTypes: [type], customRules: true })).toThrow('no compatible activity');
    }
  });
  test('registered strategy uses the exact teacher-description slot and delegates the same generation context', async () => {
    const slots = ImageHotspotQuestionOwnedTemplatePolicy.extractSlots(fixture.source.parameters, { idFactory: () => 'opaque-hotspot-task' });
    const strategy = questionAuthoringStrategies.resolve(type);
    expect(strategy.id).toBe('find-the-hotspot-owned-task-template-v2'); expect(strategy.prompt({ slots })).toContain(slots[0].id);
    const draft = { questionText: 'Use the existing teacher target.', explanation: 'The selected source supplies this wording.',
      content: { textPatches: [{ slotId: slots[0].id, text: 'Use the same teacher-selected target and the course guidance.' }] } };
    expect(strategy.validateNormalize({ responseContent: JSON.stringify(draft), slots })).toEqual({ ...draft, correctAnswer: null });
    for (const value of [{ ...draft, correctAnswer: ['region0'] }, { ...draft, content: { ...draft.content, hotspots: [] } },
      { ...draft, content: { textPatches: [{ slotId: 'foreign', text: 'Another target' }] } },
      { ...draft, content: { textPatches: [{ slotId: slots[0].id, text: '' }] } }])
      expect(() => strategy.validateNormalize({ responseContent: JSON.stringify(value), slots })).toThrow(expect.objectContaining({ code: 'QUESTION_INVALID_RESPONSE' }));
    const context = { questionConfig: { questionType: type, nativeTemplateVersionId: templateId }, owner, quizId };
    await expect(strategy.generate(context)).resolves.toMatchObject({ content: content(activityId), correctAnswer: null });
    expect(generate).toHaveBeenCalledTimes(1); expect(generate).toHaveBeenCalledWith(context);
    await expect(strategy.generate({ questionConfig: { questionType: 'image-hotspots' } })).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    expect(generate).toHaveBeenCalledTimes(1);
  });
  test('generic owned-media normalization keeps the stored representation ref-only and graded despite a null authored key', () => {
    expect(OWNED_MEDIA_ACTIVITY_TYPES).toEqual(['collage', 'image-slider', 'interactive-video', 'memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', type, 'multimedia-choice', 'audio-dictation', 'image-sequencing', 'find-multiple-hotspots', 'virtual-tour']);
    expect(isOwnedMediaActivityType(type)).toBe(true); expect(isUngradedOwnedMediaActivityType(type)).toBe(false);
    expect(deriveOwnedMediaActivityAnswer(type)).toBeNull();
    expect(normalizeOwnedMediaActivityContent(type, content(activityId))).toEqual(content(activityId));
    expect(normalizeOwnedMediaActivityVersionId(type, activityId.toUpperCase())).toBe(activityId);
    expect(normalizeOwnedMediaActivityTask(type, ' Cafe\u0301\nTeacher task ')).toBe('Café\nTeacher task');
    expect(normalizeOwnedMediaActivityExplanation(type, undefined)).toBeUndefined();
    expect(normalizeOwnedMediaActivityExplanation(type, ' ')).toBe('');
    expect(formatContentForDatabase({ content: { ...content(activityId), cards: [], selectionMode: 'single' } }, type)).toEqual(content(activityId));
    expect(() => normalizeOwnedMediaActivityContent(type, { ...content(activityId), cards: [] })).toThrow();
    expect(getOwnedMediaActivityDefinition().library).toBe('H5P.MemoryGame 1.3'); expect(deriveOwnedMediaActivityAnswer()).toBeNull();
    expect(() => normalizeOwnedMediaActivityContent('memory-game', {})).toThrow(expect.objectContaining({ code: 'INVALID_MEMORY_GAME_CONTENT' }));
  });
  test.each([null, true, 1, [], [type], new String(type), {}, '__proto__', 'constructor'])('type boundaries reject coercible or unsupported keys %#', value => {
    expect(isOwnedMediaActivityType(value)).toBe(false); expect(getOwnedMediaActivityDefinition(value)).toBeNull(); expect(getH5PTypeAdapter(value)).toBeNull();
    expect(() => normalizeOwnedMediaActivityContent(value, content(activityId))).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
  });
  test('untrusted type coercion is never invoked', () => {
    const convert = jest.fn(() => { throw new Error('Unexpected coercion'); }), value = { [Symbol.toPrimitive]: convert, toString: convert };
    expect(isOwnedMediaActivityType(value)).toBe(false); expect(getH5PTypeAdapter(value)).toBeNull();
    expect(() => normalizeOwnedMediaActivityTask(value, 'Teacher task')).toThrow(); expect(convert).not.toHaveBeenCalled();
  });
});

describe('Find the Hotspot Question and saved Blueprint casting', () => {
  test('actual new/hydrated Question preserves evidence and template metadata, validates owned scope and removes a fabricated key', async () => {
    const source = { materialId: templateId, materialName: 'Teacher task.pdf', sourceFile: 'Teacher task.pdf', chunkIndex: 1,
      pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'Original teacher target wording.', relevanceScore: 0.91, section: 'Task', sectionId: 'teacher-task' };
    const model = new Question({ ...question(), generationMetadata: { nativeTemplateVersionId: templateId, sourceReferences: [source],
      generatedFrom: [templateId], usage: { promptTokens: 120, completionTokens: 30, totalTokens: 150 } } });
    await model.validate(); const hydrated = Question.hydrate(model.toObject()); await hydrated.validate(); const actual = hydrated.toJSON();
    expect(actual.type).toBe(type); expect(actual.content).toEqual(content(activityId)); expect(actual.correctAnswer).toBeNull();
    expect(actual.questionText).toBe('Retain the supplied teacher-defined visual target.');
    expect(actual.explanation).toBe('Course wording supports the same teacher task.');
    expect(actual.generationMetadata).toMatchObject({ nativeTemplateVersionId: templateId,
      sourceReferences: [{ ...source, materialId: expect.any(mongoose.Types.ObjectId) }], usage: { promptTokens: 120, completionTokens: 30, totalTokens: 150 } });
    expect(resolveActivity).toHaveBeenCalledWith(activityId, { owner, quizId });
  });
  test.each([{ questionText: '' }, { questionText: '<img src=x>' }, { questionText: 'Read https://example.invalid' }, { questionText: '\uD800' },
    { questionText: 'x'.repeat(2001) }, { explanation: '<video src=x>' }, { explanation: 'x'.repeat(5001) },
    { content: { nativeActivityVersionId: 'invalid' } }, { content: { ...content(activityId), cards: [{ front: 'Native injection' }] } }])
  ('unsafe model authoring fields fail before owned resolution %#', async change => {
    await expect(new Question({ ...question(), ...change }).validate()).rejects.toThrow(); expect(resolveActivity).not.toHaveBeenCalled();
  });
  test.each([undefined, 'H5P.MemoryGame 1.3', 'H5P.Agamotto 1.6', 'H5P.ImageHotspots 1.10', 'H5P.ImageJuxtaposition 1.5', 'H5P.ImagePair 1.4',
    'H5P.ImageHotspotQuestion 1.7', 'H5P.ImageHotspotQuestion 1.8.22'])('same-shaped reference with native library %j is refused', async otherLibrary => {
    resolveActivity.mockResolvedValueOnce({ ...version(activityId), library: otherLibrary });
    await expect(new Question(question()).validate()).rejects.toThrow('another activity type');
  });
  test('unavailable/foreign owned version stays unavailable; malformed historical content remains visible for repair', async () => {
    resolveActivity.mockRejectedValueOnce(Object.assign(new Error('Owned version unavailable.'), { code: 'H5P_MEDIA_NOT_FOUND', status: 404 }));
    await expect(new Question(question()).validate()).rejects.toThrow('unavailable');
    const historical = Question.hydrate({ ...question(), content: { nativeActivityVersionId: 'broken' }, correctAnswer: 'historic key' });
    expect(historical.toJSON()).toMatchObject({ content: { nativeActivityVersionId: 'broken' }, correctAnswer: 'historic key' });
  });
  test.each(['column', 'interactive-book', 'standalone', 'mixed-activity'])('actual Quiz hydrate keeps custom-only nullLO and pinned references for %s', async targetFormat => {
    const input = { _id: quizId, name: 'Owned teacher hotspot', folder: activityId, createdBy: owner,
      settings: { targetFormat, planItems: [plan()], questionTypes: [{ type, count: 1, nativeTemplateVersionId: templateId }] } };
    const model = new Quiz(input); await model.validate(); const hydrated = Quiz.hydrate(model.toObject()); await hydrated.validate();
    expect(hydrated.toJSON().settings.planItems[0]).toMatchObject(plan());
    expect(hydrated.toJSON().settings.questionTypes[0]).toMatchObject({ type, count: 1, nativeTemplateVersionId: templateId });
    expect(resolveTemplate).toHaveBeenCalledWith(templateId, { owner, quizId });
  });
  test('Quiz validation refuses missing pin, nullLO without custom text and Question Set without mutating an existing plan', async () => {
    const input = { _id: quizId, name: 'Owned teacher hotspot', folder: activityId, createdBy: owner };
    for (const row of [{ ...plan(), nativeTemplateVersionId: undefined }, { ...plan(), customPrompt: '' }])
      await expect(new Quiz({ ...input, settings: { targetFormat: 'standalone', planItems: [row] } }).validate()).rejects.toThrow();
    const model = new Quiz({ ...input, settings: { targetFormat: 'question-set', planItems: [plan()] } });
    await expect(model.validate()).rejects.toThrow('delivery format'); expect(model.toJSON().settings.planItems[0]).toMatchObject(plan());
  });
});

describe('Find the Hotspot Blueprint native authority cannot come from request JSON', () => {
  test.each(['parameters', 'params', 'files', 'cards', 'cardDescriptions', 'textPatches', 'items', 'slots', 'images', 'media', 'audio', 'video',
    'path', 'paths', 'nativeActivityVersionId', 'nativeParams', 'nativeLibrary', 'imageHotspotQuestion', 'backgroundImageSettings', 'backgroundImage',
    'hotspotSettings', 'taskDescription', 'description', 'hotspot', 'hotspots', 'userSettings', 'computedSettings', 'figure', 'shape', 'geometry',
    'x', 'y', 'width', 'height', 'position', 'positions', 'coordinates', 'correct', 'correctAnswer', 'feedback', 'feedbackText', 'noneSelectedFeedback',
    'showFeedbackAsPopup', 'behavior', 'behaviour', 'enableRetry', 'image', 'mime', 'copyright', 'license', 'licenseVersion', 'authors',
    'title', 'a11y', 'a11yRetry', 'scoreBarLabel', 'l10n', 'localization', 'retryText', 'closeText',
    'subContentId', 'metadata', 'content'])('Blueprint cannot supply native %s even beside a valid immutable pin', field => {
    expect(() => normalizeOwnedMediaBinding({ ...plan(), [field]: [] })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
  });
  test('binding and repeated-row lookup preserve exact type+version cache and authenticated scope', async () => {
    expect(normalizeOwnedMediaBinding).toBe(normalizeMemoryGameBinding);
    expect(normalizeOwnedMediaBinding(plan(type, templateId.toUpperCase()))).toEqual(plan());
    expect(await validateOwnedMediaPlanBindings([plan(), plan()], { owner, quizId, container: 'column', resolveTemplate })).toEqual([plan(), plan()]);
    expect(resolveTemplate).toHaveBeenCalledTimes(1); expect(resolveTemplate).toHaveBeenCalledWith(templateId, { owner, quizId });
    expect(await validateOwnedMediaQuestionContent(content(activityId), { type, owner, quizId, resolveActivity })).toEqual(content(activityId));
  });
  test.each(['H5P.MemoryGame 1.3', 'H5P.Agamotto 1.6', 'H5P.ImageHotspots 1.10', 'H5P.ImageJuxtaposition 1.5', 'H5P.ImagePair 1.4', undefined])
  ('wrong template library %j fails before any generation is delegated', async wrongLibrary => {
    resolveTemplate.mockResolvedValueOnce({ ...version(templateId), library: wrongLibrary });
    await expect(validateOwnedMediaPlanBindings([plan()], { owner, quizId, container: 'column', resolveTemplate })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(generate).not.toHaveBeenCalled();
  });
  test('lookup cache cannot reuse a foreign activity type with the same pinned ID', async () => {
    resolveTemplate.mockResolvedValue({ id: templateId, library: 'H5P.ImagePair 1.4' });
    await expect(validateOwnedMediaPlanBindings([plan('image-pair'), plan()], { owner, quizId, container: 'mixed-activity', resolveTemplate }))
      .rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 }); expect(resolveTemplate).toHaveBeenCalledTimes(2);
  });
  test('missing pin fails before lookup and legacy Memory/default and ordinary activity rows remain unchanged', async () => {
    await expect(validateOwnedMediaPlanBindings([{ ...plan(), nativeTemplateVersionId: undefined }], { owner, quizId, resolveTemplate })).rejects.toThrow('template');
    expect(resolveTemplate).not.toHaveBeenCalled();
    expect(() => assertMemoryGameContainer('question-set')).toThrow(expect.objectContaining({ code: 'INVALID_MEMORY_GAME_CONTENT', status: 400 }));
    const plain = { type: 'discussion', customPrompt: 'Course text' }; expect(normalizeOwnedMediaBinding(plain)).toBe(plain);
    expect(() => normalizeOwnedMediaBinding({ ...plain, nativeTemplateVersionId: templateId })).toThrow();
    for (const previous of ['memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair'])
      expect(normalizeOwnedMediaBinding(plan(previous)).nativeTemplateVersionId).toBe(templateId);
  });
});
