import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { Readable, Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { afterEach, expect, jest, test } from '@jest/globals';
import H5P from '@lumieducation/h5p-server';
import AdmZip from 'adm-zip';
import { H5P_CORE_API } from '../../config/h5pRuntime.js';
import { saveNativeH5PDocument } from '../../services/h5pEditorService.js';
import { virtualTourOwnedFixture } from '../fixtures/virtualTourOwnedFixture.js';
import { audioDictationOwnedFixture } from '../fixtures/audioDictationOwnedFixture.js';
import { interactiveVideoPackageFixture } from '../fixtures/interactiveVideoPackageFixture.js';
import { installAudioDictationPackageCompatibility } from '../../services/audioDictationPackageCompatibility.js';
import { INTERACTIVE_VIDEO_TRANSLATION_CONFIGS as omissions,
  installH5PNativePackageLibraryFilter as install } from '../../services/h5pNativePackageLibraryFilter.js';

const require = createRequire(import.meta.url);
const PackageValidator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
const libraries = fileURLToPath(new URL('../../h5p-libs/', import.meta.url));
const owner = { id: 'native-package-filter-offline-owner', type: 'local' };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const temporary = [];
afterEach(async () => { await Promise.all(temporary.splice(0).map(p => fs.rm(p, { recursive: true, force: true }))); });
async function temp(prefix) { const p = await fs.mkdtemp(path.join(os.tmpdir(), prefix)); temporary.push(p); return p; }
async function validate(buffer) {
  const p = await temp('create-native-export-filter-validator-');
  new AdmZip(buffer).extractAllTo(p, true);
  const config = new H5P.H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
  return new PackageValidator(config, { libraryExists: async () => false }).validateExtractedPackage(p, true, true, false);
}
async function setup(fixture) {
  const p = await temp('create-native-export-filter-sdk-');
  const storage = new H5P.fsImplementations.FileContentStorage(path.join(p, 'content'));
  const config = new H5P.H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API }; config.sendUsageStatistics = false;
  const editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config,
    new H5P.fsImplementations.FileLibraryStorage(libraries), storage,
    new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(p, 'temporary')));
  const document = { library: fixture.library, parameters: structuredClone(fixture.parameters), metadata: structuredClone(fixture.metadata),
    packaging: { mediaAssets: [...fixture.files].map(([filename, bytes]) => ({ path: filename, bytes, sha256: sha(bytes) })) } };
  const original = { parameters: structuredClone(document.parameters), metadata: structuredClone(document.metadata) };
  const saved = await saveNativeH5PDocument(editor, document, owner);
  expect(document.parameters).toEqual(original.parameters); expect(document.metadata).toEqual(original.metadata);
  const exportBuffer = async () => {
    const chunks = [], output = new Writable({ write(chunk, _encoding, callback) { chunks.push(Buffer.from(chunk)); callback(); } });
    const complete = finished(output); await editor.exportContent(saved.id, output, owner); await complete;
    return Buffer.concat(chunks);
  };
  return { editor, config, storage, saved, document, exportBuffer };
}

test.each(['graded', 'text-only', 'all-actions'])('actual SDK save/export %s: stock YAML rejection, filtered strict validation and every other byte preserved', async profile => {
  const f = await setup(interactiveVideoPackageFixture({ profile }));
  const beforeParams = await f.storage.getParameters(f.saved.id, owner), beforeMeta = await f.storage.getMetadata(f.saved.id, owner);
  const stockBuffer = await f.exportBuffer(), stock = new AdmZip(stockBuffer);
  expect(omissions.every(filename => stock.getEntry(filename))).toBe(true);
  await expect(validate(stockBuffer)).rejects.toThrow(/not-in-whitelist|crowdin\.yml/);
  const prototype = Object.getPrototypeOf(f.editor.packageExporter).addLibraryFiles;
  install(f.editor.packageExporter, f.config);
  const wrapper = f.editor.packageExporter.addLibraryFiles;
  install(f.editor.packageExporter, f.config);
  expect(f.editor.packageExporter.addLibraryFiles).toBe(wrapper);
  expect(Object.getPrototypeOf(f.editor.packageExporter).addLibraryFiles).toBe(prototype);
  const buffer = await f.exportBuffer(), zip = new AdmZip(buffer);
  expect(await validate(buffer)).toBe(true);
  const originalEntries = stock.getEntries().filter(entry => !entry.isDirectory);
  const retainedEntries = zip.getEntries().filter(entry => !entry.isDirectory);
  expect(retainedEntries.map(entry => entry.entryName).sort()).toEqual(originalEntries
    .map(entry => entry.entryName).filter(filename => !omissions.includes(filename)).sort());
  for (const entry of originalEntries) {
    if (omissions.includes(entry.entryName)) expect(zip.getEntry(entry.entryName)).toBeNull();
    else expect(sha(zip.readFile(entry.entryName))).toBe(sha(stock.readFile(entry.entryName)));
  }
  expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(beforeParams);
  expect(JSON.parse(zip.readAsText('h5p.json'))).toEqual(beforeMeta);
  expect(await f.storage.getParameters(f.saved.id, owner)).toEqual(beforeParams);
  expect(await f.storage.getMetadata(f.saved.id, owner)).toEqual(beforeMeta);
  for (const [key, value] of Object.entries(f.document.metadata)) expect(beforeMeta[key]).toEqual(value);
}, 60000);

