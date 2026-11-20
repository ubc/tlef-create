import fs from 'node:fs/promises';
import { describe, expect, jest, test } from '@jest/globals';
import { createNativeActivityAuthoring, proposeNativeActivityRevision, validateNativeActivityRevisionPlan,
  validateNativeSourceContract } from '../../services/authoring/nativeActivityAuthoring.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import { VIRTUAL_TOUR_REVIEW_CONTEXT_VERSION,VIRTUAL_TOUR_NATIVE_REVIEW_GUIDANCE } from '../../services/virtualTourActivityContracts.js';
import { VirtualTourOwnedTemplatePolicy as policy } from '../../services/ownedMediaPolicies/virtualTourOwnedTemplatePolicy.js';
import { virtualTourOwnedFixture } from '../fixtures/virtualTourOwnedFixture.js';
import { mapH5PMediaPaths } from '../../utils/h5pMediaReferences.js';

const clone = structuredClone;
const revised = 'Safety inspections identify hazards before work starts.\nReporting hazards protects workers.';
const passed = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
  followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };
async function harness({ longObjective = false, reviewVerdict = passed } = {}) {
  const source = virtualTourOwnedFixture({ actions: 'all', audio: true }).source;
  source.parameters.threeImage.scenes[0].scenedescription = '<p>ORIGINAL_TEACHER_SCENE_18: safety inspection reading.</p>';
  source.parameters.threeImage.scenes[0].interactions.find(item => item.action.library === 'H5P.AdvancedText 1.1').action.metadata.path
    = source.parameters.threeImage.scenes[0].scenesrc.path;
  const template = { library: source.library, params: { params: clone(source.parameters), metadata: clone(source.metadata) } };
  const session = { _id: '11'.repeat(12), owner: '22'.repeat(12), courseId: '33'.repeat(12), currentVersionId: '77'.repeat(12),
    materialIds: ['44'.repeat(12)], objectiveIds: ['55'.repeat(12)], instructions: 'Revise only existing scene descriptions and AdvancedText reading bodies using selected course evidence.' };
  const current = { _id: session.currentVersionId, owner: session.owner, sessionId: session._id, contentId: 'teacher-tour-content' };
  const context = { course: { _id: session.courseId }, materials: [{ _id: session.materialIds[0], name: 'Safety glossary',
    processingStatus: 'completed', updatedAt: '2026-10-16' }], objectives: [{ _id: session.objectiveIds[0],
    text: longObjective ? 'LONG_OBJECTIVE_18'.repeat(1200) : 'Recall source safety relationships.', updatedAt: '2026-10-16' }] };
  const resolveContext = jest.fn(async () => clone(context)), resolveTemplate = jest.fn(async () => clone(template));
  const complete = jest.fn(async options => {
    if (options.jsonSchema?.name === 'studio_virtual_tour_reading_text') {
      const inventory = options.jsonSchema.schema.properties.params.properties.textPatches.items.anyOf;
      return { model: 'offline-draft', content: JSON.stringify({ title: 'A new planning label', params: {
        textPatches: inventory.map(item => ({ slotId: item.properties.slotId.enum[0], text: revised })) } }) };
    }
    if (options.jsonSchema?.name === 'question_semantic_review') return { model: 'offline-review', content: JSON.stringify(reviewVerdict) };
    throw new Error('Unexpected completion scope.');
  });
  const plan = await proposeNativeActivityRevision({ session, current, template,
    latestRequest: 'Revise only existing scene reading using selected safety evidence.', resolveContext });
  const run = { _id: '66'.repeat(12), owner: session.owner, sessionId: session._id, leaseToken: 'offline-tour-lease' };
  const sourceReference = { materialId: session.materialIds[0], materialName: 'Safety.pdf', sourceFile: 'Safety.pdf', chunkIndex: 1,
    pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: revised, relevanceScore: 0.9, section: 'Safety', sectionId: 'safety' };
  const persistPaid = jest.fn(async () => {});
  const author = createNativeActivityAuthoring({ resolveContext, resolveTemplate, complete, persistPaid,
    operation: async (_kind, _title, work) => work(), buildContext: jest.fn(async () => ({ context: revised, sources: [sourceReference] })) });
  return { source, template, session, current, context, plan, run, resolveContext, resolveTemplate, complete, persistPaid, sourceReference,
    author, args: { session, run, plan, guard: async () => {}, checkpoint: async () => {} } };
}

