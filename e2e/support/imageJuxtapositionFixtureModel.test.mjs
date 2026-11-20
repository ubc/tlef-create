import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { installModelFixture, imageJuxtapositionReadingTextFixture } from '../../scripts/e2e-model-fixture.mjs';
import { imageJuxtapositionDraftSchema, imageJuxtapositionGenerationContract } from '../../routes/create/services/imageJuxtapositionActivityContracts.js';
import { ImageJuxtapositionOwnedTemplatePolicy } from '../../routes/create/services/ownedMediaPolicies/imageJuxtapositionOwnedTemplatePolicy.js';
import { imageJuxtapositionOwnedFixture } from './imageJuxtapositionFixtures.mjs';

process.env.CREATE_E2E_REQUIRE_RAG = 'true';
await installModelFixture();
const { default: llm } = await import('../../routes/create/services/llmService.js');
const glossary = { code: 'RAGJUXSMOKE', energy: 'JUXLUX', sugar: 'JUXSAP', organism: 'JUXLEAF' };
const evidence = Object.entries({ RAGQACODE: glossary.code, RAGQAENERGY: glossary.energy,
  RAGQASUGAR: glossary.sugar, RAGQAORGANISM: glossary.organism }).map(([key, value]) => `${key}: ${value}`).join('\n');
