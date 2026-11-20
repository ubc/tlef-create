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
import { virtualTourOwnedFixture as teacherVirtualTourFixture, createOwnedVirtualTourPackage as createTeacherPackage }
  from '../e2e/support/virtualTourFixtures.mjs';
import { VirtualTourOwnedTemplatePolicy, virtualTourNativeReviewContext }
  from '../routes/create/services/ownedMediaPolicies/virtualTourOwnedTemplatePolicy.js';
import { virtualTourPlainText } from '../routes/create/services/virtualTourActivityContracts.js';
import { assertVirtualTourCSSAssetClosure } from './h5p-virtual-tour-css-assets.mjs';
import { VIRTUAL_TOUR_LIVE_PLAN, getVirtualTourLivePlan, createVirtualTourCallGate,
  createVirtualTourEmbeddingGate, virtualTourLiveDatabaseName } from './h5p-live-virtual-tour-plan.mjs';
export { VIRTUAL_TOUR_LIVE_PLAN, getVirtualTourLivePlan, createVirtualTourCallGate,
  createVirtualTourEmbeddingGate, virtualTourLiveDatabaseName };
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
export async function virtualTourOwnedFixture(options = {}) {
  return teacherVirtualTourFixture(options);
}
export async function createOwnedVirtualTourPackage(fixture) {
  const previous = process.cwd();
  try { process.chdir(root); return await createTeacherPackage(fixture); }
  finally { process.chdir(previous); }
}
const scenes = parameters => parameters.threeImage.scenes;
const readingSlots = parameters => scenes(parameters).flatMap(scene => [
  { kind: 'description', value: scene.scenedescription },
  ...scene.interactions.filter(item => item.action.library === 'H5P.AdvancedText 1.1')
    .map(item => ({ kind: 'body', value: item.action.params.text }))
]);
export function assertVirtualTourCompletionTransport(config, complete) {
  // The installed Ollama completion path does not pass AbortSignal through to
  // its transport. This bounded supplement requires the proven SDK path.
  assert(config?.provider === 'openai', 'COMPLETION_TRANSPORT_UNSUPPORTED');
  assert(typeof complete === 'function' && /maxRetries\s*:\s*0/.test(String(complete)), 'SDK_AUTOMATIC_RETRIES_NOT_DISABLED');
}
export async function runVirtualTourNativeScope({ normalOnly = false, execute, requestId, signature, work, gate } = {}) {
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
  text: 'VIRTUALTOURLIVETEXTONLY\nSafety inspections reduce risks. Reporting hazards protects workers. These are written workplace-safety relationships, not inferred features of the teacher scenes or media.',
  pdf: [
    'VIRTUALTOURLIVEPDFPAGEONE\nSafety inspections reduce risks. Recall this written relationship in the same existing teacher safety scenes. The selected fact does not create a new scene, visual answer or question key.',
    'VIRTUALTOURLIVEPDFPAGETWO\nReporting hazards protects workers. Recall this written relationship while reading the original teacher scene topics and popup text. Existing teacher practice questions and answers remain unchanged.'
  ],
  docx: 'VIRTUALTOURLIVEDOCXONLY\nSafety inspections reduce risks, and reporting hazards protects workers. Preserve the original teacher safety scenes, navigation, media and practice questions. The written relationships are reading context, not new automatically scored tour answers.'
});
const objective = 'Recall selected written workplace-safety relationships in the original teacher tour scenes and existing reading popups.';
export const virtualTourLiveInstruction = 'Revise all four existing teacher scene-description and AdvancedText reading-body slots using the selected written course facts. Preserve the ORIGINAL TEACHER SCENE TOPICS and written context before meeting the recall objective. Add the supplied relationships: safety inspections reduce risks, and reporting hazards protects workers. Invite reading or recall without claiming new automatically scored tour answers or all-scenes-viewed completion. New text is plain multiline, at most2000 UTF-16 characters per slot and12000 across all reading. Retain every scene, route, title, label, ID, camera position, all seven selected action kinds, teacher child questions, answers and feedback, every media file and full metadata/licenses. Do not inspect images. Do not listen to audio. Do not watch or transcribe video. Do not change scenes or routes. Do not change child questions or answers. Do not change feedback, files, metadata, title or settings.';
const instruction = virtualTourLiveInstruction;
export function buildVirtualTourLiveReviewContext({ library, parameters, learningObjectives = [objective] } = {}) {
  assert(library === 'H5P.ThreeImage 0.5', 'NATIVE_REVIEW_LIBRARY_CHANGED');
  return JSON.stringify({ workflowContext: { stage: 'native_revision_candidate_review',
    reviewTask: 'Evaluate the candidate against the latest revision request and all retained teaching, data, answer, feedback and evidence constraints. Do not require the activity parameters to contain another planning card.' },
    ...virtualTourNativeReviewContext({ library, parameters }), learningObjectives });
}
export function validateVirtualTourLiveBaseline(value) {
  assert(value?.batch === 18 && value.readOnly === true && value.freshProbe === true && value.collectionCount === 54 && value.databaseCount === 3
    && value.twoCollectionSnapshotsIdentical === true && value.apiPortClosed === true && value.frontendPortClosed === true
    && [value.collectionNameHashes, value.databaseNameHashes].every((hashes, index) => Array.isArray(hashes)
      && hashes.length === (index === 0 ? 54 : 3) && new Set(hashes).size === hashes.length
      && hashes.every(item => typeof item === 'string' && /^[a-f0-9]{64}$/.test(item))), 'INVALID_BATCH18_LIVE_BASELINE');
  return value;
}
export function assertVirtualTourLiveSnapshot(names, hashes, lane) {
  assert(['VECTOR', 'DATABASE'].includes(lane), 'INVALID_NAMESPACE_SNAPSHOT_LANE');
  assert(Array.isArray(names) && names.every(name => typeof name === 'string' && name.length > 0)
    && new Set(names).size === names.length && equal(names.map(hash).sort(), [...hashes].sort()), `${lane}_BASELINE_SNAPSHOT_CHANGED`);
}
export function buildVirtualTourPinInput({ owner, quizId, contentId, requestId } = {}) {
  const scope = { owner: String(owner || ''), quizId: String(quizId || '') };
  assert(/^[a-f\d]{24}$/i.test(scope.owner) && /^[a-f\d]{24}$/i.test(scope.quizId), 'PIN_SCOPE_INVALID');
  assert(typeof requestId === 'string' && /^[\w-]{16,80}$/.test(requestId), 'PIN_REQUEST_ID_INVALID');
  return { ...scope, contentId: normalizeImportedMemoryContentId(contentId), requestId, type: 'virtual-tour' };
}
export async function assertVirtualTourAppPortsClosed({ probe = port => new Promise((resolve, reject) => {
  const socket = net.createConnection({ host: '127.0.0.1', port });
  socket.once('connect', () => { socket.destroy(); resolve(false); });
  socket.once('error', error => { socket.destroy(); error.code === 'ECONNREFUSED' ? resolve(true) : reject(error); });
  socket.setTimeout(1500, () => { socket.destroy(); reject(Object.assign(new Error('Port state unavailable.'), { code: 'APP_PORT_STATE_UNAVAILABLE' })); });
}) } = {}) {
  assert((await probe(8051)) === true && (await probe(8092)) === true, 'APPLICATION_PORTS_NOT_CLOSED');
}

