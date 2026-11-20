import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { afterEach, expect, jest, test } from '@jest/globals';
import { parseBatch20NamespaceArgs, buildBatch20Baseline, validateBatch20Baseline, assertBatch20NamespaceSnapshot,
  validateBatch20BrowserReceipt, validateBatch20LiveReceipt, collectBatch20Receipts,
  runBatch20Baseline, runBatch20NamespaceAudit, batch20LiveNamespace } from '../../../../scripts/h5p-batch20-namespace-audit.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const collections = Array.from({ length: 54 }, (_, index) => `unrelated-preexisting-${index}`), databases = ['admin', 'local', 'existing-course'];
const baseline = { batch: 19, readOnly: true, freshProbe: true, collectionCount: 54, databaseCount: 3,
  collectionNameHashes: collections.map(hash), databaseNameHashes: databases.map(hash), twoCollectionSnapshotsIdentical: true,
  apiPortClosed: true, frontendPortClosed: true };
const ports = { api: 'closed', frontend: 'closed' };
const build = overrides => buildBatch20Baseline({ baseline, collectionsBefore: collections, collectionsAfter: [...collections].reverse(), databases, ports, ...overrides });
const runId = 'a'.repeat(32), directory = `h5p-live-collage-${runId}`;
const live = { runId, syntheticOnly: true, namespace: `create_live_collage_${runId}`, collection: `create-live-collage-${runId}`,
  allocatedRoot: path.join(os.tmpdir(), `create-live-collage-${runId}-abcDEF`), plan: { batch: 20, type: 'collage', syntheticOnly: true } };
const browser = { runId: '1234abcd', databaseName: 'tlef-create-e2e-1234abcd', collectionName: 'create-e2e-materials-1234abcd', storageRoot: path.join(os.tmpdir(), 'create-e2e-h5p-abcDEF') };
const roots = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))); });

