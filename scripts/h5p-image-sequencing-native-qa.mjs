// Isolated installed-Chrome native QA only. No application login, DB/Q or LLM.
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { imageSequencingNativeFixture, imageSequencingSha } from '../e2e/support/imageSequencingNativeFixtures.mjs';
import { playOwnedImageSequencing } from '../e2e/support/imageSequencingPlayback.mjs';
import { renderNativeH5PPreview } from '../routes/create/services/h5pNativePreviewService.js';

assert.equal(process.env.RAG_SKIP_AUTO_INIT, 'true');
const output = path.resolve(process.argv[2] || 'output/h5p-ai-batch16/native-chrome-first-2026-10-16');
assert.ok(output.startsWith(path.resolve('output/h5p-ai-batch16/native-chrome-')));
await mkdir(output); // Never overwrite a previous run or failure.
const tracked = ['scripts/h5p-image-sequencing-native-qa.mjs', 'e2e/support/imageSequencingNativeFixtures.mjs',
  'e2e/support/imageSequencingPlayback.mjs', 'routes/create/__tests__/fixtures/imageSequencingOwnedFixture.js',
  'routes/create/services/h5pNativePreviewService.js', 'routes/create/h5p-libs/H5P.ImageSequencing-1.1/library.json',
  'routes/create/h5p-libs/H5P.ImageSequencing-1.1/scripts/h5p-image-sequencing.js',
  'routes/create/h5p-libs/H5P.ImageSequencing-1.1/scripts/h5p-image-sequencing-card.js',
  'routes/create/h5p-libs/H5P.Audio-1.2/scripts/audio.js', 'routes/create/config/h5p-runtime-manifest.json',
  'routes/create/config/h5p-library-lock.json'];
