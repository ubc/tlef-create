import { COLLAGE_LIBRARY, CollageOwnedTemplatePolicy } from './ownedMediaPolicies/collageOwnedTemplatePolicy.js';
import { IMAGE_SLIDER_LIBRARY, ImageSliderOwnedTemplatePolicy } from './ownedMediaPolicies/imageSliderOwnedTemplatePolicy.js';
import { INTERACTIVE_VIDEO_LIBRARY, InteractiveVideoOwnedTemplatePolicy } from './ownedMediaPolicies/interactiveVideoOwnedTemplatePolicy.js';
import { deriveInteractiveVideoScoringPolicy } from './interactiveVideoScoringPolicy.js';
import { VIRTUAL_TOUR_LIBRARY, VirtualTourOwnedTemplatePolicy } from './ownedMediaPolicies/virtualTourOwnedTemplatePolicy.js';
import { IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY, ImageMultipleHotspotQuestionOwnedTemplatePolicy } from './ownedMediaPolicies/imageMultipleHotspotQuestionOwnedTemplatePolicy.js';
import { IMAGE_SEQUENCING_LIBRARY, ImageSequencingOwnedTemplatePolicy } from './ownedMediaPolicies/imageSequencingOwnedTemplatePolicy.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { detectOwnedMediaFileType } from './ownedMediaFileTypes.js';
import { OWNED_MEDIA_DEFAULT_FILE_BYTES, ownedMediaFileByteLimit, ownedMediaTotalByteLimit } from './ownedMediaSizeLimits.js';
import H5PMediaVersion from '../models/H5PMediaVersion.js';
import H5PMediaGenerationReceipt from '../models/H5PMediaGenerationReceipt.js';
import MemoryGameRegenerationIntent from '../models/MemoryGameRegenerationIntent.js';
import H5PContent from '../models/H5PContent.js';
import Quiz from '../models/Quiz.js';
import { getEditor, toLumiUser } from './lumiService.js';
import { getStudioCatalog, libraryProblems } from './h5pStudioCatalog.js';
import { collectTemplateMedia, normalizeStudioParameters } from './h5pStudioSemantics.js';
import { AGAMOTTO_LIBRARY, AgamottoOwnedTemplatePolicy } from './ownedMediaPolicies/agamottoOwnedTemplatePolicy.js';
import { IMAGE_HOTSPOTS_LIBRARY, ImageHotspotsOwnedTemplatePolicy } from './ownedMediaPolicies/imageHotspotsOwnedTemplatePolicy.js';
import { IMAGE_JUXTAPOSITION_LIBRARY, ImageJuxtapositionOwnedTemplatePolicy } from './ownedMediaPolicies/imageJuxtapositionOwnedTemplatePolicy.js';
import { IMAGE_PAIR_LIBRARY, ImagePairOwnedTemplatePolicy } from './ownedMediaPolicies/imagePairOwnedTemplatePolicy.js';
import { IMAGE_HOTSPOT_QUESTION_LIBRARY, ImageHotspotQuestionOwnedTemplatePolicy } from './ownedMediaPolicies/imageHotspotQuestionOwnedTemplatePolicy.js';
import { MULTIMEDIA_CHOICE_LIBRARY, MultimediaChoiceOwnedTemplatePolicy } from './ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';
import { AUDIO_DICTATION_LIBRARY, AudioDictationOwnedTemplatePolicy } from './ownedMediaPolicies/audioDictationOwnedTemplatePolicy.js';
import { AR_SCAVENGER_LIBRARY, ArScavengerOwnedTemplatePolicy } from './ownedMediaPolicies/arScavengerOwnedTemplatePolicy.js';
import { admitArScavengerStoreInventory, assertArScavengerStoreManifest } from './arScavengerStoreInventory.js';
import { deriveArScavengerScoringPolicy } from './arScavengerScoringPolicy.js';

const base = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MEMORY_GAME_LIBRARY = 'H5P.MemoryGame 1.3';
const templateLibraries = Object.freeze({ 'memory-game': MEMORY_GAME_LIBRARY, agamotto: AGAMOTTO_LIBRARY,
  'image-hotspots': IMAGE_HOTSPOTS_LIBRARY, 'image-juxtaposition': IMAGE_JUXTAPOSITION_LIBRARY, 'image-pair': IMAGE_PAIR_LIBRARY,
  'find-the-hotspot': IMAGE_HOTSPOT_QUESTION_LIBRARY, 'multimedia-choice': MULTIMEDIA_CHOICE_LIBRARY,
  'audio-dictation': AUDIO_DICTATION_LIBRARY, 'image-sequencing': IMAGE_SEQUENCING_LIBRARY, 'find-multiple-hotspots': IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY, 'virtual-tour': VIRTUAL_TOUR_LIBRARY, 'interactive-video': INTERACTIVE_VIDEO_LIBRARY, collage: COLLAGE_LIBRARY, 'image-slider': IMAGE_SLIDER_LIBRARY,
  'ar-scavenger': AR_SCAVENGER_LIBRARY });