describe('actual native Virtual Tour authoring orchestration', () => {
  test('omitted-catalog production path reviews the complete tour, preserves protected files/metadata and replays its checkpoint', async () => {
    const h = await harness(), result = await h.author(h.args);
    expect(h.plan.activityReviewContextVersion).toBe(VIRTUAL_TOUR_REVIEW_CONTEXT_VERSION);
    expect(h.complete).toHaveBeenCalledTimes(2); expect(result.document.library).toBe(h.source.library);
    expect(result.document.metadata).toEqual(h.source.metadata);
    expect(policy.extractSlots(result.document.parameters).map(slot => slot.text)).toEqual(Array(4).fill(revised));
    const mapped = mapH5PMediaPaths(h.source.parameters, path => `../content/${h.current.contentId}/${path}`);
    expect(policy.stripProtected(result.document.parameters)).toEqual(policy.stripProtected(mapped));
    expect(result.sourceReferences).toEqual([h.sourceReference]);
    expect(await h.author(h.args)).toEqual(result); expect(h.complete).toHaveBeenCalledTimes(2);
    await expect(validateNativeSourceContract({ session: h.session, contract: result.nativeSourceContract,
      resolveContext: h.resolveContext, resolveTemplate: h.resolveTemplate })).resolves.toMatchObject({ template: h.template });
    const draft = h.complete.mock.calls[0][0].prompt, reviewed = h.complete.mock.calls[1][0].prompt;
    expect(draft).toContain('ORIGINAL_TEACHER_SCENE_18'); expect(draft).toContain('Teacher correct statement.');
    expect(draft).not.toContain('teacher-tour.mp4'); expect(reviewed).toContain('originalTeacherScenes');
    expect(reviewed).toContain('Teacher correct answer.'); expect(reviewed).toContain('not an aggregated graded question');
    expect(VIRTUAL_TOUR_REVIEW_CONTEXT_VERSION).toBe('virtual-tour-teacher-reading-review-v2');
    expect(reviewed).toContain(VIRTUAL_TOUR_NATIVE_REVIEW_GUIDANCE);expect(reviewed).toContain('SERVER-PRODUCED NATIVE READING REPRESENTATION');
    const mergedReading=result.document.parameters.threeImage.scenes[0].scenedescription;
    expect(mergedReading).toBe('<p>Safety inspections identify hazards before work starts.<br />Reporting hazards protects workers.</p>');
    expect(reviewed).toContain(mergedReading);
  });
  test.each([undefined, 'virtual-tour-teacher-reading-review-v1', 'virtual-tour-teacher-reading-old', 'find-multiple-hotspots-teacher-task-review-v1'])(
    'stale review scope%s is rejected before resolving a source or buying a model call', async version => {
      const h = await harness(); h.plan.activityReviewContextVersion = version;
      await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_CONTRACT_CHANGED' });
      expect(h.complete).not.toHaveBeenCalled(); expect(h.resolveTemplate).not.toHaveBeenCalled();
    });
  test('an old-v1 completed native source contract cannot be accepted or replayed under v2',async()=>{
    const h=await harness(),result=await h.author(h.args),oldContract=clone(result.nativeSourceContract);oldContract.activityReviewContextVersion='virtual-tour-teacher-reading-review-v1';
    h.resolveTemplate.mockClear();h.resolveContext.mockClear();
    await expect(validateNativeSourceContract({session:h.session,contract:oldContract,resolveContext:h.resolveContext,resolveTemplate:h.resolveTemplate})).rejects.toMatchObject({code:'AUTHORING_CONTRACT_CHANGED'});
    expect(h.resolveTemplate).not.toHaveBeenCalled();expect(h.resolveContext).not.toHaveBeenCalled();
    const state=clone(h.run.result.nativeActivity);state.output.nativeSourceContract=oldContract;
    await expect(h.author({...h.args,resumeState:state})).rejects.toMatchObject({code:'AUTHORING_CONTRACT_CHANGED'});expect(h.complete).toHaveBeenCalledTimes(2);
  });
  test.each(Object.keys(passed).filter(key=>typeof passed[key]==='boolean'))('native orchestration representation guidance never overrides false%s',async key=>{
    const h=await harness({reviewVerdict:{...passed,[key]:false,issues:['Synthetic substantive rejection remains fatal.']}});
    await expect(h.author(h.args)).rejects.toMatchObject({code:'QUESTION_QUALITY_REVIEW',rejectedDraft:{reviewSummary:{checks:{[key]:false}}}});
    expect(h.complete).toHaveBeenCalledTimes(2);const prompt=h.complete.mock.calls[1][0].prompt;
    expect(prompt).toContain('SERVER-PRODUCED NATIVE READING REPRESENTATION');expect(prompt).toContain('<p>Safety inspections identify hazards before work starts.<br />Reporting hazards protects workers.</p>');
    expect(h.run.result.nativeActivity).not.toHaveProperty('output');
  });
  test('changed selected objective invalidates the planned source before draft transport', async () => {
    const h = await harness(); h.context.objectives[0].text = 'Changed objective';
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_SOURCE_CHANGED' }); expect(h.complete).not.toHaveBeenCalled();
  });
  test('a protected child-answer change after planning invalidates the native source contract', async () => {
    const h = await harness(); h.template.params.params.threeImage.scenes[0].interactions.find(item => item.action.library === 'H5P.SingleChoiceSet 1.11').action.params.choices[0].answers[0] = 'Changed protected key';
    await expect(validateNativeActivityRevisionPlan({ session: h.session, plan: h.plan, resolveContext: h.resolveContext,
      resolveTemplate: h.resolveTemplate })).rejects.toMatchObject({ code: 'AUTHORING_CONTRACT_CHANGED' });
    expect(h.complete).not.toHaveBeenCalled();
  });
  test('oversized assembled context keeps all source reading and rejects before reviewer transport', async () => {
    const h = await harness({ longObjective: true });
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', qualityFailureReason: 'REVIEW_INPUT_LIMIT' });
    expect(h.complete).toHaveBeenCalledTimes(1); expect(h.complete.mock.calls[0][0].prompt).toContain('ORIGINAL_TEACHER_SCENE_18');
  });
  test('the real Studio adoption default reaches the typed native strategy and preserves native title/metadata', async () => {
    const source = await fs.readFile(new URL('../../../../src/pages/H5PStudio.tsx', import.meta.url), 'utf8');
    const instructions = source.match(/selectedMediaType === 'virtual-tour'\s*\?\s*"([^"]+)"/)[1];
    expect(instructions).toContain('AdvancedText reading bodies'); expect(instructions).toContain('Do not change routes');
    const h = await harness();
    await expect(proposeNativeActivityRevision({ session: { ...h.session, instructions }, current: h.current, template: h.template,
      latestRequest: 'Revise only the existing scene reading.', resolveContext: h.resolveContext })).resolves.toMatchObject({ activityReviewContextVersion: VIRTUAL_TOUR_REVIEW_CONTEXT_VERSION });
    await expect(generateStudioActivity({ library: h.template.library, template: h.template, instructions, complete: h.complete }))
      .resolves.toMatchObject({ document: { library: h.template.library, metadata: h.source.metadata } });
    expect(h.complete).toHaveBeenCalledTimes(1);
  });
});

