export const isLegacyAudioLibrary = library => typeof library === 'string' && library.trim().split(/\s+/u)[0] === 'H5P.Audio';
const message = 'Create Audio in AI chat so its complete narration is reviewed and its generated audio is saved. Confirm the Audio target and select its materials there.';

// Quick drafts author native parameters. Generated narration requires the
// separate durable authoring workflow, even when the global catalog is enabled.
export function assertLegacyStudioAudioRoute({ library, questionPlan, selectedQuestionTypes, preferredQuestionType, parameters } = {}) {
  const ar = value => typeof value === 'string' && value.trim().split(/\s+/u)[0] === 'H5P.ARScavenger';
  const containsAR = value => Array.isArray(value) ? value.some(containsAR)
    : Boolean(value && typeof value === 'object' && (ar(value.library) || Object.values(value).some(containsAR)));
  if (ar(library) || preferredQuestionType === 'ar-scavenger'
    || Array.isArray(selectedQuestionTypes) && selectedQuestionTypes.includes('ar-scavenger')
    || Array.isArray(questionPlan) && questionPlan.some(row => row?.questionType === 'ar-scavenger' || ar(row?.library))
    || containsAR(parameters)) {
    throw Object.assign(new Error('Open the saved owned AR Scavenger template in AI chat. AI can revise its existing reading while preserving every marker, model and native question.'),
      { code: 'H5P_AI_AUTHORING_REQUIRED', status: 400 });
  }
  const iframe = value => typeof value === 'string' && value.trim().split(/\s+/u)[0] === 'H5P.IFrameEmbed';
  const containsIFrame = value => Array.isArray(value) ? value.some(containsIFrame)
    : Boolean(value && typeof value === 'object' && (iframe(value.library) || Object.values(value).some(containsIFrame)));
  if (iframe(library) || preferredQuestionType === 'iframe-embed'
    || Array.isArray(selectedQuestionTypes) && selectedQuestionTypes.includes('iframe-embed')
    || Array.isArray(questionPlan) && questionPlan.some(row => row?.questionType === 'iframe-embed' || iframe(row?.library))
    || containsIFrame(parameters)) {
    throw Object.assign(new Error('Create IFrame Embed in AI chat so its complete reading text is reviewed and saved as a local text file. Select its materials and confirm the activity plan there.'),
      { code: 'H5P_AI_AUTHORING_REQUIRED', status: 400 });
  }
  const containsAudio = value => {
    if (Array.isArray(value)) return value.some(containsAudio);
    return value && typeof value === 'object' && (isLegacyAudioLibrary(value.library) || Object.values(value).some(containsAudio));
  };
  if (isLegacyAudioLibrary(library) || preferredQuestionType === 'audio'
    || Array.isArray(selectedQuestionTypes) && selectedQuestionTypes.includes('audio')
    || Array.isArray(questionPlan) && questionPlan.some(row => row?.questionType === 'audio' || isLegacyAudioLibrary(row?.library))
    || containsAudio(parameters)) {
    throw Object.assign(new Error(message), { code: 'H5P_AI_AUTHORING_REQUIRED', status: 400 });
  }
}
