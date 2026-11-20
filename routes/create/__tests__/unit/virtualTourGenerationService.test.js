import { afterEach, describe, expect, test } from '@jest/globals';
import { virtualTourGenerationFixture, owner, quizId, clone, verdict } from '../fixtures/virtualTourGenerationFixture.js';
import { VirtualTourOwnedTemplatePolicy as policy } from '../../services/ownedMediaPolicies/virtualTourOwnedTemplatePolicy.js';

const fixtures = [];
afterEach(async () => { await Promise.all(fixtures.splice(0).map(value => value.dispose())); });
async function fixture() { const value = await virtualTourGenerationFixture(); fixtures.push(value); return value; }

describe('normal Virtual Tour durable generation over real immutable private files', () => {
  test.each([false, true])('all four text slots and six files survive draft/review and durable replay; streaming=%s', async streaming => {
    const f = await fixture(), chunks = [];
    const result = await f.run({}, { streaming, onStreamChunk: value => chunks.push(value) });
    expect(result.success).toBe(true);
    expect(result.questionData).toMatchObject({ type: 'virtual-tour', correctAnswer: null });
    expect(Object.keys(result.questionData.content)).toEqual(['nativeActivityVersionId']);
    expect(result.questionData.generationMetadata.usage).toEqual({ promptTokens: 200, completionTokens: 40, totalTokens: 240,
      cachedTokens: 6, cacheWriteTokens: 2, reasoningTokens: 4 });
    const saved = await f.privateStore.resolveMediaActivityVersion(result.questionData.content.nativeActivityVersionId, { owner, quizId });
    expect(saved.metadata).toEqual(f.template.metadata);
    expect(policy.stripProtected(saved.parameters)).toEqual(policy.stripProtected(f.template.parameters));
    expect(policy.extractSlots(saved.parameters).map(slot => slot.text)).toEqual(f.draft.content.textPatches.map(patch => patch.text));
    expect(saved.assets).toHaveLength(6);
    for (const asset of saved.assets) expect(saved.files.get(asset.path)).toEqual(f.teacherFiles.get(asset.path));
    expect(await f.run()).toEqual(result);
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
    expect(f.readAsset).toHaveBeenCalledTimes(6);
    if (streaming) expect(chunks.length).toBeGreaterThan(0);
  });

  test('the real draft/review boundary receives the complete original written inventory without media bytes', async () => {
    const f = await fixture(); await f.run();
    const draft = f.llm.streamCompletion.mock.calls[0][0];
    expect(draft.jsonSchema.name).toBe('virtual_tour_reading_text');
    expect(draft.jsonSchema.schema.properties.content.properties.textPatches).toMatchObject({ minItems: 4, maxItems: 4 });
    for (const slot of f.template.slots) expect(draft.prompt).toContain(slot.id);
    expect(draft.prompt).toContain('SOURCEONLY18'); expect(draft.prompt).toContain('PRIOR_VIRTUAL_TOUR_TASK');
    expect(draft.prompt).toContain('Teacher correct statement.'); expect(draft.prompt).toContain('Teacher correct answer.');
    expect(draft.prompt).not.toContain('teacher-tour.mp4'); expect(draft.prompt).not.toContain('base64');
    const review = f.llm.streamCompletion.mock.calls[1][0].prompt;
    expect(review).toContain('originalTeacherScenes'); expect(review).toContain('root tour');
    expect(f.review.mock.calls[0][0]).toMatchObject({ questionType: 'virtual-tour', relevantContent: f.evidence });
  });

  test.each(['contentIsValid', 'answerIsCorrect', 'rubricIsAppropriate', 'feedbackIsConsistent', 'followsInstructorRequest', 'evidenceIsSufficient'])(
    'a false%s verdict is durable and cannot turn into an unchecked activity on replay', async field => {
      const f = await fixture();
      f.llm.streamCompletion.mockImplementation(async input => ({ content: JSON.stringify(input.jsonSchema?.name === 'question_semantic_review'
        ? { ...verdict, [field]: false, issues: ['Synthetic rejection.'] } : f.draft), model: 'offline' }));
      await expect(f.run()).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW' });
      expect(f.createActivity).not.toHaveBeenCalled();
      await expect(f.run()).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', status: 422 });
      expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
    });

  test.each(['Replace the image.', 'Change child questions.', 'Change the child answers.', 'Move the scenes.', 'Edit the feedback.'])(
    'protected request%s is blocked before a paid call or draft receipt', async customPrompt => {
      const f = await fixture();
      await expect(f.run({ customPrompt, instructorPrompt: customPrompt })).rejects.toMatchObject({ code: 'H5P_MEDIA_REQUEST' });
      expect(f.llm.streamCompletion).not.toHaveBeenCalled(); expect(f.receipts.rows).toHaveLength(0);
    });

  test('custom prompt without an objective stays valid, while changed evidence cannot replay a completed receipt', async () => {
    const f = await fixture(); const result = await f.run({ learningObjective: null }); expect(result.success).toBe(true);
    const changed = clone(f.evidence); changed[0].content = 'Changed source scope.';
    await expect(f.run({ learningObjective: null, relevantContent: changed })).rejects.toMatchObject({ code: 'H5P_MEDIA_OPERATION_CONFLICT' });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  });

  test.each([undefined, null, 'H5P.MemoryGame 1.3'])('completed replay revalidates its sealed library=%s', async library => {
    const f = await fixture(); await f.run();
    f.resolveActivity.mockImplementation(async () => library === null ? null : { library });
    await expect(f.run()).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2); expect(f.createActivity).toHaveBeenCalledTimes(1);
  });
});
