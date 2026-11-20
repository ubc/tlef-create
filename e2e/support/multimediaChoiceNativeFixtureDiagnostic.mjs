import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { installModelFixture } from '../../scripts/e2e-model-fixture.mjs';
import { multimediaChoiceOwnedFixture, multimediaChoiceLumiSaveFixture } from './multimediaChoiceFixtures.mjs';
import { getStudioCatalog } from '../../routes/create/services/h5pStudioCatalog.js';
import { createNativeActivityAuthoring, proposeNativeActivityRevision } from '../../routes/create/services/authoring/nativeActivityAuthoring.js';
import { buildAgentPrompt } from '../../routes/create/services/authoring/authoringAgent.js';
import { getH5PTypesForContainer } from '../../routes/create/config/h5pTypeAdapterRegistry.js';

const output = path.resolve(process.argv[2] || 'output/h5p-ai-batch14/native-fixture-pipeline-diagnostic-first');
const omitCatalog = process.argv.includes('--omit-catalog');
assert.ok(output.startsWith(path.resolve('output/h5p-ai-batch14') + path.sep));
await mkdir(output, { recursive: true }); process.env.CREATE_E2E_REQUIRE_RAG = 'true';
await installModelFixture();
const { default: llm } = await import('../../routes/create/services/llmService.js');
const catalog = getStudioCatalog(), results = [];
for (const kind of ['text', 'pdf']) {
  const fixture = multimediaChoiceLumiSaveFixture(multimediaChoiceOwnedFixture({ singlePoint: kind === 'pdf' }));
  const source = `RAGQACODE: RAGMMC14${kind.toUpperCase()}\nRAGQAENERGY: CHOICELUX\nRAGQASUGAR: CHOICESAP\nRAGQAORGANISM: CHOICELEAF\nCHOICELEAF uses CHOICELUX to produce CHOICESAP.`;
  const session = { _id: '111111111111111111111111', owner: '222222222222222222222222', courseId: '333333333333333333333333',
    currentVersionId: '777777777777777777777777', materialIds: ['444444444444444444444444'], objectiveIds: ['555555555555555555555555'],
    instructions: 'Help me revise only the existing question wording in this saved Multimedia Choice while retaining the same teacher-defined visual target and preserving image choices, correct flags, option order, alternative text, child metadata, feedback, scoring and retry settings and full licenses. Do not inspect images. Do not identify a visual answer. Do not change the target.' };
  const context = { course: { _id: session.courseId }, materials: [{ _id: session.materialIds[0], name: `Synthetic ${kind} source`, processingStatus: 'completed', updatedAt: '2026-10-15T00:00:00.000Z' }],
    objectives: [{ _id: session.objectiveIds[0], text: 'Identify the source glossary terms for energy, stored sugar, and the organism.', updatedAt: '2026-10-15T00:00:00.000Z' }] };
  const template = { library: fixture.library, params: { params: structuredClone(fixture.params), metadata: structuredClone(fixture.metadata) } };
  const current = { _id: session.currentVersionId, sessionId: session._id, owner: session.owner, contentId: 'offline-owned-multimedia-choice' };
  const latestRequest = `Revise native ${fixture.library}: revise only the existing question body wording using the selected glossary evidence and learning objective. Keep the same teacher-defined visual target. Preserve the images, option bindings, correct flags, order, feedback, choice mode, localization, copyright and licenses. Do not inspect or describe images.`;
  const calls = [], checkpoints = [], resolveContext = async () => structuredClone(context);
  const plan = await proposeNativeActivityRevision({ session, current, template, latestRequest, ...(omitCatalog ? {} : { catalog }), resolveContext });
  const complete = async options => {
    const call = { phase: options.prompt.includes('END OF TASK DATA. Respond with one action decision') ? 'agent' : options.jsonSchema?.name === 'question_semantic_review' ? 'review' : 'draft', options: structuredClone(options) }; calls.push(call);
    try { const response = await llm.streamCompletion(options); call.response = structuredClone(response); return response; }
    catch (error) { call.error = { message: error.message, code: error.code, stack: error.stack }; throw error; }
  };
  const agentPrompt = buildAgentPrompt({ session: { ...session, mode: 'build', nativePlan: { library: fixture.library,
    title: fixture.metadata.title, status: 'generated' } }, latestRequest, history: [],
    current: { ...current, title: fixture.metadata.title, representation: 'native-fork' }, assistant: null,
    allowedQuestionTypes: getH5PTypesForContainer('column'), state: { observations: [], step: 0, requirements: {} } });
  const agentResponse = await complete({ prompt: agentPrompt, jsonMode: true });
  assert.equal(JSON.parse(agentResponse.content).action, 'revise_activity');
  const run = { _id: '666666666666666666666666', owner: session.owner, sessionId: session._id, leaseToken: 'offline-only-lease' };
  const author = createNativeActivityAuthoring({ resolveContext, resolveTemplate: async () => structuredClone(template),
    buildContext: async () => ({ context: source, sources: [{ materialId: session.materialIds[0], materialName: context.materials[0].name, excerpt: source }] }),
    complete, persistPaid: async value => checkpoints.push({ name: value.checkpoint, state: structuredClone(value.state), simulatedPaidCheckpoint: true }),
    operation: async (_kind, _label, work) => work() });
  let result, failure;
  try { result = await author({ session, run, plan, ...(omitCatalog ? {} : { catalog }), guard: async () => {},
    checkpoint: async (name, value) => checkpoints.push({ name, value: structuredClone(value) }) }); }
  catch (error) { failure = { code: error.code, message: error.message, stack: error.stack }; }
  results.push({ kind, actualProductionProposeAndNativeAuthoringPipeline: true, actualGenerateStudioActivity: true,
    actualQuestionSemanticReview: true, catalogArgumentOmitted: omitCatalog, inMemorySourceContextOnly: true, result, failure, calls, checkpoints,
    noDatabaseStorageOrParserAcceptanceClaim: true });
}
const receipt = { diagnosticOnly: true, results, actualProviderCalls: 0, databaseOrVectorWrites: false,
  applicationServicesStarted: false, ephemeralDeterministicFixtureEndpointOnly: true };
await writeFile(path.join(output, 'native-fixture-pipeline-diagnostic.json'), JSON.stringify(receipt, null, 2));
console.log(JSON.stringify(results.map(result => ({ kind: result.kind, failure: result.failure?.message,
  phases: result.calls.map(call => ({ phase: call.phase, error: call.error?.message })) }))));
// installModelFixture owns an ephemeral test HTTP listener; terminate only this
// isolated diagnostic process after its complete synthetic receipt is saved.
process.exit(0);
