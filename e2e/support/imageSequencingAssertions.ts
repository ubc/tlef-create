import { expect, test } from '@playwright/test';
import AdmZip from 'adm-zip';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { imageSequencingSha } from './imageSequencingFixtures.mjs';

// Preserve teacher parameters and metadata bidirectionally. Path rewriting is
// accepted only when the actual referenced archive file has identical bytes.
export async function verifyImageSequencingArchive(input: Buffer | string, fixtures: any[], mainLibrary = 'H5P.ImageSequencing') {
  const bytes = typeof input === 'string' ? await readFile(input) : input;
  await test.info().attach('image-sequencing-actual-returned.h5p', { body: bytes, contentType: 'application/zip' });
  const zip = new AdmZip(bytes), h5p = JSON.parse(zip.readAsText('h5p.json'));
  expect(mainLibrary).toBe('H5P.ImageSequencing'); expect(fixtures).toHaveLength(1); expect(h5p.mainLibrary).toBe(mainLibrary);
  const fixture = fixtures[0], projection = { ...h5p };
  for (const key of ['mainLibrary', 'language', 'embedTypes', 'preloadedDependencies', 'editorDependencies', 'dynamicDependencies'])
    if (!Object.hasOwn(fixture.metadata, key)) delete projection[key];
  expect(projection).toEqual(fixture.metadata);
  expect(h5p.preloadedDependencies.filter((dependency: any) => dependency.machineName === mainLibrary))
    .toEqual([{ machineName: mainLibrary, majorVersion: 1, minorVersion: 1 }]);
  expect(JSON.parse(zip.readAsText('H5P.ImageSequencing-1.1/library.json'))).toMatchObject({ machineName: mainLibrary, majorVersion: 1, minorVersion: 1, patchVersion: 0 });
  for (const file of ['scripts/h5p-image-sequencing.js', 'scripts/h5p-image-sequencing-card.js'])
    expect(zip.readFile(`H5P.ImageSequencing-1.1/${file}`)).toEqual(readFileSync(`routes/create/h5p-libs/H5P.ImageSequencing-1.1/${file}`));
  expect(zip.getEntry('H5P.Audio-1.2/library.json')).toBeTruthy(); expect(zip.getEntry('H5P.Audio-1.5/library.json')).toBeNull();
  const references: any[] = [];
  const normalize = (actual: any, expected: any): any => {
    if (Array.isArray(actual)) return actual.map((item, index) => normalize(item, expected?.[index]));
    if (actual && typeof actual === 'object') return Object.fromEntries(Object.entries(actual).map(([key, value]) => {
      if (key === 'path' && typeof expected?.path === 'string' && fixture.files.has(expected.path)) {
        expect(typeof value).toBe('string'); expect(value).not.toMatch(/^(?:https?:|data:|blob:)|\.\./i);
        const file = zip.readFile(`content/${value}`); expect(file).toBeTruthy(); expect(file).toEqual(fixture.files.get(expected.path));
        references.push({ path: value, sourcePath: expected.path, sha256: imageSequencingSha(file) });
        return [key, expected.path];
      }
      return [key, normalize(value, expected?.[key])];
    }));
    return actual;
  };
  const params = JSON.parse(zip.readAsText('content/content.json'));
  expect(normalize(params, fixture.params)).toEqual(fixture.params);
  expect(params.sequenceImages.map((item: any) => item.imageDescription)).toEqual(fixture.params.sequenceImages.map((item: any) => item.imageDescription));
  const paths = [...new Set(references.map(reference => `content/${reference.path}`))];
  expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort())
    .toEqual(['content/content.json', ...paths].sort());
  expect([...new Set(references.map(reference => reference.sha256))].sort()).toEqual([...new Set(fixture.media.map((file: any) => file.sha256))].sort());
  for (const entry of zip.getEntries().filter(entry => /^[^/]+\/library\.json$/.test(entry.entryName))) {
    const descriptor = JSON.parse(entry.getData().toString()), prefix = path.posix.dirname(entry.entryName);
    for (const asset of [...descriptor.preloadedJs || [], ...descriptor.preloadedCss || []])
      expect(zip.getEntry(`${prefix}/${asset.path}`), `${prefix}/${asset.path}`).toBeTruthy();
    for (const dependency of descriptor.preloadedDependencies || [])
      expect(zip.getEntry(`${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}/library.json`)).toBeTruthy();
  }
  await test.info().attach('image-sequencing-exact-archive-proof', { body: Buffer.from(JSON.stringify({ h5p, params, references,
    nativeOrderingKeyIsTeacherArray: true, runtimeLibraryMatchesInstalled: true, audioMinor: '1.2', fullTeacherMetadataPreserved: true }, null, 2)), contentType: 'application/json' });
  return zip;
}
