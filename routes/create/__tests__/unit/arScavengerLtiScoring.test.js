import { arScavengerLinkFixture } from '../fixtures/arScavengerLinkFixture.js';
import { beforeEach, expect, jest, test } from '@jest/globals';
import { verifyH5PPreviewToken } from '../../utils/h5pPreviewToken.js';
import { arScavengerOwnedFixture } from '../fixtures/arScavengerOwnedFixture.js';
import { admitArScavengerStoreInventory } from '../../services/arScavengerStoreInventory.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';

const owner = '1'.repeat(24), quizId = '2'.repeat(24), questionId = '3'.repeat(24), versionId = '4'.repeat(24);
const resolveVersion = jest.fn(); let version;
jest.unstable_mockModule('../../services/lumiService.js', () => ({ rewriteLtiAssetUrls: jest.fn(), renderContent: jest.fn(), getEditor: jest.fn() }));
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: {} }));
jest.unstable_mockModule('../../services/canvasToolkitConnection.js', () => ({ canvasBaseUrl: jest.fn() }));
jest.unstable_mockModule('../../services/gradePassbackService.js', () => ({ submitScore: jest.fn() }));
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ resolveMediaActivityVersion: resolveVersion, readMediaAsset: jest.fn() }));
const { buildLtiMixedActivityItems, resolveLtiMixedActivityDeviceProfiles } = await import('../../services/ltiService.js');
const quiz = { _id: quizId, createdBy: owner };
const arQuestion = (id = questionId) => ({ _id: id, type: 'ar-scavenger', questionText: 'Read source-supported safety relationships.',
  difficulty: 'moderate', correctAnswer: null, content: { nativeActivityVersionId: versionId }, order: 0 });
beforeEach(async () => {
  jest.clearAllMocks();
  const f = arScavengerOwnedFixture(), admitted = await admitArScavengerStoreInventory({ document: f.source,
    libraries: getStudioCatalog().libraries, readAsset: filename => f.files.get(filename) });
  version = { ...admitted, ...f.source, id: versionId, digest: 'a'.repeat(64), assets: admitted.storeAssets };
  resolveVersion.mockImplementation(async (id, scope) => {
    if (id !== versionId || String(scope.owner) !== owner || String(scope.quizId) !== quizId) throw Object.assign(new Error('Foreign owned version'), { status: 404 });
    return version;
  });
});

test('published AR always starts pending native grading and cannot acquire camera from snapshot flags', () => {
  const questions = [arQuestion(), { ...arQuestion('6'.repeat(24)), correctAnswer: 'invented', scored: false, graded: false,
    camera: true, content: { nativeActivityVersionId: versionId, maxScore: 999, scoringMode: 'model-decision' } }];
  const snapshot = { title: 'Synthetic snapshot', questions }, before = structuredClone(snapshot);
  const items = buildLtiMixedActivityItems(snapshot, { quiz, resourceLinkId: 'synthetic-ar' });
  for (let index = 0; index < items.length; index++) {
    expect(items[index]).toMatchObject({ scored: 'pending', scorePolicy: 'ar-scavenger-native-v1', camera: false,
      microphone: false, recording: false, rootContentId: `lti-${questions[index]._id}`, rootSubContentId: 'preview-container' });
    expect(items[index]).not.toHaveProperty('maxScore'); expect(items[index]).not.toHaveProperty('correctAnswer');
    const value = new URL(items[index].url, 'https://create.example.test').searchParams.get('token');
    expect(verifyH5PPreviewToken(value, { userId: owner, quizId, questionId: questions[index]._id })).not.toBeNull();
    expect(verifyH5PPreviewToken(value, { questionId: '9'.repeat(24) })).toBeNull();
  }
  expect(snapshot).toEqual(before); expect(resolveVersion).not.toHaveBeenCalled();
});

test('real owned AR builder resolves LTI device profile without deriving a score or changing snapshot', async () => {
  const snapshot = { title: 'Teacher snapshot', questions: [arQuestion()] }, before = structuredClone(snapshot);
  const profiles = await resolveLtiMixedActivityDeviceProfiles(snapshot, { quiz });
  expect(profiles).toEqual(new Map([[questionId, { camera: true, recording: false, popups: false }]]));
  expect(resolveVersion).toHaveBeenCalledWith(versionId, { owner, quizId }); expect(snapshot).toEqual(before);
  expect(buildLtiMixedActivityItems(snapshot, { quiz, resourceLinkId: 'synthetic-ar', deviceProfiles: profiles })[0]).toMatchObject({
    camera: true, recording: false, scored: 'pending', scorePolicy: 'ar-scavenger-native-v1'
  });
});

