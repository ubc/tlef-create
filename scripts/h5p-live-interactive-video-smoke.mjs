/** Offline by default. Root reviews the bounded call plan before --execute.
 * This service supplement does not exercise a browser, interpret images or execute native grading. */
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import PDFDocument from 'pdfkit';
import AdmZip from 'adm-zip';
import { interactiveVideoPackageFixture as teacherInteractiveVideoFixture }
  from '../routes/create/__tests__/fixtures/interactiveVideoPackageFixture.js';
import { createOwnedInteractiveVideoPackage } from './h5p-interactive-video-source-package.mjs';
import { InteractiveVideoOwnedTemplatePolicy, interactiveVideoNativeReviewContext }
  from '../routes/create/services/ownedMediaPolicies/interactiveVideoOwnedTemplatePolicy.js';
import { interactiveVideoPlainText } from '../routes/create/services/interactiveVideoActivityContracts.js';
import { assertVirtualTourCSSAssetClosure as assertInteractiveVideoCSSAssetClosure } from './h5p-virtual-tour-css-assets.mjs';
import { INTERACTIVE_VIDEO_LIVE_PLAN, getInteractiveVideoLivePlan, createInteractiveVideoCallGate,
  createInteractiveVideoEmbeddingGate, interactiveVideoLiveDatabaseName } from './h5p-live-interactive-video-plan.mjs';
export { INTERACTIVE_VIDEO_LIVE_PLAN, getInteractiveVideoLivePlan, createInteractiveVideoCallGate,
  createInteractiveVideoEmbeddingGate, interactiveVideoLiveDatabaseName };
import { getStudioCatalog } from '../routes/create/services/h5pStudioCatalog.js';
import { H5P_CORE_API } from '../routes/create/config/h5pRuntime.js';
import { memoryFileSha } from '../e2e/support/memoryGameFixtures.mjs';
import { createNativeExecutionCache, assertLocalQAURLs, normalizeImportedMemoryContentId,
  assertMemoryReferenceLineage, safeMemoryLiveError } from './h5p-live-memory-smoke.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hash = value => createHash('sha256').update(value).digest('hex');
const assert = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const equal = (left, right) => JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
export async function interactiveVideoOwnedFixture(options = {}) {
  assert(Object.keys(options).every(key => key === 'profile') && (!options.profile || options.profile === 'graded'), 'LIVE_FIXTURE_PROFILE_NOT_APPROVED');
  const fixture = teacherInteractiveVideoFixture({ profile: 'graded' });
  const childLibraries = new Set();
  const visit = value => {
    if (!value || typeof value !== 'object') return;
    if (typeof value.library === 'string') childLibraries.add(value.library);
    for (const [key, item] of Object.entries(value)) if (key !== 'metadata' && key !== 'copyright') visit(item);
  };
  visit(fixture.parameters);
  return { ...fixture, params: fixture.parameters, title: fixture.metadata.title, childLibraries: [...childLibraries],
    qualification: 'Synthetic teacher-authored two timed safety readings and existing one-point SCS, real local MP4/WebM/poster/WebVTT. No audiovisual inspection, time-alignment or teacher-key certification.' };
}
export { createOwnedInteractiveVideoPackage };

const interactions = parameters => parameters.interactiveVideo.assets.interactions;
const readingSlots = parameters => interactions(parameters).filter(item => item.action.library === 'H5P.Text 1.1')
  .map(item => ({ kind: 'body', value: item.action.params.text }));
export function assertInteractiveVideoCompletionTransport(config, complete) {
  // The installed Ollama completion path does not pass AbortSignal through to
  // its transport. This bounded supplement requires the proven SDK path.
  assert(config?.provider === 'openai', 'COMPLETION_TRANSPORT_UNSUPPORTED');
  assert(typeof complete === 'function' && /maxRetries\s*:\s*0/.test(String(complete)), 'SDK_AUTOMATIC_RETRIES_NOT_DISABLED');
}
export async function runInteractiveVideoNativeScope({ normalOnly = false, execute, requestId, signature, work, gate } = {}) {
  if (normalOnly) return { notExecuted: true, applicationReplayVerified: false };
  let result, failure;
  try { result = await execute(requestId, signature, work); }
  catch (error) { failure = error; result = { success: false, ...safeMemoryLiveError(error) }; }
  const callsBeforeReplay = gate.total();
  try { await execute(requestId, signature, work); assert(!failure, 'FAILED_NATIVE_LOCAL_REPLAY_CHANGED'); }
  catch (error) { assert(failure, 'COMPLETED_NATIVE_LOCAL_REPLAY_FAILED'); result.replayFailure = safeMemoryLiveError(error); }
  assert(gate.total() === callsBeforeReplay, 'NATIVE_LOCAL_REPLAY_BOUGHT_MODEL_CALL');
  return { ...result, localReplayModelCallsAdded: 0, applicationReplayVerified: false };
}
export const syntheticSources = Object.freeze({
  text: 'INTERACTIVEVIDEOLIVETEXTONLY\nSafety inspections reduce risks. Reporting hazards protects workers. These are written workplace-safety relationships, not inferred features of the teacher video or captions.',
  pdf: [
    'INTERACTIVEVIDEOLIVEPDFPAGEONE\nSafety inspections reduce risks. Recall this written relationship in the existing teacher inspection reading. Do not infer a new audiovisual fact, timestamp or question key.',
    'INTERACTIVEVIDEOLIVEPDFPAGETWO\nReporting hazards protects workers. Recall this written relationship in the existing teacher reporting reading. The teacher video, timed interactions, questions and answers remain unchanged.'
  ],
  docx: 'INTERACTIVEVIDEOLIVEDOCXONLY\nSafety inspections reduce risks, and reporting hazards protects workers. Preserve the original teacher timed safety readings, video, caption tracks and question key. The written relationships are reading context, not new automatically scored answers.'
});
const objective = 'Recall selected written workplace-safety relationships in the original teacher timed reading topics.';
export const interactiveVideoLiveInstruction = 'Revise both existing timed Text reading bodies using the selected written course facts. Preserve the ORIGINAL TEACHER READING TOPICS and written context before meeting the recall objective. Keep the inspection relationship in the first reading: safety inspections reduce risks. Keep the reporting relationship in the second reading: reporting hazards protects workers. Invite reading or recall without creating a new scored answer. New text is plain multiline, at most2000 UTF-16 characters per body and12000 across all reading. Retain every interaction, type, timing, pause, position, route, title, ID, teacher question, answer, feedback, submission setting, media file and full metadata/licenses. Do not inspect images. Do not listen to audio. Do not watch or transcribe video. Do not change the teacher targets. Do not create timed interactions. Do not change questions or answers. Do not change feedback, files, metadata, title or settings.';
const instruction = interactiveVideoLiveInstruction;
export function buildInteractiveVideoLiveReviewContext({ library, parameters, metadata, learningObjectives = [objective] } = {}) {
  assert(library === 'H5P.InteractiveVideo 1.28', 'NATIVE_REVIEW_LIBRARY_CHANGED');
  return JSON.stringify({ workflowContext: { stage: 'native_revision_candidate_review',
    reviewTask: 'Evaluate the candidate against the latest revision request and all retained teaching, data, answer, feedback and evidence constraints. Do not require the activity parameters to contain another planning card.' },
    ...interactiveVideoNativeReviewContext({ library, parameters, metadata }), learningObjectives });
}
export function validateInteractiveVideoLiveBaseline(value) {
  assert(value?.batch === 19 && value.readOnly === true && value.freshProbe === true && value.collectionCount === 54 && value.databaseCount === 3
    && value.twoCollectionSnapshotsIdentical === true && value.apiPortClosed === true && value.frontendPortClosed === true
    && [value.collectionNameHashes, value.databaseNameHashes].every((hashes, index) => Array.isArray(hashes)
      && hashes.length === (index === 0 ? 54 : 3) && new Set(hashes).size === hashes.length
      && hashes.every(item => typeof item === 'string' && /^[a-f0-9]{64}$/.test(item))), 'INVALID_BATCH19_LIVE_BASELINE');
  return value;
}
export function assertInteractiveVideoLiveSnapshot(names, hashes, lane) {
  assert(['VECTOR', 'DATABASE'].includes(lane), 'INVALID_NAMESPACE_SNAPSHOT_LANE');
  assert(Array.isArray(names) && names.every(name => typeof name === 'string' && name.length > 0)
    && new Set(names).size === names.length && equal(names.map(hash).sort(), [...hashes].sort()), `${lane}_BASELINE_SNAPSHOT_CHANGED`);
}
export function buildInteractiveVideoPinInput({ owner, quizId, contentId, requestId } = {}) {
  const scope = { owner: String(owner || ''), quizId: String(quizId || '') };
  assert(/^[a-f\d]{24}$/i.test(scope.owner) && /^[a-f\d]{24}$/i.test(scope.quizId), 'PIN_SCOPE_INVALID');
  assert(typeof requestId === 'string' && /^[\w-]{16,80}$/.test(requestId), 'PIN_REQUEST_ID_INVALID');
  return { ...scope, contentId: normalizeImportedMemoryContentId(contentId), requestId, type: 'interactive-video' };
}
export async function assertInteractiveVideoAppPortsClosed({ probe = port => new Promise((resolve, reject) => {
  const socket = net.createConnection({ host: '127.0.0.1', port });
  socket.once('connect', () => { socket.destroy(); resolve(false); });
  socket.once('error', error => { socket.destroy(); error.code === 'ECONNREFUSED' ? resolve(true) : reject(error); });
  socket.setTimeout(1500, () => { socket.destroy(); reject(Object.assign(new Error('Port state unavailable.'), { code: 'APP_PORT_STATE_UNAVAILABLE' })); });
}) } = {}) {
  assert((await probe(8051)) === true && (await probe(8092)) === true, 'APPLICATION_PORTS_NOT_CLOSED');
}

