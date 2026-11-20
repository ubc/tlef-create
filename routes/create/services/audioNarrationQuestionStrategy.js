import { audioNarrationPrompt, normalizeAudioNarrationDraft } from './audioNarrationContracts.js';

export const audioNarrationQuestionStrategy = Object.freeze({
  id: 'grounded-audio-narration-v1',
  prompt: audioNarrationPrompt,
  validateNormalize: ({ responseContent }) => normalizeAudioNarrationDraft(responseContent),
  // Resolve the durable orchestration only when generating; the common review
  // registry also imports the canonical adapter metadata during startup.
  generate: async context => (await import('./audioNarrationGenerationService.js')).generateAudioNarrationQuestion(context)
});