test('AR plus Speak keeps independent camera, microphone and native grading eligibility', async () => {
  const speakId = '7'.repeat(24), snapshot = { title: 'Mixed source', questions: [arQuestion(), { _id: speakId,
    type: 'speak-the-words', content: {}, correctAnswer: 'spoken answer', order: 1 }] };
  const profiles = await resolveLtiMixedActivityDeviceProfiles(snapshot, { quiz });
  const items = buildLtiMixedActivityItems(snapshot, { quiz, resourceLinkId: 'synthetic-ar-speech', deviceProfiles: profiles });
  expect(items.map(item => [item.camera, item.microphone, item.recording])).toEqual([[true, false, false], [false, true, false]]);
  expect(items.map(item => item.scored)).toEqual(['pending', true]); expect(resolveVersion).toHaveBeenCalledTimes(1);
});

test('a genuine safe Recorder child gives only that AR activity its microphone profile', async () => {
  version.parameters.markers[1].interaction.interaction = { ...version.parameters.markers[1].interaction.interaction,
    library: 'H5P.AudioRecorder 1.0', params: { title: 'Record a grounded reflection.' } };
  const snapshot = { title: 'Teacher AR recorder', questions: [arQuestion()] };
  const profiles = await resolveLtiMixedActivityDeviceProfiles(snapshot, { quiz });
  expect(profiles.get(questionId)).toEqual({ camera: true, recording: true, popups: false });
  expect(buildLtiMixedActivityItems(snapshot, { quiz, resourceLinkId: 'ar-recorder', deviceProfiles: profiles })[0]).toMatchObject({
    camera: true, microphone: true, recording: true, scored: 'pending'
  });
});

test('broken inherited bytes fail before any LTI device profile is published', async () => {
  version.files.delete('patterns/placeholder-0.txt');
  await expect(resolveLtiMixedActivityDeviceProfiles({ title: 'Broken source', questions: [arQuestion()] }, { quiz })).rejects.toBeDefined();
});

test('a foreign quiz cannot resolve the otherwise valid owned AR version', async () => {
  await expect(resolveLtiMixedActivityDeviceProfiles({ questions: [arQuestion()] }, { quiz: { ...quiz, createdBy: '9'.repeat(24) } })).rejects.toMatchObject({ status: 404 });
});

test('legacy Interactive Video and non-AR activity scoring behavior remains source-appropriate', () => {
  const snapshot = { questions: [{ _id: '6'.repeat(24), type: 'interactive-video', correctAnswer: null },
    { _id: '7'.repeat(24), type: 'memory-game' }, { _id: '8'.repeat(24), type: 'virtual-tour' }] };
  const items = buildLtiMixedActivityItems(snapshot, { quiz, resourceLinkId: 'old-types' });
  expect(items.map(item => item.scored)).toEqual(['pending', true, false]);
  expect(items[0].scorePolicy).toBe('interactive-video-native-v1'); expect(items.every(item => !item.camera)).toBe(true);
});

test('published owned Link source receives popup capability without granting it to an ordinary sibling or changing scoring', async () => {
  const f = arScavengerLinkFixture(), admitted = await admitArScavengerStoreInventory({ document: f.source,
    libraries: getStudioCatalog().libraries, readAsset: filename => f.files.get(filename) });
  version = { ...admitted, ...f.source, id: versionId, digest: 'a'.repeat(64), assets: admitted.storeAssets };
  const sibling = { _id: '7'.repeat(24), type: 'speak-the-words', content: {}, popups: true };
  const snapshot = { title: 'Published source', questions: [arQuestion(), sibling] };
  const profiles = await resolveLtiMixedActivityDeviceProfiles(snapshot, { quiz });
  expect(profiles.get(questionId)).toEqual({ camera: true, recording: false, popups: true });
  profiles.set(sibling._id, { camera: true, recording: false, popups: true });
  const items = buildLtiMixedActivityItems(snapshot, { quiz, resourceLinkId: 'ar-link', deviceProfiles: profiles });
  expect(items.map(item => item.popups)).toEqual([true, false]);
  expect(items.map(item => item.scored)).toEqual(['pending', true]);
});
