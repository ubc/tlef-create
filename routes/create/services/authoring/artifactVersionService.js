import { assertSavedMaterialImageNative } from '../materialImageQuestionSavedNative.js';
import { MATERIAL_IMAGE_REVIEW_POLICY_VERSION } from '../materialImageQuestionContracts.js';
import { materializeMaterialImageForVersion } from './materialImageNativeAuthoring.js';
import mongoose from 'mongoose';
import Quiz from '../../models/Quiz.js';
import Question from '../../models/Question.js';
import LearningObjective from '../../models/LearningObjective.js';
import H5PContent from '../../models/H5PContent.js';
import { AuthoringSession, AuthoringVersion, AuthoringRun, AuthoringMessage } from '../../models/StudioAuthoring.js';
import { getEditor, getSystemUser, toLumiUser, finalizeContentOwnership } from '../lumiService.js';
import { buildNativeH5PDocument } from '../h5pExportService.js';
import { buildH5PSourceFingerprint, saveNativeH5PDocumentAndRecord } from '../h5pEditorService.js';
import { collectTemplateMedia, studioMediaPaths } from '../h5pStudioSemantics.js';
import { getStudioCatalog, libraryProblems } from '../h5pStudioCatalog.js';
import { freeQuestionMutation, withQuestionMutation } from '../questionPublication.js';
import { digest, fail, stableId } from './authoringContracts.js';
import { studioQuestionContainer } from './authoringActivityCapabilities.js';
import { validateNativeSourceContract } from './nativeActivityAuthoring.js';
import { validateAuthoringSourceContract } from './authoringSourceContract.js';
import { mapH5PMediaPaths } from '../../utils/h5pMediaReferences.js';
import { assertAudioNarrationNativeReference, materializeAudioNarrationForVersion } from './audioNarrationNativeAuthoring.js';
import { assertIFrameTextNativeReference, materializeIFrameTextForVersion } from './iframeTextNativeAuthoring.js';
import { assertPersistedIFrameTextAssets, buildIFrameTextDocument, materializeIFrameTextDocument, sameIFrameTextJSON } from '../iframeTextDocumentService.js';
import { AR_SCAVENGER_LIBRARY } from '../arScavengerActivityContracts.js';
import { readOwnedArScavenger, assertArScavengerNativeReference, materializeArScavengerForVersion,
  buildArNativeAssetContract, assertArNativeAssetContract } from './arScavengerNativeAuthoring.js';
import { materializeArScavengerDocument, assertPersistedArScavengerDocument, arNativeDigest } from '../arScavengerDocumentService.js';

const plain = value => JSON.parse(JSON.stringify(value));
// Compare every field this workflow may replace, not merely the H5P-rendered
// text. JSON normalization keeps Mongoose subdocuments and stored snapshots
// equivalent, including schema toJSON transforms.
export function courseFingerprint(value) {
  const quiz = plain(value);
  const canonical = input => Array.isArray(input) ? input.map(canonical)
    : input && typeof input === 'object' ? Object.fromEntries(Object.keys(input).sort().map(key => [key, canonical(input[key])])) : input;
  return digest(canonical({ name: quiz.name, materials: quiz.materials, settings: quiz.settings,
    chapters: quiz.chapters, questions: (quiz.questions || []).map(cleanRecord),
    learningObjectives: (quiz.learningObjectives || []).map(cleanRecord) }));
}

export async function readCourseSnapshot(session) {
  const quiz = await Quiz.findOne({ _id: session.quizId, createdBy: session.owner, folder: session.courseId })
    .populate('learningObjectives').populate('questions');
  if (!quiz) fail('The linked Learning Object is no longer available.', 404);
  return { snapshot: plain(quiz), fingerprint: courseFingerprint(quiz), h5pFingerprint: buildH5PSourceFingerprint(quiz) };
}

export async function readNative(contentId, owner) {
  const record = await H5PContent.findOne({ lumiContentId: contentId, owner });
  if (!record) fail('This activity is no longer available.', 404);
  const editor = getEditor();
  if (!editor) fail('The H5P runtime is starting. Try again shortly.', 503);
  return editor.getContent(contentId, toLumiUser({ id: String(owner) }));
}

// Preserve all native fields and subContentIds while redirecting only verified
// media references to Lumi's copy-from-content mechanism.
export function copyMediaReferences(parameters, media) {
  return mapH5PMediaPaths(parameters, path => media.get(path)?.path);
}

