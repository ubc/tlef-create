import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { H5PConfig } from '@lumieducation/h5p-server';

const require = createRequire(import.meta.url);
const DependencyGetter = require('@lumieducation/h5p-server/build/src/DependencyGetter.js').default;
const PackageValidator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
const LibraryName = require('@lumieducation/h5p-server/build/src/LibraryName.js').default;
const ROOT = Object.freeze({ machineName: 'H5P.InteractiveVideo', majorVersion: 1, minorVersion: 28 });
const CONFIG_HASH = '720e00420e99e7e202a6c062dac592925b211b6205716ec00412780c5778174d';
export const INTERACTIVE_VIDEO_TRANSLATION_CONFIGS = Object.freeze([
  'H5P.InteractiveVideo-1.28/crowdin.yml',
  'H5P.DragQuestion-1.15/crowdin.yml',
  'H5P.OpenEndedQuestion-1.0/crowdin.yml',
  'H5P.SimpleMultiChoice-1.1/crowdin.yml',
  'H5PEditor.InteractiveVideo-1.26/crowdin.yml'
]);
const knownConfigs = new Set(INTERACTIVE_VIDEO_TRANSLATION_CONFIGS);
const installed = new WeakSet();
const matchesRoot = library => library?.machineName === ROOT.machineName
  && library.majorVersion === ROOT.majorVersion && library.minorVersion === ROOT.minorVersion;
const exactRoot = library => matchesRoot(library) && library.patchVersion === 37;
const incompatible = message => Object.assign(new Error(message), {
  code: 'H5P_PACKAGE_TRANSLATION_CONFIG_CHANGED', status: 409
});

async function readLibraryFile(manager, library, filename) {
  const stream = await manager.getFileStream(library, filename);
  try {
    const chunks = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
  } finally { stream.destroy(); }
}

/**
 * The installed SDK emits five translation-service YAML files which its own
 * validator rejects. Only omit these verified, unreferenced configurations in
 * the healthy IV closure. Runtime, metadata, content and SDK permissions remain
 * native; an unexpected configuration/reference aborts the export instead.
 */
export function installH5PNativePackageLibraryFilter(exporter, config = new H5PConfig()) {
  if (installed.has(exporter)) return;
  const nativeAdd = exporter?.addLibraryFiles;
  if (typeof nativeAdd !== 'function') throw new TypeError('A native package exporter is required.');
  exporter.addLibraryFiles = async function (...args) {
    const [metadata, zip] = args;
    if (!Array.isArray(metadata?.preloadedDependencies)) return nativeAdd.apply(this, args);
    const manager = this.libraryManager;
    const dependencies = await new DependencyGetter(manager.libraryStorage).getDependentLibraries([
      ...metadata.preloadedDependencies, ...(metadata.editorDependencies || []), ...(metadata.dynamicDependencies || [])
    ], { editor: true, preloaded: true });
    if (!dependencies.some(matchesRoot) || !exactRoot(await manager.getLibrary(ROOT))) {
      return nativeAdd.apply(this, args);
    }

    // Use the installed validator's rule and the same configuration, without
    // changing its whitelist or introducing a general file-deletion rule.
    const whitelist = config.libraryWhitelist.split(' ').concat(config.contentWhitelist.split(' '));
    if (PackageValidator.isAllowedFileExtension('crowdin.yml', whitelist)) return nativeAdd.apply(this, args);
    const inventory = await Promise.all(dependencies.map(async library => ({
      library, directory: LibraryName.toUberName(library),
      descriptor: await manager.getLibrary(library), files: await manager.listFiles(library)
    })));
    const omit = new Set();
    for (const { library, directory, descriptor, files } of inventory) {
      const filename = `${directory}/crowdin.yml`;
      if (!knownConfigs.has(filename) || !files.includes('crowdin.yml')) continue;
      const bytes = await readLibraryFile(manager, library, 'crowdin.yml');
      if (bytes.length !== 89 || crypto.createHash('sha256').update(bytes).digest('hex') !== CONFIG_HASH) {
        throw incompatible('A translation configuration changed; no library file was omitted.');
      }
      if (JSON.stringify(descriptor).toLowerCase().includes('crowdin.yml')) {
        throw incompatible('A library declares the translation configuration as an asset.');
      }
      omit.add(filename);
    }
    if (!omit.size) return nativeAdd.apply(this, args);

    // Check every executable/semantic text file in the SDK's actual closure,
    // including other libraries that could reference the known configuration.
    for (const { library, descriptor, files } of inventory) {
      if (JSON.stringify(descriptor).toLowerCase().includes('crowdin.yml')) {
        throw incompatible('A library declares a translation configuration as an asset.');
      }
      for (const filename of files) {
        if (!/\.(?:js|css|json|svg|xml|html?)$/i.test(filename)) continue;
        const bytes = await readLibraryFile(manager, library, filename);
        if (bytes.toString('utf8').toLowerCase().includes('crowdin.yml')) {
          throw incompatible('A library references the translation configuration; it cannot be omitted.');
        }
      }
    }
    const nativeWrite = zip.addReadStream;
    const filteredZip = new Proxy(zip, {
      get(target, property) {
        if (property === 'addReadStream') return function (stream, filename, ...options) {
          if (omit.has(filename)) { stream.destroy(); return undefined; }
          return nativeWrite.call(target, stream, filename, ...options);
        };
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
    return nativeAdd.apply(this, [metadata, filteredZip, ...args.slice(2)]);
  };
  installed.add(exporter);
}
