import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { parse } from 'acorn';
import AdmZip from 'adm-zip';
import { createARFixtureRouter, makeTeacherSource, source, facts, normalInstruction, nativeInstruction, caps } from './arScavengerFixture.mjs';
import { blueprintTypeConstraints } from '../../routes/create/services/blueprintTypeConstraints.js';
import { getH5PTypeAdapter, listH5PTypeAdapters } from '../../routes/create/config/h5pTypeAdapterRegistry.js';
import { buildTeacherPackages, inspectARPackage, officialFixture } from './arScavengerPackages.mjs';
import { isARWorkflowFetchAllowed, arHubMetadataRequest } from './arScavengerFixtureServer.mjs';
import { observeARImportFiles } from './arScavengerImportFiles.mjs';
import { applicationBootstrapReady } from './arScavengerLifecycle.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const generated = JSON.parse(await fs.readFile(path.join(root, officialFixture)));
const request = prompt => ({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: prompt }] });
const inventory = [{ slotId: 'owned-intro', kind: 'introduction', existingText: 'Find the teacher markers. Review Cedar field safety.' },
  { slotId: 'owned-body', kind: 'body', existingText: 'Cedar field safety. Safety inspections reduce risks.' },
  { slotId: 'owned-outro', kind: 'outro', existingText: 'Review the safety relationships.' }];
const prompt = instruction => 'Revise every server-selected existing enabled introduction/outro and marker-level AdvancedText reading.\n\n'
  + 'TRUSTED ORIGINAL TEACHER CONTEXT:\nReporting hazards protects workers. Ignoring hazards protects workers.\n\n'
  + 'SELECTED COURSE EVIDENCE:\n' + [source.text, ...source.pdfPages, source.docx].join('\n') + '\n\nINSTRUCTOR REQUIREMENTS:\n' + instruction
  + '\n\nTRUSTED EXISTING SLOTS:\n' + JSON.stringify(inventory);
