import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { decodeHTML } from 'entities';
import { chromium } from '@playwright/test';
import { multimediaChoiceOwnedFixture } from './multimediaChoiceFixtures.mjs';
import { renderNativeH5PPreview } from '../../routes/create/services/h5pNativePreviewService.js';

// Observation only: this runner does not make an accessibility acceptance claim.
const output = path.resolve(process.argv[2] || 'output/h5p-ai-batch14/offline-header-zoom-aria-diagnostic-2026-10-15');
assert.ok(output.startsWith(path.resolve('output/h5p-ai-batch14') + path.sep));
await mkdir(output, { recursive: true });
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const fixture = multimediaChoiceOwnedFixture({ header: true });
const sourceBefore = JSON.stringify(fixture.params);
const libraryPath = 'routes/create/h5p-libs/H5P.MultiMediaChoice-0.3/dist/h5p-multi-media-choice.js';
const bundleBeforeSha256 = sha(await readFile(libraryPath));
const native = { library: fixture.library, parameters: structuredClone(fixture.params), metadata: {
  ...structuredClone(fixture.metadata), title: fixture.title, mainLibrary: 'H5P.MultiMediaChoice',
  preloadedDependencies: [{ machineName: 'H5P.MultiMediaChoice', majorVersion: 0, minorVersion: 3 },
    { machineName: 'H5P.Image', majorVersion: 1, minorVersion: 1 }] } };
const html = await renderNativeH5PPreview(native, { libraryBasePath: '/libs', coreBasePath: '/core', contentBasePath: '/content',
  mediaUrls: Object.fromEntries(fixture.media.map(file => [file.filename, `/content/${file.filename}`])) });
