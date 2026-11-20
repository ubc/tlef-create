type LoadedHandler = (event: unknown) => unknown;
type NativeRender = (...args: unknown[]) => Promise<unknown>;

interface EditorDispatcher {
  off: (name: string, handler: LoadedHandler) => void;
}

interface LifecycleEditor extends HTMLElement {
  editorInstance?: { selector?: { form?: unknown } };
  onEditorLoaded: LoadedHandler;
  render: NativeRender;
}

const installed = new WeakMap<HTMLElement, { activate: () => () => void }>();

/** Protect this Lumi element's callbacks while an asynchronous render is retiring. */
export function installH5PEditorLifecycleBridge(element: HTMLElement | null): () => void {
  if (!element) return () => {};
  const prior = installed.get(element);
  if (prior) return prior.activate();

  // Lumi 10.0.4 exposes these methods as ordinary instance properties. Keep
  // this compatibility boundary local; never alter its shared prototype.
  const editor = element as LifecycleEditor;
  const nativeLoaded = editor.onEditorLoaded;
  const nativeRender = editor.render;
  let active = true;

  const unsubscribe = () => {
    const view = element.ownerDocument.defaultView as Window & {
      H5P?: { externalDispatcher?: EditorDispatcher };
    };
    const dispatcher = view?.H5P?.externalDispatcher;
    dispatcher?.off('editorloaded', guardedLoaded);
    dispatcher?.off('editorloaded', nativeLoaded);
  };

  const guardedLoaded: LoadedHandler = event => {
    if (!active || !element.isConnected) {
      unsubscribe();
      return;
    }
    // This event is global. Another editor may finish before this one's
    // iframe has constructed its selector. Retain the listener in that case.
    if (!editor.editorInstance?.selector?.form) return;
    return nativeLoaded.call(editor, event);
  };

  editor.onEditorLoaded = guardedLoaded;
  editor.render = async (...args) => {
    if (!active || !element.isConnected) return;
    try {
      return await nativeRender.apply(editor, args);
    } finally {
      // Native render can register its listener after unmount already ran.
      // Leave the guard inert on the detached element, including callbacks
      // copied into an EventDispatcher's currently executing handler array.
      if (!active || !element.isConnected) unsubscribe();
    }
  };

  const dispose = () => {
    active = false;
    unsubscribe();
  };
  const state = { activate: () => { active = true; return dispose; } };
  installed.set(element, state);
  return dispose;
}
