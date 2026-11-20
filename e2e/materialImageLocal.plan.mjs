// Source-only preparation is the default. Execution uses a frozen reviewed plan.
// QA reuses the existing exact-process tracker and loopback socket boundary.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { caps, source, loadMaterialImageLocalRun, assertMaterialImageLocalSavedReceipts,
  normalInstruction, nativeInstruction, sha, requireFixture } from './support/materialImageLocalFixture.mjs';
import { createProcessTracker, portClosed } from './support/audioNarrationProcessLifecycle.mjs';
import { parserExecutableBinding, executableBinding, assertMaterialImageLocalSocketProof, assertMaterialImageLocalProcessClosure } from './support/materialImageLocalLifecycle.mjs';
import { createBoundedDiagnosticCapture, firstPlaywrightFailure } from './support/audioLocalDiagnostics.mjs';
import { recoverMaterialImageLocalRunAfterProcessClosure, safeMaterialImageLocalRecoveryFailure } from './support/materialImageLocalRecovery.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), value = name => args.find(arg => arg.startsWith(name + '='))?.slice(name.length + 1);
requireFixture(args.every(arg => ['--execute', '--plan-only'].includes(arg) || /^--(?:plan|plan-sha256)=.+$/u.test(arg))
  && !(args.includes('--execute') && args.includes('--plan-only')), 'MATERIAL_IMAGE_LOCAL_UI_ARGUMENTS');
const sourceRoots = ['src', 'routes/create', 'docs/help', 'server.js', 'e2e/materialImageLocal.plan.mjs',
  'routes/create/__tests__/unit/materialImageVisionProviderConfig.test.js',
  'routes/create/__tests__/unit/materialImageRoutes.test.js', 'routes/create/__tests__/unit/materialImageQuestionGeneration.test.js',
  'routes/create/__tests__/unit/materialImageNativeBoundary.test.js', 'routes/create/__tests__/unit/materialImageQuestionSavedNative.test.js',
  'routes/create/__tests__/unit/materialImageVisionService.test.js', 'routes/create/__tests__/unit/materialImageQuestionDocument.test.js',
  'routes/create/__tests__/unit/materialImageQuestionPreviewRoute.test.js',
  'routes/create/__tests__/unit/authoringMode.test.js',
  'routes/create/__tests__/unit/authoringMaterialImageDiscovery.test.js', 'routes/create/__tests__/unit/authoringAgent.test.js',
  'routes/create/__tests__/unit/materialImageQuestionFeedback.test.js',
  'routes/create/__tests__/unit/materialImageService.test.js', 'routes/create/__tests__/unit/materialImageWorkflowBindings.test.js',
  'routes/create/__tests__/unit/courseQuestionRevision.test.js', 'routes/create/__tests__/unit/authoringVersionSummary.test.js',
  'e2e/materialImageLocal.playwright.config.ts', 'e2e/materialImageLocal.auth.setup.ts', 'e2e/material-image-local-ai-rag.spec.ts',
  'e2e/support/materialImageLocalFixture.mjs', 'e2e/support/materialImageLocalFixture.test.mjs',
  'e2e/support/materialImageLocalFixtureServer.mjs', 'e2e/support/startMaterialImageLocalBackend.mjs',
  'e2e/support/materialImageLocalLifecycle.mjs', 'e2e/support/materialImageLocalRecovery.mjs',
  'e2e/support/materialImageLocal.vite.config.mts', 'e2e/support/materialImageLocalUi.ts',
  'e2e/support/audioLocalDiagnostics.mjs', 'e2e/support/audioLocalQdrantCredential.mjs',
  'e2e/support/workflowSocketBoundary.mjs', 'e2e/support/workflowSocketBoundary.test.mjs',
  'e2e/support/audioNarrationProcessLifecycle.mjs', 'e2e/support/groundedGeneration.ts',
  'scripts/e2e-exit-cleanup.mjs', 'vite.config.mts', 'package.json', 'package-lock.json',
  'node_modules/openai', 'node_modules/@playwright/test', 'node_modules/playwright', 'node_modules/playwright-core',
  'node_modules/@lumieducation', 'node_modules/ubc-genai-toolkit-core', 'node_modules/ubc-genai-toolkit-llm',
  'node_modules/ubc-genai-toolkit-document-parsing', 'node_modules/ubc-genai-toolkit-embeddings', 'node_modules/ubc-genai-toolkit-rag',
  'node_modules/@qdrant/js-client-rest', 'node_modules/mongoose', 'node_modules/mongodb', 'node_modules/agenda',
  'node_modules/mammoth', 'node_modules/pdfjs-dist', 'node_modules/@napi-rs', 'node_modules/adm-zip', 'node_modules/pdfkit',
  'node_modules/express', 'node_modules/express-session', 'node_modules/passport', 'node_modules/connect-mongo',
  'node_modules/vite', 'node_modules/react', 'node_modules/react-dom', 'node_modules/dotenv'];
