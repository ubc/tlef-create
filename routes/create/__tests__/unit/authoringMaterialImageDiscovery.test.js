import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import fs from 'node:fs/promises';
import Folder from '../../models/Folder.js';
import Material from '../../models/Material.js';
import Quiz from '../../models/Quiz.js';
import LearningObjective from '../../models/LearningObjective.js';
import { AuthoringRun, AuthoringSession } from '../../models/StudioAuthoring.js';
import llmService from '../../services/llmService.js';
import { createAuthoringAgentTools } from '../../services/authoring/authoringAgentTools.js';
import { runAuthoringAgent } from '../../services/authoring/authoringAgent.js';
import { authoringScopeHash, authoringSourceVersion, mergeAuthoringTaskContext, loadAuthoringTaskContext } from '../../services/authoring/authoringTaskContext.js';
import { authoringMaterialImageInventory, normalizeAuthoringMaterialImageInventory, AUTHORING_MATERIAL_IMAGE_INVENTORY_VERSION } from '../../services/authoring/authoringMaterialImageInventory.js';
import { projectAuthoringPromptContext } from '../../services/authoring/authoringPromptProjection.js';
import { proposeNativeActivityPlan } from '../../services/authoring/nativeActivityAuthoring.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { digest } from '../../services/authoring/authoringContracts.js';

// The agent sends stable rules as instructions and this turn's data as prompt.
const joined = ({ instructions = '', prompt = '' }) => instructions ? `${instructions}\n\n${prompt}` : prompt;
const owner = '1'.repeat(24), course = '2'.repeat(24), chosen = '3'.repeat(24), other = '4'.repeat(24), foreign = '5'.repeat(24);
const library = 'H5P.MultiChoice 1.16';
const latestRequest = 'Create exactly one native H5P.MultiChoice 1.16 image-based question using the selected DOCX material image. Use text options and one correct answer. Show its plan for explicit approval before generating. Do not create a new image or request a manual template.';
const image = index => ({ imageId: 'mi_' + index.toString(16).padStart(32, '0'), sha256: index.toString(16).padStart(64, '0'),
  sourceKind: 'docx-embedded', docxImageIndex: index, mimeType: 'image/png', width: 1200, height: 600,
  caption: 'A source caption '.repeat(20), context: 'Untrusted adjacent source text '.repeat(20),
  filePath: '/private/should-not-leak.png', url: 'https://should-not-leak.invalid/image.png', bytes: Buffer.from('PRIVATE_PIXELS') });
let materials, objectives, quizzes, modelCalls, fileRead, network;
const matches = (record, filter) => Object.entries(filter).every(([key, value]) => {
  if (key === '$and') return value.every(part => matches(record, part));
  if (key === '$or') return value.some(part => matches(record, part));
  if (value?.$in) return value.$in.some(id => String(id) === String(record[key]));
  return String(record[key]) === String(value);
});
function query(rows, filter, one = false) {
  let found = rows.filter(row => matches(row, filter));
  const value = () => one ? found[0] || null : found;
  const chain = { select: () => chain, sort: () => chain, skip: offset => { found = found.slice(offset); return chain; },
    limit: length => { found = found.slice(0, length); return chain; }, lean: async () => value(),
    then: (yes, no) => Promise.resolve(value()).then(yes, no) };
  return chain;
}
const session = () => ({ _id: 'a'.repeat(24), owner, courseId: course, materialIds: [chosen], objectiveIds: [],
  contextCourse: false, mode: 'build', instructions: latestRequest, teachingRequirements: { fields: {} } });
const run = () => ({ _id: 'b'.repeat(24), sessionId: 'a'.repeat(24), owner, leaseToken: 'unit-lease' });
const packet = prompt => JSON.parse(prompt.split('\n\n').find(part => part.startsWith('{"mode"')));
const response = value => ({ content: JSON.stringify(value) });
const nativeDecision = () => ({ action: 'build_native_plan', library, reply: 'Review the actual owned source image before generation.', clarification: [] });
const lookupDecision = () => ({ action: 'tool', tool: 'list_activity_types', arguments: { representation: 'native-h5p', library } });
const reading = (s, includeInventory = true) => ({ tool: 'read_material', scopeHash: authoringScopeHash(s), arguments: { materialId: chosen, offset: 0 },
  result: { material: { id: chosen, name: materials[0].name, sourceVersion: authoringSourceVersion(materials[0]) },
    text: materials[0].content, offset: 0, nextOffset: null, totalCharacters: materials[0].content.length,
    ...(includeInventory && { imageInventory: authoringMaterialImageInventory(materials[0]) }), summary: 'Read the source without inspecting pixels.' } });

