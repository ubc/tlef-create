/** Source-only by default. No environment file, credentials, service or browser
 * is read/started until a SHA-bound plan has explicit new image-test approval
 * record, root source review and a successful local application run. Execution is a headless controller/service test,
 * never a claim of real-provider browser UI acceptance. */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { writeSync } from 'node:fs';
import { LIMITS, NATIVE_SUPPLEMENT_SCOPE, NATIVE_SUPPLEMENT_LIMITS, PRIOR_NORMAL_V2_RUN_ID, PRIOR_NORMAL_V2_AUDIT_SHA256,
  PRIOR_NORMAL_V2_SEMANTIC_SHA256, MATERIAL_IMAGE_LIVE_PURPOSE, MATERIAL_IMAGE_NATIVE_SUPPLEMENT_PURPOSE, MATERIAL_IMAGE_LIVE_PROVIDER_ORIGIN,
  assert, sha, safeError, proofSHA256, validateNormalSourceCompatibility, validatePriorNormalV2Proof, hasCurrentImageFeedbackReview,
  assertExplicitImageTestApproval, nativeAcceptanceSessionRequest, liveCheckpointCollections, acceptanceWorkIsIdle, createVisionLiveDispatchGuard } from './h5p-material-image-live-guards.mjs';
import { source, objectiveText, normalInstruction, nativeInstruction, loadMaterialImageLocalRun } from '../e2e/support/materialImageLocalFixture.mjs';
import { executableBinding, parserExecutableBinding, verifyParserOnPath } from '../e2e/support/materialImageLocalLifecycle.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), value = key => args.find(arg => arg.startsWith(key + '='))?.slice(key.length + 1);
assert(args.every(arg => ['--execute', '--plan-only', '--local-mongo', '--native-supplement'].includes(arg)
  || /^--(?:plan|plan-sha256|model|authority|authority-sha256|review|review-sha256)=.+$/u.test(arg))
  && !(args.includes('--execute') && args.includes('--plan-only')), 'VISION_LIVE_ARGUMENTS');
const app = relative => import(new URL('../routes/create/' + relative, import.meta.url));
const version = 'material-image-live-owned-http-v1', model = value('--model') || 'gpt-6-luna';
const scope = args.includes('--native-supplement') ? NATIVE_SUPPLEMENT_SCOPE : 'full';
const limits = scope === NATIVE_SUPPLEMENT_SCOPE ? NATIVE_SUPPLEMENT_LIMITS : LIMITS;
const purpose = scope === NATIVE_SUPPLEMENT_SCOPE ? MATERIAL_IMAGE_NATIVE_SUPPLEMENT_PURPOSE : MATERIAL_IMAGE_LIVE_PURPOSE;
const sourceRoots = ['routes/create', 'scripts/h5p-material-image-live-acceptance.mjs', 'scripts/h5p-material-image-live-guards.mjs',
  'scripts/tests/h5p-material-image-live-guards.test.mjs', 'e2e/support/materialImageLocalFixture.mjs', 'e2e/support/materialImageLocalLifecycle.mjs',
  'package.json', 'package-lock.json', 'node_modules/openai', 'node_modules/@lumieducation', 'node_modules/ubc-genai-toolkit-core',
  'node_modules/ubc-genai-toolkit-llm', 'node_modules/ubc-genai-toolkit-document-parsing', 'node_modules/ubc-genai-toolkit-embeddings',
  'node_modules/ubc-genai-toolkit-rag', 'node_modules/@qdrant/js-client-rest', 'node_modules/mongoose', 'node_modules/mongodb',
  'node_modules/agenda', 'node_modules/mammoth', 'node_modules/pdfjs-dist', 'node_modules/@napi-rs', 'node_modules/adm-zip',
  'node_modules/pdfkit', 'node_modules/express', 'node_modules/dotenv'];