test.each([[], ['--plan'], ['--baseline-only'], ['--execute']].map(args => [args]))('accepts exactly one explicit audit mode: %j', args => {
  expect(parseBatch20NamespaceArgs(args).mode).toBe(args[0] || '--plan');
});
test.each([['--execute', '--baseline-only'], ['--plan', '--plan'], ['--delete'], ['../outside'], ['--output=anything']].map(args => [args]))('refuses unrecognized or conflicting args before any connection: %j', args => {
  expect(() => parseBatch20NamespaceArgs(args)).toThrow('UNKNOWN_ARGUMENT');
});
test('actual CLI defaults to plan without network, environment-file loading or provider execution', () => {
  const command = new URL('../../../../scripts/h5p-batch20-namespace-audit.mjs',import.meta.url).pathname;
  const result = spawnSync(process.execPath, [command], { encoding: 'utf8', env: { PATH: process.env.PATH, QDRANT_URL: 'not-a-url', MONGODB_URI: 'forbidden' } });
  expect(result.status).toBe(0); const value = JSON.parse(result.stdout);
  expect(value).toMatchObject({ batch: 20, readOnly: true, defaultMode: 'plan-only', removesResources: false, planReadsEnvironmentFile: false });
  expect(result.stdout).not.toContain('forbidden'); expect(result.stderr).toBe('');
});
test('fresh baseline exactly matches the actual bounded-provider preflight contract', () => {
  const value = build(); expect(validateBatch20Baseline(value)).toBe(value);
  expect(value).toMatchObject({ batch: 20, freshProbe: true, baselineNameHashesUnchanged: true, deletedResources: false, recordChecksumClaimed: false });
});
test.each([
  { collectionsAfter: [...collections.slice(1), 'same-count-foreign'] },
  { collectionsBefore: collections.slice(1) },
  { databases: ['admin', 'local', 'same-count-foreign'] },
  { ports: { api: 'open', frontend: 'closed' } },
  { ports: { api: 'closed', frontend: 'unknown' } },
  { baseline: { ...baseline, batch: 15 } },
  { baseline: { ...baseline, freshProbe: false } }
])('refuses baseline drift or a non-closed port: %j', change => { expect(() => build(change)).toThrow(); });
test('refuses duplicate namespace names and duplicate hash evidence', () => {
  expect(() => assertBatch20NamespaceSnapshot([...collections.slice(1), collections[1]], baseline.collectionNameHashes, 'VECTOR')).toThrow('INVALID_NAMESPACE_NAMES');
  expect(() => validateBatch20Baseline({ ...build(), collectionNameHashes: Array(54).fill(hash('one')) })).toThrow('INVALID_BATCH20_BASELINE');
});
test('accepts only the new exact live allocation type, synthetic sentinel scope and temporary path', () => {
  expect(validateBatch20LiveReceipt(live, directory)).toMatchObject({ kind: 'live', runId, databaseName: live.namespace, allocatedRoot: live.allocatedRoot });
  expect(validateBatch20BrowserReceipt(browser)).toMatchObject({ kind: 'browser', runId: browser.runId });
});
test.each([
  { syntheticOnly: false }, { namespace: 'tlef-create' }, { collection: 'quiz-materials' },
  { namespace: `create_live_find_hotspot_${runId}` }, { plan: { batch: 19, type: 'collage', syntheticOnly: true } },
  { plan: { batch: 20, type: 'memory-game', syntheticOnly: true } },
  { allocatedRoot: path.join(os.tmpdir(), 'create-live-collage-wrong-abcDEF') },
  { allocatedRoot: `/outside/create-live-collage-${runId}-abcDEF` }
])('refuses forged or cross-batch live receipt binding: %j', change => {
  expect(() => validateBatch20LiveReceipt({ ...live, ...change }, directory)).toThrow('INVALID_BATCH20_LIVE_RECEIPT');
});
test('refuses another batch/run directory and malformed browser allocation before service access', () => {
  expect(() => validateBatch20LiveReceipt(live, `h5p-live-image-pair-${runId}`)).toThrow('INVALID_BATCH20_LIVE_RECEIPT');
  expect(() => validateBatch20BrowserReceipt({ ...browser, storageRoot: '/tmp/outside/name' })).toThrow('INVALID_BATCH20_BROWSER_RECEIPT');
  expect(() => validateBatch20BrowserReceipt({ ...browser, runId: 12345678, databaseName: 'tlef-create-e2e-12345678', collectionName: 'create-e2e-materials-12345678' })).toThrow('INVALID_BATCH20_BROWSER_RECEIPT');
  expect(() => validateBatch20BrowserReceipt({ ...browser, storageRoot: path.relative(process.cwd(), browser.storageRoot) })).toThrow('INVALID_BATCH20_BROWSER_RECEIPT');
  expect(() => validateBatch20LiveReceipt({ ...live, allocatedRoot: path.relative(process.cwd(), live.allocatedRoot) }, directory)).toThrow('INVALID_BATCH20_LIVE_RECEIPT');
});
test('discovers only Batch20 folder receipts and current Collage live prefixes; ignores earlier accepted batches', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'create-b20-audit-test-')); roots.push(root);
  for (const folder of ['output/h5p-ai-batch20/browser-first-2026-10-15', 'output/h5p-ai-batch19/browser-fourth-2026-10-15', `output/${directory}`, `output/h5p-live-image-pair-${runId}`]) await fs.mkdir(path.join(root, folder), { recursive: true });
  await fs.writeFile(path.join(root, 'output/h5p-ai-batch20/browser-first-2026-10-15/isolation.json'), JSON.stringify({ ...browser, cleanup: { success: true } }));
  await fs.writeFile(path.join(root, `output/${directory}/allocation-receipt.json`), JSON.stringify({ ...live, cleanup: { success: true } }));
  const values = await collectBatch20Receipts({ projectRoot: root }); expect(values).toHaveLength(2);
  expect(values.map(value => value.kind).sort()).toEqual(['browser', 'live']);
  expect(values.every(value => value.cleanup === undefined)).toBe(true);
});

async function sandbox() {
  const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'create-b20-audit-isolated-')); roots.push(projectRoot);
  const temporaryDirectory = path.join(projectRoot, 'temporary');
  await fs.mkdir(temporaryDirectory);
  const browserDirectory = path.join(projectRoot, 'output/h5p-ai-batch20/browser-first-2026-10-15');
  const liveDirectory = path.join(projectRoot, 'output', directory);
  await fs.mkdir(browserDirectory, { recursive: true }); await fs.mkdir(liveDirectory);
  const browserReceipt = { ...browser, storageRoot: path.join(temporaryDirectory, 'create-e2e-h5p-abcDEF'), cleanup: { success: true } };
  const liveReceipt = { ...live, allocatedRoot: path.join(temporaryDirectory, `create-live-collage-${runId}-abcDEF`), cleanup: { success: true } };
  await fs.writeFile(path.join(browserDirectory, 'isolation.json'), JSON.stringify(browserReceipt));
  await fs.writeFile(path.join(liveDirectory, 'allocation-receipt.json'), JSON.stringify(liveReceipt));
  await fs.mkdir(path.join(projectRoot, 'output/h5p-ai-batch19'));
  await fs.writeFile(path.join(projectRoot, 'output/h5p-ai-batch19/service-baseline-current.json'), JSON.stringify(baseline));
  await fs.writeFile(path.join(projectRoot, 'output/h5p-ai-batch20/service-baseline-current.json'), JSON.stringify(build()));
  const observers = { collections: jest.fn(async () => [...collections]), databases: jest.fn(async () => [...databases]),
    get: jest.fn(async () => ({ ok: false, status: 404 })) };
  const observePort = jest.fn(async () => 'closed');
  return { projectRoot, temporaryDirectory, browserDirectory, liveDirectory, browserReceipt, liveReceipt, observers, observePort };
}

