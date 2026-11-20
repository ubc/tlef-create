import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { H5P_CORE_API } from '../../routes/create/config/h5pRuntime.js';
import { getStudioCatalog } from '../../routes/create/services/h5pStudioCatalog.js';
import { validateMultimediaChoiceSource } from '../../routes/create/services/ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';
import { multimediaChoiceOwnedFixture, multimediaChoiceLumiSaveFixture, createOwnedMultimediaChoicePackage } from './multimediaChoiceFixtures.mjs';
const require = createRequire(import.meta.url), { H5PConfig } = require('@lumieducation/h5p-server');
const Validator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
const Enforcer = require('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
for (const profile of [{ name: 'checkbox', header: false }, { name: 'header-checkbox', header: true },
  { name: 'radio', mode: 'single', variant: 'beta' }, { name: 'single-point', singlePoint: true }, { name: 'no-retry', retry: false }])
  test(`MMC ${profile.name}: exact private source, native Enforcer and PackageValidator`, async () => {
    const fixture = multimediaChoiceOwnedFixture(profile), snapshot = JSON.stringify(fixture.params), actual = structuredClone(fixture.params);
    const checked = validateMultimediaChoiceSource({ library: fixture.library, parameters: fixture.params, metadata: fixture.metadata }, getStudioCatalog().libraries);
    assert.deepEqual(checked.parameters, fixture.params);
    await new Enforcer({ getSemantics: async library => JSON.parse(await readFile(path.resolve(`routes/create/h5p-libs/${library.machineName}-${library.majorVersion}.${library.minorVersion}/semantics.json`), 'utf8')) })
      .enforceSemanticStructure(actual, { machineName: 'H5P.MultiMediaChoice', majorVersion: 0, minorVersion: 3 });
    assert.deepEqual(actual, multimediaChoiceLumiSaveFixture(fixture).params); assert.equal(JSON.stringify(fixture.params), snapshot);
    await mkdir('output/h5p-ai-batch14', { recursive: true });
    await writeFile(`output/h5p-ai-batch14/lumi-serialization-${profile.name}-distinct-image-text.json`, JSON.stringify({ original: fixture.params, actual, maxScore: fixture.maxScore }, null, 2));
    const bytes = await createOwnedMultimediaChoicePackage(fixture), zip = new AdmZip(bytes), directory = await mkdtemp(path.join(os.tmpdir(), 'owned-mmc-package-'));
    try {
      zip.extractAllTo(directory, true); const config = new H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
      assert.equal(await new Validator(config, { libraryExists: async () => false }).validateExtractedPackage(directory, true, true, false), true);
      assert.equal(JSON.parse(zip.readAsText('H5P.MultiMediaChoice-0.3/library.json')).patchVersion, 44);
      assert.deepEqual(JSON.parse(zip.readAsText('content/content.json')), fixture.params);
      const media = zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort();
      assert.deepEqual(media, ['content/content.json', ...fixture.media.map(file => `content/${file.filename}`)].sort());
      for (const [filename, data] of fixture.images) assert.deepEqual(zip.readFile(`content/${filename}`), data);
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
