import { arScavengerLinkSupportScript } from './arScavengerLinkSupport.js';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'node:module';
import { H5P_CORE_SCRIPTS, H5P_CORE_STYLES, runtimeAssetUrl } from '../config/h5pRuntime.js';
import { questionSetNavigationStyles } from './h5pPreviewStylesService.js';
import { speechRecognitionSupportScript } from './h5pSpeechSupport.js';
import { summaryRetrySupportScript } from './h5pSummarySupport.js';
import { interactiveBookNavigationSupportScript } from './h5pInteractiveBookSupport.js';
import { sandboxStorageSupportScript } from './h5pSandboxStorageSupport.js';
import { imageJuxtapositionAccessibilitySupportScript } from './h5pImageJuxtapositionSupport.js';
import { prepareAudioRecorderPreviewDocument, generatedPreviewSandbox } from './h5pAudioRecorderPreviewPolicy.js';
import { deriveInteractiveVideoScoringPolicy, createInteractiveVideoScoringRuntime, INTERACTIVE_VIDEO_SCORING_POLICY } from './interactiveVideoScoringPolicy.js';
import { createArScavengerScoringRuntime, AR_SCAVENGER_SCORING_POLICY } from './arScavengerScoringPolicy.js';
import { arScavengerPreviewSandbox, prepareArScavengerPreviewDocument } from './arScavengerPreviewPolicy.js';

const require = createRequire(import.meta.url);
const coreTranslations = require('@lumieducation/h5p-server/build/assets/translations/client/en.json');

const SERVICE_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_LIBRARY_PATH = path.resolve(SERVICE_DIR, '../h5p-libs');
const nativePreviewAssetCache = new Map();

function assertNativeDocument(document) {
  if (
    typeof document?.library !== 'string'
    || !document.library.trim()
    || !document.metadata
    || typeof document.metadata !== 'object'
    || document.parameters === undefined
  ) {
    const error = new Error('The native H5P preview document is malformed.');
    error.code = 'INVALID_NATIVE_H5P_PREVIEW_DOCUMENT';
    throw error;
  }
}

function serializeForInlineScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Resolve runtime assets declared by a native H5P document. The traversal only
 * follows preloaded dependencies: H5PEditor dependencies belong to the authoring
 * surface and must not be executed in the learner preview.
 */
