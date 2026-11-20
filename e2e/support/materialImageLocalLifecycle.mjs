// Material-image-only QA copy. Existing Audio/IFrame/AR harnesses are unchanged.
// Local lifecycle checks only. Importing this module performs no I/O.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const PDFTOTEXT_EXECUTABLE = '/usr/local/bin/pdftotext';
const fail = code => { throw Object.assign(new Error(code), { code }); };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export function assertMaterialImageLocalProcessClosure(proof, fixturePort) {
  const expected = [8151, 8152].flatMap(port => ['127.0.0.1', '::1'].map(host => `${host}:${port}`));
  expected.push(`127.0.0.1:${fixturePort}`);
  if (!Number.isInteger(fixturePort) || fixturePort <= 1024 || fixturePort > 65535 || [8151, 8152].includes(fixturePort)
    || proof?.rootObserved !== true || proof.trackingFailed !== false || proof.stdioClosed !== true
    || !Number.isInteger(proof.ownedProcessesObserved) || proof.ownedProcessesObserved <= 0
    || !Array.isArray(proof.remainingOwnedProcesses) || proof.remainingOwnedProcesses.length !== 0
    || proof.fixturePortKnown !== true || !Array.isArray(proof.ports) || proof.ports.length !== expected.length
    || proof.ports.some(row => row.closed !== true)
    || JSON.stringify(proof.ports.map(row => `${row.host}:${row.port}`).sort()) !== JSON.stringify(expected.sort())) {
    fail('MATERIAL_IMAGE_LOCAL_UI_PROCESSES_NOT_CLOSED');
  }
  // A failed test can still have positively closed all owned resources. Its
  // exit outcome is a separate workflow assertion, never a closure failure.
  return { processesClosed: true, portsClosed: true, stdioClosed: true };
}
export function assertMaterialImageLocalSocketProof(proof, fixturePort) {
  const allowedPorts = [6333, 8151, 8152, 27017, fixturePort].sort((a, b) => a - b);
  if (!Number.isInteger(fixturePort) || fixturePort <= 1024 || fixturePort > 65535 || new Set(allowedPorts).size !== 5
    || proof?.profile !== 'audio' || proof.restored !== true || proof.connectCallsDenied !== 0 || proof.lookupResultsDenied !== 0
    || !Number.isSafeInteger(proof.connectCallsAdmitted) || proof.connectCallsAdmitted <= 0
    || !Array.isArray(proof.allowedPorts) || JSON.stringify(proof.allowedPorts) !== JSON.stringify(allowedPorts))
    fail('MATERIAL_IMAGE_LOCAL_UI_SOCKET_BOUNDARY_UNCONFIRMED');
}
export async function parserExecutableBinding({ io = fs, executable = PDFTOTEXT_EXECUTABLE } = {}) {
  const canonicalPath = await io.realpath(executable), stat = await io.stat(canonicalPath);
  if (!path.isAbsolute(canonicalPath) || !stat.isFile() || !(stat.mode & 0o111)) fail('MATERIAL_IMAGE_LOCAL_UI_PARSER_EXECUTABLE_REQUIRED');
  const bytes = await io.readFile(canonicalPath);
  if (!bytes.length || bytes.length !== stat.size) fail('MATERIAL_IMAGE_LOCAL_UI_PARSER_EXECUTABLE_CHANGED');
  return { executable, canonicalPath, bytes: bytes.length, sha256: sha(bytes) };
}
export async function verifyParserOnPath({ searchPath, binding, io = fs }) {
  for (const directory of String(searchPath || '').split(path.delimiter)) {
    if (!path.isAbsolute(directory)) fail('MATERIAL_IMAGE_LOCAL_UI_UNSAFE_TOOL_PATH');
    const candidate = path.join(directory, 'pdftotext');
    let stat;
    try { stat = await io.stat(candidate); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    if (!stat.isFile() || !(stat.mode & 0o111)) continue;
    const actual = await parserExecutableBinding({ io, executable: candidate });
    if (actual.canonicalPath !== binding.canonicalPath || actual.bytes !== binding.bytes || actual.sha256 !== binding.sha256)
      fail('MATERIAL_IMAGE_LOCAL_UI_PARSER_PATH_MISMATCH');
    return { candidate, canonicalPath: actual.canonicalPath, sha256: actual.sha256 };
  }
  fail('MATERIAL_IMAGE_LOCAL_UI_PARSER_NOT_ON_PATH');
}

export function safeBootstrapSnapshot(state, database) {
  return Object.freeze({ ownedDatabase: /^create_material_image_local_ui_[a-f0-9]{32}$/u.test(database),
    mongoConnected: state?.mongoConnected === true, mongoDatabaseMatches: state?.mongoDatabase === database,
    ragReady: state?.ragReady === true, ragCollectionMatches: state?.ragCollection === 'create-material-image-local-ui-' + database.slice('create_material_image_local_ui_'.length),
    agendaInitialized: state?.agendaInitialized === true, agendaCollection: state?.agendaCollection === true,
    agendaMongoMatches: state?.agendaMongoMatches === true, agendaProcessing: state?.agendaProcessing === true,
    lumiEditor: state?.lumiEditor === true, lumiPlayer: state?.lumiPlayer === true,
    templatesComplete: Array.isArray(state?.templateApproaches)
      && JSON.stringify([...state.templateApproaches].sort()) === JSON.stringify(['assess', 'gamify', 'support']) });
}
const coreReady = state => Object.entries(state).every(([key, value]) => key === 'agendaProcessing' || value === true);
export const applicationBootstrapReady = (state, database) => coreReady(safeBootstrapSnapshot(state, database));
export async function waitForApplicationBootstrap({ readState, onState = () => {}, database, timeoutMs = 60000, signal,
  intervalMs = 100, now = Date.now, sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)) }) {
  const until = now() + timeoutMs;
  async function step(work, code) {
    signal?.throwIfAborted();
    const remaining = Math.max(1, Math.min(2000, until - now())); let timer, onAbort;
    try {
      return await Promise.race([Promise.resolve().then(work), new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error(code), { code })), remaining);
        if (signal) { onAbort = () => reject(signal.reason); signal.addEventListener('abort', onAbort, { once: true }); }
      })]);
    } finally { clearTimeout(timer); if (onAbort) signal.removeEventListener('abort', onAbort); }
  }
  while (now() < until) {
    const raw = await step(readState, 'MATERIAL_IMAGE_LOCAL_UI_BOOTSTRAP_READ_UNCERTAIN');
    signal?.throwIfAborted();
    const state = safeBootstrapSnapshot(raw, database);
    await step(() => onState(state), 'MATERIAL_IMAGE_LOCAL_UI_BOOTSTRAP_RECORD_UNCERTAIN');
    signal?.throwIfAborted();
    if (coreReady(state)) return state;
    await sleep(Math.min(intervalMs, Math.max(0, until - now())));
  }
  fail('MATERIAL_IMAGE_LOCAL_UI_BOOTSTRAP_NOT_CONFIRMED');
}