test('real audit logic uses injected read-only observations, double snapshots and closed ports, with no cleanup claims or checksum assertions', async () => {
  const f = await sandbox();
  const report = await runBatch20NamespaceAudit(f);
  expect(report).toMatchObject({ batch: 20, success: true, readOnly: true, collectionCount: 54, databaseCount: 3,
    cleanupClaimedFlagsUsedAsProof: false, deletedResources: false, recordChecksumClaimed: false });
  expect(report.namespaces).toHaveLength(2);
  expect(report.namespaces.every(row => row.databaseAbsent && row.collectionAbsent && row.collectionDescriptorAbsent && row.allocatedTemporaryRootAbsent)).toBe(true);
  expect(f.observers.collections).toHaveBeenCalledTimes(2); expect(f.observers.databases).toHaveBeenCalledTimes(2);
  expect(f.observers.get.mock.calls.map(([url]) => url).sort()).toEqual([
    '/collections/create-e2e-materials-1234abcd', `/collections/create-live-collage-${runId}`
  ].sort());
  expect(f.observePort.mock.calls.flat().sort()).toEqual([8051, 8092]);
  expect(JSON.parse(await fs.readFile(path.join(f.browserDirectory, 'isolation.json'), 'utf8'))).toEqual(f.browserReceipt);
  expect(JSON.parse(await fs.readFile(path.join(f.liveDirectory, 'allocation-receipt.json'), 'utf8'))).toEqual(f.liveReceipt);
});

test('actual baseline logic reads frozen B19 and builds B20 through only injected local read observations', async () => {
  const f = await sandbox(), result = await runBatch20Baseline(f);
  expect(validateBatch20Baseline(result)).toBe(result);
  expect(result.sourceBaseline).toBe('output/h5p-ai-batch19/service-baseline-current.json');
  expect(f.observers.collections).toHaveBeenCalledTimes(2);
  expect(f.observers.databases).toHaveBeenCalledTimes(1); expect(f.observers.get).not.toHaveBeenCalled();
});

test('cleanup-reported success never hides a still-present exact allocation or neighboring live temp root', async () => {
  const f = await sandbox();
  await fs.mkdir(f.liveReceipt.allocatedRoot);
  await fs.writeFile(path.join(f.liveReceipt.allocatedRoot, '_liveqa_owner.json'), JSON.stringify({ runId, namespace: live.namespace,
    collection: live.collection, type: 'collage', syntheticOnly: true }));
  await fs.mkdir(path.join(f.temporaryDirectory, `create-live-collage-${runId}-ABC123`));
  const report = await runBatch20NamespaceAudit(f), own = report.namespaces.find(row => row.kind === 'live');
  expect(report.success).toBe(false); expect(own.allocatedTemporaryRootAbsent).toBe(false);
  expect(own.allocationSentinel).toBe('matches exact live allocation'); expect(own.additionalAllocatedRootCount).toBe(2);
  expect(await fs.readFile(path.join(f.liveReceipt.allocatedRoot, '_liveqa_owner.json'), 'utf8')).toContain(runId);
});

test.each(['open', 'unknown'])('a currently %s application port prevents audit success', async state => {
  const f = await sandbox(); f.observePort.mockResolvedValue(state);
  expect((await runBatch20NamespaceAudit(f)).success).toBe(false);
});

test('same-count later database drift remains fatal; descriptor failures are not mistaken for namespace absence', async () => {
  const f = await sandbox();
  f.observers.databases.mockResolvedValueOnce(databases).mockResolvedValueOnce(['admin', 'local', 'foreign']);
  await expect(runBatch20NamespaceAudit(f)).rejects.toThrow('DATABASE_BASELINE_SNAPSHOT_CHANGED');
  f.observers.databases.mockResolvedValue(databases); f.observers.get.mockResolvedValue({ ok: false, status: 500 });
  await expect(runBatch20NamespaceAudit(f)).rejects.toThrow('COLLECTION_DESCRIPTOR_UNAVAILABLE');
});

