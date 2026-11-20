// Audio-only QA copy; original IFrame/AR sources are unchanged.
// Imported by preparation without reading credentials. Only the explicitly
// invoked execution reader opens the repository .env, and consumes one field.
import { createReadStream } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

const safeErrors = new WeakSet();
const fail = code => { const error = Object.assign(new Error(code), { code }); safeErrors.add(error); throw error; };
async function* repositoryLines(repositoryRoot) {
  const stream = createReadStream(path.join(repositoryRoot, '.env'), { encoding: 'utf8', highWaterMark: 2048 });
  let pending = '';
  try {
    for await (const chunk of stream) {
      pending += chunk; let end;
      while ((end = pending.indexOf('\n')) >= 0) { yield pending.slice(0, end).replace(/\r$/u, ''); pending = pending.slice(end + 1); }
      if (pending.length > 65536) fail('AUDIO_LOCAL_UI_QDRANT_CREDENTIAL_UNAVAILABLE');
    }
    if (pending) yield pending.replace(/\r$/u, '');
  } finally { stream.destroy(); }
}
export async function readExecutionQdrantCredential({ repositoryRoot, loadLines = repositoryLines }) {
  try {
    let key, matches = 0;
    for await (const line of loadLines(repositoryRoot)) {
      if (!/^\s*(?:export\s+)?QDRANT_API_KEY\s*=/u.test(line)) continue;
      if (++matches > 1) fail('AUDIO_LOCAL_UI_QDRANT_CREDENTIAL_AMBIGUOUS');
      key = dotenv.parse(line).QDRANT_API_KEY;
    }
    if (typeof key !== 'string' || !key.trim() || key !== key.trim() || key.length > 4096 || /[^\x20-\x7E]/u.test(key))
      fail('AUDIO_LOCAL_UI_QDRANT_CREDENTIAL_REQUIRED');
    return key;
  } catch (error) {
    if (safeErrors.has(error)) throw error;
    fail('AUDIO_LOCAL_UI_QDRANT_CREDENTIAL_UNAVAILABLE');
  }
}
export const qdrantCredentialHeaders = key => ({ 'api-key': key });

/** No automatic injection. A missing app header must remain missing so an
 * actual production auth-propagation failure can be observed. */
export function qdrantCredentialIsScoped(input, options, { qdrantOrigin, qdrantKey }) {
  if (!qdrantKey) return true;
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  const headers = new Headers(options?.headers ?? input?.headers);
  const qdrant = url.origin === qdrantOrigin;
  for (const [name, value] of headers) {
    if (name === 'api-key' && (!qdrant || value !== qdrantKey)) return false;
    if (value.includes(qdrantKey) && !(qdrant && name === 'api-key' && value === qdrantKey)) return false;
  }
  if (url.href.includes(qdrantKey) || url.href.includes(encodeURIComponent(qdrantKey))) return false;
  if (typeof options?.body === 'string' && options.body.includes(qdrantKey)) return false;
  return true;
}
