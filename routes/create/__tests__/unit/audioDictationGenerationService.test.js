import { afterEach, describe, expect, test } from '@jest/globals';
import { createHash } from 'node:crypto';
import { audioDictationGenerationFixture, owner, quizId, clone, verdict } from '../fixtures/audioDictationGenerationFixture.js';

const fixtures = [];
afterEach(async () => { await Promise.all(fixtures.splice(0).map(value => value.dispose())); });
async function fixture() { const value = await audioDictationGenerationFixture(); fixtures.push(value); return value; }
// Model a server-owned record admitted by the earlier source policy, with its
// genuine digest envelope intact. A caller cannot supply these private rows.
function privateRecordDigest(value) {
  const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'
    ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
  return createHash('sha256').update(JSON.stringify(canonical({owner:String(value.owner),quiz:String(value.quiz),
    kind:value.kind,operation:value.operation,operationHash:value.operationHash,sourceContentId:value.sourceContentId,sourceTitle:value.sourceTitle,
    templateVersionId:value.templateVersionId&&String(value.templateVersionId),library:value.library,title:value.title,parameters:value.parameters,
    metadata:value.metadata,cards:value.cards,...(value.slots!==undefined&&{slots:value.slots}),assets:value.assets}))).digest('hex');
}

describe('normal Dictation generation with actual immutable audio versions', () => {
  test('an earlier admitted, checksum-valid unstable source is revalidated before receipt creation or any paid model call',async()=>{
    const f=await fixture(),record=f.versions.find(row=>String(row._id)===f.template.id);
    expect(privateRecordDigest(record)).toBe(record.digest);
    record.parameters.l10n={checkAnswer:'Check &quot;teacher words&quot;'};record.digest=privateRecordDigest(record);
    await expect(f.run()).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400,
      message:expect.stringMatching(/Save the template.*reload.*pin a new copy/)});
    expect(f.llm.resolveUserLLMConfig).not.toHaveBeenCalled();expect(f.llm.streamCompletion).not.toHaveBeenCalled();
    expect(f.receipts.rows).toHaveLength(0);expect(f.createActivity).not.toHaveBeenCalled();
  });
  test.each([false, true])('normal generation and receipt replay preserve the teacher key and every file; streaming=%s', async streaming => {
    const f = await fixture(), chunks = [];
    const result = await f.run({}, { streaming, onStreamChunk: value => chunks.push(value) });
    expect(result.success).toBe(true);
    expect(result.questionData).toMatchObject({ type: 'audio-dictation', correctAnswer: null });
    expect(Object.keys(result.questionData.content)).toEqual(['nativeActivityVersionId']);
    const saved = await f.privateStore.resolveMediaActivityVersion(result.questionData.content.nativeActivityVersionId, { owner, quizId });
    expect(saved.metadata).toEqual(f.template.metadata);
    expect(saved.parameters.sentences).toEqual(f.template.parameters.sentences);
    expect(saved.parameters.behaviour).toEqual(f.template.parameters.behaviour);
    expect(saved.parameters.overallFeedback).toEqual(f.template.parameters.overallFeedback);
    expect(saved.parameters.taskDescription).toContain('colors inspire artists');
    for (const asset of saved.assets) expect(saved.files.get(asset.path)).toEqual(f.teacherFiles.get(asset.path));
    expect(await f.run()).toEqual(result);
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
    expect(f.createActivity).toHaveBeenCalledTimes(1);
    expect(f.readAsset).toHaveBeenCalledTimes(4);
    if (streaming) expect(chunks.length).toBeGreaterThan(0);
  });
  test('the real draft/review boundary uses one opaque slot, source context and the original teacher task', async () => {
    const f = await fixture(); await f.run();
    const draft = f.llm.streamCompletion.mock.calls[0][0];
    expect(draft.jsonSchema.name).toBe('audio_dictation_task_text');
    const patch = draft.jsonSchema.schema.properties.content.properties.textPatches;
    expect(patch).toMatchObject({ minItems: 1, maxItems: 1 });
    expect(patch.items.properties.slotId.enum).toEqual([f.template.slots[0].id]);
    expect(draft.prompt).toContain('SOURCEONLY15'); expect(draft.prompt).toContain('PRIOR_LISTENING_TASK');
    expect(draft.prompt).not.toContain('teacher-1.wav');
    expect(draft.prompt).not.toContain('Colors|Colours inspire artists.');
    const review = f.llm.streamCompletion.mock.calls[1][0].prompt;
    expect(review).toContain('originalTeacherTask');
    expect(review).toContain('human-unverified');
    expect(f.review.mock.calls[0][0]).toMatchObject({ questionType: 'audio-dictation', relevantContent: f.evidence });
  });
  test.each(['contentIsValid', 'answerIsCorrect', 'rubricIsAppropriate', 'feedbackIsConsistent', 'followsInstructorRequest', 'evidenceIsSufficient'])(
    'a false %s review persists its rejection and cannot become an unchecked result on replay', async field => {
      const f = await fixture();
      f.llm.streamCompletion.mockImplementation(async input => ({ content: JSON.stringify(input.jsonSchema?.name === 'question_semantic_review'
        ? { ...verdict, [field]: false, issues: ['Synthetic rejection.'] } : f.draft), model: 'offline' }));
      await expect(f.run()).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW' });
      expect(f.createActivity).not.toHaveBeenCalled();
      await expect(f.run()).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', status: 422 });
      expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
    });
  test.each(['Replace the recordings.', 'Change the transcription answers.', 'Add hints.'])(
    'protected request %s is blocked before a paid call or draft receipt', async customPrompt => {
      const f = await fixture();
      await expect(f.run({ customPrompt, instructorPrompt: customPrompt })).rejects.toMatchObject({ code: 'H5P_MEDIA_REQUEST' });
      expect(f.llm.streamCompletion).not.toHaveBeenCalled(); expect(f.receipts.rows).toHaveLength(0);
    });
  test('changed source evidence cannot reuse a completed receipt', async () => {
    const f = await fixture(); await f.run();
    const changed = clone(f.evidence); changed[0].content = 'Changed source scope.';
    await expect(f.run({ relevantContent: changed })).rejects.toMatchObject({ code: 'H5P_MEDIA_OPERATION_CONFLICT' });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
  });
  test.each([undefined, null, 'H5P.MemoryGame 1.3'])('a completed replay revalidates the sealed activity library=%s', async library => {
    const f = await fixture(); await f.run();
    f.resolveActivity.mockImplementation(async () => library === null ? null : { library });
    await expect(f.run()).rejects.toMatchObject({ code: 'H5P_MEDIA_TYPE', status: 404 });
    expect(f.llm.streamCompletion).toHaveBeenCalledTimes(2);
    expect(f.createActivity).toHaveBeenCalledTimes(1);
  });
});
