// Offline native Chrome evidence only: local fixture routes, not app auth/RAG.
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { audioDictationOwnedFixture, audioDictationSha } from './audioDictationFixtures.mjs';
import { playOwnedAudioDictation } from './audioDictationPlayback.mjs';
import { renderNativeH5PPreview, renderMixedActivityPreview } from '../../routes/create/services/h5pNativePreviewService.js';

assert.equal(process.env.RAG_SKIP_AUTO_INIT, 'true');
const output = path.resolve(process.argv[2] || 'output/h5p-ai-batch15/offline-native-first');
assert.ok(output.startsWith(path.resolve('output/h5p-ai-batch15') + path.sep)); await mkdir(output);
const tracked = ['e2e/support/audioDictationFixtures.mjs', 'e2e/support/audioDictationPlayback.mjs', 'e2e/support/audioDictationNativeRuntime.mjs',
  'routes/create/__tests__/fixtures/audioDictationOwnedFixture.js', 'routes/create/services/h5pNativePreviewService.js',
  'routes/create/h5p-libs/H5P.Dictation-1.3/library.json', 'routes/create/h5p-libs/H5P.Dictation-1.3/dist/h5p-dictation.js',
  'routes/create/h5p-libs/H5P.Audio-1.5/scripts/audio.js'];
const hashes = async () => Object.fromEntries(await Promise.all(tracked.map(async file => [file, audioDictationSha(await readFile(file))])));
const before = await hashes(), baselineOnly = process.argv.includes('--baseline');
const profiles = [{ name: 'normal-and-slow' }, ...(baselineOnly ? [] : [{ name: 'no-slow', slow: false },
  { name: 'no-retry', retry: false }, { name: 'no-pause', disablePause: true },
  { name: 'finite-one-try', disablePause: true, tries: 1 },
  { name: 'switch-and-check', disablePause: true, tries: 2, exerciseSwitchAndCheck: true },
  { name: 'media-error-recovery', mediaError: true },
  { name: 'narrow', viewport: { width: 360, height: 900 } }])];
