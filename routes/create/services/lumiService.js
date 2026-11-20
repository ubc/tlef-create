import { AsyncLocalStorage } from 'node:async_hooks';
import { arScavengerLinkSupportScript } from './arScavengerLinkSupport.js';
import { ownedImageDescriptionEditorSupportURLs } from './ownedImageDescriptionEditorCompatibility.js';
import { installImageMultipleHotspotQuestionEditorSemantics, IMAGE_MULTIPLE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL } from './imageMultipleHotspotQuestionEditorSemantics.js';
import express from 'express';
import { createLumiContentFileRouter } from './h5pLumiContentFileRouter.js';
import { installImageSequencingEditorSemantics, IMAGE_SEQUENCING_EDITOR_SUPPORT_URL } from './imageSequencingEditorSemantics.js';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import fs from 'fs/promises';
import H5PContent from '../models/H5PContent.js';
import { getStudioCatalog } from './h5pStudioCatalog.js';
import { H5P_CORE_API, H5P_CORE_VERSION, H5P_CORE_SCRIPTS, H5P_CORE_STYLES, H5P_RUNTIME_REVISION } from '../config/h5pRuntime.js';
import { questionSetNavigationStyles } from './h5pPreviewStylesService.js';
import { isSpeechH5PLibrary, speechRecognitionSupportScript } from './h5pSpeechSupport.js';
import { summaryRetrySupportScript } from './h5pSummarySupport.js';
import { interactiveBookNavigationSupportScript } from './h5pInteractiveBookSupport.js';
import { sandboxStorageSupportScript } from './h5pSandboxStorageSupport.js';
import { imageJuxtapositionAccessibilitySupportScript } from './h5pImageJuxtapositionSupport.js';
import { installImagePairEditorSemantics, IMAGE_PAIR_EDITOR_SUPPORT_URL } from './imagePairEditorSemantics.js';
import { installImageHotspotQuestionEditorSemantics, IMAGE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL } from './imageHotspotQuestionEditorSemantics.js';
import { installMultimediaChoiceEditorSemantics, MULTIMEDIA_CHOICE_EDITOR_SUPPORT_URL } from './multimediaChoiceEditorSemantics.js';
import { audioDictationServerSemantics, installAudioDictationEditorSemantics, AUDIO_DICTATION_EDITOR_SUPPORT_URL } from './audioDictationEditorSemantics.js';
import { installAudioDictationPackageCompatibility } from './audioDictationPackageCompatibility.js';
import { installH5PNativePackageLibraryFilter } from './h5pNativePackageLibraryFilter.js';
import { prepareArScavengerPreviewDocument } from './arScavengerPreviewPolicy.js';

// Use createRequire for CJS packages
const require = createRequire(import.meta.url);
const H5PServer = require('@lumieducation/h5p-server');
const H5PExpress = require('@lumieducation/h5p-express');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_DIR = path.resolve(__dirname, '..');
const H5P_LIBS_DIR = path.join(BASE_DIR, 'h5p-libs');
const H5P_CORE_DIR = path.join(BASE_DIR, 'h5p-core');
const H5P_EDITOR_CORE_DIR = path.join(BASE_DIR, 'h5p-editor-core');
const storageRoot = process.env.H5P_STORAGE_ROOT || path.join(BASE_DIR, 'uploads');
const H5P_CONTENT_DIR = path.join(storageRoot, 'h5p-content');
const H5P_TEMP_DIR = path.join(storageRoot, 'h5p-temp');

let h5pEditor = null;
let h5pPlayer = null;
let lumiInitializationPromise = null;
const pendingContentOwners = new Map();

/**
 * The vendored H5P Core keeps jQuery and H5P separate. H5P's browser runtime
 * expects H5P.jQuery to exist before h5p.js and every editor widget execute.
 * Lumi returns both the top-level editor scripts and the scripts copied into
 * the editor iframe, so the bridge must be inserted into both ordered lists.
 */
function insertH5PJQueryBridge(scripts = []) {
  const jqueryIndex = scripts.findIndex(script => /\/core\/js\/jquery\.js(?:\?|$)/.test(script));
  if (jqueryIndex < 0) return scripts;

  const jqueryUrl = scripts[jqueryIndex];
  const bridgeUrl = jqueryUrl.replace(/jquery\.js(?=\?|$)/, 'h5p-jquery-bridge.js');
  if (scripts.includes(bridgeUrl)) return scripts;

  return [
    ...scripts.slice(0, jqueryIndex + 1),
    bridgeUrl,
    ...scripts.slice(jqueryIndex + 1)
  ];
}

