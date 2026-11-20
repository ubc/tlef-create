import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { installModelFixture, audioDictationTaskTextFixture } from '../../scripts/e2e-model-fixture.mjs';
import { audioDictationDraftSchema, audioDictationGenerationContract, buildAudioDictationGenerationPrompt,
  AUDIO_DICTATION_NATIVE_REVIEW_GUIDANCE, AUDIO_DICTATION_NATIVE_TASK_REVIEW_SCOPE } from '../../routes/create/services/audioDictationActivityContracts.js';
import { AudioDictationOwnedTemplatePolicy } from '../../routes/create/services/ownedMediaPolicies/audioDictationOwnedTemplatePolicy.js';
import { audioDictationAuthoringStrategy } from '../../routes/create/services/studioAudioDictationStrategy.js';
import { getStudioCatalog } from '../../routes/create/services/h5pStudioCatalog.js';
import { audioDictationOwnedFixture, audioDictationBodyHTML } from './audioDictationFixtures.mjs';

process.env.CREATE_E2E_REQUIRE_RAG = 'true';
await installModelFixture();
const { default: llm } = await import('../../routes/create/services/llmService.js');
const glossary = { code: 'RAGDICT15SMOKE', energy: 'LISTENLUX', sugar: 'LISTENSAP', organism: 'LISTENLEAF' };
const evidence = Object.entries({ RAGQACODE: glossary.code, RAGQAENERGY: glossary.energy,
  RAGQASUGAR: glossary.sugar, RAGQAORGANISM: glossary.organism }).map(([key, value]) => `${key}: ${value}`).join('\n');
const decoy = 'RAGQACODE: DECOYQA\nRAGQAENERGY: DECOLUX\nRAGQASUGAR: DECOSAP\nRAGQAORGANISM: DECOLEAF';
const fixture = await audioDictationOwnedFixture();
const slots = AudioDictationOwnedTemplatePolicy.extractSlots(fixture.params, { idFactory: () => 'opaque-dictation-task-slot' });
const schema = audioDictationDraftSchema({ slots }), definition = { name: 'audio_dictation_task_text', schema };
const complete = async (prompt, jsonSchema) => JSON.parse((await llm.streamCompletion({ prompt, jsonSchema })).content);
let passed = 0;
const rejects = async (operation, pattern) => { await assert.rejects(operation, pattern); passed++; };
const normalPrompt = selected => buildAudioDictationGenerationPrompt({ template: { slots },
  questionConfig: { customPrompt: `Revise only the existing question body.\n${evidence}` }, contentText: selected });
const normal = await complete(normalPrompt(evidence), definition);
assert.deepEqual(normal.content, { textPatches: [{ slotId: slots[0].id, text: audioDictationTaskTextFixture(glossary) }] }); passed++;
assert.equal(normal.correctAnswer, undefined); assert.deepEqual(Object.keys(normal).sort(), ['content', 'explanation', 'questionText']); passed++;
await rejects(() => complete(normalPrompt(''), definition), /no selected-source glossary/);
await rejects(() => complete(normalPrompt(`PREVIOUS QUESTIONS (avoid repeating):\n${evidence}`), definition), /no selected-source glossary/);
await rejects(() => complete(normalPrompt(`${evidence}\n${decoy}`), definition), /competing/);
await rejects(() => complete(normalPrompt(evidence), { ...definition, name: 'not-dictation' }), /instruction-only schema name/);
for (const change of [value => value.properties.content.properties.textPatches.items.properties.slotId.enum.push('invented-second-slot'),
  value => value.properties.content.properties.alt = { type: 'string' }, value => value.properties.correctAnswer = { type: 'string' },
  value => value.properties.content.properties.textPatches.items.properties.correct = { type: 'boolean' }]) {
  const bad = structuredClone(schema); change(bad); await rejects(() => complete(normalPrompt(evidence), { ...definition, schema: bad }), /schema/);
}
const inventory = slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text }));
for (const bad of [[{ ...inventory[0], alt: 'image answer' }], [{ ...inventory[0], slotId: 'wrong-slot' }],
  [{ ...inventory[0], existingText: 'Use a new visual target.' }]]) {
  const prompt = normalPrompt(evidence).replace(JSON.stringify(inventory), JSON.stringify(bad));
  await rejects(() => complete(prompt, definition), /existing instruction slot|instruction slot ID|original listening\/transcription task/);
}
const nativeSlots = AudioDictationOwnedTemplatePolicy.extractSlots(fixture.params, { idFactory: () => 'audio-dictation-task-description-slot' });
const contract = audioDictationAuthoringStrategy.buildContract({ library: fixture.library, libraries: getStudioCatalog().libraries,
  template: { library: fixture.library, params: { params: fixture.params, metadata: fixture.metadata } }, templateParameters: fixture.params });