async function sources() {
  const records = [];
  async function walk(relative) {
    const filename = path.join(root, relative), stat = await fs.lstat(filename);
    assert(!stat.isSymbolicLink(), 'VISION_LIVE_SOURCE_SYMLINK');
    if (stat.isDirectory()) {
      for (const name of (await fs.readdir(filename)).sort()) {
        if (!['uploads', 'local_cache', 'coverage', '__tests__', '.git', 'node_modules'].includes(name) && !name.startsWith('.env')) await walk(relative + '/' + name);
      }
    } else if (stat.isFile()) records.push({ path: relative, bytes: stat.size, sha256: sha(await fs.readFile(filename)) });
  }
  for (const relative of sourceRoots) await walk(relative);
  return records.sort((a, b) => a.path.localeCompare(b.path));
}
async function bindFile(filename) { const bytes = await fs.readFile(filename); return { bytes: bytes.length, sha256: sha(bytes) }; }
async function priorNormalV2Proof(payload) {
  const prefix = 'output/h5p-material-image-live/' + PRIOR_NORMAL_V2_RUN_ID + '/', files = [], data = {};
  const oldPlanPath = 'output/h5p-material-image-live-preparation/5e93a94116874ad1bf036205106a756d/plan-eighth-ready.json';
  const qualityPath = 'output/h5p-material-image-live-normal-v2-independent-second.json';
  const semanticPath = 'output/h5p-material-image-live-normal-semantic-review-third.json';
  for (const relative of ['report.json', 'normal-question.json', 'private-domain-checkpoints.json', 'dispatch-receipts.json',
    'private-raw-vision-responses.json', 'retrieved-references.json', 'teacher-imported-objective.json', 'normal-pixels.png', 'normal-column.h5p'].map(name => prefix + name)
    .concat([oldPlanPath, qualityPath, semanticPath])) {
    const filename = path.join(root, relative), stat = await fs.lstat(filename);
    assert(stat.isFile() && !stat.isSymbolicLink() && stat.size > 0 && stat.size <= 32 * 1024 * 1024, 'VISION_LIVE_PRIOR_V2_FILE');
    const bytes = await fs.readFile(filename); files.push({ path: relative, bytes: bytes.length, sha256: sha(bytes) });
    data[relative] = relative.endsWith('.json') ? JSON.parse(bytes) : bytes;
  }
  const pin = name => files.find(item => item.path === name), oldPlan = data[oldPlanPath], quality = data[qualityPath], semantic = data[semanticPath];
  assert(pin(oldPlanPath).sha256 === 'c2d7d34320cfbcc1570cf90afcceef295cd2fe1c37271815e7c2ee557017fe41'
    && pin(qualityPath).sha256 === PRIOR_NORMAL_V2_AUDIT_SHA256 && pin(semanticPath).sha256 === PRIOR_NORMAL_V2_SEMANTIC_SHA256,
  'VISION_LIVE_PRIOR_V2_INDEPENDENT_APPROVAL');
  for (const evidence of [...quality.evidence, ...semantic.evidence]) assert(pin(evidence.path)?.sha256 === evidence.sha256
    && pin(evidence.path)?.bytes === evidence.bytes, 'VISION_LIVE_PRIOR_V2_EVIDENCE_CHANGED');
  assert(oldPlan.payloadSHA256 === sha(JSON.stringify(oldPlan.payload)) && oldPlan.payloadSHA256 === sha(JSON.stringify(payload))
    && oldPlan.providerScope.responses.model === model && oldPlan.reviewPolicyVersion === 'material-image-vision-review-v2'
    && proofSHA256(oldPlan.nodeTool) === proofSHA256(await executableBinding(process.execPath))
    && proofSHA256(oldPlan.parserTool) === proofSHA256(await parserExecutableBinding()), 'VISION_LIVE_PRIOR_NORMAL_INPUT_DRIFT');
  const sourceChanges = validateNormalSourceCompatibility(oldPlan.sources, await sources());
  const pixelSHA256 = pin(prefix + 'normal-pixels.png').sha256, packageSHA256 = pin(prefix + 'normal-column.h5p').sha256;
  assert(pixelSHA256 === payload.samples.normal.imageSHA256, 'VISION_LIVE_PRIOR_NORMAL_PIXEL_DRIFT');
  const { default: ProofZip } = await import('adm-zip'); assertPackage(ProofZip, data[prefix + 'normal-column.h5p'], pixelSHA256, 'H5P.Column');
  const accepted = validatePriorNormalV2Proof({ report: data[prefix + 'report.json'], question: data[prefix + 'normal-question.json'],
    domain: data[prefix + 'private-domain-checkpoints.json'], dispatch: data[prefix + 'dispatch-receipts.json'], raw: data[prefix + 'private-raw-vision-responses.json'],
    references: data[prefix + 'retrieved-references.json'], objective: data[prefix + 'teacher-imported-objective.json'], quality, semantic, pixelSHA256, packageSHA256 });
  assert(data[prefix + 'report.json'].planSHA256 === pin(oldPlanPath).sha256 && data[prefix + 'teacher-imported-objective.json'].text === payload.objectiveText,
    'VISION_LIVE_PRIOR_V2_PLAN_OR_OBJECTIVE');
  const proof = { version: 'prior-normal-v2-accepted-sample-v1', files, accepted, sourceChanges,
    originalReportStillOverallFailed: true, oldApprovalReusable: false, nativeAcceptanceFromPrior: false };
  return { ...proof, sha256: proofSHA256(proof) };
}
const proofScope = { materials: 'Actual authenticated material controllers upload synthetic text/PDF/DOCX; production parsers, extraction, embeddings and Qdrant retrieval run in fresh owned namespaces.',
  authentication: 'A fresh synthetic owned user is supplied to Passport middleware; no SAML, session-cookie or browser login claim.',
  objectives: 'Teacher import of the exact declared synthetic objective through the real HTTP endpoint; no new LO model calls or claim of AI LO generation.',
  normal: scope === NATIVE_SUPPLEMENT_SCOPE ? 'Prior independently accepted normal v2 sample only, pinned to raw vision, saved question/receipt, material/RAG evidence, all feedback and exact H5P from an overall failed historical run. No new normal generation or normal-phase paid call.'
    : 'Actual quiz assignment/Blueprint HTTP save/readiness/durable streaming generation, question read/reload, image byte endpoint and H5P export/download.',
  native: 'Actual authoring-session controller/worker proposal, mandatory explicit image plan approval, visual draft/independent review, candidate save/Accept/reload/download.',
  vision: scope === NATIVE_SUPPLEMENT_SCOPE ? 'Two fresh native vision Responses plus at most four native planning Responses. Prior normal vision is separate inherited evidence, not a new dispatch or partial resume.'
    : 'Four real image Responses: draft and independent same-pixel review for distinct PDF-page and DOCX images, plus at most four text planning Responses.',
  browser: 'None. Actual browser/scoring/Retry evidence belongs to the separate deterministic local UI run; this is staged composite evidence only.',
  excluded: 'No learner visual-acuity benchmark, arbitrary figure cropping, image creation, SAML, external Canvas or all-image-type qualification.' };

