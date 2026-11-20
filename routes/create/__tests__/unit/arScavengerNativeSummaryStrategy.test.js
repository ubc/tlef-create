import { describe, expect, jest, test } from '@jest/globals';
import { Readable } from 'node:stream';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { admitArScavengerStoreInventory } from '../../services/arScavengerStoreInventory.js';
import { buildArScavengerReferenceDocument, assertPersistedArScavengerDocument, arNativeJSON as clone } from '../../services/arScavengerDocumentService.js';
import { buildArNativeAssetContract, assertArNativeAssetContract } from '../../services/authoring/arScavengerNativeAuthoring.js';
import { createArScavengerVersionSummaryResolver, ownerArScavengerVersionSummary } from '../../services/authoring/arScavengerVersionSummary.js';
import { arScavengerAuthoringStrategy } from '../../services/studioArScavengerStrategy.js';
import { studioAuthoringStrategies } from '../../services/studioAuthoringStrategies.js';
const library = 'H5P.ARScavenger 1.4';
async function fixture() {
  const f = arScavengerOwnedFixture(), owner = '1'.repeat(24), sessionId = '2'.repeat(24), versionId = '3'.repeat(24), session = { _id: sessionId, owner };
  f.source.parameters.markers[0].interaction.interaction.params.text = '<p>' + 'Full reading 中文. '.repeat(100) + 'The final reading line.</p>';
  const admitted = await admitArScavengerStoreInventory({ document: f.source, libraries: getStudioCatalog().libraries, readAsset: async name => f.files.get(name) });
  const document = buildArScavengerReferenceDocument({ ...f.source, typedAssets: admitted.typedAssets }), assetContract = buildArNativeAssetContract({ session, document });
  let native = { library, params: { params: clone(document.parameters), metadata: clone(document.metadata) } }, version = { _id: versionId, owner, sessionId,
    library, contentId: 'owned-ar-version', representation: 'native-fork', nativeAssetContract: assetContract };
  const editor = { getContent: jest.fn(async () => clone(native)), generateContentMetadata: async metadata => clone(metadata), findLibrariesInParameters: () => [],
    contentManager: { listContentFiles: async () => [...f.files.keys()], getContentFileStream: async (_id, name) => {
      const bytes = f.files.get(name); if (!bytes) throw new Error('Missing owned fixture file'); return Readable.from([bytes]);
    } } };
  const findSession = jest.fn(async () => ({ ...session, currentVersionId: 'f'.repeat(24) })), findVersion = jest.fn(async () => clone(version));
  const verifySaved = jest.fn(async args => { const expected = assertArNativeAssetContract({ session: args.session, contract: args.assetContract });
    await assertPersistedArScavengerDocument(editor, args.contentId, expected, { id: owner }); });
  const read = jest.fn(async () => clone(native));
  return { f, owner, sessionId, versionId, document, assetContract, version: () => version, setVersion(value) { version = value; },
    native: () => native, setNative(value) { native = value; }, editor, verifySaved, read, findVersion, findSession,
    resolve: createArScavengerVersionSummaryResolver({ findSession, findVersion, verifySaved, read }), args: { owner, sessionId, versionId } };
}
describe('native AR exact saved reading projection', () => {
  test('full current/candidate/history reading comes from exact saved native fields after all closure verification', async () => {
    const h = await fixture(), result = await h.resolve(h.args);
    expect(result.available).toBe(true); expect(result.slots.map(slot => slot.kind)).toEqual(['introduction', 'body', 'outro']);
    expect(result.slots[1].text).toContain('The final reading line.'); expect(result.slots[1].text.length).toBeGreaterThan(1500);
    expect(result.slots[1].label).toBe('Marker 1 reading'); expect(result.slots.every(slot => Object.keys(slot).sort().join(',') === 'id,kind,label,text')).toBe(true);
    expect(h.verifySaved).toHaveBeenCalledTimes(2); expect(h.findSession.mock.calls[0][0]).toEqual({ _id: h.sessionId, owner: h.owner });
    expect((await h.resolve(h.args)).slots.map(slot => slot.id)).toEqual(result.slots.map(slot => slot.id));
  });
  test.each(['foreign owner', 'foreign session', 'wrong content', 'missing asset contract', 'asset hash', 'changed reading', 'changed child answer', 'changed model', 'missing pattern', 'inflight version'])('%s cannot supply a trusted projection', async change => {
    const h = await fixture(), version = clone(h.version()), native = clone(h.native()); let args = h.args;
    if (change === 'foreign owner') version.owner = 'f'.repeat(24);
    if (change === 'foreign session') version.sessionId = 'f'.repeat(24);
    if (change === 'wrong content') args = { ...args, expectedContentId: 'different-content' };
    if (change === 'missing asset contract') delete version.nativeAssetContract;
    if (change === 'asset hash') version.nativeAssetContract.document.packaging.arScavenger.assets[0].sha256 = 'f'.repeat(64);
    if (change === 'changed reading') native.params.params.titleScreen.titleScreenIntroduction = '<p>Different reading</p>';
    if (change === 'changed child answer') native.params.params.markers[1].interaction.interaction.params.choices[0].answers[0] = 'Changed key';
    if (change === 'changed model') h.f.files.set('models/triangle.glb', Buffer.from('changed model bytes'));
    if (change === 'missing pattern') h.f.files.delete('patterns/placeholder-0.txt');
    h.setVersion(version); h.setNative(native);
    if (change === 'inflight version') h.findVersion.mockResolvedValueOnce(version).mockResolvedValue({ ...version, contentId: 'changed-after' });
    await expect(h.resolve(args)).rejects.toMatchObject({ code: 'AUTHORING_AR_SUMMARY_UNAVAILABLE' });
  });
  test('Stop and unavailable wrapper omit raw source/SDK errors', async () => {
    const h = await fixture(), controller = new AbortController(); controller.abort();
    await expect(h.resolve({ ...h.args, signal: controller.signal })).rejects.toMatchObject({ code: 'AUTHORING_AR_SUMMARY_UNAVAILABLE' });
    expect(h.verifySaved).not.toHaveBeenCalled();
    expect(await ownerArScavengerVersionSummary({ library: 'H5P.Audio 1.5' }, h.owner)).toEqual({});
    const result = await ownerArScavengerVersionSummary(h.version(), h.owner, { resolve: async () => { throw new Error('private model path and source text'); } });
    expect(result).toEqual({ arScavengerText: { available: false } });
  });
});
describe('narrow AR native Studio strategy', () => {
  test('registered strategy requires exact saved native template and emits only bounded existing text patches', () => {
    expect(studioAuthoringStrategies.resolve(library).id).toBe('ar-scavenger-owned-reading-native-v1');
    const f = arScavengerOwnedFixture(), libraries = getStudioCatalog().libraries;
    expect(() => arScavengerAuthoringStrategy.buildContract({ library, libraries })).toThrow();
    const template = { library, params: { params: f.source.parameters, metadata: f.source.metadata } };
    const contract = arScavengerAuthoringStrategy.buildContract({ library, libraries, template, templateParameters: f.source.parameters });
    expect(Object.keys(contract.paramsSchema.properties)).toEqual(['textPatches']); expect(contract.templatePromptData.slots).toHaveLength(3);
    const parameters = { textPatches: contract.templatePromptData.slots.map(slot => ({ slotId: slot.slotId, text: slot.existingText })) };
    expect(arScavengerAuthoringStrategy.prepareParameters({ library, libraries, parameters, template })).toEqual(f.source.parameters);
    expect(arScavengerAuthoringStrategy.postValidate({ library, libraries, rawParameters: parameters, template })).toEqual(f.source.parameters);
  });
  test.each(['Replace the model.', 'Change the answers.', 'Recognize the marker patterns.', '增加标记。'])('refuses protected request %s', instructions => {
    expect(() => arScavengerAuthoringStrategy.validateRequest({ instructions })).toThrow();
  });
  test('explicit preservation and reading-only changes remain admissible', () => {
    expect(() => arScavengerAuthoringStrategy.validateRequest({ instructions: 'Revise the existing marker reading. Do not change the answers or replace the model.' })).not.toThrow();
    for (const boundary of ['but', 'however', 'instead']) expect(() => arScavengerAuthoringStrategy.validateRequest({
      instructions: `Do not change the answers ${boundary} replace the model.` })).toThrow();
    expect(() => arScavengerAuthoringStrategy.validateRequest({ instructions: 'Do not change the answers. Replace the model.' })).toThrow();
  });
});
