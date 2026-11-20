import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';
import { imageJuxtapositionOwnedFixture } from './imageJuxtapositionFixtures.mjs';
import { playOwnedImageJuxtaposition } from './imageJuxtapositionPlayback.mjs';
import { renderNativeH5PPreview } from '../../routes/create/services/h5pNativePreviewService.js';

// Genuine native DOM over a test-owned ephemeral listener. Save-time text is
// processed by the actual Lumi enforcer; no recognition/media/score methods are
// replaced and no application/database/vector/provider service is started.
const output = path.resolve(process.argv[2] || 'output/h5p-ai-batch11/offline-serialization-first');
assert.ok(output.startsWith(path.resolve('output/h5p-ai-batch11') + path.sep));
const orientation = process.argv[3] || 'vertical', representation = process.argv[4] || 'lumi';
assert.ok(['horizontal', 'vertical'].includes(orientation)); assert.ok(['normal', 'lumi'].includes(representation));
const viewportWidth = process.argv[5] ? Number(process.argv[5]) : 1100; assert.ok(viewportWidth >= 300 && viewportWidth <= 1600);
await mkdir(output, { recursive: true });
const fixture = imageJuxtapositionOwnedFixture({ orientation }), parameters = structuredClone(fixture.params), sourceSnapshot = JSON.stringify(fixture.params);
const require = createRequire(import.meta.url), Enforcer = require('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
const rootLibraries = path.resolve('routes/create/h5p-libs'), rootCore = path.resolve('routes/create/h5p-core');
if (representation === 'lumi') await new Enforcer({ getSemantics: async name => JSON.parse(await readFile(path.join(rootLibraries,
  `${name.machineName}-${name.majorVersion}.${name.minorVersion}`, 'semantics.json'), 'utf8')) }).enforceSemanticStructure(parameters,
    { machineName: 'H5P.ImageJuxtaposition', majorVersion: 1, minorVersion: 5 });
const native = { library: fixture.library, parameters, metadata: { ...fixture.metadata, preloadedDependencies: [
  { machineName: 'H5P.ImageJuxtaposition', majorVersion: 1, minorVersion: 5 }, { machineName: 'H5P.Image', majorVersion: 1, minorVersion: 1 }
] } };
const html = await renderNativeH5PPreview(native, { libraryBasePath: '/libs', coreBasePath: '/core', contentBasePath: '/content',
  mediaUrls: Object.fromEntries(fixture.media.map(file => [file.filename, `/content/${file.filename}`])) });
const errors = [], unexpectedRequests = []; let base;
const server = http.createServer(async (incoming, response) => {
  const url = new URL(incoming.url, base), headers = { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' };
  if (url.pathname === '/view') { response.writeHead(200, { ...headers, 'Content-Type': 'text/html' }); response.end('<iframe title="Offline comparison" sandbox="allow-scripts" src="/player" style="width:100%;height:900px"></iframe>'); return; }
  if (url.pathname === '/player') { response.writeHead(200, { ...headers, 'Content-Type': 'text/html' }); response.end(html); return; }
  if (url.pathname.startsWith('/content/')) { const bytes = fixture.images.get(url.pathname.slice('/content/'.length)); if (bytes) { response.writeHead(200, { ...headers, 'Content-Type': 'image/png' }); response.end(bytes); return; } }
  const root = url.pathname.startsWith('/libs/') ? rootLibraries : url.pathname.startsWith('/core/') ? rootCore : null;
  if (!root) { response.writeHead(url.pathname === '/favicon.ico' ? 204 : 404); response.end(); return; }
  const filename = path.resolve(root, decodeURIComponent(url.pathname.slice(6))); if (!filename.startsWith(root + path.sep)) { response.writeHead(403); response.end(); return; }
  const type = filename.endsWith('.js') ? 'application/javascript' : filename.endsWith('.css') ? 'text/css' : filename.endsWith('.json') ? 'application/json' : filename.endsWith('.svg') ? 'image/svg+xml' : filename.endsWith('.woff') ? 'font/woff' : 'application/octet-stream';
  try { const bytes = await readFile(filename); response.writeHead(200, { ...headers, 'Content-Type': type }); response.end(bytes); }
  catch { errors.push(`Missing runtime asset ${path.relative(root, filename)}`); response.writeHead(404); response.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(), context = await browser.newContext({ viewport: { width: viewportWidth, height: 1000 } }), page = await context.newPage(); let diagnostic;
page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
await context.route('**/*', async route => { if (new URL(route.request().url()).origin === base) await route.continue(); else { unexpectedRequests.push(new URL(route.request().url()).origin); await route.abort(); } });
try {
  await page.goto(`${base}/view`); await page.frameLocator('iframe').locator('.h5p-image-juxtaposition-slider').waitFor({ state: 'visible' });
  const frame = page.frames().find(frame => frame.url().endsWith('/player')); assert.ok(frame);
  await frame.waitForFunction(() => window.H5P?.instances?.[0]?.slider?.imagesLoaded === 2);
  await frame.waitForFunction(() => !!document.querySelector('[role="separator"]')?.getAttribute('aria-label'));
  diagnostic = await frame.evaluate(() => ({ origin: window.origin, visibleLabels: [...document.querySelectorAll('.h5p-image-juxtaposition-label')].map(node => node.textContent),
    separatorAria: document.querySelector('[role="separator"]')?.getAttribute('aria-label'), serializedLabels: [window.H5P.instances[0].params.imageBefore.labelBefore, window.H5P.instances[0].params.imageAfter.labelAfter],
    serializedDescription: window.H5P.instances[0].params.taskDescription, imageAlt: [...document.querySelectorAll('.h5p-image-juxtaposition-image img')].map(image => image.alt) }));
  await writeFile(path.join(output, 'actual-native-dom.json'), JSON.stringify({ diagnostic, originalTeacherLabels: fixture.sides.map(side => side.label), expectedAfterAria: `${fixture.sides[1].label}. ${fixture.sides[1].alt}. ${fixture.params.a11y.imageVisibleMessage.replace('@percentage', 100)}`, fixtureOnlyNotSignedSecurityProof: true }, null, 2));
  const proof = await playOwnedImageJuxtaposition(page, frame, { ...fixture, params: parameters });
  assert.equal(JSON.stringify(fixture.params), sourceSnapshot);
  assert.deepEqual(errors, []); assert.deepEqual(unexpectedRequests, []); await page.screenshot({ path: path.join(output, 'native-runtime-final.png') });
  await writeFile(path.join(output, 'native-runtime-proof.json'), JSON.stringify({ orientation, representation, viewportWidth, proof, diagnostic, errors, unexpectedRequests, sourceParamsUnchanged: true, actualProviderCalls: 0, applicationServicesStarted: false }, null, 2));
} catch (error) {
  await page.screenshot({ path: path.join(output, 'native-runtime-failure.png') }); await writeFile(path.join(output, 'native-runtime-failure.json'), JSON.stringify({ message: error.message, stack: error.stack, diagnostic, errors, unexpectedRequests }, null, 2)); throw error;
} finally {
  await context.close(); await browser.close(); await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(output, 'offline-cleanup.json'), JSON.stringify({ listenerClosed: !server.listening, browserClosed: !browser.isConnected(), applicationServicesStarted: false, databaseOrVectorWrites: false }, null, 2));
}