// Ownership proof remains specific to this new harness; other live QA prefixes
// cannot qualify for deletion. Snapshots audit all remaining names, never repair them.
export async function cleanupInteractiveVideoLiveResources({ runId, namespace, collection, connected, freshDatabase, freshCollection,
  vectorPreflightVerified, uploadsAllocated, uploads, initialCollections = [], initialDatabaseNames = [] },
{ db, qrequest, disconnect = async () => {}, remove = filename => fs.rm(filename, { recursive: true, force: true }),
  readAllocation = filename => fs.readFile(path.join(filename, '_liveqa_owner.json'), 'utf8').then(JSON.parse), temporaryDirectory = os.tmpdir() } = {}) {
  const cleanup = {}; let finalNameHashes, finalDatabaseNameHashes;
  const validRun = typeof runId === 'string' && /^[a-f0-9]{32}$/.test(runId), expected = { runId, namespace, collection, type: 'interactive-video', syntheticOnly: true };
  if (connected && freshDatabase) try {
    assert(validRun && namespace === interactiveVideoLiveDatabaseName(runId) && db.databaseName === namespace
      && !initialDatabaseNames.includes(namespace) && equal(await db.collection('_liveqa_owner').findOne({ _id: runId }),
        { _id: runId, ...expected }), 'DATABASE_OWNERSHIP_SENTINEL_MISSING');
    await db.dropDatabase(); cleanup.mongoDatabaseDropped = true;
    const names = (await db.admin().listDatabases()).databases.map(value => value.name).sort();
    finalDatabaseNameHashes = names.map(hash); cleanup.databaseSnapshotUnchanged = equal(names, [...initialDatabaseNames].sort());
    cleanup.databaseSnapshotAddedCount = names.filter(name => !initialDatabaseNames.includes(name)).length;
    cleanup.databaseSnapshotRemovedCount = initialDatabaseNames.filter(name => !names.includes(name)).length;
    assert(cleanup.databaseSnapshotUnchanged, 'DATABASE_SNAPSHOT_CHANGED');
  } catch (error) { cleanup.mongoError = safeMemoryLiveError(error); }
  if (freshCollection) try {
    assert(validRun && collection === `create-live-interactive-video-${runId}` && vectorPreflightVerified === true
      && !initialCollections.includes(collection) && uploadsAllocated && uploads
      && equal(await readAllocation(uploads), expected), 'COLLECTION_SCOPE_INVALID');
    const existing = await qrequest(`/collections/${collection}`);
    assert(existing.ok || existing.status === 404, 'COLLECTION_STATE_UNAVAILABLE');
    if (existing.ok) assert((await qrequest(`/collections/${collection}`, { method: 'DELETE' })).ok, 'COLLECTION_CLEANUP_FAILED');
    cleanup.vectorCollectionDropped = (await qrequest(`/collections/${collection}`)).status === 404;
    assert(cleanup.vectorCollectionDropped, 'COLLECTION_CLEANUP_FAILED');
    const final = await qrequest('/collections'); assert(final.ok, 'COLLECTION_FINAL_AUDIT_FAILED');
    const names = (await final.json()).result.collections.map(value => value.name).sort();
    finalNameHashes = names.map(hash); cleanup.collectionSnapshotUnchanged = equal(names, [...initialCollections].sort());
    cleanup.snapshotAddedCount = names.filter(name => !initialCollections.includes(name)).length;
    cleanup.snapshotRemovedCount = initialCollections.filter(name => !names.includes(name)).length;
    assert(cleanup.collectionSnapshotUnchanged, 'COLLECTION_SNAPSHOT_CHANGED');
  } catch (error) { cleanup.vectorError = safeMemoryLiveError(error); }
  if (connected) try { await disconnect(); } catch (error) { cleanup.disconnectError = safeMemoryLiveError(error); }
  if (uploads && uploadsAllocated) try {
    assert(validRun && path.dirname(uploads) === path.resolve(temporaryDirectory)
      && new RegExp(`^create-live-interactive-video-${runId}-[A-Za-z0-9]{6}$`).test(path.basename(uploads))
      && equal(await readAllocation(uploads), expected), 'UPLOAD_CLEANUP_SCOPE_INVALID');
    await remove(uploads); cleanup.allocatedUploadsAndPrivateMediaRemoved = true;
  } catch (error) { cleanup.uploadError = safeMemoryLiveError(error); }
  return { cleanup, finalNameHashes, finalDatabaseNameHashes };
}
export function validateInteractiveVideoSourceReferences(references, materials, { finiteScores = false } = {}) {
  const byId = new Map(materials.map(material => [String(material._id), material]));
  assert(Array.isArray(references) && references.length > 0, 'SOURCE_REFERENCES_EMPTY');
  for (const reference of references) {
    const source = byId.get(String(reference.materialId));
    assert(source && reference.materialName === source.name && reference.sourceFile === source.originalFileName
      && Number.isInteger(reference.chunkIndex) && reference.chunkIndex >= 0 && reference.excerpt
      && !reference.excerpt.includes('SECRETDECOY'), 'SOURCE_METADATA_OR_SCOPE_LOST');
    if (finiteScores) assert(Number.isFinite(reference.relevanceScore), 'SOURCE_RELEVANCE_SCORE_LOST');
    if (source.type === 'pdf') assert([1, 2].includes(reference.pageNumber)
      && reference.pageStart === reference.pageNumber && reference.pageEnd === reference.pageNumber
      && reference.excerpt.includes(reference.pageNumber === 1 ? 'INTERACTIVEVIDEOLIVEPDFPAGEONE' : 'INTERACTIVEVIDEOLIVEPDFPAGETWO'), 'PDF_REFERENCE_PAGES_LOST');
    else assert(reference.pageNumber === undefined && reference.pageStart === undefined && reference.pageEnd === undefined, 'BOGUS_DOCUMENT_PAGES');
  }
  assert(equal([...new Set(references.map(reference => String(reference.materialId)))].sort(), [...byId.keys()].sort()), 'SELECTED_MATERIAL_REFERENCE_MISSING');
  if (materials.some(material => material.type === 'pdf')) assert(equal([...new Set(references.filter(reference => byId.get(String(reference.materialId)).type === 'pdf').map(reference => reference.pageNumber))].sort(), [1, 2]), 'PDF_BOTH_PAGES_REQUIRED');
}
const assertGroundedDescriptions = descriptions => {
  assert(Array.isArray(descriptions) && descriptions.length === 2, 'READING_SLOT_COUNT_CHANGED');
  // Recognize only inflections of this fixture's two written relationships.
  // These word families are a grounding signal, not a semantic verdict; the
  // independent six-verdict review remains mandatory and every false is fatal.
  const relationships = [
    [/\b(?:inspect(?:s|ed|ing)?|inspections?)\b/u, /\b(?:reduc(?:e[sd]?|ing)|reductions?)\b/u, /\brisks?\b/u],
    [/\breport(?:s|ed|ing)?\b/u, /\bhazards?\b/u, /\b(?:protect(?:s|ed|ing)?|protections?)\b/u, /\bworkers?\b/u]
  ];
  for (const [index, value] of descriptions.entries()) {
    assert(typeof value === 'string' && value.length > 0 && value.length <= 2000
      && value.normalize('NFC').length <= 2000 && Buffer.from(value, 'utf8').toString('utf8') === value
      && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)
      && !/<\/?[a-z!][^>]*>/iu.test(value) && !/(?:https?:|ftp:|www\.|javascript:|data:|file:|blob:)/iu.test(value), 'NATIVE_READING_INVALID');
    const text = value.toLowerCase();
    // Keep each of the two teacher readings on its original written topic.
    // Do not require an unrelated relationship in both slots; semantic review
    // remains independent and every returned negative dimension is fatal.
    const patterns = relationships[index];
    assert(patterns.every(pattern => pattern.test(text))
      && !text.includes('secretdecoy'), 'SOURCE_ONLY_DESCRIPTION_TERMS_MISSING');
  }
  const combined = descriptions.join('\n').toLowerCase();
  assert(relationships.flat().every(pattern => pattern.test(combined)),
    'SOURCE_ONLY_DESCRIPTION_TERMS_MISSING');
  assert(descriptions.reduce((sum, text) => sum + text.length, 0) <= 12000, 'READING_AGGREGATE_LIMIT');
};
export function assertInteractiveVideoNativeReadingGrounded(parameters) {
  // Generated native parameters legitimately have Lumi ../content/id paths.
  // This scalar check reads only selected text; owned source/media admission
  // and full protected ZIP comparisons remain independent and strict.
  assertGroundedDescriptions(readingSlots(parameters).map(slot => interactiveVideoPlainText(slot.value)));
}
function semanticMedia(parameters) {
  const records = [], libraries = getStudioCatalog().libraries;
  const walk = (field, value, identity = ['params'], rootGroup = false) => {
    if (value == null) return;
    if (['image', 'audio', 'video', 'file'].includes(field.type)) {
      (Array.isArray(value) ? value : [value]).forEach((file, index) => records.push({ field: [...identity, ...(Array.isArray(value) ? [index] : [])], file }));
    } else if (field.type === 'group') {
      if (!rootGroup && field.fields?.length === 1 && !field.isSubContent) walk(field.fields[0], value, identity);
      else for (const child of field.fields || []) walk(child, value[child.name], [...identity, child.name]);
    } else if (field.type === 'list' && Array.isArray(value)) value.forEach((item, index) => walk(field.field, item, [...identity, index]));
    else if (field.type === 'library') {
      assert(libraries.has(value.library), 'MEDIA_CHILD_LIBRARY_UNKNOWN');
      walk({ type: 'group', fields: libraries.get(value.library).semantics }, value.params, [...identity, 'params'], true);
    }
  };
  walk({ type: 'group', fields: libraries.get('H5P.InteractiveVideo 1.28').semantics }, parameters, ['params'], true);
  return records;
}
export function protectedInteractiveVideoParameters(parameters) {
  const copy = InteractiveVideoOwnedTemplatePolicy.stripProtected(parameters);
  for (const record of semanticMedia(copy)) record.file.path = 'OWNED_MEDIA_PATH';
  return copy;
}
export function assertOwnedInteractiveVideoArchive(buffer, source, { reviewedParameters = source.params,
  nativeReading = false, requireGroundedReading = false, expectedEnvelopeTitle = source.metadata.title } = {}) {
  const zip = new AdmZip(buffer), manifest = JSON.parse(zip.readAsText('h5p.json'));
  const entries = zip.getEntries().filter(entry => !entry.isDirectory).map(entry => entry.entryName);
  assert(entries.length === new Set(entries).size && entries.every(filename => !filename.startsWith('/')
    && !filename.includes('\\') && !filename.split('/').some(part => part === '..' || part === '.')), 'ARCHIVE_ENTRY_PATH_INVALID');
  assert(manifest.mainLibrary === 'H5P.InteractiveVideo', 'ARCHIVE_LIBRARY_CHANGED');
  assert(Array.isArray(manifest.preloadedDependencies), 'ARCHIVE_VERSION_CHANGED');
  const roots = manifest.preloadedDependencies.filter(entry => entry.machineName === 'H5P.InteractiveVideo');
  assert(roots.length === 1 && Number(roots[0].majorVersion) === 1 && Number(roots[0].minorVersion) === 28, 'ARCHIVE_VERSION_CHANGED');
  assert(JSON.parse(zip.readAsText('H5P.InteractiveVideo-1.28/library.json')).patchVersion === 37, 'ARCHIVE_PATCH_CHANGED');
  assert(expectedEnvelopeTitle === source.metadata.title, 'TEACHER_NATIVE_TITLE_CHANGED');
  const structuralFields = new Set(['mainLibrary', 'language', 'embedTypes', 'preloadedDependencies', 'editorDependencies', 'dynamicDependencies']);
  for (const field of new Set([...Object.keys(source.metadata), ...Object.keys(manifest), 'title', 'extraTitle'])) {
    if (!Object.hasOwn(source.metadata, field) && structuralFields.has(field)) continue;
    assert(Object.hasOwn(manifest, field) === Object.hasOwn(source.metadata, field)
      && equal(manifest[field], source.metadata[field]), 'TEACHER_METADATA_CHANGED');
  }
  const parameters = JSON.parse(zip.readAsText('content/content.json'));
  InteractiveVideoOwnedTemplatePolicy.validateSource({ library: source.library, parameters, metadata: source.metadata }, getStudioCatalog().libraries);
  assert(equal(protectedInteractiveVideoParameters(parameters), protectedInteractiveVideoParameters(source.params)), 'TEACHER_PARAMETERS_CHANGED');
  const slots = readingSlots(parameters), reviewed = readingSlots(reviewedParameters);
  assert(slots.length === 2 && reviewed.length === 2 && slots.every((slot, index) => slot.kind === reviewed[index].kind
    && slot.value === reviewed[index].value), 'REVIEWED_READING_CHANGED');
  const readingText = slots.map(slot => interactiveVideoPlainText(slot.value));
  if (requireGroundedReading) assertGroundedDescriptions(readingText);
  const files = semanticMedia(parameters), originals = semanticMedia(source.params), paths = [];
  assert(files.length === originals.length, 'ARCHIVE_MEDIA_COUNT_CHANGED');
  files.forEach((record, index) => {
    const original = originals[index], file = record.file;
    assert(equal(record.field, original.field), 'ARCHIVE_MEDIA_ASSOCIATION_CHANGED');
    const entry = zip.getEntry(`content/${file.path}`), expected = source.files.get(original.file.path);
    assert(entry && expected && memoryFileSha(entry.getData()) === memoryFileSha(expected), 'ARCHIVE_MEDIA_ASSOCIATION_OR_BYTES_CHANGED');
    paths.push(`content/${file.path}`);
  });
  // Lumi promotes every pasted ../content reference independently. Its owned
  // aliases may split a shared source file; semantic association and bytes,
  // not deduplication topology, define preservation.
  const sourceMediaHashes = [...new Set(originals.map(record => memoryFileSha(source.files.get(record.file.path))))].sort();
  const uniqueMediaHashes = [...new Set(paths.map(filename => memoryFileSha(zip.readFile(filename))))].sort();
  assert(originals.length === 4 && sourceMediaHashes.length === 4
    && equal(uniqueMediaHashes, sourceMediaHashes), 'ARCHIVE_MEDIA_BYTE_IDENTITIES_CHANGED');
  assert(equal(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort(),
    ['content/content.json', ...new Set(paths)].sort()), 'ARCHIVE_MEDIA_CLOSURE_CHANGED');
  let declaredAssetChecks = 0, cssLocalAssetChecks = 0;
  const runtimeAssetSHA256 = {}, cssAssetSHA256 = {}, seen = new Set(), queue = [...manifest.preloadedDependencies];
  while (queue.length) {
    const dep = queue.shift(), folder = `${dep.machineName}-${Number(dep.majorVersion)}.${Number(dep.minorVersion)}`;
    assert(/^[A-Za-z0-9_.-]+-\d+\.\d+$/.test(folder), 'ARCHIVE_DEPENDENCY_INVALID');
    if (seen.has(folder)) continue; seen.add(folder);
    const descriptorEntry = zip.getEntry(`${folder}/library.json`); assert(descriptorEntry, 'ARCHIVE_LIBRARY_DESCRIPTOR_MISSING');
    const descriptor = JSON.parse(descriptorEntry.getData().toString('utf8'));
    assert(hash(descriptorEntry.getData()) === hash(readFileSync(path.join(root, 'routes/create/h5p-libs', folder, 'library.json'))), 'ARCHIVE_LIBRARY_DESCRIPTOR_CHANGED');
    assert(descriptor.machineName === dep.machineName && Number(descriptor.majorVersion) === Number(dep.majorVersion)
      && Number(descriptor.minorVersion) === Number(dep.minorVersion), 'ARCHIVE_DEPENDENCY_VERSION_CHANGED');
    for (const asset of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])]) {
      assert(typeof asset.path === 'string' && !asset.path.startsWith('/') && !asset.path.split('/').some(part => part === '..' || part === '.'), 'ARCHIVE_DECLARED_ASSET_PATH_INVALID');
      const entry = zip.getEntry(`${folder}/${asset.path}`); assert(entry && entry.getData().length > 0, 'ARCHIVE_DECLARED_ASSET_MISSING'); declaredAssetChecks++;
      assert(memoryFileSha(entry.getData()) === memoryFileSha(readFileSync(path.join(root, 'routes/create/h5p-libs', folder, asset.path))), 'ARCHIVE_RUNTIME_BYTES_CHANGED');
      runtimeAssetSHA256[`${folder}/${asset.path}`] = memoryFileSha(entry.getData());
      if ((descriptor.preloadedCss || []).includes(asset)) {
        const closure = assertInteractiveVideoCSSAssetClosure({ folder, cssPath: asset.path, cssBuffer: entry.getData(),
          readArchiveFile: filename => zip.readFile(filename),
          readCurrentFile: filename => readFileSync(path.join(root, 'routes/create/h5p-libs', filename)) });
        cssLocalAssetChecks += closure.cssLocalAssetChecks;
        Object.assign(cssAssetSHA256, closure.cssAssetSHA256);
      }
    }
    queue.push(...(descriptor.preloadedDependencies || []));
  }
  assert(declaredAssetChecks > 0, 'ARCHIVE_DECLARED_ASSET_CLOSURE_EMPTY');
  const selected = new Set(interactions(source.params).map(item => item.action.library));
  assert(selected.size === 2 && [...selected].every(library => seen.has(library.replace(' ', '-'))), 'SELECTED_ACTION_LIBRARY_CLOSURE_MISSING');
  return { interactionCount: interactions(parameters).length, readingSlots: slots.map((slot, index) => ({ kind: slot.kind, nativeHTML: slot.value, plainText: readingText[index] })),
    selectedActionKinds: selected.size, mediaReferences: paths.length, files: new Set(paths).size,
    sourceFiles: new Set(originals.map(record => record.file.path)).size, uniqueMediaByteIdentities: uniqueMediaHashes.length,
    mediaAliasTopologyPreserved: new Set(paths).size === new Set(originals.map(record => record.file.path)).size,
    mediaHashes: [...new Set(paths)].map(filename => memoryFileSha(zip.readFile(filename))), declaredAssetChecks, runtimeAssetSHA256,
    cssLocalAssetChecks, cssAssetSHA256,
    reviewedReadingVerified: true, scoringMode: 'source-native', runtimeScoringExecuted: false,
    nativeScoringPolicy: INTERACTIVE_VIDEO_LIVE_PLAN.nativeScoringPolicy, learnerMediaPlaybackExecuted: false,
    teacherMediaAndChildKeyCertified: false, structuralManifestDerived: true };
}

