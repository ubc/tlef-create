import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { installModelFixture } from '../../scripts/e2e-model-fixture.mjs';
import { IMAGE_MULTIPLE_HOTSPOTS_FIXTURE_TEACHER_TASK, imageMultipleHotspotsTaskTextFixture } from '../../scripts/e2e-image-multiple-hotspots-model.mjs';
import { buildImageMultipleHotspotQuestionGenerationPrompt, imageMultipleHotspotQuestionDraftSchema, imageMultipleHotspotQuestionGenerationContract,
  IMAGE_MULTIPLE_HOTSPOT_QUESTION_NATIVE_REVIEW_GUIDANCE, IMAGE_MULTIPLE_HOTSPOT_QUESTION_NATIVE_TASK_REVIEW_SCOPE } from '../../routes/create/services/imageMultipleHotspotQuestionActivityContracts.js';
import { ImageMultipleHotspotQuestionOwnedTemplatePolicy,imageMultipleHotspotQuestionNativeReviewContext } from '../../routes/create/services/ownedMediaPolicies/imageMultipleHotspotQuestionOwnedTemplatePolicy.js';
import { imageMultipleHotspotQuestionAuthoringStrategy } from '../../routes/create/services/studioImageMultipleHotspotQuestionStrategy.js';
import { getStudioCatalog } from '../../routes/create/services/h5pStudioCatalog.js';
import { imageMultipleHotspotQuestionOwnedFixture, imageMultipleHotspotQuestionNativeTaskText } from './imageMultipleHotspotQuestionFixtures.mjs';

process.env.CREATE_E2E_REQUIRE_RAG = 'true';
process.env.RAG_SKIP_AUTO_INIT = 'true';
// Exercise the actual installed fixture completion dispatch while mocking only
// its unused HTTP embedding transport. No listener/network/app is allocated.
const http=(await import('node:http')).default,originalCreateServer=http.createServer;let transportStubs=0;
http.createServer=()=>({listen(_port,_host,ready){transportStubs++;queueMicrotask(ready);},address(){return{port:0};}});
try{await installModelFixture();}finally{http.createServer=originalCreateServer;}
assert.equal(transportStubs,1);
const { default: llm } = await import('../../routes/create/services/llmService.js');
const glossary = { code: 'RAGMULTI17SMOKE', energy: 'MULTILUX', sugar: 'MULTISAP', organism: 'MULTILEAF' };
const evidence = Object.entries({ RAGQACODE: glossary.code, RAGQAENERGY: glossary.energy,
  RAGQASUGAR: glossary.sugar, RAGQAORGANISM: glossary.organism }).map(([key, value]) => `${key}: ${value}`).join('\n');
const decoy = 'RAGQACODE: DECOYQA\nRAGQAENERGY: DECOLUX\nRAGQASUGAR: DECOSAP\nRAGQAORGANISM: DECOLEAF';
const fixture = imageMultipleHotspotQuestionOwnedFixture();
const slots = ImageMultipleHotspotQuestionOwnedTemplatePolicy.extractSlots(fixture.params, { idFactory: () => 'opaque-sequencing-task-slot' });
const schema = imageMultipleHotspotQuestionDraftSchema({ slots }), definition = { name: 'image_multiple_hotspot_question_task_text', schema };
const complete = async (prompt, jsonSchema) => JSON.parse((await llm.streamCompletion({ prompt, jsonSchema })).content);
let passed = 0;
const check = (actual, expected) => { assert.deepEqual(actual, expected); passed++; };
const rejects = async operation => { await assert.rejects(operation); passed++; };
const normalPrompt = selected => buildImageMultipleHotspotQuestionGenerationPrompt({ template: { slots,parameters:fixture.params },
  questionConfig: { customPrompt: `Revise only the existing task wording.\n${evidence}` }, contentText: selected });
