import { describe, expect, jest, test } from '@jest/globals';
import { Readable } from 'node:stream';
import { createIFrameTextNativeAuthoring } from '../../services/authoring/iframeTextNativeAuthoring.js';
import { createIFrameTextVersionSummaryResolver, ownerIFrameTextVersionSummary, IFRAME_TEXT_UNAVAILABLE } from '../../services/authoring/iframeTextVersionSummary.js';
import { QUESTION_REVIEW_VERDICT_FIELDS } from '../../services/questionReviewContract.js';
const clone = value => JSON.parse(JSON.stringify(value));
async function fixture() {
  const owner = '1'.repeat(24), sessionId = '2'.repeat(24), versionId = '3'.repeat(24), contentId = 'owned-saved-reading';
  const session = { _id: sessionId, owner, currentVersionId: '4'.repeat(24) }, question = { questionText: 'Full teacher task',
    content: { readingText: 'Read every instruction here.\n' + '完整正文 <code>inert</code> '.repeat(150) + '\nThe final line must be visible.' }, correctAnswer: null, explanation: 'Complete learning notes.' };
  const summary = { kind: 'semantic', policyVersion: 'question-semantic-review-v1', checks: Object.fromEntries(QUESTION_REVIEW_VERDICT_FIELDS.map(field => [field, true])) };
  const built = await createIFrameTextNativeAuthoring({ review: async q => ({ ...q, reviewSummary: summary }) })({ session, plan: { library: 'H5P.IFrameEmbed 1.0', instructions: 'Retain the entire reading.' },
    context: { sources: [], objectives: [] }, completeDraft: async () => ({ content: JSON.stringify(question) }), completeReview: jest.fn(), fresh: async () => {} });
  let version = { _id: versionId, owner, sessionId, contentId, library: 'H5P.IFrameEmbed 1.0', representation: 'native-fork',
    nativeSourceContract: { library: 'H5P.IFrameEmbed 1.0', iframeText: built.iframeText }, reviewSummary: summary };
  let native = { library: version.library, params: { params: built.document.parameters, metadata: built.document.metadata } }, bytes = Buffer.from('\ufeff' + question.content.readingText);
  const findSession = jest.fn(async () => clone(session)), findVersion = jest.fn(async () => clone(version)), readNativeContent = jest.fn(async () => clone(native));
  const readContentFile = jest.fn(async () => Readable.from([bytes]));
  const deps = { findSession, findVersion, readNativeContent, readContentFile };
  return { owner, sessionId, versionId, contentId, question, built, session, deps, resolve: createIFrameTextVersionSummaryResolver(deps),
    args: { owner, sessionId, versionId }, version: () => version, setVersion(value) { version = value; }, native: () => native, setNative(value) { native = value; }, setBytes(value) { bytes = value; } };
}
describe('owned immutable IFrame version full-reading projection', () => {
  test('projects complete historical task/body/notes only after exact native scalar source and file bytes', async () => {
    const f = await fixture(), result = await f.resolve(f.args);
    expect(result).toEqual({ available: true, questionText: f.question.questionText, readingText: f.question.content.readingText,
      explanation: f.question.explanation, textSHA256: f.built.iframeText.textSHA256, fileSHA256: f.built.iframeText.fileSHA256 });
    expect(result.readingText).toContain('The final line must be visible.');
    expect(f.deps.readContentFile).toHaveBeenCalledWith(expect.objectContaining({ contentId: f.contentId, owner: f.owner, filename: f.built.document.parameters.source }));
    expect(f.deps.findSession).toHaveBeenCalledTimes(2); expect(f.deps.findVersion).toHaveBeenCalledTimes(2);
  });
  test.each(['foreign owner', 'foreign session', 'wrong version', 'wrong content', 'forged reference', 'wrong source', 'changed layout', 'changed bytes', 'oversized bytes', 'bad verdict', 'inflight version', 'inflight native'])('%s never yields trusted body', async mode => {
    const f = await fixture(), version = clone(f.version()), native = clone(f.native()); let args = f.args;
    if (mode === 'foreign owner') version.owner = 'a'.repeat(24);
    if (mode === 'foreign session') version.sessionId = 'a'.repeat(24);
    if (mode === 'wrong version') version._id = 'a'.repeat(24);
    if (mode === 'wrong content') args = { ...args, expectedContentId: 'different-content' };
    if (mode === 'forged reference') version.nativeSourceContract.iframeText.questionData.content.readingText = 'Fake body';
    if (mode === 'wrong source') native.params.params.source = 'https://foreign.invalid/reading.txt';
    if (mode === 'changed layout') native.params.params.height = '1px';
    if (mode === 'changed bytes') f.setBytes(Buffer.from('different'));
    if (mode === 'oversized bytes') f.setBytes(Buffer.alloc(18004));
    if (mode === 'bad verdict') version.nativeSourceContract.iframeText.reviewSummary.checks.evidenceIsSufficient = false;
    f.setVersion(version); f.setNative(native);
    if (mode === 'inflight version') f.deps.findVersion.mockResolvedValueOnce(version).mockResolvedValue({ ...version, contentId: 'different-after' });
    if (mode === 'inflight native') f.deps.readNativeContent.mockResolvedValueOnce(native).mockResolvedValue({ ...native, params: { ...native.params, metadata: { title: 'changed' } } });
    await expect(f.resolve(args)).rejects.toMatchObject({ code: 'AUTHORING_IFRAME_TEXT_SUMMARY_UNAVAILABLE', message: IFRAME_TEXT_UNAVAILABLE });
  });
  test('Stop closes a late file handle and returns no trusted text', async () => {
    const f = await fixture(), controller = new AbortController(), stream = Readable.from([Buffer.from('unused')]); let open;
    f.deps.readContentFile.mockImplementation(() => new Promise(resolve => { open = resolve; }));
    const pending = f.resolve({ ...f.args, signal: controller.signal });
    for (let index = 0; index < 20 && !open; index++) await Promise.resolve();
    expect(open).toBeDefined(); controller.abort(); await expect(pending).rejects.toMatchObject({ code: 'AUTHORING_IFRAME_TEXT_SUMMARY_UNAVAILABLE' });
    open(stream); for (let index = 0; index < 10; index++) await Promise.resolve(); expect(stream.destroyed).toBe(true);
  });
  test('owner wrapper omits unrelated versions and safely hides raw SDK failure details', async () => {
    const f = await fixture(); expect(await ownerIFrameTextVersionSummary({ library: 'H5P.Audio 1.5' }, f.owner)).toEqual({});
    const result = await ownerIFrameTextVersionSummary(f.version(), f.owner, { resolve: async () => { throw new Error('private source payload'); } });
    expect(result).toEqual({ iframeText: { available: false, reason: IFRAME_TEXT_UNAVAILABLE } }); expect(JSON.stringify(result)).not.toContain('private source payload');
  });
});
