export const escapeDictationEditorText = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');

function wav(frequency) {
  const samples = 128, bytes = Buffer.alloc(44 + samples * 2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(16000, 24); bytes.writeUInt32LE(32000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(samples * 2, 40);
  for (let index = 0; index < samples; index++) bytes.writeInt16LE(Math.round(8000 * Math.sin(2 * Math.PI * frequency * index / 16000)), 44 + index * 2);
  return bytes;
}

// Independent teacher-owned synthetic WAVs; no voice synthesis, transcript
// inference, network, recordings or claims of audio/transcript alignment.
export function audioDictationEditorFixture(index = 0) {
  const files = new Map(), copyright = { license: 'CC BY', version: '4.0', author: 'Synthetic QA teacher',
    title: 'Teacher-owned synthetic sound', year: '2026' };
  const audio = (sentence, slow) => {
    const path = `audios/teacher-${index}-${sentence}-${slow ? 'slow' : 'normal'}.wav`;
    files.set(path, wav(220 + index * 80 + sentence * 30 + (slow ? 10 : 0)));
    const result = [{ path, mime: 'audio/wav', copyright: structuredClone(copyright) }];
    if (sentence === 0 && !slow) {
      const alternative = path.replace('.wav', '-encoding2.wav');
      files.set(alternative, wav(270 + index * 80));
      result.push({ path: alternative, mime: 'audio/wav', copyright: { ...structuredClone(copyright), author: 'Second encoding teacher' } });
    }
    return result;
  };
  const metadata = { title: `Teacher ${index} &quot;dictation&quot; & 中文`,
    extraTitle: `Teacher ${index} &quot;dictation&quot; & 中文`, defaultLanguage: 'en', license: 'CC BY', licenseVersion: '4.0',
    authors: [{ name: 'Synthetic QA teacher', role: 'Author' }], changes: [{ date: '15-10-26 12:00:00', author: 'Synthetic QA teacher', log: 'Retain teacher sound and transcripts' }] };
  return { library: 'H5P.Dictation 1.3', metadata, parameters: {
    media: { disableImageZooming: false },
    l10n: defaultTextGroup('l10n'),
    a11y: defaultTextGroup('a11y'),
    taskDescription: '<p>Listen to the same teacher recordings and write their exact words.</p>',
    sentences: [0, 1].map(sentence => ({ description: escapeDictationEditorText(`Speaker ${index}.${sentence} "quoted" & literal &amp; 中文`),
      sample: audio(sentence, false), ...(sentence === 0 ? { sampleAlternative: audio(sentence, true) } : {}),
      text: escapeDictationEditorText(`Speaker ${index} says "energy" & literal &amp; color|colour \\| pipe 中文`) })),
    overallFeedback: [{ from: 0, to: 100, feedback: escapeDictationEditorText(`Teacher ${index} "feedback" & literal &amp; 中文`) }],
    behaviour: { disablePause: false, scoring: { ignorePunctuation: true, zeroMistakeMode: false, typoFactor: '100' },
      textual: { wordSeparator: ' ', overrideRTL: 'auto', autosplit: true }, feedbackPresentation: { customTypoDisplay: false, alternateSolution: 'first' },
      enableRetry: true, enableSolutionsButton: true, enableSolutionOnCheck: false, shuffleSentences: 'never' }
  }, files };
}
import { readFileSync } from 'node:fs';

const semantics = JSON.parse(readFileSync(new URL('../../h5p-libs/H5P.Dictation-1.3/semantics.json', import.meta.url), 'utf8'));
const defaultTextGroup = name => Object.fromEntries(semantics.find(field => field.name === name).fields.map(field => [field.name, field.default]));

