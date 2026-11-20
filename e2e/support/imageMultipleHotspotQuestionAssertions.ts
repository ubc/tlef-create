import { expect, test } from '@playwright/test';
import AdmZip from 'adm-zip';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { imageMultipleHotspotQuestionSha } from './imageMultipleHotspotQuestionFixtures.mjs';

// Preserve teacher parameters and metadata bidirectionally. Path rewriting is
// accepted only when the actual referenced archive file has identical bytes.
export async function verifyImageMultipleHotspotQuestionArchive(input: Buffer | string, fixtures: any[], mainLibrary = 'H5P.ImageMultipleHotspotQuestion') {
  const bytes = typeof input === 'string' ? await readFile(input) : input;
  await test.info().attach('image-multiple-hotspots-actual-returned.h5p', { body: bytes, contentType: 'application/zip' });
  const zip = new AdmZip(bytes), h5p = JSON.parse(zip.readAsText('h5p.json'));
  expect(mainLibrary).toBe('H5P.ImageMultipleHotspotQuestion'); expect(fixtures).toHaveLength(1); expect(h5p.mainLibrary).toBe(mainLibrary);
  const fixture = fixtures[0], projection = { ...h5p };
  for (const key of ['mainLibrary', 'language', 'embedTypes', 'preloadedDependencies', 'editorDependencies', 'dynamicDependencies'])
    if (!Object.hasOwn(fixture.metadata, key)) delete projection[key];
  expect(projection).toEqual(fixture.metadata);
  expect(h5p.preloadedDependencies.filter((dependency: any) => dependency.machineName === mainLibrary))
    .toEqual([{ machineName: mainLibrary, majorVersion: 1, minorVersion: 0 }]);
  expect(JSON.parse(zip.readAsText('H5P.ImageMultipleHotspotQuestion-1.0/library.json'))).toMatchObject({ machineName: mainLibrary, majorVersion: 1, minorVersion: 0, patchVersion: 1 });
  for (const file of ['image-multiple-hotspot-question.js', 'image-multiple-hotspot-question.css', 'h5p.svg'])
    expect(zip.readFile(`H5P.ImageMultipleHotspotQuestion-1.0/${file}`)).toEqual(readFileSync(`routes/create/h5p-libs/H5P.ImageMultipleHotspotQuestion-1.0/${file}`));
  expect(zip.getEntry('H5P.Question-1.4/library.json')).toBeTruthy();
  const references: any[] = [];
  const normalize = (actual: any, expected: any): any => {
    if (Array.isArray(actual)) return actual.map((item, index) => normalize(item, expected?.[index]));
    if (actual && typeof actual === 'object') return Object.fromEntries(Object.entries(actual).map(([key, value]) => {
      if (key === 'path' && typeof expected?.path === 'string' && fixture.files.has(expected.path)) {
        expect(typeof value).toBe('string'); expect(value).not.toMatch(/^(?:https?:|data:|blob:)|\.\./i);
        const file = zip.readFile(`content/${value}`); expect(file).toBeTruthy(); expect(file).toEqual(fixture.files.get(expected.path));
        references.push({ path: value, sourcePath: expected.path, sha256: imageMultipleHotspotQuestionSha(file) });
        return [key, expected.path];
      }
      return [key, normalize(value, expected?.[key])];
    }));
    return actual;
  };
  const params = JSON.parse(zip.readAsText('content/content.json'));
  expect(normalize(params, fixture.params)).toEqual(fixture.params);
  expect(params.imageMultipleHotspotQuestion.hotspotSettings.hotspot).toEqual(fixture.params.imageMultipleHotspotQuestion.hotspotSettings.hotspot);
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
  await test.info().attach('image-multiple-hotspots-exact-archive-proof', { body: Buffer.from(JSON.stringify({ h5p, params, references,
    nativeRegionKeyAndThresholdRemainTeacherValues: true, runtimeLibraryMatchesInstalled: true, questionMinor: '1.4', fullTeacherMetadataPreserved: true }, null, 2)), contentType: 'application/json' });
  return zip;
}
