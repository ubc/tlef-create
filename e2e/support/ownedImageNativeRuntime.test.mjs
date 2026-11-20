import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import AdmZip from 'adm-zip';
import { imageHotspotsOwnedFixture, createOwnedImageHotspotsPackage } from './imageHotspotsFixtures.mjs';
import { imageJuxtapositionOwnedFixture, createOwnedImageJuxtapositionPackage } from './imageJuxtapositionFixtures.mjs';
import { playOwnedImageHotspots } from './imageHotspotsPlayback.mjs';
import { playOwnedImageJuxtaposition } from './imageJuxtapositionPlayback.mjs';
import { memoryFileSha } from './memoryGameFixtures.mjs';
import { getStudioCatalog } from '../../routes/create/services/h5pStudioCatalog.js';
import { validateImageHotspotsSource } from '../../routes/create/services/ownedMediaPolicies/imageHotspotsOwnedTemplatePolicy.js';
import { validateImageJuxtapositionSource } from '../../routes/create/services/ownedMediaPolicies/imageJuxtapositionOwnedTemplatePolicy.js';
import { renderNativeH5PPreview, renderMixedActivityPreview } from '../../routes/create/services/h5pNativePreviewService.js';
import { buildInteractiveBookContent } from '../../routes/create/services/h5pExportService.js';

