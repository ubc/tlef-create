import { beforeEach, expect, jest, test } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { verifyH5PPreviewToken } from '../../utils/h5pPreviewToken.js';

const owner = '507f1f77bcf86cd799439011';
const quizId = '507f1f77bcf86cd799439012';
const findOne = jest.fn();
const buildDocument = jest.fn();
const renderNative = jest.fn();
const renderLegacy = jest.fn();
const renderMixed = jest.fn();
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: { findOne } }));
jest.unstable_mockModule('../../services/h5pExportService.js', () => ({ buildNativeH5PDocument: buildDocument }));
jest.unstable_mockModule('../../services/h5pNativePreviewService.js', () => ({ renderNativeH5PPreview: renderNative, renderMixedActivityPreview: renderMixed }));
jest.unstable_mockModule('../../services/h5pLegacyPreviewService.js', () => ({ renderLegacyH5PPreview: renderLegacy }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (req, _res, next) => { req.user = { id: owner }; next(); } }));
jest.unstable_mockModule('../../middleware/validator.js', () => ({ validateQuizId: (_req, _res, next) => next() }));
const { default: router } = await import('../../controllers/h5pPreviewController.js');
const app = express();
app.use((req, _res, next) => { req.user = { id: owner }; next(); });
app.use(router);

function fixture(type, settings = { targetFormat: 'standalone' }, extraQuestions = []) {
  const source = { _id: quizId, name: 'Text activity', settings, learningObjectives: [],
    questions: [{ _id: '507f1f77bcf86cd799439013', type, questionText: 'Practice the terms.' }, ...extraQuestions] };
  const quiz = { ...source, toObject: () => source };
  const query = { populate: jest.fn() };
  query.populate.mockReturnValueOnce(query).mockResolvedValueOnce(quiz);
  findOne.mockReturnValue(query);
  return source;
}
beforeEach(() => {
  jest.clearAllMocks();
  buildDocument.mockResolvedValue({ library: 'H5P.FindTheWords 1.4' });
  renderNative.mockResolvedValue('<html><body id="native">Native text player</body></html>');
  renderLegacy.mockResolvedValue('<html><body id="legacy">Existing players</body></html>');
  renderMixed.mockReturnValue('<html><body id="mixed">Isolated players</body></html>');
});

test.each(['find-the-words', 'advanced-blanks', 'flashcards'])('%s Standalone preview uses the canonical export document and official native player', async type => {
  const source = fixture(type);
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=standalone`);
  expect(response.status).toBe(200);
  expect(findOne).toHaveBeenCalledWith({ _id: quizId, createdBy: owner });
  expect(buildDocument).toHaveBeenCalledWith(source, { containerMode: 'standalone' });
  expect(renderNative).toHaveBeenCalledWith({ library: 'H5P.FindTheWords 1.4' }, { contentId: `text-${quizId}`, mediaUrls: {} });
  expect(renderLegacy).not.toHaveBeenCalled();
});
test.each(['column', 'interactive-book', 'question-set'])('%s refuses standalone text activities before silently rendering or omitting them', async containerMode => {
  fixture('find-the-words');
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=${containerMode}`);
  expect(response.status).toBe(400);
  expect(response.text).toContain('Choose a compatible layout');
  expect(buildDocument).not.toHaveBeenCalled(); expect(renderLegacy).not.toHaveBeenCalled();
});
test('a multi-activity Standalone preview renders only the selected activity', async () => {
  const second = { _id: '507f1f77bcf86cd799439014', type: 'flashcards' };
  const source = fixture('find-the-words', undefined, [second]);
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=standalone&questionId=${second._id}`);
  expect(response.status).toBe(200);
  expect(buildDocument).toHaveBeenCalledWith({ ...source, questions: [second] }, { containerMode: 'standalone' });
  expect(renderMixed).not.toHaveBeenCalled();
});
test('Mixed Activity uses signed isolated native players with complete child xAPI support', async () => {
  const source = fixture('find-the-words', { targetFormat: 'mixed-activity' }, [{ _id: '507f1f77bcf86cd799439014', type: 'game-map' }]);
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity`);
  expect(response.status).toBe(200);
  const { items } = renderMixed.mock.calls[0][0];
  expect(items).toHaveLength(2);
  items.forEach((item, index) => {
    const url = new URL(item.url, 'http://localhost');
    const questionId = source.questions[index]._id;
    expect(url.pathname).toBe(`/api/create/h5p-preview/quiz/${quizId}/render-item/${questionId}`);
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { userId: owner, quizId, questionId })).not.toBeNull();
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { quizId, questionId: 'unrelated-question' })).toBeNull();
  });
  expect(renderLegacy).not.toHaveBeenCalled();
  expect(renderNative).not.toHaveBeenCalled();
});
test('Mixed Activity learning-objective filtering limits its signed child players to the selected objective', async () => {
  const objectiveId = '507f1f77bcf86cd799439015';
  const source = fixture('cornell-notes', { targetFormat: 'mixed-activity' }, [{ _id: '507f1f77bcf86cd799439014', type: 'game-map', learningObjective: { _id: objectiveId } }]);
  source.learningObjectives.push({ _id: objectiveId });
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity&lo=${objectiveId}`);
  expect(response.status).toBe(200);
  expect(renderMixed.mock.calls[0][0].items).toHaveLength(1);
  expect(renderMixed.mock.calls[0][0].items[0].scored).toBe(true);
  expect(renderMixed.mock.calls[0][0].items[0].url).toContain(`/render-item/${source.questions[1]._id}?`);
});

test.each(['structure-strip', 'cornell-notes', 'information-wall', 'personality-quiz', 'advent-calendar', 'impressive-presentation', 'kewar-code'])('%s remains non-graded inside Mixed Activity previews', async type => {
  fixture(type, { targetFormat: 'mixed-activity' }, [{ _id: '507f1f77bcf86cd799439014', type: 'game-map' }]);
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity`);
  expect(response.status).toBe(200);
  expect(renderMixed.mock.calls[0][0].items.map(item => item.scored)).toEqual([false, true]);
});

