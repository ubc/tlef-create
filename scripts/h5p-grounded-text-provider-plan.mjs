// Source-only preparation is the default. No credential or network access.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { getGroundedProbeInputs, createGroundedProbeARBaseline, digest } from './h5p-grounded-text-provider-core.mjs';
import { GROUNDED_PROVIDER_LIMITS, GROUNDED_PROVIDER_MODEL, GROUNDED_PROVIDER_URL, providerError } from './h5p-grounded-text-provider-guard.mjs';

export const groundedProbeRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const groundedProbeSourceRoots = Object.freeze([
  'scripts/h5p-grounded-text-provider-core.mjs', 'scripts/h5p-grounded-text-provider-guard.mjs',
  'scripts/h5p-grounded-text-provider-credential.mjs',
  'scripts/h5p-grounded-text-provider-plan.mjs', 'scripts/h5p-grounded-text-provider-probe.mjs',
  'scripts/tests/h5p-grounded-text-provider.test.mjs', 'docs/plans/h5p-grounded-text-provider-supplement.md',
  'e2e/support/iframeTextFixture.mjs', 'e2e/support/arScavengerFixture.mjs',
  'routes/create/__tests__/fixtures/arScavengerOwnedFixture.js',
  'routes/create/config', 'routes/create/services', 'routes/create/utils', 'routes/create/models',
  'routes/create/h5p-libs', 'routes/create/h5p-core', 'routes/create/h5p-editor-core',
  'package.json', 'package-lock.json', 'node_modules/openai', 'node_modules/@lumieducation',
  'node_modules/mongoose', 'node_modules/mongodb', 'node_modules/entities', 'node_modules/htmlparser2', 'node_modules/undici', 'node_modules/dotenv'
]);
export async function groundedProbeSourceBindings(root = groundedProbeRoot) {
  const rows = [];
  const walk = async relative => {
    const file = path.join(root, relative), stat = await fs.lstat(file);
    if (stat.isSymbolicLink()) throw providerError('GROUNDED_PROVIDER_SOURCE_SYMLINK');
    if (stat.isDirectory()) for (const name of (await fs.readdir(file)).sort()) {
      if (!['uploads', 'local_cache', 'coverage', '__tests__', '.git', 'node_modules'].includes(name)
        && !name.startsWith('.env')) await walk(relative + '/' + name);
    } else if (stat.isFile()) rows.push({ path: relative, bytes: stat.size, sha256: digest(await fs.readFile(file)) });
  };
  for (const relative of groundedProbeSourceRoots) await walk(relative);
  return rows.sort((a, b) => a.path.localeCompare(b.path));
}
export async function createGroundedProviderPlan(type) {
  const inputs = getGroundedProbeInputs(type);
  const baseline = type === 'ar-scavenger' ? await createGroundedProbeARBaseline() : null;
  return { version: 'grounded-text-provider-contract-supplement-v1', sourceOnly: true, actualExecuted: false,
    readyForReview: true, humanOrRootExecutionApprovalNotGrantedByPlan: true, type,
    nonce: randomUUID().replaceAll('-', ''), provider: { url: GROUNDED_PROVIDER_URL, model: GROUNDED_PROVIDER_MODEL,
      method: 'POST', credentialSource: 'Execute-only canonical project .env parsed privately from bounded O_NOFOLLOW file-descriptor bytes with dotenv.parse into isolated maps. No dotenv.config, DOTENV_KEY/vault selection, other file, ambient debug/quiet setting or global processEnv population. File LLM_PROVIDER||openai and OPENAI_API_ENDPOINT||official/v1 must be official before selecting only file OPENAI_API_KEY. No ambient process key, alternate key, per-user DB resolver, custom endpoint redirection, organization/project env, argv, key hash or output.',
      externalEmbeddingRequests: 0, externalTTSRequests: 0, externalAncillaryCalls: 0 },
    limits: GROUNDED_PROVIDER_LIMITS, aggregateBothTypes: { maximumCalls: 8, separateApprovedProcesses: true,
      maximumOutputTokens: 28000, maximumEmbeddingRequests: 0, maximumTTSRequests: 0 },
    inputs, inputsSHA256: digest(inputs),
    arBaseline: baseline && { document: baseline.document, protectedSHA256: baseline.protectedSHA256,
      assetManifest: baseline.assetManifest, markerRecognitionCertified: false,
      payload: 'Only the synthetic written native JSON/slot baseline and protected question/key text enter prompts. PNG, pattern and GLB bytes remain local.' },
    sequence: ['normal draft', 'independent actual normal review', 'native draft', 'independent actual whole-native review'],
    evidenceScope: 'Real-provider production prompt/normalizer/reviewer and native candidate-helper contract supplement. No DB, Qdrant, parser, HTTP controller, saved chat, durable job, browser, rendering, camera or learner score claim. Those require separate full-app/runtime evidence.',
    noSubstitution: 'Preserve raw/partial/uncertain provider responses before interpretation. Review the actual returned complete draft. A negative/invalid/unfinished result ends this invocation; never replace it with fixture output or buy a repair.',
    network: 'One exact official HTTPS Chat Completions destination, request fingerprints and physical four-dispatch limit. No redirects. Own SDK has maxRetries0 and supplied guarded fetch. Global socket admission denies every other host/port and allows public DNS results only inside validated official fetch dispatch. No app/backing listeners or databases.',
    storage: 'Append-only private output directory and per-plan wx execution claim; retain every outcome. No runtime DB/vector/temp allocation or deletions. A new invocation cannot reuse an already claimed plan, including an uncertain failure.',
    prerequisites: ['Root review of this concrete payload/model/credential/network plan plus explicit separate execution authorization.',
      'Relevant local full-app fixture acceptance must be assessed independently before combining its evidence with this supplement.',
      'Source-only preparation neither reads credentials nor establishes current account/key availability or provider eligibility.'],
    limitations: ['A successful AI review is an uncertain semantic assessment, not proof of truth.',
      'Normal uses production prompt/normalizer/reviewer contracts, not the durable controller/generator. Native uses the actual production candidate helper with an immutable local synthetic-source guard, not a DB lease or owned version resolver.',
      'The synthetic AR 1x1 marker/pattern fixture supports source/asset preservation checks only; it does not certify marker recognition. No image/model inspection is requested or claimed.',
      'Text/PDF/DOCX strings are the exact frozen synthetic material payloads; this probe does not newly parse/index those formats.',
      'Credential selection is explicitly the project file scope, not a reproduction of every ambient app override or per-user database key. The fixed gpt-4o-mini probe model is approved separately rather than inherited from OPENAI_MODEL.',
      'The socket overload/DNS guard is fail closed and still needs its separately authorized real first dispatch to establish provider transport compatibility.',
      'Source rows pin listed production/library/direct dependency bytes and package-lock; unlisted transitive dependency and OS bytes are not claimed fully pinned.',
      'Audio approval remains separate and pending; this plan neither authorizes nor retries any Audio/TTS request.'],
    sources: await groundedProbeSourceBindings() };
}
export async function validateGroundedProviderPlan(plan) {
  if (plan?.version !== 'grounded-text-provider-contract-supplement-v1' || plan.sourceOnly !== true || plan.actualExecuted !== false
    || !/^[a-f0-9]{32}$/u.test(plan.nonce || '')
    || !['iframe-embed', 'ar-scavenger'].includes(plan.type) || plan.provider?.url !== GROUNDED_PROVIDER_URL
    || plan.provider.model !== GROUNDED_PROVIDER_MODEL || plan.provider.method !== 'POST'
    || plan.provider.externalEmbeddingRequests !== 0 || plan.provider.externalTTSRequests !== 0 || plan.provider.externalAncillaryCalls !== 0
    || JSON.stringify(plan.limits) !== JSON.stringify(GROUNDED_PROVIDER_LIMITS)
    || plan.inputsSHA256 !== digest(getGroundedProbeInputs(plan.type)) || digest(plan.inputs) !== plan.inputsSHA256
    || JSON.stringify(plan.sources) !== JSON.stringify(await groundedProbeSourceBindings())) throw providerError('GROUNDED_PROVIDER_PLAN_CHANGED');
  if (plan.type === 'ar-scavenger') {
    const baseline = await createGroundedProbeARBaseline();
    if (digest(plan.arBaseline?.document) !== digest(baseline.document)
      || plan.arBaseline.protectedSHA256 !== baseline.protectedSHA256
      || digest(plan.arBaseline.assetManifest) !== digest(baseline.assetManifest)) throw providerError('GROUNDED_PROVIDER_PLAN_CHANGED');
  } else if (plan.arBaseline !== null) throw providerError('GROUNDED_PROVIDER_PLAN_CHANGED');
}
export async function writeGroundedProviderPlan(type, filename) {
  const plan = await createGroundedProviderPlan(type), bytes = JSON.stringify(plan, null, 2) + '\n';
  if (filename) { const target = path.resolve(filename); await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    await fs.writeFile(target, bytes, { flag: 'wx', mode: 0o600 });
    return { sourceOnly: true, actualExecuted: false, file: target, sha256: digest(bytes), sourceCount: plan.sources.length }; }
  return plan;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), value = name => args.find(arg => arg.startsWith(name + '='))?.slice(name.length + 1);
  if (args.some(arg => arg !== '--plan-only' && !/^--(?:type|plan)=.+$/u.test(arg))) throw providerError('GROUNDED_PROVIDER_ARGUMENTS');
  console.log(JSON.stringify(await writeGroundedProviderPlan(value('--type'), value('--plan')), null, 2));
}
