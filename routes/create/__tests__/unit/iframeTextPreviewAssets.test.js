import { describe, expect, jest, test } from '@jest/globals';
import { buildIFrameTextDocument, materializeIFrameTextDocument } from '../../services/iframeTextDocumentService.js';
import { createIFrameTextPreviewToken, verifyIFrameTextPreviewToken, projectIFrameTextPreviewDocument,
  createIFrameTextPreviewAssetResolver } from '../../services/iframeTextPreviewAssets.js';

const owner = '1'.repeat(24), quizId = '2'.repeat(24), questionId = '3'.repeat(24), now = 1800000000000;
const content = { readingText: '<script>inert</script> 中文 https://literal.invalid' };
const doc = () => materializeIFrameTextDocument(buildIFrameTextDocument({ content, questionId }));
const claims = () => ({ userId: owner, quizId, questionId, contentId: `text-${quizId}`, fileSHA256: doc().packaging.textAssets[0].sha256 });
describe('private IFrame TXT capability and exact source slots', () => {
  test('compact token fits native source; exact root slot changes without arbitrary replacement or mutation', () => {
    const original = doc(), source = original.parameters.source, projected = projectIFrameTextPreviewDocument(original, { owner, quizId, contentId: `text-${quizId}`, now });
    expect(projected.parameters.source.length).toBeLessThanOrEqual(500); expect(projected.parameters.source).toMatch(/^iframe-text\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\/reading-[a-f0-9]{64}\.txt$/u);
    expect(original.parameters.source).toBe(source); expect(Buffer.isBuffer(projected.packaging.textAssets[0].bytes)).toBe(true);
    const nested = { library: 'H5P.Column 1.18', parameters: { content: [{ content: { library: original.library, params: original.parameters,
      metadata: { source }, subContentId: 'native-id' } }] }, packaging: original.packaging };
    const result = projectIFrameTextPreviewDocument(nested, { owner, quizId, contentId: `text-${quizId}`, now });
    expect(result.parameters.content[0].content.params.source).not.toBe(source);
    expect(result.parameters.content[0].content.metadata.source).toBe(source);
  });
  test('claims bind scope, expiry, path hash, purpose signature and exact token shape before readers', async () => {
    const token = createIFrameTextPreviewToken(claims(), { now });
    expect(verifyIFrameTextPreviewToken(token, claims(), { now })).toMatchObject(claims());
    for (const [value, expected, time] of [[token, { contentId: `mixed-${questionId}` }, now], [token, { fileSHA256: '0'.repeat(64) }, now],
      [token, {}, now + 300000], [token + '.extra', {}, now], [token.slice(0, -1) + '!', {}, now], [token, {}, now - 1]]) {
      expect(verifyIFrameTextPreviewToken(value, expected, { now: time })).toBeNull();
    }
    const readQuestion = jest.fn(), resolve = createIFrameTextPreviewAssetResolver({ readQuestion, readSnapshots: async () => [] });
    await expect(resolve(token, { contentId: 'foreign' }, { now })).rejects.toMatchObject({ status: 403 }); expect(readQuestion).not.toHaveBeenCalled();
  });
  test('current exact owned value or immutable snapshot supplies bytes; edited/noncanonical/foreign type never does', async () => {
    const token = createIFrameTextPreviewToken(claims(), { now }), question = { _id: questionId, type: 'iframe-embed', content };
    const readQuestion = jest.fn(async () => question), readSnapshots = jest.fn(async () => []);
    const resolve = createIFrameTextPreviewAssetResolver({ readQuestion, readSnapshots });
    expect((await resolve(token, claims(), { now })).bytes).toEqual(Buffer.from('\ufeff' + content.readingText));
    expect(readSnapshots).not.toHaveBeenCalled();
    readQuestion.mockResolvedValue({ ...question, content: { readingText: 'Changed' } });
    await expect(resolve(token, {}, { now })).rejects.toMatchObject({ status: 404 });
    readSnapshots.mockResolvedValue([question]); expect((await resolve(token, {}, { now })).sha256).toBe(claims().fileSHA256);
    for (const bad of [{ ...question, _id: '4'.repeat(24) }, { ...question, type: 'summary' }, { ...question, content: { readingText: ' ' + content.readingText } }]) {
      readSnapshots.mockResolvedValue([bad]); await expect(resolve(token, {}, { now })).rejects.toMatchObject({ status: 404 });
    }
  });
});
