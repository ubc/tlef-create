import { afterEach, describe, expect, jest, test } from '@jest/globals';
import Question from '../../models/Question.js';
import Quiz from '../../models/Quiz.js';
import { normalizeIFrameTextContent } from '../../services/iframeTextContracts.js';
import { buildIFrameTextAsset } from '../../services/iframeTextDocumentService.js';
import { createIFrameTextPreviewAssetResolver, createIFrameTextPreviewToken } from '../../services/iframeTextPreviewAssets.js';

const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const questionId = '333333333333333333333333', now = 1800000000000;
const body = 'Read the complete saved reading.\n中文 café 🧠; 2 < 3; <script>inert</script>.\nFINAL LINE';
const claims = () => ({ userId: owner, quizId, questionId, contentId: `text-${quizId}`,
  fileSHA256: buildIFrameTextAsset({ readingText: body }, { questionId }).sha256 });
const persisted = () => new Question({ _id: questionId, quiz: quizId, createdBy: owner, type: 'iframe-embed',
  difficulty: 'easy', questionText: 'Read every line.', content: { readingText: body }, correctAnswer: null }).toObject();
const selected = value => value && ({ _id: value._id, type: value.type, content: value.content });
afterEach(() => jest.restoreAllMocks());

// Use the actual Mongoose Query and hydrated Question model; override only its
// DB execution so this test needs no MongoDB. A non-lean query reproduces the
// real nested getter shape that caused the actual signed TXT request to fail.
function queryFixture() {
  let stored = persisted(), published = true;
  const queries = [], actualFindOne = Question.findOne.bind(Question);
  const exists = jest.spyOn(Quiz, 'exists').mockImplementation(async filter => published
    && filter._id === quizId && filter.createdBy === owner && filter.questions === questionId);
  const find = jest.spyOn(Question, 'findOne').mockImplementation(filter => {
    const query = actualFindOne(filter);
    query.exec = jest.fn(async () => {
      if (!stored) return null;
      const projection = selected(stored);
      return query.mongooseOptions().lean ? projection : Question.hydrate(projection, query.projection());
    });
    queries.push(query); return query;
  });
  const snapshots = jest.fn(async () => []);
  return { queries, exists, find, snapshots,
    resolve: createIFrameTextPreviewAssetResolver({ readSnapshots: snapshots }),
    setStored(value) { stored = value; }, setPublished(value) { published = value; } };
}

describe('default owned IFrame TXT publication read', () => {
  test('actual hydrated nested content fails strict fields while its persisted plain content passes unchanged', () => {
    const raw = persisted(), hydrated = Question.hydrate(selected(raw), { type: 1, content: 1 });
    expect(Object.entries(hydrated.content).some(([key, value]) => key === 'front' && value === undefined)).toBe(true);
    expect(() => normalizeIFrameTextContent(hydrated.content)).toThrow('IFrame Embed accepts only the complete plain reading text.');
    expect(normalizeIFrameTextContent(raw.content)).toEqual({ readingText: body });
    expect(normalizeIFrameTextContent(hydrated.toObject().content)).toEqual({ readingText: body });
  });

  test('default resolver applies lean to the real projected query and serves exact canonical BOM bytes', async () => {
    const value = queryFixture(), token = createIFrameTextPreviewToken(claims(), { now });
    const asset = await value.resolve(token, claims(), { now });
    expect(asset.bytes).toEqual(Buffer.from('\ufeff' + body));
    expect(asset.mime).toBe('text/plain; charset=utf-8'); expect(asset.sha256).toBe(claims().fileSHA256);
    expect(value.exists).toHaveBeenCalledWith({ _id: quizId, createdBy: owner, questions: questionId });
    expect(value.find).toHaveBeenCalledWith({ _id: questionId, quiz: quizId, createdBy: owner, type: 'iframe-embed' });
    expect(value.queries).toHaveLength(1); expect(value.queries[0].projection()).toEqual({ type: 1, content: 1 });
    expect(value.queries[0].mongooseOptions().lean).toBe(true); expect(value.queries[0].exec).toHaveBeenCalledTimes(1);
    expect(value.exists.mock.invocationCallOrder[0]).toBeLessThan(value.find.mock.invocationCallOrder[0]);
    expect(value.snapshots).not.toHaveBeenCalled();
  });

  test('missing owned publication stops before Question lookup and cannot serve a formerly matching body', async () => {
    const value = queryFixture(); value.setPublished(false);
    await expect(value.resolve(createIFrameTextPreviewToken(claims(), { now }), claims(), { now })).rejects.toMatchObject({ status: 404 });
    expect(value.find).not.toHaveBeenCalled(); expect(value.snapshots).toHaveBeenCalledTimes(1);
  });

  test.each(['edited', 'deleted', 'noncanonical', 'unrelated stored field', 'wrong type', 'wrong identity'])('%s still fails the exact saved-byte contract after lean projection', async mode => {
    const value = queryFixture(), raw = persisted();
    if (mode === 'edited') raw.content.readingText = 'Changed reading.';
    if (mode === 'noncanonical') raw.content.readingText = ' ' + body;
    if (mode === 'unrelated stored field') raw.content.front = 'Unexpected native configuration';
    if (mode === 'wrong type') raw.type = 'summary';
    if (mode === 'wrong identity') raw._id = '444444444444444444444444';
    value.setStored(mode === 'deleted' ? null : raw);
    await expect(value.resolve(createIFrameTextPreviewToken(claims(), { now }), claims(), { now })).rejects.toMatchObject({ status: 404 });
    expect(value.queries[0].mongooseOptions().lean).toBe(true);
  });

  test('invalid or expired scope still fails before any publication or saved-question read', async () => {
    const value = queryFixture(), token = createIFrameTextPreviewToken(claims(), { now });
    await expect(value.resolve(token, { contentId: `mixed-${questionId}` }, { now })).rejects.toMatchObject({ status: 403 });
    await expect(value.resolve(token, claims(), { now: now + 300000 })).rejects.toMatchObject({ status: 403 });
    expect(value.exists).not.toHaveBeenCalled(); expect(value.find).not.toHaveBeenCalled(); expect(value.snapshots).not.toHaveBeenCalled();
  });

  test('owned Canvas Mixed snapshot remains valid with a real hydrated Quiz and exact historical body', async () => {
    const value = queryFixture(); value.setPublished(false);
    const historical = persisted(), hydratedQuiz = new Quiz({ _id: quizId, createdBy: owner,
      exports: [{ canvasExport: { mixedActivitySnapshot: { questions: [historical] } } }] });
    const findQuiz = jest.spyOn(Quiz, 'findOne').mockReturnValue({ select: async () => hydratedQuiz });
    const resolve = createIFrameTextPreviewAssetResolver(), token = createIFrameTextPreviewToken(claims(), { now });
    expect((await resolve(token, claims(), { now })).bytes).toEqual(Buffer.from('\ufeff' + body));
    expect(findQuiz).toHaveBeenCalledWith({ _id: quizId, createdBy: owner });
    expect(value.find).not.toHaveBeenCalled();
    hydratedQuiz.exports[0].canvasExport.mixedActivitySnapshot.questions[0].content.readingText = 'Altered historical body';
    await expect(resolve(token, claims(), { now })).rejects.toMatchObject({ status: 404 });
  });
});
