import { expect, test } from '@jest/globals';
import { buildNativeH5PDocument } from '../../services/h5pExportService.js';
import { documentContainsAudioRecorder, prepareAudioRecorderPreviewDocument, generatedPreviewContentSecurityPolicy, generatedPreviewSandbox } from '../../services/h5pAudioRecorderPreviewPolicy.js';
import { renderMixedActivityPreview } from '../../services/h5pNativePreviewService.js';
import { buildTextDragDropNativeParameters } from '../../services/h5pTypeAdapters/textDragDropAdapter.js';
import { TEXT_DRAG_DROP_DEFINITION } from '../../services/textDragDropContracts.js';

const recording = { type: 'audio-recorder', questionText: 'Record an explanation.', content: { recordingPrompt: 'Explain the selected evidence aloud.' } };
const doc = format => buildNativeH5PDocument({ name: 'Recorder', questions: [recording], settings: { targetFormat: format } });

test.each(['standalone', 'column', 'interactive-book'])('%s permits devices only after installed-semantics and recorder text validation', async format => {
  const original = await doc(format); const prepared = prepareAudioRecorderPreviewDocument(original);
  expect(prepared.recording).toBe(true); expect(documentContainsAudioRecorder(prepared.document)).toBe(true);
  expect(generatedPreviewSandbox(true)).toBe('allow-scripts allow-same-origin allow-downloads');
  expect(generatedPreviewContentSecurityPolicy(true)).toContain("worker-src 'self' blob:");
});

test.each(['<img src=x onerror=alert(1)>', '&lt;script&gt;alert(1)&lt;/script&gt;', 'https://example.test', '\uD800'])('recorder labels refuse unsafe/plain-text violations before device privileges: %s', async label => {
  const original = await doc('standalone'); original.parameters.l10n.statusFinishedRecording = label;
  expect(() => prepareAudioRecorderPreviewDocument(original)).toThrow();
});