test('existing all7 Tour actual SDK save/export remains byte-identical and validator-valid', async () => {
  const tour = virtualTourOwnedFixture({ actions: 'all', audio: true });
  const f = await setup({ library: tour.source.library, parameters: tour.source.parameters, metadata: tour.source.metadata, files: tour.files });
  const stock = new AdmZip(await f.exportBuffer()); install(f.editor.packageExporter, f.config);
  const buffer = await f.exportBuffer(), zip = new AdmZip(buffer);
  expect(await validate(buffer)).toBe(true);
  expect(zip.getEntries().map(e => e.entryName).sort()).toEqual(stock.getEntries().map(e => e.entryName).sort());
  for (const entry of stock.getEntries().filter(e => !e.isDirectory)) expect(zip.readFile(entry.entryName)).toEqual(stock.readFile(entry.entryName));
}, 60000);

test('both per-instance installers compose: native IV still filters five configs and existing Dictation retains its exact license alias', async () => {
  const descriptor = JSON.parse(await fs.readFile(path.join(libraries, 'H5P.Dictation-1.3/library.json'), 'utf8'));
  const iv = await setup(interactiveVideoPackageFixture({ profile: 'text-only' }));
  installAudioDictationPackageCompatibility(iv.editor.packageExporter, descriptor);
  install(iv.editor.packageExporter, iv.config);
  const ivBuffer = await iv.exportBuffer();
  expect(await validate(ivBuffer)).toBe(true);
  expect(omissions.every(filename => !new AdmZip(ivBuffer).getEntry(filename))).toBe(true);
  const fixture = audioDictationOwnedFixture();
  const f = await setup({ library: fixture.source.library, parameters: fixture.source.parameters, metadata: fixture.source.metadata, files: fixture.files });
  // Reverse installation order also keeps the existing instance wrapper.
  install(f.editor.packageExporter, f.config);
  installAudioDictationPackageCompatibility(f.editor.packageExporter, descriptor);
  const buffer = await f.exportBuffer(), zip = new AdmZip(buffer);
  expect(await validate(buffer)).toBe(true);
  expect(zip.getEntry('H5P.Dictation-1.3/LICENSE')).toBeNull();
  expect(zip.readFile('H5P.Dictation-1.3/LICENSE.txt')).toEqual(await fs.readFile(path.join(libraries, 'H5P.Dictation-1.3/LICENSE')));
}, 60000);

