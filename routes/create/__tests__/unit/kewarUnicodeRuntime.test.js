import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import { describe, expect, test } from '@jest/globals';
import { buildNativeH5PDocument, createH5PPackage } from '../../services/h5pExportService.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const libraryRoot = path.join(root, 'routes/create/h5p-libs/H5P.KewArCode-1.2');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function actualCompiledFactory(source) {
  // Expose the private QR factory at the pinned webpack loader boundary for QA.
  // Its real compiled initialization still chooses the encoder and defaults.
  expect(source.split('n.n=function(t)')).toHaveLength(2);
  const context = { H5P: { EventDispatcher: function() {} } };
  vm.runInNewContext(source.replace('n.n=function(t)', 'globalThis.qrFactory=n(773);n.n=function(t)'), context);
  expect(context.H5P.KewArCode.errorCorrection).toBe('L');
  expect(context.H5P.KewArCode.typeNumber).toBe(0);
  return context.qrFactory;
}

describe('KewAr multilingual runtime and standalone packaging', () => {
  test.each(['课程复习：能量与物质。', 'Café 🧠 学习', '学'.repeat(400), '🧠'.repeat(300)])('compiled factory preserves actual UTF-8 bytes for %s', async text => {
    const factory = actualCompiledFactory(await fs.readFile(path.join(libraryRoot, 'dist/h5p-kewar-code.js'), 'utf8'));
    expect([...factory.stringToBytes(text)]).toEqual([...Buffer.from(text, 'utf8')]);
    const code = factory(0, 'L'); code.addData(text);
    expect(() => code.make()).not.toThrow();
    expect(code.getModuleCount()).toBeGreaterThan(0);
  });

  test('actual byte capacity and local-patch provenance remain explicit', async () => {
    const source = await fs.readFile(path.join(libraryRoot, 'dist/h5p-kewar-code.js'));
    const factory = actualCompiledFactory(source.toString('utf8'));
    const maximum = factory(0, 'L'); maximum.addData('a'.repeat(2953)); maximum.make();
    expect(maximum.getModuleCount()).toBe(177);
    const overflow = factory(0, 'L'); overflow.addData('a'.repeat(2954));
    expect(() => overflow.make()).toThrow('code length overflow');
    const descriptor = JSON.parse(await fs.readFile(path.join(libraryRoot, 'library.json'), 'utf8'));
    expect(descriptor).toMatchObject({ majorVersion: 1, minorVersion: 2, patchVersion: 2 });
    const manifest = JSON.parse(await fs.readFile(path.join(root, 'routes/create/config/h5p-runtime-manifest.json'), 'utf8'));
    const entry = manifest.libraries.find(value => value.directory === 'H5P.KewArCode-1.2');
    const patch = entry.createPatches.find(value => value.id === 'create-kewar-utf8');
    expect(patch.releaseStatus).toContain('CREATE local patch');
    expect(hash(source)).toBe(entry.installedAssetSha256['dist/h5p-kewar-code.js']);
    expect(hash(source)).toBe(patch.installedPatchedBundleSha256);
    expect(hash(await fs.readFile(path.join(root, patch.sourcePatchPath)))).toBe(patch.sourcePatchSha256);
  });

  test('exported package carries the same UTF-8 runtime and unchanged Chinese payload', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-kewar-unicode-'));
    try {
      const text = '课程复习：能量与物质。 🧠';
      const quiz = { name: 'Unicode QR QA', settings: { targetFormat: 'standalone' }, questions: [{
        type: 'kewar-code', questionText: 'Scan the course recap.', content: { encodedText: text }
      }] };
      const document = await buildNativeH5PDocument(quiz);
      const packagePath = path.join(directory, 'unicode.h5p');
      await createH5PPackage(quiz, packagePath, { document });
      const archive = new AdmZip(packagePath);
      expect(JSON.parse(archive.readAsText('content/content.json')).text).toBe(text);
      const installed = await fs.readFile(path.join(libraryRoot, 'dist/h5p-kewar-code.js'));
      const packaged = archive.readFile('H5P.KewArCode-1.2/dist/h5p-kewar-code.js');
      expect(packaged).toEqual(installed);
      expect([...actualCompiledFactory(packaged.toString('utf8')).stringToBytes(text)]).toEqual([...Buffer.from(text, 'utf8')]);
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });
});
