import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import AdmZip from 'adm-zip';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Deterministic geometric PNG fixtures. They contain no external/human images,
// AI image generation, embedded text or vision-derived descriptions.
export function syntheticMemoryPng(variant, index, size = 128) {
  const pixels = Buffer.alloc(size * (1 + size * 4));
  const colors = variant === 'alpha' ? [[210, 35, 40], [30, 80, 220], [30, 165, 75], [225, 160, 0]] : [[145, 35, 170], [0, 150, 175], [235, 110, 20], [95, 75, 190]];
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1); pixels[row] = 0;
    for (let x = 0; x < size; x++) {
      const dx = x - size / 2, dy = y - size / 2;
      const inside = index % 4 === 0 ? Math.abs(dx) < 38 && Math.abs(dy) < 38
        : index % 4 === 1 ? dx * dx + dy * dy < 42 * 42
        : index % 4 === 2 ? dy >= -42 && dy < 42 && Math.abs(dx) < (dy + 42) / 2
        : Math.abs(dx) < 15 || Math.abs(dy) < 15;
      const rgba = inside ? [...colors[index % 4], 255] : [247, 248, 251, 255];
      rgba.forEach((value, channel) => { pixels[row + 1 + x * 4 + channel] = value; });
    }
  }
  const crc = data => { let value = 0xffffffff; for (const byte of data) { value ^= byte; for (let bit = 0; bit < 8; bit++) value = value >>> 1 ^ (value & 1 ? 0xedb88320 : 0); } return (value ^ 0xffffffff) >>> 0; };
  const chunk = (name, data) => { const type = Buffer.from(name), length = Buffer.alloc(4), checksum = Buffer.alloc(4); length.writeUInt32BE(data.length); checksum.writeUInt32BE(crc(Buffer.concat([type, data]))); return Buffer.concat([length, type, data, checksum]); };
  const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}
export const memoryFileSha = buffer => createHash('sha256').update(buffer).digest('hex');
export function memoryGameOwnedFixture(variant = 'alpha') {
  const names = ['images/card.png', 'images/match.png', 'images/card-two.png', 'images/match-two.png'];
  const descriptions = ['square', 'circle', 'triangle', 'cross'];
  const images = new Map(names.map((name, index) => [name, syntheticMemoryPng(variant, index)]));
  const image = name => ({ path: name, mime: 'image/png', width: 128, height: 128,
    copyright: { license: 'CC BY', version: '4.0', author: 'Synthetic QA teacher' } });
  const alt = index => `Teacher ${variant}: synthetic ${descriptions[index]} ${index + 1} — 教师图片`;
  const params = { cards: [0, 1].map(index => ({ image: image(names[index * 2]), imageAlt: alt(index * 2), match: image(names[index * 2 + 1]), matchAlt: alt(index * 2 + 1),
    description: `Teacher ${variant} explicitly pairs ${descriptions[index * 2]} with ${descriptions[index * 2 + 1]}.` })),
    behaviour: { useGrid: true, numCardsToUse: 2, allowRetry: true }, lookNFeel: { themeColor: '#707070' },
    l10n: { cardTurns: 'Card turns', timeSpent: 'Time spent', feedback: 'Good work!', tryAgain: 'Reset', closeLabel: 'Close', label: 'Teacher-owned synthetic Memory Game.',
      labelInstructions: 'Use arrow keys left and right to navigate cards. Use space or enter key to turn card.', done: 'All of the cards have been found.',
      cardPrefix: 'Card %num of %total:', cardUnturned: 'Unturned. Click to turn.', cardTurned: 'Turned.', cardMatched: 'Match found.',
      cardMatchedA11y: 'Your cards match!', cardNotMatchedA11y: 'Your chosen cards do not match. Turn other cards to try again.' } };
  return { variant, library: 'H5P.MemoryGame 1.3', title: `Teacher ${variant} synthetic Memory Game`, params, images,
    metadata: { license: 'CC BY', licenseVersion: '4.0', authors: [{ name: 'Synthetic QA teacher', role: 'Author' }] },
    cards: params.cards.map(card => ({ imageSha: memoryFileSha(images.get(card.image.path)), matchSha: memoryFileSha(images.get(card.match.path)), imageAlt: card.imageAlt, matchAlt: card.matchAlt, description: card.description })) };
}
export async function createOwnedMemoryPackage(fixture) {
  // Include every actual runtime/editor dependency unchanged. Image files are
  // deliberately content-owned; alpha/beta share names but have different bytes.
  const root = path.resolve(process.cwd(), 'routes/create/h5p-libs');
  const queue = [{ machineName: 'H5P.MemoryGame', majorVersion: 1, minorVersion: 3, runtime: true }], all = new Map(), preloaded = new Map();
  while (queue.length) {
    const { runtime, ...dependency } = queue.shift(), key = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`;
    if (runtime) preloaded.set(key, dependency);
    if (all.has(key)) continue;
    const descriptor = JSON.parse(await readFile(path.join(root, key, 'library.json'), 'utf8')); all.set(key, descriptor);
    queue.push(...(descriptor.preloadedDependencies || []).map(item => ({ ...item, runtime })), ...(descriptor.editorDependencies || []).map(item => ({ ...item, runtime: false })));
  }
  const zip = new AdmZip(); zip.addFile('h5p.json', Buffer.from(JSON.stringify({ title: fixture.title, language: 'en', mainLibrary: 'H5P.MemoryGame', embedTypes: ['div'], ...fixture.metadata, preloadedDependencies: [...preloaded.values()] })));
  zip.addFile('content/content.json', Buffer.from(JSON.stringify(fixture.params)));
  for (const [name, bytes] of fixture.images) zip.addFile(`content/${name}`, bytes);
  for (const [key] of all) zip.addLocalFolder(path.join(root, key), key);
  return zip.toBuffer();
}