test.each(['speak-the-words', 'speak-the-words-set'])('%s Standalone delegates microphone without removing the opaque sandbox', async type => {
  fixture(type);
  buildDocument.mockResolvedValue({ library: type === 'speak-the-words' ? 'H5P.SpeakTheWords 1.5' : 'H5P.SpeakTheWordsSet 1.3' });
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=standalone`);
  expect(response.status).toBe(200);
  expect(response.headers['permissions-policy']).toBe('camera=(), microphone=*');
  expect(response.headers['content-security-policy']).toContain('sandbox allow-scripts;');
  expect(response.headers['content-security-policy']).not.toContain('allow-same-origin');
});

test.each(['h5p-summary', 'questionnaire', 'timeline', 'chart', 'course-presentation', 'drag-and-drop', 'image-hotspots'].flatMap(type => ['column', 'interactive-book'].map(format => [type, format])))('%s %s preview uses the canonical native container', async (type, format) => {
  const source = fixture(type, { targetFormat: format });
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=${format}`);
  expect(response.status).toBe(200);
  expect(buildDocument).toHaveBeenCalledWith(source, { containerMode: format });
  expect(renderNative).toHaveBeenCalledTimes(1);
  expect(renderLegacy).not.toHaveBeenCalled();
  expect(response.headers['permissions-policy']).toBe('camera=(), microphone=()');
});
test.each(['standalone', 'question-set'])('Text Drag and Drop %s preview uses its complete canonical native document without device grants', async format => {
  const source = fixture('drag-and-drop', { targetFormat: format });
  buildDocument.mockResolvedValue({ library: format === 'standalone' ? 'H5P.DragQuestion 1.14' : 'H5P.QuestionSet 1.20' });
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=${format}`);
  expect(response.status).toBe(200); expect(buildDocument).toHaveBeenCalledWith(source, { containerMode: format });
  expect(renderNative).toHaveBeenCalledTimes(1); expect(renderLegacy).not.toHaveBeenCalled();
  expect(response.headers['content-security-policy']).not.toContain('allow-same-origin');
  expect(response.headers['permissions-policy']).toBe('camera=(), microphone=()');
});
test('Mixed Text Drag and Drop retains scoring beside a non-graded Audio Recorder', async () => {
  fixture('drag-and-drop', { targetFormat: 'mixed-activity' }, [{ _id: '507f1f77bcf86cd799439014', type: 'audio-recorder' }]);
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity`);
  expect(response.status).toBe(200); expect(renderMixed.mock.calls[0][0].items.map(item => item.scored)).toEqual([true, false]);
  expect(renderMixed.mock.calls[0][0].items.map(item => item.microphone)).toEqual([false, true]);
  expect(renderMixed.mock.calls[0][0].items.map(item => item.recording)).toEqual([false, true]);
});
test.each(['h5p-summary', 'questionnaire', 'timeline', 'chart', 'course-presentation', 'arithmetic-quiz', 'image-hotspots', 'image-juxtaposition', 'image-pair'])('%s cannot bypass the official Question Set allowlist', async type => {
  fixture(type);
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=question-set`);
  expect(response.status).toBe(400);
  expect(buildDocument).not.toHaveBeenCalled();
});

test('Image Pair Standalone uses the canonical native document in an opaque sandbox without device grants', async () => {
  const source = fixture('image-pair');
  buildDocument.mockResolvedValue({ library: 'H5P.ImagePair 1.4' });
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=standalone`);
  expect(response.status).toBe(200);
  expect(buildDocument).toHaveBeenCalledWith(source, { containerMode: 'standalone' });
  expect(renderNative).toHaveBeenCalledWith({ library: 'H5P.ImagePair 1.4' }, { contentId: `text-${quizId}`, mediaUrls: {} });
  expect(renderLegacy).not.toHaveBeenCalled();
  expect(response.headers['permissions-policy']).toBe('camera=(), microphone=()');
  expect(response.headers['content-security-policy']).toContain('sandbox allow-scripts;');
  expect(response.headers['content-security-policy']).not.toContain('allow-same-origin');
});
test.each(['column', 'interactive-book'])('Image Pair refuses unsupported %s before native rendering', async format => {
  fixture('image-pair');
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=${format}`);
  expect(response.status).toBe(400); expect(buildDocument).not.toHaveBeenCalled();
  expect(renderNative).not.toHaveBeenCalled(); expect(renderLegacy).not.toHaveBeenCalled();
});
test('Mixed Image Pair keeps both pair games and Memory scored despite their null authored keys and signs distinct players', async () => {
  const source = fixture('image-pair', { targetFormat: 'mixed-activity' }, [
    { _id: '507f1f77bcf86cd799439014', type: 'image-pair', correctAnswer: null },
    { _id: '507f1f77bcf86cd799439015', type: 'memory-game', correctAnswer: null }
  ]);
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity`);
  expect(response.status).toBe(200);
  const items = renderMixed.mock.calls[0][0].items;
  expect(items.map(item => item.scored)).toEqual([true, true, true]);
  expect(items.map(item => item.microphone)).toEqual([false, false, false]);
  expect(items.map(item => item.recording)).toEqual([false, false, false]);
  items.forEach((item, index) => {
    const url = new URL(item.url, 'http://localhost');
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { userId: owner, quizId,
      questionId: source.questions[index]._id })).not.toBeNull();
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { userId: owner, quizId,
      questionId: source.questions[(index + 1) % items.length]._id })).toBeNull();
  });
  expect(response.headers['permissions-policy']).toBe('camera=(), microphone=()');
  expect(response.headers['content-security-policy']).not.toContain('allow-same-origin');
});