function prepareRuntimeAssets(assets = [], kind = 'scripts') {
  const coreAsset = assets.find(asset => asset.includes('/core/'));
  const coreBase = coreAsset?.split('/core/')[0] + '/core/';
  // Lumi 10's static asset list predates core 1.28's font/theme styles.
  // Use the actual upstream list for both the outer page and editor iframe.
  const prepared = coreAsset ? [
    ...(kind === 'scripts' ? H5P_CORE_SCRIPTS : H5P_CORE_STYLES).map(asset => coreBase + asset),
    ...assets.filter(asset => !asset.startsWith(coreBase))
  ] : assets;
  return prepared.map(asset => /\/(?:core|editor)\//.test(asset)
    ? `${asset}${asset.includes('?') ? '&' : '?'}createRevision=${H5P_RUNTIME_REVISION}`
    : asset);
}

function prepareEditorModel(model) {
  const descriptionSupport = ownedImageDescriptionEditorSupportURLs(getStudioCatalog().libraries);
  return {
    ...model,
    scripts: prepareRuntimeAssets([...new Set([...(model.scripts || []), IMAGE_PAIR_EDITOR_SUPPORT_URL, IMAGE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL, MULTIMEDIA_CHOICE_EDITOR_SUPPORT_URL, AUDIO_DICTATION_EDITOR_SUPPORT_URL, IMAGE_SEQUENCING_EDITOR_SUPPORT_URL, IMAGE_MULTIPLE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL, ...descriptionSupport])]),
    styles: prepareRuntimeAssets(model.styles, 'styles'),
    integration: {
      ...model.integration,
      editor: {
        ...model.integration?.editor,
        assets: {
          ...model.integration?.editor?.assets,
          js: prepareRuntimeAssets([...new Set([...(model.integration?.editor?.assets?.js || []), IMAGE_PAIR_EDITOR_SUPPORT_URL, IMAGE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL, MULTIMEDIA_CHOICE_EDITOR_SUPPORT_URL, AUDIO_DICTATION_EDITOR_SUPPORT_URL, IMAGE_SEQUENCING_EDITOR_SUPPORT_URL, IMAGE_MULTIPLE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL, ...descriptionSupport])]),
          css: prepareRuntimeAssets(model.integration?.editor?.assets?.css, 'styles')
        }
      }
    }
  };
}

const arPlayerContext = new AsyncLocalStorage();

// The package's demo renderer adds an unstyled, malformed Download link and
// omits the mobile viewport. Keep the player document limited to native H5P.
export function renderPlayerPage(model) {
  const arDocument = arPlayerContext.getStore();
  const arProfile = arDocument ? prepareArScavengerPreviewDocument(arDocument) : null;
  const escapeAttribute = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const integration = JSON.stringify(model.integration).replace(/</g, '\\u003c');
  const speechContent = Object.values(model.integration?.contents || {}).find(content => isSpeechH5PLibrary(content.library));
  const comparisonContent = Object.values(model.integration?.contents || {}).find(content => content.library === 'H5P.ImageJuxtaposition 1.5');
  return `<!doctype html>
<html class="h5p-iframe" lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>H5P activity preview</title>
  ${prepareRuntimeAssets(model.styles, 'styles').map(style => `<link rel="stylesheet" href="${escapeAttribute(style)}">`).join('\n  ')}
  <style>${questionSetNavigationStyles}</style>
  <script>${sandboxStorageSupportScript()}</script>
  ${arProfile?.popups ? `<script>${arScavengerLinkSupportScript(arProfile.linkURLs)}</script>` : ''}
  ${prepareRuntimeAssets(insertH5PJQueryBridge(model.scripts)).map(script => `<script src="${escapeAttribute(script)}"></script>`).join('\n  ')}
  <script>window.H5PIntegration = ${integration};</script>
  ${speechContent ? `<script>${speechRecognitionSupportScript(speechContent.library)}</script>` : ''}
  <script>${summaryRetrySupportScript()}</script>
  <script>${interactiveBookNavigationSupportScript()}</script>
  ${comparisonContent ? `<script>${imageJuxtapositionAccessibilitySupportScript(comparisonContent.library)}</script>` : ''}
</head>
<body><div class="h5p-content" data-content-id="${escapeAttribute(model.contentId)}"></div></body>
</html>`;
}

