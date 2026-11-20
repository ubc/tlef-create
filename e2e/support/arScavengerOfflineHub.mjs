// QA metadata fixture only. SDK ContentTypeCache.get() reads this storage;
// ContentTypeInformationRepository.get() then adds actual installed descriptors.
// No HTTP method, controller, editor renderer, import or library is replaced.
import { requireFixture, sha } from './arScavengerFixture.mjs';

const receipts = new WeakMap();
const metadataKey = 'contentHubMetadata', metadataUpdateKey = 'contentHubMetadataUpdate';
const metadata = Object.freeze({ levels: [], languages: [], licenses: [], disciplines: [] });
const identity = library => ({ machineName: library.machineName, majorVersion: library.majorVersion,
  minorVersion: library.minorVersion, patchVersion: library.patchVersion, runnable: library.runnable, title: library.title });

export async function verifyAROfflineHubCache(editor) {
  const receipt = receipts.get(editor), cache = editor?.contentTypeCache;
  requireFixture(receipt && cache?.storage?.load, 'AR_UI_OFFLINE_HUB_NOT_PRIMED');
  requireFixture(JSON.stringify(await cache.storage.load('contentTypeCache')) === '[]'
    && await cache.storage.load('contentTypeCacheUpdate') === receipt.seededAtMs
    && JSON.stringify(await cache.get()) === '[]' && await cache.isOutdated() === false,
  'AR_UI_OFFLINE_HUB_CACHE_CHANGED');
  requireFixture(cache.config.uuid === receipt.originalUUID, 'AR_UI_OFFLINE_HUB_SITE_REGISTERED');
  const hub = editor.contentHub;
  requireFixture(hub?.storage === cache.storage
    && JSON.stringify(await hub.storage.load(metadataKey)) === JSON.stringify(metadata)
    && await hub.storage.load(metadataUpdateKey) === receipt.seededAtMs
    && Number.isFinite(hub.config.contentHubMetadataRefreshInterval) && hub.config.contentHubMetadataRefreshInterval > 0
    && Date.now() - receipt.seededAtMs < hub.config.contentHubMetadataRefreshInterval,
  'AR_UI_OFFLINE_HUB_METADATA_CHANGED');
  requireFixture(JSON.stringify(await hub.getMetadata()) === JSON.stringify(metadata), 'AR_UI_OFFLINE_HUB_METADATA_CHANGED');
  return receipt;
}

export async function primeAROfflineHubCache(editor, { now = Date.now } = {}) {
  if (receipts.has(editor)) return verifyAROfflineHubCache(editor);
  const cache = editor?.contentTypeCache;
  requireFixture(cache?.storage?.load && cache.storage.save && cache.get && cache.isOutdated
    && editor?.libraryManager?.listInstalledLibraries && editor.contentHub?.getMetadata
    && editor.contentHub.storage === cache.storage, 'AR_UI_OFFLINE_HUB_INTERFACE');
  requireFixture(await cache.storage.load('contentTypeCache') === undefined
    && await cache.storage.load('contentTypeCacheUpdate') === undefined
    && await cache.storage.load(metadataKey) === undefined && await cache.storage.load(metadataUpdateKey) === undefined,
  'AR_UI_OFFLINE_HUB_NONEMPTY_CACHE');
  const seededAtMs = now();
  requireFixture(Number.isSafeInteger(seededAtMs) && seededAtMs > 0, 'AR_UI_OFFLINE_HUB_CLOCK');
  const installed = await editor.libraryManager.listInstalledLibraries();
  requireFixture(installed && typeof installed === 'object' && !Array.isArray(installed), 'AR_UI_OFFLINE_HUB_INSTALLED');
  const libraries = Object.entries(installed).flatMap(([name, versions]) => {
    requireFixture(Array.isArray(versions) && versions.length > 0, 'AR_UI_OFFLINE_HUB_INSTALLED');
    return versions.map(library => {
      requireFixture(name === library.machineName && /^[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)*$/u.test(name)
        && ['majorVersion', 'minorVersion', 'patchVersion'].every(key => Number.isInteger(library[key]) && library[key] >= 0), 'AR_UI_OFFLINE_HUB_DESCRIPTOR');
      return identity(library);
    });
  }).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  requireFixture(libraries.some(value => value.machineName === 'H5P.ARScavenger' && value.majorVersion === 1 && value.minorVersion === 4), 'AR_UI_OFFLINE_HUB_AR_NOT_INSTALLED');
  // An empty *Hub* inventory does not invent installable remote types. The
  // real SDK repository still derives all local entries from its libraryManager.
  const recipe = { hubEntries: [], installedLibraries: libraries, installedLibrariesDerivedBySDK: true,
    contentHubMetadata: { language: null, value: metadata, cacheKeys: [metadataKey, metadataUpdateKey],
      languageSource: 'Source-derived default: Hub client metadata URL has no language parameter; Express dispatcher has no language middleware. Prior trace did not retain browser requests.' } };
  const receipt = { metadataFixtureOnly: true, sourceInterface: 'ContentTypeCache.storage.save/load + ContentTypeInformationRepository.addLocalLibraries + ContentHub.storage/getMetadata',
    ...recipe, fixtureSHA256: sha(JSON.stringify(recipe)), seededAtMs, originalUUID: cache.config.uuid,
    remoteHubAvailabilityAccepted: false, siteRegistrationPerformed: false, controllerOrEditorOverridden: false };
  await cache.storage.save('contentTypeCache', []);
  await cache.storage.save('contentTypeCacheUpdate', seededAtMs);
  await cache.storage.save(metadataKey, JSON.parse(JSON.stringify(metadata)));
  await cache.storage.save(metadataUpdateKey, seededAtMs);
  receipts.set(editor, receipt);
  return verifyAROfflineHubCache(editor);
}
