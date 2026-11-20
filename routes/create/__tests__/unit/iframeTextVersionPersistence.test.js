import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { Readable } from 'node:stream';
import { createIFrameTextNativeAuthoring } from '../../services/authoring/iframeTextNativeAuthoring.js';
import { QUESTION_REVIEW_VERDICT_FIELDS } from '../../services/questionReviewContract.js';

const editor = { getContent: jest.fn(), saveOrUpdateContentReturnMetaData: jest.fn(),
  contentManager: { getContentFileStream: jest.fn() } };
const validateContract = jest.fn(async () => {});
jest.unstable_mockModule('../../services/lumiService.js', () => ({ getEditor: () => editor, getSystemUser: () => ({ id: 'system' }),
  toLumiUser: value => value, finalizeContentOwnership: () => {} }));
jest.unstable_mockModule('../../services/authoring/nativeActivityAuthoring.js', () => ({ validateNativeSourceContract: validateContract }));
const { createVersion, acceptVersion } = await import('../../services/authoring/artifactVersionService.js');
const { default: H5PContent } = await import('../../models/H5PContent.js');
const { AuthoringVersion, AuthoringSession } = await import('../../models/StudioAuthoring.js');
const clone = value => JSON.parse(JSON.stringify(value));
async function fixture() {
  const session = { _id: '1'.repeat(24), owner: '2'.repeat(24), courseId: '3'.repeat(24), currentVersionId: null, objectiveIds: [] }, run = { _id: '4'.repeat(24) };
  const summary = { kind: 'semantic', policyVersion: 'question-semantic-review-v1', checks: Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(field => [field, true])) };
  const question = { questionText: 'Task', content: { readingText: 'Full original reading <code>literal</code> 中文' }, explanation: '', correctAnswer: null };
  const built = await createIFrameTextNativeAuthoring({ review: async q => ({ ...q, reviewSummary: summary }) })({ session,
    plan: { library: 'H5P.IFrameEmbed 1.0', instructions: 'Read the complete course text.' }, context: { sources: [], objectives: [] },
    completeDraft: async () => ({ content: JSON.stringify(question) }), completeReview: jest.fn(), fresh: async () => {} });
  const contract = { library: built.document.library, reviewPolicyVersion: summary.policyVersion, iframeText: built.iframeText };
  let bytes = Buffer.from('\ufeff' + question.content.readingText), native = { library: built.document.library,
    params: { params: clone(built.document.parameters), metadata: clone(built.document.metadata) } };
  let record = { owner: session.owner, authoringSessionId: session._id, lumiContentId: 'owned-content', title: 'Reading' }, previous;
  const version = { _id: '5'.repeat(24), owner: session.owner, sessionId: session._id, runId: run._id, parentId: null, contentId: record.lumiContentId,
    library: built.document.library, nativeSourceContract: clone(contract), reviewSummary: clone(summary), representation: 'native-fork', state: 'candidate' };
  editor.getContent.mockReset().mockImplementation(async () => clone(native)); editor.saveOrUpdateContentReturnMetaData.mockReset();
  editor.contentManager.getContentFileStream.mockReset().mockImplementation(async () => { if (!bytes) throw new Error('Missing owned file'); return Readable.from([bytes]); });
  jest.spyOn(H5PContent, 'init').mockResolvedValue(undefined);
  const findContent = jest.spyOn(H5PContent, 'findOne').mockImplementation(async () => record && clone(record));
  jest.spyOn(AuthoringVersion, 'init').mockResolvedValue(undefined);
  jest.spyOn(AuthoringVersion, 'findOne').mockImplementation(async () => previous && clone(previous));
  const create = jest.spyOn(AuthoringVersion, 'create').mockImplementation(async values => ({ _id: version._id, ...values }));
  const reserve = jest.spyOn(AuthoringSession, 'findOneAndUpdate').mockResolvedValue({ versionCounter: 1 });
  const update = jest.spyOn(AuthoringVersion, 'updateOne').mockResolvedValue({ matchedCount: 1 });
  const assertActive = jest.fn(async () => {});
  return { session, run, built, contract, version, create, reserve, update, findContent, assertActive,
    args: { session, run, document: built.document, nativeSourceContract: contract, reviewSummary: summary, representation: 'native-fork', assertActive },
    setPrevious(value) { previous = value; }, setBytes(value) { bytes = value; }, native: () => native, setNative(value) { native = value; },
    record: () => record, setRecord(value) { record = value; } };
}
afterEach(() => jest.restoreAllMocks());
describe('generated reading persisted replay and Accept validate actual owned TXT', () => {
  test('intact previous-version replay allocates no content/version/model operation', async () => {
    const f = await fixture(); f.setPrevious(f.version);
    expect(await createVersion(f.args)).toEqual(f.version);
    expect(f.create).not.toHaveBeenCalled(); expect(f.reserve).not.toHaveBeenCalled(); expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
    expect(f.findContent).toHaveBeenCalledWith({ lumiContentId: 'owned-content', owner: f.session.owner, authoringSessionId: f.session._id });
  });
  test.each(['previous', 'existing content'])('%s reuse refuses missing/changed file or root before new receipt', async mode => {
    for (const change of ['missing', 'bytes', 'library', 'source', 'foreign owner']) {
      jest.restoreAllMocks(); const f = await fixture(); if (mode === 'previous') f.setPrevious(f.version);
      if (change === 'missing') f.setBytes(null);
      if (change === 'bytes') f.setBytes(Buffer.from('different'));
      if (change === 'library') f.setNative({ ...f.native(), library: 'H5P.AdvancedText 1.1' });
      if (change === 'source') f.setNative({ ...f.native(), params: { ...f.native().params, params: { ...f.native().params.params, source: 'other.txt' } } });
      if (change === 'foreign owner') f.setRecord({ ...f.record(), owner: 'f'.repeat(24) });
      await expect(createVersion(f.args)).rejects.toBeDefined();
      expect(f.create).not.toHaveBeenCalled(); expect(f.reserve).not.toHaveBeenCalled(); expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
    }
  });
  test('content save succeeded but version write failed: retry rechecks bytes instead of binding changed content', async () => {
    const f = await fixture(); f.create.mockRejectedValueOnce(new Error('Version write fixture failure'));
    await expect(createVersion(f.args)).rejects.toThrow('Version write fixture failure'); expect(f.create).toHaveBeenCalledTimes(1);
    f.setBytes(Buffer.from('tampered after content save'));
    await expect(createVersion(f.args)).rejects.toBeDefined(); expect(f.create).toHaveBeenCalledTimes(1);
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
  test('intact content-only checkpoint recovers a new version without resaving content', async () => {
    const f = await fixture(), result = await createVersion(f.args);
    expect(result.contentId).toBe('owned-content'); expect(f.create).toHaveBeenCalledTimes(1); expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
  test.each(['missing', 'bytes', 'root library', 'params', 'foreign record', 'inflight native'])('Accept refuses %s and keeps current/candidate untouched', async change => {
    const f = await fixture();
    if (change === 'missing') f.setBytes(null);
    if (change === 'bytes') f.setBytes(Buffer.from('tampered'));
    if (change === 'root library') f.setNative({ ...f.native(), library: 'H5P.Column 1.18' });
    if (change === 'params') f.setNative({ ...f.native(), params: { ...f.native().params, params: { ...f.native().params.params, height: '10px' } } });
    if (change === 'foreign record') f.setRecord({ ...f.record(), authoringSessionId: 'f'.repeat(24) });
    if (change === 'inflight native') {
      const native = clone(f.native()); editor.getContent.mockResolvedValueOnce(native).mockResolvedValueOnce(native).mockResolvedValue({ ...native, params: { ...native.params, metadata: { title: 'Changed during read' } } });
    }
    await expect(acceptVersion(f.session, f.version, f.run, f.assertActive)).rejects.toBeDefined();
    expect(f.reserve).not.toHaveBeenCalled(); expect(f.update).not.toHaveBeenCalled(); expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
  test('intact Accept succeeds; already-current replay revalidates actual file before early return', async () => {
    const f = await fixture(); await acceptVersion(f.session, f.version, f.run, f.assertActive);
    expect(f.reserve).toHaveBeenCalledTimes(1); expect(f.update).toHaveBeenCalledTimes(1);
    f.session.currentVersionId = f.version._id; f.setBytes(null);
    await expect(acceptVersion(f.session, f.version, f.run, f.assertActive)).rejects.toBeDefined();
    expect(f.reserve).toHaveBeenCalledTimes(1); expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
});
