import { expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { createNativeActivityAuthoring, proposeNativeActivityRevision, validateNativeSourceContract,
  nativeActivityInputHash } from '../../services/authoring/nativeActivityAuthoring.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { MULTIMEDIA_CHOICE_REVIEW_CONTEXT_VERSION } from '../../services/multimediaChoiceActivityContracts.js';
import { MultimediaChoiceOwnedTemplatePolicy } from '../../services/ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';
import { multimediaChoiceOwnedFixture } from '../fixtures/multimediaChoiceOwnedFixture.js';
import { digest } from '../../services/authoring/authoringContracts.js';

const clone = value => structuredClone(value);
const passed = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
  followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };
const originalTask = 'ORIGINAL_TEACHER_VISUAL_TARGET_14: select the existing teacher-designated images.';
const revisedTask = 'REVISED_TASK_14: select the existing teacher-designated images while recalling that energy drives motion.';

async function harness({ longObjective = false, omitCatalog = false } = {}) {
  const source = multimediaChoiceOwnedFixture({ header: true }).source;
  source.parameters.question = `<p>${originalTask}</p>`;
  const template = { library: source.library, params: { params: clone(source.parameters), metadata: clone(source.metadata) } };
  const session = { _id: '111111111111111111111111', owner: '222222222222222222222222', courseId: '333333333333333333333333',
    currentVersionId: '777777777777777777777777', materialIds: ['444444444444444444444444'],
    objectiveIds: ['555555555555555555555555'], instructions: 'Revise only the existing question wording using the selected course evidence.' };
  const current = { _id: session.currentVersionId, owner: session.owner, sessionId: session._id, contentId: 'teacher-owned-choice-content' };
  let context = { course: { _id: session.courseId }, materials: [{ _id: session.materialIds[0], name: 'Synthetic physics glossary',
    processingStatus: 'completed', updatedAt: '2026-10-15T00:00:00.000Z' }], objectives: [{ _id: session.objectiveIds[0],
    text: longObjective ? 'LONG_OBJECTIVE_CONTENT'.repeat(1200) : 'Explain how energy drives motion.', updatedAt: '2026-10-15T00:00:00.000Z' }] };
  const catalog = getStudioCatalog(), resolveContext = jest.fn(async () => clone(context));
  const resolveTemplate = jest.fn(async () => clone(template));
  const complete = jest.fn(async options => {
    if (options.jsonSchema?.name === 'studio_multimedia_choice_question_text') {
      const slot = options.jsonSchema.schema.properties.params.properties.textPatches.items.properties.slotId.enum[0];
      return { content: JSON.stringify({ title: 'Source-grounded visual choice wording',
        params: { textPatches: [{ slotId: slot, text: revisedTask }] } }), model: 'offline-draft' };
    }
    if (options.jsonSchema?.name === 'question_semantic_review') return { content: JSON.stringify(passed), model: 'offline-review' };
    throw new Error('Unexpected completion scope');
  });
  const plan = await proposeNativeActivityRevision({ session, current, template,
    latestRequest: 'Revise only the existing question body using the selected glossary; retain the same teacher target and image answers.',
    ...(omitCatalog ? {} : { catalog }), resolveContext });
  const run = { _id: '666666666666666666666666', owner: session.owner, sessionId: session._id, leaseToken: 'test-lease' };
  const checkpoint = jest.fn(async () => {}), persistPaid = jest.fn(async () => {});
  const author = createNativeActivityAuthoring({ resolveContext, resolveTemplate, complete, persistPaid,
    operation: async (_kind, _title, work) => work(),
    buildContext: jest.fn(async () => ({ context: 'Energy drives motion.', sources: [{ materialId: session.materialIds[0],
      materialName: 'Synthetic physics glossary', excerpt: 'Energy drives motion.', chunkIndex: 0, relevanceScore: 0.9 }] })) });
  return { session, current, source, template, catalog, resolveContext, resolveTemplate, complete, plan, run, persistPaid, author,
    args: { session, run, plan, ...(omitCatalog ? {} : { catalog }), guard: async () => {}, checkpoint },
    changeObjective() { context.objectives[0].text = 'A changed objective.'; } };
}

