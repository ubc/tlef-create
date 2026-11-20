/** Offline by default. Root reviews the bounded call plan before --execute.
 * This service supplement does not exercise a browser, inspect images or execute native hotspot grading. */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import { Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import dotenv from 'dotenv';
import PDFDocument from 'pdfkit';
import AdmZip from 'adm-zip';
import { imageHotspotQuestionOwnedFixture } from '../routes/create/__tests__/fixtures/imageHotspotQuestionOwnedFixture.js';
import { createOwnedImagePackage } from '../e2e/support/ownedImagePackage.mjs';
import sanitizeHtml from 'sanitize-html';
import { ImageHotspotQuestionOwnedTemplatePolicy as FindTheHotspotOwnedTemplatePolicy,
  imageHotspotQuestionNativeReviewContext } from '../routes/create/services/ownedMediaPolicies/imageHotspotQuestionOwnedTemplatePolicy.js';
import { getStudioCatalog } from '../routes/create/services/h5pStudioCatalog.js';
import { memoryFileSha } from '../e2e/support/memoryGameFixtures.mjs';
import { createMemoryCallGate, createNativeExecutionCache, assertLocalQAURLs, normalizeImportedMemoryContentId,
  assertMemoryReferenceLineage, safeMemoryLiveError } from './h5p-live-memory-smoke.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hash = value => createHash('sha256').update(value).digest('hex');
const assert = (value, code) => { if (!value) throw Object.assign(new Error(code), { code }); };
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const equal = (left, right) => JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
export function findTheHotspotOwnedFixture() {
  const owned = imageHotspotQuestionOwnedFixture();
  owned.source.parameters.imageHotspotQuestion.hotspotSettings.taskDescription = 'Find the teacher-designated upper-left region using the selected course glossary.';
  return { library: owned.source.library, title: owned.source.metadata.title, metadata: owned.source.metadata,
    params: owned.source.parameters, images: owned.files };
}
export const createOwnedFindTheHotspotPackage = fixture => createOwnedImagePackage({ ...fixture, childLibraries: [] });
const hotspotSettings = params => params.imageHotspotQuestion.hotspotSettings;
const reading = params => hotspotSettings(params).taskDescription;
export const FIND_THE_HOTSPOT_LIVE_PLAN = Object.freeze({ batch: 13, type: 'find-the-hotspot', defaultMode: 'plan-only',
  syntheticOnly: true, scopes: ['normal', 'native'], maximumDraftCalls: 2, maximumReviewCalls: 2,
  maximumModelCalls: 4, maximumTokensPerCall: 4000, maximumEmbeddingCalls: 16, maxRetries: 0,
  implicitRetries: false, materials: ['text', 'two-page PDF', 'DOCX'], teacherHotspotCount: 2, textSlots: 1,
  normalDraftMaterialScope: 'Two-page PDF; production normal source-reference cap remains three.',
  nativeDraftMaterialScope: 'Selected text, two-page PDF and DOCX inventory.',
  preflightRetrieval: 'Each material format is independently queried with its exact owned material filter.',
  realOwnedImages: 1, nativeLibrary: 'H5P.ImageHotspotQuestion 1.8.22', teacherLicense: 'CC BY 4.0', graded: true, nativeSerializationReceiptRequired: true,
  namespaceBaselineEvidence: 'output/h5p-ai-batch13/service-baseline-current.json',
  liveDatabasePrefix: 'create_live_find_hotspot_',
  nativeScoringPolicy: 'Teacher-defined hotspot task is scored by actual native answered0/1 or1/1 in separate learner QA. This provider harness executes no runtime grading and makes no keyboard/getXAPIData-success claim.',
  normalReplayEvidence: 'Actual durable generator receipt replay must buy zero additional calls.',
  nativeReplayEvidence: 'Local harness cache only; native chat application acceptance is separate browser/unit evidence.' });
export function getFindTheHotspotLivePlan({ normalOnly = false, nativeOnly = false } = {}) {
  assert(!(normalOnly && nativeOnly), 'CONFLICTING_SCOPE_FLAGS');
  if (nativeOnly) return { ...FIND_THE_HOTSPOT_LIVE_PLAN, scopes: ['native'], maximumDraftCalls: 1,
    maximumReviewCalls: 1, maximumModelCalls: 2,
    normalDraftMaterialScope: 'Not executed; all three source formats still receive parser/index/scoped retrieval preflight.',
    normalReplayEvidence: 'Not executed; this run provides no normal provider or durable application replay evidence.' };
  return normalOnly ? { ...FIND_THE_HOTSPOT_LIVE_PLAN, scopes: ['normal'], maximumDraftCalls: 1,
    maximumReviewCalls: 1, maximumModelCalls: 2,
    nativeDraftMaterialScope: 'Not executed; all three source formats still receive parser/index/scoped retrieval preflight.',
    nativeReplayEvidence: 'Not executed; this run provides no native provider or application replay evidence.' } : FIND_THE_HOTSPOT_LIVE_PLAN;
}
export function createFindTheHotspotCallGate({ normalOnly = false, nativeOnly = false, ...options } = {}) {
  assert(!(normalOnly && nativeOnly), 'CONFLICTING_SCOPE_FLAGS');
  const gate = createMemoryCallGate(options);
  return { ...gate, complete: (scope, ...args) => {
    assert(!normalOnly || scope === 'normal', 'NATIVE_SCOPE_DISABLED');
    assert(!nativeOnly || scope === 'native', 'NORMAL_SCOPE_DISABLED');
    return gate.complete(scope, ...args);
  } };
}
export async function runFindTheHotspotNativeScope({ normalOnly = false, execute, requestId, signature, work, gate } = {}) {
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
  text: 'FINDHOTSPOTLIVETEXTONLY\nIn this fictional glossary, Findlux is the energy input. Findleaf uses that energy to produce stored sugar. These invented course terms do not identify what the teacher-owned images depict.',
  pdf: [
    'FINDHOTSPOTLIVEPDFPAGEONE\nFindleaf is the organism in this fictional glossary. Findlux supplies its energy. The saved hotspot/correct-region associations are teacher selected; the reading explains source facts, not observed image content.',
    'FINDHOTSPOTLIVEPDFPAGETWO\nFindsap is the stored sugar produced by Findleaf using Findlux energy. Compare these source relationships while reading the existing hotspot task, without changing or interpreting its pictures.'
  ],
  docx: 'FINDHOTSPOTLIVEDOCXONLY\nThe fictional glossary states: Findlux supplies energy, Findleaf is the organism, and Findsap is stored sugar. Explain the relationship in the existing hotspot task description. No image inspection is performed.'
});
const objective = 'Explain the energy, organism and stored-sugar relationship in the selected fictional course glossary.';
export const findTheHotspotLiveInstruction = 'Revise the single required task-description slot using the selected course glossary, in 1–255 single-line plain-text characters. Keep the teacher-designated upper-left target exactly, while recalling the energy, organism and stored-sugar relationship from the selected materials. Preserve the one background image, correct flags, all region figures/coordinates/order, dimensions/copyright, root licenses/authors, popup and localization. No image inspection or inference is permitted. Do not change images. Do not change hotspots or correct flags. Do not change feedback or settings. Do not invent an answer key. The teacher native visual task already owns its answer; do not claim the recalled glossary facts are automatically graded. The provider harness does not exercise runtime grading, keyboard answering or certify getXAPIData success.';
const instruction = findTheHotspotLiveInstruction;
export function findTheHotspotLiveDatabaseName(runId) {
  assert(typeof runId === 'string' && /^[a-f0-9]{32}$/.test(runId), 'INVALID_LIVE_RUN_ID');
  const namespace = `create_live_find_hotspot_${runId}`;
  assert(Buffer.byteLength(namespace, 'utf8') <= 63, 'INVALID_LIVE_DATABASE_NAME');
  return namespace;
}
export function validateFindTheHotspotLiveBaseline(value) {
  assert(value?.batch === 13 && value.readOnly === true && value.freshProbe === true && value.collectionCount === 54 && value.databaseCount === 3
    && value.twoCollectionSnapshotsIdentical === true && value.apiPortClosed === true && value.frontendPortClosed === true
    && [value.collectionNameHashes, value.databaseNameHashes].every((hashes, index) => Array.isArray(hashes)
      && hashes.length === (index === 0 ? 54 : 3) && new Set(hashes).size === hashes.length
      && hashes.every(item => typeof item === 'string' && /^[a-f0-9]{64}$/.test(item))), 'INVALID_BATCH13_LIVE_BASELINE');
  return value;
}
export function assertFindTheHotspotLiveSnapshot(names, hashes, lane) {
  assert(['VECTOR', 'DATABASE'].includes(lane), 'INVALID_NAMESPACE_SNAPSHOT_LANE');
  assert(Array.isArray(names) && names.every(name => typeof name === 'string' && name.length > 0)
    && new Set(names).size === names.length && equal(names.map(hash).sort(), [...hashes].sort()), `${lane}_BASELINE_SNAPSHOT_CHANGED`);
}
export function buildFindTheHotspotPinInput({ owner, quizId, contentId, requestId } = {}) {
  const scope = { owner: String(owner || ''), quizId: String(quizId || '') };
  assert(/^[a-f\d]{24}$/i.test(scope.owner) && /^[a-f\d]{24}$/i.test(scope.quizId), 'PIN_SCOPE_INVALID');
  assert(typeof requestId === 'string' && /^[\w-]{16,80}$/.test(requestId), 'PIN_REQUEST_ID_INVALID');
  return { ...scope, contentId: normalizeImportedMemoryContentId(contentId), requestId, type: 'find-the-hotspot' };
}

