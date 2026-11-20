import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { expect, jest, test } from '@jest/globals';
import H5P from '@lumieducation/h5p-server';
import { audioDictationEditorFixture } from '../fixtures/audioDictationEditorFixture.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { audioDictationServerSemantics, installAudioDictationEditorSemantics as install }
  from '../../services/audioDictationEditorSemantics.js';

const descriptor = getStudioCatalog().libraries.get('H5P.Dictation 1.3').descriptor;
const user = { id: 'isolated-editor-import-owner', name: 'Synthetic teacher', type: 'local' };
const libraries = fileURLToPath(new URL('../../h5p-libs/', import.meta.url));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const metadataFor = (fixture, machineName = 'H5P.Dictation', majorVersion = 1, minorVersion = 3) => ({
  ...fixture.metadata, language: 'en', mainLibrary: machineName, embedTypes: ['iframe'],
  preloadedDependencies: [{ machineName, majorVersion, minorVersion }]
});

async function withEditor(run) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'create-dictation-import-'));
  try {
    const storage = new H5P.fsImplementations.FileContentStorage(path.join(root, 'content'));
    const config = new H5P.H5PConfig(); config.sendUsageStatistics = false;
    const editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config,
      new H5P.fsImplementations.FileLibraryStorage(libraries), storage,
      new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(root, 'temporary')), undefined, undefined,
      { permissionSystem: { checkForContent: async () => true, checkForTemporaryFile: async () => true,
        // Content-only ZIPs must never install or update vendored libraries.
        checkForGeneralAction: async () => false },
        customization: { alterLibrarySemantics: (library, semantics) => audioDictationServerSemantics(library, semantics, descriptor) } });
    install(editor, descriptor);
    await run({ editor, storage, root });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
    await expect(fs.access(root)).rejects.toThrow();
  }
}
async function packageAt(root, name, metadata, parameters, files = new Map()) {
  const zip = new AdmZip();
  zip.addFile('h5p.json', Buffer.from(JSON.stringify(metadata)));
  zip.addFile('content/content.json', Buffer.from(JSON.stringify(parameters)));
  for (const [filename, bytes] of files) zip.addFile(`content/${filename}`, bytes);
  const filename = path.join(root, `${name}.h5p`);
  await fs.writeFile(filename, zip.toBuffer());
  return filename;
}

test('actual PackageImporter -> ContentStorer -> guarded ContentManager stores 1000 visible ampersands and all original WAV bytes without clipping', async () => {
  await withEditor(async ({ editor, storage, root }) => {
    const fixture = audioDictationEditorFixture();
    fixture.parameters.sentences[0].text = '&amp;'.repeat(1000);
    const metadata = metadataFor(fixture), before = structuredClone(fixture.parameters);
    const archive = await packageAt(root, 'legal', metadata, fixture.parameters, fixture.files);
    const originalSave = jest.spyOn(editor, 'saveOrUpdateContentReturnMetaData');
    const enforcer = jest.spyOn(editor.contentStorer.semanticsEnforcer, 'enforceSemanticStructure');
    const writes = jest.spyOn(storage, 'addContent');
    const imported = await editor.packageImporter.addPackageLibrariesAndContent(archive, user);
    expect(originalSave).not.toHaveBeenCalled(); expect(enforcer).not.toHaveBeenCalled();
    expect(writes).toHaveBeenCalledTimes(1);
    expect(await storage.getParameters(imported.id, user)).toEqual(before);
    expect(await storage.getMetadata(imported.id, user)).toEqual(metadata);
    expect(imported.parameters.sentences[0].text).toHaveLength(5000);
    expect(fixture.parameters).toEqual(before);
    for (const [filename, bytes] of fixture.files) {
      expect(hash(await fs.readFile(path.join(root, 'content', String(imported.id), filename)))).toBe(hash(bytes));
    }
    // An ordinary editor save traverses the real enforcer, then the same
    // guarded manager, retaining all 1000 visible characters on reopen.
    const resaved = await editor.saveOrUpdateContentReturnMetaData(imported.id, structuredClone(before), metadata,
      fixture.library, user);
    expect(String(resaved.id)).toBe(String(imported.id));
    expect((await storage.getParameters(imported.id, user)).sentences[0].text).toBe('&amp;'.repeat(1000));
    expect(enforcer).toHaveBeenCalled();
  });
}, 20000);

