import { randomUUID } from 'node:crypto';
import { AuthoringRun, AuthoringVersion, AuthoringSession } from '../../models/StudioAuthoring.js';
import { readNative, cloneDocument, createVersion, assertSavedArScavengerVersion } from './artifactVersionService.js';
import { digest, fail } from './authoringContracts.js';
import { validateOwnedMediaDocument } from '../h5pMediaVersionService.js';
import { getStudioCatalog } from '../h5pStudioCatalog.js';

export function createNativeTemplateAdopter({ Run = AuthoringRun, Version = AuthoringVersion, Session = AuthoringSession,
  read = readNative, clone = cloneDocument, save = createVersion, catalog = getStudioCatalog,
  verifyAr = assertSavedArScavengerVersion } = {}) {
  return async function adopt({ session, owner, contentId }) {
    if (String(session.owner) !== String(owner) || typeof contentId !== 'string' || !/^[\w-]{1,200}$/.test(contentId)) {
      fail('Choose an owned saved media activity.', 400, 'AUTHORING_TEMPLATE_INPUT');
    }
    await Promise.all([Run.init(), Version.init()]);
    const requestId = `template-${digest({ session: String(session._id), contentId }).slice(0, 48)}`;
    let run = await Run.findOne({ owner, sessionId: session._id, requestId });
    let version = run && await Version.findOne({ owner, sessionId: session._id, runId: run._id });
    if (!version) {
      const native = await read(contentId, owner);
      validateOwnedMediaDocument({ library: native.library, parameters: native.params.params,
        metadata: native.params.metadata }, catalog().libraries);
      const document = await clone(contentId, owner, native.params.params, native.params.metadata);
      if (document.library !== native.library) fail('The saved activity changed. Reopen it before starting a revision.', 409, 'AUTHORING_TEMPLATE_CHANGED');
      const leaseToken = randomUUID(), leaseUntil = new Date(Date.now() + 90_000);
      if (!run) {
        try { run = await Run.create({ owner, sessionId: session._id, requestId, kind: 'manual', admitted: true,
          status: 'running', tokenUsageVersion: 1, checkpoint: 'template_adoption', leaseToken, leaseUntil,
          input: { contentId } }); }
        catch (error) { if (error.code === 11000) fail('The template is already being copied. Reopen this saved task shortly.', 409, 'AUTHORING_TEMPLATE_BUSY'); throw error; }
      } else {
        run = await Run.findOneAndUpdate({ _id: run._id, owner, sessionId: session._id,
          $or: [{ status: { $in: ['failed', 'interrupted', 'cancelled'] } }, { leaseUntil: { $lte: new Date() } }] },
        { $set: { status: 'running', leaseToken, leaseUntil } }, { new: true });
        if (!run) fail('The template is already being copied. Reopen this saved task shortly.', 409, 'AUTHORING_TEMPLATE_BUSY');
      }
      const guard = async () => {
        if (!await Run.exists({ _id: run._id, owner, sessionId: session._id, status: 'running', leaseToken, leaseUntil: { $gt: new Date() } })) {
          fail('The template copy was interrupted. Reopen this task to check its saved version.', 409, 'AUTHORING_TEMPLATE_INTERRUPTED');
        }
      };
      try {
        const listening = document.library === 'H5P.Dictation 1.3';
        version = await save({ session, run, document, title: document.metadata.title || (listening ? 'Owned listening activity' : 'Owned image activity'),
          representation: 'native-fork', summary: listening
            ? 'Copied the owned saved listening template. No AI call or audio inspection was performed.'
            : 'Copied the owned saved media template. No AI or image review was performed.',
          changes: [listening ? 'Preserved recordings, transcription answers, sentence descriptions, feedback, settings and licenses.'
            : 'Preserved saved images, associations, reading text, settings and licenses.'], assertActive: guard });
      } catch (error) {
        await Run.updateOne({ _id: run._id, owner, leaseToken }, { $set: { status: 'failed', errorCode: error.code || 'AUTHORING_TEMPLATE_COPY', error: String(error.message).slice(0, 1000) } });
        throw error;
      }
    }
    if (version.library === 'H5P.ARScavenger 1.4') await verifyAr({ session, assetContract: version.nativeAssetContract,
      sourceContract: version.nativeSourceContract, contentId: version.contentId });
    if (version.state !== 'accepted') await Version.updateOne({ _id: version._id, owner, sessionId: session._id }, { $set: { state: 'accepted' } });
    // A replay never overwrites a later accepted revision or unresolved proposal.
    await Session.updateOne({ _id: session._id, owner, currentVersionId: null, candidateVersionId: null, activeRunId: null }, { $set: {
      currentVersionId: version._id, candidateVersionId: null, status: 'ready',
      nativePlan: { library: version.library, title: version.title, status: 'generated' }
    }, $inc: { revision: 1 } });
    await Run.updateOne({ _id: run._id, owner, sessionId: session._id }, { $set: { status: 'succeeded', checkpoint: 'template_adopted', result: { versionId: String(version._id) } } });
    return version;
  };
}
export const adoptNativeTemplate = createNativeTemplateAdopter();