/**
 * Simple in-memory key-value storage for Lumi cache
 */
class InMemoryStorage {
  constructor() {
    this.storage = new Map();
  }
  async load(key) {
    return this.storage.get(key);
  }
  async save(key, value) {
    this.storage.set(key, value);
  }
}

/**
 * System user for Lumi operations (not tied to any real user)
 */
const systemUser = {
  id: 'system',
  name: 'TLEF-CREATE System',
  email: 'system@tlef-create.local',
  type: 'local'
};

/**
 * Convert CREATE's authenticated user shape into Lumi's IUser contract.
 * The H5P user id deliberately matches the Mongo User id used for ownership.
 */
export function toLumiUser(user) {
  const fullUser = user?.fullUser || user || {};
  const id = user?.id || fullUser?._id || fullUser?.id;

  if (!id) {
    throw new Error('An authenticated CREATE user is required for H5P editing.');
  }

  return {
    id: id.toString(),
    name: fullUser.displayName || fullUser.cwlId || user?.cwlId || 'CREATE author',
    email: fullUser.email || undefined,
    type: 'local'
  };
}

/**
 * Lumi's file storage does not know about Mongo ownership. This permission
 * adapter makes the H5PContent record the authorization boundary while still
 * allowing the internal system account to import generated packages.
 */
class CreateH5PPermissionSystem {
  async checkForUserData(actingUser, _permission, contentId, affectedUserId) {
    if (!actingUser) return false;
    if (actingUser.id === systemUser.id) return true;
    if (affectedUserId && affectedUserId !== actingUser.id) return false;
    return this.checkForContent(actingUser, H5PServer.ContentPermission.View, contentId);
  }

  async checkForGeneralAction(actingUser, permission) {
    if (actingUser?.id === systemUser.id) return true;
    // Authors can use restricted libraries that are already installed, but
    // they cannot install or update executable H5P libraries from the Hub.
    return permission === H5PServer.GeneralPermission.CreateRestricted;
  }

  async checkForContent(actingUser, permission, contentId) {
    if (!actingUser) return false;
    if (actingUser.id === systemUser.id) return true;
    if (permission === H5PServer.ContentPermission.Create && !contentId) return true;
    if (!contentId) return false;

    if (pendingContentOwners.get(contentId.toString()) === actingUser.id.toString()) {
      return true;
    }

    return Boolean(await H5PContent.exists({
      owner: actingUser.id,
      lumiContentId: contentId.toString()
    }));
  }

  async checkForTemporaryFile(actingUser) {
    return Boolean(actingUser?.id);
  }
}

class CreateFileContentStorage extends H5PServer.fsImplementations.FileContentStorage {
  async addContent(metadata, content, user, contentId) {
    const savedContentId = await super.addContent(metadata, content, user, contentId);
    if (!contentId && user?.id && user.id !== systemUser.id) {
      pendingContentOwners.set(savedContentId.toString(), user.id.toString());
    }
    return savedContentId;
  }

  async deleteContent(contentId, user) {
    try {
      return await super.deleteContent(contentId, user);
    } finally {
      pendingContentOwners.delete(contentId.toString());
    }
  }
}

/**
 * Initialize the Lumi H5P server
 */
