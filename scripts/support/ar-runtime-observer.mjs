// Read-only QA instrumentation, installed in the actual current document.
// No dispatchEvent/trigger, playback, camera, answer, score or state overrides.
export function installARRuntimeObserver({ force = false, reason = 'context-init' } = {}) {
  const key = '__AR_PRODUCTION_QA_REGISTRATION', version = 1, prior = window[key], currentDocument = document;
  if (!force && prior?.version === version && prior.active && prior.document === currentDocument) {
    prior.scan(); return { ...prior.describe(), reused: true };
  }
  const previous = prior?.describe?.() || null, previousSameDocument = prior ? prior.document === currentDocument : null;
  prior?.dispose?.();
  const generation = (previous?.generation || 0) + 1;
  const state = { statements: [], trusted: [], markers: [], messages: [], lifecycle: {
    version, generation, reason, force, documentURL: currentDocument.URL, locationURL: window.location.href,
    readyStateAtInstall: currentDocument.readyState, timeOrigin: window.performance?.timeOrigin ?? null,
    previousSameDocument, previous, scanCount: 0, observedDocumentChange: false
  } };
  window.__AR_PRODUCTION_QA = state;
  const ownDisposers = [], attached = new WeakSet(), dispatchers = new WeakSet();
  let active = true, timer;
  const clone = value => { try { return JSON.parse(JSON.stringify(value)); } catch { return null; } };
  const listen = (target, type, handler, capture = false) => {
    target.addEventListener(type, handler, capture); ownDisposers.push(() => target.removeEventListener(type, handler, capture));
  };
  for (const type of ['click', 'keydown']) listen(currentDocument, type, event => {
    const target = event.target?.closest?.('button,[role="button"],[role="radio"],a') || event.target;
    state.trusted.push({ type, key: event.key, trusted: event.isTrusted, text: target?.textContent,
      role: target?.getAttribute?.('role'), classes: String(target?.className || ''), tag: target?.tagName });
  }, true);
  listen(window, 'message', event => {
    const frames = [...currentDocument.querySelectorAll('iframe')];
    state.messages.push({ sourceIndex: frames.findIndex(frame => frame.contentWindow === event.source), data: clone(event.data) });
  });
  const scan = () => {
    if (!active) return;
    state.lifecycle.scanCount++;
    if (document !== currentDocument) { state.lifecycle.observedDocumentChange = true; return; }
    const dispatcher = window.H5P?.externalDispatcher;
    if (dispatcher && !dispatchers.has(dispatcher)) {
      dispatchers.add(dispatcher); const handler = event => state.statements.push(clone(event.data.statement));
      dispatcher.on('xAPI', handler); ownDisposers.push(() => dispatcher.off('xAPI', handler));
    }
    const docs = [currentDocument];
    for (const frame of currentDocument.querySelectorAll('iframe')) try { if (frame.contentDocument) docs.push(frame.contentDocument); } catch { /* Opaque document is not inspected. */ }
    for (const doc of docs) for (const marker of doc.querySelectorAll('a-marker')) if (!attached.has(marker)) {
      attached.add(marker);
      for (const type of ['markerFound', 'markerLost']) listen(marker, type, () => state.markers.push({ type,
        id: marker.getAttribute('data-marker-index') || marker.id || marker.getAttribute('id'), pattern: marker.getAttribute('url') }));
    }
  };
  const describe = () => ({ version, generation, reason, force, active, documentURLAtInstall: state.lifecycle.documentURL,
    documentURLNow: currentDocument.URL, currentDocumentMatches: document === currentDocument, readyStateAtInstall: state.lifecycle.readyStateAtInstall,
    readyStateNow: currentDocument.readyState, scanCount: state.lifecycle.scanCount,
    observedDocumentChange: state.lifecycle.observedDocumentChange,
    counts: { statements: state.statements.length, trusted: state.trusted.length, markers: state.markers.length, messages: state.messages.length } });
  const dispose = () => { if (!active) return; active = false; clearInterval(timer); for (const remove of ownDisposers.splice(0)) try { remove(); } catch { /* Only this observer's exact handler is removed. */ } };
  const registration = { version, document: currentDocument, get active() { return active; }, scan, describe, dispose };
  window[key] = registration; listen(window, 'pagehide', dispose); timer = setInterval(scan, 50); scan();
  return { ...describe(), reused: false, previousSameDocument, previous };
}