export async function resolveNativePreviewAssets(h5pJson, options = {}) {
  const libraryPath = options.libraryPath || DEFAULT_LIBRARY_PATH;
  const cacheKey = !options.libraryPath && options.cache !== false
    ? JSON.stringify(h5pJson?.preloadedDependencies || [])
    : null;
  if (cacheKey && nativePreviewAssetCache.has(cacheKey)) {
    const cached = nativePreviewAssetCache.get(cacheKey);
    return {
      cssFiles: [...cached.cssFiles],
      jsFiles: [...cached.jsFiles],
      missingFiles: [...cached.missingFiles]
    };
  }
  const queue = (h5pJson?.preloadedDependencies || [])
    .filter(dependency => !dependency.machineName?.startsWith('H5PEditor'));
  const libraries = new Map();
  const dependencies = new Map();
  const visited = new Set();

  while (queue.length > 0) {
    const dependency = queue.shift();
    const key = `${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`;
    if (visited.has(key)) continue;
    visited.add(key);

    const libraryJsonPath = path.join(libraryPath, key, 'library.json');
    let libraryJson;
    try {
      libraryJson = JSON.parse(await fs.readFile(libraryJsonPath, 'utf-8'));
    } catch {
      libraries.set(key, { css: [], js: [] });
      dependencies.set(key, []);
      libraries.get(key).missingDescriptor = `${key}/library.json`;
      continue;
    }

    const childDependencies = (libraryJson.preloadedDependencies || [])
      .filter(child => !child.machineName?.startsWith('H5PEditor'));
    const childKeys = childDependencies.map(
      child => `${child.machineName}-${child.majorVersion}.${child.minorVersion}`
    );
    libraries.set(key, {
      css: (libraryJson.preloadedCss || []).map(file => `${key}/${file.path}`),
      js: (libraryJson.preloadedJs || []).map(file => `${key}/${file.path}`)
    });
    dependencies.set(key, childKeys);
    queue.push(...childDependencies);
  }

  const reverseDependencies = new Map();
  const inDegree = new Map();
  for (const key of dependencies.keys()) {
    reverseDependencies.set(key, []);
    inDegree.set(key, 0);
  }
  for (const [key, childKeys] of dependencies) {
    for (const childKey of childKeys) {
      if (!reverseDependencies.has(childKey)) reverseDependencies.set(childKey, []);
      reverseDependencies.get(childKey).push(key);
      inDegree.set(key, (inDegree.get(key) || 0) + 1);
    }
  }

  const sorted = [...inDegree.entries()]
    .filter(([, degree]) => degree === 0)
    .map(([key]) => key);
  for (let index = 0; index < sorted.length; index += 1) {
    const current = sorted[index];
    for (const parent of reverseDependencies.get(current) || []) {
      inDegree.set(parent, inDegree.get(parent) - 1);
      if (inDegree.get(parent) === 0) sorted.push(parent);
    }
  }
  for (const key of dependencies.keys()) {
    if (!sorted.includes(key)) sorted.push(key);
  }

  const cssFiles = [];
  const jsFiles = [];
  const missingFiles = [];
  for (const key of sorted) {
    const library = libraries.get(key);
    if (!library) continue;
    if (library.missingDescriptor) missingFiles.push(library.missingDescriptor);
    for (const relativePath of library.css) {
      try {
        await fs.access(path.join(libraryPath, relativePath));
        cssFiles.push(relativePath);
      } catch {
        missingFiles.push(relativePath);
      }
    }
    for (const relativePath of library.js) {
      try {
        await fs.access(path.join(libraryPath, relativePath));
        jsFiles.push(relativePath);
      } catch {
        missingFiles.push(relativePath);
      }
    }
  }

  const result = { cssFiles, jsFiles, missingFiles };
  if (cacheKey && missingFiles.length === 0) nativePreviewAssetCache.set(cacheKey, result);
  return result;
}

/**
 * Render the exact native document used by Studio and package export without
 * persisting a second H5P record.
 */