async function createLumiRuntime() {
  // Ensure directories exist
  await fs.mkdir(H5P_CONTENT_DIR, { recursive: true });
  await fs.mkdir(H5P_TEMP_DIR, { recursive: true });

  // Create config
  // baseUrl is prepended to librariesUrl/contentFilesUrl, so keep it short
  const config = new H5PServer.H5PConfig();
  config.coreApiVersion = { ...H5P_CORE_API };
  config.h5pVersion = H5P_CORE_VERSION;
  config.baseUrl = '/api/create/h5p-editor/runtime';
  // This override is a complete URL template, not a suffix of baseUrl.
  // Every activity needs its own content directory for images/audio/video.
  config.contentFilesUrlPlayerOverride = `${config.baseUrl}/content/{{contentId}}`;
  config.librariesUrl = '/libraries';
  config.sendUsageStatistics = false;

  // File-based storage implementations
  const libraryStorage = new H5PServer.fsImplementations.FileLibraryStorage(H5P_LIBS_DIR);
  const contentStorage = new CreateFileContentStorage(H5P_CONTENT_DIR);
  const temporaryStorage = new H5PServer.fsImplementations.DirectoryTemporaryFileStorage(H5P_TEMP_DIR);
  const cache = new InMemoryStorage();

  // Create H5P Editor (needed for importing packages)
  h5pEditor = new H5PServer.H5PEditor(
    cache,
    config,
    libraryStorage,
    contentStorage,
    temporaryStorage,
    undefined,
    undefined,
    {
      permissionSystem: new CreateH5PPermissionSystem(),
      customization: {
        alterLibrarySemantics: (library, semantics) => audioDictationServerSemantics(library, semantics,
          getStudioCatalog().libraries.get('H5P.Dictation 1.3')?.descriptor)
      }
    }
  );
  // The React/web-component integration consumes the editor model directly.
  // Include the jQuery bridge in both the host page and editor iframe before
  // the H5P core scripts initialize.
  h5pEditor.setRenderer(prepareEditorModel);
  installImagePairEditorSemantics(h5pEditor, () => getStudioCatalog().libraries.get('H5P.ImagePair 1.4')?.descriptor);
  installImageHotspotQuestionEditorSemantics(h5pEditor, () => getStudioCatalog().libraries.get('H5P.ImageHotspotQuestion 1.8')?.descriptor);
  installMultimediaChoiceEditorSemantics(h5pEditor, () => getStudioCatalog().libraries.get('H5P.MultiMediaChoice 0.3')?.descriptor);
  installImageMultipleHotspotQuestionEditorSemantics(h5pEditor, () => getStudioCatalog().libraries.get('H5P.ImageMultipleHotspotQuestion 1.0')?.descriptor);
  installImageSequencingEditorSemantics(h5pEditor, () => getStudioCatalog().libraries.get('H5P.ImageSequencing 1.1')?.descriptor);
  installAudioDictationEditorSemantics(h5pEditor, () => getStudioCatalog().libraries.get('H5P.Dictation 1.3')?.descriptor);
  installAudioDictationPackageCompatibility(h5pEditor.packageExporter,
    () => getStudioCatalog().libraries.get('H5P.Dictation 1.3')?.descriptor);
  installH5PNativePackageLibraryFilter(h5pEditor.packageExporter, config);

  // The Hub must agree with AI authoring about usable versions. Otherwise its
  // automatic save-time upgrade can move a healthy draft onto missing assets
  // or a library that needs a newer core (e.g. Dictation 1.3 -> 1.4).
  const getContentTypes = h5pEditor.contentTypeRepository.get.bind(h5pEditor.contentTypeRepository);
  h5pEditor.contentTypeRepository.get = async (...args) => {
    const result = await getContentTypes(...args);
    const available = new Map(getStudioCatalog().types.filter(type => type.mode !== 'unavailable').map(type => [type.machineName, type]));
    return { ...result, libraries: result.libraries.filter(library => available.has(library.machineName)).map(library => {
      const type = available.get(library.machineName);
      const [majorVersion, minorVersion, patchVersion] = type.version.split('.').map(Number);
      return { ...library, majorVersion, minorVersion, patchVersion, localMajorVersion: majorVersion, localMinorVersion: minorVersion, localPatchVersion: patchVersion, installed: true, isUpToDate: true, canInstall: false };
    }) };
  };

  // Create H5P Player (needed for rendering content)
  h5pPlayer = new H5PServer.H5PPlayer(
    libraryStorage,
    contentStorage,
    config
  );
  h5pPlayer.setRenderer(renderPlayerPage);

  console.log('✅ Lumi H5P server initialized');
  console.log(`   Libraries: ${H5P_LIBS_DIR}`);
  console.log(`   Content: ${H5P_CONTENT_DIR}`);

  return { h5pEditor, h5pPlayer };
}

/**
 * Initialize Lumi exactly once. Express begins accepting requests while its
 * optional services start, so callers can arrive before the player exists.
 * Sharing the in-flight promise prevents a second runtime from being created
 * and gives preview requests a stable readiness boundary to await.
 */
export function initializeLumi() {
  if (h5pEditor && h5pPlayer) {
    return Promise.resolve({ h5pEditor, h5pPlayer });
  }

  if (!lumiInitializationPromise) {
    lumiInitializationPromise = createLumiRuntime().catch(error => {
      h5pEditor = null;
      h5pPlayer = null;
      lumiInitializationPromise = null;
      throw error;
    });
  }

  return lumiInitializationPromise;
}