// Offline native/core browser QA only. One ephemeral loopback listener serves
// immutable synthetic fixtures and installed assets; no app/provider/DB writes.
const output = path.resolve(process.argv[2] || 'output/h5p-ai-batch10/offline-first-2026-10-14');
const scope = process.argv[3] || 'all'; assert.ok(['all', 'mixed-only'].includes(scope));
assert.ok(output.startsWith(path.resolve('output/h5p-ai-batch10') + path.sep));
await mkdir(output, { recursive: true });
const catalog = getStudioCatalog().libraries;
const hotspots = imageHotspotsOwnedFixture(), textOnly = imageHotspotsOwnedFixture({ variant: 'beta', hotspotCount: 3, textsPerHotspot: 2, popupImage: false });
const maxHotspots = imageHotspotsOwnedFixture({ hotspotCount: 20, textsPerHotspot: 2, longBody: true });
const vertical = imageJuxtapositionOwnedFixture(), horizontal = imageJuxtapositionOwnedFixture({ variant: 'beta', orientation: 'horizontal' });
const fixtureSources = [hotspots, textOnly, maxHotspots, vertical, horizontal], packages = [];
for (const [index, fixture] of fixtureSources.entries()) {
  const snapshot = JSON.stringify(fixture.params), validate = fixture.library.includes('Hotspots') ? validateImageHotspotsSource : validateImageJuxtapositionSource;
  const checked = validate({ library: fixture.library, parameters: fixture.params, metadata: fixture.metadata }, catalog);
  assert.deepEqual(checked.parameters, fixture.params); assert.deepEqual(checked.metadata, fixture.metadata); assert.equal(JSON.stringify(fixture.params), snapshot);
  const bytes = await (fixture.library.includes('Hotspots') ? createOwnedImageHotspotsPackage : createOwnedImageJuxtapositionPackage)(fixture), zip = new AdmZip(bytes);
  const manifest = JSON.parse(zip.readAsText('h5p.json')), root = fixture.library.split(' ')[0], version = fixture.library.split(' ')[1];
  assert.equal(manifest.mainLibrary, root); assert.equal(manifest.license, 'CC BY'); assert.equal(manifest.licenseVersion, '4.0'); assert.deepEqual(manifest.authors, fixture.metadata.authors);
  assert.deepEqual(JSON.parse(zip.readAsText('content/content.json')), fixture.params);
  assert.equal(JSON.parse(zip.readAsText(`${root}-${version}/library.json`)).patchVersion, Number(fixture.nativeVersion.split('.')[2]));
  const contentFiles = zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort();
  assert.deepEqual(contentFiles, ['content/content.json', ...fixture.media.map(file => `content/${file.filename}`)].sort());
  for (const file of fixture.media) assert.equal(memoryFileSha(zip.readFile(`content/${file.filename}`)), file.sha256);
  await writeFile(path.join(output, `teacher-${index + 1}-${root}.h5p`), bytes);
  packages.push({ library: fixture.library, patchVersion: fixture.nativeVersion, imageCount: fixture.media.length, sha256: memoryFileSha(bytes),
    metadata: fixture.metadata, media: fixture.media, nativeParameters: fixture.params });
}
const child = fixture => ({ library: fixture.library, params: structuredClone(fixture.params), subContentId: '00000000-0000-4000-8000-000000000097', metadata: structuredClone(fixture.metadata) });
const dependency = library => { const [machineName, version] = library.split(' '), [majorVersion, minorVersion] = version.split('.').map(Number); return { machineName, majorVersion, minorVersion }; };
function document(fixture, library = fixture.library, parameters = fixture.params, extra = []) {
  return { library, parameters: structuredClone(parameters), metadata: { title: fixture.title, language: 'en', ...structuredClone(fixture.metadata),
    mainLibrary: library.split(' ')[0], preloadedDependencies: [...new Map([library, fixture.library, ...fixture.childLibraries, ...extra].map(value => [value, dependency(value)])).values()] } };
}
const cases = [
  { name: 'hotspots-standalone', fixture: hotspots, native: document(hotspots) },
  { name: 'hotspots-text-only', fixture: textOnly, native: document(textOnly) },
  { name: 'hotspots-max-responsive', fixture: maxHotspots, native: document(maxHotspots), viewport: { width: 340, height: 850 }, requireScroll: true },
  { name: 'juxtaposition-vertical', fixture: vertical, native: document(vertical) },
  { name: 'juxtaposition-horizontal', fixture: horizontal, native: document(horizontal) },
  { name: 'juxtaposition-responsive', fixture: vertical, native: document(vertical), viewport: { width: 340, height: 850 } }
];
for (const version of ['1.18', '1.20']) {
  const library = `H5P.Column ${version}`, parameters = { content: [{ content: child(hotspots), useSeparator: 'auto' }] };
  cases.push({ name: `hotspots-column-${version}`, fixture: hotspots, native: document(hotspots, library, parameters) });
}
for (const [book, column] of [['1.11', '1.18']]) {
  const chapter = { library: `H5P.Column ${column}`, params: { content: [{ content: child(hotspots), useSeparator: 'auto' }] },
    subContentId: '00000000-0000-4000-8000-000000000098', metadata: { title: 'Teacher popup readings', ...structuredClone(hotspots.metadata) } };
  const params = { ...buildInteractiveBookContent([], [], { name: 'Teacher hotspot readings' }), chapters: [chapter] };
  cases.push({ name: `hotspots-book-${book}`, fixture: hotspots, native: document(hotspots, `H5P.InteractiveBook ${book}`, params, [chapter.library]) });
}
// The installed 1.13 descriptor currently lacks both declared compiled files.
// Keep that real negative gate; the normal AI lane uses healthy Book 1.11.
const unavailableBook = JSON.parse(await readFile(path.join('routes/create/h5p-libs/H5P.InteractiveBook-1.13/library.json'), 'utf8'));
const missingBookAssets = [];
for (const asset of [...unavailableBook.preloadedJs, ...unavailableBook.preloadedCss]) {
  try { await readFile(path.join('routes/create/h5p-libs/H5P.InteractiveBook-1.13', asset.path)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; missingBookAssets.push(asset.path); }
}
assert.deepEqual(missingBookAssets.sort(), ['dist/h5p-interactive-book.css', 'dist/h5p-interactive-book.js']);
await writeFile(path.join(output, 'parent-library-availability.json'), JSON.stringify({ normalBookVersion: '1.11', newestBookVersion: '1.13',
  newestBookRuntimeAvailable: false, missingDeclaredAssets: missingBookAssets, unavailableVersionCountedAsPassedPlayer: false }, null, 2));
const pages = new Map(), media = new Map(), players = [], assetLoads = [], errors = [], unexpectedRequests = [];
for (const item of cases) {
  item.contentBase = `/content/${item.name}`;
  for (const [filename, bytes] of item.fixture.images) media.set(`${item.contentBase}/${filename}`, bytes);
  pages.set(`/player/${item.name}`, await renderNativeH5PPreview(item.native, { libraryBasePath: '/libs', coreBasePath: '/core', contentBasePath: item.contentBase,
    mediaUrls: Object.fromEntries(item.fixture.media.map(file => [file.filename, `${item.contentBase}/${file.filename}`])) }));
  pages.set(`/view/${item.name}`, `<iframe title="Offline owned image" sandbox="allow-scripts" src="/player/${item.name}" style="width:100%;height:1500px;border:0"></iframe>`);
}
const mixedCases = [cases[0], cases[3], cases[4]];
pages.set('/mixed', renderMixedActivityPreview({ title: 'Teacher popup and comparison reading', items: mixedCases.map(item => ({ title: item.name, url: `/player/${item.name}`, scored: false })) }));
pages.set('/view/mixed', '<iframe title="Offline owned image" sandbox="allow-scripts" src="/mixed" style="width:100%;height:4500px;border:0"></iframe>');
const libraries = path.resolve('routes/create/h5p-libs'), core = path.resolve('routes/create/h5p-core');
let base;
const server = http.createServer(async (incoming, response) => {
  const url = new URL(incoming.url, base), headers = { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' };
  if (pages.has(url.pathname)) { response.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' }); response.end(pages.get(url.pathname)); return; }
  if (media.has(url.pathname)) { const bytes = media.get(url.pathname); assetLoads.push({ path: url.pathname, sha256: memoryFileSha(bytes) }); response.writeHead(200, { ...headers, 'Content-Type': 'image/png' }); response.end(bytes); return; }
  const root = url.pathname.startsWith('/libs/') ? libraries : url.pathname.startsWith('/core/') ? core : null;
  if (!root) { response.writeHead(url.pathname === '/favicon.ico' ? 204 : 404); response.end(); return; }
  const filename = path.resolve(root, decodeURIComponent(url.pathname.slice(6)));
  if (!filename.startsWith(root + path.sep)) { response.writeHead(403); response.end(); return; }
  const type = filename.endsWith('.js') ? 'application/javascript' : filename.endsWith('.css') ? 'text/css' : filename.endsWith('.json') ? 'application/json' : filename.endsWith('.svg') ? 'image/svg+xml' : filename.endsWith('.woff') ? 'font/woff' : 'application/octet-stream';
  try { const bytes = await readFile(filename); response.writeHead(200, { ...headers, 'Content-Type': type }); response.end(bytes); }
  catch { errors.push(`Missing native runtime asset: ${path.relative(root, filename)}`); response.writeHead(404); response.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); base = `http://127.0.0.1:${server.address().port}`;
// No library here registers a service worker. Playwright's serviceWorkers:
// 'block' init script reads navigator.serviceWorker even in an opaque sandbox,
// producing its own SecurityError; use the ordinary context and audit requests.
const browser = await chromium.launch(), context = await browser.newContext({ viewport: { width: 1100, height: 1000 } });
await context.route('**/*', async route => {
  const url = new URL(route.request().url()); if (url.origin === base) { await route.continue(); return; }
  unexpectedRequests.push(url.origin); await route.abort();
});
const observe = page => { page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); }); };
try {
  for (const item of scope === 'mixed-only' ? [] : cases) {
    const page = await context.newPage(); observe(page); if (item.viewport) await page.setViewportSize(item.viewport);
    await page.goto(`${base}/view/${item.name}`);
    const frame = page.frames().find(frame => frame.url().endsWith(`/player/${item.name}`)); assert.ok(frame);
    assert.equal(await frame.evaluate(() => window.origin), 'null');
    const snapshot = JSON.stringify(item.fixture.params), play = item.fixture.library.includes('Hotspots') ? playOwnedImageHotspots : playOwnedImageJuxtaposition;
    const proof = await play(page, frame, item.fixture, { requireScroll: item.requireScroll }); assert.equal(JSON.stringify(item.fixture.params), snapshot);
    players.push({ name: item.name, viewport: page.viewportSize(), ...proof }); await page.screenshot({ path: path.join(output, `${item.name}.png`) }); await page.close();
  }
  const page = await context.newPage(); observe(page); await page.goto(`${base}/view/mixed`);
  const shell = page.frames().find(frame => new URL(frame.url()).pathname === '/mixed'); assert.ok(shell);
  assert.equal(await shell.locator('iframe').count(), 3);
  for (const [index, item] of mixedCases.entries()) {
    const element = shell.locator('iframe').nth(index); await element.scrollIntoViewIfNeeded(); assert.equal(await element.getAttribute('data-scored'), 'false'); assert.equal(await element.getAttribute('sandbox'), 'allow-scripts');
    if (!page.frames().some(frame => frame.url().endsWith(`/player/${item.name}`))) await page.waitForEvent('framenavigated', { predicate: frame => frame.url().endsWith(`/player/${item.name}`), timeout: 30000 });
    const child = page.frames().find(frame => frame.url().endsWith(`/player/${item.name}`)); assert.ok(child); assert.equal(await child.evaluate(() => window.origin), 'null');
    const play = item.fixture.library.includes('Hotspots') ? playOwnedImageHotspots : playOwnedImageJuxtaposition;
    players.push({ name: `mixed-${item.name}`, ...await play(page, child, item.fixture) });
  }
  await page.close(); assert.deepEqual(errors, []); assert.deepEqual(unexpectedRequests, []);
  for (const fixture of fixtureSources) for (const file of fixture.media) assert.ok(assetLoads.some(load => load.sha256 === file.sha256));
  const record = { status: 'passed', scope, actualPlayerLoads: players.length, nativeVersions: ['H5P.ImageHotspots 1.10.17', 'H5P.ImageJuxtaposition 1.5.4'], packages, players, assetLoads, errors, unexpectedRequests,
    modelOrProviderCalls: 0, applicationServicesStarted: false, databaseOrVectorWrites: false, httpListener: 'test-owned ephemeral loopback only',
    mediaUrlMapIsFixtureOnlyNotSignedTokenSecurityProof: true, noNormalWorkflowOrAIChatAcceptanceClaim: true };
  await writeFile(path.join(output, 'native-runtime-proof.json'), JSON.stringify(record, null, 2)); console.log(JSON.stringify({ passed: players.length, output, errors }));
} catch (error) {
  const frames = await Promise.all(context.pages().flatMap(page => page.frames()).map(async frame => ({ url: frame.url(),
    diagnostic: await frame.evaluate(() => ({ origin: window.origin, body: document.body?.innerText?.slice(0, 400),
      libraries: window.H5P?.instances?.map(item => item.libraryInfo?.versionedName), hotspots: window.__hotspotsQATrusted, juxtaposition: window.__juxtapositionQATrusted })).catch(() => null) })));
  await writeFile(path.join(output, 'native-runtime-failure.json'), JSON.stringify({ message: error.message, stack: error.stack, players, frames, errors, unexpectedRequests, assetLoads }, null, 2));
  for (const [index, page] of context.pages().entries()) await page.screenshot({ path: path.join(output, `failure-${index}.png`) }); throw error;
} finally {
  await context.close(); await browser.close(); await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(output, 'offline-cleanup.json'), JSON.stringify({ ephemeralListenerClosed: !server.listening, browserClosed: !browser.isConnected(), appPortsWereNotStarted: true, databaseOrVectorWrites: false }, null, 2));
}