if (!args.includes('--execute')) {
  assert(Number(process.versions.node.split('.')[0]) === 22, 'VISION_LIVE_NODE22_REQUIRED');
  const sample = await loadMaterialImageLocalRun(), runId = randomUUID().replaceAll('-', '');
  const directory = value('--plan') ? path.dirname(path.resolve(value('--plan')))
    : path.join(root, 'output/h5p-material-image-live-preparation', runId);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 }); await fs.mkdir(path.join(directory, 'payload'), { mode: 0o700 });
  const uploads = [];
  for (const upload of sample.uploads) {
    const filename = path.join(directory, 'payload', upload.name); await fs.writeFile(filename, upload.buffer, { flag: 'wx', mode: 0o600 });
    uploads.push({ path: 'payload/' + upload.name, name: upload.name, mimeType: upload.mimeType, ...await bindFile(filename) });
  }
  for (const lane of ['normal', 'native']) await fs.writeFile(path.join(directory, 'payload', lane + '-pixels.png'), sample.pixelBytes[lane], { flag: 'wx', mode: 0o600 });
  const payload = { source, objectiveText, normalInstruction, nativeInstruction, uploads,
    samples: Object.fromEntries(['normal', 'native'].map(lane => [lane, { imageSHA256: sample.samples[lane].imageSHA256,
      bytes: sample.samples[lane].bytes, width: sample.samples[lane].width, height: sample.samples[lane].height,
      expectedAnswer: lane === 'normal' ? 'Green' : 'Purple', pixelPath: 'payload/' + lane + '-pixels.png' }])) };
  const prior = scope === NATIVE_SUPPLEMENT_SCOPE ? await priorNormalV2Proof(payload) : null;
  const plan = { version, ...(prior && { scope, priorNormalV2Proof: prior }), sourceOnly: true, actualExecuted: false, authorizationStatus: 'pending-explicit-user-approval',
    additionalUserApprovalRequired: true, rootReviewPending: true, limits, limitsDefinedByRoot: true, limitsExplicitlyApprovedByUser: false, proofScope,
    approvalContract: { kind: 'explicit-user-approval', ...(prior && { scope, priorNormalProofSHA256: prior.sha256 }), purpose, providerOrigin: MATERIAL_IMAGE_LIVE_PROVIDER_ORIGIN,
      requiresExactPlanAndPayloadSHA256: true, requiresLimitsExplicitlyApprovedByUser: true, syntheticOnly: true, firstFailureStops: true,
      requiredHumanReplyFields: ['userApprovalQuote', 'provenance'], humanApprovalReceived: false },
    providerScope: { origin: 'https://api.openai.com', responses: { pathname: '/v1/responses', model },
      embeddings: { pathname: '/v1/embeddings', model: 'text-embedding-3-small', dimensions: 1536 }, tts: 0,
      configuredAuthority: 'Execute resolves the existing configured vision provider/model/authorized environment key for the fresh synthetic owner; exact model/official endpoints must match this plan. No replacement model or proxy fallback.' },
    payload, payloadSHA256: sha(JSON.stringify(payload)), parserTool: await parserExecutableBinding(), nodeTool: await executableBinding(process.execPath),
    resources: { database: 'create_material_image_live_<fresh32hex>', collection: 'create-material-image-live-<same32hex>',
      listener: 'one owned http://127.0.0.1:0 controller listener', storage: 'one sentinel-owned OS temporary directory for uploads/material-images/Lumi/exports',
      cleanup: 'Close paid dispatch first; abort/drain own material and question workers and cancel active authoring work; preserve private receipts/pixels/Lumi files before deleting only sentinel-checked owned resources. Preserve uncertain resources for explicit recovery.' },
    stopPolicy: 'First failed stage stops. No automatic retry, new generation intent, text fallback, new model or additional authorization round is performed by this driver.',
    receiptPolicy: `Explicit new human approval is required for this exact purpose, within ${limits.responses} Responses, 16 embeddings and 0 TTS, official OpenAI synthetic Lumen only and first failure stops. The SHA-bound approval must preserve the actual user quote and provenance.${prior ? ' New native-supplement-v2 scope and exact prior normal v2 proof SHA are mandatory; old full-round, Audio or task authority cannot authorize this new run.' : ' General task and old Audio authority are insufficient.'} Do not construct an approval receipt until the actual human reply. Root review and current successful full local application evidence must also bind this exact plan.`,
    sources: await sources() };
  const target = path.resolve(value('--plan') || path.join(directory, 'plan-first.json'));
  await fs.writeFile(target, JSON.stringify(plan, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  process.stdout.write(JSON.stringify({ sourceOnly: true, actualExecuted: false, plan: target, ...await bindFile(target), sources: plan.sources.length,
    payloadSHA256: plan.payloadSHA256, limits, ...(prior && { scope, priorNormalProofSHA256: prior.sha256 }) }) + '\n');
} else {
  assert(Number(process.versions.node.split('.')[0]) === 22 && value('--plan') && /^[a-f0-9]{64}$/u.test(value('--plan-sha256') || ''), 'VISION_LIVE_FROZEN_PLAN_REQUIRED');
  const planPath = path.resolve(value('--plan')), planBytes = await fs.readFile(planPath);
  assert(sha(planBytes) === value('--plan-sha256'), 'VISION_LIVE_PLAN_SHA_CHANGED');
  const plan = JSON.parse(planBytes);
  assert(plan.version === version && (plan.scope || 'full') === scope && JSON.stringify(plan.limits) === JSON.stringify(limits)
    && plan.payloadSHA256 === sha(JSON.stringify(plan.payload)) && plan.providerScope.responses.model === model
    && JSON.stringify(plan.sources) === JSON.stringify(await sources()), 'VISION_LIVE_PLAN_CONTRACT_CHANGED');
  if (scope === NATIVE_SUPPLEMENT_SCOPE) assert(proofSHA256(plan.priorNormalV2Proof) === proofSHA256(await priorNormalV2Proof(plan.payload)), 'VISION_LIVE_PRIOR_V2_PROOF_CHANGED');
  for (const [name, hash] of [['authority', 'authority-sha256'], ['review', 'review-sha256']]) assert(value('--' + name)
    && /^[a-f0-9]{64}$/u.test(value('--' + hash) || ''), 'VISION_LIVE_AUTHORIZATION_AND_REVIEW_REQUIRED');
  const authorityBytes = await fs.readFile(path.resolve(value('--authority'))), reviewBytes = await fs.readFile(path.resolve(value('--review')));
  assert(sha(authorityBytes) === value('--authority-sha256') && sha(reviewBytes) === value('--review-sha256'), 'VISION_LIVE_APPROVAL_SHA_CHANGED');
  assertExplicitImageTestApproval({ authority: JSON.parse(authorityBytes), planSHA256: sha(planBytes), payloadSHA256: plan.payloadSHA256,
    scope, priorNormalProofSHA256: plan.priorNormalV2Proof?.sha256 });
  const review = JSON.parse(reviewBytes);
  assert(review.decision === 'GO' && review.independent === true && review.planSHA256 === sha(planBytes)
    && Array.isArray(review.blockingFindings) && !review.blockingFindings.length, 'VISION_LIVE_INDEPENDENT_REVIEW_REQUIRED');
  const localPath = path.resolve(review.localAcceptance?.path || '');
  assert(new RegExp('^' + root.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&') + '/output/h5p-material-image-local-ui/[a-f0-9]{32}/report\\.json$', 'u').test(localPath)
    && /^[a-f0-9]{64}$/u.test(review.localAcceptance?.sha256 || ''), 'VISION_LIVE_LOCAL_PASS_BINDING_REQUIRED');
  const localBytes = await fs.readFile(localPath), local = JSON.parse(localBytes);
  assert(sha(localBytes) === review.localAcceptance.sha256 && local.success === true && local.automatedWorkflowChecksPassed === true
    && local.fixtureOnly === true && local.externalProviderRequests === 0, 'VISION_LIVE_LOCAL_APPLICATION_NOT_PASSED');
  assert(JSON.stringify(plan.nodeTool) === JSON.stringify(await executableBinding(process.execPath))
    && JSON.stringify(plan.parserTool) === JSON.stringify(await parserExecutableBinding()), 'VISION_LIVE_TOOL_BINDING_CHANGED');
  const directory = path.dirname(planPath);
  for (const file of plan.payload.uploads) assert(/^[a-z0-9/-]+\.(?:pdf|docx)$/u.test(file.path)
    && JSON.stringify(await bindFile(path.join(directory, file.path))) === JSON.stringify({ bytes: file.bytes, sha256: file.sha256 }), 'VISION_LIVE_PAYLOAD_CHANGED');
  for (const lane of ['normal', 'native']) {
    const sample = plan.payload.samples[lane]; assert(sample.pixelPath === 'payload/' + lane + '-pixels.png'
      && JSON.stringify(await bindFile(path.join(directory, sample.pixelPath))) === JSON.stringify({ bytes: sample.bytes, sha256: sample.imageSHA256 }), 'VISION_LIVE_PIXEL_FIXTURE_CHANGED');
  }
  await execute(plan, directory);
}

async function execute(plan, preparation) {
  const originalExit = process.exit.bind(process);
  const emit = process.stdout.write.bind(process.stdout), savedWrite = process.stdout.write, savedErrWrite = process.stderr.write;
  const savedConsole = Object.fromEntries(['log', 'info', 'debug', 'warn', 'error'].map(key => [key, console[key]]));
  for (const key of Object.keys(savedConsole)) console[key] = () => {};
  process.stdout.write = () => true; process.stderr.write = () => true;
  const runId = randomUUID().replaceAll('-', ''), database = 'create_material_image_live_' + runId, collection = 'create-material-image-live-' + runId;
  const output = path.join(root, 'output/h5p-material-image-live', runId);
  const report = { version, runId, ...(scope === NATIVE_SUPPLEMENT_SCOPE && { scope, currentNativeAcceptance: false, stagedCompositeAcceptance: false,
    normalGenerationExecutedThisRun: false, evidenceComposition: { priorNormalV2: plan.priorNormalV2Proof.accepted,
      priorNormalProofSHA256: plan.priorNormalV2Proof.sha256, currentNative: 'Pending fresh separate native run; no single combined live/browser run claim.' } }),
    syntheticOnly: true, realProviderAcceptance: false, browserExecuted: false, proofScope,
    planSHA256: value('--plan-sha256'), payloadSHA256: plan.payloadSHA256, limits, success: false,
    firstFailure: null, checkpoints: [], calls: {}, cleanup: {} };
  const keep = (name, data) => fs.writeFile(path.join(output, name), JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  let phase = 'preflight', stage = 'preflight', guard, mongoose, server, processor, authoring, jobs, Run, User, Material, Quiz, user, sessionId;
  let temp, uploads, storage, imageRoot;
  let connected = false, freshDatabase = false, freshCollection = false, activeHTTP = 0, baselineDatabases = [], baselineCollections = [], qrequest;
  const pending = new Set(), controller = new AbortController(), realFetch = globalThis.fetch, signal = controller.signal;
  const timeout = setTimeout(() => controller.abort(), limits.timeoutMs), cancel = () => controller.abort();
  process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
  const progress = name => { stage = name; emit(JSON.stringify({ stage: name }) + '\n'); };
  const progressTimer = setInterval(() => emit(JSON.stringify({ stage, status: 'running' }) + '\n'), 25000);
  const tracked = work => { const task = Promise.resolve().then(work); pending.add(task); void task.finally(() => pending.delete(task)).catch(() => {}); return task; };
  async function bounded(task, ms) { let timer; try { return await Promise.race([task, new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(Error('VISION_LIVE_DRAIN_TIMEOUT'), { code: 'VISION_LIVE_DRAIN_TIMEOUT' })), ms); })]); } finally { clearTimeout(timer); } }
  async function wait(check, code, ms = 180000, cancellable = true) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (cancellable) signal.throwIfAborted(); const found = await check(); if (found) return found; await new Promise(resolve => setTimeout(resolve, 200)); }
    assert(false, code);
  }
  try {
    await fs.mkdir(output, { recursive: true, mode: 0o700 });
    temp = await fs.realpath(await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'create-material-image-live-' + runId + '-')));
    uploads = path.join(temp, 'uploads'); storage = path.join(temp, 'h5p'); imageRoot = path.join(temp, 'material-images');
    await fs.writeFile(path.join(temp, '.owned-material-image-live'), runId, { mode: 0o600 });
    for (const directory of [uploads, storage, imageRoot]) await fs.mkdir(directory, { mode: 0o700 });
    const parserBin = path.join(temp, 'bin'); await fs.mkdir(parserBin, { mode: 0o700 });
    await fs.symlink(plan.parserTool.canonicalPath, path.join(parserBin, 'pdftotext'));
    process.env.PATH = [parserBin, '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(path.delimiter);
    report.parserOnPath = await verifyParserOnPath({ searchPath: process.env.PATH, binding: plan.parserTool });
    const { default: dotenv } = await import('dotenv'); dotenv.config({ path: path.join(root, '.env'), quiet: true });
    const mongoBase = args.includes('--local-mongo') ? 'mongodb://127.0.0.1:27017/unused-material-image-qa' : process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tlef-create';
    const mongoUrl = new URL(mongoBase), vectorUrl = new URL(process.env.QDRANT_URL || 'http://127.0.0.1:6333');
    assert(mongoUrl.protocol === 'mongodb:' && ['localhost', '127.0.0.1', '[::1]'].includes(mongoUrl.hostname)
      && mongoUrl.port === '27017' && !mongoUrl.search && !mongoUrl.hash && !mongoUrl.username && !mongoUrl.password, 'VISION_LIVE_LOCAL_MONGO_REQUIRED');
    guard = createVisionLiveDispatchGuard({ fetchImpl: realFetch, phase: () => phase, signal, model: plan.providerScope.responses.model,
      embeddingModel: plan.providerScope.embeddings.model, samples: plan.payload.samples, qdrantBase: vectorUrl.href, collection, scope });
    globalThis.fetch = guard.fetch;
    await import('openai/shims/web'); const require = createRequire(import.meta.url); require('openai/shims/web');
    const [{ default: OpenAI }, CJS] = [await import('openai'), require('openai')];
    assert(new OpenAI({ apiKey: 'synthetic-transport-check' }).fetch === guard.fetch && new CJS({ apiKey: 'synthetic-transport-check' }).fetch === guard.fetch, 'VISION_LIVE_SDK_NOT_GUARDED');
    qrequest = (suffix, options = {}) => guard.fetch(new URL(suffix, vectorUrl), { ...options,
      headers: { ...(process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {}), ...options.headers } });
    const baseline = await qrequest('/collections'); assert(baseline.ok, 'VISION_LIVE_VECTOR_UNAVAILABLE');
    baselineCollections = (await baseline.json()).result.collections.map(item => item.name).sort();
    assert(!baselineCollections.includes(collection) && (await qrequest('/collections/' + collection)).status === 404, 'VISION_LIVE_VECTOR_NAMESPACE_EXISTS'); freshCollection = true;
    process.env.EMBEDDINGS_COLLECTION_NAME = collection; process.env.UPLOAD_DIR = uploads; process.env.H5P_STORAGE_ROOT = storage;
    process.env.MONGODB_URI = mongoBase.replace(/(mongodb:\/\/[^/]+)(?:\/[^?]*)?(\?.*)?$/u, `$1/${database}$2`); process.chdir(temp);
    mongoose = (await import('mongoose')).default;
    await mongoose.connect(process.env.MONGODB_URI, { dbName: database, autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10000 }); connected = true;
    baselineDatabases = (await mongoose.connection.db.admin().listDatabases()).databases.map(item => item.name).sort();
    assert(!baselineDatabases.includes(database), 'VISION_LIVE_MONGO_NAMESPACE_EXISTS'); freshDatabase = true;
    await mongoose.connection.db.collection('_owned_material_image_live').insertOne({ _id: runId, syntheticOnly: true, collection });
    report.baseline = { databases: baselineDatabases.map(sha), collections: baselineCollections.map(sha) };
    const modelModules = await Promise.all([app('models/User.js'), app('models/Folder.js'), app('models/Quiz.js'), app('models/Material.js')]);
    [User, , Quiz, Material] = modelModules.map(item => item.default); const Folder = modelModules[1].default;
    user = await User.create({ cwlId: 'material-image-live-' + runId, password: 'synthetic-unused-password', canUseEnvKey: true });
    const owner = String(user._id), { resolveMaterialImageVisionProviderConfig } = await app('services/materialImageVisionProviderConfig.js');
    const { resolveEmbeddingConfig } = await app('config/embeddingConfig.js'), visionConfig = await resolveMaterialImageVisionProviderConfig({ userId: owner }), embeddingConfig = resolveEmbeddingConfig();
    assert(visionConfig.provider === 'openai' && embeddingConfig.provider === 'openai'
      && embeddingConfig.dimensions === plan.providerScope.embeddings.dimensions, 'VISION_LIVE_OPENAI_REQUIRED');
    guard.configure({ modelBase: visionConfig.endpoint, embeddingBase: embeddingConfig.apiEndpoint || 'https://api.openai.com/v1',
      actualModel: visionConfig.model, actualEmbeddingModel: embeddingConfig.model });
    const imageService = (await app('services/materialImageService.js')).default; imageService.storageRoot = imageRoot; imageService.uploadRoot = uploads;
    const loaded = await Promise.all([app('services/ragService.js'), app('services/processingJobService.js'), app('services/authoring/authoringService.js'),
      app('models/StudioAuthoring.js'), app('services/questionGenerationJobs.js'), app('services/lumiService.js'), import('express'), import('adm-zip')]);
    const rag = loaded[0].default; processor = loaded[1].default; authoring = loaded[2]; Run = loaded[3].AuthoringRun;
    const studioModels = loaded[3], lumi = loaded[5], express = loaded[6].default, AdmZip = loaded[7].default; jobs = loaded[4].default;
    await wait(() => rag.isInitialized, 'VISION_LIVE_RAG_INIT', 40000);
    assert(rag.embeddings?.client?.fetch === guard.fetch, 'VISION_LIVE_EMBEDDINGS_NOT_GUARDED'); rag.embeddings.client.maxRetries = 0;
    const processJob = processor.processJob.bind(processor); processor.processJob = job => { job.maxRetries = 0; return tracked(() => processJob(job)); };
    const processMaterial = rag.processAndEmbedMaterial.bind(rag); rag.processAndEmbedMaterial = material => tracked(() => processMaterial(material));
    await lumi.initializeLumi();
    for (const directory of [uploads, storage, imageRoot, output, path.join(storage, 'h5p-content'), path.join(storage, 'h5p-temp')]) {
      await fs.mkdir(directory, { recursive: true, mode: 0o700 }); const probe = path.join(directory, '.exclusive-probe-' + runId);
      await fs.writeFile(probe, runId, { flag: 'wx', mode: 0o600 }); assert(await fs.readFile(probe, 'utf8') === runId, 'VISION_LIVE_STORAGE_PROBE'); await fs.unlink(probe);
    }
    assert(guard.counts.responses === 0 && guard.counts.embeddings === 0, 'VISION_LIVE_PAID_BEFORE_STORAGE_PREFLIGHT');
    const folder = await Folder.create({ name: 'Synthetic Lumen visual questions', instructor: user._id });
    const quiz = await Quiz.create({ name: 'Synthetic Lumen material-image Multiple Choice', folder: folder._id, createdBy: user._id,
      settings: { targetFormat: 'column', deliveryTarget: 'h5p-package' } }); await folder.addQuiz(quiz._id);
    const web = express(); web.use(express.json({ limit: '256kb' }));
    web.use((req, res, next) => { activeHTTP++; let counted = false; const finish = () => { if (!counted) { counted = true; activeHTTP--; } };
      res.once('finish', finish); res.once('close', finish); req.isAuthenticated = () => true; req.user = user; next(); });
    for (const [prefix, name] of [['/materials', 'materialController.js'], ['/objectives', 'objectiveController.js'], ['/quizzes', 'quizController.js'],
      ['/streaming', 'streamingController.js'], ['/questions', 'questionController.js'], ['/authoring', 'authoringController.js'], ['/h5p', 'h5pEditorController.js'], ['/export', 'exportController.js']]) {
      web.use(prefix, (await app('controllers/' + name)).default);
    }
    web.use((_error, _req, res, _next) => res.status(500).json({ success: false, error: { code: 'VISION_LIVE_CONTROLLER_FAILURE' } }));
    server = await new Promise(resolve => { const listener = web.listen(0, '127.0.0.1', () => resolve(listener)); });
    const origin = 'http://127.0.0.1:' + server.address().port; guard.setLoopback(origin);
    async function http(route, body, { method = body === undefined ? 'GET' : 'POST', binary = false } = {}) {
      const response = await guard.fetch(origin + route, { method, signal, ...(body !== undefined ? body instanceof FormData ? { body }
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
      if (binary) { assert(response.ok, 'VISION_LIVE_DOWNLOAD_FAILED'); return Buffer.from(await response.arrayBuffer()); }
      const result = await response.json(); assert(response.ok && result.success === true, /^[A-Z][A-Z0-9_]+$/u.test(result.error?.code || '') ? result.error.code : 'VISION_LIVE_HTTP_FAILED');
      return result.data ?? result;
    }
    progress('actual_text_pdf_docx_import_parse_extract_embed'); phase = 'materials';
    await http('/materials/text', { folderId: String(folder._id), name: 'Synthetic Lumen visual panel lesson', content: plan.payload.source.text });
    for (const upload of plan.payload.uploads) {
      const bytes = await fs.readFile(path.join(preparation, upload.path)); assert(sha(bytes) === upload.sha256, 'VISION_LIVE_PAYLOAD_CHANGED');
      const form = new FormData(); form.set('folderId', String(folder._id)); form.append('files', new Blob([bytes], { type: upload.mimeType }), upload.name);
      await http('/materials/upload', form);
    }
    const materials = await wait(async () => { const rows = await Material.find({ folder: folder._id, uploadedBy: user._id });
      assert(!rows.some(item => item.processingStatus === 'failed'), 'VISION_LIVE_MATERIAL_FAILED');
      return rows.length === 3 && rows.every(item => item.processingStatus === 'completed') ? rows : false; }, 'VISION_LIVE_MATERIAL_TIMEOUT');
    const ids = materials.map(item => String(item._id));
    assert(materials.every(item => item.processingMetadata?.embeddingCollection === collection && item.processingMetadata.chunkCount > 0
      && item.processingMetadata.chunkCount === item.processingMetadata.embeddedChunkCount && item.content?.includes('Lumen')), 'VISION_LIVE_REAL_INDEX_METADATA');
    const images = {};
    for (const [lane, type] of [['normal', 'pdf'], ['native', 'docx']]) {
      const material = materials.find(item => item.type === type), inventory = await http('/materials/' + material._id + '/images');
      assert(inventory.extraction?.status === 'ready' && inventory.images?.length === 1, 'VISION_LIVE_IMAGE_EXTRACTION');
      const image = inventory.images[0], expected = plan.payload.samples[lane];
      assert(image.sha256 === expected.imageSHA256 && image.width === expected.width && image.height === expected.height
        && (lane === 'normal' ? image.pageNumber === 1 && image.sourceKind === 'pdf-page-render' : image.docxImageIndex === 1 && image.sourceKind === 'docx-embedded' && image.pageNumber === undefined), 'VISION_LIVE_ACTUAL_PIXEL_MISMATCH');
      const bytes = await http('/materials/' + material._id + '/images/' + image.imageId, undefined, { binary: true });
      assert(bytes.length === expected.bytes && sha(bytes) === expected.imageSHA256, 'VISION_LIVE_OWNED_IMAGE_ENDPOINT'); images[lane] = image;
      await fs.writeFile(path.join(output, lane + '-pixels.png'), bytes, { flag: 'wx', mode: 0o600 });
    }
    progress('real_qdrant_retrieve_all_synthetic_sources'); phase = 'retrieve';
    await rag.assertMaterialsIndexed(ids, { userId: owner }); const references = [];
    const streaming = (await app('services/questionStreamingService.js')).default;
    for (const material of materials) {
      const retrieved = await rag.retrieveRelevantContent(material.type === 'pdf' ? 'Lumen left panel identify left region actual figure'
        : material.type === 'docx' ? 'Lumen lower panel embedded figure lower region' : 'Lumen visual panels image arrangement', 'multiple-choice',
      { materialIds: [String(material._id)], topK: 4, minScore: 0.1 });
      assert(!retrieved.error && retrieved.chunks?.length && retrieved.chunks.every(chunk => String(chunk.metadata.materialId) === String(material._id)
        && String(chunk.metadata.uploadedBy) === owner), 'VISION_LIVE_RETRIEVAL_SCOPE');
      references.push(...streaming.buildSourceReferences(retrieved.chunks, Infinity));
    }
    assert(new Set(references.map(ref => String(ref.materialId))).size === 3 && references.every(ref => ref.materialName && ref.sourceFile
      && ref.excerpt && Number.isInteger(ref.chunkIndex)), 'VISION_LIVE_REFERENCE_PROVENANCE'); await keep('retrieved-references.json', references);
    await http('/quizzes/' + quiz._id + '/materials', { materialIds: ids }, { method: 'PUT' });
    const objective = (await http('/objectives', { quizId: String(quiz._id), text: plan.payload.objectiveText, order: 0 })).objective;
    assert(objective.text === plan.payload.objectiveText && objective.generationMetadata?.isAIGenerated === false, 'VISION_LIVE_TEACHER_OBJECTIVE_IMPORT');
    await keep('teacher-imported-objective.json', { ...objective, provenance: 'Exact declared synthetic teacher objective, not newly AI-generated.' });
    const objectiveId = String(objective.id || objective._id), pointer = image => ({ materialId: image.materialId, imageId: image.imageId, sha256: image.sha256 });
    if (scope !== NATIVE_SUPPLEMENT_SCOPE) {
    progress('normal_blueprint_save_readiness_generate'); phase = 'normal';
    const planRow = { type: 'multiple-choice', learningObjective: objectiveId, count: 1, selectionMode: 'single', materialImage: pointer(images.normal),
      customPrompt: plan.payload.normalInstruction, useCustomPromptOnly: false, difficulty: 'moderate' };
    await http('/quizzes/' + quiz._id, { settings: { planMode: 'manual', targetFormat: 'column', deliveryTarget: 'h5p-package', planItems: [planRow] } }, { method: 'PUT' });
    const restored = (await http('/quizzes/' + quiz._id)).quiz;
    assert(JSON.stringify(restored.settings.planItems[0].materialImage) === JSON.stringify(pointer(images.normal)), 'VISION_LIVE_BLUEPRINT_IMAGE_LOST');
    const questionConfigs = [{ questionType: 'multiple-choice', selectionMode: 'single', difficulty: 'moderate', learningObjectiveId: objectiveId,
      learningObjective: objective.text, customPrompt: plan.payload.normalInstruction, materialImage: pointer(images.normal) }];
    await http('/streaming/generation-readiness', { quizId: String(quiz._id), questionConfigs });
    const requestId = 'material-image-live-normal-' + runId;
    await http('/streaming/generate-questions', { quizId: String(quiz._id), requestId, mode: 'append', questionConfigs });
    const job = await wait(async () => { const current = (await http('/streaming/generation-jobs/' + requestId)).job;
      assert(!['failed', 'partial', 'interrupted', 'conflict'].includes(current.status), 'VISION_LIVE_NORMAL_JOB_FAILED'); return current.status === 'succeeded' ? current : false; }, 'VISION_LIVE_NORMAL_JOB_TIMEOUT');
    assert(job.questionIds.length === 1, 'VISION_LIVE_NORMAL_QUESTION_COUNT');
    const question = (await http('/questions/quiz/' + quiz._id)).questions[0]; assertReviewedQuestion(question, images.normal, plan.payload.samples.normal, ids);
    const questionPixels = await http('/questions/' + question._id + '/material-image', undefined, { binary: true }); assert(sha(questionPixels) === images.normal.sha256, 'VISION_LIVE_QUESTION_IMAGE_BYTES');
    const beforeNormalReads = { ...guard.counts };
    await http('/streaming/generate-questions', { quizId: String(quiz._id), requestId, mode: 'append', questionConfigs });
    assertReviewedQuestion((await http('/questions/quiz/' + quiz._id)).questions[0], images.normal, plan.payload.samples.normal, ids);
    const normalExport = await http('/export/h5p/' + quiz._id, {}), normalPackage = await http('/export/' + normalExport.exportId + '/download', undefined, { binary: true });
    assertPackage(AdmZip, normalPackage, images.normal.sha256, 'H5P.Column'); await fs.writeFile(path.join(output, 'normal-column.h5p'), normalPackage, { flag: 'wx', mode: 0o600 });
    assert(JSON.stringify(beforeNormalReads) === JSON.stringify(guard.counts) && guard.counts.normalVision === 2, 'VISION_LIVE_NORMAL_READS_REPLAY_EXPORT_PAID');
    await keep('normal-question.json', question); report.checkpoints.push({ name: 'normal_actual_http_visual_question', imageSHA256: images.normal.sha256,
      packageSHA256: sha(normalPackage), completed: true, durableReplayNoPaid: true, reloadExportNoPaid: true });
    } else {
      await keep('prior-normal-v2-proof.json', plan.priorNormalV2Proof);
      report.checkpoints.push({ name: 'prior_normal_v2_accepted_sample', ...plan.priorNormalV2Proof.accepted, completed: true, purchasedThisRun: false });
      assert(guard.counts.responses === 0 && guard.counts.normalVision === 0, 'VISION_LIVE_SUPPLEMENT_NORMAL_PAID_FORBIDDEN');
    }
    progress('native_actual_session_propose_material_image_plan'); phase = 'native-plan';
    let session = (await http('/authoring/sessions', nativeAcceptanceSessionRequest({ runId, courseId: String(folder._id),
      materialIds: [images.normal.materialId, images.native.materialId], objectiveId, instructions: plan.payload.nativeInstruction }))).session;
    sessionId = session.id;
    assert(!session.quizId && session.contextCourse === false, 'VISION_LIVE_NATIVE_MUST_BE_INDEPENDENT');
    async function settled(predicate) { return wait(async () => { await authoring.tickAuthoringWorker(); const current = (await http('/authoring/sessions/' + sessionId)).session;
      const run = await Run.findOne({ sessionId, owner }).sort({ createdAt: -1, _id: -1 });
      assert(current.status !== 'needs_attention' && !(run && ['failed', 'interrupted', 'cancelled'].includes(run.status)), 'VISION_LIVE_NATIVE_FAILED');
      return predicate(current) && run?.status === 'succeeded' ? current : false; }, 'VISION_LIVE_NATIVE_TIMEOUT', 240000); }
    session = await settled(current => ['awaiting_approval', 'awaiting_requirements'].includes(current.status));
    assert(session.status === 'awaiting_approval' && session.nativePlan?.library === 'H5P.MultiChoice 1.16'
      && session.nativePlan.status === 'awaiting_approval' && session.nativePlan.materialImage?.sha256 === images.native.sha256
      && !session.currentVersionId && !session.candidateVersionId && guard.counts.nativeVision === 0, 'VISION_LIVE_NATIVE_EXPLICIT_PLAN_MISSING');
    await keep('native-proposed-plan.json', session);
    progress('native_explicit_approval_visual_draft_independent_review_save'); phase = 'native-generate';
    await http('/authoring/sessions/' + sessionId + '/approve', { requestId: 'material-image-live-approve-' + runId,
      revision: session.revision, planRevision: session.nativePlan.revision });
    session = await settled(current => !!current.candidateVersionId);
    const candidate = await studioModels.AuthoringVersion.findOne({ _id: session.candidateVersionId, owner, sessionId });
    const nativeQuestion = candidate?.nativeSourceContract?.materialImageQuestion?.question;
    assert(candidate?.state === 'candidate' && candidate.representation === 'native-fork', 'VISION_LIVE_NATIVE_CANDIDATE_MISSING');
    assertReviewedQuestion(nativeQuestion, images.native, plan.payload.samples.native, ids);
    await keep('native-candidate-version.json', candidate.toObject());
    const beforeNativeReads = { ...guard.counts };
    await http('/authoring/sessions/' + sessionId + '/accept', { requestId: 'material-image-live-accept-' + runId, revision: session.revision, versionId: String(candidate._id) });
    session = await settled(current => current.currentVersionId === String(candidate._id) && !current.candidateVersionId);
    const reload = (await http('/authoring/sessions/' + sessionId)).session;
    assert(reload.currentVersionId === String(candidate._id) && reload.status === 'ready', 'VISION_LIVE_NATIVE_RELOAD');
    const nativePackage = await http('/h5p/contents/' + candidate.contentId + '/download', undefined, { binary: true });
    assertPackage(AdmZip, nativePackage, images.native.sha256, 'H5P.MultiChoice'); await fs.writeFile(path.join(output, 'native-multiple-choice.h5p'), nativePackage, { flag: 'wx', mode: 0o600 });
    assert(JSON.stringify(beforeNativeReads) === JSON.stringify(guard.counts) && guard.counts.nativeVision === 2, 'VISION_LIVE_NATIVE_ACCEPT_RELOAD_EXPORT_PAID');
    await keep('native-accepted-session.json', reload); report.checkpoints.push({ name: 'native_actual_http_approved_visual_candidate', completed: true,
      imageSHA256: images.native.sha256, packageSHA256: sha(nativePackage), reloadExportNoPaid: true });
    const receipts = await mongoose.connection.db.collection('materialimagequestionreceipts').find({ owner: user._id }).toArray();
    const expectedReceipts = scope === NATIVE_SUPPLEMENT_SCOPE ? 1 : 2;
    assert(receipts.length === expectedReceipts && new Set(receipts.map(item => item.scopeKind)).size === expectedReceipts
      && (scope !== NATIVE_SUPPLEMENT_SCOPE || receipts[0].scopeKind === 'authoring-session') && receipts.every(item => item.phase === 'completed'
      && item.draftResponse?.imageSHA256s?.[0] === item.image.sha256 && item.reviewResponse?.imageSHA256s?.[0] === item.image.sha256
      && item.result?.reviewSummary?.imageSHA256 === item.image.sha256), 'VISION_LIVE_DURABLE_RECEIPT_BINDING');
    report.checkpoints.push({ name: expectedReceipts === 2 ? 'exact_two_completed_owned_visual_receipts' : 'exact_one_new_native_visual_receipt', completed: true,
      receipts: receipts.map(item => ({ id: String(item._id), scopeKind: item.scopeKind, imageSHA256: item.image.sha256, phase: item.phase })) });
    assert(guard.counts.normalVision === limits.normalVision && guard.counts.nativeVision === 2 && guard.counts.tts === 0
      && guard.rawVisionResponses.length === limits.normalVision + 2 && JSON.stringify(plan.sources) === JSON.stringify(await sources()), 'VISION_LIVE_FINAL_DISPATCH_OR_SOURCE');
    report.realProviderAcceptance = true; report.success = true;
  } catch (error) { report.firstFailure = { stage, ...(guard?.firstFailure || safeError(error)), stageFailure: safeError(error) }; }
  finally {
    progress('close_paid_dispatch_preserve_and_cleanup_own_resources'); phase = 'cleanup'; guard?.close(); controller.abort(); clearTimeout(timeout);
    process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel);
    let drained = false, preserved = !connected;
    try {
      if (sessionId && authoring && user) { const current = await authoring.readAuthoringSession(String(user._id), sessionId);
        if (current.activeRunId || await Run.exists({ sessionId, owner: user._id, status: { $in: ['queued', 'waiting', 'running'] } })) {
          await authoring.cancelAuthoringRun(String(user._id), sessionId, { requestId: 'material-image-live-cancel-' + runId, revision: current.revision });
        } }
      if (processor) try { await bounded(processor.stopProcessing(), 20000); } catch { report.cleanup.optionalProcessingStopUncertain = true; }
      if (jobs) await bounded(jobs.waitForIdle(), 25000);
      let stableIdleChecks = 0;
      await wait(async () => {
        const observed = { pending: pending.size, activeHTTP,
          authoringRuns: Run ? await Run.countDocuments({ status: { $in: ['running', 'queued', 'waiting'] } }) : 0,
          authoringSessions: mongoose?.models.StudioAuthoringSession ? await mongoose.models.StudioAuthoringSession.countDocuments({ status: { $in: ['planning', 'generating', 'working'] } }) : 0,
          normalJobs: mongoose?.models.QuestionGenerationJob ? await mongoose.models.QuestionGenerationJob.countDocuments({ active: true }) : 0,
          currentMaterialJobs: processor?.currentJobs || 0, queuedMaterialJobs: processor?.jobQueue.length || 0,
          pendingMaterials: Material ? await Material.countDocuments({ processingStatus: { $in: ['pending', 'processing'] } }) : 0,
          processorStopped: !report.cleanup.optionalProcessingStopUncertain };
        stableIdleChecks = acceptanceWorkIsIdle(observed) ? stableIdleChecks + 1 : 0;
        report.cleanup.lastIdleObservation = observed; report.cleanup.stableIdleChecks = stableIdleChecks;
        return stableIdleChecks >= 2;
      }, 'VISION_LIVE_WORKERS_NOT_DRAINED', 25000, false);
      drained = !report.cleanup.optionalProcessingStopUncertain; report.cleanup.workersDrained = drained;
    } catch { report.cleanup.workersDrained = false; }
    let listenerClosed = !server;
    if (server) { server.closeAllConnections(); await bounded(new Promise(resolve => server.close(() => { listenerClosed = true; resolve(); })), 10000).catch(() => {}); }
    report.cleanup.loopbackClosed = listenerClosed && (!server || !server.listening);
    try {
      if (connected && freshDatabase) {
        const checkpoint = {};
        for (const name of liveCheckpointCollections(mongoose.models)) {
          checkpoint[name] = await mongoose.connection.db.collection(name).find({}).toArray();
        }
        await keep('private-domain-checkpoints.json', checkpoint);
        await keep('private-raw-vision-responses.json', guard?.rawVisionResponses || []);
        await keep('dispatch-receipts.json', { counts: guard?.counts, calls: guard?.calls, firstFailure: guard?.firstFailure });
        const files = await preserveDirectory(storage, path.join(output, 'private-h5p-storage'));
        report.cleanup.preserved = { domainCheckpoint: true, rawVisionResponses: guard?.rawVisionResponses.length || 0, h5pFiles: files.length,
          h5pBytes: files.reduce((total, file) => total + file.bytes, 0) }; await keep('preserved-h5p-files.json', files); preserved = true;
      }
      if (connected && freshDatabase && drained && preserved && report.cleanup.loopbackClosed && mongoose.connection.db.databaseName === database) {
        const sentinel = await mongoose.connection.db.collection('_owned_material_image_live').findOne({ _id: runId });
        assert(sentinel?.syntheticOnly === true && sentinel.collection === collection, 'VISION_LIVE_DB_SENTINEL');
        await mongoose.connection.db.dropDatabase(); report.cleanup.ownDatabaseDropped = true;
      }
      if (freshCollection && drained && preserved && report.cleanup.loopbackClosed) {
        if ((await qrequest('/collections/' + collection)).status !== 404) assert((await qrequest('/collections/' + collection, { method: 'DELETE' })).ok, 'VISION_LIVE_OWN_VECTOR_DELETE');
        report.cleanup.ownCollectionDropped = (await qrequest('/collections/' + collection)).status === 404;
      }
      if (connected) {
        const finalDatabases = (await mongoose.connection.db.admin().listDatabases()).databases.map(item => item.name).sort();
        const list = await qrequest('/collections'); assert(list.ok, 'VISION_LIVE_FINAL_VECTOR_LIST'); const finalCollections = (await list.json()).result.collections.map(item => item.name).sort();
        report.cleanup.baselineNamespaces = { databasesUnchanged: JSON.stringify(baselineDatabases) === JSON.stringify(finalDatabases),
          collectionsUnchanged: JSON.stringify(baselineCollections) === JSON.stringify(finalCollections),
          finalDatabaseNamesSHA256: finalDatabases.map(sha), finalCollectionNamesSHA256: finalCollections.map(sha),
          concurrentChangesNotAttributed: true, preexistingRecordChecksumsClaimed: false };
      }
    } catch (error) { preserved = false; report.cleanup.failure = safeError(error); }
    try { if (mongoose) await mongoose.disconnect(); } catch (error) { report.cleanup.failure ||= safeError(error); }
    process.chdir(root);
    try {
      if (temp && drained && preserved && report.cleanup.loopbackClosed) {
        assert(await fs.readFile(path.join(temp, '.owned-material-image-live'), 'utf8') === runId, 'VISION_LIVE_TEMP_SENTINEL');
        await fs.rm(temp, { recursive: true, force: true }); report.cleanup.ownTemporaryRemoved = true;
      } else if (temp) report.cleanup.preservedOwnedTemporary = temp;
    } catch (error) { report.cleanup.failure ||= safeError(error); report.cleanup.preservedOwnedTemporary = temp; }
    // The production authoring worker deliberately does not expose its internal
    // execution promises. Keep closed admission installed through process exit;
    // cancelled asynchronous work must never regain an unguarded provider path.
    report.cleanup.paidGuardRetainedThroughExit = true; report.calls = guard ? { ...guard.counts } : {};
    report.success &&= drained && preserved && report.cleanup.ownDatabaseDropped === true && report.cleanup.ownCollectionDropped === true
      && report.cleanup.ownTemporaryRemoved === true && report.cleanup.loopbackClosed && !report.cleanup.failure
      && report.cleanup.baselineNamespaces?.databasesUnchanged === true && report.cleanup.baselineNamespaces?.collectionsUnchanged === true;
    report.realProviderAcceptance &&= report.success;
    if (scope === NATIVE_SUPPLEMENT_SCOPE) { report.currentNativeAcceptance = report.realProviderAcceptance;
      report.stagedCompositeAcceptance = report.success && plan.priorNormalV2Proof.accepted.normalV2AcceptedThisSample === true; }
    try { await keep('report.json', report); } catch { report.success = false; report.realProviderAcceptance = false; }
    clearInterval(progressTimer);
    process.stdout.write = savedWrite; process.stderr.write = savedErrWrite; Object.assign(console, savedConsole);
    try { writeSync(process.stdout.fd, JSON.stringify({ success: report.success, realProviderAcceptance: report.realProviderAcceptance, browserExecuted: false,
      ...(scope === NATIVE_SUPPLEMENT_SCOPE && { scope, currentNativeAcceptance: report.currentNativeAcceptance, stagedCompositeAcceptance: report.stagedCompositeAcceptance,
        priorNormalRunId: plan.priorNormalV2Proof.accepted.originalRunId }), firstFailure: report.firstFailure,
      calls: report.calls, cleanup: report.cleanup, reportPath: path.join(output, 'report.json') }) + '\n'); } catch { report.success = false; }
    originalExit(report.success ? 0 : 1);
  }
}

function assertReviewedQuestion(question, image, expected, materialIds) {
  const review = question?.generationMetadata?.reviewSummary || question?.reviewSummary;
  assert(question?.type === 'multiple-choice' && question.content?.selectionMode === 'single'
    && question.content?.materialImage?.sha256 === image.sha256 && question.content.materialImage.imageId === image.imageId
    && question.correctAnswer?.toLowerCase() === expected.expectedAnswer.toLowerCase()
    && review?.mediaInspection === 'vision-performed' && review.imageSHA256 === image.sha256
    && hasCurrentImageFeedbackReview(review, question.content.options?.length)
    && ['contentIsValid', 'answerIsCorrect', 'rubricIsAppropriate', 'feedbackIsConsistent', 'followsInstructorRequest', 'evidenceIsSufficient'].every(key => review.checks?.[key] === true)
    && ['imageIsReadable', 'questionRequiresImage', 'answerIsUnambiguous'].every(key => review.visualChecks?.[key] === true), 'VISION_LIVE_QUESTION_REVIEW_OR_PIXEL_ORACLE');
  const references = question.generationMetadata?.sourceReferences || question.sourceReferences;
  assert(Array.isArray(references) && references.length > 0 && references.every(ref => materialIds.includes(String(ref.materialId)))
    && references.some(ref => ref.materialImageId === image.imageId && ref.materialImageSha256 === image.sha256), 'VISION_LIVE_QUESTION_IMAGE_REFERENCE');
}
function assertPackage(AdmZip, bytes, imageSHA256, library) {
  const zip = new AdmZip(bytes), metadata = JSON.parse(zip.readAsText('h5p.json'));
  assert(metadata.mainLibrary === library && zip.getEntry('content/content.json'), 'VISION_LIVE_PACKAGE_ROOT');
  const images = zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/') && /\.(?:png|jpe?g)$/iu.test(entry.entryName));
  assert(images.length === 1 && sha(images[0].getData()) === imageSHA256, 'VISION_LIVE_PACKAGE_IMAGE_BYTES');
  const params = JSON.parse(zip.readAsText('content/content.json')), native = library === 'H5P.MultiChoice' ? params : params.content?.[0]?.content?.params;
  assert(native?.media?.type?.params?.file && native.media.type.params.decorative === false && native.media.type.params.alt, 'VISION_LIVE_PACKAGE_NATIVE_MEDIA');
}
async function preserveDirectory(sourceRoot, destination) {
  const files = []; let total = 0;
  async function walk(relative = '') {
    const directory = path.join(sourceRoot, relative), stat = await fs.lstat(directory); assert(stat.isDirectory() && !stat.isSymbolicLink(), 'VISION_LIVE_PRESERVE_DIRECTORY');
    for (const name of (await fs.readdir(directory)).sort()) {
      const next = path.join(relative, name), filename = path.join(sourceRoot, next), entry = await fs.lstat(filename);
      assert(!entry.isSymbolicLink(), 'VISION_LIVE_PRESERVE_SYMLINK');
      if (entry.isDirectory()) await walk(next);
      else { assert(entry.isFile() && files.length < 1000 && (total += entry.size) <= 80 * 1024 * 1024, 'VISION_LIVE_PRESERVE_BOUND');
        const bytes = await fs.readFile(filename), target = path.join(destination, next); await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
        await fs.writeFile(target, bytes, { flag: 'wx', mode: 0o600 }); assert(sha(await fs.readFile(target)) === sha(bytes), 'VISION_LIVE_PRESERVE_BYTES');
        files.push({ path: next, bytes: bytes.length, sha256: sha(bytes) }); }
    }
  }
  await walk(); return files;
}
