import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { Readable, Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { afterEach, expect, jest, test } from '@jest/globals';
import H5P from '@lumieducation/h5p-server';
import AdmZip from 'adm-zip';
import { audioDictationOwnedFixture } from '../fixtures/audioDictationOwnedFixture.js';
import { H5P_CORE_API } from '../../config/h5pRuntime.js';
import {
  AUDIO_DICTATION_LICENSE_ARCHIVE_PATH as alias,
  installAudioDictationPackageCompatibility as install,
  getAudioDictationPackageLicense as normalLicense,
  aliasAudioDictationPackageLicense as aliasBuffer
} from '../../services/audioDictationPackageCompatibility.js';

const require = createRequire(import.meta.url);
const PackageValidator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
const libraries = fileURLToPath(new URL('../../h5p-libs/', import.meta.url));
const directory = 'H5P.Dictation-1.3', original = `${directory}/LICENSE`;
const descriptor = JSON.parse(await fs.readFile(path.join(libraries, directory, 'library.json'), 'utf8'));
const owner = { id: 'isolated-dictation-package-owner', type: 'local' };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const temporary = [];
afterEach(async () => {
  await Promise.all(temporary.splice(0).map(filename => fs.rm(filename, { recursive: true, force: true })));
});
async function temp(prefix) { const result = await fs.mkdtemp(path.join(os.tmpdir(), prefix)); temporary.push(result); return result; }
async function validate(buffer) {
  const folder = await temp('create-dictation-package-validator-');
  new AdmZip(buffer).extractAllTo(folder, true);
  const config = new H5P.H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
  return new PackageValidator(config, { libraryExists: async () => false }).validateExtractedPackage(folder, true, true, false);
}
async function setup() {
  const folder = await temp('create-dictation-sdk-export-');
  const storage = new H5P.fsImplementations.FileContentStorage(path.join(folder, 'content'));
  const config = new H5P.H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API }; config.sendUsageStatistics = false;
  const editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config,
    new H5P.fsImplementations.FileLibraryStorage(libraries), storage,
    new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(folder, 'temporary')));
  const fixture = audioDictationOwnedFixture(), parameters = structuredClone(fixture.source.parameters);
  const metadata = { ...fixture.source.metadata, mainLibrary: 'H5P.Dictation', language: 'en', embedTypes: ['iframe'],
    preloadedDependencies: [{ machineName: 'H5P.Dictation', majorVersion: 1, minorVersion: 3 }] };
  // Real file storage is only the isolated test transport. No app ownership or
  // source admission behavior is bypassed in production by this fixture setup.
  const id = await storage.addContent(metadata, parameters, owner);
  for (const [filename, bytes] of fixture.files) await storage.addFile(id, filename, Readable.from(bytes), owner);
  const exportBuffer = async () => {
    const chunks = [], output = new Writable({ write(chunk, _encoding, callback) { chunks.push(Buffer.from(chunk)); callback(); } });
    const complete = finished(output);
    await editor.exportContent(id, output, owner);
    await complete;
    return Buffer.concat(chunks);
  };
  return { editor, storage, fixture, metadata, parameters, id, exportBuffer };
}

test('unmodified actual Lumi PackageExporter exports extensionless LICENSE and installed PackageValidator rejects it', async () => {
  const f = await setup(), buffer = await f.exportBuffer(), zip = new AdmZip(buffer);
  expect(zip.readFile(original)).toEqual(await fs.readFile(path.join(libraries, directory, 'LICENSE')));
  expect(zip.getEntry(alias)).toBeNull();
  await expect(validate(buffer)).rejects.toThrow(/not-in-whitelist|LICENSE/);
});

