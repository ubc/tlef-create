// Backend-only QA transport boundary. Importing this module performs no I/O.
// The production app, browser and services must never import this helper.
import net from 'node:net';
import dns from 'node:dns';

const profiles = Object.freeze({ iframe: Object.freeze([8155, 8156]), ar: Object.freeze([8165, 8166]), audio: Object.freeze([8151, 8152]) });
const fixedPorts = Object.freeze([27017, 6333]);
const reservedFixturePorts = new Set([8051, 8092, ...fixedPorts, ...Object.values(profiles).flat()]);
const activePrototypes = new WeakSet();
const deniedCode = 'WORKFLOW_SOCKET_DESTINATION_DENIED';
const lookupCode = 'WORKFLOW_SOCKET_LOOKUP_DENIED';
const fixedError = code => Object.assign(new Error(code), { code });

function loopbackHost(value) {
  if (typeof value !== 'string' || !value || value !== value.trim()) return null;
  const host = value.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1') return host;
  const unwrapped = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (net.isIP(unwrapped) !== 6) return null;
  const canonical = new URL('http://[' + unwrapped + ']').hostname;
  if (canonical === '[::1]') return '::1';
  if (canonical === '[::ffff:7f00:1]') return '127.0.0.1';
  return null;
}

/** Read actual Socket.connect overloads, including Node's normalized array. */
export function workflowSocketTarget(args) {
  if (!Array.isArray(args)) return null;
  const values = Array.isArray(args[0]) ? args[0] : args;
  const first = values[0];
  const options = first && typeof first === 'object' && !Array.isArray(first) ? first
    : typeof first === 'number' || typeof first === 'string' && /^\d+$/u.test(first)
      ? { port: first, host: typeof values[1] === 'string' ? values[1] : 'localhost' } : null;
  if (!options || options.path !== undefined && options.path !== null
    || options.fd !== undefined && options.fd !== null || options.handle !== undefined && options.handle !== null) return null;
  if (typeof options.port !== 'number' && !(typeof options.port === 'string' && /^\d+$/u.test(options.port))) return null;
  const port = Number(options.port), host = loopbackHost(options.host === undefined ? 'localhost' : options.host);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !host) return null;
  return { host, port };
}

/**
 * Install only inside the freshly spawned isolated backend, after its own
 * fixture listener is known and before Mongo/app imports can connect.
 * Socket admission covers net, HTTP, HTTPS, Axios and SDKs using those stacks.
 * The existing fetch/path/credential guard remains required: this guard knows
 * endpoints, not Mongo ownership, Qdrant collection paths or request headers.
 */
export function installWorkflowSocketBoundary(scope) {
  if (!scope || typeof scope !== 'object' || Array.isArray(scope)
    || Reflect.ownKeys(scope).some(key => !['profile', 'fixturePort', 'onViolation'].includes(key))) throw fixedError('WORKFLOW_SOCKET_SCOPE_INVALID');
  const { profile, fixturePort, onViolation } = scope;
  if (typeof profile !== 'string' || !Object.hasOwn(profiles, profile) || !Number.isInteger(fixturePort) || fixturePort <= 1024
    || fixturePort > 65535 || reservedFixturePorts.has(fixturePort)
    || onViolation !== undefined && typeof onViolation !== 'function') throw fixedError('WORKFLOW_SOCKET_SCOPE_INVALID');
  const prototype = net.Socket.prototype;
  if (activePrototypes.has(prototype)) throw fixedError('WORKFLOW_SOCKET_ALREADY_INSTALLED');
  const original = prototype.connect, ports = new Set([...fixedPorts, ...profiles[profile], fixturePort]);
  let admitted = 0, denied = 0, rejectedLookups = 0, restored = false;
  const violation = code => { try { onViolation?.(code); } catch { /* Diagnostics cannot replace the fixed denial. */ } };
  const deny = () => { denied++; violation(deniedCode); throw fixedError(deniedCode); };
  const safeLookup = lookup => function (hostname, options, callback) {
    if (typeof options === 'function') { callback = options; options = undefined; }
    let settled = false;
    const checked = function (error, address, ...rest) {
      if (settled) return;
      settled = true;
      const addresses = Array.isArray(address) ? address.map(item => item?.address) : [address];
      if (!error && (!addresses.length || addresses.some(value => !['127.0.0.1', '::1'].includes(loopbackHost(value))))) {
        rejectedLookups++; violation(lookupCode); callback(fixedError(lookupCode)); return;
      }
      return Reflect.apply(callback, this, arguments);
    };
    return options === undefined ? lookup.call(this, hostname, checked) : lookup.call(this, hostname, options, checked);
  };
  const guarded = function (...args) {
    const target = workflowSocketTarget(args);
    if (!target || !ports.has(target.port)) return deny();
    // Literal IPs never invoke DNS. For localhost, also validate the resolved
    // address so a custom lookup cannot turn an admitted name into a remote IP.
    let delegated = args;
    const normalized = net._normalizeArgs(Array.isArray(args[0]) ? args[0] : args), options = normalized[0];
    if (target.host === 'localhost') {
      if (options.lookup !== undefined && typeof options.lookup !== 'function') return deny();
      delegated = [{ ...options, host: target.host, lookup: safeLookup(options.lookup || dns.lookup) }, ...normalized.slice(1)];
    } else if (options.host !== target.host) {
      // URL.hostname may include IPv6 brackets. Delegate a literal canonical
      // IP, never a bracketed pseudo-hostname that could invoke custom DNS.
      delegated = [{ ...options, host: target.host }, ...normalized.slice(1)];
    }
    admitted++;
    return Reflect.apply(original, this, delegated);
  };
  prototype.connect = guarded;
  activePrototypes.add(prototype);
  return {
    // These count admitted/denied connect calls, not successful connections or
    // provider dispatches. No destination, request or credential is retained.
    proof: () => ({ profile, allowedPorts: [...ports].sort((a, b) => a - b), connectCallsAdmitted: admitted,
      connectCallsDenied: denied, lookupResultsDenied: rejectedLookups, restored }),
    restore() {
      if (restored) return;
      // Do not overwrite an unrelated replacement installed by another owner.
      if (prototype.connect !== guarded) throw fixedError('WORKFLOW_SOCKET_RESTORE_CONFLICT');
      prototype.connect = original; activePrototypes.delete(prototype); restored = true;
    }
  };
}
