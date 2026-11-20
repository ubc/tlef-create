import { beforeEach, expect, jest, test } from '@jest/globals';

const owner = '1'.repeat(24), findOne = jest.fn(), resolveProfile = jest.fn(), renderContent = jest.fn();
jest.unstable_mockModule('../../models/H5PContent.js', () => ({ default: { findOne } }));
jest.unstable_mockModule('../../models/Quiz.js', () => ({ default: { findOne: jest.fn() } }));
jest.unstable_mockModule('../../middleware/auth.js', () => ({ authenticateToken: (_req, _res, next) => next() }));
jest.unstable_mockModule('../../services/llmService.js', () => ({ default: { streamCompletion: jest.fn() } }));
jest.unstable_mockModule('../../services/h5pExportService.js', () => ({ buildNativeH5PDocument: jest.fn() }));
jest.unstable_mockModule('../../services/studioGenerationJobs.js', () => ({ default: {}, serializeStudioJob: value => value }));
jest.unstable_mockModule('../../services/arScavengerOwnedPreviewService.js', () => ({ resolveOwnedArScavengerPreview: resolveProfile }));
jest.unstable_mockModule('../../services/lumiService.js', () => ({ getEditor: jest.fn(), toLumiUser: value => value,
  getSystemUser: jest.fn(), finalizeContentOwnership: jest.fn(), getH5PExpressRouter: jest.fn(), importH5PContent: jest.fn(), renderContent }));
const { default: router } = await import('../../controllers/h5pEditorController.js');
// Exercise the installed route handler directly. No listener, DB, native
// runtime, authentication bypass in production or external transport is used.
function invoke(path) {
  const layer = router.stack.find(item => item.route?.path === path), handle = layer.route.stack.at(-1).handle;
  return new Promise(resolve => {
    const result = { headers: {}, removed: [] }, res = {
      setHeader: (key, value) => { result.headers[key] = value; },
      removeHeader: key => { result.removed.push(key); },
      status: status => { result.status = status; return res; },
      type: type => { result.type = type; return res; },
      send: body => { result.body = body; resolve(result); },
      json: body => { result.body = body; resolve(result); }
    };
    handle({ params: { contentId: 'owned-ar' }, user: { id: owner } }, res, error => resolve({ ...result, error }));
  });
}
beforeEach(() => {
  jest.clearAllMocks(); findOne.mockResolvedValue({ owner, lumiContentId: 'owned-ar' });
  renderContent.mockResolvedValue('<!doctype html><p>Native player</p>');
  resolveProfile.mockResolvedValue({ camera: false, recording: false });
});
test('device profile serializes only validated booleans, never internal source or private assets', async () => {
  resolveProfile.mockResolvedValue({ camera: true, recording: true, document: { parameters: { private: true } }, scoringPolicy: { markers: [] } });
  const result = await invoke('/contents/:contentId/device-profile');
  expect(result.status).toBe(200); expect(result.body.data).toEqual({ camera: true, recording: true, popups: false });
  expect(result.headers['Cache-Control']).toBe('private, no-store');
  expect(resolveProfile).toHaveBeenCalledWith({ contentId: 'owned-ar', owner });
  expect(JSON.stringify(result.body)).not.toMatch(/private|document|scoringPolicy|markers/u);
});
test.each([false, true])('AR Studio response grants microphone=%s solely from validated profile', async recording => {
  const document = { library: 'H5P.ARScavenger 1.4' }; resolveProfile.mockResolvedValue({ camera: true, recording, document });
  const result = await invoke('/contents/:contentId/preview');
  expect(result.headers['Content-Security-Policy']).toBe(`sandbox allow-scripts allow-same-origin${recording ? ' allow-downloads' : ''}`);
  expect(result.headers['Permissions-Policy']).toBe(`camera=(self), microphone=${recording ? '(self)' : '()'}`);
  expect(result.headers['Cache-Control']).toBe('private, no-store'); expect(result.headers['X-Frame-Options']).toBe('SAMEORIGIN');
  expect(renderContent.mock.calls[0][3]).toBe(document);
});
test('ordinary Studio response keeps existing toolbar and policy behavior', async () => {
  const result = await invoke('/contents/:contentId/preview');
  expect(result.removed).toContain('Content-Security-Policy'); expect(result.headers['Permissions-Policy']).toBeUndefined();
  expect(renderContent).toHaveBeenCalledWith('owned-ar', { id: owner }, {
    showFrame: true, showDownloadButton: true, showLicenseButton: true, showEmbedButton: false, showH5PIcon: true
  });
});
test('invalid actual AR bytes fail before rendering or granting device headers', async () => {
  resolveProfile.mockRejectedValue(Object.assign(new Error('AR preview unavailable'), { code: 'AR_PREVIEW_UNSAFE', status: 422 }));
  const result = await invoke('/contents/:contentId/preview');
  expect(result.error).toMatchObject({ code: 'AR_PREVIEW_UNSAFE', status: 422 });
  expect(renderContent).not.toHaveBeenCalled(); expect(result.headers['Permissions-Policy']).toBeUndefined();
});
test('non-owned content cannot reach resource reads or rendering', async () => {
  findOne.mockResolvedValue(null); const result = await invoke('/contents/:contentId/preview');
  expect(result.status).toBe(404); expect(resolveProfile).not.toHaveBeenCalled(); expect(renderContent).not.toHaveBeenCalled();
});

test.each([false, true])('saved AR Link popup privilege is independent of recording=%s and serialized without URLs', async recording => {
  resolveProfile.mockResolvedValue({ camera: true, recording, popups: true, linkURLs: ['https://private.example.test/'], document: { library: 'H5P.ARScavenger 1.4' } });
  const profile = await invoke('/contents/:contentId/device-profile');
  expect(profile.body.data).toEqual({ camera: true, recording, popups: true });
  expect(JSON.stringify(profile.body)).not.toContain('private.example');
  const preview = await invoke('/contents/:contentId/preview');
  expect(preview.headers['Content-Security-Policy']).toBe(`sandbox allow-scripts allow-same-origin${recording ? ' allow-downloads' : ''} allow-popups allow-popups-to-escape-sandbox`);
  expect(preview.headers['Permissions-Policy']).toBe(`camera=(self), microphone=${recording ? '(self)' : '()'}`);
});