test('Juxtaposition Standalone uses its canonical native document inside an opaque sandbox without device grants', async () => {
  const source = fixture('image-juxtaposition');
  buildDocument.mockResolvedValue({ library: 'H5P.ImageJuxtaposition 1.5' });
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=standalone`);
  expect(response.status).toBe(200);
  expect(buildDocument).toHaveBeenCalledWith(source, { containerMode: 'standalone' });
  expect(renderNative).toHaveBeenCalledWith({ library: 'H5P.ImageJuxtaposition 1.5' }, { contentId: `text-${quizId}`, mediaUrls: {} });
  expect(renderLegacy).not.toHaveBeenCalled();
  expect(response.headers['permissions-policy']).toBe('camera=(), microphone=()');
  expect(response.headers['content-security-policy']).toContain('sandbox allow-scripts;');
  expect(response.headers['content-security-policy']).not.toContain('allow-same-origin');
});
test.each(['column', 'interactive-book'])('Juxtaposition rejects unsupported %s before document rendering', async format => {
  fixture('image-juxtaposition');
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=${format}`);
  expect(response.status).toBe(400); expect(buildDocument).not.toHaveBeenCalled();
  expect(renderNative).not.toHaveBeenCalled(); expect(renderLegacy).not.toHaveBeenCalled();
});
test('Mixed Juxtaposition excludes both reading children from grades and signs each identity beside scored Memory', async () => {
  const source = fixture('image-juxtaposition', { targetFormat: 'mixed-activity' }, [
    { _id: '507f1f77bcf86cd799439014', type: 'image-juxtaposition', correctAnswer: null },
    { _id: '507f1f77bcf86cd799439015', type: 'memory-game', correctAnswer: null }
  ]);
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity`);
  expect(response.status).toBe(200);
  const items = renderMixed.mock.calls[0][0].items;
  expect(items.map(item => item.scored)).toEqual([false, false, true]);
  expect(items.map(item => item.microphone)).toEqual([false, false, false]);
  expect(items.map(item => item.recording)).toEqual([false, false, false]);
  items.forEach((item, index) => {
    const url = new URL(item.url, 'http://localhost');
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { userId: owner, quizId,
      questionId: source.questions[index]._id })).not.toBeNull();
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { userId: owner, quizId,
      questionId: source.questions[(index + 1) % items.length]._id })).toBeNull();
  });
  expect(response.headers['permissions-policy']).toBe('camera=(), microphone=()');
  expect(response.headers['content-security-policy']).not.toContain('allow-same-origin');
});

test('Mixed Hotspots has no grade denominator or device grants beside Agamotto and scored Memory', async () => {
  fixture('image-hotspots', { targetFormat: 'mixed-activity' }, [
    { _id: '507f1f77bcf86cd799439014', type: 'agamotto', correctAnswer: null },
    { _id: '507f1f77bcf86cd799439015', type: 'memory-game', correctAnswer: null }
  ]);
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity`);
  expect(response.status).toBe(200);
  const items = renderMixed.mock.calls[0][0].items;
  expect(items.map(item => item.scored)).toEqual([false, false, true]);
  expect(items.map(item => item.microphone)).toEqual([false, false, false]);
  expect(items.map(item => item.recording)).toEqual([false, false, false]);
  expect(response.headers['permissions-policy']).toBe('camera=(), microphone=()');
  expect(response.headers['content-security-policy']).not.toContain('allow-same-origin');
});
test.each(['column', 'interactive-book'])('Arithmetic Quiz rejects %s before rendering a mismatched native child', async format => {
  fixture('arithmetic-quiz');
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=${format}`);
  expect(response.status).toBe(400); expect(buildDocument).not.toHaveBeenCalled();
});
test('Mixed Course Presentation is ungraded while Arithmetic Quiz retains runtime grading despite its stored null key', async () => {
  fixture('course-presentation', { targetFormat: 'mixed-activity' }, [{ _id: '507f1f77bcf86cd799439014', type: 'arithmetic-quiz', correctAnswer: null }]);
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity`);
  expect(response.status).toBe(200);
  expect(renderMixed.mock.calls[0][0].items.map(item => item.scored)).toEqual([false, true]);
  expect(renderMixed.mock.calls[0][0].items.map(item => item.microphone)).toEqual([false, false]);
});
test('Mixed Agamotto reading children are excluded from grading beside a scored Memory Game with the same null stored key', async () => {
  const source = fixture('agamotto', { targetFormat: 'mixed-activity' }, [
    { _id: '507f1f77bcf86cd799439014', type: 'agamotto', correctAnswer: null },
    { _id: '507f1f77bcf86cd799439015', type: 'memory-game', correctAnswer: null }
  ]);
  source.questions[0].correctAnswer = null;
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity`);
  expect(response.status).toBe(200);
  const { items } = renderMixed.mock.calls[0][0];
  expect(items.map(item => item.scored)).toEqual([false, false, true]);
  expect(items.map(item => item.microphone)).toEqual([false, false, false]);
  expect(items.map(item => item.recording)).toEqual([false, false, false]);
  items.forEach((item, index) => {
    const url = new URL(item.url, 'http://localhost');
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { userId: owner, quizId,
      questionId: source.questions[index]._id })).not.toBeNull();
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { userId: owner, quizId,
      questionId: source.questions[(index + 1) % items.length]._id })).toBeNull();
  });
  expect(response.headers['permissions-policy']).toBe('camera=(), microphone=()');
  expect(response.headers['content-security-policy']).not.toContain('allow-same-origin');
});
test('Mixed Audio Recorder is non-graded beside an Arithmetic Quiz and keeps both isolated item identities', async () => {
  const source = fixture('audio-recorder', { targetFormat: 'mixed-activity' }, [{ _id: '507f1f77bcf86cd799439014', type: 'arithmetic-quiz' }]);
  source.questions[0].content = { recordingPrompt: 'Record a source-grounded explanation.' };
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity`);
  expect(response.status).toBe(200);
  expect(renderMixed.mock.calls[0][0].items.map(item => item.scored)).toEqual([false, true]);
  expect(renderMixed.mock.calls[0][0].items[0].url).toContain(`/render-item/${source.questions[0]._id}?`);
  expect(renderMixed.mock.calls[0][0].items.map(item => item.microphone)).toEqual([true, false]);
  expect(renderMixed.mock.calls[0][0].items.map(item => item.recording)).toEqual([true, false]);
  expect(response.headers['permissions-policy']).toBe('camera=(), microphone=*');
});

