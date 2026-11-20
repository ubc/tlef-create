// QA transport only. The real production store factory owns all validation,
// filesystem persistence, immutable digests and complete resource reads.
export const resolveMediaActivityVersion = (...args) => {
  const state = globalThis[Symbol.for('create.ar.production.runtime.fixture')];
  if (!state?.store) throw new Error('AR_OFFLINE_TRANSPORT_NOT_ALLOCATED');
  state.transportCalls.push({ operation: 'resolveMediaActivityVersion', id: args[0], scope: args[1] });
  return state.store.resolveMediaActivityVersion(...args);
};
