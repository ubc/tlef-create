// Audio-only QA copy; original IFrame/AR sources are unchanged.
// Default mode hashes a reviewable plan only. No listener, application,
// database, browser or model provider is started by preparation.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { caps, source, loadAudioLocalRun, normalEvidence, assertAudioLocalSavedReceipts, normalInstruction, normalFocus, nativeInstruction, sha, requireFixture } from './support/audioLocalFixture.mjs';
import { createProcessTracker, portClosed } from './support/audioNarrationProcessLifecycle.mjs';
import { parserExecutableBinding, executableBinding, assertAudioLocalSocketProof } from './support/audioLocalLifecycle.mjs';
import { createBoundedDiagnosticCapture, firstPlaywrightFailure } from './support/audioLocalDiagnostics.mjs';
import { recoverAudioLocalRunAfterProcessClosure, safeAudioLocalRecoveryFailure } from './support/audioLocalRecovery.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), value = name => args.find(arg => arg.startsWith(name + '='))?.slice(name.length + 1);
requireFixture(args.every(arg => ['--execute', '--plan-only'].includes(arg) || /^--(?:plan|plan-sha256)=.+$/u.test(arg))
  && !(args.includes('--execute') && args.includes('--plan-only')), 'AUDIO_LOCAL_UI_ARGUMENTS');
const sourceRoots = ['src', 'routes/create', 'docs/help', 'server.js', 'e2e/audioLocal.plan.mjs', 'e2e/audioLocal.playwright.config.ts',
  'e2e/audioLocal.auth.setup.ts', 'e2e/audio-local-ai-rag.spec.ts', 'e2e/AUDIO_LOCAL_UI.md', 'e2e/support/audioLocalFixture.mjs',
  'e2e/support/audioLocalFixture.test.mjs', 'e2e/support/audioLocalReceiptProof.mjs', 'e2e/support/audioLocalReceiptProof.test.mjs', 'e2e/support/audioLocalFixtureServer.mjs', 'e2e/support/startAudioLocalBackend.mjs',
  'e2e/support/audioLocalLifecycle.mjs', 'e2e/support/audioLocalLifecycle.test.mjs',
  'e2e/support/audioLocalDiagnostics.mjs', 'e2e/support/audioLocalDiagnostics.test.mjs',
  'e2e/support/audioLocalQdrantCredential.mjs', 'e2e/support/audioLocalQdrantCredential.test.mjs',
  'e2e/support/audioLocalRecovery.mjs', 'e2e/support/audioLocalRecovery.test.mjs',
  'e2e/support/workflowSocketBoundary.mjs', 'e2e/support/workflowSocketBoundary.test.mjs',
  'e2e/support/audioNarrationReplay.mjs',
  'e2e/support/audioLocalPlaybackState.mjs', 'e2e/support/audioLocalPlaybackState.test.mjs', 'e2e/support/audioLocalUi.ts', 'e2e/support/audioLocal.vite.config.mts', 'e2e/support/groundedGeneration.ts',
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
    requireFixture(!stat.isSymbolicLink(), 'AUDIO_LOCAL_UI_SOURCE_SYMLINK');
    if (stat.isDirectory()) { for (const name of (await fs.readdir(filename)).sort()) {
      if (!['uploads', 'local_cache', 'coverage', '__tests__', '.git', 'node_modules'].includes(name)
        && !name.startsWith('.env')) await walk(relative + '/' + name);
    } } else if (stat.isFile()) rows.push({ path: relative, bytes: stat.size, sha256: sha(await fs.readFile(filename)) });
  }
  for (const relative of sourceRoots) await walk(relative);
  return rows.sort((a, b) => a.path.localeCompare(b.path));
}
const replay = await loadAudioLocalRun();
const payload = { source, objective: replay.objective.text, normalInstruction, normalFocus, nativeInstruction,
  samples: Object.fromEntries(Object.entries(replay.samples).map(([lane, sample]) => [lane, { draft: sample.draft,
    scriptSHA256: sample.scriptSHA256, audioSHA256: sample.audioSHA256, bytes: sample.wav.length, durationSeconds: sample.durationSeconds }])),
  qualification: replay.qualification, normalEvidence, evidenceFiles: replay.files, nativeProviderAccepted: false };
