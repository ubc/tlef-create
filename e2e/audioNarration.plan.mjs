// Default mode only hashes sources/artifacts. It does not start an application,
// connect a database, create a listener, launch a browser or call a provider.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { root, sha, requireReplay, caps, loadReplayRun, loadReplayStage } from './support/audioNarrationReplay.mjs';
import { createProcessTracker, portClosed } from './support/audioNarrationProcessLifecycle.mjs';

const args = process.argv.slice(2), value = name => args.find(arg => arg.startsWith(name + '='))?.slice(name.length + 1);
requireReplay(args.every(arg => ['--execute', '--plan-only'].includes(arg)
  || /^--(?:plan|plan-sha256|normal-run|normal-report-sha256|native-run|native-report-sha256)=.+$/u.test(arg)), 'AUDIO_UI_UNKNOWN_ARGUMENT');
requireReplay(!(args.includes('--execute') && args.includes('--plan-only')), 'AUDIO_UI_CONFLICTING_MODE');
const sourceRoots = ['src', 'routes/create', 'docs/help', 'e2e/AUDIO_NARRATION_UI.md', 'e2e/audioNarration.plan.mjs', 'e2e/audioNarration.playwright.config.ts',
  'e2e/audioNarration.auth.setup.ts', 'e2e/audio-narration-ai-rag.spec.ts', 'e2e/support/audioNarrationReplay.mjs',
  'e2e/support/audioNarrationReplayServer.mjs', 'e2e/support/audioNarrationReplay.test.mjs', 'e2e/support/startAudioNarrationBackend.mjs',
  'e2e/support/audioNarrationProcessLifecycle.mjs',
  'e2e/support/audioNarrationUi.ts', 'e2e/support/audioNarration.vite.config.mts', 'e2e/support/groundedGeneration.ts',
  'scripts/e2e-exit-cleanup.mjs', 'vite.config.mts', 'package.json', 'package-lock.json',
  'node_modules/openai', 'node_modules/@playwright/test', 'node_modules/playwright', 'node_modules/playwright-core'];
async function sources() {
  const records = [];
  async function walk(relative) {
    const target = path.join(root, relative), stat = await fs.lstat(target);
    requireReplay(!stat.isSymbolicLink(), 'AUDIO_UI_SOURCE_SYMLINK');
    if (stat.isDirectory()) {
      for (const name of (await fs.readdir(target)).sort()) {
        if (['uploads', 'local_cache', 'coverage', '__tests__', '.git', 'node_modules'].includes(name)) continue;
        await walk(relative + '/' + name);
      }
    } else if (stat.isFile()) records.push({ path: relative, bytes: stat.size, sha256: sha(await fs.readFile(target)) });
  }
  for (const relative of sourceRoots) await walk(relative);
  return records.sort((a, b) => a.path.localeCompare(b.path));
}
const evidenceInput = () => ({ normalDirectory: value('--normal-run'), normalReportSHA256: value('--normal-report-sha256'),
  nativeDirectory: value('--native-run'), nativeReportSHA256: value('--native-report-sha256') });
