import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

// Immutable synthetic microphone input: no person is recorded or transcribed.
// Chrome reads this PCM file through its genuine fake capture device.
export function prepareSyntheticRecorderInput(file: string) {
  const sampleRate = 16000, seconds = 20, frequency = 440;
  const samples = sampleRate * seconds;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVE', 8);
  wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22); wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  for (let index = 0; index < samples; index++) {
    wav.writeInt16LE(Math.round(0.2 * 32767 * Math.sin(2 * Math.PI * frequency * index / sampleRate)), 44 + index * 2);
  }
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, wav);
  return { syntheticOnly: true, frequency, sampleRate, seconds, bytes: wav.length };
}

export function inspectRecordedWav(wav: Buffer) {
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE'
    || wav.toString('ascii', 12, 16) !== 'fmt ' || wav.toString('ascii', 36, 40) !== 'data') {
    throw new Error('The installed Audio Recorder must export a real RIFF/WAVE file.');
  }
  const channels = wav.readUInt16LE(22), sampleRate = wav.readUInt32LE(24), bits = wav.readUInt16LE(34);
  if (wav.readUInt16LE(20) !== 1 || channels !== 1 || bits !== 16 || wav.readUInt32LE(4) !== wav.length - 8
    || wav.readUInt32LE(40) !== wav.length - 44 || wav.readUInt16LE(32) !== 2 || wav.readUInt32LE(28) !== sampleRate * 2) {
    throw new Error('The installed worker must emit internally consistent mono PCM16 WAV headers.');
  }
  const samples = (wav.length - 44) / 2;
  let power = 0, maximum = 0, crossings = 0, previous = 0, firstSignal = -1, lastSignal = -1;
  for (let index = 0; index < samples; index++) {
    const current = wav.readInt16LE(44 + index * 2) / 32768;
    power += current * current; maximum = Math.max(maximum, Math.abs(current));
    if (Math.abs(current) > 0.001) { if (firstSignal < 0) firstSignal = index; lastSignal = index; }
    if (previous < 0 && current >= 0) crossings++;
    previous = current;
  }
  const duration = samples / sampleRate;
  // Native device startup can prepend silence; estimate the tone over the
  // actual captured signal window rather than treating that silence as pitch.
  const signalDuration = firstSignal < 0 ? 0 : (lastSignal - firstSignal + 1) / sampleRate;
  return { mime: 'audio/wav', format: 'PCM16', channels, sampleRate, samples, bytes: wav.length,
    duration, signalDuration, rms: Math.sqrt(power / samples), maximum, estimatedFrequency: signalDuration ? crossings / signalDuration : 0 };
}
