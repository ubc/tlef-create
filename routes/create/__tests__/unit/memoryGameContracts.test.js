import { describe, expect, jest, test } from '@jest/globals';
import { normalizeMemoryGameDraft, normalizeMemoryGameContent, memoryGameDraftSchema, buildMemoryGameGenerationPrompt,
  MEMORY_GAME_DEFINITION } from '../../services/memoryGameContracts.js';
import { normalizeMemoryGameBinding, validateMemoryGamePlanBindings, validateMemoryGameQuestionContent } from '../../services/memoryGameGuards.js';
import { normalizeGenerationConfigs, attachPlannedTasksToQuestionConfigs } from '../../services/questionBatchGeneration.js';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { authoringActivityCapabilities } from '../../services/authoring/authoringActivityCapabilities.js';
import { blueprintTypeConstraints } from '../../services/blueprintTypeConstraints.js';
import { questionAuthoringStrategies, QuestionAIStrategyRegistry } from '../../services/questionAuthoringStrategies.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import llmService from '../../services/llmService.js';

const id = '507f1f77bcf86cd799439014';
const cards = [{ id: 'opaque-a', description: 'Earlier A', imageAlt: 'Instructor metadata A' }, { id: 'opaque-b', description: 'Earlier B', imageAlt: 'Instructor metadata B' }];
const draft = () => ({ questionText: 'Match the existing card pairs.', explanation: 'The course describes energy and motion.', content: {
  cardDescriptions: [{ cardId: 'opaque-a', description: 'Energy supports the process.' }, { cardId: 'opaque-b', description: 'Motion changes position.' }]
} });
const verdict = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
  followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };

