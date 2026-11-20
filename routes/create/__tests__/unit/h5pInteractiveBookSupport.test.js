import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, jest, test } from '@jest/globals';
import { installInteractiveBookNavigationSupport, interactiveBookNavigationSupportScript } from '../../services/h5pInteractiveBookSupport.js';
import { renderPlayerPage } from '../../services/lumiService.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = interactiveBookNavigationSupportScript();
function factoryState({ library = 'H5P.InteractiveBook 1.11', local = false } = {}) {
  const instance = { hashWindow: local ? null : { location: { hash: '#parent' } }, attach() {}, getScore() { return 0; }, addHashListener: jest.fn(function(target) { this.hashWindow = target; }) };
  const nativeFactory = jest.fn(function() { return instance; });
  const window = { H5P: { newRunnable: nativeFactory } };
  if (local) instance.hashWindow = window;
  const context = vm.createContext({ window }); vm.runInContext(script, context);
  return { context, window, instance, nativeFactory, runnable: { library } };
}
test.each(['H5P.InteractiveBook 1.11', 'H5P.InteractiveBook 1.13'])('%s exact-version VM wrapper preserves factory receiver/arguments/instance/methods and uses local fragments', library => {
  const state = factoryState({ library }), { instance } = state, attach = instance.attach, score = instance.getScore;
  const receiver = {}, args = [state.runnable, 'content-1', ['real-target'], false, { parent: 'owner' }];
  expect(state.window.H5P.newRunnable.apply(receiver, args)).toBe(instance);
  expect(state.nativeFactory).toHaveBeenCalledWith(...args); expect(state.nativeFactory.mock.contexts[0]).toBe(receiver);
  expect(instance.addHashListener).toHaveBeenCalledTimes(1); expect(instance.addHashListener).toHaveBeenCalledWith(state.window);
  expect(instance.hashWindow).toBe(state.window); expect(instance.attach).toBe(attach); expect(instance.getScore).toBe(score);
});
test('already-local opaque Book listeners are not duplicated and installation is idempotent', () => {
  const state = factoryState({ local: true }), factory = state.window.H5P.newRunnable;
  vm.runInContext(script, state.context); expect(state.window.H5P.newRunnable).toBe(factory);
  expect(factory(state.runnable, 'content')).toBe(state.instance); expect(state.instance.addHashListener).not.toHaveBeenCalled();
});
test.each(['H5P.Column 1.18', 'H5P.InteractiveBookBad 1.11', 'H5P.InteractiveBook 1.12', 'H5P.InteractiveBook 1.13 trailing'])('%s is returned untouched without changing its navigation methods', library => {
  const state = factoryState({ library });
  expect(state.window.H5P.newRunnable(state.runnable, 1)).toBe(state.instance); expect(state.instance.addHashListener).not.toHaveBeenCalled();
});
test('nested native factory calls are observed independently and the parent runnable remains unchanged', () => {
  const window = { H5P: {} }, child = { hashWindow: {}, addHashListener: jest.fn(function(target) { this.hashWindow = target; }) }, parent = { child: null };
  const factory = jest.fn(function(runnable) { if (runnable.library === 'H5P.Column 1.18') { parent.child = window.H5P.newRunnable({ library: 'H5P.InteractiveBook 1.11' }, 'same-content', undefined, true); return parent; } return child; });
  window.H5P.newRunnable = factory; vm.runInNewContext(script, { window });
  expect(window.H5P.newRunnable({ library: 'H5P.Column 1.18' }, 'same-content')).toBe(parent);
  expect(parent.child).toBe(child); expect(child.hashWindow).toBe(window); expect(child.addHashListener).toHaveBeenCalledTimes(1);
  expect(factory).toHaveBeenCalledTimes(2);
});
test('the wrapper neither suppresses native factory exceptions nor changes null/unsupported results', () => {
  const window = { H5P: { newRunnable: () => null } }; vm.runInNewContext(script, { window });
  expect(window.H5P.newRunnable({ library: 'H5P.InteractiveBook 1.11' })).toBeNull();
  const failure = new Error('Native construction failed'), bad = { H5P: { newRunnable() { throw failure; } } }; vm.runInNewContext(script, { window: bad });
  expect(() => bad.H5P.newRunnable({ library: 'H5P.InteractiveBook 1.11' })).toThrow(failure);
});

