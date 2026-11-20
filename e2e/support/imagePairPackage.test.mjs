import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { decodeHTML } from 'entities';
import AdmZip from 'adm-zip';
import { H5P_CORE_API } from '../../routes/create/config/h5pRuntime.js';
import { imagePairOwnedFixture, imagePairLumiSaveFixture, imagePairLumiPlainTaskText, createOwnedImagePairPackage } from './imagePairFixtures.mjs';
const require = createRequire(import.meta.url), PackageValidator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
const SemanticsEnforcer = require('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default, { H5PConfig } = require('@lumieducation/h5p-server');
for (const retry of [true, false]) test(`licensed flat Image Pair with Retry=${retry} passes actual package/save semantics`, async () => {
  const fixture = imagePairOwnedFixture({ retry }), snapshot = JSON.stringify(fixture.params), actual = structuredClone(fixture.params);
  await new SemanticsEnforcer({ getSemantics: async name => JSON.parse(await readFile(path.resolve(
    `routes/create/h5p-libs/${name.machineName}-${name.majorVersion}.${name.minorVersion}/semantics.json`), 'utf8')) }).enforceSemanticStructure(actual,
      { machineName: 'H5P.ImagePair', majorVersion: 1, minorVersion: 4 });
  await mkdir('output/h5p-ai-batch12', { recursive: true });
  await writeFile(`output/h5p-ai-batch12/lumi-serialization-retry-${retry}.json`, JSON.stringify({ original: fixture.params, actual }, null, 2));
  assert.deepEqual(actual, imagePairLumiSaveFixture(fixture).params); assert.equal(JSON.stringify(fixture.params), snapshot);
  assert.equal(actual.behaviour, retry); assert.equal(typeof actual.behaviour, 'boolean');
  const zip = new AdmZip(await createOwnedImagePairPackage(fixture)), directory = await mkdtemp(path.join(os.tmpdir(), 'owned-pair-package-'));
  try {
    zip.extractAllTo(directory, true); const config = new H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
    assert.equal(await new PackageValidator(config, { libraryExists: async () => false }).validateExtractedPackage(directory, true, true, false), true);
    assert.deepEqual(JSON.parse(zip.readAsText('content/content.json')), fixture.params);
    assert.equal(JSON.parse(zip.readAsText('H5P.ImagePair-1.4/library.json')).patchVersion, 0);
    for (const [filename, bytes] of fixture.images) assert.deepEqual(zip.readFile(`content/${filename}`), bytes);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
test('actual raw server semantics preserve all 2000 plain task characters including ampersand, math and quotes', async () => {
  const fixture = imagePairOwnedFixture(), tail = ' Source evidence & math 2 < 3, 3 > 2; retain "teacher pairs".';
  fixture.params.taskDescription = 'Review source evidence. '.repeat(100).slice(0, 2000 - tail.length).trimEnd().padEnd(2000 - tail.length, '.') + tail;
  assert.equal(fixture.params.taskDescription.length, 2000);
  const actual = structuredClone(fixture.params);
  await new SemanticsEnforcer({ getSemantics: async name => JSON.parse(await readFile(path.resolve(
    `routes/create/h5p-libs/${name.machineName}-${name.majorVersion}.${name.minorVersion}/semantics.json`), 'utf8')) }).enforceSemanticStructure(actual,
      { machineName: 'H5P.ImagePair', majorVersion: 1, minorVersion: 4 });
  assert.deepEqual(actual, imagePairLumiSaveFixture(fixture).params);
  assert.equal(decodeHTML(actual.taskDescription), fixture.params.taskDescription);
  assert.ok(actual.taskDescription.length > 2000); assert.ok(actual.taskDescription.includes('"teacher pairs"'));
  await writeFile('output/h5p-ai-batch12/lumi-serialization-2000-plain-boundary.json', JSON.stringify({
    source: fixture.params.taskDescription, actual: actual.taskDescription, visiblePlainLength: decodeHTML(actual.taskDescription).length,
    rawVendorMaxLengthAbsent: true, exactKnownEntitySerialization: true, allProtectedFieldsEqual: true
  }, null, 2));
});
test('actual server enforcer preserves literal entity words in an explicitly encoded 2000-character native task payload', async () => {
  const fixture = imagePairOwnedFixture(), tail = ' Evidence & math 2 < 3, 3 > 2; retain "teacher pairs" and literal "&amp;".';
  fixture.params.taskDescription = 'Review source evidence. '.repeat(100).slice(0, 2000 - tail.length).trimEnd().padEnd(2000 - tail.length, '.') + tail;
  const actual = structuredClone(fixture.params);
  actual.taskDescription = imagePairLumiPlainTaskText(fixture.params.taskDescription).replaceAll('"', '&quot;');
  await new SemanticsEnforcer({ getSemantics: async name => JSON.parse(await readFile(path.resolve(
    `routes/create/h5p-libs/${name.machineName}-${name.majorVersion}.${name.minorVersion}/semantics.json`), 'utf8')) }).enforceSemanticStructure(actual,
      { machineName: 'H5P.ImagePair', majorVersion: 1, minorVersion: 4 });
  assert.deepEqual(actual, imagePairLumiSaveFixture(fixture).params);
  assert.equal(decodeHTML(actual.taskDescription), fixture.params.taskDescription); assert.equal(fixture.params.taskDescription.length, 2000);
  assert.ok(actual.taskDescription.includes('&amp;amp;'));
  await writeFile('output/h5p-ai-batch12/lumi-serialization-2000-literal-entity-boundary.json', JSON.stringify({
    intendedVisiblePlain: fixture.params.taskDescription, actual: actual.taskDescription, visiblePlainLength: decodeHTML(actual.taskDescription).length,
    encodedNativePayload: true, rawVendorMaxLengthAbsent: true, allProtectedFieldsEqual: true,
    qualification: 'Actual server enforcer over explicit native text encoding. Real widget submission is verified separately in authenticated browser acceptance.'
  }, null, 2));
});
