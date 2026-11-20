import fs from 'node:fs/promises';
import { describe, expect, jest, test } from '@jest/globals';
import { createNativeActivityAuthoring, proposeNativeActivityRevision, validateNativeActivityRevisionPlan,
  validateNativeSourceContract } from '../../services/authoring/nativeActivityAuthoring.js';
import { createNativeTemplateAdopter } from '../../services/authoring/nativeTemplateAdoption.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import { IMAGE_MULTIPLE_HOTSPOT_QUESTION_REVIEW_CONTEXT_VERSION } from '../../services/imageMultipleHotspotQuestionActivityContracts.js';
import { imageMultipleHotspotQuestionOwnedFixture } from '../fixtures/imageMultipleHotspotQuestionOwnedFixture.js';

const clone = value => structuredClone(value);
const original = 'ORIGINAL_MULTIPLE_TARGET_17: find the two original teacher hazard regions.';
const revised = 'Find the two original teacher-defined hazard regions. Recall that safety inspections identify hazards before work starts.';
const passed = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
  followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };

async function harness({ longObjective = false } = {}) {
  const source = imageMultipleHotspotQuestionOwnedFixture().source;
  source.parameters.imageMultipleHotspotQuestion.hotspotSettings.taskDescription = original;
  const template = { library: source.library, params: { params: clone(source.parameters), metadata: clone(source.metadata) } };
  const session = { _id: '111111111111111111111111', owner: '222222222222222222222222', courseId: '333333333333333333333333',
    currentVersionId: '777777777777777777777777', materialIds: ['444444444444444444444444'], objectiveIds: ['555555555555555555555555'],
    instructions: 'Revise only the existing multiple-hotspot task instructions using the selected course evidence.' };
  const current = { _id: session.currentVersionId, owner: session.owner, sessionId: session._id, contentId: 'teacher-ordering-content' };
  const context = { course: { _id: session.courseId }, materials: [{ _id: session.materialIds[0], name: 'Synthetic safety glossary',
    processingStatus: 'completed', updatedAt: '2026-10-15' }], objectives: [{ _id: session.objectiveIds[0],
    text: longObjective ? 'LONG_OBJECTIVE_CONTENT'.repeat(1200) : 'Recall the source vocabulary.', updatedAt: '2026-10-15' }] };
  const resolveContext = jest.fn(async () => clone(context)), resolveTemplate = jest.fn(async () => clone(template));
  const complete = jest.fn(async options => {
    if (options.jsonSchema?.name === 'studio_image_multiple_hotspot_question_task_text') return { model: 'offline-draft', content: JSON.stringify({
      title: 'A new CREATE display label', params: { textPatches: [{ slotId: 'find-multiple-hotspots-task-description-slot', text: revised }] } }) };
    if (options.jsonSchema?.name === 'question_semantic_review') return { model: 'offline-review', content: JSON.stringify(passed) };
    throw new Error('Unexpected completion scope.');
  });
  // Omit catalog exactly as the production authoring service does.
  const plan = await proposeNativeActivityRevision({ session, current, template,
    latestRequest: 'Revise only the multiple-hotspot task wording using the selected glossary. Preserve the image, correct regions, threshold and feedback.', resolveContext });
  const run = { _id: '666666666666666666666666', owner: session.owner, sessionId: session._id, leaseToken: 'offline-lease' };
  const sourceReference = { materialId: session.materialIds[0], materialName: 'Safety.pdf', sourceFile: 'Safety.pdf',
    chunkIndex: 1, pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'Safety inspections identify hazards before work starts.',
    relevanceScore: 0.9, section: 'Listening vocabulary', sectionId: 'listening' };
  const persistPaid = jest.fn(async () => {});
  const author = createNativeActivityAuthoring({ resolveContext, resolveTemplate, complete, persistPaid,
    operation: async (_kind, _title, work) => work(),
    buildContext: jest.fn(async () => ({ context: sourceReference.excerpt, sources: [sourceReference] })) });
  return { source, template, session, current, context, plan, run, resolveContext, resolveTemplate, complete, persistPaid, sourceReference, author,
    args: { session, run, plan, guard: async () => {}, checkpoint: async () => {} } };
}

