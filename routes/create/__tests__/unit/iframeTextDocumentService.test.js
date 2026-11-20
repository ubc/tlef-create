import { describe, expect, jest, test } from '@jest/globals';
import { Readable } from 'node:stream';
import { buildIFrameTextDocument, materializeIFrameTextDocument, verifyTypedIFrameAssets,
  saveIFrameTextDocument, saveIFrameTextDocumentAndRecord, sameIFrameTextJSON } from '../../services/iframeTextDocumentService.js';

const doc = () => materializeIFrameTextDocument(buildIFrameTextDocument({ content: { readingText: 'Read <code> as inert text. 中文 café.' } }));
const clone = value => JSON.parse(JSON.stringify(value));
function fixture() {
  const document = doc(), files = new Map([['media/existing.bin', Buffer.from('actual pre-existing media')]]);
  let content = { library: document.library, params: { params: clone(document.parameters), metadata: clone(document.metadata) } };
  const editor = { contentManager: { listContentFiles: jest.fn(async () => [...files.keys()]),
    getContentFileStream: jest.fn(async (_id, path) => { if (!files.has(path)) throw new Error('Missing fixture file'); return Readable.from([files.get(path)]); }),
    addContentFile: jest.fn(async (_id, path, stream) => { const chunks = []; for await (const chunk of stream) chunks.push(chunk); files.set(path, Buffer.concat(chunks)); }) },
  saveOrUpdateContentReturnMetaData: jest.fn(async (_id, params, metadata, library) => { content = { library, params: { params: clone(params), metadata: clone(metadata) } }; return { id: 'saved-owned' }; }),
  getContent: jest.fn(async () => clone(content)), deleteContent: jest.fn(async () => files.clear()) };
  return { document, files, editor };
}
describe('typed permanent IFrame TXT boundaries', () => {
  test('portable checkpoint materializes to exact typed bytes and roundtrips VM clone without prototype dependence', () => {
    const checkpoint = buildIFrameTextDocument({ content: { readingText: 'Body' } }), materialized = materializeIFrameTextDocument(structuredClone(checkpoint));
    expect(JSON.parse(JSON.stringify(checkpoint))).toEqual(checkpoint); expect(checkpoint.packaging).not.toHaveProperty('textAssets');
    expect(verifyTypedIFrameAssets(materialized).assets[0].bytes).toEqual(Buffer.from('\ufeffBody'));
    expect(sameIFrameTextJSON([1], new Array(2).fill(1, 0, 1))).toBe(false);
    expect(sameIFrameTextJSON([1, undefined], [1])).toBe(false); expect(sameIFrameTextJSON([1, 2], [2, 1])).toBe(false);
    expect(sameIFrameTextJSON({ a: 1, b: [2] }, structuredClone({ b: [2], a: 1 }))).toBe(true);
  });
  test.each(['file bytes', 'hash', 'source', 'extra setting', 'missing asset', 'duplicate', 'lookalike only'])('rejects changed %s before allocating content', async change => {
    const { editor, document } = fixture();
    if (change === 'file bytes') document.packaging.textAssets[0].bytes = Buffer.from('different');
    if (change === 'hash') document.packaging.textAssets[0].sha256 = '0'.repeat(64);
    if (change === 'source') document.parameters.source = 'https://foreign.invalid/file.txt';
    if (change === 'extra setting') document.parameters.extra = true;
    if (change === 'missing asset') document.packaging.textAssets = [];
    if (change === 'duplicate') document.packaging.textAssets.push(document.packaging.textAssets[0]);
    if (change === 'lookalike only') { document.library = 'H5P.Column 1.18'; document.parameters = { metadata: { library: 'H5P.IFrameEmbed 1.0', params: document.parameters } }; }
    await expect(saveIFrameTextDocument(editor, document, {})).rejects.toBeDefined();
    expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
  test('saves permanent scalar source before same-id ordinary save, preserving every original file', async () => {
    const { editor, document, files } = fixture(), original = Buffer.from(files.get('media/existing.bin'));
    const result = await saveIFrameTextDocument(editor, document, {});
    expect(result.id).toBe('saved-owned'); expect(editor.saveOrUpdateContentReturnMetaData).toHaveBeenCalledTimes(2);
    expect(editor.saveOrUpdateContentReturnMetaData.mock.calls[1][0]).toBe(result.id);
    expect(files.get('media/existing.bin')).toEqual(original); expect(files.get(document.parameters.source)).toEqual(document.packaging.textAssets[0].bytes);
    expect(editor.deleteContent).not.toHaveBeenCalled();
  });
  test.each(['params', 'metadata', 'existing media', 'collision', 'abort', 'record'])('rolls back a newly allocated activity on %s corruption/cancellation', async mode => {
    const { editor, document, files } = fixture(), initial = editor.saveOrUpdateContentReturnMetaData.getMockImplementation();
    if (mode === 'params' || mode === 'metadata') editor.saveOrUpdateContentReturnMetaData.mockImplementation(async (...args) => {
      const result = await initial(...args); if (args[0]) editor.getContent.mockResolvedValue({ library: document.library,
        params: { params: { ...document.parameters, ...(mode === 'params' ? { height: '10px' } : {}) }, metadata: { ...document.metadata, ...(mode === 'metadata' ? { title: 'Changed' } : {}) } } }); return result;
    });
    const adding = editor.contentManager.addContentFile.getMockImplementation(), controller = new AbortController();
    if (mode === 'existing media' || mode === 'abort') editor.contentManager.addContentFile.mockImplementation(async (...args) => {
      await adding(...args); if (mode === 'abort') controller.abort(); else files.set('media/existing.bin', Buffer.from('changed'));
    });
    if (mode === 'collision') files.set(document.parameters.source, Buffer.from('collision'));
    if (mode === 'record') await expect(saveIFrameTextDocumentAndRecord({ editor, document, user: {}, createRecord: async () => { throw new Error('DB fixture rejection'); } })).rejects.toThrow('DB fixture rejection');
    else await expect(saveIFrameTextDocument(editor, document, {}, { signal: controller.signal })).rejects.toBeDefined();
    expect(editor.deleteContent).toHaveBeenCalledWith('saved-owned', {});
  });
  test('mixed media requires its owned initial saver and retains resulting permanent params', async () => {
    const { editor, document } = fixture(); document.packaging.mediaAssets = [{ path: 'media/existing.bin' }];
    await expect(saveIFrameTextDocument(editor, document, {})).rejects.toThrow('owned media saver');
    const saveInitial = jest.fn(() => editor.saveOrUpdateContentReturnMetaData(undefined, document.parameters, document.metadata, document.library, {}));
    await saveIFrameTextDocument(editor, document, {}, { saveInitial }); expect(saveInitial).toHaveBeenCalledTimes(1);
  });
});
