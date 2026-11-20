import { describe, expect, test } from '@jest/globals';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
import { admitArScavengerStoreInventory } from '../../services/arScavengerStoreInventory.js';
import { buildArScavengerReferenceDocument, materializeArScavengerDocument,
  saveArScavengerNativeDocument, assertPersistedArScavengerDocument } from '../../services/arScavengerDocumentService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { H5P_CORE_API } from '../../config/h5pRuntime.js';

const require = createRequire(import.meta.url), H5P = require('@lumieducation/h5p-server'), AdmZip = require('adm-zip');
const libraries = getStudioCatalog().libraries, libraryPath = fileURLToPath(new URL('../../h5p-libs/', import.meta.url));
const user = { id: '1'.repeat(24), name: 'Offline synthetic AR teacher', type: 'local' };
async function exported(editor, id) {
  const chunks = [], stream = new Writable({ write(chunk, _enc, callback) { chunks.push(Buffer.from(chunk)); callback(); } });
  const done = finished(stream); await editor.exportContent(id, stream, user); await done; return new AdmZip(Buffer.concat(chunks));
}
function editorAt(directory) {
  const config = new H5P.H5PConfig(); config.sendUsageStatistics = false; config.coreApiVersion = { ...H5P_CORE_API };
  return new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config,
    new H5P.fsImplementations.FileLibraryStorage(libraryPath), new H5P.fsImplementations.FileContentStorage(path.join(directory, 'content')),
    new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(directory, 'temp')), undefined, undefined,
    { permissionSystem: { checkForContent: async () => true, checkForTemporaryFile: async () => true, checkForGeneralAction: async () => false } });
}
describe('real offline SDK AR full closure permanent original-path save', () => {
  test.each(['self-contained GLB', 'embedded glTF with relative PNG sidecar'])('%s survives undefined initial Save, ordinary Save, reopen, export/import with exact files/metadata', async mode => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ar-native-owned-sdk-'));
    try {
      const f = arScavengerOwnedFixture(), editor = editorAt(directory);
      if (mode.startsWith('embedded')) {
        f.source.parameters.markers[3].model.file = { path: 'models/a.gltf', mime: 'model/gltf+json' };
        f.files.set('models/a.gltf', Buffer.from(JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'data:application/octet-stream;base64,AQIDBA==', byteLength: 4 }], images: [{ uri: '../textures/original.png' }] })));
        f.files.set('textures/original.png', f.files.get('images/marker-0.png'));
      }
      f.source.metadata.extraTitle = f.source.metadata.title;
      f.source.metadata.path = 'images/marker-0.png';
      f.source.parameters.markers[0].interaction.interaction.metadata.path = 'images/marker-0.png';
      const admitted = await admitArScavengerStoreInventory({ document: f.source, libraries, readAsset: async name => f.files.get(name) });
      const checkpoint = buildArScavengerReferenceDocument({ ...f.source, typedAssets: admitted.typedAssets, libraries });
      const document = await materializeArScavengerDocument(checkpoint, { libraries, readAsset: async name => f.files.get(name) });
      const saved = await saveArScavengerNativeDocument(editor, document, user, { libraries });
      let actual = await editor.getContent(saved.id, user);
      expect(actual.params.params).toEqual(f.source.parameters);
      for (const [key, value] of Object.entries(f.source.metadata)) expect(actual.params.metadata[key]).toEqual(value);
      await editor.saveOrUpdateContentReturnMetaData(saved.id, actual.params.params, actual.params.metadata, actual.library, user);
      await assertPersistedArScavengerDocument(editor, saved.id, document, user, { libraries });
      actual = await editor.getContent(saved.id, user); const zip = await exported(editor, saved.id);
      expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(f.source.parameters);
      for (const asset of admitted.typedAssets) expect(zip.readFile('content/' + asset.path)).toEqual(f.files.get(asset.path));
      const filename = path.join(directory, 'roundtrip.h5p'); await fs.writeFile(filename, zip.toBuffer());
      const imported = await editor.packageImporter.addPackageLibrariesAndContent(filename, user);
      await assertPersistedArScavengerDocument(editor, imported.id, document, user, { libraries });
      const reexported = await exported(editor, imported.id);
      for (const asset of admitted.typedAssets) expect(reexported.readFile('content/' + asset.path)).toEqual(f.files.get(asset.path));
      if (mode.startsWith('embedded')) expect(JSON.parse(reexported.readAsText('content/models/a.gltf')).images[0].uri).toBe('../textures/original.png');
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  }, 30000);
});