describe('Find Multiple Hotspots actual native authoring and source scope', () => {
  test.each(['title','name','feedback'])('native-unstable protected%s refused before planning/direct generation model',async kind=>{
    const h=await harness(),root=h.template.params.params.imageMultipleHotspotQuestion;
    if(kind==='title')root.backgroundImageSettings.questionTitle='Teacher &quot;words&quot;';
    if(kind==='name')root.hotspotSettings.hotspotName='Teacher &#34;regions&#34;';
    if(kind==='feedback')root.hotspotSettings.hotspot[0].userSettings.feedbackText='Teacher &quot;feedback&quot;';
    const before=clone(h.template);
    await expect(proposeNativeActivityRevision({session:h.session,current:h.current,template:h.template,
      latestRequest:'Revise only the existing multiple-hotspot task wording.',resolveContext:h.resolveContext})).rejects.toMatchObject({code:'H5P_MEDIA_CONTENT',status:400});
    await expect(generateStudioActivity({library:h.template.library,template:h.template,instructions:'Revise only the existing task wording.',complete:h.complete})).rejects.toMatchObject({code:'H5P_AI_INPUT',status:400});
    expect(h.complete).not.toHaveBeenCalled();expect(h.template).toEqual(before);
  });
  test('the production omitted-catalog path creates a reviewed candidate and replays its run checkpoint without new calls', async () => {
    const h = await harness(), result = await h.author(h.args);
    expect(h.plan.activityReviewContextVersion).toBe(IMAGE_MULTIPLE_HOTSPOT_QUESTION_REVIEW_CONTEXT_VERSION);
    expect(h.complete).toHaveBeenCalledTimes(2);
    const reviewed=h.complete.mock.calls[1][0].prompt;expect(reviewed).toContain('Teacher correct region');expect(reviewed).toContain('Teacher incorrect region');expect(reviewed).toContain('effectiveRequiredCount');
    expect(result.document.library).toBe('H5P.ImageMultipleHotspotQuestion 1.0');
    expect(result.document.metadata).toEqual(h.source.metadata);
    expect(result.document.parameters.imageMultipleHotspotQuestion.hotspotSettings.taskDescription).toContain(revised);
    const remap = value => Array.isArray(value) ? value.map(remap) : value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
        key === 'path' && typeof child === 'string' ? `../content/${h.current.contentId}/${child}` : remap(child)])) : value;
    expect(result.document.parameters.imageMultipleHotspotQuestion.backgroundImageSettings).toEqual(remap(h.source.parameters.imageMultipleHotspotQuestion.backgroundImageSettings));
    expect(result.document.parameters.imageMultipleHotspotQuestion.hotspotSettings.hotspot).toEqual(h.source.parameters.imageMultipleHotspotQuestion.hotspotSettings.hotspot);
    expect(result.document.parameters.imageMultipleHotspotQuestion.hotspotSettings.numberHotspots).toBe(2);
    expect(await h.author(h.args)).toEqual(result);
    expect(h.complete).toHaveBeenCalledTimes(2);
    await expect(validateNativeSourceContract({ session: h.session, contract: result.nativeSourceContract,
      resolveContext: h.resolveContext, resolveTemplate: h.resolveTemplate })).resolves.toMatchObject({ template: h.template });
    const prompt = h.complete.mock.calls[0][0].prompt;
    expect(prompt).toContain('find-multiple-hotspots-task-description-slot');
    expect(prompt).not.toContain('Colors|Colours inspire artists.');
    expect(prompt).not.toContain('teacher-1.wav');
  });
  test('complete original task and ALL feedback occur before long LO; typed overflow rejects before review transport',async()=>{
    const h=await harness({longObjective:true});
    await expect(h.author(h.args)).rejects.toMatchObject({code:'QUESTION_QUALITY_REVIEW',qualityFailureReason:'REVIEW_INPUT_LIMIT'});
    expect(h.complete).toHaveBeenCalledTimes(1);const prompt=h.complete.mock.calls[0][0].prompt;
    expect(prompt).toContain(original);
    expect(prompt.indexOf(original)).toBeLessThan(prompt.indexOf('LONG_OBJECTIVE_CONTENT'));
  });
  test.each([undefined, 'find-multiple-hotspots-teacher-task-review-old', 'multimedia-choice-teacher-task-review-v2'])(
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
  test('a source feedback change after planning is refused before model calls', async () => {
    const h = await harness(); h.template.params.params.imageMultipleHotspotQuestion.hotspotSettings.hotspot[0].userSettings.feedbackText = 'Another teacher feedback.';
    await expect(validateNativeActivityRevisionPlan({ session: h.session, plan: h.plan,
      resolveContext: h.resolveContext, resolveTemplate: h.resolveTemplate })).rejects.toMatchObject({ code: 'AUTHORING_CONTRACT_CHANGED' });
    expect(h.complete).not.toHaveBeenCalled();
  });
});

