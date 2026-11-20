import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { Readable } from 'node:stream';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
import { admitArScavengerStoreInventory } from '../../services/arScavengerStoreInventory.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { buildArScavengerReferenceDocument, materializeArScavengerDocument, arNativeJSON as clone } from '../../services/arScavengerDocumentService.js';

let editor;
const validateContract = jest.fn(async () => {});
jest.unstable_mockModule('../../services/lumiService.js', () => ({ getEditor: () => editor, getSystemUser: () => ({ id: 'system' }),
  toLumiUser: value => value, finalizeContentOwnership: () => {} }));
jest.unstable_mockModule('../../services/authoring/nativeActivityAuthoring.js', () => ({ validateNativeSourceContract: validateContract }));
const { createVersion, acceptVersion, cloneDocument } = await import('../../services/authoring/artifactVersionService.js');
const { createNativeTemplateAdopter } = await import('../../services/authoring/nativeTemplateAdoption.js');
const { default: H5PContent } = await import('../../models/H5PContent.js');
const { AuthoringVersion, AuthoringSession, AuthoringRun } = await import('../../models/StudioAuthoring.js');
const library = 'H5P.ARScavenger 1.4';
async function fixture() {
  const f = arScavengerOwnedFixture(), session = { _id: '1'.repeat(24), owner: '2'.repeat(24), courseId: '3'.repeat(24), currentVersionId: null, objectiveIds: [] },
    run = { _id: '4'.repeat(24) }, records = new Map(), contents = new Map(); let savedVersion, allocation = 0;
  const sourceId = 'owned-source', source = { library, params: { params: clone(f.source.parameters), metadata: clone(f.source.metadata) }, files: new Map(f.files) };
  contents.set(sourceId, source); records.set(sourceId, { lumiContentId: sourceId, owner: session.owner, authoringSessionId: session._id });
  const admitted = await admitArScavengerStoreInventory({ document: f.source, libraries: getStudioCatalog().libraries, readAsset: async name => f.files.get(name) });
  const reference = buildArScavengerReferenceDocument({ ...f.source, typedAssets: admitted.typedAssets });
  const document = await materializeArScavengerDocument(reference, { readAsset: async name => f.files.get(name) });
  editor = { generateContentMetadata: jest.fn(async metadata => clone(metadata)), findLibrariesInParameters: () => [],
    getContent: jest.fn(async id => { const value = contents.get(id); if (!value) throw new Error('Missing fixture content'); return clone({ library: value.library, params: value.params }); }),
    saveOrUpdateContentReturnMetaData: jest.fn(async (id, params, metadata, root) => {
      if (!id) id = 'new-ar-' + ++allocation;
      contents.set(id, { library: root, params: { params: clone(params), metadata: clone(metadata) }, files: contents.get(id)?.files || new Map() }); return { id, metadata };
    }), deleteContent: jest.fn(async id => contents.delete(id)), contentManager: {
      listContentFiles: jest.fn(async id => [...contents.get(id).files.keys()]),
      getContentFileStream: jest.fn(async (id, name) => { const bytes = contents.get(id)?.files.get(name); if (!bytes) throw new Error('Missing fixture file'); return Readable.from([bytes]); }),
      addContentFile: jest.fn(async (id, name, stream) => { const chunks = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk)); contents.get(id).files.set(name, Buffer.concat(chunks)); }),
      contentFileExists: jest.fn(async (id, name) => contents.get(id)?.files.has(name))
    } };
  jest.spyOn(H5PContent, 'init').mockResolvedValue(undefined);
  const findRecord = jest.spyOn(H5PContent, 'findOne').mockImplementation(query => {
    const row = query.lumiContentId ? records.get(query.lumiContentId) : [...records.values()].find(value => value.authoringOperation === query.authoringOperation);
    return Promise.resolve(row && clone(row));
  });
  jest.spyOn(H5PContent, 'create').mockImplementation(async row => { records.set(row.lumiContentId, row); return row; });
  jest.spyOn(AuthoringVersion, 'init').mockResolvedValue(undefined); jest.spyOn(AuthoringRun, 'init').mockResolvedValue(undefined);
  jest.spyOn(AuthoringVersion, 'findOne').mockImplementation(async query => query.runId === run._id ? savedVersion : null);
  const create = jest.spyOn(AuthoringVersion, 'create').mockImplementation(async values => { savedVersion = { _id: '5'.repeat(24), ...values }; return savedVersion; });
  const reserve = jest.spyOn(AuthoringSession, 'findOneAndUpdate').mockResolvedValue({ versionCounter: 1 });
  const updateVersion = jest.spyOn(AuthoringVersion, 'updateOne').mockResolvedValue({ matchedCount: 1 });
  jest.spyOn(AuthoringRun, 'findOne').mockReturnValue({ select: async () => ({ kind: 'manual' }) });
  const assertActive = jest.fn(async () => {});
  return { f, session, run, records, contents, sourceId, document, reference, create, reserve, findRecord, updateVersion, assertActive,
    args: { session, run, document, representation: 'native-fork', assertActive }, version: () => savedVersion,
    setVersion(value) { savedVersion = value; }, editor: () => editor };
}
afterEach(() => jest.restoreAllMocks());
describe('native AR full asset receipts, copies, recovery and Accept', () => {
  test('manual copy stores JSON-only asset evidence, no generation claim, exact files and a replay allocates nothing', async () => {
    const h = await fixture(), version = await createVersion(h.args);
    expect(version.nativeSourceContract).toBeUndefined(); expect(version.nativeAssetContract.version).toBe('native-ar-assets-v1');
    expect(JSON.stringify(version.nativeAssetContract)).not.toContain('"type":"Buffer"');
    const schemaRoundtrip = new AuthoringVersion({ nativeAssetContract: version.nativeAssetContract }).toObject(); expect(schemaRoundtrip.nativeAssetContract).toEqual(version.nativeAssetContract);
    expect(h.editor().saveOrUpdateContentReturnMetaData).toHaveBeenCalledTimes(2);
    for (const [name, bytes] of h.f.files) expect(h.contents.get(version.contentId).files.get(name)).toEqual(bytes);
    expect(await createVersion(h.args)).toEqual(version); expect(h.create).toHaveBeenCalledTimes(1); expect(h.editor().saveOrUpdateContentReturnMetaData).toHaveBeenCalledTimes(2);
  });
  test.each(['previous', 'content-only'])('%s replay refuses missing pattern, model/resource drift, root/params/metadata change, and foreign ownership', async mode => {
    for (const change of ['missing pattern', 'model bytes', 'root', 'params', 'metadata', 'foreign record']) {
      jest.restoreAllMocks(); const h = await fixture(), version = await createVersion(h.args), stored = h.contents.get(version.contentId);
      if (mode === 'content-only') h.setVersion(undefined);
      if (change === 'missing pattern') stored.files.delete('patterns/placeholder-0.txt');
      if (change === 'model bytes') stored.files.set('models/triangle.glb', Buffer.from('changed model'));
      if (change === 'root') stored.library = 'H5P.AdvancedText 1.1';
      if (change === 'params') stored.params.params.markers[1].interaction.interaction.params.choices[0].answers[0] = 'Changed key';
      if (change === 'metadata') stored.params.metadata.title = 'Changed teacher title';
      if (change === 'foreign record') h.records.get(version.contentId).owner = 'f'.repeat(24);
      const before = h.create.mock.calls.length;
      await expect(createVersion(h.args)).rejects.toBeDefined(); expect(h.create).toHaveBeenCalledTimes(before);
      expect(h.editor().saveOrUpdateContentReturnMetaData).toHaveBeenCalledTimes(2);
    }
  });
  test('failure after content Save and before version write preserves content; retry revalidates without reallocation', async () => {
    const h = await fixture(); h.create.mockRejectedValueOnce(new Error('Version write failed after saved content'));
    await expect(createVersion(h.args)).rejects.toThrow('Version write failed'); const id = [...h.records.keys()].find(value => value !== h.sourceId);
    expect(id).toBeDefined(); h.contents.get(id).files.delete('patterns/placeholder-0.txt');
    await expect(createVersion(h.args)).rejects.toBeDefined(); expect(h.editor().saveOrUpdateContentReturnMetaData).toHaveBeenCalledTimes(2);
    h.contents.get(id).files.set('patterns/placeholder-0.txt', h.f.files.get('patterns/placeholder-0.txt'));
    expect((await createVersion(h.args)).contentId).toBe(id); expect(h.editor().saveOrUpdateContentReturnMetaData).toHaveBeenCalledTimes(2);
  });
  test.each(['missing pattern', 'changed key', 'changed model', 'foreign session'])('Accept and already-current Accept reject %s before committing', async change => {
    const h = await fixture(), version = await createVersion(h.args), stored = h.contents.get(version.contentId);
    const beforeReserve = h.reserve.mock.calls.length, beforeUpdate = h.updateVersion.mock.calls.length;
    if (change === 'missing pattern') stored.files.delete('patterns/placeholder-0.txt');
    if (change === 'changed key') stored.params.params.markers[1].interaction.interaction.params.choices[0].answers[0] = 'Changed key';
    if (change === 'changed model') stored.files.set('models/triangle.glb', Buffer.from('changed model'));
    if (change === 'foreign session') h.records.get(version.contentId).authoringSessionId = 'f'.repeat(24);
    await expect(acceptVersion(h.session, version, h.run, h.assertActive)).rejects.toBeDefined();
    h.session.currentVersionId = version._id; await expect(acceptVersion(h.session, version, h.run, h.assertActive)).rejects.toBeDefined();
    expect(h.reserve).toHaveBeenCalledTimes(beforeReserve); expect(h.updateVersion).toHaveBeenCalledTimes(beforeUpdate);
  });
  test('intact manual Accept succeeds and root clone/Restore preserves the full original resource closure', async () => {
    const h = await fixture(), cloned = await cloneDocument(h.sourceId, h.session.owner);
    expect(cloned.parameters).toEqual(h.f.source.parameters); expect(cloned.metadata).toEqual(h.f.source.metadata);
    expect(cloned.packaging.arAssets).toHaveLength(9);
    const version = await createVersion({ ...h.args, document: cloned }); await acceptVersion(h.session, version, h.run, h.assertActive);
    expect(h.updateVersion).toHaveBeenCalledWith(expect.objectContaining({ _id: version._id }), { $set: { state: 'accepted' } });
  });
  test('existing adopted-template replay verifies actual files before changing accepted/current state', async () => {
    const h = await fixture(), version = await createVersion(h.args); version.state = 'accepted';
    const Run = { init: async () => {}, findOne: async () => h.run, updateOne: jest.fn(async () => {}) },
      Version = { init: async () => {}, findOne: async () => version, updateOne: jest.fn(async () => {}) },
      Session = { updateOne: jest.fn(async () => {}) };
    const adopt = createNativeTemplateAdopter({ Run, Version, Session });
    h.contents.get(version.contentId).files.delete('models/triangle.glb');
    await expect(adopt({ session: h.session, owner: h.session.owner, contentId: h.sourceId })).rejects.toBeDefined();
    expect(Session.updateOne).not.toHaveBeenCalled(); expect(Version.updateOne).not.toHaveBeenCalled();
  });
  test('typed file/manifest mismatch and cancellation roll back only the new owned content', async () => {
    const h = await fixture(), controller = new AbortController(), add = h.editor().contentManager.addContentFile.getMockImplementation();
    h.editor().contentManager.addContentFile.mockImplementation(async (...args) => { await add(...args); controller.abort(); });
    const { saveArScavengerNativeDocument } = await import('../../services/arScavengerDocumentService.js');
    await expect(saveArScavengerNativeDocument(h.editor(), h.document, { id: h.session.owner }, { signal: controller.signal })).rejects.toBeDefined();
    expect(h.editor().deleteContent).toHaveBeenCalledWith('new-ar-1', { id: h.session.owner }); expect(h.contents.has(h.sourceId)).toBe(true);
    const changed = { ...h.document, packaging: { ...h.document.packaging, arAssets: h.document.packaging.arAssets.slice(1) } };
    const count = h.editor().saveOrUpdateContentReturnMetaData.mock.calls.length;
    await expect(saveArScavengerNativeDocument(h.editor(), changed, { id: h.session.owner })).rejects.toBeDefined(); expect(h.editor().saveOrUpdateContentReturnMetaData).toHaveBeenCalledTimes(count);
  });
});
