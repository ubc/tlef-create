import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { describe, expect, jest, test } from '@jest/globals';
import Question from '../../models/Question.js';
import { SPEECH_ACTIVITY_TYPES, SPEECH_ACTIVITY_DEFINITIONS, SPEECH_INPUT_LANGUAGES, SPEECH_REVIEW_GUIDANCE,
  normalizeSpeechActivityContent, deriveSpeechActivityAnswer, speechActivityContentSchema, speechAnswerMatchKey } from '../../services/speechActivityContracts.js';
import { questionAuthoringStrategies } from '../../services/questionAuthoringStrategies.js';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { convertQuestionToH5P, buildNativeH5PDocument, createH5PPackage } from '../../services/h5pExportService.js';
import { studioAuthoringStrategies } from '../../services/studioAuthoringStrategies.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { studioMediaPaths, normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { projectNativeSpeechActivity } from '../../services/h5pTypeAdapters/speechActivityAdapters.js';
import { blueprintTypeConstraints } from '../../services/blueprintTypeConstraints.js';

const fixture = type => ({ type, questionText: 'Which process converts light energy into stored chemical energy?',
  content: structuredClone(SPEECH_ACTIVITY_DEFINITIONS[type].sample), explanation: 'Photosynthesis stores light energy as chemical energy.' });
const withoutIds = value => Array.isArray(value) ? value.map(withoutIds) : value && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'subContentId').map(([key, child]) => [key, withoutIds(child)])) : value;
const compact = question => question.type === 'speak-the-words' ? { question: question.questionText, ...question.content } : question.content;

