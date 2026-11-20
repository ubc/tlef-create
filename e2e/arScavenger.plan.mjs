// Default mode hashes a reviewable plan only. No listener, application,
// database, browser or model provider is started by preparation.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { caps, source, objective, normalInstruction, normalRowInstruction, nativeInstruction, sha, requireFixture } from './support/arScavengerFixture.mjs';
import { createProcessTracker, portClosed } from './support/audioNarrationProcessLifecycle.mjs';
import { parserExecutableBinding } from './support/iframeTextLifecycle.mjs';
import { createBoundedDiagnosticCapture, firstPlaywrightFailure } from './support/iframeTextDiagnostics.mjs';
import { recoverARRunAfterProcessClosure, safeARRecoveryFailure } from './support/arScavengerRecovery.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), value = name => args.find(arg => arg.startsWith(name + '='))?.slice(name.length + 1);
requireFixture(args.every(arg => ['--execute', '--plan-only'].includes(arg) || /^--(?:plan|plan-sha256)=.+$/u.test(arg))
  && !(args.includes('--execute') && args.includes('--plan-only')), 'AR_UI_ARGUMENTS');
const sourceRoots = ['src', 'routes/create', 'docs/help', 'server.js', 'e2e/arScavenger.plan.mjs',
  'e2e/arScavenger.playwright.config.ts', 'e2e/arScavenger.auth.setup.ts', 'e2e/ar-scavenger-ai-rag.spec.ts',
  'e2e/AR_SCAVENGER_UI.md', 'e2e/support/arScavengerFixture.mjs', 'e2e/support/arScavengerFixture.test.mjs',
  'e2e/support/arScavengerReviewer.test.mjs',
  'e2e/support/arScavengerFixtureServer.mjs', 'e2e/support/arScavengerPackages.mjs', 'e2e/support/arScavengerCamera.mjs',
  'e2e/support/arScavengerOfflineHub.mjs', 'e2e/support/arScavengerOfflineHub.test.mjs',
  'e2e/support/workflowSocketBoundary.mjs', 'e2e/support/workflowSocketBoundary.test.mjs',
  'e2e/support/arScavengerLifecycle.mjs', 'e2e/support/arScavengerImportFiles.mjs', 'e2e/support/arScavengerRecovery.mjs', 'e2e/support/arScavengerRecovery.test.mjs',
  'e2e/support/arScavengerInteraction.mjs', 'e2e/support/arScavengerInteraction.test.mjs',
  'e2e/support/startARScavengerBackend.mjs', 'e2e/support/arScavengerUi.ts', 'e2e/support/arScavenger.vite.config.mts',
  'e2e/support/iframeTextLifecycle.mjs', 'e2e/support/iframeTextQdrantCredential.mjs', 'e2e/support/iframeTextDiagnostics.mjs',
  'e2e/support/groundedGeneration.ts', 'e2e/support/audioNarrationProcessLifecycle.mjs', 'scripts/e2e-exit-cleanup.mjs',
  'scripts/support/ar-runtime-observer.mjs', 'routes/create/__tests__/fixtures/arScavengerOwnedFixture.js',
  'output/h5p-ar-preparation/native-foundation-candidate-second-fc48ee3c14454226819ad892ff68b81f/generated-official-markers.json',
  'vite.config.mts', 'package.json', 'package-lock.json', 'node_modules/openai', 'node_modules/@playwright/test',
  'node_modules/playwright', 'node_modules/playwright-core', 'node_modules/@lumieducation', 'node_modules/ubc-genai-toolkit-core',
  'node_modules/ubc-genai-toolkit-llm', 'node_modules/ubc-genai-toolkit-document-parsing', 'node_modules/ubc-genai-toolkit-embeddings',
  'node_modules/ubc-genai-toolkit-rag', 'node_modules/@qdrant/js-client-rest', 'node_modules/mongoose', 'node_modules/mongodb',
  'node_modules/agenda', 'node_modules/mammoth', 'node_modules/pdfjs-dist', 'node_modules/adm-zip', 'node_modules/pdfkit',
  'node_modules/express', 'node_modules/express-session', 'node_modules/passport', 'node_modules/connect-mongo',
  'node_modules/vite', 'node_modules/react', 'node_modules/react-dom', 'node_modules/dotenv',
  'node_modules/axios', 'node_modules/follow-redirects', 'node_modules/https-proxy-agent', 'node_modules/node-machine-id', 'node_modules/acorn'];
