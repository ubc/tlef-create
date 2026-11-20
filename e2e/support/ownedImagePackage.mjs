import { readFile } from 'node:fs/promises';
import path from 'node:path';
import AdmZip from 'adm-zip';

// Package the declared teacher media and actual installed dependency closure.
// This is a synthetic owned fixture builder, not an image-generation pipeline.
export async function createOwnedImagePackage(fixture) {
  const libraries = path.resolve('routes/create/h5p-libs');
  const queue = [fixture.library, ...fixture.childLibraries].map(library => {
    const match = library.match(/^(\S+) (\d+)\.(\d+)$/);
    if (!match) throw new Error('Use exact native library major/minor versions.');
    return { machineName: match[1], majorVersion: Number(match[2]), minorVersion: Number(match[3]), runtime: true };
  });
  const all = new Map(), preloaded = new Map();
  while (queue.length) {
    const { runtime, ...dependency } = queue.shift(), folder = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`;
    if (runtime) preloaded.set(folder, dependency);
    if (all.has(folder)) continue;
    const descriptor = JSON.parse(await readFile(path.join(libraries, folder, 'library.json'), 'utf8')); all.set(folder, descriptor);
    queue.push(...(descriptor.preloadedDependencies || []).map(child => ({ ...child, runtime })),
      ...(descriptor.editorDependencies || []).map(child => ({ ...child, runtime: false })));
  }
  const zip = new AdmZip();
  zip.addFile('h5p.json', Buffer.from(JSON.stringify({ title: fixture.title, language: 'en', mainLibrary: fixture.library.split(' ')[0],
    embedTypes: ['iframe'], ...fixture.metadata, preloadedDependencies: [...preloaded.values()] })));
  zip.addFile('content/content.json', Buffer.from(JSON.stringify(fixture.params)));
  for (const [filename, bytes] of fixture.images) zip.addFile(`content/${filename}`, bytes);
  for (const [folder] of all) zip.addLocalFolder(path.join(libraries, folder), folder);
  return zip.toBuffer();
}
