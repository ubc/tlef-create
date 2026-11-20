// Own-resource cancellation only. Importing allocates no handler or timer.
export function assertARRuntimeActive(reason) {
  if (reason) throw Object.assign(new Error(reason), { name: 'ARRuntimeAbortError' });
}
export function createARRuntimeCancellation({ getOwnedResources, deadlineMs, signals = process, schedule = setTimeout, cancelTimer = clearTimeout }) {
  let reason = null, timedOut = false, disposed = false;
  const close = handle => { try { Promise.resolve(handle?.close()).catch(() => {}); } catch { /* Final teardown verifies closure. */ } };
  const cancel = value => {
    reason ||= value;
    const { page, context, children } = getOwnedResources(); close(page); close(context);
    for (const child of children || []) { try { child.kill('SIGKILL'); } catch { /* Final teardown verifies child state. */ } }
  };
  const onSIGINT = () => cancel('OWNED_AR_SIGINT'), onSIGTERM = () => cancel('OWNED_AR_SIGTERM');
  signals.on('SIGINT', onSIGINT); signals.on('SIGTERM', onSIGTERM);
  const timer = schedule(() => { timedOut = true; cancel('OWNED_AR_600S_DEADLINE'); }, deadlineMs); timer?.unref?.();
  return { cancel, assertActive: () => assertARRuntimeActive(reason), get reason() { return reason; }, get timedOut() { return timedOut; },
    dispose() { if (disposed) return; disposed = true; cancelTimer(timer); signals.off('SIGINT', onSIGINT); signals.off('SIGTERM', onSIGTERM); } };
}