const root = { machineName: 'H5P.InteractiveVideo', majorVersion: 1, minorVersion: 28, patchVersion: 37 };
const yaml = Buffer.from('files:\n  - source: /language/.en.json\n    translation: /language/%two_letters_code%.json\n');
function smallExporter({ descriptor = root, source = 'window.Native = true;', configuration = yaml, extraFiles = {}, fail } = {}) {
  const files = { 'library.json': Buffer.from(JSON.stringify(descriptor)), 'runtime.js': Buffer.from(source), 'crowdin.yml': configuration, ...extraFiles };
  const streams = [];
  const manager = { libraryStorage: { getLibrary: jest.fn(async () => descriptor) },
    getLibrary: jest.fn(async () => descriptor), listFiles: jest.fn(async () => Object.keys(files)),
    getFileStream: jest.fn(async (_library, filename) => { const stream = Readable.from([files[filename]]); streams.push({ filename, stream }); return stream; }) };
  const native = jest.fn(async function (metadata, zip, trailing) {
    if (fail) throw fail;
    for (const filename of Object.keys(files)) zip.addReadStream(await manager.getFileStream(descriptor, filename), `H5P.InteractiveVideo-1.28/${filename}`, { compress: false });
    return { metadata, trailing, receiver: this };
  });
  const exporter = { libraryManager: manager, addLibraryFiles: native };
  const writes = [], zip = { marker: 'real receiver', addReadStream(stream, filename, options) { expect(this).toBe(zip); writes.push({ stream, filename, options }); stream.resume(); } };
  const metadata = { preloadedDependencies: [root] };
  return { exporter, native, metadata, zip, writes, streams, manager };
}
test('only the known rejected path is omitted; stream destroyed, receiver/options/args/result preserved and install idempotent', async () => {
  const f = smallExporter({ extraFiles: { 'other.yml': Buffer.from('unrecognized file, retain'), 'semantics.json': Buffer.from('[]') } });
  install(f.exporter); const wrapper = f.exporter.addLibraryFiles; install(f.exporter); expect(f.exporter.addLibraryFiles).toBe(wrapper);
  const result = await f.exporter.addLibraryFiles(f.metadata, f.zip, 'trailing argument');
  expect(result).toEqual({ metadata: f.metadata, trailing: 'trailing argument', receiver: f.exporter });
  expect(f.writes.map(x => x.filename)).toEqual(['library.json', 'runtime.js', 'other.yml', 'semantics.json'].map(n => `H5P.InteractiveVideo-1.28/${n}`));
  expect(f.writes.every(x => x.options.compress === false)).toBe(true);
  expect(f.streams.filter(x => x.filename === 'crowdin.yml').every(x => x.stream.destroyed)).toBe(true);
  expect(f.native.mock.contexts[0]).toBe(f.exporter);
});
test.each([
  ['changed bytes', { configuration: Buffer.from('different YAML') }],
  ['declared runtime', { descriptor: { ...root, preloadedJs: [{ path: 'crowdin.yml' }] } }],
  ['executable reference', { source: 'fetch("crowdin.yml")' }],
  ['semantic reference', { extraFiles: { 'semantics.json': Buffer.from('[{"default":"crowdin.yml"}]') } }],
  ['CSS reference', { extraFiles: { 'runtime.css': Buffer.from('x { background:url(crowdin.yml); }') } }]
])('refuses %s before invoking native library writes, without deleting or normalizing it', async (_name, options) => {
  const f = smallExporter(options); install(f.exporter);
  await expect(f.exporter.addLibraryFiles(f.metadata, f.zip)).rejects.toMatchObject({ code: 'H5P_PACKAGE_TRANSLATION_CONFIG_CHANGED' });
  expect(f.native).not.toHaveBeenCalled(); expect(f.writes).toEqual([]);
  expect(f.streams.every(x => x.stream.destroyed)).toBe(true);
});
test.each([36, 38])('other IV patch%s remains entirely native', async patchVersion => {
  const f = smallExporter({ descriptor: { ...root, patchVersion } }); install(f.exporter);
  await f.exporter.addLibraryFiles(f.metadata, f.zip);
  expect(f.writes.map(x => x.filename)).toContain('H5P.InteractiveVideo-1.28/crowdin.yml');
});
test('a different root stays native and the native thrown error is preserved by identity', async () => {
  const failure = new Error('Native storage error'), f = smallExporter({ fail: failure }); install(f.exporter);
  f.metadata.preloadedDependencies = [{ machineName: 'H5P.ThreeImage', majorVersion: 0, minorVersion: 5 }];
  await expect(f.exporter.addLibraryFiles(f.metadata, f.zip)).rejects.toBe(failure);
  expect(f.manager.getFileStream).not.toHaveBeenCalled();
});
test('whitelist-permitted YAML stays native; installer never widens the configured rule', async () => {
  const f = smallExporter(), config = new H5P.H5PConfig(); config.libraryWhitelist += ' yml'; install(f.exporter, config);
  await f.exporter.addLibraryFiles(f.metadata, f.zip);
  expect(f.writes.map(x => x.filename)).toContain('H5P.InteractiveVideo-1.28/crowdin.yml');
  expect(config.libraryWhitelist).toBe('js css svg yml');
});
test('native errors on the filtered path and source read errors are not caught or replaced', async () => {
  const failure = new Error('Native ZIP error'), f = smallExporter({ fail: failure }); install(f.exporter);
  await expect(f.exporter.addLibraryFiles(f.metadata, f.zip)).rejects.toBe(failure);
  const readFailure = new Error('Library read error'), other = smallExporter();
  other.manager.getFileStream.mockRejectedValue(readFailure); install(other.exporter);
  await expect(other.exporter.addLibraryFiles(other.metadata, other.zip)).rejects.toBe(readFailure);
});
test('separate exporters remain independent and no global native prototype is modified', () => {
  const one = smallExporter(), two = smallExporter(); install(one.exporter);
  expect(two.exporter.addLibraryFiles).toBe(two.native); expect(one.exporter.addLibraryFiles).not.toBe(one.native);
  expect(() => install({})).toThrow(TypeError);
});