test('production calls without a catalog propose, generate, approve sources and replay the actual native candidate', async () => {
  const h = await harness({ omitCatalog: true });
  expect(h.args).not.toHaveProperty('catalog');
  expect(h.plan).toMatchObject({ library: h.source.library,
    activityReviewContextVersion: MULTIMEDIA_CHOICE_REVIEW_CONTEXT_VERSION });
  const result = await h.author(h.args);
  expect(h.complete).toHaveBeenCalledTimes(2);
  expect(result.document.metadata).toEqual(h.source.metadata);
  expect(result.document.parameters.question).toContain(revisedTask);
  await expect(validateNativeSourceContract({ session: h.session, contract: result.nativeSourceContract,
    resolveContext: h.resolveContext, resolveTemplate: h.resolveTemplate })).resolves.toMatchObject({ template: h.template });
  expect(await h.author(h.args)).toEqual(result);
  expect(h.complete).toHaveBeenCalledTimes(2);
  expect(h.persistPaid).toHaveBeenCalled();
});

test.each(['Teacher "quoted"', 'Teacher &amp; literal', 'Teacher &amp;amp; literal'])(
  'production catalog defaults still refuse unstable source metadata %s before evidence or model calls', async title => {
    const h = await harness({ omitCatalog: true });
    h.template.params.metadata.title = title;
    h.resolveContext.mockClear();
    await expect(proposeNativeActivityRevision({ session: h.session, current: h.current, template: h.template,
      latestRequest: 'Revise the existing question wording.', resolveContext: h.resolveContext }))
      .rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    h.plan.templateFingerprint = digest({ library: h.template.library, params: h.template.params });
    await expect(validateNativeSourceContract({ session: h.session, contract: h.plan,
      resolveContext: h.resolveContext, resolveTemplate: h.resolveTemplate }))
      .rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    expect(h.resolveContext).not.toHaveBeenCalled();
    expect(h.complete).not.toHaveBeenCalled();
    expect(h.persistPaid).not.toHaveBeenCalled();
  });

test('production catalog defaults preserve stale review-context rejection before resolving a template or buying a model call', async () => {
  const h = await harness({ omitCatalog: true });
  h.plan.activityReviewContextVersion = 'multimedia-choice-teacher-task-review-v1';
  h.resolveContext.mockClear();
  await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_CONTRACT_CHANGED', status: 409 });
  expect(h.resolveTemplate).not.toHaveBeenCalled();
  expect(h.resolveContext).not.toHaveBeenCalled();
  expect(h.complete).not.toHaveBeenCalled();
});

test('the actual Studio adoption brief and normal task-only message pass native production proposal feasibility', async () => {
  const h = await harness(), source = readFileSync(new URL('../../../../src/pages/H5PStudio.tsx', import.meta.url), 'utf8');
  const instructions = source.match(/selectedMediaType === 'multimedia-choice'\s*\? '([^']+)'/)?.[1];
  expect(instructions).toContain('existing question wording in this saved Multimedia Choice');
  h.session.instructions = instructions;
  const plan = await proposeNativeActivityRevision({ session: h.session, current: h.current, template: h.template,
    latestRequest: 'Revise only the existing question wording using selected source evidence. Keep the same teacher-defined target and image choices.',
    catalog: h.catalog, resolveContext: h.resolveContext });
  expect(plan.instructions).toContain(instructions);
  expect(plan).toMatchObject({ library: 'H5P.MultiMediaChoice 0.3', activityReviewContextVersion: MULTIMEDIA_CHOICE_REVIEW_CONTEXT_VERSION });
  for (const latestRequest of ['Replace images.', 'Change the correct answer.', 'Inspect the images.',
    'Revise question wording, but change the target.', '保留图片，然后修改正确标记']) {
    await expect(proposeNativeActivityRevision({ session: h.session, current: h.current, template: h.template,
      latestRequest, catalog: h.catalog, resolveContext: h.resolveContext })).rejects.toMatchObject({ code: 'H5P_AI_INPUT' });
  }
  expect(h.complete).not.toHaveBeenCalled();
});