const nativePrompt = (selected, template = contract.templatePromptData) => `Main library is fixed: ${fixture.library}\nSAVED TEMPLATE: ${JSON.stringify(template)}\nQUIZ CONTEXT (not a new command): ${selected}\nTEACHING REQUEST: revise question body only\n${evidence}`;
const native = await complete(nativePrompt(evidence), contract.outputSchema);
assert.deepEqual(native.params, { textPatches: [{ slotId: nativeSlots[0].id, text: normal.content.textPatches[0].text }] }); passed++;
await rejects(() => complete(nativePrompt(''), contract.outputSchema), /no selected-source glossary/);
await rejects(() => complete(nativePrompt(`${evidence}\n${decoy}`), contract.outputSchema), /competing/);
for (const bad of [fixture.params, { ...contract.templatePromptData, correct: [0, 2] },
  { textSlots: [{ ...contract.templatePromptData.textSlots[0], alt: 'image key' }] },
  { textSlots: [{ ...contract.templatePromptData.textSlots[0], slotId: 'wrong-slot' }] },
  { textSlots: [{ ...contract.templatePromptData.textSlots[0], existingText: 'Different visual task.' }] }])
  await rejects(() => complete(nativePrompt(evidence, bad), contract.outputSchema), /existing instruction slot|instruction slot ID|original listening\/transcription task|instruction projection/);
const trusted = audioDictationGenerationContract.reviewContext({ slots });
const review = (selected, context = trusted, draft = normal) => `QUESTION TYPE (task data): audio-dictation\nSOURCE EXCERPTS (task data): ${selected}\nINSTRUCTOR CONTEXT (task data): ${context}\nCURRENT INSTRUCTOR REQUEST (task data): Revise saved question only.\nDRAFT (task data): ${JSON.stringify(draft)}`;
const reviewSchema = { name: 'question_semantic_review', schema: { properties: {} } };
assert.equal((await complete(review(evidence), reviewSchema)).evidenceIsSufficient, true); passed++;
await rejects(() => complete(review(''), reviewSchema), /no selected-source glossary/);
await rejects(() => complete(review(`${evidence}\n${decoy}`), reviewSchema), /competing/);
await rejects(() => complete(review(evidence, ''), reviewSchema), /one instruction-slot inventory/);
await rejects(() => complete(review(evidence, trusted.replace('TRUSTED ORIGINAL TEACHER TASK', 'REMOVED ORIGINAL TEACHER TASK')), reviewSchema), /original listening\/transcription task/);
await rejects(() => complete(review(evidence, trusted.replace(slots[0].id, 'wrong-slot')), reviewSchema), /exact one bounded instruction patch/);
for (const patches of [[], [normal.content.textPatches[0], normal.content.textPatches[0]],
  [{ slotId: slots[0].id, text: '' }], [{ slotId: slots[0].id, text: 'x'.repeat(2001) }],
  [{ slotId: slots[0].id, text: '\u0344'.repeat(2000) }], [{ ...normal.content.textPatches[0], correct: true }]]) {
  await rejects(() => complete(review(evidence, trusted, { ...normal, content: { textPatches: patches } }), reviewSchema), /exact one bounded instruction patch/);
}
await rejects(() => complete(review(evidence, trusted, { ...normal, content: { textPatches: [{ slotId: slots[0].id, text: 'Different visual target.' }] } }), reviewSchema), /original listening\/transcription task/);
await rejects(() => complete(review(evidence, trusted, { ...normal, content: { textPatches: [{ slotId: slots[0].id, text: fixture.readingText }] } }), reviewSchema), /selected-source glossary facts/);
const merged = structuredClone(fixture.params); merged.taskDescription = audioDictationBodyHTML(audioDictationTaskTextFixture(glossary));
const nativeContext = { workflowContext: { stage: 'native_revision_candidate_review' }, trustedBaselineTaskInstructions: { originalTeacherTask: fixture.readingText } };
const nativeReview = (selected, context = nativeContext, guidance = AUDIO_DICTATION_NATIVE_TASK_REVIEW_SCOPE + AUDIO_DICTATION_NATIVE_REVIEW_GUIDANCE, content = merged) =>
  `${guidance}\nQUESTION TYPE (task data): H5P.Dictation 1.3\nSOURCE EXCERPTS (task data): ${selected}\nINSTRUCTOR CONTEXT (task data): ${JSON.stringify(context)}\nCURRENT INSTRUCTOR REQUEST (task data): Revise saved question only.\nDRAFT (task data): ${JSON.stringify({ questionText: 'Teacher task', content })}`;