describe('Find Multiple Hotspots preserves the normal semantic verdict boundary', () => {
  test.each(Object.keys(passed).filter(key => typeof passed[key] === 'boolean'))('a false %s verdict remains fatal', async key => {
    const source = imageMultipleHotspotQuestionOwnedFixture().source;
    const complete = jest.fn(async () => ({ content: JSON.stringify({ ...passed, [key]: false, issues: ['Synthetic rejection.'] }) }));
    await expect(reviewQuestionSemantics({ questionText: 'Find the two original teacher-defined hazard regions.', content: source.parameters }, {
      questionType: source.library, instructorContext: original, complete
    })).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', rejectedDraft: { reviewSummary: { checks: { [key]: false } } } });
    expect(complete).toHaveBeenCalledTimes(1);
  });
  test.each(['Replace the teacher background image.', 'Change the source order.', 'Edit the feedback.', 'Set numberHotspots to1.'])(
    'protected request %s fails before model use', async instructions => {
      const source = imageMultipleHotspotQuestionOwnedFixture().source, complete = jest.fn();
      await expect(generateStudioActivity({ library: source.library, instructions,
        template: { library: source.library, params: { params: source.parameters, metadata: source.metadata } }, complete }))
        .rejects.toMatchObject({ code: 'H5P_AI_INPUT' });
      expect(complete).not.toHaveBeenCalled();
    });
});

describe('typed review transport and actual Studio default adoption requirements',()=>{
  test.each(['find-multiple-hotspots','H5P.ImageMultipleHotspotQuestion 1.0'])('overlong assembled context%s refuses before transport',async questionType=>{
    const complete=jest.fn();await expect(reviewQuestionSemantics({questionText:'Existing teacher task',content:{}},{questionType,instructorContext:'x'.repeat(16001),complete}))
      .rejects.toMatchObject({code:'QUESTION_QUALITY_REVIEW',qualityFailureReason:'REVIEW_INPUT_LIMIT'});expect(complete).not.toHaveBeenCalled();
  });
  test('actual H5PStudio typed default request reaches native source planning instead of Memory fallback or false positive',async()=>{
    const source=await fs.readFile(new URL('../../../../src/pages/H5PStudio.tsx',import.meta.url),'utf8');
    const instructions=source.match(/selectedMediaType === 'find-multiple-hotspots'\s*\? '([^']+)'/)[1];
    expect(instructions).toContain('existing task instructions');expect(instructions).toContain('completion threshold');expect(instructions).not.toContain('card descriptions');
    const h=await harness();await expect(proposeNativeActivityRevision({session:{...h.session,instructions},current:h.current,template:h.template,
      latestRequest:'Revise only the existing task wording using the selected source.',resolveContext:h.resolveContext})).resolves.toMatchObject({activityReviewContextVersion:IMAGE_MULTIPLE_HOTSPOT_QUESTION_REVIEW_CONTEXT_VERSION});
    await expect(generateStudioActivity({library:h.template.library,template:h.template,instructions,complete:h.complete})).resolves.toMatchObject({document:{library:h.template.library}});
    expect(h.complete).toHaveBeenCalledTimes(1);
  });
});

