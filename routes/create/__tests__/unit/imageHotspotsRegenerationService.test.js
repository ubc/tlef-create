import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { createMemoryGameRegenerator, memoryGameQuestionFingerprint } from '../../services/memoryGameRegenerationService.js';
import { stripImageHotspotsProtectedComparison } from '../../services/ownedMediaPolicies/imageHotspotsOwnedTemplatePolicy.js';
import { clone, operationModel, imageHotspotsGenerationFixture, owner, quizId, questionId, verdict } from '../fixtures/imageHotspotsGenerationFixture.js';

const fixtures = [];
afterEach(async () => { await Promise.all(fixtures.splice(0).map(f => f.dispose())); });
async function fixture() {
  const g = await imageHotspotsGenerationFixture(); fixtures.push(g);
  const ledger = operationModel();
  let question = { _id: questionId, createdBy: owner, quiz: quizId, type: 'image-hotspots', difficulty: 'easy', order: 0, reviewStatus: 'pending',
    questionText: 'Read the teacher-selected source notes.', explanation: 'Explore source energy alongside the teacher images.', correctAnswer: null,
    content: { nativeActivityVersionId: g.template.id }, generationMetadata: { instructorPrompt: 'Use the selected course evidence.', sourceReferences: [] }, editHistory: [] };
  const references = g.evidence.map(chunk => ({ ...clone(chunk.metadata), excerpt: chunk.content }));
  let publicationCount = 0;
  const deps = { type: 'image-hotspots', Model: ledger.Model, pending: new Map(), resolveActivity: g.resolveActivity, resolveTemplate: g.resolveTemplate,
    readQuestion: jest.fn(async () => clone(question)),
    prepareContext: jest.fn(async ({ question: original, customPrompt }) => ({
      teachingInstructions: `${original.generationMetadata.instructorPrompt}\n\n${customPrompt}`, usesCustomPromptOnly: false,
      sourceReferences: clone(references), generatedFrom: g.evidence.map(chunk => chunk.metadata.materialId),
      questionConfig: { userId: owner, quizId, questionId, questionType: 'image-hotspots', requestId: 'untrusted-context-request',
        nativeTemplateVersionId: 'untrusted-context-template', learningObjective: 'Explain source energy and sugar.', relevantContent: clone(g.evidence),
        difficulty: 'easy', courseContext: 'Selected source reading', customPrompt: `${original.generationMetadata.instructorPrompt}\n\n${customPrompt}`,
        previousQuestions: [{ type: original.type, questionText: original.questionText }],
        llmConfig: { untrusted: 'exclude-from-ledger' }, headers: { untrusted: 'exclude-from-ledger' }, otherBodyFields: 'exclude-from-ledger' }
    })),
    generateQuestion: jest.fn(config => g.generator({ questionConfig: config, llmService: g.llm })),
    preparePublication: jest.fn(async ({ question: original, questionData, context }) => {
      const fields = { questionText: questionData.questionText, content: questionData.content, correctAnswer: null, explanation: questionData.explanation,
        generationMetadata: { ...original.generationMetadata, ...questionData.generationMetadata, instructorPrompt: context.teachingInstructions,
          sourceReferences: context.sourceReferences, generatedFrom: context.generatedFrom } };
      const edit = { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', editedBy: owner, editedAt: '2026-10-14T00:00:00.000Z', changes: 'AI reading revision',
        previousVersion: { questionText: original.questionText, content: original.content, correctAnswer: null } };
      return { fields, edit, fingerprint: memoryGameQuestionFingerprint({ ...original, ...fields, editHistory: [...original.editHistory, edit] }) };
    }),
    publishQuestion: jest.fn(async ({ baseFingerprint, publication }) => {
      if (memoryGameQuestionFingerprint(question) !== baseFingerprint) throw Object.assign(new Error('Teacher changed current question'), { status: 409 });
      publicationCount++;
      question = { ...question, ...clone(publication.fields), editHistory: [...question.editHistory, clone(publication.edit)] };
    }), onPublished: jest.fn(async () => {}) };
  const run = createMemoryGameRegenerator(deps);
  return { ...g, ledger, references, deps, regenerate: run,
    get question() { return question; }, set question(value) { question = value; },
    get publicationCount() { return publicationCount; },
    input: (change = {}) => ({ owner, quizId, question: clone(question), requestId: 'hotspots-regeneration-123456',
      customPrompt: 'Revise existing popup reading text. Do not change images or coordinates.', ...change }) };
}

