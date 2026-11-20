// Offline packaging only. Recorder is a real selected native child here;
// no browser, microphone, model transport or database connection is used.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import AdmZip from 'adm-zip';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
import { admitArScavengerStoreInventory } from '../../services/arScavengerStoreInventory.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';

const actualStore = await import('../../services/h5pMediaVersionService.js');
let current;
const resolve = jest.fn(async () => current);
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore,
  resolveMediaActivityVersion: resolve, resolveMediaTemplate: resolve }));
const { buildNativeH5PDocument, createH5PPackage } = await import('../../services/h5pExportService.js');
const libraries = fileURLToPath(new URL('../../h5p-libs/', import.meta.url));
const owner = '1'.repeat(24), quizId = '2'.repeat(24), versionId = '3'.repeat(24), questionId = '4'.repeat(24), directories = [];
afterEach(async () => { current = undefined; resolve.mockClear(); for (const directory of directories.splice(0)) await fs.rm(directory, { recursive: true, force: true }); });

async function source(withRecorder) {
  const f = arScavengerOwnedFixture();
  for (const [screen, field, name, index] of [
    ['titleScreen', 'titleScreenImage', 'title-screen', 1],
    ['endScreen', 'endScreenImage', 'end-screen', 2]
  ]) {
    const assetPath = `images/${name}.png`;
    f.files.set(assetPath, Buffer.from(f.files.get('images/marker-0.png')));
    f.source.parameters[screen][field] = {
      library: 'H5P.Image 1.1',
      params: { file: { path: assetPath, mime: 'image/png', width: 1, height: 1 }, decorative: false, alt: `Teacher ${name} alternative text` },
      subContentId: `31000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      metadata: { ...f.source.metadata, title: `Teacher ${name} image` }
    };
  }
  if (withRecorder) {
    const child = f.source.parameters.markers[2].interaction.interaction;
    child.library = 'H5P.AudioRecorder 1.0'; child.params = { title: 'Teacher recording instructions remain unchanged.' };
  }
  const admitted = await admitArScavengerStoreInventory({ document: f.source, libraries: getStudioCatalog().libraries, readAsset: name => f.files.get(name) });
  return { id: versionId, digest: 'a'.repeat(64), ...f.source, files: f.files,
    assets: admitted.typedAssets, typedAssets: admitted.typedAssets, scoringPolicy: admitted.scoringPolicy };
}
function quiz() {
  return { _id: quizId, createdBy: owner, name: 'Owned AR dependency package', settings: { targetFormat: 'standalone' }, questions: [{
    _id: questionId, quiz: quizId, createdBy: owner, type: 'ar-scavenger', questionText: 'Review the existing AR readings.',
    correctAnswer: null, explanation: 'The teacher native tasks remain unchanged.', content: { nativeActivityVersionId: versionId }
  }] };
}
describe('AR exact selected native child export dependencies', () => {
  test.each([false, true])('marker children and title/end Image 1.1 closures are preloaded and packaged (Recorder=%s)', async withRecorder => {
    current = await source(withRecorder);
    const before = JSON.stringify(current.parameters), teacherMetadata = JSON.stringify(current.metadata), document = await buildNativeH5PDocument(quiz());
    const selected = ['H5P.AdvancedText 1.1', 'H5P.SingleChoiceSet 1.11', 'H5P.Image 1.1', 'H5P.Components 1.0', ...(withRecorder ? ['H5P.AudioRecorder 1.0'] : [])];
    for (const library of selected) {
      const [machineName, version] = library.split(' '), [majorVersion, minorVersion] = version.split('.').map(Number);
      expect(document.packaging.allLibs.has(`${machineName}-${version}`)).toBe(true);
      expect(document.metadata.preloadedDependencies).toContainEqual({ machineName, majorVersion, minorVersion });
    }
    expect(document.packaging.allLibs.has('H5P.SingleChoiceSet-1.12')).toBe(false);
    expect(document.packaging.allLibs.has('H5P.AudioRecorder-1.0')).toBe(withRecorder);
    expect(document.parameters).toEqual(current.parameters); expect(JSON.stringify(current.parameters)).toBe(before); expect(JSON.stringify(current.metadata)).toBe(teacherMetadata);
    expect(resolve).toHaveBeenCalledWith(versionId, { owner, quizId });
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ar-selected-dependencies-')); directories.push(directory);
    const filename = path.join(directory, 'selected-ar.h5p'); await createH5PPackage(quiz(), filename, { document });
    const zip = new AdmZip(filename), packaged = JSON.parse(zip.readAsText('h5p.json'));
    expect(packaged.preloadedDependencies).toEqual(document.metadata.preloadedDependencies);
    expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(current.parameters);
    for (const [assetPath, bytes] of current.files) expect(zip.readFile(`content/${assetPath}`)).toEqual(bytes);
    // Inspect every recursively resolved runtime/editor descriptor. Child JS
    // and CSS must be the exact installed bytes, including Recorder's bundle
    // and font CSS, rather than just a metadata name without its runnable code.
    for (const lib of document.packaging.allLibs.values()) {
      const descriptorBytes = await fs.readFile(path.join(libraries, lib.dirName, 'library.json'));
      expect(zip.readFile(`${lib.dirName}/library.json`)).toEqual(descriptorBytes);
      const descriptor = JSON.parse(descriptorBytes);
      for (const asset of [...descriptor.preloadedJs || [], ...descriptor.preloadedCss || []]) {
        expect(zip.readFile(`${lib.dirName}/${asset.path}`)).toEqual(await fs.readFile(path.join(libraries, lib.dirName, asset.path)));
      }
    }
    expect(zip.getEntry('H5P.SingleChoiceSet-1.11/scripts/single-choice-set.js')).not.toBeNull();
    expect(zip.getEntry('H5P.SingleChoiceSet-1.11/styles/single-choice-set.css')).not.toBeNull();
    expect(zip.getEntry('H5P.Image-1.1/image.js')).not.toBeNull();
    expect(zip.getEntry('H5P.Image-1.1/image.css')).not.toBeNull();
    if (withRecorder) {
      expect(zip.getEntry('H5P.AudioRecorder-1.0/dist/h5p-audio-recorder.js')).not.toBeNull();
      expect(zip.getEntry('H5P.AudioRecorder-1.0/fonts/h5p-audio-recorder-font-open-sans.css')).not.toBeNull();
      expect(packaged.preloadedDependencies).toContainEqual({ machineName: 'H5P.FontIcons', majorVersion: 1, minorVersion: 0 });
    }
  }, 30000);
});
