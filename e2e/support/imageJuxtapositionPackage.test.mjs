import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import AdmZip from 'adm-zip';
import { H5P_CORE_API } from '../../routes/create/config/h5pRuntime.js';
import { imageJuxtapositionOwnedFixture, createOwnedImageJuxtapositionPackage, imageJuxtapositionLumiSaveFixture } from './imageJuxtapositionFixtures.mjs';
const require = createRequire(import.meta.url);
const PackageValidator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
const SemanticsEnforcer = require('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
const { H5PConfig } = require('@lumieducation/h5p-server');
for (const orientation of ['horizontal', 'vertical']) test(`the licensed ${orientation} comparison passes actual Lumi package and save-time validators`, async () => {
  const fixture = imageJuxtapositionOwnedFixture({ orientation }), snapshot = JSON.stringify(fixture.params), actual = structuredClone(fixture.params);
  await new SemanticsEnforcer({ getSemantics: async name => JSON.parse(await readFile(path.resolve(
    `routes/create/h5p-libs/${name.machineName}-${name.majorVersion}.${name.minorVersion}/semantics.json`), 'utf8')) }).enforceSemanticStructure(actual,
      { machineName: 'H5P.ImageJuxtaposition', majorVersion: 1, minorVersion: 5 });
  assert.deepEqual(imageJuxtapositionLumiSaveFixture(fixture).params, actual);
  assert.equal(JSON.stringify(fixture.params), snapshot);
  const zip = new AdmZip(await createOwnedImageJuxtapositionPackage(fixture)), directory = await mkdtemp(path.join(os.tmpdir(), 'owned-comparison-package-'));
  try {
    zip.extractAllTo(directory, true);
    const config = new H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
    assert.equal(await new PackageValidator(config, { libraryExists: async () => false }).validateExtractedPackage(directory, true, true, false), true);
    assert.deepEqual(JSON.parse(zip.readAsText('content/content.json')), fixture.params);
    assert.deepEqual(JSON.parse(zip.readAsText('h5p.json')).changes, fixture.metadata.changes);
    assert.equal(JSON.parse(zip.readAsText('H5P.ImageJuxtaposition-1.5/library.json')).patchVersion, 4);
    for (const [filename, bytes] of fixture.images) assert.deepEqual(zip.readFile(`content/${filename}`), bytes);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