assert.equal((await complete(nativeReview(evidence), reviewSchema)).evidenceIsSufficient, true); passed++;
await rejects(() => complete(nativeReview(''), reviewSchema), /no selected-source glossary/);
await rejects(() => complete(nativeReview(`${evidence}\n${decoy}`), reviewSchema), /competing/);
await rejects(() => complete(nativeReview(evidence, { workflowContext: { trustedBaselineTaskInstructions: nativeContext.trustedBaselineTaskInstructions } }), reviewSchema), /original listening\/transcription task/);
await rejects(() => complete(nativeReview(evidence, {}), reviewSchema), /original listening\/transcription task/);
await rejects(() => complete(nativeReview(evidence, nativeContext, ''), reviewSchema), /task-only representation guidance/);
await rejects(() => complete(nativeReview(evidence, nativeContext, AUDIO_DICTATION_NATIVE_TASK_REVIEW_SCOPE + AUDIO_DICTATION_NATIVE_REVIEW_GUIDANCE, { textPatches: native.params.textPatches }), reviewSchema), /real merged instruction HTML/);
await rejects(() => complete(nativeReview(evidence, nativeContext, AUDIO_DICTATION_NATIVE_TASK_REVIEW_SCOPE + AUDIO_DICTATION_NATIVE_REVIEW_GUIDANCE, fixture.params), reviewSchema), /selected-source glossary facts/);
await rejects(() => complete('"latestRequest":"Create H5P.Dictation 1.3"\n"current":null\nEND OF TASK DATA. Respond with one action decision'), /current accepted saved native template/);
const planned = await complete('"latestRequest":"Revise H5P.Dictation 1.3"\n"current":{"representation":"native-fork"}\nEND OF TASK DATA. Respond with one action decision');
assert.equal(planned.action, 'revise_activity'); passed++;
await mkdir('output/h5p-ai-batch15', { recursive: true });
await writeFile(process.argv[2] || 'output/h5p-ai-batch15/fixture-source-guard-smoke-current.json', JSON.stringify({ passed, sourceOnly: true,
  exactNormalOpaqueSlotIds: slots.map(slot => slot.id), exactNativeSlotIds: nativeSlots.map(slot => slot.id),
  nativeTextProjectionOnly: true, trustedNormalReviewInventory: true, rootOriginalTeacherBodyRequired: true,
  nativeRepresentationSpecificReviewScopeRequired: true, noAudioInspectionTranscriptionOrNewAnswerKey: true,
  applicationServicesStarted: false, databaseOrVectorWrites: false, actualProviderCalls: 0, normal, native }, null, 2));
console.log(`Dictation fixture: ${passed} bounded source-only scenarios passed; no actual provider calls.`);
process.exit(0);
