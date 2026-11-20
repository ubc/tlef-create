/** Teacher-fixture archive builder only. It does not normalize an existing AI source.
 * The actual SDK owns library export; the application filter omits only its five
 * checksum-verified, unreferenced translation configs. No validator is relaxed. */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { H5P_CORE_API } from '../routes/create/config/h5pRuntime.js';
import { installH5PNativePackageLibraryFilter } from '../routes/create/services/h5pNativePackageLibraryFilter.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assert = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };

export async function createOwnedInteractiveVideoPackage(fixture, { temporaryDirectory = os.tmpdir() } = {}) {
  const source = fixture?.source || fixture;
  const parameters = source?.parameters || fixture?.params;
  const metadataSource = source?.metadata || fixture?.metadata;
  assert(source?.library === 'H5P.InteractiveVideo 1.28' && parameters && metadataSource
    && fixture?.files instanceof Map, 'SOURCE_FIXTURE_INVALID');
  const childLibraries = new Set();
  const visit = value => {
    if (!value || typeof value !== 'object') return;
    if (typeof value.library === 'string') childLibraries.add(value.library);
    for (const [key, item] of Object.entries(value)) if (key !== 'metadata' && key !== 'copyright') visit(item);
  };
  visit(parameters);
  const require = createRequire(import.meta.url), H5P = require('@lumieducation/h5p-server');
  const DependencyGetter = require('@lumieducation/h5p-server/build/src/DependencyGetter.js').default;
  const allocated = await fs.mkdtemp(path.join(temporaryDirectory, 'interactive-video-source-package-'));
  try {
    const config = new H5P.H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API }; config.sendUsageStatistics = false;
    const libraryStorage = new H5P.fsImplementations.FileLibraryStorage(path.join(root, 'routes/create/h5p-libs'));
    const storage = new H5P.fsImplementations.FileContentStorage(path.join(allocated, 'content'));
    const editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config,
      libraryStorage, storage, new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(allocated, 'temporary')));
    installH5PNativePackageLibraryFilter(editor.packageExporter, config);
    const seeds = [source.library, ...childLibraries].map(library => {
      const match = /^(\S+) (\d+)\.(\d+)$/.exec(library); assert(match, 'SOURCE_LIBRARY_INVALID');
      return { machineName: match[1], majorVersion: Number(match[2]), minorVersion: Number(match[3]) };
    });
    const dependencies = await new DependencyGetter(libraryStorage).getDependentLibraries(seeds, { preloaded: true });
    const metadata = { language: 'en', embedTypes: ['iframe'], ...structuredClone(metadataSource),
      mainLibrary: 'H5P.InteractiveVideo', preloadedDependencies: dependencies };
    // This is a teacher fixture archive builder before import/adoption/pinning.
    // Native storage/export are real; it never repairs an existing AI source.
    const actor = { id: 'synthetic-iv-source-package', type: 'local' };
    const contentId = await storage.addContent(metadata, structuredClone(parameters), actor);
    const { Readable } = await import('node:stream');
    for (const [filename, bytes] of fixture.files) await storage.addFile(contentId, filename, Readable.from([bytes]), actor);
    const parts = [], output = new Writable({ write(chunk, _encoding, callback) { parts.push(Buffer.from(chunk)); callback(); } });
    const done = finished(output); await editor.exportContent(contentId, output, actor); await done;
    return Buffer.concat(parts);
  } finally { await fs.rm(allocated, { recursive: true, force: true }); }
}