async function sources() {
  const rows = [];
  async function walk(relative) {
    const filename = path.join(root, relative), stat = await fs.lstat(filename);
    requireFixture(!stat.isSymbolicLink(), 'MATERIAL_IMAGE_LOCAL_UI_SOURCE_SYMLINK');
    if (stat.isDirectory()) {
      for (const name of (await fs.readdir(filename)).sort()) {
        if (!['uploads', 'local_cache', 'coverage', '__tests__', '.git', 'node_modules'].includes(name) && !name.startsWith('.env')) await walk(relative + '/' + name);
      }
    } else if (stat.isFile()) rows.push({ path: relative, bytes: stat.size, sha256: sha(await fs.readFile(filename)) });
  }
  for (const relative of sourceRoots) await walk(relative);
  return rows.sort((a, b) => a.path.localeCompare(b.path));
}
const replay = await loadMaterialImageLocalRun();
const payload = { source, objective: replay.objective.text, normalInstruction, nativeInstruction,
  samples: replay.samples, uploads: replay.uploads.map(file => ({ name: file.name, mimeType: file.mimeType, bytes: file.buffer.length, sha256: sha(file.buffer) })),
  fixtureOnly: true, realProviderAcceptance: false };
requireFixture(Number(process.versions.node.split('.')[0]) >= 22, 'MATERIAL_IMAGE_LOCAL_UI_NODE22_REQUIRED');
const parserTool = await parserExecutableBinding(), nodeTool = await executableBinding(process.execPath), browserTool = await executableBinding(chromium.executablePath());
if (!args.includes('--execute')) {
  const plan = { version: 'material-image-local-ui-fixture-v1', sourceOnly: true, readyForReview: true, actualExecuted: false,
    externalProviderRequests: 0, timeoutMs: 420000, shutdownTimeoutMs: 65000, retries: 0, workers: 1, caps,
    payload, payloadSHA256: sha(JSON.stringify(payload)), parserTool, nodeTool, browserTool, nativeProviderAccepted: false,
    app: 'Actual React production build/preview, Express, Passport local auto-login, material upload/parsers, Mongo/Qdrant, durable question jobs and Lumi. Text completions/embeddings and image Responses use one deterministic loopback HTTP fixture. No API/controller/UI mocks.',
    namespaces: { database: 'create_material_image_local_ui_<fresh32hex>', collection: 'create-material-image-local-ui-<samefresh32hex>',
      temporary: 'canonical os.tmpdir()/create-material-image-local-ui-<mkdtemp6>', sentinel: '.owned-material-image-local-ui containing that runId',
      output: 'output/h5p-material-image-local-ui/<samefresh32hex>' },
    services: { applicationPorts: [8151, 8152], MongoDB: 'loopback27017 only', Qdrant: 'loopback6333 only; exact own fresh collection',
      model: 'loopback ephemeral fixture only; /v1/chat/completions,/v1/embeddings,/v1/responses; no provider credentials',
      SAML: 'not used; actual local auto-login isolated admin', Canvas: 'not used' },
    stages: ['React imports fictional Lumen text, a real PDF with a green-left/blue-right panel, and a real DOCX with an orange-top/purple-bottom panel; actual parsing/indexing and extraction',
      'All three course materials assigned in React; generated source-grounded objective; normal Manual Mode single-answer Multiple Choice chooses the extracted PDF page through actual Use material image picker',
      'Persistent normal generation and independent vision review send the same complete PDF PNG bytes through actual Responses transport; v2 saves independently true selected/unselected feedback checks for every exact option index; saved/reloaded question and image visible in Review',
      'Normal Column preview contains one native H5P.Image/MultiChoice question with exact PNG; wrong answer scores0, Retry, wrong answer scores0 again, Retry then right answer scores1; downloaded Column ZIP contains exactly one MultiChoice child and same PNG',
      'Studio AI selects text+DOCX and reuses the saved objective. Three actual agent decisions check requirements, query exact installed H5P.MultiChoice1.16 while adding the exact instructor-quoted topic, then propose the plan. The third prompt must retain fresh full selected text and owned DOCX image inventory with pixelsRead:false under the changed current scope, plus current-scope requirements checked before capability lookup; original raw reads keep their old scope in the pure actual-agent regression. Local checks/classification add no model call. The planned thumbnail is decoded and its HTTP bytes SHA checked before explicit approval; no image draft/review before approval. Legacy capability pagination remains a separate four-decision pure regression only.',
      'Approved chat generation and independent vision review send exact DOCX PNG through Responses, use a different answer than normal; candidate preview/play, Accept/reload/export without further model requests'],
    visualAcceptance: 'Root must inspect actual normal and native screenshots after success. Automated HTTP dataURL SHA and decoded synthetic pixel assertions establish fixture payload and native scoring behavior; they do not establish real model vision quality.',
    network: 'Reuse unchanged workflowSocketBoundary audio profile for same app8151/8152 and known fixture port, local Mongo27017/Qdrant6333 only. Fetch guard additionally restricts fixture exact routes, Qdrant exact namespace and credentials. Browser permits only own app origins. Original guards restore synchronously immediately before child exit after all asynchronous drain. Redirects:error.',
    storage: 'The synthetic fixture renderer imports only pdfjs/canvas, never production services/configuration. The backend sets full owned environment before first production import, then asserts FILE_CONFIG absolute UPLOAD_PATH and actual imageStore.uploadRoot exactly equal owned temporary/uploads. QA-only image singleton storageRoot is configured to exact sentinel-owned temporary/material-images before app imports/requests. All real decode, routes, owner/hash checks and immutable Mongo receipt copies remain active. storage-binding.json records the positive path checks. No material images are written to production project cache.',
    cleanup: 'Actual material and durable question workers drain; native runs cancelled if active; two idle snapshots and zero active HTTP required. Preserve raw own app state. Reuse bounded optional Agenda uncertainty handling: retain own DB/vector/temp on uncertain pending legacy start. Parent must positively observe exact child/browser processes and stdio closure plus all app/fixture ports closed before separate one-attempt exact sentinel/name/idle checked recovery can drop only owned resources. Preserve original cleanup and baseline namespace-name hashes. Any other uncertainty remains a failed run; no automatic retry.',
    localCredential: 'Execute-only existing helper reads only QDRANT_API_KEY into memory for exact localhost Qdrant namespace paths; app sees normal credential config. Source-only mode reads no .env or credentials; no real AI credentials are loaded or persisted.',
    limitations: ['Fixture-only model answers are deterministic; no actual provider or real vision quality claim.',
      'No SAML/Canvas/cloud deployment, OCR benchmark, arbitrary image question type, automatic figure cropping or new image creation is tested.',
      'PDF source is a full-page snapshot; DOCX source is an embedded raster and has no claimed page number.',
      'Baseline preservation proves namespace names/owned absence rather than checksums of all preexisting records.',
      'Pins cover listed source/dependency bytes and executable entry points; browser frameworks, OS linked libraries and every transitive dependency are not claimed fully pinned.',
      'Explicit root GO after source review is required before --execute; a changed product/harness invalidates a prepared plan.'],
    sources: await sources() };
  const file = path.resolve(value('--plan') || path.join(root, 'output/h5p-material-image-local-ui-preparation/workflow-plan-first.json'));
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await fs.writeFile(file, JSON.stringify(plan, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ sourceOnly: true, readyForReview: true, actualExecuted: false, file, sha256: sha(await fs.readFile(file)), sourceCount: plan.sources.length }));
} else {
  requireFixture(Number(process.versions.node.split('.')[0]) >= 22 && value('--plan') && /^[a-f0-9]{64}$/u.test(value('--plan-sha256') || ''), 'MATERIAL_IMAGE_LOCAL_UI_FROZEN_PLAN_AND_NODE22_REQUIRED');
  const bytes = await fs.readFile(path.resolve(value('--plan'))); requireFixture(sha(bytes) === value('--plan-sha256'), 'MATERIAL_IMAGE_LOCAL_UI_PLAN_SHA_CHANGED');
  const plan = JSON.parse(bytes);
  requireFixture(plan.version === 'material-image-local-ui-fixture-v1' && plan.readyForReview === true && plan.externalProviderRequests === 0
    && JSON.stringify(plan.caps) === JSON.stringify(caps) && plan.payloadSHA256 === sha(JSON.stringify(payload))
    && plan.nativeProviderAccepted === false && JSON.stringify(plan.parserTool) === JSON.stringify(parserTool)
    && JSON.stringify(plan.nodeTool) === JSON.stringify(nodeTool) && JSON.stringify(plan.browserTool) === JSON.stringify(browserTool), 'MATERIAL_IMAGE_LOCAL_UI_PLAN_CONTRACT_CHANGED');
  requireFixture(JSON.stringify(plan.sources) === JSON.stringify(await sources()), 'MATERIAL_IMAGE_LOCAL_UI_SOURCE_BINDINGS_CHANGED');
  requireFixture((await Promise.all([8151, 8152].flatMap(port => ['127.0.0.1', '::1'].map(host => portClosed(port, host))))).every(Boolean), 'MATERIAL_IMAGE_LOCAL_UI_PORTS_IN_USE');
  const runId = randomUUID().replaceAll('-', ''), output = path.join(root, 'output/h5p-material-image-local-ui', runId);
  await fs.mkdir(output, { recursive: true, mode: 0o700 }); await fs.mkdir(path.join(output, 'empty-env'), { mode: 0o700 });
  const toolBin = path.join(output, 'tool-bin'); await fs.mkdir(toolBin, { mode: 0o700 });
  await fs.symlink(parserTool.canonicalPath, path.join(toolBin, 'pdftotext'));
  await fs.writeFile(path.join(output, 'frozen-input.json'), JSON.stringify({ planSHA256: sha(bytes), payloadSHA256: plan.payloadSHA256, parserTool, nodeTool, browserTool }, null, 2), { mode: 0o600 });
  const env = { PATH: toolBin + ':' + path.dirname(process.execPath) + ':/usr/bin:/bin:/usr/sbin:/sbin', HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
    LANG: 'en_US.UTF-8', CI: '1', CREATE_MATERIAL_IMAGE_LOCAL_UI_EXECUTE: 'approved', CREATE_MATERIAL_IMAGE_LOCAL_UI_RUN_ID: runId };
  const child = spawn(process.execPath, [path.join(root, 'node_modules/@playwright/test/cli.js'), 'test', '--config=e2e/materialImageLocal.playwright.config.ts'],
    { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const childStdout = createBoundedDiagnosticCapture(), childStderr = createBoundedDiagnosticCapture();
  child.stdout.on('data', chunk => childStdout.push(chunk)); child.stderr.on('data', chunk => childStderr.push(chunk));
  let stdioClosed = false;
  const closed = new Promise(resolve => child.once('close', () => { stdioClosed = true; resolve(); }));
  const tracker = createProcessTracker({ rootPID: child.pid }); let trackingFailed = false, scanning, stop, termination;
  const scan = () => scanning ||= tracker.scan().catch(() => { trackingFailed = true; return []; }).finally(() => { scanning = null; });
  const stopped = new Promise(resolve => { stop = resolve; }), signal = () => stop({ kind: 'signal' });
  process.once('SIGINT', signal); process.once('SIGTERM', signal);
  const deadline = setTimeout(() => stop({ kind: 'deadline' }), 420000), tracking = setInterval(() => { void scan(); }, 1000);
  const progress = setInterval(() => console.log(JSON.stringify({ materialImageLocalUI: 'running', ownedProcessesObserved: tracker.knownCount })), 25000);
  const exited = new Promise(resolve => { child.once('exit', code => resolve({ kind: 'exit', code })); child.once('error', () => resolve({ kind: 'spawn-error' })); });
  await scan(); const outcome = await Promise.race([exited, stopped]); clearTimeout(deadline);
  try {
    if (outcome.kind !== 'exit') child.kill('SIGTERM'); await tracker.signalAll('SIGTERM');
    const until = Date.now() + 65000;
    do { termination = await scan(); if (!termination.length) break; await new Promise(resolve => setTimeout(resolve, 250)); } while (Date.now() < until);
    if (termination?.length || trackingFailed) {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); await tracker.signalAll('SIGKILL');
      const killUntil = Date.now() + 5000;
      do { termination = await scan(); if (!termination.length) break; await new Promise(resolve => setTimeout(resolve, 100)); } while (Date.now() < killUntil);
    }
    await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 5000))]);
    await Promise.race([closed, new Promise(resolve => setTimeout(resolve, 5000))]);
  } catch { trackingFailed = true; }
  clearInterval(tracking); clearInterval(progress); process.removeListener('SIGINT', signal); process.removeListener('SIGTERM', signal);
  const diagnostics = { stdout: childStdout.finish(), stderr: childStderr.finish() };
  for (const [kind, capture] of Object.entries(diagnostics)) await fs.writeFile(path.join(output, 'child-' + kind + '.log'), capture.text, { mode: 0o600 });
  await fs.writeFile(path.join(output, 'diagnostics.json'), JSON.stringify(Object.fromEntries(Object.entries(diagnostics)
    .map(([kind, { text, ...metadata }]) => [kind, metadata])), null, 2), { mode: 0o600 });
  let primaryFailure = null;
  try { primaryFailure = firstPlaywrightFailure(JSON.parse(await fs.readFile(path.join(output, 'playwright.json'), 'utf8'))); } catch { /* Reporter never initialized. */ }
  if (!primaryFailure && outcome.kind !== 'exit') primaryFailure = { code: outcome.kind === 'deadline'
    ? 'MATERIAL_IMAGE_LOCAL_UI_RUNNER_DEADLINE' : outcome.kind === 'signal' ? 'MATERIAL_IMAGE_LOCAL_UI_RUNNER_STOPPED' : 'MATERIAL_IMAGE_LOCAL_UI_CHILD_STARTUP', message: outcome.kind };
  let lifecycle; try { lifecycle = JSON.parse(await fs.readFile(path.join(output, 'lifecycle.json'))); } catch { /* Startup never established. */ }
  const ports = [8151, 8152].flatMap(port => ['127.0.0.1', '::1'].map(host => ({ port, host })));
  if (Number.isInteger(lifecycle?.fixturePort)) ports.push({ port: lifecycle.fixturePort, host: '127.0.0.1' });
  const portProof = await Promise.all(ports.map(async entry => ({ ...entry, closed: await portClosed(entry.port, entry.host) })));
  const processProof = { outcome, rootObserved: tracker.rootSeen, trackingFailed, stdioClosed, ownedProcessesObserved: tracker.knownCount,
    remainingOwnedProcesses: termination?.map(row => ({ pid: row.pid, started: row.started })) || [], fixturePortKnown: !!lifecycle?.fixturePort,
    ports: portProof, observedAtMs: Date.now() };
  await fs.writeFile(path.join(output, 'process-proof.json'), JSON.stringify(processProof, null, 2), { mode: 0o600 });
  let recovered;
  try {
    const childCleanup = JSON.parse(await fs.readFile(path.join(output, 'cleanup.json')));
    if (childCleanup.postProcessRecoveryRequired === true) recovered = await recoverMaterialImageLocalRunAfterProcessClosure({ root, runId, processProof });
  } catch (error) {
    await fs.writeFile(path.join(output, 'postprocess-recovery-rejected.json'), JSON.stringify({ runId,
      code: safeMaterialImageLocalRecoveryFailure(error),
      noAutomaticRetry: true }, null, 2), { flag: 'wx', mode: 0o600 });
  }
  let processClosure;
  try {
    processClosure = assertMaterialImageLocalProcessClosure(processProof, lifecycle?.fixturePort);
    requireFixture(outcome.kind === 'exit' && outcome.code === 0, 'MATERIAL_IMAGE_LOCAL_UI_WORKFLOW_RUNNER_FAILED');
    const cleanup = JSON.parse(await fs.readFile(path.join(output, 'cleanup.json'))), proof = JSON.parse(await fs.readFile(path.join(output, 'fixture-proof.json')));
    assertMaterialImageLocalSocketProof(proof.socketBoundary, lifecycle.fixturePort);
    const saved = JSON.parse(await fs.readFile(path.join(output, 'app-state-final.json')));
    const receiptProof = assertMaterialImageLocalSavedReceipts(saved, replay);
    await fs.writeFile(path.join(output, 'saved-receipt-proof.json'), JSON.stringify(receiptProof, null, 2), { flag: 'wx', mode: 0o600 });
    const effectiveCleanup = recovered?.verified === true ? recovered : cleanup;
    const baseline = recovered?.verified === true ? recovered.baseline : JSON.parse(await fs.readFile(path.join(output, 'baseline-after.json')));
    requireFixture(effectiveCleanup.safeToRemove && effectiveCleanup.ownDatabaseDropped && effectiveCleanup.ownCollectionDropped && effectiveCleanup.ownTemporaryRemoved
      && proof.violations.length === 0 && baseline.preexistingCollectionsPreserved && baseline.preexistingDatabasesPreserved
      && baseline.ownedCollectionAbsent && baseline.ownedDatabaseAbsent, 'MATERIAL_IMAGE_LOCAL_UI_CLEANUP_OR_BASELINE_UNCONFIRMED');
    requireFixture(JSON.stringify(plan.sources) === JSON.stringify(await sources()), 'MATERIAL_IMAGE_LOCAL_UI_SOURCE_CHANGED_DURING_RUN');
    requireFixture(JSON.stringify(parserTool) === JSON.stringify(await parserExecutableBinding()), 'MATERIAL_IMAGE_LOCAL_UI_PARSER_CHANGED_DURING_RUN');
    requireFixture(JSON.stringify(nodeTool) === JSON.stringify(await executableBinding(process.execPath))
      && JSON.stringify(browserTool) === JSON.stringify(await executableBinding(chromium.executablePath())), 'MATERIAL_IMAGE_LOCAL_UI_EXECUTABLE_CHANGED_DURING_RUN');
    await fs.writeFile(path.join(output, 'report.json'), JSON.stringify({ success: true, fixtureMode: replay.mode, nativeProviderAccepted: false, fixtureOnly: true, realProviderAcceptance: false,
      automatedWorkflowChecksPassed: true, completeAcceptance: false, visualAcceptance: 'pending-screenshot-review',
      externalProviderRequests: 0, runId, sourceSHA256: sha(bytes), counts: proof.counts, receiptProof, socketBoundary: proof.socketBoundary, cleanup,
      ...(recovered && { recoveredCleanup: recovered }), baseline, processProof, processClosure }, null, 2), { mode: 0o600 });
  } catch (error) {
    await fs.writeFile(path.join(output, 'report.json'), JSON.stringify({ success: false, fixtureMode: replay.mode, nativeProviderAccepted: false, fixtureOnly: true, externalProviderRequests: 0, runId,
      firstFailure: primaryFailure?.code || error.code || 'MATERIAL_IMAGE_LOCAL_UI_EXECUTION_FAILED', primaryFailure,
      secondaryValidationFailure: error.code || 'MATERIAL_IMAGE_LOCAL_UI_EXECUTION_FAILED', diagnostics: 'diagnostics.json', processProof,
      ...(processClosure && { processClosure }) }, null, 2), { mode: 0o600 }); process.exitCode = 1;
  }
}