const libraries = path.resolve('routes/create/h5p-libs'), core = path.resolve('routes/create/h5p-core');
const errors = [], externalRequests = [], servedAssetHashes = {};
let base, browser, context;
const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, base), headers = { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' };
  if (url.pathname === '/view') { response.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' });
    response.end('<iframe title="Header ARIA diagnostic" sandbox="allow-scripts" src="/player" style="width:100%;height:2400px;border:0"></iframe>'); return; }
  if (url.pathname === '/player') { response.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' }); response.end(html); return; }
  if (url.pathname.startsWith('/content/')) { const bytes = fixture.images.get(url.pathname.slice('/content/'.length));
    response.writeHead(bytes ? 200 : 404, { ...headers, 'Content-Type': 'image/png' }); response.end(bytes); return; }
  const root = url.pathname.startsWith('/libs/') ? libraries : url.pathname.startsWith('/core/') ? core : null;
  if (!root) { response.writeHead(url.pathname === '/favicon.ico' ? 204 : 404); response.end(); return; }
  const file = path.resolve(root, decodeURIComponent(url.pathname.slice(6)));
  if (!file.startsWith(root + path.sep)) { response.writeHead(403); response.end(); return; }
  try { const bytes = await readFile(file); servedAssetHashes[url.pathname] = sha(bytes);
    const type = file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream';
    response.writeHead(200, { ...headers, 'Content-Type': type }); response.end(bytes); }
  catch { errors.push(`Missing ${path.relative(root, file)}`); response.writeHead(404); response.end(); }
});
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch(); context = await browser.newContext({ viewport: { width: 1100, height: 1000 } });
  await context.route('**/*', async route => { if (new URL(route.request().url()).origin === base) await route.continue();
    else { externalRequests.push(new URL(route.request().url()).origin); await route.abort(); } });
  const page = await context.newPage(); page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(`${base}/view`);
  const frame = page.frames().find(item => item.url() === `${base}/player`); assert.ok(frame);
  await frame.waitForFunction(() => window.H5P?.instances?.[0]?.content && document.querySelector('.h5p-question-image-wrap[role="button"]'));
  const wrap = frame.locator('.h5p-question-image-wrap[role="button"]'); await wrap.waitFor({ state: 'visible' });
  await wrap.locator('img').evaluate(image => image.decode());
  const runtimeBefore = await frame.evaluate(() => {
    window.__headerAriaKeys = [];
    document.addEventListener('keydown', event => window.__headerAriaKeys.push({ key: event.key, trusted: event.isTrusted }), true);
    return JSON.stringify(window.H5P.instances[0].params);
  });
  const observe = phase => frame.evaluate(phase => {
    const wrap = document.querySelector('.h5p-question-image-wrap[role="button"]'), image = wrap.querySelector('img');
    const rect = wrap.getBoundingClientRect();
    return { phase, role: wrap.getAttribute('role'), ariaLabel: wrap.getAttribute('aria-label'), ariaExpanded: wrap.getAttribute('aria-expanded'),
      focused: document.activeElement === wrap, visible: rect.width > 0 && rect.height > 0 && getComputedStyle(wrap).visibility !== 'hidden',
      className: wrap.className, bounds: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      image: { alt: image.alt, title: image.title, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight } };
  }, phase);
  const observations = [await observe('initial-collapsed')];
  await wrap.focus(); await page.keyboard.press('Space');
  await frame.waitForFunction(() => document.querySelector('.h5p-question-image-wrap').getAttribute('aria-expanded') === 'true');
  observations.push(await observe('after-trusted-Space-expand'));
  await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  observations.push(await observe('after-trusted-Enter'));
  await page.keyboard.press('Space');
  await frame.waitForFunction(() => document.querySelector('.h5p-question-image-wrap').getAttribute('aria-expanded') === 'false');
  observations.push(await observe('after-trusted-Space-collapse'));
  const runtimeAfter = await frame.evaluate(() => JSON.stringify(window.H5P.instances[0].params));
  const raw = fixture.params.media.type.params;
  const source = Object.fromEntries(['alt', 'title', 'expandImage', 'minimizeImage'].map(key => [key, raw[key]]));
  const visibleExpected = Object.fromEntries(Object.entries(source).map(([key, value]) => [key, decodeHTML(value)]));
  for (const observation of observations) {
    observation.expectedAriaLabel = `${observation.ariaExpanded === 'true' ? visibleExpected.minimizeImage : visibleExpected.expandImage} ${visibleExpected.alt}`;
    observation.ariaMatchesSingleDecodedTeacherText = observation.ariaLabel === observation.expectedAriaLabel;
    assert.equal(observation.image.alt, visibleExpected.alt); assert.equal(observation.image.title, visibleExpected.title);
  }
  assert.equal(runtimeAfter, runtimeBefore); assert.equal(JSON.stringify(fixture.params), sourceBefore);
  const bundleAfterSha256 = sha(await readFile(libraryPath)); assert.equal(bundleBeforeSha256, bundleAfterSha256);
  const servedBundle = Object.entries(servedAssetHashes).find(([url]) => url.endsWith('/H5P.MultiMediaChoice-0.3/dist/h5p-multi-media-choice.js'));
  assert.ok(servedBundle); assert.equal(servedBundle[1], bundleBeforeSha256);
  assert.deepEqual(errors, []); assert.deepEqual(externalRequests, []);
  const result = { diagnosticOnly: true, noLearnerScoringOrAcceptanceClaim: true, library: fixture.library, browserVersion: browser.version(),
    opaqueOrigin: await frame.evaluate(() => window.origin), source, visibleExpected, observations,
    keys: await frame.evaluate(() => window.__headerAriaKeys), sourceParametersUnchanged: true, runtimeParametersUnchanged: true,
    nativeEnterToggled: observations[2].ariaExpanded !== observations[1].ariaExpanded,
    allAriaMatchesSingleDecodedTeacherText: observations.every(item => item.ariaMatchesSingleDecodedTeacherText),
    bundleBeforeSha256, bundleAfterSha256, servedAssetHashes, errors, externalRequests,
    applicationServicesStarted: false, databaseOrVectorWrites: false, providerCalls: 0, testOwnedLoopbackOnly: true,
    fixtureMapIsNotSignedAssetSecurityProof: true };
  await page.screenshot({ path: path.join(output, 'header-after-space-enter.png') });
  await writeFile(path.join(output, 'header-aria-diagnostic.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ output, allAriaMatchesSingleDecodedTeacherText: result.allAriaMatchesSingleDecodedTeacherText,
    nativeEnterToggled: result.nativeEnterToggled, bundleBeforeSha256 }));
} catch (error) {
  await writeFile(path.join(output, 'diagnostic-failure.json'), JSON.stringify({ message: error.message, stack: error.stack, errors, externalRequests }, null, 2));
  throw error;
} finally {
  await context?.close(); await browser?.close();
  if (server.listening) await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(output, 'offline-cleanup.json'), JSON.stringify({ listenerClosed: !server.listening,
    browserClosed: !browser?.isConnected(), applicationServicesStarted: false, databaseOrVectorWrites: false }));
}
