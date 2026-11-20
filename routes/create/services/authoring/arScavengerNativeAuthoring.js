import H5PContent from '../../models/H5PContent.js';
import { AuthoringSession, AuthoringVersion } from '../../models/StudioAuthoring.js';
import { getEditor, toLumiUser } from '../lumiService.js';
import { getStudioCatalog } from '../h5pStudioCatalog.js';
import { AR_SCAVENGER_LIBRARY, AR_SCAVENGER_NATIVE_REVIEW_GUIDANCE,
  mergeArScavengerExactPatches, stripArScavengerWritableFields } from '../arScavengerActivityContracts.js';
import { arScavengerGenerationContract, AR_SCAVENGER_REVIEW_CONTEXT_VERSION } from '../arScavengerQuestionStrategy.js';
import { admitArScavengerStoreInventory } from '../arScavengerStoreInventory.js';
import { buildArScavengerReferenceDocument, assertArScavengerReferenceDocument, materializeArScavengerDocument,
  arNativeJSON, arNativeDigest, readArNativeFile, stableArNativeSlots } from '../arScavengerDocumentService.js';
import { reviewQuestionSemantics } from '../questionSemanticReview.js';
import { QUESTION_REVIEW_POLICY_VERSION, QUESTION_REVIEW_VERDICT_FIELDS, assessLearningGoalCoverage } from '../questionReviewContract.js';
import { fail } from './authoringContracts.js';

export const AR_NATIVE_REVIEW_VERSION = 'native-owned-ar-reading-v1';
export const isArScavengerLibrary = library => library === AR_SCAVENGER_LIBRARY;
const same = (a, b) => arNativeDigest(a) === arNativeDigest(b);
const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/u.test(value);
const contentId = value => typeof value === 'string' && /^[\w-]{1,200}$/u.test(value);
const invalid = message => fail(message || 'The owned AR reading or its complete resource checkpoint changed. Request a new revision.', 409, 'AUTHORING_AR_CONTRACT');
export { stableArNativeSlots } from '../arScavengerDocumentService.js';
const reviewed = summary => summary?.kind === 'semantic' && summary.policyVersion === QUESTION_REVIEW_POLICY_VERSION
  && QUESTION_REVIEW_VERDICT_FIELDS.every(field => summary.checks?.[field] === true);
// Historical accepted checkpoints keep their original verdict and complete
// ownership/asset binding. Every newly authored revision receives v2 review.
const readableReviewContexts = new Set(['ar-scavenger-teacher-reading-review-v1', AR_SCAVENGER_REVIEW_CONTEXT_VERSION]);
export const AR_NATIVE_ASSET_CONTRACT = 'native-ar-assets-v1';
export function buildArNativeAssetContract({ session, document }) {
  const reference = arNativeJSON({ ...document, packaging: { arScavenger: document?.packaging?.arScavenger } });
  assertArScavengerReferenceDocument(reference);
  return { version: AR_NATIVE_ASSET_CONTRACT, owner: String(session.owner), sessionId: String(session._id), document: reference };
}
export function assertArNativeAssetContract({ session, contract }) {
  if (contract?.version !== AR_NATIVE_ASSET_CONTRACT || contract.owner !== String(session.owner) || contract.sessionId !== String(session._id)
    || Object.keys(contract).sort().join(',') !== 'document,owner,sessionId,version') invalid('The AR version has no complete owned asset checkpoint. Reopen and copy its saved template.');
  return assertArScavengerReferenceDocument(contract.document);
}

/** Owner-only full closure read, including relative model resources. Manual
 * clone parameters may differ, but every file still comes from this owner. */
export function createOwnedArScavengerReader({
  findRecord = query => H5PContent.findOne(query), editor = getEditor, catalog = getStudioCatalog
} = {}) {
  return async function readOwnedArScavenger({ owner, contentId: sourceId, parameters, metadata, guard = async () => {}, signal } = {}) {
    if (!id(String(owner)) || !contentId(sourceId)) invalid('Choose an owned saved AR activity.');
    const fresh = async () => { signal?.throwIfAborted(); await guard(); signal?.throwIfAborted(); };
    const owned = async () => {
      const row = await findRecord({ lumiContentId: sourceId, owner });
      if (!row || String(row.owner) !== String(owner) || row.lumiContentId !== sourceId) invalid('The owned AR activity is unavailable.');
    };
    await fresh(); await owned();
    const runtime = editor(); if (!runtime) fail('The H5P runtime is starting. Retry shortly.', 503);
    const user = toLumiUser({ id: String(owner) }), before = await runtime.getContent(sourceId, user);
    if (before?.library !== AR_SCAVENGER_LIBRARY) invalid('Choose the exact saved AR Scavenger 1.4 template.');
    const source = { library: before.library, parameters: arNativeJSON(parameters ?? before.params.params), metadata: arNativeJSON(metadata ?? before.params.metadata) };
    const admitted = await admitArScavengerStoreInventory({ document: source, libraries: catalog().libraries,
      readAsset: async filename => { await fresh(); return readArNativeFile(runtime, sourceId, filename, user); } });
    const after = await runtime.getContent(sourceId, user);
    if (after?.library !== before.library || !same(after.params, before.params)) invalid();
    await owned(); await fresh();
    const document = buildArScavengerReferenceDocument({ ...source, typedAssets: admitted.typedAssets, libraries: catalog().libraries });
    return { document, files: admitted.files, typedAssets: admitted.typedAssets, scoringPolicy: admitted.scoringPolicy,
      fingerprint: arNativeDigest(document), slots: stableArNativeSlots(source.parameters), sourceContentId: sourceId };
  };
}
export const readOwnedArScavenger = createOwnedArScavengerReader();

