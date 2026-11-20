import { readFileSync } from 'node:fs';
import { syntheticMemoryPng } from '../../../../e2e/support/memoryGameFixtures.mjs';

export const escapeImageSequencingEditorText = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
const semantics = JSON.parse(readFileSync(new URL('../../h5p-libs/H5P.ImageSequencing-1.1/semantics.json', import.meta.url), 'utf8'));
function wav(index) {
  const samples = 128, bytes = Buffer.alloc(44 + samples * 2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(16000, 24); bytes.writeUInt32LE(32000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) bytes.writeInt16LE(Math.round(8000 * Math.sin(2 * Math.PI * (220 + index * 30) * i / 16000)), 44 + i * 2);
  return bytes;
}

// Teacher-owned geometric PNGs and short PCM tones, not generated imagery,
// interpretation or recordings whose association with an image is certified.
export function imageSequencingEditorFixture(index = 0, audioKind = 'multi') {
  const files = new Map(), copyright = n => ({ license: 'CC BY', version: '4.0', author: `Teacher ${index}.${n}`, title: `Teacher source ${index}.${n}` });
  const parameters = {
    taskDescription: escapeImageSequencingEditorText(`Teacher ${index} says "order" & literal &amp; 中文`),
    altTaskDescription: escapeImageSequencingEditorText(`Teacher ${index} "accessible" instructions & literal &amp; 中文`),
    sequenceImages: [0, 1, 2].map(n => {
      const filename = `images/teacher-${index}-${n}.png`; files.set(filename, syntheticMemoryPng(index % 2 ? 'beta' : 'alpha', n));
      const image = { path: filename, mime: 'image/png', width: 128, height: 128, copyright: copyright(n) };
      const result = { image, imageDescription: escapeImageSequencingEditorText(`Teacher ${index}.${n} "caption" & literal &amp; 中文`) };
      if (audioKind !== 'absent') {
        result.audio = [];
        if (audioKind !== 'empty') for (let encoding = 0; encoding < (audioKind === 'multi' ? 2 : 1); encoding++) {
          const path = `audios/teacher-${index}-${n}-${encoding}.wav`; files.set(path, wav(index + n + encoding));
          result.audio.push({ path, mime: 'audio/wav', copyright: copyright(`${n}-${encoding}`) });
        }
      }
      return result;
    }),
    behaviour: { enableRetry: true, enableResume: false, enableSolution: true },
    l10n: Object.fromEntries(semantics.find(field => field.name === 'l10n').fields.map(field => [field.name,
      escapeImageSequencingEditorText(`Teacher ${index} ${field.default} "text" & literal &amp; 中文`)]))
  };
  return { library: 'H5P.ImageSequencing 1.1', parameters, files,
    metadata: { title: `Teacher ${index} &quot;sequence&quot; & 中文`, extraTitle: `Teacher ${index} &quot;sequence&quot; & 中文`,
      defaultLanguage: 'fr', language: 'ja', license: 'CC BY', licenseVersion: '4.0',
      authors: [{ name: `Teacher ${index}`, role: 'Author' }], changes: [{ date: '16-10-26 12:00:00', author: `Teacher ${index}`, log: 'Retain image order and every audio association' }] } };
}