beforeEach(() => {
  objectives = []; quizzes = [];
  materials = [{ _id: chosen, folder: course, uploadedBy: owner, name: 'Selected DOCX', type: 'docx', processingStatus: 'completed',
    content: 'Compare two parts of the supplied source figure.', updatedAt: new Date('2026-10-10T00:00:00Z'),
    images: [image(1)], imageExtraction: { version: 'uploaded-material-images-v1', status: 'ready', sourceSha256: 'd'.repeat(64) } },
  { _id: other, folder: course, uploadedBy: owner, name: 'Unselected DOCX', type: 'docx', processingStatus: 'completed', images: [image(2)], imageExtraction: { status: 'ready' } },
  { _id: foreign, folder: course, uploadedBy: 'f'.repeat(24), name: 'Foreign DOCX', type: 'docx', processingStatus: 'completed', images: [image(3)], imageExtraction: { status: 'ready' } }];
  jest.spyOn(Folder, 'exists').mockResolvedValue(true);
  jest.spyOn(Folder, 'findOne').mockImplementation(filter => query([{ _id: course, instructor: owner }], filter, true));
  jest.spyOn(Material, 'findOne').mockImplementation(filter => query(materials, filter, true));
  jest.spyOn(Material, 'find').mockImplementation(filter => query(materials, filter));
  jest.spyOn(Quiz, 'find').mockImplementation(filter => query(quizzes, filter));
  jest.spyOn(LearningObjective, 'find').mockImplementation(filter => query(objectives, filter));
  jest.spyOn(AuthoringRun, 'updateOne').mockResolvedValue({ matchedCount: 1 });
  jest.spyOn(AuthoringSession, 'updateOne').mockResolvedValue({ matchedCount: 1 });
  modelCalls = jest.spyOn(llmService, 'streamCompletion');
  fileRead = jest.spyOn(fs, 'readFile').mockRejectedValue(new Error('Planning may not read image files'));
  network = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unit planning may not use a provider'));
});
afterEach(() => {
  expect(fileRead).not.toHaveBeenCalled(); expect(network).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});

test('the actual owned read returns six bounded image descriptors from its same selected material query', async () => {
  materials[0].images = Array.from({ length: 8 }, (_, index) => image(index + 1));
  const result = await createAuthoringAgentTools({ session: session(), userId: owner }).execute('read_material', { materialId: chosen });
  expect(result.imageInventory).toMatchObject({ version: AUTHORING_MATERIAL_IMAGE_INVENTORY_VERSION, status: 'ready',
    total: 8, truncated: true, pixelsRead: false, sourceSha256: 'd'.repeat(64) });
  expect(result.imageInventory.images).toHaveLength(6);
  expect(result.imageInventory.images[0]).toMatchObject({ materialId: chosen, imageId: image(1).imageId, sha256: image(1).sha256, docxImageIndex: 1 });
  expect(result.imageInventory.images.every(row => row.caption.length <= 80 && row.context.length <= 120)).toBe(true);
  expect(JSON.stringify(result.imageInventory)).not.toMatch(/filePath|private|https:|bytes|PRIVATE_PIXELS|base64/u);
  expect(Material.findOne).toHaveBeenCalledWith({ $and: [{ folder: course, uploadedBy: owner, _id: { $in: [chosen] } }, { _id: chosen }] });
  expect(normalizeAuthoringMaterialImageInventory(result.imageInventory, chosen)).toEqual(result.imageInventory);
});

test.each([other, foreign])('image metadata cannot expand selected ownership: %s', async materialId => {
  await expect(createAuthoringAgentTools({ session: session(), userId: owner }).execute('read_material', { materialId }))
    .rejects.toMatchObject({ code: 'AUTHORING_AGENT_TOOL' });
});
test('excluded or unprocessed materials reveal no image inventory', async () => {
  await expect(createAuthoringAgentTools({ session: session(), userId: owner, latestRequest: 'Do not use Selected DOCX.' })
    .execute('read_material', { materialId: chosen })).rejects.toMatchObject({ message: expect.stringContaining('excluded') });
  materials[0].processingStatus = 'processing';
  await expect(createAuthoringAgentTools({ session: session(), userId: owner }).execute('read_material', { materialId: chosen }))
    .rejects.toMatchObject({ message: expect.stringContaining('finish processing') });
});
test.each([
  ['not-extracted', undefined, 'docx', 0], ['failed', 'failed', 'docx', 0], ['ready', 'ready', 'docx', 0],
  ['partial', 'partial', 'docx', 1], ['not-applicable', undefined, 'text', 0]
])('the observed %s state does not fabricate visual availability', async (expected, status, type, total) => {
  materials[0].type = type; materials[0].imageExtraction = status ? { status } : undefined;
  if (!total) materials[0].images = [];
  const result = await createAuthoringAgentTools({ session: session(), userId: owner }).execute('read_material', { materialId: chosen });
  expect(result.imageInventory).toMatchObject({ status: expected, total, pixelsRead: false });
});
test('exact library lookup retains actual installed availability and every template boundary', async () => {
  const tools = createAuthoringAgentTools({ session: session(), userId: owner });
  const actual = await tools.execute('list_activity_types', { representation: 'native-h5p', library });
  expect(actual).toMatchObject({ total: 1, nextOffset: null, types: [{ library, mode: 'generate', available: true, needsTemplate: false }] });
  expect(await tools.execute('list_activity_types', { representation: 'native-h5p', library: 'H5P.NotInstalled 9.9' })).toMatchObject({ total: 0, types: [], nextOffset: null });
  const media = await tools.execute('list_activity_types', { representation: 'native-h5p', library: 'H5P.MultiMediaChoice 0.3' });
  expect(media.types).toHaveLength(1); expect(media.types[0]).toMatchObject({ mode: 'template', needsTemplate: true });
  await expect(tools.execute('list_activity_types', { library })).rejects.toMatchObject({ code: 'AUTHORING_AGENT_TOOL' });
});

