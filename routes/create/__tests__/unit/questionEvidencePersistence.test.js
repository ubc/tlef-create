import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

const owner = '507f1f77bcf86cd799439011';
const quizId = '507f1f77bcf86cd799439012';
const versionId = '507f1f77bcf86cd799439014';
const savedId = '507f1f77bcf86cd799439015';
const materialIds = ['aaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbb', 'cccccccccccccccccccccccc'];
const resolveActivity = jest.fn(async () => ({ id: versionId, library: 'H5P.ARScavenger 1.4' }));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({
  resolveMediaActivityVersion: resolveActivity,
  resolveMediaTemplate: async () => ({ id: versionId, library: 'H5P.ARScavenger 1.4' })
}));
const { default: llm } = await import('../../services/llmService.js');
const { default: streaming } = await import('../../services/questionStreamingService.js');
const { default: memory } = await import('../../services/questionMemoryService.js');
const { default: sse } = await import('../../services/sseService.js');
const { default: Question } = await import('../../models/Question.js');

// Two PDF pages can rank around another document before the final text source.
// All four chunks reach the model; the last source must also reach persistence.
const evidence = [
  { content: 'Cedar keeps reserve water in a blue tank.', score: 0.99, metadata: {
    materialId: materialIds[0], materialName: 'Cedar.pdf', sourceFile: 'Cedar.pdf', chunkIndex: 1,
    pageNumber: 2, pageStart: 2, pageEnd: 2, sectionTitle: 'Water reserve', sectionId: 'water' } },
  { content: 'Orin records soil moisture. Read literally: 中文 café 🧠; 2 < 3.', score: 0.97, metadata: {
    materialId: materialIds[1], materialName: 'Cedar.docx', sourceFile: 'Cedar.docx', chunkIndex: 0,
    section: 'Soil notes', sectionId: 'soil' } },
  { content: 'Tavi measures the tank level.', score: 0.95, metadata: {
    materialId: materialIds[0], materialName: 'Cedar.pdf', sourceFile: 'Cedar.pdf', chunkIndex: 0,
    pageNumber: 1, pageStart: 1, pageEnd: 1, section: 'Tank level', sectionId: 'tank' } },
  { content: 'Nira measures wind direction.', score: 0.94, metadata: {
    materialId: materialIds[2], materialName: 'Cedar text', sourceFile: 'Cedar.txt', chunkIndex: 0,
    section: 'Wind direction', sectionId: 'wind' } }
];

const referenceFields = chunk => ({
  materialId: chunk.metadata.materialId, materialName: chunk.metadata.materialName,
  sourceFile: chunk.metadata.sourceFile, chunkIndex: chunk.metadata.chunkIndex,
  ...(chunk.metadata.pageNumber === undefined ? {} : { pageNumber: chunk.metadata.pageNumber }),
  ...(chunk.metadata.pageStart === undefined ? {} : { pageStart: chunk.metadata.pageStart }),
  ...(chunk.metadata.pageEnd === undefined ? {} : { pageEnd: chunk.metadata.pageEnd }),
  excerpt: chunk.content, relevanceScore: chunk.score,
  section: chunk.metadata.sectionTitle || chunk.metadata.section, sectionId: chunk.metadata.sectionId
});
const plainRefs = refs => refs.map(ref => ({ ...ref, materialId: String(ref.materialId) }));

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(llm, 'resolveUserLLMConfig').mockResolvedValue({ provider: 'test', model: 'test-model' });
  jest.spyOn(llm, 'questionMatchesPlannedTask').mockReturnValue({ valid: true });
  jest.spyOn(memory, 'reserveIfNovel').mockResolvedValue({ novel: true, noveltyScore: 1, similarity: 0 });
  jest.spyOn(sse, 'streamQuestionProgress').mockImplementation(() => {});
  jest.spyOn(sse, 'streamTextChunk').mockImplementation(() => {});
  jest.spyOn(sse, 'notifyQuestionComplete').mockReturnValue(true);
});
afterEach(() => jest.restoreAllMocks());