test.each(['standalone', 'column', 'interactive-book'])('Audio Recorder %s grants its required capture, worker and download policy after native rendering succeeds', async format => {
  fixture('audio-recorder', { targetFormat: format });
  const recorder = { library: 'H5P.AudioRecorder 1.0', params: { title: 'Record a reflection.' } };
  buildDocument.mockResolvedValue(format === 'standalone' ? { library: recorder.library, parameters: recorder.params }
    : { library: format === 'column' ? 'H5P.Column 1.18' : 'H5P.InteractiveBook 1.11', parameters: { content: recorder } });
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=${format}`);
  expect(response.status).toBe(200);
  expect(response.headers['permissions-policy']).toBe('camera=(), microphone=*');
  expect(response.headers['content-security-policy']).toContain('sandbox allow-scripts allow-same-origin allow-downloads;');
  expect(response.headers['content-security-policy']).toContain("worker-src 'self' blob:");
  renderNative.mockRejectedValueOnce(Object.assign(new Error('Unsafe companion'), { status: 400 }));
  fixture('audio-recorder', { targetFormat: format });
  const failed = await request(app).get(`/quiz/${quizId}/render?containerMode=${format}`);
  expect(failed.status).toBe(400);
  expect(failed.headers['content-security-policy']).not.toMatch(/allow-same-origin|allow-downloads|worker-src/);
});

test('Column previews a recorder, narrated Audio and local reading as isolated players when they cannot share a recording frame', async () => {
  const source = fixture('audio-recorder', { targetFormat: 'column' }, [
    { _id: '507f1f77bcf86cd799439014', type: 'audio' },
    { _id: '507f1f77bcf86cd799439015', type: 'iframe-embed' }
  ]);
  renderNative.mockRejectedValueOnce(Object.assign(new Error('Unsafe companion'), { code: 'AUDIO_RECORDER_PREVIEW_UNSAFE' }));
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=column`).expect(200);
  expect(response.text).toContain('Isolated players');
  expect(response.headers['permissions-policy']).toBe('camera=(), microphone=*');
  expect(renderMixed.mock.calls[0][0].items).toEqual([
    expect.objectContaining({ title: 'Activity 1: Audio Recorder', recording: true, microphone: true }),
    expect.objectContaining({ title: 'Activity 2: Audio', recording: false, microphone: false }),
    expect.objectContaining({ title: 'Activity 3: IFrame Embed', recording: false, microphone: false })
  ]);
  for (const [index, item] of renderMixed.mock.calls[0][0].items.entries()) {
    const url = new URL(item.url, 'http://localhost');
    const questionId = source.questions[index]._id;
    expect(url.pathname).toBe(`/api/create/h5p-preview/quiz/${quizId}/render-item/${questionId}`);
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { quizId, userId: owner, questionId })).not.toBeNull();
  }
});
test.each(['questionnaire', 'timeline', 'chart'])('%s stays non-graded beside scored H5P Summary in Mixed', async type => {
  fixture(type, { targetFormat: 'mixed-activity' }, [{ _id: '507f1f77bcf86cd799439014', type: 'h5p-summary' }]);
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity`);
  expect(response.status).toBe(200);
  expect(renderMixed.mock.calls[0][0].items.map(item => item.scored)).toEqual([false, true]);
});

test('Mixed Activity grants microphone only to the saved speech roots', async () => {
  fixture('cornell-notes', { targetFormat: 'mixed-activity' }, [{ _id: '507f1f77bcf86cd799439014', type: 'speak-the-words-set' }]);
  const response = await request(app).get(`/quiz/${quizId}/render?containerMode=mixed-activity`);
  expect(response.headers['permissions-policy']).toBe('camera=(), microphone=*');
  expect(renderMixed.mock.calls[0][0].items.map(item => item.microphone)).toEqual([false, true]);
});
