// Importing performs no configuration-file or credential read. Only the
// separately authorized executable entry may invoke the default loader.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { providerError } from './h5p-grounded-text-provider-guard.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectFile = path.join(projectRoot, '.env');
const ownedErrors = new WeakSet();
const fail = code => { const error = providerError(code); ownedErrors.add(error); throw error; };
const scrub = value => { if (value && typeof value === 'object') for (const key of Reflect.ownKeys(value)) {
  if (!Reflect.deleteProperty(value, key)) fail('GROUNDED_PROVIDER_PROJECT_FILE');
} };

export function resolveOfficialProjectOpenAICredential(config) {
  try {
    if (!config || typeof config !== 'object' || Array.isArray(config)) fail('GROUNDED_PROVIDER_PROJECT_CONFIG');
    const own = key => Object.hasOwn(config, key) ? config[key] : undefined;
    const configuredProvider = own('LLM_PROVIDER');
    if (configuredProvider !== undefined && typeof configuredProvider !== 'string') fail('GROUNDED_PROVIDER_PROJECT_CONFIG');
    if ((configuredProvider || 'openai') !== 'openai') fail('GROUNDED_PROVIDER_PROJECT_NOT_OFFICIAL');
    const configuredEndpoint = own('OPENAI_API_ENDPOINT');
    if (configuredEndpoint !== undefined && typeof configuredEndpoint !== 'string') fail('GROUNDED_PROVIDER_PROJECT_CONFIG');
    const endpoint = configuredEndpoint || 'https://api.openai.com/v1';
    if (endpoint !== endpoint.trim() || !/^https:\/\//iu.test(endpoint) || /[\\?#\u0000-\u0020\u007f]/u.test(endpoint)) fail('GROUNDED_PROVIDER_PROJECT_NOT_OFFICIAL');
    let parsed; try { parsed = new URL(endpoint); } catch { fail('GROUNDED_PROVIDER_PROJECT_NOT_OFFICIAL'); }
    if (parsed.origin !== 'https://api.openai.com' || parsed.pathname.replace(/\/+$/u, '') !== '/v1'
      || parsed.username || parsed.password || parsed.search || parsed.hash) fail('GROUNDED_PROVIDER_PROJECT_NOT_OFFICIAL');
    // Choose the key only AFTER the file-configured provider and endpoint pass.
    // There is no alternate key, ambient global environment or custom URL fallthrough.
    const apiKey = own('OPENAI_API_KEY');
    if (typeof apiKey !== 'string' || !apiKey || apiKey.length > 4096 || /[\s\p{Cc}\p{Cf}]/u.test(apiKey)) fail('GROUNDED_PROVIDER_KEY_UNAVAILABLE');
    const credential = { provider: 'openai', endpoint: 'https://api.openai.com/v1', source: 'project-env-official-openai' };
    Object.defineProperty(credential, 'apiKey', { value: apiKey, enumerable: false });
    return Object.freeze(credential);
  } catch (error) {
    if (ownedErrors.has(error)) throw error;
    fail('GROUNDED_PROVIDER_PROJECT_CONFIG');
  }
}

async function readProjectFile(filename) {
  const handle = await fs.open(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > 128 * 1024
      || await fs.realpath(filename) !== projectFile) fail('GROUNDED_PROVIDER_PROJECT_FILE');
    const bytes = Buffer.alloc(stat.size + 1); let length = 0;
    while (length < bytes.length) {
      const read = await handle.read(bytes, length, bytes.length - length, length);
      if (!read.bytesRead) break;
      length += read.bytesRead;
    }
    const after = await handle.stat();
    if (length !== stat.size || after.size !== stat.size || after.mtimeMs !== stat.mtimeMs) fail('GROUNDED_PROVIDER_PROJECT_FILE');
    return bytes.subarray(0, length);
  } finally { await handle.close(); }
}

export function createOfficialProjectOpenAICredentialLoader({ readFile = readProjectFile,
  parseConfig = bytes => dotenv.parse(bytes) } = {}) {
  return async function loadOfficialProjectOpenAICredential() {
    const isolated = Object.create(null); let parsed, bytes;
    try {
      bytes = await readFile(projectFile);
      if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > 128 * 1024) fail('GROUNDED_PROVIDER_PROJECT_FILE');
      // parse() consumes only these exact verified bytes: unlike config(), it
      // cannot select DOTENV_KEY/.env.vault, read another file, use ambient
      // quiet/debug settings or populate process.env.
      parsed = parseConfig(bytes);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) fail('GROUNDED_PROVIDER_PROJECT_FILE');
      Object.assign(isolated, parsed);
      return resolveOfficialProjectOpenAICredential(isolated);
    } catch (error) {
      if (ownedErrors.has(error)) throw error;
      fail('GROUNDED_PROVIDER_PROJECT_FILE');
    } finally {
      // Keep neither parsed map, unrelated config,
      // dependency error bodies nor an enumerable key in any receipt.
      try { if (Buffer.isBuffer(bytes)) bytes.fill(0); scrub(isolated); scrub(parsed); }
      catch { fail('GROUNDED_PROVIDER_PROJECT_FILE'); }
    }
  };
}
export const loadOfficialProjectOpenAICredential = createOfficialProjectOpenAICredentialLoader();
