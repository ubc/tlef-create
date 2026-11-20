import { expect, jest, test } from '@jest/globals';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { parse } from 'acorn';
import { readStudioLibraries } from '../../services/h5pStudioCatalog.js';
import { validateArScavengerSource, admitArScavengerOwnedTemplate } from '../../services/ownedMediaPolicies/arScavengerOwnedTemplatePolicy.js';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
import { admitArScavengerStoreInventory } from '../../services/arScavengerStoreInventory.js';
import { buildArScavengerReferenceDocument, materializeArScavengerDocument, arNativeDigest } from '../../services/arScavengerDocumentService.js';

const require = createRequire(import.meta.url);
const semantics = require('@lumieducation/h5p-server/build/assets/defaultCopyrightSemantics.json');
const options = semantics.fields.find(field => field.name === 'license').options;
const libraries = readStudioLibraries();
const core = fs.readFileSync(new URL('../../h5p-core/js/h5p.js', import.meta.url), 'utf8');
const assignments = new Map(); let versions;
const visit = node => {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'AssignmentExpression' && node.left?.object?.name === 'H5P'
    && ['MediaCopyright', 'DefinitionList', 'Field', 'copyrightLicenses'].includes(node.left.property?.name)) assignments.set(node.left.property.name, core.slice(node.start, node.end) + ';');
  if (node.type === 'VariableDeclaration' && node.declarations.some(value => value.id?.name === 'ccVersions')) versions = core.slice(node.start, node.end);
  for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(visit); else if (value && typeof value === 'object') visit(value);
};
visit(parse(core, { ecmaVersion: 'latest' }));
const native = vm.createContext({ H5P: { t: value => value } });
vm.runInContext(versions + '\n' + ['copyrightLicenses', 'DefinitionList', 'Field', 'MediaCopyright'].map(key => assignments.get(key)).join('\n'), native, { timeout: 1000 });
const cases = options.flatMap(option => [undefined, ...(option.versions || []).map(value => value.value)].map(version => [option.value, version]));

test.each(cases)('preserves installed editor media license %s / %s and renders it with the actual core', (license, version) => {
  const f = arScavengerOwnedFixture();
  const copyright = { title: 'Teacher attribution', license, ...(version === undefined ? {} : { version }) };
  f.source.parameters.markers[0].markerImage.copyright = copyright;
  const before = structuredClone(f.source);
  expect(validateArScavengerSource(f.source, libraries).parameters).toEqual(before.parameters);
  expect(f.source).toEqual(before);
  expect(() => new native.H5P.MediaCopyright(copyright).toString()).not.toThrow();
});

test.each([undefined, {}, { title: 'Attribution without explicit license' }, { license: 'U' },
  { license: 'U', version: '-' }, { license: 'CC BY', version: '-' }, { license: 'CC BY', version: '' }])('keeps absent/default copyright fields and native empty/dash version sentinels unchanged: %j', copyright => {
  const f = arScavengerOwnedFixture(), file = f.source.parameters.markers[0].markerImage;
  if (copyright === undefined) delete file.copyright; else file.copyright = copyright;
  const before = structuredClone(f.source);
  expect(validateArScavengerSource(f.source, libraries).parameters).toEqual(before.parameters); expect(f.source).toEqual(before);
});

test.each([{ license: 'CC0' }, { license: 'UNKNOWN-LICENSE' }, { license: 'CC0 1.0' }, { license: null },
  { license: 'CC BY', version: '9.0' }, { license: 'CC BY', version: 'CC0 1.0' }, { license: 'PD', version: '4.0' },
  { license: 'U', version: '4.0' }, { version: '4.0' }, { license: 'PD', version: null }, null])('rejects unsupported explicit copyright before owned-byte reads without repair: %j', async copyright => {
  const f = arScavengerOwnedFixture(), readAsset = jest.fn(); f.source.parameters.markers[0].markerImage.copyright = copyright;
  const before = structuredClone(f.source);
  await expect(admitArScavengerOwnedTemplate({ document: f.source, libraries, readAsset })).rejects.toMatchObject({ code: 'H5P_MEDIA_COPYRIGHT', status: 422,
    message: expect.stringContaining('official editor, Save/reload, then pin a new copy before using AI') });
  expect(readAsset).not.toHaveBeenCalled(); expect(f.source).toEqual(before);
});

test('legacy top-level CC0 1.0 works in the core but is not an installed editor license, so AI admission requires official correction', () => {
  expect(() => new native.H5P.MediaCopyright({ license: 'CC0 1.0' }).toString()).not.toThrow();
  expect(options.some(option => option.value === 'CC0 1.0')).toBe(false);
  expect(() => new native.H5P.MediaCopyright({ license: 'CC0' }).toString()).toThrow(/hasOwnProperty/);
  expect(options.find(option => option.value === 'PD').versions.some(version => version.value === 'CC0 1.0')).toBe(true);
});

test('validates each reused-path descriptor and nested child image rather than only the deduplicated first file', async () => {
  const f = arScavengerOwnedFixture(), readAsset = jest.fn(), markers = f.source.parameters.markers;
  markers[1].markerImage = { ...structuredClone(markers[0].markerImage), copyright: { license: 'UNKNOWN-LICENSE' } };
  await expect(admitArScavengerOwnedTemplate({ document: f.source, libraries, readAsset })).rejects.toMatchObject({ code: 'H5P_MEDIA_COPYRIGHT' });
  const nested = arScavengerOwnedFixture();
  nested.source.parameters.titleScreen.titleScreenImage = { library: 'H5P.Image 1.1', subContentId: '31000000-0000-4000-8000-000000000001',
    metadata: { ...nested.source.metadata, title: 'Teacher image' }, params: { file: { ...nested.source.parameters.markers[0].markerImage, copyright: { license: 'PD', version: 'invalid' } },
      decorative: false, alt: 'Teacher alternative text' } };
  await expect(admitArScavengerOwnedTemplate({ document: nested.source, libraries, readAsset })).rejects.toMatchObject({ code: 'H5P_MEDIA_COPYRIGHT' });
  expect(readAsset).not.toHaveBeenCalled();
});

test('a historical checksum-consistent checkpoint with invalid media copyright cannot materialize under current admission', async () => {
  const f = arScavengerOwnedFixture();
  const admitted = await admitArScavengerStoreInventory({ document: f.source, libraries, readAsset: async filename => f.files.get(filename) });
  const reference = buildArScavengerReferenceDocument({ ...f.source, typedAssets: admitted.typedAssets, libraries });
  // Model an old immutable checkpoint admitted before this guard, including
  // its matching original parameter digest. A digest alone is not admission.
  reference.parameters.markers[0].markerImage.copyright.license = 'CC0';
  reference.packaging.arScavenger.parametersSHA256 = arNativeDigest(reference.parameters);
  const readAsset = jest.fn();
  await expect(materializeArScavengerDocument(reference, { libraries, readAsset })).rejects.toMatchObject({ code: 'H5P_MEDIA_COPYRIGHT' });
  expect(readAsset).not.toHaveBeenCalled();
});