const hashes = async () => Object.fromEntries(await Promise.all(tracked.map(async file => [file, imageSequencingSha(await readFile(file))])));
const beforeHashes = await hashes();
assert.equal(beforeHashes[tracked[6]], '92490811f1d8b4218fd6ad40e5ad52b4bdd32121ad8303a59d0842b05b12a61c');
assert.equal(beforeHashes[tracked[7]], '9deaeb4b7c9181cf2d79d78dba14d664a33224ec881ff671d7b963cfcd55df8a');
await access('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
const solutionAudioOnly = process.argv.includes('--solution-audio-only');
const profiles = solutionAudioOnly ? [{ name: 'show-solution-audio', mode: 'solution-audio', audio: 'real' }] : [
  { name: 'pointer-three', mode: 'pointer' },
  { name: 'keyboard-three', mode: 'keyboard' },
  { name: 'six-cards-narrow', mode: 'keyboard', imageCount: 6, viewport: { width: 360, height: 950 } },
  { name: 'resume', mode: 'resume' },
  { name: 'show-solution', mode: 'solution' },
  { name: 'all-flags-off', mode: 'flags-off', retry: false, resume: false, solution: false },
  { name: 'rapid-check', mode: 'rapid' },
  { name: 'empty-audio', mode: 'audio-empty', audio: 'empty' },
  { name: 'real-audio', mode: 'audio-real', audio: 'real' },
  { name: 'show-solution-audio', mode: 'solution-audio', audio: 'real' }
];
const cases = profiles.map(profile => ({ ...profile, fixture: imageSequencingNativeFixture(profile) }));
const pages = new Map(), media = new Map(), servedAssets = new Map(), mediaRequests = [], errors = [], external = [], players = [];
for (const item of cases) {
  const contentBasePath = `/content/${item.name}`;
  for (const [filename, bytes] of item.fixture.files) media.set(`${contentBasePath}/${filename}`, bytes);
  const document = { library: item.fixture.library, parameters: structuredClone(item.fixture.params), metadata: {
    ...structuredClone(item.fixture.metadata), mainLibrary: 'H5P.ImageSequencing',
    preloadedDependencies: [{ machineName: 'H5P.ImageSequencing', majorVersion: 1, minorVersion: 1 }] } };
  pages.set(`/player/${item.name}`, await renderNativeH5PPreview(document, {
    libraryBasePath: '/libs', coreBasePath: '/core', contentBasePath,
    mediaUrls: Object.fromEntries([...item.fixture.files.keys()].map(filename => [filename, `${contentBasePath}/${filename}`])),
    xapiBridge: { questionId: item.name }
  }));
  pages.set(`/view/${item.name}`, `<script>window.__seqBridgeMessages=[];window.addEventListener('message',function(event){
    if(event.data&&event.data.type==='tlef:h5p-xapi')window.__seqBridgeMessages.push({sourceIsOwnFrame:event.source===document.querySelector('iframe').contentWindow,data:event.data});
    });</script><iframe title="Offline Image Sequencing" sandbox="allow-scripts" src="/player/${item.name}" style="width:100%;height:2300px;border:0"></iframe>`);
}
let server, browser, context, base, activePage, activeCase;
try {
  server = http.createServer(async (request, response) => {
    const url = new URL(request.url, base), headers = { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'no-store' };
    if (pages.has(url.pathname)) { response.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' }); response.end(pages.get(url.pathname)); return; }
    if (media.has(url.pathname)) {
      const bytes = media.get(url.pathname), type = url.pathname.endsWith('.wav') ? 'audio/wav' : 'image/png';
      mediaRequests.push({ path: url.pathname, requestRange: request.headers.range || null, status: 200, sha256: imageSequencingSha(bytes), bytes: bytes.length, type });
      // Full200 is deliberately the current private-route transport behavior;
      // HTTPRange may be ignored. Do not turn this fixture into a206 claim.
      response.writeHead(200, { ...headers, 'Content-Type': type, 'Content-Length': bytes.length }); response.end(bytes); return;
    }
    const root = url.pathname.startsWith('/libs/') ? path.resolve('routes/create/h5p-libs') : url.pathname.startsWith('/core/') ? path.resolve('routes/create/h5p-core') : null;
    if (!root) { response.writeHead(url.pathname === '/favicon.ico' ? 204 : 404); response.end(); return; }
    const file = path.resolve(root, decodeURIComponent(url.pathname.slice(6)));
    if (!file.startsWith(root + path.sep)) { response.writeHead(403); response.end(); return; }
    try {
      const bytes = await readFile(file); servedAssets.set(url.pathname, imageSequencingSha(bytes));
      const type = file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.json') ? 'application/json'
        : file.endsWith('.svg') ? 'image/svg+xml' : file.endsWith('.woff2') ? 'font/woff2' : file.endsWith('.woff') ? 'font/woff' : 'application/octet-stream';
      response.writeHead(200, { ...headers, 'Content-Type': type }); response.end(bytes);
    } catch { errors.push({ missingAsset: path.relative(root, file) }); response.writeHead(404); response.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ channel: 'chrome' });
  context = await browser.newContext({ viewport: { width: 1100, height: 1000 } });
  await context.route('**/*', async route => {
    if (new URL(route.request().url()).origin === base) await route.continue();
    else { external.push(route.request().url()); await route.abort(); }
  });
  await writeFile(path.join(output, 'allocation.json'), JSON.stringify({ ownedEphemeralOrigin: base, chromeVersion: browser.version(),
    installedChannel: 'chrome', application8051_8092Started: false, DBQOrProviderCalls: 0, beforeHashes }, null, 2));
  for (const item of cases) {
    activeCase = item.name; activePage = await context.newPage(); activePage.setDefaultTimeout(10000);
    if (item.viewport) await activePage.setViewportSize(item.viewport);
    activePage.on('pageerror', error => errors.push({ profile: item.name, error: error.message, stack: error.stack }));
    activePage.on('console', message => { if (message.type() === 'error') errors.push({ profile: item.name, console: message.text(), location: message.location() }); });
    await activePage.goto(`${base}/view/${item.name}`);
    const iframe = activePage.locator('iframe'); await iframe.scrollIntoViewIfNeeded();
    const frame = await (await iframe.elementHandle()).contentFrame();
    assert.ok(frame); assert.equal(await frame.evaluate(() => window.origin), 'null');
    const proof = await playOwnedImageSequencing(activePage, frame, item.fixture, {
      mode: item.mode, bridgeQuestionId: item.name, screenshot: path.join(output, `${item.name}.png`)
    });
    if (item.audio === 'real') {
      const actualDuration = item.mode === 'solution-audio' ? proof.audio[0].beforeSolution.duration : proof.audio[0].playing.duration;
      assert.ok(Math.abs(actualDuration - 3.2) < 0.03, 'This offline tone fixture has an independently authored3.2s duration');
    }
    const parentMessages = await activePage.evaluate(() => window.__seqBridgeMessages);
    assert.ok(parentMessages.every(item => item.sourceIsOwnFrame && item.data.statement.verb.id.endsWith('/answered')));
    players.push({ name: item.name, viewport: activePage.viewportSize(), parentMessages, ...proof });
    await writeFile(path.join(output, `${item.name}.json`), JSON.stringify(players.at(-1), null, 2));
    console.log(JSON.stringify({ profile: item.name, rootScores: proof.submittedRootStatements.map(event => event.result.score.raw),
      mediaKeyboardBypass: proof.mediaKeyboardBypassObserved, screenshots: `${item.name}.png` }));
    await activePage.close(); activePage = undefined;
  }
  if (!solutionAudioOnly) assert.ok(players.some(player => player.nonidentityRandomIDs), 'At least one actual random ID mapping must be nonidentity');
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  const afterHashes = await hashes(); assert.deepEqual(afterHashes, beforeHashes);
  const bugs = players.filter(player => player.mediaKeyboardBypassObserved).map(player => ({ profile: player.name,
    defect: 'Keyboard can play Audio1.2 while Check has CSS-disabled the audio wrapper', evidence: player.audio }));
  await writeFile(path.join(output, 'native-runtime-proof.json'), JSON.stringify({ complete: bugs.length === 0, profilesCompleted: players.length,
    players, bugs, beforeHashes, afterHashes, servedAssets: Object.fromEntries(servedAssets), mediaRequests, errors, external,
    application8051_8092Started: false, DBQOrProviderCalls: 0, noRNGScoreStateMediaOrEventOverrides: true,
    qualification: 'Installed Chrome with actual trusted pointer/keys, native runtime/root bridge, real PNG decode and local PCM audio timing. No app-auth/signed-security/RAG, visual/audio interpretation, human listening or Canvas acceptance.' }, null, 2));
  console.log(JSON.stringify({ profilesCompleted: players.length, complete: bugs.length === 0, observedBugs: bugs.length, output }));
  if (bugs.length) process.exitCode = 1;
} catch (error) {
  await activePage?.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {});
  const diagnostic = await activePage?.frames().find(frame => frame.url().includes('/player/'))?.evaluate(() => ({
    body: document.body.innerText, libraries: window.H5P?.instances?.map(instance => instance.libraryInfo?.versionedName),
    cards: window.__imageSequencingQAPlayer?.sequencingCards?.map(card => ({ index: card.seqNo, uniqueId: card.uniqueId,
      selected: card.isSelected, className: card.$card.attr('class'), aria: card.$card.attr('aria-selected'),
      media: { paused: card.audio?.audio?.paused, currentTime: card.audio?.audio?.currentTime, error: card.audio?.audio?.error?.code } })),
    xapi: window.__imageSequencingQAEvents, trusted: window.__imageSequencingQATrusted, mediaEvents: window.__imageSequencingQAMediaEvents,
    checkActivations: window.__imageSequencingQACheckActivations })).catch(() => null);
  await writeFile(path.join(output, 'failure.json'), JSON.stringify({ profile: activeCase, message: error.message, stack: error.stack,
    diagnostic, errors, external, mediaRequests, completedPlayers: players, beforeHashes, afterHashes: await hashes() }, null, 2));
  throw error;
} finally {
  await context?.close(); await browser?.close();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(output, 'cleanup.json'), JSON.stringify({ ephemeralListenerClosed: !server?.listening, chromeClosed: !browser?.isConnected(),
    application8051_8092Started: false, DBQOrProviderCalls: 0 }, null, 2));
}
