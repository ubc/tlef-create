import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { describe, expect, jest, test } from '@jest/globals';
import Question from '../../models/Question.js';
import { AUDIO_RECORDER_TYPE, AUDIO_RECORDER_DEFINITION as definition, normalizeAudioRecorderContent,
  audioRecorderContentSchema, audioRecorderQuestionSchema, isAudioRecorderType } from '../../services/audioRecorderContracts.js';
import { questionAuthoringStrategies } from '../../services/questionAuthoringStrategies.js';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { buildNativeH5PDocument, convertQuestionToH5P, createH5PPackage } from '../../services/h5pExportService.js';
import { projectNativeAudioRecorder, assertAudioRecorderNativeParameters } from '../../services/h5pTypeAdapters/audioRecorderAdapter.js';
import { generateStudioActivity, validateStudioQuestionPlan } from '../../services/h5pStudioAIService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { studioAuthoringStrategies } from '../../services/studioAuthoringStrategies.js';
import { normalizeStudioParameters, studioMediaPaths } from '../../services/h5pStudioSemantics.js';
import { authoringActivityCapabilities } from '../../services/authoring/authoringActivityCapabilities.js';
import { blueprintTypeConstraints } from '../../services/blueprintTypeConstraints.js';
import { reviewQuestionSemantics } from '../../services/questionSemanticReview.js';
import llmService from '../../services/llmService.js';

const fixture = () => ({ _id: '507f1f77bcf86cd799439014', type: AUDIO_RECORDER_TYPE, questionText: 'Record a source-grounded explanation.',
  content: structuredClone(definition.sample), explanation: 'Supports a spoken explanation of the selected course evidence.' });
const verdict = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true, feedbackIsConsistent: true,
  followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };

describe('Audio Recorder prompt authoring', () => {
  test('normal generation and persisted/hydrated Questions preserve the prompt and evidence while deriving a null key', async () => {
    const strategy = questionAuthoringStrategies.resolve(AUDIO_RECORDER_TYPE), { _id, type, ...input } = fixture();
    const parsed = strategy.validateNormalize({ responseContent: JSON.stringify(input), questionType: type });
    const model = new Question({ ...parsed, type, correctAnswer: 'stale', quiz: '507f1f77bcf86cd799439011', createdBy: '507f1f77bcf86cd799439012', difficulty: 'easy',
      generationMetadata: { sourceReferences: [{ materialId: '507f1f77bcf86cd799439013', materialName: 'Synthetic course.pdf', sourceFile: 'Synthetic course.pdf',
        chunkIndex: 1, pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'Explain how the source process works.', relevanceScore: 0.91, section: 'Process', sectionId: 'process' }] } });
    await model.validate(); const restored = Question.hydrate(model.toObject()); await restored.validate();
    expect(restored.toJSON().content).toEqual(input.content); expect(restored.toJSON().correctAnswer).toBeNull();
    expect(restored.toJSON().generationMetadata.sourceReferences[0]).toMatchObject({ materialId: expect.anything(), materialName: 'Synthetic course.pdf', sourceFile: 'Synthetic course.pdf',
      chunkIndex: 1, pageNumber: 2, pageStart: 2, pageEnd: 2, excerpt: 'Explain how the source process works.', relevanceScore: 0.91, section: 'Process', sectionId: 'process' });
    const native = convertQuestionToH5P(restored);
    expect(native.library).toBe(definition.library); expect(native.params.title).toBe(input.content.recordingPrompt);
    expect(studioMediaPaths(native.params)).toEqual([]); expect(projectNativeAudioRecorder(native.params)).toEqual(input.content);
    expect(normalizeStudioParameters(native.library, native.params, getStudioCatalog().libraries)).toEqual(native.params);
  });
  test('the actual production prompt emits the full outer schema and preserves instructor/evidence/history constraints', async () => {
    const prompt = await llmService.buildExpertPrompt('Explain the process.', AUDIO_RECORDER_TYPE, [{ content: 'EXACT EVIDENCE', source: 'Source.pdf', score: 0.9 }],
      'easy', 'Course', [{ type: 'discussion', questionText: 'PRIOR TASK', explanation: 'PRIOR EXPLANATION' }], 'REQUEST MARKER', 'single', 2, 2, 'OVERRIDE MARKER');
    for (const marker of ['Explain the process.', 'EXACT EVIDENCE', 'Source.pdf', '[discussion] PRIOR TASK', 'PRIOR EXPLANATION', 'REQUEST MARKER', 'OVERRIDE MARKER']) expect(prompt).toContain(marker);
    expect(JSON.parse(prompt.split('FULL RESPONSE JSON SCHEMA (applies to the entire response, not just content):\n')[1].split('\n')[0])).toEqual(audioRecorderQuestionSchema());
    expect(audioRecorderQuestionSchema().required).toEqual(['questionText', 'content', 'explanation']);
    expect(audioRecorderContentSchema().properties.recordingPrompt).toEqual({ type: 'string', minLength: 1, maxLength: 2000 });
    expect(prompt).toContain('Do not flatten'); expect(prompt).not.toContain('effectively assesses');
    const strategy = questionAuthoringStrategies.resolve(AUDIO_RECORDER_TYPE), content = definition.sample;
    for (const invalid of [content, { params: content }, { content }, { questionText: 'Task', content }, { content, explanation: 'Grounded.' },
      { questionText: 'Task', content, explanation: 'Grounded.', correctAnswer: 'fixed answer' }])
      expect(() => strategy.validateNormalize({ responseContent: JSON.stringify(invalid), questionType: AUDIO_RECORDER_TYPE })).toThrow(expect.objectContaining({ code: 'QUESTION_INVALID_RESPONSE' }));
  });
  test.each([
    { recordingPrompt: '' }, { recordingPrompt: 42 }, { recordingPrompt: 'a'.repeat(2001) }, { recordingPrompt: '\uD800' },
    { recordingPrompt: '<audio src="invented.wav">' }, { recordingPrompt: 'Read https://example.test' },
    { duration: 60 }, { timeLimit: 60 }, { inputLanguage: 'en-US' }, { acceptedAnswers: ['expected phrase'] },
    { autoGrade: true }, { audio: { path: 'invented.wav' } }, { fileFormat: 'mp3' }, { sampleRate: 44100 }
  ])('rejects invalid prompt or unsupported recording/media setting %j', update => {
    expect(() => normalizeAudioRecorderContent({ ...definition.sample, ...update })).toThrow();
  });
  test('Unicode/plain-text recording tasks and native entity encoding roundtrip without authored markup', () => {
    const content = { recordingPrompt: '  Explain energy & motion.\nCafe\u0301与课程🧠  ' };
    const normalized = normalizeAudioRecorderContent(content), native = convertQuestionToH5P({ type: AUDIO_RECORDER_TYPE, content });
    expect(projectNativeAudioRecorder(native.params)).toEqual(normalized);
    expect(normalized.recordingPrompt).toBe('Explain energy & motion.\nCafé与课程🧠');
    expect(() => assertAudioRecorderNativeParameters({ title: 'Record.', l10n: { statusReadyToRecord: '&lt;img src=x onerror=alert(1)&gt;' } })).toThrow('plain text');
    expect(() => assertAudioRecorderNativeParameters({ title: 'Record.', l10n: { statusReadyToRecord: 'javascript&#58;alert(1)' } })).toThrow('plain text');
  });
  test('new and existing Question schema validates task/explanation independently of the HTTP boundary', async () => {
    for (const update of [{ questionText: '<img src=x>' }, { questionText: 'Read https://example.test' }, { questionText: '\uD800' },
      { explanation: '<audio src=x>' }, { explanation: 'Read https://example.test' }, { explanation: '\uD800' }, { explanation: 'a'.repeat(5001) }]) {
      const model = new Question({ ...fixture(), ...update, quiz: '507f1f77bcf86cd799439011', createdBy: '507f1f77bcf86cd799439012', difficulty: 'easy' });
      await expect(model.validate()).rejects.toThrow('content');
    }
  });
  test('native compact generation maps only its task description and preserves every saved localization label', async () => {
    const complete = jest.fn(async () => ({ content: JSON.stringify({ title: 'Recording', params: definition.sample }) }));
    const generated = await generateStudioActivity({ library: definition.library, instructions: 'Create a source-grounded recording task.', complete });
    expect(complete).toHaveBeenCalledTimes(1); expect(generated.provenance.strategyId).toBe('audio-recorder-native-recording-v1');
    const saved = generated.document.parameters; expect(Object.keys(saved)).toEqual(['title', 'l10n']); expect(projectNativeAudioRecorder(saved)).toEqual(definition.sample);
    saved.l10n.recordAnswer = 'Begin recording'; saved.l10n.statusReadyToRecord = 'Press Record & explain the process.';
    const template = { library: definition.library, params: { params: structuredClone(saved) } }, original = structuredClone(template);
    const edited = await generateStudioActivity({ library: definition.library, instructions: 'Preserve the prompt and every interface label.', template, templateContentId: 'owned-recorder-template',
      complete: async () => ({ content: JSON.stringify({ title: 'Preserved recording', params: saved }) }) });
    expect(template).toEqual(original); expect(projectNativeAudioRecorder(edited.document.parameters)).toEqual(definition.sample);
    expect(edited.document.parameters.l10n.recordAnswer).toBe('Begin recording');
    expect(edited.document.parameters).toEqual(normalizeStudioParameters(definition.library, saved, getStudioCatalog().libraries));
    expect(projectNativeAudioRecorder({ title: edited.document.parameters.l10n.statusReadyToRecord })).toEqual({ recordingPrompt: saved.l10n.statusReadyToRecord });
  });
  test('a blank saved native recorder may gain a task without inventing unsupported recording settings', async () => {
    const generated = await generateStudioActivity({ library: definition.library, instructions: 'Add the source-grounded recording task.', template: { library: definition.library, params: { params: {} } },
      complete: async () => ({ content: JSON.stringify({ title: 'Recording', params: { title: definition.sample.recordingPrompt } }) }) });
    expect(projectNativeAudioRecorder(generated.document.parameters)).toEqual(definition.sample);
  });
  test.each([
    { title: '<img src=x onerror=alert(1)>' }, { title: '&lt;img src=x&gt;' }, { title: 'Record.', duration: 60 },
    { title: 'Record.', l10n: { statusReadyToRecord: '<b>Record</b>' } }, { title: 'Record.', l10n: { inventedSetting: 'yes' } },
    { title: 'Record.', l10n: { recordAnswer: 42 } }, { title: 'Record.', l10n: { recordAnswer: '\uD800' } }
  ])('refuses an unsafe or unsupported native template before any model call %j', async params => {
    const complete = jest.fn();
    await expect(generateStudioActivity({ library: definition.library, instructions: 'Preserve the source-grounded prompt.', template: { library: definition.library, params: { params } }, complete }))
      .rejects.toMatchObject({ code: 'H5P_AI_INPUT' }); expect(complete).not.toHaveBeenCalled();
  });
  test('native availability includes its actual FontIcons dependency before generation', () => {
    const catalog = getStudioCatalog(), libraries = new Map(catalog.libraries); libraries.delete('H5P.FontIcons 1.0');
    expect(() => studioAuthoringStrategies.resolve(definition.library).buildContract({ library: definition.library, libraries })).toThrow('runtime is unavailable');
  });
  test('catalog, blueprint and native collection plans expose only actual allowed container capabilities', () => {
    expect(getH5PTypeAdapter(AUDIO_RECORDER_TYPE)).toMatchObject({ aiEnabled: true, containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'] });
    expect(authoringActivityCapabilities.resolve({ questionType: AUDIO_RECORDER_TYPE, container: 'column' })).toMatchObject({ available: true });
    expect(authoringActivityCapabilities.resolve({ library: definition.library })).toMatchObject({ available: true, strategyId: 'audio-recorder-native-recording-v1' });
    expect(blueprintTypeConstraints({ targetFormat: 'column', approach: 'support' }).types).toContain(AUDIO_RECORDER_TYPE);
    for (const parent of ['H5P.Column 1.18', 'H5P.Column 1.20', 'H5P.InteractiveBook 1.11'])
      expect(validateStudioQuestionPlan(parent, [{ questionType: AUDIO_RECORDER_TYPE, count: 1 }])[0].library).toBe(definition.library);
    expect(() => validateStudioQuestionPlan('H5P.QuestionSet 1.20', [{ questionType: AUDIO_RECORDER_TYPE, count: 1 }])).toThrow();
    expect(isAudioRecorderType('speak-the-words')).toBe(false);
  });
  test('actual standalone/Column/Book packages include complete recorder runtime assets and no authored audio files', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-audio-recorder-'));
    try {
      for (const format of ['standalone', 'column', 'interactive-book']) {
        const quiz = { name: 'Recording QA', questions: [fixture()], settings: { targetFormat: format } }, document = await buildNativeH5PDocument(quiz);
        expect(document.library).toBe(format === 'standalone' ? definition.library : format === 'column' ? 'H5P.Column 1.18' : 'H5P.InteractiveBook 1.11');
        const target = path.join(directory, `${format}.h5p`); await createH5PPackage(quiz, target, { document });
        const archive = new AdmZip(target); expect(JSON.parse(archive.readAsText('content/content.json'))).toEqual(document.parameters);
        for (const dependency of document.metadata.preloadedDependencies) {
          const dir = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`, descriptor = JSON.parse(archive.readAsText(`${dir}/library.json`));
          for (const asset of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])]) expect(archive.getEntry(`${dir}/${asset.path}`)).not.toBeNull();
        }
        expect(archive.getEntry('H5P.AudioRecorder-1.0/dist/h5p-audio-recorder.js')).not.toBeNull();
        expect(archive.getEntries().filter(entry => entry.entryName.startsWith('content/') && /\.(?:wav|mp3|ogg|webm)$/i.test(entry.entryName))).toEqual([]);
      }
      await expect(buildNativeH5PDocument({ questions: [fixture()], settings: { targetFormat: 'question-set' } })).rejects.toMatchObject({ code: 'INCOMPATIBLE_H5P_CONTAINER' });
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });
  test.each([AUDIO_RECORDER_TYPE, definition.library])('%s semantic review distinguishes local learner recording from ASR/autograding and rejects unsupported claims', async questionType => {
    const complete = jest.fn(async () => ({ content: JSON.stringify(verdict) }));
    await reviewQuestionSemantics(fixture(), { questionType, relevantContent: [{ content: 'The course describes the process.' }], complete });
    expect(complete.mock.calls[0][0].prompt).toContain(definition.review);
    await expect(reviewQuestionSemantics({ ...fixture(), questionText: 'Record and receive an automatic correctness grade.' }, { questionType,
      complete: async () => ({ content: JSON.stringify({ ...verdict, followsInstructorRequest: false, issues: ['The recorder does not grade or transcribe.'] }) }) }))
      .rejects.toMatchObject({ code: 'QUESTION_QUALITY_REVIEW', qualityFailureReason: 'INSTRUCTION_MISMATCH' });
  });
});