describe('source-grounded speech activity authoring', () => {
  test.each(SPEECH_ACTIVITY_TYPES)('%s has strict AI, persistence, native and grading contracts', async type => {
    const input = fixture(type), definition = SPEECH_ACTIVITY_DEFINITIONS[type];
    const { type: _type, ...response } = input;
    const strategy = questionAuthoringStrategies.resolve(type);
    const draft = strategy.validateNormalize({ responseContent: JSON.stringify(response), questionType: type });
    expect(strategy.id).toBe(`${type}-speech-v1`);
    expect(strategy.prompt()).toContain(SPEECH_REVIEW_GUIDANCE);
    expect(getH5PTypeAdapter(type)).toMatchObject({ aiEnabled: true, containers: ['standalone', 'mixed-activity'], semanticReviewGuidance: SPEECH_REVIEW_GUIDANCE });
    const model = new Question({ ...draft, type, correctAnswer: 'stale answer', quiz: '507f1f77bcf86cd799439011', createdBy: '507f1f77bcf86cd799439012', difficulty: 'easy',
      generationMetadata: { sourceReferences: [{ materialId: '507f1f77bcf86cd799439013', materialName: 'Synthetic source.pdf', sourceFile: 'Synthetic source.pdf',
        chunkIndex: 2, pageNumber: 3, pageStart: 3, pageEnd: 3, excerpt: 'Photosynthesis stores light energy.', relevanceScore: 0.9, section: 'Plant energy', sectionId: 'plant-energy' }] } });
    await model.validate();
    const restored = Question.hydrate(model.toObject()); await restored.validate();
    expect(restored.toJSON().content).toEqual(input.content);
    expect(restored.correctAnswer).toEqual(type === 'speak-the-words' ? ['photosynthesis'] : [['photosynthesis']]);
    expect(restored.toJSON().generationMetadata.sourceReferences[0]).toMatchObject({ materialName: 'Synthetic source.pdf', sourceFile: 'Synthetic source.pdf',
      chunkIndex: 2, pageNumber: 3, pageStart: 3, pageEnd: 3, excerpt: 'Photosynthesis stores light energy.', relevanceScore: 0.9, section: 'Plant energy', sectionId: 'plant-energy' });
    const native = convertQuestionToH5P(restored);
    expect(native.library).toBe(definition.library);
    expect(studioMediaPaths(native.params)).toEqual([]);
    expect(() => normalizeStudioParameters(native.library, native.params, getStudioCatalog().libraries)).not.toThrow();
    expect(normalizeSpeechActivityContent(type, projectNativeSpeechActivity(type, native.params))).toEqual(input.content);
    for (const targetFormat of ['column', 'interactive-book', 'question-set']) {
      await expect(buildNativeH5PDocument({ questions: [input], settings: { targetFormat } })).rejects.toMatchObject({ code: 'INCOMPATIBLE_H5P_CONTAINER' });
    }
    expect(blueprintTypeConstraints({ targetFormat: 'standalone', approach: 'assess' }).types).toContain(type);
  });

  test.each(SPEECH_ACTIVITY_TYPES)('%s compact native AI produces real media-free native parameters', async type => {
    const input = fixture(type), definition = SPEECH_ACTIVITY_DEFINITIONS[type];
    const complete = jest.fn(async () => ({ content: JSON.stringify({ title: 'Spoken course task', params: compact(input) }), model: 'fixture' }));
    const result = await generateStudioActivity({ library: definition.library, instructions: 'Create source-grounded spoken-response tasks.', complete });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(result.provenance.strategyId).toBe(`${type}-native-speech-v1`);
    expect(studioMediaPaths(result.document.parameters)).toEqual([]);
    expect(projectNativeSpeechActivity(type, result.document.parameters)).toEqual(input.content);
    if (type === 'speak-the-words-set') {
      expect(result.document.parameters.questions[0]).toMatchObject({ library: 'H5P.SpeakTheWords 1.5', params: { question: input.content.speechQuestions[0].question } });
      expect(result.document.parameters.overallFeedback).toEqual([{ from: 0, to: 100, feedback: '' }]);
    } else expect(result.document.parameters.question).toBe(input.questionText);
  });

  test.each(SPEECH_ACTIVITY_TYPES)('%s template editing preserves native text, languages, feedback and order', async type => {
    const saved = convertQuestionToH5P(fixture(type));
    if (type === 'speak-the-words') { saved.params.l10n.speakLabel = 'Say your answer'; saved.params.incorrectAnswerText = 'Review this task and try again.'; }
    else { saved.params.introduction = { showIntroPage: true, introductionTitle: 'Speak about plant energy', introductionText: 'Answer each course question aloud.' }; }
    const template = { library: saved.library, params: { params: structuredClone(saved.params) } }, source = structuredClone(template);
    const complete = jest.fn(async () => ({ content: JSON.stringify({ title: 'Preserved spoken task', params: saved.params }), model: 'fixture' }));
    const result = await generateStudioActivity({ library: saved.library, instructions: 'Preserve all unrequested native text and language.', template, templateContentId: 'owned-speech-template', complete });
    expect(template).toEqual(source);
    expect(complete.mock.calls[0][0].jsonSchema).toBeNull();
    expect(withoutIds(result.document.parameters)).toEqual(withoutIds(saved.params));
  });

  test.each(SPEECH_ACTIVITY_TYPES)('%s standalone package includes native children and every declared asset', async type => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'create-speech-'));
    try {
      const quiz = { name: 'Speech QA', settings: { targetFormat: 'standalone' }, questions: [fixture(type)] };
      const document = await buildNativeH5PDocument(quiz), target = path.join(directory, 'speech.h5p');
      await createH5PPackage(quiz, target, { document });
      const archive = new AdmZip(target);
      expect(JSON.parse(archive.readAsText('content/content.json'))).toEqual(document.parameters);
      expect(archive.getEntry('H5P.SpeakTheWords-1.5/dist/h5p-speak-the-words.js')).not.toBeNull();
      for (const dependency of document.metadata.preloadedDependencies) {
        const dir = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`;
        const descriptor = JSON.parse(archive.readAsText(`${dir}/library.json`));
        for (const asset of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])]) expect(archive.getEntry(`${dir}/${asset.path}`)).not.toBeNull();
      }
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });

  test('Set alternatives stay grouped and default language is explicit', () => {
    const normalized = normalizeSpeechActivityContent('speak-the-words-set', { speechQuestions: [
      { question: 'Name the stored resource.', acceptedAnswers: ['energy', 'chemical energy'] },
      { question: 'Name the product.', acceptedAnswers: ['sugar', 'glucose'], inputLanguage: 'en-CA' }
    ] });
    expect(normalized.speechQuestions[0].inputLanguage).toBe('en-US');
    expect(deriveSpeechActivityAnswer('speak-the-words-set', normalized)).toEqual([['energy', 'chemical energy'], ['sugar', 'glucose']]);
  });
  test('period/case normalization exactly matches the installed runtime and entity text remains literal', async () => {
    const params = convertQuestionToH5P({ type: 'speak-the-words', questionText: 'Name the paired concepts.', content: { acceptedAnswers: ['energy & matter'], inputLanguage: 'en-US' } }).params;
    expect(projectNativeSpeechActivity('speak-the-words', params).acceptedAnswers).toEqual(['energy & matter']);
    expect(speechAnswerMatchKey(' Sun. ')).toBe(speechAnswerMatchKey('sun'));
    const source = await fs.readFile(new URL('../../h5p-libs/H5P.SpeakTheWords-1.5/dist/h5p-speak-the-words.js', import.meta.url), 'utf8');
    expect(source).toContain('e.replace(/\\./g,"").trim().toLowerCase()');
  });
  test('exact schemas use installed languages and actual count/text bounds', () => {
    expect(SPEECH_INPUT_LANGUAGES).toHaveLength(122);
    expect(SPEECH_INPUT_LANGUAGES).toEqual(expect.arrayContaining(['en-US', 'en-CA', 'cmn-Hans-CN']));
    expect(speechActivityContentSchema('speak-the-words').properties.acceptedAnswers).toMatchObject({ minItems: 1, maxItems: 6, items: { maxLength: 160 } });
    expect(speechActivityContentSchema('speak-the-words-set').properties.speechQuestions).toMatchObject({ minItems: 1, maxItems: 8 });
  });
  test.each([
    { acceptedAnswers: [] }, { acceptedAnswers: ['Sun', 'sun.'] }, { acceptedAnswers: ['...'] }, { acceptedAnswers: ['???'] },
    { acceptedAnswers: ['sun\nstar'] }, { acceptedAnswers: ['a'.repeat(161)] }, { acceptedAnswers: ['sun'], inputLanguage: 'invented-LANG' },
    { acceptedAnswers: ['sun'], image: { path: 'invented.png' } }, { acceptedAnswers: ['<p>sun</p>'] }, { acceptedAnswers: ['sun'], inputLanguage: false }
  ])('rejects malformed single spoken alternatives %j', content => {
    expect(() => normalizeSpeechActivityContent('speak-the-words', content)).toThrow();
  });
  test('rejects untrusted executable children/media and missing source task text', () => {
    const strategy = studioAuthoringStrategies.resolve('H5P.SpeakTheWordsSet 1.3');
    expect(() => strategy.prepareParameters({ parameters: { questions: [{ library: 'H5P.MultiChoice 1.16' }] } })).toThrow();
    expect(() => strategy.prepareParameters({ parameters: { speechQuestions: [{ question: 'Task', acceptedAnswers: ['sun'], inputLanguage: 'en-US', audio: 'file' }] } })).toThrow();
    const single = studioAuthoringStrategies.resolve('H5P.SpeakTheWords 1.5');
    expect(() => single.prepareParameters({ parameters: { acceptedAnswers: ['sun'], inputLanguage: 'en-US' } })).toThrow();
    const normal = questionAuthoringStrategies.resolve('speak-the-words');
    expect(() => normal.validateNormalize({ responseContent: JSON.stringify({ ...fixture('speak-the-words'), type: undefined, correctAnswer: ['wrong'] }) })).toThrow('invalid question');
  });
  test('Set supports eight requested children and repairs missing inert result feedback', async () => {
    const content = { speechQuestions: Array.from({ length: 8 }, (_, index) => ({ question: `Name concept ${index + 1}.`, acceptedAnswers: ['energy'], inputLanguage: 'en-US' })) };
    const complete = jest.fn(async () => ({ content: JSON.stringify({ title: 'Eight spoken tasks', params: content }) }));
    const result = await generateStudioActivity({ library: 'H5P.SpeakTheWordsSet 1.3', instructions: 'Create exactly eight spoken tasks.', complete });
    expect(result.document.parameters.questions).toHaveLength(8);
    expect(complete.mock.calls[0][0].prompt).not.toContain('at most 5 questions/slides/cards');
    const params = structuredClone(result.document.parameters); delete params.overallFeedback;
    expect(normalizeStudioParameters(result.document.library, params, getStudioCatalog().libraries).overallFeedback).toEqual([{ from: 0, to: 100, feedback: '' }]);
  });
});