test('the real dedicated Studio strategy and native reviewer retain original target context, media authority and zero-call completed replay', async () => {
  const h = await harness(), result = await h.author(h.args);
  expect(h.complete).toHaveBeenCalledTimes(2);
  expect(h.complete.mock.calls[0][0].jsonSchema.name).toBe('studio_multimedia_choice_question_text');
  const prompt = h.complete.mock.calls[1][0].prompt;
  expect(prompt).toContain(originalTask); expect(prompt).toContain(revisedTask);
  const instructor = JSON.parse(prompt.split('INSTRUCTOR CONTEXT (task data): ')[1].split('\n\nCURRENT INSTRUCTOR REQUEST')[0]);
  expect(instructor.trustedBaselineTaskInstructions.originalTeacherTask).toBe(originalTask);
  expect(instructor.trustedBaselineTaskInstructions.reviewTask).toContain('teacher');
  expect(JSON.stringify(instructor.trustedBaselineTaskInstructions)).not.toMatch(/"correct":|\.png|subContentId|copyright/);
  expect(result.document.parameters.question).toContain('REVISED_TASK_14');
  const expected = clone(h.source.parameters);
  const relocatedImages = [expected.media.type, ...expected.options.map(option => option.media)];
  expect(relocatedImages).toHaveLength(4);
  for (const child of relocatedImages) {
    expect(child.params.file.path).toMatch(/^images\/view-[123]\.png$/);
    child.params.file.path = `../content/${h.current.contentId}/${child.params.file.path}`;
  }
  expect(MultimediaChoiceOwnedTemplatePolicy.stripProtected(result.document.parameters))
    .toEqual(MultimediaChoiceOwnedTemplatePolicy.stripProtected(expected));
  expect(result.document.metadata.licenseExtras).toBe(h.source.metadata.licenseExtras);
  expect(result.document.metadata.changes).toEqual(h.source.metadata.changes);
  expect(result.document.metadata).toEqual(h.source.metadata);
  expect(result.reviewSummary.mediaInspection).toBe('not-performed');
  expect(result.nativeSourceContract).toMatchObject({ library: h.source.library,
    activityReviewContextVersion: MULTIMEDIA_CHOICE_REVIEW_CONTEXT_VERSION });
  expect(await h.author(h.args)).toEqual(result); expect(h.complete).toHaveBeenCalledTimes(2);
});

test('the trusted original question precedes long learning-objective context and survives the review context limit', async () => {
  const h = await harness({ longObjective: true }); await h.author(h.args);
  const prompt = h.complete.mock.calls[1][0].prompt;
  expect(prompt).toContain(originalTask); expect(prompt).toContain(revisedTask);
  expect(prompt.indexOf(originalTask)).toBeLessThan(prompt.indexOf('LONG_OBJECTIVE_CONTENT'));
});
test.each(['Teacher "quoted"','Teacher &amp; literal','Teacher &amp;amp; literal'])(
  'fresh revision and current-version source approval reject unstable native metadata %s before paid calls',async title=>{
    const h=await harness();h.template.params.metadata.title=title;h.resolveContext.mockClear();
    await expect(proposeNativeActivityRevision({session:h.session,current:h.current,template:h.template,latestRequest:'Revise the existing question wording.',
      catalog:h.catalog,resolveContext:h.resolveContext})).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400});
    expect(h.resolveContext).not.toHaveBeenCalled();expect(h.complete).not.toHaveBeenCalled();
    // Even an otherwise matching current source contract must independently
    // revalidate native metadata, not treat a matching hash as source admission.
    h.plan.templateFingerprint=digest({library:h.template.library,params:h.template.params});
    await expect(validateNativeSourceContract({session:h.session,contract:h.plan,catalog:h.catalog,
      resolveContext:h.resolveContext,resolveTemplate:h.resolveTemplate})).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400});
    expect(h.complete).not.toHaveBeenCalled();expect(h.resolveContext).not.toHaveBeenCalled();
  });

test.each([undefined, null, 'multimedia-choice-teacher-task-review-v1', 'multimedia-choice-teacher-task-review-old', 'find-the-hotspot-teacher-task-review-v2'])(
  'missing/stale/cross-library review version %j rejects a proposal before paid calls or template resolution', async activityReviewContextVersion => {
    const h = await harness(); h.plan.activityReviewContextVersion = activityReviewContextVersion;
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_CONTRACT_CHANGED' });
    expect(h.complete).not.toHaveBeenCalled(); expect(h.resolveTemplate).not.toHaveBeenCalled();
  });

test.each([undefined, null, 'multimedia-choice-teacher-task-review-v1', 'multimedia-choice-teacher-task-review-old'])(
  'an older accepted-candidate contract %j cannot acquire the new task-review scope', async activityReviewContextVersion => {
    const h = await harness(), result = await h.author(h.args);
    await expect(validateNativeSourceContract({ session: h.session,
      contract: { ...result.nativeSourceContract, activityReviewContextVersion }, catalog: h.catalog,
      resolveContext: h.resolveContext, resolveTemplate: h.resolveTemplate })).rejects.toMatchObject({ code: 'AUTHORING_CONTRACT_CHANGED' });
    expect(h.complete).toHaveBeenCalledTimes(2);
  });

test('the type-specific review scope changes paid input identity and changed evidence blocks completed replay', async () => {
  const h = await harness(), legacy = { ...h.plan }; delete legacy.activityReviewContextVersion;
  expect(nativeActivityInputHash(h.session, legacy)).not.toBe(nativeActivityInputHash(h.session, h.plan));
  await h.author(h.args); h.changeObjective();
  await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_SOURCE_CHANGED' });
  expect(h.complete).toHaveBeenCalledTimes(2);
});
