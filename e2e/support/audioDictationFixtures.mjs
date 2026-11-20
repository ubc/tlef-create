// Synthetic teacher-owned speech fixtures. No microphone, ASR, model or network.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, writeFile, rm, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { decodeHTML } from 'entities';
import { createOwnedImagePackage } from './ownedImagePackage.mjs';
import { aliasAudioDictationPackageLicense } from '../../routes/create/services/audioDictationPackageCompatibility.js';
export { audioDictationTaskTextFixture } from '../../scripts/e2e-model-fixture.mjs';

export const audioDictationBodyHTML = text => '<div>' + text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replace(/\r\n?/g, '\n').replaceAll('\n', '<br />') + '</div>';
export const audioDictationPlainBody = html => decodeHTML(html.replace(/<br\s*\/?\s*>/gi, '\n')
  .replace(/<\/(?:p|div)>\s*<(?:p|div)>/gi, '\n').replace(/<[^>]+>/g, '')).trim();
export async function createOwnedAudioDictationPackage(fixture) {
  // The generic ZIP transport accepts the owned file Map; no image operation
  // occurs here, and the declared closure is Dictation/Audio only.
  return aliasAudioDictationPackageLicense(await createOwnedImagePackage({ ...fixture, images: fixture.files, childLibraries: [] }));
}
export function audioDictationLumiSaveFixture(fixture) {
  const params = structuredClone(fixture.params);
  // Only the actual raw Lumi rich-text enforcer's proven inert BR spelling.
  // No transcript, sentence description, feedback or localization is changed.
  params.taskDescription = params.taskDescription.replace(/<br\s*\/?\s*>/g, '<br />').replace(/<hr\s*\/?\s*>/g, '<hr />');
  return { ...fixture, params };
}

export const AUDIO_DICTATION_LIBRARY = 'H5P.Dictation 1.3';
export const AUDIO_DICTATION_PATCH = 9;
export const AUDIO_DICTATION_SPEECH = [
  { spokenText: 'Colors inspire artists.', acceptedText: 'Colors|Colours inspire artists.', correctInput: 'Colours inspire artists.', wrongInput: 'Stone clay water.' },
  { spokenText: 'Rain fills rivers.', acceptedText: 'Rain fills rivers.', correctInput: 'Rain fills rivers.', wrongInput: 'Rock dust sand.' }
];
export const audioDictationSha = value => createHash('sha256').update(value).digest('hex');

export function inspectAudioDictationWav(bytes) {
  assert.ok(Buffer.isBuffer(bytes));
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF'); assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
  let format, pcm;
  for (let cursor = 12; cursor + 8 <= bytes.length;) {
    const id = bytes.toString('ascii', cursor, cursor + 4), size = bytes.readUInt32LE(cursor + 4);
    assert.ok(cursor + 8 + size <= bytes.length, 'Every declared WAVE chunk must fit the actual bytes.');
    if (id === 'fmt ') format = { audioFormat: bytes.readUInt16LE(cursor + 8), channels: bytes.readUInt16LE(cursor + 10),
      sampleRate: bytes.readUInt32LE(cursor + 12), byteRate: bytes.readUInt32LE(cursor + 16),
      blockAlign: bytes.readUInt16LE(cursor + 20), bitsPerSample: bytes.readUInt16LE(cursor + 22) };
    if (id === 'data') pcm = bytes.subarray(cursor + 8, cursor + 8 + size);
    cursor += 8 + size + (size % 2);
  }
  assert.deepEqual(format, { audioFormat: 1, channels: 1, sampleRate: 16000, byteRate: 32000, blockAlign: 2, bitsPerSample: 16 });
  assert.ok(pcm?.length > 1600 && pcm.length % 2 === 0);
  let sum = 0, peak = 0, nonSilentFrames = 0;
  for (let offset = 0; offset < pcm.length; offset += 2) {
    const sample = pcm.readInt16LE(offset) / 32768; sum += sample * sample;
    peak = Math.max(peak, Math.abs(sample)); if (Math.abs(sample) > 0.001) nonSilentFrames++;
  }
  const frames = pcm.length / 2, rms = Math.sqrt(sum / frames);
  assert.ok(rms > 0.002 && peak > 0.02, 'Actual locally synthesized speech PCM must contain non-silent samples.');
  return { ...format, byteLength: bytes.length, frames, durationSeconds: frames / format.sampleRate, rms, peak,
    nonSilentFrames, sha256: audioDictationSha(bytes), sniffedMime: 'audio/wav', alternativeRecognizedMime: 'audio/x-wav' };
}