async function waitForLumiRuntime() {
  try {
    return await initializeLumi();
  } catch (cause) {
    const error = new Error('The H5P editor is still starting. Please try again.');
    error.code = 'H5P_EDITOR_NOT_READY';
    error.httpStatusCode = 503;
    error.cause = cause;
    throw error;
  }
}

/**
 * Import a .h5p file into Lumi's content storage
 * @param {string} h5pFilePath - Full path to the .h5p file
 * @returns {string} contentId
 */
export async function importH5PContent(h5pFilePath, user = systemUser) {
  if (!h5pEditor) {
    throw new Error('Lumi H5P server not initialized. Call initializeLumi() first.');
  }

  const result = await h5pEditor.packageImporter.addPackageLibrariesAndContent(
    h5pFilePath,
    user
  );

  console.log(`✅ H5P content imported: ${result.id}`);
  return result.id;
}

/**
 * Render H5P content as HTML
 * @param {string} contentId - Lumi content ID
 * @returns {string} HTML string
 */
export async function renderContent(contentId, user = systemUser, options, verifiedArDocument) {
  const { h5pPlayer: readyPlayer } = await waitForLumiRuntime();

  let renderOptions = options;
  if (verifiedArDocument) {
    const profile = prepareArScavengerPreviewDocument(verifiedArDocument);
    if (!profile.camera) throw Object.assign(new Error('AR preview verification is required.'), { code: 'AR_PREVIEW_UNSAFE', status: 422 });
    // Per-call native overrides prevent a concurrent Studio edit from swapping
    // different parameters into the just-authorized camera-enabled response.
    renderOptions = { ...options, parametersOverride: structuredClone(profile.document.parameters),
      metadataOverride: structuredClone(profile.document.metadata) };
  }
  let html = await arPlayerContext.run(verifiedArDocument, () => readyPlayer.render(contentId, user, 'en', renderOptions));
  if (verifiedArDocument) prepareArScavengerPreviewDocument(verifiedArDocument);

  if (typeof html === 'string') {
    // When rendered inside Canvas LTI iframe, relative paths go to :7737 instead of :8051
    // Convert all /api/create/h5p/ paths to absolute URLs pointing to the main server
    const mainServerUrl = process.env.H5P_ASSETS_URL || `http://localhost:${process.env.PORT || 8051}`;
    html = html.replace(/(['"])(\/api\/create\/h5p\/)/g, `$1${mainServerUrl}/api/create/h5p/`);

  }

  return html;
}

/** Use the existing read-only player assets when Canvas hosts the document. */
export function rewriteLtiAssetUrls(html, origin = process.env.H5P_ASSETS_URL || `http://localhost:${process.env.PORT || 8051}`) {
  const base = origin.replace(/\/$/, '');
  return html.replace(/(["'])(\/api\/create\/h5p-editor\/runtime)(?=[/"'])/g,
    (_match, quote) => `${quote}${base}/api/create/h5p`);
}

/**
 * Get the H5P Editor instance (for advanced operations)
 */
export function getEditor() {
  return h5pEditor;
}

/**
 * Get the H5P Player instance (for Express routes)
 */
export function getPlayer() {
  return h5pPlayer;
}

/**
 * Get the Express router for H5P Ajax/player routes
 * This serves H5P library files, content files, etc.
 */
export function getH5PExpressRouter() {
  if (!h5pEditor || !h5pPlayer) {
    throw new Error('Lumi H5P server not initialized.');
  }

  const router = express.Router();
  router.use(createLumiContentFileRouter(h5pEditor));
  router.use(H5PExpress.h5pAjaxExpressRouter(
    h5pEditor,
    H5P_CORE_DIR,
    H5P_EDITOR_CORE_DIR,
    { routeGetContentFile: false, routeGetTemporaryContentFile: false }
  ));
  return router;
}

export function getSystemUser() {
  return systemUser;
}

export function finalizeContentOwnership(contentId) {
  if (contentId) pendingContentOwners.delete(contentId.toString());
}

/**
 * Check if a content ID exists
 * @param {string} contentId
 * @returns {boolean}
 */
export async function contentExists(contentId) {
  if (!h5pEditor) return false;
  try {
    await h5pEditor.contentManager.contentExists(contentId);
    return true;
  } catch {
    return false;
  }
}