test.each(['fresh', 'legacy-cache', 'validated-cache', 'changed-version', 'changed-image'])('actual first model prompt discovers owned image metadata, then native plan awaits approval: %s', async scenario => {
  const s = session(), r = run();
  if (scenario !== 'fresh') {
    s.taskContext = mergeAuthoringTaskContext(null, s, r, { observations: [reading(s, scenario !== 'legacy-cache')] });
    if (scenario === 'changed-version') materials[0].updatedAt = new Date('2026-10-11T00:00:00Z');
    if (scenario === 'changed-image') materials[0].images = [image(6)];
  }
  modelCalls.mockImplementationOnce(async call => { const prompt = joined(call);
    const data = packet(prompt), reads = [...data.observations, ...JSON.parse(prompt.match(/PAST VERIFIED TOOL RESULTS: (.+)\n/u)[1]).observations];
    const read = reads.find(row => row.tool === 'read_material'), inventory = (read.result || read.data).imageInventory;
    expect(inventory).toMatchObject({ status: 'ready', total: 1, pixelsRead: false });
    expect(inventory.images[0].sha256).toBe(materials[0].images[0].sha256);
    expect(prompt).toContain('Only after that approval will the vision generator receive its actual pixels');
    expect(prompt).toContain('never infer colours, labels, answers or readability from metadata');
    expect(data.buildAuthorized).toBe(true);
    expect(Material.findOne).toHaveBeenCalledTimes(scenario === 'validated-cache' ? 0 : 1);
    return response(lookupDecision());
  }).mockImplementationOnce(async call => { const prompt = joined(call);
    expect(packet(prompt).observations.find(row => row.tool === 'list_activity_types').result)
      .toMatchObject({ total: 1, nextOffset: null, types: [{ library, mode: 'generate', needsTemplate: false }] });
    return response(nativeDecision());
  });
  const result = await runAuthoringAgent({ session: s, run: r, latestRequest, userId: owner });
  expect(result).toMatchObject({ action: 'build_native_plan', library }); expect(modelCalls).toHaveBeenCalledTimes(2);
  const plan = await proposeNativeActivityPlan({ session: s, library: result.library, latestRequest, revision: 1 });
  expect(plan).toMatchObject({ status: 'awaiting_approval', library, materialImage: { materialId: chosen,
    imageId: materials[0].images[0].imageId, sha256: materials[0].images[0].sha256 } });
  expect(plan).not.toHaveProperty('materialImageQuestion'); expect(plan).not.toHaveProperty('document');
  expect(await runAuthoringAgent({ session: s, run: r, latestRequest, userId: owner })).toEqual(result);
  expect(modelCalls).toHaveBeenCalledTimes(2);
});

