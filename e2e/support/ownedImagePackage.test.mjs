import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import AdmZip from 'adm-zip';
import { H5P_CORE_API } from '../../routes/create/config/h5pRuntime.js';
import { imageHotspotsOwnedFixture, createOwnedImageHotspotsPackage, imageHotspotsLumiSaveFixture } from './imageHotspotsFixtures.mjs';

const require = createRequire(import.meta.url);
const PackageValidator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
const { H5PConfig } = require('@lumieducation/h5p-server');
const SemanticsEnforcer = require('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;

test('the expected Lumi text representation matches the actual installed semantics enforcer without changing the teacher fixture', async () => {
  const fixture = imageHotspotsOwnedFixture({ hotspotCount: 3 }), snapshot = JSON.stringify(fixture.params);
  const canonical = imageHotspotsLumiSaveFixture(fixture), actual = structuredClone(fixture.params);
  const enforcer = new SemanticsEnforcer({ getSemantics: async name => JSON.parse(await readFile(
    path.resolve(`routes/create/h5p-libs/${name.machineName}-${name.majorVersion}.${name.minorVersion}/semantics.json`), 'utf8')) });
  await enforcer.enforceSemanticStructure(actual, { machineName: 'H5P.ImageHotspots', majorVersion: 1, minorVersion: 10 });
  assert.deepEqual(canonical.params, actual);
  assert.equal(canonical.displayedBackgroundAltText, fixture.params.backgroundImageAltText);
  assert.deepEqual(canonical.metadata, fixture.metadata); assert.deepEqual(canonical.images, fixture.images);
  assert.equal(JSON.stringify(fixture.params), snapshot);
});

for (const hotspotCount of [2, 3]) test(`the licensed ${hotspotCount}-hotspot teacher package passes the real Lumi validator`, async () => {
  const fixture = imageHotspotsOwnedFixture({ hotspotCount });
  const zip = new AdmZip(await createOwnedImageHotspotsPackage(fixture));
  const directory = await mkdtemp(path.join(os.tmpdir(), 'owned-hotspots-package-test-'));
  try {
    zip.extractAllTo(directory, true);
    const config = new H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
    const validator = new PackageValidator(config, { libraryExists: async () => false });
    assert.equal(await validator.validateExtractedPackage(directory, true, true, false), true);
    assert.deepEqual(JSON.parse(zip.readAsText('h5p.json')).changes, fixture.metadata.changes);
    assert.deepEqual(JSON.parse(zip.readAsText('content/content.json')), fixture.params);
    for (const [filename, bytes] of fixture.images) assert.deepEqual(zip.readFile(`content/${filename}`), bytes);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('an invalid change-log date really prevents import of an otherwise identical package', async () => {
  const fixture = imageHotspotsOwnedFixture(); fixture.metadata.changes[0].date = '2026-10-14';
  const directory = await mkdtemp(path.join(os.tmpdir(), 'owned-hotspots-invalid-date-'));
  try {
    new AdmZip(await createOwnedImageHotspotsPackage(fixture)).extractAllTo(directory, true);
    const config = new H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
    const validator = new PackageValidator(config, { libraryExists: async () => false });
    await assert.rejects(() => validator.validateExtractedPackage(directory, true, true, false),
      error => error.errorId === 'package-validation-failed' && error.getErrors().some(issue =>
        issue.errorId === 'invalid-h5p-json-file-2' && issue.replacements.reason.includes('/changes/0/date')));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
