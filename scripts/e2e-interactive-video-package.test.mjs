import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import H5P from '@lumieducation/h5p-server';
import AdmZip from 'adm-zip';
import { interactiveVideoOwnedFixture, interactiveVideoGroundedFixture, createOwnedInteractiveVideoPackage, interactiveVideoSha } from '../e2e/support/interactiveVideoFixtures.mjs';
import { assertInteractiveVideoArchive } from '../e2e/support/interactiveVideoAssertions.mjs';
import { InteractiveVideoOwnedTemplatePolicy as policy } from '../routes/create/services/ownedMediaPolicies/interactiveVideoOwnedTemplatePolicy.js';
import { getStudioCatalog } from '../routes/create/services/h5pStudioCatalog.js';
import { H5P_CORE_API } from '../routes/create/config/h5pRuntime.js';
import { saveNativeH5PDocument } from '../routes/create/services/h5pEditorService.js';
import { installH5PNativePackageLibraryFilter } from '../routes/create/services/h5pNativePackageLibraryFilter.js';

const require = createRequire(import.meta.url), PackageValidator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
const glossary = { code: 'RAGVIDEO19TEXT', organism: 'VIDEOLEAF', energy: 'VIDEOLUX', sugar: 'VIDEOSAP' };
// Each retained ZIP covers dozens of native/editor libraries. Give the isolated
// QA worker an explicit collection point between cases when run with expose-gc;
// this changes neither archive bytes nor any SDK/native behavior.
afterEach(() => { if (typeof global.gc === 'function') global.gc(); });
const fixture = interactiveVideoOwnedFixture(), exactSourcePackages = new Map();
// Reuse the actual SDK-returned bytes only for byte-identical fixture inputs.
// Each of the three distinct profiles still runs the real exporter/validator.
async function cachedPackage(fixture) {
  const key = JSON.stringify({ library: fixture.library, params: fixture.params, metadata: fixture.metadata,
    files: [...fixture.files].map(([name, bytes]) => [name, interactiveVideoSha(bytes)]) });
  if (!exactSourcePackages.has(key)) exactSourcePackages.set(key, createOwnedInteractiveVideoPackage(fixture));
  return exactSourcePackages.get(key);
}
const sourcePackage = () => cachedPackage(fixture);
// AdmZip cannot re-emit untouched streaming entries' data descriptors correctly.
// Decode every original byte into a fresh QA ZIP before a deliberate mutation;
// otherwise unrelated descriptor corruption could create a false-pass negative.
const repackedArchives = new WeakMap();
function mutableZip(bytes) {
  let repacked = repackedArchives.get(bytes);
  if (!repacked) {
    const original = new AdmZip(bytes), copy = new AdmZip();
    for (const entry of original.getEntries()) if (!entry.isDirectory) copy.addFile(entry.entryName, entry.getData());
    repacked = copy.toBuffer(); repackedArchives.set(bytes, repacked);
  }
  return new AdmZip(repacked);
}
async function validate(bytes) {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'create-iv-e2e-validate-'));
  try {
    new AdmZip(bytes).extractAllTo(temporary, true); const config = new H5P.H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
    return await new PackageValidator(config, { libraryExists: async () => false }).validateExtractedPackage(temporary, true, true, false);
  } finally { await fs.rm(temporary, { recursive: true, force: true }); }
}
test('actual SDK native save/export supplies independent per-reference path promotion without modifying protected data', async () => {
  const f = interactiveVideoOwnedFixture({ profile: 'all-actions' }), temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'create-iv-e2e-sdk-'));
  try {
    const config = new H5P.H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API }; config.sendUsageStatistics = false;
    const editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config,
      new H5P.fsImplementations.FileLibraryStorage(fileURLToPath(new URL('../routes/create/h5p-libs/', import.meta.url))),
      new H5P.fsImplementations.FileContentStorage(path.join(temporary, 'content')),
      new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(temporary, 'temporary')));
    installH5PNativePackageLibraryFilter(editor.packageExporter, config);
    const actor = { id: 'synthetic-iv-e2e-native-save', type: 'local' }, before = structuredClone(f.params);
    const saved = await saveNativeH5PDocument(editor, { library: f.library, parameters: structuredClone(f.params), metadata: structuredClone(f.metadata),
      packaging: { mediaAssets: [...f.files].map(([filename, bytes]) => ({ path: filename, bytes, sha256: interactiveVideoSha(bytes) })) } }, actor);
    const chunks = [], output = new Writable({ write(chunk, _encoding, callback) { chunks.push(Buffer.from(chunk)); callback(); } }), complete = finished(output);
    await editor.exportContent(saved.id, output, actor); await complete; const bytes = Buffer.concat(chunks);
    const { proof } = assertInteractiveVideoArchive(bytes, f); assert.equal(await validate(bytes), true);
    assert.equal(proof.distinctSourceByteIdentities, 4); assert.deepEqual(f.params, before);
  } finally { await fs.rm(temporary, { recursive: true, force: true }); }
});
for (const profile of ['graded','text-only','all-actions']) test(`actual SDK fixture export and strict validator preserve ${profile} profile, all selected children and every media byte`, async () => {
  const f = interactiveVideoOwnedFixture({ profile }), before = structuredClone(f.params);
  policy.validateSource({ library: f.library, parameters: f.params, metadata: f.metadata }, getStudioCatalog().libraries);
  const bytes = await cachedPackage(f), { proof } = assertInteractiveVideoArchive(bytes, f);
  assert.equal(await validate(bytes), true); assert.deepEqual(f.params, before);
  assert.equal(proof.actualMediaFiles, 4); assert.equal(proof.distinctSourceByteIdentities, 4); assert.equal(proof.cssLocalAssetChecks, 53);
  assert.ok(Object.keys(proof.cssAssetSHA256).some(name => name.endsWith('.svg')));
  assert.ok(Object.keys(proof.cssAssetSHA256).some(name => /\.(?:woff2?|ttf|eot)$/u.test(name)));
  assert.ok(proof.selectedLibraries.includes('H5P.Text 1.1'));
  assert.equal(proof.scoringMode, 'source-native'); assert.equal(proof.runtimeScoringClaimed, false);
  if (profile === 'all-actions') { assert.equal(f.params.interactiveVideo.assets.interactions.length, 19); assert.ok(proof.selectedLibraries.includes('H5P.DragQuestion 1.15')); }
});
test('grounded archive validates exact new readings while preserving all non-slot parameters and source metadata', async () => {
  const f = interactiveVideoGroundedFixture(glossary), before = structuredClone(f.params);
  const bytes = await cachedPackage(f), result = assertInteractiveVideoArchive(bytes, f, { requireGrounded: true });
  assert.deepEqual(f.params, before); assert.equal(result.proof.protectedParametersAndKeysPreserved, true);
  assert.throws(() => assertInteractiveVideoArchive(bytes, fixture), /ARCHIVE_PROTECTED_PARAMETERS_CHANGED/);
});
for (const [name, mutation] of [
  ['injected defaultLanguage', metadata => metadata.defaultLanguage = 'en'], ['missing authored license', metadata => delete metadata.license],
  ['injected contentType', metadata => metadata.contentType = 'Interactive Video'], ['injected unknown metadata', metadata => metadata.customTeacherValue = 'invented'],
  ['changed native title', metadata => metadata.title = 'Outer quiz title'], ['changed title alias', metadata => metadata.extraTitle = 'Renamed alias'],
  ['changed existing locale', metadata => metadata.language = 'ja']
]) test(`strict bidirectional root metadata rejects ${name}`, async () => {
  const zip = mutableZip(await sourcePackage()), metadata = JSON.parse(zip.readAsText('h5p.json')); mutation(metadata);
  zip.updateFile('h5p.json', Buffer.from(JSON.stringify(metadata))); assert.throws(() => assertInteractiveVideoArchive(zip.toBuffer(), fixture), /ARCHIVE_TEACHER_METADATA_CHANGED/);
});
test('metadata absence/present non-English values remain exact and only derived structural keys are allowed', async () => {
  const f = interactiveVideoOwnedFixture(); delete f.metadata.license; delete f.metadata.extraTitle; f.metadata.language = 'ja'; f.metadata.defaultLanguage = 'fr';
  const bytes = await cachedPackage(f); assert.equal(await validate(bytes), true); assertInteractiveVideoArchive(bytes, f);
  for (const [key, value] of [['license','U'], ['extraTitle',f.metadata.title], ['defaultLanguage','en']]) {
    const zip = mutableZip(bytes), metadata = JSON.parse(zip.readAsText('h5p.json')); metadata[key] = value;
    zip.updateFile('h5p.json', Buffer.from(JSON.stringify(metadata))); assert.throws(() => assertInteractiveVideoArchive(zip.toBuffer(), f), /ARCHIVE_TEACHER_METADATA_CHANGED/);
  }
});
for (const [name, mutation] of [
  ['teacher key', params => params.interactiveVideo.assets.interactions[1].action.params.choices[0].answers.reverse()],
  ['interaction time', params => params.interactiveVideo.assets.interactions[1].duration.to = 1.4],
  ['pause flag', params => params.interactiveVideo.assets.interactions[1].pause = false],
  ['child UUID', params => params.interactiveVideo.assets.interactions[1].action.subContentId = '19000000-0000-4000-8000-000000000099'],
  ['empty Summary default', params => delete params.interactiveVideo.summary.task.params],
  ['VTT association', params => params.interactiveVideo.video.textTracks.videoTrack[0].track.path = params.interactiveVideo.video.files[0].path],
  ['opaque metadata', params => params.interactiveVideo.assets.interactions[1].action.metadata.title = 'Changed protected question']
]) test(`strict whole native parameters reject changed ${name}`, async () => {
  const zip = mutableZip(await sourcePackage()), params = JSON.parse(zip.readAsText('content/content.json')); mutation(params);
  zip.updateFile('content/content.json', Buffer.from(JSON.stringify(params))); assert.throws(() => assertInteractiveVideoArchive(zip.toBuffer(), fixture), /ARCHIVE_(?:PROTECTED_PARAMETERS_CHANGED|MEDIA_BYTES_CHANGED)/);
});
test('per-reference alias promotion is permitted only with exact source association/non-path objects and exact content closure', async () => {
  const f = interactiveVideoOwnedFixture({ profile: 'all-actions' }), zip = mutableZip(await cachedPackage(f));
  const params = JSON.parse(zip.readAsText('content/content.json')); let n = 0;
  const walk = value => { if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (key === 'metadata' || key === 'copyright') continue;
      if (key === 'path' && f.files.has(child)) { const name = `sdk-owned/${++n}-${path.posix.basename(child)}`; zip.addFile(`content/${name}`, f.files.get(child)); value.path = name; }
      else walk(child);
    }
  }; walk(params);
  for (const name of f.files.keys()) zip.deleteFile(`content/${name}`);
  zip.updateFile('content/content.json', Buffer.from(JSON.stringify(params))); const bytes = zip.toBuffer(), { proof } = assertInteractiveVideoArchive(bytes, f);
  assert.ok(proof.actualMediaFiles > 4); assert.equal(proof.distinctSourceByteIdentities, 4); assert.equal(proof.references.length, n);
  const changed = mutableZip(bytes), first = proof.references[0]; changed.updateFile(`content/${first.path}`, Buffer.from('tampered bytes'));
  assert.throws(() => assertInteractiveVideoArchive(changed.toBuffer(), f), /ARCHIVE_MEDIA_BYTES_CHANGED/);
  const extra = mutableZip(bytes); extra.addFile('content/unreferenced.txt', Buffer.from('foreign file')); assert.throws(() => assertInteractiveVideoArchive(extra.toBuffer(), f), /ARCHIVE_CONTENT_CLOSURE_CHANGED/);
});
for (const kind of ['svg','font']) for (const mutation of ['missing','changed']) test(`CSS ${kind} ${mutation} rejects current asset closure`, async () => {
  const bytes = await sourcePackage(), checked = assertInteractiveVideoArchive(bytes, fixture), zip = mutableZip(bytes);
  const asset = Object.keys(checked.proof.cssAssetSHA256).find(name => kind === 'svg' ? name.endsWith('.svg') : /\.(?:woff2?|ttf|eot)$/u.test(name)); assert.ok(asset);
  if (mutation === 'missing') zip.deleteFile(asset); else zip.updateFile(asset, Buffer.from('changed CSS-local bytes'));
  assert.throws(() => assertInteractiveVideoArchive(zip.toBuffer(), fixture), /ARCHIVE_CSS_ASSET/);
});
test('missing selected child, changed runtime and unexpected library reject', async () => {
  const bytes = await sourcePackage(), descriptor = JSON.parse(new AdmZip(bytes).readAsText('H5P.InteractiveVideo-1.28/library.json'));
  const runtime = `H5P.InteractiveVideo-1.28/${descriptor.preloadedJs[0].path}`;
  for (const mutation of [zip => zip.deleteFile('H5P.SingleChoiceSet-1.11/library.json'),
    zip => { assert.ok(zip.getEntry(runtime)); zip.updateFile(runtime, Buffer.from('changed runtime')); },
    zip => zip.addFile('H5P.Fake-1.0/library.json', Buffer.from('{}'))]) {
    const zip = mutableZip(bytes); mutation(zip); assert.throws(() => assertInteractiveVideoArchive(zip.toBuffer(), fixture), /ARCHIVE_(?:LIBRARY_CLOSURE_CHANGED|RUNTIME_BYTES_CHANGED)/);
  }
});
