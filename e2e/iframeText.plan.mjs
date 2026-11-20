// Default mode hashes a reviewable plan only. No listener, application,
// database, browser or model provider is started by preparation.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { caps, source, samples, editedNormal, objective, normalInstruction, normalFocus, nativeInstruction, sha, requireFixture } from './support/iframeTextFixture.mjs';
import { createProcessTracker, portClosed } from './support/audioNarrationProcessLifecycle.mjs';
import { parserExecutableBinding, assertIFrameSocketProof } from './support/iframeTextLifecycle.mjs';
import { createBoundedDiagnosticCapture, firstPlaywrightFailure } from './support/iframeTextDiagnostics.mjs';
import { recoverIFrameRunAfterProcessClosure, safeIFrameRecoveryFailure } from './support/iframeTextRecovery.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), value = name => args.find(arg => arg.startsWith(name + '='))?.slice(name.length + 1);
requireFixture(args.every(arg => ['--execute', '--plan-only'].includes(arg) || /^--(?:plan|plan-sha256)=.+$/u.test(arg))
  && !(args.includes('--execute') && args.includes('--plan-only')), 'IFRAME_UI_ARGUMENTS');
const sourceRoots = ['src', 'routes/create', 'docs/help', 'server.js', 'e2e/iframeText.plan.mjs', 'e2e/iframeText.playwright.config.ts',
  'e2e/iframeText.auth.setup.ts', 'e2e/iframe-text-ai-rag.spec.ts', 'e2e/IFRAME_TEXT_UI.md', 'e2e/support/iframeTextFixture.mjs',
  'e2e/support/iframeTextFixture.test.mjs', 'e2e/support/iframeTextFixtureServer.mjs', 'e2e/support/startIFrameTextBackend.mjs',
  'e2e/support/iframeTextLifecycle.mjs', 'e2e/support/iframeTextLifecycle.test.mjs',
  'e2e/support/iframeTextDiagnostics.mjs', 'e2e/support/iframeTextDiagnostics.test.mjs',
  'e2e/support/iframeTextQdrantCredential.mjs', 'e2e/support/iframeTextQdrantCredential.test.mjs',
  'e2e/support/iframeTextRecovery.mjs', 'e2e/support/iframeTextRecovery.test.mjs',
  'e2e/support/workflowSocketBoundary.mjs', 'e2e/support/workflowSocketBoundary.test.mjs',
  'e2e/support/iframeTextInteraction.mjs', 'e2e/support/iframeTextInteraction.test.mjs',
  'e2e/support/iframeTextUi.ts', 'e2e/support/iframeText.vite.config.mts', 'e2e/support/groundedGeneration.ts',
  'e2e/support/audioNarrationProcessLifecycle.mjs', 'scripts/e2e-exit-cleanup.mjs', 'vite.config.mts', 'package.json', 'package-lock.json',
  'node_modules/openai', 'node_modules/@playwright/test', 'node_modules/playwright', 'node_modules/playwright-core',
  'node_modules/@lumieducation', 'node_modules/ubc-genai-toolkit-core', 'node_modules/ubc-genai-toolkit-llm',
  'node_modules/ubc-genai-toolkit-document-parsing', 'node_modules/ubc-genai-toolkit-embeddings', 'node_modules/ubc-genai-toolkit-rag',
  'node_modules/@qdrant/js-client-rest', 'node_modules/mongoose', 'node_modules/mongodb', 'node_modules/agenda',
  'node_modules/mammoth', 'node_modules/pdfjs-dist', 'node_modules/adm-zip', 'node_modules/pdfkit',
  'node_modules/express', 'node_modules/express-session', 'node_modules/passport', 'node_modules/connect-mongo',
  'node_modules/vite', 'node_modules/react', 'node_modules/react-dom', 'node_modules/dotenv'];