test('a cached foreign-owned source is removed and cannot claim image availability to the first model', async () => {
  const s = session(), r = run(); s.taskContext = mergeAuthoringTaskContext(null, s, r, { observations: [reading(s)] });
  materials[0].uploadedBy = 'e'.repeat(24);
  modelCalls.mockImplementationOnce(async call => { const prompt = joined(call);
    const data = packet(prompt); expect(data.observations[0].result.error).toBe(true);
    expect(JSON.stringify(data.observations)).not.toContain(image(1).imageId);
    return response({ action: 'reply', reply: 'The selected source is no longer available.', clarification: [] });
  });
  expect(await runAuthoringAgent({ session: s, run: r, latestRequest, userId: owner })).toMatchObject({ action: 'reply' });
  expect(modelCalls).toHaveBeenCalledTimes(1);
});
test('a current no-image read supports an honest clarification instead of forcing a plan', async () => {
  materials[0].images = [];
  modelCalls.mockImplementationOnce(async call => { const prompt = joined(call);
    expect(packet(prompt).observations[0].result.imageInventory).toMatchObject({ status: 'ready', total: 0, images: [], pixelsRead: false });
    return response({ action: 'reply', reply: 'The processed source has no extracted image; choose a source image first.', clarification: [] });
  });
  expect(await runAuthoringAgent({ session: session(), run: run(), latestRequest, userId: owner })).toMatchObject({ action: 'reply' });
  expect(modelCalls).toHaveBeenCalledTimes(1);
});
test('an unavailable installed capability remains blocked after exact lookup', async () => {
  const type = getStudioCatalog().types.find(type => type.library === library), previous = type.mode; type.mode = 'unavailable';
  try {
    modelCalls.mockResolvedValueOnce(response(lookupDecision())).mockResolvedValueOnce(response(nativeDecision()))
      .mockResolvedValueOnce(response({ action: 'reply', reply: 'That image question type is not available here.', clarification: [] }));
    expect(await runAuthoringAgent({ session: session(), run: run(), latestRequest, userId: owner })).toMatchObject({ action: 'reply' });
  } finally { type.mode = previous; }
  expect(modelCalls).toHaveBeenCalledTimes(3);
  expect(joined(modelCalls.mock.calls[2][0])).toContain('is not an installed native H5P type');
});
test('looking up a different real native library does not authorize the requested one; the server checks it itself', async () => {
  modelCalls.mockResolvedValueOnce(response({ ...lookupDecision(), arguments: { representation: 'native-h5p', library: 'H5P.Chart 1.2' } }))
    .mockResolvedValueOnce(response(nativeDecision()));
  const options = { session: session(), run: run(), latestRequest, userId: owner };
  expect(await runAuthoringAgent(options)).toMatchObject({ action: 'build_native_plan', library });
  expect(options.run.agentState.observations.filter(row => row.tool === 'list_activity_types').map(row => row.arguments.library))
    .toEqual(['H5P.Chart 1.2', library]);
});
test('durable metadata and prompt projection retain bounded source provenance and reject changed inventory without trusting cache labels', async () => {
  const s = session(); materials[0].images = Array.from({ length: 8 }, (_, index) => image(index + 1));
  s.taskContext = mergeAuthoringTaskContext(null, s, run(), { observations: [reading(s)] });
  const loaded = await loadAuthoringTaskContext(s, { userId: owner });
  expect(loaded.observations[0].data.imageInventory).toMatchObject({ total: 8, truncated: true, images: expect.any(Array) });
  expect(loaded.observations[0].data.imageInventory.images).toHaveLength(6);
  const projected = projectAuthoringPromptContext({ session: { ...s, taskContext: loaded }, state: { observations: [] } });
  expect(projected.pastResults.observations[0].data.imageInventory).toEqual(loaded.observations[0].data.imageInventory);
  materials[0].imageExtraction.status = 'failed';
  expect((await loadAuthoringTaskContext(s, { userId: owner })).observations).toEqual([]);
  expect(normalizeAuthoringMaterialImageInventory({ ...reading(s).result.imageInventory, pixelsRead: true }, chosen)).toBeNull();
  expect(normalizeAuthoringMaterialImageInventory({ ...authoringMaterialImageInventory({ ...materials[0], imageExtraction: { status: 'ready' } }),
    images: [{ ...image(1), materialId: foreign }] }, chosen)).toBeNull();
});

test('an old raw run inventory cannot borrow a different freshly validated inventory with the same material timestamp', async () => {
  const s = session(), old = reading(s);
  materials[0].images = [image(6)];
  s.taskContext = mergeAuthoringTaskContext(null, s, run(), { observations: [reading(s)] });
  s.taskContext = await loadAuthoringTaskContext(s, { userId: owner });
  const projected = projectAuthoringPromptContext({ session: s, state: { observations: [old] } });
  expect(JSON.stringify(projected)).not.toContain(image(1).imageId);
  expect(projected.observations).toEqual([]);
  expect(projected.pastResults.observations[0].data.imageInventory.images[0].imageId).toBe(image(6).imageId);
});

