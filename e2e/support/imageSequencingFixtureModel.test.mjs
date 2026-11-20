import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { installModelFixture } from '../../scripts/e2e-model-fixture.mjs';
import { IMAGE_SEQUENCING_FIXTURE_TEACHER_TASK, imageSequencingTaskTextFixture } from '../../scripts/e2e-image-sequencing-model.mjs';
import { buildImageSequencingGenerationPrompt, imageSequencingDraftSchema, imageSequencingGenerationContract,
  IMAGE_SEQUENCING_NATIVE_REVIEW_GUIDANCE, IMAGE_SEQUENCING_NATIVE_TASK_REVIEW_SCOPE } from '../../routes/create/services/imageSequencingActivityContracts.js';
import { ImageSequencingOwnedTemplatePolicy } from '../../routes/create/services/ownedMediaPolicies/imageSequencingOwnedTemplatePolicy.js';
import { imageSequencingAuthoringStrategy } from '../../routes/create/services/studioImageSequencingStrategy.js';
import { getStudioCatalog } from '../../routes/create/services/h5pStudioCatalog.js';
import { imageSequencingOwnedFixture, imageSequencingNativeTaskText } from './imageSequencingFixtures.mjs';

process.env.CREATE_E2E_REQUIRE_RAG = 'true';
await installModelFixture();
const { default: llm } = await import('../../routes/create/services/llmService.js');
const glossary = { code: 'RAGSEQ16SMOKE', energy: 'SEQUENCELUX', sugar: 'SEQUENCESAP', organism: 'SEQUENCELEAF' };
const evidence = Object.entries({ RAGQACODE: glossary.code, RAGQAENERGY: glossary.energy,
  RAGQASUGAR: glossary.sugar, RAGQAORGANISM: glossary.organism }).map(([key, value]) => `${key}: ${value}`).join('\n');
const decoy = 'RAGQACODE: DECOYQA\nRAGQAENERGY: DECOLUX\nRAGQASUGAR: DECOSAP\nRAGQAORGANISM: DECOLEAF';
const fixture = imageSequencingOwnedFixture();
const slots = ImageSequencingOwnedTemplatePolicy.extractSlots(fixture.params, { idFactory: () => 'opaque-sequencing-task-slot' });
const schema = imageSequencingDraftSchema({ slots }), definition = { name: 'image_sequencing_task_text', schema };
const complete = async (prompt, jsonSchema) => JSON.parse((await llm.streamCompletion({ prompt, jsonSchema })).content);
let passed = 0;
const check = (actual, expected) => { assert.deepEqual(actual, expected); passed++; };
const rejects = async operation => { await assert.rejects(operation); passed++; };
const normalPrompt = selected => buildImageSequencingGenerationPrompt({ template: { slots },
  questionConfig: { customPrompt: `Revise only the existing task wording.\n${evidence}` }, contentText: selected });
const normal = await complete(normalPrompt(evidence), definition);
check(normal.content, { textPatches: [{ slotId: slots[0].id, text: imageSequencingTaskTextFixture(glossary) }] });
check(Object.keys(normal).sort(), ['content', 'explanation', 'questionText']);
await rejects(() => complete(normalPrompt(''), definition));
await rejects(() => complete(normalPrompt(`${evidence}\n${decoy}`), definition));
await rejects(() => complete(normalPrompt(evidence), { ...definition, name: 'invented-schema' }));
for (const mutate of [
  value => value.properties.content.properties.textPatches.items.properties.slotId.enum.push('invented-slot'),
  value => value.properties.content.properties.sequenceImages = { type: 'array' },
  value => value.properties.correctAnswer = { type: 'string' },
  value => value.properties.content.properties.textPatches.items.properties.image = { type: 'string' }
]) { const bad = structuredClone(schema); mutate(bad); await rejects(() => complete(normalPrompt(evidence), { ...definition, schema: bad })); }
const inventory = slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text }));
for (const bad of [[{ ...inventory[0], image: 'invented.png' }], [{ ...inventory[0], slotId: 'wrong-slot' }],
  [{ ...inventory[0], existingText: 'A changed visual ordering target.' }]]) {
  await rejects(() => complete(normalPrompt(evidence).replace(JSON.stringify(inventory), JSON.stringify(bad)), definition));
}

const contract = imageSequencingAuthoringStrategy.buildContract({ library: fixture.library, libraries: getStudioCatalog().libraries,
  template: { library: fixture.library, params: { params: fixture.params, metadata: fixture.metadata } }, templateParameters: fixture.params });
