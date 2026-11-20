import { afterEach, describe, expect, jest, test } from '@jest/globals';
const editor = { getContent: jest.fn(), saveOrUpdateContentReturnMetaData: jest.fn() };
jest.unstable_mockModule('../../services/lumiService.js', () => ({ getEditor: () => editor, getSystemUser: () => ({ id: 'system' }),
  toLumiUser: value => value, finalizeContentOwnership: () => {} }));
const { cloneDocument, createVersion } = await import('../../services/authoring/artifactVersionService.js');
const { default: H5PContent } = await import('../../models/H5PContent.js');
const { AuthoringVersion, AuthoringSession } = await import('../../models/StudioAuthoring.js');
afterEach(() => jest.restoreAllMocks());
const owner = '1'.repeat(24), session = { _id: '2'.repeat(24), owner }, run = { _id: '3'.repeat(24) };
const iframe = source => ({ library: 'H5P.IFrameEmbed 1.0', params: { width: '500px', minWidth: '300px', height: '500px', resizeSupported: true, source } });
describe('actual Restore clone path refuses local scalar file loss before a new version', () => {
  test.each(['root', 'column', 'book'])('%s local reading cannot reach save/createVersion side effects', async mode => {
    const child = iframe('iframe-text/reading-' + 'a'.repeat(64) + '.txt');
    const native = mode === 'root' ? { library: child.library, params: { params: child.params, metadata: { title: 'Reading' } } }
      : { library: mode === 'book' ? 'H5P.InteractiveBook 1.11' : 'H5P.Column 1.18', params: { params: mode === 'book' ? { chapters: [{ library: 'H5P.Column 1.18', params: { content: [{ content: child }] } }] } : { content: [{ content: child }] }, metadata: { title: 'Reading' } } };
    editor.getContent.mockResolvedValue(native); editor.saveOrUpdateContentReturnMetaData.mockClear();
    jest.spyOn(H5PContent, 'findOne').mockResolvedValue({ owner, lumiContentId: 'owned-reading' });
    const init = jest.spyOn(AuthoringVersion, 'init').mockResolvedValue(undefined), create = jest.spyOn(AuthoringVersion, 'create').mockResolvedValue({});
    // The production Restore branch evaluates this same awaited clone as the
    // document argument before it can enter createVersion.
    await expect((async () => createVersion({ session, run, representation: 'native-fork',
      document: await cloneDocument('owned-reading', owner) }))()).rejects.toMatchObject({ code: 'AUTHORING_IFRAME_TEXT_CLONE_UNSUPPORTED' });
    expect(init).not.toHaveBeenCalled(); expect(create).not.toHaveBeenCalled(); expect(editor.saveOrUpdateContentReturnMetaData).not.toHaveBeenCalled();
  });
  test.each(['https://example.invalid/course', 'http://example.invalid/course'])('existing explicit remote manual source %s remains a URL-only clone without fetching it', async source => {
    const child = iframe(source), native = { library: child.library, params: { params: child.params, metadata: { title: 'Existing remote manual iframe' } } };
    editor.getContent.mockResolvedValue(native); jest.spyOn(H5PContent, 'findOne').mockResolvedValue({ owner });
    const result = await cloneDocument('owned-remote', owner);
    expect(result.parameters).toEqual(child.params); expect(result.parameters.source).toBe(source); expect(result).not.toHaveProperty('packaging');
  });
});