export async function generateAudioDictationSpeechFixture(destination) {
  const directory = path.resolve(destination);
  assert.ok(directory.startsWith(path.resolve('output/h5p-ai-batch15') + path.sep), 'Keep generated synthetic speech in its B15 output directory.');
  await mkdir(directory, { recursive: true });
  await access(path.join(directory, 'manifest.json')).then(() => { throw Error('Preserve the existing speech fixture manifest.'); }, error => { if (error.code !== 'ENOENT') throw error; });
  const scratch = await mkdtemp(path.join(os.tmpdir(), 'create-dictation-speech-')), execute = promisify(execFile), clips = [];
  let removed = false;
  try {
    for (const [sentenceIndex, sentence] of AUDIO_DICTATION_SPEECH.entries()) {
      for (const [kind, wordsPerMinute] of [['normal', 160], ['slow', 95]]) {
        const filename = `teacher-${sentenceIndex + 1}${kind === 'slow' ? '-slow' : ''}.wav`;
        const intermediate = path.join(scratch, filename + '.aiff'), converted = path.join(scratch, filename);
        await execute('/usr/bin/say', ['-v', 'Samantha', '-r', String(wordsPerMinute), '-o', intermediate, sentence.spokenText]);
        await execute('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', intermediate, converted]);
        const bytes = await readFile(converted), inspection = inspectAudioDictationWav(bytes);
        await writeFile(path.join(directory, filename), bytes, { flag: 'wx' });
        clips.push({ sentenceIndex, kind, filename, nativePath: `audios/${filename}`, spokenText: sentence.spokenText,
          immutableAcceptedText: sentence.acceptedText, synthesis: { executable: '/usr/bin/say', voice: 'Samantha', wordsPerMinute }, ...inspection });
      }
    }
    for (const sentenceIndex of [0, 1]) {
      const normal = clips.find(clip => clip.sentenceIndex === sentenceIndex && clip.kind === 'normal');
      const slow = clips.find(clip => clip.sentenceIndex === sentenceIndex && clip.kind === 'slow');
      assert.ok(slow.durationSeconds > normal.durationSeconds, 'The separately synthesized slow utterance must actually be longer.');
      assert.notEqual(slow.sha256, normal.sha256);
    }
  } finally { await rm(scratch, { recursive: true, force: true }); removed = true; }
  const manifest = { schemaVersion: 1, syntheticTeacherAudioOnly: true, generatedLocally: true, providerCalls: 0,
    microphoneOrSpeechRecognitionUsed: false, temporarySynthesisFilesRemoved: removed, clips,
    qualification: 'Local TTS utterance provenance and non-silent PCM inspection; browser decoding/playback and human listening are separate evidence.' };
  await writeFile(path.join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2), { flag: 'wx' });
  return manifest;
}

// The leaf's separate unit fixture defines the immutable native contract. Its
// tiny PCM examples are replaced only in this QA wrapper with real TTS bytes.
export async function audioDictationOwnedFixture({ audioDirectory = 'output/h5p-ai-batch15/speech-audio-first', retry = true,
  slow = true, disablePause = false, playButtonDelay = 0, tries } = {}) {
  const { audioDictationOwnedFixture: leafFixture } = await import('../../routes/create/__tests__/fixtures/audioDictationOwnedFixture.js');
  const fixture = leafFixture({ retry, slow }), directory = path.resolve(audioDirectory);
  const manifest = JSON.parse(await readFile(path.join(directory, 'manifest.json'), 'utf8'));
  assert.equal(manifest.syntheticTeacherAudioOnly, true); assert.equal(manifest.providerCalls, 0);
  const files = new Map(), media = [];
  for (const clip of manifest.clips.filter(clip => slow || clip.kind !== 'slow')) {
    const bytes = await readFile(path.join(directory, clip.filename)), actual = inspectAudioDictationWav(bytes);
    assert.equal(actual.sha256, clip.sha256); assert.equal(actual.frames, clip.frames);
    assert.ok(fixture.files.has(clip.nativePath), 'The native file path must already be part of the unit fixture contract.');
    files.set(clip.nativePath, bytes); media.push({ ...clip, ...actual });
  }
  assert.equal(files.size, slow ? 4 : 2);
  assert.equal(fixture.source.library, AUDIO_DICTATION_LIBRARY);
  fixture.source.parameters.sentences.forEach((sentence, index) => {
    assert.equal(sentence.text, AUDIO_DICTATION_SPEECH[index].acceptedText);
    for (const file of [...sentence.sample, ...(sentence.sampleAlternative || [])]) assert.ok(files.has(file.path));
  });
  fixture.source.parameters.behaviour.disablePause = disablePause;
  fixture.source.parameters.behaviour.playButtonDelay = playButtonDelay;
  fixture.source.parameters.media = { disableImageZooming: false };
  if (tries !== undefined) {
    assert.ok(Number.isInteger(tries) && tries >= 1);
    fixture.source.parameters.behaviour.tries = tries;
    fixture.source.parameters.behaviour.triesAlternative = tries;
  }
  return { ...fixture, files, media, manifest, library: fixture.source.library, params: fixture.source.parameters,
    metadata: fixture.source.metadata, title: fixture.source.metadata.title, maxScore: 6,
    variant: slow ? 'normal-and-slow' : 'normal-only', readingText: audioDictationPlainBody(fixture.source.parameters.taskDescription),
    inputs: { wrong: AUDIO_DICTATION_SPEECH.map(item => item.wrongInput),
      partial: [AUDIO_DICTATION_SPEECH[0].correctInput, AUDIO_DICTATION_SPEECH[1].wrongInput],
      full: AUDIO_DICTATION_SPEECH.map(item => item.correctInput) },
    exactAudioAndKeyAlignmentHumanCertified: false, teacherFixtureAudioKnownFromLocalTTSInput: true };
}