const libraryForType = type => {
  if (typeof type !== 'string' || !Object.hasOwn(templateLibraries, type)) {
    fail('Choose a supported owned media activity.', 'H5P_MEDIA_TYPE', 400);
  }
  return templateLibraries[type];
};
const plain = value => JSON.parse(JSON.stringify(value));
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const hash = value => createHash('sha256').update(value).digest('hex');
const fail = (message, code = 'H5P_MEDIA_INVALID', status = 422) => { throw Object.assign(new Error(message), { code, status }); };
const objectId = (value, label) => {
  if (!/^[a-f0-9]{24}$/i.test(String(value || ''))) fail(`Choose a valid ${label}.`, 'H5P_MEDIA_REFERENCE', 400);
  return String(value).toLowerCase();
};
const operationId = value => {
  if (typeof value !== 'string' || !/^[\w-]{1,180}$/.test(value)) fail('The media operation ID is invalid.', 'H5P_MEDIA_OPERATION', 400);
  return value;
};
const assetMime = detectOwnedMediaFileType;
function mediaKinds(parameters) {
  const result = new Map();
  const add = (file, kind) => {
    if (!file?.path) return;
    if (result.has(file.path) && result.get(file.path) !== kind) fail('An image and audio cannot share one media file.');
    result.set(file.path, kind);
  };
  for (const card of parameters.cards || []) {
    add(card.image, 'image'); add(card.match, 'image');
    for (const file of [...(card.audio || []), ...(card.matchAudio || [])]) add(file, 'audio');
  }
  add(parameters.lookNFeel?.cardBack, 'image');
  return result;
}
export const mediaPathIsSafe = value => typeof value === 'string' && value.length <= 500
  && /^(?!\/)[\w.-]+(?:\/[\w.-]+)*$/.test(value) && !value.split('/').some(part => part === '.' || part === '..');

function preserveExplicitFields(original, normalized) {
  if (Array.isArray(original)) {
    if (!Array.isArray(normalized) || original.length !== normalized.length) fail('The saved activity contains unsupported content.');
    original.forEach((value, index) => preserveExplicitFields(value, normalized[index]));
  } else if (original && typeof original === 'object') {
    if (!normalized || typeof normalized !== 'object') fail('The saved activity contains unsupported content.');
    for (const [key, value] of Object.entries(original)) {
      if (!Object.hasOwn(normalized, key)) fail('The saved activity contains a field that cannot be preserved.');
      preserveExplicitFields(value, normalized[key]);
    }
  } else if (original !== normalized) fail('The saved activity contains text or settings that cannot be preserved.');
}

export function validateMemoryMediaDocument(document, libraries) {
  if (document?.library !== MEMORY_GAME_LIBRARY || libraryProblems(document.library, libraries).length) {
    fail('Choose a saved activity using the installed Memory Game 1.3.', 'H5P_MEDIA_LIBRARY');
  }
  const original = plain(document.parameters);
  const forValidation = plain(original);
  // The installed editor descriptor repeats `label` and omits the separate
  // instruction field that its actual runtime consumes. Preserve only this
  // known trusted-template field, never arbitrary model-provided properties.
  const instruction = original.l10n?.labelInstructions;
  if (instruction !== undefined) {
    if (typeof instruction !== 'string' || instruction.length > 5000 || /[<>\u0000-\u001f]/.test(instruction)
      || Buffer.from(instruction, 'utf8').toString('utf8') !== instruction) fail('The saved game instruction label is invalid.');
    delete forValidation.l10n.labelInstructions;
  }
  for (const card of forValidation.cards || []) for (const name of ['audio', 'matchAudio']) {
    if (Array.isArray(card[name]) && !card[name].length) delete card[name];
  }
  if (forValidation.lookNFeel?.themeColor === null) delete forValidation.lookNFeel.themeColor;
  const media = collectTemplateMedia(document.library, original, libraries, 'source');
  if (!media.size || media.size > 500) fail('Save real images in the Memory Game before using it as a template.');
  const trusted = new Map([...media].map(([filename, file]) => {
    if (!mediaPathIsSafe(filename)) fail('Use only local files saved in your owned template.');
    return [filename, { ...file, path: filename }];
  }));
  const parameters = normalizeStudioParameters(document.library, forValidation, libraries, trusted);
  if (instruction !== undefined) parameters.l10n.labelInstructions = instruction;
  original.cards?.forEach((card, index) => { for (const name of ['audio', 'matchAudio']) {
    if (Array.isArray(card[name]) && !card[name].length) parameters.cards[index][name] = [];
  } });
  if (original.lookNFeel?.themeColor === null) parameters.lookNFeel.themeColor = null;
  preserveExplicitFields(original, parameters);
  if (!parameters.cards?.every(card => mediaPathIsSafe(card.image?.path) && trusted.has(card.image.path))) {
    fail('Every Memory Game card needs its saved image. Audio alone is not supported in this template path.');
  }
  return { parameters, media: trusted, kinds: mediaKinds(parameters) };
}

