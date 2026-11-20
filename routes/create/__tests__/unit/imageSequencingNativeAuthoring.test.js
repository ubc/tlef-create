import { describe, expect, jest, test } from '@jest/globals';
import { createNativeActivityAuthoring, proposeNativeActivityRevision, validateNativeActivityRevisionPlan,
  validateNativeSourceContract } from '../../services/authoring/nativeActivityAuthoring.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import { IMAGE_SEQUENCING_REVIEW_CONTEXT_VERSION } from '../../services/imageSequencingActivityContracts.js';
import { imageSequencingOwnedFixture } from '../fixtures/imageSequencingOwnedFixture.js';

const clone = value => structuredClone(value);
const original = 'ORIGINAL_SEQUENCING_TARGET_16: arrange the existing images in the teacher sequence.';
const revised = 'Arrange the same teacher images according to the original target. Recall that colors inspire artists and rain fills rivers.';
const passed = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
  followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };

async function harness({ longObjective = false } = {}) {
  const source = imageSequencingOwnedFixture().source;
  source.parameters.taskDescription = original;
  const template = { library: source.library, params: { params: clone(source.parameters), metadata: clone(source.metadata) } };
  const session = { _id: '111111111111111111111111', owner: '222222222222222222222222', courseId: '333333333333333333333333',
    currentVersionId: '777777777777777777777777', materialIds: ['444444444444444444444444'], objectiveIds: ['555555555555555555555555'],
    instructions: 'Revise only the existing image-ordering task instructions using the selected course evidence.' };
  const current = { _id: session.currentVersionId, owner: session.owner, sessionId: session._id, contentId: 'teacher-ordering-content' };
  const context = { course: { _id: session.courseId }, materials: [{ _id: session.materialIds[0], name: 'Synthetic ordering glossary',
    processingStatus: 'completed', updatedAt: '2026-10-15' }], objectives: [{ _id: session.objectiveIds[0],
    text: longObjective ? 'LONG_OBJECTIVE_CONTENT'.repeat(1200) : 'Recall the source vocabulary.', updatedAt: '2026-10-15' }] };
  const resolveContext = jest.fn(async () => clone(context)), resolveTemplate = jest.fn(async () => clone(template));
  const complete = jest.fn(async options => {
    if (options.jsonSchema?.name === 'studio_image_sequencing_task_text') return { model: 'offline-draft', content: JSON.stringify({
      title: 'A new CREATE display label', params: { textPatches: [{ slotId: 'image-sequencing-task-description-slot', text: revised }] } }) };
    if (options.jsonSchema?.name === 'question_semantic_review') return { model: 'offline-review', content: JSON.stringify(passed) };
    throw new Error('Unexpected completion scope.');
  });
  // Omit catalog exactly as the production authoring service does.
  const plan = await proposeNativeActivityRevision({ session, current, template,
    latestRequest: 'Revise only the image-ordering task wording using the selected glossary. Preserve images, correct order and optional audio.', resolveContext });
  const run = { _id: '666666666666666666666666', owner: session.owner, sessionId: session._id, leaseToken: 'offline-lease' };
  const sourceReference = { materialId: session.materialIds[0], materialName: 'Glossary.pdf', sourceFile: 'Glossary.pdf',
    chunkIndex: 1, pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'Colors inspire artists. Rain fills rivers.',
    relevanceScore: 0.9, section: 'Listening vocabulary', sectionId: 'listening' };
  const persistPaid = jest.fn(async () => {});
  const author = createNativeActivityAuthoring({ resolveContext, resolveTemplate, complete, persistPaid,
    operation: async (_kind, _title, work) => work(),
    buildContext: jest.fn(async () => ({ context: sourceReference.excerpt, sources: [sourceReference] })) });
  return { source, template, session, current, context, plan, run, resolveContext, resolveTemplate, complete, persistPaid, sourceReference, author,
    args: { session, run, plan, guard: async () => {}, checkpoint: async () => {} } };
}

