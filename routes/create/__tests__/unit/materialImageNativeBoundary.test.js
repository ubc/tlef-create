import { afterEach, expect, jest, test } from '@jest/globals';
import { acceptVersion, createVersion, saveManualVersion } from '../../services/authoring/artifactVersionService.js';
import { AuthoringSession, AuthoringVersion, AuthoringRun } from '../../models/StudioAuthoring.js';
import { AuthoringMessage } from '../../models/StudioAuthoring.js';
import Folder from '../../models/Folder.js';
import ModelTokenReceipt from '../../models/ModelTokenReceipt.js';
import { readAuthoringSession } from '../../services/authoring/authoringService.js';
import H5PContent from '../../models/H5PContent.js';
import Quiz from '../../models/Quiz.js';

afterEach(() => jest.restoreAllMocks());
test.each(['create', 'accept'])('legacy v1 image %s fails at the mutation boundary before database, SDK or publication effects', async action => {
  const owner = 'a'.repeat(24), id = 'b'.repeat(24), policy = 'material-image-vision-review-v1';
  const session = { _id: id, owner }, contract = { reviewPolicyVersion: policy, materialImageQuestion: { question: { reviewSummary: { policyVersion: policy } } } };
  const active = jest.fn(), effects = [jest.spyOn(AuthoringVersion, 'init'), jest.spyOn(AuthoringVersion, 'findOne'),
    jest.spyOn(AuthoringVersion, 'updateOne'), jest.spyOn(H5PContent, 'init'), jest.spyOn(H5PContent, 'findOne'),
    jest.spyOn(AuthoringSession, 'updateOne'), jest.spyOn(Quiz, 'updateOne')];
  const work = action === 'create' ? createVersion({ session, run: {}, document: { packaging: { materialImageQuestion: {} } },
    representation: 'native-fork', nativeSourceContract: contract, assertActive: active })
    : acceptVersion(session, { _id: 'candidate', owner, sessionId: id, library: 'H5P.MultiChoice 1.16',
      representation: 'native-fork', nativeSourceContract: contract }, {}, active);
  await expect(work).rejects.toMatchObject({ code: 'AUTHORING_CONTRACT_CHANGED', status: 409 });
  expect(active).not.toHaveBeenCalled(); for (const effect of effects) expect(effect).not.toHaveBeenCalled();
});
test('ordinary already accepted native activities retain the no-op acceptance path', async () => {
  await expect(acceptVersion({ _id: 'session', owner: 'owner', currentVersionId: 'current' },
    { _id: 'current', library: 'H5P.MultiChoice 1.16' }, {}, async () => {})).resolves.toBeUndefined();
});
test('manual native saving cannot strip the visual generation contract or buy a model request', async () => {
  const owner = 'a'.repeat(24), sessionId = 'b'.repeat(24);
  jest.spyOn(AuthoringSession, 'findOne').mockResolvedValue({ _id: sessionId, owner });
  jest.spyOn(AuthoringVersion, 'findOne').mockReturnValue({ sort: async () => ({ nativeSourceContract: { materialImageQuestion: {} } }) });
  const findRun = jest.spyOn(AuthoringRun, 'findOne');
  await expect(saveManualVersion({ authoringSessionId: sessionId, lumiContentId: 'owned-native' }, {}, { id: owner }))
    .rejects.toMatchObject({ code: 'MATERIAL_IMAGE_QUESTION_READ_ONLY', status: 422 });
  expect(findRun).not.toHaveBeenCalled();
});

const query = value => {
  const chain = { then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
    lean: async () => value };
  for (const method of ['sort', 'limit', 'select']) chain[method] = () => chain;
  return chain;
};
test.each([
  { sourceKind: 'pdf-page-render', pageNumber: 2 },
  { sourceKind: 'docx-embedded', docxImageIndex: 1 }
])('the actual session reader exposes the chosen $sourceKind image before approval without private fields', async location => {
  const owner = 'a'.repeat(24), id = 'b'.repeat(24);
  const image = { materialId: 'c'.repeat(24), imageId: 'mi_' + 'd'.repeat(32), sha256: 'e'.repeat(64),
    materialName: 'Owned course material', ...location };
  const session = { _id: id, owner, courseId: 'f'.repeat(24), updatedAt: new Date(0),
    materialIds: [image.materialId], objectiveIds: [], status: 'awaiting_approval', revision: 1,
    nativePlan: { version: 1, revision: 1, status: 'awaiting_approval', library: 'H5P.MultiChoice 1.16',
      materialImage: { ...image, imageBytes: Buffer.from('private'), storagePath: '/private/image.png' } } };
  jest.spyOn(AuthoringSession, 'findOne').mockReturnValue(query(session));
  jest.spyOn(Folder, 'exists').mockResolvedValue(true);
  for (const Model of [AuthoringMessage, AuthoringVersion, AuthoringRun, ModelTokenReceipt]) {
    jest.spyOn(Model, 'find').mockReturnValue(query([]));
  }
  const result = await readAuthoringSession(owner, id);
  expect(result.nativePlan.materialImage).toEqual(image);
  expect(result.nativePlan.status).toBe('awaiting_approval');
  expect(JSON.stringify(result.nativePlan)).not.toMatch(/private|storagePath|imageBytes/);
});