test.each(['receipt-file', 'browser-directory', 'live-directory', 'allocated-root'])('rejects a symlink %s before any observer is called', async kind => {
  const f = await sandbox(), outside = path.join(f.projectRoot, 'outside'); await fs.mkdir(outside);
  if (kind === 'receipt-file') {
    const target = path.join(outside, 'foreign.json'); await fs.writeFile(target, JSON.stringify(f.browserReceipt));
    const receiptPath = path.join(f.browserDirectory, 'isolation.json'); await fs.unlink(receiptPath); await fs.symlink(target, receiptPath);
  } else if (kind === 'browser-directory' || kind === 'live-directory') {
    const dir = kind === 'browser-directory' ? f.browserDirectory : f.liveDirectory;
    await fs.rm(dir, { recursive: true }); await fs.symlink(outside, dir);
  } else await fs.symlink(outside, f.liveReceipt.allocatedRoot);
  await expect(runBatch20NamespaceAudit(f)).rejects.toThrow(/REGULAR_/);
  expect(f.observers.collections).not.toHaveBeenCalled(); expect(f.observers.databases).not.toHaveBeenCalled();
  expect(f.observers.get).not.toHaveBeenCalled(); expect(f.observePort).not.toHaveBeenCalled();
});

test.each(['missing', 'foreign', 'malformed-live-folder', 'conflicting-run'])('refuses %s receipt coverage before service access', async kind => {
  const f = await sandbox();
  if (kind === 'missing') await fs.unlink(path.join(f.browserDirectory, 'isolation.json'));
  if (kind === 'foreign') await fs.writeFile(path.join(f.liveDirectory, 'allocation-receipt.json'), JSON.stringify({ ...f.liveReceipt, namespace: 'tlef-create' }));
  if (kind === 'malformed-live-folder') await fs.mkdir(path.join(f.projectRoot, 'output/h5p-live-collage-not-a-run'));
  if (kind === 'conflicting-run') {
    const folder = path.join(f.projectRoot, 'output/h5p-ai-batch20/browser-failed-2026-10-15'); await fs.mkdir(folder);
    await fs.writeFile(path.join(folder, 'isolation.json'), JSON.stringify({ ...f.browserReceipt,
      storageRoot: path.join(f.temporaryDirectory, 'create-e2e-h5p-abc123') }));
  }
  await expect(runBatch20NamespaceAudit(f)).rejects.toThrow();
  expect(f.observers.collections).not.toHaveBeenCalled(); expect(f.observePort).not.toHaveBeenCalled();
});

test('identical receipts in failed and later run folders deduplicate without dropping either scope', async () => {
  const f = await sandbox(), folder = path.join(f.projectRoot, 'output/h5p-ai-batch20/browser-failed-2026-10-15'); await fs.mkdir(folder);
  await fs.writeFile(path.join(folder, 'isolation.json'), JSON.stringify(f.browserReceipt));
  const values = await collectBatch20Receipts(f);
  expect(values).toHaveLength(2);
  expect(values.find(value => value.kind === 'browser').receiptPaths).toHaveLength(2);
  expect(values.find(value => value.kind === 'browser').receiptPaths).toEqual(expect.arrayContaining([
    'output/h5p-ai-batch20/browser-first-2026-10-15/isolation.json',
    'output/h5p-ai-batch20/browser-failed-2026-10-15/isolation.json'
  ]));
});

const sliderIdentity=batch20LiveNamespace('image-slider',runId);
const sliderLive={runId,syntheticOnly:true,namespace:sliderIdentity.databaseName,collection:sliderIdentity.collectionName,
  allocatedRoot:path.join(os.tmpdir(),sliderIdentity.temporaryPrefix+'abcDEF'),plan:{batch:20,type:'image-slider',syntheticOnly:true}};