export async function renderNativeH5PPreview(document, options = {}) {
  assertNativeDocument(document);
  const arProfile = prepareArScavengerPreviewDocument(document);
  document = arProfile.camera ? arProfile.document : prepareAudioRecorderPreviewDocument(document).document;
  const libraryBasePath = options.libraryBasePath || '/api/create/h5p-preview/libs';
  const coreBasePath = options.coreBasePath || '/api/create/h5p-preview/core';
  const { cssFiles, jsFiles, missingFiles } = await resolveNativePreviewAssets(
    document.metadata,
    options
  );

  if (missingFiles.length > 0) {
    const error = new Error(`Missing H5P preview assets: ${missingFiles.join(', ')}`);
    error.code = 'MISSING_H5P_PREVIEW_ASSETS';
    error.missingFiles = missingFiles;
    throw error;
  }

  const sourceScoringPolicy = arProfile.camera ? arProfile.scoringPolicy : deriveInteractiveVideoScoringPolicy(document);
  const arScoring = sourceScoringPolicy?.id === AR_SCAVENGER_SCORING_POLICY;
  const title = document.metadata.title || options.title || 'H5P Preview';
  const contentId = options.contentId || 'preview-container';
  const coreCssTags = H5P_CORE_STYLES
    .map(asset => `  <link rel="stylesheet" href="${escapeHtml(runtimeAssetUrl(coreBasePath, asset))}">`).join('\n');
  const coreJsTags = H5P_CORE_SCRIPTS
    .map(asset => `  <script src="${escapeHtml(runtimeAssetUrl(coreBasePath, asset))}"></script>`).join('\n');
  const integration = serializeForInlineScript({
    baseUrl: '', url: options.integrationBasePath || '/api/create/h5p-preview', urlLibraries: libraryBasePath,
    postUserStatistics: false, saveFreq: false, user: { name: 'Preview', mail: '' },
    loadedJs: [], loadedCss: [], core: { scripts: [], styles: [] },
    l10n: { H5P: coreTranslations },
    contents: { [`cid-${contentId}`]: {
      library: document.library, jsonContent: JSON.stringify(document.parameters),
      metadata: document.metadata, contentUrl: options.contentBasePath || '/api/create/h5p-preview/content',
      displayOptions: { frame: false, export: false, embed: false, copyright: false, icon: false },
      contentUserData: [{ state: false }]
    } }
  });
  const cssTags = cssFiles
    .map(file => `  <link rel="stylesheet" href="${libraryBasePath}/${file}">`)
    .join('\n');
  const jsTags = jsFiles
    .map(file => `  <script src="${libraryBasePath}/${file}"></script>`)
    .join('\n');
  const runnable = serializeForInlineScript({
    library: document.library,
    params: document.parameters,
    subContentId: 'preview-container',
    metadata: document.metadata
  });
  const xapiBridge = options.xapiBridge ? serializeForInlineScript({
    questionId: String(options.xapiBridge.questionId || contentId),
    // The native tour exposes no aggregate scoring API. Child practice events
    // cannot represent a tour grade or enter CREATE's grade bridge.
    ungradedActivity: document.library === 'H5P.ThreeImage 0.5',
    // A stage can finish before the map. Only its root completion represents
    // the full saved activity's score.
    rootScoreOnly: document.library.startsWith('H5P.GameMap ') || document.library.startsWith('H5P.SpeakTheWordsSet ') || document.library.startsWith('H5P.Summary ') || document.library.startsWith('H5P.MemoryGame ') || document.library.startsWith('H5P.ImagePair ') || document.library === 'H5P.ImageHotspotQuestion 1.8' || document.library === 'H5P.MultiMediaChoice 0.3' || document.library === 'H5P.Dictation 1.3' || document.library === 'H5P.ImageSequencing 1.1' || document.library === 'H5P.ImageMultipleHotspotQuestion 1.0',
    rootScoreVerb: document.library.startsWith('H5P.Summary ') || document.library === 'H5P.ImageHotspotQuestion 1.8' || document.library === 'H5P.MultiMediaChoice 0.3' || document.library === 'H5P.Dictation 1.3' || document.library === 'H5P.ImageSequencing 1.1' || document.library === 'H5P.ImageMultipleHotspotQuestion 1.0' ? 'answered' : 'completed'
  }) : null;

  return `<!DOCTYPE html>
<html class="h5p-iframe" lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
${coreCssTags}
  <style>${questionSetNavigationStyles}</style>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      font-family: var(--h5p-theme-font-name);
      background: #f9fafb;
    }
    #h5p-native-preview {
      width: 100%;
      min-height: 240px;
      max-width: 1100px;
      margin: 0 auto;
    }
    #h5p-native-preview.h5p-content { width: 100% !important; }
    @media (max-width: 480px) {
      body { padding: 0; }
      #h5p-native-preview.h5p-content { padding: 0; border: 0; }
    }
  </style>
${cssTags}
</head>
<body>
  <div id="h5p-native-preview" class="h5p-content h5p-container h5p-initialized h5p-large"></div>
  ${sourceScoringPolicy ? `<p id="${arScoring ? 'ar-scavenger' : 'interactive-video'}-score-status" role="status" hidden></p>` : ''}
  <script>
    window.H5PIntegration = ${integration};
    H5PIntegration.siteUrl = window.location.origin;
    ${arScoring ? `H5PIntegration.contents[${serializeForInlineScript(`cid-${contentId}`)}].url = window.location.origin + window.location.pathname;` : ''}
    // Read-only sandboxed previews do not use core's localStorage/offline queue.
    // Keep the official runtime, then initialize this runnable explicitly once.
    window.H5P = { preventInit: true };
  </script>
  <script>${sandboxStorageSupportScript()}</script>
  ${arProfile.popups ? `<script>${arScavengerLinkSupportScript(arProfile.linkURLs)}</script>` : ''}
${coreJsTags}
${jsTags}
  <script>${speechRecognitionSupportScript(document.library)}</script>
  <script>${summaryRetrySupportScript()}</script>
  <script>${interactiveBookNavigationSupportScript()}</script>
  <script>${imageJuxtapositionAccessibilitySupportScript(document.library)}</script>
  <script>
    H5P.jQuery(document).ready(function() {
      var runnable = ${runnable};
      ${options.mediaUrls ? `var mediaUrls = ${serializeForInlineScript(options.mediaUrls)};
      // These exact server-supplied URLs are verified capability resources.
      // Canvas-based libraries must load them anonymously before setting src.
      // Core's local-file CORS setting ignores absolute signed paths.
      var verifiedMediaURLs = new Set(Object.values(mediaUrls).map(function(value) {
        return new URL(value, document.baseURI).href;
      }));
      var originalGetCrossOrigin = H5P.getCrossOrigin;
      H5P.getCrossOrigin = function(source) {
        var path = source && typeof source === 'object' ? source.path : source;
        if (verifiedMediaURLs.has(path)) return 'anonymous';
        return typeof originalGetCrossOrigin === 'function' ? originalGetCrossOrigin.apply(this, arguments) : null;
      };
      var resolveMediaPaths = function(value) {
        if (!value || typeof value !== 'object') return;
        if (typeof value.path === 'string' && mediaUrls[value.path]) value.path = new URL(mediaUrls[value.path], document.baseURI).href;
        Object.keys(value).forEach(function(key) {
          if (key !== 'metadata' && key !== 'copyright') resolveMediaPaths(value[key]);
        });
      };
      resolveMediaPaths(runnable.params);
      H5PIntegration.contents[${serializeForInlineScript(`cid-${contentId}`)}].jsonContent = JSON.stringify(runnable.params);` : ''}
      var container = H5P.jQuery('#h5p-native-preview');
      H5P.init(document.createElement('div'));
      var sourceScoringPolicy = ${serializeForInlineScript(sourceScoringPolicy)};
      // Register IV readiness observers before native attach can emit controls.
      var instance = H5P.newRunnable(runnable, ${serializeForInlineScript(contentId)}, sourceScoringPolicy ? undefined : container, false, {
        metadata: runnable.metadata || {}, standalone: true
      });
      if (instance) H5P.instances.push(instance);
      ${sourceScoringPolicy ? `var videoScoring = (${(arScoring ? createArScavengerScoringRuntime : createInteractiveVideoScoringRuntime).toString()})();
      var scoreBinding = { policyId: sourceScoringPolicy.id, rootContentId: ${serializeForInlineScript(contentId)}, rootSubContentId: runnable.subContentId${arScoring ? ", rootIdentityProfile: 'wrapped-root', rootActivityId: H5P.XAPIEvent.prototype.getContentXAPIId(instance)" : ''} };
      ${arScoring ? `var arAttempt = 0;
      var arQuitOrigins = [];
      var arStatementOrigins = new WeakMap();
      // The pinned native Quit schedules one deferred root xAPI event. Keep
      // its originating attempt outside the event and preserve native delivery.
      if (instance && typeof instance.handleCompleted === 'function' && typeof instance.trigger === 'function') {
        var originalNativeQuit = instance.handleCompleted;
        var originalNativeTrigger = instance.trigger;
        instance.handleCompleted = function() {
          if (this !== instance) return originalNativeQuit.apply(this, arguments);
          var origin = { attempt: arAttempt, consumed: false };
          arQuitOrigins.push(origin);
          try { return originalNativeQuit.apply(this, arguments); }
          catch (error) {
            var pending = arQuitOrigins.indexOf(origin);
            if (pending !== -1) arQuitOrigins.splice(pending, 1);
            throw error;
          }
        };
        instance.trigger = function(event) {
          try {
            var statement = event && event.data && event.data.statement;
            if (this === instance && statement && typeof statement === 'object'
                && statement.verb && statement.verb.id === 'http://adlnet.gov/expapi/verbs/answered'
                && videoScoring.rootStatement(statement, scoreBinding) && !arStatementOrigins.has(statement)) {
              // Remember even an unrequested/replayed object so it cannot
              // consume a later Quit's reservation on a second trigger.
              arStatementOrigins.set(statement, arQuitOrigins.shift() || { attempt: -1, consumed: true });
            }
          } catch (_) { /* Observation must never interrupt native dispatch. */ }
          return originalNativeTrigger.apply(this, arguments);
        };
      }` : ''}
      var nativeControlsReady = false;
      var scoringSession = '';
      var lastEligibility = '';
      var eligibility;
      var refreshVideoEligibility = function(force) {
        eligibility = videoScoring.read(instance, sourceScoringPolicy, nativeControlsReady);
        var status = document.getElementById('${arScoring ? 'ar-scavenger' : 'interactive-video'}-score-status');
        if (status) {
          status.hidden = eligibility.status !== 'manual-pending';
          status.textContent = eligibility.status === 'manual-pending'
            ? 'Manual grading pending. This ${arScoring ? 'AR activity' : 'video'} is excluded from the automatic score.' : '';
        }
        var message = Object.assign({ type: 'tlef:h5p-score-eligibility', scoringSession: scoringSession${arScoring ? ', attempt: arAttempt' : ''} }, scoreBinding, eligibility);
        var serialized = JSON.stringify(message);
        if (scoringSession && (force || serialized !== lastEligibility)) {
          lastEligibility = serialized;
          window.parent.postMessage(message, '*');
        }
        return eligibility;
      };
      if (instance && typeof instance.on === 'function') {
        instance.on('controls', function() { nativeControlsReady = true; refreshVideoEligibility(); });
      }
      window.addEventListener('message', function(event) {
        var message = event.data;
        if (event.source !== window.parent || !message || message.type !== 'tlef:h5p-score-eligibility-request'
            || message.policyId !== scoreBinding.policyId || message.rootContentId !== scoreBinding.rootContentId
            || message.rootSubContentId !== scoreBinding.rootSubContentId
            ${arScoring ? '|| message.rootIdentityProfile !== scoreBinding.rootIdentityProfile || message.rootActivityId !== scoreBinding.rootActivityId' : ''}
            || typeof message.scoringSession !== 'string' || !message.scoringSession || message.scoringSession.length > 160) return;
        scoringSession = message.scoringSession;
        refreshVideoEligibility(true);
      });
      refreshVideoEligibility();
      // Null manually graded scores may become numeric without a scored event.
      // Poll native read-only APIs after controls, also covering reset/reCreate.
      var scoringPoll = window.setInterval(function() { ${arScoring ? 'nativeControlsReady = Boolean(instance && instance.content && instance.content.titlebar && instance.content.camera);' : ''} if (nativeControlsReady) refreshVideoEligibility(); }, 500);
      window.addEventListener('pagehide', function() { window.clearInterval(scoringPoll); });` : ''}

      ${xapiBridge ? `var bridge = ${xapiBridge};
      if (H5P.externalDispatcher) {
        H5P.externalDispatcher.on('xAPI', function(event) {
          if (bridge.ungradedActivity) return;
          var statement = event && event.data && event.data.statement;
          ${arScoring ? `var quitOrigin = statement && typeof statement === 'object' ? arStatementOrigins.get(statement) : null;
          if (!quitOrigin || quitOrigin.consumed) return;
          quitOrigin.consumed = true;
          if (quitOrigin.attempt !== arAttempt) return;` : ''}
          ${sourceScoringPolicy ? `refreshVideoEligibility();
          if (!scoringSession || !videoScoring.accept(statement, scoreBinding, eligibility)) return;` : ''}
          if (bridge.rootScoreOnly) {
            var definition = statement && statement.object && statement.object.definition;
            var extensions = definition && definition.extensions;
            var rootId = extensions && extensions['http://h5p.org/x-api/h5p-subContentId'];
            var verb = statement && statement.verb && statement.verb.id || '';
            if (rootId !== runnable.subContentId || verb.slice(verb.lastIndexOf('/') + 1) !== bridge.rootScoreVerb) return;
          }
          window.parent.postMessage({
            type: 'tlef:h5p-xapi',
            questionId: bridge.questionId,
            ${sourceScoringPolicy ? `policyId: scoreBinding.policyId, rootContentId: scoreBinding.rootContentId, rootSubContentId: scoreBinding.rootSubContentId, scoringSession: scoringSession, ${arScoring ? 'rootIdentityProfile: scoreBinding.rootIdentityProfile, rootActivityId: scoreBinding.rootActivityId, attempt: arAttempt,' : ''}` : ''}
            statement: statement
          }, '*');
        });
      }` : ''}
      ${sourceScoringPolicy ? `if (instance) {
        container.toggleClass('h5p-standalone', true);
        instance.attach(container);
        ${arScoring ? `nativeControlsReady = Boolean(instance.content && instance.content.titlebar && instance.content.camera);
        if (instance.content && typeof instance.content.reset === 'function') {
          var originalNativeReset = instance.content.reset;
          instance.content.reset = function() {
            try { return originalNativeReset.apply(this, arguments); }
            finally {
              arAttempt += 1;
              if (scoringSession) window.parent.postMessage(Object.assign({ type: 'tlef:h5p-score-reset', scoringSession: scoringSession, attempt: arAttempt }, scoreBinding), '*');
              refreshVideoEligibility(true);
            }
          };
        }
        refreshVideoEligibility();` : ''}
        H5P.trigger(instance, 'domChanged', { '$target': container, library: '${arScoring ? 'H5P.ARScavenger' : 'H5P.InteractiveVideo'}', key: 'newLibrary' }, { bubbles: true, external: true });
        H5P.trigger(instance, 'resize');
      }` : ''}

      var reportHeight = function() {
        var previewRoot = document.getElementById('h5p-native-preview');
        if (!previewRoot) return;
        var rootRect = previewRoot.getBoundingClientRect();
        var bodyStyle = window.getComputedStyle(document.body);
        var paddingBottom = Number.parseFloat(bodyStyle.paddingBottom) || 0;
        var contentBottom = window.scrollY + rootRect.top
          + Math.max(rootRect.height, previewRoot.scrollHeight);
        window.parent.postMessage({
          type: 'tlef:h5p-preview-height',
          height: Math.ceil(contentBottom + paddingBottom)
        }, '*');
      };
      if (window.ResizeObserver) {
        new ResizeObserver(reportHeight).observe(document.getElementById('h5p-native-preview'));
      }
      reportHeight();
      window.setTimeout(reportHeight, 250);
      window.setTimeout(reportHeight, 1000);
    });
  </script>
</body>
</html>`;
}

