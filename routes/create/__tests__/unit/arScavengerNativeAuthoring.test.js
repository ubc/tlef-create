import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { Readable } from 'node:stream';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
import { createNativeActivityAuthoring, proposeNativeActivityRevision } from '../../services/authoring/nativeActivityAuthoring.js';
import { createOwnedArScavengerReader, createArScavengerRevisionSourceResolver, assertArScavengerNativeReference,
  stableArNativeSlots, materializeArScavengerForVersion } from '../../services/authoring/arScavengerNativeAuthoring.js';
import { stripArScavengerWritableFields, AR_SCAVENGER_READING_REVIEW_SCOPE } from '../../services/arScavengerActivityContracts.js';
import { AR_SCAVENGER_REVIEW_CONTEXT_VERSION } from '../../services/arScavengerQuestionStrategy.js';
import { arNativeJSON as clone, arNativeDigest } from '../../services/arScavengerDocumentService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { QUESTION_REVIEW_VERDICT_FIELDS } from '../../services/questionReviewContract.js';
const library = 'H5P.ARScavenger 1.4';
const verdict = () => ({ ...Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(field => [field, true])), issues: [], calculations: [] });
async function fixture({ objectives = [] } = {}) {
  const f = arScavengerOwnedFixture(), session = { _id: '1'.repeat(24), owner: '2'.repeat(24), courseId: '3'.repeat(24),
    currentVersionId: '4'.repeat(24), materialIds: ['5'.repeat(24)], objectiveIds: objectives.map(item => item._id), instructions: 'Revise only the existing AR readings using the course definition.' };
  const current = { _id: session.currentVersionId, owner: session.owner, sessionId: session._id, library, contentId: 'owned-ar-current', representation: 'native-fork' };
  let native = { library, params: { params: clone(f.source.parameters), metadata: clone(f.source.metadata) } };
  const record = { owner: session.owner, lumiContentId: current.contentId };
  const editor = { getContent: jest.fn(async () => clone(native)), contentManager: { getContentFileStream: jest.fn(async (_id, name) => {
    if (!f.files.has(name)) throw new Error('Missing owned fixture resource'); return Readable.from([f.files.get(name)]);
  }) } };
  const read = createOwnedArScavengerReader({ findRecord: async query => query.owner === record.owner && query.lumiContentId === record.lumiContentId ? record : null,
    editor: () => editor });
  const findVersion = jest.fn(async () => clone(current)), isCurrent = jest.fn(async query => query.currentVersionId === session.currentVersionId);
  const resolveArRevision = createArScavengerRevisionSourceResolver({ findVersion, isCurrent, read });
  const context = { course: { _id: session.courseId }, materials: [{ _id: session.materialIds[0], updatedAt: '2026-10-17', processingStatus: 'completed' }], objectives };
  const resolveContext = jest.fn(async () => clone(context)), resolveTemplate = jest.fn(async () => clone(native));
  const installed = getStudioCatalog(), catalog = { ...installed, types: installed.types.map(type => type.library === library ? { ...type, mode: 'template' } : type) };
  const plan = await proposeNativeActivityRevision({ session, current, template: native, latestRequest: session.instructions, catalog, resolveContext, resolveArRevision });
  const draft = () => ({ questionText: 'Revised safety reading', explanation: 'Evidence-grounded reading revision.', correctAnswer: null,
    content: { textPatches: stableArNativeSlots(f.source.parameters).map(slot => ({ slotId: slot.id, text: slot.text + '\nUse the course safety definition.' })) } });
  const complete = jest.fn(async options => {
    if (options.jsonSchema.name === 'native_ar_scavenger_reading') return { content: JSON.stringify(draft()) };
    const checked = verdict();
    if (options.jsonSchema.schema.required.includes('goalCoverage')) checked.goalCoverage = options.jsonSchema.schema.properties.goalCoverage.items.properties.id.enum.map(id => ({ id, isCovered: true }));
    return { content: JSON.stringify(checked) };
  });
  const legacy = jest.fn(async () => { throw new Error('The legacy native file generator must not handle AR.'); });
  const paid = [], checkpoints = [], guard = jest.fn(async () => {}), run = { _id: '6'.repeat(24), leaseToken: 'fixture-owned-lease' };
  const dependencies = { resolveContext, resolveTemplate, resolveArRevision, complete, generate: legacy,
    buildContext: async () => ({ context: 'Safety inspections reduce risks.', sources: [{ materialId: session.materialIds[0], excerpt: 'Safety inspections reduce risks.' }] }),
    operation: async (_key, _label, work) => work(), persistPaid: async value => paid.push(clone(value)) };
  const args = { session, run, plan, catalog, guard, checkpoint: async (name, result) => checkpoints.push({ name, result: clone(result) }) };
  return { f, session, current, editor, read, findVersion, isCurrent, resolveArRevision, resolveContext, resolveTemplate,
    plan, draft, complete, legacy, paid, checkpoints, dependencies, args, author: createNativeActivityAuthoring(dependencies), setNative(value) { native = value; } };
}
afterEach(() => jest.restoreAllMocks());
describe('native owned AR reading revisions', () => {
  test('full closure is admitted before draft, full protected keys reviewed, only exact reading slots change and paid replay is free', async () => {
    const h = await fixture(), result = await h.author(h.args);
    expect(result.document.metadata).toEqual(h.f.source.metadata);
    expect(stripArScavengerWritableFields(result.document.parameters)).toEqual(stripArScavengerWritableFields(h.f.source.parameters));
    expect(result.document.parameters.markers.slice(1)).toEqual(h.f.source.parameters.markers.slice(1));
    expect(result.document.packaging.arScavenger.assets).toHaveLength(9); expect(result.document.packaging).not.toHaveProperty('arAssets');
    const reviewPrompt = h.complete.mock.calls[1][0].prompt;
    expect(reviewPrompt).toContain('Which action protects workers?'); expect(reviewPrompt).toContain('Teacher feedback');
    expect(reviewPrompt).toContain('Teacher AR reading'); expect(reviewPrompt).toContain('AI does not inspect');
    expect(reviewPrompt).toContain(AR_SCAVENGER_READING_REVIEW_SCOPE);
    expect(reviewPrompt).toContain('Do not demand a new root answer, learner response field or rubric');
    expect(result.nativeSourceContract.arScavenger.reviewContextVersion).toBe('ar-scavenger-teacher-reading-review-v2');
    expect(h.complete).toHaveBeenCalledTimes(2); expect(h.legacy).not.toHaveBeenCalled();
    const repeated = await h.author(h.args); expect(repeated).toEqual(result); expect(h.complete).toHaveBeenCalledTimes(2);
    expect(h.paid.map(row => row.checkpoint)).toEqual(['native_draft_model_saved', 'native_review_model_saved']);
    const materialized = await materializeArScavengerForVersion({ document: result.document, session: h.session,
      contract: result.nativeSourceContract, fresh: h.args.guard, resolveSource: h.resolveArRevision });
    for (const asset of materialized.packaging.arAssets) expect(asset.bytes).toEqual(h.f.files.get(asset.path));
    expect(h.paid.every(row => !JSON.stringify(row).includes('"type":"Buffer"'))).toBe(true);
  });
  test('new v2 references and historical v1 checkpoints keep full owned asset binding; unknown review versions fail', async () => {
    const h = await fixture(), result = await h.author(h.args), before = clone(result.nativeSourceContract);
    expect(AR_SCAVENGER_REVIEW_CONTEXT_VERSION).toBe('ar-scavenger-teacher-reading-review-v2');
    for (const version of ['ar-scavenger-teacher-reading-review-v1', AR_SCAVENGER_REVIEW_CONTEXT_VERSION]) {
      const saved = clone(result.nativeSourceContract); saved.arScavenger.reviewContextVersion = version;
      const snapshot = clone(saved);
      expect(assertArScavengerNativeReference({ session: h.session, contract: saved, document: result.document }).document).toEqual(result.document);
      const materialized = await materializeArScavengerForVersion({ document: result.document, session: h.session,
        contract: saved, fresh: h.args.guard, resolveSource: h.resolveArRevision });
      for (const asset of materialized.packaging.arAssets) expect(asset.bytes).toEqual(h.f.files.get(asset.path));
      expect(saved).toEqual(snapshot);
      const corrupted = clone(saved); corrupted.arScavenger.questionData.correctAnswer = 'Invented root answer';
      expect(() => assertArScavengerNativeReference({ session: h.session, contract: corrupted, document: result.document })).toThrow();
    }
    for (const version of ['ar-scavenger-teacher-reading-review-v0', 'ar-scavenger-teacher-reading-review-v3', null, 2]) {
      const saved = clone(before); saved.arScavenger.reviewContextVersion = version;
      expect(() => assertArScavengerNativeReference({ session: h.session, contract: saved, document: result.document })).toThrow();
    }
    expect(result.nativeSourceContract).toEqual(before); expect(h.complete).toHaveBeenCalledTimes(2);
  });
  test('whole-native reading scope retains exact required-goal assessment and refuses missing coverage', async () => {
    const objectives = [{ _id: '7'.repeat(24), text: 'Explain why reporting hazards protects workers.' }];
    const h = await fixture({ objectives }), result = await h.author(h.args), request = h.complete.mock.calls[1][0];
    expect(request.jsonSchema.schema.required).toContain('goalCoverage');
    expect(request.jsonSchema.schema.properties.goalCoverage.items.properties.id.enum).toEqual([objectives[0]._id]);
    expect(request.prompt).toContain(objectives[0].text); expect(request.prompt).toContain('Which action protects workers?');
    expect(result.nativeSourceContract.arScavenger.reviewSummary.goalCoverage).toEqual([{ id: objectives[0]._id, isCovered: true }]);
    const missing = await fixture({ objectives }), work = missing.complete.getMockImplementation();
    missing.complete.mockImplementation(options => options.jsonSchema.name === 'native_ar_scavenger_reading' ? work(options)
      : { content: JSON.stringify({ ...verdict(), goalCoverage: [{ id: objectives[0]._id, isCovered: false }] }) });
    await expect(missing.author(missing.args)).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW' });
    expect(missing.args.run.result.nativeActivity.output).toBeUndefined();
  });
  test.each(QUESTION_REVIEW_VERDICT_FIELDS)('false %s cannot produce a candidate', async field => {
    const h = await fixture(), work = h.complete.getMockImplementation();
    h.complete.mockImplementation(options => options.jsonSchema.name === 'native_ar_scavenger_reading' ? work(options)
      : { content: JSON.stringify({ ...verdict(), [field]: false }) });
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW' }); expect(h.args.run.result.nativeActivity.output).toBeUndefined();
    expect(h.legacy).not.toHaveBeenCalled();
  });
  test.each(['missing pattern', 'missing model', 'model change', 'unavailable child', 'unknown native field'])('%s fails before a paid call', async change => {
    const h = await fixture();
    if (change === 'missing pattern') h.f.files.delete('patterns/placeholder-0.txt');
    if (change === 'missing model') h.f.files.delete('models/triangle.glb');
    if (change === 'model change') h.f.files.set('models/triangle.glb', Buffer.from('not a GLB'));
    if (change === 'unavailable child') { const native = { library, params: { params: clone(h.f.source.parameters), metadata: clone(h.f.source.metadata) } };
      native.params.params.markers[1].interaction.interaction.library = 'H5P.Table 1.1'; h.setNative(native); }
    if (change === 'unknown native field') { const native = { library, params: { params: clone(h.f.source.parameters), metadata: clone(h.f.source.metadata) } }; native.params.params.unknown = true; h.setNative(native); }
    await expect(h.author(h.args)).rejects.toBeDefined(); expect(h.complete).not.toHaveBeenCalled();
  });
  test('changed valid owned bytes after draft cannot use the old paid source fingerprint', async () => {
    const h = await fixture(), work = h.complete.getMockImplementation();
    h.complete.mockImplementation(async options => { const response = await work(options);
      if (options.jsonSchema.name === 'native_ar_scavenger_reading') h.f.files.set('patterns/placeholder-0.txt', Buffer.from(Array(3072).fill('130').join(' ') + '\n')); return response; });
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_CONTRACT_CHANGED' }); expect(h.complete).toHaveBeenCalledTimes(1);
    expect(h.paid[0].state.receipts['draft:0'].phase).toBe('saved');
  });
  test('model-authored native keys are rejected; explicit retry purchases only a new valid draft/review', async () => {
    const h = await fixture(), work = h.complete.getMockImplementation();
    h.complete.mockResolvedValueOnce({ content: JSON.stringify({ ...h.draft(), content: { ...h.draft().content, markers: [] } }) });
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'H5P_AI_INVALID' });
    await expect(h.author(h.args)).rejects.toMatchObject({ code: 'AUTHORING_NATIVE_RETRY' });
    h.complete.mockImplementation(work); const result = await h.author({ ...h.args, explicitResume: true }); expect(result.document.library).toBe(library);
    expect(h.complete).toHaveBeenCalledTimes(3);
  });
  test('protected-field request is refused before context/model; contract/source/candidate tampering cannot reuse a checked result', async () => {
    const h = await fixture();
    await expect(proposeNativeActivityRevision({ session: h.session, current: h.current, template: { library, params: { params: h.f.source.parameters, metadata: h.f.source.metadata } },
      latestRequest: 'Replace the model and change the answers.', catalog: h.args.catalog, resolveContext: h.resolveContext, resolveArRevision: h.resolveArRevision })).rejects.toMatchObject({ code: 'H5P_AI_INPUT' });
    expect(h.complete).not.toHaveBeenCalled(); const result = await h.author(h.args);
    for (const changed of ['child key', 'metadata', 'asset hash', 'source identity']) {
      const contract = clone(result.nativeSourceContract), document = clone(result.document);
      if (changed === 'child key') document.parameters.markers[1].interaction.interaction.params.choices[0].answers[0] = 'Changed answer';
      if (changed === 'metadata') document.metadata.title = 'Changed title';
      if (changed === 'asset hash') document.packaging.arScavenger.assets[0].sha256 = '0'.repeat(64);
      if (changed === 'source identity') contract.arScavenger.sourceContentId = 'another-content';
      expect(() => assertArScavengerNativeReference({ session: h.session, contract, document })).toThrow();
    }
    expect(arNativeDigest(result.document.parameters.markers[3])).toBe(arNativeDigest(h.f.source.parameters.markers[3]));
  });
});