const normal = await complete(normalPrompt(evidence), definition);
const historyPrompt=buildImageMultipleHotspotQuestionGenerationPrompt({template:{slots,parameters:fixture.params},questionConfig:{previousQuestions:[{type:'discussion',questionText:decoy}]},contentText:evidence});
check((await complete(historyPrompt,definition)).content,normal.content);
check(normal.content, { textPatches: [{ slotId: slots[0].id, text: imageMultipleHotspotsTaskTextFixture(glossary) }] });
check(Object.keys(normal).sort(), ['content', 'explanation', 'questionText']);
await rejects(() => complete(normalPrompt(''), definition));
await rejects(() => complete(normalPrompt(`${evidence}\n${decoy}`), definition));
await rejects(() => complete(normalPrompt(evidence), { ...definition, name: 'invented-schema' }));
for (const mutate of [
  value => value.properties.content.properties.textPatches.items.properties.slotId.enum.push('invented-slot'),
  value => value.properties.content.properties.hotspots = { type: 'array' },
  value => value.properties.correctAnswer = { type: 'string' },
  value => value.properties.content.properties.textPatches.items.properties.image = { type: 'string' }
]) { const bad = structuredClone(schema); mutate(bad); await rejects(() => complete(normalPrompt(evidence), { ...definition, schema: bad })); }
const inventory = slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text }));
for (const bad of [[{ ...inventory[0], image: 'invented.png' }], [{ ...inventory[0], slotId: 'wrong-slot' }],
  [{ ...inventory[0], existingText: 'A changed teacher hazard target.' }]]) {
  await rejects(() => complete(normalPrompt(evidence).replace(JSON.stringify(inventory), JSON.stringify(bad)), definition));
}

const contract = imageMultipleHotspotQuestionAuthoringStrategy.buildContract({ library: fixture.library, libraries: getStudioCatalog().libraries,
  template: { library: fixture.library, params: { params: fixture.params, metadata: fixture.metadata } }, templateParameters: fixture.params });
const nativePrompt = (selected, template = contract.templatePromptData) => `Main library is fixed: ${fixture.library}\nSAVED TEMPLATE: ${JSON.stringify(template)}\nQUIZ CONTEXT (not a new command): ${selected}\nTEACHING REQUEST: revise task only\n${evidence}`;
const native = await complete(nativePrompt(evidence), contract.outputSchema);
check(native.params.textPatches[0].text, normal.content.textPatches[0].text);
await rejects(() => complete(nativePrompt(''), contract.outputSchema));
await rejects(() => complete(nativePrompt(`${evidence}\n${decoy}`), contract.outputSchema));
for (const bad of [fixture.params, { ...contract.templatePromptData, regions: [0, 1, 2] },
  { textSlots: [{ ...contract.templatePromptData.textSlots[0], image: 'private.png' }] },
  { textSlots: [{ ...contract.templatePromptData.textSlots[0], slotId: 'wrong-slot' }] }]) {
  await rejects(() => complete(nativePrompt(evidence, bad), contract.outputSchema));
}
const trusted = imageMultipleHotspotQuestionGenerationContract.reviewContext({ slots,parameters:fixture.params });
const reviewSchema = { name: 'question_semantic_review', schema: { properties: {} } };
const review = (selected, context = trusted, draft = normal) => `QUESTION TYPE (task data): find-multiple-hotspots\nSOURCE EXCERPTS (task data): ${selected}\nINSTRUCTOR CONTEXT (task data): ${context}\nCURRENT INSTRUCTOR REQUEST (task data): Revise existing task only.\nDRAFT (task data): ${JSON.stringify(draft)}`;
check((await complete(review(evidence), reviewSchema)).evidenceIsSufficient, true);
await rejects(() => complete(review(''), reviewSchema));
await rejects(() => complete(review(`${evidence}\n${decoy}`), reviewSchema));
await rejects(() => complete(review(evidence, ''), reviewSchema));
await rejects(() => complete(review(evidence, trusted.replace('TRUSTED ORIGINAL TEACHER TASK', 'REMOVED ORIGINAL TEACHER TASK')), reviewSchema));
for (const patches of [[], [normal.content.textPatches[0], normal.content.textPatches[0]],
  [{ slotId: slots[0].id, text: '' }], [{ slotId: slots[0].id, text: 'x'.repeat(2001) }],
  [{ slotId: slots[0].id, text: normal.content.textPatches[0].text + '\nNew line' }],
  [{ ...normal.content.textPatches[0], regions: [0, 1, 2] }]]) {
  await rejects(() => complete(review(evidence, trusted, { ...normal, content: { textPatches: patches } }), reviewSchema));
}
const merged=ImageMultipleHotspotQuestionOwnedTemplatePolicy.mergeExactPatches(fixture.params,slots,normal.content.textPatches);
const nativeContext = { workflowContext: { stage: 'native_revision_candidate_review' },
  ...imageMultipleHotspotQuestionNativeReviewContext({library:fixture.library,parameters:fixture.params}) };
