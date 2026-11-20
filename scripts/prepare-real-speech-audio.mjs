// Local macOS TTS fixtures only; no model call, microphone or application server.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, writeFile, rm, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const execute = promisify(execFile);
const destination = path.resolve(process.argv[2] || 'output/h5p-speech-real-qa/audio');
await mkdir(destination, { recursive: true });
const scratch = await mkdtemp(path.join(tmpdir(), 'create-real-speech-tts-'));
const encode = data => {
  const output = Buffer.alloc(44 + data.length); output.write('RIFF'); output.writeUInt32LE(output.length - 8, 4);
  output.write('WAVEfmt ', 8); output.writeUInt32LE(16, 16); output.writeUInt16LE(1, 20); output.writeUInt16LE(1, 22);
  output.writeUInt32LE(16000, 24); output.writeUInt32LE(32000, 28); output.writeUInt16LE(2, 32); output.writeUInt16LE(16, 34);
  output.write('data', 36); output.writeUInt32LE(data.length, 40); data.copy(output, 44); return output;
};
const audio = {};
try {
  for (const [name, spokenText] of [['wrong', 'banana'], ['energy', 'sunrise'], ['sugar', 'noon']]) {
    const aiff = path.join(scratch, `${name}.aiff`); const raw = path.join(scratch, `${name}.wav`);
    await execute('/usr/bin/say', ['-v', 'Samantha', '-r', '150', '-o', aiff, spokenText]);
    await execute('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', aiff, raw]);
    const bytes = await readFile(raw); let offset = 12; let pcm;
    while (offset + 8 <= bytes.length) {
      const size = bytes.readUInt32LE(offset + 4); const kind = bytes.toString('ascii', offset, offset + 4);
      if (kind === 'fmt ' && (bytes.readUInt16LE(offset + 8) !== 1 || bytes.readUInt16LE(offset + 10) !== 1 || bytes.readUInt32LE(offset + 12) !== 16000 || bytes.readUInt16LE(offset + 22) !== 16)) throw new Error('TTS conversion must be mono PCM16 at16kHz.');
      if (kind === 'data') pcm = bytes.subarray(offset + 8, offset + 8 + size);
      offset += 8 + size + (size % 2);
    }
    if (!pcm?.length) throw new Error('TTS conversion produced no PCM audio.');
    const file = path.join(destination, `${name}.wav`);
    await writeFile(file, encode(Buffer.concat([Buffer.alloc(48000), pcm, Buffer.alloc(96000)])));
    audio[name] = { file, spokenText };
  }
  const activeFile = path.join(destination, 'active.wav'); await copyFile(audio.wrong.file, activeFile);
  const manifest = { schemaVersion: 1, glossary: { code: 'RAGREAL20261013', energy: 'sunrise', energyAlias: 'sunset', sugar: 'noon', sugarAlias: 'ready', organism: 'plants' }, audio, activeFile,
    synthesis: { voice: 'Samantha', wordsPerMinute: 150, sampleRate: 16000, channels: 1, bitsPerSample: 16, leadingSilenceSeconds: 1.5, trailingSilenceSeconds: 3 } };
  const manifestFile = path.join(destination, 'manifest.json'); await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`Synthetic real-ASR manifest: ${manifestFile}`);
} finally { await rm(scratch, { recursive: true, force: true }); }