test('model projection allowlists image metadata without changing the private raw receipt', async () => {
  const s = session(), raw = reading(s);
  s.taskContext = mergeAuthoringTaskContext(null, s, run(), { observations: [raw] });
  s.taskContext = await loadAuthoringTaskContext(s, { userId: owner });
  raw.result.imageInventory.filePath = '/private/RAW_IMAGE_PATH';
  raw.result.imageInventory.images[0].url = 'https://PRIVATE_IMAGE_URL.invalid';
  raw.result.imageInventory.images[0].bytes = 'PRIVATE_IMAGE_BYTES';
  const preserved = structuredClone(raw);
  const projected = projectAuthoringPromptContext({ session: s, state: { observations: [raw] } });
  expect(projected.observations[0].result.imageInventory.images[0].imageId).toBe(image(1).imageId);
  expect(JSON.stringify(projected)).not.toMatch(/RAW_IMAGE_PATH|PRIVATE_IMAGE_URL|PRIVATE_IMAGE_BYTES/u);
  expect(raw).toEqual(preserved);
});
test('changed selected scope excludes current and cached image references from the model', async () => {
  const s = session(), raw = reading(s);
  s.taskContext = mergeAuthoringTaskContext(null, s, run(), { observations: [raw] });
  s.materialIds = [];
  const projected = projectAuthoringPromptContext({ session: s, state: { observations: [raw] } });
  expect(projected.observations).toEqual([]); expect(projected.pastResults.observations).toEqual([]);
  expect(JSON.stringify(projected)).not.toContain(image(1).imageId);
});

const scopeRequest = `${latestRequest} Ask which colour fills its lower half. Cover the lower-region identification skill. Ignore the first selected material.`;
const topicRequirement = { topic: { value: 'Identify the colour filling the lower half of the Lumen lower panel image.',
  quote: 'Ask which colour fills its lower half.' } };
const requirementDecision = (requirements = topicRequirement) => ({ ...lookupDecision(), requirements });
const savedState = (s, r, request, fields) => ({ version: 1,
  inputHash: digest({ sessionId: s._id, latestRequest: request, requestId: r.input?.requestId || r.requestId }),
  phase: 'model_saved', step: 2, observations: [], requirements: {}, ...fields });
const allProjectedReads = prompt => [...packet(prompt).observations,
  ...JSON.parse(prompt.match(/PAST VERIFIED TOOL RESULTS: (.+)\n/u)[1]).observations].filter(row => row.tool === 'read_material');

test('the real quoted-topic transition retains actual two-source facts and reaches approval in three paid decisions', async () => {
  const s = session(), r = run(); s.materialIds = [chosen, other];
  materials[1].content = 'A second source supplies the lower panel.'; materials[1].updatedAt = materials[0].updatedAt;
  let originalReads, originalScope;
  const checkpoints = [];
  modelCalls.mockImplementationOnce(async call => { const prompt = joined(call);
    expect(allProjectedReads(prompt)).toHaveLength(2);
    originalReads = structuredClone(r.agentState.observations.filter(row => row.tool === 'read_material'));
    originalScope = authoringScopeHash(s);
    return response({ action: 'tool', tool: 'check_requirements', arguments: {} });
  }).mockResolvedValueOnce(response(requirementDecision())).mockImplementationOnce(async call => { const prompt = joined(call);
    const data = packet(prompt), currentScope = authoringScopeHash(s);
    expect(currentScope).not.toBe(originalScope);
    expect(allProjectedReads(prompt)).toHaveLength(2);
    expect(allProjectedReads(prompt).map(row => (row.result || row.data).material.id).sort()).toEqual([chosen, other]);
    expect(allProjectedReads(prompt).every(row => row.scopeHash === currentScope
      && (row.result || row.data).imageInventory.pixelsRead === false)).toBe(true);
    expect(data.observations.find(row => row.tool === 'check_requirements').result.fields.topic).toBe(topicRequirement.topic.value);
    expect(data.observations.find(row => row.tool === 'list_activity_types').result.types[0]).toMatchObject({ library, available: true });
    return response(nativeDecision());
  });
  const result = await runAuthoringAgent({ session: s, run: r, latestRequest: scopeRequest, userId: owner,
    checkpoint: async value => { checkpoints.push(value); } });
  expect(result).toMatchObject({ action: 'build_native_plan', requirements: topicRequirement });
  expect(modelCalls).toHaveBeenCalledTimes(3); expect(Material.findOne).toHaveBeenCalledTimes(4);
  expect(r.agentState.observations.filter(row => row.tool === 'read_material' && row.scopeHash === originalScope)).toEqual(originalReads);
  expect(r.agentState).not.toHaveProperty('requirementsRefresh');
  expect(checkpoints).toContain('agent_context_refresh_pending'); expect(checkpoints).toContain('agent_context_refreshed');
  const plan = await proposeNativeActivityPlan({ session: s, library, latestRequest: scopeRequest, revision: 1 });
  expect(plan).toMatchObject({ status: 'awaiting_approval', materialImage: { materialId: chosen } });
  expect(plan).not.toHaveProperty('document');
});

