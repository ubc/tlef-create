import { AuthoringSession, AuthoringVersion } from '../../models/StudioAuthoring.js';
import { AR_SCAVENGER_LIBRARY } from '../arScavengerActivityContracts.js';
import { assertArNativeAssetContract, assertArScavengerNativeReference, stableArNativeSlots } from './arScavengerNativeAuthoring.js';
import { arNativeJSON, arNativeDigest } from '../arScavengerDocumentService.js';

const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/u.test(value);
const fail = () => { throw Object.assign(new Error('The full saved AR reading and resources are unavailable. Reopen the saved activity.'), { code: 'AUTHORING_AR_SUMMARY_UNAVAILABLE', status: 422 }); };
const binding = version => ({ id: String(version._id), owner: String(version.owner), sessionId: String(version.sessionId),
  library: version.library, contentId: version.contentId, representation: version.representation,
  nativeSourceContract: version.nativeSourceContract ?? null, nativeAssetContract: version.nativeAssetContract ?? null,
  reviewSummary: version.reviewSummary ?? null });
export function createArScavengerVersionSummaryResolver({
  findSession = query => AuthoringSession.findOne(query).select('_id owner'), findVersion = query => AuthoringVersion.findOne(query),
  verifySaved = async options => (await import('./artifactVersionService.js')).assertSavedArScavengerVersion(options),
  read = async (contentId, owner) => (await import('./artifactVersionService.js')).readNative(contentId, owner)
} = {}) {
  return async function resolveArScavengerVersionSummary({ owner, sessionId, versionId, expectedContentId, expectedAssetContract, signal } = {}) {
    try {
      if (![owner, sessionId, versionId].every(id)) fail(); signal?.throwIfAborted();
      const owned = async () => {
        signal?.throwIfAborted(); const row = await findSession({ _id: sessionId, owner });
        if (!row || String(row._id) !== sessionId || String(row.owner) !== owner) fail();
      };
      await owned(); const query = { _id: versionId, owner, sessionId }, version = await findVersion(query);
      if (!version || String(version._id) !== versionId || String(version.owner) !== owner || String(version.sessionId) !== sessionId
        || version.library !== AR_SCAVENGER_LIBRARY || version.representation !== 'native-fork'
        || expectedContentId !== undefined && expectedContentId !== version.contentId
        || expectedAssetContract !== undefined && arNativeDigest(expectedAssetContract) !== arNativeDigest(version.nativeAssetContract)) fail();
      const baseline = arNativeJSON(binding(version)), session = { _id: sessionId, owner };
      const expected = assertArNativeAssetContract({ session, contract: version.nativeAssetContract });
      if (version.nativeSourceContract) {
        const generated = assertArScavengerNativeReference({ session, contract: version.nativeSourceContract });
        if (arNativeDigest(generated.document) !== arNativeDigest(expected)
          || arNativeDigest(version.reviewSummary) !== arNativeDigest(generated.reference.reviewSummary)) fail();
      }
      const args = { session, assetContract: version.nativeAssetContract, sourceContract: version.nativeSourceContract,
        contentId: version.contentId, assertActive: owned };
      await verifySaved(args); signal?.throwIfAborted();
      const native = await read(version.contentId, owner);
      if (native?.library !== AR_SCAVENGER_LIBRARY || arNativeDigest(native.params?.params) !== arNativeDigest(expected.parameters)) fail();
      const slots = stableArNativeSlots(native.params.params).map(({ id, kind, label, text }) => ({ id, kind, label, text }));
      await verifySaved(args); await owned();
      const after = await findVersion(query);
      if (!after || arNativeDigest(binding(after)) !== arNativeDigest(baseline)) fail();
      signal?.throwIfAborted(); return { available: true, slots };
    } catch { fail(); }
  };
}
export const resolveArScavengerVersionSummary = createArScavengerVersionSummaryResolver();
export async function ownerArScavengerVersionSummary(version, owner, { resolve = resolveArScavengerVersionSummary } = {}) {
  if (version.library !== AR_SCAVENGER_LIBRARY) return {};
  if (String(version.owner) !== String(owner)) return { arScavengerText: { available: false } };
  try { return { arScavengerText: await resolve({ owner: String(owner), sessionId: String(version.sessionId), versionId: String(version._id),
    expectedContentId: version.contentId, expectedAssetContract: version.nativeAssetContract ?? null }) }; }
  catch { return { arScavengerText: { available: false } }; }
}