test('instance compatibility keeps the actual SDK stream, all WAVs, metadata, task, runtime and licenses while producing a validator-valid full package', async () => {
  const f = await setup(), beforeParams = await f.storage.getParameters(f.id, owner);
  const stock = new AdmZip(await f.exportBuffer());
  const nativeMethod = Object.getPrototypeOf(f.editor.packageExporter).addLibraryFiles;
  install(f.editor.packageExporter, () => descriptor);
  const first = f.editor.packageExporter.addLibraryFiles;
  install(f.editor.packageExporter, descriptor);
  expect(f.editor.packageExporter.addLibraryFiles).toBe(first);
  expect(Object.getPrototypeOf(f.editor.packageExporter).addLibraryFiles).toBe(nativeMethod);
  const buffer = await f.exportBuffer(), zip = new AdmZip(buffer);
  expect(await validate(buffer)).toBe(true);
  expect(zip.getEntry(original)).toBeNull();
  expect(zip.readFile(alias)).toEqual(stock.readFile(original));
  for (const entry of stock.getEntries().filter(entry => !entry.isDirectory)) {
    expect(zip.readFile(entry.entryName === original ? alias : entry.entryName)).toEqual(stock.readFile(entry));
  }
  expect(zip.getEntries().filter(entry => !entry.isDirectory)).toHaveLength(stock.getEntries().filter(entry => !entry.isDirectory).length);
  expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(f.parameters);
  expect(JSON.parse(zip.readAsText('h5p.json'))).toEqual(f.metadata);
  expect(await f.storage.getParameters(f.id, owner)).toEqual(beforeParams);
  expect(await f.storage.getMetadata(f.id, owner)).toEqual(f.metadata);
  for (const [filename, bytes] of f.fixture.files) expect(zip.readFile(`content/${filename}`)).toEqual(bytes);
  const runtime = `${directory}/dist/h5p-dictation.js`;
  expect(sha(zip.readFile(runtime))).toBe(sha(await fs.readFile(path.join(libraries, runtime))));
  expect(JSON.parse(zip.readAsText(`${directory}/library.json`))).toEqual(descriptor);
}, 20000);

test('normal writer entry returns identical original license bytes only for the included healthy exact minor', async () => {
  const included = new Map([[directory, { machineName: 'H5P.Dictation', majorVersion: 1, minorVersion: 3, dirName: directory }]]);
  expect(await normalLicense(included, libraries)).toEqual({ name: alias, bytes: await fs.readFile(path.join(libraries, directory, 'LICENSE')) });
  expect(await normalLicense(new Map(), '/not/read')).toBeNull();
  expect(await normalLicense([{ machineName: 'H5P.Dictation', majorVersion: 1, minorVersion: 4, dirName: 'H5P.Dictation-1.4' }], '/not/read')).toBeNull();
  const folder = await temp('create-dictation-license-entry-'); await fs.mkdir(path.join(folder, directory));
  await fs.writeFile(path.join(folder, directory, 'library.json'), JSON.stringify({ ...descriptor, patchVersion: 10 }));
  expect(await normalLicense(included, folder)).toBeNull();
  await fs.writeFile(path.join(folder, directory, 'library.json'), JSON.stringify(descriptor));
  await fs.copyFile(path.join(libraries, directory, 'LICENSE'), path.join(folder, directory, 'LICENSE'));
  await fs.writeFile(path.join(folder, directory, 'LICENSE.txt'), 'Do not overwrite this existing file.');
  await expect(normalLicense(included, folder)).rejects.toMatchObject({ code: 'H5P_PACKAGE_LICENSE_COLLISION' });
});

test('fixture buffer alias changes one entry filename and preserves every file byte; installed validator accepts it', async () => {
  const f = await setup(), before = await f.exportBuffer(), stock = new AdmZip(before), buffer = aliasBuffer(before), zip = new AdmZip(buffer);
  expect(await validate(buffer)).toBe(true);
  expect(new AdmZip(before).readFile(original)).toEqual(stock.readFile(original));
  for (const entry of stock.getEntries().filter(entry => !entry.isDirectory)) {
    expect(zip.readFile(entry.entryName === original ? alias : entry.entryName)).toEqual(stock.readFile(entry));
  }
  expect(() => aliasBuffer(buffer)).toThrow(expect.objectContaining({ code: 'H5P_PACKAGE_LICENSE_COLLISION' }));
});

test.each(['LICENSE.txt', 'license.txt'])('fixture helper rejects existing %s collision without modifying input bytes', filename => {
  const zip = new AdmZip(); zip.addFile(`${directory}/library.json`, Buffer.from(JSON.stringify(descriptor)));
  zip.addFile(original, Buffer.from('original license')); zip.addFile(`${directory}/${filename}`, Buffer.from('existing alias'));
  const buffer = zip.toBuffer(), before = Buffer.from(buffer);
  expect(() => aliasBuffer(buffer)).toThrow(expect.objectContaining({ code: 'H5P_PACKAGE_LICENSE_COLLISION' }));
  expect(buffer).toEqual(before);
});

