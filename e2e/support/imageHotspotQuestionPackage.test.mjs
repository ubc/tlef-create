import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { decodeHTML } from 'entities';
import AdmZip from 'adm-zip';
import { H5P_CORE_API } from '../../routes/create/config/h5pRuntime.js';
import { imageHotspotQuestionOwnedFixture, imageHotspotQuestionLumiSaveFixture, imageHotspotQuestionPlainText, createOwnedImageHotspotQuestionPackage } from './imageHotspotQuestionFixtures.mjs';
const require = createRequire(import.meta.url), PackageValidator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
const SemanticsEnforcer = require('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default, { H5PConfig } = require('@lumieducation/h5p-server');
for (const popup of [true, false]) test(`licensed flat Find Hotspot with popup=${popup} passes actual package/save semantics`, async () => {
  const fixture = imageHotspotQuestionOwnedFixture({ popup }), snapshot = JSON.stringify(fixture.params), actual = structuredClone(fixture.params);
  await new SemanticsEnforcer({ getSemantics: async name => JSON.parse(await readFile(path.resolve(
    `routes/create/h5p-libs/${name.machineName}-${name.majorVersion}.${name.minorVersion}/semantics.json`), 'utf8')) }).enforceSemanticStructure(actual,
      { machineName: 'H5P.ImageHotspotQuestion', majorVersion: 1, minorVersion: 8 });
  await mkdir('output/h5p-ai-batch13', { recursive: true });
  await writeFile(`output/h5p-ai-batch13/lumi-serialization-popup-${popup}.json`, JSON.stringify({ original: fixture.params, actual }, null, 2));
  assert.deepEqual(actual, imageHotspotQuestionLumiSaveFixture(fixture).params); assert.equal(JSON.stringify(fixture.params), snapshot);
  assert.equal(actual.imageHotspotQuestion.hotspotSettings.showFeedbackAsPopup, popup);
  const zip = new AdmZip(await createOwnedImageHotspotQuestionPackage(fixture)), directory = await mkdtemp(path.join(os.tmpdir(), 'owned-pair-package-'));
  try {
    zip.extractAllTo(directory, true); const config = new H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
    assert.equal(await new PackageValidator(config, { libraryExists: async () => false }).validateExtractedPackage(directory, true, true, false), true);
    assert.deepEqual(JSON.parse(zip.readAsText('content/content.json')), fixture.params);
    assert.equal(JSON.parse(zip.readAsText('H5P.ImageHotspotQuestion-1.8/library.json')).patchVersion, 22);
    for (const [filename, bytes] of fixture.images) assert.deepEqual(zip.readFile(`content/${filename}`), bytes);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