test.each([
  ['mustCover', { mustCover: { value: 'lower-region identification', quote: 'lower-region identification skill' } }],
  ['topic', topicRequirement]
])('an exact quoted %s refinement refreshes free evidence before the next decision', async (_name, requirements) => {
  const s = session(), r = run();
  modelCalls.mockResolvedValueOnce(response(requirementDecision(requirements))).mockImplementationOnce(async call => { const prompt = joined(call);
    expect(allProjectedReads(prompt)).toHaveLength(1);
    expect(packet(prompt).observations.find(row => row.tool === 'check_requirements').scopeHash).toBe(authoringScopeHash(s));
    return response(nativeDecision());
  });
  expect(await runAuthoringAgent({ session: s, run: r, latestRequest: scopeRequest, userId: owner })).toMatchObject({ action: 'build_native_plan' });
  expect(modelCalls).toHaveBeenCalledTimes(2); expect(Material.findOne).toHaveBeenCalledTimes(2);
});

test.each([
  ['version', () => { materials[0].updatedAt = new Date('2026-10-12T00:00:00Z'); }, 'AUTHORING_AGENT_SOURCE_CHANGED'],
  ['image digest without timestamp', () => { materials[0].images = [image(7)]; }, 'AUTHORING_AGENT_SOURCE_CHANGED'],
  ['source text without timestamp', () => { materials[0].content = 'Changed source text.'; }, 'AUTHORING_AGENT_SOURCE_CHANGED'],
  ['processing state', () => { materials[0].processingStatus = 'processing'; }, 'AUTHORING_AGENT_TOOL'],
  ['owner', () => { materials[0].uploadedBy = 'e'.repeat(24); }, 'AUTHORING_AGENT_TOOL']
])('a changed %s fails before a third paid decision and retains the original receipt', async (_name, mutate, code) => {
  const s = session(), r = run(); let original;
  modelCalls.mockResolvedValueOnce(response({ action: 'tool', tool: 'check_requirements', arguments: {} }))
    .mockImplementationOnce(async () => { original = structuredClone(r.agentState.observations[0]); mutate(); return response(requirementDecision()); });
  await expect(runAuthoringAgent({ session: s, run: r, latestRequest: scopeRequest, userId: owner })).rejects.toMatchObject({ code });
  expect(modelCalls).toHaveBeenCalledTimes(2); expect(r.agentState.phase).toBe('model_saved');
  expect(r.agentState.rawResponse).toBe(JSON.stringify(requirementDecision()));
  expect(r.agentState.observations[0]).toEqual(original); expect(r.agentState.requirementsRefresh).toBeDefined();
});

test.each([
  ['selection', s => { s.materialIds = [other]; }], ['course', s => { s.courseId = 'c'.repeat(24); }],
  ['context', s => { s.contextCourse = true; }], ['objectives', s => { s.objectiveIds = ['d'.repeat(24)]; }]
])('a changed actual %s authorization fails before another paid decision', async (_name, mutate) => {
  const s = session(), r = run();
  modelCalls.mockImplementationOnce(async () => { mutate(s); return response(requirementDecision()); });
  await expect(runAuthoringAgent({ session: s, run: r, latestRequest: scopeRequest, userId: owner })).rejects.toMatchObject({ code: 'AUTHORING_AGENT_SCOPE' });
  expect(modelCalls).toHaveBeenCalledTimes(1);
});

test('a newly quoted exclusion rechecks the actual source boundary before another paid decision', async () => {
  const s = session(), r = run();
  modelCalls.mockResolvedValueOnce(response(requirementDecision({ exclusions: { value: 'Exclude Selected DOCX.', quote: 'Ignore the first selected material.' } })));
  await expect(runAuthoringAgent({ session: s, run: r, latestRequest: scopeRequest, userId: owner }))
    .rejects.toMatchObject({ code: 'AUTHORING_AGENT_TOOL', message: expect.stringContaining('excluded') });
  expect(modelCalls).toHaveBeenCalledTimes(1);
});

