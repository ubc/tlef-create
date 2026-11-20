import { createHash } from 'node:crypto';
import { describe, expect, jest, test } from '@jest/globals';
import { createMemoryGameGenerator } from '../../services/memoryGameGenerationService.js';
import { questionAuthoringStrategies } from '../../services/questionAuthoringStrategies.js';
import { memoryRequestChangesProtectedFields } from '../../services/memoryGameRequest.js';

const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012', templateId = '507f1f77bcf86cd799439013', resultId = '507f1f77bcf86cd799439014';
const plain = value => value == null ? value : JSON.parse(JSON.stringify(value));
const same = (value, expected) => Object.entries(expected).every(([key, child]) => String(value[key]) === String(child));
const verdict = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
  followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };
function fixture() {
  let receipt;
  const Model = { init: jest.fn(async () => {}), findOne: jest.fn(async filter => receipt && same(receipt, filter) ? plain(receipt) : null),
    create: jest.fn(async value => { if (receipt) throw Object.assign(new Error('Duplicate'), { code: 11000 }); receipt = { ...plain(value), _id: 'receipt' }; return plain(receipt); }),
    findOneAndUpdate: jest.fn(async (filter, update) => { if (!receipt || !same(receipt, filter)) return null; Object.assign(receipt, plain(update.$set)); return plain(receipt); }),
    updateOne: jest.fn(async (filter, update) => { if (!receipt || !same(receipt, filter)) return { matchedCount: 0 }; Object.assign(receipt, plain(update.$set)); return { matchedCount: 1 }; }) };
  const template = { id: templateId, library: 'H5P.MemoryGame 1.3', title: 'Teacher media', digest: 'a'.repeat(64),
    cards: [{ id: 'opaque-first', description: 'Teacher first', imageAlt: 'Teacher metadata' }, { id: 'opaque-second', description: 'Teacher second', imageAlt: 'Teacher metadata' }],
    parameters: { cards: [{ image: { path: 'images/first.png' } }, { image: { path: 'images/second.png' } }] }, metadata: { title: 'Teacher media', license: 'CC BY', authors: [{ name: 'Teacher' }] } };
  const sources = [{ content: 'SOURCEONLY: Energy drives motion.', metadata: { materialId: resultId, materialName: 'Course.pdf', sourceFile: 'Course.pdf', chunkIndex: 2, pageNumber: 3, sectionId: 'energy' } }];
  const draft = { questionText: 'Match the teacher-selected pairs, then read the energy notes.', explanation: 'The source supports energy and motion.', content: { cardDescriptions: [
    { cardId: 'opaque-first', description: 'Energy drives motion.' }, { cardId: 'opaque-second', description: 'The source describes energy and motion.' }
  ] } };
  const draftUsage = { promptTokens: 12, completionTokens: 25, totalTokens: 37 }, reviewUsage = { promptTokens: 34, completionTokens: 15, totalTokens: 49 };
  const llm = { resolveUserLLMConfig: jest.fn(async () => ({ provider: 'test', model: 'configured-model' })), streamCompletion: jest.fn(async (options, onChunk) => {
    const isReview = options.jsonSchema?.name === 'question_semantic_review'; const content = JSON.stringify(isReview ? verdict : draft);
    onChunk?.(content, { partial: true, totalLength: content.length });
    return { content, model: isReview ? 'review-model' : 'draft-model', usage: isReview ? reviewUsage : draftUsage };
  }) };
  const resolveTemplate = jest.fn(async () => plain(template)), resolveActivity = jest.fn(async () => ({ id: resultId, library: 'H5P.MemoryGame 1.3' }));
  const createActivity = jest.fn(async () => ({ id: resultId, library: 'H5P.MemoryGame 1.3' }));
  const review = jest.fn(context => questionAuthoringStrategies.resolve('memory-game').review(context));
  const pending = new Map(), generator = createMemoryGameGenerator({ Model, resolveTemplate, resolveActivity, createActivity, review, pending });
  const config = { userId: owner, quizId, nativeTemplateVersionId: templateId, requestId: 'stable-memory-request-123', questionId: 'question-1',
    learningObjective: 'Explain source energy and motion.', customPrompt: 'Change only existing card descriptions; do not replace images.', relevantContent: sources,
    difficulty: 'easy', previousQuestions: [{ type: 'discussion', questionText: 'PRIOR_TASK', explanation: 'PRIOR_NOTE' }] };
  return { Model, template, sources, draft, draftUsage, reviewUsage, llm, resolveTemplate, resolveActivity, createActivity, review, pending, generator, config,
    record: () => plain(receipt), seed: value => { receipt = plain(value); } };
}
const run = (value, config = value.config, extra = {}) => value.generator({ questionConfig: config, llmService: value.llm, ...extra });