async function nativeBook({ support = true, opaque = false, localHash = '' } = {}) {
  const questions = [{ _id: 'first', type: 'discussion', questionText: 'Synthetic first chapter.' }, { _id: 'second', type: 'discussion', questionText: 'Synthetic second chapter.' }];
  const document = await buildNativeH5PDocument({ name: 'Local navigation QA', questions, settings: { targetFormat: 'interactive-book' }, chapters: [
    { title: 'First chapter', questionIds: ['first'], containerType: 'column' }, { title: 'Second chapter', questionIds: ['second'], containerType: 'column' }
  ] });
  const initialHash = localHash === 'second' ? `#h5pbookid=book-qa&chapter=h5p-interactive-book-chapter-${document.parameters.chapters[1].subContentId}&section=0` : localHash;
  const html = await renderNativeH5PPreview(document, { contentId: 'book-qa' }), errors = [], listeners = [];
  const virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM(html, { url: `http://localhost/offline-book${initialHash}`, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole });
  const { window } = dom; window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; window.scrollTo = () => {};
  window.HTMLElement.prototype.scrollTo = () => {}; window.HTMLElement.prototype.scrollIntoView = () => {};
  const parentLocation = { value: '#instructor-shell', writes: 0 };
  const restrictedTop = { location: { get hash() { return parentLocation.value; }, set hash(_value) { parentLocation.writes++; throw new window.DOMException('Sandboxed top navigation is blocked.', 'SecurityError'); } },
    addEventListener(type, callback) { if (opaque) throw new window.DOMException('Cross-origin parent access is blocked.', 'SecurityError'); if (type === 'hashchange') listeners.push(callback); } };
  // JSDOM does not enforce iframe sandbox navigation rights. Supply that browser
  // environment at the bundle boundary; the installed bundle itself is unchanged.
  window.__restrictedBookTop = restrictedTop;
  try {
    for (const node of window.document.querySelectorAll('script')) {
      const src = node.getAttribute('src');
      if (src) {
        const pathname = new URL(src, window.location.href).pathname;
        const filename = pathname.replace('/api/create/h5p-preview/core', path.join(root, 'h5p-core')).replace('/api/create/h5p-preview/libs', path.join(root, 'h5p-libs'));
        const source = fs.readFileSync(filename, 'utf8');
        window.eval(filename.includes('H5P.InteractiveBook-1.11/dist/') ? `(function(top) { ${source}\n}).call(window, window.__restrictedBookTop);` : source);
      } else if (support || !node.textContent.includes('installInteractiveBookNavigationSupport')) window.eval(node.textContent);
    }
    await new Promise(resolve => window.setTimeout(resolve, 60));
    return { dom, window, document, instance: window.H5P.instances[0], parentLocation, listeners, errors,
      tick: () => new Promise(resolve => window.setTimeout(resolve, 280)) };
  } catch (error) { dom.window.close(); throw error; }
}

function nativeCase(options, body) {
  // Jest's CJS resolver cannot load this installed JSDOM dependency's ESM child;
  // a plain Node 22 process can. Keep the actual runtime runner in this one file.
  const source = `import fs from 'node:fs'; import path from 'node:path'; import { JSDOM, VirtualConsole } from 'jsdom';
    import { renderNativeH5PPreview } from ${JSON.stringify(path.join(root, 'services/h5pNativePreviewService.js'))};
    import { buildNativeH5PDocument } from ${JSON.stringify(path.join(root, 'services/h5pExportService.js'))};
    const root=${JSON.stringify(root)}; ${nativeBook.toString()}
    const state=await nativeBook(${JSON.stringify(options)});
    try { ${body} } finally { state.dom.window.close(); }`;
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '--eval', source], {
    cwd: path.resolve(root, '../..'), encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' }, timeout: 20000
  }));
}

