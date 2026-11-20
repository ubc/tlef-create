import { beforeEach, expect, jest, test } from '@jest/globals';

const owner = '111111111111111111111111', quizId = '222222222222222222222222';
const foreign = '333333333333333333333333';
const sentinel = Object.assign(new Error('Offline owned-media build boundary.'), { code: 'OFFLINE_BUILD_BOUNDARY' });
const build = jest.fn(), save = jest.fn();
const Version = { init: jest.fn(), findOne: jest.fn() };
const Content = { init: jest.fn(), findOne: jest.fn() };
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: {} }));
jest.unstable_mockModule('../../models/Question.js', () => ({ default: {} }));
jest.unstable_mockModule('../../models/LearningObjective.js', () => ({ default: {} }));
jest.unstable_mockModule('../../models/H5PContent.js', () => ({ default: Content }));
jest.unstable_mockModule('../../models/StudioAuthoring.js', () => ({ AuthoringVersion: Version,
  AuthoringSession: {}, AuthoringRun: {}, AuthoringMessage: {} }));
jest.unstable_mockModule('../../services/lumiService.js', () => ({ getEditor: jest.fn(), getSystemUser: jest.fn(),
  toLumiUser: jest.fn(), finalizeContentOwnership: jest.fn() }));
jest.unstable_mockModule('../../services/h5pExportService.js', () => ({ buildNativeH5PDocument: build }));
jest.unstable_mockModule('../../services/h5pEditorService.js', () => ({ buildH5PSourceFingerprint: jest.fn(), saveNativeH5PDocumentAndRecord: save }));
jest.unstable_mockModule('../../services/questionPublication.js', () => ({ withQuestionMutation: jest.fn() }));
jest.unstable_mockModule('../../services/authoring/nativeActivityAuthoring.js', () => ({ validateNativeSourceContract: jest.fn() }));
jest.unstable_mockModule('../../services/authoring/authoringSourceContract.js', () => ({ validateAuthoringSourceContract: jest.fn() }));
const { createVersion } = await import('../../services/authoring/artifactVersionService.js');
beforeEach(() => {
  jest.clearAllMocks(); Version.findOne.mockResolvedValue(null); Content.findOne.mockResolvedValue(null);
  build.mockRejectedValue(sentinel);
});

test.each(['missing', 'forged'])('course-linked native builds use the saved session scope when the snapshot has %s identity fields', async kind => {
  const session = { _id: '444444444444444444444444', owner: { toString: () => owner }, quizId: { toString: () => quizId } };
  const snapshot = { name: 'Prepared owned Memory Game', questions: [{ _id: '555555555555555555555555', type: 'memory-game',
    content: { nativeActivityVersionId: '666666666666666666666666' } }],
    ...(kind === 'forged' && { _id: foreign, createdBy: foreign, mediaOwner: foreign, mediaQuizId: foreign }) };
  await expect(createVersion({ session, run: { _id: '777777777777777777777777' }, snapshot }))
    .rejects.toMatchObject({ code: 'OFFLINE_BUILD_BOUNDARY' });
  expect(build).toHaveBeenCalledWith(snapshot, { containerMode: 'column', mediaOwner: owner, mediaQuizId: quizId });
  expect(save).not.toHaveBeenCalled();
});