describe('Memory Game durable generation with the real shared parser/reviewer', () => {
  test('concurrent same request and complete replay purchase exactly one draft/review and materialize one private version', async () => {
    const value = fixture(), onStreamChunk = jest.fn();
    const [left, right] = await Promise.all([run(value, value.config, { streaming: true, onStreamChunk }), run(value)]);
    expect(left).toEqual(right); expect(await run(value)).toEqual(left);
    expect(value.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(value.review).toHaveBeenCalledTimes(1); expect(value.createActivity).toHaveBeenCalledTimes(1);
    expect(onStreamChunk).toHaveBeenCalled(); expect(value.resolveActivity).toHaveBeenCalledWith(resultId, { owner, quizId });
    expect(left.questionData.content).toEqual({ nativeActivityVersionId: resultId }); expect(left.questionData.correctAnswer).toBeNull();
    expect(left.questionData.generationMetadata).toMatchObject({ nativeTemplateVersionId: templateId, llmModel: 'draft-model', qualityReview: 'ai-semantic-reviewed' });
    expect(left.questionData).not.toHaveProperty('parameters'); expect(left.questionData.content).not.toHaveProperty('cardDescriptions');
    expect(value.createActivity.mock.calls[0][0].patches).toEqual(value.draft.content.cardDescriptions);
    expect(value.createActivity.mock.calls[0][0]).toMatchObject({ templateVersionId: templateId, owner, quizId });
    expect(value.record().phase).toBe('completed');
  });
  test('the real streamCompletion usage shape survives draft/review receipts and source lineage reaches independent review', async () => {
    const value = fixture(); const result = await run(value);
    expect(result.questionData.generationMetadata.usage).toMatchObject({ promptTokens: 46, completionTokens: 40, totalTokens: 86 });
    expect(value.record().draftResponse.tokenUsage).toEqual(value.draftUsage);
    expect(value.record().reviewResponse.tokenUsage).toEqual(value.reviewUsage);
    expect(value.review.mock.calls[0][0]).toMatchObject({ relevantContent: value.sources, questionType: 'memory-game' });
    expect(value.llm.streamCompletion.mock.calls[0][0].prompt).toContain('SOURCEONLY');
    expect(value.llm.streamCompletion.mock.calls[0][0].prompt).toContain('PRIOR_TASK');
    expect(value.llm.streamCompletion.mock.calls[1][0].prompt).toContain('SOURCE EXCERPTS (task data): SOURCEONLY: Energy');
    expect(value.llm.streamCompletion.mock.calls[1][0].prompt).toContain('FIXED TEMPLATE PAIR INVENTORY (one description per pair; teacher-supplied text, without image inspection)');
    expect(value.llm.streamCompletion.mock.calls[1][0].prompt)
      .toContain('{"cardId":"opaque-first","description":"Teacher first","imageAlt":"Teacher metadata"}');
    expect(value.llm.streamCompletion.mock.calls[1][0].prompt).toContain('The native player presents two tiles per pair.');
  });
  test('same request with different instructor/source/base inputs conflicts before another paid call', async () => {
    const value = fixture(); await run(value);
    await expect(run(value, { ...value.config, customPrompt: 'Different intent.' })).rejects.toMatchObject({ code: 'H5P_MEDIA_OPERATION_CONFLICT', status: 409 });
    await expect(run(value, { ...value.config, relevantContent: [{ content: 'Changed source' }] })).rejects.toMatchObject({ code: 'H5P_MEDIA_OPERATION_CONFLICT' });
    expect(value.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(value.createActivity).toHaveBeenCalledTimes(1);
  });
  test('an old receipt without the current schema/strategy/review contract fingerprint is refused before replay', async () => {
    const value = fixture(); await run(value); const config = value.config;
    const canonical = item => Array.isArray(item) ? item.map(canonical) : item && typeof item === 'object'
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, canonical(item[key])])) : item;
    // The former request-only fingerprint lacked every contract version. Its
    // completed result must not be reused as if it passed today's contract.
    const inputHash = createHash('sha256').update(JSON.stringify(canonical({ template: value.template.id, templateDigest: value.template.digest,
      learningObjective: config.learningObjective, customPrompt: config.customPrompt, instructorRequest: config.customPrompt,
      relevantContent: config.relevantContent, requiredLearningGoals: config.requiredLearningGoals,
      difficulty: config.difficulty, courseContext: config.courseContext, previousQuestions: config.previousQuestions }))).digest('hex');
    value.seed({ ...value.record(), inputHash });
    await expect(run(value)).rejects.toMatchObject({ code: 'H5P_MEDIA_OPERATION_CONFLICT' });
    expect(value.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(value.createActivity).toHaveBeenCalledTimes(1);
  });
  test('known negative quality verdict is durable, creates no artifact and never repeats a paid response on replay', async () => {
    const value = fixture(); value.llm.streamCompletion.mockImplementation(async options => ({ content: JSON.stringify(options.jsonSchema.name === 'question_semantic_review'
      ? { ...verdict, evidenceIsSufficient: false, issues: ['The descriptions are unsupported.'] } : value.draft), model: 'configured-model', usage: value.draftUsage }));
    await expect(run(value)).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', qualityFailureReason: 'EVIDENCE_INSUFFICIENT' });
    expect(value.record().phase).toBe('failed'); expect(value.record().reviewResponse.content).toContain('unsupported');
    await expect(run(value)).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW' });
    expect(value.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(value.createActivity).not.toHaveBeenCalled();
  });
  test.each(['draft', 'review'])('an interrupted %s response remains uncertain and will not be bought again', async phase => {
    const value = fixture(); value.llm.streamCompletion.mockImplementation(async options => {
      if ((options.jsonSchema.name === 'question_semantic_review') === (phase === 'review')) throw new Error('Network response unknown');
      return { content: JSON.stringify(value.draft), model: 'draft-model' };
    });
    await expect(run(value)).rejects.toThrow(); const calls = value.llm.streamCompletion.mock.calls.length;
    expect(value.record().phase).toBe(phase === 'draft' ? 'draft-started' : 'review-started');
    await expect(run(value)).rejects.toMatchObject({ code: 'H5P_MEDIA_OUTCOME_UNCERTAIN' });
    expect(value.llm.streamCompletion).toHaveBeenCalledTimes(calls); expect(value.createActivity).not.toHaveBeenCalled();
  });
  test('draft-completed resumes only review; review-completed resumes only idempotent materialization', async () => {
    const value = fixture(); await run(value); const completed = value.record();
    value.seed({ ...completed, phase: 'draft-completed', result: undefined, resultVersionId: undefined, reviewedDraft: undefined });
    value.llm.streamCompletion.mockClear(); value.createActivity.mockClear();
    await run(value); expect(value.llm.streamCompletion).toHaveBeenCalledTimes(1); expect(value.llm.streamCompletion.mock.calls[0][0].jsonSchema.name).toBe('question_semantic_review');
    value.seed({ ...value.record(), phase: 'review-completed', result: undefined, resultVersionId: undefined });
    value.llm.streamCompletion.mockClear(); value.createActivity.mockClear(); value.createActivity.mockRejectedValueOnce(new Error('Filesystem unavailable'));
    await expect(run(value)).rejects.toThrow('Filesystem unavailable'); expect(value.record().phase).toBe('review-completed');
    await run(value); expect(value.llm.streamCompletion).not.toHaveBeenCalled(); expect(value.createActivity).toHaveBeenCalledTimes(2);
    expect(value.createActivity.mock.calls[0][0]).toEqual(value.createActivity.mock.calls[1][0]);
  });
  test('post-review template digest and owned byte integrity are rechecked before materialization', async () => {
    const value = fixture(); value.resolveTemplate.mockResolvedValueOnce(plain(value.template)).mockResolvedValueOnce({ ...value.template, digest: 'b'.repeat(64) });
    await expect(run(value)).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY' });
    expect(value.createActivity).not.toHaveBeenCalled(); expect(value.record().phase).toBe('review-completed');
    expect(value.resolveTemplate).toHaveBeenNthCalledWith(2, templateId, { owner, quizId });
    const corrupt = fixture(); corrupt.resolveTemplate.mockResolvedValueOnce(plain(corrupt.template)).mockRejectedValueOnce(Object.assign(new Error('Byte checksum changed'), { code: 'H5P_MEDIA_INTEGRITY' }));
    await expect(run(corrupt)).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY' }); expect(corrupt.createActivity).not.toHaveBeenCalled();
  });
  test('the full multiline task stays in Question; the generated native title is plain and bounded at a Unicode boundary', async () => {
    const value = fixture(); value.draft.questionText = 'Source heading\n' + 'a'.repeat(240) + '🧠' + 'b'.repeat(600);
    const original = value.draft.questionText, result = await run(value), title = value.createActivity.mock.calls[0][0].title;
    expect(result.questionData.questionText).toBe(original); expect(title.length).toBeLessThanOrEqual(255); expect(title).not.toMatch(/[<>\u0000-\u001f]/);
    expect(Buffer.from(title, 'utf8').toString('utf8')).toBe(title);
  });
  test('malformed/foreign/raw-native patches fail before review or artifact creation', async () => {
    const value = fixture(); value.draft.content = { cardDescriptions: [{ cardId: 'foreign', description: 'Unsupported' }, value.draft.content.cardDescriptions[1]], image: { path: 'invented.png' } };
    await expect(run(value)).rejects.toThrow(); expect(value.llm.streamCompletion).toHaveBeenCalledTimes(1); expect(value.review).not.toHaveBeenCalled();
    expect(value.createActivity).not.toHaveBeenCalled(); expect(value.record().phase).toBe('failed');
  });
  test('a returned draft is durably saved even when cancellation arrives with the response, without buying review', async () => {
    const value = fixture(), controller = new AbortController();
    value.llm.streamCompletion.mockImplementation(async () => { controller.abort(); return { content: JSON.stringify(value.draft), model: 'draft-model', usage: value.draftUsage }; });
    await expect(run(value, { ...value.config, signal: controller.signal })).rejects.toThrow();
    expect(value.record().rawDraft).toBe(JSON.stringify(value.draft)); expect(value.record().draftResponse.tokenUsage).toEqual(value.draftUsage);
    expect(value.llm.streamCompletion).toHaveBeenCalledTimes(1); expect(value.review).not.toHaveBeenCalled(); expect(value.createActivity).not.toHaveBeenCalled();
  });
  test.each(['Change card descriptions.', 'Replace existing card explanations.', 'Add new card descriptions.', 'Do not replace images; update descriptions.', 'Never add cards. Update their text.', '不要修改图片，只修改卡片说明。'])('legitimate plain description/negation request is allowed: %s', request => {
    expect(memoryRequestChangesProtectedFields(request)).toBe(false);
  });
  test.each(['Replace images.', 'Add new cards.', 'Add 2 more cards.', 'Do not replace images but add cards.', 'Change the number of cards.', 'Generate audio.', '删除配对关系', '新增卡片'])('protected request is rejected before paid work: %s', async request => {
    const value = fixture(); await expect(run(value, { ...value.config, instructorPrompt: request })).rejects.toMatchObject({ code: 'H5P_MEDIA_REQUEST' });
    expect(value.llm.streamCompletion).not.toHaveBeenCalled(); expect(value.createActivity).not.toHaveBeenCalled();
  });
});
