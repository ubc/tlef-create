import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { createMemoryGameRegenerator, memoryGameQuestionFingerprint, cleanupMemoryGameRegenerationIntents } from '../../services/memoryGameRegenerationService.js';
import { createMemoryGameGenerator } from '../../services/memoryGameGenerationService.js';

const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012', questionId = '507f1f77bcf86cd799439013';
const baseId = '507f1f77bcf86cd799439014', templateId = '507f1f77bcf86cd799439015', resultId = '507f1f77bcf86cd799439016';
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const matches = (row, filter) => Object.entries(filter).every(([key, value]) => String(row[key]) === String(value));
function store() {
  const rows = [];
  const Model = { init: jest.fn(async () => {}),
    findOne: jest.fn(async filter => clone(rows.find(row => matches(row, filter)) || null)),
    create: jest.fn(async fields => {
      if (rows.some(row => matches(row, Object.fromEntries(['owner', 'quiz', 'question', 'requestId'].filter(key => fields[key] !== undefined).map(key => [key, fields[key]])))))
        throw Object.assign(new Error('Duplicate'), { code: 11000 });
      const row = { ...clone(fields), _id: `row-${rows.length + 1}` }; rows.push(row); return clone(row);
    }),
    findOneAndUpdate: jest.fn(async (filter, update) => { const row = rows.find(row => matches(row, filter)); if (!row) return null; Object.assign(row, clone(update.$set)); return clone(row); }),
    updateOne: jest.fn(async (filter, update) => { const row = rows.find(row => matches(row, filter)); if (!row) return { matchedCount: 0 }; Object.assign(row, clone(update.$set)); return { matchedCount: 1 }; }),
    deleteMany: jest.fn(async filter => { const removed = rows.filter(row => matches(row, filter)); removed.forEach(row => rows.splice(rows.indexOf(row), 1)); return { deletedCount: removed.length }; }) };
  return { rows, Model };
}
function fixture() {
  const ledger = store(), receipts = store();
  let question = { _id: questionId, createdBy: owner, quiz: quizId, type: 'memory-game', difficulty: 'easy', order: 0, reviewStatus: 'pending',
    questionText: 'Match the teacher-selected source cards.', explanation: 'Read the evidence after matching.', correctAnswer: null,
    content: { nativeActivityVersionId: baseId }, generationMetadata: { instructorPrompt: 'Use selected evidence.', sourceReferences: [] }, editHistory: [] };
  const template = { id: templateId, digest: 'a'.repeat(64), library: 'H5P.MemoryGame 1.3', title: 'Teacher media',
    cards: [{ id: 'opaque-1', description: 'Teacher first' }, { id: 'opaque-2', description: 'Teacher second' }], parameters: { cards: [] } };
  const versions = new Map([[baseId, { id: baseId, templateVersionId: templateId, library: 'H5P.MemoryGame 1.3' }], [resultId, { id: resultId, templateVersionId: templateId, library: 'H5P.MemoryGame 1.3' }]]);
  const resolveTemplate = jest.fn(async (id, scope) => {
    if (id !== templateId || scope.owner !== owner || scope.quizId !== quizId) throw Object.assign(new Error('Not owned'), { status: 404 }); return clone(template);
  });
  const resolveActivity = jest.fn(async (id, scope) => {
    if (scope.owner !== owner || scope.quizId !== quizId || !versions.has(id)) throw Object.assign(new Error('Not owned'), { status: 404 }); return clone(versions.get(id));
  });
  const sources = [{ content: 'Energy drives motion.', metadata: { materialId: baseId, materialName: 'Course.pdf', sourceFile: 'Course.pdf',
    chunkIndex: 2, pageNumber: 3, pageStart: 3, pageEnd: 3, section: 'Energy', sectionId: 'energy', relevanceScore: 0.9 } }];
  const references = sources.map(chunk => ({ ...chunk.metadata, excerpt: chunk.content }));
  const draft = { questionText: 'Match the existing cards and read the energy notes.', explanation: 'The source describes energy and motion.',
    content: { cardDescriptions: [{ cardId: 'opaque-1', description: 'Energy drives motion.' }, { cardId: 'opaque-2', description: 'The source describes energy and motion.' }] } };
  const verdict = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
    followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };
  const llm = { resolveUserLLMConfig: jest.fn(async () => ({ model: 'configured-model' })),
    streamCompletion: jest.fn(async options => ({ content: JSON.stringify(options.jsonSchema?.name === 'memory_game_descriptions' ? draft : verdict), model: 'configured-model',
      usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 } })) };
  const createActivity = jest.fn(async () => ({ id: resultId, templateVersionId: templateId, library: 'H5P.MemoryGame 1.3' }));
  const generate = createMemoryGameGenerator({ Model: receipts.Model, resolveTemplate, resolveActivity, createActivity, pending: new Map() });
  const deps = { Model: ledger.Model, pending: new Map(), resolveTemplate, resolveActivity,
    readQuestion: jest.fn(async () => clone(question)),
    prepareContext: jest.fn(async ({ question: original, customPrompt }) => ({
      teachingInstructions: `${original.generationMetadata.instructorPrompt}\n\n${customPrompt}`, usesCustomPromptOnly: false,
      sourceReferences: references, generatedFrom: [baseId],
      questionConfig: { userId: owner, quizId, questionId, questionType: 'memory-game', requestId: 'ignored-wrong-id',
        nativeTemplateVersionId: 'ignored-wrong-template', learningObjective: 'Explain energy.', relevantContent: sources, difficulty: 'moderate',
        courseContext: 'Question regeneration', customPrompt: `${original.generationMetadata.instructorPrompt}\n\n${customPrompt}`,
        previousQuestions: [{ questionText: original.questionText }], llmConfig: { secret: 'not-persisted' }, headers: { cookie: 'not-persisted' } } })),
    generateQuestion: jest.fn(config => generate({ questionConfig: config, llmService: llm })),
    preparePublication: jest.fn(async ({ question: original, questionData, context }) => {
      const fields = { questionText: questionData.questionText, content: questionData.content, correctAnswer: null, explanation: questionData.explanation,
        generationMetadata: { ...original.generationMetadata, ...questionData.generationMetadata, instructorPrompt: context.teachingInstructions,
          sourceReferences: context.sourceReferences, generatedFrom: context.generatedFrom } };
      const edit = { _id: 'edit-one', editedBy: owner, editedAt: '2026-10-14T00:00:00.000Z', changes: 'AI regeneration with LLM',
        previousVersion: { questionText: original.questionText, content: original.content, correctAnswer: null } };
      return { fields, edit, fingerprint: memoryGameQuestionFingerprint({ ...original, ...fields, editHistory: [...original.editHistory, edit] }) };
    }),
    publishQuestion: jest.fn(async ({ baseFingerprint, publication }) => {
      if (memoryGameQuestionFingerprint(question) !== baseFingerprint) throw Object.assign(new Error('Changed'), { status: 409 });
      question = { ...question, ...clone(publication.fields), editHistory: [...question.editHistory, clone(publication.edit)] };
    }), onPublished: jest.fn(async () => {}) };
  const run = createMemoryGameRegenerator(deps);
  return { ledger, receipts, llm, deps, run, sources, versions, createActivity,
    get question() { return question; }, set question(value) { question = value; },
    input: (change = {}) => ({ question: clone(question), owner, quizId, requestId: 'regeneration-request-123456', customPrompt: 'Revise source-grounded descriptions.', ...change }) };
}