export function createArScavengerRevisionSourceResolver({
  findVersion = query => AuthoringVersion.findOne(query), isCurrent = query => AuthoringSession.exists(query), read = readOwnedArScavenger
} = {}) {
  return async function resolveArScavengerRevisionSource({ session, baseVersionId, expectedContentId, guard = async () => {}, signal } = {}) {
    const owner = String(session.owner), sessionId = String(session._id);
    if (![owner, sessionId, baseVersionId].every(id) || !contentId(expectedContentId)) invalid('Choose the current owned AR version.');
    const current = async () => {
      await guard(); signal?.throwIfAborted();
      if (!await isCurrent({ _id: sessionId, owner, currentVersionId: baseVersionId })) invalid('The current AR activity changed.');
    };
    await current();
    const query = { _id: baseVersionId, owner, sessionId }, version = await findVersion(query);
    if (!version || String(version._id) !== baseVersionId || String(version.owner) !== owner || String(version.sessionId) !== sessionId
      || version.library !== AR_SCAVENGER_LIBRARY || version.contentId !== expectedContentId || version.representation !== 'native-fork') invalid();
    const binding = value => ({ id: String(value._id), owner: String(value.owner), sessionId: String(value.sessionId), library: value.library,
      contentId: value.contentId, representation: value.representation });
    const snapshot = arNativeJSON(binding(version));
    const source = await read({ owner, contentId: expectedContentId, guard, signal });
    const after = await findVersion(query); if (!after || !same(binding(after), snapshot)) invalid();
    await current();
    return { ...source, baseVersionId };
  };
}
export const resolveArScavengerRevisionSource = createArScavengerRevisionSourceResolver();

export function assertArScavengerNativeReference({ session, contract, document, libraries = getStudioCatalog().libraries }) {
  const ref = contract?.arScavenger;
  if (contract?.library !== AR_SCAVENGER_LIBRARY || ref?.version !== AR_NATIVE_REVIEW_VERSION
    || ref.owner !== String(session.owner) || ref.sessionId !== String(session._id) || !id(ref.baseVersionId) || !contentId(ref.sourceContentId)
    || !readableReviewContexts.has(ref.reviewContextVersion) || !reviewed(ref.reviewSummary)
    || Object.keys(ref).sort().join(',') !== 'baseVersionId,candidateSHA256,originalDocument,owner,protectedSHA256,questionData,reviewContextVersion,reviewSummary,sessionId,sourceContentId,sourceFingerprint,version') invalid();
  if (contract.kind === 'revision' && (contract.baseVersionId !== ref.baseVersionId || contract.templateContentId !== ref.sourceContentId
    || contract.arScavengerSourceFingerprint !== ref.sourceFingerprint)) invalid();
  const original = assertArScavengerReferenceDocument(ref.originalDocument, { libraries });
  if (arNativeDigest(original) !== ref.sourceFingerprint) invalid();
  const template = { library: original.library, parameters: original.parameters, metadata: original.metadata, slots: stableArNativeSlots(original.parameters) };
  const question = arScavengerGenerationContract.normalize(ref.questionData, template);
  if (!same(question, ref.questionData)) invalid();
  const candidateParameters = mergeArScavengerExactPatches(original.parameters, template.slots, question.content.textPatches);
  if (arNativeDigest(stripArScavengerWritableFields(candidateParameters)) !== ref.protectedSHA256
    || ref.protectedSHA256 !== arNativeDigest(stripArScavengerWritableFields(original.parameters))) invalid();
  const expected = buildArScavengerReferenceDocument({ parameters: candidateParameters, metadata: original.metadata,
    typedAssets: original.packaging.arScavenger.assets, libraries });
  if (ref.candidateSHA256 !== arNativeDigest(expected) || document !== undefined && !same(document, expected)) invalid();
  return { reference: ref, document: expected, questionData: question };
}

