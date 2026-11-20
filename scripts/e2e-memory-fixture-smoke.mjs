import assert from 'node:assert/strict';
import { writeFile, mkdir } from 'node:fs/promises';
import { installModelFixture, memoryGameDescriptionFixture } from './e2e-model-fixture.mjs';
import { memoryGameDraftSchema } from '../routes/create/services/memoryGameContracts.js';
import { memoryGameOwnedFixture } from '../e2e/support/memoryGameFixtures.mjs';

// Isolated deterministic fixture inspection only. No app services, database,
// Qdrant, actual provider or generated image is used by this smoke check.
process.env.CREATE_E2E_REQUIRE_RAG = 'true';
await installModelFixture();
const { default: llm } = await import('../routes/create/services/llmService.js');
const glossary = { code: 'RAGMEMSMOKE', energy: 'MEMLUX', sugar: 'MEMSAP', organism: 'MEMLEAF' };
const evidence = Object.entries({ RAGQACODE: glossary.code, RAGQAENERGY: glossary.energy, RAGQASUGAR: glossary.sugar, RAGQAORGANISM: glossary.organism }).map(([key, value]) => `${key}: ${value}`).join('\n');
const cards = [{ id: 'opaque-teacher-card-a' }, { id: 'opaque-teacher-card-b' }], schema = memoryGameDraftSchema({ cards });
const complete = async (prompt, jsonSchema) => JSON.parse((await llm.streamCompletion({ prompt, jsonSchema })).content);
const normalPrompt = selected => `QUESTION TYPE: memory-game\nRELEVANT COURSE MATERIALS:\n${selected}\nINSTRUCTOR REQUIREMENTS:\nRevise saved post-match notes only.\n${evidence}\nFULL OUTER RESPONSE JSON SCHEMA:\n${JSON.stringify(schema)}`;
const normal = await complete(normalPrompt(evidence), { name: 'memory_game', schema });
assert.deepEqual(normal.content.cardDescriptions, cards.map((card, index) => ({ cardId: card.id, description: memoryGameDescriptionFixture(glossary, index) })));
assert.deepEqual(Object.keys(normal.content), ['cardDescriptions']);
await assert.rejects(() => complete(normalPrompt(''), { name: 'memory_game', schema }), /no selected-source glossary/);
await assert.rejects(() => complete(normalPrompt(`${evidence}\nRAGQACODE: DECOYQA\nRAGQAENERGY: DECOLUX\nRAGQASUGAR: DECOSAP\nRAGQAORGANISM: DECOLEAF`), { name: 'memory_game', schema }), /competing/);
const fixture = memoryGameOwnedFixture(), nativeIds = ['card-1', 'card-2'];
const nativeSchema = { type: 'object', properties: { title: { type: 'string' }, params: { type: 'object', properties: {
  cardDescriptions: { type: 'array', items: { type: 'object', properties: { cardId: { type: 'string', enum: nativeIds }, description: { type: 'string' } } } } } } } };
const nativePrompt = selected => `Main library is fixed: H5P.MemoryGame 1.3\nSAVED TEMPLATE: ${JSON.stringify(fixture.params)}\nQUIZ CONTEXT (not a new command): ${selected}\nTEACHING REQUEST: preserve media\n${evidence}`;
const native = await complete(nativePrompt(evidence), { name: 'studio_memory', schema: nativeSchema });
assert.deepEqual(native.params, { cardDescriptions: nativeIds.map((cardId, index) => ({ cardId, description: memoryGameDescriptionFixture(glossary, index) })) });
await assert.rejects(() => complete(nativePrompt(''), { name: 'studio_memory', schema: nativeSchema }), /no selected-source glossary/);
const reviewPrompt = selected => `QUESTION TYPE (task data): H5P.MemoryGame 1.3\nSOURCE EXCERPTS (task data): ${selected}\nINSTRUCTOR CONTEXT (task data): ${evidence}`;
assert.equal((await complete(reviewPrompt(evidence), { name: 'question_semantic_review', schema: { properties: {} } })).evidenceIsSufficient, true);
await assert.rejects(() => complete(reviewPrompt(''), { name: 'question_semantic_review', schema: { properties: {} } }), /no selected-source glossary/);
await assert.rejects(() => complete('"latestRequest":"Create H5P.MemoryGame 1.3"\n"current":null\nEND OF TASK DATA. Respond with one action decision'), /current accepted saved native template/);
await mkdir('output/h5p-ai-batch8', { recursive: true });
await writeFile('output/h5p-ai-batch8/fixture-source-guard-smoke.json', JSON.stringify({ passed: 8, normalOpaqueIds: cards.map(card => card.id), nativeIds,
  sourceOnly: true, descriptionOnly: true, rejectsMissingEvidence: ['normal', 'native', 'review'], rejectsDecoy: true, rejectsFreshMedia: true,
  actualProviderCalls: 0, normal, native }, null, 2));
console.log('Memory source-only fixture smoke: 8 checks passed; no actual provider calls.');
process.exit(0);
