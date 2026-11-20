import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import { memoryGameOwnedFixture } from '../../../../e2e/support/memoryGameFixtures.mjs';

process.env.RAG_SKIP_AUTO_INIT = 'true';
const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012';
const memoryId = '507f1f77bcf86cd799439014', agamottoId = '507f1f77bcf86cd799439015';
const actualStore = await import('../../services/h5pMediaVersionService.js');
const imageFixture = memoryGameOwnedFixture();
const version = id => ({ id, library: id === memoryId ? 'H5P.MemoryGame 1.3' : 'H5P.Agamotto 1.6',
  digest: 'a'.repeat(64), parameters: id === memoryId ? imageFixture.params : { title: 'Teacher heading', items: [
    { image: { library: 'H5P.Image 1.1', params: { file: { path: 'images/source.png', mime: 'image/png', width: 128, height: 128 }, alt: 'Teacher geometric image A' } },
      labelText: 'A', description: '<p>Teacher reading A.</p>' },
    { image: { library: 'H5P.Image 1.1', params: { file: { path: 'images/source-two.png', mime: 'image/png', width: 128, height: 128 }, alt: 'Teacher geometric image B' } },
      labelText: 'B', description: '<p>Teacher reading B.</p>' }
  ], behaviour: { startImage: 1, snap: true, labels: true, ticks: true } },
  metadata: { title: 'Owned native reading', license: 'CC BY', licenseVersion: '4.0' },
  assets: [{ path: 'images/source.png', mime: 'image/png', sha256: 'b'.repeat(64) }, { path: 'images/source-two.png', mime: 'image/png', sha256: 'c'.repeat(64) }],
  files: new Map([['images/source.png', imageFixture.images.get('images/card.png')], ['images/source-two.png', imageFixture.images.get('images/card-two.png')]]) });
const resolveActivity = jest.fn(async id => version(id)), resolveTemplate = jest.fn(async id => version(id));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore,
  resolveMediaActivityVersion: resolveActivity, resolveMediaTemplate: resolveTemplate }));
const { default: Question } = await import('../../models/Question.js');
const { default: Quiz } = await import('../../models/Quiz.js');
const { QUESTION_TYPES } = await import('../../config/constants.js');
const { default: LIBRARY_REGISTRY, getNeededLibraries } = await import('../../config/h5pLibraryRegistry.js');
const { getH5PTypeAdapter, getH5PTypesForContainer, isH5PTypeAllowedInContainer } = await import('../../config/h5pTypeAdapterRegistry.js');
const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
const { formatContentForDatabase } = await import('../../services/questionContentService.js');
const { getQuestionTypeAvailability } = await import('../../utils/questionTypeAvailability.js');
const { authoringActivityCapabilities } = await import('../../services/authoring/authoringActivityCapabilities.js');
const { blueprintTypeConstraints } = await import('../../services/blueprintTypeConstraints.js');
const { OWNED_MEDIA_ACTIVITY_TYPES, isOwnedMediaActivityType, getOwnedMediaActivityDefinition,
  isUngradedOwnedMediaActivityType, normalizeOwnedMediaActivityContent, normalizeOwnedMediaActivityTask,
  normalizeOwnedMediaActivityExplanation, normalizeOwnedMediaActivityVersionId, deriveOwnedMediaActivityAnswer }
  = await import('../../services/ownedMediaActivityContracts.js');
const { normalizeMemoryGameBinding, normalizeOwnedMediaBinding, validateMemoryGamePlanBindings, validateOwnedMediaPlanBindings,
  validateMemoryGameQuestionContent, validateOwnedMediaQuestionContent, assertMemoryGameContainer, assertOwnedMediaContainer }
  = await import('../../services/memoryGameGuards.js');
const { convertAgamottoToH5P } = await import('../../services/h5pTypeAdapters/agamottoAdapter.js');
const { materializeMediaQuestions } = await import('../../services/h5pMediaMaterialization.js');

