import { isConfiguredAdmin } from '../utils/adminIdentity.js';

const ownFailures = new WeakSet();
const failure = (code, status, message) => {
  const result = Object.assign(new Error(message), { code, status });
  ownFailures.add(result); return result;
};
const missing = () => failure('AUDIO_SYNTHESIS_NO_KEY', 403, 'Configure an API key with speech synthesis access before generating audio.');
const unavailable = () => failure('AUDIO_SYNTHESIS_CONFIG_UNAVAILABLE', 503, 'Audio provider configuration could not be verified. Try again after checking your account settings.');

function privateConfig(provider, apiKey, endpoint, credentialSource) {
  if (provider !== 'openai') throw failure('AUDIO_SYNTHESIS_PROVIDER_UNSUPPORTED', 400,
    'Audio generation requires a speech-capable OpenAI-compatible provider.');
  if (typeof apiKey !== 'string' || !apiKey.trim() || apiKey.length > 4096 || /[\u0000-\u0020\u007f]/u.test(apiKey)) throw missing();
  if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 2048 || /[\u0000-\u0020\u007f]/u.test(endpoint)) throw unavailable();
  let url;
  try { url = new URL(endpoint); } catch { throw unavailable(); }
  if (!['https:', 'http:'].includes(url.protocol) || url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || url.username || url.password || url.search || url.hash) throw unavailable();
  // Credentials remain available to the request primitive, but are omitted by
  // accidental JSON serialization or object spreading into stored metadata.
  const result = { provider, credentialSource };
  Object.defineProperties(result, { apiKey: { value: apiKey }, endpoint: { value: url.href.replace(/\/+$/u, '') } });
  return Object.freeze(result);
}

/** Audio uses the same active user key, endpoint and configured-admin rules as
 * the text LLM. Its additional paid operation must fail closed on lookup or
 * decryption errors; it never inherits a generic environment-key fallback. */
export function createAudioSynthesisProviderConfigResolver({
  findUser = async userId => (await import('../models/User.js')).default.findById(userId),
  findActiveKey = async userId => (await import('../models/UserApiKey.js')).default.findOne({ user: userId, isActive: true }),
  readEnvironment = () => ({ provider: process.env.LLM_PROVIDER || 'openai',
    endpoint: process.env.OPENAI_API_ENDPOINT || 'https://api.openai.com/v1', adminAllowlist: process.env.ADMIN_CWLS || '' }),
  readEnvironmentKey = () => process.env.OPENAI_API_KEY,
  isAdmin = isConfiguredAdmin
} = {}) {
  return async function resolveAudioSynthesisProviderConfig({ userId } = {}) {
    if (typeof userId !== 'string' || !/^[a-f0-9]{24}$/iu.test(userId)) throw missing();
    userId = userId.toLowerCase();
    try {
      const user = await findUser(userId);
      if (!user || String(user._id) !== userId) throw missing();
      const key = await findActiveKey(userId), environment = readEnvironment();
      if (key) {
        if (String(key.user) !== userId || key.isActive !== true || typeof key.getDecryptedKey !== 'function') throw unavailable();
        return privateConfig(key.provider, await key.getDecryptedKey(), environment.endpoint, 'user-key');
      }
      if (user.canUseEnvKey !== true && !isAdmin(user, environment.adminAllowlist)) throw missing();
      return privateConfig(environment.provider, readEnvironmentKey(), environment.endpoint, 'authorized-environment');
    } catch (error) {
      if (ownFailures.has(error)) throw error;
      // No original error/cause, endpoint, key or database diagnostics escape.
      throw unavailable();
    }
  };
}

export const resolveAudioSynthesisProviderConfig = createAudioSynthesisProviderConfigResolver();