describe('Memory Game manual regeneration durable intent', () => {
  test('success and identical replay use one actual draft/review/result and never rebuild the changed prompt or stem', async () => {
    const f = fixture(), input = f.input(); const result = await f.run(input); const saved = clone(f.question);
    expect(result.content).toEqual({ nativeActivityVersionId: resultId });
    const replay = await f.run(f.input()); expect(replay).toEqual(saved);
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
    expect(f.deps.prepareContext).toHaveBeenCalledTimes(1); expect(f.deps.generateQuestion).toHaveBeenCalledTimes(1);
    expect(f.deps.publishQuestion).toHaveBeenCalledTimes(1); expect(f.deps.onPublished).toHaveBeenCalledTimes(1);
    expect(f.ledger.rows[0].context.questionConfig.previousQuestions).toEqual([{ questionText: input.question.questionText }]);
    expect(f.ledger.rows[0].context.questionConfig).not.toHaveProperty('llmConfig'); expect(f.ledger.rows[0].context.questionConfig).not.toHaveProperty('headers');
    expect(replay.generationMetadata.sourceReferences[0]).toMatchObject({ materialId: baseId, pageNumber: 3, chunkIndex: 2, excerpt: 'Energy drives motion.', sectionId: 'energy' });
  });
  test('concurrent identical requests share one generation and one publication', async () => {
    const f = fixture(); const results = await Promise.all([f.run(f.input()), f.run(f.input())]);
    expect(results[0]).toEqual(results[1]); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
    expect(f.createActivity).toHaveBeenCalledTimes(1); expect(f.deps.publishQuestion).toHaveBeenCalledTimes(1);
  });
  test('same ID with changed instructions conflicts before rebuilding evidence or buying a call', async () => {
    const f = fixture(); await f.run(f.input());
    await expect(f.run(f.input({ customPrompt: 'Use a different source fact.' }))).rejects.toMatchObject({ status: 409, code: 'H5P_MEDIA_OPERATION_CONFLICT' });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.deps.prepareContext).toHaveBeenCalledTimes(1);
  });
  test('successfully saved Question resumes a failed intent finalization without another edit or model call', async () => {
    const f = fixture(), update = f.ledger.Model.findOneAndUpdate.getMockImplementation(); let failFinalize = true;
    f.ledger.Model.findOneAndUpdate.mockImplementation(async (filter, change, options) => {
      if (change.$set.phase === 'completed' && failFinalize) { failFinalize = false; throw new Error('Receipt finalize interrupted'); }
      return update(filter, change, options);
    });
    await expect(f.run(f.input())).rejects.toThrow('finalize interrupted'); const saved = clone(f.question);
    expect(f.ledger.rows[0].phase).toBe('result-ready'); expect(saved.content.nativeActivityVersionId).toBe(resultId);
    expect(await f.run(f.input())).toEqual(saved); expect(f.ledger.rows[0].phase).toBe('completed');
    expect(f.deps.publishQuestion).toHaveBeenCalledTimes(1); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  });
  test('a save whose confirmation throws resumes from the exact result fingerprint', async () => {
    const f = fixture(), publish = f.deps.publishQuestion.getMockImplementation(); let first = true;
    f.deps.publishQuestion.mockImplementation(async args => { await publish(args); if (first) { first = false; throw new Error('Save confirmation interrupted'); } });
    await expect(f.run(f.input())).rejects.toThrow('confirmation interrupted'); const saved = clone(f.question);
    expect(await f.run(f.input())).toEqual(saved); expect(f.deps.publishQuestion).toHaveBeenCalledTimes(1);
    expect(f.createActivity).toHaveBeenCalledTimes(1); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  });
  test('known completed paid receipt resumes after the result-ready ledger write failed using frozen context', async () => {
    const f = fixture(), update = f.ledger.Model.findOneAndUpdate.getMockImplementation(); let failed = false;
    f.ledger.Model.findOneAndUpdate.mockImplementation(async (filter, change, options) => {
      if (change.$set.phase === 'result-ready' && !failed) { failed = true; throw new Error('Result-ready interrupted'); }
      return update(filter, change, options);
    });
    await expect(f.run(f.input())).rejects.toThrow('Result-ready interrupted');
    f.sources[0].content = 'A subsequently changed inventory must not replace the original operation.';
    await f.run(f.input()); expect(f.deps.prepareContext).toHaveBeenCalledTimes(1);
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
    expect(f.deps.generateQuestion).toHaveBeenLastCalledWith(expect.objectContaining({ relevantContent: [expect.objectContaining({ content: 'Energy drives motion.' })] }));
  });
  test('unknown in-flight paid phase fails closed on replay without a repeated purchase', async () => {
    const f = fixture(); f.llm.streamCompletion.mockRejectedValue(new Error('Unknown network outcome'));
    await expect(f.run(f.input())).rejects.toThrow('Unknown network outcome');
    await expect(f.run(f.input())).rejects.toMatchObject({ code: 'H5P_MEDIA_OUTCOME_UNCERTAIN', status: 409 });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(1); expect(f.deps.publishQuestion).not.toHaveBeenCalled();
  });
  test.each(['questionText', 'explanation', 'private-version', 'same-content-edit', 'reviewStatus'])('a later teacher %s change blocks old replay and is preserved', async field => {
    const f = fixture(); await f.run(f.input());
    if (field === 'private-version') f.question.content = { nativeActivityVersionId: baseId };
    else if (field === 'same-content-edit') f.question.editHistory.push({ changes: 'Manual update', editedAt: '2026-10-14T01:00:00.000Z' });
    else f.question[field] = field === 'reviewStatus' ? 'approved' : 'Later teacher change';
    const later = clone(f.question);
    await expect(f.run(f.input())).rejects.toMatchObject({ status: 409 }); expect(f.question).toEqual(later);
    expect(f.deps.publishQuestion).toHaveBeenCalledTimes(1); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  });
  test('editing while a paid request runs keeps the later edit and rejects publication', async () => {
    const f = fixture(), invoke = f.deps.generateQuestion.getMockImplementation();
    f.deps.generateQuestion.mockImplementation(async config => { const result = await invoke(config); f.question.questionText = 'Teacher edited during generation.'; return result; });
    await expect(f.run(f.input())).rejects.toMatchObject({ status: 409 });
    expect(f.question.questionText).toBe('Teacher edited during generation.'); expect(f.deps.publishQuestion).not.toHaveBeenCalled();
  });
  test.each([{ owner: templateId }, { quizId: templateId }, { question: { _id: templateId } }])('scope cannot read or replay another owned operation: %j', async change => {
    const f = fixture(); await f.run(f.input()); const first = clone(f.ledger.rows[0]);
    await expect(f.run(f.input(change))).rejects.toMatchObject({ status: 404 });
    expect(f.ledger.rows).toEqual([first]); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  });
  test('result version ownership and immutable origin are rechecked on completed replay', async () => {
    const f = fixture(); await f.run(f.input()); f.versions.set(resultId, { id: resultId, templateVersionId: baseId, library: 'H5P.MemoryGame 1.3' });
    await expect(f.run(f.input())).rejects.toMatchObject({ status: 409 }); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  });
  test.each([{}, { customPrompt: { text: 'Do not persist body objects' } }, { customPrompt: '\uD800' }, { requestId: 'short' }])('invalid request rejected without a ledger or call: %j', async change => {
    const f = fixture(); const input = f.input(change); if (!Object.keys(change).length) input.owner = '';
    await expect(f.run(input)).rejects.toMatchObject({ status: 400 }); expect(f.ledger.rows).toHaveLength(0); expect(f.llm.streamCompletion).not.toHaveBeenCalled();
  });
  test('cleanup removes only this owner and learning object', async () => {
    const f = fixture(); await f.run(f.input()); f.ledger.rows.push({ ...clone(f.ledger.rows[0]), _id: 'other', quiz: baseId });
    await cleanupMemoryGameRegenerationIntents({ owner, quizId, Model: f.ledger.Model });
    expect(f.ledger.rows).toHaveLength(1); expect(f.ledger.rows[0].quiz).toBe(baseId);
    await expect(cleanupMemoryGameRegenerationIntents({ owner, quizId: '', Model: f.ledger.Model })).rejects.toMatchObject({ status: 400 });
  });
});