export function mergeMemoryCardDescriptions(parameters, cards, patches) {
  if (!Array.isArray(patches) || patches.length !== cards.length) fail('Revise every existing card exactly once.', 'H5P_MEDIA_PATCH');
  const known = new Map(cards.map((card, index) => [card.id, index]));
  const seen = new Set(); const result = plain(parameters);
  for (const patch of patches) {
    if (!patch || Array.isArray(patch) || Object.keys(patch).some(key => !['cardId', 'description'].includes(key))
      || !known.has(patch.cardId) || seen.has(patch.cardId) || typeof patch.description !== 'string') {
      fail('Card text must use the exact existing card IDs.', 'H5P_MEDIA_PATCH');
    }
    const description = patch.description.trim().normalize('NFC');
    if (!description || description.length > 150 || /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(description)
      || /(?:https?:|javascript:|data:|file:|www\.)/iu.test(description) || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(description)) {
      fail('Use 1–150 characters of plain card text without URLs or incomplete Unicode.', 'H5P_MEDIA_PATCH');
    }
    seen.add(patch.cardId); result.cards[known.get(patch.cardId)].description = description;
  }
  return result;
}

export function ownedMediaPolicy(library) {
  if (library === AR_SCAVENGER_LIBRARY) return ArScavengerOwnedTemplatePolicy;
  if (library === COLLAGE_LIBRARY) return CollageOwnedTemplatePolicy;
  if (library === IMAGE_SLIDER_LIBRARY) return ImageSliderOwnedTemplatePolicy;
  if (library === INTERACTIVE_VIDEO_LIBRARY) return { label: 'Interactive Video', ...InteractiveVideoOwnedTemplatePolicy };
  if (library === MEMORY_GAME_LIBRARY) return { label: 'Memory Game', validateSource: validateMemoryMediaDocument };
  if (library === AGAMOTTO_LIBRARY) return { label: 'Agamotto', ...AgamottoOwnedTemplatePolicy };
  if (library === IMAGE_HOTSPOTS_LIBRARY) return { label: 'Image Hotspots', ...ImageHotspotsOwnedTemplatePolicy };
  if (library === IMAGE_JUXTAPOSITION_LIBRARY) return { label: 'Image Juxtaposition', ...ImageJuxtapositionOwnedTemplatePolicy };
  if (library === IMAGE_PAIR_LIBRARY) return { label: 'Image Pair', ...ImagePairOwnedTemplatePolicy };
  if (library === IMAGE_HOTSPOT_QUESTION_LIBRARY) return { label: 'Find the Hotspot', ...ImageHotspotQuestionOwnedTemplatePolicy };
  if (library === MULTIMEDIA_CHOICE_LIBRARY) return { label: 'Multimedia Choice', ...MultimediaChoiceOwnedTemplatePolicy };
  if (library === AUDIO_DICTATION_LIBRARY) return { label: 'Dictation', ...AudioDictationOwnedTemplatePolicy };
  if (library === IMAGE_SEQUENCING_LIBRARY) return { label: 'Image Sequencing', ...ImageSequencingOwnedTemplatePolicy };
  if (library === IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY) return { label: 'Find Multiple Hotspots', ...ImageMultipleHotspotQuestionOwnedTemplatePolicy };
  if (library === VIRTUAL_TOUR_LIBRARY) return { label: 'Virtual Tour (360)', ...VirtualTourOwnedTemplatePolicy };
  fail('Choose a supported owned media template.', 'H5P_MEDIA_LIBRARY');
}
export function validateOwnedMediaDocument(document, libraries) {
  return ownedMediaPolicy(document?.library).validateSource(document, libraries);
}

const digestVersion = value => hash(JSON.stringify(canonical({ owner: String(value.owner), quiz: String(value.quiz),
  kind: value.kind, operation: value.operation, operationHash: value.operationHash,
  sourceContentId: value.sourceContentId, sourceTitle: value.sourceTitle,
  templateVersionId: value.templateVersionId && String(value.templateVersionId),
  library: value.library, title: value.title, parameters: value.parameters, metadata: value.metadata,
  cards: value.cards, ...(value.slots !== undefined && { slots: value.slots }), assets: value.assets })));