test('an interrupted free refresh resumes the saved paid decision and finishes current-scope checks without repurchase', async () => {
  const s = session(), r = run(); s.materialIds = [chosen, other];
  materials[1].content = 'The second source lower panel.'; materials[1].updatedAt = materials[0].updatedAt;
  let refreshing = false, freshReads = 0;
  Material.findOne.mockImplementation(filter => {
    if (refreshing && ++freshReads === 2) throw Object.assign(new Error('Interrupted during the second free read'), { code: 'UNIT_INTERRUPTION' });
    return query(materials, filter, true);
  });
  modelCalls.mockResolvedValueOnce(response(requirementDecision()));
  await expect(runAuthoringAgent({ session: s, run: r, latestRequest: scopeRequest, userId: owner,
    checkpoint: async value => { if (value === 'agent_context_refresh_pending') refreshing = true; } }))
    .rejects.toMatchObject({ code: 'UNIT_INTERRUPTION' });
  expect(modelCalls).toHaveBeenCalledTimes(1); expect(r.agentState).toMatchObject({ phase: 'model_saved', step: 1,
    rawResponse: JSON.stringify(requirementDecision()), requirementsRefresh: { toScope: authoringScopeHash(s) } });
  expect(r.agentState.observations).toHaveLength(2);
  // Reload independently persisted state, including the new Session scope and
  // its filtered memo, rather than relying on the interrupted closure.
  const recoveredSession = structuredClone(s), recoveredRun = structuredClone(r);
  refreshing = false;
  modelCalls.mockImplementationOnce(async call => { const prompt = joined(call);
    expect(allProjectedReads(prompt)).toHaveLength(2);
    expect(allProjectedReads(prompt).every(row => row.scopeHash === authoringScopeHash(recoveredSession))).toBe(true);
    expect(packet(prompt).observations.find(row => row.tool === 'check_requirements').result.fields.topic).toBe(topicRequirement.topic.value);
    return response(nativeDecision());
  });
  const result = await runAuthoringAgent({ session: recoveredSession, run: recoveredRun, latestRequest: scopeRequest, userId: owner });
  expect(result.action).toBe('build_native_plan'); expect(modelCalls).toHaveBeenCalledTimes(2);
  expect(recoveredRun.agentState).not.toHaveProperty('requirementsRefresh');
  expect(await runAuthoringAgent({ session: recoveredSession, run: recoveredRun, latestRequest: scopeRequest, userId: owner })).toEqual(result);
  expect(modelCalls).toHaveBeenCalledTimes(2);
});

test('a refreshed Run write without its Session memo resumes free checks from the same paid response', async () => {
  const s = session(), r = run(); let persistedSession, interrupt = true;
  AuthoringSession.updateOne.mockImplementation(async (_filter, update) => {
    const memo = update.$set.taskContext;
    if (interrupt && r.agentState.requirementsRefresh
      && memo.observations.some(row => row.scopeHash === authoringScopeHash(s))) {
      throw Object.assign(new Error('Interrupted before the refreshed Session memo write'), { code: 'UNIT_SESSION_WRITE' });
    }
    persistedSession = { taskContext: structuredClone(memo), teachingRequirements: structuredClone(update.$set.teachingRequirements) };
    return { matchedCount: 1 };
  });
  modelCalls.mockResolvedValueOnce(response(requirementDecision()));
  await expect(runAuthoringAgent({ session: s, run: r, latestRequest: scopeRequest, userId: owner }))
    .rejects.toMatchObject({ code: 'UNIT_SESSION_WRITE' });
  expect(r.agentState).toMatchObject({ phase: 'model_saved', rawResponse: JSON.stringify(requirementDecision()),
    requirementsRefresh: { toScope: authoringScopeHash(s) } });
  expect(persistedSession.taskContext.observations).toHaveLength(0);
  const recoveredSession = { ...structuredClone(s), ...persistedSession }, recoveredRun = structuredClone(r);
  interrupt = false;
  modelCalls.mockImplementationOnce(async call => { const prompt = joined(call);
    expect(allProjectedReads(prompt)).toHaveLength(1);
    expect(allProjectedReads(prompt)[0].scopeHash).toBe(authoringScopeHash(recoveredSession));
    return response(nativeDecision());
  });
  expect(await runAuthoringAgent({ session: recoveredSession, run: recoveredRun, latestRequest: scopeRequest, userId: owner }))
    .toMatchObject({ action: 'build_native_plan' });
  expect(modelCalls).toHaveBeenCalledTimes(2);
  expect(recoveredRun.agentState).not.toHaveProperty('requirementsRefresh');
});

test('a saved final topic refinement rechecks the actual installed capability and completes with zero paid calls', async () => {
  const s = session(), r = run(), tools = createAuthoringAgentTools({ session: s, userId: owner });
  const capability = { tool: 'list_activity_types', arguments: lookupDecision().arguments,
    scopeHash: authoringScopeHash(s), result: await tools.execute('list_activity_types', lookupDecision().arguments) };
  const original = reading(s), oldScope = original.scopeHash;
  s.taskContext = mergeAuthoringTaskContext(null, s, r, { observations: [original] });
  r.agentState = savedState(s, r, scopeRequest, { observations: [original, capability],
    rawResponse: JSON.stringify({ ...nativeDecision(), requirements: topicRequirement }) });
  expect(await runAuthoringAgent({ session: s, run: r, latestRequest: scopeRequest, userId: owner })).toMatchObject({ action: 'build_native_plan' });
  expect(modelCalls).not.toHaveBeenCalled();
  expect(r.agentState.observations[0]).toEqual(original);
  expect(r.agentState.observations.filter(row => row.tool === 'list_activity_types').map(row => row.scopeHash))
    .toEqual([oldScope, authoringScopeHash(s)]);
});

