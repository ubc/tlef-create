import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { describe, expect, jest, test } from '@jest/globals';
import { saveNativeH5PDocument, saveNativeH5PDocumentAndRecord } from '../../services/h5pEditorService.js';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const user = { id: '507f1f77bcf86cd799439012' };
const rewrite = value => Array.isArray(value) ? value.map(rewrite) : value && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
    key === 'path' && typeof child === 'string' ? child.replace(/#tmp$/, '') : rewrite(child)])) : value;
function fixture() {
  const assets = ['a', 'b'].map((name, index) => {
    const bytes = Buffer.from(`verified PNG payload ${name}`);
    return { path: `media/${String(index + 1).repeat(24)}/images/1.png`, bytes, sha256: sha(bytes) };
  });
  return { library: 'H5P.MemoryGame 1.3', metadata: { title: 'Owned activity', license: 'CC BY', licenseVersion: '4.0', authors: [{ name: 'Teacher', role: 'Author' }] },
    parameters: { cards: assets.map(asset => ({ image: { path: asset.path, mime: 'image/png' }, description: 'Saved description', audio: [], matchAudio: [] })),
      l10n: { labelInstructions: 'Keep my instructions' }, lookNFeel: { themeColor: null } }, packaging: { mediaAssets: assets } };
}
function harness() {
  const files = new Map(); let stored; let next = 0;
  const editor = {
    temporaryFileManager: {
      addFile: jest.fn(async (_path, stream) => {
        const chunks = []; for await (const chunk of stream) chunks.push(chunk);
        const filename = `images/owned-${++next}.png`; files.set(filename, Buffer.concat(chunks)); return filename;
      }),
      deleteFile: jest.fn(async () => {})
    },
    saveOrUpdateContentReturnMetaData: jest.fn(async (_id, params, metadata) => {
      stored = rewrite(params); return { id: 'new-owned-content', metadata };
    }),
    contentManager: {
      getContentParameters: jest.fn(async () => stored),
      getContentFileStream: jest.fn(async (_id, filename) => Readable.from([files.get(filename)]))
    },
    deleteContent: jest.fn(async () => {})
  };
  return { editor, files };
}

describe('private media materialization saved into the official editor', () => {
  test('copies colliding source names as owned temporary files and verifies permanent bytes without changing the private document', async () => {
    const { editor } = harness(), document = fixture(), before = structuredClone(document.parameters);
    const result = await saveNativeH5PDocument(editor, document, user);
    expect(result.metadata).toEqual(document.metadata);
    expect(document.parameters).toEqual(before);
    expect(editor.saveOrUpdateContentReturnMetaData.mock.calls[0][1]).toMatchObject({
      cards: [{ image: { path: 'images/owned-1.png#tmp' } }, { image: { path: 'images/owned-2.png#tmp' } }],
      l10n: { labelInstructions: 'Keep my instructions' }, lookNFeel: { themeColor: null }
    });
    expect(editor.contentManager.getContentFileStream).toHaveBeenNthCalledWith(1, result.id, 'images/owned-1.png', user);
    expect(editor.contentManager.getContentFileStream).toHaveBeenNthCalledWith(2, result.id, 'images/owned-2.png', user);
    expect(editor.temporaryFileManager.deleteFile).toHaveBeenNthCalledWith(1, 'images/owned-1.png', user);
    expect(editor.temporaryFileManager.deleteFile).toHaveBeenNthCalledWith(2, 'images/owned-2.png', user);
    expect(editor.deleteContent).not.toHaveBeenCalled();
  });
  test.each(['checksum', 'missing', 'unused', 'unsafe'])('refuses an invalid %s manifest before creating any content', async kind => {
    const { editor } = harness(), document = fixture();
    if (kind === 'checksum') document.packaging.mediaAssets[0].bytes = Buffer.from('changed');
    if (kind === 'missing') document.packaging.mediaAssets.pop();
    if (kind === 'unused') document.parameters.cards.pop();
    if (kind === 'unsafe') document.packaging.mediaAssets[0].path = '../image.png';
    await expect(saveNativeH5PDocument(editor, document, user)).rejects.toMatchObject({ code: 'H5P_MEDIA_SAVE_FAILED' });
    expect(editor.temporaryFileManager.addFile).not.toHaveBeenCalled();
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
  test.each(['missing path', 'changed bytes', 'unavailable file'])('rolls back the newly saved content on a silent Lumi copy failure: %s', async kind => {
    const { editor } = harness();
    if (kind === 'missing path') editor.contentManager.getContentParameters.mockResolvedValue({ cards: [] });
    if (kind === 'changed bytes') editor.contentManager.getContentFileStream.mockImplementation(async () => Readable.from([Buffer.from('corrupt')]));
    if (kind === 'unavailable file') editor.contentManager.getContentFileStream.mockRejectedValue(new Error('Copy did not finish'));
    const createRecord = jest.fn();
    await expect(saveNativeH5PDocumentAndRecord({ editor, document: fixture(), user, createRecord })).rejects.toThrow();
    expect(createRecord).not.toHaveBeenCalled();
    expect(editor.deleteContent).toHaveBeenCalledWith('new-owned-content', user);
    expect(editor.temporaryFileManager.deleteFile).toHaveBeenCalledTimes(2);
  });
  test('cleans the already uploaded file when the next upload fails, without deleting an existing activity', async () => {
    const { editor } = harness();
    editor.temporaryFileManager.addFile.mockImplementationOnce(async () => 'images/first.png').mockRejectedValueOnce(new Error('Storage unavailable'));
    await expect(saveNativeH5PDocument(editor, fixture(), user)).rejects.toThrow('Storage unavailable');
    expect(editor.temporaryFileManager.deleteFile).toHaveBeenCalledWith('images/first.png', user);
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
    expect(editor.deleteContent).not.toHaveBeenCalled();
  });
  test('removes the new copied activity if its application ownership record cannot be committed', async () => {
    const { editor } = harness(), error = new Error('Database unavailable');
    await expect(saveNativeH5PDocumentAndRecord({ editor, document: fixture(), user,
      createRecord: jest.fn(async () => { throw error; }) })).rejects.toBe(error);
    expect(editor.deleteContent).toHaveBeenCalledWith('new-owned-content', user);
    expect(editor.temporaryFileManager.deleteFile).toHaveBeenCalledTimes(2);
  });
});
