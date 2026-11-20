import vm from 'node:vm';
import { expect, jest, test } from '@jest/globals';
import { memoryGameOwnedFixture } from '../../../../e2e/support/memoryGameFixtures.mjs';
import { renderNativeH5PPreview } from '../../services/h5pNativePreviewService.js';
import { createMediaPreviewURLs } from '../../services/h5pMediaMaterialization.js';
import { verifyH5PMediaToken } from '../../utils/h5pMediaToken.js';

const owner = '111111111111111111111111', quizId = '222222222222222222222222';
function fixture() {
  const assets = [], versions = ['333333333333333333333333', '444444444444444444444444'];
  const entries = versions.map((versionId, index) => {
    const source = memoryGameOwnedFixture(index ? 'beta' : 'alpha');
    const params = structuredClone(source.params);
    for (const card of params.cards) for (const name of ['image', 'match']) {
      const sourcePath = card[name].path, path = `media/${versionId}/${sourcePath}`;
      card[name].path = path;
      assets.push({ path, sourcePath, versionId, versionDigest: (index ? 'b' : 'a').repeat(64),
        questionId: index ? '666666666666666666666666' : '555555555555555555555555' });
    }
    // A text string equal to a media key must remain text, not become a URL.
    params.cards[0].description = params.cards[0].image.path;
    return { content: { library: source.library, params, metadata: source.metadata } };
  });
  return { library: 'H5P.Column 1.18', parameters: { content: entries },
    metadata: { title: 'Private media path map', preloadedDependencies: [
      { machineName: 'H5P.Column', majorVersion: 1, minorVersion: 18 },
      { machineName: 'H5P.MemoryGame', majorVersion: 1, minorVersion: 3 }
    ] }, packaging: { mediaAssets: assets } };
}
function runInitialization(html, originalGetCrossOrigin = jest.fn(() => null)) {
  const document = { baseURI: 'https://create.example.test/api/create/h5p-preview/quiz/fixture/render',
    createElement: () => ({}), getElementById: () => null };
  const sandbox = { document, URL, location: { origin: 'https://create.example.test' }, parent: { postMessage: jest.fn() }, setTimeout() {} };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  vm.runInContext(scripts[0][1], context);
  const newRunnable = jest.fn(() => null);
  sandbox.H5P = { jQuery: () => ({ ready: callback => callback() }), init() {}, newRunnable, instances: [], getCrossOrigin: originalGetCrossOrigin };
  vm.runInContext(scripts.at(-1)[1], context);
  return { runnable: newRunnable.mock.calls[0][0], integration: sandbox.H5PIntegration, H5P: sandbox.H5P };
}
test('actual native initialization rewrites each namespaced image path to its own signed absolute URL before creating the H5P runnable', async () => {
  const document = fixture(), original = structuredClone(document);
  const mediaUrls = createMediaPreviewURLs(document, { owner, quizId });
  const html = await renderNativeH5PPreview(document, { contentId: 'owned-media-fixture', mediaUrls });
  const { runnable, integration } = runInitialization(html);
  const params = JSON.parse(JSON.stringify(runnable.params));
  expect(JSON.parse(integration.contents['cid-owned-media-fixture'].jsonContent)).toEqual(params);
  const paths = [];
  for (const [index, entry] of params.content.entries()) {
    const originals = original.parameters.content[index].content.params.cards;
    for (const [cardIndex, card] of entry.content.params.cards.entries()) {
      for (const key of ['image', 'match']) {
        const source = originals[cardIndex][key], asset = document.packaging.mediaAssets.find(asset => asset.path === source.path);
        const url = new URL(card[key].path); paths.push(url.href);
        expect(url.origin).toBe('https://create.example.test');
        expect(url.pathname).toBe(`/api/create/h5p-preview/media-assets/${asset.versionId}/${asset.sourcePath}`);
        expect(verifyH5PMediaToken(url.searchParams.get('token'), { userId: owner, quizId, questionId: asset.questionId,
          versionId: asset.versionId, versionDigest: asset.versionDigest, assetPath: asset.sourcePath })).not.toBeNull();
        expect(card[key].copyright).toEqual(source.copyright);
      }
      expect(card.description).toBe(originals[cardIndex].description);
      expect(card.imageAlt).toBe(originals[cardIndex].imageAlt);
      expect(card.matchAlt).toBe(originals[cardIndex].matchAlt);
    }
  }
  expect(new Set(paths).size).toBe(8);
  expect(document).toEqual(original);
  expect(html).not.toContain('h5p-private-media');
  expect(html).not.toContain('.bin');
});
test('only exact mapped capability URLs get anonymous image loading; ordinary and external file policies are unchanged', async () => {
  const document = fixture(), mediaUrls = createMediaPreviewURLs(document, { owner, quizId });
  const originalPolicy = jest.fn(() => 'original-policy');
  const initialized = runInitialization(await renderNativeH5PPreview(document, { contentId: 'canvas-media', mediaUrls }), originalPolicy);
  const signedFile = initialized.runnable.params.content[0].content.params.cards[0].image;
  expect(initialized.H5P.getCrossOrigin(signedFile)).toBe('anonymous');
  expect(initialized.H5P.getCrossOrigin(signedFile.path)).toBe('anonymous');
  expect(originalPolicy).not.toHaveBeenCalled();
  const external = { path: 'https://elsewhere.example/image.png' };
  expect(initialized.H5P.getCrossOrigin(external)).toBe('original-policy');
  expect(originalPolicy).toHaveBeenLastCalledWith(external);
  expect(initialized.H5P.getCrossOrigin({ path: `${signedFile.path}&altered=1` })).toBe('original-policy');
  const ordinary = runInitialization(await renderNativeH5PPreview(document, { contentId: 'ordinary-media' }), originalPolicy);
  expect(ordinary.H5P.getCrossOrigin).toBe(originalPolicy);
});
test('an unmapped path is not rewritten and a preview without a media map leaves its native parameters unchanged', async () => {
  const document = fixture();
  const mediaUrls = createMediaPreviewURLs(document, { owner, quizId });
  const path = document.parameters.content[0].content.params.cards[0].image.path;
  delete mediaUrls[path];
  const mapped = runInitialization(await renderNativeH5PPreview(document, { contentId: 'partial-map', mediaUrls }));
  expect(mapped.runnable.params.content[0].content.params.cards[0].image.path).toBe(path);
  const untouched = runInitialization(await renderNativeH5PPreview(document, { contentId: 'no-map' }));
  expect(JSON.parse(JSON.stringify(untouched.runnable.params))).toEqual(document.parameters);
});
test('the recursive map also rewrites a saved audio array without changing its MIME or copyright', async () => {
  const document = fixture(), versionId = '333333333333333333333333';
  const audio = { path: `media/${versionId}/audio/teacher.wav`, mime: 'audio/wav',
    copyright: { license: 'CC BY-SA', licenseVersion: '4.0', author: 'Synthetic teacher' } };
  document.parameters.content[0].content.params.cards[0].audio = [audio];
  const asset = { path: audio.path, sourcePath: 'audio/teacher.wav', versionId, versionDigest: 'a'.repeat(64),
    questionId: '555555555555555555555555' };
  document.packaging.mediaAssets.push(asset);
  const mediaUrls = createMediaPreviewURLs(document, { owner, quizId });
  const initialized = runInitialization(await renderNativeH5PPreview(document, { contentId: 'saved-audio', mediaUrls }));
  const copied = initialized.runnable.params.content[0].content.params.cards[0].audio[0];
  const url = new URL(copied.path);
  expect(url.pathname).toBe(`/api/create/h5p-preview/media-assets/${versionId}/audio/teacher.wav`);
  expect(verifyH5PMediaToken(url.searchParams.get('token'), { userId: owner, quizId, questionId: asset.questionId,
    versionId, versionDigest: asset.versionDigest, assetPath: asset.sourcePath })).not.toBeNull();
  expect(copied.mime).toBe(audio.mime);
  expect(JSON.parse(JSON.stringify(copied.copyright))).toEqual(audio.copyright);
  expect(audio.path).toBe(`media/${versionId}/audio/teacher.wav`);
});