export function createArScavengerNativeAuthoring({ review = reviewQuestionSemantics } = {}) {
  return async function buildArScavengerNativeCandidate({ session, plan, context, revisionSource, completeDraft, completeReview, fresh, signal }) {
    if (!isArScavengerLibrary(plan.library) || plan.kind !== 'revision' || revisionSource?.baseVersionId !== plan.baseVersionId
      || revisionSource.fingerprint !== plan.arScavengerSourceFingerprint || revisionSource.sourceContentId !== plan.templateContentId) invalid('Resolve a complete current owned AR template before requesting reading revisions.');
    if (arScavengerGenerationContract.changesProtected(plan.instructions)) fail('AR AI can revise only existing enabled readings. Use the official editor for markers, models, questions, answers, feedback or settings.', 400, 'H5P_AI_INPUT');
    const original = assertArScavengerReferenceDocument(revisionSource.document), template = { library: original.library,
      parameters: original.parameters, metadata: original.metadata, slots: stableArNativeSlots(original.parameters) };
    const relevantContent = context.sources.map(source => ({ content: source.excerpt || '' }));
    const learningObjective = context.objectives.map(item => item.text).join('\n\n');
    const workflow = 'This revision is explicitly requested for the current owned saved AR activity. Produce a candidate for later Accept changes; the planning card is outside the native document and has already been approved. Review every retained original topic, inherited question/key and exclusion. AI does not inspect markers, camera pixels or models.';
    const instructorContext = [arScavengerGenerationContract.reviewContext(template), workflow, learningObjective, AR_SCAVENGER_NATIVE_REVIEW_GUIDANCE].join('\n\n');
    if (instructorContext.length > 16000) fail('The full original AR review context exceeds its limit. Save a smaller template.', 400, 'H5P_AI_INPUT');
    const prompt = arScavengerGenerationContract.prompt({ template, questionConfig: { customPrompt: plan.instructions, learningObjective, relevantContent, courseContext: workflow } });
    await fresh(); signal?.throwIfAborted();
    const response = await completeDraft({ prompt, temperature: 0.2, maxTokens: 12000, jsonMode: true,
      jsonSchema: { name: 'native_ar_scavenger_reading', schema: arScavengerGenerationContract.schema(template) }, signal });
    let question;
    try { question = arScavengerGenerationContract.normalize(response.content, template); }
    catch (error) { throw Object.assign(error, { code: 'H5P_AI_INVALID', status: 422 }); }
    const parameters = mergeArScavengerExactPatches(original.parameters, template.slots, question.content.textPatches);
    await fresh(); signal?.throwIfAborted();
    const requiredLearningGoals = context.objectives.map(item => ({ id: item.id, text: item.text }));
    const reviewInput = { questionText: question.questionText, explanation: question.explanation, correctAnswer: null, content: arNativeJSON(parameters) };
    const checked = await review(arNativeJSON(reviewInput), { questionType: AR_SCAVENGER_LIBRARY, scope: 'activity', relevantContent,
      instructorContext, instructorRequest: plan.instructions, requiredLearningGoals,
      complete: async options => { await fresh(); return completeReview(options); }, signal });
    if (!reviewed(checked.reviewSummary) || !same({ questionText: checked.questionText, explanation: checked.explanation,
      correctAnswer: checked.correctAnswer, content: checked.content }, reviewInput)
      || !assessLearningGoalCoverage(requiredLearningGoals, checked.reviewSummary.goalCoverage).valid) invalid();
    await fresh(); signal?.throwIfAborted();
    const document = buildArScavengerReferenceDocument({ parameters, metadata: original.metadata, typedAssets: original.packaging.arScavenger.assets });
    const arScavenger = { version: AR_NATIVE_REVIEW_VERSION, owner: String(session.owner), sessionId: String(session._id),
      baseVersionId: plan.baseVersionId, sourceContentId: plan.templateContentId, sourceFingerprint: revisionSource.fingerprint,
      originalDocument: arNativeJSON(original), questionData: arNativeJSON(question), candidateSHA256: arNativeDigest(document),
      protectedSHA256: arNativeDigest(stripArScavengerWritableFields(original.parameters)), reviewContextVersion: AR_SCAVENGER_REVIEW_CONTEXT_VERSION,
      reviewSummary: arNativeJSON(checked.reviewSummary) };
    assertArScavengerNativeReference({ session, contract: { library: AR_SCAVENGER_LIBRARY, arScavenger }, document });
    await fresh(); return { document, arScavenger, reviewSummary: checked.reviewSummary };
  };
}
export const buildArScavengerNativeCandidate = createArScavengerNativeAuthoring();
export async function materializeArScavengerForVersion({ document, session, contract, fresh, resolveSource = resolveArScavengerRevisionSource }) {
  const { reference } = assertArScavengerNativeReference({ session, contract, document });
  await fresh();
  const source = await resolveSource({ session, baseVersionId: reference.baseVersionId, expectedContentId: reference.sourceContentId });
  if (source.fingerprint !== reference.sourceFingerprint) invalid();
  const result = await materializeArScavengerDocument(document, { readAsset: filename => source.files.get(filename) });
  await fresh(); return result;
}
