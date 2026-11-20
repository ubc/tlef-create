import { readFile } from 'node:fs/promises';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { memoryFileSha, syntheticMemoryPng } from './memoryGameFixtures.mjs';

// Teacher-authored geometric PNG files and an explicit reading sequence. These
// fixtures do not infer image meaning or call image/model generation services.
export function agamottoOwnedFixture(variant = 'alpha', imageCount = 3) {
  if (!['alpha', 'beta'].includes(variant) || ![2, 3].includes(imageCount)) throw new Error('Choose two or three synthetic teacher images.');
  const metadata = { license: 'CC BY', licenseVersion: '4.0', authors: [{ name: 'Synthetic QA teacher', role: 'Author' }] };
  const images = new Map(Array.from({ length: imageCount }, (_, index) => [`images/view-${index + 1}.png`, syntheticMemoryPng(variant, index)]));
  const items = [...images].map(([filename], index) => ({
    image: { library: 'H5P.Image 1.1', subContentId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
      metadata: { ...structuredClone(metadata), title: `Teacher ${variant} view ${index + 1}` },
      params: { file: { path: filename, mime: 'image/png', width: 128, height: 128,
        copyright: { license: 'CC BY', version: '4.0', author: 'Synthetic QA teacher' } },
        decorative: false, alt: `Teacher ${variant} synthetic view ${index + 1} — 教师图片`,
        title: `Teacher ${variant} view ${index + 1}`, contentName: 'Teacher image', expandImage: 'Expand teacher image', minimizeImage: 'Minimize teacher image' } },
    labelText: `Stage ${index + 1}`,
    description: `Teacher ${variant} reading note ${index + 1}: compare this teacher-selected view with the other views in the declared sequence.`
  }));
  const params = { title: `Teacher ${variant} image reading sequence`, items,
    behaviour: { startImage: 1, snap: true, ticks: true, labels: true, transparencyReplacementColor: '#f7f8fb', imagesDescriptionsRatio: 70 },
    a11y: { image: 'Teacher image', imageSlider: 'Teacher image sequence slider', mute: 'Mute teacher audio', unmute: 'Unmute teacher audio',
      buttonFullscreenEnter: 'Enter image fullscreen', buttonFullscreenExit: 'Exit image fullscreen' } };
  return { variant, library: 'H5P.Agamotto 1.6', title: `Teacher ${variant} synthetic Agamotto`, metadata, params, images,
    slots: items.map((item, index) => ({ index, filename: item.image.params.file.path, sha256: memoryFileSha(images.get(item.image.params.file.path)),
      alt: item.image.params.alt, labelText: item.labelText, description: item.description,
      centerPixel: (variant === 'alpha' ? [[210, 35, 40], [30, 80, 220], [30, 165, 75]] : [[145, 35, 170], [0, 150, 175], [235, 110, 20]])[index] })) };
}

export async function createOwnedAgamottoPackage(fixture) {
  const libraries = path.resolve('routes/create/h5p-libs');
  const queue = [{ machineName: 'H5P.Agamotto', majorVersion: 1, minorVersion: 6, runtime: true },
    { machineName: 'H5P.Image', majorVersion: 1, minorVersion: 1, runtime: true }];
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
  zip.addFile('h5p.json', Buffer.from(JSON.stringify({ title: fixture.title, language: 'en', mainLibrary: 'H5P.Agamotto',
    embedTypes: ['iframe'], ...fixture.metadata, preloadedDependencies: [...preloaded.values()] })));
  zip.addFile('content/content.json', Buffer.from(JSON.stringify(fixture.params)));
  for (const [filename, bytes] of fixture.images) zip.addFile(`content/${filename}`, bytes);
  for (const [folder] of all) zip.addLocalFolder(path.join(libraries, folder), folder);
  return zip.toBuffer();
}
