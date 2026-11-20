// AR-only namespace adapter; generic parser/owned Agenda logic stays read-only shared.
export { parserExecutableBinding, verifyParserOnPath, stopOwnedOptionalAgenda } from './iframeTextLifecycle.mjs';
const fail = code => { throw Object.assign(new Error(code), { code }); };
export function safeBootstrapSnapshot(state, database) {
  return Object.freeze({ ownedDatabase: /^create_ar_ui_[a-f0-9]{32}$/u.test(database),
    mongoConnected: state?.mongoConnected === true, mongoDatabaseMatches: state?.mongoDatabase === database,
    ragReady: state?.ragReady === true, ragCollectionMatches: state?.ragCollection === 'create-ar-ui-' + database.slice('create_ar_ui_'.length),
    agendaInitialized: state?.agendaInitialized === true, agendaCollection: state?.agendaCollection === true,
    agendaMongoMatches: state?.agendaMongoMatches === true, agendaProcessing: state?.agendaProcessing === true,
    lumiEditor: state?.lumiEditor === true, lumiPlayer: state?.lumiPlayer === true,
    templatesComplete: Array.isArray(state?.templateApproaches)
      && JSON.stringify([...state.templateApproaches].sort()) === JSON.stringify(['assess', 'gamify', 'support']) });
}
const coreReady = state => Object.entries(state).every(([key, value]) => key === 'agendaProcessing' || value === true);
export const applicationBootstrapReady = (state, database) => coreReady(safeBootstrapSnapshot(state, database));
export async function waitForApplicationBootstrap({ readState, onState = () => {}, database, timeoutMs = 60000, signal,
  intervalMs = 100, now = Date.now, sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)) }) {
  const until = now() + timeoutMs;
  async function step(work, code) {
    signal?.throwIfAborted();
    const remaining = Math.max(1, Math.min(2000, until - now())); let timer, onAbort;
    try {
      return await Promise.race([Promise.resolve().then(work), new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error(code), { code })), remaining);
        if (signal) { onAbort = () => reject(signal.reason); signal.addEventListener('abort', onAbort, { once: true }); }
      })]);
    } finally { clearTimeout(timer); if (onAbort) signal.removeEventListener('abort', onAbort); }
  }
  while (now() < until) {
    const raw = await step(readState, 'AR_UI_BOOTSTRAP_READ_UNCERTAIN');
    signal?.throwIfAborted();
    const state = safeBootstrapSnapshot(raw, database);
    await step(() => onState(state), 'AR_UI_BOOTSTRAP_RECORD_UNCERTAIN');
    signal?.throwIfAborted();
    if (coreReady(state)) return state;
    await sleep(Math.min(intervalMs, Math.max(0, until - now())));
  }
  fail('AR_UI_BOOTSTRAP_NOT_CONFIRMED');
}