export async function stopOwnedOptionalAgenda({ queue, expectedAgenda, mongoDatabase, processingObserved = false, timeoutMs = 5000 }) {
  if (!expectedAgenda || queue?.agenda !== expectedAgenda || expectedAgenda._mdb !== mongoDatabase)
    fail('MATERIAL_IMAGE_LOCAL_UI_OPTIONAL_QUEUE_IDENTITY');
  let timer, result;
  try { result = await Promise.race([Promise.resolve().then(() => queue.shutdown()), new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('stop timeout')), timeoutMs);
  })]); } catch { fail('MATERIAL_IMAGE_LOCAL_UI_OPTIONAL_QUEUE_STOP_UNCERTAIN'); }
  finally { clearTimeout(timer); }
  if (result === false || queue.agenda !== expectedAgenda || expectedAgenda._processInterval
    || !Array.isArray(expectedAgenda._runningJobs) || expectedAgenda._runningJobs.length
    || !Array.isArray(expectedAgenda._lockedJobs) || expectedAgenda._lockedJobs.length)
    fail('MATERIAL_IMAGE_LOCAL_UI_OPTIONAL_QUEUE_NOT_STOPPED');
  // Agenda.start awaits _ready before creating its interval. Its application's
  // timeout wrapper may have settled while that original start is still pending.
  // A successful stop of an instance never observed processing cannot cancel
  // that future start, so only postprocess recovery can then remove allocations.
  return { exactOwnInstance: true, shutdownSettled: true, processingHandleAbsent: true, runningJobs: 0, lockedJobs: 0,
    processingObserved: processingObserved === true, quiescenceConfirmed: processingObserved === true,
    startMayStillBePending: processingObserved !== true };
}

export async function executableBinding(executable, { io = fs } = {}) {
  const canonicalPath = await io.realpath(executable), stat = await io.stat(canonicalPath);
  if (!path.isAbsolute(canonicalPath) || !stat.isFile() || !(stat.mode & 0o111)) fail('MATERIAL_IMAGE_LOCAL_UI_EXECUTABLE_REQUIRED');
  const bytes = await io.readFile(canonicalPath);
  if (!bytes.length || bytes.length !== stat.size) fail('MATERIAL_IMAGE_LOCAL_UI_EXECUTABLE_CHANGED');
  return { executable, canonicalPath, bytes: bytes.length, sha256: sha(bytes) };
}
