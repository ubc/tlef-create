import { isConfiguredAdmin } from '../utils/adminIdentity.js';

const ownFailures = new WeakSet();
const failure = (code, status, message) => {
  const result = Object.assign(new Error(message), { code, status });
  ownFailures.add(result); return result;
};
const missing = () => failure('MATERIAL_IMAGE_VISION_NO_KEY', 403,
  'Configure an API key with image input access before generating questions from material images.');
const unavailable = () => failure('MATERIAL_IMAGE_VISION_CONFIG_UNAVAILABLE', 503,
  'The image model configuration could not be verified. Check your account settings.');

function privateConfig(provider, model, apiKey, endpoint, credentialSource) {
  if (provider !== 'openai') throw failure('MATERIAL_IMAGE_VISION_PROVIDER_UNSUPPORTED', 400,
    'Material image generation requires a vision-capable OpenAI-compatible Responses provider.');
  if (typeof model !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,179}$/u.test(model)) throw unavailable();
  if (typeof apiKey !== 'string' || !apiKey || apiKey.length > 4096 || /[\u0000-\u0020\u007f]/u.test(apiKey)) throw missing();
  if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 2048 || /[\u0000-\u0020\u007f]/u.test(endpoint)) throw unavailable();
  let url;
  try { url = new URL(endpoint); } catch { throw unavailable(); }
  if (!['https:', 'http:'].includes(url.protocol) || url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || url.username || url.password || url.search || url.hash) throw unavailable();
  const result = { provider, model, credentialSource };
  // Configuration stays usable by the transport but cannot leak through a
  // metadata spread, response JSON or accidental object serialization.
  Object.defineProperties(result, { apiKey: { value: apiKey }, endpoint: { value: url.href.replace(/\/+$/u, '') } });
  return Object.freeze(result);
}

/** Match the text model's account/key selection, with no environment-key
 * fallback after database, identity or decryption failures. Model selection
 * remains the instructor's configured selection; no paid fallback occurs. */
export function createMaterialImageVisionProviderConfigResolver({
  findUser = async userId => (await import('../models/User.js')).default.findById(userId),
  findActiveKey = async userId => (await import('../models/UserApiKey.js')).default.findOne({ user: userId, isActive: true }),
  readEnvironment = () => ({ provider: process.env.LLM_PROVIDER || 'openai', model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    endpoint: process.env.OPENAI_API_ENDPOINT || 'https://api.openai.com/v1', adminAllowlist: process.env.ADMIN_CWLS || '' }),
  readEnvironmentKey = () => process.env.OPENAI_API_KEY,
  isAdmin = isConfiguredAdmin
} = {}) {
  return async function resolveMaterialImageVisionProviderConfig({ userId } = {}) {
    if (typeof userId !== 'string' || !/^[a-f0-9]{24}$/iu.test(userId)) throw missing();
    userId = userId.toLowerCase();
    try {
      const user = await findUser(userId);
      if (!user || String(user._id) !== userId) throw missing();
      const key = await findActiveKey(userId), environment = readEnvironment();
      if (key) {
        if (String(key.user) !== userId || key.isActive !== true || typeof key.getDecryptedKey !== 'function') throw unavailable();
        return privateConfig(key.provider, key.modelName, await key.getDecryptedKey(), environment.endpoint, 'user-key');
      }
      if (user.canUseEnvKey !== true && !isAdmin(user, environment.adminAllowlist)) throw missing();
      return privateConfig(environment.provider, environment.model, readEnvironmentKey(), environment.endpoint, 'authorized-environment');
    } catch (caught) {
      if (ownFailures.has(caught)) throw caught;
      throw unavailable();
    }
  };
}

export const resolveMaterialImageVisionProviderConfig = createMaterialImageVisionProviderConfigResolver();
