import { ownedImageDescriptionEditorSupportScript, ownedImageDescriptionEditorDescriptors, OWNED_IMAGE_DESCRIPTION_EDITOR_SUPPORT_URL } from '../../routes/create/services/ownedImageDescriptionEditorCompatibility.js';
import { getStudioCatalog } from '../../routes/create/services/h5pStudioCatalog.js';
import { IMAGE_MULTIPLE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL, imageMultipleHotspotQuestionEditorTextSupportScript } from '../../routes/create/services/imageMultipleHotspotQuestionEditorSemantics.js';
import { IMAGE_SEQUENCING_EDITOR_SUPPORT_URL, imageSequencingEditorTextSupportScript } from '../../routes/create/services/imageSequencingEditorSemantics.js';
/** Application-owned editor assets for isolated native acceptance servers.
 * These servers use synthetic temporary storage and do not mount CREATE's
 * authenticated controller. Production authentication is tested separately.
 */
import { IMAGE_PAIR_EDITOR_SUPPORT_URL, imagePairEditorTextSupportScript } from '../../routes/create/services/imagePairEditorSemantics.js';
import { IMAGE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL, imageHotspotQuestionEditorTextSupportScript } from '../../routes/create/services/imageHotspotQuestionEditorSemantics.js';
import { MULTIMEDIA_CHOICE_EDITOR_SUPPORT_URL, multimediaChoiceEditorTextSupportScript } from '../../routes/create/services/multimediaChoiceEditorSemantics.js';
import { AUDIO_DICTATION_EDITOR_SUPPORT_URL, audioDictationEditorTextSupportScript } from '../../routes/create/services/audioDictationEditorSemantics.js';

export function mountAcceptanceEditorSupport(app) {
  for (const [url, script] of [
    [OWNED_IMAGE_DESCRIPTION_EDITOR_SUPPORT_URL, () => ownedImageDescriptionEditorSupportScript(ownedImageDescriptionEditorDescriptors(getStudioCatalog().libraries))],
    [IMAGE_PAIR_EDITOR_SUPPORT_URL, imagePairEditorTextSupportScript],
    [IMAGE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL, imageHotspotQuestionEditorTextSupportScript],
    [MULTIMEDIA_CHOICE_EDITOR_SUPPORT_URL, multimediaChoiceEditorTextSupportScript],
    [AUDIO_DICTATION_EDITOR_SUPPORT_URL, audioDictationEditorTextSupportScript],
    [IMAGE_SEQUENCING_EDITOR_SUPPORT_URL, imageSequencingEditorTextSupportScript],
    [IMAGE_MULTIPLE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL, imageMultipleHotspotQuestionEditorTextSupportScript]
  ]) app.get(url, (_req, res) => res.type('application/javascript').set('Cache-Control', 'no-cache').send(script()));
}
