import assert from 'node:assert/strict';
import AdmZip from 'adm-zip';
import { readFile, readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import path from 'node:path';
import { interactiveVideoSha, interactiveVideoSelectedLibraries, interactiveVideoSlotRecords } from './interactiveVideoFixtures.mjs';
import { interactiveVideoReadingTextFixture } from '../../scripts/e2e-interactive-video-model.mjs';
import { assertVirtualTourCSSAssetClosure } from '../../scripts/h5p-virtual-tour-css-assets.mjs';

const libraryRoot = new URL('../../routes/create/h5p-libs/', import.meta.url);
const safePath = value => typeof value === 'string' && value.length > 0 && !value.startsWith('/')
  && !/[\\\u0000-\u001f\u007f]/u.test(value) && !/^[a-z][a-z0-9+.-]*:/iu.test(value)
  && !value.split('/').some(part => part === '..' || part === '.' || part === '');
const folderFor = library => {
  const match = /^(\S+) (\d+)\.(\d+)$/u.exec(library); assert.ok(match, 'Use exact selected library major/minor versions.');
  return `${match[1]}-${match[2]}.${match[3]}`;
};
const current = filename => readFileSync(new URL(filename, libraryRoot));

// Independent byte/shape checks only. No API, SDK save, provider or grading call.
export function assertInteractiveVideoArchive(bytes, fixture, { requireGrounded = false } = {}) {
  assert.ok(Buffer.isBuffer(bytes) && bytes.length > 0);
  const zip = new AdmZip(bytes), entries = zip.getEntries(), names = entries.map(entry => entry.entryName);
  assert.equal(new Set(names).size, names.length, 'ARCHIVE_DUPLICATE_ENTRY');
  for (const entry of entries) {
    assert.ok(safePath(entry.isDirectory ? entry.entryName.slice(0, -1) : entry.entryName), 'ARCHIVE_UNSAFE_ENTRY');
    assert.notEqual((entry.header.attr >>> 16) & 0xf000, 0xa000, 'ARCHIVE_SYMLINK_ENTRY');
  }
  const h5p = JSON.parse(zip.readAsText('h5p.json')), params = JSON.parse(zip.readAsText('content/content.json'));
  assert.equal(h5p.mainLibrary, 'H5P.InteractiveVideo');
  const teacherMetadata = { ...h5p };
  // These are derived package structure only. Optional teacher defaults are not
  // structural: defaultLanguage/license/contentType/title/extraTitle stay exact.
  for (const key of ['mainLibrary','language','embedTypes','preloadedDependencies','editorDependencies','dynamicDependencies'])
    if (!Object.hasOwn(fixture.metadata, key)) delete teacherMetadata[key];
  assert.deepEqual(teacherMetadata, fixture.metadata, 'ARCHIVE_TEACHER_METADATA_CHANGED');
  assert.deepEqual(h5p.preloadedDependencies.filter(item => item.machineName === 'H5P.InteractiveVideo'),
    [{ machineName: 'H5P.InteractiveVideo', majorVersion: 1, minorVersion: 28 }]);
  const references = [];
  const normalize = (actual, expected, keys = []) => {
    if (Array.isArray(actual)) return actual.map((value, index) => normalize(value, expected?.[index], [...keys, index]));
    if (actual && typeof actual === 'object') return Object.fromEntries(Object.entries(actual).map(([key, value]) => {
      if (key === 'metadata' || key === 'copyright') return [key, value];
      if (key === 'path' && typeof expected?.path === 'string' && fixture.files.has(expected.path)) {
        assert.ok(safePath(value), 'ARCHIVE_MEDIA_PATH_INVALID');
        const media = zip.readFile(`content/${value}`); assert.ok(Buffer.isBuffer(media), 'ARCHIVE_MEDIA_MISSING');
        // Exact binary equality without Node's quadratic human-readable diff
        // allocation when a deliberate negative substitutes a large asset.
        assert.ok(media.equals(fixture.files.get(expected.path)), 'ARCHIVE_MEDIA_BYTES_CHANGED');
        references.push({ path: value, sourcePath: expected.path, keyPath: [...keys, key], sha256: interactiveVideoSha(media), bytes: media.length });
        return [key, expected.path];
      }
      return [key, normalize(value, expected?.[key], [...keys, key])];
    }));
    return actual;
  };
  assert.deepEqual(normalize(params, fixture.params), fixture.params, 'ARCHIVE_PROTECTED_PARAMETERS_CHANGED');
  const physicalPaths = [...new Set(references.map(ref => `content/${ref.path}`))];
  assert.deepEqual(entries.filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort(),
    ['content/content.json', ...physicalPaths].sort(), 'ARCHIVE_CONTENT_CLOSURE_CHANGED');
  assert.deepEqual([...new Set(references.map(ref => ref.sourcePath))].sort(), [...fixture.files.keys()].sort(), 'ARCHIVE_SOURCE_FILE_UNUSED');
  assert.deepEqual([...new Set(references.map(ref => ref.sha256))].sort(), [...new Set([...fixture.files.values()].map(interactiveVideoSha))].sort());
  const selected = interactiveVideoSelectedLibraries(fixture.params);
  assert.deepEqual([...fixture.childLibraries].sort(), [...selected].sort());
  const expectedLibraries = new Map(), queue = [fixture.library, ...selected].map(folderFor);
  while (queue.length) {
    const folder = queue.shift(); if (expectedLibraries.has(folder)) continue;
    const descriptor = JSON.parse(current(`${folder}/library.json`)); expectedLibraries.set(folder, descriptor);
    queue.push(...[...(descriptor.preloadedDependencies || []), ...(descriptor.editorDependencies || [])].map(child => `${child.machineName}-${child.majorVersion}.${child.minorVersion}`));
  }
  const descriptors = entries.filter(entry => /^[^/]+\/library\.json$/u.test(entry.entryName));
  assert.deepEqual(descriptors.map(entry => path.posix.dirname(entry.entryName)).sort(), [...expectedLibraries.keys()].sort(), 'ARCHIVE_LIBRARY_CLOSURE_CHANGED');
  const cssAssetSHA256 = {}, runtimeAssetSHA256 = {};
  for (const [folder, expected] of expectedLibraries) {
    const descriptor = JSON.parse(zip.readAsText(`${folder}/library.json`)); assert.deepEqual(descriptor, expected, 'ARCHIVE_LIBRARY_DESCRIPTOR_CHANGED');
    for (const file of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])]) {
      assert.ok(safePath(file.path), 'ARCHIVE_RUNTIME_PATH_INVALID'); const name = `${folder}/${file.path}`;
      const archived = zip.readFile(name), installed = current(name);
      assert.ok(Buffer.isBuffer(archived) && archived.equals(installed), 'ARCHIVE_RUNTIME_BYTES_CHANGED'); runtimeAssetSHA256[name] = interactiveVideoSha(archived);
    }
    for (const css of descriptor.preloadedCss || []) {
      Object.assign(cssAssetSHA256, assertVirtualTourCSSAssetClosure({ folder, cssPath: css.path, cssBuffer: zip.readFile(`${folder}/${css.path}`),
        readArchiveFile: name => zip.readFile(name), readCurrentFile: current }).cssAssetSHA256);
    }
  }
  assert.equal(expectedLibraries.get('H5P.InteractiveVideo-1.28').patchVersion, 37);
  assert.equal(expectedLibraries.get('H5P.Text-1.1').patchVersion, 17);
  if (requireGrounded) {
    assert.ok(fixture.grounded, 'GROUNDING_EXPECTATION_REQUIRED');
    const original = fixture.originalReadingSlots; assert.equal(original?.length, 2);
    interactiveVideoSlotRecords(fixture).forEach((slot, index) => assert.equal(slot.text,
      interactiveVideoReadingTextFixture(fixture.grounded, original[index].text, index)));
  }
  return { zip, proof: { h5p, params, references, actualMediaFiles: physicalPaths.length,
    distinctSourceFiles: fixture.files.size, distinctSourceByteIdentities: new Set([...fixture.files.values()].map(interactiveVideoSha)).size,
    selectedLibraries: selected, libraryCount: expectedLibraries.size, runtimeAssetSHA256, cssAssetSHA256,
    cssLocalAssetChecks: Object.keys(cssAssetSHA256).length, fullTeacherMetadataPreserved: true,
    protectedParametersAndKeysPreserved: true, scoringMode: 'source-native', runtimeScoringClaimed: false } };
}
export async function verifyInteractiveVideoArchive(input, fixture, options = {}) {
  const bytes = typeof input === 'string' ? await promisify(readFile)(input) : input;
  const { test } = await import('@playwright/test');
  await test.info().attach('interactive-video-actual-returned.h5p', { body: bytes, contentType: 'application/zip' });
  const { zip, proof } = assertInteractiveVideoArchive(bytes, fixture, options);
  await test.info().attach('interactive-video-exact-archive-proof', { body: Buffer.from(JSON.stringify(proof, null, 2)), contentType: 'application/json' });
  return zip;
}
