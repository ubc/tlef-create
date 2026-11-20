import { createHash } from 'node:crypto';
import { beforeEach, expect, jest, test } from '@jest/globals';
import { memoryGameOwnedFixture } from '../../../../e2e/support/memoryGameFixtures.mjs';
import { verifyH5PMediaToken } from '../../utils/h5pMediaToken.js';

const resolve = jest.fn();
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ resolveMediaActivityVersion: resolve }));
const { materializeMediaQuestions, getMaterializedMediaQuestion, createMediaPreviewURLs } = await import('../../services/h5pMediaMaterialization.js');
const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const firstId = '333333333333333333333333', secondId = '444444444444444444444444';
const firstQuestionId = '555555555555555555555555', secondQuestionId = '666666666666666666666666';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const question = (versionId = firstId, id = firstQuestionId) => ({ _id: id, type: 'memory-game', content: { nativeActivityVersionId: versionId }, questionText: 'Match the saved pairs.' });
function version(id, variant = 'alpha') {
  const source = memoryGameOwnedFixture(variant);
  return { id, digest: (variant === 'alpha' ? 'a' : 'b').repeat(64), library: source.library,
    metadata: source.metadata, parameters: source.params, files: source.images,
    assets: [...source.images].map(([path, bytes]) => ({ path, mime: 'image/png', bytes: bytes.length, sha256: sha(bytes) })) };
}
beforeEach(() => { resolve.mockReset(); });

