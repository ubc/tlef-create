// Output-only candidate. This module neither reads .env nor starts services.
import { createMemoryCallGate } from './h5p-live-memory-smoke.mjs';
import { createImageMultipleHotspotQuestionEmbeddingGate } from './h5p-live-multiple-hotspots-smoke.mjs';

const assert = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
const definitions = Object.freeze({
  collage: { library: 'H5P.Collage 0.3.25', database: 'create_live_collage_', collection: 'create-live-collage-' },
  'image-slider': { library: 'H5P.ImageSlider 1.1.9', database: 'create_live_image_slider_', collection: 'create-live-image-slider-' }
});

export function getDescriptionLivePlan({ type, normalOnly = false, nativeOnly = false } = {}) {
  const definition = typeof type === 'string' && Object.hasOwn(definitions, type) ? definitions[type] : undefined;
  assert(definition && typeof normalOnly === 'boolean' && typeof nativeOnly === 'boolean' && !(normalOnly && nativeOnly), 'INVALID_DESCRIPTION_LIVE_PLAN');
  const scopes = normalOnly ? ['normal'] : nativeOnly ? ['native'] : ['normal', 'native'];
  return Object.freeze({ batch: 20, type, nativeLibrary: definition.library, defaultMode: 'plan-only',
    syntheticOnly: true, teachingPurpose: 'support', graded: false, scopes,
    maximumDraftCalls: scopes.length, maximumReviewCalls: scopes.length, maximumModelCalls: scopes.length * 2,
    maximumTokensPerCall: 4000, maximumEmbeddingCalls: 16,
    embeddingCallUnit: 'Physical SDK requests, including every batch and attempted retry.',
    maximumRequestTimeoutMs: 120000, maximumRunDurationMs: 600000, supportedCompletionTransport: 'openai',
    maxRetries: 0, implicitRetries: false,
    aggregateBothTypes: 'Separate fresh processes and allocations: at most eight model calls and32 physical embedding requests if both full scopes are explicitly executed.',
    materials: ['text', 'two-page PDF', 'DOCX'],
    normalSchema: type.replaceAll('-', '_') + '_descriptions',
    nativeSchema: 'studio_' + type.replaceAll('-', '_') + '_descriptions',
    normalMaterialScope: 'Two-page PDF; production source-reference bounds remain intact.',
    nativeMaterialScope: 'Selected text, two-page PDF and DOCX.',
    preflight: 'Independently parse, index and retrieve each material using its exact owner/material filter; reject foreign contradictory decoy.',
    liveDatabasePrefix: definition.database, liveCollectionPrefix: definition.collection,
    namespaceBaselineEvidence: 'output/h5p-ai-batch20/service-baseline-current.json',
    fixture: 'A real saved native template with teacher descriptions and local synthetic PNGs; no vision or generated media.',
    preservation: 'Full root/child metadata, titles, files, flags, layout, hidden clips and native IDs; exact plain no-op retains raw spelling.',
    normalReplay: 'Actual durable generator receipt replay must add zero model calls.',
    nativeReplay: 'Local harness cache is separate from durable application chat acceptance.',
    archive: 'Keep returned raw ZIP before checks, compare media bytes and protected params, project actual stored descriptions and use strict installed SDK PackageValidator.',
    noPlaybackClaim: true, noExternalCanvasDeploymentClaim: true, noOldRecordChecksumClaim: true
  });
}

export function descriptionLiveNamespace(type, runId) {
  assert(typeof type === 'string' && Object.hasOwn(definitions, type) && typeof runId === 'string' && /^[a-f0-9]{32}$/.test(runId), 'INVALID_DESCRIPTION_NAMESPACE');
  const database = definitions[type].database + runId;
  assert(Buffer.byteLength(database, 'utf8') <= 63, 'DESCRIPTION_DATABASE_TOO_LONG');
  return { database, collection: definitions[type].collection + runId, directory: `h5p-live-${type}-${runId}` };
}

export function createDescriptionCallGate({ type, normalOnly = false, nativeOnly = false,
  invoke, signal, requestTimeoutMs = 120000, ...options } = {}) {
  const plan = getDescriptionLivePlan({ type, normalOnly, nativeOnly });
  assert(typeof invoke === 'function' && Number.isInteger(requestTimeoutMs) && requestTimeoutMs > 0
    && requestTimeoutMs <= plan.maximumRequestTimeoutMs, 'INVALID_DESCRIPTION_TRANSPORT');
  const gate = createMemoryCallGate({ ...options, invoke: async (request, chunks) => {
    const timeout = new AbortController();
    const activeSignal = AbortSignal.any([signal, request.signal, timeout.signal].filter(Boolean));
    const timer = setTimeout(() => timeout.abort(Object.assign(new Error('Request timed out.'), { code: 'MODEL_REQUEST_TIMEOUT' })), requestTimeoutMs);
    timer.unref();
    try {
      activeSignal.throwIfAborted();
      const result = await invoke({ ...request, signal: activeSignal, timeout: requestTimeoutMs, maxRetries: 0 }, chunks);
      activeSignal.throwIfAborted();
      return result;
    } finally { clearTimeout(timer); }
  } });
  return { ...gate, complete: (scope, request, chunks) => {
    assert(plan.scopes.includes(scope), 'DESCRIPTION_SCOPE_DISABLED');
    assert([scope === 'normal' ? plan.normalSchema : plan.nativeSchema, 'question_semantic_review'].includes(request?.jsonSchema?.name), 'DESCRIPTION_SCHEMA_NOT_APPROVED');
    assert(request.maxTokens === undefined || Number.isFinite(request.maxTokens) && request.maxTokens > 0, 'INVALID_MODEL_TOKEN_LIMIT');
    if (signal?.aborted) return Promise.reject(signal.reason);
    if (request.signal?.aborted) return Promise.reject(request.signal.reason);
    return gate.complete(scope, request, chunks);
  } };
}

export const createDescriptionEmbeddingGate = createImageMultipleHotspotQuestionEmbeddingGate;