if (!args.includes('--execute')) {
  const input = evidenceInput(), stages = {}, blockers = [];
  for (const kind of ['normal', 'native']) {
    try {
      const stage = await loadReplayStage({ directory: input[kind + 'Directory'], reportSHA256: input[kind + 'ReportSHA256'], kind });
      stages[kind] = { qualified: true, directory: stage.directory, reportSHA256: stage.reportSHA256, files: stage.files,
        scriptSHA256: stage.sample.scriptSHA256, audioSHA256: stage.sample.audioSHA256, bytes: stage.sample.wav.length, qualification: stage.qualification };
    } catch (error) { stages[kind] = { qualified: false }; blockers.push({ kind, code: error.code || 'AUDIO_UI_EVIDENCE_UNAVAILABLE' }); }
  }
  const plan = { version: 'audio-real-ui-loopback-replay-v1', sourceOnly: true, ready: blockers.length === 0,
    evidence: stages, evidenceInput: input, blockers, caps, timeoutMs: 300000, shutdownTimeoutMs: 65000, retries: 0, workers: 1, externalProviderRequests: 0,
    app: 'Planned isolated Vite build + preview of the real React application and actual authenticated Express/Passport/controllers/Mongo/Qdrant/parser/job/Lumi paths; none executed in source-only mode.',
    model: 'All OpenAI-compatible completion/embedding/speech HTTP endpoints are loopback deterministic fixtures. No llmService method or native media/player behavior is replaced.',
    speech: 'Only the exact independently qualified normal/native reviewed script SHA, fixed model/voice/WAV format, one per phase after exact review, returns byte-identical saved WAV. No probe or orphan is accepted.',
    stages: ['React Materials text/PDF/DOCX uploads + completed parser/Qdrant previews', 'React material assignment and generated LO with all three owned references',
      'React SUPPORT/Standalone AI Blueprint then actual stable-request POST normal generation', 'Review complete read-only transcript/task/notes, reload without dispatch, real native controls and byte-verified export',
      'Saved Studio AI chat selects three materials + saved LO, creates native plan and waits for explicit approval',
      'Candidate exact task/transcript/notes + genuine Play/Pause/keyboard seek/replay, accept, reload, byte-verified export with no new dispatch'],
    auth: 'New synthetic audio-ui-admin via actual auto-login/Passport session cookie in isolated DB; no SAML/production-account claim.',
    isolation: 'New UUID DB+Qdrant collection after collision checks, canonical realpath private temporary root + sentinel; dedicated 8151/8152 ports, no reuseExistingServer.',
    network: 'Guarded Web Fetch in both OpenAI SDK module systems, redirects:error; exact loopback fixture endpoints, Qdrant GET / or GET /collections plus owned collection only. Browser requests restricted to 8151/8152. Mongo URL loopback only.',
    stop: 'First failure stops; retries=0. Close fixture dispatch gate, cancel owned native work, drain normal/material workers; only confirmed idle owned DB/collection/tmp can be deleted. Active work retains originals.',
    limitations: ['This is UI + deterministic model/speech replay proof, distinct from original real-provider evidence.',
      'No pronunciation, intelligibility or new AI semantic quality claim.', 'Restore/provenance mapping and new changed-script regeneration are not included.',
      'Source-only candidate is not a UI acceptance result; final source/artifact binding and independent GO are required before --execute.'],
    sources: await sources() };
  const filename = path.resolve(value('--plan') || path.join(root, 'output/h5p-audio-ui-source-only/candidate-plan-first.json'));
  await fs.mkdir(path.dirname(filename), { recursive: true, mode: 0o700 });
  await fs.writeFile(filename, JSON.stringify(plan, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  process.stdout.write(JSON.stringify({ sourceOnly: true, ready: plan.ready, blockers, plan: filename, sha256: sha(await fs.readFile(filename)), sourceCount: plan.sources.length }) + '\n');
} else {
  requireReplay(value('--plan') && /^[a-f0-9]{64}$/u.test(value('--plan-sha256') || ''), 'AUDIO_UI_FROZEN_PLAN_REQUIRED');
  const bytes = await fs.readFile(path.resolve(value('--plan'))); requireReplay(sha(bytes) === value('--plan-sha256'), 'AUDIO_UI_PLAN_SHA_CHANGED');
  const plan = JSON.parse(bytes);
  requireReplay(plan.version === 'audio-real-ui-loopback-replay-v1' && plan.ready === true && JSON.stringify(plan.caps) === JSON.stringify(caps), 'AUDIO_UI_PLAN_NOT_READY');
  requireReplay(JSON.stringify(plan.sources) === JSON.stringify(await sources()), 'AUDIO_UI_SOURCE_BINDINGS_CHANGED');
  const run = await loadReplayRun(plan.evidenceInput);
  for (const kind of ['normal', 'native']) requireReplay(run.stages[kind].reportSHA256 === plan.evidence[kind].reportSHA256
    && JSON.stringify(run.files.filter(file => file.stage === kind).map(({ stage, ...file }) => file)) === JSON.stringify(plan.evidence[kind].files),
    'AUDIO_UI_ARTIFACT_BINDINGS_CHANGED');
  const runId = randomUUID().replaceAll('-', ''), output = path.join(root, 'output/h5p-audio-ui', runId); await fs.mkdir(output, { recursive: true, mode: 0o700 });
  await fs.mkdir(path.join(output, 'empty-env'), { mode: 0o700 });
  requireReplay((await Promise.all([8151, 8152].flatMap(port => ['127.0.0.1', '::1'].map(host => portClosed(port, host))))).every(Boolean), 'AUDIO_UI_PORTS_ALREADY_IN_USE');
  const env = { PATH: path.dirname(process.execPath) + ':/usr/bin:/bin:/usr/sbin:/sbin', HOME: process.env.HOME,
    TMPDIR: process.env.TMPDIR, LANG: 'en_US.UTF-8', CI: '1', CREATE_AUDIO_UI_EXECUTE: 'approved', CREATE_AUDIO_UI_RUN_ID: runId,
    CREATE_AUDIO_UI_NORMAL_RUN: run.stages.normal.directory, CREATE_AUDIO_UI_NORMAL_REPORT_SHA256: run.stages.normal.reportSHA256,
    CREATE_AUDIO_UI_NATIVE_RUN: run.stages.native.directory, CREATE_AUDIO_UI_NATIVE_REPORT_SHA256: run.stages.native.reportSHA256 };
  await fs.writeFile(path.join(output, 'frozen-input.json'), JSON.stringify({ planSHA256: sha(bytes), evidence: run.stages, replayFiles: run.files }, null, 2), { mode: 0o600 });
  const child = spawn(process.execPath, [path.join(root, 'node_modules/@playwright/test/cli.js'), 'test', '--config=e2e/audioNarration.playwright.config.ts'],
    { cwd: root, env, stdio: 'inherit', detached: true });
  const tracker = createProcessTracker({ rootPID: child.pid });
  let trackingFailed = false, scanning, stop, termination;
  const scan = () => scanning ||= tracker.scan().catch(() => { trackingFailed = true; return []; }).finally(() => { scanning = null; });
  const stopped = new Promise(resolve => { stop = resolve; });
  const signal = () => stop({ kind: 'signal' });
  process.once('SIGINT', signal); process.once('SIGTERM', signal);
  const deadline = setTimeout(() => stop({ kind: 'deadline' }), 300000);
  const tracking = setInterval(() => { void scan(); }, 1000);
  const progress = setInterval(() => process.stdout.write(JSON.stringify({ audioUI: 'running', ownedProcessesObserved: tracker.knownCount }) + '\n'), 25000);
  const exited = new Promise(resolve => { child.once('exit', code => resolve({ kind: 'exit', code })); child.once('error', () => resolve({ kind: 'spawn-error' })); });
  await scan();
  const outcome = await Promise.race([exited, stopped]); clearTimeout(deadline);
  // All signaled PIDs are currently observed descendants with unchanged start
  // times; no process command line or unrelated process is used or killed.
  try {
    if (outcome.kind !== 'exit') child.kill('SIGTERM');
    await tracker.signalAll('SIGTERM');
    const until = Date.now() + 65000;
    do { termination = await scan(); if (!termination.length) break; await new Promise(resolve => setTimeout(resolve, 250)); } while (Date.now() < until);
    if (termination?.length || trackingFailed) {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      await tracker.signalAll('SIGKILL'); const killUntil = Date.now() + 5000;
      do { termination = await scan(); if (!termination.length) break; await new Promise(resolve => setTimeout(resolve, 100)); } while (Date.now() < killUntil);
    }
    await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 5000))]);
  } catch { trackingFailed = true; }
  clearInterval(tracking); clearInterval(progress); process.removeListener('SIGINT', signal); process.removeListener('SIGTERM', signal);
  let lifecycle;
  try { lifecycle = JSON.parse(await fs.readFile(path.join(output, 'lifecycle.json'))); } catch { /* No successful backend startup proof. */ }
  const ports = [{ port: 8151, host: '127.0.0.1' }, { port: 8151, host: '::1' }, { port: 8152, host: '127.0.0.1' }, { port: 8152, host: '::1' }];
  if (Number.isInteger(lifecycle?.fixturePort)) ports.push({ port: lifecycle.fixturePort, host: '127.0.0.1' });
  const portProof = await Promise.all(ports.map(async entry => ({ ...entry, closed: await portClosed(entry.port, entry.host) })));
  const processProof = { outcome, rootObserved: tracker.rootSeen, trackingFailed, ownedProcessesObserved: tracker.knownCount,
    remainingOwnedProcesses: termination?.map(row => ({ pid: row.pid, started: row.started })) || [], fixturePortKnown: !!lifecycle?.fixturePort, ports: portProof };
  await fs.writeFile(path.join(output, 'process-proof.json'), JSON.stringify(processProof, null, 2), { mode: 0o600 });
  try {
    requireReplay(outcome.kind === 'exit' && outcome.code === 0 && tracker.rootSeen && !trackingFailed && termination?.length === 0
      && processProof.fixturePortKnown && portProof.every(entry => entry.closed), 'AUDIO_UI_PROCESS_OR_PORT_CLEANUP_UNCONFIRMED');
    const cleanup = JSON.parse(await fs.readFile(path.join(output, 'cleanup.json')));
    const proof = JSON.parse(await fs.readFile(path.join(output, 'fixture-proof.json')));
    requireReplay(cleanup.safeToRemove === true && cleanup.ownDatabaseDropped === true && cleanup.ownCollectionDropped === true
      && cleanup.ownTemporaryRemoved === true && proof.violations.length === 0, 'AUDIO_UI_CLEANUP_OR_NETWORK_PROOF');
    requireReplay(JSON.stringify(plan.sources) === JSON.stringify(await sources()), 'AUDIO_UI_SOURCE_CHANGED_DURING_EXECUTION');
    process.exitCode = 0;
  } catch { process.exitCode = 1; }
}