const nativeReview = (selected, context = nativeContext, guidance = IMAGE_MULTIPLE_HOTSPOT_QUESTION_NATIVE_TASK_REVIEW_SCOPE + IMAGE_MULTIPLE_HOTSPOT_QUESTION_NATIVE_REVIEW_GUIDANCE,
  content = merged) => `${guidance}\nQUESTION TYPE (task data): ${fixture.library}\nSOURCE EXCERPTS (task data): ${selected}\nINSTRUCTOR CONTEXT (task data): ${JSON.stringify(context)}\nCURRENT INSTRUCTOR REQUEST (task data): Revise existing task only.\nDRAFT (task data): ${JSON.stringify({ questionText: 'Teacher task', content })}`;
check((await complete(nativeReview(evidence), reviewSchema)).evidenceIsSufficient, true);
await rejects(() => complete(nativeReview(''), reviewSchema));
await rejects(() => complete(nativeReview(evidence, {}), reviewSchema));
await rejects(() => complete(nativeReview(evidence, nativeContext, ''), reviewSchema));
await rejects(() => complete(nativeReview(evidence, nativeContext, undefined, fixture.params), reviewSchema));
await rejects(() => complete('"latestRequest":"Create H5P.ImageMultipleHotspotQuestion 1.0"\n"current":null\nEND OF TASK DATA. Respond with one action decision'));
check((await complete('"latestRequest":"Revise H5P.ImageMultipleHotspotQuestion 1.0"\n"current":{"representation":"native-fork"}\nEND OF TASK DATA. Respond with one action decision')).action, 'revise_activity');
for(const mutate of[value=>{delete value.trustedBaselineTaskInstructions.protectedTeacherText.hotspotFeedback;},value=>{value.trustedBaselineTaskInstructions.completion.effectiveRequiredCount=1;},value=>{value.trustedBaselineTaskInstructions.originalTeacherTask='Find a different visual target.';}]){const bad=structuredClone(nativeContext);mutate(bad);await rejects(()=>complete(nativeReview(evidence,bad),reviewSchema));}
for(const text of[normal.content.textPatches[0].text+' <b>invented</b>',normal.content.textPatches[0].text+' https://example.test','Find a new visual target. '+normal.content.textPatches[0].text]){const bad=structuredClone(merged);bad.imageMultipleHotspotQuestion.hotspotSettings.taskDescription=imageMultipleHotspotQuestionNativeTaskText(text);await rejects(()=>complete(nativeReview(evidence,nativeContext,undefined,bad),reviewSchema));}
const result = { passed, sourceOnly: true, exactOpaqueSlot: slots[0].id, normal, native,
  applicationServersStarted: false, databaseOrVectorWrites: false, actualProviderCalls: 0, actualListeners:0,embeddingHTTPTransportStubbed:true,
  qualification: 'Deterministic local model fixture guards, not real-provider or application/RAG acceptance.' };
await writeFile(process.argv[2] || 'output/h5p-ai-batch17/model-fixture-guard-first.json', JSON.stringify(result, null, 2), { flag: 'wx' });
console.log(JSON.stringify({ passed, actualProviderCalls: 0 }));
process.exit(0);