describe('Image Sequencing actual native authoring and source scope', () => {
  test.each(['l10n','caption','alt'])('native-unstable protected %s is refused in production planning and direct generation before model use',async kind=>{
    const h=await harness(),params=h.template.params.params;
    if(kind==='l10n')params.l10n={checkAnswer:'Check &quot;words&quot;'};
    if(kind==='alt')params.altTaskDescription='Use &#34;Space&#34;';
    if(kind==='caption')params.sequenceImages[0].imageDescription='Teacher &quot;words&quot;';
    const before=clone(h.template);
    await expect(proposeNativeActivityRevision({session:h.session,current:h.current,template:h.template,
      latestRequest:'Revise only the existing image-ordering task wording.',resolveContext:h.resolveContext}))
      .rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400});
    await expect(generateStudioActivity({library:h.template.library,template:h.template,
      instructions:'Revise only the existing image-ordering task wording.',complete:h.complete}))
      .rejects.toMatchObject({code:'H5P_AI_INPUT',status:400});
    expect(h.complete).not.toHaveBeenCalled();expect(h.template).toEqual(before);
  });
  test('the production omitted-catalog path creates a reviewed candidate and replays its run checkpoint without new calls', async () => {
    const h = await harness(), result = await h.author(h.args);
    expect(h.plan.activityReviewContextVersion).toBe(IMAGE_SEQUENCING_REVIEW_CONTEXT_VERSION);
    expect(h.complete).toHaveBeenCalledTimes(2);
    expect(result.document.library).toBe('H5P.ImageSequencing 1.1');
    expect(result.document.metadata).toEqual(h.source.metadata);
    expect(result.document.parameters.taskDescription).toContain(revised);
    const remap = value => Array.isArray(value) ? value.map(remap) : value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
        key === 'path' && typeof child === 'string' ? `../content/${h.current.contentId}/${child}` : remap(child)])) : value;
    expect(result.document.parameters.sequenceImages).toEqual(remap(h.source.parameters.sequenceImages));
    expect(await h.author(h.args)).toEqual(result);
    expect(h.complete).toHaveBeenCalledTimes(2);
    await expect(validateNativeSourceContract({ session: h.session, contract: result.nativeSourceContract,
      resolveContext: h.resolveContext, resolveTemplate: h.resolveTemplate })).resolves.toMatchObject({ template: h.template });
    const prompt = h.complete.mock.calls[0][0].prompt;
    expect(prompt).toContain('image-sequencing-task-description-slot');
    expect(prompt).not.toContain('Colors|Colours inspire artists.');
    expect(prompt).not.toContain('teacher-1.wav');
  });
  test('the trusted original task precedes an oversized objective in the real review prompt', async () => {
    const h = await harness({ longObjective: true });
    await h.author(h.args);
    const prompt = h.complete.mock.calls[1][0].prompt;
    expect(prompt).toContain(original);
    expect(prompt.indexOf(original)).toBeLessThan(prompt.indexOf('LONG_OBJECTIVE_CONTENT'));
    expect(prompt).toContain('not compact textPatches');
    expect(prompt).toContain('human-uncertified');
  });
  test.each([undefined, 'image-sequencing-teacher-task-review-old', 'multimedia-choice-teacher-task-review-v2'])(
    'stale review scope %s is refused before source resolution or model use', async version => {
      const h = await harness(); h.plan.activityReviewContextVersion = version;
      await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_CONTRACT_CHANGED' });
      expect(h.complete).not.toHaveBeenCalled(); expect(h.resolveTemplate).not.toHaveBeenCalled();
    });
  test('a changed selected objective invalidates the source contract before buying a draft', async () => {
    const h = await harness(); h.context.objectives[0].text = 'Changed source objective.';
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_SOURCE_CHANGED' });
    expect(h.complete).not.toHaveBeenCalled();
  });
  test('a source caption change after planning is refused before model calls', async () => {
    const h = await harness(); h.template.params.params.sequenceImages[0].imageDescription = 'Another teacher caption.';
    await expect(validateNativeActivityRevisionPlan({ session: h.session, plan: h.plan,
      resolveContext: h.resolveContext, resolveTemplate: h.resolveTemplate })).rejects.toMatchObject({ code: 'AUTHORING_CONTRACT_CHANGED' });
    expect(h.complete).not.toHaveBeenCalled();
  });
});

describe('Image Sequencing preserves the normal semantic verdict boundary', () => {
  test.each(Object.keys(passed).filter(key => typeof passed[key] === 'boolean'))('a false %s verdict remains fatal', async key => {
    const source = imageSequencingOwnedFixture().source;
    const complete = jest.fn(async () => ({ content: JSON.stringify({ ...passed, [key]: false, issues: ['Synthetic rejection.'] }) }));
    await expect(reviewQuestionSemantics({ questionText: 'Arrange the same teacher images according to the original task.', content: source.parameters }, {
      questionType: source.library, instructorContext: original, complete
    })).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', rejectedDraft: { reviewSummary: { checks: { [key]: false } } } });
    expect(complete).toHaveBeenCalledTimes(1);
  });
  test.each(['Replace the teacher images.', 'Change the source order.', 'Edit captions and change settings.'])(
    'protected request %s fails before model use', async instructions => {
      const source = imageSequencingOwnedFixture().source, complete = jest.fn();
      await expect(generateStudioActivity({ library: source.library, instructions,
        template: { library: source.library, params: { params: source.parameters, metadata: source.metadata } }, complete }))
        .rejects.toMatchObject({ code: 'H5P_AI_INPUT' });
      expect(complete).not.toHaveBeenCalled();
    });
});