const content = id => ({ nativeActivityVersionId: id });
const question = (type = 'agamotto', id = agamottoId) => ({ quiz: quizId, createdBy: owner, type, difficulty: 'easy',
  questionText: ' Read the source notes. ', explanation: ' Reflect on the source relationships. ', content: content(id), correctAnswer: ['stale'] });
const plan = (type, id) => ({ type, nativeTemplateVersionId: id, learningObjective: null, customPrompt: 'Use selected evidence.',
  useCustomPromptOnly: true, selectionMode: 'single', count: 1 });
beforeEach(() => { jest.clearAllMocks(); resolveActivity.mockImplementation(async id => version(id)); resolveTemplate.mockImplementation(async id => version(id)); });

describe('canonical Agamotto backend integration', () => {
  test('registers support/ungraded/template-only discovery with exact native library and container restrictions', () => {
    expect(QUESTION_TYPES.AGAMOTTO).toBe('agamotto');
    expect(getH5PTypeAdapter('agamotto')).toMatchObject({ mainLibrary: 'H5P.Agamotto 1.6', purpose: 'support', graded: false,
      aiEnabled: true, requiresNativeTemplate: true, directStandaloneExport: true, convertible: true,
      containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'] });
    expect(LIBRARY_REGISTRY['H5P.Agamotto']).toEqual({ majorVersion: 1, minorVersion: 6, dirName: 'H5P.Agamotto-1.6' });
    expect([...getNeededLibraries(new Set(['agamotto']))]).toContain('H5P.Agamotto');
    for (const container of ['column', 'interactive-book', 'standalone', 'mixed-activity']) {
      expect(isH5PTypeAllowedInContainer('agamotto', container)).toBe(true);
      expect(getH5PTypesForContainer(container)).toContain('agamotto');
      expect(authoringActivityCapabilities.resolve({ questionType: 'agamotto', container })).toMatchObject({ available: true, needsTemplate: true, mode: 'template' });
    }
    expect(authoringActivityCapabilities.resolve({ questionType: 'agamotto', container: 'question-set' }).available).toBe(false);
    expect(getQuestionTypeAvailability('agamotto')).toEqual({ available: true });
  });
  test('automatic blueprints cannot invent owned templates even when a teaching-purpose rule names Agamotto', () => {
    const result = blueprintTypeConstraints({ targetFormat: 'column', approach: 'support', allowedTypes: ['agamotto', 'discussion'] });
    expect(result.types).toContain('discussion'); expect(result.types).not.toContain('agamotto'); expect(result.types).not.toContain('memory-game');
    expect(blueprintTypeConstraints({ targetFormat: 'column', approach: 'support', allowedTypes: ['agamotto', 'discussion'], customRules: true }).types)
      .toEqual(['discussion']);
    expect(() => blueprintTypeConstraints({ targetFormat: 'column', approach: 'support', allowedTypes: ['agamotto'], customRules: true })).toThrow('no compatible activity');
    expect(questionAuthoringStrategies.resolve('agamotto')).toMatchObject({ id: 'agamotto-owned-reading-template-v2', generate: expect.any(Function) });
  });
  test('pure typed helpers preserve the old Memory defaults/errors and distinguish ungraded reading', () => {
    expect(OWNED_MEDIA_ACTIVITY_TYPES).toEqual(['collage', 'image-slider', 'interactive-video', 'memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation', 'image-sequencing', 'find-multiple-hotspots', 'virtual-tour']);
    expect(isOwnedMediaActivityType('agamotto')).toBe(true); expect(isOwnedMediaActivityType('discussion')).toBe(false);
    expect(getOwnedMediaActivityDefinition().library).toBe('H5P.MemoryGame 1.3'); expect(getOwnedMediaActivityDefinition('unknown')).toBeNull();
    expect(isUngradedOwnedMediaActivityType('memory-game')).toBe(false); expect(isUngradedOwnedMediaActivityType('agamotto')).toBe(true);
    expect(deriveOwnedMediaActivityAnswer()).toBeNull(); expect(deriveOwnedMediaActivityAnswer('agamotto')).toBeNull();
    expect(normalizeOwnedMediaActivityVersionId('agamotto', agamottoId.toUpperCase())).toBe(agamottoId);
    expect(normalizeOwnedMediaActivityTask('agamotto', ' Cafe\u0301 ')).toBe('Café');
    expect(normalizeOwnedMediaActivityExplanation('agamotto', undefined)).toBeUndefined(); expect(normalizeOwnedMediaActivityExplanation('agamotto', ' ')).toBe('');
    expect(normalizeOwnedMediaActivityContent('memory-game', content(memoryId))).toEqual(content(memoryId));
    expect(() => normalizeOwnedMediaActivityContent('memory-game', {})).toThrow(expect.objectContaining({ code: 'INVALID_MEMORY_GAME_CONTENT', status: 400 }));
    expect(() => normalizeOwnedMediaActivityContent('agamotto', {})).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
    expect(() => normalizeOwnedMediaActivityTask('unknown', 'Text')).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
  });
  test('database formatting reduces owned readings to the immutable ref while preserving existing ordinary type formatting', () => {
    expect(formatContentForDatabase({ content: { ...content(agamottoId), cards: [], selectionMode: 'single' } }, 'agamotto')).toEqual(content(agamottoId));
    expect(formatContentForDatabase({ content: content(memoryId) }, 'memory-game')).toEqual(content(memoryId));
    expect(() => formatContentForDatabase({ content: { ...content(agamottoId), items: ['invented'] } }, 'agamotto')).toThrow();
    expect(formatContentForDatabase({ content: { front: 'Question', back: 'Answer' } }, 'flashcard')).toMatchObject({ front: 'Question', back: 'Answer' });
  });
  test('new/hydrated Mongoose Questions retain ref-only content, null key, template lineage and complete PDF evidence', async () => {
    const reference = { materialId: memoryId, materialName: 'Reading.pdf', sourceFile: 'Reading.pdf', chunkIndex: 2, pageNumber: 3,
      pageStart: 3, pageEnd: 3, excerpt: 'The source states that energy drives motion.', relevanceScore: 0.92, section: 'Energy', sectionId: 'energy-section' };
    const model = new Question({ ...question(), generationMetadata: { nativeTemplateVersionId: agamottoId, sourceReferences: [reference] } });
    await model.validate(); const restored = Question.hydrate(model.toObject()); await restored.validate();
    const value = restored.toJSON();
    expect(value.content).toEqual(content(agamottoId)); expect(value.correctAnswer).toBeNull(); expect(value.questionText).toBe('Read the source notes.');
    expect(value.explanation).toBe('Reflect on the source relationships.');
    expect(value.generationMetadata).toMatchObject({ nativeTemplateVersionId: agamottoId,
      sourceReferences: [{ ...reference, materialId: expect.any(mongoose.Types.ObjectId) }] });
    expect(resolveActivity).toHaveBeenCalledWith(agamottoId, { owner, quizId });
    const memory = new Question(question('memory-game', memoryId)); await memory.validate();
    expect(memory.toJSON().correctAnswer).toBeNull(); expect(memory.toJSON().content).toEqual(content(memoryId));
    const ordinary = new Question({ ...question('flashcard'), content: { front: 'Front', back: 'Back' } }); await ordinary.validate();
    expect(ordinary.toObject().content).not.toHaveProperty('nativeActivityVersionId');
  });
  test.each([{ questionText: '<img src=x>' }, { questionText: 'Read https://example.test' }, { questionText: '\uD800' },
    { explanation: '<audio src=x>' }, { explanation: 'x'.repeat(5001) }, { content: { nativeActivityVersionId: 'invalid' } },
    { content: { nativeActivityVersionId: agamottoId, items: ['invented'] } }])('Mongoose independently rejects unsafe known authoring fields %#', async change => {
    await expect(new Question({ ...question(), ...change }).validate()).rejects.toThrow('content');
  });
  test('model ownership lookup refuses cross-library, missing-library and unresolved versions', async () => {
    await expect(new Question(question('agamotto', memoryId)).validate()).rejects.toThrow('another activity type');
    resolveActivity.mockResolvedValueOnce({ id: agamottoId });
    await expect(new Question(question()).validate()).rejects.toThrow('another activity type');
    resolveActivity.mockRejectedValueOnce(Object.assign(new Error('Owned version unavailable.'), { status: 404, code: 'H5P_MEDIA_NOT_FOUND' }));
    await expect(new Question(question()).validate()).rejects.toThrow('unavailable');
  });
  test('Quiz model independently requires an Agamotto pin and persists/restores the exact custom-only template row', async () => {
    const input = { _id: quizId, name: 'Owned reading object', folder: memoryId, createdBy: owner,
      settings: { targetFormat: 'column', planItems: [plan('agamotto', agamottoId)] } };
    const model = new Quiz(input); await model.validate(); const restored = Quiz.hydrate(model.toObject()); await restored.validate();
    expect(restored.toJSON().settings.planItems[0]).toMatchObject(plan('agamotto', agamottoId));
    expect(resolveTemplate).toHaveBeenCalledWith(agamottoId, { owner, quizId });
    const missing = new Quiz({ ...input, settings: { ...input.settings, planItems: [plan('agamotto', undefined)] } });
    await expect(missing.validate()).rejects.toThrow('template');
    model.settings.targetFormat = 'question-set'; await expect(model.validate()).rejects.toThrow('delivery format');
  });
  test('invalid historical content remains visible for repair rather than fabricating a runnable snapshot', () => {
    const historical = Question.hydrate({ ...question(), content: { nativeActivityVersionId: 'invalid' }, correctAnswer: 'historic' });
    expect(historical.toJSON().content.nativeActivityVersionId).toBe('invalid'); expect(historical.toJSON().correctAnswer).toBe('historic');
  });
  test('adapter cannot trust ref-shaped JSON, client native params or a clone of a materialized object', async () => {
    const raw = { ...question(), nativeParams: version(agamottoId).parameters, materialized: { library: 'H5P.Agamotto 1.6', params: {} } };
    expect(() => convertAgamottoToH5P(raw)).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED', status: 422 }));
    const result = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [{ ...question(), _id: memoryId }] });
    const materialized = result.quiz.questions[0], runnable = convertAgamottoToH5P(materialized);
    expect(runnable.library).toBe('H5P.Agamotto 1.6'); expect(runnable.metadata).toMatchObject({ license: 'CC BY', licenseVersion: '4.0' });
    const expected = structuredClone(version(agamottoId).parameters);
    for (const item of expected.items) item.image.params.file.path = `media/${agamottoId}/${item.image.params.file.path}`;
    expect(runnable.params).toEqual(expected);
    expect(result.assets[0]).toMatchObject({ path: `media/${agamottoId}/images/source.png`, versionId: agamottoId, questionId: memoryId });
    expect(result.assets[0].bytes).toEqual(version(agamottoId).files.get('images/source.png'));
    runnable.params.title = 'Changed returned clone'; expect(convertAgamottoToH5P(materialized).params.title).toBe('Teacher heading');
    expect(() => convertAgamottoToH5P({ ...materialized })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
  });
});

describe('typed owned-media binding guards with legacy Memory API compatibility', () => {
  test('legacy function names and explicit aliases normalize owned rows without dropping custom-only settings', async () => {
    expect(normalizeOwnedMediaBinding).toBe(normalizeMemoryGameBinding); expect(validateOwnedMediaPlanBindings).toBe(validateMemoryGamePlanBindings);
    expect(validateOwnedMediaQuestionContent).toBe(validateMemoryGameQuestionContent);
    const row = plan('agamotto', agamottoId.toUpperCase());
    expect(normalizeMemoryGameBinding(row)).toEqual({ ...row, nativeTemplateVersionId: agamottoId });
    expect(await validateOwnedMediaPlanBindings([row, row], { owner, quizId, container: 'column', resolveTemplate }))
      .toEqual([{ ...row, nativeTemplateVersionId: agamottoId }, { ...row, nativeTemplateVersionId: agamottoId }]);
    expect(resolveTemplate).toHaveBeenCalledTimes(1); expect(resolveTemplate).toHaveBeenCalledWith(agamottoId, { owner, quizId });
    expect(await validateMemoryGameQuestionContent(content(memoryId), { owner, quizId, resolveActivity })).toEqual(content(memoryId));
    expect(await validateOwnedMediaQuestionContent(content(agamottoId), { type: 'agamotto', owner, quizId, resolveActivity })).toEqual(content(agamottoId));
  });
  test.each(['memory-game', 'agamotto'])('%s requires a valid explicit pin and respects the exact format restrictions', type => {
    const id = type === 'agamotto' ? agamottoId : memoryId;
    expect(() => normalizeMemoryGameBinding({ ...plan(type, id), nativeTemplateVersionId: undefined })).toThrow();
    expect(() => assertMemoryGameContainer('question-set', type)).toThrow('delivery format');
    expect(() => assertOwnedMediaContainer(type, 'column')).not.toThrow();
    expect(() => assertMemoryGameContainer('question-set')).toThrow(expect.objectContaining({ code: 'INVALID_MEMORY_GAME_CONTENT', status: 400 }));
  });
  test.each(['params', 'parameters', 'files', 'cards', 'cardDescriptions', 'textPatches', 'items', 'slots', 'images', 'audio', 'media', 'path', 'nativeLibrary', 'nativeActivityVersionId'])
  ('Agamotto Blueprint cannot smuggle native field %s beside a valid pin', key => {
    expect(() => normalizeMemoryGameBinding({ ...plan('agamotto', agamottoId), [key]: [] })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
  });
  test('unrelated rows remain unchanged and cannot appropriate an owned-template binding', () => {
    const row = { type: 'discussion', customPrompt: 'Evidence' }; expect(normalizeMemoryGameBinding(row)).toBe(row);
    expect(() => normalizeMemoryGameBinding({ ...row, nativeTemplateVersionId: agamottoId })).toThrow();
  });
  test('typed lookup cache cannot reuse one successful pin for a different activity type', async () => {
    resolveTemplate.mockResolvedValue({ id: memoryId, library: 'H5P.MemoryGame 1.3' });
    await expect(validateOwnedMediaPlanBindings([plan('memory-game', memoryId), plan('agamotto', memoryId)], {
      owner, quizId, container: 'column', resolveTemplate
    })).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(resolveTemplate).toHaveBeenCalledTimes(2);
  });
  test.each([undefined, 'H5P.MemoryGame 1.3', 'H5P.Agamotto 1.5', 'H5P.Agamotto 1.6.8'])('Agamotto requires the actual exact minor, refusing %j', library => {
    resolveTemplate.mockResolvedValue({ id: agamottoId, library });
    return expect(validateOwnedMediaPlanBindings([plan('agamotto', agamottoId)], { owner, quizId, resolveTemplate }))
      .rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
  });
  test('bad format or missing pin stops before ownership resolution; unavailable owned ref keeps safe 404', async () => {
    await expect(validateOwnedMediaPlanBindings([plan('agamotto', agamottoId)], { owner, quizId, container: 'question-set', resolveTemplate })).rejects.toThrow('delivery format');
    await expect(validateOwnedMediaPlanBindings([plan('agamotto', undefined)], { owner, quizId, resolveTemplate })).rejects.toThrow();
    expect(resolveTemplate).not.toHaveBeenCalled();
    resolveTemplate.mockRejectedValueOnce(Object.assign(new Error('Owned version unavailable.'), { code: 'H5P_MEDIA_NOT_FOUND', status: 404 }));
    await expect(validateOwnedMediaPlanBindings([plan('agamotto', agamottoId)], { owner, quizId, resolveTemplate })).rejects.toMatchObject({ status: 404 });
  });
});