test.each([undefined, { ...descriptor, minorVersion: 4 }, { ...descriptor, patchVersion: 8 }])('installer passes exact receiver/arguments/result through outside the healthy descriptor: %j', source => {
  const result = {}, exporter = { addLibraryFiles: jest.fn(function (...args) { expect(this).toBe(exporter); expect(args).toEqual(input); return result; }) };
  const input = [{ preloadedDependencies: [] }, { addReadStream: jest.fn() }], native = exporter.addLibraryFiles;
  install(exporter, source);
  return expect(exporter.addLibraryFiles(...input)).resolves.toBe(result).then(() => expect(native).toHaveBeenCalledTimes(1));
});

test('actual dependency closure leaves unrelated and legacy emitted filenames and stream receiver untouched', async () => {
  const libraryStorage = { getLibrary: async library => ({ ...library }) };
  const result = {}, zip = { addReadStream: jest.fn(function () { expect(this).toBe(zip); return 'zip-native-result'; }) };
  const exporter = { libraryManager: { libraryStorage }, addLibraryFiles: jest.fn(function (metadata, actualZip, extra) {
    expect(this).toBe(exporter); expect(actualZip).toBe(zip); expect(extra).toBe(result);
    return actualZip.addReadStream(result, 'H5P.Dictation-1.4/LICENSE');
  }) };
  install(exporter, descriptor);
  for (const library of [{ machineName: 'H5P.Dictation', majorVersion: 1, minorVersion: 4 }, { machineName: 'H5P.Image', majorVersion: 1, minorVersion: 1 }]) {
    expect(await exporter.addLibraryFiles({ preloadedDependencies: [library] }, zip, result)).toBe('zip-native-result');
  }
  expect(zip.addReadStream).toHaveBeenCalledTimes(2);
});

test('healthy wrapper checks actual descriptor/collisions before native writes and preserves native stream/error identities', async () => {
  const library = { machineName: 'H5P.Dictation', majorVersion: 1, minorVersion: 3 };
  const input = { preloadedDependencies: [library] }, stream = {}, options = {}, nativeError = new Error('native export failure');
  const zip = { addReadStream: jest.fn(function (value, filename, opts) { expect(this).toBe(zip); expect(value).toBe(stream); expect(opts).toBe(options); return filename; }) };
  let collision = false, fail = false;
  const exporter = { libraryManager: { libraryStorage: { getLibrary: async () => descriptor }, getLibrary: async () => descriptor,
    listFiles: async () => collision ? ['LICENSE', 'LICENSE.txt'] : ['LICENSE'] },
    addLibraryFiles: jest.fn(function (metadata, actualZip, extra) {
      expect(this).toBe(exporter); expect(metadata).toBe(input); expect(extra).toBe(options);
      if (fail) throw nativeError;
      expect(actualZip.addReadStream(stream, 'Other/LICENSE', options)).toBe('Other/LICENSE');
      return actualZip.addReadStream(stream, original, options);
    }) };
  const native = exporter.addLibraryFiles; install(exporter, descriptor);
  expect(await exporter.addLibraryFiles(input, zip, options)).toBe(alias);
  fail = true; await expect(exporter.addLibraryFiles(input, zip, options)).rejects.toBe(nativeError);
  collision = true; await expect(exporter.addLibraryFiles(input, zip, options)).rejects.toMatchObject({ code: 'H5P_PACKAGE_LICENSE_COLLISION' });
  expect(native).toHaveBeenCalledTimes(2);
});

test('buffer helper leaves unrelated archives and the legacy1.4 entry byte-identical', () => {
  for (const folder of ['H5P.Image-1.1', 'H5P.Dictation-1.4']) {
    const zip = new AdmZip(); zip.addFile(`${folder}/LICENSE`, Buffer.from('Keep legacy or unrelated file.'));
    zip.addFile(`${folder}/library.json`, Buffer.from(JSON.stringify({ ...descriptor, minorVersion: 4 })));
    const buffer = zip.toBuffer(); expect(aliasBuffer(buffer)).toBe(buffer);
  }
});