describe('actual typed owned-source adoption boundary',()=>{
  async function fixture(){
    const source=imageMultipleHotspotQuestionOwnedFixture().source;
    const owner='11'.repeat(12),session={_id:'22'.repeat(12),owner,currentVersionId:null,candidateVersionId:null,activeRunId:null};
    const Run={init:jest.fn(async()=>{}),findOne:jest.fn(async()=>null),create:jest.fn(async input=>({_id:'33'.repeat(12),...input})),exists:jest.fn(async()=>true),updateOne:jest.fn(async()=>({modifiedCount:1}))};
    const Version={init:jest.fn(async()=>{}),findOne:jest.fn(async()=>null),updateOne:jest.fn(async()=>({modifiedCount:1}))},Session={updateOne:jest.fn(async()=>({modifiedCount:1}))};
    const read=jest.fn(async()=>({library:source.library,params:{params:clone(source.parameters),metadata:clone(source.metadata)}}));
    const cloneNative=jest.fn(async(_id,_owner,parameters,metadata)=>({library:source.library,parameters:clone(parameters),metadata:clone(metadata)}));
    const save=jest.fn(async input=>{await input.assertActive();return{_id:'44'.repeat(12),library:input.document.library,title:input.document.metadata.title,state:'draft'};});
    return{source,owner,session,read,cloneNative,save,Run,Version,Session,adopt:createNativeTemplateAdopter({Run,Version,Session,read,clone:cloneNative,save})};
  }
  test('real adoption validates teacher rootmetadata and clones a protected accepted baseline without any model',async()=>{
    const h=await fixture(),result=await h.adopt({session:h.session,owner:h.owner,contentId:'teacher-multiple'});
    expect(result.library).toBe(h.source.library);expect(h.cloneNative).toHaveBeenCalledWith('teacher-multiple',h.owner,h.source.parameters,h.source.metadata);
    expect(h.save.mock.calls[0][0]).toMatchObject({representation:'native-fork',document:{parameters:h.source.parameters,metadata:h.source.metadata}});
    expect(h.Version.updateOne).toHaveBeenCalledWith(expect.objectContaining({owner:h.owner,sessionId:h.session._id}),{$set:{state:'accepted'}});
    expect(h.Run.exists).toHaveBeenCalledWith(expect.objectContaining({owner:h.owner,sessionId:h.session._id,status:'running'}));
  });
  test.each([s=>{s.metadata.title='Teacher "unstable"';},s=>{s.metadata.extraTitle='Changed alias';},s=>{s.parameters.imageMultipleHotspotQuestion.hotspotSettings.numberHotspots=-1;},s=>{s.library='H5P.MemoryGame 1.3';}])
  ('invalid/cross-type source refuses before clone/save/run creation %#',async change=>{const h=await fixture();change(h.source);await expect(h.adopt({session:h.session,owner:h.owner,contentId:'teacher-multiple'})).rejects.toThrow();expect(h.cloneNative).not.toHaveBeenCalled();expect(h.save).not.toHaveBeenCalled();expect(h.Run.create).not.toHaveBeenCalled();});
  test('another teacher is refused before reading source or copying bytes',async()=>{const h=await fixture();await expect(h.adopt({session:h.session,owner:'55'.repeat(12),contentId:'teacher-multiple'})).rejects.toMatchObject({code:'AUTHORING_TEMPLATE_INPUT'});expect(h.read).not.toHaveBeenCalled();expect(h.cloneNative).not.toHaveBeenCalled();});
});
