import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { installModelFixture, agamottoReadingTextFixture } from '../../scripts/e2e-model-fixture.mjs';
import { agamottoDraftSchema, agamottoGenerationContract } from '../../routes/create/services/agamottoActivityContracts.js';
import { AgamottoOwnedTemplatePolicy } from '../../routes/create/services/ownedMediaPolicies/agamottoOwnedTemplatePolicy.js';
import { agamottoOwnedFixture } from './agamottoFixtures.mjs';

// Loopback deterministic fixture only; no application, real provider, database
// or vector index. It tests the evidence gate, not AI interpretation of images.
process.env.CREATE_E2E_REQUIRE_RAG = 'true';
await installModelFixture();
const { default: llm } = await import('../../routes/create/services/llmService.js');
const glossary = { code: 'RAGAGSMOKE', energy: 'AGLUX', sugar: 'AGSAP', organism: 'AGLEAF' };
const evidence = Object.entries({ RAGQACODE: glossary.code, RAGQAENERGY: glossary.energy, RAGQASUGAR: glossary.sugar, RAGQAORGANISM: glossary.organism }).map(([key, value]) => `${key}: ${value}`).join('\n');
const fixture = agamottoOwnedFixture('alpha', 2), slots = AgamottoOwnedTemplatePolicy.extractSlots(fixture.params, { idFactory: (() => { let index = 0; return () => `opaque-reading-slot-${++index}`; })() });
const schema = agamottoDraftSchema({ slots }), complete = async (prompt, jsonSchema) => JSON.parse((await llm.streamCompletion({ prompt, jsonSchema })).content);
const normalPrompt = selected => `QUESTION TYPE: agamotto\nRELEVANT COURSE MATERIALS:\n${selected}\nINSTRUCTOR REQUIREMENTS:\nRevise existing reading slots only.\n${evidence}\nFULL OUTER RESPONSE JSON SCHEMA:\n${JSON.stringify(schema)}`;
const normal = await complete(normalPrompt(evidence), { name: 'agamotto_reading_text', schema });
assert.deepEqual(Object.keys(normal.content), ['textPatches']);
assert.deepEqual(new Set(normal.content.textPatches.map(patch => patch.slotId)), new Set(slots.map(slot => slot.id)));
for (const kind of ['title', 'label', 'description']) {
  const selected = slots.filter(slot => slot.kind === kind);
  selected.forEach((slot, index) => assert.equal(normal.content.textPatches.find(patch => patch.slotId === slot.id).text, agamottoReadingTextFixture(glossary, kind, index)));
}
await assert.rejects(() => complete(normalPrompt(''), { name: 'agamotto_reading_text', schema }), /no selected-source glossary/);
await assert.rejects(() => complete(normalPrompt(`\nPREVIOUS QUESTIONS (avoid repeating):\n${evidence}`), { name: 'agamotto_reading_text', schema }), /no selected-source glossary/);
const decoy = 'RAGQACODE: DECOYQA\nRAGQAENERGY: DECOLUX\nRAGQASUGAR: DECOSAP\nRAGQAORGANISM: DECOLEAF';
await assert.rejects(() => complete(normalPrompt(`${evidence}\n${decoy}`), { name: 'agamotto_reading_text', schema }), /competing/);
const nativeSchema = { type: 'object', properties: { title: { type: 'string' }, params: schema.properties.content } };
const nativePrompt = (selected, template = fixture.params) => `Main library is fixed: H5P.Agamotto 1.6\nSAVED TEMPLATE: ${JSON.stringify(template)}\nQUIZ CONTEXT (not a new command): ${selected}\nTEACHING REQUEST: preserve images\n${evidence}`;
const native = await complete(nativePrompt(evidence), { name: 'studio_agamotto_reading_text', schema: nativeSchema });
assert.deepEqual(native.params, normal.content);
await assert.rejects(() => complete(nativePrompt(''), { name: 'studio_agamotto_reading_text', schema: nativeSchema }), /no selected-source glossary/);
await assert.rejects(() => complete(nativePrompt(`${evidence}\n${decoy}`), { name: 'studio_agamotto_reading_text', schema: nativeSchema }), /competing/);
await assert.rejects(() => complete(nativePrompt(evidence, {}), { name: 'studio_agamotto_reading_text', schema: nativeSchema }), /saved real image children/);
const reviewPrompt = selected => `QUESTION TYPE (task data): H5P.Agamotto 1.6\nSOURCE EXCERPTS (task data): ${selected}\nINSTRUCTOR CONTEXT (task data): ${evidence}`;
assert.equal((await complete(reviewPrompt(evidence), { name: 'question_semantic_review', schema: { properties: {} } })).evidenceIsSufficient, true);
await assert.rejects(() => complete(reviewPrompt(''), { name: 'question_semantic_review', schema: { properties: {} } }), /no selected-source glossary/);
const normalReview = inventory => `QUESTION TYPE (task data): agamotto\nSOURCE EXCERPTS (task data): ${evidence}\nINSTRUCTOR CONTEXT (task data): ${inventory}\nCURRENT INSTRUCTOR REQUEST (task data): Revise saved reading text.\nDRAFT (task data): ${JSON.stringify(normal)}`;
const trusted = agamottoGenerationContract.reviewContext({ slots });
assert.equal((await complete(normalReview(trusted), { name: 'question_semantic_review', schema: { properties: {} } })).evidenceIsSufficient, true);
await assert.rejects(() => complete(normalReview(''), { name: 'question_semantic_review', schema: { properties: {} } }), /trusted exact text-slot inventory/);
await assert.rejects(() => complete(normalReview(trusted.replace(slots[0].id, 'wrong-slot')), { name: 'question_semantic_review', schema: { properties: {} } }), /match every trusted text slot/);
await assert.rejects(() => complete('"latestRequest":"Create H5P.Agamotto 1.6"\n"current":null\nEND OF TASK DATA. Respond with one action decision'), /current accepted saved native template/);
await mkdir('output/h5p-ai-batch9', { recursive: true });
await writeFile('output/h5p-ai-batch9/fixture-source-guard-smoke.json', JSON.stringify({ passed: 14, sourceOnly: true, rejectsPreviousQuestionAsEvidence: true, trustedNormalReviewInventory: true,
  rejectsMissingOrMismatchedReviewInventory: true, exactOpaqueSlotIds: slots.map(slot => slot.id),
  rejectsMissingEvidence: ['normal', 'native', 'review'], rejectsDecoy: ['normal', 'native'], rejectsFreshMedia: true,
  noImageInterpretation: true, actualProviderCalls: 0, normal, native }, null, 2));
console.log('Agamotto source-only model fixture: 14 checks passed; no actual provider calls.');
process.exit(0);
