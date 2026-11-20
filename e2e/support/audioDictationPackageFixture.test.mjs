import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import AdmZip from 'adm-zip';
import H5P from '@lumieducation/h5p-server';
import { H5P_CORE_API } from '../../routes/create/config/h5pRuntime.js';
import { audioDictationOwnedFixture, createOwnedAudioDictationPackage, audioDictationSha } from './audioDictationFixtures.mjs';
import { getStudioCatalog } from '../../routes/create/services/h5pStudioCatalog.js';
import { AudioDictationOwnedTemplatePolicy } from '../../routes/create/services/ownedMediaPolicies/audioDictationOwnedTemplatePolicy.js';
const require = createRequire(import.meta.url), Validator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
assert.equal(process.env.RAG_SKIP_AUTO_INIT, 'true');
const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'create-dictation-fixture-package-')), reports = [];
try {
 for (const [name, settings] of [['slow-and-noPause', { disablePause: true }], ['noSlow-noRetry', { slow: false, retry: false }], ['finiteQuota1', { disablePause: true, tries: 1 }]]) {
  const fixture = await audioDictationOwnedFixture(settings), before = JSON.stringify(fixture.params);
  AudioDictationOwnedTemplatePolicy.validateSource({ library: fixture.library, parameters: fixture.params, metadata: fixture.metadata }, getStudioCatalog().libraries);
  const bytes = await createOwnedAudioDictationPackage(fixture), zip = new AdmZip(bytes);
  const directory = path.join(folder, name); await fs.mkdir(directory); zip.extractAllTo(directory, true);
  const config = new H5P.H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
  assert.equal(await new Validator(config, { libraryExists: async () => false }).validateExtractedPackage(directory, true, true, false), true);
  assert.equal(zip.getEntry('H5P.Dictation-1.3/LICENSE'), null);
  assert.deepEqual(zip.readFile('H5P.Dictation-1.3/LICENSE.txt'), await fs.readFile('routes/create/h5p-libs/H5P.Dictation-1.3/LICENSE'));
  assert.equal(audioDictationSha(zip.readFile('H5P.Dictation-1.3/dist/h5p-dictation.js')), 'c0308dd2367644dc737b2a226982ef9296bc169990eb02da265842bed660539f');
  assert.deepEqual(JSON.parse(zip.readAsText('content/content.json')), fixture.params);
  for (const [filename, data] of fixture.files) assert.deepEqual(zip.readFile(`content/${filename}`), data);
  assert.equal(JSON.stringify(fixture.params), before);
  reports.push({ name, validatorPassed: true, sourcePolicyPassed: true, actualWavFiles: fixture.files.size,
   immutableParams: true, originalLicenseBytesPreservedUnderAllowedTxtAlias: true, sha256: audioDictationSha(bytes) });
 }
 await fs.writeFile('output/h5p-ai-batch15/source-package-fixture-ready.json', JSON.stringify({ complete: true, reports,
  actualInstalledPackageValidator: true, noValidatorWaivers: true, noApplicationsDBQOrProviders: true }, null, 2));
 console.log(JSON.stringify({ complete: true, packages: reports.length }));
} finally { await fs.rm(folder, { recursive: true, force: true }); }