async function sources() {
  const rows = [];
  async function walk(relative) {
    const filename = path.join(root, relative), stat = await fs.lstat(filename);
    requireFixture(!stat.isSymbolicLink(), 'IFRAME_UI_SOURCE_SYMLINK');
    if (stat.isDirectory()) { for (const name of (await fs.readdir(filename)).sort()) {
      if (!['uploads', 'local_cache', 'coverage', '__tests__', '.git', 'node_modules'].includes(name)
        && !name.startsWith('.env')) await walk(relative + '/' + name);
    } } else if (stat.isFile()) rows.push({ path: relative, bytes: stat.size, sha256: sha(await fs.readFile(filename)) });
  }
  for (const relative of sourceRoots) await walk(relative);
  return rows.sort((a, b) => a.path.localeCompare(b.path));
}
const payload = { source, objective, normalInstruction, normalFocus, nativeInstruction, samples, editedNormal };
const parserTool = await parserExecutableBinding();
if (!args.includes('--execute')) {
  const plan = { version: 'iframe-full-app-loopback-fixture-v1', sourceOnly: true, readyForReview: true, actualExecuted: false,
    externalProviderRequests: 0, timeoutMs: 420000, shutdownTimeoutMs: 65000, retries: 0, workers: 1, caps,
    payload, payloadSHA256: sha(JSON.stringify(payload)), parserTool,
    app: 'Actual React production build/preview and Express/Passport/controllers/Mongo/Qdrant/parsers/jobs/Lumi. Only completion/embedding HTTP responses are deterministic loopback fixtures.',
    auth: 'Actual local auto-login for the new synthetic iframe-ui-admin in the newly allocated DB; no SAML or production account claim. Built frontend calls its own8156origin through the actual Vite API proxy to8155. Before material entry, a20-second browser gate verifies authenticated/me and the real course page. Failed-request evidence retains only fixed destination/method/error codes.',
    namespaces: { database: 'create_iframe_ui_<fresh32hex>', collection: 'create-iframe-ui-<samefresh32hex>',
      temporary: 'canonical os.tmpdir()/create-iframe-ui-<mkdtemp6>', sentinel: '.owned-iframe-ui containing that runId', output: 'output/h5p-iframe-workflow/<samefresh32hex>' },
    services: { applicationPorts: [8155, 8156], MongoDB: 'loopback27017 only, preserve existing databases', Qdrant: 'loopback6333 only, preserve existing collections',
      SAML: 'not used', Ollama: 'not used', TTS: 'not used or allowed' },
    stages: ['Actual React text/PDF/DOCX import, completed real parser and Qdrant chunk metadata',
      'React assignment, generated LO and owned references covering all three materials',
      'React SUPPORT/Standalone Auto Blueprint; edit actual row Focus Area with the bound concise reading request while preserving its LO, assert actual persisted/request scope; durable stable-request normal generation and independent full-draft fixture review',
      'Review full literal body/task/notes and resolve real evidence; edit body, Save/reload without model dispatch',
      'Actual normal native preview TXT MIME/byte hash/literal DOM/tail access and complete H5P export',
      'Saved Studio AI Build activity with selected three materials and saved LO, explicit plan approval before native draft',
      'Candidate owned full-text projection/TXT bytes, Accept changes, reload, complete native export without new model dispatch'],
    network: 'No external destination. Both OpenAI Web Fetch SDK module systems must equal guarded fetch; redirects:error. Exact POST completion/embedding fixture routes only, Qdrant read-only root/list plus exact own collection; browser only application8155/8156. A separate backend Socket.connect boundary is installed immediately after fixtureport is known and beforeMongo/app, admits only loopback own8155/8156/exactfixtureport and existingMongo27017/Qdrant6333, validates localhost DNS results, and denies Axios/HTTP/HTTPS/net/unix escapes. It stays through asynchronous drain/cleanup, then synchronously restores and saves finalproof immediatelybefore originalExit with noasyncgap. Finalacceptance requires exactprofile/ports, admittedconnectdelegations>0, both connect/lookup denialcounters0, restoredtrue and nofixedviolationcodes. Admission counts aredelegations, notsuccessfulnetworkcounts. No API/controller/component mocks.',
    visualAcceptance: 'Automated DOM/range/byte checks retain actual normal/native screenshots. Inspect both screenshots before claiming complete visible-reading acceptance; the runner reports automated results separately.',
    diagnostics: 'Both web servers have explicit repository-root cwd. Child stdout/stderr are piped into bounded 64KiB infrastructure-only redacted logs; material/response/auth/configuration output is omitted. Actual Playwright startup/test failure precedes secondary lifecycle/cleanup proof failure.',
    localCredential: 'Execute-only backend extracts only QDRANT_API_KEY from the explicit repository .env into memory; preparation never reads/hashes that file or any key. No value/hash is logged or persisted. Harness baseline/cleanup explicitly sends it only to exact allowed local Qdrant names/owned paths. Actual RAG receives ordinary QDRANT_API_KEY configuration and must send its own header; the fetch guard never supplies missing app authentication and rejects credential leakage to model/app/other origins. No real AI credentials are read or used.',
    cleanup: 'Snapshot Question/job/Run/session/version/material/Quiz and fixture counts before/after bounded positive drain. Each startup poll retains safe booleans. Core readiness requires own Mongo/RAG/Lumi/three prompts plus settled optional Agenda init wrapper/own collection and DB binding; optional processing=false is diagnostic and is not healthy-worker proof. Tested controllers bypass Agenda. Cancel owned native runs, stop material/normal workers, verify no active HTTP and two idle snapshots. An Agenda instance never observed processing can still have an unresolved original start after shutdown, so child cleanup retains its DB/vector/tmp and says postprocess recovery is required. Only after every exact observed process and stdio is closed and all app/fixture ports are positively closed may the parent run the separate one-attempt recovery: revalidate exact runID/namespaces/canonical temp and sentinels, read only own current idle counters plus baseline namespace names, then delete only those3allocations and verify absence. Append-only before/final recovery receipts preserve original childcleanup. Other cleanup uncertainty is retained for independent manual audit. Unknown work is not safe deletion. Final success requires positively complete child cleanup or verified postprocess recoveredabsence and baseline preservation. No rerun occurs.',
    queuePathEvidence: ['materialController upload directly runs processAndEmbedMaterial; text enqueue uses in-process processingJobService',
      'streamingController starts questionGenerationJobs work map; Studio uses its own authoring leases/worker',
      'jobQueueService references outside its module are database bootstrap and folder deletion cancellation; folder deletion is excluded'],
    limitations: ['This deterministic local model test cannot establish real-provider semantic quality.', 'Existing native IFrame revision/restore remains excluded; this tests new generated saved native versions.',
      'No browser, app or backing-service access occurs in source-only preparation. Root review and explicit GO are required before --execute.',
      'Namespace preservation is by names/absence, not checksums of preexisting records. A changed source invalidates this plan.',
      'Optional legacy Agenda processing may remain false; no Agenda health claim is made. Current tested controller paths use direct/in-process/durable workers. Shutdown alone cannot cancel a never-observed pending original start: child retains own allocations, and separately recorded postprocess recovery requires full exact process/stdio/port closure and fresh own idle/sentinel checks.',
      'The exact canonical pdftotext executable bytes are bound; its OS-linked libraries and every transitive dependency byte are not claimed pinned.'],
    sources: await sources() };
  const file = path.resolve(value('--plan') || path.join(root, 'output/h5p-iframe-preparation/workflow-plan-first.json'));
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 }); await fs.writeFile(file, JSON.stringify(plan, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ sourceOnly: true, readyForReview: true, actualExecuted: false, file, sha256: sha(await fs.readFile(file)), sourceCount: plan.sources.length }));
} else {
  requireFixture(Number(process.versions.node.split('.')[0]) >= 22 && value('--plan') && /^[a-f0-9]{64}$/u.test(value('--plan-sha256') || ''), 'IFRAME_UI_FROZEN_PLAN_AND_NODE22_REQUIRED');
  const bytes = await fs.readFile(path.resolve(value('--plan'))); requireFixture(sha(bytes) === value('--plan-sha256'), 'IFRAME_UI_PLAN_SHA_CHANGED');
  const plan = JSON.parse(bytes);
  requireFixture(plan.version === 'iframe-full-app-loopback-fixture-v1' && plan.readyForReview === true && plan.externalProviderRequests === 0
    && JSON.stringify(plan.caps) === JSON.stringify(caps) && plan.payloadSHA256 === sha(JSON.stringify(payload))
    && JSON.stringify(plan.parserTool) === JSON.stringify(parserTool), 'IFRAME_UI_PLAN_CONTRACT_CHANGED');
  requireFixture(JSON.stringify(plan.sources) === JSON.stringify(await sources()), 'IFRAME_UI_SOURCE_BINDINGS_CHANGED');
  requireFixture((await Promise.all([8155, 8156].flatMap(port => ['127.0.0.1', '::1'].map(host => portClosed(port, host))))).every(Boolean), 'IFRAME_UI_PORTS_IN_USE');
  const runId = randomUUID().replaceAll('-', ''), output = path.join(root, 'output/h5p-iframe-workflow', runId);
  await fs.mkdir(output, { recursive: true, mode: 0o700 }); await fs.mkdir(path.join(output, 'empty-env'), { mode: 0o700 });
  const toolBin = path.join(output, 'tool-bin'); await fs.mkdir(toolBin, { mode: 0o700 });
  await fs.symlink(parserTool.canonicalPath, path.join(toolBin, 'pdftotext'));
  await fs.writeFile(path.join(output, 'frozen-input.json'), JSON.stringify({ planSHA256: sha(bytes), payloadSHA256: plan.payloadSHA256, parserTool }, null, 2), { mode: 0o600 });
  const env = { PATH: toolBin + ':' + path.dirname(process.execPath) + ':/usr/bin:/bin:/usr/sbin:/sbin', HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
    LANG: 'en_US.UTF-8', CI: '1', CREATE_IFRAME_UI_EXECUTE: 'approved', CREATE_IFRAME_UI_RUN_ID: runId };
  const child = spawn(process.execPath, [path.join(root, 'node_modules/@playwright/test/cli.js'), 'test', '--config=e2e/iframeText.playwright.config.ts'],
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
  const progress = setInterval(() => console.log(JSON.stringify({ iframeUI: 'running', ownedProcessesObserved: tracker.knownCount })), 25000);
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
    ? 'IFRAME_UI_RUNNER_DEADLINE' : outcome.kind === 'signal' ? 'IFRAME_UI_RUNNER_STOPPED' : 'IFRAME_UI_CHILD_STARTUP', message: outcome.kind };
  let lifecycle; try { lifecycle = JSON.parse(await fs.readFile(path.join(output, 'lifecycle.json'))); } catch { /* Startup never established. */ }
  const ports = [8155, 8156].flatMap(port => ['127.0.0.1', '::1'].map(host => ({ port, host })));
  if (Number.isInteger(lifecycle?.fixturePort)) ports.push({ port: lifecycle.fixturePort, host: '127.0.0.1' });
  const portProof = await Promise.all(ports.map(async entry => ({ ...entry, closed: await portClosed(entry.port, entry.host) })));
  const processProof = { outcome, rootObserved: tracker.rootSeen, trackingFailed, stdioClosed, ownedProcessesObserved: tracker.knownCount,
    remainingOwnedProcesses: termination?.map(row => ({ pid: row.pid, started: row.started })) || [], fixturePortKnown: !!lifecycle?.fixturePort,
    ports: portProof, observedAtMs: Date.now() };
  await fs.writeFile(path.join(output, 'process-proof.json'), JSON.stringify(processProof, null, 2), { mode: 0o600 });
  let recovered;
  try {
    const childCleanup = JSON.parse(await fs.readFile(path.join(output, 'cleanup.json')));
    if (childCleanup.postProcessRecoveryRequired === true) recovered = await recoverIFrameRunAfterProcessClosure({ root, runId, processProof });
  } catch (error) {
    await fs.writeFile(path.join(output, 'postprocess-recovery-rejected.json'), JSON.stringify({ runId,
      code: safeIFrameRecoveryFailure(error),
      noAutomaticRetry: true }, null, 2), { flag: 'wx', mode: 0o600 });
  }
  try {
    requireFixture(outcome.kind === 'exit' && outcome.code === 0 && tracker.rootSeen && !trackingFailed && stdioClosed && termination?.length === 0
      && processProof.fixturePortKnown && portProof.every(entry => entry.closed), 'IFRAME_UI_PROCESSES_NOT_CLOSED');
    const cleanup = JSON.parse(await fs.readFile(path.join(output, 'cleanup.json'))), proof = JSON.parse(await fs.readFile(path.join(output, 'fixture-proof.json')));
    assertIFrameSocketProof(proof.socketBoundary, lifecycle.fixturePort);
    const effectiveCleanup = recovered?.verified === true ? recovered : cleanup;
    const baseline = recovered?.verified === true ? recovered.baseline : JSON.parse(await fs.readFile(path.join(output, 'baseline-after.json')));
    requireFixture(effectiveCleanup.safeToRemove && effectiveCleanup.ownDatabaseDropped && effectiveCleanup.ownCollectionDropped && effectiveCleanup.ownTemporaryRemoved
      && proof.violations.length === 0 && baseline.preexistingCollectionsPreserved && baseline.preexistingDatabasesPreserved
      && baseline.ownedCollectionAbsent && baseline.ownedDatabaseAbsent, 'IFRAME_UI_CLEANUP_OR_BASELINE_UNCONFIRMED');
    requireFixture(JSON.stringify(plan.sources) === JSON.stringify(await sources()), 'IFRAME_UI_SOURCE_CHANGED_DURING_RUN');
    requireFixture(JSON.stringify(parserTool) === JSON.stringify(await parserExecutableBinding()), 'IFRAME_UI_PARSER_CHANGED_DURING_RUN');
    await fs.writeFile(path.join(output, 'report.json'), JSON.stringify({ success: true, fixtureOnly: true, realProviderAcceptance: false,
      automatedWorkflowChecksPassed: true, completeAcceptance: false, visualAcceptance: 'pending-screenshot-review',
      externalProviderRequests: 0, runId, sourceSHA256: sha(bytes), counts: proof.counts, socketBoundary: proof.socketBoundary, cleanup,
      ...(recovered && { recoveredCleanup: recovered }), baseline, processProof }, null, 2), { mode: 0o600 });
  } catch (error) {
    await fs.writeFile(path.join(output, 'report.json'), JSON.stringify({ success: false, fixtureOnly: true, externalProviderRequests: 0, runId,
      firstFailure: primaryFailure?.code || error.code || 'IFRAME_UI_EXECUTION_FAILED', primaryFailure,
      secondaryValidationFailure: error.code || 'IFRAME_UI_EXECUTION_FAILED', diagnostics: 'diagnostics.json', processProof }, null, 2), { mode: 0o600 }); process.exitCode = 1;
  }
}
