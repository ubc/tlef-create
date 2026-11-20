import { afterAll, afterEach, expect, jest, test } from '@jest/globals';
import { iframeTextNoveltyText } from '../../services/iframeTextContracts.js';
import { audioNarrationNoveltyText } from '../../services/audioNarrationContracts.js';

const priorSkip = process.env.RAG_SKIP_AUTO_INIT;
process.env.RAG_SKIP_AUTO_INIT = 'true';
// These application modules share ESM cycles; initialize one graph before
// reading its dependent modules in Jest's VM module loader.
const { createQuestionBatchWork } = await import('../../services/questionBatchGeneration.js');
const { default: Question } = await import('../../models/Question.js');
const { default: coursePrompts } = await import('../../services/coursePromptService.js');
const { default: streaming } = await import('../../services/questionStreamingService.js');
const { default: memory } = await import('../../services/questionMemoryService.js');
const { default: sse } = await import('../../services/sseService.js');
afterEach(() => jest.restoreAllMocks());
afterAll(() => { if (priorSkip === undefined) delete process.env.RAG_SKIP_AUTO_INIT; else process.env.RAG_SKIP_AUTO_INIT = priorSkip; });

const owner = '1'.repeat(24), quizId = '2'.repeat(24), oldId = '3'.repeat(24), savedId = '4'.repeat(24);
const bodyA = 'Lumen instruments follow a defined observation schedule. The talva measures wind direction at sunrise. '
  + 'The merin records temperature at noon. The sorin logs rainfall at sunset. Faren means ready, vesten means wait, '
  + 'and lumet means stop. These fictional terms keep functions, times and readiness meanings distinct. 中文 Café 🌱 END_OF_COMPLETE_READING';
const bodyB = 'Wetland food chains connect producers, grazers and predators. Algae absorb sunlight during photosynthesis. '
  + 'Small snails consume plant growth while herons hunt fish beside shallow channels. Decomposers release nutrients '
  + 'from fallen leaves. Seasonal floods redistribute sediments across riverbanks and create fresh habitats for aquatic organisms.';
const reading = (task, body = bodyA) => ({ _id: oldId, type: 'iframe-embed', questionText: task,
  content: { readingText: body }, explanation: 'Synthetic learning notes.' });

async function batch({ existing = [reading('Read the complete explanation.')], candidate = reading('Read the complete explanation.'),
  mode = 'append' } = {}) {
  const query = { select: jest.fn(), sort: jest.fn(), lean: jest.fn(async () => structuredClone(existing)) };
  query.select.mockReturnValue(query); query.sort.mockReturnValue(query);
  const find = jest.spyOn(Question, 'find').mockReturnValue(query);
  jest.spyOn(coursePrompts, 'buildCoursePromptInstructions').mockResolvedValue({ prompt: '' });
  for (const method of ['notifyBatchStarted', 'emitError', 'notifyQuestionComplete']) jest.spyOn(sse, method).mockImplementation(() => {});
  // Exercise real lexical scoring and reservation, with semantic transport
  // explicitly disabled. No model, embedding, persistence or external I/O.
  jest.spyOn(memory, 'findMostSemanticallySimilarQuestion').mockResolvedValue(null);
  let captured, novelty;
  jest.spyOn(streaming, 'generateQuestionWithStreaming').mockImplementation(async ({ questionConfig, sessionId, questionId }) => {
    captured = questionConfig;
    novelty = await memory.reserveIfNovel({ sessionId, questionId, candidate: iframeTextNoveltyText(candidate),
      existingQuestions: questionConfig.duplicateCheckQuestions });
    if (!novelty.novel) throw Object.assign(new Error('Synthetic duplicate reading.'), { code: 'QUESTION_DUPLICATE_DETECTED' });
    return { success: true, questionData: structuredClone(candidate) };
  });
  const job = { _id: '5'.repeat(24), sessionId: 'isolated-iframe-history', baseQuestionIds: existing.map(q => q._id),
    items: [{ index: 0, questionId: 'candidate-reading', status: 'queued', savedQuestionId: savedId }] };
  const updateItem = async (index, patch) => Object.assign(job.items[index], patch);
  const work = createQuestionBatchWork({ quiz: { _id: quizId, folder: 'synthetic-course', learningObjectives: [],
    settings: { targetFormat: 'column' } }, questionConfigs: [{ questionType: 'iframe-embed',
    customPrompt: 'Use only the synthetic stated lesson facts.', useCustomPromptOnly: true }],
    readiness: { processedMaterialIds: [] }, userId: owner, mode });
  await work({ job, assertActive: async () => {}, updateItem, signal: new AbortController().signal });
  return { captured, novelty, query, find, job };
}

test('real batch history selects and projects complete reading before lossy memory records; Audio and legacy stems stay unchanged', async () => {
  const iframe = reading('Read the complete explanation.');
  const audio = { _id: '6'.repeat(24), type: 'audio', questionText: 'Listen to the recap.',
    content: { narrationText: 'This audio uses an AI-generated voice.\n\nThe synthetic listening recap is saved.' } };
  const legacy = { _id: '7'.repeat(24), type: 'multiple-choice', questionText: 'Which source process applies?' };
  const f = await batch({ existing: [iframe, audio, legacy], candidate: reading('Read another source.', bodyB) });
  expect(f.query.select).toHaveBeenCalledWith(expect.stringContaining('content.readingText'));
  expect(f.query.select).toHaveBeenCalledWith(expect.stringContaining('content.narrationText'));
  expect(f.captured.duplicateCheckQuestions).toEqual([
    { id: oldId, questionText: iframeTextNoveltyText(iframe) },
    { id: audio._id, questionText: audioNarrationNoveltyText(audio) },
    { id: legacy._id, questionText: legacy.questionText }
  ]);
  expect(f.captured.previousQuestions[0].questionText).toContain('中文 Café 🌱 END_OF_COMPLETE_READING');
  expect(f.captured.duplicateCheckQuestions[0].questionText).toContain(bodyA);
  expect(iframe.content.readingText).toBe(bodyA);
});

test('identical saved body with a changed short task is rejected by real memory scoring in the batch path', async () => {
  const f = await batch({ existing: [reading('Read the complete explanation.')],
    candidate: reading('Study this course resource before continuing.') });
  expect(f.novelty.novel).toBe(false); expect(f.novelty.lexicalSimilarity).toBeGreaterThanOrEqual(0.76);
  expect(f.job.items[0]).toMatchObject({ status: 'failed', code: 'QUESTION_DUPLICATE_DETECTED' });
});

test('different substantive body with the same generic reading task remains novel', async () => {
  const f = await batch({ existing: [reading('Read the complete explanation.')],
    candidate: reading('Read the complete explanation.', bodyB) });
  expect(f.novelty.novel).toBe(true); expect(f.novelty.lexicalSimilarity).toBeLessThan(0.76);
  expect(f.job.items[0].status).toBe('ready');
});

test('intentional replacement keeps its existing empty-history contract', async () => {
  const f = await batch({ mode: 'replace' });
  expect(f.captured.previousQuestions).toEqual([]); expect(f.captured.duplicateCheckQuestions).toEqual([]);
  expect(f.novelty.novel).toBe(true); expect(f.job.items[0].status).toBe('ready');
});