describe('Image Hotspots manual regeneration through the typed shared durable intent factory', () => {
  test('concurrent success and replay use one draft/review/private result/publication with original context, evidence and every known usage count', async () => {
    const f = await fixture(), input = f.input();
    const [first, joined] = await Promise.all([f.regenerate(input), f.regenerate(input)]);
    expect(joined).toEqual(first); const saved = clone(f.question);
    f.evidence[0].content = 'Later mutable source text must not rebuild the completed operation.';
    f.source.parameters.hotspots.reverse(); f.source.parameters.hotspots[0].position.x = 15; f.files.clear(); f.readContent.mockRejectedValue(new Error('Mutable source removed'));
    expect(await f.regenerate(f.input())).toEqual(saved);
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
    expect(f.deps.prepareContext).toHaveBeenCalledTimes(1); expect(f.deps.generateQuestion).toHaveBeenCalledTimes(1);
    expect(f.deps.publishQuestion).toHaveBeenCalledTimes(1); expect(f.publicationCount).toBe(1); expect(f.versions).toHaveLength(2);
    const context = f.ledger.rows[0].context;
    expect(context.questionConfig).toMatchObject({ questionType: 'image-hotspots', requestId: input.requestId, questionId,
      userId: owner, quizId, nativeTemplateVersionId: f.template.id, previousQuestions: [{ type: 'image-hotspots', questionText: input.question.questionText }] });
    expect(context.questionConfig).not.toHaveProperty('llmConfig'); expect(context.questionConfig).not.toHaveProperty('headers');
    expect(context.questionConfig).not.toHaveProperty('otherBodyFields');
    expect(first.generationMetadata.sourceReferences).toEqual(f.references);
    expect(first.generationMetadata.generatedFrom).toEqual(['777777777777777777777777']);
    expect(first.generationMetadata.usage).toEqual({ promptTokens: 140, completionTokens: 32, totalTokens: 172,
      cachedTokens: 14, cacheWriteTokens: 3, reasoningTokens: 8 });
    expect(first.content).toEqual({ nativeActivityVersionId: f.ledger.rows[0].resultVersionId }); expect(first.correctAnswer).toBeNull();
    const result = await f.privateStore.resolveMediaActivityVersion(first.content.nativeActivityVersionId, { owner, quizId });
    expect(stripImageHotspotsProtectedComparison(result.parameters)).toEqual(stripImageHotspotsProtectedComparison(f.template.parameters));
    for (const asset of result.assets) expect(result.files.get(asset.path)).toEqual(f.teacher.images.get(asset.path));
    expect(first.editHistory).toHaveLength(1); expect(f.ledger.rows[0].phase).toBe('completed');
  });

  test('identical request ID with changed client intent returns 409 before context rebuild or paid work', async () => {
    const f = await fixture(); await f.regenerate(f.input()); const saved = clone(f.question);
    for (const customPrompt of ['Different reading note.', `${f.input().customPrompt} `]) {
      await expect(f.regenerate(f.input({ customPrompt }))).rejects.toMatchObject({ code: 'H5P_MEDIA_OPERATION_CONFLICT', status: 409 });
    }
    expect(f.question).toEqual(saved); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
    expect(f.deps.prepareContext).toHaveBeenCalledTimes(1); expect(f.deps.generateQuestion).toHaveBeenCalledTimes(1);
  });

  test('paid result survives failed ledger write and resumes with original frozen source/ref context, not rebuilt mutable RAG', async () => {
    const f = await fixture(), update = f.ledger.Model.findOneAndUpdate.getMockImplementation(); let fail = true;
    f.ledger.Model.findOneAndUpdate.mockImplementation(async (filter, change, options) => {
      if (change.$set.phase === 'result-ready' && fail) { fail = false; throw new Error('Result-ready write interrupted'); }
      return update(filter, change, options);
    });
    await expect(f.regenerate(f.input())).rejects.toThrow('Result-ready write interrupted');
    expect(f.ledger.rows[0].phase).toBe('prepared'); expect(f.receipts.rows[0].phase).toBe('completed');
    f.evidence[0].content = 'A conflicting later source.'; f.evidence[0].metadata.materialId = '999999999999999999999999';
    f.references[0].excerpt = 'A conflicting later excerpt.';
    await f.regenerate(f.input());
    expect(f.deps.prepareContext).toHaveBeenCalledTimes(1); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
    expect(f.createActivity).toHaveBeenCalledTimes(1); expect(f.publicationCount).toBe(1);
    expect(f.deps.generateQuestion).toHaveBeenLastCalledWith(expect.objectContaining({ relevantContent: [expect.objectContaining({ content: 'SOURCEONLY: Energy drives motion. Sugar stores energy.' })] }));
    expect(f.question.generationMetadata.sourceReferences[0]).toMatchObject({ materialId: '777777777777777777777777',
      excerpt: 'SOURCEONLY: Energy drives motion. Sugar stores energy.', chunkIndex: 2, pageNumber: 3, pageStart: 3, pageEnd: 3, sectionId: 'source-energy' });
  });

  test.each(['save-confirmation', 'receipt-finalization'])('%s interruption after publication retries only confirmation, never generation or a second saved edit', async interruption => {
    const f = await fixture();
    if (interruption === 'save-confirmation') {
      const publish = f.deps.publishQuestion.getMockImplementation(); let first = true;
      f.deps.publishQuestion.mockImplementation(async context => { await publish(context); if (first) { first = false; throw new Error('Publication confirmation interrupted'); } });
    } else {
      const update = f.ledger.Model.findOneAndUpdate.getMockImplementation(); let first = true;
      f.ledger.Model.findOneAndUpdate.mockImplementation(async (filter, change, options) => {
        if (change.$set.phase === 'completed' && first) { first = false; throw new Error('Publication finalization interrupted'); }
        return update(filter, change, options);
      });
    }
    await expect(f.regenerate(f.input())).rejects.toThrow('interrupted'); const saved = clone(f.question);
    expect(f.ledger.rows[0].phase).toBe('result-ready'); expect(saved.editHistory).toHaveLength(1);
    expect(await f.regenerate(f.input())).toEqual(saved); expect(await f.regenerate(f.input())).toEqual(saved);
    expect(f.deps.prepareContext).toHaveBeenCalledTimes(1); expect(f.deps.generateQuestion).toHaveBeenCalledTimes(1);
    expect(f.deps.publishQuestion).toHaveBeenCalledTimes(1); expect(f.publicationCount).toBe(1);
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
  });

  test('a publication that failed before saving resumes exactly one actual saved edit with no new model or private version', async () => {
    const f = await fixture(); f.deps.publishQuestion.mockRejectedValueOnce(new Error('Question write failed before commit'));
    await expect(f.regenerate(f.input())).rejects.toThrow('before commit'); expect(f.publicationCount).toBe(0);
    const result = await f.regenerate(f.input());
    expect(result.editHistory).toHaveLength(1); expect(f.publicationCount).toBe(1); expect(f.deps.publishQuestion).toHaveBeenCalledTimes(2);
    expect(f.deps.generateQuestion).toHaveBeenCalledTimes(1); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
  });

  test('a teacher edit during semantic review wins the publication CAS and cannot be overwritten or trigger a paid replay', async () => {
    const f = await fixture(), review = f.review.getMockImplementation(); let later;
    f.review.mockImplementation(async context => {
      const checked = await review(context);
      f.question.questionText = 'Teacher edited this reading while AI review was in progress.';
      later = clone(f.question); return checked;
    });
    await expect(f.regenerate(f.input())).rejects.toMatchObject({ status: 409 });
    expect(f.question).toEqual(later); expect(f.publicationCount).toBe(0); expect(f.deps.publishQuestion).not.toHaveBeenCalled();
    expect(f.receipts.rows[0].phase).toBe('completed'); expect(f.ledger.rows[0].phase).toBe('prepared');
    expect(f.versions).toHaveLength(2); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
    await expect(f.regenerate(f.input())).rejects.toMatchObject({ status: 409 });
    expect(f.question).toEqual(later); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.deps.prepareContext).toHaveBeenCalledTimes(1);
  });

  test.each(['task', 'explanation', 'private-binding', 'edit-history', 'review-status'])('later teacher %s change blocks old success replay and preserves the edit', async field => {
    const f = await fixture(); await f.regenerate(f.input());
    if (field === 'task') f.question.questionText = 'A later teacher reading task.';
    if (field === 'explanation') f.question.explanation = 'A later teacher note.';
    if (field === 'private-binding') f.question.content = { nativeActivityVersionId: f.template.id };
    if (field === 'edit-history') f.question.editHistory.push({ changes: 'Manual teacher edit', editedAt: '2026-10-14T01:00:00.000Z' });
    if (field === 'review-status') f.question.reviewStatus = 'approved';
    const later = clone(f.question);
    await expect(f.regenerate(f.input())).rejects.toMatchObject({ status: 409 });
    expect(f.question).toEqual(later); expect(f.publicationCount).toBe(1); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  });

  test.each(['question-type', 'memory-game', 'agamotto'])('different current %s is denied before context/generation/payment', async field => {
    const f = await fixture();
    if (field === 'question-type') f.question.type = 'memory-game';
    else {
      const wrong = await f.pin({ type: field, contentId: field === 'memory-game' ? 'teacher-memory' : 'teacher-agamotto', requestId: `regenerate-other-${field}` });
      f.question.content = { nativeActivityVersionId: wrong.id };
    }
    await expect(f.regenerate(f.input())).rejects.toMatchObject({ status: 404 });
    expect(f.deps.prepareContext).not.toHaveBeenCalled(); expect(f.deps.generateQuestion).not.toHaveBeenCalled();
    expect(f.llm.streamCompletion).not.toHaveBeenCalled(); expect(f.ledger.rows).toHaveLength(0); expect(f.publicationCount).toBe(0);
  });

  test.each([undefined, 'H5P.ImageHotspots 1.9', 'H5P.ImageHotspots 1.10.17'])('current private version requires exact supported library, rejecting %j before context or payment', async library => {
    const f = await fixture(); f.deps.resolveActivity.mockResolvedValue({ ...clone(f.template), library });
    await expect(f.regenerate(f.input())).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(f.deps.prepareContext).not.toHaveBeenCalled(); expect(f.deps.generateQuestion).not.toHaveBeenCalled();
    expect(f.llm.streamCompletion).not.toHaveBeenCalled(); expect(f.ledger.rows).toHaveLength(0);
  });

  test.each(['missing', 'memory-game', 'agamotto'])('%s origin-template library is refused before context or paid work', async kind => {
    const f = await fixture(); let wrong;
    if (kind === 'missing') wrong = { ...clone(f.template), library: undefined };
    else wrong = await f.pin({ type: kind, contentId: kind === 'memory-game' ? 'teacher-memory' : 'teacher-agamotto', requestId: `wrong-origin-${kind}` });
    f.deps.resolveTemplate.mockResolvedValueOnce(wrong);
    const original = clone(f.question);
    await expect(f.regenerate(f.input())).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(f.question).toEqual(original); expect(f.deps.prepareContext).not.toHaveBeenCalled(); expect(f.deps.generateQuestion).not.toHaveBeenCalled();
    expect(f.llm.streamCompletion).not.toHaveBeenCalled(); expect(f.ledger.rows).toHaveLength(0); expect(f.publicationCount).toBe(0);
  });

  test.each(['missing', 'memory-game', 'agamotto'])('%s regenerated result library cannot publish or repeat a known paid result', async kind => {
    const f = await fixture(), resolve = f.deps.resolveActivity.getMockImplementation(); let wrong;
    if (kind !== 'missing') wrong = await f.pin({ type: kind, contentId: kind === 'memory-game' ? 'teacher-memory' : 'teacher-agamotto', requestId: `wrong-result-${kind}` });
    f.deps.resolveActivity.mockImplementation(async (id, scope) => {
      const version = await resolve(id, scope);
      return id === f.template.id ? version : kind === 'missing' ? { ...version, library: undefined } : wrong;
    });
    const original = clone(f.question), input = f.input();
    await expect(f.regenerate(input)).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(f.question).toEqual(original); expect(f.deps.publishQuestion).not.toHaveBeenCalled(); expect(f.publicationCount).toBe(0);
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
    expect(f.receipts.rows[0].phase).toBe('completed'); expect(f.ledger.rows[0].phase).toBe('prepared');
    await expect(f.regenerate(input)).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1); expect(f.deps.prepareContext).toHaveBeenCalledTimes(1);
  });

  test('changing current Question type after completion denies replay without restoring the old activity', async () => {
    const f = await fixture(); await f.regenerate(f.input()); f.question.type = 'memory-game'; const later = clone(f.question);
    await expect(f.regenerate(f.input())).rejects.toMatchObject({ code: 'H5P_MEDIA_REGENERATION_SCOPE', status: 404 });
    expect(f.question).toEqual(later); expect(f.publicationCount).toBe(1); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  });

  test.each([{ owner: '222222222222222222222222' }, { quizId: '444444444444444444444444' }, { question: { _id: '888888888888888888888888' } }])('scope cannot read or replay another operation: %j', async change => {
    const f = await fixture(); await f.regenerate(f.input()); const ledger = clone(f.ledger.rows), saved = clone(f.question);
    await expect(f.regenerate(f.input(change))).rejects.toMatchObject({ status: 404 });
    expect(f.ledger.rows).toEqual(ledger); expect(f.question).toEqual(saved); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  });

  test('known bad review remains failed across regeneration replay, with no publication/artifact and no repeated review', async () => {
    const f = await fixture(); f.llm.streamCompletion.mockImplementation(async options => ({ content: JSON.stringify(
      options.jsonSchema.name === 'question_semantic_review' ? { ...verdict, evidenceIsSufficient: false, issues: ['Unsupported source reading.'] } : f.draft) }));
    await expect(f.regenerate(f.input())).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW' });
    await expect(f.regenerate(f.input())).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', status: 422 });
    expect(f.deps.prepareContext).toHaveBeenCalledTimes(1); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
    expect(f.publicationCount).toBe(0); expect(f.versions).toHaveLength(1); expect(f.ledger.rows[0].phase).toBe('prepared');
  });

  test('unknown paid outcome stays frozen and fails closed without rebuilding source context or rebuying', async () => {
    const f = await fixture(); f.llm.streamCompletion.mockRejectedValue(new Error('Unknown provider outcome'));
    await expect(f.regenerate(f.input())).rejects.toThrow('Unknown provider outcome');
    f.evidence[0].content = 'Changed after interruption';
    await expect(f.regenerate(f.input())).rejects.toMatchObject({ code: 'H5P_MEDIA_OUTCOME_UNCERTAIN', status: 409 });
    expect(f.deps.prepareContext).toHaveBeenCalledTimes(1); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(1);
    expect(f.publicationCount).toBe(0); expect(f.versions).toHaveLength(1);
  });
});
