import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { imagePairOwnedFixture } from '../fixtures/imagePairOwnedFixture.js';

process.env.RAG_SKIP_AUTO_INIT = 'true';
const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012';
const activityId = '507f1f77bcf86cd799439013', templateId = '507f1f77bcf86cd799439014', questionId = '507f1f77bcf86cd799439015';
const actualStore = await import('../../services/h5pMediaVersionService.js');
const fixture = imagePairOwnedFixture(), library = fixture.source.library;
const version = (id, sourceFixture = fixture) => ({ id, library, digest: 'a'.repeat(64), parameters: structuredClone(sourceFixture.source.parameters),
  metadata: structuredClone(sourceFixture.source.metadata), files: new Map([...sourceFixture.files].map(([filename, bytes]) => [filename, Buffer.from(bytes)])),
  assets: [...sourceFixture.files].map(([filename, bytes]) => ({ path: filename, mime: 'image/png', bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex') })) });
const resolveActivity = jest.fn(async id => version(id)), resolveTemplate = jest.fn(async id => version(id));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore,
  resolveMediaActivityVersion: resolveActivity, resolveMediaTemplate: resolveTemplate }));
const { default: Question } = await import('../../models/Question.js');
const { default: Quiz } = await import('../../models/Quiz.js');
const { default: H5PMediaVersion } = await import('../../models/H5PMediaVersion.js');
const { QUESTION_TYPES } = await import('../../config/constants.js');
const { default: LIBRARY_REGISTRY, getNeededLibraries } = await import('../../config/h5pLibraryRegistry.js');
const { getH5PTypeAdapter, listH5PTypeAdapters, getH5PTypesForContainer, isH5PTypeAllowedInContainer } = await import('../../config/h5pTypeAdapterRegistry.js');
const { questionAuthoringStrategies } = await import('../../services/questionAuthoringStrategies.js');
const { formatContentForDatabase } = await import('../../services/questionContentService.js');
const { getQuestionTypeAvailability } = await import('../../utils/questionTypeAvailability.js');
const { getStudioCatalog } = await import('../../services/h5pStudioCatalog.js');
const { authoringActivityCapabilities } = await import('../../services/authoring/authoringActivityCapabilities.js');
const { blueprintTypeConstraints } = await import('../../services/blueprintTypeConstraints.js');
const { OWNED_MEDIA_ACTIVITY_TYPES, isOwnedMediaActivityType, getOwnedMediaActivityDefinition, isUngradedOwnedMediaActivityType,
  normalizeOwnedMediaActivityContent, normalizeOwnedMediaActivityTask, normalizeOwnedMediaActivityExplanation,
  normalizeOwnedMediaActivityVersionId, deriveOwnedMediaActivityAnswer } = await import('../../services/ownedMediaActivityContracts.js');
const { normalizeMemoryGameBinding, normalizeOwnedMediaBinding, validateOwnedMediaPlanBindings, validateOwnedMediaQuestionContent,
  assertMemoryGameContainer, assertOwnedMediaContainer } = await import('../../services/memoryGameGuards.js');
const { ImagePairOwnedTemplatePolicy } = await import('../../services/ownedMediaPolicies/imagePairOwnedTemplatePolicy.js');
const { convertImagePairToH5P } = await import('../../services/h5pTypeAdapters/imagePairAdapter.js');
const { materializeMediaQuestions } = await import('../../services/h5pMediaMaterialization.js');

const content = id => ({ nativeActivityVersionId: id });
const question = (id = activityId) => ({ _id: questionId, quiz: quizId, createdBy: owner, type: 'image-pair',
  difficulty: 'easy', questionText: ' Compare the selected source relationships. ', explanation: ' Reflect on the supplied course evidence. ',
  content: content(id), correctAnswer: ['stale visual key'] });
const plan = (type = 'image-pair', id = templateId) => ({ type, nativeTemplateVersionId: id, learningObjective: null,
  customPrompt: 'Use selected course evidence without image inspection.', useCustomPromptOnly: true, selectionMode: 'single', count: 1 });
beforeEach(() => { jest.clearAllMocks(); resolveActivity.mockImplementation(async id => version(id)); resolveTemplate.mockImplementation(async id => version(id)); });

describe('canonical Image Pair owned-matching integration', () => {
  test('registers exact1.4/gamify/runtime-graded/template-required and complete1.4.0 alongside all current canonical types', () => {
    expect(QUESTION_TYPES.IMAGE_PAIR).toBe('image-pair');
    expect(listH5PTypeAdapters({ aiEnabled: true })).toHaveLength(52);
    expect(getH5PTypeAdapter('image-pair')).toMatchObject({ mainLibrary: library, purpose: 'gamify', graded: true,
      aiEnabled: true, requiresNativeTemplate: true, directStandaloneExport: true, convertible: true,
      containers: ['standalone', 'mixed-activity'] });
    expect(LIBRARY_REGISTRY['H5P.ImagePair']).toEqual({ majorVersion: 1, minorVersion: 4, dirName: 'H5P.ImagePair-1.4' });
    expect([...getNeededLibraries(new Set(['image-pair']))]).toContain('H5P.ImagePair');
    expect(getQuestionTypeAvailability('image-pair')).toEqual({ available: true });
    expect(getStudioCatalog().libraries.get(library).descriptor.patchVersion).toBe(0);
  });
  test.each(['standalone', 'mixed-activity'])('only admitted format %s exposes a template-required normal activity', container => {
    expect(isH5PTypeAllowedInContainer('image-pair', container)).toBe(true);
    expect(getH5PTypesForContainer(container)).toContain('image-pair');
    expect(authoringActivityCapabilities.resolve({ questionType: 'image-pair', container }))
      .toMatchObject({ available: true, needsTemplate: true, mode: 'template' });
    expect(() => assertOwnedMediaContainer('image-pair', container)).not.toThrow();
  });
  test.each(['column', 'interactive-book', 'question-set'])('%s refuses before owned pin resolution', async container => {
    expect(isH5PTypeAllowedInContainer('image-pair', container)).toBe(false);
    expect(getH5PTypesForContainer(container)).not.toContain('image-pair');
    expect(authoringActivityCapabilities.resolve({ questionType: 'image-pair', container }).available).toBe(false);
    await expect(validateOwnedMediaPlanBindings([plan()], { owner, quizId, container, resolveTemplate })).rejects.toThrow('delivery format');
    expect(resolveTemplate).not.toHaveBeenCalled();
  });
  test('Auto Blueprint never invents a Pair pin, even with custom allowed-type rules', () => {
    for (const targetFormat of ['standalone', 'mixed-activity']) {
      expect(blueprintTypeConstraints({ targetFormat, approach: 'gamify', allowedTypes: ['image-pair', 'find-the-words'] }).types).not.toContain('image-pair');
      expect(blueprintTypeConstraints({ targetFormat, approach: 'gamify', allowedTypes: ['image-pair', 'find-the-words'], customRules: true }).types).toEqual(['find-the-words']);
      expect(() => blueprintTypeConstraints({ targetFormat, approach: 'gamify', allowedTypes: ['image-pair'], customRules: true })).toThrow('no compatible activity');
    }
  });
  test('registered strategy validates the exact one required description and rejects any native or answer-key expansion', async () => {
    const slots = ImagePairOwnedTemplatePolicy.extractSlots(fixture.source.parameters, { idFactory: () => 'opaque-comparison-reading' });
    const strategy = questionAuthoringStrategies.resolve('image-pair');
    expect(strategy.id).toBe('image-pair-owned-task-template-v1');
    expect(strategy.prompt({ slots })).toContain('opaque-comparison-reading');
    const draft = { questionText: 'Explain the supplied comparison reading.', explanation: 'The course text supplies the relationships.',
      content: { textPatches: [{ slotId: slots[0].id, text: 'Ask learners to use the selected source facts while matching the teacher pairs.' }] } };
    expect(strategy.validateNormalize({ responseContent: JSON.stringify(draft), slots })).toMatchObject({ ...draft, correctAnswer: null });
    expect(() => strategy.validateNormalize({ responseContent: JSON.stringify({ ...draft, correctAnswer: ['left image'] }), slots })).toThrow(expect.objectContaining({ code: 'QUESTION_INVALID_RESPONSE' }));
    expect(() => strategy.validateNormalize({ responseContent: JSON.stringify({ ...draft, content: { ...draft.content, image: {} } }), slots })).toThrow(expect.objectContaining({ code: 'QUESTION_INVALID_RESPONSE' }));
    expect(() => strategy.validateNormalize({ responseContent: JSON.stringify({ ...draft, content: { textPatches: [{ slotId: slots[0].id, text: '' }] } }), slots })).toThrow(expect.objectContaining({ code: 'QUESTION_INVALID_RESPONSE' }));
    await expect(strategy.generate({ questionConfig: { questionType: 'memory-game' } })).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT' });
  });
  test('typed helpers add Pair; default Memory identity/scoring and all prior refs remain unchanged', () => {
    expect(OWNED_MEDIA_ACTIVITY_TYPES).toEqual(['collage', 'image-slider', 'interactive-video', 'memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation', 'image-sequencing', 'find-multiple-hotspots', 'virtual-tour']);
    expect(getOwnedMediaActivityDefinition().library).toBe('H5P.MemoryGame 1.3');
    expect(deriveOwnedMediaActivityAnswer()).toBeNull(); expect(isUngradedOwnedMediaActivityType('memory-game')).toBe(false);
    for (const type of ['agamotto', 'image-hotspots', 'image-juxtaposition']) expect(isUngradedOwnedMediaActivityType(type)).toBe(true);
    expect(isUngradedOwnedMediaActivityType('image-pair')).toBe(false);
    for (const type of OWNED_MEDIA_ACTIVITY_TYPES) expect(normalizeOwnedMediaActivityContent(type, content(activityId))).toEqual(content(activityId));
    expect(normalizeOwnedMediaActivityVersionId('image-pair', activityId.toUpperCase())).toBe(activityId);
    expect(normalizeOwnedMediaActivityTask('image-pair', ' Cafe\u0301 ')).toBe('Café');
    expect(normalizeOwnedMediaActivityExplanation('image-pair', undefined)).toBeUndefined();
    expect(normalizeOwnedMediaActivityExplanation('image-pair', ' ')).toBe('');
    expect(() => normalizeOwnedMediaActivityContent('memory-game', {})).toThrow(expect.objectContaining({ code: 'INVALID_MEMORY_GAME_CONTENT', status: 400 }));
    expect(() => normalizeOwnedMediaActivityContent('image-pair', {})).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
  });
  test.each([null, 1, true, [], ['image-pair'], new String('image-pair'), {}, '__proto__', 'constructor', 'future-owned-activity'])
  ('typed helpers refuse unsupported primitives/coercible keys %#', type => {
    expect(isOwnedMediaActivityType(type)).toBe(false); expect(getOwnedMediaActivityDefinition(type)).toBeNull();
    expect(() => normalizeOwnedMediaActivityContent(type, content(activityId))).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
  });
  test('type resolution never invokes arbitrary object coercion', () => {
    const convert = jest.fn(() => { throw new Error('Unexpected coercion'); }), type = { [Symbol.toPrimitive]: convert, toString: convert };
    expect(isOwnedMediaActivityType(type)).toBe(false); expect(getH5PTypeAdapter(type)).toBeNull();
    expect(() => normalizeOwnedMediaActivityTask(type, 'Course reading')).toThrow(); expect(convert).not.toHaveBeenCalled();
  });
  test('generic formatter accepts only immutable ref plus known empty Mongoose defaults, not native description/media', () => {
    expect(formatContentForDatabase({ content: { ...content(activityId), cards: [], selectionMode: 'single' } }, 'image-pair')).toEqual(content(activityId));
    expect(() => formatContentForDatabase({ content: { ...content(activityId), taskDescription: 'Injected reading' } }, 'image-pair')).toThrow();
    expect(() => normalizeOwnedMediaActivityContent('image-pair', { ...content(activityId), cards: [] })).toThrow();
    expect(formatContentForDatabase({ content: { front: 'Question', back: 'Answer' } }, 'flashcard')).toMatchObject({ front: 'Question', back: 'Answer' });
  });
  test('actual new/hydrated Question preserves source/page/usage/template metadata and canonical ref-only/nullkey', async () => {
    const source = { materialId: templateId, materialName: 'Comparison.pdf', sourceFile: 'Comparison.pdf', chunkIndex: 2, pageNumber: 2,
      pageStart: 2, pageEnd: 2, excerpt: 'The selected course relationship.', relevanceScore: 0.91, section: 'Comparison', sectionId: 'source-comparison' };
    const model = new Question({ ...question(), generationMetadata: { nativeTemplateVersionId: templateId, sourceReferences: [source],
      generatedFrom: [templateId], usage: { promptTokens: 120, completionTokens: 32, totalTokens: 152 } } });
    await model.validate(); const restored = Question.hydrate(model.toObject()); await restored.validate();
    const value = restored.toJSON(); expect(value.content).toEqual(content(activityId)); expect(value.correctAnswer).toBeNull();
    expect(value.questionText).toBe('Compare the selected source relationships.');
    expect(value.explanation).toBe('Reflect on the supplied course evidence.');
    expect(value.generationMetadata).toMatchObject({ nativeTemplateVersionId: templateId,
      sourceReferences: [{ ...source, materialId: expect.any(mongoose.Types.ObjectId) }],
      usage: { promptTokens: 120, completionTokens: 32, totalTokens: 152 } });
    expect(resolveActivity).toHaveBeenCalledWith(activityId, { owner, quizId });
  });
  test.each([{ questionText: '' }, { questionText: '<img src=x>' }, { questionText: 'Read https://example.test' }, { questionText: '\uD800' },
    { questionText: 'x'.repeat(2001) }, { explanation: '<video src=x>' }, { explanation: 'x'.repeat(5001) },
    { content: { nativeActivityVersionId: 'invalid' } }, { content: { nativeActivityVersionId: activityId, description: 'model-authored native reading' } }])
  ('generic Question validation rejects unsafe known authoring field %#', async change => {
    await expect(new Question({ ...question(), ...change }).validate()).rejects.toThrow();
    expect(resolveActivity).not.toHaveBeenCalled();
  });
  test.each([undefined, 'H5P.MemoryGame 1.3', 'H5P.Agamotto 1.6', 'H5P.ImageHotspots 1.10', 'H5P.ImageJuxtaposition 1.5', 'H5P.ImagePair 1.3', 'H5P.ImagePair 1.4.0'])
  ('Question ownership boundary requires exact native minor, refusing %j', async wrongLibrary => {
    resolveActivity.mockResolvedValueOnce({ ...version(activityId), library: wrongLibrary });
    await expect(new Question(question()).validate()).rejects.toThrow('another activity type');
  });
  test('foreign/missing activity fails safe; malformed historical Question data stays visible for repair', async () => {
    resolveActivity.mockRejectedValueOnce(Object.assign(new Error('Owned version unavailable.'), { code: 'H5P_MEDIA_NOT_FOUND', status: 404 }));
    await expect(new Question(question()).validate()).rejects.toThrow('unavailable');
    const historical = Question.hydrate({ ...question(), content: { nativeActivityVersionId: 'invalid' }, correctAnswer: 'historic' });
    expect(historical.toJSON().content.nativeActivityVersionId).toBe('invalid'); expect(historical.toJSON().correctAnswer).toBe('historic');
  });
  test('actual Quiz save/restore retains pinned custom-only rows; missing pin and unsupported container cannot validate', async () => {
    const input = { _id: quizId, name: 'Owned comparison reading', folder: activityId, createdBy: owner,
      settings: { targetFormat: 'standalone', planItems: [plan()] } };
    const model = new Quiz(input); await model.validate(); const restored = Quiz.hydrate(model.toObject()); await restored.validate();
    expect(restored.toJSON().settings.planItems[0]).toMatchObject(plan());
    expect(resolveTemplate).toHaveBeenCalledWith(templateId, { owner, quizId });
    await expect(new Quiz({ ...input, settings: { targetFormat: 'standalone', planItems: [{ ...plan(), nativeTemplateVersionId: undefined }] } }).validate()).rejects.toThrow('template');
    for (const targetFormat of ['column', 'interactive-book', 'question-set']) {
      restored.settings.targetFormat = targetFormat; await expect(restored.validate()).rejects.toThrow('delivery format');
    }
  });
  test('generic H5PMediaVersion casting/hydration preserves one required description slot and flat native pairing image records without invented Memory cards', async () => {
    const source = version(templateId), slots = ImagePairOwnedTemplatePolicy.extractSlots(source.parameters, { idFactory: () => 'opaque-reading' });
    const model = new H5PMediaVersion({ _id: templateId, owner, quiz: quizId, kind: 'template', operation: 'comparison-pin',
      operationHash: 'a'.repeat(64), title: 'Owned comparison', library, parameters: source.parameters, metadata: source.metadata,
      cards: [], slots, assets: source.assets.map((asset, index) => ({ ...asset, storageFile: 'asset-' + index + '.bin' })), digest: source.digest });
    await model.validate(); const restored = H5PMediaVersion.hydrate(model.toObject()); await restored.validate();
    expect(restored.toObject()).toMatchObject({ library, parameters: source.parameters, metadata: source.metadata, cards: [],
      slots: [{ id: 'opaque-reading', kind: 'description', path: ['taskDescription'], maxLength: 2000 }] });
  });
  test('only real server WeakMap materialization can supply native params; flat image/match associations, alternative text, retry and metadata/bytes remain protected', async () => {
    const raw = { ...question(), nativeParams: fixture.source.parameters, materialized: { library, params: fixture.source.parameters } };
    expect(() => convertImagePairToH5P(raw)).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED', status: 422 }));
    const result = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [question()] });
    const materialized = result.quiz.questions[0], runnable = convertImagePairToH5P(materialized);
    expect(runnable.library).toBe(library); expect(runnable.metadata).toEqual(fixture.source.metadata);
    const expected = structuredClone(fixture.source.parameters);
    for (const card of expected.cards) for (const field of ['image', 'match']) if (card[field]) card[field].path = 'media/' + activityId + '/' + card[field].path;
    expect(runnable.params).toEqual(expected); expect(runnable.params.behaviour).toBe(true);
    expect(result.assets).toHaveLength(4);
    expect(JSON.stringify(runnable.params)).not.toMatch(/subContentId|H5P.Image 1.1/);
    for (const asset of result.assets) expect(asset.bytes).toEqual(fixture.files.get(asset.sourcePath));
    runnable.params.cards[0].imageAlt = 'Forged label';
    expect(convertImagePairToH5P(materialized).params.cards[0].imageAlt).toBe(fixture.source.parameters.cards[0].imageAlt);
    expect(() => convertImagePairToH5P({ ...materialized })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
  });
  test.each([true, false])('actual flat pairing materialization preserves native boolean retry %j and every teacher image/match byte', async retry => {
    const source = imagePairOwnedFixture({ retry }), owned = version(activityId, source);
    resolveActivity.mockResolvedValueOnce(owned);
    const result = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [question()] });
    const runnable = convertImagePairToH5P(result.quiz.questions[0]);
    expect(runnable.params.behaviour).toBe(retry);
    expect(runnable.params.cards).toHaveLength(2); expect(result.assets).toHaveLength(4);
    for (const [index, card] of runnable.params.cards.entries()) {
      expect(card.imageAlt).toBe(source.source.parameters.cards[index].imageAlt);
      expect(card.matchAlt).toBe(source.source.parameters.cards[index].matchAlt);
      for (const field of ['image', 'match']) {
        const file = source.source.parameters.cards[index][field];
        expect(card[field]).toEqual({ ...file, path: 'media/' + activityId + '/' + file.path });
        expect(result.assets.find(asset => asset.sourcePath === file.path).bytes).toEqual(source.files.get(file.path));
      }
      expect(card).not.toHaveProperty('library'); expect(card).not.toHaveProperty('subContentId');
    }
    expect(source.source.parameters.behaviour).toBe(retry);
  });
  test('repeated-image pairing preserves native absence of optional match rather than fabricating a second file or child identity', async () => {
    const source = imagePairOwnedFixture({ repeatedImages: true }); resolveActivity.mockResolvedValueOnce(version(activityId, source));
    const result = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [question()] });
    const runnable = convertImagePairToH5P(result.quiz.questions[0]);
    expect(result.assets).toHaveLength(2);
    runnable.params.cards.forEach(card => { expect(card).not.toHaveProperty('match'); expect(card).not.toHaveProperty('matchAlt');
      expect(card).not.toHaveProperty('subContentId'); expect(card).not.toHaveProperty('library'); });
  });
});
describe('Pair pin guards and legacy Memory compatibility', () => {
  test('typed aliases preserve default Memory and resolve repeated Pair rows in exact owner/quiz scope', async () => {
    expect(normalizeOwnedMediaBinding).toBe(normalizeMemoryGameBinding);
    const row = plan('image-pair', templateId.toUpperCase());
    expect(normalizeOwnedMediaBinding(row)).toEqual({ ...row, nativeTemplateVersionId: templateId });
    expect(await validateOwnedMediaPlanBindings([row, row], { owner, quizId, container: 'standalone', resolveTemplate }))
      .toEqual([{ ...row, nativeTemplateVersionId: templateId }, { ...row, nativeTemplateVersionId: templateId }]);
    expect(resolveTemplate).toHaveBeenCalledTimes(1); expect(resolveTemplate).toHaveBeenCalledWith(templateId, { owner, quizId });
    expect(await validateOwnedMediaQuestionContent(content(activityId), { type: 'image-pair', owner, quizId, resolveActivity })).toEqual(content(activityId));
    expect(() => assertMemoryGameContainer('question-set')).toThrow(expect.objectContaining({ code: 'INVALID_MEMORY_GAME_CONTENT', status: 400 }));
  });
  test.each(['params', 'parameters', 'files', 'cards', 'textPatches', 'slots', 'images', 'media', 'audio', 'video', 'path', 'nativeLibrary',
    'nativeActivityVersionId', 'taskDescription', 'description', 'image', 'imageAlt', 'match', 'matchAlt', 'pairs', 'pairMap', 'correct', 'correctAnswer',
    'behavior', 'behaviour', 'allowRetry', 'title', 'l10n', 'subContentId', 'metadata', 'content'])
  ('Blueprint cannot smuggle protected native %s alongside a valid pin', key => {
    expect(() => normalizeOwnedMediaBinding({ ...plan(), [key]: [] })).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_CONTENT', status: 400 }));
  });
  test.each([['memory-game', 'H5P.MemoryGame 1.3'], ['agamotto', 'H5P.Agamotto 1.6'], ['image-hotspots', 'H5P.ImageHotspots 1.10'], ['image-juxtaposition', 'H5P.ImageJuxtaposition 1.5']])
  ('lookup cache never skips the Pair library check after %s uses the same id', async (type, wrongLibrary) => {
    resolveTemplate.mockResolvedValue({ id: templateId, library: wrongLibrary });
    await expect(validateOwnedMediaPlanBindings([plan(type), plan()], { owner, quizId, container: 'mixed-activity', resolveTemplate }))
      .rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 }); expect(resolveTemplate).toHaveBeenCalledTimes(2);
  });
  test('missing pin fails before resolution, foreign version remains404 and unrelated row defaults are untouched', async () => {
    await expect(validateOwnedMediaPlanBindings([{ ...plan(), nativeTemplateVersionId: undefined }], { owner, quizId, resolveTemplate })).rejects.toThrow('template');
    expect(resolveTemplate).not.toHaveBeenCalled();
    resolveTemplate.mockRejectedValueOnce(Object.assign(new Error('Owned version unavailable.'), { code: 'H5P_MEDIA_NOT_FOUND', status: 404 }));
    await expect(validateOwnedMediaPlanBindings([plan()], { owner, quizId, resolveTemplate })).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND', status: 404 });
    const plain = { type: 'discussion', customPrompt: 'Source text' }; expect(normalizeOwnedMediaBinding(plain)).toBe(plain);
    expect(() => normalizeOwnedMediaBinding({ ...plain, nativeTemplateVersionId: templateId })).toThrow();
  });
});