describe('owned Memory Game patch contract', () => {
  test('complete response preserves authoritative IDs/order and derives null without accepting model version IDs', () => {
    const input = draft(); input.content.cardDescriptions.reverse();
    const parsed = questionAuthoringStrategies.resolve('memory-game').validateNormalize({ responseContent: JSON.stringify(input), cards });
    expect(parsed).toEqual({ ...draft(), correctAnswer: null });
    expect(memoryGameDraftSchema({ cards }).required).toEqual(['questionText', 'explanation', 'content']);
    expect(memoryGameDraftSchema({ cards }).properties.content.properties.cardDescriptions).toMatchObject({ minItems: 2, maxItems: 2,
      items: { properties: { cardId: { enum: ['opaque-a', 'opaque-b'] }, description: { maxLength: 150 } } } });
    expect(normalizeMemoryGameContent({ nativeActivityVersionId: id.toUpperCase() })).toEqual({ nativeActivityVersionId: id });
  });
  test('prompt gives the full outer contract, exact text inventory and all source/instructor/history constraints', () => {
    const prompt = buildMemoryGameGenerationPrompt({ template: { cards }, questionConfig: { learningObjective: 'OBJECTIVE', courseContext: 'COURSE',
      relevantContent: [{ content: 'EVIDENCE' }], customPrompt: 'INSTRUCTOR', instructorPrompt: 'OVERRIDE' }, previousQuestionsText: 'PRIOR TASK' });
    for (const marker of ['OBJECTIVE', 'COURSE', 'EVIDENCE', 'INSTRUCTOR', 'OVERRIDE', 'PRIOR TASK', 'opaque-a', 'Instructor metadata A',
      'FULL OUTER RESPONSE JSON SCHEMA', 'questionText', 'cardDescriptions', 'Do not return nativeActivityVersionId', 'Never infer unseen visual details']) expect(prompt).toContain(marker);
    expect(JSON.parse(prompt.split('FULL OUTER RESPONSE JSON SCHEMA:\n')[1].split('\n')[0])).toEqual(memoryGameDraftSchema({ cards }));
  });
  test.each([
    value => value.content, value => ({ params: value.content }), value => ({ ...value, correctAnswer: ['invented'] }),
    value => ({ ...value, content: { nativeActivityVersionId: id } }), value => ({ ...value, parameters: { cards: [] } }),
    value => ({ ...value, content: { cardDescriptions: value.content.cardDescriptions.slice(0, 1) } }),
    value => ({ ...value, content: { cardDescriptions: [value.content.cardDescriptions[0], value.content.cardDescriptions[0]] } }),
    value => ({ ...value, content: { cardDescriptions: [{ cardId: 'foreign-id', description: 'Read.' }, value.content.cardDescriptions[1]] } }),
    value => ({ ...value, content: { cardDescriptions: [{ ...value.content.cardDescriptions[0], imageAlt: 'changed' }, value.content.cardDescriptions[1]] } })
  ])('rejects flattened, media-bearing, missing/foreign/duplicated patch drafts %#', change => {
    expect(() => normalizeMemoryGameDraft(change(draft()), { cards })).toThrow();
  });
  test.each(['', 42, 'a'.repeat(151), '<img src="x">', 'Read https://example.test', '\uD800'])('rejects invalid plain description %j', description => {
    const value = draft(); value.content.cardDescriptions[0].description = description;
    expect(() => normalizeMemoryGameDraft(value, { cards })).toThrow();
  });
  test('minimum two and maximum hundred match installed template semantics, including exact unique inventory', () => {
    expect(() => memoryGameDraftSchema({ cards: cards.slice(0, 1) })).toThrow('2–100');
    expect(() => memoryGameDraftSchema({ cards: Array.from({ length: 101 }, (_, index) => ({ id: `c-${index}` })) })).toThrow();
    expect(memoryGameDraftSchema({ cards: Array.from({ length: 100 }, (_, index) => ({ id: `c-${index}` })) }).properties.content.properties.cardDescriptions.maxItems).toBe(100);
    expect(() => memoryGameDraftSchema({ cards: [cards[0], cards[0]] })).toThrow();
  });
  test.each([{ nativeActivityVersionId: 123 }, { nativeActivityVersionId: 'x' }, { nativeActivityVersionId: id, params: {} },
    { nativeActivityVersionId: id, cards: [] }, { nativeActivityVersionId: id, image: { path: 'x.png' } }])('raw persisted content only accepts the immutable reference %j', content => {
    expect(() => normalizeMemoryGameContent(content)).toThrow();
  });
  test('read defaults are harmless only when genuinely empty; populated unrelated fields never pass', () => {
    expect(normalizeMemoryGameContent({ nativeActivityVersionId: id, options: [], selectionMode: 'single', dropPairs: [] }, { strict: false })).toEqual({ nativeActivityVersionId: id });
    expect(() => normalizeMemoryGameContent({ nativeActivityVersionId: id, options: [{ text: 'invented' }] }, { strict: false })).toThrow();
  });
  test('plan/config binding survives filtering, isolates repetition groups and validates ownership before generation', async () => {
    const configs = normalizeGenerationConfigs([{ questionType: 'memory-game', learningObjective: 'A multi-part topic', nativeTemplateVersionId: id, customPrompt: 'Evidence' },
      { questionType: 'memory-game', learningObjective: 'A multi-part topic', nativeTemplateVersionId: '507f1f77bcf86cd799439015', customPrompt: 'Evidence' }]);
    expect(configs.map(row => row.nativeTemplateVersionId)).toEqual([id, '507f1f77bcf86cd799439015']);
    expect(attachPlannedTasksToQuestionConfigs(configs).every(row => !row.plannedTask)).toBe(true);
    const resolveTemplate = jest.fn(async () => ({ cards, library: 'H5P.MemoryGame 1.3' }));
    await validateMemoryGamePlanBindings([configs[0], configs[0]], { owner: 'owner', quizId: 'quiz', container: 'column', resolveTemplate });
    expect(resolveTemplate).toHaveBeenCalledTimes(1); expect(resolveTemplate).toHaveBeenCalledWith(id, { owner: 'owner', quizId: 'quiz' });
    await expect(validateMemoryGamePlanBindings(configs, { container: 'question-set', resolveTemplate })).rejects.toThrow('delivery format');
    expect(() => normalizeMemoryGameBinding({ type: 'discussion', nativeTemplateVersionId: id })).toThrow();
    expect(() => normalizeGenerationConfigs([{ questionType: 'memory-game', customPrompt: 'No template' }])).toThrow();
    expect(() => normalizeGenerationConfigs([{ questionType: 'memory-game', nativeTemplateVersionId: id, params: {} }])).toThrow();
    const unavailable = jest.fn(async () => { throw Object.assign(new Error('Unavailable'), { code: 'H5P_MEDIA_NOT_FOUND' }); });
    await expect(validateMemoryGamePlanBindings(configs, { resolveTemplate: unavailable })).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND' });
    const resolveActivity = jest.fn(async () => ({ library: 'H5P.MemoryGame 1.3' }));
    await validateMemoryGameQuestionContent({ nativeActivityVersionId: id }, { owner: 'owner', quizId: 'quiz', resolveActivity });
    expect(resolveActivity).toHaveBeenCalledWith(id, { owner: 'owner', quizId: 'quiz' });
  });
  test('canonical discovery exposes template-required normal support but automatic plans cannot invent bindings', () => {
    expect(getH5PTypeAdapter('memory-game')).toMatchObject({ mainLibrary: 'H5P.MemoryGame 1.3', requiresNativeTemplate: true, containers: MEMORY_GAME_DEFINITION.containers });
    expect(authoringActivityCapabilities.resolve({ questionType: 'memory-game', container: 'column' })).toMatchObject({ available: true, needsTemplate: true, mode: 'template' });
    expect(authoringActivityCapabilities.resolve({ questionType: 'memory-game', container: 'question-set' }).available).toBe(false);
    expect(blueprintTypeConstraints({ targetFormat: 'column', approach: 'gamify', allowedTypes: ['memory-game', 'drag-and-drop'] }).types).not.toContain('memory-game');
  });
  test('semantic review checks source facts and preserves draft identity without applying the compact contract to Studio native templates', async () => {
    const parsed = normalizeMemoryGameDraft(draft(), { cards }), complete = jest.fn(async () => ({ content: JSON.stringify(verdict) }));
    const checked = await questionAuthoringStrategies.resolve('memory-game').review({ draft: parsed, questionType: 'memory-game', relevantContent: [{ content: 'Energy and motion.' }], complete });
    expect(checked.content).toEqual(parsed.content); expect(checked.correctAnswer).toBeNull(); expect(complete.mock.calls[0][0].prompt).toContain(MEMORY_GAME_DEFINITION.review);
    const nativeComplete = jest.fn(async () => ({ content: JSON.stringify(verdict) }));
    await reviewQuestionSemantics({ questionText: 'Existing game', content: { cards: [{ image: { path: 'trusted.png' } }] } }, { questionType: 'H5P.MemoryGame 1.3', scope: 'activity', complete: nativeComplete });
    expect(nativeComplete.mock.calls[0][0].prompt).not.toContain('draft contains only plain cardDescriptions');
    await expect(questionAuthoringStrategies.resolve('memory-game').review({ draft: parsed, questionType: 'memory-game', complete: async () => ({ content: JSON.stringify({ ...verdict, evidenceIsSufficient: false }) }) })).rejects.toMatchObject({ qualityFailureReason: 'EVIDENCE_INSUFFICIENT' });
  });
  test('optional async generation hook dispatches both production LLM entry points without changing legacy hook shapes', async () => {
    const emptyRegistry = new QuestionAIStrategyRegistry(); expect(emptyRegistry.resolve('discussion')).not.toHaveProperty('generate');
    expect(() => emptyRegistry.register('discussion', { id: 'bad-hook', generate: true })).toThrow('generate must be a function');
    const original = questionAuthoringStrategies.resolve('discussion'), generated = { success: true, questionData: { questionText: 'Hook result' } }, generate = jest.fn(async () => generated);
    questionAuthoringStrategies.register('discussion', { id: 'isolated-async-dispatch', generate }, { replace: true });
    try {
      const config = { questionType: 'discussion', quizId: 'quiz', requestId: 'request', questionId: 'question', userId: 'owner' }, callback = () => {};
      expect(await llmService.generateQuestionStreaming(config, callback)).toBe(generated);
      expect(await llmService.generateQuestion(config)).toBe(generated);
      expect(generate.mock.calls[0][0]).toEqual({ questionConfig: config, llmService, onStreamChunk: callback, streaming: true });
      expect(generate.mock.calls[1][0]).toEqual({ questionConfig: config, llmService, onStreamChunk: null, streaming: false });
    } finally { questionAuthoringStrategies.register('discussion', original, { replace: true }); }
  });
});
