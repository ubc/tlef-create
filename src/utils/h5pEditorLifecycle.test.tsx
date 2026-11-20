import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React, { createRef } from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { H5PEditorComponent } from '@lumieducation/h5p-webcomponents';
import { H5PEditorUI } from '@lumieducation/h5p-react';
import { CreateH5PEditorUI } from '../components/h5p/CreateH5PEditorUI';
import { installH5PEditorLifecycleBridge } from './h5pEditorLifecycle';

// Keep Lumi's installed element, render, loaded handler, save and React class
// real. Only its lower-level iframe editor is controlled: no scripts, network,
// complete native form, provider or synthetic readiness are needed for this race.
type NativeEditor = {
  selector?: { form?: object };
  getParams: ReturnType<typeof vi.fn>;
  isMainTitleSet: ReturnType<typeof vi.fn>;
  getContent: ReturnType<typeof vi.fn>;
};
type Element = H5PEditorComponent & { editorInstance: NativeEditor; onEditorLoaded: (event: unknown) => void };
type Dispatcher = {
  on: (type: string, listener: (event: any) => void, thisArg?: unknown) => void;
  off: (type: string, listener?: (event: any) => void) => void;
  trigger: (type: string, data?: unknown) => void;
};
const eventSource = readFileSync(resolve('routes/create/h5p-core/js/h5p-event-dispatcher.js'), 'utf8');
const model = () => ({
  integration: { editor: { ajaxPath: '/offline?action=', libraryUrl: '/offline', filesPath: '/offline', apiVersion: {},
    language: 'en', copyrightSemantics: [], metadataSemantics: [], assets: { js: [], css: [] } } },
  scripts: []
});
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
};
let dispatcher: Dispatcher;
let removals: number;
let observeOff: ReturnType<typeof vi.spyOn>;
let coreEditors: NativeEditor[];

function element() {
  const value = document.createElement('h5p-editor') as Element;
  value.contentId = 'new';
  document.body.appendChild(value);
  expect(value).toBeInstanceOf(H5PEditorComponent);
  return value;
}
async function load(value: Element, ready = true) {
  // Vitest loads Lumi's UMD distribution, whose second-model deepmerge.default
  // interop differs from the browser's ESM bundle. Isolate model integration;
  // the real global dispatcher and both element lifecycles remain shared.
  delete (window as any).H5PIntegration;
  value.loadContentCallback = vi.fn().mockResolvedValue(model());
  await waitFor(() => expect(value.editorInstance).toBeDefined());
  if (ready) value.editorInstance.selector = { form: {} };
}

beforeEach(() => {
  coreEditors = [];
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('H5P', {});
  window.eval(eventSource);
  const h5p = (window as any).H5P;
  dispatcher = new h5p.EventDispatcher();
  h5p.externalDispatcher = dispatcher;
  h5p.init = vi.fn();
  h5p.jQuery = {};
  removals = 0;
  // Observe native removal, without replacing the dispatcher's implementation.
  observeOff = vi.spyOn(dispatcher, 'off');
  dispatcher.on('removeListener', event => { if (event.data === 'editorloaded') removals++; });
  const namespace = { Editor: class {
    selector?: { form?: object };
    getParams = vi.fn(() => ({ params: { question: 'Teacher text' } }));
    isMainTitleSet = vi.fn(() => true);
    getContent = vi.fn((success: (content: unknown) => void) => success({
      library: 'H5P.MultiMediaChoice 0.3',
      params: JSON.stringify({ metadata: { title: 'Teacher title' }, params: { question: 'Teacher text' } })
    }));
    constructor() { coreEditors.push(this); }
  } };
  vi.stubGlobal('H5PEditor', namespace);
  vi.stubGlobal('ns', namespace);
  (window as any).h5pIsInitialized = false;
  delete (window as any).H5PIntegration;
});
afterEach(() => {
  cleanup();
  document.querySelectorAll('h5p-editor').forEach(value => value.remove());
  dispatcher.off('editorloaded');
  vi.unstubAllGlobals();
});

