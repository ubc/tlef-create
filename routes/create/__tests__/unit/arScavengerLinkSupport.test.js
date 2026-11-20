import { afterEach, expect, jest, test } from '@jest/globals';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { arScavengerLinkFixture } from '../fixtures/arScavengerLinkFixture.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { admitArScavengerStoreInventory } from '../../services/arScavengerStoreInventory.js';
import { certifyArScavengerPreviewDocument, prepareArScavengerPreviewDocument, arScavengerPreviewSandbox } from '../../services/arScavengerPreviewPolicy.js';
import { arScavengerLinkSupportScript } from '../../services/arScavengerLinkSupport.js';
import { renderNativeH5PPreview, renderMixedActivityPreview } from '../../services/h5pNativePreviewService.js';
import { initializeLumi, renderContent, renderPlayerPage } from '../../services/lumiService.js';

const libraries = getStudioCatalog().libraries;
const clone = value => JSON.parse(JSON.stringify(value));
afterEach(() => { jest.restoreAllMocks(); });
async function fixture(url) {
  const f = arScavengerLinkFixture(url), before = clone(f.source);
  const admitted = await admitArScavengerStoreInventory({ document: f.source, libraries, readAsset: filename => f.files.get(filename) });
  const document = { ...clone(f.source), packaging: { arScavenger: { assets: admitted.typedAssets }, arSourceMetadata: clone(f.source.metadata),
    arAssets: admitted.typedAssets.map(asset => ({ ...asset, bytes: f.files.get(asset.path) })) } };
  await certifyArScavengerPreviewDocument(document, { sourceDocument: f.source, files: f.files, libraries });
  expect(f.source).toEqual(before); return { ...f, document, profile: prepareArScavengerPreviewDocument(document) };
}
function runDOM(mode, f) {
  return JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL('../../../../scripts/support/ar-scavenger-link-dom-check.mjs', import.meta.url)),
    mode, JSON.stringify(f.profile.linkURLs), JSON.stringify(f.source.parameters.markers[3].interaction.interaction.params)],
  { encoding: 'utf8', timeout: 10000 }));
}

test('only the full sealed actual source derives popup capability and browser-equivalent exact URLs', async () => {
  const f = await fixture(); expect(f.profile).toMatchObject({ camera: true, recording: false, popups: true,
    linkURLs: ['https://example.test/lesson?first=1&second=2'] });
  expect(f.files.size).toBe(8); expect(f.source.parameters.markers[1].interaction.interaction.library).toBe('H5P.SingleChoiceSet 1.11');
  expect(arScavengerPreviewSandbox(false, true)).toBe('allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
  expect(arScavengerPreviewSandbox(true, true)).toContain('allow-downloads allow-popups');
  expect(arScavengerPreviewSandbox(false, 'true')).not.toContain('allow-popups');
  expect(() => prepareArScavengerPreviewDocument({ ...f.document, popups: true })).toThrow();
  f.document.parameters.markers[3].interaction.interaction.params.linkWidget.url = 'https://different.example.test/';
  expect(() => prepareArScavengerPreviewDocument(f.document)).toThrow();
});

test('real pinned native Link is protected before its immediate click without changing URL, title, target or parameters', async () => {
  expect(runDOM('immediate', await fixture())).toMatchObject({ passed: true, mode: 'immediate' });
});

test('lazy actual anchors receive explicit opener/referrer protection before the next user action', async () => {
  expect(runDOM('lazy', await fixture())).toEqual({ passed: true, mode: 'lazy' });
});

test.each(['_blank', 'named-window'])('arbitrary reading links cannot acquire the sealed native Link popup privilege (%s)', async target => {
  expect(runDOM(target, await fixture())).toEqual({ passed: true, mode: target });
});

test('normal native renderer installs support before creating the runnable and preserves native parameters', async () => {
  const f = await fixture(), before = clone(f.document.parameters);
  const html = await renderNativeH5PPreview(f.document, { contentId: 'ar-link' });
  expect(html).toContain('installArScavengerLinkSupport');
  expect(html.indexOf('installArScavengerLinkSupport')).toBeLessThan(html.indexOf('H5P.newRunnable('));
  expect(f.document.parameters).toEqual(before);
  const ordinary = await renderNativeH5PPreview({ library: 'H5P.AdvancedText 1.1', parameters: { text: '<p>Read.</p>' }, metadata: { title: 'Read' } });
  expect(ordinary).not.toContain('installArScavengerLinkSupport');
});

test('concurrent SDK renderer calls inherit only their own sealed per-call context, never a model flag', async () => {
  const f = await fixture(), { h5pPlayer } = await initializeLumi();
  const model = id => ({ contentId: id, scripts: ['/native.js'], styles: [], popups: true,
    integration: { contents: { [`cid-${id}`]: { library: 'H5P.ARScavenger 1.4' } } } });
  jest.spyOn(h5pPlayer, 'render').mockImplementation(async id => { await Promise.resolve(); return renderPlayerPage(model(id)); });
  const [authorized, ordinary] = await Promise.all([renderContent('verified', { id: 'owner' }, {}, f.document), renderContent('ordinary')]);
  expect(authorized).toContain('installArScavengerLinkSupport');
  expect(authorized.indexOf('installArScavengerLinkSupport')).toBeLessThan(authorized.indexOf('src="/native.js"'));
  expect(ordinary).not.toContain('installArScavengerLinkSupport');
  expect(renderPlayerPage(model('forged'))).not.toContain('installArScavengerLinkSupport');
});

test('Mixed delegates popup escape only to its verified AR item; ordinary and recording siblings gain none', () => {
  const html = renderMixedActivityPreview({ items: [{ title: 'AR Link', camera: true, popups: true, recording: false },
    { title: 'AR without Link', camera: true, popups: false, recording: true }, { title: 'Ordinary', camera: false, popups: true }] });
  const frames = [...html.matchAll(/<iframe[\s\S]*?<\/iframe>/gu)].map(match => match[0]);
  expect(frames[0]).toContain(`sandbox="${arScavengerPreviewSandbox(false, true)}"`);
  expect(frames[0]).toContain("camera *; microphone 'none'");
  expect(frames[1]).toContain(`sandbox="${arScavengerPreviewSandbox(true, false)}"`);
  expect(frames[2]).not.toMatch(/allow-popups|allow-same-origin/u);
});