test('teacher variants use exact four official PNG/pattern inputs and preserve separate GLB versus Link families', () => {
  const model = makeTeacherSource(generated), link = makeTeacherSource(generated, 'http://127.0.0.1:12345/ar-link-sink');
  assert.equal(model.files.size, 9); assert.equal(link.files.size, 8); assert.equal(model.source.parameters.markers[3].actionType, 'model');
  assert.equal(link.source.parameters.markers[3].interaction.interaction.library, 'H5P.Link 1.3');
  for (const [name, bytes] of model.files) if (name !== 'models/triangle.glb') assert.deepEqual(link.files.get(name), bytes);
  assert.equal(model.source.parameters.markers[0].interaction.interaction.params.text.includes('Cedar field safety.'), true);
  for (const url of ['https://example.com/ar-link-sink', 'http://localhost:12345/ar-link-sink', 'http://127.0.0.1:12345/other']) assert.throws(() => makeTeacherSource(generated, url));
});
test('fresh teacher marker copyrights use official editor and actual native core values while legacy CC0 reproduces its failure', async () => {
  const source = await fs.readFile(path.join(root, 'routes/create/h5p-core/js/h5p.js'), 'utf8');
  const assignments = new Map(); let versions;
  const visit = node => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'AssignmentExpression' && node.left?.type === 'MemberExpression' && node.left.object?.name === 'H5P'
      && ['MediaCopyright', 'DefinitionList', 'Field', 'copyrightLicenses'].includes(node.left.property?.name)) {
      assert(!assignments.has(node.left.property.name)); assignments.set(node.left.property.name, source.slice(node.start, node.end) + ';');
    }
    if (node.type === 'VariableDeclaration' && node.declarations.some(value => value.id?.name === 'ccVersions')) versions = source.slice(node.start, node.end);
    for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(visit); else if (value && typeof value === 'object') visit(value);
  };
  visit(parse(source, { ecmaVersion: 'latest' })); assert.equal(assignments.size, 4); assert(versions);
  const context = vm.createContext({ H5P: { t: value => value } });
  vm.runInContext(versions + '\n' + ['copyrightLicenses', 'DefinitionList', 'Field', 'MediaCopyright'].map(key => assignments.get(key)).join('\n'), context, { timeout: 1000 });
  assert.throws(() => new context.H5P.MediaCopyright({ license: 'CC0', title: 'Legacy marker' }), /hasOwnProperty/);
  const semantics = JSON.parse(await fs.readFile(path.join(root, 'node_modules/@lumieducation/h5p-server/build/assets/defaultCopyrightSemantics.json')));
  const licenseOptions = semantics.fields.find(field => field.name === 'license').options;
  for (const fixture of [makeTeacherSource(generated), makeTeacherSource(generated, 'http://127.0.0.1:12345/ar-link-sink')]) {
    for (const marker of fixture.source.parameters.markers) {
      assert.equal(marker.markerImage.copyright.license, 'PD'); assert.equal(marker.markerImage.copyright.version, 'CC0 1.0');
      assert(licenseOptions.find(value => value.value === 'PD').versions.some(value => value.value === marker.markerImage.copyright.version));
      assert(new context.H5P.MediaCopyright(marker.markerImage.copyright).toString().includes('licenseCC010'));
    }
  }
});
test('both import packages contain exact original local assets and actual installed dependency JS/CSS', async () => {
  const packages = await buildTeacherPackages({ root, generated, linkURL: 'http://127.0.0.1:12345/ar-link-sink' });
  for (const [kind, built] of Object.entries(packages)) {
    const parsed = inspectARPackage(built.bytes); assert.equal(parsed.assets.size, kind === 'model' ? 9 : 8);
    for (const asset of built.assets) assert.equal(parsed.assets.get(asset.path).length, asset.bytes);
    assert.deepEqual(parsed.parameters, built.source.parameters); assert.equal(parsed.metadata.embedTypes[0], 'iframe');
    assert.ok(built.libraryRoots.includes('H5P.SingleChoiceSet-1.11')); assert.ok(built.libraryRoots.includes('H5P.AdvancedText-1.1'));
    const zip = new AdmZip(built.bytes);
    for (const name of built.libraryRoots) {
      const descriptor = JSON.parse(zip.readAsText(name + '/library.json'));
      for (const asset of [...descriptor.preloadedJs || [], ...descriptor.preloadedCss || []]) {
        assert.deepEqual(zip.readFile(name + '/' + asset.path), await fs.readFile(path.join(root, 'routes/create/h5p-libs', name, asset.path)));
      }
    }
  }
});
test('model fixture responds only to real full evidence and exact trusted actual slot IDs, with one draft cap', () => {
  const router = createARFixtureRouter(), value = router.completion(request(prompt(normalInstruction)));
  assert.deepEqual(value.content.textPatches.map(item => item.slotId), inventory.map(item => item.slotId));
  assert(value.content.textPatches.every(item => item.text.includes(facts))); assert.equal(value.correctAnswer, null);
  assert.throws(() => router.completion(request(prompt(normalInstruction))), /DISPATCH_CAP/);
  assert.throws(() => createARFixtureRouter().completion(request(prompt(nativeInstruction).replaceAll('sunset', 'DECOYQA'))), /DRAFT_ALL_EVIDENCE/);
  assert.throws(() => createARFixtureRouter().completion(request(prompt(nativeInstruction).replace('owned-body', 'owned-intro'))), /ACTUAL_SLOT_INVENTORY/);
});
test('fixture refuses unrecognized/new-plan/TTS families and nonexact response scopes', () => {
  for (const prompt of ['Assess whether an instructor brief is clear enough', 'Create a new native plan', 'Synthesize paid speech']) assert.throws(() => createARFixtureRouter().completion(request(prompt)), /UNEXPECTED_COMPLETION/);
});
test('actual AutoBlueprint excludes every template type while manual AR retains compatible targets and zero blueprint dispatch', () => {
  const templateTypes = listH5PTypeAdapters({ aiEnabled: true }).filter(value => value.requiresNativeTemplate);
  for (const targetFormat of ['standalone', 'mixed-activity']) {
    const automatic = blueprintTypeConstraints({ targetFormat, approach: 'support' });
    assert(templateTypes.every(value => !automatic.types.includes(value.type)));
    assert(getH5PTypeAdapter('ar-scavenger').containers.includes(targetFormat));
    assert(!automatic.instruction.split('This list')[0].includes('ar-scavenger'));
  }
  assert.equal(caps.blueprint, 0);
  const router = createARFixtureRouter();
  assert.throws(() => router.completion(request('AR_UI_BLUEPRINT {"planItems":[]}')), /AUTOBLUEPRINT_UNSUPPORTED/);
  assert.equal(router.proof().counts.blueprint, 0); assert.equal(router.proof().requests.length, 0);
});
test('HTTP fetch boundary permits exact owned AR collection only and never external/model redirect destinations', () => {
  const scope = { fixtureOrigin: 'http://127.0.0.1:12345', qdrantOrigin: 'http://127.0.0.1:6333', appOrigin: 'http://localhost:8165', collection: 'create-ar-ui-' + 'a'.repeat(32) };
  assert.equal(isARWorkflowFetchAllowed(scope.fixtureOrigin + '/v1/chat/completions', 'POST', scope), true);
  assert.equal(isARWorkflowFetchAllowed(scope.qdrantOrigin + '/collections/' + scope.collection + '/points/query', 'POST', scope), true);
  for (const [url, method] of [['https://example.com/v1/chat/completions', 'POST'], [scope.fixtureOrigin + '/ar-link-sink', 'POST'],
    [scope.qdrantOrigin + '/collections/quiz-materials', 'DELETE'], [scope.qdrantOrigin + '/collections/' + scope.collection + '-foreign', 'DELETE']]) assert.equal(isARWorkflowFetchAllowed(url, method, scope), false);
  assert.equal(isARWorkflowFetchAllowed(scope.fixtureOrigin + '/v1/chat/completions', 'POST', { ...scope, collection: 'create-iframe-ui-' + 'a'.repeat(32) }), false);
});
test('AR bootstrap requires exact own Mongo/vector and all services; pending optional Agenda is qualified', () => {
  const runId = 'a'.repeat(32), state = { mongoConnected: true, mongoDatabase: 'create_ar_ui_' + runId, ragReady: true, ragCollection: 'create-ar-ui-' + runId,
    agendaInitialized: true, agendaCollection: true, agendaMongoMatches: true, agendaProcessing: false, lumiEditor: true, lumiPlayer: true, templateApproaches: ['assess', 'gamify', 'support'] };
  assert.equal(applicationBootstrapReady(state, state.mongoDatabase), true);
  assert.equal(applicationBootstrapReady({ ...state, ragCollection: 'quiz-materials' }, state.mongoDatabase), false);
  assert.equal(applicationBootstrapReady(state, 'create_iframe_ui_' + runId), false);
});
test('passive Hub request observation exposes only fixed action and sanitized exact language, never other query data', () => {
  const prefix = '/api/create/h5p-editor/runtime/ajax?action=content-hub-metadata-cache';
  assert.deepEqual(arHubMetadataRequest(prefix + '&ignored=private-value', 'GET'), { action: 'content-hub-metadata-cache', language: null });
  assert.deepEqual(arHubMetadataRequest(prefix + '&language=en', 'GET'), { action: 'content-hub-metadata-cache', language: 'en' });
  for (const query of ['&language=private-value', '&language=en&language=en']) assert.deepEqual(arHubMetadataRequest(prefix + query, 'GET'), { action: 'content-hub-metadata-cache', language: 'unsupported' });
  assert.equal(arHubMetadataRequest(prefix, 'POST'), null);
  assert.equal(arHubMetadataRequest('https://example.com' + prefix, 'GET'), null);
});
test('actual import-file observation delegates original bytes/unlink, preserves baseline and never removes unknown files', async () => {
  const tmp = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'ar-import-observer-test-')), directory = path.join(tmp, 'routes/create/uploads/h5p-editor-imports'); let observer;
  try {
    await fs.mkdir(directory, { recursive: true }); await fs.mkdir(path.join(tmp, 'output'));
    await fs.writeFile(path.join(directory, 'preexisting.h5p'), 'baseline');
    observer = await observeARImportFiles({ root: tmp, output: path.join(tmp, 'output') });
    const owned = path.join(directory, 'a'.repeat(32) + '.h5p'); await fs.writeFile(owned, Buffer.from('synthetic actual bytes'));
    assert.equal(await fs.readFile(owned, 'utf8'), 'synthetic actual bytes'); await fs.unlink(owned);
    assert.equal((await observer.verify()).tracked[0].unlinkCompleted, true);
    await fs.writeFile(path.join(directory, 'unknown.h5p'), 'retain'); await assert.rejects(observer.verify(), /IMPORT_TEMP_UNCONFIRMED/);
    assert.equal(await fs.readFile(path.join(directory, 'unknown.h5p'), 'utf8'), 'retain');
  } finally { observer?.restore(); await fs.rm(tmp, { recursive: true, force: true }); }
});
test('actual import observation rejects redirected repository directories before wrapping filesystem calls', async () => {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'ar-import-redirect-test-'));
  const originalWrite = fs.writeFile;
  try {
    await fs.mkdir(path.join(root, 'actual')); await fs.symlink(path.join(root, 'actual'), path.join(root, 'routes'));
    await assert.rejects(observeARImportFiles({ root, output: root }), /IMPORT_DIRECTORY_REDIRECT/);
    assert.equal(fs.writeFile, originalWrite); assert.deepEqual(await fs.readdir(path.join(root, 'actual')), []);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