const fixture = imageJuxtapositionOwnedFixture();
const slots = ImageJuxtapositionOwnedTemplatePolicy.extractSlots(fixture.params, { idFactory: () => 'opaque-comparison-reading-slot' });
const schema = imageJuxtapositionDraftSchema({ slots });
const complete = async (prompt, jsonSchema) => JSON.parse((await llm.streamCompletion({ prompt, jsonSchema })).content);
let passed = 0;
const rejects = async (operation, pattern) => { await assert.rejects(operation, pattern); passed++; };
const normalPrompt = selected => `QUESTION TYPE: image-juxtaposition\nRELEVANT COURSE MATERIALS:\n${selected}\nINSTRUCTOR REQUIREMENTS:\nRevise only existing comparison reading.\n${evidence}\nFULL OUTER RESPONSE JSON SCHEMA:\n${JSON.stringify(schema)}`;
const normal = await complete(normalPrompt(evidence), { name: 'image_juxtaposition_reading_text', schema });
assert.deepEqual(normal.content, { textPatches: [{ slotId: slots[0].id, text: imageJuxtapositionReadingTextFixture(glossary) }] }); passed++;
await rejects(() => complete(normalPrompt(''), { name: 'image_juxtaposition_reading_text', schema }), /no selected-source glossary/);
await rejects(() => complete(normalPrompt(`PREVIOUS QUESTIONS (avoid repeating):\n${evidence}`), { name: 'image_juxtaposition_reading_text', schema }), /no selected-source glossary/);
const decoy = 'RAGQACODE: DECOYQA\nRAGQAENERGY: DECOLUX\nRAGQASUGAR: DECOSAP\nRAGQAORGANISM: DECOLEAF';
await rejects(() => complete(normalPrompt(`${evidence}\n${decoy}`), { name: 'image_juxtaposition_reading_text', schema }), /competing/);
const malformedSchema = structuredClone(schema);
malformedSchema.properties.content.properties.textPatches.items.properties.slotId.enum.push('invented-second-slot');
await rejects(() => complete(normalPrompt(evidence), { name: 'image_juxtaposition_reading_text', schema: malformedSchema }), /one exact existing description schema/);
const projection = { textSlots: slots.map(slot => ({ slotId: slot.id, kind: slot.kind, existingText: slot.text })) };
const nativeSchema = { type: 'object', properties: { title: { type: 'string' }, params: schema.properties.content } };
const nativePrompt = (selected, template = projection) => `Main library is fixed: H5P.ImageJuxtaposition 1.5\nSAVED TEMPLATE: ${JSON.stringify(template)}\nQUIZ CONTEXT (not a new command): ${selected}\nTEACHING REQUEST: revise comparison description only\n${evidence}`;
const native = await complete(nativePrompt(evidence), { name: 'studio_image_juxtaposition_reading_text', schema: nativeSchema });
assert.deepEqual(native.params, normal.content); passed++;
await rejects(() => complete(nativePrompt(''), { name: 'studio_image_juxtaposition_reading_text', schema: nativeSchema }), /no selected-source glossary/);
await rejects(() => complete(nativePrompt(`${evidence}\n${decoy}`), { name: 'studio_image_juxtaposition_reading_text', schema: nativeSchema }), /competing/);
await rejects(() => complete(nativePrompt(evidence, fixture.params), { name: 'studio_image_juxtaposition_reading_text', schema: nativeSchema }), /only its one existing text slot/);
await rejects(() => complete(nativePrompt(evidence, { ...projection, imageBefore: {} }), { name: 'studio_image_juxtaposition_reading_text', schema: nativeSchema }), /only its one existing text slot/);
await rejects(() => complete(nativePrompt(evidence, { textSlots: [{ ...projection.textSlots[0], slotId: 'wrong-slot' }] }), { name: 'studio_image_juxtaposition_reading_text', schema: nativeSchema }), /exact saved description ID/);
const trusted = imageJuxtapositionGenerationContract.reviewContext({ slots });
const review = (selected, inventory = trusted, draft = normal) => `QUESTION TYPE (task data): image-juxtaposition\nSOURCE EXCERPTS (task data): ${selected}\nINSTRUCTOR CONTEXT (task data): ${inventory}\nCURRENT INSTRUCTOR REQUEST (task data): Revise saved reading text.\nDRAFT (task data): ${JSON.stringify(draft)}`;
const reviewSchema = { name: 'question_semantic_review', schema: { properties: {} } };
assert.equal((await complete(review(evidence), reviewSchema)).evidenceIsSufficient, true); passed++;
await rejects(() => complete(review(''), reviewSchema), /no selected-source glossary/);
await rejects(() => complete(review(`${evidence}\n${decoy}`), reviewSchema), /competing/);
await rejects(() => complete(review(evidence, ''), reviewSchema), /trusted one description inventory/);
await rejects(() => complete(review(evidence, trusted.replace(slots[0].id, 'wrong-slot')), reviewSchema), /exact one trusted description slot/);
const empty = structuredClone(normal); empty.content.textPatches[0].text = '';
assert.equal((await complete(review(evidence, trusted, empty), reviewSchema)).evidenceIsSufficient, true); passed++;
for (const patches of [[], [normal.content.textPatches[0], normal.content.textPatches[0]],
  [{ slotId: slots[0].id, text: 'x'.repeat(2001) }], [{ slotId: slots[0].id, text: '\u0344'.repeat(2000) }],
  [{ ...normal.content.textPatches[0], imageBefore: 'invented.png' }]]) {
  await rejects(() => complete(review(evidence, trusted, { ...normal, content: { textPatches: patches } }), reviewSchema), /exact one trusted description slot/);
}
await rejects(() => complete('"latestRequest":"Create H5P.ImageJuxtaposition 1.5"\n"current":null\nEND OF TASK DATA. Respond with one action decision'), /current accepted saved native template/);
await mkdir('output/h5p-ai-batch11', { recursive: true });
await writeFile('output/h5p-ai-batch11/fixture-source-guard-smoke.json', JSON.stringify({ passed, sourceOnly: true,
  exactOpaqueSlotIds: slots.map(slot => slot.id), nativeTextProjectionOnly: true, rejectsLeakedNativeParameters: true,
  trustedNormalReviewInventory: true, optionalEmptyDescription: true, noImageInterpretation: true,
  applicationServicesStarted: false, databaseOrVectorWrites: false, actualProviderCalls: 0, normal, native }, null, 2));
console.log(`Juxtaposition fixture: ${passed} bounded source-only scenarios passed; no actual provider calls.`);
process.exit(0);
