import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import AdmZip from 'adm-zip';
import { agamottoOwnedFixture, createOwnedAgamottoPackage } from './agamottoFixtures.mjs';
import { playOwnedAgamotto } from './agamottoPlayback.mjs';
import { memoryFileSha } from './memoryGameFixtures.mjs';
import { renderNativeH5PPreview, renderMixedActivityPreview } from '../../routes/create/services/h5pNativePreviewService.js';
import { buildInteractiveBookContent } from '../../routes/create/services/h5pExportService.js';

// No HTTP listener, application service, model, database or external request.
// Playwright fulfills only local static runtime files and synthetic PNG bytes.
const output = path.resolve(process.argv[2] || 'output/h5p-ai-batch9/offline-prepare-2026-10-14');
assert.ok(output.startsWith(path.resolve('output/h5p-ai-batch9') + path.sep));
await mkdir(output, { recursive: true });
const fixture2 = agamottoOwnedFixture('alpha', 2), fixture3 = agamottoOwnedFixture('beta', 3);
const child = fixture => ({ library: fixture.library, params: structuredClone(fixture.params),
  subContentId: '00000000-0000-4000-8000-000000000099', metadata: { title: fixture.title, ...structuredClone(fixture.metadata) } });
const baseDependencies = [{ machineName: 'H5P.Agamotto', majorVersion: 1, minorVersion: 6 }, { machineName: 'H5P.Image', majorVersion: 1, minorVersion: 1 }];
const document = (library, parameters, dependencies, fixture) => ({ library, parameters,
  metadata: { title: fixture.title, language: 'en', ...structuredClone(fixture.metadata), mainLibrary: library.split(' ')[0], preloadedDependencies: dependencies } });
const columnParams = fixture => ({ content: [{ content: child(fixture), useSeparator: 'auto' }] });
const bookParams = { ...buildInteractiveBookContent([], [], { name: 'Synthetic Agamotto reading' }), chapters: [{
  library: 'H5P.Column 1.18', params: columnParams(fixture3), subContentId: '00000000-0000-4000-8000-000000000098',
  metadata: { title: 'Teacher image reading', ...structuredClone(fixture3.metadata) } }] };
const documents = [
  ['standalone-two', fixture2, document(fixture2.library, fixture2.params, baseDependencies, fixture2)],
  ['standalone-three', fixture3, document(fixture3.library, fixture3.params, baseDependencies, fixture3)],
  ['column-1.18', fixture3, document('H5P.Column 1.18', columnParams(fixture3), [{ machineName: 'H5P.Column', majorVersion: 1, minorVersion: 18 }, ...baseDependencies], fixture3)],
  ['column-1.20', fixture3, document('H5P.Column 1.20', columnParams(fixture3), [{ machineName: 'H5P.Column', majorVersion: 1, minorVersion: 20 }, ...baseDependencies], fixture3)],
  ['book-1.11', fixture3, document('H5P.InteractiveBook 1.11', bookParams, [{ machineName: 'H5P.InteractiveBook', majorVersion: 1, minorVersion: 11 }, { machineName: 'H5P.Column', majorVersion: 1, minorVersion: 18 }, ...baseDependencies], fixture3)],
  ['mixed-two', fixture2, document(fixture2.library, fixture2.params, baseDependencies, fixture2)],
  ['mixed-three', fixture3, document(fixture3.library, fixture3.params, baseDependencies, fixture3)]
];
const pages = new Map();
for (const [name, fixture, native] of documents) pages.set(`/player/${name}`, await renderNativeH5PPreview(native,
  { libraryBasePath: '/libs', coreBasePath: '/core', contentBasePath: `/content/${fixture.variant}`, contentId: 'preview-container',
    mediaUrls: Object.fromEntries(fixture.slots.map(slot => [slot.filename, `/content/${fixture.variant}/${slot.filename}`])) }));
pages.set('/mixed', renderMixedActivityPreview({ title: 'Unscored teacher image readings', items: [
  { title: 'Two teacher views', url: '/player/mixed-two', scored: false }, { title: 'Three teacher views', url: '/player/mixed-three', scored: false }] }));
for (const [name] of documents.filter(([name]) => !name.startsWith('mixed-'))) pages.set(`/view/${name}`,
  `<iframe title="Agamotto offline probe" sandbox="allow-scripts" src="/player/${name}" style="width:100%;height:1000px;border:0"></iframe>`);