/**
 * Render a CREATE Mixed Activity as isolated native H5P players. Each question
 * keeps its own root library, so standalone-only activities do not have to be
 * embedded in H5P.Column. The child players report their size to this shell,
 * which in turn reports the total height to the CREATE preview iframe.
 */
export function renderMixedActivityPreview({ title = 'Mixed Activity', items = [], scoreEndpoint = '' } = {}) {
  const cards = items.map((item, index) => {
    const sourceNative = [INTERACTIVE_VIDEO_SCORING_POLICY, AR_SCAVENGER_SCORING_POLICY].includes(item.scorePolicy);
    return `
    <section class="mixed-item">
      <h2 class="mixed-item-title">${escapeHtml(item.title || `Activity ${index + 1}`)}</h2>
      <div class="mixed-item-loading" role="status">Loading activity…</div>
      ${sourceNative ? '<p class="mixed-item-score-status" role="status" hidden></p>' : ''}
      <iframe
        class="mixed-item-frame"
        src="about:blank"
        data-src="${escapeHtml(item.url)}"
        data-scored="${sourceNative ? 'pending' : item.scored === false ? 'false' : 'true'}"
        ${sourceNative ? `data-score-policy="${escapeHtml(item.scorePolicy)}" data-root-content-id="${escapeHtml(item.rootContentId || '')}" data-root-sub-content-id="${escapeHtml(item.rootSubContentId || '')}"` : ''}
        title="${escapeHtml(item.title || `Activity ${index + 1}`)}"
        loading="lazy"
        sandbox="${item.camera === true ? arScavengerPreviewSandbox(item.recording, item.popups) : generatedPreviewSandbox(item.recording === true)}"
        ${item.microphone === true || item.camera === true ? `allow="${[item.camera === true ? 'camera *' : "camera 'none'", item.microphone === true ? 'microphone *' : "microphone 'none'"].join('; ')}"` : ''}
      ></iframe>
    </section>`;
  }).join('\n');
  const scoreConfig = serializeForInlineScript({ scoreEndpoint });

  return `<!DOCTYPE html>
<html class="h5p-iframe" lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #f8fafc; color: #111827; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .mixed-activity { width: 100%; max-width: 1100px; margin: 0 auto; padding: 16px; }
    .mixed-item { overflow: hidden; margin: 0 0 16px; border: 1px solid #dbe3ef; border-radius: 12px; background: #fff; }
    .mixed-item-title { margin: 0; padding: 12px 16px 0; color: #475569; font-size: 14px; font-weight: 650; }
    .mixed-item-loading { padding: 24px 16px; color: #64748b; font-size: 14px; }
    .mixed-item[data-loaded="true"] .mixed-item-loading { display: none; }
    .mixed-item-frame { display: block; width: 100%; min-height: 260px; border: 0; background: #fff; }
    @media (max-width: 480px) { .mixed-activity { padding: 0; } .mixed-item { border-width: 0 0 1px; border-radius: 0; } }
  </style>
</head>
<body>
  <main class="mixed-activity">${cards}</main>
  <script>
    (function() {
      var config = ${scoreConfig};
      var frames = Array.prototype.slice.call(document.querySelectorAll('.mixed-item-frame'));
      var scoredFrames = frames.filter(function(frame) { return frame.dataset.scored === 'true'; });
      var scores = {};
      var videoScoring = (${createInteractiveVideoScoringRuntime.toString()})();
      var arScoring = (${createArScavengerScoringRuntime.toString()})();
      var eligibilityByFrame = {};
      var scoreBindingFor = function(frame) {
        var binding = { policyId: frame.dataset.scorePolicy, rootContentId: frame.dataset.rootContentId, rootSubContentId: frame.dataset.rootSubContentId };
        if (frame.dataset.scorePolicy === '${AR_SCAVENGER_SCORING_POLICY}') {
          var source = new URL(frame.dataset.src, document.baseURI);
          binding.rootIdentityProfile = 'wrapped-root';
          binding.rootActivityId = source.origin + source.pathname + '?subContentId=' + frame.dataset.rootSubContentId;
        }
        return binding;
      };
      var submitAggregate = function() {
        if (!config.scoreEndpoint || frames.some(function(frame) { return frame.dataset.scored === 'pending'; })) return;
        scoredFrames = frames.filter(function(frame) { return frame.dataset.scored === 'true'; });
        var aggregate = Object.keys(scores).reduce(function(total, key) {
          if (frames[key].dataset.scored !== 'true') return total;
          total.raw += scores[key].raw;
          total.max += scores[key].max;
          return total;
        }, { raw: 0, max: 0 });
        if (Object.keys(scores).length === scoredFrames.length && aggregate.max > 0) fetch(config.scoreEndpoint, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ score: aggregate.raw, maxScore: aggregate.max })
        });
      };
      var nextFrameIndex = 0;
      var startNextFrame = function() {
        if (nextFrameIndex >= frames.length) return false;
        var frame = frames[nextFrameIndex++];
        if (!frame.dataset.src || frame.dataset.started === 'true') return startNextFrame();
        frame.dataset.started = 'true';
        frame.src = frame.dataset.src;
        return true;
      };
      var reportHeight = function() {
        window.parent.postMessage({
          type: 'tlef:h5p-preview-height',
          height: Math.ceil(Math.max(document.body.scrollHeight, document.documentElement.scrollHeight))
        }, '*');
      };
      window.addEventListener('message', function(event) {
        var frame = frames.find(function(candidate) { return candidate.contentWindow === event.source; });
        if (!frame) return;
        var index = frames.indexOf(frame);
        var isAR = frame.dataset.scorePolicy === '${AR_SCAVENGER_SCORING_POLICY}';
        var sourceNative = isAR || frame.dataset.scorePolicy === '${INTERACTIVE_VIDEO_SCORING_POLICY}';
        var sourceRuntime = isAR ? arScoring : videoScoring;
        if (isAR && event.data && event.data.type === 'tlef:h5p-score-reset') {
          var resetBinding = scoreBindingFor(frame);
          if (!frame.dataset.scoringSession || event.data.scoringSession !== frame.dataset.scoringSession
              || ['policyId', 'rootContentId', 'rootSubContentId', 'rootIdentityProfile', 'rootActivityId'].some(function(key) { return event.data[key] !== resetBinding[key]; })
              || !Number.isSafeInteger(event.data.attempt) || event.data.attempt <= Number(frame.dataset.scoreAttempt || '0')) return;
          frame.dataset.scoreAttempt = String(event.data.attempt);
          frame.dataset.scored = 'pending'; delete scores[index]; delete eligibilityByFrame[index];
          return;
        }
        if (event.data && event.data.type === 'tlef:h5p-score-eligibility') {
          if (!sourceNative || event.data.scoringSession !== frame.dataset.scoringSession
              || !frame.dataset.scoringSession || !sourceRuntime.validEligibility(event.data, scoreBindingFor(frame))
              || isAR && (!Number.isSafeInteger(event.data.attempt) || event.data.attempt < Number(frame.dataset.scoreAttempt || '0'))) return;
          var previous = eligibilityByFrame[index];
          if (isAR) frame.dataset.scoreAttempt = String(event.data.attempt);
          eligibilityByFrame[index] = event.data;
          frame.dataset.scored = event.data.status === 'graded' ? 'true' : event.data.status === 'pending' ? 'pending' : 'false';
          if (frame.dataset.scored !== 'true' || previous && (previous.maxScore !== event.data.maxScore || isAR && previous.attempt !== event.data.attempt)) delete scores[index];
          var status = frame.closest('.mixed-item').querySelector('.mixed-item-score-status');
          if (status) {
            status.hidden = event.data.status !== 'manual-pending';
            status.textContent = event.data.status === 'manual-pending'
              ? 'Manual grading pending. This ' + (isAR ? 'AR activity' : 'video') + ' is excluded from the automatic score.' : '';
          }
          submitAggregate();
          return;
        }
        if (event.data && event.data.type === 'tlef:h5p-xapi' && config.scoreEndpoint) {
          if (frame.dataset.scored !== 'true') return;
          var statement = event.data.statement;
          var result = statement && statement.result;
          var verb = statement && statement.verb && statement.verb.id || '';
          if (result && result.score && /(?:answered|completed)$/.test(verb)) {
            // Bind a score to its actual player, not an authored message ID.
            if (sourceNative && (event.data.scoringSession !== frame.dataset.scoringSession
                || event.data.policyId !== frame.dataset.scorePolicy
                || isAR && event.data.attempt !== Number(frame.dataset.scoreAttempt || '0')
                || !sourceRuntime.accept(statement, scoreBindingFor(frame), eligibilityByFrame[index]))) return;
            scores[index] = { raw: Number(result.score.raw) || 0, max: Number(result.score.max) || 0 };
            submitAggregate();
          }
          return;
        }
        if (!event.data || event.data.type !== 'tlef:h5p-preview-height') return;
        var height = Number(event.data.height);
        if (Number.isFinite(height) && height > 0) frame.style.height = Math.max(260, Math.ceil(height)) + 'px';
        reportHeight();
      });
      frames.forEach(function(frame) {
        frame.addEventListener('load', function() {
          if (frame.dataset.started !== 'true') return;
          frame.closest('.mixed-item').dataset.loaded = 'true';
          if (['${INTERACTIVE_VIDEO_SCORING_POLICY}', '${AR_SCAVENGER_SCORING_POLICY}'].includes(frame.dataset.scorePolicy)) {
            // A WindowProxy survives navigation; a new per-load session rejects
            // messages queued by the previous document in the same frame.
            frame.dataset.scoringSession = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
            frame.dataset.scored = 'pending';
            frame.dataset.scoreAttempt = '0';
            delete scores[frames.indexOf(frame)];
            delete eligibilityByFrame[frames.indexOf(frame)];
            frame.contentWindow.postMessage(Object.assign({ type: 'tlef:h5p-score-eligibility-request', scoringSession: frame.dataset.scoringSession }, scoreBindingFor(frame)), '*');
          }
          reportHeight();
        });
      });
      if (window.ResizeObserver) new ResizeObserver(reportHeight).observe(document.querySelector('.mixed-activity'));
      reportHeight();
      // Show useful content immediately, then stagger the remaining full H5P
      // runtimes so entering Preview does not launch every library at once.
      var immediateFrames = Math.min(frames.length, 4);
      for (var immediateIndex = 0; immediateIndex < immediateFrames; immediateIndex += 1) startNextFrame();
      var stagedLoader = window.setInterval(function() {
        if (!startNextFrame()) window.clearInterval(stagedLoader);
      }, 500);
    }());
  </script>
</body>
</html>`;
}
