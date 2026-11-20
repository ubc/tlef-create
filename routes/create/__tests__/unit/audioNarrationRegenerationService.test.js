import { describe, expect, jest, test } from '@jest/globals';
import { createHash } from 'node:crypto';
import { createAudioNarrationRegenerator, audioNarrationQuestionFingerprint } from '../../services/audioNarrationRegenerationService.js';
import Model from '../../models/AudioNarrationRegenerationIntent.js';

const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012', questionId = '507f1f77bcf86cd799439013';
const materialId = '507f1f77bcf86cd799439014', objectiveId = '507f1f77bcf86cd799439015';
const oldAudio = 'a'.repeat(32), newAudio = 'b'.repeat(32), generationId = 'c'.repeat(32), signature = 'd'.repeat(64);
const opening = 'This audio uses an AI-generated voice.\n\n';
const sha = value => createHash('sha256').update(value).digest('hex');
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const matches = (row, filter) => Object.entries(filter).every(([key, value]) => String(row[key]) === String(value));
function store() {
  const rows = [];
  return { rows, Model: {
    createIndexes: jest.fn(async () => {}),
    findOne: jest.fn(async filter => clone(rows.find(row => matches(row, filter)) || null)),
    create: jest.fn(async fields => {
      if (rows.some(row => matches(row, Object.fromEntries(['owner', 'quiz', 'question', 'requestId'].map(key => [key, fields[key]]))))) {
        throw Object.assign(new Error('Duplicate intent'), { code: 11000 });
      }
      const row = { ...clone(fields), _id: 'intent-' + rows.length }; rows.push(row); return clone(row);
    }),
    findOneAndUpdate: jest.fn(async (filter, update) => {
      const row = rows.find(row => matches(row, filter)); if (!row) return null;
      Object.assign(row, clone(update.$set)); return clone(row);
    })
  } };
}
function fixture() {
  const ledger = store(), sources = [{ materialId, materialName: '生态.pdf', sourceFile: '生态.pdf', chunkIndex: 3,
    pageNumber: 4, pageStart: 4, pageEnd: 5, excerpt: 'Energy flows through ecosystems. 能源🧠', relevanceScore: 0.91, section: 'Energy', sectionId: 'energy' }];
  let question = { _id: questionId, createdBy: owner, quiz: quizId, learningObjective: objectiveId,
    type: 'audio', difficulty: 'moderate', order: 1, reviewStatus: 'pending', questionText: 'Listen to the original resource.',
    content: { narrationText: opening + 'Original resource. 中文🧠', audioSynthesisReceiptId: oldAudio }, correctAnswer: null,
    explanation: 'Original notes.', generationMetadata: { generationPrompt: 'A course-domain generation prompt.', sourceReferences: sources, streamingGenerated: true }, editHistory: [] };
  let sourceCurrent = true, published = true, modelCalls = 0, speechCalls = 0, generated, completed;
  const assets = new Map([[oldAudio, question.content.narrationText]]);
  const reviewed = { success: true, questionData: { type: 'audio', difficulty: 'moderate', questionText: 'Listen to the ecosystem energy explanation.',
    content: { narrationText: opening + 'Energy flows through ecosystems. 中文 café🧠' }, correctAnswer: null,
    explanation: 'The source explains energy flow.', qualityReview: 'ai-semantic-reviewed', reviewSummary: { issues: [] },
    generationMetadata: { audioNarrationGenerationReceiptId: generationId, sourceContractSignature64: signature, usage: { totalTokens: 30 } } } };
  const deps = { Model: ledger.Model, pending: new Map(),
    readQuestion: jest.fn(async scope => published && scope.owner === owner && scope.quiz === quizId && scope.question === questionId ? clone(question) : null),
    readAudio: jest.fn(async query => {
      if (query.owner !== owner || query.scopeKind !== 'quiz' || query.scopeId !== quizId || !assets.has(query.receiptId)
        || sha(assets.get(query.receiptId)) !== query.scriptSHA256) throw Object.assign(new Error('Missing owned file'), { code: 'AUDIO_NARRATION_REGENERATION_ASSET', status: 422 });
      return { receiptId: query.receiptId, asset: { metadata: { scriptSHA256: query.scriptSHA256 } }, bytes: Buffer.from('private bytes must never enter the intent') };
    }),
    prepareContext: jest.fn(async ({ scope }) => ({ sourceContractSignature64: signature, baseQuestionRevision: 0, materialIds: [materialId], objectiveIds: [objectiveId],
      teachingInstructions: 'Explain ecosystem energy.', usesCustomPromptOnly: false, sourceReferences: sources,
      comparisonQuestions: [{ id: questionId, type: 'audio', questionText: 'Original resource.' }],
      questionConfig: { questionType: 'audio', learningObjective: 'Explain energy.', requiredLearningGoals: [{ id: objectiveId, text: 'Explain energy.' }],
        relevantContent: [{ content: sources[0].excerpt, metadata: { ...sources[0], authorization: 'never-store-this' } }],
        previousQuestions: [{ id: questionId, questionText: 'Original resource.' }], plannedTask: { sliceLabel: 'Energy', sliceKind: 'component' },
        customPrompt: 'Explain ecosystem energy.', difficulty: 'moderate', userId: scope.owner,
        llmConfig: { apiKey: 'never-store-this' }, headers: { authorization: 'never-store-this' }, audio: Buffer.from('never-store-this') } })),
    validateContext: jest.fn(async (context, { assertActive }) => { await assertActive(); return sourceCurrent && context.sourceContractSignature64 === signature; }),
    generateQuestion: jest.fn(async () => {
      // Trusted shared generator owns this durable phase. Unknown started calls
      // remain ineligible for dispatch; a completed checkpoint can be read again.
      if (generated === 'unknown') throw Object.assign(new Error('Check the existing generation operation'), { code: 'AUDIO_NARRATION_RECOVERY_REQUIRED', status: 409 });
      if (!generated) { modelCalls += 1; generated = clone(reviewed); }
      return clone(generated);
    }),
    validateDraft: jest.fn(async () => ({ plannedSliceValidation: { valid: true }, duplicateCheck: { novel: true, noveltyScore: 0.9 } })),
    finalizeNarration: jest.fn(async args => {
      const saved = { receiptId: generationId, sourceContractSignature64: signature, questionData: clone(reviewed.questionData) };
      if (!await args.guard(saved)) throw Object.assign(new Error('Guard refused'), { code: 'AUDIO_NARRATION_SOURCE_CHANGED', status: 409 });
      if (!completed) {
        speechCalls += 1; assets.set(newAudio, reviewed.questionData.content.narrationText);
        completed = { ...clone(reviewed), questionData: { ...clone(reviewed.questionData), content: { ...clone(reviewed.questionData.content), audioSynthesisReceiptId: newAudio } } };
      }
      if (!await args.guard(saved)) throw Object.assign(new Error('Guard refused after speech'), { code: 'AUDIO_NARRATION_SOURCE_CHANGED', status: 409 });
      return clone(completed);
    }),
    preparePublication: jest.fn(async ({ question: original, questionData, context, validation }) => {
      const fields = { questionText: questionData.questionText, content: questionData.content, correctAnswer: null, explanation: questionData.explanation,
        generationMetadata: { ...original.generationMetadata, ...questionData.generationMetadata, sourceReferences: context.sourceReferences,
          generatedFrom: context.generatedFrom, plannedSliceValidation: validation.plannedSliceValidation, duplicateCheck: validation.duplicateCheck } };
      const edit = { _id: materialId, editedBy: owner, editedAt: '2026-10-16T00:00:00.000Z', changes: 'AI Audio regeneration',
        previousVersion: { questionText: original.questionText, content: original.content, correctAnswer: null } };
      return { fields, edit, fingerprint: audioNarrationQuestionFingerprint({ ...original, ...fields, editHistory: [...original.editHistory, edit] }) };
    }),
    publishQuestion: jest.fn(async ({ baseFingerprint, publication, guard }) => {
      await guard();
      if (audioNarrationQuestionFingerprint(question) !== baseFingerprint) throw Object.assign(new Error('Concurrent edit'), { status: 409 });
      question = { ...question, ...clone(publication.fields), editHistory: [...question.editHistory, clone(publication.edit)] };
      sourceCurrent = false; // An ordinary Question.save advances quiz.questionRevision.
    }),
    onPublished: jest.fn(async () => {}) };
  return { ledger, deps, assets, reviewed, run: createAudioNarrationRegenerator(deps),
    get question() { return question; }, set question(value) { question = value; },
    get modelCalls() { return modelCalls; }, get speechCalls() { return speechCalls; },
    set sourceCurrent(value) { sourceCurrent = value; }, set published(value) { published = value; },
    set generated(value) { generated = value; },
    input: change => ({ question: clone(question), owner, quizId, requestId: 'audio-regeneration-123456', customPrompt: 'Revise the source narration.', ...change }) };
}