const cases = await Promise.all(profiles.map(async profile => ({ ...profile, fixture: await audioDictationOwnedFixture(profile) })));
const pages = new Map(), media = new Map(), requests = [], servedAssets = new Map(), errors = [], external = [], players = [];
const mediaFaults = new Set(), expectedMediaErrors = [], faultChanges = [];
for (const item of cases) {
  const contentBasePath = `/content/${item.name}`;
  for (const [filename, bytes] of item.fixture.files) media.set(`${contentBasePath}/${filename}`, bytes);
  if (item.mediaError) mediaFaults.add(`${contentBasePath}/audios/teacher-1.wav`);
  const document = { library: item.fixture.library, parameters: structuredClone(item.fixture.params), metadata: {
    ...structuredClone(item.fixture.metadata), mainLibrary: 'H5P.Dictation',
    preloadedDependencies: [{ machineName: 'H5P.Dictation', majorVersion: 1, minorVersion: 3 }] } };
  pages.set(`/player/${item.name}`, await renderNativeH5PPreview(document, { libraryBasePath: '/libs', coreBasePath: '/core', contentBasePath,
    mediaUrls: Object.fromEntries([...item.fixture.files.keys()].map(filename => [filename, `${contentBasePath}/${filename}`])) }));
  pages.set(`/view/${item.name}`, `<iframe title="Offline Dictation" sandbox="allow-scripts" src="/player/${item.name}" style="width:100%;height:2200px;border:0"></iframe>`);
}
if (!baselineOnly) {
  pages.set('/mixed', renderMixedActivityPreview({ title: 'Teacher listening practice', items: cases.slice(0, 2).map(item =>
    ({ title: item.name, url: `/player/${item.name}`, scored: true })) }));
  pages.set('/view/mixed', '<iframe title="Offline Dictation mixed" sandbox="allow-scripts" src="/mixed" style="width:100%;height:4800px;border:0"></iframe>');
}
let server, browser, context, base, activePage, activeCase;
try {
  server = http.createServer(async (request, response) => {
    const url = new URL(request.url, base), headers = { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' };
    if (pages.has(url.pathname)) { response.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' }); response.end(pages.get(url.pathname)); return; }
    if (media.has(url.pathname)) {
      const bytes = media.get(url.pathname), range = request.headers.range; requests.push({ path: url.pathname, range: range || null });
      if (mediaFaults.has(url.pathname)) {
        requests.at(-1).status = 404;
        response.writeHead(404, { ...headers, 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' }); response.end(); return;
      }
      if (range) {
        const match = /^bytes=(\d+)-(\d*)$/.exec(range);
        if (!match || Number(match[1]) >= bytes.length) { response.writeHead(416, headers); response.end(); return; }
        const start = Number(match[1]), end = Math.min(match[2] ? Number(match[2]) : bytes.length - 1, bytes.length - 1);
        requests.at(-1).status = 206;
        response.writeHead(206, { ...headers, 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${bytes.length}`, 'Content-Length': end - start + 1 });
        response.end(bytes.subarray(start, end + 1));
      } else { requests.at(-1).status = 200; response.writeHead(200, { ...headers, 'Content-Type': 'audio/wav', 'Content-Length': bytes.length, 'Accept-Ranges': 'bytes' }); response.end(bytes); }
      return;
    }
    const root = url.pathname.startsWith('/libs/') ? path.resolve('routes/create/h5p-libs') : url.pathname.startsWith('/core/') ? path.resolve('routes/create/h5p-core') : null;
    if (!root) { response.writeHead(url.pathname === '/favicon.ico' ? 204 : 404); response.end(); return; }
    const file = path.resolve(root, decodeURIComponent(url.pathname.slice(6))); if (!file.startsWith(root + path.sep)) { response.writeHead(403); response.end(); return; }
    try {
      const bytes = await readFile(file); servedAssets.set(url.pathname, audioDictationSha(bytes));
      const type = file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.json') ? 'application/json'
        : file.endsWith('.svg') ? 'image/svg+xml' : file.endsWith('.woff') ? 'font/woff' : 'application/octet-stream';
      response.writeHead(200, { ...headers, 'Content-Type': type }); response.end(bytes);
    } catch { errors.push(`Missing asset ${path.relative(root, file)}`); response.writeHead(404); response.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch(); context = await browser.newContext({ viewport: { width: 1100, height: 950 } });
  await context.route('**/*', async route => { if (new URL(route.request().url()).origin === base) await route.continue(); else { external.push(route.request().url()); await route.abort(); } });
  const run = async (page, frame, item, name) => {
    activeCase = name; const beforeFixture = JSON.stringify(item.fixture.params);
    assert.equal(await frame.evaluate(() => window.origin), 'null');
    const proof = await playOwnedAudioDictation(page, frame, item.fixture, { exerciseSwitchAndCheck: item.exerciseSwitchAndCheck,
      restoreFailedMedia: item.mediaError ? async () => {
        const fault = `/content/${item.name}/audios/teacher-1.wav`;
        assert.ok(requests.some(request => request.path === fault && request.status === 404));
        assert.equal(mediaFaults.delete(fault), true); faultChanges.push({ path: fault, restoredActualHTTPBytes: true });
      } : undefined });
    assert.equal(JSON.stringify(item.fixture.params), beforeFixture);
    players.push({ name, ...proof }); await page.screenshot({ path: path.join(output, `${name}.png`) });
  };
  for (const item of cases) {
    activePage = await context.newPage(); activePage.setDefaultTimeout(12000); activeCase = item.name;
    activePage.on('pageerror', error => errors.push({ message: error.message, stack: error.stack }));
    activePage.on('console', message => {
      if (message.type() !== 'error') return;
      const location = message.location().url;
      if (item.mediaError && location === `${base}/content/${item.name}/audios/teacher-1.wav` && /404/.test(message.text()))
        expectedMediaErrors.push({ console: message.text(), location, qualification: 'Intentional test-owned real media404 transport failure' });
      else errors.push({ console: message.text(), location });
    });
    if (item.viewport) await activePage.setViewportSize(item.viewport);
    await activePage.goto(`${base}/view/${item.name}`);
    await activePage.waitForEvent('framenavigated', { predicate: frame => frame.url() === `${base}/player/${item.name}`, timeout: 1000 }).catch(() => {});
    const frame = activePage.frames().find(frame => frame.url() === `${base}/player/${item.name}`); assert.ok(frame);
    await run(activePage, frame, item, item.name); await activePage.close();
  }
  if (!baselineOnly) {
    activePage = await context.newPage(); activePage.setDefaultTimeout(12000); await activePage.goto(`${base}/view/mixed`);
    const shell = activePage.frames().find(frame => frame.url() === `${base}/mixed`); assert.ok(shell);
    for (const [index, item] of cases.slice(0, 2).entries()) {
      const iframe = shell.locator('iframe').nth(index); await iframe.scrollIntoViewIfNeeded();
      await iframe.waitFor({ state: 'visible' });
      if (!activePage.frames().some(frame => frame.url() === `${base}/player/${item.name}`))
        await activePage.waitForEvent('framenavigated', { predicate: frame => frame.url() === `${base}/player/${item.name}` });
      const frame = activePage.frames().find(frame => frame.url() === `${base}/player/${item.name}`); assert.ok(frame);
      assert.equal(await iframe.getAttribute('data-scored'), 'true'); await run(activePage, frame, item, `mixed-${item.name}`);
    }
    await activePage.close();
  }
  assert.deepEqual(errors, []); assert.deepEqual(external, []); assert.deepEqual(await hashes(), before);
  if (!baselineOnly) {
    assert.equal(faultChanges.length, 1); assert.ok(expectedMediaErrors.length >= 1);
    assert.ok(requests.some(request => request.status === 404)); assert.ok(requests.some(request => request.status === 206));
  }
  await writeFile(path.join(output, 'native-runtime-proof.json'), JSON.stringify({ complete: true, baselineOnly, players,
    beforeHashes: before, afterHashes: await hashes(), servedAssets: Object.fromEntries(servedAssets), mediaRequests: requests, errors, externalRequests: external,
    expectedMediaErrors, faultChanges,
    application8051_8092Started: false, databaseOrVectorConnections: 0, providerCalls: 0, noASROrMicrophone: true,
    qualification: 'Actual local Chrome media decoding/timed native playback and UI grading, not human listening, app-auth/signed-security/RAG or Canvas proof.' }, null, 2));
  console.log(JSON.stringify({ complete: true, players: players.length, output }));
} catch (error) {
  await activePage?.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {});
  const diagnostic = await activePage?.frames().find(frame => frame.url().includes('/player/'))?.evaluate(() => ({
    body: document.body.innerText, libraries: window.H5P?.instances?.map(instance => instance.libraryInfo?.versionedName),
    playerSentences: window.__audioDictationQAPlayer?.sentences?.map(sentence => ({ keys: Object.keys(sentence),
      normalKeys: Object.keys(sentence.buttonPlayNormal || {}), audioKeys: Object.keys(sentence.buttonPlayNormal?.audioInstance || {}),
      normal: { enabled: sentence.buttonPlayNormal?.audioInstance?.toggleButtonEnabled, triesLeft: sentence.buttonPlayNormal?.triesLeft,
        paused: sentence.buttonPlayNormal?.audioInstance?.audio?.paused, error: sentence.buttonPlayNormal?.audioInstance?.audio?.error?.code } })),
    audioEvents: window.__audioDictationQAMediaEvents, xapi: window.__audioDictationQAEvents })).catch(() => null);
  await writeFile(path.join(output, 'failure.json'), JSON.stringify({ activeCase, message: error.message, stack: error.stack, diagnostic, errors, external,
    expectedMediaErrors, faultChanges, mediaRequests: requests, passedPlayers: players }, null, 2)); throw error;
} finally {
  await context?.close(); await browser?.close();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(output, 'offline-cleanup.json'), JSON.stringify({ listenerClosed: !server?.listening, browserClosed: !browser?.isConnected(),
    application8051_8092Started: false, databaseOrVectorConnections: 0, providerCalls: 0 }, null, 2));
}
