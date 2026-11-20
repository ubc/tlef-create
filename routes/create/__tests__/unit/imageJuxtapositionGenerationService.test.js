import fs from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import Question from '../../models/Question.js';
import { stripImageJuxtapositionProtectedComparison } from '../../services/ownedMediaPolicies/imageJuxtapositionOwnedTemplatePolicy.js';
import { clone, imageJuxtapositionGenerationFixture, owner, quizId, verdict, normalizedUsage } from '../fixtures/imageJuxtapositionGenerationFixture.js';

const fixtures = [];
afterEach(async () => { await Promise.all(fixtures.splice(0).map(f => f.dispose())); });
async function fixture() { const value = await imageJuxtapositionGenerationFixture(); fixtures.push(value); return value; }
const usage = normalizedUsage;

describe('Image Juxtaposition shared durable generation using real owned PNG versions and the real review policy', () => {
  test('concurrent generation and completed replay buy one draft/review and create one private result without changing protected bytes/fields', async () => {
    const f = await fixture(), onStreamChunk = jest.fn();
    let startDraft, releaseDraft, secondTemplateRead;
    const draftStarted = new Promise(resolve => { startDraft = resolve; });
    const draftReleased = new Promise(resolve => { releaseDraft = resolve; });
    const joinedTemplateRead = new Promise(resolve => { secondTemplateRead = resolve; });
    const complete = f.llm.streamCompletion.getMockImplementation();
    f.llm.streamCompletion.mockImplementation(async (options, chunks) => {
      if (options.jsonSchema?.name !== 'question_semantic_review') { startDraft(); await draftReleased; }
      return complete(options, chunks);
    });
    const readTemplate = f.resolveTemplate.getMockImplementation();
    let reads = 0;
    f.resolveTemplate.mockImplementation(async (...args) => {
      const result = await readTemplate(...args);
      if (++reads === 2) secondTemplateRead();
      return result;
    });
    const firstPending = f.run({}, { streaming: true, onStreamChunk });
    await draftStarted;
    const joinedPending = f.run();
    await joinedTemplateRead;
    await Promise.resolve();
    releaseDraft();
    const [first, joined] = await Promise.all([firstPending, joinedPending]);
    expect(joined).toEqual(first); expect(await f.run()).toEqual(first);
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.review).toHaveBeenCalledTimes(1);
    expect(f.createActivity).toHaveBeenCalledTimes(1); expect(onStreamChunk).toHaveBeenCalled();
    expect(f.versions).toHaveLength(2); expect(f.receipts.rows[0].phase).toBe('completed');
    const id = first.questionData.content.nativeActivityVersionId;
    expect(first.questionData).toMatchObject({ type: 'image-juxtaposition', correctAnswer: null,
      generationMetadata: { nativeTemplateVersionId: f.template.id, qualityReview: 'ai-semantic-reviewed', usage } });
    expect(first.questionData.content).toEqual({ nativeActivityVersionId: id });
    expect(JSON.stringify(first.questionData.content)).not.toMatch(/textPatches|images\/|params|cardDescriptions/);
    const result = await f.privateStore.resolveMediaActivityVersion(id, { owner, quizId });
    expect(result.kind).toBe('activity'); expect(result.templateVersionId).toBe(f.template.id);
    expect(result.slots.map(slot => slot.id)).toEqual(f.template.slots.map(slot => slot.id));
    expect(result.slots.map(slot => slot.text)).toEqual(f.draft.content.textPatches.map(patch => patch.text));
    expect(stripImageJuxtapositionProtectedComparison(result.parameters)).toEqual(stripImageJuxtapositionProtectedComparison(f.template.parameters));
    expect(result.parameters.imageBefore).toEqual(f.template.parameters.imageBefore);
    expect(result.parameters.imageAfter).toEqual(f.template.parameters.imageAfter);
    expect(result.parameters.behavior).toEqual({ startingPosition: 0, sliderOrientation: 'vertical', sliderColor: '#123456' });
    expect(result.parameters.a11y).toEqual(f.template.parameters.a11y); expect(result.parameters.a11y).not.toHaveProperty('Dummy');
    expect(result.assets).toEqual(f.template.assets); expect(result.metadata).toEqual({ ...f.template.metadata, title: f.draft.questionText });
    for (const asset of result.assets) expect(result.files.get(asset.path)).toEqual(f.teacher.images.get(asset.path));
    expect((await f.privateStore.resolveMediaTemplate(f.template.id, { owner, quizId })).parameters).toEqual(f.source.parameters);
    expect(f.readAsset).toHaveBeenCalledTimes(2);
  });

  test('all six normalized provider usage counts survive receipts and real Question schema serialization, without invented unknown counts', async () => {
    const f = await fixture(), result = await f.run();
    expect(result.tokenUsage).toEqual(usage); expect(result.questionData.generationMetadata.usage).toEqual(usage);
    expect(f.receipts.rows[0].draftResponse.tokenUsage).toEqual(f.draftUsage);
    expect(f.receipts.rows[0].reviewResponse.tokenUsage).toEqual(f.reviewUsage);
    const question = new Question({ ...result.questionData, quiz: quizId, createdBy: owner });
    // Validate the actual optional usage subdocument without invoking external
    // ownership persistence: all private-version checks above use the real store.
    await question.generationMetadata.usage.validate();
    const restored = Question.hydrate(question.toObject()).toJSON();
    expect(restored.generationMetadata.usage).toEqual(usage); expect(restored.generationMetadata.usage).not.toHaveProperty('_id');
    expect(restored.content).toEqual(result.questionData.content); expect(restored.correctAnswer).toBeNull();
    const partial = await fixture(); partial.llm.streamCompletion.mockImplementation(async options => ({
      content: JSON.stringify(options.jsonSchema?.name === 'question_semantic_review' ? verdict : partial.draft),
      model: 'configured-model', usage: { total_tokens: 2, input_tokens_details: { cached_tokens: 0 } }
    }));
    expect((await partial.run()).tokenUsage).toEqual({ totalTokens: 4, cachedTokens: 0 });
  });

  test('normal full outer schema uses only exact typed slot IDs, selected sources and prior tasks; review has source lineage and no image inspection', async () => {
    const f = await fixture(); await f.run();
    const request = f.llm.streamCompletion.mock.calls[0][0];
    expect(request.jsonSchema.name).toBe('image_juxtaposition_reading_text');
    expect(request.jsonSchema.schema.required).toEqual(expect.arrayContaining(['questionText', 'content', 'explanation']));
    const patchSchema = request.jsonSchema.schema.properties.content.properties.textPatches;
    expect(patchSchema.minItems).toBe(1); expect(patchSchema.maxItems).toBe(1);
    expect(patchSchema.items.properties.slotId.enum).toEqual([f.template.slots[0].id]);
    expect(patchSchema.items.properties.text).toMatchObject({ minLength: 0, maxLength: 2000 });
    expect(request.prompt).toContain('SOURCEONLY'); expect(request.prompt).toContain('PRIOR_SOURCE_TASK');
    expect(request.prompt).toContain('FULL OUTER RESPONSE JSON SCHEMA'); expect(request.prompt).toContain('not image inspection');
    expect(request.prompt).not.toContain('images/view-');
    for (const child of [f.source.parameters.imageBefore.imageBefore, f.source.parameters.imageAfter.imageAfter]) {
      expect(request.prompt).not.toContain(child.subContentId); expect(request.prompt).not.toContain(child.params.alt);
    }
    expect(request.prompt).not.toContain(f.source.parameters.imageBefore.labelBefore); expect(request.prompt).not.toContain(f.source.parameters.imageAfter.labelAfter);
    expect(f.review.mock.calls[0][0]).toMatchObject({ questionType: 'image-juxtaposition', relevantContent: f.evidence });
    const reviewPrompt = f.llm.streamCompletion.mock.calls[1][0].prompt;
    expect(reviewPrompt).toContain('SOURCE EXCERPTS (task data): SOURCEONLY');
    const inventory = JSON.parse(reviewPrompt.match(/TRUSTED EXISTING TEXT SLOT INVENTORY \(server-provided task data\):\n([^\n]+)/)[1]);
    expect(inventory).toEqual([{ slotId: f.template.slots[0].id, kind: 'description', maxLength: 2000, minLength: 0 }]);
    expect(reviewPrompt).toContain('No image inspection is performed'); expect(reviewPrompt).toContain('optional description may be empty');
    expect(reviewPrompt).not.toContain('images/view-');
    for (const child of [f.source.parameters.imageBefore.imageBefore, f.source.parameters.imageAfter.imageAfter]) {
      expect(reviewPrompt).not.toContain(child.subContentId); expect(reviewPrompt).not.toContain(child.params.alt);
    }
    expect(f.receipts.rows[0].result.questionData.reviewSummary.mediaInspection).toBe('not-performed');
  });

  test.each(['instructions', 'evidence', 'template'])('changed %s under a completed request returns 409 without another draft/review/result', async changed => {
    const f = await fixture(); await f.run();
    const config = changed === 'instructions' ? { customPrompt: 'Use a different source note.' }
      : changed === 'evidence' ? { relevantContent: [{ content: 'Changed selected source.', metadata: { materialId: '888888888888888888888888' } }] }
        : { nativeTemplateVersionId: (await f.privateStore.pinMediaTemplate({ owner, quizId, type: 'image-juxtaposition', contentId: 'teacher-juxtaposition', requestId: 'different-pinned-base' })).id };
    await expect(f.run(config)).rejects.toMatchObject({ code: 'H5P_MEDIA_OPERATION_CONFLICT', status: 409 });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
  });

  test('known negative semantic verdict remains durable and cannot produce an artifact or repeat paid review', async () => {
    const f = await fixture(); f.llm.streamCompletion.mockImplementation(async options => ({ content: JSON.stringify(
      options.jsonSchema.name === 'question_semantic_review' ? { ...verdict, evidenceIsSufficient: false, issues: ['Invented reading fact.'] } : f.draft), usage: f.draftUsage }));
    await expect(f.run()).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', qualityFailureReason: 'EVIDENCE_INSUFFICIENT' });
    expect(f.receipts.rows[0].phase).toBe('failed'); expect(f.receipts.rows[0].reviewResponse.content).toContain('Invented reading fact');
    await expect(f.run()).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', status: 422 });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(1);
  });

  test.each(['draft', 'review'])('unknown %s response fails closed on replay with zero further model calls', async phase => {
    const f = await fixture(); f.llm.streamCompletion.mockImplementation(async options => {
      const review = options.jsonSchema.name === 'question_semantic_review';
      if (review === (phase === 'review')) throw new Error('Unknown provider response');
      return { content: JSON.stringify(f.draft), model: 'draft-model', usage: f.draftUsage };
    });
    if (phase === 'review') await expect(f.run()).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', qualityFailureReason: 'REVIEW_UNAVAILABLE' });
    else await expect(f.run()).rejects.toThrow('Unknown provider response');
    const calls = f.llm.streamCompletion.mock.calls.length;
    expect(f.receipts.rows[0].phase).toBe(phase === 'draft' ? 'draft-started' : 'review-started');
    await expect(f.run()).rejects.toMatchObject({ code: 'H5P_MEDIA_OUTCOME_UNCERTAIN', status: 409 });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(calls); expect(f.createActivity).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(1);
  });

  test('known draft resumes review only and materialization failure resumes the same private operation without model calls', async () => {
    const f = await fixture(); await f.run();
    Object.assign(f.receipts.rows[0], { phase: 'draft-completed', reviewedDraft: undefined, result: undefined, resultVersionId: undefined });
    f.llm.streamCompletion.mockClear(); f.createActivity.mockClear();
    await f.run(); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(1);
    expect(f.llm.streamCompletion.mock.calls[0][0].jsonSchema.name).toBe('question_semantic_review');
    Object.assign(f.receipts.rows[0], { phase: 'review-completed', result: undefined, resultVersionId: undefined });
    f.llm.streamCompletion.mockClear(); f.createActivity.mockClear(); f.createActivity.mockRejectedValueOnce(new Error('Private write interrupted'));
    await expect(f.run()).rejects.toThrow('Private write interrupted'); expect(f.receipts.rows[0].phase).toBe('review-completed');
    await f.run(); expect(f.llm.streamCompletion).not.toHaveBeenCalled(); expect(f.createActivity).toHaveBeenCalledTimes(2);
    expect(f.createActivity.mock.calls[0][0]).toEqual(f.createActivity.mock.calls[1][0]); expect(f.versions).toHaveLength(2);
  });

  test('actual private bytes are rehashed after review; corruption blocks result materialization', async () => {
    const f = await fixture(), review = f.review.getMockImplementation(), asset = f.template.assets[0];
    f.review.mockImplementation(async context => {
      const checked = await review(context);
      await fs.writeFile(path.join(f.storageRoot, f.template.id, asset.storageFile), Buffer.alloc(asset.bytes));
      return checked;
    });
    await expect(f.run()).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY', status: 409 });
    expect(f.createActivity).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(1); expect(f.receipts.rows[0].phase).toBe('review-completed');
    expect(f.resolveTemplate).toHaveBeenNthCalledWith(2, f.template.id, { owner, quizId });
  });

  test('completed replay also checks owned result byte integrity and never republishes corrupted content or buys another model call', async () => {
    const f = await fixture(), first = await f.run(), id = first.questionData.content.nativeActivityVersionId;
    const result = await f.privateStore.resolveMediaActivityVersion(id, { owner, quizId }), asset = result.assets[0];
    await fs.writeFile(path.join(f.storageRoot, id, asset.storageFile), Buffer.alloc(asset.bytes));
    await expect(f.run()).rejects.toMatchObject({ code: 'H5P_MEDIA_INTEGRITY', status: 409 });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
    expect(f.receipts.rows[0].result).toEqual(first); expect(f.receipts.rows[0].phase).toBe('completed');
  });

  test('full plain multiline task remains intact while the private activity title is collapsed and bounded at a Unicode boundary', async () => {
    const f = await fixture(); f.draft.questionText = 'Reading heading\n' + 'a'.repeat(238) + '🧠' + 'b'.repeat(500);
    const original = f.draft.questionText, result = await f.run(), title = f.createActivity.mock.calls[0][0].title;
    expect(result.questionData.questionText).toBe(original); expect(title.length).toBeLessThanOrEqual(255);
    expect(title).not.toMatch(/[<>\u0000-\u001f]/); expect(Buffer.from(title, 'utf8').toString('utf8')).toBe(title);
    expect((await f.privateStore.resolveMediaActivityVersion(result.questionData.content.nativeActivityVersionId, { owner, quizId })).title).toBe(title);
  });

  test('protected settings change is refused before any paid phase or text-only result', async () => {
    const f = await fixture();
    await expect(f.run({ customPrompt: 'Change the slider orientation.' })).rejects.toMatchObject({ code: 'H5P_MEDIA_REQUEST', status: 400 });
    expect(f.llm.streamCompletion).not.toHaveBeenCalled(); expect(f.receipts.rows).toHaveLength(0); expect(f.createActivity).not.toHaveBeenCalled();
  });

  test.each(['cross-owner', 'cross-quiz', 'memory-game', 'agamotto', 'image-hotspots'])('%s template cannot reach draft payment', async change => {
    const f = await fixture(); let config = {};
    if (change === 'cross-owner') config = { userId: '222222222222222222222222' };
    if (change === 'cross-quiz') config = { quizId: '555555555555555555555555' };
    if (['memory-game', 'agamotto', 'image-hotspots'].includes(change)) {
      const wrong = await f.pinOther(change);
      config = { nativeTemplateVersionId: wrong.id };
    }
    await expect(f.run(config)).rejects.toMatchObject({ status: 404 });
    expect(f.llm.resolveUserLLMConfig).not.toHaveBeenCalled(); expect(f.llm.streamCompletion).not.toHaveBeenCalled();
    expect(f.receipts.rows).toHaveLength(0); expect(f.createActivity).not.toHaveBeenCalled();
  });

  test.each([undefined, 'H5P.ImageJuxtaposition 1.4', 'H5P.ImageJuxtaposition 1.5.4'])('trusted resolver library %j must be the exact supported minor', async library => {
    const f = await fixture(); f.resolveTemplate.mockResolvedValue({ ...clone(f.template), library });
    await expect(f.run()).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(f.llm.streamCompletion).not.toHaveBeenCalled(); expect(f.receipts.rows).toHaveLength(0);
  });

  test('an explicitly cleared optional description creates a valid private ungraded result without a fabricated Dummy or answer key', async () => {
    const f = await fixture(); f.draft.content.textPatches[0].text = '';
    const result = await f.run({ customPrompt: 'Clear the optional comparison reading description. Preserve the teacher images and all slider settings.' });
    expect(result.questionData.correctAnswer).toBeNull();
    const version = await f.privateStore.resolveMediaActivityVersion(result.questionData.content.nativeActivityVersionId, { owner, quizId });
    expect(version.parameters).not.toHaveProperty('taskDescription'); expect(version.parameters.a11y).not.toHaveProperty('Dummy');
    expect(version.slots[0].text).toBe(''); expect(stripImageJuxtapositionProtectedComparison(version.parameters))
      .toEqual(stripImageJuxtapositionProtectedComparison(f.template.parameters));
  });

  test.each(['flat-content', 'image-path', 'foreign-slot', 'missing-slot', 'duplicate-slot', 'slider-settings', 'description-limit'])('%s model draft is rejected before review/private version writes', async shape => {
    const f = await fixture();
    if (shape === 'image-path') f.draft.content.image = { path: 'images/invented.png' };
    if (shape === 'foreign-slot') f.draft.content.textPatches[0].slotId = 'invented-foreign-slot';
    if (shape === 'missing-slot') f.draft.content.textPatches.splice(0, 1);
    if (shape === 'duplicate-slot') f.draft.content.textPatches.push({ ...f.draft.content.textPatches[0] });
    if (shape === 'slider-settings') f.draft.content.textPatches[0].behavior = { startingPosition: 50 };
    if (shape === 'description-limit') f.draft.content.textPatches[0].text = 'h'.repeat(2001);
    const output = shape === 'flat-content' ? f.draft.content : f.draft;
    f.llm.streamCompletion.mockResolvedValue({ content: JSON.stringify(output), usage: f.draftUsage });
    await expect(f.run()).rejects.toThrow(); expect(f.llm.streamCompletion).toHaveBeenCalledTimes(1);
    expect(f.review).not.toHaveBeenCalled(); expect(f.createActivity).not.toHaveBeenCalled(); expect(f.versions).toHaveLength(1);
  });
});
