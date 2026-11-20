// New generated-preview browser acceptance, independent of provider/app/DB.
// Default mode binds a read-only plan; execution requires that reviewed plan.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ownFile = fileURLToPath(import.meta.url), root = path.resolve(path.dirname(ownFile), '..');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const ids = Object.freeze({ owner: '1'.repeat(24), quiz: '2'.repeat(24), reading: '3'.repeat(24), scored: '4'.repeat(24) });
export const iframeRuntimeBody = 'Lumen reading: reflection redirects light; transmission lets light pass.\n中文 Café 🧠\n'
  + Array.from({ length: 85 }, (_, i) => `Reading line ${i + 1}: compare the source-based relationship.`).join('\n')
  + '\nLiteral <script>window.__IFRAME_EXECUTED=true</script> and https://literal.invalid stay text.\nFINAL COMPLETE READING';
const profiles = ['standalone', 'column', 'interactive-book', 'mixed-activity'];
const cleanupFile = 'output/h5p-ai-batch18/virtual-tour-player-cleanup.mjs';
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export function readingEndReached(metrics) {
  return metrics && metrics.top > 0 && metrics.client > 0
    && metrics.height > metrics.client && metrics.top + metrics.client >= metrics.height - 5;
}

export function parseIFrameRuntimeArguments(args) {
  let execute = false, planFile = null, writePlan = null;
  for (let index = 0; index < args.length; index++) {
    const flag = args[index];
    if (flag === '--execute' && !execute) execute = true;
    else if (flag === '--plan' && !planFile && args[index + 1]) planFile = args[++index];
    else if (flag === '--write-plan' && !writePlan && args[index + 1]) writePlan = args[++index];
    else throw Object.assign(new Error('UNKNOWN_OR_DUPLICATE_IFRAME_RUNTIME_ARGUMENT'), { code: 'IFRAME_RUNTIME_ARGUMENT' });
  }
  if (execute && (!planFile || writePlan) || !execute && planFile) throw Object.assign(new Error('EXPLICIT_BOUND_PLAN_REQUIRED'), { code: 'IFRAME_RUNTIME_ARGUMENT' });
  return { execute, planFile, writePlan };
}
async function readSource(relative) {
  assert.ok(typeof relative === 'string' && relative && !path.isAbsolute(relative) && !relative.split('/').some(part => !part || part.startsWith('.')));
  const filename = path.join(root, relative); assert.equal(await fs.realpath(filename), filename);
  const stat = await fs.lstat(filename); assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.size < 25 * 1024 * 1024);
  return fs.readFile(filename);
}
async function sourceBindings() {
  const files = new Set([path.relative(root, ownFile), cleanupFile, 'package-lock.json']);
  const walk = async relative => {
    for (const item of await fs.readdir(path.join(root, relative), { withFileTypes: true })) {
      assert.ok(!item.isSymbolicLink());
      if (item.isDirectory()) await walk(relative + '/' + item.name);
      else if (item.isFile()) files.add(relative + '/' + item.name);
    }
  };
  // Bind actual application modules without importing them or reading .env.
  for (const relative of ['routes/create/services', 'routes/create/config', 'routes/create/utils', 'routes/create/models', 'routes/create/h5p-core']) await walk(relative);
  for (const item of await fs.readdir(path.join(root, 'routes/create/h5p-libs'), { withFileTypes: true })) {
    if (!item.isDirectory() || item.isSymbolicLink()) continue;
    for (const name of ['library.json', 'semantics.json']) {
      const relative = `routes/create/h5p-libs/${item.name}/${name}`;
      if (await fs.stat(path.join(root, relative)).catch(() => null)) files.add(relative);
    }
  }
  const queue = ['H5P.IFrameEmbed-1.0', 'H5P.Column-1.18', 'H5P.InteractiveBook-1.11', 'H5P.QuestionSet-1.20', 'H5P.MultiChoice-1.16'], seen = new Set();
  while (queue.length) {
    const name = queue.shift(); if (seen.has(name)) continue; seen.add(name);
    const relative = 'routes/create/h5p-libs/' + name;
    const descriptor = JSON.parse(await readSource(relative + '/library.json'));
    assert.equal(name, `${descriptor.machineName}-${descriptor.majorVersion}.${descriptor.minorVersion}`);
    await walk(relative);
    for (const child of descriptor.preloadedDependencies || []) queue.push(`${child.machineName}-${child.majorVersion}.${child.minorVersion}`);
  }
  return Object.fromEntries(await Promise.all([...files].sort().map(async relative => [relative, sha(await readSource(relative))])));
}
export async function buildIFrameRuntimePlan() {
  return { schema: 'iframe-generated-runtime-v1', prepared: true, accepted: false, profiles,
    sourceBindings: await sourceBindings(), chrome, body: iframeRuntimeBody, ids,
    resources: { listener: 'one owned 127.0.0.1:0', browser: 'one owned Chrome process',
      temp: 'create-iframe-runtime-<UUID32>-*', providerCalls: 0, Mongo: 0, Qdrant: 0,
      camera: false, microphone: false, maximumRequests: 2000, deadlineMs: 240000 },
    qualification: 'Actual production builder, renderer, signed TXT projection/resolver and HTTP response helper with an injected in-memory owned Question. Not authenticated application, RAG, AI generation or native chat acceptance.' };
}
export function validateIFrameRuntimePlan(plan) {
  assert.equal(plan?.schema, 'iframe-generated-runtime-v1'); assert.equal(plan.accepted, false);
  assert.deepEqual(plan.profiles, profiles); assert.deepEqual(plan.ids, ids);
  assert.equal(plan.body, iframeRuntimeBody); assert.equal(plan.chrome, chrome);
  assert.ok(plan.sourceBindings && Object.keys(plan.sourceBindings).length > 20);
  for (const [file, value] of Object.entries(plan.sourceBindings)) {
    assert.ok(!path.isAbsolute(file) && !file.split('/').some(part => !part || part.startsWith('.')));
    assert.ok(file === path.relative(root, ownFile) || file === cleanupFile || file === 'package-lock.json'
      || file.startsWith('routes/create/'));
    assert.match(value, /^[a-f0-9]{64}$/u);
  }
  assert.deepEqual(plan.resources, { listener: 'one owned 127.0.0.1:0', browser: 'one owned Chrome process',
    temp: 'create-iframe-runtime-<UUID32>-*', providerCalls: 0, Mongo: 0, Qdrant: 0,
    camera: false, microphone: false, maximumRequests: 2000, deadlineMs: 240000 });
  return plan;
}