async function sources() {
  const rows = [];
  async function walk(relative) {
    const filename = path.join(root, relative), stat = await fs.lstat(filename);
    requireFixture(!stat.isSymbolicLink(), 'AR_UI_SOURCE_SYMLINK');
    if (stat.isDirectory()) { for (const name of (await fs.readdir(filename)).sort()) {
      if (!['uploads', 'local_cache', 'coverage', '__tests__', '.git', 'node_modules'].includes(name)
        && !name.startsWith('.env')) await walk(relative + '/' + name);
    } } else if (stat.isFile()) rows.push({ path: relative, bytes: stat.size, sha256: sha(await fs.readFile(filename)) });
  }
  for (const relative of sourceRoots) await walk(relative);
  return rows.sort((a, b) => a.path.localeCompare(b.path));
}
const payload = { source, objective, normalInstruction, normalRowInstruction, nativeInstruction, caps, families: ['model-fourmarkers-ninefiles', 'link-fourmarkers-eightfiles'], inheritedKeys: ['Reporting hazards protects workers.', 'Ignoring hazards protects workers.'] };
const binaryBinding = async filename => { const canonicalPath = await fs.realpath(filename), bytes = await fs.readFile(canonicalPath); return { path: filename, canonicalPath, sha256: sha(bytes), bytes: bytes.length }; };
const readBinaries = async () => ({ chrome: await binaryBinding('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), ffmpeg: await binaryBinding('/usr/local/bin/ffmpeg') });
const binaries = await readBinaries();
const parserTool = await parserExecutableBinding();
if (!args.includes('--execute')) {
  const plan = { version: 'ar-full-app-loopback-fixture-v1', sourceOnly: true, readyForReview: true, actualExecuted: false,
    externalProviderRequests: 0, timeoutMs: 600000, shutdownTimeoutMs: 65000, retries: 0, workers: 1, caps,
    payload, payloadSHA256: sha(JSON.stringify(payload)), parserTool, binaries,
    app: 'Actual React production build/preview and Express/Passport/controllers/Mongo/Qdrant/parsers/jobs/Lumi. Completion/embedding HTTP responses are deterministic loopback fixtures. QA-only ContentTypeCache and the separate ContentHub default metadata cache are primed through actual SDK storage with finite fresh timestamps; actual installed descriptors remain resolved by the unchanged SDK repository. Only source-derived default language is primed, with passive fixed-action/sanitized-language observation and no fallback. No remote Hub availability claim.',
    auth: 'Actual local auto-login for the new synthetic ar-ui-admin in the newly allocated DB; no SAML or production account claim. Built frontend calls its own8166origin through the actual Vite API proxy to8165. Before material entry, a20-second browser gate verifies authenticated/me and the real course page. Failed-request evidence retains only fixed destination/method/error codes.',
    namespaces: { database: 'create_ar_ui_<fresh32hex>', collection: 'create-ar-ui-<samefresh32hex>',
      temporary: 'canonical os.tmpdir()/create-ar-ui-<mkdtemp6>; separate owned create-ar-ui-camera-<runId>-<mkdtemp6>', sentinel: '.owned-ar-ui containing that runId; camera sentinel .owned-ar-camera', output: 'output/h5p-ar-workflow/<samefresh32hex>' },
    services: { applicationPorts: [8165, 8166], MongoDB: 'loopback27017 only, preserve existing databases', Qdrant: 'loopback6333 only, preserve existing collections',
      SAML: 'not used', Ollama: 'not used', TTS: 'not used or allowed' },
    stages: ['Actual React text/PDF/DOCX import onefileperupload, completed real parsers and Qdrant metadata; threeID barrier',
      'Actual .h5p UI import two certified teacher variants with installed-library-only SDK and owned records; capture Save-stable baseline',
      'React assignment/LO/Standalone Manual Mode AR row/count1; explicit UI source select+pin and linkedLO/FocusArea; one AR draft+review with all trusted slots. AutoBlueprint excludes template types and has zero dispatch budget.',
      'Normal full reading summary, source resolve, actual marker0 native action mode with250ms stable body/ancestor clipping geometry and visible final paragraph (trusted wheel only if needed), exact protected package/file export',
      'Saved original Studio Revise with AI zero-model adoption; attach samecourse3materials+LO; explicit current-version reading-only message',
      'Agent revise_activity, direct native candidate/review (no extra initial-plan approval); full reading projection and separately actual SDK marker0 readable body/tail with stable embedded geometry; Accept/reload/export0extra model',
      'Actual Studio SDK device-profile/sealed renderContent camera grant; at most4 trusted native toggles return from intervening marker exercises to camera inside original90s scan budget, exact owned localLink popup without extra AI'],
    network: 'No external destination. Reviewed backend-only Socket.connect guard covers net/HTTP/HTTPS/TLS/Axios and checked localhost DNS; only own8165/8166, Mongo27017, Qdrant6333 and exact fixtureport loopback. Both denial counters must remain0; guard stays through cleanup and is restored synchronously immediately before exit. Both OpenAI Web Fetch SDK module systems must equal guarded fetch; redirects:error. Exact POST completion/embedding fixture routes only, Qdrant read-only root/list plus exact own collection; browser only application8165/8166 plus exact owned fixture GET /ar-link-sink for the SDK popup. Actual SDK storage receives separately declared offline Hub metadata only; no API/controller/component mocks.',
    visualAcceptance: 'Automated DOM/asset/byte checks retain actual normal/native/SDKpopup screenshots. Inspect all screenshots before claiming complete visible-reading acceptance; the runner reports automated results separately.',
    diagnostics: 'Both web servers have explicit repository-root cwd. Child stdout/stderr are piped into bounded 64KiB infrastructure-only redacted logs; material/response/auth/configuration output is omitted. Actual Playwright startup/test failure precedes secondary lifecycle/cleanup proof failure.',
    localCredential: 'Execute-only backend extracts only QDRANT_API_KEY from the explicit repository .env into memory; preparation never reads/hashes that file or any key. No value/hash is logged or persisted. Harness baseline/cleanup explicitly sends it only to exact allowed local Qdrant names/owned paths. Actual RAG receives ordinary QDRANT_API_KEY configuration and must send its own header; the fetch guard never supplies missing app authentication and rejects credential leakage to model/app/other origins. No real AI credentials are read or used.',
    cleanup: 'Snapshot Question/job/Run/session/version/material/Quiz and fixture counts before/after bounded positive drain. Each startup poll retains safe booleans. Core readiness requires own Mongo/RAG/Lumi/three prompts plus settled optional Agenda init wrapper/own collection and DB binding; optional processing=false is diagnostic and is not healthy-worker proof. Tested controllers bypass Agenda. Cancel owned native runs, stop material/normal workers, verify no active HTTP and two idle snapshots. An Agenda instance never observed processing can still have an unresolved original start after shutdown, so child cleanup retains its DB/vector/tmp and says postprocess recovery is required. Only after every exact observed process and stdio is closed and all app/fixture ports are positively closed may the parent run the separate one-attempt recovery: revalidate exact runID/namespaces/canonical temp and sentinels, read only own current idle counters plus baseline namespace names, then delete only those3allocations and verify absence. Append-only before/final recovery receipts preserve original childcleanup. Other cleanup uncertainty is retained for independent manual audit. Unknown work is not safe deletion. Final success requires positively complete child cleanup or verified postprocess recoveredabsence and baseline preservation. No rerun occurs.',
    queuePathEvidence: ['materialController upload directly runs processAndEmbedMaterial; text enqueue uses in-process processingJobService',
      'streamingController starts questionGenerationJobs work map; Studio uses its own authoring leases/worker',
      'jobQueueService references outside its module are database bootstrap and folder deletion cancellation; folder deletion is excluded'],
    limitations: ['This deterministic local model test cannot establish real-provider semantic quality.', 'AR current-version revision directly drafts a candidate; no additional initial plan approval is manufactured. No physical camera/microphone, Canvas or model visual meaning acceptance.',
      'No browser, app or backing-service access occurs in source-only preparation. Root review and explicit GO are required before --execute.',
      'Namespace preservation is by names/absence, not checksums of preexisting records. A changed source invalidates this plan.',
      'Optional legacy Agenda processing may remain false; no Agenda health claim is made. Current tested controller paths use direct/in-process/durable workers. Shutdown alone cannot cancel a never-observed pending original start: child retains own allocations, and separately recorded postprocess recovery requires full exact process/stdio/port closure and fresh own idle/sentinel checks.',
      'The exact canonical pdftotext executable bytes are bound; its OS-linked libraries and every transitive dependency byte are not claimed pinned.'],
    sources: await sources() };
  const file = path.resolve(value('--plan') || path.join(root, 'output/h5p-ar-production-runtime-preparation/full-app-plan-first.json'));
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 }); await fs.writeFile(file, JSON.stringify(plan, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ sourceOnly: true, readyForReview: true, actualExecuted: false, file, sha256: sha(await fs.readFile(file)), sourceCount: plan.sources.length }));
} else {
  requireFixture(Number(process.versions.node.split('.')[0]) >= 22 && value('--plan') && /^[a-f0-9]{64}$/u.test(value('--plan-sha256') || ''), 'AR_UI_FROZEN_PLAN_AND_NODE22_REQUIRED');
  const bytes = await fs.readFile(path.resolve(value('--plan'))); requireFixture(sha(bytes) === value('--plan-sha256'), 'AR_UI_PLAN_SHA_CHANGED');
  const plan = JSON.parse(bytes);
  requireFixture(plan.version === 'ar-full-app-loopback-fixture-v1' && plan.readyForReview === true && plan.externalProviderRequests === 0
    && JSON.stringify(plan.caps) === JSON.stringify(caps) && plan.payloadSHA256 === sha(JSON.stringify(payload))
    && JSON.stringify(plan.parserTool) === JSON.stringify(parserTool) && JSON.stringify(plan.binaries) === JSON.stringify(binaries), 'AR_UI_PLAN_CONTRACT_CHANGED');
  requireFixture(JSON.stringify(plan.sources) === JSON.stringify(await sources()), 'AR_UI_SOURCE_BINDINGS_CHANGED');
  requireFixture((await Promise.all([8165, 8166].flatMap(port => ['127.0.0.1', '::1'].map(host => portClosed(port, host))))).every(Boolean), 'AR_UI_PORTS_IN_USE');
  const runId = randomUUID().replaceAll('-', ''), output = path.join(root, 'output/h5p-ar-workflow', runId);
  await fs.mkdir(output, { recursive: true, mode: 0o700 }); await fs.mkdir(path.join(output, 'empty-env'), { mode: 0o700 });
  const toolBin = path.join(output, 'tool-bin'); await fs.mkdir(toolBin, { mode: 0o700 });
  await fs.symlink(parserTool.canonicalPath, path.join(toolBin, 'pdftotext'));
  await fs.writeFile(path.join(output, 'frozen-input.json'), JSON.stringify({ planSHA256: sha(bytes), payloadSHA256: plan.payloadSHA256, parserTool, binaries }, null, 2), { mode: 0o600 });
  const cameraStorage = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'create-ar-ui-camera-' + runId + '-'));
  await fs.writeFile(path.join(cameraStorage, '.owned-ar-camera'), runId, { flag: 'wx', mode: 0o600 });
  const cameraAbort = new AbortController(), cancelCamera = () => cameraAbort.abort(Error('AR_UI_CAMERA_CANCELLED'));
  process.once('SIGINT', cancelCamera); process.once('SIGTERM', cancelCamera);
  let camera;
  try { const { prepareARCamera } = await import('./support/arScavengerCamera.mjs');
    const generated = JSON.parse(await fs.readFile(path.join(root, 'output/h5p-ar-preparation/native-foundation-candidate-second-fc48ee3c14454226819ad892ff68b81f/generated-official-markers.json')));
    camera = await prepareARCamera({ storage: cameraStorage, generated, signal: cameraAbort.signal });
    await fs.writeFile(path.join(output, 'camera-proof.json'), JSON.stringify(camera, null, 2), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    await fs.writeFile(path.join(output, 'camera-failure.json'), JSON.stringify({ code: 'AR_UI_CAMERA_PRELAUNCH_FAILED', noChromeStarted: true }, null, 2), { flag: 'wx', mode: 0o600 });
    if (await fs.readFile(path.join(cameraStorage, '.owned-ar-camera'), 'utf8') === runId) await fs.rm(cameraStorage, { recursive: true, force: false });
    throw error;
  } finally { process.removeListener('SIGINT', cancelCamera); process.removeListener('SIGTERM', cancelCamera); }
  const env = { PATH: toolBin + ':' + path.dirname(process.execPath) + ':/usr/bin:/bin:/usr/sbin:/sbin', HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
    LANG: 'en_US.UTF-8', CI: '1', CREATE_AR_UI_EXECUTE: 'approved', CREATE_AR_UI_RUN_ID: runId, CREATE_AR_UI_CAMERA: camera.path };
  const child = spawn(process.execPath, [path.join(root, 'node_modules/@playwright/test/cli.js'), 'test', '--config=e2e/arScavenger.playwright.config.ts'],
    { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const childStdout = createBoundedDiagnosticCapture(), childStderr = createBoundedDiagnosticCapture();
  child.stdout.on('data', chunk => childStdout.push(chunk)); child.stderr.on('data', chunk => childStderr.push(chunk));
  let stdioClosed = false;
  const closed = new Promise(resolve => child.once('close', () => { stdioClosed = true; resolve(); }));
  const tracker = createProcessTracker({ rootPID: child.pid }); let trackingFailed = false, scanning, stop, termination;
  const scan = () => scanning ||= tracker.scan().catch(() => { trackingFailed = true; return []; }).finally(() => { scanning = null; });
  const stopped = new Promise(resolve => { stop = resolve; }), signal = () => stop({ kind: 'signal' });
  process.once('SIGINT', signal); process.once('SIGTERM', signal);
  const deadline = setTimeout(() => stop({ kind: 'deadline' }), 600000), tracking = setInterval(() => { void scan(); }, 1000);
  const progress = setInterval(() => console.log(JSON.stringify({ arUI: 'running', ownedProcessesObserved: tracker.knownCount })), 25000);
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
    ? 'AR_UI_RUNNER_DEADLINE' : outcome.kind === 'signal' ? 'AR_UI_RUNNER_STOPPED' : 'AR_UI_CHILD_STARTUP', message: outcome.kind };
  let lifecycle; try { lifecycle = JSON.parse(await fs.readFile(path.join(output, 'lifecycle.json'))); } catch { /* Startup never established. */ }
  const ports = [8165, 8166].flatMap(port => ['127.0.0.1', '::1'].map(host => ({ port, host })));
  if (Number.isInteger(lifecycle?.fixturePort)) ports.push({ port: lifecycle.fixturePort, host: '127.0.0.1' });
  const portProof = await Promise.all(ports.map(async entry => ({ ...entry, closed: await portClosed(entry.port, entry.host) })));
  const processProof = { outcome, rootObserved: tracker.rootSeen, trackingFailed, stdioClosed, ownedProcessesObserved: tracker.knownCount,
    remainingOwnedProcesses: termination?.map(row => ({ pid: row.pid, started: row.started })) || [], fixturePortKnown: !!lifecycle?.fixturePort,
    ports: portProof, observedAtMs: Date.now() };
  let cameraRemoved = false;
  if (!trackingFailed && stdioClosed && !termination?.length && portProof.every(entry => entry.closed)) {
    requireFixture(await fs.realpath(cameraStorage) === cameraStorage && await fs.readFile(path.join(cameraStorage, '.owned-ar-camera'), 'utf8') === runId, 'AR_UI_CAMERA_CLEANUP_IDENTITY');
    await fs.rm(cameraStorage, { recursive: true, force: false }); cameraRemoved = true;
  }
  processProof.cameraRemoved = cameraRemoved;
  await fs.writeFile(path.join(output, 'process-proof.json'), JSON.stringify(processProof, null, 2), { mode: 0o600 });
  let recovered;
  try {
    const childCleanup = JSON.parse(await fs.readFile(path.join(output, 'cleanup.json')));
    if (childCleanup.postProcessRecoveryRequired === true) recovered = await recoverARRunAfterProcessClosure({ root, runId, processProof });
  } catch (error) {
    await fs.writeFile(path.join(output, 'postprocess-recovery-rejected.json'), JSON.stringify({ runId,
      code: safeARRecoveryFailure(error),
      noAutomaticRetry: true }, null, 2), { flag: 'wx', mode: 0o600 });
  }
  try {
    requireFixture(outcome.kind === 'exit' && outcome.code === 0 && tracker.rootSeen && !trackingFailed && stdioClosed && termination?.length === 0
      && processProof.fixturePortKnown && cameraRemoved && portProof.every(entry => entry.closed), 'AR_UI_PROCESSES_NOT_CLOSED');
    const cleanup = JSON.parse(await fs.readFile(path.join(output, 'cleanup.json'))), proof = JSON.parse(await fs.readFile(path.join(output, 'fixture-proof.json')));
    const socketProof = JSON.parse(await fs.readFile(path.join(output, 'socket-boundary-proof.json')));
    requireFixture(socketProof.profile === 'ar' && socketProof.positiveGatePassed === true && socketProof.restored === true
      && socketProof.connectCallsDenied === 0 && socketProof.lookupResultsDenied === 0, 'AR_UI_SOCKET_BOUNDARY_UNCONFIRMED');
    const effectiveCleanup = recovered?.verified === true ? recovered : cleanup;
    const baseline = recovered?.verified === true ? recovered.baseline : JSON.parse(await fs.readFile(path.join(output, 'baseline-after.json')));
    requireFixture(effectiveCleanup.safeToRemove && effectiveCleanup.ownDatabaseDropped && effectiveCleanup.ownCollectionDropped && effectiveCleanup.ownTemporaryRemoved
      && proof.violations.length === 0 && baseline.preexistingCollectionsPreserved && baseline.preexistingDatabasesPreserved
      && baseline.ownedCollectionAbsent && baseline.ownedDatabaseAbsent, 'AR_UI_CLEANUP_OR_BASELINE_UNCONFIRMED');
    requireFixture(JSON.stringify(plan.sources) === JSON.stringify(await sources()), 'AR_UI_SOURCE_CHANGED_DURING_RUN');
    requireFixture(JSON.stringify(parserTool) === JSON.stringify(await parserExecutableBinding()), 'AR_UI_PARSER_CHANGED_DURING_RUN');
    requireFixture(JSON.stringify(binaries) === JSON.stringify(await readBinaries()), 'AR_UI_BINARIES_CHANGED_DURING_RUN');
    await fs.writeFile(path.join(output, 'report.json'), JSON.stringify({ success: true, fixtureOnly: true, realProviderAcceptance: false,
      automatedWorkflowChecksPassed: true, completeAcceptance: false, visualAcceptance: 'pending-screenshot-review', physicalCamera: false, microphone: false, modelVisualMeaningAccepted: false,
      externalProviderRequests: 0, runId, sourceSHA256: sha(bytes), counts: proof.counts, socketProof, cleanup,
      ...(recovered && { recoveredCleanup: recovered }), baseline, processProof }, null, 2), { mode: 0o600 });
  } catch (error) {
    await fs.writeFile(path.join(output, 'report.json'), JSON.stringify({ success: false, fixtureOnly: true, externalProviderRequests: 0, runId,
      firstFailure: primaryFailure?.code || error.code || 'AR_UI_EXECUTION_FAILED', primaryFailure,
      secondaryValidationFailure: error.code || 'AR_UI_EXECUTION_FAILED', diagnostics: 'diagnostics.json', processProof }, null, 2), { mode: 0o600 }); process.exitCode = 1;
  }
}
