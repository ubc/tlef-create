// Default is source-only. The explicit executable entry is NOT authorization.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groundedProbeRoot, writeGroundedProviderPlan, validateGroundedProviderPlan } from './h5p-grounded-text-provider-plan.mjs';
import { runGroundedTextContractProbe, digest } from './h5p-grounded-text-provider-core.mjs';
import { GROUNDED_PROVIDER_LIMITS, providerError, safeGroundedProviderError, createGroundedProviderCallGate,
  installGroundedProviderSocketBoundary, createGroundedOpenAIInvoke } from './h5p-grounded-text-provider-guard.mjs';
import { loadOfficialProjectOpenAICredential } from './h5p-grounded-text-provider-credential.mjs';

const assert = (condition, code) => { if (!condition) throw providerError(code); };
export async function executeGroundedProviderProbe({ planFile, planSHA256 }) {
  assert(Number(process.versions.node.split('.')[0]) >= 22 && /^[a-f0-9]{64}$/u.test(planSHA256 || ''), 'GROUNDED_PROVIDER_FROZEN_PLAN_REQUIRED');
  const filename = path.resolve(planFile || ''), approvedRoot = path.join(groundedProbeRoot, 'output/h5p-grounded-text-provider-preparation');
  assert(filename.startsWith(approvedRoot + path.sep), 'GROUNDED_PROVIDER_PLAN_LOCATION');
  assert(!(await fs.lstat(filename)).isSymbolicLink() && await fs.realpath(filename) === filename, 'GROUNDED_PROVIDER_PLAN_LOCATION');
  const bytes = await fs.readFile(filename); assert(digest(bytes) === planSHA256, 'GROUNDED_PROVIDER_PLAN_HASH');
  const plan = JSON.parse(bytes); await validateGroundedProviderPlan(plan);
  const root = path.join(groundedProbeRoot, 'output/h5p-grounded-text-provider');
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  assert(await fs.realpath(root) === root, 'GROUNDED_PROVIDER_OUTPUT_LOCATION');
  // A claimed plan is never automatically restarted, even if key lookup, the
  // first request, or later persistence is interrupted. Retain the claim.
  await fs.writeFile(filename + '.execution-claim.json', JSON.stringify({ type: plan.type, nonce: plan.nonce,
    planSHA256, status: 'claimed', automaticallyReusable: false }) + '\n', { flag: 'wx', mode: 0o600 });
  const output = path.join(root, plan.type + '-' + plan.nonce); await fs.mkdir(output, { mode: 0o700 });
  const write = (name, value) => fs.writeFile(path.join(output, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  await write('frozen-plan.json', plan);
  const controller = new AbortController(), interrupt = () => controller.abort(providerError('GROUNDED_PROVIDER_ABORTED'));
  const timer = setTimeout(interrupt, GROUNDED_PROVIDER_LIMITS.runTimeoutMs); timer.unref();
  process.once('SIGINT', interrupt); process.once('SIGTERM', interrupt);
  let boundary, engine, gate, result, failure, cleanupFailure;
  try {
    boundary = installGroundedProviderSocketBoundary();
    // Refuse inherited verbose/TLS overrides instead of risking SDK or Node
    // debug output containing headers, or weakened certificate verification.
    assert(process.env.DEBUG !== 'true' && !String(process.env.NODE_DEBUG || '').trim()
      && process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0', 'GROUNDED_PROVIDER_UNSAFE_PROCESS_CONFIG');
    // Execute-only isolated project-file scope. No key is placed in argv,
    // global process.env, hashes, logs or an enumerable response/receipt.
    const credential = await loadOfficialProjectOpenAICredential();
    engine = await createGroundedOpenAIInvoke({ apiKey: credential.apiKey,
      fetchImpl: globalThis.fetch.bind(globalThis), boundary, signal: controller.signal });
    gate = createGroundedProviderCallGate({ type: plan.type, invoke: engine.invoke, signal: controller.signal,
      write: record => write(`${record.scope}-${record.phase}-${record.outcome}.json`, record) });
    result = await runGroundedTextContractProbe({ type: plan.type, complete: gate.complete, write,
      signal: controller.signal, completionEvidence: 'real-provider' });
    assert(gate.proof().claimed === 4 && gate.proof().phases.every(phase => phase.outcome === 'returned')
      && engine.transport.proof().physicalDispatches === 4, 'GROUNDED_PROVIDER_INCOMPLETE');
  } catch (error) { failure = safeGroundedProviderError(error); }
  finally {
    controller.abort(providerError('GROUNDED_PROVIDER_CLOSED'));
    try { if (engine) await engine.close(); } catch (error) { cleanupFailure = safeGroundedProviderError(error); }
    clearTimeout(timer); process.removeListener('SIGINT', interrupt); process.removeListener('SIGTERM', interrupt);
    try { boundary?.restore(); } catch (error) { cleanupFailure ||= safeGroundedProviderError(error); }
    const socket = boundary?.proof() || null;
    if (socket && (socket.deniedConnectCalls || socket.deniedLookups || !socket.restored || !socket.admittedConnectDelegations))
      cleanupFailure ||= { code: 'GROUNDED_PROVIDER_SOCKET_PROOF' };
    const success = Boolean(result && !failure && !cleanupFailure);
    await write('report.json', { success, type: plan.type, nonce: plan.nonce, planSHA256,
      realProviderSemanticSupplement: success, serviceLevelOnly: true, savedApplicationFlowVerified: false,
      parserRAGBrowserCameraVerified: false, audioOrTTSRequests: 0, externalEmbeddingRequests: 0,
      ...(failure ? { failure } : {}), ...(cleanupFailure ? { cleanupFailure } : {}),
      gate: gate?.proof() || null, transport: engine?.transport.proof() || null, socket,
      retainedOutput: true, automaticRetry: false });
    return { success, output, ...(failure ? { failure } : {}), ...(cleanupFailure ? { cleanupFailure } : {}) };
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), value = name => args.find(arg => arg.startsWith(name + '='))?.slice(name.length + 1);
  try {
    assert(args.every(arg => ['--execute', '--plan-only'].includes(arg) || /^--(?:type|plan|plan-sha256)=.+$/u.test(arg))
      && !(args.includes('--execute') && args.includes('--plan-only')), 'GROUNDED_PROVIDER_ARGUMENTS');
    const result = args.includes('--execute')
      ? await executeGroundedProviderProbe({ planFile: value('--plan'), planSHA256: value('--plan-sha256') })
      : await writeGroundedProviderPlan(value('--type'), value('--plan'));
    console.log(JSON.stringify(result, null, 2));
    if (result.success === false) process.exitCode = 1;
  } catch (error) { console.log(JSON.stringify({ success: false, ...safeGroundedProviderError(error) })); process.exitCode = 1; }
}
