import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import AdmZip from 'adm-zip';

const require = createRequire(import.meta.url);
const DependencyGetter = require('@lumieducation/h5p-server/build/src/DependencyGetter.js').default;
const LIBRARY = Object.freeze({ machineName: 'H5P.Dictation', majorVersion: 1, minorVersion: 3 });
const DIRECTORY = 'H5P.Dictation-1.3';
const ORIGINAL_PATH = `${DIRECTORY}/LICENSE`;
export const AUDIO_DICTATION_LICENSE_ARCHIVE_PATH = `${DIRECTORY}/LICENSE.txt`;
const installed = descriptor => descriptor?.machineName === LIBRARY.machineName
  && descriptor.majorVersion === 1 && descriptor.minorVersion === 3 && descriptor.patchVersion === 9;
const matches = library => library?.machineName === LIBRARY.machineName
  && library.majorVersion === 1 && library.minorVersion === 3;

function invalid(code, message) {
  return Object.assign(new Error(message), { code, status: 409 });
}
function validateLicenseNames(files) {
  if (files.some(filename => filename.toLowerCase() === 'license.txt')) {
    throw invalid('H5P_PACKAGE_LICENSE_COLLISION', 'The Dictation library has a conflicting packaged license filename.');
  }
  if (files.filter(filename => filename === 'LICENSE').length > 1) {
    throw invalid('H5P_PACKAGE_LICENSE_COLLISION', 'The Dictation library has conflicting original license entries.');
  }
  if (!files.includes('LICENSE')) {
    throw invalid('H5P_PACKAGE_LICENSE_MISSING', 'The original Dictation library license is unavailable.');
  }
}

const installedExporters = new WeakSet();
/**
 * The installed validator refuses extensionless library files. Keep the SDK's
 * real streaming exporter and all source files intact; alias this one unreferenced
 * documentation entry only in the emitted package. No descriptor/runtime path
 * points at LICENSE. A failed native export must be discarded, as before.
 */
export function installAudioDictationPackageCompatibility(exporter, descriptor) {
  if (installedExporters.has(exporter)) return;
  const nativeAdd = exporter.addLibraryFiles;
  if (typeof nativeAdd !== 'function') throw new TypeError('A native package exporter is required.');
  const getDescriptor = () => typeof descriptor === 'function' ? descriptor() : descriptor;
  exporter.addLibraryFiles = async function (...args) {
    if (!installed(getDescriptor())) return nativeAdd.apply(this, args);
    const [metadata, zip] = args;
    const manager = this.libraryManager;
    const dependencies = await new DependencyGetter(manager.libraryStorage).getDependentLibraries([
      ...(metadata.preloadedDependencies || []), ...(metadata.editorDependencies || []), ...(metadata.dynamicDependencies || [])
    ], { editor: true, preloaded: true });
    if (!dependencies.some(matches) || !installed(await manager.getLibrary(LIBRARY))) {
      return nativeAdd.apply(this, args);
    }
    validateLicenseNames(await manager.listFiles(LIBRARY));
    const nativeWrite = zip.addReadStream;
    const wrappedZip = new Proxy(zip, {
      get(target, property) {
        if (property === 'addReadStream') return function (stream, filename, ...options) {
          return nativeWrite.call(target, stream, filename === ORIGINAL_PATH ? AUDIO_DICTATION_LICENSE_ARCHIVE_PATH : filename, ...options);
        };
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
    return nativeAdd.apply(this, [metadata, wrappedZip, ...args.slice(2)]);
  };
  installedExporters.add(exporter);
}

/** For the normal archive writer, whose existing extension glob omits LICENSE. */
export async function getAudioDictationPackageLicense(allLibs, libraryPath) {
  const libraries = allLibs instanceof Map ? allLibs.values() : allLibs;
  if (!libraries || ![...libraries].some(library => matches(library) && library.dirName === DIRECTORY)) return null;
  const directory = path.join(libraryPath, DIRECTORY);
  const descriptor = JSON.parse(await fs.readFile(path.join(directory, 'library.json'), 'utf8'));
  if (!installed(descriptor)) return null;
  const files = await fs.readdir(directory);
  validateLicenseNames(files);
  return { name: AUDIO_DICTATION_LICENSE_ARCHIVE_PATH, bytes: await fs.readFile(path.join(directory, 'LICENSE')) };
}

/** Synthetic source-ZIP builders share the same exact alias, before import.
 * Production downloads use the streaming installer above, never ZIP rewriting.
 */
export function aliasAudioDictationPackageLicense(buffer) {
  const zip = new AdmZip(buffer);
  const descriptorEntry = zip.getEntry(`${DIRECTORY}/library.json`);
  if (!descriptorEntry || !installed(JSON.parse(zip.readAsText(descriptorEntry)))) return buffer;
  const entries = zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith(`${DIRECTORY}/`));
  validateLicenseNames(entries.map(entry => entry.entryName.slice(DIRECTORY.length + 1)));
  // A streaming SDK ZIP can carry data descriptors. Re-emitting its compressed
  // entries in place with AdmZip loses those descriptors. Source-fixture ZIPs
  // are rebuilt from every verified uncompressed file byte instead; production
  // downloads continue through the original streaming exporter above.
  const output = new AdmZip();
  output.addZipComment(zip.getZipComment());
  for (const entry of zip.getEntries()) {
    output.addFile(entry.entryName === ORIGINAL_PATH ? AUDIO_DICTATION_LICENSE_ARCHIVE_PATH : entry.entryName,
      entry.isDirectory ? Buffer.alloc(0) : zip.readFile(entry), entry.comment, entry.attr);
  }
  return output.toBuffer();
}