test('device-enabled composites sanitize executable HTML from legacy companion questions', async () => {
  const original = await buildNativeH5PDocument({ name: 'Safe composite', questions: [recording, { type: 'multiple-choice',
    questionText: '<p>Choose the source fact.<img src=x onerror=alert(1)><script>alert(2)</script></p>',
    content: { options: [{ text: '<strong>Correct</strong>', isCorrect: true }, { text: 'Other', isCorrect: false }] }, correctAnswer: 'Correct' }], settings: { targetFormat: 'column' } });
  // A saved native companion can contain markup rather than the converter's
  // escaped CREATE text. Exercise that actual rendering boundary.
  original.parameters.content[1].content.params.question = '<p>Choose the source fact.<img src=x onerror=alert(1)><script>alert(2)</script></p>';
  original.parameters.content[1].content.params.answers[0].text = '<strong>Correct</strong>';
  const prepared = prepareAudioRecorderPreviewDocument(original);
  expect(original.parameters.content[1].content.params.overallFeedback).toEqual([]);
  expect(prepared.recording).toBe(true);
  const text = JSON.stringify(prepared.document.parameters);
  expect(text).toContain('Choose the source fact'); expect(text).toContain('<strong>Correct</strong>');
  expect(text).not.toMatch(/onerror|<img|<script|alert\(/);
});

test('a recorder cannot grant stable-origin device privileges to an external iframe companion', async () => {
  const original = await doc('column');
  original.parameters.content.push({ content: { library: 'H5P.IFrameEmbed 1.0', params: {
    width: '500px', minWidth: '300px', height: '500px', source: 'javascript:alert(1)', resizeSupported: true
  } } });
  expect(() => prepareAudioRecorderPreviewDocument(original)).toThrow('verified text activities');
});

test.each(['column', 'interactive-book'])('%s supports Documentation Tool text introductions and source reflection fields beside a recorder', async format => {
  const original = await buildNativeH5PDocument({ name: 'Recording and reflection', settings: { targetFormat: format }, questions: [recording,
    { type: 'documentation-tool', questionText: 'Reflect on the source.', content: { title: 'Reflection', pages: [
      { type: 'intro', title: 'Reading', introText: 'Synthetic source explanation.', fields: [{ label: 'Evidence reflection' }] },
      { type: 'export', title: 'Export' }
    ] } }] });
  const prepared = prepareAudioRecorderPreviewDocument(original);
  expect(prepared.recording).toBe(true);
  const text = JSON.stringify(prepared.document.parameters);
  expect(text).toContain('H5P.Text 1.1'); expect(text).toContain('Evidence reflection');
  expect(text).toContain('"inputFieldSize":"3"');
});

test('a recorder chapter can coexist with an actual Question Set assessment chapter in Interactive Book', async () => {
  const original = await buildNativeH5PDocument({ name: 'Recording and assessment', settings: { targetFormat: 'interactive-book' },
    questions: [{ ...recording, _id: 'rec' }, { _id: 'mc', type: 'multiple-choice', questionText: 'Choose the source fact.', content: {
      options: [{ text: 'Fact', isCorrect: true }, { text: 'Other', isCorrect: false }]
    } }], chapters: [
      { title: 'Recording', containerType: 'column', questionIds: ['rec'] },
      { title: 'Check', containerType: 'question-set', questionIds: ['mc'] }
    ] });
  const prepared = prepareAudioRecorderPreviewDocument(original);
  expect(prepared.recording).toBe(true);
  expect(JSON.stringify(prepared.document.parameters)).toContain('H5P.QuestionSet 1.20');
});

test('recorder composites admit verified pure-text drag pairs, while refusing image/background layouts before privileges', async () => {
  const original = await doc('column');
  const params = buildTextDragDropNativeParameters(TEXT_DRAG_DROP_DEFINITION.sample);
  original.parameters.content.push({ content: { library: 'H5P.DragQuestion 1.14', params } });
  expect(prepareAudioRecorderPreviewDocument(original).recording).toBe(true);
  params.question.settings.background = { path: 'images/unverified.png', mime: 'image/png' };
  expect(() => prepareAudioRecorderPreviewDocument(original)).toThrow();
  delete params.question.settings.background;
  params.question.task.elements[1].type = { library: 'H5P.Image 1.1', params: { file: { path: 'images/unverified.png', mime: 'image/png' } } };
  expect(() => prepareAudioRecorderPreviewDocument(original)).toThrow();
});

test('ordinary activities remain opaque, and metadata cannot fabricate a recorder privilege', () => {
  const ordinary = { library: 'H5P.AdvancedText 1.1', parameters: { text: '<p>Reading</p>' } };
  expect(prepareAudioRecorderPreviewDocument(ordinary, new Map())).toEqual({ document: ordinary, recording: false });
  expect(generatedPreviewSandbox(false)).toBe('allow-scripts');
  expect(generatedPreviewContentSecurityPolicy(false)).not.toMatch(/allow-same-origin|allow-downloads|worker-src/);
  const forged = { ...ordinary, parameters: { ...ordinary.parameters, metadata: { library: 'H5P.AudioRecorder 1.0', params: { title: 'Fake' } } } };
  expect(() => prepareAudioRecorderPreviewDocument(forged)).toThrow();
});

test('Mixed Activity keeps non-recorder children opaque and permits only the declared recorder child to capture/download', () => {
  const html = renderMixedActivityPreview({ items: [{ title: 'Recorder', url: '/recorder', recording: true, microphone: true, scored: false }, { title: 'Reading', url: '/reading', scored: false }] });
  const frames = [...html.matchAll(/<iframe[\s\S]*?<\/iframe>/g)].map(match => match[0]);
  expect(frames[0]).toContain('sandbox="allow-scripts allow-same-origin allow-downloads"');
  expect(frames[0]).toContain('allow="camera \'none\'; microphone *"');
  expect(frames[1]).toContain('sandbox="allow-scripts"'); expect(frames[1]).not.toMatch(/microphone|same-origin|downloads/);
});