// Ownership proof remains specific to this new harness; other live QA prefixes
// cannot qualify for deletion. Snapshots audit all remaining names, never repair them.
export async function cleanupFindTheHotspotLiveResources({ runId, namespace, collection, connected, freshDatabase, freshCollection,
  vectorPreflightVerified, uploadsAllocated, uploads, initialCollections = [], initialDatabaseNames = [] },
{ db, qrequest, disconnect = async () => {}, remove = filename => fs.rm(filename, { recursive: true, force: true }),
  readAllocation = filename => fs.readFile(path.join(filename, '_liveqa_owner.json'), 'utf8').then(JSON.parse), temporaryDirectory = os.tmpdir() } = {}) {
  const cleanup = {}; let finalNameHashes, finalDatabaseNameHashes;
  const validRun = /^[a-f0-9]{32}$/.test(runId), expected = { runId, namespace, collection, syntheticOnly: true };
  if (connected && freshDatabase) try {
    assert(validRun && namespace === findTheHotspotLiveDatabaseName(runId) && db.databaseName === namespace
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
    assert(validRun && collection === `create-live-find-hotspot-${runId}` && vectorPreflightVerified === true
      && !initialCollections.includes(collection), 'COLLECTION_SCOPE_INVALID');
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
      && path.basename(uploads).startsWith(`create-live-find-hotspot-${runId}-`)
      && equal(await readAllocation(uploads), expected), 'UPLOAD_CLEANUP_SCOPE_INVALID');
    await remove(uploads); cleanup.allocatedUploadsAndPrivateMediaRemoved = true;
  } catch (error) { cleanup.uploadError = safeMemoryLiveError(error); }
  return { cleanup, finalNameHashes, finalDatabaseNameHashes };
}
export function validateFindTheHotspotSourceReferences(references, materials, { finiteScores = false } = {}) {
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
      && reference.excerpt.includes(reference.pageNumber === 1 ? 'FINDHOTSPOTLIVEPDFPAGEONE' : 'FINDHOTSPOTLIVEPDFPAGETWO'), 'PDF_REFERENCE_PAGES_LOST');
    else assert(reference.pageNumber === undefined && reference.pageStart === undefined && reference.pageEnd === undefined, 'BOGUS_DOCUMENT_PAGES');
  }
  assert(equal([...new Set(references.map(reference => String(reference.materialId)))].sort(), [...byId.keys()].sort()), 'SELECTED_MATERIAL_REFERENCE_MISSING');
  if (materials.some(material => material.type === 'pdf')) assert(equal([...new Set(references.filter(reference => byId.get(String(reference.materialId)).type === 'pdf').map(reference => reference.pageNumber))].sort(), [1, 2]), 'PDF_BOTH_PAGES_REQUIRED');
}
const assertGroundedDescriptions = descriptions => {
  const text = descriptions.join(' ');
  assert(['Findlux', 'Findleaf', 'Findsap'].every(term => text.toLowerCase().includes(term.toLowerCase()))
    && !text.includes('SECRETDECOY'), 'SOURCE_ONLY_DESCRIPTION_TERMS_MISSING');
};
export function protectedFindTheHotspotParameters(params) {
  const copy = FindTheHotspotOwnedTemplatePolicy.stripProtected(params);
  const visit = value => { if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') for (const key of Object.keys(value)) {
      if (key === 'path') value[key] = 'OWNED_MEDIA_PATH'; else visit(value[key]);
    } };
  visit(copy); return copy;
}
const imageFiles = params => [params.imageHotspotQuestion.backgroundImageSettings];
export function assertOwnedFindTheHotspotArchive(buffer, source, { reviewedParameters = source.params,
  nativeReading = false, requireGroundedReading = false } = {}) {
  const zip = new AdmZip(buffer), manifest = JSON.parse(zip.readAsText('h5p.json'));
  assert(manifest.mainLibrary === 'H5P.ImageHotspotQuestion', 'ARCHIVE_LIBRARY_CHANGED');
  const roots = manifest.preloadedDependencies.filter(entry => entry.machineName === 'H5P.ImageHotspotQuestion');
  assert(roots.length === 1 && Number(roots[0].majorVersion) === 1 && Number(roots[0].minorVersion) === 8, 'ARCHIVE_VERSION_CHANGED');
  assert(JSON.parse(zip.readAsText('H5P.ImageHotspotQuestion-1.8/library.json')).patchVersion === 22, 'ARCHIVE_PATCH_CHANGED');
  for (const [field, value] of Object.entries(source.metadata)) if (field !== 'title') {
    assert(equal(manifest[field], value), 'TEACHER_METADATA_CHANGED');
  }
  const params = JSON.parse(zip.readAsText('content/content.json'));
  FindTheHotspotOwnedTemplatePolicy.validateSource({ library: source.library, parameters: params },
    getStudioCatalog().libraries);
  assert(equal(protectedFindTheHotspotParameters(params), protectedFindTheHotspotParameters(source.params)), 'TEACHER_PARAMETERS_CHANGED');
  // Compare the returned archive to the reviewed revision, not the original
  // teacher task. Only actual Lumi's plain-text entity serialization is permitted.
  assert(reviewedParameters && typeof reviewedParameters === 'object', 'REVIEWED_READING_REQUIRED');
  const expectedReading = nativeReading && typeof reading(reviewedParameters) === 'string'
    ? sanitizeHtml(reading(reviewedParameters), { allowedTags: [], allowedAttributes: {} }) : reading(reviewedParameters);
  assert(Object.hasOwn(hotspotSettings(params), 'taskDescription') === Object.hasOwn(hotspotSettings(reviewedParameters), 'taskDescription')
    && reading(params) === expectedReading, 'REVIEWED_READING_CHANGED');
  const readingText = FindTheHotspotOwnedTemplatePolicy.extractSlots(params)[0].text;
  if (requireGroundedReading) assertGroundedDescriptions([readingText]);
  const files = imageFiles(params), originals = imageFiles(source.params), paths = [];
  assert(files.length === originals.length, 'ARCHIVE_MEDIA_COUNT_CHANGED');
  files.forEach((file, index) => {
    const entry = zip.getEntry(`content/${file.path}`), expected = source.images.get(originals[index].path);
    assert(entry && expected && memoryFileSha(entry.getData()) === memoryFileSha(expected), 'ARCHIVE_MEDIA_ASSOCIATION_OR_BYTES_CHANGED');
    paths.push(`content/${file.path}`);
  });
  assert(equal(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName).sort(),
    ['content/content.json', ...new Set(paths)].sort()), 'ARCHIVE_MEDIA_CLOSURE_CHANGED');
  let declaredAssetChecks = 0;
  const seen = new Set(), queue = [...manifest.preloadedDependencies];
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
    }
    queue.push(...(descriptor.preloadedDependencies || []));
  }
  assert(declaredAssetChecks > 0, 'ARCHIVE_DECLARED_ASSET_CLOSURE_EMPTY');
  return { hotspots: hotspotSettings(params).hotspot.length, files: new Set(paths).size,
    mediaHashes: paths.map(filename => memoryFileSha(zip.readFile(filename))), declaredAssetChecks,
    taskDescription: reading(params), readingText, reviewedReadingVerified: true,
    graded: true, runtimeScoringExecuted: false,
    nativeScoringPolicy: FIND_THE_HOTSPOT_LIVE_PLAN.nativeScoringPolicy,
    keyboardAnsweringClaimed: false, nativeScoreSnapshotCertified: false };

}