export async function cloneDocument(contentId, owner, parameters, metadata) {
  const native = await readNative(contentId, owner);
  const params = parameters ?? native.params.params;
  if (native.library === AR_SCAVENGER_LIBRARY) {
    const source = await readOwnedArScavenger({ owner: String(owner), contentId, parameters: params, metadata: metadata ?? native.params.metadata });
    return materializeArScavengerDocument(source.document, { readAsset: filename => source.files.get(filename) });
  }
  const containsAR = value => Array.isArray(value) ? value.some(containsAR) : value && typeof value === 'object'
    && (value.library === AR_SCAVENGER_LIBRARY || Object.entries(value).some(([key, child]) => !['metadata', 'copyright'].includes(key) && containsAR(child)));
  if (containsAR(params)) fail('Copy AR Scavenger as a standalone saved activity so its complete model resource closure can be preserved.', 422, 'AUTHORING_AR_CONTAINER');
  const explicitRemoteSource = value => {
    if (typeof value !== 'string' || !/^https?:\/\//iu.test(value)) return false;
    try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname); } catch { return false; }
  };
  const localIFrame = (library, parameters) => library === 'H5P.IFrameEmbed 1.0' && !explicitRemoteSource(parameters?.source);
  const containsLocalIFrame = value => Array.isArray(value) ? value.some(containsLocalIFrame)
    : value && typeof value === 'object' && (localIFrame(value.library, value.params)
      || Object.entries(value).some(([key, child]) => !['metadata', 'copyright'].includes(key) && containsLocalIFrame(child)));
  if (localIFrame(native.library, params) || containsLocalIFrame(params)) {
    fail('Create a new plain reading activity. Copying or restoring this iframe version is not supported yet.', 422, 'AUTHORING_IFRAME_TEXT_CLONE_UNSUPPORTED');
  }
  const media = collectTemplateMedia(native.library, params, getStudioCatalog().libraries, contentId);
  return { library: native.library, parameters: copyMediaReferences(params, media),
    metadata: metadata || native.params.metadata };
}

/** Reuse and Accept must validate the actual owned SDK resource, not merely a
 * generation checkpoint left before an interrupted version write. */
export async function assertSavedIFrameTextVersion({ session, contract, contentId, assertActive = async () => {} }) {
  await assertActive();
  const reference = assertIFrameTextNativeReference({ session, contract });
  const owned = async () => {
    const record = await H5PContent.findOne({ lumiContentId: contentId, owner: session.owner, authoringSessionId: session._id });
    if (!record || String(record.owner) !== String(session.owner) || record.lumiContentId !== contentId
      || String(record.authoringSessionId) !== String(session._id)) fail('The saved reading is no longer available in this workspace.', 409, 'AUTHORING_IFRAME_TEXT_CONTRACT');
  };
  await owned();
  const editor = getEditor();
  if (!editor) fail('The H5P runtime is starting. Retry to verify the saved reading.', 503);
  const expected = materializeIFrameTextDocument(buildIFrameTextDocument({ content: reference.questionData.content }));
  const before = await editor.getContent(contentId, getSystemUser());
  await assertPersistedIFrameTextAssets(editor, contentId, expected, getSystemUser());
  const after = await editor.getContent(contentId, getSystemUser());
  if (before?.library !== expected.library || after?.library !== expected.library
    || !sameIFrameTextJSON(before.params?.params, expected.parameters) || !sameIFrameTextJSON(after.params, before.params)) {
    fail('The saved reading changed after review. Request a new proposal.', 409, 'AUTHORING_IFRAME_TEXT_CONTRACT');
  }
  await owned(); await assertActive();
}

export async function assertSavedArScavengerVersion({ session, assetContract, sourceContract, contentId, assertActive = async () => {} }) {
  await assertActive();
  const expected = assertArNativeAssetContract({ session, contract: assetContract });
  if (sourceContract) {
    const generated = assertArScavengerNativeReference({ session, contract: sourceContract });
    if (arNativeDigest(generated.document) !== arNativeDigest(expected)) fail('The AR version asset checkpoint differs from its reviewed candidate.', 409, 'AUTHORING_AR_CONTRACT');
  }
  const owned = async () => {
    const record = await H5PContent.findOne({ lumiContentId: contentId, owner: session.owner, authoringSessionId: session._id });
    if (!record || String(record.owner) !== String(session.owner) || record.lumiContentId !== contentId
      || String(record.authoringSessionId) !== String(session._id)) fail('The saved AR version is unavailable in this workspace.', 409, 'AUTHORING_AR_CONTRACT');
  };
  await owned();
  const editor = getEditor(); if (!editor) fail('The H5P runtime is starting. Retry to verify AR resources.', 503);
  await assertPersistedArScavengerDocument(editor, contentId, expected, getSystemUser());
  await owned(); await assertActive();
}

