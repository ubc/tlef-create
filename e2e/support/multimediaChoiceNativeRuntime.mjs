import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { multimediaChoiceOwnedFixture } from './multimediaChoiceFixtures.mjs';
import { playOwnedMultimediaChoice } from './multimediaChoicePlayback.mjs';
import { renderNativeH5PPreview, renderMixedActivityPreview } from '../../routes/create/services/h5pNativePreviewService.js';
import { buildInteractiveBookContent, generateH5PQuestionSet } from '../../routes/create/services/h5pExportService.js';

const output = path.resolve(process.argv[2] || 'output/h5p-ai-batch14/offline-native-first-2026-10-15');
assert.ok(output.startsWith(path.resolve('output/h5p-ai-batch14') + path.sep)); await mkdir(output, { recursive: true });
const trackedInputs = ['e2e/support/multimediaChoiceNativeRuntime.mjs', 'e2e/support/multimediaChoicePlayback.mjs',
  'e2e/support/multimediaChoiceFixtures.mjs', 'scripts/e2e-model-fixture.mjs', 'routes/create/services/h5pNativePreviewService.js',
  'routes/create/services/h5pExportService.js', 'routes/create/h5p-libs/H5P.MultiMediaChoice-0.3/library.json',
  'routes/create/h5p-libs/H5P.MultiMediaChoice-0.3/dist/h5p-multi-media-choice.js'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const inputHashes = async () => Object.fromEntries(await Promise.all(trackedInputs.map(async file => [file, sha(await readFile(file))])));
const beforeHashes = await inputHashes(), servedAssetHashes = new Map();
assert.equal(beforeHashes[trackedInputs.at(-1)], 'c51b3ab53820a35b470131935caeaac6feade3a15a87639534cd346e3f6cceaf');
const layoutDiagnosticOnly = process.argv.includes('--layout-diagnostic');
const profiles = [{ name: 'checkbox', header: false }, { name: 'header-checkbox', header: true },
  { name: 'radio', mode: 'single', variant: 'beta' }, { name: 'single-point', singlePoint: true }, { name: 'no-retry', retry: false },
  { name: 'narrow', header: true, viewport: { width: 340, height: 900 } }];
const dependency = library => { const [machineName, version] = library.split(' '), [majorVersion, minorVersion] = version.split('.').map(Number); return { machineName, majorVersion, minorVersion }; };
const document = (fixture, library = fixture.library, parameters = fixture.params, extra = []) => ({ library, parameters: structuredClone(parameters), metadata: {
  ...structuredClone(fixture.metadata), title: fixture.title, mainLibrary: library.split(' ')[0], preloadedDependencies: [...new Map([library, fixture.library, ...fixture.childLibraries, ...extra].map(name => [name, dependency(name)])).values()] } });
const child = fixture => ({ library: fixture.library, params: structuredClone(fixture.params), subContentId: '00000000-0000-4000-8000-000000000091', metadata: structuredClone(fixture.metadata) });
const cases = profiles.map(profile => { const fixture = multimediaChoiceOwnedFixture(profile); return { name: profile.name, fixture, native: document(fixture), viewport: profile.viewport }; });
const baseFixture = cases[0].fixture;
const column = { library: 'H5P.Column 1.18', params: { content: [{ content: child(baseFixture), useSeparator: 'auto' }] }, subContentId: '00000000-0000-4000-8000-000000000092', metadata: structuredClone(baseFixture.metadata) };
cases.push({ name: 'column', fixture: baseFixture, native: document(baseFixture, column.library, column.params), nested: true });
cases.push({ name: 'book', fixture: baseFixture, native: document(baseFixture, 'H5P.InteractiveBook 1.11', {
  ...buildInteractiveBookContent([], [], { name: 'Teacher Multimedia Choice book' }), chapters: [column]
}, [column.library]), nested: true });
cases.push({ name: 'question-set', fixture: baseFixture, native: document(baseFixture, 'H5P.QuestionSet 1.20', {
  ...generateH5PQuestionSet([]), questions: [child(baseFixture)]
}), nested: true });
const pages = new Map(), media = new Map();
for (const item of cases) {
  const contentBase = `/content/${item.name}`;
  for (const [filename, bytes] of item.fixture.images) media.set(`${contentBase}/${filename}`, bytes);
  pages.set(`/player/${item.name}`, await renderNativeH5PPreview(item.native, { libraryBasePath: '/libs', coreBasePath: '/core', contentBasePath: contentBase,
    mediaUrls: Object.fromEntries(item.fixture.media.map(file => [file.filename, `${contentBase}/${file.filename}`])) }));
  pages.set(`/view/${item.name}`, `<iframe title="Offline Multimedia Choice" sandbox="allow-scripts" src="/player/${item.name}" style="width:100%;height:2200px;border:0"></iframe>`);
}
pages.set('/mixed', renderMixedActivityPreview({ title: 'Teacher choices', items: cases.slice(0, 2).map(item => ({ title: item.name, url: `/player/${item.name}`, scored: true })) }));
pages.set('/view/mixed', '<iframe title="Offline Multimedia Choice" sandbox="allow-scripts" src="/mixed" style="width:100%;height:5000px;border:0"></iframe>');
const libraries = path.resolve('routes/create/h5p-libs'), core = path.resolve('routes/create/h5p-core'), errors = [], externalRequests = [], players = [];
let base;
const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, base), headers = { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' };
  if (pages.has(url.pathname)) { response.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' }); response.end(pages.get(url.pathname)); return; }
  if (media.has(url.pathname)) { response.writeHead(200, { ...headers, 'Content-Type': 'image/png' }); response.end(media.get(url.pathname)); return; }
  const root = url.pathname.startsWith('/libs/') ? libraries : url.pathname.startsWith('/core/') ? core : null;
  if (!root) { response.writeHead(url.pathname === '/favicon.ico' ? 204 : 404); response.end(); return; }
  const file = path.resolve(root, decodeURIComponent(url.pathname.slice(6))); if (!file.startsWith(root + path.sep)) { response.writeHead(403); response.end(); return; }
  const type = file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.json') ? 'application/json' : file.endsWith('.svg') ? 'image/svg+xml' : file.endsWith('.woff') ? 'font/woff' : 'application/octet-stream';
  try { const bytes = await readFile(file); servedAssetHashes.set(url.pathname, sha(bytes)); response.writeHead(200, { ...headers, 'Content-Type': type }); response.end(bytes); }
  catch { errors.push(`Missing runtime asset ${path.relative(root, file)}`); response.writeHead(404); response.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(), context = await browser.newContext({ viewport: { width: 1100, height: 1000 } }); let activePage, activeCase;
await context.route('**/*', async route => { if (new URL(route.request().url()).origin === base) await route.continue(); else { externalRequests.push(new URL(route.request().url()).origin); await route.abort(); } });
try {
  for (const item of cases.filter(item => !layoutDiagnosticOnly || item.name === 'radio')) {
    activeCase = item.name; activePage = await context.newPage(); activePage.setDefaultTimeout(12000);
    activePage.on('pageerror', error => errors.push(error.message)); activePage.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    if (item.viewport) await activePage.setViewportSize(item.viewport);
    await activePage.goto(`${base}/view/${item.name}`); const frame = activePage.frames().find(frame => frame.url().endsWith(`/player/${item.name}`)); assert.ok(frame);
    assert.equal(await frame.evaluate(() => window.origin), 'null');
    if (item.name === 'book') { const start = frame.getByRole('button', { name: /Start/ }); if (await start.isVisible()) await start.click(); }
    if (layoutDiagnosticOnly) {
      await frame.waitForFunction(() => document.querySelectorAll('.h5p-multi-media-choice-list-item img').length === 3);
      await frame.locator('.h5p-multi-media-choice-list-item img').evaluateAll(nodes => Promise.all(nodes.map(node => node.decode())));
      const samples = [];
      for (const delay of [0, 50, 200, 500, 1500]) {
        if (delay) await activePage.waitForTimeout(delay);
        samples.push({ delay, observations: await frame.evaluate(() => {
          const geometry = node => { const rect = node.getBoundingClientRect(), css = getComputedStyle(node);
            return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, style: node.getAttribute('style'),
              css: { width: css.width, height: css.height, position: css.position, boxSizing: css.boxSizing, containerType: css.containerType } }; };
          return [...document.querySelectorAll('.h5p-multi-media-choice-list-item')].map((node, index) => {
            const rect = node.getBoundingClientRect(), hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
            return { index, outer: geometry(node), inner: geometry(node.querySelector('.h5p-multi-media-choice-option')),
              hitIndex: [...document.querySelectorAll('.h5p-multi-media-choice-list-item')].indexOf(hit?.closest('li')) };
          });
        }) });
      }
      await writeFile(path.join(output, 'layout-diagnostic.json'), JSON.stringify({ diagnosticOnly: true, noLearnerInteractionOrPlayerAcceptance: true,
        samples, errors, externalRequests }, null, 2));
      await activePage.screenshot({ path: path.join(output, 'radio-layout-after-settle.png') });
      console.log(JSON.stringify({ diagnosticOnly: true, output })); break;
    }
    const snapshot = JSON.stringify(item.fixture.params);
    const proof = await playOwnedMultimediaChoice(activePage, frame, item.fixture, { requireRootIdentity: !item.nested });
    assert.equal(JSON.stringify(item.fixture.params), snapshot); players.push({ name: item.name, viewport: activePage.viewportSize(), ...proof });
    await activePage.screenshot({ path: path.join(output, `${item.name}.png`) }); await activePage.close();
  }
  if (layoutDiagnosticOnly) { /* Read-only timing diagnosis has no player pass. */ }
  else {
  activeCase = 'mixed'; activePage = await context.newPage(); activePage.setDefaultTimeout(12000);
  activePage.on('pageerror', error => errors.push(error.message)); await activePage.goto(`${base}/view/mixed`);
  const shell = activePage.frames().find(frame => frame.url() === `${base}/mixed`); assert.ok(shell);
  for (const [index, item] of cases.slice(0, 2).entries()) {
    const iframe = shell.locator('iframe').nth(index); await iframe.scrollIntoViewIfNeeded();
    await iframe.waitFor({ state: 'visible' }); assert.equal(await iframe.getAttribute('data-scored'), 'true');
    if (!activePage.frames().some(frame => frame.url().endsWith(`/player/${item.name}`)))
      await activePage.waitForEvent('framenavigated', { predicate: frame => frame.url().endsWith(`/player/${item.name}`), timeout: 12000 });
    const frame = activePage.frames().find(frame => frame.url().endsWith(`/player/${item.name}`)); assert.ok(frame);
    players.push({ name: `mixed-${item.name}`, ...await playOwnedMultimediaChoice(activePage, frame, item.fixture) });
  }
  await activePage.close(); }
  assert.deepEqual(errors, []); assert.deepEqual(externalRequests, []);
  const afterHashes = await inputHashes(); assert.deepEqual(afterHashes, beforeHashes);
  await writeFile(path.join(output, 'native-runtime-proof.json'), JSON.stringify({ passed: !layoutDiagnosticOnly, diagnosticOnly: layoutDiagnosticOnly, beforeHashes, afterHashes, servedAssetHashes: Object.fromEntries(servedAssetHashes), library: 'H5P.MultiMediaChoice 0.3.44', players, errors, externalRequests,
    applicationServicesStarted: false, databaseOrVectorWrites: false, actualProviderCalls: 0, testOwnedLoopbackOnly: true,
    fixtureMediaMapIsNotSignedSecurityProof: true, noFullWorkflowOrAIChatAcceptanceClaim: true }, null, 2));
  console.log(JSON.stringify({ passed: players.length, output, errors }));
} catch (error) {
  await activePage?.screenshot({ path: path.join(output, 'native-runtime-failure.png') }).catch(() => {});
  const diagnostic = await activePage?.frames().find(frame => frame.url().includes('/player/'))?.evaluate(() => ({
    libraries: window.H5P?.instances?.map(instance => instance.libraryInfo?.versionedName), body: document.body.innerText,
    header: [...document.querySelectorAll('.h5p-question-image img')].map(node => ({ alt: node.alt, title: node.title, width: node.naturalWidth, height: node.naturalHeight })),
    headerParameters: window.__multimediaChoiceQAPlayer?.params?.media,
    options: [...document.querySelectorAll('.h5p-multi-media-choice-list-item')].map(node => ({ role: node.getAttribute('role'), checked: node.getAttribute('aria-checked'), className: node.className, tabIndex: node.tabIndex })),
    events: window.__multimediaChoiceQAEvents || [] })).catch(() => null);
  await writeFile(path.join(output, 'native-runtime-failure.json'), JSON.stringify({ activeCase, error: error.message, stack: error.stack, diagnostic, errors, externalRequests, passedPlayers: players }, null, 2)); throw error;
} finally {
  await context.close(); await browser.close(); await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(output, 'offline-cleanup.json'), JSON.stringify({ listenerClosed: !server.listening, browserClosed: !browser.isConnected(), applicationServicesStarted: false, databaseOrVectorWrites: false }));
}