const xml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
async function writeSyntheticFiles(uploads) {
  const pdfPath = path.join(uploads, 'find-the-hotspot-glossary.pdf'), pdf = new PDFDocument({ margin: 50 }), chunks = [];
  const done = new Promise((resolve, reject) => { pdf.on('data', chunk => chunks.push(chunk)); pdf.on('end', resolve); pdf.on('error', reject); });
  pdf.font('Helvetica').fontSize(12).text(syntheticSources.pdf[0]); pdf.addPage().text(syntheticSources.pdf[1]); pdf.end();
  await done; await fs.writeFile(pdfPath, Buffer.concat(chunks));
  const docx = new AdmZip();
  docx.addFile('[Content_Types].xml', Buffer.from('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'));
  docx.addFile('_rels/.rels', Buffer.from('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'));
  docx.addFile('word/document.xml', Buffer.from(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${syntheticSources.docx.split('\n').map(line => `<w:p><w:r><w:t xml:space="preserve">${xml(line)}</w:t></w:r></w:p>`).join('')}<w:sectPr/></w:body></w:document>`));
  const docxPath = path.join(uploads, 'find-the-hotspot-glossary.docx'); await fs.writeFile(docxPath, docx.toBuffer()); return { pdfPath, docxPath };
}

export function expectedFindTheHotspotLumiSaveFixture(fixture) {
  // Exact installed plain-Text fields only. Geometry, files and root/child
  // metadata are not a text serialization surface. Actual Enforcer parity is
  // tested offline; no arbitrary HTML stripping can excuse archive mutations.
  const params = structuredClone(fixture.params), settings = hotspotSettings(params);
  const encode = (owner, key) => { if (typeof owner?.[key] === 'string') owner[key] = sanitizeHtml(owner[key], { allowedTags: [], allowedAttributes: {} }); };
  encode(settings, 'taskDescription'); encode(settings, 'noneSelectedFeedback');
  settings.hotspot.forEach(hotspot => encode(hotspot.userSettings, 'feedbackText'));
  encode(settings.l10n, 'retryText'); encode(settings.l10n, 'closeText'); encode(params, 'scoreBarLabel'); encode(params, 'a11yRetry');
  return { ...fixture, params };
}

export async function persistAndValidateFindTheHotspotNativeArchive({ buffer, source, reviewedParameters = source?.params,
  requireGroundedReading = false, writeArchive,
  validateArchive = assertOwnedFindTheHotspotArchive } = {}) {
  assert(Buffer.isBuffer(buffer) && buffer.length > 0 && typeof writeArchive === 'function', 'NATIVE_ARCHIVE_INPUT_INVALID');
  // A failed metadata, media or asset check must leave the original returned
  // archive available for diagnosis rather than hide the provider/save result.
  await writeArchive(buffer);
  return validateArchive(buffer, expectedFindTheHotspotLumiSaveFixture(source),
    { reviewedParameters, nativeReading: true, requireGroundedReading });
}

let liveRunStarted = false;
export async function runFindTheHotspotLiveSmoke({ localMongo = false, normalOnly = false, nativeOnly = false } = {}) {
  const plan = getFindTheHotspotLivePlan({ normalOnly, nativeOnly });
  const baseline = validateFindTheHotspotLiveBaseline(JSON.parse(await fs.readFile(path.join(root, plan.namespaceBaselineEvidence), 'utf8')));
  assert(!liveRunStarted, 'LIVE_RUN_REQUIRES_FRESH_PROCESS'); liveRunStarted = true;
  // Only this explicit entry point reads .env or imports live services.
  dotenv.config({ path: path.join(root, '.env'), quiet: true });
  const emit = process.stdout.write.bind(process.stdout), originalCwd = process.cwd();
  const originalOut = process.stdout.write, originalErr = process.stderr.write;
  const originalConsole = Object.fromEntries(['log', 'info', 'debug', 'warn', 'error'].map(key => [key, console[key]]));
  Object.keys(originalConsole).forEach(key => { console[key] = () => {}; }); process.stdout.write = () => true; process.stderr.write = () => true;
  const runId = randomUUID().replaceAll('-', ''), namespace = findTheHotspotLiveDatabaseName(runId), collection = `create-live-find-hotspot-${runId}`;
  const output = path.join(root, 'output', `h5p-live-find-the-hotspot-${runId}`);
  const report = { runId, plan, baselineEvidence: plan.namespaceBaselineEvidence, syntheticOnly: true, implicitRetries: false, success: false,
    materials: [], normal: nativeOnly ? { notExecuted: true, applicationReplayVerified: false } : {},
    native: normalOnly ? { notExecuted: true, applicationReplayVerified: false } : {}, checks: {}, cleanup: {} };
  const controller = new AbortController(), interrupt = () => controller.abort(Object.assign(new Error('Interrupted.'), { code: 'LIVE_QA_INTERRUPTED' }));
  process.once('SIGTERM', interrupt); process.once('SIGINT', interrupt);
  const timeout = setTimeout(interrupt, 10 * 60 * 1000); timeout.unref();
  const write = (filename, value) => fs.writeFile(path.join(output, filename), JSON.stringify(value, null, 2));
  const progress = value => emit(`${JSON.stringify({ stage: value })}\n`);
  let stage = 'preflight', uploads, outputAllocated = false, connected = false, freshDatabase = false, freshCollection = false, initialCollections = [], initialDatabaseNames = [], vectorPreflightVerified = false, uploadsAllocated = false, mongoose, qrequest, gate, embeddingCalls = 0;
  const app = relative => import(new URL(`../routes/create/${relative}`, import.meta.url));
  try {
    await fs.mkdir(path.dirname(output), { recursive: true }); await fs.mkdir(output); outputAllocated = true;
    const mongo = localMongo ? 'mongodb://127.0.0.1:27017/unused-live-qa' : process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tlef-create';
    const qdrant = process.env.QDRANT_URL || 'http://localhost:6333'; assertLocalQAURLs(mongo, qdrant);
    const headers = process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {};
    qrequest = (suffix, options = {}) => fetch(new URL(suffix, qdrant), { ...options, headers: { ...headers, ...options.headers }, signal: AbortSignal.timeout(15000) });
    uploads = await fs.mkdtemp(path.join(os.tmpdir(), `create-live-find-hotspot-${runId}-`)); uploadsAllocated = true;
    await fs.writeFile(path.join(uploads, '_liveqa_owner.json'), JSON.stringify({ runId, namespace, collection, syntheticOnly: true }));
    const runtime = path.join(uploads, 'h5p-runtime'); await fs.mkdir(runtime, { recursive: true });
    await write('allocation-receipt.json', { runId, namespace, collection, allocatedRoot: uploads, syntheticOnly: true, plan });
    const listed = await qrequest('/collections'); assert(listed.ok, 'VECTOR_DATABASE_UNAVAILABLE');
    initialCollections = (await listed.json()).result.collections.map(item => item.name).sort();
    report.collectionSnapshot = { initialNameHashes: initialCollections.map(hash) };
    assertFindTheHotspotLiveSnapshot(initialCollections, baseline.collectionNameHashes, 'VECTOR');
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
    assertFindTheHotspotLiveSnapshot(initialDatabaseNames, baseline.databaseNameHashes, 'DATABASE');
    assert(!initialDatabaseNames.includes(namespace), 'DATABASE_ALREADY_EXISTS'); freshDatabase = true;
    await mongoose.connection.db.collection('_liveqa_owner').insertOne({ _id: runId, runId, namespace, collection, syntheticOnly: true });
    process.chdir(root); const fixture = findTheHotspotOwnedFixture(); const packageBytes = await createOwnedFindTheHotspotPackage(fixture); process.chdir(uploads);
    const [{ default: Material }, { default: User }, { default: Folder }, { default: Quiz }, { default: Question }, { default: Content },
      { default: Receipt }, { default: rag }, { default: llm }, streaming, planning, nativeAI, review, exports, media, lumi, editorService, normalGenerator, usage] = await Promise.all([
      app('models/Material.js'), app('models/User.js'), app('models/Folder.js'), app('models/Quiz.js'), app('models/Question.js'), app('models/H5PContent.js'),
      app('models/H5PMediaGenerationReceipt.js'), app('services/ragService.js'), app('services/llmService.js'), app('services/questionStreamingService.js'),
      app('services/studioAssistantPlanning.js'), app('services/h5pStudioAIService.js'), app('services/questionSemanticReview.js'), app('services/h5pExportService.js'),
      app('services/h5pMediaVersionService.js'), app('services/lumiService.js'), app('services/h5pEditorService.js'), app('services/memoryGameGenerationService.js'), app('utils/openAIRequestUtils.js')
    ]);
    await rag.initialize();
    assert(rag.isInitialized && rag.embeddings && rag.ragModule, 'RAG_INITIALIZATION_FAILED');
    if (rag.embeddings.client) rag.embeddings.client.maxRetries = 0;
    report.checks.embeddingTransportRetriesDisabled = !rag.embeddings.client || rag.embeddings.client.maxRetries === 0;
    assert(report.checks.embeddingTransportRetriesDisabled, 'EMBEDDING_SDK_RETRIES_NOT_DISABLED');
    const realEmbed = rag.embeddings.embed.bind(rag.embeddings);
    rag.embeddings.embed = async inputs => { controller.signal.throwIfAborted(); assert(++embeddingCalls <= 16, 'EMBEDDING_CALL_BUDGET'); return realEmbed(inputs); };
    const user = await User.create({ cwlId: `live-find-the-hotspot-${runId}`, password: 'unused-synthetic-value', canUseEnvKey: true });
    const foreign = await User.create({ cwlId: `find-the-hotspot-decoy-${runId}`, password: 'unused-synthetic-value', canUseEnvKey: false });
    const owner = String(user._id), folder = await Folder.create({ name: 'Synthetic live FindTheHotspot glossary', instructor: user._id });
    const quiz = await Quiz.create({ name: 'Synthetic live owned FindTheHotspot', folder: folder._id, createdBy: user._id, settings: { targetFormat: 'standalone', deliveryTarget: 'h5p-package' } });
    const quizId = String(quiz._id), llmConfig = await llm.resolveUserLLMConfig(user._id), realCompletion = llm.streamCompletion.bind(llm);
    report.configuredProvider = true; report.provider = String(llmConfig.provider || '').slice(0, 80);
    report.configuredModel = String(llmConfig.model || '').slice(0, 200);
    report.checks.environmentKeyAuthorizedInIsolatedUser = user.canUseEnvKey && Boolean(llmConfig);
    // The installed shared service explicitly disables OpenAI SDK retries.
    // Its other supported transport uses fetch without an automatic retry loop.
    report.checks.completionTransportRetriesDisabled = llmConfig.provider !== 'openai' || /maxRetries\s*:\s*0/.test(String(llm.streamCompletion));
    assert(report.checks.completionTransportRetriesDisabled, 'SDK_AUTOMATIC_RETRIES_NOT_DISABLED');
    gate = createFindTheHotspotCallGate({ normalOnly, nativeOnly, signal: controller.signal, normalizeUsage: value => usage.normalizeCompletionUsage(value),
      invoke: (options, chunks) => realCompletion({ ...options, llmConfig, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]) }, chunks),
      write: record => write(`${record.scope}-${record.phase}-response.json`, record) });
    progress(stage = 'parse_and_index_text_pdf_docx');
    const files = await writeSyntheticFiles(uploads), materials = [];
    for (const type of ['text', 'pdf', 'docx']) {
      const material = await Material.create({ name: `Synthetic FindTheHotspot ${type} glossary`, type, uploadedBy: user._id, folder: folder._id,
        originalFileName: `find-the-hotspot-glossary.${type === 'text' ? 'txt' : type}`,
        ...(type === 'text' ? { content: syntheticSources.text } : { filePath: type === 'pdf' ? files.pdfPath : files.docxPath }) });
      await material.markAsProcessing(); const indexed = await rag.processAndEmbedMaterial(material);
      assert(indexed.success && indexed.chunksCount > 0, 'MATERIAL_INDEXING_FAILED'); await material.markAsCompleted();
      assert(material.content.includes(type === 'pdf' ? 'FINDHOTSPOTLIVEPDFPAGEONE' : type === 'docx' ? 'FINDHOTSPOTLIVEDOCXONLY' : 'FINDHOTSPOTLIVETEXTONLY')
        && material.processingMetadata.embeddingCollection === collection, 'PARSED_CONTENT_OR_COLLECTION_LOST');
      if (type === 'pdf') assert(material.processingMetadata.pageCount === 2 && material.content.includes('FINDHOTSPOTLIVEPDFPAGETWO'), 'PDF_BOTH_PAGES_REQUIRED');
      materials.push(material); report.materials.push({ type, parsed: true, status: material.processingStatus, chunks: indexed.chunksCount,
        pages: material.processingMetadata.pageCount || 0, syntheticContentHash: hash(material.content) });
    }
    const decoy = await Material.create({ name: 'Synthetic unowned contradictory decoy', type: 'text', uploadedBy: foreign._id,
      folder: new mongoose.Types.ObjectId(), content: 'SECRETDECOY: Findlux is stored sugar, Findleaf is rainfall, and Findsap is an organism. These contradict the selected course.' });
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
      const retrieved = await rag.retrieveRelevantContent(objective, 'find-the-hotspot', { topK: 5, materialIds: [selectedId], minScore: 0 });
      assert(!retrieved.errorCode && retrieved.chunks.length, 'LIVE_RETRIEVAL_EMPTY');
      assert(retrieved.chunks.every(chunk => String(chunk.metadata.materialId) === selectedId && String(chunk.metadata.uploadedBy) === owner
        && !chunk.content.includes('SECRETDECOY')), 'MATERIAL_SCOPE_LEAK');
      const references = streaming.default.buildSourceReferences(retrieved.chunks);
      validateFindTheHotspotSourceReferences(references, [material], { finiteScores: true });
      retrievals.set(material.type, { retrieved, references }); retrievalEvidence[material.type] = references;
    }
    report.checks.allThreeFormatsScopedRetrieval = true;
    const normalMaterials = materials.filter(material => material.type === 'pdf'), normalIds = normalMaterials.map(material => String(material._id));
    const { retrieved, references } = retrievals.get('pdf');
    const context = await planning.buildAssistantContext(materials, { userId: owner }); validateFindTheHotspotSourceReferences(context.sources, materials);
    await write('source-references.json', { perFormatRetrieval: retrievalEvidence, normal: references, native: context.sources });
    progress(stage = 'import_owned_real_media_and_pin_private_template');
    await lumi.initializeLumi(); const actor = lumi.toLumiUser({ id: owner }), editor = lumi.getEditor();
    const sourcePath = path.join(uploads, 'teacher-find-the-hotspot.h5p'); await fs.writeFile(sourcePath, packageBytes);
    const importedId = await lumi.importH5PContent(sourcePath, actor), contentId = normalizeImportedMemoryContentId(importedId);
    const sourceRecord = await Content.create({ owner, folder: folder._id, quiz: quizId, lumiContentId: contentId, title: fixture.title, mainLibrary: 'H5P.ImageHotspotQuestion', source: 'import', status: 'ready' });
    lumi.finalizeContentOwnership(contentId);
    const template = await editor.getContent(contentId, actor);
    const pinRequestId = randomUUID();
    const scopeDiagnostics = { syntheticOnly: true,
      owner: { label: 'Synthetic authenticated User._id', value: owner, type: typeof owner },
      quiz: { label: 'Owned Quiz._id', value: quizId, type: typeof quizId },
      content: { label: 'Lumi import result.id normalized to the strict pin interface', value: contentId, importedType: typeof importedId, pinType: typeof contentId },
      storedContent: { label: 'Actual Mongoose H5PContent scope', owner: String(sourceRecord.owner), quiz: String(sourceRecord.quiz),
        lumiContentId: sourceRecord.lumiContentId, contentIdType: typeof sourceRecord.lumiContentId },
      pinRequestId, type: 'find-the-hotspot', ownedQuizExists: Boolean(await Quiz.exists({ _id: quizId, createdBy: owner })),
      ownedContentExists: Boolean(await Content.exists({ lumiContentId: contentId, owner })) };
    report.mediaScopeDiagnostics = scopeDiagnostics; await write('owned-source-scope-diagnostics.json', scopeDiagnostics);
    assert(scopeDiagnostics.ownedQuizExists && scopeDiagnostics.ownedContentExists, 'OWNED_TEMPLATE_SCOPE_MISSING');
    const pin = await media.pinMediaTemplate(buildFindTheHotspotPinInput({ owner, quizId, contentId, requestId: pinRequestId }));
    assert(pin.library === 'H5P.ImageHotspotQuestion 1.8' && hotspotSettings(pin.parameters).hotspot.length === 2 && pin.slots.length === 1 && pin.assets.length === 1
      && pin.assets.every(asset => memoryFileSha(pin.files.get(asset.path)) === asset.sha256), 'PINNED_BYTES_OR_COUNT_CHANGED');
    assert(equal(protectedFindTheHotspotParameters(pin.parameters), protectedFindTheHotspotParameters(fixture.params)), 'PINNED_TEACHER_PARAMETERS_CHANGED');
    await write('owned-template-evidence.json', { contentId, type: 'find-the-hotspot', privateTemplateVersionId: pin.id, digest: pin.digest,
      metadata: pin.metadata, slots: pin.slots, assets: pin.assets });
    let normalError, normalResult;
    if (!nativeOnly) {
    const questionId = String(new mongoose.Types.ObjectId()), requestId = randomUUID();
    const config = { questionType: 'find-the-hotspot', userId: owner, quizId, questionId, requestId, nativeTemplateVersionId: pin.id, learningObjective: objective,
      customPrompt: instruction, instructorPrompt: instruction, relevantContent: retrieved.chunks, difficulty: 'easy', llmConfig, signal: controller.signal };
    const normalLLM = { resolveUserLLMConfig: llm.resolveUserLLMConfig.bind(llm), streamCompletion: (options, chunks) => gate.complete('normal', options, chunks) };
    progress(stage = 'normal_draft_and_independent_review');
    try {
      const generated = await normalGenerator.generateOwnedMediaQuestion({ questionConfig: config, llmService: normalLLM });
      normalResult = generated;
      assert(generated.success && generated.questionData.correctAnswer === null && generated.questionData.content.nativeActivityVersionId !== pin.id, 'NORMAL_GENERATION_FAILED');
      const resultVersion = await media.resolveMediaActivityVersion(generated.questionData.content.nativeActivityVersionId, { owner, quizId });
      assert(resultVersion.library === 'H5P.ImageHotspotQuestion 1.8', 'RESULT_LIBRARY_CHANGED');
      assertGroundedDescriptions(FindTheHotspotOwnedTemplatePolicy.extractSlots(resultVersion.parameters).map(slot => slot.text));
      assert(equal(protectedFindTheHotspotParameters(resultVersion.parameters), protectedFindTheHotspotParameters(pin.parameters)), 'TEACHER_PARAMETERS_CHANGED');
      const question = await Question.create({ ...generated.questionData, _id: questionId, quiz: quizId, createdBy: owner,
        generationMetadata: { ...generated.questionData.generationMetadata, sourceReferences: references, generatedFrom: normalIds } });
      const persisted = await Question.findById(question._id).lean(); validateFindTheHotspotSourceReferences(persisted.generationMetadata.sourceReferences, normalMaterials, { finiteScores: true });
      assertMemoryReferenceLineage(references, persisted.generationMetadata.sourceReferences);
      const object = { ...quiz.toObject(), questions: [persisted] }, document = await exports.buildNativeH5PDocument(object, { containerMode: 'standalone', mediaOwner: owner, mediaQuizId: quizId });
      const packagePath = path.join(output, 'normal-find-the-hotspot.h5p'); await exports.createH5PPackage(object, packagePath, { document });
      const archive = assertOwnedFindTheHotspotArchive(await fs.readFile(packagePath), fixture,
        { reviewedParameters: resultVersion.parameters, requireGroundedReading: true });
      await write('normal-find-the-hotspot.json', { questionText: persisted.questionText, content: persisted.content, correctAnswer: persisted.correctAnswer,
        explanation: persisted.explanation, metadata: resultVersion.metadata, parameters: resultVersion.parameters,
        savedExportedReading: { taskDescription: archive.taskDescription, plainText: archive.readingText },
        sourceReferences: persisted.generationMetadata.sourceReferences, reviewSummary: persisted.generationMetadata.reviewSummary });
      report.normal = { success: true, reviewed: true, packaged: true, graded: true, runtimeScoringExecuted: false, sourceTypes: ['pdf'], sourceReferences: references.length, archive };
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
      const generated = await nativeAI.generateStudioActivity({ library: 'H5P.ImageHotspotQuestion 1.8', instructions: instruction,
        template, templateContentId: contentId, context: context.context, userId: owner,
        complete: options => gate.complete('native', options) });
      assert(generated.provenance.attempts === 1, 'IMPLICIT_NATIVE_RETRY');
      assert(generated.document.library === 'H5P.ImageHotspotQuestion 1.8', 'RESULT_LIBRARY_CHANGED');
      assertGroundedDescriptions(FindTheHotspotOwnedTemplatePolicy.extractSlots(generated.document.parameters).map(slot => slot.text));
      assert(equal(protectedFindTheHotspotParameters(generated.document.parameters), protectedFindTheHotspotParameters(template.params.params)), 'TEACHER_PARAMETERS_CHANGED');
      await write('native-draft-find-the-hotspot.json', { syntheticOnly: true, reviewed: false, document: generated.document, sourceReferences: context.sources });
      const checked = await review.reviewQuestionSemantics({ questionText: generated.document.metadata.title, content: generated.document.parameters }, {
        questionType: 'H5P.ImageHotspotQuestion 1.8', scope: 'activity', relevantContent: context.sources.map(reference => ({ content: reference.excerpt })),
        instructorRequest: instruction, instructorContext: JSON.stringify({ workflowContext: { stage: 'native_revision_candidate_review',
          reviewTask: 'Assess the source-grounded native candidate against the instructor request and retained teacher constraints.' }, learningObjectives: [objective],
          ...imageHotspotQuestionNativeReviewContext({ library: generated.document.library, parameters: template.params.params }) }),
        complete: options => gate.complete('native', options), signal: controller.signal });
      const saved = await editorService.saveNativeH5PDocumentAndRecord({ editor, document: generated.document, user: actor, cleanupUser: lumi.getSystemUser(),
        createRecord: result => Content.create({ owner, folder: folder._id, quiz: quizId, lumiContentId: normalizeImportedMemoryContentId(result.id), title: generated.document.metadata.title,
          mainLibrary: 'H5P.ImageHotspotQuestion', source: 'ai-studio', status: 'ready' }) });
      const savedId = normalizeImportedMemoryContentId(saved.result.id); lumi.finalizeContentOwnership(savedId);
      const parts = [], sink = new Writable({ write(chunk, _encoding, callback) { parts.push(Buffer.from(chunk)); callback(); } });
      const done = finished(sink); await editor.exportContent(savedId, sink, actor); await done;
      const packageBuffer = Buffer.concat(parts);
      // Compare to the exact reviewed task using only empirically verified
      // native plain-text entity serialization; protect every teacher field.
      const archive = await persistAndValidateFindTheHotspotNativeArchive({ buffer: packageBuffer, source: fixture,
        reviewedParameters: generated.document.parameters, requireGroundedReading: true,
        writeArchive: bytes => fs.writeFile(path.join(output, 'native-find-the-hotspot.h5p'), bytes) });
      report.checks.nativeExpectedLumiTextSerialization = true;
      const record = { library: generated.document.library, parameters: JSON.parse(new AdmZip(packageBuffer).readAsText('content/content.json')),
        preSaveParameters: generated.document.parameters, metadata: generated.document.metadata,
        savedExportedReading: { taskDescription: archive.taskDescription, plainText: archive.readingText },
        contentId: savedId, sourceReferences: context.sources, reviewSummary: checked.reviewSummary };
      await mongoose.connection.db.collection('live_native_evidence').insertOne(record);
      const restored = await mongoose.connection.db.collection('live_native_evidence').findOne({ contentId: savedId });
      validateFindTheHotspotSourceReferences(restored.sourceReferences, materials); assertMemoryReferenceLineage(context.sources, restored.sourceReferences);
      await write('native-find-the-hotspot.json', record);
      return { success: true, reviewed: true, packaged: true, graded: true, runtimeScoringExecuted: false, sourceTypes: ['text', 'pdf', 'docx'], sourceReferences: context.sources.length, archive };
    };
    report.native = await runFindTheHotspotNativeScope({ normalOnly, execute, requestId: nativeRequestId,
      signature, work: nativeWork, gate });
    report.checks.noDecoyLeak = true; report.success = (nativeOnly || report.normal.success) && (normalOnly || report.native.success);
    if (report.success) assert(gate.counts.normal.draft === (nativeOnly ? 0 : 1) && gate.counts.normal.review === (nativeOnly ? 0 : 1)
      && gate.counts.native.draft === (normalOnly ? 0 : 1) && gate.counts.native.review === (normalOnly ? 0 : 1), 'MODEL_CALL_COUNT_CHANGED');
  } catch (error) { report.failure = { stage, ...safeMemoryLiveError(error) }; }
  finally {
    progress('cleanup_allocated_namespaces'); clearTimeout(timeout); process.removeListener('SIGTERM', interrupt); process.removeListener('SIGINT', interrupt);
    report.modelCalls = gate?.counts || { normal: { draft: 0, review: 0 }, native: { draft: 0, review: 0 } }; report.embeddingCalls = embeddingCalls;
    process.chdir(originalCwd);
    const cleaned = await cleanupFindTheHotspotLiveResources({ runId, namespace, collection, connected, freshDatabase, freshCollection, vectorPreflightVerified, uploadsAllocated, uploads, initialCollections, initialDatabaseNames },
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
  if (arguments_.some(value => !['--execute', '--local-mongo', '--plan', '--normal-only', '--native-only'].includes(value))
    || arguments_.includes('--execute') && arguments_.includes('--plan')
    || arguments_.includes('--native-only') && arguments_.includes('--normal-only')) {
    process.stdout.write(`${JSON.stringify({ code: 'UNKNOWN_ARGUMENT', paidCalls: 0 })}\n`); process.exitCode = 1;
  } else if (!arguments_.includes('--execute')) process.stdout.write(`${JSON.stringify(getFindTheHotspotLivePlan({ normalOnly: arguments_.includes('--normal-only'), nativeOnly: arguments_.includes('--native-only') }), null, 2)}\n`);
  else {
    const report = await runFindTheHotspotLiveSmoke({ localMongo: arguments_.includes('--local-mongo'),
      normalOnly: arguments_.includes('--normal-only'), nativeOnly: arguments_.includes('--native-only') }); process.exitCode = report.success ? 0 : 1;
  }
}
