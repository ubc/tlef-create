import { describe, expect, jest, test } from '@jest/globals';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import Question from '../../models/Question.js';
import llmService from '../../services/llmService.js';
import { questionAuthoringStrategies } from '../../services/questionAuthoringStrategies.js';
import { formatContentForDatabase } from '../../services/questionContentService.js';
import { IFRAME_TEXT_TYPE, IFRAME_TEXT_LIBRARY } from '../../services/iframeTextContracts.js';
import { getH5PTypeAdapter } from '../../config/h5pTypeAdapterRegistry.js';
import { buildNativeH5PDocument, createH5PPackage } from '../../services/h5pExportService.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { authoringActivityCapabilities } from '../../services/authoring/authoringActivityCapabilities.js';
import { generateStudioActivity, proposeStudioQuestionPlan } from '../../services/h5pStudioAIService.js';
import { structuredActivityQuestionBlocks, structuredActivityAnswerBlocks, isNonGradedStructuredActivity } from '../../services/structuredTextExport.js';
import { renderMarkdownQuestion } from '../../services/markdownExportService.js';
import { createPDFExport } from '../../services/pdfExportService.js';
import { saveNativeH5PDocument } from '../../services/h5pEditorService.js';
import { buildIFrameTextDocument } from '../../services/iframeTextDocumentService.js';

const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012', questionId = '507f1f77bcf86cd799439013';
const body = 'Lumen readings compare reflection with transmission.\n中文 Café 🧠\nLiteral <script>alert(1)</script> and https://example.test remain text.\nEND OF COMPLETE READING';
const draft = { questionText: 'Read the complete explanation.', content: { readingText: body }, explanation: 'Compare the two source-grounded processes.' };
const verdict = { contentIsValid: true, answerIsCorrect: true, rubricIsAppropriate: true,
  feedbackIsConsistent: true, followsInstructorRequest: true, evidenceIsSufficient: true, issues: [], calculations: [] };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const question = () => ({ ...structuredClone(draft), type: IFRAME_TEXT_TYPE, _id: questionId, createdBy: owner, quiz: quizId, difficulty: 'easy', correctAnswer: null });
const quiz = format => ({ _id: quizId, createdBy: owner, name: 'Lumen reading', questions: [question()], settings: { targetFormat: format } });

