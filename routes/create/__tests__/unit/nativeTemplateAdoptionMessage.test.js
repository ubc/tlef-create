import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

process.env.RAG_SKIP_AUTO_INIT = 'true';
const owner = '507f1f77bcf86cd799439011', courseId = '507f1f77bcf86cd799439012';
const versionId = '507f1f77bcf86cd799439014';
const resolveContext = jest.fn(), adopt = jest.fn();
jest.unstable_mockModule('../../services/authoring/authoringContext.js', () => ({
  resolveAuthoringContext: resolveContext, ensureDraftCourse: jest.fn()
}));
jest.unstable_mockModule('../../services/authoring/nativeTemplateAdoption.js', () => ({ adoptNativeTemplate: adopt }));
const actualTokenUsage = await import('../../services/authoring/authoringTokenUsage.js');
jest.unstable_mockModule('../../services/authoring/authoringTokenUsage.js', () => ({
  ...actualTokenUsage, readAuthoringTokenUsage: jest.fn(async () => ({ task: {}, runs: {} })), summarizeModelTokenReceipts: () => ({})
}));
const { AuthoringSession: Session, AuthoringMessage: Message, AuthoringRun: Run, AuthoringVersion: Version } = await import('../../models/StudioAuthoring.js');
const { default: Folder } = await import('../../models/Folder.js');
const { createAuthoringSession } = await import('../../services/authoring/authoringService.js');
const query = value => {
  const result = { sort: () => result, limit: () => result, select: () => result,
    lean: async () => structuredClone(value), then: (resolve, reject) => Promise.resolve(value).then(resolve, reject) };
  return result;
};
let session, library, messages;
beforeEach(() => {
  jest.clearAllMocks(); session = null; library = 'H5P.ImageHotspotQuestion 1.8'; messages = new Map();
  resolveContext.mockResolvedValue({ course: { _id: courseId, name: 'Teacher course' }, materials: [], objectives: [] });
  adopt.mockImplementation(async ({ session: value }) => {
    value.currentVersionId = versionId; value.status = 'ready';
    return { _id: versionId, library, contentId: 'protected-owned-copy' };
  });
  for (const model of [Session, Message, Run]) jest.spyOn(model, 'init').mockResolvedValue();
  jest.spyOn(Session, 'findOne').mockImplementation(() => query(session));
  jest.spyOn(Session, 'create').mockImplementation(async value => {
    session = { ...value, status: 'ready', revision: 0, activeRunId: null, currentVersionId: null, candidateVersionId: null,
      updatedAt: new Date('2026-10-15T00:00:00Z') };
    return session;
  });
  jest.spyOn(Folder, 'exists').mockResolvedValue({ _id: courseId });
  jest.spyOn(Message, 'updateOne').mockImplementation(async (filter, update) => {
    if (!messages.has(filter.key)) messages.set(filter.key, { ...update.$setOnInsert, _id: String(messages.size + 1), createdAt: new Date() });
    return { matchedCount: 1 };
  });
  jest.spyOn(Message, 'find').mockImplementation(() => query([...messages.values()]));
  jest.spyOn(Version, 'find').mockImplementation(() => query([]));
  jest.spyOn(Run, 'find').mockImplementation(() => query([]));
});
afterEach(() => jest.restoreAllMocks());
const body = () => ({ requestId: 'adoption-copy-0123456789abcdef', courseId, mode: 'explore',
  templateContentId: 'teacher-owned-source', instructions: 'Revise the supported text in this saved activity.' });

describe('actual create-session saved-template adoption messages', () => {
  test('the trusted returned Find library produces task-only guidance instead of Memory instructions', async () => {
    const input = { ...body(), instructions: 'Saved Memory Game is merely user wording; preserve the owned activity.' };
    const result = await createAuthoringSession(owner, input), message = result.messages.find(item => item.role === 'assistant');
    expect(adopt).toHaveBeenCalledWith({ session, owner, contentId: input.templateContentId });
    expect(message.text).toContain('saved Find the Hotspot activity');
    expect(message.text).toContain('only the existing task instructions');
    expect(message.text).toContain('same teacher target');
    expect(message.text).toContain('AI does not inspect the image or certify its visual answer');
    expect(message.text).not.toMatch(/Memory Game|card-description|matching/);
    expect(result.currentVersionId).toBe(versionId);
  });
  test.each(['H5P.MemoryGame 1.3', 'H5P.Agamotto 1.6', 'H5P.ImageHotspots 1.10', 'H5P.ImagePair 1.4'])
  ('%s receives accurate generic saved-activity guidance without borrowing another type', async value => {
    library = value; const result = await createAuthoringSession(owner, body()), text = result.messages.find(item => item.role === 'assistant').text;
    expect(text).toContain('Your saved activity was copied'); expect(text).toContain('supported existing text');
    expect(text).toContain('media, associations, settings and licenses are preserved');
    expect(text).not.toMatch(/Memory Game|Find the Hotspot|card-description changes/);
  });
  test('a failed owned adoption never claims a saved baseline or successful preservation', async () => {
    adopt.mockRejectedValueOnce(Object.assign(new Error('Owned source unavailable.'), { status: 404 }));
    await expect(createAuthoringSession(owner, body())).rejects.toMatchObject({ status: 404 });
    expect(messages.has('template-adopted')).toBe(false);
    expect([...messages.values()].every(item => item.role === 'user')).toBe(true);
  });
  test('replaying the same creation request keeps one adoption message and the owned session identity', async () => {
    const first = await createAuthoringSession(owner, body()), repeated = await createAuthoringSession(owner, body());
    expect(repeated.id).toBe(first.id); expect(Session.create).toHaveBeenCalledTimes(1);
    expect([...messages.keys()]).toEqual(['initial', 'template-adopted']);
    expect(repeated.messages.filter(item => item.role === 'assistant')).toHaveLength(1);
  });
});
