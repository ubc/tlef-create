// Pure bounded-provider contract. Importing or printing this plan makes no
// service connections and does not load the application's environment file.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMemoryCallGate } from './h5p-live-memory-smoke.mjs';
import { createImageMultipleHotspotQuestionEmbeddingGate } from './h5p-live-multiple-hotspots-smoke.mjs';

const assert = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
export const INTERACTIVE_VIDEO_LIVE_PLAN = Object.freeze({
  batch: 19, type: 'interactive-video', nativeLibrary: 'H5P.InteractiveVideo 1.28.37', defaultMode: 'plan-only',
  syntheticOnly: true, teachingPurpose: 'support', scoringMode: 'source-native',
  scopes: ['normal', 'native'], maximumDraftCalls: 2, maximumReviewCalls: 2, maximumModelCalls: 4,
  maximumTokensPerCall: 4000, maximumEmbeddingCalls: 16,
  embeddingCallUnit: 'Physical embedding SDK requests, including every batch and attempted retry.',
  maximumModelRequestTimeoutMs: 120000, maximumEmbeddingRequestTimeoutMs: 120000, maximumRunDurationMs: 600000,
  supportedCompletionTransport: 'openai', maxRetries: 0, implicitRetries: false,
  materials: ['text', 'two-page PDF', 'DOCX'], teacherImageCount: 1, teacherMediaFiles: 4,
  textSlots: 2, selectedNativeActionKinds: 2,
  normalSchema: 'interactive_video_reading_text', nativeSchema: 'studio_interactive_video_reading_text',
  normalDraftMaterialScope: 'Two-page PDF; retain production source-reference limits.',
  nativeDraftMaterialScope: 'Selected text, two-page PDF and DOCX inventory.',
  preflightRetrieval: 'Each source format is queried separately with its exact owned material filter.',
  namespaceBaselineEvidence: 'output/h5p-ai-batch19/service-baseline-current.json',
  liveDatabasePrefix: 'create_live_interactive_video_', liveCollectionPrefix: 'create-live-interactive-video-',
  teacherNativeMetadataPolicy: 'Preserve the complete native root/child titles, metadata and asset attribution.',
  nativeScoringPolicy: 'Saved teacher questions and native Submit determine eligibility. No playback/scoring is executed by this supplement.',
  normalReplayEvidence: 'Durable production generator receipt replay must add zero model calls.',
  nativeReplayEvidence: 'A local execution cache alone does not prove durable chat acceptance.',
  mediaInspection: 'None: no image, audio or video bytes are submitted to the model.',
  existingRecordChecksumsVerified: false
});

export function getInteractiveVideoLivePlan({ normalOnly = false, nativeOnly = false } = {}) {
  assert(typeof normalOnly === 'boolean' && typeof nativeOnly === 'boolean' && !(normalOnly && nativeOnly), 'CONFLICTING_SCOPE_FLAGS');
  if (!normalOnly && !nativeOnly) return INTERACTIVE_VIDEO_LIVE_PLAN;
  return { ...INTERACTIVE_VIDEO_LIVE_PLAN, scopes: [normalOnly ? 'normal' : 'native'],
    maximumDraftCalls: 1, maximumReviewCalls: 1, maximumModelCalls: 2 };
}

export function createInteractiveVideoCallGate({ normalOnly = false, nativeOnly = false,
  requestTimeoutMs = INTERACTIVE_VIDEO_LIVE_PLAN.maximumModelRequestTimeoutMs,
  invoke, signal, ...options } = {}) {
  const plan = getInteractiveVideoLivePlan({ normalOnly, nativeOnly });
  assert(typeof invoke === 'function', 'COMPLETION_TRANSPORT_REQUIRED');
  assert(Number.isInteger(requestTimeoutMs) && requestTimeoutMs > 0
    && requestTimeoutMs <= plan.maximumModelRequestTimeoutMs, 'INVALID_MODEL_REQUEST_TIMEOUT');
  const gate = createMemoryCallGate({ ...options, invoke: async (request, onChunk) => {
    const deadline = new AbortController();
    const requestSignal = AbortSignal.any([signal, request.signal, deadline.signal].filter(Boolean));
    const timer = setTimeout(() => deadline.abort(Object.assign(new Error('Model request timed out.'),
      { code: 'MODEL_REQUEST_TIMEOUT' })), requestTimeoutMs);
    timer.unref();
    try {
      requestSignal.throwIfAborted();
      const result = await invoke({ ...request, signal: requestSignal, timeout: requestTimeoutMs, maxRetries: 0 }, onChunk);
      requestSignal.throwIfAborted();
      return result;
    } finally { clearTimeout(timer); }
  } });
  return { ...gate, complete: (scope, request, onChunk) => {
    assert(plan.scopes.includes(scope), 'MODEL_SCOPE_DISABLED');
    assert([scope === 'normal' ? plan.normalSchema : plan.nativeSchema, 'question_semantic_review']
      .includes(request?.jsonSchema?.name), 'MODEL_SCHEMA_NOT_APPROVED');
    assert(request.maxTokens === undefined || Number.isFinite(request.maxTokens) && request.maxTokens > 0, 'INVALID_MODEL_TOKEN_LIMIT');
    // Check both cancellation owners before reserving a paid phase. Keep the
    // caller signal intact until the transport wrapper combines it with the run.
    if (signal?.aborted) return Promise.reject(signal.reason);
    if (request.signal?.aborted) return Promise.reject(request.signal.reason);
    return gate.complete(scope, request, onChunk);
  } };
}

// Reuse the reviewed physical-request interceptor, retaining its strict sixteen
// requests, deadline, cancellation and zero SDK retries. It has no type-specific
// namespace authority. Resource cleanup belongs to the B19 allocation harness.
export const createInteractiveVideoEmbeddingGate = createImageMultipleHotspotQuestionEmbeddingGate;

export function interactiveVideoLiveDatabaseName(runId) {
  assert(typeof runId === 'string' && /^[a-f0-9]{32}$/.test(runId), 'INVALID_LIVE_RUN_ID');
  const name = `create_live_interactive_video_${runId}`;
  assert(Buffer.byteLength(name, 'utf8') === 62 && Buffer.byteLength(name, 'utf8') <= 63, 'INVALID_LIVE_DATABASE_LENGTH');
  return name;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    assert(args.length === new Set(args).size && args.every(arg => ['--plan', '--normal-only', '--native-only'].includes(arg)), 'UNKNOWN_ARGUMENT');
    process.stdout.write(`${JSON.stringify(getInteractiveVideoLivePlan({ normalOnly: args.includes('--normal-only'), nativeOnly: args.includes('--native-only') }), null, 2)}\n`);
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ code: /^[A-Z_]+$/.test(error?.code || '') ? error.code : 'PLAN_INVALID', paidCalls: 0 })}\n`);
    process.exitCode = 1;
  }
}