describe('IFrame Embed normal workflow integration (offline model transport)', () => {
  test('dedicated prompt retains complete evidence, objective, history and instructor constraints', async () => {
    const prompt = await llmService.buildExpertPrompt('Compare the processes.', IFRAME_TEXT_TYPE,
      [{ content: 'EVIDENCE MARKER', source: 'Source.pdf', score: 0.9 }], 'easy', 'Course',
      [{ type: 'discussion', questionText: 'PRIOR TASK', explanation: 'PRIOR NOTES' }], 'REQUEST MARKER', 'single', 2, 2, 'OVERRIDE MARKER');
    for (const marker of ['Compare the processes.', 'EVIDENCE MARKER', 'Source.pdf', 'PRIOR TASK', 'PRIOR NOTES', 'REQUEST MARKER', 'OVERRIDE MARKER', 'readingText']) expect(prompt).toContain(marker);
    expect(questionAuthoringStrategies.resolve(IFRAME_TEXT_TYPE).id).toBe('grounded-iframe-reading-v1');
  });

  test.each(['generateQuestionStreaming', 'generateQuestion'])('%s independently reviews the complete body before returning a persistable draft', async method => {
    const reviewInputs = [];
    const create = jest.spyOn(llmService, 'createLLMForConfig').mockImplementation(() => ({
      sendMessage: async () => ({ content: JSON.stringify(draft), model: 'offline', usage: {} })
    }));
    const complete = jest.spyOn(llmService, 'streamCompletion').mockImplementation(async options => {
      if (options.jsonSchema?.name === 'question_semantic_review') {
        reviewInputs.push(JSON.stringify(options));
        return { content: JSON.stringify(verdict), model: 'offline' };
      }
      return { content: JSON.stringify(draft), model: 'offline' };
    });
    try {
      const result = await llmService[method]({ learningObjective: null, questionType: IFRAME_TEXT_TYPE,
        customPrompt: 'Use this course evidence.', relevantContent: [{ content: 'Lumen evidence', metadata: { source: 'Lumen.txt' } }],
        llmConfig: { provider: 'ollama', model: 'offline', endpoint: 'http://invalid.test' } });
      expect(result.success).toBe(true);
      expect(result.questionData.content).toEqual(draft.content);
      expect(result.questionData.correctAnswer).toBeNull();
      expect(complete).toHaveBeenCalledWith(expect.objectContaining({
        jsonSchema: expect.objectContaining({ name: 'iframe_text_draft' })
      }), ...(method === 'generateQuestionStreaming' ? [null] : []));
      expect(reviewInputs).toHaveLength(1);
      expect(reviewInputs[0]).toContain('END OF COMPLETE READING');
      expect(result.questionData.qualityReview || result.questionData.generationMetadata.qualityReview).toBe('ai-semantic-reviewed');
    } finally { create.mockRestore(); complete.mockRestore(); }
  });

  test('Question persistence normalizes full Unicode text, derives no answer, and reopens without schema defaults leaking', async () => {
    const parsed = questionAuthoringStrategies.resolve(IFRAME_TEXT_TYPE).validateNormalize({ responseContent: JSON.stringify({
      ...draft, content: { readingText: `  ${body.replace('Café', 'Cafe\u0301')}  ` }
    }) });
    const model = new Question({ ...question(), ...parsed, content: formatContentForDatabase(parsed, IFRAME_TEXT_TYPE), correctAnswer: 'stale' });
    await model.validate();
    const reopened = Question.hydrate(model.toObject());
    await reopened.validate();
    expect(reopened.toJSON().content).toEqual({ readingText: body });
    expect(reopened.correctAnswer).toBeNull();
    reopened.content.readingText = '\uD800';
    await expect(reopened.validate()).rejects.toThrow('content');
  });

  test('availability and grading match actual compatible containers', () => {
    expect(getH5PTypeAdapter(IFRAME_TEXT_TYPE)).toMatchObject({ mainLibrary: IFRAME_TEXT_LIBRARY, graded: false, aiEnabled: true,
      containers: ['column', 'interactive-book', 'standalone', 'mixed-activity'] });
    for (const container of ['column', 'interactive-book', 'standalone', 'mixed-activity'])
      expect(authoringActivityCapabilities.resolve({ questionType: IFRAME_TEXT_TYPE, container }).available).toBe(true);
    for (const container of ['question-set', 'course-presentation'])
      expect(authoringActivityCapabilities.resolve({ questionType: IFRAME_TEXT_TYPE, container }).available).toBe(false);
    expect(getStudioCatalog().types.find(type => type.library === IFRAME_TEXT_LIBRARY)).toMatchObject({ mode: 'generate' });
    expect(isNonGradedStructuredActivity(IFRAME_TEXT_TYPE)).toBe(true);
  });

  test.each(['standalone', 'column', 'interactive-book'])('%s package includes complete exact TXT bytes at the native scalar source', async format => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'iframe-workflow-'));
    try {
      const source = quiz(format), document = await buildNativeH5PDocument(source);
      expect(document.library).toBe(format === 'standalone' ? IFRAME_TEXT_LIBRARY : format === 'column' ? 'H5P.Column 1.18' : 'H5P.InteractiveBook 1.11');
      expect(document.packaging.textAssets).toHaveLength(1);
      const asset = document.packaging.textAssets[0];
      expect(asset.bytes.equals(Buffer.from(`\uFEFF${body}`, 'utf8'))).toBe(true);
      expect(asset.sha256).toBe(sha(asset.bytes));
      expect(JSON.stringify(document.parameters)).toContain(asset.path);
      const filename = path.join(directory, 'reading.h5p');
      await createH5PPackage(source, filename, { document });
      const zip = new AdmZip(filename);
      expect(zip.getEntry(`content/${asset.path}`).getData().equals(asset.bytes)).toBe(true);
      expect(JSON.parse(zip.readAsText('content/content.json'))).toEqual(document.parameters);
      expect(zip.getEntry('H5P.IFrameEmbed-1.0/iframe-embed.js')).not.toBeNull();
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });

  test('incompatible Question Set fails before silently omitting the reading', async () => {
    await expect(buildNativeH5PDocument(quiz('question-set'))).rejects.toMatchObject({ code: 'INCOMPATIBLE_H5P_CONTAINER' });
  });

  test('the public native saver rejects a portable or explicitly empty typed manifest before content allocation', async () => {
    const editor = { saveOrUpdateContentReturnMetaData: jest.fn() };
    const portable = buildIFrameTextDocument({ content: draft.content });
    for (const document of [portable, { ...portable, packaging: { ...portable.packaging, textAssets: [] } },
      { ...portable, packaging: { textAssets: undefined } }]) {
      await expect(saveNativeH5PDocument(editor, document, {})).rejects.toMatchObject({ code: 'IFRAME_TEXT_DOCUMENT' });
    }
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });

  test('print and Markdown keep the complete inert body and learning notes without inventing a graded answer', () => {
    expect(structuredActivityQuestionBlocks(question())[0].lines).toEqual([body]);
    expect(JSON.stringify(structuredActivityAnswerBlocks(question()))).not.toContain('stale');
    const markdown = renderMarkdownQuestion(question(), 0, 'combined');
    expect(markdown).toContain('END OF COMPLETE READING');
    expect(markdown).toContain('Compare the two source');
    expect(markdown).not.toContain('<script>');
    expect(markdown).toContain('&lt;script&gt;');
  });

  test('actual PDF export preserves CJK, literal code, the complete final line and ungraded notes', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'iframe-pdf-'));
    try {
      const filename = path.join(directory, 'reading.pdf');
      await createPDFExport(quiz('standalone'), filename, 'combined');
      const pdf = await getDocument({ data: new Uint8Array(await fs.readFile(filename)), useSystemFonts: false }).promise;
      let text = '';
      try {
        for (let page = 1; page <= pdf.numPages; page++) text += (await (await pdf.getPage(page)).getTextContent()).items.map(item => item.str).join(' ');
      } finally { await pdf.destroy(); }
      expect(text).toContain('中文'); expect(text).toContain('<script>alert(1)</script>');
      expect(text).toContain('END OF COMPLETE READING'); expect(text).toContain('Compare the two source');
      expect(text).toContain('ungraded'); expect(text).not.toContain('Correct answer:');
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });

  test('legacy Quick and collection planning stop before model use because permanent text-file save requires AI chat', async () => {
    const complete = jest.fn();
    await expect(generateStudioActivity({ library: IFRAME_TEXT_LIBRARY, instructions: 'Create the complete course reading.', complete }))
      .rejects.toMatchObject({ code: 'H5P_AI_AUTHORING_REQUIRED' });
    await expect(proposeStudioQuestionPlan({ library: 'H5P.Column 1.18', kind: 'collection', selectedQuestionTypes: [IFRAME_TEXT_TYPE],
      instructions: 'Create the complete course reading.', complete })).rejects.toMatchObject({ code: 'H5P_AI_AUTHORING_REQUIRED' });
    expect(complete).not.toHaveBeenCalled();
  });
});