describe('Audio normal regeneration intent', () => {
  test('has a separate unique index and explicitly verifies it before the original owned file or model', async () => {
    expect(Model.schema.indexes()).toContainEqual([{ owner: 1, quiz: 1, question: 1, requestId: 1 }, { unique: true, background: true }]);
    const f = fixture(); f.ledger.Model.createIndexes.mockRejectedValue(new Error('Index unavailable'));
    await expect(f.run(f.input())).rejects.toMatchObject({ code: 'AUDIO_NARRATION_REGENERATION_STORAGE', status: 503 });
    expect(f.deps.readAudio).not.toHaveBeenCalled(); expect(f.modelCalls).toBe(0);
  });
  test('success and exact replay keep one draft, one speech purchase, one edit and complete source references', async () => {
    const f = fixture(); const first = await f.run(f.input()); const sourceChecks = f.deps.validateContext.mock.calls.length;
    expect(await f.run(f.input())).toEqual(first);
    expect(f.modelCalls).toBe(1); expect(f.speechCalls).toBe(1); expect(f.deps.publishQuestion).toHaveBeenCalledTimes(1);
    expect(f.deps.onPublished).toHaveBeenCalledTimes(1); expect(f.deps.prepareContext).toHaveBeenCalledTimes(1);
    expect(f.deps.validateContext).toHaveBeenCalledTimes(sourceChecks);
    expect(first.content).toEqual({ narrationText: f.reviewed.questionData.content.narrationText, audioSynthesisReceiptId: newAudio });
    expect(first.generationMetadata.sourceReferences[0]).toMatchObject({ materialId, pageNumber: 4, pageStart: 4, pageEnd: 5, chunkIndex: 3, sectionId: 'energy', excerpt: 'Energy flows through ecosystems. 能源🧠' });
    expect(first.generationMetadata.generationPrompt).toBe('A course-domain generation prompt.');
    expect(JSON.stringify(f.ledger.rows)).not.toContain('never-store-this');
    expect(JSON.stringify(f.ledger.rows)).not.toContain('private bytes');
  });
  test('joins same-process concurrent identical requests and rejects changed instructions before joining', async () => {
    const f = fixture(), input = f.input();
    const first = f.run(input);
    await expect(f.run({ ...input, customPrompt: 'Different prompt.' })).rejects.toMatchObject({ status: 409 });
    const [a, b] = await Promise.all([first, f.run(input)]);
    expect(a).toEqual(b); expect(f.deps.generateQuestion).toHaveBeenCalledTimes(1); expect(f.speechCalls).toBe(1);
  });
  test('two instances verify unique indexes and cannot purchase twice or overwrite the completed publication', async () => {
    const f = fixture(), second = createAudioNarrationRegenerator({ ...f.deps, pending: new Map() });
    const results = await Promise.allSettled([f.run(f.input()), second(f.input())]);
    expect(results.some(result => result.status === 'fulfilled')).toBe(true);
    expect(f.ledger.rows).toHaveLength(1); expect(f.ledger.Model.createIndexes).toHaveBeenCalledTimes(2);
    expect(f.modelCalls).toBe(1); expect(f.speechCalls).toBe(1); expect(f.deps.publishQuestion).toHaveBeenCalledTimes(1);
    expect(await f.run(f.input())).toEqual(f.question);
  });
  test('same ID with changed instructions rejects a completed replay without RAG or purchase', async () => {
    const f = fixture(); await f.run(f.input());
    await expect(f.run(f.input({ customPrompt: 'Changed meaning.' }))).rejects.toMatchObject({ status: 409 });
    expect(f.deps.prepareContext).toHaveBeenCalledTimes(1); expect(f.modelCalls).toBe(1); expect(f.speechCalls).toBe(1);
  });
  test.each(['planned', 'novelty'])('a %s rejection buys no speech or publication', async kind => {
    const f = fixture(); f.deps.validateDraft.mockResolvedValue({ plannedSliceValidation: { valid: kind !== 'planned' }, duplicateCheck: { novel: kind !== 'novelty' } });
    await expect(f.run(f.input())).rejects.toMatchObject({ code: 'AUDIO_NARRATION_REGENERATION_REJECTED', status: 422 });
    expect(f.speechCalls).toBe(0); expect(f.deps.finalizeNarration).not.toHaveBeenCalled(); expect(f.deps.publishQuestion).not.toHaveBeenCalled();
  });
  test('missing or changed original owned file blocks admission and all purchases', async () => {
    const f = fixture(); f.assets.delete(oldAudio);
    await expect(f.run(f.input())).rejects.toMatchObject({ status: 422 });
    expect(f.ledger.rows).toHaveLength(0); expect(f.deps.prepareContext).not.toHaveBeenCalled(); expect(f.modelCalls).toBe(0);
  });
  test('source changes before drafting, after drafting, during speech and before publication fail closed', async () => {
    for (const stage of ['before', 'draft', 'speech', 'publication']) {
      const f = fixture();
      if (stage === 'before') f.sourceCurrent = false;
      if (stage === 'draft') { const generate = f.deps.generateQuestion.getMockImplementation(); f.deps.generateQuestion.mockImplementation(async args => { const result = await generate(args); f.sourceCurrent = false; return result; }); }
      if (stage === 'speech') { const read = f.deps.readAudio.getMockImplementation(); f.deps.readAudio.mockImplementation(async args => { const value = await read(args); if (args.receiptId === newAudio) f.sourceCurrent = false; return value; }); }
      if (stage === 'publication') { const prepare = f.deps.preparePublication.getMockImplementation(); f.deps.preparePublication.mockImplementation(async args => { const result = await prepare(args); f.sourceCurrent = false; return result; }); }
      await expect(f.run(f.input())).rejects.toMatchObject({ status: 409 });
      expect(f.deps.publishQuestion).not.toHaveBeenCalled(); expect(f.question.content.audioSynthesisReceiptId).toBe(oldAudio);
      if (stage === 'before' || stage === 'draft') expect(f.speechCalls).toBe(0);
    }
  });
  test.each(['questionText', 'receipt', 'reviewStatus', 'history'])('an edit to %s during the model phase preserves the later question and prevents speech', async field => {
    const f = fixture(), generate = f.deps.generateQuestion.getMockImplementation();
    f.deps.generateQuestion.mockImplementation(async args => {
      const result = await generate(args);
      if (field === 'receipt') f.question.content.audioSynthesisReceiptId = 'e'.repeat(32);
      else if (field === 'history') f.question.editHistory.push({ changes: 'Manual same-value edit' });
      else f.question[field] = 'Teacher changed';
      return result;
    });
    await expect(f.run(f.input())).rejects.toMatchObject({ status: 409 });
    expect(f.speechCalls).toBe(0); expect(f.deps.publishQuestion).not.toHaveBeenCalled();
  });
  test('unknown model outcome is not repurchased when the same intent checks its durable operation', async () => {
    const f = fixture();
    f.deps.generateQuestion.mockImplementationOnce(async () => { f.generated = 'unknown'; throw Object.assign(new Error('Uncertain'), { code: 'AUDIO_NARRATION_MODEL', status: 502 }); });
    await expect(f.run(f.input())).rejects.toMatchObject({ status: 502 });
    await expect(f.run(f.input())).rejects.toMatchObject({ code: 'AUDIO_NARRATION_RECOVERY_REQUIRED' });
    expect(f.speechCalls).toBe(0); expect(f.deps.prepareContext).toHaveBeenCalledTimes(1);
  });
  test('unknown speech keeps the same reviewed durable operation without another draft or publication', async () => {
    const f = fixture(); f.deps.finalizeNarration.mockRejectedValue(Object.assign(new Error('Check saved speech operation'), { code: 'AUDIO_SYNTHESIS_OUTCOME_UNCERTAIN', status: 409 }));
    await expect(f.run(f.input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_OUTCOME_UNCERTAIN' });
    await expect(f.run(f.input())).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_OUTCOME_UNCERTAIN' });
    expect(f.modelCalls).toBe(1); expect(f.deps.validateDraft).toHaveBeenCalledTimes(1); expect(f.ledger.rows[0].phase).toBe('reviewed');
    expect(f.deps.finalizeNarration.mock.calls.map(([args]) => args.receiptId)).toEqual([generationId, generationId]);
    expect(f.deps.publishQuestion).not.toHaveBeenCalled();
  });
  test.each(['reviewed', 'result-ready'])('resumes a failed %s checkpoint using durable results without repurchasing', async phase => {
    const f = fixture(), update = f.ledger.Model.findOneAndUpdate.getMockImplementation(); let interrupted = false;
    f.ledger.Model.findOneAndUpdate.mockImplementation(async (filter, change) => {
      if (change.$set.phase === phase && !interrupted) { interrupted = true; throw new Error('Checkpoint unavailable'); }
      return update(filter, change);
    });
    await expect(f.run(f.input())).rejects.toThrow('Checkpoint unavailable');
    expect(await f.run(f.input())).toEqual(f.question); expect(f.modelCalls).toBe(1); expect(f.speechCalls).toBe(1);
    expect(f.deps.prepareContext).toHaveBeenCalledTimes(1); expect(f.deps.publishQuestion).toHaveBeenCalledTimes(1);
  });
  test.each(['save-confirmation', 'completion'])('rechecks an already saved result after failed %s without old source guard or another edit', async stage => {
    const f = fixture(); let interrupted = false;
    if (stage === 'save-confirmation') { const publish = f.deps.publishQuestion.getMockImplementation(); f.deps.publishQuestion.mockImplementation(async args => { await publish(args); throw new Error('Save confirmation unavailable'); }); }
    else { const update = f.ledger.Model.findOneAndUpdate.getMockImplementation(); f.ledger.Model.findOneAndUpdate.mockImplementation(async (filter, change) => { if (change.$set.phase === 'completed' && !interrupted) { interrupted = true; throw new Error('Completion unavailable'); } return update(filter, change); }); }
    await expect(f.run(f.input())).rejects.toThrow('unavailable');
    const checks = f.deps.validateContext.mock.calls.length;
    expect(await f.run(f.input())).toEqual(f.question); expect(f.deps.validateContext).toHaveBeenCalledTimes(checks);
    expect(f.deps.publishQuestion).toHaveBeenCalledTimes(1); expect(f.modelCalls).toBe(1); expect(f.speechCalls).toBe(1);
  });
  test('a definite save failure reuses result-ready speech but cannot save after a later teacher edit', async () => {
    const f = fixture(); f.deps.publishQuestion.mockRejectedValueOnce(new Error('Database unavailable'));
    await expect(f.run(f.input())).rejects.toThrow('Database unavailable');
    expect(f.ledger.rows[0].phase).toBe('result-ready'); f.question.questionText = 'Later teacher edit';
    await expect(f.run(f.input())).rejects.toMatchObject({ status: 409 }); expect(f.question.questionText).toBe('Later teacher edit');
    expect(f.speechCalls).toBe(1); expect(f.deps.publishQuestion).toHaveBeenCalledTimes(1);
  });
  test('a later edit or lost result file blocks completed replay without restoring an older result', async () => {
    for (const kind of ['edit', 'file', 'unpublished']) {
      const f = fixture(); await f.run(f.input());
      if (kind === 'edit') f.question.explanation = 'Later notes';
      if (kind === 'file') f.assets.delete(newAudio);
      if (kind === 'unpublished') f.published = false;
      await expect(f.run(f.input())).rejects.toHaveProperty('status');
      expect(f.deps.publishQuestion).toHaveBeenCalledTimes(1); expect(f.speechCalls).toBe(1);
    }
  });
  test('an aborted waiting draft exits promptly and a late return never synthesizes or publishes', async () => {
    const f = fixture(), controller = new AbortController(); let finish;
    f.deps.generateQuestion.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const running = f.run(f.input({ signal: controller.signal }));
    while (!finish) await new Promise(resolve => setImmediate(resolve));
    controller.abort(); await expect(running).rejects.toMatchObject({ code: 'AUDIO_NARRATION_ABORTED', status: 499 });
    finish(clone(f.reviewed)); await new Promise(resolve => setImmediate(resolve));
    expect(f.speechCalls).toBe(0); expect(f.deps.publishQuestion).not.toHaveBeenCalled();
  });
  test('cancellation during speech leaves a reviewed checkpoint and never publishes a late provider return', async () => {
    const f = fixture(), controller = new AbortController(); let finish;
    f.deps.finalizeNarration.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const running = f.run(f.input({ signal: controller.signal }));
    while (!finish) await new Promise(resolve => setImmediate(resolve));
    controller.abort(); await expect(running).rejects.toMatchObject({ status: 499 });
    finish({ ...clone(f.reviewed), questionData: { ...clone(f.reviewed.questionData), content: { ...clone(f.reviewed.questionData.content), audioSynthesisReceiptId: newAudio } } });
    await new Promise(resolve => setImmediate(resolve));
    expect(f.ledger.rows[0].phase).toBe('reviewed'); expect(f.deps.publishQuestion).not.toHaveBeenCalled();
  });
  test.each([{ requestId: 'short' }, { owner: '' }, { customPrompt: '\uD800' }, { customPrompt: { text: 'Wrong' } }])('invalid request is rejected before any DB or provider work: %j', async change => {
    const f = fixture(); await expect(f.run(f.input(change))).rejects.toMatchObject({ status: 400 });
    expect(f.ledger.Model.createIndexes).not.toHaveBeenCalled(); expect(f.deps.prepareContext).not.toHaveBeenCalled();
  });
});