// Ownership proof remains specific to this new harness; other live QA prefixes
// cannot qualify for deletion. Snapshots audit all remaining names, never repair them.
export async function cleanupVirtualTourLiveResources({ runId, namespace, collection, connected, freshDatabase, freshCollection,
  vectorPreflightVerified, uploadsAllocated, uploads, initialCollections = [], initialDatabaseNames = [] },
{ db, qrequest, disconnect = async () => {}, remove = filename => fs.rm(filename, { recursive: true, force: true }),
  readAllocation = filename => fs.readFile(path.join(filename, '_liveqa_owner.json'), 'utf8').then(JSON.parse), temporaryDirectory = os.tmpdir() } = {}) {
  const cleanup = {}; let finalNameHashes, finalDatabaseNameHashes;
  const validRun = typeof runId === 'string' && /^[a-f0-9]{32}$/.test(runId), expected = { runId, namespace, collection, type: 'virtual-tour', syntheticOnly: true };
  if (connected && freshDatabase) try {
    assert(validRun && namespace === virtualTourLiveDatabaseName(runId) && db.databaseName === namespace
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
    assert(validRun && collection === `create-live-virtual-tour-${runId}` && vectorPreflightVerified === true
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
      && new RegExp(`^create-live-virtual-tour-${runId}-[A-Za-z0-9]{6}$`).test(path.basename(uploads))
      && equal(await readAllocation(uploads), expected), 'UPLOAD_CLEANUP_SCOPE_INVALID');
    await remove(uploads); cleanup.allocatedUploadsAndPrivateMediaRemoved = true;
  } catch (error) { cleanup.uploadError = safeMemoryLiveError(error); }
  return { cleanup, finalNameHashes, finalDatabaseNameHashes };
}
export function validateVirtualTourSourceReferences(references, materials, { finiteScores = false } = {}) {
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
      && reference.excerpt.includes(reference.pageNumber === 1 ? 'VIRTUALTOURLIVEPDFPAGEONE' : 'VIRTUALTOURLIVEPDFPAGETWO'), 'PDF_REFERENCE_PAGES_LOST');
    else assert(reference.pageNumber === undefined && reference.pageStart === undefined && reference.pageEnd === undefined, 'BOGUS_DOCUMENT_PAGES');
  }
  assert(equal([...new Set(references.map(reference => String(reference.materialId)))].sort(), [...byId.keys()].sort()), 'SELECTED_MATERIAL_REFERENCE_MISSING');
  if (materials.some(material => material.type === 'pdf')) assert(equal([...new Set(references.filter(reference => byId.get(String(reference.materialId)).type === 'pdf').map(reference => reference.pageNumber))].sort(), [1, 2]), 'PDF_BOTH_PAGES_REQUIRED');
}
const assertGroundedDescriptions = descriptions => {
  assert(Array.isArray(descriptions) && descriptions.length === 4, 'READING_SLOT_COUNT_CHANGED');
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
    // This fixture has two reading slots per original teacher scene. Keep
    // each scene's own written relationship; do not force an unrelated topic
    // into every description/popup. All four slots are checked, not truncated.
    const patterns = relationships[index < 2 ? 0 : 1];
    assert(patterns.every(pattern => pattern.test(text))
      && !text.includes('secretdecoy'), 'SOURCE_ONLY_DESCRIPTION_TERMS_MISSING');
  }
  const combined = descriptions.join('\n').toLowerCase();
  assert(relationships.flat().every(pattern => pattern.test(combined)),
    'SOURCE_ONLY_DESCRIPTION_TERMS_MISSING');
  assert(descriptions.reduce((sum, text) => sum + text.length, 0) <= 12000, 'READING_AGGREGATE_LIMIT');
};
export function assertVirtualTourNativeReadingGrounded(parameters) {
  // Generated native parameters legitimately have Lumi ../content/id paths.
  // This scalar check reads only selected text; owned source/media admission
  // and full protected ZIP comparisons remain independent and strict.
  assertGroundedDescriptions(readingSlots(parameters).map(slot => virtualTourPlainText(slot.value)));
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
  walk({ type: 'group', fields: libraries.get('H5P.ThreeImage 0.5').semantics }, parameters, ['params'], true);
  return records;
}
export function protectedVirtualTourParameters(parameters) {
  const copy = VirtualTourOwnedTemplatePolicy.stripProtected(parameters);
  for (const record of semanticMedia(copy)) record.file.path = 'OWNED_MEDIA_PATH';
  return copy;
}
export function assertOwnedVirtualTourArchive(buffer, source, { reviewedParameters = source.params,
  nativeReading = false, requireGroundedReading = false, expectedEnvelopeTitle = source.metadata.title } = {}) {
  const zip = new AdmZip(buffer), manifest = JSON.parse(zip.readAsText('h5p.json'));
  assert(manifest.mainLibrary === 'H5P.ThreeImage', 'ARCHIVE_LIBRARY_CHANGED');
  const roots = manifest.preloadedDependencies.filter(entry => entry.machineName === 'H5P.ThreeImage');
  assert(roots.length === 1 && Number(roots[0].majorVersion) === 0 && Number(roots[0].minorVersion) === 5, 'ARCHIVE_VERSION_CHANGED');
  assert(JSON.parse(zip.readAsText('H5P.ThreeImage-0.5/library.json')).patchVersion === 8, 'ARCHIVE_PATCH_CHANGED');
  assert(expectedEnvelopeTitle === source.metadata.title, 'TEACHER_NATIVE_TITLE_CHANGED');
  const structuralFields = new Set(['mainLibrary', 'language', 'embedTypes', 'preloadedDependencies', 'editorDependencies', 'dynamicDependencies']);
  for (const field of new Set([...Object.keys(source.metadata), ...Object.keys(manifest), 'title', 'extraTitle'])) {
    if (!Object.hasOwn(source.metadata, field) && structuralFields.has(field)) continue;
    assert(Object.hasOwn(manifest, field) === Object.hasOwn(source.metadata, field)
      && equal(manifest[field], source.metadata[field]), 'TEACHER_METADATA_CHANGED');
  }
  const parameters = JSON.parse(zip.readAsText('content/content.json'));
  VirtualTourOwnedTemplatePolicy.validateSource({ library: source.library, parameters, metadata: source.metadata }, getStudioCatalog().libraries);
  assert(equal(protectedVirtualTourParameters(parameters), protectedVirtualTourParameters(source.params)), 'TEACHER_PARAMETERS_CHANGED');
  const slots = readingSlots(parameters), reviewed = readingSlots(reviewedParameters);
  assert(slots.length === 4 && reviewed.length === 4 && slots.every((slot, index) => slot.kind === reviewed[index].kind
    && slot.value === reviewed[index].value), 'REVIEWED_READING_CHANGED');
  const readingText = slots.map(slot => virtualTourPlainText(slot.value));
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
  assert(originals.length === 12 && sourceMediaHashes.length === 6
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
    assert(descriptor.machineName === dep.machineName && Number(descriptor.majorVersion) === Number(dep.majorVersion)
      && Number(descriptor.minorVersion) === Number(dep.minorVersion), 'ARCHIVE_DEPENDENCY_VERSION_CHANGED');
    for (const asset of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])]) {
      assert(typeof asset.path === 'string' && !asset.path.startsWith('/') && !asset.path.split('/').some(part => part === '..' || part === '.'), 'ARCHIVE_DECLARED_ASSET_PATH_INVALID');
      const entry = zip.getEntry(`${folder}/${asset.path}`); assert(entry && entry.getData().length > 0, 'ARCHIVE_DECLARED_ASSET_MISSING'); declaredAssetChecks++;
      assert(memoryFileSha(entry.getData()) === memoryFileSha(readFileSync(path.join(root, 'routes/create/h5p-libs', folder, asset.path))), 'ARCHIVE_RUNTIME_BYTES_CHANGED');
      runtimeAssetSHA256[`${folder}/${asset.path}`] = memoryFileSha(entry.getData());
      if ((descriptor.preloadedCss || []).includes(asset)) {
        const closure = assertVirtualTourCSSAssetClosure({ folder, cssPath: asset.path, cssBuffer: entry.getData(),
          readArchiveFile: filename => zip.readFile(filename),
          readCurrentFile: filename => readFileSync(path.join(root, 'routes/create/h5p-libs', filename)) });
        cssLocalAssetChecks += closure.cssLocalAssetChecks;
        Object.assign(cssAssetSHA256, closure.cssAssetSHA256);
      }
    }
    queue.push(...(descriptor.preloadedDependencies || []));
  }
  assert(declaredAssetChecks > 0, 'ARCHIVE_DECLARED_ASSET_CLOSURE_EMPTY');
  const selected = new Set(scenes(source.params).flatMap(scene => scene.interactions.map(item => item.action.library)));
  assert(selected.size === 7 && [...selected].every(library => seen.has(library.replace(' ', '-'))), 'SELECTED_ACTION_LIBRARY_CLOSURE_MISSING');
  return { scenes: scenes(parameters).length, readingSlots: slots.map((slot, index) => ({ kind: slot.kind, nativeHTML: slot.value, plainText: readingText[index] })),
    selectedActionKinds: selected.size, mediaReferences: paths.length, files: new Set(paths).size,
    sourceFiles: new Set(originals.map(record => record.file.path)).size, uniqueMediaByteIdentities: uniqueMediaHashes.length,
    mediaAliasTopologyPreserved: new Set(paths).size === new Set(originals.map(record => record.file.path)).size,
    mediaHashes: [...new Set(paths)].map(filename => memoryFileSha(zip.readFile(filename))), declaredAssetChecks, runtimeAssetSHA256,
    cssLocalAssetChecks, cssAssetSHA256,
    reviewedReadingVerified: true, graded: false, runtimeScoringExecuted: false,
    nativeScoringPolicy: VIRTUAL_TOUR_LIVE_PLAN.nativeScoringPolicy, learnerMediaPlaybackExecuted: false,
    teacherMediaAndChildKeyCertified: false, structuralManifestDerived: true };
}