test('actual installed Book 1.11 Next/Previous buttons change the local hash and visible chapter without writing the restricted parent', () => {
  const result = nativeCase({}, `
    const initial=state.instance.activeChapter, nativeInstance=state.instance instanceof state.window.H5P.InteractiveBook;
    state.window.document.querySelector('button[aria-label="Next page"]').click(); await state.tick();
    const next={active:state.instance.activeChapter,hash:state.window.location.hash,text:state.window.document.querySelector('.h5p-interactive-book-current').textContent};
    state.window.document.querySelector('button[aria-label="Previous page"]').click(); await state.tick();
    process.stdout.write(JSON.stringify({initial,nativeInstance,local:state.instance.hashWindow===state.window,next,previous:state.instance.activeChapter,
      previousHash:state.window.location.hash,chapterIds:state.document.parameters.chapters.map(chapter=>chapter.subContentId),parent:state.parentLocation,errors:state.errors.map(error=>error.message)}));`);
  expect(result).toMatchObject({ initial: 0, nativeInstance: true, local: true, next: { active: 1 }, previous: 0, parent: { value: '#instructor-shell', writes: 0 }, errors: [] });
  expect(result.next.text).toContain('Synthetic second chapter.'); expect(result.next.hash).toContain(result.chapterIds[1]); expect(result.previousHash).toContain(result.chapterIds[0]);
});
test('the unmodified 1.11 runtime reproduces the same-origin top navigation failure without the local support wrapper', () => {
  const result = nativeCase({ support: false }, `
    state.window.document.querySelector('button[aria-label="Next page"]').click(); await state.tick();
    process.stdout.write(JSON.stringify({local:state.instance.hashWindow===state.window,active:state.instance.activeChapter,hash:state.window.location.hash,parent:state.parentLocation,errors:state.errors.map(error=>error.message)}));`);
  expect(result).toMatchObject({ local: false, active: 0, hash: '', parent: { value: '#instructor-shell' } }); expect(result.parent.writes).toBeGreaterThan(0);
  expect(result.errors.some(message => /top navigation is blocked/.test(message))).toBe(true);
});
test('actual opaque 1.11 native fallback is already local and does not duplicate the parent listener', () => {
  const result = nativeCase({ opaque: true }, `
    state.window.document.querySelector('button[aria-label="Next page"]').click(); await state.tick();
    process.stdout.write(JSON.stringify({local:state.instance.hashWindow===state.window,active:state.instance.activeChapter,listeners:state.listeners.length,parent:state.parentLocation,errors:state.errors.map(error=>error.message)}));`);
  expect(result).toMatchObject({ local: true, active: 1, listeners: 0, parent: { writes: 0 }, errors: [] });
});
test('the retained anonymous parent listener reads only the retargeted local hash, and foreign book fragments are ignored', () => {
  const result = nativeCase({}, `
    state.window.document.querySelector('button[aria-label="Next page"]').click(); await state.tick();
    state.parentLocation.value = '#h5pbookid=book-qa&chapter=attacker-choice';
    state.listeners[0](new state.window.HashChangeEvent('hashchange')); await state.tick();
    const afterParent=state.instance.activeChapter;
    state.window.location.hash = 'h5pbookid=another-book&chapter=h5p-interactive-book-chapter-' + state.document.parameters.chapters[0].subContentId + '&section=0'; await state.tick();
    process.stdout.write(JSON.stringify({afterParent,active:state.instance.activeChapter,listeners:state.listeners.length,parent:state.parentLocation,errors:state.errors.map(error=>error.message)}));`);
  expect(result).toMatchObject({ afterParent: 1, active: 1, listeners: 1, parent: { writes: 0 }, errors: [] });
});

test('ordinary Studio player HTML installs support after runtime assets and before document-ready initialization without granting navigation capability', () => {
  const runtime = '/api/create/h5p/core/js/h5p.js', book = '/api/create/h5p/libraries/H5P.InteractiveBook-1.11/dist/h5p-interactive-book.js';
  const html = renderPlayerPage({ contentId: 'owned-book', scripts: [runtime, book], styles: [], integration: { contents: { 'cid-owned-book': { library: 'H5P.InteractiveBook 1.11', jsonContent: '{}' } } } });
  expect(html.indexOf('installInteractiveBookNavigationSupport')).toBeGreaterThan(html.indexOf(`src="${book}"`));
  expect(html.indexOf('installInteractiveBookNavigationSupport')).toBeLessThan(html.indexOf('<body>'));
  expect(html).not.toMatch(/allow-top-navigation|allow-same-origin|top\.location\s*=/);
  expect(installInteractiveBookNavigationSupport.toString()).not.toMatch(/location\.|sandbox|postMessage/);
});
