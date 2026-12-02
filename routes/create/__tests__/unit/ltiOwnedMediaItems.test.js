import { expect, jest, test } from '@jest/globals';
import { verifyH5PPreviewToken } from '../../utils/h5pPreviewToken.js';

jest.unstable_mockModule('../../services/lumiService.js', () => ({ rewriteLtiAssetUrls: jest.fn(), renderContent: jest.fn(), getEditor: jest.fn(), toLumiUser: jest.fn() }));
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: {} }));
jest.unstable_mockModule('../../services/canvasToolkitConnection.js', () => ({ canvasBaseUrl: jest.fn() }));
jest.unstable_mockModule('../../services/gradePassbackService.js', () => ({ submitScore: jest.fn() }));
jest.unstable_mockModule('../../services/h5pNativePreviewService.js', () => ({ renderMixedActivityPreview: jest.fn(), renderNativeH5PPreview: jest.fn() }));
jest.unstable_mockModule('../../services/mixedActivityService.js', () => ({ buildMixedActivityItemDocument: jest.fn() }));
jest.unstable_mockModule('../../services/h5pMediaMaterialization.js', () => ({ createMediaPreviewURLs: jest.fn() }));
const { buildLtiMixedActivityItems } = await import('../../services/ltiService.js');
const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const quiz = { _id: quizId, createdBy: owner };
const id = index => String(index + 3).repeat(24);

test('generated Audio is ungraded without microphone or recording grants beside scored native practice', () => {
  const types = ['audio', 'arithmetic-quiz', 'audio-recorder'];
  const items = buildLtiMixedActivityItems({ questions: types.map((type, index) => ({ _id: id(index), type, correctAnswer: null })) },
    { quiz, resourceLinkId: 'synthetic-audio-narration' });
  expect(items.map(item => item.scored)).toEqual([false, true, false]);
  expect(items.map(item => item.microphone)).toEqual([false, false, true]);
  expect(items.map(item => item.recording)).toEqual([false, false, true]);
});

test('published Pair and Memory items are runtime-scored with null stored keys and no device grants', () => {
  const types = ['image-pair', 'image-pair', 'memory-game'];
  const snapshot = { questions: types.map((type, index) => ({ _id: id(index), type, correctAnswer: null })) };
  const before = structuredClone(snapshot);
  const items = buildLtiMixedActivityItems(snapshot, { quiz, resourceLinkId: 'synthetic-pair' });
  expect(items.map(item => item.scored)).toEqual([true, true, true]);
  expect(items.map(item => item.microphone)).toEqual([false, false, false]);
  expect(items.map(item => item.recording)).toEqual([false, false, false]);
  items.forEach((item, index) => {
    const url = new URL(item.url, 'http://localhost');
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { userId: owner, quizId, questionId: id(index) })).not.toBeNull();
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { userId: owner, quizId, questionId: id((index + 1) % items.length) })).toBeNull();
  });
  expect(snapshot).toEqual(before);
});

test('published Mixed items exclude two Agamotto resources while keeping a native Memory Game scored and each capability scoped', () => {
  const snapshot = { questions: ['agamotto', 'agamotto', 'memory-game'].map((type, index) => ({ _id: id(index), type, correctAnswer: null })) };
  const original = structuredClone(snapshot);
  const items = buildLtiMixedActivityItems(snapshot, { quiz, resourceLinkId: 'synthetic&export' });
  expect(items.map(item => item.scored)).toEqual([false, false, true]);
  expect(items.map(item => item.microphone)).toEqual([false, false, false]);
  expect(items.map(item => item.recording)).toEqual([false, false, false]);
  items.forEach((item, index) => {
    const url = new URL(item.url, 'http://localhost');
    expect(url.pathname).toBe(`/h5p/mixed/synthetic%26export/${id(index)}`);
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { userId: owner, quizId, questionId: id(index) })).not.toBeNull();
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { userId: owner, quizId, questionId: id((index + 1) % items.length) })).toBeNull();
    expect(verifyH5PPreviewToken(url.searchParams.get('token'), { userId: id(4), quizId, questionId: id(index) })).toBeNull();
  });
  expect(snapshot).toEqual(original);
});

test('existing reading and device policies stay distinct from null authored answer keys in published items', () => {
  const types = ['course-presentation', 'arithmetic-quiz', 'audio-recorder', 'speak-the-words', 'h5p-summary'];
  const items = buildLtiMixedActivityItems({ questions: types.map((type, index) => ({ _id: id(index), type, correctAnswer: null })) },
    { quiz, resourceLinkId: 'synthetic' });
  expect(items.map(item => item.scored)).toEqual([false, true, false, true, true]);
  expect(items.map(item => item.microphone)).toEqual([false, false, true, true, false]);
  expect(items.map(item => item.recording)).toEqual([false, false, true, false, false]);
});

test('an empty published snapshot contains no launch items', () => {
  expect(buildLtiMixedActivityItems({ questions: [] }, { quiz, resourceLinkId: 'synthetic' })).toEqual([]);
});

test('published local IFrame reading has no grade or device grant beside scored practice', () => {
  const types = ['iframe-embed', 'multiple-choice'];
  const snapshot = { questions: types.map((type, index) => ({ _id: id(index), type, correctAnswer: null })) };
  const before = structuredClone(snapshot);
  const items = buildLtiMixedActivityItems(snapshot, { quiz, resourceLinkId: 'reading' });
  expect(items.map(item => item.scored)).toEqual([false, true]);
  expect(items.map(item => item.microphone)).toEqual([false, false]);
  expect(items.map(item => item.recording)).toEqual([false, false]);
  expect(snapshot).toEqual(before);
});

test('published Hotspots has no grade denominator or device grants beside Agamotto and scored Memory', () => {
  const types = ['image-hotspots', 'agamotto', 'memory-game'];
  const items = buildLtiMixedActivityItems({ questions: types.map((type, index) => ({ _id: id(index), type, correctAnswer: null })) },
    { quiz, resourceLinkId: 'synthetic-hotspots' });
  expect(items.map(item => item.scored)).toEqual([false, false, true]);
  expect(items.map(item => item.microphone)).toEqual([false, false, false]);
  expect(items.map(item => item.recording)).toEqual([false, false, false]);
});

test('published comparison remains ungraded beside popup reading and scored Memory without device grants', () => {
  const types = ['image-juxtaposition', 'image-hotspots', 'memory-game'];
  const items = buildLtiMixedActivityItems({ questions: types.map((type, index) => ({ _id: id(index), type, correctAnswer: null })) },
    { quiz, resourceLinkId: 'synthetic-comparison' });
  expect(items.map(item => item.scored)).toEqual([false, false, true]);
  expect(items.map(item => item.microphone)).toEqual([false, false, false]);
  expect(items.map(item => item.recording)).toEqual([false, false, false]);
});