describe('native review and explicit protected-request boundaries', () => {
  test.each(Object.keys(passed).filter(key => typeof passed[key] === 'boolean'))('a false%s verdict stays fatal', async key => {
    const source = virtualTourOwnedFixture({ actions: 'all' }).source;
    const complete = jest.fn(async () => ({ content: JSON.stringify({ ...passed, [key]: false, issues: ['Synthetic rejection.'] }) }));
    await expect(reviewQuestionSemantics({ questionText: 'Read the teacher scene topics.', content: source.parameters }, {
      questionType: source.library, complete })).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', rejectedDraft: { reviewSummary: { checks: { [key]: false } } } });
    expect(complete).toHaveBeenCalledTimes(1);
  });
  test.each(['Change child questions.', 'Change the child answers.', 'Replace the panorama.', 'Move the scenes.', 'Edit the feedback.'])(
    'protected request%s fails before draft transport', async instructions => {
      const source = virtualTourOwnedFixture({ actions: 'all' }).source, complete = jest.fn();
      await expect(generateStudioActivity({ library: source.library, instructions,
        template: { library: source.library, params: { params: source.parameters, metadata: source.metadata } }, complete }))
        .rejects.toMatchObject({ code: 'H5P_AI_INPUT' });
      expect(complete).not.toHaveBeenCalled();
    });
  test.each(['virtual-tour', 'H5P.ThreeImage 0.5'])('overlong complete context%s is rejected before any reviewer transport', async questionType => {
    const complete = jest.fn();
    await expect(reviewQuestionSemantics({ questionText: 'Reading', content: {} }, { questionType, instructorContext: 'x'.repeat(16001), complete }))
      .rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', qualityFailureReason: 'REVIEW_INPUT_LIMIT' });
    expect(complete).not.toHaveBeenCalled();
  });
});