const virtualTourSummary = parameters => {
  const kinds = [...VirtualTourOwnedTemplatePolicy.collectKinds(parameters).values()];
  return { sceneCount: parameters.threeImage.scenes.length,
    imageCount: kinds.filter(kind => kind === 'image').length,
    audioCount: kinds.filter(kind => kind === 'audio').length,
    videoCount: kinds.filter(kind => kind === 'video').length,
    textTrackCount: kinds.filter(kind => kind === 'text-track').length };
};
const interactiveVideoSummary = parameters => {
  const kinds = [...InteractiveVideoOwnedTemplatePolicy.collectKinds(parameters).values()];
  return { imageCount: kinds.filter(kind => kind === 'image').length,
    audioCount: kinds.filter(kind => kind === 'audio').length,
    videoCount: kinds.filter(kind => kind === 'video').length,
    textTrackCount: kinds.filter(kind => kind === 'text-track').length,
    scoringMode: 'source-native',
    hasSubmitScreen: deriveInteractiveVideoScoringPolicy({ library: INTERACTIVE_VIDEO_LIBRARY, parameters }).hasSubmitScreen };
};
const multipleHotspotSummary = parameters => {
  const settings = parameters.imageMultipleHotspotQuestion.hotspotSettings;
  const correctCount = settings.hotspot.filter(hotspot => hotspot.userSettings.correct).length;
  return { hotspotCount: settings.hotspot.length, imageCount: 1,
    effectiveRequiredCount: settings.numberHotspots > 0 && settings.numberHotspots <= correctCount
      ? settings.numberHotspots : correctCount };
};
export const mediaVersionSummary = value => ({ id: String(value._id), title: value.title, library: value.library,
  cardCount: value.cards.length, ...(value.slots && { slotCount: value.slots.length,
    ...(value.library === AR_SCAVENGER_LIBRARY && {
      markerCount: value.parameters.markers.length,
      modelCount: value.parameters.markers.filter(marker => marker.actionType === 'model').length,
      imageCount: value.assets.filter(asset => asset.mime.startsWith('image/')).length,
      patternCount: new Set(value.parameters.markers.map(marker => marker.markerPattern.path)).size,
      textSlots: value.slots.map(({ id, kind, label, text }) => ({ id, kind, label, text })) }),
    ...(value.library === IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY && multipleHotspotSummary(value.parameters)),
    ...(value.library === VIRTUAL_TOUR_LIBRARY && virtualTourSummary(value.parameters)),
    ...(value.library === INTERACTIVE_VIDEO_LIBRARY && interactiveVideoSummary(value.parameters)),
    ...([COLLAGE_LIBRARY, IMAGE_SLIDER_LIBRARY].includes(value.library) && {
      imageCount: ownedMediaPolicy(value.library).collectKinds(value.parameters).size,
      descriptionSlots: ownedMediaPolicy(value.library).descriptionSlots(value.parameters),
      ...(value.library === COLLAGE_LIBRARY ? { clipCount: value.parameters.collage.clips.length } : { slideCount: value.parameters.imageSlides.length }) }),
    ...(value.library === IMAGE_SEQUENCING_LIBRARY && { sequenceCount: value.parameters.sequenceImages.length,
      imageCount: [...ImageSequencingOwnedTemplatePolicy.collectKinds(value.parameters).values()].filter(kind => kind === 'image').length,
      audioCount: [...ImageSequencingOwnedTemplatePolicy.collectKinds(value.parameters).values()].filter(kind => kind === 'audio').length }),
    ...(value.library === AGAMOTTO_LIBRARY && { imageCount: value.parameters.items.length }),
    ...(value.library === IMAGE_JUXTAPOSITION_LIBRARY && { imageCount: 2 }),
    ...(value.library === IMAGE_PAIR_LIBRARY && { pairCount: value.parameters.cards.length,
      imageCount: value.parameters.cards.reduce((sum, card) => sum + 1 + Number(Boolean(card.match)), 0) }),
    ...(value.library === IMAGE_HOTSPOT_QUESTION_LIBRARY && {
      hotspotCount: value.parameters.imageHotspotQuestion.hotspotSettings.hotspot.length, imageCount: 1 }),
    ...(value.library === MULTIMEDIA_CHOICE_LIBRARY && {
      optionCount: value.parameters.options.length,
      imageCount: MultimediaChoiceOwnedTemplatePolicy.collectKinds(value.parameters).size }),
    ...(value.library === AUDIO_DICTATION_LIBRARY && {
      sentenceCount: value.parameters.sentences.length,
      audioCount: AudioDictationOwnedTemplatePolicy.collectKinds(value.parameters).size }),
    ...(value.library === IMAGE_HOTSPOTS_LIBRARY && { hotspotCount: value.parameters.hotspots.length,
      imageCount: 1 + value.parameters.hotspots.reduce((sum, hotspot) => sum
        + hotspot.content.filter(child => child.library === 'H5P.Image 1.1').length, 0) }) }),
  createdAt: value.createdAt, sourceTitle: value.sourceTitle });