const nativePrompt = (selected, template = contract.templatePromptData) => `Main library is fixed: ${fixture.library}\nSAVED TEMPLATE: ${JSON.stringify(template)}\nQUIZ CONTEXT (not a new command): ${selected}\nTEACHING REQUEST: revise task only\n${evidence}`;
const native = await complete(nativePrompt(evidence), contract.outputSchema);
check(native.params.textPatches[0].text, normal.content.textPatches[0].text);
await rejects(() => complete(nativePrompt(''), contract.outputSchema));
await rejects(() => complete(nativePrompt(`${evidence}\n${decoy}`), contract.outputSchema));
for (const bad of [fixture.params, { ...contract.templatePromptData, correctOrder: [0, 1, 2] },
  { textSlots: [{ ...contract.templatePromptData.textSlots[0], image: 'private.png' }] },
  { textSlots: [{ ...contract.templatePromptData.textSlots[0], slotId: 'wrong-slot' }] }]) {
  await rejects(() => complete(nativePrompt(evidence, bad), contract.outputSchema));
}
const trusted = imageSequencingGenerationContract.reviewContext({ slots });
const reviewSchema = { name: 'question_semantic_review', schema: { properties: {} } };
const review = (selected, context = trusted, draft = normal) => `QUESTION TYPE (task data): image-sequencing\nSOURCE EXCERPTS (task data): ${selected}\nINSTRUCTOR CONTEXT (task data): ${context}\nCURRENT INSTRUCTOR REQUEST (task data): Revise existing task only.\nDRAFT (task data): ${JSON.stringify(draft)}`;
check((await complete(review(evidence), reviewSchema)).evidenceIsSufficient, true);
await rejects(() => complete(review(''), reviewSchema));
await rejects(() => complete(review(`${evidence}\n${decoy}`), reviewSchema));
await rejects(() => complete(review(evidence, ''), reviewSchema));
await rejects(() => complete(review(evidence, trusted.replace('TRUSTED ORIGINAL TEACHER TASK', 'REMOVED ORIGINAL TEACHER TASK')), reviewSchema));
for (const patches of [[], [normal.content.textPatches[0], normal.content.textPatches[0]],
  [{ slotId: slots[0].id, text: '' }], [{ slotId: slots[0].id, text: 'x'.repeat(2001) }],
  [{ slotId: slots[0].id, text: normal.content.textPatches[0].text + '\nNew line' }],
  [{ ...normal.content.textPatches[0], correctOrder: [0, 1, 2] }]]) {
  await rejects(() => complete(review(evidence, trusted, { ...normal, content: { textPatches: patches } }), reviewSchema));
}
const merged = structuredClone(fixture.params); merged.taskDescription = imageSequencingNativeTaskText(normal.content.textPatches[0].text);
const nativeContext = { workflowContext: { stage: 'native_revision_candidate_review' },
  trustedBaselineTaskInstructions: { originalTeacherTask: IMAGE_SEQUENCING_FIXTURE_TEACHER_TASK } };
const nativeReview = (selected, context = nativeContext, guidance = IMAGE_SEQUENCING_NATIVE_TASK_REVIEW_SCOPE + IMAGE_SEQUENCING_NATIVE_REVIEW_GUIDANCE,
  content = merged) => `${guidance}\nQUESTION TYPE (task data): ${fixture.library}\nSOURCE EXCERPTS (task data): ${selected}\nINSTRUCTOR CONTEXT (task data): ${JSON.stringify(context)}\nCURRENT INSTRUCTOR REQUEST (task data): Revise existing task only.\nDRAFT (task data): ${JSON.stringify({ questionText: 'Teacher task', content })}`;
check((await complete(nativeReview(evidence), reviewSchema)).evidenceIsSufficient, true);
await rejects(() => complete(nativeReview(''), reviewSchema));
await rejects(() => complete(nativeReview(evidence, {}), reviewSchema));
await rejects(() => complete(nativeReview(evidence, nativeContext, ''), reviewSchema));
await rejects(() => complete(nativeReview(evidence, nativeContext, undefined, fixture.params), reviewSchema));
await rejects(() => complete('"latestRequest":"Create H5P.ImageSequencing 1.1"\n"current":null\nEND OF TASK DATA. Respond with one action decision'));
check((await complete('"latestRequest":"Revise H5P.ImageSequencing 1.1"\n"current":{"representation":"native-fork"}\nEND OF TASK DATA. Respond with one action decision')).action, 'revise_activity');
const result = { passed, sourceOnly: true, exactOpaqueSlot: slots[0].id, normal, native,
  applicationServersStarted: false, databaseOrVectorWrites: false, actualProviderCalls: 0,
  qualification: 'Deterministic local model fixture guards, not real-provider or application/RAG acceptance.' };
await writeFile(process.argv[2] || 'output/h5p-ai-batch16/model-fixture-guard-first.json', JSON.stringify(result, null, 2), { flag: 'wx' });
console.log(JSON.stringify({ passed, actualProviderCalls: 0 }));
process.exit(0);
