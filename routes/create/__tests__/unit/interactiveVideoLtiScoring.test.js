import { expect, jest, test } from '@jest/globals';
import { verifyH5PPreviewToken } from '../../utils/h5pPreviewToken.js';
jest.unstable_mockModule('../../services/lumiService.js', () => ({ rewriteLtiAssetUrls: jest.fn(), renderContent: jest.fn(), getEditor: jest.fn(), toLumiUser: jest.fn() }));
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: {} }));
jest.unstable_mockModule('../../services/canvasToolkitConnection.js', () => ({ canvasBaseUrl: jest.fn() }));
jest.unstable_mockModule('../../services/gradePassbackService.js', () => ({ submitScore: jest.fn() }));
jest.unstable_mockModule('../../services/mixedActivityService.js', () => ({ buildMixedActivityItemDocument: jest.fn() }));
jest.unstable_mockModule('../../services/h5pMediaMaterialization.js', () => ({ createMediaPreviewURLs: jest.fn() }));
const { buildLtiMixedActivityItems } = await import('../../services/ltiService.js');
const owner = '111111111111111111111111', quizId = '222222222222222222222222';
test('published Interactive Video starts pending rather than deriving grade from model or null key', () => {
  const types = ['interactive-video', 'interactive-video', 'memory-game', 'virtual-tour'];
  const snapshot = { questions: types.map((type, i) => ({ _id: String(i + 3).repeat(24), type,
    correctAnswer: null, scored: i === 0, graded: i === 0,
    content: { nativeActivityVersionId: 'owned-version', scoringMode: 'model-cannot-decide', maxScore: 999 } })) };
  const before = structuredClone(snapshot), quiz = { _id: quizId, createdBy: owner };
  const items = buildLtiMixedActivityItems(snapshot, { quiz, resourceLinkId: 'synthetic-iv' });
  expect(items.map(item => item.scored)).toEqual(['pending', 'pending', true, false]);
  for (let i = 0; i < 2; i++) {
    expect(items[i]).toMatchObject({ scorePolicy: 'interactive-video-native-v1',
      rootContentId: `lti-${snapshot.questions[i]._id}`, rootSubContentId: 'preview-container', microphone: false, recording: false });
    const token = new URL(items[i].url, 'https://offline.invalid').searchParams.get('token');
    expect(verifyH5PPreviewToken(token, { userId: owner, quizId, questionId: snapshot.questions[i]._id })).not.toBeNull();
    expect(verifyH5PPreviewToken(token, { userId: owner, quizId, questionId: snapshot.questions[1 - i]._id })).toBeNull();
    expect(items[i]).not.toHaveProperty('maxScore');
  }
  expect(items[2]).not.toHaveProperty('scorePolicy');
  expect(items[3]).not.toHaveProperty('scorePolicy');
  expect(snapshot).toEqual(before);
});
