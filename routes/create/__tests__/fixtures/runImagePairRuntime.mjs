// Offline proof: unmodified installed core, editor Group/Boolean and Image Pair.
// Only editor chrome formatting is supplied; no score/pairing state is injected.
import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { imagePairOwnedFixture } from './imagePairOwnedFixture.js';
const root = process.cwd(), base = path.join(root, 'routes/create/h5p-libs');
const read = filename => fs.readFile(filename, 'utf8');
const assert = (value, label) => { if (!value) throw new Error(label); };
async function player(parameters, id) {
  const dom = new JSDOM('<!doctype html><body><div id="pair"></div><div id="editor"></div></body>',
    { runScripts: 'outside-only', url: 'https://offline-pair.invalid/', pretendToBeVisual: true });
  const w = dom.window, trace = [], loaded = new Set();
  w.fetch = () => { throw new Error('NETWORK_FORBIDDEN'); }; w.XMLHttpRequest = class { constructor() { throw new Error('NETWORK_FORBIDDEN'); } };
  w.H5PIntegration = { url: '/offline', baseUrl: 'https://offline-pair.invalid', postUserStatistics: false, l10n: { H5P: {} },
    contents: { [`cid-${id}`]: { library: 'H5P.ImagePair 1.4', metadata: { title: 'Teacher pairing' }, jsonContent: JSON.stringify(parameters) } } };
  for (const file of ['jquery.js','h5p-jquery-bridge.js','h5p-event-dispatcher.js','h5p-content-type.js','h5p.js','h5p-x-api-event.js','h5p-x-api.js'])
    w.eval(await read(path.join(root, 'routes/create/h5p-core/js', file)));
  async function load(library) {
    if (loaded.has(library)) return;
    const folder = path.join(base, library.replace(' ', '-')), descriptor = JSON.parse(await read(path.join(folder, 'library.json')));
    for (const dep of descriptor.preloadedDependencies || []) await load(`${dep.machineName} ${dep.majorVersion}.${dep.minorVersion}`);
    for (const asset of descriptor.preloadedJs || []) w.eval(await read(path.join(folder, asset.path)));
    loaded.add(library);
  }
  await load('H5P.ImagePair 1.4');
  const instance = w.H5P.newRunnable({ library: 'H5P.ImagePair 1.4', params: w.JSON.parse(JSON.stringify(parameters)), metadata: { title: 'Teacher pairing' } }, id);
  instance.on('xAPI', event => trace.push(JSON.parse(JSON.stringify(event.data.statement))));
  instance.attach(w.H5P.jQuery(w.document.querySelector('#pair')));
  return { w, dom, instance, trace, close: () => dom.window.close() };
}
const key = (w, node) => { assert(node, 'Missing native image card'); node.dispatchEvent(new w.KeyboardEvent('keydown', { keyCode: 13, which: 13, bubbles: true, cancelable: true })); };
const click = (w, node) => { assert(node, 'Missing native button'); node.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
const result = trace => trace.filter(statement => statement.result?.score).at(-1);
const report = { mode: 'offline unmodified native/editor runtime', RAG_SKIP_AUTO_INIT: process.env.RAG_SKIP_AUTO_INIT,
  realNetwork: false, imageInspection: false, physicalDragClaimed: false, scoreStateOrEventsMutated: false };
const source = imagePairOwnedFixture().source;
const enabled = await player(source.parameters, 601);
try {
  const { w, trace, instance } = enabled;
  const card = index => [...w.document.querySelectorAll('.card-container li')].find(node => node.querySelector('img').alt === source.parameters.cards[index].imageAlt);
  const mate = index => [...w.document.querySelectorAll('.mate-container li')].find(node => node.querySelector('img').alt === source.parameters.cards[index].matchAlt);
  const button = text => [...w.document.querySelectorAll('button')].find(node => node.textContent.trim() === text);
  key(w, card(0)); key(w, mate(0)); click(w, button(source.parameters.l10n.checkAnswer));
  const partial = result(trace); assert(partial.result.score.raw === 1 && partial.result.score.max === 2, 'Wrong actual partial score');
  click(w, button(source.parameters.l10n.tryAgain));
  key(w, card(0)); key(w, mate(0)); key(w, card(1)); key(w, mate(1)); click(w, button(source.parameters.l10n.checkAnswer));
  const full = result(trace); assert(full.result.score.raw === 2 && full.result.score.max === 2 && full.result.success, 'Wrong actual full score');
  report.enabled = { nativePartialScore: '1/2', nativeFullScore: '2/2', partialStatement: partial, fullStatement: full,
    publicApis: Object.fromEntries(['getScore','getMaxScore','resetTask','retry','showSolution','displayResult'].map(name => [name, typeof instance[name]])),
    taskText: w.document.querySelector('.h5p-image-pair-desc').textContent,
    emittedVerbs: trace.map(statement => statement.verb.id.split('/').at(-1)) };
  // The actual installed Group and Boolean scripts, with only safe editor
  // chrome formatting hooks. The real checkbox change invokes Group's setter.
  w.ns = { widgets: {}, $: w.H5P.jQuery, t: () => 'Editor', getWidgetName: field => field.widget || field.type,
    getNextFieldId: () => 'native-retry-setting',
    createBooleanFieldMarkup: (_field, html) => `<div>${html}<div class="h5p-errors"></div></div>` };
  w.H5PEditor = { createImportance: () => '' };
  for (const filename of ['h5peditor-boolean.js','h5peditor-group.js']) w.eval(await read(path.join(root, 'routes/create/h5p-editor-core/scripts', filename)));
  const semantics = JSON.parse(await read(path.join(base, 'H5P.ImagePair-1.4/semantics.json'))), writes = [];
  const group = new w.ns.Group({ library: 'H5P.ImagePair 1.4' }, w.JSON.parse(JSON.stringify(semantics.find(field => field.name === 'behaviour'))),
    true, (_field, value) => writes.push(value));
  group.appendTo(w.H5P.jQuery(w.document.querySelector('#editor')));
  const checkbox = group.children[0].$input; checkbox.prop('checked', false).trigger('change'); checkbox.prop('checked', true).trigger('change');
  report.editor = { singleChild: group.hasSingleChild(), isSubContent: group.isSubContent(), writes, inputType: typeof group.children[0].value,
    descriptorDefault: semantics.find(field => field.name === 'behaviour').fields[0].default };
  assert(JSON.stringify(writes) === '[false,true]', 'Actual editor did not save canonical boolean settings');
} finally { enabled.close(); }
for (const [kind, value] of [['disabled', false], ['missing', undefined], ['noncanonicalLegacyObject', { allowRetry: false }]]) {
  const params = structuredClone(source.parameters); if (value === undefined) delete params.behaviour; else params.behaviour = value;
  const current = await player(params, kind === 'disabled' ? 602 : kind === 'missing' ? 603 : 604);
  try {
    click(current.w, [...current.w.document.querySelectorAll('button')].find(node => node.textContent.trim() === params.l10n.checkAnswer));
    const completed = result(current.trace), retryVisible = [...current.w.document.querySelectorAll('button')].some(node => node.textContent.trim() === params.l10n.tryAgain);
    report[kind] = { retryVisible, completedRaw: completed.result.score.raw, completedMax: completed.result.score.max };
    assert(retryVisible === (kind === 'noncanonicalLegacyObject'), 'Native canonical retry boolean differs');
  } finally { current.close(); }
}
process.stdout.write(JSON.stringify(report));