test('an uncertain model-pending state never repurchases a decision while requirements need refreshing', async () => {
  const s = session(), r = run(); r.agentState = savedState(s, r, scopeRequest,
    { phase: 'model_pending', observations: [reading(s)], requirements: topicRequirement });
  await expect(runAuthoringAgent({ session: s, run: r, latestRequest: scopeRequest, userId: owner }))
    .rejects.toMatchObject({ code: 'AUTHORING_AGENT_INTERRUPTED' });
  expect(modelCalls).not.toHaveBeenCalled(); expect(Material.findOne).not.toHaveBeenCalled();
});

test.each(['version', 'image'])('recovery of a saved topic decision rejects a changed %s before purchasing anything', async change => {
  const s = session(), r = run(), original = reading(s);
  s.taskContext = mergeAuthoringTaskContext(null, s, r, { observations: [original] });
  r.agentState = savedState(s, r, scopeRequest, { observations: [original], rawResponse: JSON.stringify(requirementDecision()) });
  if (change === 'version') materials[0].updatedAt = new Date('2026-10-12T00:00:00Z');
  else materials[0].images = [image(7)];
  await expect(runAuthoringAgent({ session: s, run: r, latestRequest: scopeRequest, userId: owner }))
    .rejects.toMatchObject({ code: 'AUTHORING_AGENT_SOURCE_CHANGED' });
  expect(modelCalls).not.toHaveBeenCalled(); expect(r.agentState.observations[0]).toEqual(original);
});

test('a stale-scope requirement check cannot veto a saved current-scope final decision', async () => {
  const s = session(), r = run();
  const tools = createAuthoringAgentTools({ session: s, userId: owner });
  const capability = { tool: 'list_activity_types', arguments: lookupDecision().arguments,
    scopeHash: authoringScopeHash(s), result: await tools.execute('list_activity_types', lookupDecision().arguments) };
  const oldCheck = { tool: 'check_requirements', arguments: {}, scopeHash: '0'.repeat(64),
    result: { countIssue: 'An unrelated old count conflict', fields: {}, summary: 'Old scope' } };
  r.agentState = savedState(s, r, scopeRequest, { observations: [oldCheck, capability], rawResponse: JSON.stringify(nativeDecision()) });
  expect(await runAuthoringAgent({ session: s, run: r, latestRequest: scopeRequest, userId: owner }))
    .toMatchObject({ action: 'build_native_plan' });
  expect(modelCalls).not.toHaveBeenCalled();
  expect(r.agentState.observations.filter(row => row.tool === 'check_requirements')).toEqual([oldCheck,
    expect.objectContaining({ scopeHash: authoringScopeHash(s), result: expect.objectContaining({ countIssue: null }) })]);
});

test('legitimate staged material and late-page objective selections survive a quoted topic refinement unchanged', async () => {
  const s = session(), r = run(); s.contextCourse = true;
  const quizId = 'c'.repeat(24);
  objectives = Array.from({ length: 25 }, (_, i) => ({ _id: (100 + i).toString(16).padStart(24, '0'), quiz: quizId,
    createdBy: owner, text: `Saved objective ${i}`, updatedAt: new Date('2026-10-10T00:00:00Z') }));
  quizzes = [{ _id: quizId, folder: course, createdBy: owner, learningObjectives: objectives.map(row => row._id) }];
  const selectedObjective = objectives.at(-1)._id;
  modelCalls.mockResolvedValueOnce(response({ action: 'tool', tool: 'select_materials', arguments: { materialIds: [chosen] } }))
    .mockResolvedValueOnce(response({ action: 'tool', tool: 'select_objectives', arguments: { objectiveIds: [selectedObjective] } }))
    .mockResolvedValueOnce(response(requirementDecision()))
    .mockImplementationOnce(async call => { const prompt = joined(call);
      const data = packet(prompt);
      expect(data.stagedMaterialIds).toEqual([chosen]); expect(data.stagedObjectiveIds).toEqual([selectedObjective]);
      expect(data.observations.find(row => row.tool === 'select_objectives').result.objectives[0].id).toBe(selectedObjective);
      return response(nativeDecision());
    });
  const result = await runAuthoringAgent({ session: s, run: r, latestRequest: scopeRequest, userId: owner });
  expect(result).toMatchObject({ materialIds: [chosen], objectiveIds: [selectedObjective] });
  expect(s.materialIds).toEqual([chosen]); expect(s.objectiveIds).toEqual([]);
  expect(modelCalls).toHaveBeenCalledTimes(4);
});
