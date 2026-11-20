import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { parse } from 'acorn';
import { createRequire } from 'node:module';
import { primeAROfflineHubCache, verifyAROfflineHubCache } from './arScavengerOfflineHub.mjs';
const require = createRequire(import.meta.url);
const ContentTypeCache = require('@lumieducation/h5p-server/build/src/ContentTypeCache.js').default;
const ContentHub = require('@lumieducation/h5p-server/build/src/ContentHub.js').default;
const Repository = require('@lumieducation/h5p-server/build/src/ContentTypeInformationRepository.js').default;
const InMemoryStorage = require('@lumieducation/h5p-server/build/src/implementation/InMemoryStorage.js').default;
const descriptor = JSON.parse(await fs.readFile(new URL('../../routes/create/h5p-libs/H5P.ARScavenger-1.4/library.json', import.meta.url)));
const create = () => {
  let networkCalls = 0, localIDCalls = 0;
  const config = { uuid: '', coreApiVersion: { major: 1, minor: 27 }, contentTypeCacheRefreshInterval: 86400000, lrsContentTypes: [],
    contentHubMetadataRefreshInterval: 86400000, contentHubMetadataEndpoint: 'https://hub-api.h5p.org/v1/metadata',
    hubRegistrationEndpoint: 'https://api.h5p.org/v1/sites', hubContentTypesEndpoint: 'https://api.h5p.org/v1/content-types/' };
  const cache = new ContentTypeCache(config, new InMemoryStorage(), () => { localIDCalls++; throw Error('LOCAL_ID_NOT_ALLOWED'); });
  cache.httpClient.post = async () => { networkCalls++; throw Error('NETWORK_NOT_ALLOWED'); };
  const libraryManager = { listInstalledLibraries: async () => ({ 'H5P.ARScavenger': [descriptor] }), libraryFileExists: async () => false };
  const contentHub = new ContentHub(config, cache.storage);
  contentHub.httpClient.get = async () => { networkCalls++; throw Error('NETWORK_NOT_ALLOWED'); };
  const editor = { contentTypeCache: cache, contentHub, libraryManager };
  return { editor, repository: new Repository(cache, libraryManager, config, { checkForGeneralAction: async () => false }),
    counts: () => ({ networkCalls, localIDCalls }) };
};
test('actual SDK empty Hub cache uses installed descriptor entries without registration, transport, or method overrides', async () => {
  const { editor, repository, counts } = create(), get = editor.contentTypeCache.get;
  const receipt = await primeAROfflineHubCache(editor); assert.equal(editor.contentTypeCache.get, get);
  const result = await repository.get({ type: 'author' }, 'en');
  assert.equal(result.outdated, false); assert.equal(result.libraries.length, 1);
  assert.equal(result.libraries[0].machineName, descriptor.machineName); assert.equal(result.libraries[0].installed, true);
  assert.equal(result.libraries[0].canInstall, false); assert.equal(result.libraries[0].majorVersion, descriptor.majorVersion);
  assert.equal(result.libraries[0].minorVersion, descriptor.minorVersion); assert.equal(result.libraries[0].patchVersion, descriptor.patchVersion);
  assert.deepEqual(counts(), { networkCalls: 0, localIDCalls: 0 }); assert.deepEqual(await primeAROfflineHubCache(editor), receipt);
  assert.deepEqual(await editor.contentTypeCache.get('H5P.Uninstalled'), []);
});
test('offline Hub cache refuses preexisting, malformed, expired or subsequently changed cache', async () => {
  await assert.rejects(primeAROfflineHubCache({}), /INTERFACE/);
  const first = create(); await first.editor.contentTypeCache.storage.save('contentTypeCache', []);
  await assert.rejects(primeAROfflineHubCache(first.editor), /NONEMPTY_CACHE/);
  const second = create(); await assert.rejects(primeAROfflineHubCache(second.editor, { now: () => 1 }), /CACHE_CHANGED/);
  const third = create(); await primeAROfflineHubCache(third.editor);
  await third.editor.contentTypeCache.storage.save('contentTypeCache', [{ machineName: 'H5P.Uninstalled' }]);
  await assert.rejects(verifyAROfflineHubCache(third.editor), /CACHE_CHANGED/);
  assert.deepEqual(third.counts(), { networkCalls: 0, localIDCalls: 0 });
});
test('actual SDK ContentHub default metadata cache is separately fresh and does not perform HTTP or invent language fallback', async () => {
  const { editor, counts } = create(), get = editor.contentHub.getMetadata;
  await primeAROfflineHubCache(editor);
  assert.equal(editor.contentHub.getMetadata, get);
  assert.deepEqual(await editor.contentHub.getMetadata(), { levels: [], languages: [], licenses: [], disciplines: [] });
  assert.equal(await editor.contentHub.storage.load('contentHubMetadata-en'), undefined);
  assert.equal(await editor.contentHub.storage.load('contentHubMetadataUpdate-en'), undefined);
  assert.deepEqual(counts(), { networkCalls: 0, localIDCalls: 0 });
  await editor.contentHub.storage.save('contentHubMetadata', { levels: ['changed'], languages: [], licenses: [], disciplines: [] });
  await assert.rejects(verifyAROfflineHubCache(editor), /METADATA_CHANGED/);
  assert.deepEqual(counts(), { networkCalls: 0, localIDCalls: 0 });
});
test('actual vendored Hub client initializes all metadata promises from the explicit SDK cache shape', async () => {
  const { editor, repository, counts } = create(); await primeAROfflineHubCache(editor);
  const data = await editor.contentHub.getMetadata(), installed = await repository.get({ type: 'author' }, 'en');
  const source = await fs.readFile(new URL('../../routes/create/h5p-editor-core/scripts/h5p-hub-client.js', import.meta.url), 'utf8');
  const classes = [];
  const visit = node => { if (!node || typeof node !== 'object') return;
    if (node.type === 'ClassDeclaration' && node.id?.name === 'we') classes.push(node);
    for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(visit); else if (value?.type) visit(value);
  };
  visit(parse(source, { ecmaVersion: 'latest' })); assert.equal(classes.length, 1);
  const actualClass = source.slice(classes[0].start, classes[0].end), requests = [];
  const run = metadata => {
    const sandbox = { M: function (url) { requests.push(url); return Promise.resolve({ success: true, data: metadata }); } };
    vm.runInNewContext(actualClass + '; globalThis.actualHub = we;', sandbox, { timeout: 200 });
    sandbox.actualHub.init({ language: 'en' }, '/explicit-offline-metadata', installed);
    return Promise.all(['levels', 'languages', 'licenses', 'disciplines', 'flatDisciplines'].map(name => sandbox.actualHub[name]));
  };
  assert.equal(JSON.stringify(await run(data)), '[[],[],[],[],[]]');
  await assert.rejects(run({}), /Unable to load/);
  assert.deepEqual(requests, ['/explicit-offline-metadata', '/explicit-offline-metadata']);
  assert.deepEqual(counts(), { networkCalls: 0, localIDCalls: 0 });
});