pages.set('/view/mixed', '<iframe title="Agamotto offline probe" sandbox="allow-scripts" src="/mixed" style="width:100%;height:1600px;border:0"></iframe>');
const packages = [];
for (const fixture of [fixture2, fixture3]) {
  const bytes = await createOwnedAgamottoPackage(fixture), zip = new AdmZip(bytes), manifest = JSON.parse(zip.readAsText('h5p.json'));
  assert.equal(manifest.mainLibrary, 'H5P.Agamotto'); assert.equal(manifest.license, 'CC BY'); assert.equal(manifest.licenseVersion, '4.0');
  assert.deepEqual(manifest.authors, fixture.metadata.authors); assert.deepEqual(JSON.parse(zip.readAsText('content/content.json')), fixture.params);
  const library = JSON.parse(zip.readAsText('H5P.Agamotto-1.6/library.json')); assert.equal(library.patchVersion, 8);
  const files = zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/') && entry.entryName !== 'content/content.json');
  assert.equal(files.length, fixture.slots.length);
  for (const slot of fixture.slots) assert.equal(memoryFileSha(zip.readFile(`content/${slot.filename}`)), slot.sha256);
  await writeFile(path.join(output, `${fixture.variant}-teacher-agamotto.h5p`), bytes);
  packages.push({ variant: fixture.variant, count: fixture.slots.length, sha256: memoryFileSha(bytes), metadata: fixture.metadata, slots: fixture.slots });
}
const libraries = path.resolve('routes/create/h5p-libs'), core = path.resolve('routes/create/h5p-core');
const browser = await chromium.launch(), context = await browser.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block' });
const errors = [], assetLoads = [], unexpectedRequests = [], players = [];
await context.route('**/*', async route => {
  const url = new URL(route.request().url());
  if (url.origin !== 'http://agamotto-offline.invalid') { unexpectedRequests.push(url.origin); await route.abort(); return; }
  const headers = { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' };
  if (pages.has(url.pathname)) { await route.fulfill({ status: 200, contentType: 'text/html', body: pages.get(url.pathname), headers }); return; }
  const match = url.pathname.match(/^\/content\/(alpha|beta)\/(.+)$/);
  if (match) {
    const fixture = match[1] === 'alpha' ? fixture2 : fixture3, bytes = fixture.images.get(match[2]); assert.ok(bytes, 'Only listed teacher PNG files may load.');
    assetLoads.push({ path: url.pathname, sha256: memoryFileSha(bytes) }); await route.fulfill({ status: 200, contentType: 'image/png', body: bytes, headers }); return;
  }
  const root = url.pathname.startsWith('/libs/') ? libraries : url.pathname.startsWith('/core/') ? core : null;
  if (!root) { await route.fulfill({ status: url.pathname === '/favicon.ico' ? 204 : 404, body: '', headers }); return; }
  const filename = path.resolve(root, decodeURIComponent(url.pathname.slice(6))); assert.ok(filename.startsWith(root + path.sep));
  const type = filename.endsWith('.js') ? 'application/javascript' : filename.endsWith('.css') ? 'text/css' : filename.endsWith('.json') ? 'application/json' : filename.endsWith('.svg') ? 'image/svg+xml' : filename.endsWith('.woff') ? 'font/woff' : 'application/octet-stream';
  try { await route.fulfill({ status: 200, contentType: type, body: await readFile(filename), headers }); }
  catch { errors.push(`Missing local runtime asset: ${path.relative(root, filename)}`); await route.fulfill({ status: 404, body: '', headers }); }
});
try {
  for (const [name, fixture] of documents.filter(([name]) => !name.startsWith('mixed-'))) {
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(`http://agamotto-offline.invalid/view/${name}`);
    const frame = page.frames().find(frame => frame.url().includes(`/player/${name}`)); assert.ok(frame);
    assert.equal(await page.locator('iframe').getAttribute('sandbox'), 'allow-scripts'); assert.equal(await frame.evaluate(() => window.origin), 'null');
    const runtime = await playOwnedAgamotto(page, frame, fixture);
    players.push({ format: name, ...runtime, imageCount: fixture.slots.length });
    await page.screenshot({ path: path.join(output, `${name}.png`) }); await page.close();
    // Images may have loaded before the observer starts; require all declared
    // source byte hashes in the completed page's cumulative actual requests.
    for (const slot of fixture.slots) assert.ok(assetLoads.some(load => load.sha256 === slot.sha256));
  }
  const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://agamotto-offline.invalid/view/mixed');
  const shell = page.frames().find(frame => new URL(frame.url()).pathname === '/mixed'); assert.ok(shell);
  assert.equal(await shell.locator('iframe').count(), 2);
  for (const [index, fixture] of [fixture2, fixture3].entries()) {
    const element = shell.locator('iframe').nth(index); await element.scrollIntoViewIfNeeded(); assert.equal(await element.getAttribute('data-scored'), 'false');
    const pathname = index === 0 ? '/player/mixed-two' : '/player/mixed-three';
    await page.waitForEvent('framenavigated', { predicate: frame => frame.url().endsWith(pathname), timeout: 30000 }).catch(async error => { if (!page.frames().some(frame => frame.url().endsWith(pathname))) throw error; });
    const childFrame = page.frames().find(frame => frame.url().endsWith(pathname)); assert.ok(childFrame);
    players.push({ format: 'mixed-activity', ...await playOwnedAgamotto(page, childFrame, fixture), imageCount: fixture.slots.length });
  }
  await page.close(); assert.deepEqual(errors, []); assert.deepEqual(unexpectedRequests, []);
  const record = { passed: players.length, actualNativeVersion: 'H5P.Agamotto 1.6.8', packages, players, assetLoads, errors, unexpectedRequests,
    actualProviderCalls: 0, applicationServicesStarted: false, httpListenersStarted: false, databaseOrVectorWrites: false,
    source: 'Teacher-authored geometric PNGs, explicit labels/descriptions; no AI images or image interpretation',
    mediaUrlMapIsFixtureOnlyNotSignedTokenSecurityProof: true,
    scope: 'Offline real vendor/core/native browser playback only; no normal-workflow or AI-chat acceptance claim' };
  await writeFile(path.join(output, 'native-runtime-proof.json'), JSON.stringify(record, null, 2));
  console.log(JSON.stringify({ passed: players.length, errors, unexpectedRequests, output, actualProviderCalls: 0, servicesStarted: false }));
} catch (error) {
  const frames = await Promise.all(context.pages().flatMap(page => page.frames()).map(async frame => ({ url: frame.url(),
    diagnostic: await frame.evaluate(() => {
      const player = window.H5P?.instances?.[0];
      const original = Array.isArray(player?.images) ? player.images[0]?.img : player?.images?.images?.[0]?.img;
      let pixelRead = 'no loaded image';
      if (original?.complete && original.naturalWidth) {
        const canvas = document.createElement('canvas'); canvas.width = 1; canvas.height = 1;
        try { const ctx = canvas.getContext('2d'); ctx.drawImage(original, 0, 0, 1, 1); ctx.getImageData(0, 0, 1, 1); pixelRead = 'readable'; }
        catch (error) { pixelRead = error.name; }
      }
      return { origin: window.origin, integrationCrossOrigin: window.H5PIntegration?.crossorigin, body: document.body?.innerText?.slice(0, 300),
        observedInputs: window.__agamottoQATrusted,
        instances: window.H5P?.instances?.map(value => ({ library: value.libraryInfo?.versionedName, hasSlider: !!value.slider,
          position: value.position, currentIndex: value.currentIndex, sliderPosition: value.slider?.getCurrentItemId(),
          score: value.getScore?.(), max: value.getMaxScore?.(),
          loadedImages: Array.isArray(value.images) ? value.images.map(image => ({ src: image.img?.src, crossOrigin: image.img?.crossOrigin, width: image.img?.naturalWidth })) : undefined })), pixelRead };
    }).catch(() => null) })));
  await writeFile(path.join(output, 'native-runtime-failure.json'), JSON.stringify({ message: error.message, stack: error.stack, errors, unexpectedRequests, players, assetLoads, frames }, null, 2));
  for (const [index, page] of context.pages().entries()) await page.screenshot({ path: path.join(output, `failure-${index}.png`) });
  throw error;
} finally { await context.close(); await browser.close(); }