const xml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export async function writeInteractiveVideoSyntheticFiles(uploads) {
  const pdfPath = path.join(uploads, 'interactive-video-glossary.pdf'), pdf = new PDFDocument({ margin: 50 }), chunks = [];
  const done = new Promise((resolve, reject) => { pdf.on('data', chunk => chunks.push(chunk)); pdf.on('end', resolve); pdf.on('error', reject); });
  pdf.font('Helvetica').fontSize(12).text(syntheticSources.pdf[0]); pdf.addPage().text(syntheticSources.pdf[1]); pdf.end();
  await done; await fs.writeFile(pdfPath, Buffer.concat(chunks));
  const docx = new AdmZip();
  docx.addFile('[Content_Types].xml', Buffer.from('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'));
  docx.addFile('_rels/.rels', Buffer.from('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'));
  docx.addFile('word/document.xml', Buffer.from(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${syntheticSources.docx.split('\n').map(line => `<w:p><w:r><w:t xml:space="preserve">${xml(line)}</w:t></w:r></w:p>`).join('')}<w:sectPr/></w:body></w:document>`));
  const docxPath = path.join(uploads, 'interactive-video-glossary.docx'); await fs.writeFile(docxPath, docx.toBuffer()); return { pdfPath, docxPath };
}

// Canonical generated paragraph/BR text and admitted source markup retain the reviewed body exactly.
export function expectedInteractiveVideoLumiSaveFixture(fixture) {
  return { ...fixture, params: structuredClone(fixture.params), metadata: structuredClone(fixture.metadata) };
}

export async function validateInteractiveVideoPackageBuffer(buffer, { temporaryDirectory = os.tmpdir() } = {}) {
  assert(Buffer.isBuffer(buffer) && buffer.length > 0, 'PACKAGE_VALIDATION_INPUT_INVALID');
  const zip = new AdmZip(buffer);
  assert(zip.getEntries().every(entry => !entry.entryName.startsWith('/')
    && !entry.entryName.includes('\\') && !entry.entryName.split('/').some(part => part === '..' || part === '.')), 'ARCHIVE_ENTRY_PATH_INVALID');
  const require = createRequire(import.meta.url), { H5PConfig } = require('@lumieducation/h5p-server');
  const PackageValidator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
  const config = new H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
  const allocated = await fs.mkdtemp(path.join(temporaryDirectory, 'interactive-video-package-validate-'));
  try {
    zip.extractAllTo(allocated, true);
    assert(await new PackageValidator(config, { libraryExists: async () => false }).validateExtractedPackage(allocated, true, true, false), 'PACKAGE_VALIDATION_FAILED');
    return { installedLumiPackageValidator: true };
  } finally { await fs.rm(allocated, { recursive: true, force: true }); }
}

export async function persistAndValidateInteractiveVideoNativeArchive({ buffer, source, reviewedParameters = source?.params,
  requireGroundedReading = false, writeArchive,
  validateArchive = assertOwnedInteractiveVideoArchive } = {}) {
  assert(Buffer.isBuffer(buffer) && buffer.length > 0 && typeof writeArchive === 'function', 'NATIVE_ARCHIVE_INPUT_INVALID');
  // A failed metadata, media or asset check must leave the original returned
  // archive available for diagnosis rather than hide the provider/save result.
  await writeArchive(buffer);
  return validateArchive(buffer, expectedInteractiveVideoLumiSaveFixture(source),
    { reviewedParameters, nativeReading: true, requireGroundedReading });
}

let liveRunStarted = false;
export async function runInteractiveVideoLiveSmoke({ localMongo = false, normalOnly = false, nativeOnly = false } = {}) {
  const plan = getInteractiveVideoLivePlan({ normalOnly, nativeOnly });
  const baseline = validateInteractiveVideoLiveBaseline(JSON.parse(await fs.readFile(path.join(root, plan.namespaceBaselineEvidence), 'utf8')));
  await assertInteractiveVideoAppPortsClosed();
  assert(!liveRunStarted, 'LIVE_RUN_REQUIRES_FRESH_PROCESS'); liveRunStarted = true;
  // Only this explicit entry point reads .env or imports live services.
  const { default: dotenv } = await import('dotenv');
  dotenv.config({ path: path.join(root, '.env'), quiet: true });
  const emit = process.stdout.write.bind(process.stdout), originalCwd = process.cwd();
  const originalOut = process.stdout.write, originalErr = process.stderr.write;
  const originalConsole = Object.fromEntries(['log', 'info', 'debug', 'warn', 'error'].map(key => [key, console[key]]));
  Object.keys(originalConsole).forEach(key => { console[key] = () => {}; }); process.stdout.write = () => true; process.stderr.write = () => true;
  const runId = randomUUID().replaceAll('-', ''), namespace = interactiveVideoLiveDatabaseName(runId), collection = `create-live-interactive-video-${runId}`;
  const output = path.join(root, 'output', `h5p-live-interactive-video-${runId}`);
  const report = { runId, plan, baselineEvidence: plan.namespaceBaselineEvidence, syntheticOnly: true, implicitRetries: false, success: false,
    materials: [], normal: nativeOnly ? { notExecuted: true, applicationReplayVerified: false } : {},
    native: normalOnly ? { notExecuted: true, applicationReplayVerified: false } : {}, checks: {}, cleanup: {} };
  const controller = new AbortController(), interrupt = () => controller.abort(Object.assign(new Error('Interrupted.'), { code: 'LIVE_QA_INTERRUPTED' }));
  process.once('SIGTERM', interrupt); process.once('SIGINT', interrupt);
  const timeout = setTimeout(interrupt, plan.maximumRunDurationMs); timeout.unref();
  const write = (filename, value) => fs.writeFile(path.join(output, filename), JSON.stringify(value, null, 2));
  const progress = value => emit(`${JSON.stringify({ stage: value })}\n`);
  let stage = 'preflight', uploads, outputAllocated = false, connected = false, freshDatabase = false, freshCollection = false, initialCollections = [], initialDatabaseNames = [], vectorPreflightVerified = false, uploadsAllocated = false, mongoose, qrequest, gate, embeddingGate, embeddingCalls = 0;
  const app = relative => import(new URL(`../routes/create/${relative}`, import.meta.url));
  try {
    await fs.mkdir(path.dirname(output), { recursive: true }); await fs.mkdir(output); outputAllocated = true;
    const mongo = localMongo ? 'mongodb://127.0.0.1:27017/unused-live-qa' : process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tlef-create';
    const qdrant = process.env.QDRANT_URL || 'http://localhost:6333'; assertLocalQAURLs(mongo, qdrant);
    const headers = process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {};
    qrequest = (suffix, options = {}) => fetch(new URL(suffix, qdrant), { ...options, headers: { ...headers, ...options.headers }, signal: AbortSignal.timeout(15000) });
    uploads = await fs.mkdtemp(path.join(os.tmpdir(), `create-live-interactive-video-${runId}-`)); uploadsAllocated = true;
    await fs.writeFile(path.join(uploads, '_liveqa_owner.json'), JSON.stringify({ runId, namespace, collection, type: 'interactive-video', syntheticOnly: true }));
    const runtime = path.join(uploads, 'h5p-runtime'); await fs.mkdir(runtime, { recursive: true });
    await write('allocation-receipt.json', { runId, namespace, collection, allocatedRoot: uploads, syntheticOnly: true, plan });
    const listed = await qrequest('/collections'); assert(listed.ok, 'VECTOR_DATABASE_UNAVAILABLE');
    initialCollections = (await listed.json()).result.collections.map(item => item.name).sort();
    report.collectionSnapshot = { initialNameHashes: initialCollections.map(hash) };
    assertInteractiveVideoLiveSnapshot(initialCollections, baseline.collectionNameHashes, 'VECTOR');
    assert(!initialCollections.includes(collection) && (await qrequest(`/collections/${collection}`)).status === 404, 'COLLECTION_ALREADY_EXISTS'); freshCollection = true; vectorPreflightVerified = true;
    process.env.EMBEDDINGS_COLLECTION_NAME = collection; process.env.UPLOAD_DIR = uploads; process.env.H5P_STORAGE_ROOT = runtime;
    // Importing a live boundary cannot initialize an unrelated default vector
    // collection. Initialize only after this exact allocation is established.
    process.env.RAG_SKIP_AUTO_INIT = 'true';
    const databaseURL = new URL(mongo); databaseURL.pathname = `/${namespace}`; process.env.MONGODB_URI = databaseURL.toString();
    mongoose = (await import('mongoose')).default;
    await mongoose.connect(process.env.MONGODB_URI, { dbName: namespace, serverSelectionTimeoutMS: 10000, autoCreate: false, autoIndex: false }); connected = true;
    initialDatabaseNames = (await mongoose.connection.db.admin().listDatabases()).databases.map(value => value.name).sort();
    report.databaseSnapshot = { initialNameHashes: initialDatabaseNames.map(hash) };
    assertInteractiveVideoLiveSnapshot(initialDatabaseNames, baseline.databaseNameHashes, 'DATABASE');
    assert(!initialDatabaseNames.includes(namespace), 'DATABASE_ALREADY_EXISTS'); freshDatabase = true;
    await mongoose.connection.db.collection('_liveqa_owner').insertOne({ _id: runId, runId, namespace, collection, type: 'interactive-video', syntheticOnly: true });
    process.chdir(root); const fixture = await interactiveVideoOwnedFixture(); const packageBytes = await createOwnedInteractiveVideoPackage(fixture, { temporaryDirectory: uploads }); process.chdir(uploads);
    const [{ default: Material }, { default: User }, { default: Folder }, { default: Quiz }, { default: Question }, { default: Content },
      { default: Receipt }, { default: rag }, { default: llm }, streaming, planning, nativeAI, review, exports, media, lumi, editorService, normalGenerator, usage] = await Promise.all([
      app('models/Material.js'), app('models/User.js'), app('models/Folder.js'), app('models/Quiz.js'), app('models/Question.js'), app('models/H5PContent.js'),
      app('models/H5PMediaGenerationReceipt.js'), app('services/ragService.js'), app('services/llmService.js'), app('services/questionStreamingService.js'),
      app('services/studioAssistantPlanning.js'), app('services/h5pStudioAIService.js'), app('services/questionSemanticReview.js'), app('services/h5pExportService.js'),
      app('services/h5pMediaVersionService.js'), app('services/lumiService.js'), app('services/h5pEditorService.js'), app('services/memoryGameGenerationService.js'), app('utils/openAIRequestUtils.js')
    ]);
    const { resolveEmbeddingConfig } = await app('config/embeddingConfig.js');
    assert(resolveEmbeddingConfig().provider === 'openai', 'EMBEDDING_TRANSPORT_UNSUPPORTED');
    await rag.initialize();
    assert(rag.isInitialized && rag.embeddings && rag.ragModule, 'RAG_INITIALIZATION_FAILED');
    assert(rag.embeddingConfig?.provider === 'openai', 'EMBEDDING_TRANSPORT_UNSUPPORTED');
    embeddingGate = createInteractiveVideoEmbeddingGate({ embed: rag.embeddings.embed.bind(rag.embeddings),
      client: rag.embeddings.client, signal: controller.signal });
    rag.embeddings.embed = embeddingGate.embed;
    report.checks.embeddingTransportRetriesDisabled = rag.embeddings.client.maxRetries === 0;
    report.checks.embeddingBudgetCountsPhysicalRequests = true;
    const user = await User.create({ cwlId: `live-interactive-video-${runId}`, password: 'unused-synthetic-value', canUseEnvKey: true });
    const foreign = await User.create({ cwlId: `interactive-video-decoy-${runId}`, password: 'unused-synthetic-value', canUseEnvKey: false });
    const owner = String(user._id), folder = await Folder.create({ name: 'Synthetic live Interactive Video glossary', instructor: user._id });
    const quiz = await Quiz.create({ name: 'Synthetic live owned Interactive Video', folder: folder._id, createdBy: user._id, settings: { targetFormat: 'standalone', deliveryTarget: 'h5p-package' } });
    const quizId = String(quiz._id), llmConfig = await llm.resolveUserLLMConfig(user._id), realCompletion = llm.streamCompletion.bind(llm);
    report.configuredProvider = true; report.provider = String(llmConfig.provider || '').slice(0, 80);
    report.configuredModel = String(llmConfig.model || '').slice(0, 200);
    report.checks.environmentKeyAuthorizedInIsolatedUser = user.canUseEnvKey && Boolean(llmConfig);
    assertInteractiveVideoCompletionTransport(llmConfig, llm.streamCompletion);
    report.checks.completionTransportRetriesDisabled = true;
    report.checks.completionTransportSupportsCancellation = true;
    gate = createInteractiveVideoCallGate({ normalOnly, nativeOnly, signal: controller.signal, normalizeUsage: value => usage.normalizeCompletionUsage(value),
      invoke: (options, chunks) => realCompletion({ ...options, llmConfig }, chunks),
      write: record => write(`${record.scope}-${record.phase}-response.json`, record) });
    progress(stage = 'parse_and_index_text_pdf_docx');
    const files = await writeInteractiveVideoSyntheticFiles(uploads), materials = [];
    for (const type of ['text', 'pdf', 'docx']) {
      const material = await Material.create({ name: `Synthetic InteractiveVideo ${type} glossary`, type, uploadedBy: user._id, folder: folder._id,
        originalFileName: `interactive-video-glossary.${type === 'text' ? 'txt' : type}`,
        ...(type === 'text' ? { content: syntheticSources.text } : { filePath: type === 'pdf' ? files.pdfPath : files.docxPath }) });
      await material.markAsProcessing(); const indexed = await rag.processAndEmbedMaterial(material);
      assert(indexed.success && indexed.chunksCount > 0, 'MATERIAL_INDEXING_FAILED'); await material.markAsCompleted();
      assert(material.content.includes(type === 'pdf' ? 'INTERACTIVEVIDEOLIVEPDFPAGEONE' : type === 'docx' ? 'INTERACTIVEVIDEOLIVEDOCXONLY' : 'INTERACTIVEVIDEOLIVETEXTONLY')
        && material.processingMetadata.embeddingCollection === collection, 'PARSED_CONTENT_OR_COLLECTION_LOST');
      if (type === 'pdf') assert(material.processingMetadata.pageCount === 2 && material.content.includes('INTERACTIVEVIDEOLIVEPDFPAGETWO'), 'PDF_BOTH_PAGES_REQUIRED');
      materials.push(material); report.materials.push({ type, parsed: true, status: material.processingStatus, chunks: indexed.chunksCount,
        pages: material.processingMetadata.pageCount || 0, syntheticContentHash: hash(material.content) });
    }
    const decoy = await Material.create({ name: 'Synthetic unowned contradictory decoy', type: 'text', uploadedBy: foreign._id,
      folder: new mongoose.Types.ObjectId(), content: 'SECRETDECOY: PPE safety inspections increase risks, and reporting hazards harms workers. These contradict the selected course.' });
    assert((await rag.processAndEmbedMaterial(decoy)).success, 'DECOY_INDEX_FAILED'); await decoy.markAsCompleted();
    const ids = materials.map(material => String(material._id)); await rag.assertMaterialsIndexed(ids, { userId: owner });
    let indexDenied = false, contextDenied = false;
    try { await rag.assertMaterialsIndexed([String(decoy._id)], { userId: owner }); } catch (error) { indexDenied = error.code === 'MATERIAL_INDEX_MISSING'; }
    try { await planning.buildAssistantContext([decoy], { userId: owner }); } catch (error) { contextDenied = error.code === 'FORBIDDEN'; }
    assert(indexDenied && contextDenied, 'FOREIGN_SOURCE_NOT_DENIED');
    const { points } = await rag.ragModule.ragProvider.client.scroll(collection, { limit: 100, with_payload: true, with_vector: true });
    assert(new Set(points.map(point => JSON.stringify(point.vector))).size > 1, 'IDENTICAL_EMBEDDINGS');
    report.checks = { ...report.checks, foreignOwnerIndexRejected: indexDenied, foreignOwnerChatContextRejected: contextDenied, realEmbeddingsAreDistinct: true, vectorCount: points.length };
    const retrievals = new Map(), retrievalEvidence = {};
    for (const material of materials) {
      const selectedId = String(material._id);
      const retrieved = await rag.retrieveRelevantContent(objective, 'interactive-video', { topK: 5, materialIds: [selectedId], minScore: 0 });
      assert(!retrieved.errorCode && retrieved.chunks.length, 'LIVE_RETRIEVAL_EMPTY');
      assert(retrieved.chunks.every(chunk => String(chunk.metadata.materialId) === selectedId && String(chunk.metadata.uploadedBy) === owner
        && !chunk.content.includes('SECRETDECOY')), 'MATERIAL_SCOPE_LEAK');
      const references = streaming.default.buildSourceReferences(retrieved.chunks);
      validateInteractiveVideoSourceReferences(references, [material], { finiteScores: true });
      retrievals.set(material.type, { retrieved, references }); retrievalEvidence[material.type] = references;
    }
    report.checks.allThreeFormatsScopedRetrieval = true;
    const normalMaterials = materials.filter(material => material.type === 'pdf'), normalIds = normalMaterials.map(material => String(material._id));
    const { retrieved, references } = retrievals.get('pdf');
    const context = await planning.buildAssistantContext(materials, { userId: owner }); validateInteractiveVideoSourceReferences(context.sources, materials);
    await write('source-references.json', { perFormatRetrieval: retrievalEvidence, normal: references, native: context.sources });
    progress(stage = 'import_owned_real_media_and_pin_private_template');
    await lumi.initializeLumi(); const actor = lumi.toLumiUser({ id: owner }), editor = lumi.getEditor();
    const sourcePath = path.join(uploads, 'teacher-interactive-video.h5p'); await fs.writeFile(sourcePath, packageBytes);
    report.checks.sourcePackageValidation = await validateInteractiveVideoPackageBuffer(packageBytes, { temporaryDirectory: uploads });
    const importedId = await lumi.importH5PContent(sourcePath, actor), contentId = normalizeImportedMemoryContentId(importedId);
    const sourceRecord = await Content.create({ owner, folder: folder._id, quiz: quizId, lumiContentId: contentId, title: fixture.title, mainLibrary: 'H5P.InteractiveVideo', source: 'import', status: 'ready' });
    lumi.finalizeContentOwnership(contentId);
    const template = await editor.getContent(contentId, actor);
    assert(equal(template.params.params, fixture.params), 'IMPORTED_SOURCE_PARAMETERS_CHANGED');
    InteractiveVideoOwnedTemplatePolicy.validateSource({ library: template.library,
      parameters: template.params.params, metadata: template.params.metadata }, getStudioCatalog().libraries);
    const pinRequestId = randomUUID();
    const scopeDiagnostics = { syntheticOnly: true,
      owner: { label: 'Synthetic authenticated User._id', value: owner, type: typeof owner },
      quiz: { label: 'Owned Quiz._id', value: quizId, type: typeof quizId },
      content: { label: 'Lumi import result.id normalized to the strict pin interface', value: contentId, importedType: typeof importedId, pinType: typeof contentId },
      storedContent: { label: 'Actual Mongoose H5PContent scope', owner: String(sourceRecord.owner), quiz: String(sourceRecord.quiz),
        lumiContentId: sourceRecord.lumiContentId, contentIdType: typeof sourceRecord.lumiContentId },
      pinRequestId, type: 'interactive-video', ownedQuizExists: Boolean(await Quiz.exists({ _id: quizId, createdBy: owner })),
      ownedContentExists: Boolean(await Content.exists({ lumiContentId: contentId, owner })) };
    report.mediaScopeDiagnostics = scopeDiagnostics; await write('owned-source-scope-diagnostics.json', scopeDiagnostics);
    assert(scopeDiagnostics.ownedQuizExists && scopeDiagnostics.ownedContentExists, 'OWNED_TEMPLATE_SCOPE_MISSING');
    const pin = await media.pinMediaTemplate(buildInteractiveVideoPinInput({ owner, quizId, contentId, requestId: pinRequestId }));
    assert(pin.library === 'H5P.InteractiveVideo 1.28' && interactions(pin.parameters).length === 3
      && pin.slots.length === 2 && pin.assets.length === 4
      && pin.assets.every(asset => memoryFileSha(pin.files.get(asset.path)) === asset.sha256), 'PINNED_BYTES_OR_COUNT_CHANGED');
    assert(equal(protectedInteractiveVideoParameters(pin.parameters), protectedInteractiveVideoParameters(fixture.params)), 'PINNED_TEACHER_PARAMETERS_CHANGED');
    await write('owned-template-evidence.json', { contentId, type: 'interactive-video', privateTemplateVersionId: pin.id, digest: pin.digest,
      metadata: pin.metadata, slots: pin.slots, assets: pin.assets, teacherFixtureProvenance: fixture.qualification,
      teacherMediaAndChildKeysCertified: false });
    let normalError, normalResult;
    if (!nativeOnly) {
    const questionId = String(new mongoose.Types.ObjectId()), requestId = randomUUID();
    const config = { questionType: 'interactive-video', userId: owner, quizId, questionId, requestId, nativeTemplateVersionId: pin.id, learningObjective: objective,
      customPrompt: instruction, instructorPrompt: instruction, relevantContent: retrieved.chunks, difficulty: 'easy', llmConfig, signal: controller.signal };
    const normalLLM = { resolveUserLLMConfig: llm.resolveUserLLMConfig.bind(llm), streamCompletion: (options, chunks) => gate.complete('normal', options, chunks) };
    progress(stage = 'normal_draft_and_independent_review');
    try {
      const generated = await normalGenerator.generateOwnedMediaQuestion({ questionConfig: config, llmService: normalLLM });
      normalResult = generated;
      assert(generated.success && generated.questionData.correctAnswer === null && generated.questionData.content.nativeActivityVersionId !== pin.id, 'NORMAL_GENERATION_FAILED');
      const resultVersion = await media.resolveMediaActivityVersion(generated.questionData.content.nativeActivityVersionId, { owner, quizId });
      assert(resultVersion.library === 'H5P.InteractiveVideo 1.28', 'RESULT_LIBRARY_CHANGED');
      assert(equal(resultVersion.metadata, pin.metadata), 'TEACHER_NATIVE_METADATA_CHANGED');
      assertGroundedDescriptions(InteractiveVideoOwnedTemplatePolicy.extractSlots(resultVersion.parameters).map(slot => slot.text));
      assert(equal(protectedInteractiveVideoParameters(resultVersion.parameters), protectedInteractiveVideoParameters(pin.parameters)), 'TEACHER_PARAMETERS_CHANGED');
      const question = await Question.create({ ...generated.questionData, _id: questionId, quiz: quizId, createdBy: owner,
        generationMetadata: { ...generated.questionData.generationMetadata, sourceReferences: references, generatedFrom: normalIds } });
      const persisted = await Question.findById(question._id).lean(); validateInteractiveVideoSourceReferences(persisted.generationMetadata.sourceReferences, normalMaterials, { finiteScores: true });
      assertMemoryReferenceLineage(references, persisted.generationMetadata.sourceReferences);
      const object = { ...quiz.toObject(), questions: [persisted] }, document = await exports.buildNativeH5PDocument(object, { containerMode: 'standalone', mediaOwner: owner, mediaQuizId: quizId });
      const packagePath = path.join(output, 'normal-interactive-video.h5p'); await exports.createH5PPackage(object, packagePath, { document });
      const archive = assertOwnedInteractiveVideoArchive(await fs.readFile(packagePath), fixture,
        { reviewedParameters: resultVersion.parameters, requireGroundedReading: true, expectedEnvelopeTitle: fixture.metadata.title });
      Object.assign(archive, await validateInteractiveVideoPackageBuffer(await fs.readFile(packagePath), { temporaryDirectory: uploads }));
      await write('normal-interactive-video.json', { questionText: persisted.questionText, content: persisted.content, correctAnswer: persisted.correctAnswer,
        explanation: persisted.explanation, metadata: resultVersion.metadata, parameters: resultVersion.parameters,
        savedExportedReading: archive.readingSlots,
        sourceReferences: persisted.generationMetadata.sourceReferences, reviewSummary: persisted.generationMetadata.reviewSummary });
      report.normal = { success: true, reviewed: true, packaged: true, scoringMode: 'source-native', runtimeScoringExecuted: false, sourceTypes: ['pdf'], sourceReferences: references.length, archive };
    } catch (error) { normalError = error; report.normal = { success: false, ...safeMemoryLiveError(error) }; }
    const callsBeforeReplay = gate.total();
    try {
      const replay = await normalGenerator.generateOwnedMediaQuestion({ questionConfig: config, llmService: normalLLM });
      assert(normalResult && equal(replay, normalResult), 'NORMAL_REPLAY_RESULT_CHANGED');
    } catch (error) {
      assert(!normalResult && normalError, 'COMPLETED_REQUEST_REPLAY_FAILED'); report.normal.replayFailure = safeMemoryLiveError(error);
    }
    assert(gate.total() === callsBeforeReplay, 'NORMAL_REPLAY_BOUGHT_MODEL_CALL'); report.normal.replayModelCallsAdded = 0; report.normal.applicationReplayVerified = Boolean(normalResult);
    const receipt = await Receipt.findOne({ owner, quiz: quizId, templateVersionId: pin.id }).lean();
    await write('normal-generation-receipt.json', { id: receipt?._id, requestId, questionId, phase: receipt?.phase, rawDraft: receipt?.rawDraft,
      draftResponse: receipt?.draftResponse, reviewResponse: receipt?.reviewResponse, resultVersionId: receipt?.resultVersionId,
      ...(receipt?.failure && { failure: safeMemoryLiveError(receipt.failure) }) });
    }
    if (!normalOnly) progress(stage = 'native_template_draft_and_independent_review');
    const execute = createNativeExecutionCache({ write: value => write('native-local-execution-receipt.json', value) });
    const nativeRequestId = randomUUID(), signature = hash(JSON.stringify({ contentId, sources: context.sources, instruction }));
    const nativeWork = async () => {
      const generated = await nativeAI.generateStudioActivity({ library: 'H5P.InteractiveVideo 1.28', instructions: instruction,
        template, templateContentId: contentId, context: context.context, userId: owner,
        complete: options => gate.complete('native', options) });
      assert(generated.provenance.attempts === 1, 'IMPLICIT_NATIVE_RETRY');
      assert(generated.document.library === 'H5P.InteractiveVideo 1.28', 'RESULT_LIBRARY_CHANGED');
      assert(equal(generated.document.metadata, template.params.metadata), 'TEACHER_NATIVE_METADATA_CHANGED');
      assertInteractiveVideoNativeReadingGrounded(generated.document.parameters);
      assert(equal(protectedInteractiveVideoParameters(generated.document.parameters), protectedInteractiveVideoParameters(template.params.params)), 'TEACHER_PARAMETERS_CHANGED');
      await write('native-draft-interactive-video.json', { syntheticOnly: true, reviewed: false, document: generated.document, sourceReferences: context.sources });
      const checked = await review.reviewQuestionSemantics({ questionText: generated.document.metadata.title, content: generated.document.parameters }, {
        questionType: 'H5P.InteractiveVideo 1.28', scope: 'activity', relevantContent: context.sources.map(reference => ({ content: reference.excerpt })),
        instructorRequest: instruction, instructorContext: buildInteractiveVideoLiveReviewContext({ library: template.library,
          parameters: template.params.params, metadata: template.params.metadata, learningObjectives: [objective] }),
        complete: options => gate.complete('native', options), signal: controller.signal });
      const saved = await editorService.saveNativeH5PDocumentAndRecord({ editor, document: generated.document, user: actor, cleanupUser: lumi.getSystemUser(),
        createRecord: result => Content.create({ owner, folder: folder._id, quiz: quizId, lumiContentId: normalizeImportedMemoryContentId(result.id), title: generated.document.metadata.title,
          mainLibrary: 'H5P.InteractiveVideo', source: 'ai-studio', status: 'ready' }) });
      const savedId = normalizeImportedMemoryContentId(saved.result.id); lumi.finalizeContentOwnership(savedId);
      const parts = [], sink = new Writable({ write(chunk, _encoding, callback) { parts.push(Buffer.from(chunk)); callback(); } });
      const done = finished(sink); await editor.exportContent(savedId, sink, actor); await done;
      const packageBuffer = Buffer.concat(parts);
      // Retain every reviewed timed reading HTML value and every protected native field; no blanket serialization exemption.
      const archive = await persistAndValidateInteractiveVideoNativeArchive({ buffer: packageBuffer, source: fixture,
        reviewedParameters: generated.document.parameters, requireGroundedReading: true,
        writeArchive: bytes => fs.writeFile(path.join(output, 'native-interactive-video.h5p'), bytes) });
      Object.assign(archive, await validateInteractiveVideoPackageBuffer(packageBuffer, { temporaryDirectory: uploads }));
      report.checks.nativeExpectedLumiTextSerialization = true;
      const record = { library: generated.document.library, parameters: JSON.parse(new AdmZip(packageBuffer).readAsText('content/content.json')),
        preSaveParameters: generated.document.parameters, metadata: generated.document.metadata,
        savedExportedReading: archive.readingSlots,
        contentId: savedId, sourceReferences: context.sources, reviewSummary: checked.reviewSummary };
      await mongoose.connection.db.collection('live_native_evidence').insertOne(record);
      const restored = await mongoose.connection.db.collection('live_native_evidence').findOne({ contentId: savedId });
      validateInteractiveVideoSourceReferences(restored.sourceReferences, materials); assertMemoryReferenceLineage(context.sources, restored.sourceReferences);
      await write('native-interactive-video.json', record);
      return { success: true, reviewed: true, packaged: true, scoringMode: 'source-native', runtimeScoringExecuted: false, sourceTypes: ['text', 'pdf', 'docx'], sourceReferences: context.sources.length, archive };
    };
    report.native = await runInteractiveVideoNativeScope({ normalOnly, execute, requestId: nativeRequestId,
      signature, work: nativeWork, gate });
    report.checks.noDecoyLeak = true; report.success = (nativeOnly || report.normal.success) && (normalOnly || report.native.success);
    if (report.success) assert(gate.counts.normal.draft === (nativeOnly ? 0 : 1) && gate.counts.normal.review === (nativeOnly ? 0 : 1)
      && gate.counts.native.draft === (normalOnly ? 0 : 1) && gate.counts.native.review === (normalOnly ? 0 : 1), 'MODEL_CALL_COUNT_CHANGED');
  } catch (error) { report.failure = { stage, ...safeMemoryLiveError(error) }; }
  finally {
    progress('cleanup_allocated_namespaces'); clearTimeout(timeout); process.removeListener('SIGTERM', interrupt); process.removeListener('SIGINT', interrupt);
    embeddingCalls = embeddingGate?.total() || 0;
    report.modelCalls = gate?.counts || { normal: { draft: 0, review: 0 }, native: { draft: 0, review: 0 } }; report.embeddingCalls = embeddingCalls;
    report.logicalEmbeddingCalls = embeddingGate?.logicalTotal() || 0;
    process.chdir(originalCwd);
    const cleaned = await cleanupInteractiveVideoLiveResources({ runId, namespace, collection, connected, freshDatabase, freshCollection, vectorPreflightVerified, uploadsAllocated, uploads, initialCollections, initialDatabaseNames },
      { db: mongoose?.connection.db, qrequest, disconnect: () => mongoose.disconnect() });
    report.cleanup = cleaned.cleanup;
    if (cleaned.finalNameHashes) report.collectionSnapshot.finalNameHashes = cleaned.finalNameHashes;
    if (cleaned.finalDatabaseNameHashes) report.databaseSnapshot.finalNameHashes = cleaned.finalDatabaseNameHashes;
    report.success = !!report.success && !report.cleanup.mongoError && !report.cleanup.vectorError && !report.cleanup.disconnectError && !report.cleanup.uploadError;
    try { assert(outputAllocated, 'OUTPUT_RECEIPT_NOT_ALLOCATED'); await write('report.json', report); }
    catch (error) { report.success = false; report.reportWriteFailure = safeMemoryLiveError(error); }
    Object.assign(console, originalConsole); process.stdout.write = originalOut; process.stderr.write = originalErr;
    emit(`${JSON.stringify({ success: report.success, runId, modelCalls: report.modelCalls, embeddingCalls, cleanup: report.cleanup,
      ...(report.failure ? { failure: report.failure } : {}), reportPath: path.join(output, 'report.json') })}\n`);
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arguments_ = process.argv.slice(2);
  if (arguments_.length !== new Set(arguments_).size || arguments_.some(value => !['--execute', '--local-mongo', '--plan', '--normal-only', '--native-only'].includes(value))
    || arguments_.includes('--execute') && arguments_.includes('--plan')
    || arguments_.includes('--native-only') && arguments_.includes('--normal-only')) {
    process.stdout.write(`${JSON.stringify({ code: 'UNKNOWN_ARGUMENT', paidCalls: 0 })}\n`); process.exitCode = 1;
  } else if (!arguments_.includes('--execute')) process.stdout.write(`${JSON.stringify(getInteractiveVideoLivePlan({ normalOnly: arguments_.includes('--normal-only'), nativeOnly: arguments_.includes('--native-only') }), null, 2)}\n`);
  else {
    try {
      const report = await runInteractiveVideoLiveSmoke({ localMongo: arguments_.includes('--local-mongo'),
        normalOnly: arguments_.includes('--normal-only'), nativeOnly: arguments_.includes('--native-only') }); process.exitCode = report.success ? 0 : 1;
    } catch (error) {
      // Before the owned allocation/try block, report only an allowlisted code.
      // Never echo dotenv, malformed URLs, input, messages, headers or a stack.
      process.stdout.write(`${JSON.stringify({ ...safeMemoryLiveError(error), paidCalls: 0 })}\n`); process.exitCode = 1;
    }
  }
}
