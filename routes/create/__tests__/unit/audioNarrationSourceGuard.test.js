import { describe, expect, jest, test } from '@jest/globals';
import { createAudioNarrationSourceGuard } from '../../services/audioNarrationSourceGuard.js';
const owner = '507f1f77bcf86cd799439012', quizId = '507f1f77bcf86cd799439011', courseId = '507f1f77bcf86cd799439010';
const materialId = '507f1f77bcf86cd799439009', objectiveId = '507f1f77bcf86cd799439008';
function fixture() {
  let snapshot = { quiz: { _id: quizId, createdBy: owner, folder: courseId, materials: [materialId], learningObjectives: [objectiveId],
    settings: { planItems: [{ type: 'audio', customPrompt: 'A listening recap' }], targetFormat: 'column' } }, context: {
    course: { _id: courseId, instructor: owner }, materials: [{ _id: materialId, uploadedBy: owner, folder: courseId,
      name: 'Synthetic course notes', content: 'Glideleaf uses Glidelux as its energy input.', processingStatus: 'completed', updatedAt: '2026-10-16T10:00:00.000Z' }],
    objectives: [{ _id: objectiveId, quiz: quizId, createdBy: owner, text: 'Explain the energy input.',
      subpoints: [{ text: 'Glidelux' }], updatedAt: '2026-10-16T10:00:00.000Z' }] } };
  const readSnapshot = jest.fn(async scope => { expect(scope).toEqual({ owner, quizId, materialIds: [materialId], objectiveIds: [objectiveId] }); return structuredClone(snapshot); });
  const assertActive = jest.fn(async () => {});
  return { snapshot, readSnapshot, assertActive, setSnapshot: value => { snapshot = value; },
    capture: createAudioNarrationSourceGuard({ readSnapshot }), input: { owner, quizId, materialIds: [materialId], objectiveIds: [objectiveId], assertActive } };
}
describe('normal Audio current owned source guard', () => {
  test('captures only an opaque signature and re-reads actual sources on every speech/publication guard', async () => {
    const f = fixture(), captured = await f.capture(f.input);
    expect(captured.sourceContractSignature64).toMatch(/^[a-f0-9]{64}$/u);
    expect(JSON.stringify(captured)).not.toContain('Glidelux');
    await expect(captured.guard()).resolves.toBe(true); await expect(captured.guard()).resolves.toBe(true);
    expect(f.readSnapshot).toHaveBeenCalledTimes(3); expect(f.assertActive).toHaveBeenCalledTimes(6);
  });
  test('publishing changes the captured revision fence without changing the stable source contract for recovery', async () => {
    const f = fixture(), before = await f.capture(f.input);
    expect(before.baseQuestionRevision).toBe(0);
    f.snapshot.quiz.questionRevision = 2;
    await expect(before.guard()).rejects.toMatchObject({ code: 'AUDIO_NARRATION_SOURCE_CHANGED' });
    const recovered = await f.capture(f.input);
    expect(recovered.sourceContractSignature64).toBe(before.sourceContractSignature64);
    expect(recovered.baseQuestionRevision).toBe(2); await expect(recovered.guard()).resolves.toBe(true);
  });
  test.each([
    value => { value.context.materials[0].content += ' A changed fact.'; },
    value => { value.context.materials[0].name = 'Renamed source'; },
    value => { value.context.materials[0].processingStatus = 'failed'; },
    value => { value.context.materials[0].uploadedBy = '507f1f77bcf86cd799439007'; },
    value => { value.context.objectives[0].text = 'A changed objective.'; },
    value => { value.context.objectives[0].subpoints[0].text = 'A different subpoint'; },
    value => { value.quiz.settings.planItems[0].customPrompt = 'A different purpose'; },
    value => { value.quiz.questionRevision = 1; },
    value => { value.quiz.containerMode = 'question-set'; },
    value => { value.quiz.materials = []; },
    value => { value.quiz.learningObjectives = []; },
    value => { value.context.course.instructor = '507f1f77bcf86cd799439007'; },
    value => { value.context.objectives[0].quiz = '507f1f77bcf86cd799439007'; },
    value => { value.quiz.createdBy = '507f1f77bcf86cd799439007'; }
  ])('a changed or foreign source/goal/plan is refused before the next synthesis boundary (%#)', async mutate => {
    const f = fixture(), captured = await f.capture(f.input); mutate(f.snapshot);
    await expect(captured.guard()).rejects.toMatchObject({ code: 'AUDIO_NARRATION_SOURCE_CHANGED' });
  });
  test('unknown identifiers and duplicates are rejected before database access', async () => {
    const f = fixture();
    for (const change of [{ owner: 'invalid' }, { materialIds: [materialId, materialId] }, { objectiveIds: ['invalid'] }, { assertActive: undefined }]) {
      await expect(f.capture({ ...f.input, ...change })).rejects.toMatchObject({ code: 'AUDIO_NARRATION_SOURCE_CHANGED' });
    }
    expect(f.readSnapshot).not.toHaveBeenCalled();
  });
  test('losing the current generation lease blocks a fresh source read', async () => {
    const f = fixture(), captured = await f.capture(f.input);
    f.assertActive.mockRejectedValue(new Error('Synthetic generation lease expired'));
    await expect(captured.guard()).rejects.toThrow('lease expired'); expect(f.readSnapshot).toHaveBeenCalledTimes(1);
  });
  test('source query cancellation rejects promptly even if its adapter never resolves', async () => {
    const f = fixture(), controller = new AbortController(); f.readSnapshot.mockImplementation(() => new Promise(() => {}));
    const pending = f.capture({ ...f.input, signal: controller.signal });
    await new Promise(resolve => setImmediate(resolve)); controller.abort();
    await expect(pending).rejects.toMatchObject({ code: 'AUDIO_NARRATION_ABORTED' });
  });
  test('JSON-normalized subdocuments and different database key order produce the same signature', async () => {
    const f = fixture(), captured = await f.capture(f.input);
    const replacement = structuredClone(f.snapshot); replacement.context.objectives[0].subpoints = {
      toJSON: () => [{ text: 'Glidelux' }]
    };
    // Model read adapters may return Mongoose subdocuments; their toJSON view
    // must be hashed rather than their internal parent links.
    f.readSnapshot.mockResolvedValue(replacement);
    await expect(captured.guard()).resolves.toBe(true);
  });
});