requireFixture(Number(process.versions.node.split('.')[0]) >= 22, 'AUDIO_LOCAL_UI_NODE22_REQUIRED');
const parserTool = await parserExecutableBinding();
const nodeTool = await executableBinding(process.execPath), browserTool = await executableBinding(chromium.executablePath());
if (!args.includes('--execute')) {
  const plan = { version: 'audio-local-ui-fixture-v1', sourceOnly: true, readyForReview: true, actualExecuted: false,
    externalProviderRequests: 0, timeoutMs: 420000, shutdownTimeoutMs: 65000, retries: 0, workers: 1, caps,
    payload, payloadSHA256: sha(JSON.stringify(payload)), parserTool, nodeTool, browserTool, nativeProviderAccepted: false,
    app: 'Actual React production build/preview and Express/Passport/controllers/Mongo/Qdrant/parsers/jobs/Lumi. Completion and embeddings are deterministic loopback HTTP fixtures; both speech requests return the exact qualified normal WAV for its unchanged complete script. New actual app receipts are required; native provider acceptance stays false.',
    auth: 'Actual local auto-login for the new synthetic audio-local-ui-admin in the newly allocated DB; no SAML or production account claim. Built frontend calls its own8152origin through the actual Vite API proxy to8151. Before material entry, a20-second browser gate verifies authenticated/me and the real course page. Failed-request evidence retains only fixed destination/method/error codes.',
    namespaces: { database: 'create_audio_local_ui_<fresh32hex>', collection: 'create-audio-local-ui-<samefresh32hex>',
      temporary: 'canonical os.tmpdir()/create-audio-local-ui-<mkdtemp6>', sentinel: '.owned-audio-local-ui containing that runId', output: 'output/h5p-audio-local-ui/<samefresh32hex>' },
    services: { applicationPorts: [8151, 8152], MongoDB: 'loopback27017 only, preserve existing databases', Qdrant: 'loopback6333 only, preserve existing collections',
      SAML: 'not used', Ollama: 'not used', TTS: 'two exact-script local fixture responses only; zero external provider requests' },
    stages: ['React imports all three fictional Lumen text/PDF/DOCX materials; real completed parsers and Qdrant chunks',
      'React assignment, one generated LO referencing all three materials, Standalone manual count 1 before Auto Blueprint',
      'Edit actual Audio row Focus Area, preserve its LO and verify generation POST and saved plan; actual durable generation/review/speech receipt pipeline',
      'Full immutable script/task/notes, real source preview, reload, native Play/Pause/seek/replay and byte-identical H5P export without dispatch',
      'Saved Studio Build selects three materials + saved LO, native Audio plan; no draft/speech before explicit approval',
      'Fresh authoring-session generation/synthesis receipts, exact script/WAV, native playback, Accept changes/reload/export without dispatch'],
    network: 'No external destination. Both OpenAI Web Fetch SDK module systems must equal guarded fetch; redirects:error. Exact POST completion/embedding/speech fixture routes only, Qdrant read-only root/list plus exact own collection; browser only application8151/8152. A separate backend Socket.connect boundary is installed immediately after fixtureport is known and beforeMongo/app, admits only loopback own8151/8152/exactfixtureport and existingMongo27017/Qdrant6333, validates localhost DNS results, and denies Axios/HTTP/HTTPS/net/unix escapes. It stays through asynchronous drain/cleanup, then synchronously restores and saves finalproof immediatelybefore originalExit with noasyncgap. Finalacceptance requires exactprofile/ports, admittedconnectdelegations>0, both connect/lookup denialcounters0, restoredtrue and nofixedviolationcodes. Admission counts aredelegations, notsuccessfulnetworkcounts. No API/controller/component mocks.',
    visualAcceptance: 'Inspect both actual normal/native Audio screenshots. Playback proves real control/time behavior, not pronunciation, intelligibility or transcript/audio semantic alignment. Exact script/WAV SHA alignment is checked independently.',
    diagnostics: 'Both web servers have explicit repository-root cwd. Child stdout/stderr are piped into bounded 64KiB infrastructure-only redacted logs; material/response/auth/configuration output is omitted. Actual Playwright startup/test failure precedes secondary lifecycle/cleanup proof failure.',
    localCredential: 'Execute-only backend extracts only QDRANT_API_KEY from the explicit repository .env into memory; preparation never reads/hashes that file or any key. No value/hash is logged or persisted. Harness baseline/cleanup explicitly sends it only to exact allowed local Qdrant names/owned paths. Actual RAG receives ordinary QDRANT_API_KEY configuration and must send its own header; the fetch guard never supplies missing app authentication and rejects credential leakage to model/app/other origins. No real AI credentials are read or used.',
    cleanup: 'Snapshot Question/job/Run/session/version/material/Quiz and fixture counts before/after bounded positive drain. Each startup poll retains safe booleans. Core readiness requires own Mongo/RAG/Lumi/three prompts plus settled optional Agenda init wrapper/own collection and DB binding; optional processing=false is diagnostic and is not healthy-worker proof. Tested controllers bypass Agenda. Cancel owned native runs, stop material/normal workers, verify no active HTTP and two idle snapshots. An Agenda instance never observed processing can still have an unresolved original start after shutdown, so child cleanup retains its DB/vector/tmp and says postprocess recovery is required. Only after every exact observed process and stdio is closed and all app/fixture ports are positively closed may the parent run the separate one-attempt recovery: revalidate exact runID/namespaces/canonical temp and sentinels, read only own current idle counters plus baseline namespace names, then delete only those3allocations and verify absence. Append-only before/final recovery receipts preserve original childcleanup. Other cleanup uncertainty is retained for independent manual audit. Unknown work is not safe deletion. Final success requires positively complete child cleanup or verified postprocess recoveredabsence and baseline preservation. No rerun occurs.',
    queuePathEvidence: ['materialController upload directly runs processAndEmbedMaterial; text enqueue uses in-process processingJobService',
      'streamingController starts questionGenerationJobs work map; Studio uses its own authoring leases/worker',
      'jobQueueService references outside its module are database bootstrap and folder deletion cancellation; folder deletion is excluded'],
    limitations: ['This local UI fixture cannot establish native live provider quality, pronunciation, intelligibility or spoken-script semantic accuracy.', 'Both lanes intentionally replay the identical qualified normal full script/WAV; no native live report is created.', 'Existing native revision/restore and changed-script regeneration remain excluded.',
      'No browser, app or backing-service access occurs in source-only preparation. Root review and explicit GO are required before --execute.',
      'Namespace preservation is by names/absence, not checksums of preexisting records. A changed source invalidates this plan.',
      'Optional legacy Agenda processing may remain false; no Agenda health claim is made. Current tested controller paths use direct/in-process/durable workers. Shutdown alone cannot cancel a never-observed pending original start: child retains own allocations, and separately recorded postprocess recovery requires full exact process/stdio/port closure and fresh own idle/sentinel checks.',
      'The exact canonical pdftotext executable bytes are bound; its OS-linked libraries and every transitive dependency byte are not claimed pinned.'],
    sources: await sources() };
  const file = path.resolve(value('--plan') || path.join(root, 'output/h5p-audio-local-ui-preparation/workflow-plan-first.json'));
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 }); await fs.writeFile(file, JSON.stringify(plan, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ sourceOnly: true, readyForReview: true, actualExecuted: false, file, sha256: sha(await fs.readFile(file)), sourceCount: plan.sources.length }));
} else {
  requireFixture(Number(process.versions.node.split('.')[0]) >= 22 && value('--plan') && /^[a-f0-9]{64}$/u.test(value('--plan-sha256') || ''), 'AUDIO_LOCAL_UI_FROZEN_PLAN_AND_NODE22_REQUIRED');
  const bytes = await fs.readFile(path.resolve(value('--plan'))); requireFixture(sha(bytes) === value('--plan-sha256'), 'AUDIO_LOCAL_UI_PLAN_SHA_CHANGED');
  const plan = JSON.parse(bytes);
  requireFixture(plan.version === 'audio-local-ui-fixture-v1' && plan.readyForReview === true && plan.externalProviderRequests === 0
    && JSON.stringify(plan.caps) === JSON.stringify(caps) && plan.payloadSHA256 === sha(JSON.stringify(payload))
    && plan.nativeProviderAccepted === false && JSON.stringify(plan.parserTool) === JSON.stringify(parserTool)
    && JSON.stringify(plan.nodeTool) === JSON.stringify(nodeTool) && JSON.stringify(plan.browserTool) === JSON.stringify(browserTool), 'AUDIO_LOCAL_UI_PLAN_CONTRACT_CHANGED');
  requireFixture(JSON.stringify(plan.sources) === JSON.stringify(await sources()), 'AUDIO_LOCAL_UI_SOURCE_BINDINGS_CHANGED');
  requireFixture((await Promise.all([8151, 8152].flatMap(port => ['127.0.0.1', '::1'].map(host => portClosed(port, host))))).every(Boolean), 'AUDIO_LOCAL_UI_PORTS_IN_USE');
  const runId = randomUUID().replaceAll('-', ''), output = path.join(root, 'output/h5p-audio-local-ui', runId);
  await fs.mkdir(output, { recursive: true, mode: 0o700 }); await fs.mkdir(path.join(output, 'empty-env'), { mode: 0o700 });
  const toolBin = path.join(output, 'tool-bin'); await fs.mkdir(toolBin, { mode: 0o700 });
  await fs.symlink(parserTool.canonicalPath, path.join(toolBin, 'pdftotext'));
  await fs.writeFile(path.join(output, 'frozen-input.json'), JSON.stringify({ planSHA256: sha(bytes), payloadSHA256: plan.payloadSHA256, parserTool, nodeTool, browserTool }, null, 2), { mode: 0o600 });
  const env = { PATH: toolBin + ':' + path.dirname(process.execPath) + ':/usr/bin:/bin:/usr/sbin:/sbin', HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
    LANG: 'en_US.UTF-8', CI: '1', CREATE_AUDIO_LOCAL_UI_EXECUTE: 'approved', CREATE_AUDIO_LOCAL_UI_RUN_ID: runId };
  const child = spawn(process.execPath, [path.join(root, 'node_modules/@playwright/test/cli.js'), 'test', '--config=e2e/audioLocal.playwright.config.ts'],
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
  const progress = setInterval(() => console.log(JSON.stringify({ audioLocalUI: 'running', ownedProcessesObserved: tracker.knownCount })), 25000);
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
    ? 'AUDIO_LOCAL_UI_RUNNER_DEADLINE' : outcome.kind === 'signal' ? 'AUDIO_LOCAL_UI_RUNNER_STOPPED' : 'AUDIO_LOCAL_UI_CHILD_STARTUP', message: outcome.kind };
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
    if (childCleanup.postProcessRecoveryRequired === true) recovered = await recoverAudioLocalRunAfterProcessClosure({ root, runId, processProof });
  } catch (error) {
    await fs.writeFile(path.join(output, 'postprocess-recovery-rejected.json'), JSON.stringify({ runId,
      code: safeAudioLocalRecoveryFailure(error),
      noAutomaticRetry: true }, null, 2), { flag: 'wx', mode: 0o600 });
  }
  try {
    requireFixture(outcome.kind === 'exit' && outcome.code === 0 && tracker.rootSeen && !trackingFailed && stdioClosed && termination?.length === 0
      && processProof.fixturePortKnown && portProof.every(entry => entry.closed), 'AUDIO_LOCAL_UI_PROCESSES_NOT_CLOSED');
    const cleanup = JSON.parse(await fs.readFile(path.join(output, 'cleanup.json'))), proof = JSON.parse(await fs.readFile(path.join(output, 'fixture-proof.json')));
    assertAudioLocalSocketProof(proof.socketBoundary, lifecycle.fixturePort);
    const saved = JSON.parse(await fs.readFile(path.join(output, 'app-state-final.json')));
    const receiptProof = assertAudioLocalSavedReceipts(saved, replay);
    await fs.writeFile(path.join(output, 'saved-receipt-proof.json'), JSON.stringify(receiptProof, null, 2), { flag: 'wx', mode: 0o600 });
    const effectiveCleanup = recovered?.verified === true ? recovered : cleanup;
    const baseline = recovered?.verified === true ? recovered.baseline : JSON.parse(await fs.readFile(path.join(output, 'baseline-after.json')));
    requireFixture(effectiveCleanup.safeToRemove && effectiveCleanup.ownDatabaseDropped && effectiveCleanup.ownCollectionDropped && effectiveCleanup.ownTemporaryRemoved
      && proof.violations.length === 0 && baseline.preexistingCollectionsPreserved && baseline.preexistingDatabasesPreserved
      && baseline.ownedCollectionAbsent && baseline.ownedDatabaseAbsent, 'AUDIO_LOCAL_UI_CLEANUP_OR_BASELINE_UNCONFIRMED');
    requireFixture(JSON.stringify(plan.sources) === JSON.stringify(await sources()), 'AUDIO_LOCAL_UI_SOURCE_CHANGED_DURING_RUN');
    requireFixture(JSON.stringify(parserTool) === JSON.stringify(await parserExecutableBinding()), 'AUDIO_LOCAL_UI_PARSER_CHANGED_DURING_RUN');
    requireFixture(JSON.stringify(nodeTool) === JSON.stringify(await executableBinding(process.execPath))
      && JSON.stringify(browserTool) === JSON.stringify(await executableBinding(chromium.executablePath())), 'AUDIO_LOCAL_UI_EXECUTABLE_CHANGED_DURING_RUN');
    await fs.writeFile(path.join(output, 'report.json'), JSON.stringify({ success: true, fixtureMode: replay.mode, nativeProviderAccepted: false, fixtureOnly: true, realProviderAcceptance: false,
      automatedWorkflowChecksPassed: true, completeAcceptance: false, visualAcceptance: 'pending-screenshot-review',
      externalProviderRequests: 0, runId, sourceSHA256: sha(bytes), counts: proof.counts, receiptProof, socketBoundary: proof.socketBoundary, cleanup,
      ...(recovered && { recoveredCleanup: recovered }), baseline, processProof }, null, 2), { mode: 0o600 });
  } catch (error) {
    await fs.writeFile(path.join(output, 'report.json'), JSON.stringify({ success: false, fixtureMode: replay.mode, nativeProviderAccepted: false, fixtureOnly: true, externalProviderRequests: 0, runId,
      firstFailure: primaryFailure?.code || error.code || 'AUDIO_LOCAL_UI_EXECUTION_FAILED', primaryFailure,
      secondaryValidationFailure: error.code || 'AUDIO_LOCAL_UI_EXECUTION_FAILED', diagnostics: 'diagnostics.json', processProof }, null, 2), { mode: 0o600 }); process.exitCode = 1;
  }
}
