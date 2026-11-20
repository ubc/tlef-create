import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { describe, expect, test } from '@jest/globals';
import { buildIFrameTextDocument, materializeIFrameTextDocument, verifyTypedIFrameAssets } from '../../services/iframeTextDocumentService.js';
import { buildNativeH5PDocument } from '../../services/h5pExportService.js';
import { saveNativeH5PDocument } from '../../services/h5pEditorService.js';
import { H5P_CORE_API } from '../../config/h5pRuntime.js';

const require = createRequire(import.meta.url), H5P = require('@lumieducation/h5p-server'), AdmZip = require('adm-zip');
const libraries = fileURLToPath(new URL('../../h5p-libs/', import.meta.url));
const actor = { id: '1'.repeat(24), name: 'Owned offline TXT fixture', email: 'local.invalid', type: 'local' };
const readingText = 'Read the complete instructions here.\n中文 café 😀\n<code>text only</code> <script>never executed</script>\nhttps://literal.invalid';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function bytesOf(stream) { const chunks = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk)); return Buffer.concat(chunks); }
async function exportOf(editor, id) {
  const chunks = [], stream = new Writable({ write(chunk, _encoding, callback) { chunks.push(Buffer.from(chunk)); callback(); } });
  const done = finished(stream); await editor.exportContent(id, stream, actor); await done; return new AdmZip(Buffer.concat(chunks));
}
function editorAt(directory) {
  const config = new H5P.H5PConfig(); config.sendUsageStatistics = false; config.coreApiVersion = { ...H5P_CORE_API };
  return new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config,
    new H5P.fsImplementations.FileLibraryStorage(libraries),
    new H5P.fsImplementations.FileContentStorage(path.join(directory, 'content')),
    new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(directory, 'temporary')), undefined, undefined,
    { permissionSystem: { checkForContent: async () => true, checkForTemporaryFile: async () => true, checkForGeneralAction: async () => false } });
}
function pcm() {
  const bytes = Buffer.alloc(44 + 4800 * 2); bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(24000, 24);
  bytes.writeUInt32LE(48000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40); return bytes;
}
describe('offline real Lumi permanent TXT save/reopen/export', () => {
  test.each(['native-root', 'column', 'interactive-book', 'mixed-media-column'])('%s retains exact full UTF8+BOM text after ordinary Save and export', async mode => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'iframe-text-sdk-'));
    try {
      const editor = editorAt(directory);
      let document;
      if (mode === 'native-root') document = materializeIFrameTextDocument(buildIFrameTextDocument({ content: { readingText } }));
      else document = await buildNativeH5PDocument({ _id: '2'.repeat(24), name: 'Reading fixture', settings: {}, learningObjectives: [],
        questions: [{ _id: '3'.repeat(24), type: 'iframe-embed', questionText: 'Teacher-only task label', content: { readingText }, explanation: '' }] },
      { containerMode: mode === 'interactive-book' ? 'interactive-book' : 'column' });
      const text = verifyTypedIFrameAssets(document).assets[0], media = pcm();
      if (mode === 'mixed-media-column') {
        document.parameters.content.push({ content: { library: 'H5P.Audio 1.5', params: { files: [{ path: 'audio/local.wav', mime: 'audio/wav' }],
          playerMode: 'full', controls: true, autoplay: false, fitToWrapper: true }, subContentId: 'offline-media', metadata: { title: 'Offline synthetic PCM', license: 'U' } }, useSeparator: 'auto' });
        document.packaging.mediaAssets = [{ path: 'audio/local.wav', bytes: media, sha256: sha(media), mime: 'audio/wav' }];
      }
      const saved = await saveNativeH5PDocument(editor, document, actor);
      expect(document.library).toBe(mode === 'native-root' ? 'H5P.IFrameEmbed 1.0' : mode === 'interactive-book' ? 'H5P.InteractiveBook 1.11' : 'H5P.Column 1.18');
      let reopened = await editor.getContent(saved.id, actor);
      expect(reopened.library).toBe(document.library);
      expect(await bytesOf(await editor.contentManager.getContentFileStream(saved.id, text.path, actor))).toEqual(Buffer.from('\ufeff' + readingText));
      // An additional normal SDK Save is essential: scalar source is not an
      // H5P file widget and must survive without another manifest/factory call.
      await editor.saveOrUpdateContentReturnMetaData(saved.id, reopened.params.params, reopened.params.metadata, reopened.library, actor);
      reopened = await editor.getContent(saved.id, actor);
      const zip = await exportOf(editor, saved.id), parameters = JSON.parse(zip.readAsText('content/content.json'));
      expect(zip.readFile(`content/${text.path}`)).toEqual(text.bytes);
      expect(parameters).toEqual(reopened.params.params);
      expect(zip.readAsText('h5p.json')).toContain(document.library.split(' ')[0]);
      if (mode === 'native-root') { expect(parameters.source).toBe(text.path); expect(parameters.source).not.toContain('#tmp'); }
      if (mode === 'mixed-media-column') {
        const actualPath = parameters.content.find(node => node.content.library === 'H5P.Audio 1.5').content.params.files[0].path;
        expect(zip.readFile(`content/${actualPath}`)).toEqual(media);
        expect(await bytesOf(await editor.contentManager.getContentFileStream(saved.id, actualPath, actor))).toEqual(media);
      }
      const filename = path.join(directory, 'roundtrip.h5p'); await fs.writeFile(filename, zip.toBuffer());
      const imported = await editor.packageImporter.addPackageLibrariesAndContent(filename, actor);
      const importedParameters = await editor.getContent(imported.id, actor);
      expect(importedParameters.library).toBe(document.library); expect(importedParameters.params.params).toEqual(parameters);
      const reexported = await exportOf(editor, imported.id); expect(reexported.readFile(`content/${text.path}`)).toEqual(text.bytes);
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  }, 30000);
});
