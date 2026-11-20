// GuidedTour intends to use a dummy store when storage is unavailable, but
// reading the native getter itself throws inside an opaque preview iframe.
// Keep preview storage inside that document; grant no parent-origin access.
export function installSandboxStorageSupport() {
  if (window.origin !== 'null') return;
  try { void window.localStorage; return; }
  catch (error) { if (!error || error.name !== 'SecurityError') return; }
  var values = Object.create(null);
  var storage = {
    getItem: function(key) { key = String(key); return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null; },
    setItem: function(key, value) { values[String(key)] = String(value); },
    removeItem: function(key) { delete values[String(key)]; },
    clear: function() { values = Object.create(null); },
    key: function(index) { return Object.keys(values)[index] || null; }
  };
  Object.defineProperty(storage, 'length', { get: function() { return Object.keys(values).length; } });
  // A local WebIDL property override supplies only an ephemeral interface.
  // It cannot change the iframe origin, cookies, network access or permissions.
  Object.defineProperty(window, 'localStorage', { configurable: true, value: storage });
}
export const sandboxStorageSupportScript = () => `(${installSandboxStorageSupport.toString()})();`;