test('raw fields, forged runnable properties and serialized clones cannot manufacture a materialized question', async () => {
  const raw = { ...question(), nativeDocument: { library: 'H5P.MemoryGame 1.3', params: {} },
    materialized: { params: {} }, content: { ...question().content, params: { cards: [] } } };
  expect(() => getMaterializedMediaQuestion(raw)).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED', status: 422 }));
  resolve.mockResolvedValue(version(firstId));
  const result = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [raw] });
  const trusted = result.quiz.questions[0];
  expect(getMaterializedMediaQuestion(trusted).library).toBe('H5P.MemoryGame 1.3');
  for (const untrusted of [raw, { ...trusted }, structuredClone(trusted), JSON.parse(JSON.stringify(trusted))])
    expect(() => getMaterializedMediaQuestion(untrusted)).toThrow(expect.objectContaining({ code: 'H5P_MEDIA_NOT_MATERIALIZED' }));
});
test('resolves the reference with signed-in owner and Learning Object scope, caching only within this materialization', async () => {
  resolve.mockResolvedValue(version(firstId));
  const quiz = { _id: quizId, createdBy: owner, questions: [question(), question(firstId, secondQuestionId)] };
  const result = await materializeMediaQuestions(quiz);
  expect(resolve).toHaveBeenCalledTimes(1);
  expect(resolve).toHaveBeenCalledWith(firstId, { owner, quizId });
  expect(result.quiz.questions).toHaveLength(2);
  expect(getMaterializedMediaQuestion(result.quiz.questions[0]).subContentId).not.toBe(getMaterializedMediaQuestion(result.quiz.questions[1]).subContentId);
  await materializeMediaQuestions(quiz);
  expect(resolve).toHaveBeenCalledTimes(2);
});
test.each(['owner', 'quizId'])('forwards an explicit %s scope and propagates unavailable owned-version failures', async field => {
  const overrides = { owner, quizId, [field]: '777777777777777777777777' };
  resolve.mockRejectedValue(Object.assign(new Error('The fixed media version is unavailable.'), { code: 'H5P_MEDIA_NOT_FOUND', status: 404 }));
  const raw = question();
  await expect(materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [raw] }, overrides)).rejects.toMatchObject({ code: 'H5P_MEDIA_NOT_FOUND', status: 404 });
  expect(resolve).toHaveBeenCalledWith(firstId, overrides);
  expect(() => getMaterializedMediaQuestion(raw)).toThrow();
});
test('two owned versions sharing all image filenames retain distinct namespaced files and exact PNG bytes', async () => {
  const alpha = version(firstId), beta = version(secondId, 'beta');
  resolve.mockImplementation(async id => id === firstId ? alpha : beta);
  const output = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [question(), question(secondId, secondQuestionId)] });
  expect(resolve).toHaveBeenCalledTimes(2);
  expect(output.assets).toHaveLength(8);
  expect(new Set(output.assets.map(asset => asset.path)).size).toBe(8);
  for (const [index, saved] of [alpha, beta].entries()) {
    const runnable = getMaterializedMediaQuestion(output.quiz.questions[index]);
    expect(runnable.metadata).toEqual(saved.metadata);
    expect(runnable.params.cards).toEqual(saved.parameters.cards.map(card => ({ ...card,
      image: { ...card.image, path: `media/${saved.id}/${card.image.path}` },
      match: { ...card.match, path: `media/${saved.id}/${card.match.path}` } })));
    for (const [sourcePath, bytes] of saved.files) {
      const asset = output.assets.find(asset => asset.path === `media/${saved.id}/${sourcePath}`);
      expect(asset).toMatchObject({ versionId: saved.id, versionDigest: saved.digest, sourcePath,
        questionId: index === 0 ? firstQuestionId : secondQuestionId, mime: 'image/png', sha256: sha(bytes) });
      expect(Buffer.isBuffer(asset.bytes)).toBe(true);
      expect(asset.bytes).toEqual(bytes);
      expect(sha(asset.bytes)).toBe(asset.sha256);
    }
  }
  expect(alpha.files.get('images/card.png')).not.toEqual(beta.files.get('images/card.png'));
  expect(alpha.parameters.cards[0].image.path).toBe('images/card.png');
  expect(beta.parameters.cards[0].image.path).toBe('images/card.png');
});
test('each consumer receives a defensive runnable clone and an opaque independent subContentId', async () => {
  const source = version(firstId); resolve.mockResolvedValue(source);
  const output = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [question()] });
  const first = getMaterializedMediaQuestion(output.quiz.questions[0]);
  first.params.cards[0].image.path = 'forged.png'; first.metadata.license = 'forged';
  const second = getMaterializedMediaQuestion(output.quiz.questions[0]);
  expect(second.params.cards[0].image.path).toBe(`media/${firstId}/images/card.png`);
  expect(second.metadata.license).toBe('CC BY');
  expect(second.subContentId).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  expect(source.parameters.cards[0].image.path).toBe('images/card.png');
});
test('preview URLs point at private source paths and sign every version, question and asset binding', async () => {
  resolve.mockResolvedValue(version(firstId));
  const { assets } = await materializeMediaQuestions({ _id: quizId, createdBy: owner, questions: [question()] });
  const urls = createMediaPreviewURLs({ packaging: { mediaAssets: assets } }, { owner, quizId });
  expect(Object.keys(urls)).toEqual(assets.map(asset => asset.path));
  for (const asset of assets) {
    const url = new URL(urls[asset.path], 'https://synthetic.test');
    expect(url.pathname).toBe(`/api/create/h5p-preview/media-assets/${firstId}/${asset.sourcePath}`);
    const expected = { userId: owner, quizId, questionId: firstQuestionId, versionId: firstId,
      versionDigest: asset.versionDigest, assetPath: asset.sourcePath };
    expect(verifyH5PMediaToken(url.searchParams.get('token'), expected)).toMatchObject(expected);
    expect(verifyH5PMediaToken(url.searchParams.get('token'), { ...expected, questionId: secondQuestionId })).toBeNull();
  }
});
test('ordinary questions pass through without resolving or gaining native-media privileges', async () => {
  const ordinary = { _id: firstQuestionId, type: 'course-presentation', content: { slides: [] } };
  const quiz = { _id: quizId, createdBy: owner, questions: [ordinary] };
  expect(await materializeMediaQuestions(quiz)).toEqual({ quiz, assets: [] });
  expect(resolve).not.toHaveBeenCalled();
  expect(() => getMaterializedMediaQuestion(ordinary)).toThrow();
});