test('Image Slider positive uses exact independent type-specific namespace without requiring a fabricated top-level type',()=>{
  expect(batch20LiveNamespace('collage',runId)).toMatchObject({directory,databaseName:live.namespace,collectionName:live.collection});
  expect(validateBatch20LiveReceipt(sliderLive,sliderIdentity.directory)).toMatchObject({kind:'live',type:'image-slider',databaseName:'create_live_image_slider_'+runId,collectionName:'create-live-image-slider-'+runId});
  expect(validateBatch20LiveReceipt({...sliderLive,type:'image-slider'},sliderIdentity.directory).type).toBe('image-slider');
  expect(Buffer.byteLength(sliderIdentity.databaseName,'utf8')).toBeLessThanOrEqual(63);
});
test.each([
  {plan:{batch:20,type:'collage',syntheticOnly:true}},
  {namespace:live.namespace},{collection:live.collection},{allocatedRoot:live.allocatedRoot},{type:'collage'},
  {plan:{batch:19,type:'image-slider',syntheticOnly:true}}
])('cross-type or wrong-batch Slider binding remains fatal before service access: %j',change=>{
  expect(()=>validateBatch20LiveReceipt({...sliderLive,...change},sliderIdentity.directory)).toThrow('INVALID_BATCH20_LIVE_RECEIPT');
});
test('same UUID cannot make the directory and receipt types interchangeable',()=>{
  expect(()=>validateBatch20LiveReceipt(sliderLive,directory)).toThrow('INVALID_BATCH20_LIVE_RECEIPT');
  expect(()=>validateBatch20LiveReceipt(live,sliderIdentity.directory)).toThrow('INVALID_BATCH20_LIVE_RECEIPT');
});
test.each(['__proto__','constructor','interactive-video',null,[],{}])('namespace helper rejects all nonexact type authorities: %j',type=>{
  expect(()=>batch20LiveNamespace(type,runId)).toThrow('INVALID_BATCH20_LIVE_IDENTITY');
});
test('both live types using a coincident UUID are separate exact allocations; earlier IV receipt directories are ignored',async()=>{
  const f=await sandbox(),sliderDirectory=path.join(f.projectRoot,'output',sliderIdentity.directory),oldDirectory=path.join(f.projectRoot,'output','h5p-live-interactive-video-'+runId);
  await fs.mkdir(sliderDirectory);await fs.mkdir(oldDirectory);
  await fs.writeFile(path.join(sliderDirectory,'allocation-receipt.json'),JSON.stringify({...sliderLive,allocatedRoot:path.join(f.temporaryDirectory,sliderIdentity.temporaryPrefix+'abcDEF')}));
  const receipts=await collectBatch20Receipts(f);expect(receipts).toHaveLength(3);expect(receipts.filter(x=>x.kind==='live').map(x=>x.type).sort()).toEqual(['collage','image-slider']);
  expect((await runBatch20NamespaceAudit(f)).success).toBe(true);expect(f.observers.get.mock.calls.map(([url])=>url)).toContain('/collections/'+sliderIdentity.collectionName);
});
test.each(['image-slider','collage'])('a residual temp sentinel must match its actual %s receipt type',async type=>{
  const f=await sandbox();
  if(type==='image-slider'){
    const sliderDirectory=path.join(f.projectRoot,'output',sliderIdentity.directory);await fs.mkdir(sliderDirectory);
    const owned={...sliderLive,allocatedRoot:path.join(f.temporaryDirectory,sliderIdentity.temporaryPrefix+'abcDEF')};
    await fs.writeFile(path.join(sliderDirectory,'allocation-receipt.json'),JSON.stringify(owned));await fs.mkdir(owned.allocatedRoot);
    await fs.writeFile(path.join(owned.allocatedRoot,'_liveqa_owner.json'),JSON.stringify({type:'collage',runId,namespace:owned.namespace,collection:owned.collection,syntheticOnly:true}));
  }else{
    await fs.mkdir(f.liveReceipt.allocatedRoot);await fs.writeFile(path.join(f.liveReceipt.allocatedRoot,'_liveqa_owner.json'),JSON.stringify({type:'image-slider',runId,namespace:live.namespace,collection:live.collection,syntheticOnly:true}));
  }
  const report=await runBatch20NamespaceAudit(f),row=report.namespaces.find(x=>x.kind==='live'&&x.type===type);expect(report.success).toBe(false);expect(row.allocationSentinel).toBe('mismatch');expect(row.allocatedTemporaryRootAbsent).toBe(false);
});
test('actual Slider leftover sentinel matches only its exact type while residual root still fails absence',async()=>{
  const f=await sandbox(),sliderDirectory=path.join(f.projectRoot,'output',sliderIdentity.directory),allocatedRoot=path.join(f.temporaryDirectory,sliderIdentity.temporaryPrefix+'abcDEF');await fs.mkdir(sliderDirectory);await fs.mkdir(allocatedRoot);
  await fs.writeFile(path.join(sliderDirectory,'allocation-receipt.json'),JSON.stringify({...sliderLive,allocatedRoot}));
  await fs.writeFile(path.join(allocatedRoot,'_liveqa_owner.json'),JSON.stringify({type:'image-slider',runId,namespace:sliderLive.namespace,collection:sliderLive.collection,syntheticOnly:true}));
  const report=await runBatch20NamespaceAudit(f),row=report.namespaces.find(x=>x.type==='image-slider');expect(report.success).toBe(false);expect(row.allocationSentinel).toBe('matches exact live allocation');expect(row.additionalAllocatedRootCount).toBe(1);
});