describe('installed Lumi editor lifecycle compatibility', () => {
  it('reproduces the unpatched pending-render race and blocks the active listener', async () => {
    const old = element(), pending = deferred<ReturnType<typeof model>>();
    old.loadContentCallback = vi.fn(() => pending.promise);
    old.remove(); // Native off runs before render has registered anything.
    pending.resolve(model());
    await waitFor(() => expect(old.editorInstance).toBeDefined());
    expect(old.editorInstance.selector).toBeUndefined();
    const current = element(), loaded = vi.fn();
    await load(current);
    current.addEventListener('editorloaded', loaded);
    expect(() => dispatcher.trigger('editorloaded', 'H5P.MultiMediaChoice 0.3')).toThrow(/form/);
    expect(loaded).not.toHaveBeenCalled();
  });

  it('removes a disposed render\'s late registration and lets the active native handler finish once', async () => {
    const old = element(), pending = deferred<ReturnType<typeof model>>();
    const oldLoaded = vi.fn(), dispose = installH5PEditorLifecycleBridge(old);
    old.addEventListener('editorloaded', oldLoaded);
    old.loadContentCallback = vi.fn(() => pending.promise);
    old.remove();
    dispose();
    pending.resolve(model());
    await waitFor(() => expect(old.editorInstance).toBeDefined());
    const current = element(), currentLoaded = vi.fn();
    installH5PEditorLifecycleBridge(current);
    await load(current);
    current.addEventListener('editorloaded', currentLoaded);
    expect(removals).toBe(1); // The late registration really was removed.
    expect(observeOff).toHaveBeenCalledWith('editorloaded', old.onEditorLoaded);
    dispatcher.trigger('editorloaded', 'H5P.MultiMediaChoice 0.3');
    dispatcher.trigger('editorloaded', 'H5P.Image 1.1');
    expect(oldLoaded).not.toHaveBeenCalled();
    expect(currentLoaded).toHaveBeenCalledTimes(1);
    expect(currentLoaded.mock.calls[0][0].detail).toEqual({ contentId: 'new', ubername: 'H5P.MultiMediaChoice 0.3' });
    expect(removals).toBe(2);
  });

  it('retains a connected pending form for its later genuine global event, without filtering event data', async () => {
    const current = element(), loaded = vi.fn();
    installH5PEditorLifecycleBridge(current);
    current.addEventListener('editorloaded', loaded);
    await load(current, false);
    expect(() => dispatcher.trigger('editorloaded', 'H5P.Column 1.18')).not.toThrow();
    expect(loaded).not.toHaveBeenCalled();
    expect(removals).toBe(0);
    current.editorInstance.selector = {};
    dispatcher.trigger('editorloaded', 'H5P.Image 1.1');
    expect(loaded).not.toHaveBeenCalled();
    current.editorInstance.selector.form = {};
    dispatcher.trigger('editorloaded', 'H5P.MultiMediaChoice 0.3');
    expect(loaded).toHaveBeenCalledTimes(1);
    expect(removals).toBe(1);
  });

  it('keeps disposed callbacks inert when the real dispatcher already cloned its listener array', async () => {
    const current = element(), loaded = vi.fn();
    const dispose = installH5PEditorLifecycleBridge(current);
    dispatcher.on('editorloaded', () => dispose()); // Runs before the native listener.
    await load(current);
    current.addEventListener('editorloaded', loaded);
    dispatcher.trigger('editorloaded', 'H5P.MultiMediaChoice 0.3');
    expect(loaded).not.toHaveBeenCalled();
    expect(removals).toBe(1);
  });

  it('also removes a detached late listener without requiring the React dispose callback', async () => {
    const current = element(), pending = deferred<ReturnType<typeof model>>();
    installH5PEditorLifecycleBridge(current);
    current.loadContentCallback = vi.fn(() => pending.promise);
    current.remove();
    pending.resolve(model());
    await waitFor(() => expect(current.editorInstance).toBeDefined());
    expect(removals).toBe(1);
    expect(() => dispatcher.trigger('editorloaded', 'anything')).not.toThrow();
  });

  it('does not replace native save, fabricate validity or bypass title validation', async () => {
    const current = element(), save = current.save, saved = vi.fn(), invalid = vi.fn();
    installH5PEditorLifecycleBridge(current);
    await load(current);
    const response = { contentId: '42', metadata: { title: 'Teacher title' } };
    const store = vi.fn().mockResolvedValue(response);
    current.saveContentCallback = store;
    current.addEventListener('saved', saved);
    current.addEventListener('validation-error', invalid);
    expect(current.save).toBe(save);
    current.editorInstance.isMainTitleSet.mockReturnValue(false);
    await expect(current.save()).rejects.toThrow(/main title/);
    expect(store).not.toHaveBeenCalled();
    expect(invalid).toHaveBeenCalledOnce();
    current.editorInstance.isMainTitleSet.mockReturnValue(true);
    expect(await current.save()).toEqual(response);
    expect(store).toHaveBeenCalledExactlyOnceWith(undefined, { library: 'H5P.MultiMediaChoice 0.3',
      params: { metadata: { title: 'Teacher title' }, params: { question: 'Teacher text' } } });
    expect(current.contentId).toBe('42');
    expect(saved.mock.calls[0][0].detail).toEqual(response);
    expect(coreEditors).toHaveLength(1); // Native new -> saved ID avoids a reload.
  });

  it('forwards errors from a connected native handler instead of swallowing live failures', async () => {
    const current = element(), failure = new Error('live selector failure');
    installH5PEditorLifecycleBridge(current);
    await load(current);
    Object.defineProperty(current.editorInstance.selector, 'form', { get() { throw failure; } });
    expect(() => dispatcher.trigger('editorloaded', 'H5P.MultiMediaChoice 0.3')).toThrow(failure);
  });

  it('installs on the real React component before its callback starts render and preserves loaded/save relays', async () => {
    const ref = createRef<CreateH5PEditorUI>(), pending = deferred<ReturnType<typeof model>>();
    const loaded = vi.fn(), saved = vi.fn(), onError = vi.fn();
    const saveContent = vi.fn().mockResolvedValue({ contentId: '43', metadata: { title: 'Teacher title' } });
    const view = render(<CreateH5PEditorUI ref={ref} contentId="new" loadContentCallback={() => pending.promise}
      saveContentCallback={saveContent} onLoaded={loaded} onSaved={saved} onSaveError={onError} />);
    expect(ref.current).toBeInstanceOf(H5PEditorUI);
    const native = view.container.querySelector('h5p-editor') as Element;
    expect(Object.hasOwn(native, 'render')).toBe(true); // Before pending callback resolves.
    await act(async () => pending.resolve(model()));
    await waitFor(() => expect(native.editorInstance).toBeDefined());
    expect(loaded).not.toHaveBeenCalled();
    native.editorInstance.selector = { form: {} };
    act(() => dispatcher.trigger('editorloaded', 'H5P.MultiMediaChoice 0.3'));
    expect(loaded).toHaveBeenCalledExactlyOnceWith('new', 'H5P.MultiMediaChoice 0.3');
    await act(async () => { await ref.current!.save(); });
    expect(saved).toHaveBeenCalledExactlyOnceWith('43', { title: 'Teacher title' });
    expect(onError).not.toHaveBeenCalled();
    expect(saveContent).toHaveBeenCalledOnce();
    view.unmount();
  });

  it('cleans a real React instance unmounted during its load callback before the late render completes', async () => {
    const pending = deferred<ReturnType<typeof model>>(), loaded = vi.fn();
    const view = render(<CreateH5PEditorUI contentId="new" loadContentCallback={() => pending.promise}
      saveContentCallback={vi.fn()} onLoaded={loaded} />);
    const native = view.container.querySelector('h5p-editor') as Element;
    view.unmount();
    await act(async () => pending.resolve(model()));
    await waitFor(() => expect(native.editorInstance).toBeDefined());
    expect(removals).toBe(1);
    expect(() => dispatcher.trigger('editorloaded', 'H5P.MultiMediaChoice 0.3')).not.toThrow();
    expect(loaded).not.toHaveBeenCalled();
  });
});