async function readOwnedContent(contentId, owner) {
  if (!await H5PContent.exists({ lumiContentId: contentId, owner })) fail('The saved template is unavailable.', 'H5P_MEDIA_NOT_FOUND', 404);
  const editor = getEditor();
  if (!editor) fail('The H5P runtime is starting. Try again shortly.', 'H5P_MEDIA_RUNTIME', 503);
  const source = await editor.getContent(contentId, toLumiUser({ id: owner }));
  return { library: source.library, parameters: source.params.params, metadata: source.params.metadata };
}
async function readOwnedAsset(contentId, filename, owner, maxBytes = OWNED_MEDIA_DEFAULT_FILE_BYTES) {
  const editor = getEditor();
  if (!editor) fail('The H5P runtime is starting.', 'H5P_MEDIA_RUNTIME', 503);
  const stream = await editor.contentManager.getContentFileStream(contentId, filename, toLumiUser({ id: owner }));
  const chunks = []; let size = 0;
  try {
    for await (const chunk of stream) { size += chunk.length; if (size > maxBytes) fail(`A template file exceeds ${maxBytes / (1024 * 1024)} MiB.`); chunks.push(chunk); }
  } finally { stream.destroy?.(); }
  return Buffer.concat(chunks);
}

export function createMediaVersionStore({ Version = H5PMediaVersion,
  ownedQuiz = async (owner, quiz) => Boolean(await Quiz.exists({ _id: quiz, createdBy: owner })),
  readContent = readOwnedContent, readAsset = readOwnedAsset, catalog = getStudioCatalog,
  storageRoot = path.join(process.env.H5P_STORAGE_ROOT || path.join(base, 'uploads'), 'h5p-private-media') } = {}) {
  const storage = path.resolve(storageRoot);
  async function scope(owner, quizId) {
    owner = objectId(owner, 'owner'); quizId = objectId(quizId, 'Learning Object');
    if (!await ownedQuiz(owner, quizId)) fail('Learning Object not found.', 'H5P_MEDIA_NOT_FOUND', 404);
    return { owner, quizId };
  }
  async function verified(value, onlyPath) {
    const record = plain(value);
    if (!/^[a-f0-9]{64}$/.test(record.digest) || digestVersion(record) !== record.digest) fail('The fixed media version changed.', 'H5P_MEDIA_INTEGRITY', 409);
    const policy = ownedMediaPolicy(record.library);
    const { kinds } = policy.validateSource({ library: record.library, parameters: record.parameters,
      metadata: record.metadata }, catalog().libraries);
    if (policy.mergeExactPatches) {
      const unchanged = policy.mergeExactPatches(record.parameters, record.slots,
        record.slots?.map(slot => ({ slotId: slot.id, text: slot.text })));
      if (JSON.stringify(canonical(unchanged)) !== JSON.stringify(canonical(record.parameters))) {
        fail('The fixed text-slot inventory changed.', 'H5P_MEDIA_INTEGRITY', 409);
      }
    }
    if (!Array.isArray(record.assets) || new Set(record.assets.map(asset => asset.path)).size !== record.assets.length) fail('The media manifest changed.', 'H5P_MEDIA_INTEGRITY', 409);
    if (record.library === AR_SCAVENGER_LIBRARY) {
      // Read the entire typed closure even when serving just one asset. A
      // surviving marker image must not conceal a missing pattern or sidecar.
      const manifest = new Map(record.assets.map(asset => [asset.path, asset]));
      const admitted = await admitArScavengerStoreInventory({ document: { library: record.library,
        parameters: record.parameters, metadata: record.metadata }, libraries: catalog().libraries,
      readAsset: async filename => {
        const asset = manifest.get(filename);
        if (!asset || !mediaPathIsSafe(filename) || !/^[a-f0-9]{64}$/u.test(asset.sha256)
          || asset.storageFile !== `${asset.sha256}.bin` || !Number.isInteger(asset.bytes)
          || asset.bytes < 1 || asset.bytes > OWNED_MEDIA_DEFAULT_FILE_BYTES) fail('A fixed AR resource is missing or changed.', 'H5P_MEDIA_INTEGRITY', 409);
        const absolute = path.join(storage, objectId(record._id, 'version'), asset.storageFile);
        const stat = await fs.lstat(absolute).catch(() => null);
        if (!stat?.isFile() || stat.isSymbolicLink() || stat.size !== asset.bytes) fail('A fixed AR resource is missing or changed.', 'H5P_MEDIA_INTEGRITY', 409);
        const bytes = await fs.readFile(absolute);
        if (hash(bytes) !== asset.sha256) fail('A fixed AR resource changed.', 'H5P_MEDIA_INTEGRITY', 409);
        return bytes;
      } });
      assertArScavengerStoreManifest(admitted, record.assets);
      return { ...record, id: String(record._id), files: admitted.files,
        typedAssets: admitted.typedAssets, scoringPolicy: admitted.scoringPolicy };
    }
    const required = collectTemplateMedia(record.library, record.parameters, catalog().libraries, 'fixed');
    if (required.size !== record.assets.length || record.assets.some(asset => !required.has(asset.path))) fail('The media manifest changed.', 'H5P_MEDIA_INTEGRITY', 409);
    let total = 0; const files = new Map();
    const maxTotalBytes = ownedMediaTotalByteLimit(record.library);
    if (record.assets.reduce((sum, asset) => sum + asset.bytes, 0) > maxTotalBytes) fail('The media manifest exceeds its size limit.', 'H5P_MEDIA_INTEGRITY', 409);
    for (const asset of record.assets) {
      if (!mediaPathIsSafe(asset.path) || !/^[a-f0-9]{64}\.bin$/.test(asset.storageFile) || asset.storageFile !== `${asset.sha256}.bin`
        || !Number.isInteger(asset.bytes) || asset.bytes < 1 || asset.bytes > ownedMediaFileByteLimit(record.library, kinds.get(asset.path))) fail('The media manifest is invalid.', 'H5P_MEDIA_INTEGRITY', 409);
      if (onlyPath !== undefined && asset.path !== onlyPath) continue;
      const filename = path.join(storage, objectId(record._id, 'version'), asset.storageFile);
      const stat = await fs.lstat(filename).catch(() => null);
      if (!stat?.isFile() || stat.isSymbolicLink() || stat.size !== asset.bytes) fail('A fixed media file is missing or changed.', 'H5P_MEDIA_INTEGRITY', 409);
      const bytes = await fs.readFile(filename);
      if (hash(bytes) !== asset.sha256 || (total += bytes.length) > maxTotalBytes) fail('A fixed media file changed.', 'H5P_MEDIA_INTEGRITY', 409);
      if (await assetMime(bytes, kinds.get(asset.path)) !== asset.mime) fail('A fixed media file type changed.', 'H5P_MEDIA_INTEGRITY', 409);
      files.set(asset.path, bytes);
    }
    return { ...record, id: String(record._id), files };
  }
  async function resolve(id, options, templateOnly = false) {
    const { owner, quizId } = await scope(options.owner, options.quizId);
    const record = await Version.findOne({ _id: objectId(id, 'media version'), owner, quiz: quizId,
      ...(templateOnly && { kind: 'template' }) });
    if (!record) fail('The fixed media version is unavailable.', 'H5P_MEDIA_NOT_FOUND', 404);
    return verified(record);
  }
  async function save(record, files) {
    const id = String(new mongoose.Types.ObjectId()); const pending = path.join(storage, `.pending-${randomUUID()}`);
    record = { ...record, _id: id }; record.digest = digestVersion(record);
    await fs.mkdir(pending, { recursive: true, mode: 0o700 });
    const destination = path.join(storage, id);
    try {
      const written = new Set();
      for (const asset of record.assets) if (!written.has(asset.storageFile)) {
        await fs.writeFile(path.join(pending, asset.storageFile), files.get(asset.path), { flag: 'wx', mode: 0o600 }); written.add(asset.storageFile);
      }
      await fs.rename(pending, destination);
      try { return await verified(await Version.create(record)); }
      catch (error) {
        await fs.rm(destination, { recursive: true, force: true });
        if (error.code !== 11000) throw error;
        const winner = await Version.findOne({ owner: record.owner, quiz: record.quiz, operation: record.operation });
        if (!winner || winner.operationHash !== record.operationHash) fail('This operation already used a different template.', 'H5P_MEDIA_OPERATION_CONFLICT', 409);
        return verified(winner);
      }
    } finally { await fs.rm(pending, { recursive: true, force: true }); }
  }
  async function existing(owner, quizId, operation, operationHash) {
    const record = await Version.findOne({ owner, quiz: quizId, operation });
    if (!record) return null;
    if (record.operationHash !== operationHash) fail('This operation already used a different template or text.', 'H5P_MEDIA_OPERATION_CONFLICT', 409);
    return verified(record);
  }
  return {
    resolveMediaTemplate: (id, options) => resolve(id, options, true),
    resolveMediaActivityVersion: (id, options) => resolve(id, options),
    async readMediaAsset({ versionId, owner, quizId, digest, filename }) {
      ({ owner, quizId } = await scope(owner, quizId));
      if (!mediaPathIsSafe(filename)) fail('Media file not found.', 'H5P_MEDIA_NOT_FOUND', 404);
      const record = await Version.findOne({ _id: objectId(versionId, 'media version'), owner, quiz: quizId });
      if (!record || record.digest !== digest) fail('Media file not found.', 'H5P_MEDIA_NOT_FOUND', 404);
      const version = await verified(record, filename), asset = version.assets.find(file => file.path === filename);
      if (!asset || !version.files.has(filename)) fail('Media file not found.', 'H5P_MEDIA_NOT_FOUND', 404);
      return { bytes: version.files.get(filename), mime: asset.mime, sha256: asset.sha256,
        ...(version.library === AR_SCAVENGER_LIBRARY && { kind: version.typedAssets.find(item => item.path === filename).kind }) };
    },
    async pinMediaTemplate({ owner, quizId, contentId, requestId, type = 'memory-game' }) {
      ({ owner, quizId } = await scope(owner, quizId));
      const expectedLibrary = libraryForType(type);
      if (typeof contentId !== 'string' || !/^[\w-]{1,200}$/.test(contentId)) fail('Choose a saved template.', 'H5P_MEDIA_REFERENCE', 400);
      const operation = `pin-${operationId(requestId)}`, operationHash = hash(JSON.stringify({ contentId,
        ...(type !== 'memory-game' && { type }) }));
      const previous = await existing(owner, quizId, operation, operationHash); if (previous) return previous;
      await Version.init?.();
      const document = await readContent(contentId, owner);
      if (document.library !== expectedLibrary) fail('Choose a saved template of the selected activity type.', 'H5P_MEDIA_TYPE', 404);
      const policy = ownedMediaPolicy(document.library);
      if (document.library === AR_SCAVENGER_LIBRARY) {
        const admitted = await admitArScavengerStoreInventory({ document, libraries: catalog().libraries,
          readAsset: filename => readAsset(contentId, filename, owner) });
        const metadata = plain(admitted.metadata), title = metadata.title;
        return save({ owner, quiz: quizId, kind: 'template', operation, operationHash, sourceContentId: contentId,
          sourceTitle: title, title, library: document.library, parameters: admitted.parameters, metadata,
          cards: [], slots: policy.extractSlots(admitted.parameters), assets: admitted.storeAssets }, admitted.files);
      }
      const { parameters, media, kinds } = policy.validateSource(document, catalog().libraries);
      const files = new Map(), assets = []; let total = 0;
      for (const [filename, info] of media) {
        const maxBytes = ownedMediaFileByteLimit(document.library, kinds.get(filename));
        const bytes = maxBytes === OWNED_MEDIA_DEFAULT_FILE_BYTES
          ? await readAsset(contentId, filename, owner) : await readAsset(contentId, filename, owner, maxBytes);
        if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > maxBytes || (total += bytes.length) > ownedMediaTotalByteLimit(document.library)) fail('The template files exceed the supported size.');
        const sha256 = hash(bytes); files.set(filename, bytes);
        assets.push({ path: filename, storageFile: `${sha256}.bin`, bytes: bytes.length, sha256, mime: await assetMime(bytes, kinds.get(filename)) });
      }
      const metadata = plain(document.metadata || {});
      const title = String(metadata.title || policy.label).slice(0, 255);
      return save({ owner, quiz: quizId, kind: 'template', operation, operationHash, sourceContentId: contentId,
        sourceTitle: title, title, library: document.library, parameters, metadata,
        cards: document.library === MEMORY_GAME_LIBRARY
          ? parameters.cards.map(card => ({ id: randomUUID(), description: card.description || '', imageAlt: card.imageAlt })) : [],
        ...(policy.extractSlots && { slots: policy.extractSlots(parameters) }), assets }, files);
    },
    async createMediaActivityVersion({ templateVersionId, owner, quizId, requestId, title, patches }) {
      ({ owner, quizId } = await scope(owner, quizId));
      const operation = `activity-${operationId(requestId)}`;
      const operationHash = hash(JSON.stringify(canonical({ templateVersionId, title, patches })));
      const previous = await existing(owner, quizId, operation, operationHash); if (previous) return previous;
      const template = await resolve(templateVersionId, { owner, quizId }, true);
      const policy = ownedMediaPolicy(template.library);
      const parameters = policy.mergeExactPatches ? policy.mergeExactPatches(template.parameters, template.slots, patches)
        : mergeMemoryCardDescriptions(template.parameters, template.cards, patches);
      if (template.library === AR_SCAVENGER_LIBRARY
        && JSON.stringify(canonical(deriveArScavengerScoringPolicy({ library: template.library, parameters })))
          !== JSON.stringify(canonical(template.scoringPolicy))) fail('Keep the original native AR grading and child identities.', 'H5P_MEDIA_INTEGRITY', 409);
      if (typeof title !== 'string' || !title.trim() || title.length > 255 || /[<>\u0000-\u001f]/.test(title)) fail('The activity title is invalid.');
      // Body/task-only revisions own no native metadata slot.
      // Their generated title is a CREATE version label; preserve teacher title
      // aliases and every native attribution field exactly, including absence.
      const preserveRootMetadata = template.library === MULTIMEDIA_CHOICE_LIBRARY || template.library === AUDIO_DICTATION_LIBRARY
        || template.library === IMAGE_SEQUENCING_LIBRARY || template.library === IMAGE_MULTIPLE_HOTSPOT_QUESTION_LIBRARY
        || template.library === VIRTUAL_TOUR_LIBRARY || template.library === INTERACTIVE_VIDEO_LIBRARY
        || template.library === COLLAGE_LIBRARY || template.library === IMAGE_SLIDER_LIBRARY || template.library === AR_SCAVENGER_LIBRARY;
      const metadata = preserveRootMetadata
        ? structuredClone(template.metadata) : { ...template.metadata, title: title.trim() };
      return save({ owner, quiz: quizId, kind: 'activity', operation, operationHash, templateVersionId: template.id,
        sourceContentId: template.sourceContentId, sourceTitle: template.sourceTitle,
        title: preserveRootMetadata ? title.trim() : metadata.title,
        library: template.library, parameters, metadata,
        cards: policy.mergeExactPatches ? [] : template.cards.map((card, index) => ({ ...card, description: parameters.cards[index].description })),
        ...(policy.extractSlots && { slots: policy.extractSlots(parameters, { idFactory: (() => {
          let index = 0; return () => template.slots[index++].id;
        })() }) }), assets: template.assets }, template.files);
    },
    async listMediaTemplates(options) {
      const { owner, quizId } = await scope(options.owner, options.quizId);
      const library = libraryForType(options.type === undefined ? 'memory-game' : options.type);
      const records = await Version.find({ owner, quiz: quizId, kind: 'template', library }).sort({ createdAt: -1 }).limit(200);
      return records.map(mediaVersionSummary);
    },
    async removeMediaVersions({ owner, quizIds }) {
      owner = objectId(owner, 'owner');
      if (!Array.isArray(quizIds)) fail('Choose owned Learning Objects.', 'H5P_MEDIA_REFERENCE', 400);
      const ids = quizIds.map(id => objectId(id, 'Learning Object'));
      const filter = { owner, quiz: { $in: ids } };
      const records = await Version.find(filter).select('_id');
      for (const record of records) await fs.rm(path.join(storage, objectId(record._id, 'version')), { recursive: true, force: true });
      await Version.deleteMany(filter);
      return records.length;
    }
  };
}