test.each(['visible1001', 'NFC-expansion', 'ill-formed-Unicode'])('actual package import rejects %s before content or asset writes', async kind => {
  await withEditor(async ({ editor, storage, root }) => {
    const fixture = audioDictationEditorFixture();
    fixture.parameters.sentences[0].text = kind === 'visible1001' ? '&amp;'.repeat(1001)
      : kind === 'NFC-expansion' ? '\u0344'.repeat(501) : '\ud800';
    const before = structuredClone(fixture.parameters), metadata = metadataFor(fixture);
    const archive = await packageAt(root, kind, metadata, fixture.parameters, fixture.files);
    const addContent = jest.spyOn(storage, 'addContent'), addFile = jest.spyOn(storage, 'addFile');
    await expect(editor.packageImporter.addPackageLibrariesAndContent(archive, user)).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    expect(addContent).not.toHaveBeenCalled(); expect(addFile).not.toHaveBeenCalled();
    expect(await fs.readdir(path.join(root, 'content'))).toEqual([]);
    expect(fixture.parameters).toEqual(before);
  });
}, 20000);

test('actual ContentManager rejects invalid native children under another root but keeps metadata opaque', async () => {
  await withEditor(async ({ editor, storage }) => {
    const fixture = audioDictationEditorFixture(), metadata = metadataFor(fixture, 'H5P.BranchingScenario', 1, 10);
    fixture.parameters.sentences[0].text = 'x'.repeat(1001);
    const child = { library: fixture.library, params: fixture.parameters, subContentId: 'synthetic-child' };
    const addContent = jest.spyOn(storage, 'addContent');
    await expect(editor.contentManager.createOrUpdateContent(metadata, { children: [child] }, user)).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT' });
    expect(addContent).not.toHaveBeenCalled();
    const opaque = { metadata: child, copyright: child, legacy: { library: 'H5P.Dictation 1.4', params: fixture.parameters } };
    const id = await editor.contentManager.createOrUpdateContent(metadata, opaque, user);
    expect(await storage.getParameters(id, user)).toEqual(opaque);
  });
});

test.each(['missing', 'duplicate', 'malformed'])('root Dictation %s main dependency cannot evade the actual storage boundary', async kind => {
  await withEditor(async ({ editor, storage }) => {
    const fixture = audioDictationEditorFixture(), metadata = metadataFor(fixture);
    if (kind === 'missing') metadata.preloadedDependencies = [];
    if (kind === 'duplicate') metadata.preloadedDependencies.push({ ...metadata.preloadedDependencies[0], minorVersion: 4 });
    if (kind === 'malformed') metadata.preloadedDependencies[0].minorVersion = '3';
    const write = jest.spyOn(storage, 'addContent');
    await expect(editor.contentManager.createOrUpdateContent(metadata, fixture.parameters, user)).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT', status: 400 });
    expect(write).not.toHaveBeenCalled();
  });
});

test('actual legacy 1.4 PackageImporter remains outside the new 1.3 guard', async () => {
  await withEditor(async ({ editor, storage, root }) => {
    const fixture = audioDictationEditorFixture(); fixture.parameters.sentences[0].text = '&amp;'.repeat(1001);
    const metadata = metadataFor(fixture, 'H5P.Dictation', 1, 4);
    const archive = await packageAt(root, 'legacy', metadata, fixture.parameters, fixture.files);
    const result = await editor.packageImporter.addPackageLibrariesAndContent(archive, user);
    expect(await storage.getParameters(result.id, user)).toEqual(fixture.parameters);
  });
}, 20000);

test('shared manager installation is idempotent and preserves receiver, argument identities, result and native errors', async () => {
  const fixture = audioDictationEditorFixture(), metadata = metadataFor(fixture), nativeFailure = new Error('synthetic storage failure');
  const result = { id: 'synthetic-return' };
  const manager = { createOrUpdateContent: jest.fn(async function (...args) {
    expect(this).toBe(manager); if (args[3] === 'fail') throw nativeFailure; return result;
  }) };
  const create = manager.createOrUpdateContent;
  const editor = { getLibraryData: async () => ({}), saveOrUpdateContentReturnMetaData: async () => ({}), contentManager: manager };
  install(editor, () => descriptor); const wrapped = manager.createOrUpdateContent;
  install(editor, descriptor);
  install({ ...editor }, descriptor);
  expect(manager.createOrUpdateContent).toBe(wrapped);
  const args = [metadata, fixture.parameters, user, 'fixed-id'];
  expect(await manager.createOrUpdateContent(...args)).toBe(result);
  expect(create).toHaveBeenCalledTimes(1);
  create.mock.calls[0].forEach((value, index) => expect(value).toBe(args[index]));
  await expect(manager.createOrUpdateContent(...args.slice(0, 3), 'fail')).rejects.toBe(nativeFailure);
  fixture.parameters.sentences[0].text = 'x'.repeat(1001);
  await expect(manager.createOrUpdateContent(...args)).rejects.toMatchObject({ code: 'H5P_MEDIA_CONTENT' });
  expect(create).toHaveBeenCalledTimes(2);
});