export async function createVersion({ session, run, snapshot, document, title, summary, changes = [],
  representation = 'course-linked', restoredFromId, sourceFingerprint, reviewSummary, sourceReferences, nativeSourceContract, nativeAssetContract, authoringSourceContract, teachingBrief, nativeTeachingSources, assertActive = async () => {} }) {
  const generatedMaterialImage = Boolean(document?.packaging?.materialImageQuestion || nativeSourceContract?.materialImageQuestion);
  if (generatedMaterialImage && (nativeSourceContract?.reviewPolicyVersion !== MATERIAL_IMAGE_REVIEW_POLICY_VERSION
    || nativeSourceContract.materialImageQuestion?.question?.reviewSummary?.policyVersion !== MATERIAL_IMAGE_REVIEW_POLICY_VERSION)) {
    fail('Create a new image proposal with the current option-feedback review before saving a candidate.', 409, 'AUTHORING_CONTRACT_CHANGED');
  }
  if (representation === 'course-linked' && authoringSourceContract) {
    await validateAuthoringSourceContract({ session, contract: authoringSourceContract, guard: assertActive });
  }
  const generatedAudio = Boolean(document?.packaging?.generatedAudio || nativeSourceContract?.audioNarration);
  const generatedIFrame = Boolean(document?.packaging?.iframeText || nativeSourceContract?.iframeText);
  const arDocument = document?.library === AR_SCAVENGER_LIBRARY;
  const generatedAR = Boolean(nativeSourceContract?.arScavenger);
  if (generatedAR && !arDocument) fail('Keep the exact standalone reviewed AR document.', 409, 'AUTHORING_AR_CONTRACT');
  if (arDocument) {
    if (representation !== 'native-fork') fail('AR Scavenger requires its standalone native version.', 409, 'AUTHORING_AR_CONTRACT');
    const derived = buildArNativeAssetContract({ session, document });
    if (nativeAssetContract && arNativeDigest(nativeAssetContract) !== arNativeDigest(derived)) fail('The AR resource checkpoint changed.', 409, 'AUTHORING_AR_CONTRACT');
    nativeAssetContract = derived;
  }
  const fresh = async () => {
    await assertActive();
    if (generatedMaterialImage) {
      if (representation !== 'native-fork') fail('A visual candidate requires its owned native source contract.', 409, 'AUTHORING_CONTRACT_CHANGED');
      await validateNativeSourceContract({ session, contract: nativeSourceContract });
      await assertActive();
    }
    if (generatedAudio) {
      if (representation !== 'native-fork') fail('Generated native audio requires its owned authoring contract.', 409, 'AUTHORING_AUDIO_CONTRACT');
      assertAudioNarrationNativeReference({ session, contract: nativeSourceContract, document });
      await validateNativeSourceContract({ session, contract: nativeSourceContract });
      await assertActive();
    }
    if (generatedIFrame) {
      if (representation !== 'native-fork') fail('Generated native reading requires its owned authoring contract.', 409, 'AUTHORING_IFRAME_TEXT_CONTRACT');
      assertIFrameTextNativeReference({ session, contract: nativeSourceContract, document });
      await validateNativeSourceContract({ session, contract: nativeSourceContract });
      await assertActive();
    }
    if (generatedAR) {
      assertArScavengerNativeReference({ session, contract: nativeSourceContract, document });
      await validateNativeSourceContract({ session, contract: nativeSourceContract, guard: assertActive });
      await assertActive();
    }
  };
  if (generatedMaterialImage || generatedAudio || generatedIFrame || arDocument || generatedAR) await fresh();
  await Promise.all([AuthoringVersion.init(), H5PContent.init()]);
  const previous = await AuthoringVersion.findOne({ owner: session.owner, runId: run._id });
  const verifyPrevious = async value => {
    if (generatedMaterialImage) {
      if (String(value.owner) !== String(session.owner) || String(value.sessionId) !== String(session._id) || value.representation !== 'native-fork' || digest(value.nativeSourceContract) !== digest(nativeSourceContract)) fail('The saved visual candidate changed.', 409, 'AUTHORING_CONTRACT_CHANGED');
      const actual = await assertSavedMaterialImageNative({ session, contract: nativeSourceContract, contentId: value.contentId, assertActive });
      if (!value.nativeAssetContract || digest(actual) !== digest(value.nativeAssetContract)) fail('The saved visual resource changed.', 409, 'AUTHORING_CONTRACT_CHANGED');
      await fresh();
    }
    if (arDocument || generatedAR) {
      if (String(value.owner) !== String(session.owner) || String(value.sessionId) !== String(session._id) || value.library !== AR_SCAVENGER_LIBRARY
        || value.representation !== 'native-fork' || arNativeDigest(value.nativeAssetContract) !== arNativeDigest(nativeAssetContract)
        || generatedAR && arNativeDigest(value.nativeSourceContract) !== arNativeDigest(nativeSourceContract)) fail('The saved AR version changed.', 409, 'AUTHORING_AR_CONTRACT');
      await fresh(); await assertSavedArScavengerVersion({ session, assetContract: nativeAssetContract,
        ...(generatedAR ? { sourceContract: nativeSourceContract } : {}), contentId: value.contentId, assertActive }); await fresh();
    }
    if (!generatedIFrame) return;
    if (String(value.owner) !== String(session.owner) || String(value.sessionId) !== String(session._id)
      || value.library !== document.library || value.representation !== 'native-fork'
      || !sameIFrameTextJSON(value.nativeSourceContract, nativeSourceContract)) fail('The saved reading version changed.', 409, 'AUTHORING_IFRAME_TEXT_CONTRACT');
    await fresh();
    await assertSavedIFrameTextVersion({ session, contract: nativeSourceContract, contentId: value.contentId, assertActive });
    await fresh();
  };
  if (previous) { await verifyPrevious(previous); return previous; }
  const operation = `authoring-${run._id}`;
  let versionLibrary = document?.library;
  let content = await H5PContent.findOne({ owner: session.owner, authoringOperation: operation });
  if (!content) {
    const parent = session.currentVersionId ? await AuthoringVersion.findOne({ _id: session.currentVersionId, owner: session.owner }) : null;
    const parentContent = parent ? await H5PContent.findOne({ lumiContentId: parent.contentId, owner: session.owner }).select('sourceFingerprint') : null;
    // Preserve the source revision supplied by the course reader. Native forks
    // inherit provenance; publishing a linked version refreshes it afterward.
    const sourceRevision = sourceFingerprint || parentContent?.sourceFingerprint;
    let native = document || await buildNativeH5PDocument(snapshot, { containerMode: studioQuestionContainer(snapshot?.settings?.targetFormat),
      mediaOwner: String(session.owner), mediaQuizId: String(session.quizId) });
    if (generatedMaterialImage) native = await materializeMaterialImageForVersion({ document: native, session, contract: nativeSourceContract, fresh });
    if (generatedAudio) native = await materializeAudioNarrationForVersion({ document: native, session, contract: nativeSourceContract, fresh });
    if (generatedIFrame) native = await materializeIFrameTextForVersion({ document: native, session, contract: nativeSourceContract, fresh });
    if (generatedAR) native = await materializeArScavengerForVersion({ document: native, session, contract: nativeSourceContract, fresh });
    versionLibrary = native.library;
    const editor = getEditor();
    if (!editor) fail('The H5P runtime is starting. Retry to prepare the saved content.', 503);
    await fresh();
    const expectedMedia = studioMediaPaths(native.parameters).length;
    const saved = await saveNativeH5PDocumentAndRecord({ editor, document: native,
      user: toLumiUser({ id: String(session.owner) }), cleanupUser: getSystemUser(),
      ...(generatedMaterialImage || generatedIFrame || arDocument ? { assertActive: fresh } : {}),
      createRecord: async result => {
        await fresh();
        if (generatedIFrame) await assertPersistedIFrameTextAssets(editor, result.id, native, getSystemUser());
        if (arDocument) await assertPersistedArScavengerDocument(editor, result.id, native, getSystemUser());
        // Check copied files before the unique receipt becomes discoverable.
        const persisted = await editor.getContent(result.id, getSystemUser());
        const paths = studioMediaPaths(persisted.params.params);
        if (paths.length !== expectedMedia) fail('The activity media could not be copied. The previous version is preserved.', 422);
        for (const path of paths) {
          if (/^https:\/\//.test(path)) continue;
          if (!path || path.split('/').includes('..') || !await editor.contentManager.contentFileExists(result.id, path)) {
            fail('An activity media file is missing. The previous version is preserved.', 422);
          }
        }
        return H5PContent.create({ owner: session.owner, folder: session.courseId, quiz: session.quizId,
          lumiContentId: result.id, title: title || native.metadata.title, mainLibrary: native.library.split(' ')[0],
          source: 'generated', status: 'draft', authoringSessionId: session._id, authoringOperation: operation,
          sourceFingerprint: sourceRevision });
      }
    });
    content = saved.record;
    finalizeContentOwnership(saved.result.id);
  }
  if (!versionLibrary) versionLibrary = (await readNative(content.lumiContentId, session.owner)).library;
  await fresh();
  if (generatedMaterialImage) {
    const actual = await assertSavedMaterialImageNative({ session, contract: nativeSourceContract, contentId: content.lumiContentId, assertActive });
    if (nativeAssetContract && digest(actual) !== digest(nativeAssetContract)) fail('The saved visual image changed.', 409, 'AUTHORING_CONTRACT_CHANGED');
    nativeAssetContract = actual;
    await fresh();
  }
  if (generatedIFrame) {
    await assertSavedIFrameTextVersion({ session, contract: nativeSourceContract, contentId: content.lumiContentId, assertActive });
    await fresh();
  }
  if (arDocument || generatedAR) {
    await assertSavedArScavengerVersion({ session, assetContract: nativeAssetContract,
      ...(generatedAR ? { sourceContract: nativeSourceContract } : {}), contentId: content.lumiContentId, assertActive });
    await fresh();
  }
  const reserved = await AuthoringSession.findOneAndUpdate({ _id: session._id, owner: session.owner },
    { $inc: { versionCounter: 1 } }, { new: true });
  if (!reserved) fail('Task no longer available.', 404);
  try {
    return await AuthoringVersion.create({ owner: session.owner, sessionId: session._id, runId: run._id,
      number: reserved.versionCounter, parentId: session.currentVersionId, restoredFromId,
      title: title || content.title, library: versionLibrary, summary, changes, representation, snapshot, reviewSummary, sourceReferences, nativeSourceContract, nativeAssetContract, authoringSourceContract, teachingBrief, nativeTeachingSources,
      fingerprint: snapshot ? courseFingerprint(snapshot) : digest(document), contentId: content.lumiContentId });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const recovered = await AuthoringVersion.findOne({ owner: session.owner, runId: run._id });
    if (!recovered) throw error;
    await verifyPrevious(recovered);
    return recovered;
  }
}

const cleanRecord = value => {
  const copy = plain(value);
  for (const key of ['_id', 'id', '__v', 'createdAt', 'updatedAt']) delete copy[key];
  return copy;
};

// Stage immutable records, then publish all IDs/settings in one Quiz manifest
// update. Old records remain available to snapshots and in-flight readers.
export async function publishCourseVersion(session, version, assertActive, { chaptersOnly = false } = {}) {
  const marker = String(version._id);
  let current = await Quiz.findOne({ _id: session.quizId, createdBy: session.owner }).populate('questions').populate('learningObjectives');
  if (!current) fail('The linked Learning Object is no longer available.', 404);
  if (current.authoringCommitId === marker) return { fingerprint: courseFingerprint(current), h5pFingerprint: buildH5PSourceFingerprint(current),
    publicationObjectiveMapping: version.publicationObjectiveMapping };
  if (courseFingerprint(current) !== session.publishedFingerprint) {
    fail('The course was edited elsewhere. Your proposed version is kept; review the course before applying it.');
  }
  const snapshot = version.snapshot;
  if (!snapshot) fail('This version has no course snapshot.');
  if (chaptersOnly) {
    if (courseFingerprint({ ...snapshot, chapters: plain(current.chapters) }) !== courseFingerprint(current)) {
      fail('The questions or learning objectives changed before the chapters could be saved. Refresh the workspace.');
    }
    await assertActive();
    // This edit only touches the Quiz manifest. Compare-and-swap without
    // resetting question review or reissuing the underlying question IDs.
    const updated = await Quiz.findOneAndUpdate({
      _id: session.quizId, createdBy: session.owner, __v: current.__v, updatedAt: current.updatedAt,
      ...freeQuestionMutation(new Date())
    }, { $set: { chapters: snapshot.chapters, authoringCommitId: marker }, $inc: { __v: 1 } }, { new: true, runValidators: true });
    if (!updated) fail('The course changed before the chapters could be saved.');
    const published = { ...snapshot, chapters: plain(updated.chapters) };
    return { fingerprint: courseFingerprint(published), h5pFingerprint: buildH5PSourceFingerprint(published) };
  }
  const objectiveIds = new Map((snapshot.learningObjectives || []).map((item, index) =>
    [String(item._id), new mongoose.Types.ObjectId(stableId(`${marker}:lo:${index}`))]));
  const questionIds = new Map((snapshot.questions || []).map((item, index) =>
    [String(item._id), new mongoose.Types.ObjectId(stableId(`${marker}:question:${index}`))]));
  const previousObjectiveIds = current.learningObjectives.map(objective => String(objective._id));
  const previousMembership = new Set(previousObjectiveIds);
  const publishedIds = Object.fromEntries([...objectiveIds].map(([source, target]) => [source, String(target)]));
  for (const objective of snapshot.learningObjectives || []) {
    for (const source of objective.generationMetadata?.objectiveRevision?.sourceObjectiveIds || []) {
      if (previousMembership.has(String(source))) publishedIds[String(source)] = String(objectiveIds.get(String(objective._id)));
    }
  }
  // Save the remapping before publishing the manifest so an interrupted accept
  // can repair selected context without depending on the old live records.
  const publicationObjectiveMapping = { previousObjectiveIds, publishedIds };
  await assertActive();
  await AuthoringVersion.updateOne({ _id: version._id, owner: session.owner, sessionId: session._id },
    { $set: { publicationObjectiveMapping } });
  version.publicationObjectiveMapping = publicationObjectiveMapping;
  for (const objective of snapshot.learningObjectives || []) {
    await assertActive();
    const data = { ...cleanRecord(objective), quiz: session.quizId, createdBy: session.owner };
    await new LearningObjective({ ...data, _id: objectiveIds.get(String(objective._id)) }).validate();
    await LearningObjective.updateOne({ _id: objectiveIds.get(String(objective._id)) }, { $setOnInsert: data }, { upsert: true, runValidators: true });
  }
  for (const question of snapshot.questions || []) {
    await assertActive();
    const data = { ...cleanRecord(question), quiz: session.quizId, createdBy: session.owner,
      learningObjective: objectiveIds.get(String(question.learningObjective?._id || question.learningObjective)) || null };
    if (data.generationMetadata?.supportingLearningObjectives) {
      data.generationMetadata.supportingLearningObjectives = data.generationMetadata.supportingLearningObjectives
        .map(value => publishedIds[String(value?._id || value)]).filter(Boolean);
    }
    delete data.generationJob;
    await new Question({ ...data, _id: questionIds.get(String(question._id)) }).validate();
    await Question.updateOne({ _id: questionIds.get(String(question._id)) }, { $setOnInsert: data }, { upsert: true, runValidators: true });
  }
  await withQuestionMutation(Quiz, session.quizId, session.owner, async mutation => {
    await assertActive();
    current = await Quiz.findOne({ _id: session.quizId, createdBy: session.owner }).populate('questions').populate('learningObjectives');
    if (current.authoringCommitId === marker) return;
    if (courseFingerprint(current) !== session.publishedFingerprint) fail('The course changed before this version could be applied.');
    const settings = plain(snapshot.settings || {});
    settings.planItems = (settings.planItems || []).map(row => ({ ...row,
      learningObjective: objectiveIds.get(String(row.learningObjective?._id || row.learningObjective)) || null,
      ...(row.supportingLearningObjectives ? { supportingLearningObjectives: row.supportingLearningObjectives
        .map(value => publishedIds[String(value?._id || value)]).filter(Boolean) } : {}) }));
    await mutation.writeQuiz({ $set: { name: snapshot.name, learningObjectives: [...objectiveIds.values()],
      questions: [...questionIds.values()], settings,
      chapters: (snapshot.chapters || []).map(chapter => ({ ...chapter,
        questionIds: (chapter.questionIds || []).map(id => questionIds.get(String(id))).filter(Boolean) })),
      authoringCommitId: marker, 'progress.reviewCompleted': false } });
  });
  return { ...await readCourseSnapshot(session), publicationObjectiveMapping };
}

export async function acceptVersion(session, version, run, assertActive) {
  const generatedMaterialImage = Boolean(version.nativeSourceContract?.materialImageQuestion);
  if (generatedMaterialImage && (version.nativeSourceContract.reviewPolicyVersion !== MATERIAL_IMAGE_REVIEW_POLICY_VERSION
    || version.nativeSourceContract.materialImageQuestion.question?.reviewSummary?.policyVersion !== MATERIAL_IMAGE_REVIEW_POLICY_VERSION)) {
    fail('Create a new image proposal with the current option-feedback review before accepting it.', 409, 'AUTHORING_CONTRACT_CHANGED');
  }
  const arVersion = version.library === AR_SCAVENGER_LIBRARY || Boolean(version.nativeSourceContract?.arScavenger);
  if (arVersion) {
    if (String(version.owner) !== String(session.owner) || String(version.sessionId) !== String(session._id) || version.representation !== 'native-fork') fail('The owned AR version changed.', 409, 'AUTHORING_AR_CONTRACT');
    if (version.nativeSourceContract?.arScavenger
      && arNativeDigest(version.reviewSummary) !== arNativeDigest(version.nativeSourceContract.arScavenger.reviewSummary)) fail('The AR candidate review changed.', 409, 'AUTHORING_AR_CONTRACT');
    await assertSavedArScavengerVersion({ session, assetContract: version.nativeAssetContract,
      sourceContract: version.nativeSourceContract, contentId: version.contentId, assertActive });
  }
  if (generatedMaterialImage) {
    if (String(version.owner) !== String(session.owner) || String(version.sessionId) !== String(session._id) || version.representation !== 'native-fork' || digest(version.reviewSummary) !== digest(version.nativeSourceContract.materialImageQuestion.question.reviewSummary)) fail('The proposed visual review changed.', 409, 'AUTHORING_CONTRACT_CHANGED');
    const actual = await assertSavedMaterialImageNative({ session, contract: version.nativeSourceContract, contentId: version.contentId, assertActive });
    if (!version.nativeAssetContract || digest(actual) !== digest(version.nativeAssetContract)) fail('The proposed visual activity changed its saved file or answers.', 409, 'AUTHORING_CONTRACT_CHANGED');
  }
  const generatedIFrame = Boolean(version.nativeSourceContract?.iframeText
    || version.library === 'H5P.IFrameEmbed 1.0' && version.nativeSourceContract);
  if (generatedIFrame) {
    if (String(version.owner) !== String(session.owner) || String(version.sessionId) !== String(session._id)
      || version.library !== 'H5P.IFrameEmbed 1.0' || version.representation !== 'native-fork'
      || !sameIFrameTextJSON(version.reviewSummary, version.nativeSourceContract.iframeText.reviewSummary)) {
      fail('The proposed reading version no longer matches its review.', 409, 'AUTHORING_IFRAME_TEXT_CONTRACT');
    }
    await assertSavedIFrameTextVersion({ session, contract: version.nativeSourceContract, contentId: version.contentId, assertActive });
  }
  if (String(session.currentVersionId || '') === String(version._id)) return;
  if (String(version.parentId || '') !== String(session.currentVersionId || '')) fail('This proposal is based on an older version. Your current version was kept.');
  if (version.representation === 'course-linked' && version.authoringSourceContract) {
    await assertActive();
    // The owned Quiz manifest is the publication receipt. If publication already
    // committed before cancellation, finish its bookkeeping without treating
    // the published objective-ID mapping as a new, stale generation request.
    const committed = (session.currentVersionId || version.authoringSourceContract) && await Quiz.exists({ _id: session.quizId,
      createdBy: session.owner, authoringCommitId: String(version._id) });
    if (!committed) await validateAuthoringSourceContract({ session, contract: version.authoringSourceContract, guard: assertActive });
  }
  if (version.representation === 'native-fork' && version.nativeSourceContract) {
    await assertActive();
    if (version.reviewSummary?.policyVersion !== version.nativeSourceContract.reviewPolicyVersion) {
      fail('The proposed activity used a different review policy. Request a new proposal.', 409, 'AUTHORING_CONTRACT_CHANGED');
    }
    await validateNativeSourceContract({ session, contract: version.nativeSourceContract });
  } else if (version.representation === 'native-fork' && version.state === 'candidate' && !version.restoredFromId) {
    const origin = await AuthoringRun.findOne({ _id: version.runId, owner: session.owner, sessionId: session._id }).select('kind');
    if (origin?.kind !== 'manual') fail('The proposed activity has no current generation review contract. Request a new proposal.', 409, 'AUTHORING_CONTRACT_CHANGED');
  }
  let fingerprint = session.publishedFingerprint;
  let selectedObjectiveIds = (session.objectiveIds || []).map(String);
  if (version.representation === 'course-linked' && (session.currentVersionId || version.authoringSourceContract)) {
    const published = await publishCourseVersion(session, version, assertActive, { chaptersOnly: run.kind === 'save_chapters' });
    fingerprint = published.fingerprint;
    const mapping = published.publicationObjectiveMapping;
    if (mapping) {
      const previousMembership = new Set(mapping.previousObjectiveIds || []);
      selectedObjectiveIds = [...new Set(selectedObjectiveIds.flatMap(id => mapping.publishedIds?.[id]
        ? [mapping.publishedIds[id]] : previousMembership.has(id) ? [] : [id]))];
    }
    await H5PContent.updateOne({ lumiContentId: version.contentId, owner: session.owner },
      { $set: { sourceFingerprint: published.h5pFingerprint } });
  }
  await assertActive();
  if (generatedMaterialImage) {
    const actual = await assertSavedMaterialImageNative({ session, contract: version.nativeSourceContract, contentId: version.contentId, assertActive });
    if (digest(actual) !== digest(version.nativeAssetContract)) fail('The visual activity changed before acceptance.', 409, 'AUTHORING_CONTRACT_CHANGED');
  }
  if (generatedIFrame) await assertSavedIFrameTextVersion({ session, contract: version.nativeSourceContract, contentId: version.contentId, assertActive });
  if (arVersion) await assertSavedArScavengerVersion({ session, assetContract: version.nativeAssetContract,
    sourceContract: version.nativeSourceContract, contentId: version.contentId, assertActive });
  const updated = await AuthoringSession.findOneAndUpdate({ _id: session._id, owner: session.owner,
    activeRunId: run._id, currentVersionId: session.currentVersionId || null }, {
    $set: { currentVersionId: version._id, candidateVersionId: null, status: 'ready',
      ...(version.teachingBrief ? { teachingBrief: version.teachingBrief } : {}),
      publishedFingerprint: fingerprint || version.fingerprint, objectiveIds: selectedObjectiveIds }, $inc: { revision: 1 }
  });
  if (!updated) fail('The workspace changed before this version could be accepted.');
  await AuthoringVersion.updateOne({ _id: version._id, owner: session.owner }, { $set: { state: 'accepted' } });
}

export function validateManualActivityLibrary(originalLibrary, editedLibrary, catalog = getStudioCatalog()) {
  if (editedLibrary === originalLibrary) return;
  const original = catalog.libraries.get(originalLibrary)?.descriptor;
  const edited = catalog.libraries.get(editedLibrary)?.descriptor;
  // The official editor upgrades a saved library when getContent is called.
  // A healthy installed minor upgrade preserves the activity's type; a new
  // machine name, major version or downgrade still needs a separate activity.
  if (!original || !edited || original.machineName !== edited.machineName
    || original.majorVersion !== edited.majorVersion || edited.minorVersion < original.minorVersion
    || libraryProblems(editedLibrary, catalog.libraries).length) {
    fail('Keep the current activity type when editing this version.', 400);
  }
}

export async function saveManualVersion(record, normalized, user) {
  const owner = String(user.id);
  const session = await AuthoringSession.findOne({ _id: record.authoringSessionId, owner });
  if (!session) fail('The activity workspace is no longer available.', 404);
  const base = await AuthoringVersion.findOne({ owner, sessionId: session._id, contentId: record.lumiContentId }).sort({ number: -1 });
  if (base?.nativeSourceContract?.materialImageQuestion) fail('Create a new material-image activity to change its picture, question and answer with a new visual review. This saved candidate is preserved.', 422, 'MATERIAL_IMAGE_QUESTION_READ_ONLY');
  if (!base) fail('The saved activity version is not available.', 404);
  const operation = `manual-${digest({ base: String(base._id), normalized }).slice(0, 48)}`;
  let run = await AuthoringRun.findOne({ owner, requestId: operation });
  const recovered = run ? await AuthoringVersion.findOne({ owner, runId: run._id, state: 'accepted' }) : null;
  if (recovered) {
    if (recovered.library === AR_SCAVENGER_LIBRARY) await assertSavedArScavengerVersion({ session,
      assetContract: recovered.nativeAssetContract, sourceContract: recovered.nativeSourceContract, contentId: recovered.contentId });
    const content = await H5PContent.findOne({ owner, lumiContentId: recovered.contentId });
    const native = await readNative(recovered.contentId, owner);
    return { result: { id: recovered.contentId, metadata: native.params.metadata }, record: content };
  }
  if (String(session.currentVersionId) !== String(base._id) || session.candidateVersionId) {
    fail('This editor is showing an older version or an unresolved proposal. Return to the AI workspace and open the current version before saving.');
  }
  const active = session.activeRunId ? await AuthoringRun.findById(session.activeRunId) : null;
  if (active && ['queued', 'running', 'waiting'].includes(active.status)) fail('Another task is running. Return to the AI workspace before saving.');
  if (!run) run = await AuthoringRun.create({ owner, sessionId: session._id, requestId: operation, tokenUsageVersion: 1,
    kind: 'manual', status: 'running', checkpoint: 'manual_save', baseVersionId: base._id,
    leaseToken: operation, leaseUntil: new Date(Date.now() + 90_000) });
  else await AuthoringRun.updateOne({ _id: run._id, owner }, { $set: { status: 'running', leaseToken: operation, leaseUntil: new Date(Date.now() + 90_000) } });
  const claimed = await AuthoringSession.findOneAndUpdate({ _id: session._id, owner, revision: session.revision,
    currentVersionId: base._id, activeRunId: session.activeRunId || null },
  { $set: { activeRunId: run._id, status: 'working' }, $inc: { revision: 1 } });
  if (!claimed) {
    await AuthoringRun.updateOne({ _id: run._id }, { $set: { status: 'failed' } });
    fail('Another edit changed this workspace. Reload before saving.');
  }
  const guard = async () => {
    if (!await AuthoringRun.exists({ _id: run._id, status: 'running', cancelRequested: false,
      leaseUntil: { $gt: new Date() } }) || !await AuthoringSession.exists({ _id: session._id, owner, activeRunId: run._id })) {
      fail('The save was interrupted. Return to the workspace to check its status.');
    }
  };
  try {
    const original = await readNative(record.lumiContentId, owner);
    validateManualActivityLibrary(original.library, normalized.library);
    // Only existing saved media gets a copy-from-content prefix. New temporary
    // uploads stay unchanged and are checked by Lumi for this authenticated user.
    const media = collectTemplateMedia(original.library, original.params.params, getStudioCatalog().libraries, record.lumiContentId);
    const document = { library: normalized.library, metadata: normalized.metadata,
      parameters: copyMediaReferences(normalized.parameters, media) };
    const version = await createVersion({ session, run, document, representation: 'native-fork', title: normalized.title,
      summary: 'Saved changes in the advanced editor.', changes: ['Manual native H5P edit; course questions are unchanged.'], assertActive: guard });
    await acceptVersion(session, version, run, guard);
    await AuthoringMessage.updateOne({ sessionId: session._id, key: operation }, { $setOnInsert: { owner,
      sessionId: session._id, key: operation, role: 'assistant', text: `Saved your advanced editor changes as version ${version.number}. The previous version is preserved; course questions are unchanged.`, runId: run._id } }, { upsert: true });
    await AuthoringRun.updateOne({ _id: run._id }, { $set: { status: 'succeeded' } });
    const content = await H5PContent.findOne({ owner, lumiContentId: version.contentId });
    const native = await readNative(version.contentId, owner);
    return { result: { id: version.contentId, metadata: native.params.metadata }, record: content };
  } catch (error) {
    await AuthoringRun.updateOne({ _id: run._id }, { $set: { status: 'failed' } });
    await AuthoringSession.updateOne({ _id: session._id, activeRunId: run._id }, { $set: { status: 'ready' } });
    throw error;
  }
}