export async function runIFrameRuntimeAcceptance(plan) {
  validateIFrameRuntimePlan(plan);
  assert.equal(process.versions.node.split('.')[0], '22'); assert.equal(process.env.RAG_SKIP_AUTO_INIT, 'true');
  assert.deepEqual(await sourceBindings(), plan.sourceBindings, 'SOURCE_DRIFT');
  const runId = randomUUID().replaceAll('-', ''), out = path.join(root, 'output/h5p-iframe-preparation/runtime-integration-' + runId);
  await fs.mkdir(out); const write = (name, value) => fs.writeFile(path.join(out, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
  await write('plan.json', plan);
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'create-iframe-runtime-' + runId + '-'));
  let browserServer, browser, context, server, page, ownerClosed = false, failure, phase = 'preflight', success = false, cleanupHelper;
  const sockets = new Set(), errors = [], consoleDiagnostics = [], external = [], requests = [], gradePosts = [], observations = [], scrollDiagnostics = [], domDiagnostics = [], nodeDenied = [];
  const { default: net } = await import('node:net');
  const originalConnect = net.Socket.prototype.connect, originalFetch = globalThis.fetch, ownPorts = new Set();
  net.Socket.prototype.connect = function(...args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const port = typeof first === 'object' && first !== null ? Number(first.port) : Number(first);
    const host = typeof first === 'object' && first !== null ? first.host || 'localhost' : typeof args[1] === 'string' ? args[1] : 'localhost';
    if (!['localhost', '127.0.0.1', '::1'].includes(host) || !ownPorts.has(port)) {
      nodeDenied.push({ phase, host: String(host), port: Number.isFinite(port) ? port : null });
      throw new Error('ONLY_OWN_LOOPBACK_CONNECTIONS_ALLOWED');
    }
    return originalConnect.apply(this, args);
  };
  globalThis.fetch = async () => { nodeDenied.push({ phase, api: 'fetch' }); throw new Error('NODE_FETCH_FORBIDDEN'); };
  const deadline = setTimeout(() => { failure = { phase, message: 'IFRAME_RUNTIME_DEADLINE' }; page?.close().catch(() => {}); context?.close().catch(() => {}); }, plan.resources.deadlineMs); deadline.unref();
  try {
    const [{ chromium }, { default: express }, builder, renderer, preview, response, policy, assetHeaders, styles, cleanup] = await Promise.all([
      import('playwright'), import('express'), import('../routes/create/services/h5pExportService.js'),
      import('../routes/create/services/h5pNativePreviewService.js'), import('../routes/create/services/iframeTextPreviewAssets.js'),
      import('../routes/create/utils/ownedMediaResponse.js'), import('../routes/create/services/h5pAudioRecorderPreviewPolicy.js'),
      import('../routes/create/middleware/h5pAssetHeaders.js'), import('../routes/create/services/h5pPreviewStylesService.js'), import('../' + cleanupFile)
    ]);
    cleanupHelper = cleanup.closeOwnedVirtualTourPlayback;
    const reading = { _id: ids.reading, quiz: ids.quiz, createdBy: ids.owner, type: 'iframe-embed', difficulty: 'easy',
      questionText: 'Read the complete Lumen explanation.', content: { readingText: iframeRuntimeBody }, correctAnswer: null };
    const scored = { _id: ids.scored, quiz: ids.quiz, createdBy: ids.owner, type: 'multiple-choice', difficulty: 'easy',
      questionText: 'Which process redirects light?', content: { options: [{ text: 'Reflection', isCorrect: true }, { text: 'Transmission', isCorrect: false }] }, correctAnswer: 'Reflection' };
    const quiz = (format, questions = [reading]) => ({ _id: ids.quiz, createdBy: ids.owner, name: 'Lumen local reading', questions,
      learningObjectives: [], settings: { targetFormat: format } });
    const documents = new Map();
    for (const profile of profiles.filter(value => value !== 'mixed-activity')) documents.set(profile, await builder.buildNativeH5PDocument(quiz(profile)));
    documents.set('mixed-reading', await builder.buildNativeH5PDocument(quiz('standalone')));
    documents.set('mixed-scored', await builder.buildNativeH5PDocument(quiz('column', [scored])));
    const resolve = preview.createIFrameTextPreviewAssetResolver({ readQuestion: async claims =>
      claims.userId === ids.owner && claims.quizId === ids.quiz && claims.questionId === ids.reading ? reading : null,
    readSnapshots: async () => [] });
    const app = express(); app.disable('x-powered-by'); app.use(express.json({ limit: '2kb' }));
    app.use((req, res, next) => {
      if (requests.length >= plan.resources.maximumRequests) return res.status(429).end();
      requests.push({ method: req.method, path: new URL(req.url, 'http://127.0.0.1').pathname });
      res.set('Cache-Control', 'no-store'); next();
    });
    app.get('/favicon.ico', (_req, res) => res.status(204).end());
    app.get('/api/create/h5p-preview/core/styles/preview.css', assetHeaders.allowSandboxedH5PAsset,
      async (_req, res) => res.type('text/css').send(await styles.getPreviewStylesheet()));
    const staticFile = prefix => async (req, res) => {
      try {
        const relative = prefix + decodeURIComponent(req.params[0]); assert.ok(Object.hasOwn(plan.sourceBindings, relative));
        const bytes = await readSource(relative); assert.equal(sha(bytes), plan.sourceBindings[relative]);
        const type = { '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png' }[path.extname(relative)] || 'application/octet-stream';
        res.type(type).send(bytes);
      } catch { res.status(404).end(); }
    };
    app.get('/api/create/h5p-preview/core/*', assetHeaders.allowSandboxedH5PAsset, staticFile('routes/create/h5p-core/'));
    app.get('/api/create/h5p-preview/libs/*', assetHeaders.allowSandboxedH5PAsset, staticFile('routes/create/h5p-libs/'));
    app.get('/api/create/h5p-preview/content/:contentId/iframe-text/:token/reading-:fileSHA256.txt', assetHeaders.allowSandboxedH5PAsset, async (req, res) => {
      try { response.sendOwnedMediaResponse(req, res, await resolve(req.params.token, { contentId: req.params.contentId, fileSHA256: req.params.fileSHA256 })); }
      catch (error) { res.status(error.status === 403 ? 403 : 404).send('Reading unavailable'); }
    });
    app.use('/observe-grade', (req, res, next) => {
      assert.equal(req.get('Origin'), 'null');
      res.set({ 'Access-Control-Allow-Origin': 'null', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' });
      if (req.method === 'OPTIONS') return res.status(204).end();
      next();
    });
    app.post('/observe-grade', (req, res) => { gradePosts.push({ ...req.body }); res.json({ success: true }); });
    const headers = res => res.set({ 'Permissions-Policy': 'camera=(), microphone=()', 'Content-Security-Policy': policy.generatedPreviewContentSecurityPolicy(false) });
    app.get('/player/:profile', async (req, res) => {
      try {
        const document = documents.get(req.params.profile); assert.ok(document);
        const mixed = req.params.profile.startsWith('mixed-');
        const contentId = mixed ? `mixed-${req.params.profile === 'mixed-reading' ? ids.reading : ids.scored}` : `text-${ids.quiz}`;
        const projected = document.packaging.textAssets?.length ? preview.projectIFrameTextPreviewDocument(document, { owner: ids.owner, quizId: ids.quiz, contentId }) : document;
        headers(res).type('html').send(await renderer.renderNativeH5PPreview(projected, { contentId,
          ...(mixed ? { xapiBridge: { questionId: req.params.profile === 'mixed-reading' ? ids.reading : ids.scored } } : {}) }));
      } catch (error) { errors.push({ phase, message: error.message }); res.status(500).end(); }
    });
    app.get('/mixed', (_req, res) => headers(res).type('html').send(renderer.renderMixedActivityPreview({ title: 'Reading and assessment', scoreEndpoint: '/observe-grade',
      items: [{ title: 'Complete reading', scored: false, url: '/player/mixed-reading' }, { title: 'Reflection check', scored: true, url: '/player/mixed-scored' }] })));
    app.get('/view/:profile', (req, res) => {
      assert.ok(profiles.includes(req.params.profile));
      res.type('html').send(`<!doctype html><meta charset="utf-8"><iframe title="Generated activity" sandbox="allow-scripts" allow="camera 'none'; microphone 'none'" src="${req.params.profile === 'mixed-activity' ? '/mixed' : '/player/' + req.params.profile}" style="width:100%;height:1400px;border:0"></iframe>`);
    });
    server = http.createServer(app); server.on('connection', socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); });
    await new Promise((yes, no) => { server.once('error', no); server.listen(0, '127.0.0.1', yes); });
    const origin = `http://127.0.0.1:${server.address().port}`;
    ownPorts.add(server.address().port);
    const args = ['--disable-background-networking', '--disable-component-update', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--disable-audio-input'];
    browserServer = await chromium.launchServer({ channel: 'chrome', headless: true, args }); browserServer.once('close', () => { ownerClosed = true; });
    ownPorts.add(Number(new URL(browserServer.wsEndpoint()).port));
    browser = await chromium.connect(browserServer.wsEndpoint()); context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin || ['data:', 'blob:', 'about:'].includes(url.protocol)) return route.continue();
      external.push({ phase, origin: url.origin, path: url.pathname }); return route.abort();
    });
    await write('allocation.json', { runId, storage, origin, chromePID: browserServer.process().pid, provider: 0, Mongo: 0, Qdrant: 0, camera: false, microphone: false });
    for (const profile of profiles) {
      phase = profile; page = await context.newPage();
      page.on('pageerror', error => errors.push({ phase: profile, message: error.message }));
      page.on('console', message => { if (['error', 'warning'].includes(message.type())) consoleDiagnostics.push({ profile, type: message.type(), text: message.text() }); });
      page.on('response', result => { if (result.status() >= 400) errors.push({ phase: profile, status: result.status(), path: new URL(result.url()).pathname }); });
      await page.goto(origin + '/view/' + profile);
      await page.waitForFunction(() => document.querySelector('iframe')?.contentWindow !== null);
      let readingFrame;
      const stop = Date.now() + 20000;
      while (!readingFrame && Date.now() < stop) {
        readingFrame = page.frames().find(frame => /\/reading-[a-f0-9]{64}\.txt$/u.test(frame.url()));
        if (!readingFrame) await page.waitForTimeout(100);
      }
      assert.ok(readingFrame, 'SIGNED_TXT_FRAME_NOT_FOUND');
      await readingFrame.waitForLoadState('domcontentloaded');
      const text = await readingFrame.locator('body').innerText(); assert.equal(text, iframeRuntimeBody);
      const sourceFrame = readingFrame.parentFrame();
      const frame = sourceFrame.locator('iframe.h5p-iframe-content');
      const attributes = await frame.evaluate(node => ({ scrolling: node.getAttribute('scrolling'), background: node.style.backgroundColor, height: node.getBoundingClientRect().height, src: node.getAttribute('src') }));
      assert.equal(attributes.scrolling, 'auto'); assert.equal(attributes.background, 'rgb(255, 255, 255)'); assert.ok(attributes.height >= 300);
      assert.ok(attributes.src.includes('/iframe-text/')); assert.ok(!attributes.src.includes('https://literal.invalid'));
      const scrollMetrics = () => readingFrame.evaluate(() => ({ y: window.scrollY, innerHeight: window.innerHeight,
        element: document.scrollingElement?.tagName, top: document.scrollingElement?.scrollTop,
        height: document.scrollingElement?.scrollHeight, client: document.scrollingElement?.clientHeight,
        htmlHeight: document.documentElement.scrollHeight, bodyHeight: document.body.scrollHeight }));
      await frame.scrollIntoViewIfNeeded();
      const scrollDiagnostic = { profile, before: await scrollMetrics(), inputs: [] }; scrollDiagnostics.push(scrollDiagnostic);
      assert.equal(scrollDiagnostic.before.top, 0);
      // TXT responses deliberately forbid scripts. Poll CSSOM from the driver;
      // in-document RAF polling and event listeners cannot run under that CSP.
      const scrollStop = Date.now() + 10000;
      do {
        const box = await frame.boundingBox(); assert.ok(box);
        const viewport = page.viewportSize();
        const x = Math.max(0, box.x) + (Math.min(viewport.width, box.x + box.width) - Math.max(0, box.x)) / 2;
        const y = Math.max(0, box.y) + (Math.min(viewport.height, box.y + box.height) - Math.max(0, box.y)) / 2;
        assert.ok(x >= 0 && x < viewport.width && y >= 0 && y < viewport.height);
        scrollDiagnostic.inputs.push({ method: 'page.mouse.wheel', deltaY: 6000, box, x, y });
        await page.mouse.move(x, y); await page.mouse.wheel(0, 6000);
        await page.waitForTimeout(250);
        scrollDiagnostic.after = await scrollMetrics();
        if (readingEndReached(scrollDiagnostic.after)) {
          await page.waitForTimeout(300); scrollDiagnostic.after = await scrollMetrics();
          if (readingEndReached(scrollDiagnostic.after)) break;
        }
      } while (Date.now() < scrollStop);
      assert.ok(readingEndReached(scrollDiagnostic.after), 'NATIVE_WHEEL_DID_NOT_REACH_READING_END');
      domDiagnostics.push({ profile, body: await sourceFrame.locator('body').innerText(), readingAncestors: await frame.evaluate(node => {
        const ancestors = [];
        for (let current = node; current; current = current.parentElement) {
          const css = getComputedStyle(current), rect = current.getBoundingClientRect();
          ancestors.push({ tag: current.tagName, classes: current.className, display: css.display, visibility: css.visibility,
            opacity: css.opacity, transform: css.transform, overflow: css.overflow, position: css.position,
            zIndex: css.zIndex, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } });
        }
        return ancestors;
      }) });
      const isolation = await sourceFrame.evaluate(() => { let parentAccessDenied = false; try { void window.parent.document.body; } catch { parentAccessDenied = true; } return { parentAccessDenied, executed: window.__IFRAME_EXECUTED === true }; });
      assert.equal(isolation.parentAccessDenied, true); assert.equal(isolation.executed, false);
      const beforeGrade = gradePosts.length;
      if (profile === 'mixed-activity') {
        await page.screenshot({ path: path.join(out, 'mixed-reading.png') });
        assert.equal(beforeGrade, 0);
        const answerFrame = page.frames().find(item => item.url().endsWith('/player/mixed-scored')); assert.ok(answerFrame);
        await answerFrame.parentFrame().locator('iframe[src="/player/mixed-scored"]').scrollIntoViewIfNeeded();
        await answerFrame.evaluate(() => {
          window.__IFRAME_QA_NATIVE = { inputs: [], statements: [] };
          for (const type of ['click', 'keydown']) document.addEventListener(type, event => {
            window.__IFRAME_QA_NATIVE.inputs.push({ type, key: event.key, trusted: event.isTrusted, text: event.target?.textContent, classes: String(event.target?.className || '') });
          }, true);
          window.H5P.externalDispatcher.on('xAPI', event => window.__IFRAME_QA_NATIVE.statements.push(JSON.parse(JSON.stringify(event.data.statement))));
        });
        domDiagnostics.push({ profile, scoredBody: await answerFrame.locator('body').innerText(), scoredHTML: await answerFrame.locator('#h5p-native-preview').innerHTML(), instances: await answerFrame.evaluate(() => window.H5P?.instances?.map(value => ({ library: value.libraryInfo?.versionedName, score: value.getScore?.(), max: value.getMaxScore?.() }))) });
        const option = answerFrame.locator('[role="radio"]').filter({ hasText: 'Reflection' });
        assert.equal(await option.count(), 1); assert.equal((await option.innerText()).trim(), 'Reflection');
        await option.click(); assert.equal(await option.getAttribute('aria-checked'), 'true');
        const check = answerFrame.locator('.h5p-question-buttons button').filter({ hasText: 'Check' });
        assert.equal(await check.count(), 1); assert.equal((await check.innerText()).trim(), 'Check');
        await check.focus(); assert.equal(await check.evaluate(node => node === document.activeElement), true); await check.press('Enter');
        const gradeStop = Date.now() + 10000; while (!gradePosts.length && Date.now() < gradeStop) await page.waitForTimeout(100);
        domDiagnostics.push({ profile, afterNativeCheck: await answerFrame.evaluate(() => ({ body: document.body.innerText, probe: window.__IFRAME_QA_NATIVE,
          instances: window.H5P?.instances?.map(value => ({ library: value.libraryInfo?.versionedName, score: value.getScore?.(), max: value.getMaxScore?.() })) })) });
        assert.ok(gradePosts.length); assert.deepEqual(gradePosts.at(-1), { score: 1, maxScore: 1 });
      }
      const screenshot = profile + '.png'; await page.screenshot({ path: path.join(out, screenshot) });
      observations.push({ profile, exactBody: true, completeTextLength: text.length, signedSource: true, attributes,
        literalCodeDidNotExecute: true, trustedWheelReachedReadingEnd: true, opaqueParentBoundary: true, ungradedReading: true, gradePosts: gradePosts.slice(beforeGrade), screenshot });
      await page.close(); page = null;
    }
    assert.deepEqual(errors, []); assert.deepEqual(external, []); assert.deepEqual(nodeDenied, []); success = true;
  } catch (error) {
    failure = { phase, name: error.name, message: error.message, stack: error.stack };
    if (page) await page.screenshot({ path: path.join(out, 'failure.png'), fullPage: true }).catch(() => {});
  } finally {
    clearTimeout(deadline);
    let cleanup;
    try { cleanup = cleanupHelper ? await cleanupHelper({ context, browser, browserServer, server, ownedSockets: sockets, isBrowserServerClosed: () => ownerClosed }) : { verified: !server && !browserServer }; }
    catch (error) { cleanup = { verified: false, message: error.message }; }
    net.Socket.prototype.connect = originalConnect; globalThis.fetch = originalFetch;
    assert.ok(storage.startsWith(path.join(os.tmpdir(), 'create-iframe-runtime-' + runId + '-'))); await fs.rm(storage, { recursive: true, force: true });
    cleanup.tempAbsent = !(await fs.stat(storage).catch(() => null));
    const sourceAfter = {}, changed = [];
    for (const [file, value] of Object.entries(plan.sourceBindings)) {
      try { sourceAfter[file] = sha(await readSource(file)); } catch { sourceAfter[file] = null; }
      if (sourceAfter[file] !== value) changed.push(file);
    }
    const complete = success && !failure && !changed.length && cleanup.verified && cleanup.tempAbsent;
    const report = { complete, accepted: false, observations, scrollDiagnostics, domDiagnostics, consoleDiagnostics, failure, cleanup, changed, requests, external, nodeDenied, errors, gradePosts,
      sourceAfter, provider: 0, Mongo: 0, Qdrant: 0, appStarted: false, hardwareUsed: false, qualification: plan.qualification };
    await write('report.json', report); return { complete, output: path.relative(root, out), failure, cleanup, changed };
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  try {
    const options = parseIFrameRuntimeArguments(process.argv.slice(2));
    if (options.execute) {
      const result = await runIFrameRuntimeAcceptance(JSON.parse(await fs.readFile(options.planFile, 'utf8')));
      console.log(JSON.stringify(result)); process.exitCode = result.complete ? 0 : 1;
    } else {
      const plan = await buildIFrameRuntimePlan();
      if (options.writePlan) { await fs.writeFile(options.writePlan, JSON.stringify(plan, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify({ prepared: true, planFile: options.writePlan, sourceFiles: Object.keys(plan.sourceBindings).length, planSHA256: sha(JSON.stringify(plan, null, 2) + '\n') })); }
      else console.log(JSON.stringify(plan, null, 2));
    }
  } catch (error) { console.log(JSON.stringify({ code: error.code || 'IFRAME_RUNTIME_FAILURE', message: error.message })); process.exitCode = 1; }
}