const xml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export async function writeVirtualTourSyntheticFiles(uploads) {
  const pdfPath = path.join(uploads, 'virtual-tour-glossary.pdf'), pdf = new PDFDocument({ margin: 50 }), chunks = [];
  const done = new Promise((resolve, reject) => { pdf.on('data', chunk => chunks.push(chunk)); pdf.on('end', resolve); pdf.on('error', reject); });
  pdf.font('Helvetica').fontSize(12).text(syntheticSources.pdf[0]); pdf.addPage().text(syntheticSources.pdf[1]); pdf.end();
  await done; await fs.writeFile(pdfPath, Buffer.concat(chunks));
  const docx = new AdmZip();
  docx.addFile('[Content_Types].xml', Buffer.from('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'));
  docx.addFile('_rels/.rels', Buffer.from('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'));
  docx.addFile('word/document.xml', Buffer.from(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${syntheticSources.docx.split('\n').map(line => `<w:p><w:r><w:t xml:space="preserve">${xml(line)}</w:t></w:r></w:p>`).join('')}<w:sectPr/></w:body></w:document>`));
  const docxPath = path.join(uploads, 'virtual-tour-glossary.docx'); await fs.writeFile(docxPath, docx.toBuffer()); return { pdfPath, docxPath };
}

// Canonical generated paragraph/BR text and admitted source markup retain the reviewed body exactly.
export function expectedVirtualTourLumiSaveFixture(fixture) {
  return { ...fixture, params: structuredClone(fixture.params), metadata: structuredClone(fixture.metadata) };
}

export async function validateVirtualTourPackageBuffer(buffer, { temporaryDirectory = os.tmpdir() } = {}) {
  assert(Buffer.isBuffer(buffer) && buffer.length > 0, 'PACKAGE_VALIDATION_INPUT_INVALID');
  const zip = new AdmZip(buffer);
  assert(zip.getEntries().every(entry => !entry.entryName.startsWith('/')
    && !entry.entryName.includes('\\') && !entry.entryName.split('/').some(part => part === '..' || part === '.')), 'ARCHIVE_ENTRY_PATH_INVALID');
  const require = createRequire(import.meta.url), { H5PConfig } = require('@lumieducation/h5p-server');
  const PackageValidator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
  const config = new H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
  const allocated = await fs.mkdtemp(path.join(temporaryDirectory, 'virtual-tour-package-validate-'));
  try {
    zip.extractAllTo(allocated, true);
    assert(await new PackageValidator(config, { libraryExists: async () => false }).validateExtractedPackage(allocated, true, true, false), 'PACKAGE_VALIDATION_FAILED');
    return { installedLumiPackageValidator: true };
  } finally { await fs.rm(allocated, { recursive: true, force: true }); }
}

export async function persistAndValidateVirtualTourNativeArchive({ buffer, source, reviewedParameters = source?.params,
  requireGroundedReading = false, writeArchive,
  validateArchive = assertOwnedVirtualTourArchive } = {}) {
  assert(Buffer.isBuffer(buffer) && buffer.length > 0 && typeof writeArchive === 'function', 'NATIVE_ARCHIVE_INPUT_INVALID');
  // A failed metadata, media or asset check must leave the original returned
  // archive available for diagnosis rather than hide the provider/save result.
  await writeArchive(buffer);
  return validateArchive(buffer, expectedVirtualTourLumiSaveFixture(source),
    { reviewedParameters, nativeReading: true, requireGroundedReading });
}

let liveRunStarted = false;
export async function runVirtualTourLiveSmoke({ localMongo = false, normalOnly = false, nativeOnly = false } = {}) {
  const plan = getVirtualTourLivePlan({ normalOnly, nativeOnly });
  const baseline = validateVirtualTourLiveBaseline(JSON.parse(await fs.readFile(path.join(root, plan.namespaceBaselineEvidence), 'utf8')));
  await assertVirtualTourAppPortsClosed();
  assert(!liveRunStarted, 'LIVE_RUN_REQUIRES_FRESH_PROCESS'); liveRunStarted = true;
  // Only this explicit entry point reads .env or imports live services.
  const { default: dotenv } = await import('dotenv');
  dotenv.config({ path: path.join(root, '.env'), quiet: true });
  const emit = process.stdout.write.bind(process.stdout), originalCwd = process.cwd();
  const originalOut = process.stdout.write, originalErr = process.stderr.write;
  const originalConsole = Object.fromEntries(['log', 'info', 'debug', 'warn', 'error'].map(key => [key, console[key]]));
  Object.keys(originalConsole).forEach(key => { console[key] = () => {}; }); process.stdout.write = () => true; process.stderr.write = () => true;
  const runId = randomUUID().replaceAll('-', ''), namespace = virtualTourLiveDatabaseName(runId), collection = `create-live-virtual-tour-${runId}`;
  const output = path.join(root, 'output', `h5p-live-virtual-tour-${runId}`);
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
    uploads = await fs.mkdtemp(path.join(os.tmpdir(), `create-live-virtual-tour-${runId}-`)); uploadsAllocated = true;
    await fs.writeFile(path.join(uploads, '_liveqa_owner.json'), JSON.stringify({ runId, namespace, collection, type: 'virtual-tour', syntheticOnly: true }));
    const runtime = path.join(uploads, 'h5p-runtime'); await fs.mkdir(runtime, { recursive: true });
    await write('allocation-receipt.json', { runId, namespace, collection, allocatedRoot: uploads, syntheticOnly: true, plan });
    const listed = await qrequest('/collections'); assert(listed.ok, 'VECTOR_DATABASE_UNAVAILABLE');
    initialCollections = (await listed.json()).result.collections.map(item => item.name).sort();
    report.collectionSnapshot = { initialNameHashes: initialCollections.map(hash) };
    assertVirtualTourLiveSnapshot(initialCollections, baseline.collectionNameHashes, 'VECTOR');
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
    assertVirtualTourLiveSnapshot(initialDatabaseNames, baseline.databaseNameHashes, 'DATABASE');
    assert(!initialDatabaseNames.includes(namespace), 'DATABASE_ALREADY_EXISTS'); freshDatabase = true;
    await mongoose.connection.db.collection('_liveqa_owner').insertOne({ _id: runId, runId, namespace, collection, type: 'virtual-tour', syntheticOnly: true });
    process.chdir(root); const fixture = await virtualTourOwnedFixture(); const packageBytes = await createOwnedVirtualTourPackage(fixture); process.chdir(uploads);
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
    embeddingGate = createVirtualTourEmbeddingGate({ embed: rag.embeddings.embed.bind(rag.embeddings),
      client: rag.embeddings.client, signal: controller.signal });
    rag.embeddings.embed = embeddingGate.embed;
    report.checks.embeddingTransportRetriesDisabled = rag.embeddings.client.maxRetries === 0;
    report.checks.embeddingBudgetCountsPhysicalRequests = true;
    const user = await User.create({ cwlId: `live-virtual-tour-${runId}`, password: 'unused-synthetic-value', canUseEnvKey: true });
    const foreign = await User.create({ cwlId: `virtual-tour-decoy-${runId}`, password: 'unused-synthetic-value', canUseEnvKey: false });
    const owner = String(user._id), folder = await Folder.create({ name: 'Synthetic live VirtualTour glossary', instructor: user._id });
    const quiz = await Quiz.create({ name: 'Synthetic live owned VirtualTour', folder: folder._id, createdBy: user._id, settings: { targetFormat: 'standalone', deliveryTarget: 'h5p-package' } });
    const quizId = String(quiz._id), llmConfig = await llm.resolveUserLLMConfig(user._id), realCompletion = llm.streamCompletion.bind(llm);
    report.configuredProvider = true; report.provider = String(llmConfig.provider || '').slice(0, 80);
    report.configuredModel = String(llmConfig.model || '').slice(0, 200);
    report.checks.environmentKeyAuthorizedInIsolatedUser = user.canUseEnvKey && Boolean(llmConfig);
    assertVirtualTourCompletionTransport(llmConfig, llm.streamCompletion);
    report.checks.completionTransportRetriesDisabled = true;
    report.checks.completionTransportSupportsCancellation = true;
    gate = createVirtualTourCallGate({ normalOnly, nativeOnly, signal: controller.signal, normalizeUsage: value => usage.normalizeCompletionUsage(value),
      invoke: (options, chunks) => realCompletion({ ...options, llmConfig }, chunks),
      write: record => write(`${record.scope}-${record.phase}-response.json`, record) });
    progress(stage = 'parse_and_index_text_pdf_docx');
    const files = await writeVirtualTourSyntheticFiles(uploads), materials = [];
    for (const type of ['text', 'pdf', 'docx']) {
      const material = await Material.create({ name: `Synthetic VirtualTour ${type} glossary`, type, uploadedBy: user._id, folder: folder._id,
        originalFileName: `virtual-tour-glossary.${type === 'text' ? 'txt' : type}`,
        ...(type === 'text' ? { content: syntheticSources.text } : { filePath: type === 'pdf' ? files.pdfPath : files.docxPath }) });
      await material.markAsProcessing(); const indexed = await rag.processAndEmbedMaterial(material);
      assert(indexed.success && indexed.chunksCount > 0, 'MATERIAL_INDEXING_FAILED'); await material.markAsCompleted();
      assert(material.content.includes(type === 'pdf' ? 'VIRTUALTOURLIVEPDFPAGEONE' : type === 'docx' ? 'VIRTUALTOURLIVEDOCXONLY' : 'VIRTUALTOURLIVETEXTONLY')
        && material.processingMetadata.embeddingCollection === collection, 'PARSED_CONTENT_OR_COLLECTION_LOST');
      if (type === 'pdf') assert(material.processingMetadata.pageCount === 2 && material.content.includes('VIRTUALTOURLIVEPDFPAGETWO'), 'PDF_BOTH_PAGES_REQUIRED');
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
      const retrieved = await rag.retrieveRelevantContent(objective, 'virtual-tour', { topK: 5, materialIds: [selectedId], minScore: 0 });
      assert(!retrieved.errorCode && retrieved.chunks.length, 'LIVE_RETRIEVAL_EMPTY');
      assert(retrieved.chunks.every(chunk => String(chunk.metadata.materialId) === selectedId && String(chunk.metadata.uploadedBy) === owner
        && !chunk.content.includes('SECRETDECOY')), 'MATERIAL_SCOPE_LEAK');
      const references = streaming.default.buildSourceReferences(retrieved.chunks);
      validateVirtualTourSourceReferences(references, [material], { finiteScores: true });
      retrievals.set(material.type, { retrieved, references }); retrievalEvidence[material.type] = references;
    }
    report.checks.allThreeFormatsScopedRetrieval = true;
    const normalMaterials = materials.filter(material => material.type === 'pdf'), normalIds = normalMaterials.map(material => String(material._id));
    const { retrieved, references } = retrievals.get('pdf');
    const context = await planning.buildAssistantContext(materials, { userId: owner }); validateVirtualTourSourceReferences(context.sources, materials);
    await write('source-references.json', { perFormatRetrieval: retrievalEvidence, normal: references, native: context.sources });
    progress(stage = 'import_owned_real_media_and_pin_private_template');
    await lumi.initializeLumi(); const actor = lumi.toLumiUser({ id: owner }), editor = lumi.getEditor();
    const sourcePath = path.join(uploads, 'teacher-virtual-tour.h5p'); await fs.writeFile(sourcePath, packageBytes);
    report.checks.sourcePackageValidation = await validateVirtualTourPackageBuffer(packageBytes, { temporaryDirectory: uploads });
    const importedId = await lumi.importH5PContent(sourcePath, actor), contentId = normalizeImportedMemoryContentId(importedId);
    const sourceRecord = await Content.create({ owner, folder: folder._id, quiz: quizId, lumiContentId: contentId, title: fixture.title, mainLibrary: 'H5P.ThreeImage', source: 'import', status: 'ready' });
    lumi.finalizeContentOwnership(contentId);
    const template = await editor.getContent(contentId, actor);
    assert(equal(template.params.params, fixture.params), 'IMPORTED_SOURCE_PARAMETERS_CHANGED');
    VirtualTourOwnedTemplatePolicy.validateSource({ library: template.library,
      parameters: template.params.params, metadata: template.params.metadata }, getStudioCatalog().libraries);
    const pinRequestId = randomUUID();
    const scopeDiagnostics = { syntheticOnly: true,
      owner: { label: 'Synthetic authenticated User._id', value: owner, type: typeof owner },
      quiz: { label: 'Owned Quiz._id', value: quizId, type: typeof quizId },
      content: { label: 'Lumi import result.id normalized to the strict pin interface', value: contentId, importedType: typeof importedId, pinType: typeof contentId },
      storedContent: { label: 'Actual Mongoose H5PContent scope', owner: String(sourceRecord.owner), quiz: String(sourceRecord.quiz),
        lumiContentId: sourceRecord.lumiContentId, contentIdType: typeof sourceRecord.lumiContentId },
      pinRequestId, type: 'virtual-tour', ownedQuizExists: Boolean(await Quiz.exists({ _id: quizId, createdBy: owner })),
      ownedContentExists: Boolean(await Content.exists({ lumiContentId: contentId, owner })) };
    report.mediaScopeDiagnostics = scopeDiagnostics; await write('owned-source-scope-diagnostics.json', scopeDiagnostics);
    assert(scopeDiagnostics.ownedQuizExists && scopeDiagnostics.ownedContentExists, 'OWNED_TEMPLATE_SCOPE_MISSING');
    const pin = await media.pinMediaTemplate(buildVirtualTourPinInput({ owner, quizId, contentId, requestId: pinRequestId }));
    assert(pin.library === 'H5P.ThreeImage 0.5' && scenes(pin.parameters).length === 2
      && pin.slots.length === 4 && pin.assets.length === 6
      && pin.assets.every(asset => memoryFileSha(pin.files.get(asset.path)) === asset.sha256), 'PINNED_BYTES_OR_COUNT_CHANGED');
    assert(equal(protectedVirtualTourParameters(pin.parameters), protectedVirtualTourParameters(fixture.params)), 'PINNED_TEACHER_PARAMETERS_CHANGED');
    await write('owned-template-evidence.json', { contentId, type: 'virtual-tour', privateTemplateVersionId: pin.id, digest: pin.digest,
      metadata: pin.metadata, slots: pin.slots, assets: pin.assets, teacherFixtureProvenance: fixture.qualification,
      teacherMediaAndChildKeysCertified: false });
    let normalError, normalResult;
    if (!nativeOnly) {
    const questionId = String(new mongoose.Types.ObjectId()), requestId = randomUUID();
    const config = { questionType: 'virtual-tour', userId: owner, quizId, questionId, requestId, nativeTemplateVersionId: pin.id, learningObjective: objective,
      customPrompt: instruction, instructorPrompt: instruction, relevantContent: retrieved.chunks, difficulty: 'easy', llmConfig, signal: controller.signal };
    const normalLLM = { resolveUserLLMConfig: llm.resolveUserLLMConfig.bind(llm), streamCompletion: (options, chunks) => gate.complete('normal', options, chunks) };
    progress(stage = 'normal_draft_and_independent_review');
    try {
      const generated = await normalGenerator.generateOwnedMediaQuestion({ questionConfig: config, llmService: normalLLM });
      normalResult = generated;
      assert(generated.success && generated.questionData.correctAnswer === null && generated.questionData.content.nativeActivityVersionId !== pin.id, 'NORMAL_GENERATION_FAILED');
      const resultVersion = await media.resolveMediaActivityVersion(generated.questionData.content.nativeActivityVersionId, { owner, quizId });
      assert(resultVersion.library === 'H5P.ThreeImage 0.5', 'RESULT_LIBRARY_CHANGED');
      assert(equal(resultVersion.metadata, pin.metadata), 'TEACHER_NATIVE_METADATA_CHANGED');
      assertGroundedDescriptions(VirtualTourOwnedTemplatePolicy.extractSlots(resultVersion.parameters).map(slot => slot.text));
      assert(equal(protectedVirtualTourParameters(resultVersion.parameters), protectedVirtualTourParameters(pin.parameters)), 'TEACHER_PARAMETERS_CHANGED');
      const question = await Question.create({ ...generated.questionData, _id: questionId, quiz: quizId, createdBy: owner,
        generationMetadata: { ...generated.questionData.generationMetadata, sourceReferences: references, generatedFrom: normalIds } });
      const persisted = await Question.findById(question._id).lean(); validateVirtualTourSourceReferences(persisted.generationMetadata.sourceReferences, normalMaterials, { finiteScores: true });
      assertMemoryReferenceLineage(references, persisted.generationMetadata.sourceReferences);
      const object = { ...quiz.toObject(), questions: [persisted] }, document = await exports.buildNativeH5PDocument(object, { containerMode: 'standalone', mediaOwner: owner, mediaQuizId: quizId });
      const packagePath = path.join(output, 'normal-virtual-tour.h5p'); await exports.createH5PPackage(object, packagePath, { document });
      const archive = assertOwnedVirtualTourArchive(await fs.readFile(packagePath), fixture,
        { reviewedParameters: resultVersion.parameters, requireGroundedReading: true, expectedEnvelopeTitle: fixture.metadata.title });
      Object.assign(archive, await validateVirtualTourPackageBuffer(await fs.readFile(packagePath), { temporaryDirectory: uploads }));
      await write('normal-virtual-tour.json', { questionText: persisted.questionText, content: persisted.content, correctAnswer: persisted.correctAnswer,
        explanation: persisted.explanation, metadata: resultVersion.metadata, parameters: resultVersion.parameters,
        savedExportedReading: archive.readingSlots,
        sourceReferences: persisted.generationMetadata.sourceReferences, reviewSummary: persisted.generationMetadata.reviewSummary });
      report.normal = { success: true, reviewed: true, packaged: true, graded: false, runtimeScoringExecuted: false, sourceTypes: ['pdf'], sourceReferences: references.length, archive };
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
      const generated = await nativeAI.generateStudioActivity({ library: 'H5P.ThreeImage 0.5', instructions: instruction,
        template, templateContentId: contentId, context: context.context, userId: owner,
        complete: options => gate.complete('native', options) });
      assert(generated.provenance.attempts === 1, 'IMPLICIT_NATIVE_RETRY');
      assert(generated.document.library === 'H5P.ThreeImage 0.5', 'RESULT_LIBRARY_CHANGED');
      assert(equal(generated.document.metadata, template.params.metadata), 'TEACHER_NATIVE_METADATA_CHANGED');
      assertVirtualTourNativeReadingGrounded(generated.document.parameters);
      assert(equal(protectedVirtualTourParameters(generated.document.parameters), protectedVirtualTourParameters(template.params.params)), 'TEACHER_PARAMETERS_CHANGED');
      await write('native-draft-virtual-tour.json', { syntheticOnly: true, reviewed: false, document: generated.document, sourceReferences: context.sources });
      const checked = await review.reviewQuestionSemantics({ questionText: generated.document.metadata.title, content: generated.document.parameters }, {
        questionType: 'H5P.ThreeImage 0.5', scope: 'activity', relevantContent: context.sources.map(reference => ({ content: reference.excerpt })),
        instructorRequest: instruction, instructorContext: buildVirtualTourLiveReviewContext({ library: template.library,
          parameters: template.params.params, learningObjectives: [objective] }),
        complete: options => gate.complete('native', options), signal: controller.signal });
      const saved = await editorService.saveNativeH5PDocumentAndRecord({ editor, document: generated.document, user: actor, cleanupUser: lumi.getSystemUser(),
        createRecord: result => Content.create({ owner, folder: folder._id, quiz: quizId, lumiContentId: normalizeImportedMemoryContentId(result.id), title: generated.document.metadata.title,
          mainLibrary: 'H5P.ThreeImage', source: 'ai-studio', status: 'ready' }) });
      const savedId = normalizeImportedMemoryContentId(saved.result.id); lumi.finalizeContentOwnership(savedId);
      const parts = [], sink = new Writable({ write(chunk, _encoding, callback) { parts.push(Buffer.from(chunk)); callback(); } });
      const done = finished(sink); await editor.exportContent(savedId, sink, actor); await done;
      const packageBuffer = Buffer.concat(parts);
      // Retain every reviewed scene/body HTML value and every protected native field; no blanket serialization exemption.
      const archive = await persistAndValidateVirtualTourNativeArchive({ buffer: packageBuffer, source: fixture,
        reviewedParameters: generated.document.parameters, requireGroundedReading: true,
        writeArchive: bytes => fs.writeFile(path.join(output, 'native-virtual-tour.h5p'), bytes) });
      Object.assign(archive, await validateVirtualTourPackageBuffer(packageBuffer, { temporaryDirectory: uploads }));
      report.checks.nativeExpectedLumiTextSerialization = true;
      const record = { library: generated.document.library, parameters: JSON.parse(new AdmZip(packageBuffer).readAsText('content/content.json')),
        preSaveParameters: generated.document.parameters, metadata: generated.document.metadata,
        savedExportedReading: archive.readingSlots,
        contentId: savedId, sourceReferences: context.sources, reviewSummary: checked.reviewSummary };
      await mongoose.connection.db.collection('live_native_evidence').insertOne(record);
      const restored = await mongoose.connection.db.collection('live_native_evidence').findOne({ contentId: savedId });
      validateVirtualTourSourceReferences(restored.sourceReferences, materials); assertMemoryReferenceLineage(context.sources, restored.sourceReferences);
      await write('native-virtual-tour.json', record);
      return { success: true, reviewed: true, packaged: true, graded: false, runtimeScoringExecuted: false, sourceTypes: ['text', 'pdf', 'docx'], sourceReferences: context.sources.length, archive };
    };
    report.native = await runVirtualTourNativeScope({ normalOnly, execute, requestId: nativeRequestId,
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
    const cleaned = await cleanupVirtualTourLiveResources({ runId, namespace, collection, connected, freshDatabase, freshCollection, vectorPreflightVerified, uploadsAllocated, uploads, initialCollections, initialDatabaseNames },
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
  } else if (!arguments_.includes('--execute')) process.stdout.write(`${JSON.stringify(getVirtualTourLivePlan({ normalOnly: arguments_.includes('--normal-only'), nativeOnly: arguments_.includes('--native-only') }), null, 2)}\n`);
  else {
    try {
      const report = await runVirtualTourLiveSmoke({ localMongo: arguments_.includes('--local-mongo'),
        normalOnly: arguments_.includes('--normal-only'), nativeOnly: arguments_.includes('--native-only') }); process.exitCode = report.success ? 0 : 1;
    } catch (error) {
      // Before the owned allocation/try block, report only an allowlisted code.
      // Never echo dotenv, malformed URLs, input, messages, headers or a stack.
      process.stdout.write(`${JSON.stringify({ ...safeMemoryLiveError(error), paidCalls: 0 })}\n`); process.exitCode = 1;
    }
  }
}
