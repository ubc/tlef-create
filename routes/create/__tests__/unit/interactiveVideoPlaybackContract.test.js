import { expect, test } from '@jest/globals';
import { interactiveVideoExpectedRootContentId, interactiveVideoRootStatement, interactiveVideoCompletedScore } from '../../../../e2e/support/interactiveVideoPlayback.mjs';
const quiz='1'.repeat(24), question='2'.repeat(24);
test('playback binds actual authenticated root identity separately from exact-ZIP host', () => {
  expect(interactiveVideoExpectedRootContentId(`http://localhost:8051/api/create/h5p-preview/quiz/${quiz}/render`)).toBe(`text-${quiz}`);
  expect(interactiveVideoExpectedRootContentId(`http://localhost:8051/api/create/h5p-preview/quiz/${quiz}/render-item/${question}?token=synthetic`)).toBe(`mixed-${question}`);
  expect(interactiveVideoExpectedRootContentId('http://127.0.0.1:32145/player/graded',{expectedRootContentId:'preview-container'})).toBe('preview-container');
});
test.each([
  'https://example.org/player/graded','http://localhost:8051/player/graded','http://localhost:8092/player/graded',
  `http://localhost:8051/api/create/h5p-preview/quiz/${quiz}/content`, 'http://localhost:1234/player/graded'
])('does not infer authenticated native identity from %s', url => {
  expect(() => interactiveVideoExpectedRootContentId(url)).toThrow();
});
test('a completed positive root is distinct from snapshot, child score, zero max and forged IDs', () => {
  const identity={contentId:'owned-root',subContentId:'preview-container'};
  const source={object:{definition:{extensions:{'http://h5p.org/x-api/h5p-local-content-id':identity.contentId,'http://h5p.org/x-api/h5p-subContentId':identity.subContentId}}},verb:{id:'http://adlnet.gov/expapi/verbs/completed'},result:{score:{raw:0,max:1}}};
  expect(interactiveVideoCompletedScore(source,identity,0,1)).toBe(true);
  expect(interactiveVideoRootStatement(source,{...identity,subContentId:'child'})).toBe(false);
  expect(interactiveVideoCompletedScore({...source,verb:{id:'http://adlnet.gov/expapi/verbs/answered'}},identity,0,1)).toBe(false);
  expect(interactiveVideoCompletedScore(source,identity,0,0)).toBe(false);
  expect(interactiveVideoCompletedScore(source,identity,NaN,1)).toBe(false);
  expect(interactiveVideoCompletedScore(source,identity,0,'1')).toBe(false);
});
test('ordinary Lumi root without child extension remains distinct from teacher child events', () => {
  const source={object:{definition:{extensions:{'http://h5p.org/x-api/h5p-local-content-id':'lumi-owned'}}}};
  expect(interactiveVideoRootStatement(source,{contentId:'lumi-owned'})).toBe(true);
  source.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId']='teacher-child';
  expect(interactiveVideoRootStatement(source,{contentId:'lumi-owned'})).toBe(false);
});