const store = createMediaVersionStore();
export const resolveMediaTemplate = (...args) => store.resolveMediaTemplate(...args);
export const resolveMediaActivityVersion = (...args) => store.resolveMediaActivityVersion(...args);
export const pinMediaTemplate = (...args) => store.pinMediaTemplate(...args);
export const createMediaActivityVersion = (...args) => store.createMediaActivityVersion(...args);
export const listMediaTemplates = (...args) => store.listMediaTemplates(...args);
export const readMediaAsset = (...args) => store.readMediaAsset(...args);
export async function removeMediaVersionsForQuizzes({ owner, quizIds }) {
  const removed = await store.removeMediaVersions({ owner, quizIds });
  await H5PMediaGenerationReceipt.deleteMany({ owner, quiz: { $in: quizIds } });
  await MemoryGameRegenerationIntent.deleteMany({ owner, quiz: { $in: quizIds } });
  return removed;
}

export async function listMediaTemplateSources({ owner, quizId, type = 'memory-game' }) {
  owner = objectId(owner, 'owner'); quizId = objectId(quizId, 'Learning Object');
  if (!await Quiz.exists({ _id: quizId, createdBy: owner })) fail('Learning Object not found.', 'H5P_MEDIA_NOT_FOUND', 404);
  const library = libraryForType(type);
  const records = await H5PContent.find({ owner, mainLibrary: library.split(' ')[0] }).sort({ updatedAt: -1 }).limit(200);
  return records.map(record => ({ contentId: record.lumiContentId, title: record.title, library, updatedAt: record.updatedAt }));
}
