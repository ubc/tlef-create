import { expect, jest, test } from '@jest/globals';
import { memoryGameOwnedFixture } from '../../../../e2e/support/memoryGameFixtures.mjs';

const resolve = jest.fn();
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ resolveMediaActivityVersion: resolve }));
const { materializeMediaQuestions, getMaterializedMediaQuestion } = await import('../../services/h5pMediaMaterialization.js');

test('private owned-version materialization namespaces media without rewriting matching attribution or child metadata paths', async () => {
  const fixture = memoryGameOwnedFixture('alpha');
  const parameters = fixture.params, image = parameters.cards[0].image;
  image.copyright = { license: 'CC BY', path: image.path, nested: [{ path: image.path }] };
  parameters.metadata = { title: 'Opaque teacher data', path: image.path, extra: { path: image.path } };
  const before = structuredClone(parameters);
  const id = '333333333333333333333333', owner = '111111111111111111111111', quizId = '222222222222222222222222';
  const source = { id, digest: 'a'.repeat(64), library: fixture.library, metadata: fixture.metadata,
    parameters, files: fixture.images, assets: [...fixture.images.keys()].map(path => ({ path, mime: 'image/png' })) };
  resolve.mockResolvedValue(source);
  const result = await materializeMediaQuestions({ _id: quizId, createdBy: owner,
    questions: [{ _id: '555555555555555555555555', type: 'memory-game', content: { nativeActivityVersionId: id } }] });
  const runnable = getMaterializedMediaQuestion(result.quiz.questions[0]);
  expect(resolve).toHaveBeenCalledWith(id, { owner, quizId });
  expect(runnable.params.cards[0].image.path).toBe(`media/${id}/${image.path}`);
  expect(runnable.params.cards[0].image.copyright).toEqual(image.copyright);
  expect(runnable.params.metadata).toEqual(parameters.metadata);
  expect(result.assets.map(asset => asset.path)).toEqual(source.assets.map(asset => `media/${id}/${asset.path}`));
  expect(parameters).toEqual(before);
  runnable.params.cards[0].image.copyright.nested[0].path = 'consumer change';
  expect(getMaterializedMediaQuestion(result.quiz.questions[0]).params.cards[0].image.copyright).toEqual(image.copyright);
  expect(parameters).toEqual(before);
});