describe('source-reference construction shared by generation and revision', () => {
  test.each([['array', evidence], ['retrieval result', { chunks: evidence }]])('%s retains every supplied chunk in retrieval order', (_label, supplied) => {
    expect(streaming.buildSourceReferences(supplied)).toEqual(evidence.map(referenceFields));
  });
  test('retains an explicit caller cap without inventing references to unprovided material', () => {
    expect(streaming.buildSourceReferences(evidence, 3)).toEqual(evidence.slice(0, 3).map(referenceFields));
    expect(streaming.buildSourceReferences(evidence.slice(0, 1))).toEqual([referenceFields(evidence[0])]);
    expect(streaming.buildSourceReferences()).toEqual([]);
  });
  test('keeps the existing bounded excerpt and pageContent/text metadata fallbacks', () => {
    const long = 'x'.repeat(501);
    const refs = streaming.buildSourceReferences([
      { pageContent: long, metadata: { fileName: 'Fallback.pdf', pageStart: 8, pageEnd: 9, chunkIndex: 4 }, score: 0.8 },
      { text: 'Fallback text', metadata: { source: 'lesson.txt', section: 'Fallback section' } }
    ]);
    expect(refs[0]).toMatchObject({ materialName: 'Fallback.pdf', sourceFile: 'Fallback.pdf', chunkIndex: 4,
      pageStart: 8, pageEnd: 9, excerpt: `${'x'.repeat(500)}...`, relevanceScore: 0.8 });
    expect(refs[1]).toMatchObject({ sourceFile: 'lesson.txt', excerpt: 'Fallback text', section: 'Fallback section' });
  });
});

describe('production streaming persistence of complete provided evidence', () => {
  test.each([
    ['iframe-embed', { readingText: evidence.map(chunk => chunk.content).join('\n\n') }, null],
    ['ar-scavenger', { nativeActivityVersionId: versionId }, null],
    ['multiple-choice', { options: [{ text: 'Nira', isCorrect: true }, { text: 'Orin', isCorrect: false }] }, 'Nira']
  ])('%s saves the fourth chunk and all three material identities in the real Question model', async (type, content, correctAnswer) => {
    const generate = jest.spyOn(llm, 'generateQuestionStreaming').mockResolvedValue({ success: true,
      promptUsed: evidence.map(chunk => chunk.content).join('\n\n'), questionData: {
        type, difficulty: 'easy', questionText: 'Read the Cedar evidence and identify who measures wind direction.',
        explanation: 'The selected text identifies Nira.', content, correctAnswer
      } });
    const save = jest.spyOn(Question.prototype, 'save').mockImplementation(async function() {
      await this.validate(); return this;
    });
    const saved = await streaming.generateQuestionWithStreaming({
      quizId, questionId: 'question-evidence', userId: owner, sessionId: 'synthetic-evidence-session',
      learningObjective: null, relevantContent: evidence,
      questionConfig: { questionType: type, customPrompt: 'Use every supplied Cedar source.', maxGenerationAttempts: 1,
        ...(type === 'ar-scavenger' ? { nativeTemplateVersionId: versionId } : {}) },
      generationContext: { jobId: '507f1f77bcf86cd799439016', savedQuestionId: savedId,
        requestId: 'stable-evidence-request', order: 0, assertActive: async () => {} }
    });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0][0].relevantContent).toBe(evidence);
    expect(save).toHaveBeenCalledTimes(1);
    const metadata = saved.toObject().generationMetadata;
    expect(metadata.sourceReferences).toHaveLength(4);
    expect(plainRefs(metadata.sourceReferences)).toMatchObject(evidence.map(referenceFields));
    expect(metadata.sourceReferences[3].excerpt).toBe('Nira measures wind direction.');
    expect(metadata.generatedFrom.map(String)).toEqual(evidence.map(chunk => chunk.metadata.materialId));
    expect([...new Set(metadata.generatedFrom.map(String))]).toEqual(materialIds);
    expect(metadata.generationPrompt).toContain(metadata.sourceReferences[3].excerpt);
    expect(String(saved._id)).toBe(savedId);
    expect(sse.notifyQuestionComplete).toHaveBeenCalledWith('synthetic-evidence-session', 'question-evidence',
      expect.objectContaining({ _id: saved._id, type, staged: true }));
  });
});
