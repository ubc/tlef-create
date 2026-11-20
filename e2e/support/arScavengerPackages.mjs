import fs from 'node:fs/promises';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { makeTeacherSource, requireFixture, sha } from './arScavengerFixture.mjs';
export const officialFixture = 'output/h5p-ar-preparation/native-foundation-candidate-second-fc48ee3c14454226819ad892ff68b81f/generated-official-markers.json';
export async function buildTeacherPackages({ root, generated, linkURL }) {
  const read = async relative => { const file = path.join(root, relative); requireFixture(await fs.realpath(file) === file && (await fs.lstat(file)).isFile(), 'AR_UI_PACKAGE_REGULAR_SOURCE'); return fs.readFile(file); };
  const variants = {};
  for (const kind of ['model', 'link']) {
    const fixture = makeTeacherSource(generated, kind === 'link' ? linkURL : undefined), zip = new AdmZip();
    const selected = ['H5P.ARScavenger-1.4', 'H5P.AdvancedText-1.1', 'H5P.SingleChoiceSet-1.11', ...(kind === 'link' ? ['H5P.Link-1.3'] : [])], queue = [...selected], descriptors = new Map();
    while (queue.length) {
      const name = queue.shift(); if (descriptors.has(name)) continue;
      const directory = 'routes/create/h5p-libs/' + name, descriptor = JSON.parse(await read(directory + '/library.json'));
      requireFixture(name === `${descriptor.machineName}-${descriptor.majorVersion}.${descriptor.minorVersion}`, 'AR_UI_PACKAGE_LIBRARY_ID'); descriptors.set(name, descriptor);
      for (const dep of [...descriptor.preloadedDependencies || [], ...descriptor.editorDependencies || []]) queue.push(`${dep.machineName}-${dep.majorVersion}.${dep.minorVersion}`);
      const walk = async relative => { for (const entry of await fs.readdir(path.join(root, relative), { withFileTypes: true })) {
        requireFixture(!entry.isSymbolicLink(), 'AR_UI_PACKAGE_SYMLINK');
        if (entry.isDirectory()) await walk(relative + '/' + entry.name);
        else if (entry.isFile()) zip.addFile(name + relative.slice(directory.length) + '/' + entry.name, await read(relative + '/' + entry.name));
      } }; await walk(directory);
    }
    const dependencies = selected.map(name => { const d = descriptors.get(name); return { machineName: d.machineName, majorVersion: d.majorVersion, minorVersion: d.minorVersion }; });
    zip.addFile('h5p.json', Buffer.from(JSON.stringify({ ...fixture.source.metadata, mainLibrary: 'H5P.ARScavenger', embedTypes: ['iframe'], language: 'en', preloadedDependencies: dependencies })));
    zip.addFile('content/content.json', Buffer.from(JSON.stringify(fixture.source.parameters)));
    for (const [name, bytes] of fixture.files) zip.addFile('content/' + name, bytes);
    const bytes = zip.toBuffer(); requireFixture(bytes.length < 20 * 1024 * 1024, 'AR_UI_PACKAGE_BUDGET');
    variants[kind] = { bytes, fileSHA256: sha(bytes), source: fixture.source,
      assets: [...fixture.files].map(([filename, value]) => ({ path: filename, bytes: value.length, sha256: sha(value) })), libraryRoots: [...descriptors.keys()] };
  }
  return variants;
}
export function inspectARPackage(bytes) {
  const zip = new AdmZip(bytes), metadata = JSON.parse(zip.readAsText('h5p.json')), parameters = JSON.parse(zip.readAsText('content/content.json'));
  requireFixture(metadata.mainLibrary === 'H5P.ARScavenger' && parameters.markers?.length === 4, 'AR_UI_EXPORTED_ROOT');
  const assets = new Map(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/') && entry.entryName !== 'content/content.json')
    .map(entry => [entry.entryName.slice(8), entry.getData()]));
  return { metadata, parameters, assets };
}
