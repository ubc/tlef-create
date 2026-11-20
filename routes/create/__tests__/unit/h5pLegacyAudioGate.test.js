import { describe, expect, jest, test } from '@jest/globals';
import { assertLegacyStudioAudioRoute, isLegacyAudioLibrary } from '../../services/h5pLegacyAudioGate.js';
import { generateStudioActivity, proposeStudioQuestionPlan, validateStudioQuestionPlan } from '../../services/h5pStudioAIService.js';

describe('legacy Studio Audio admission', () => {
  test.each(['H5P.Audio', 'H5P.Audio 1.5', ' H5P.Audio 99.1 '])('recognizes the exact library root before generic generation: %s', library => {
    expect(isLegacyAudioLibrary(library)).toBe(true);
    expect(() => assertLegacyStudioAudioRoute({ library })).toThrow(expect.objectContaining({ code: 'H5P_AI_AUTHORING_REQUIRED', status: 400 }));
  });
  test.each(['H5P.AudioRecorder 1.0', 'H5P.Dictation 1.3', 'H5P.AudioInjected 1.5', undefined])('preserves other library routes: %s', library => {
    expect(isLegacyAudioLibrary(library)).toBe(false); expect(() => assertLegacyStudioAudioRoute({ library })).not.toThrow();
  });
  test('rejects explicit collections and nested Audio templates while retaining literal reading text', () => {
    for (const data of [{ library: 'H5P.Column 1.18', questionPlan: [{ questionType: 'audio', count: 1 }] },
      { selectedQuestionTypes: ['audio'] }, { preferredQuestionType: 'audio' },
      { parameters: { chapters: [{ content: { library: 'H5P.Audio 1.5', params: { files: [] } } }] } }]) {
      expect(() => assertLegacyStudioAudioRoute(data)).toThrow(expect.objectContaining({ code: 'H5P_AI_AUTHORING_REQUIRED' }));
    }
    expect(() => assertLegacyStudioAudioRoute({ parameters: { text: 'Read about H5P.Audio 1.5.' } })).not.toThrow();
  });
  test('the core refuses standalone Audio and collections/templates before any completion', async () => {
    const complete = jest.fn(), catalog = { types: [], libraries: new Map() };
    for (const input of [{ library: 'H5P.Audio 1.5' }, { library: 'H5P.Column 1.18', questionPlan: [{ questionType: 'audio', count: 1 }] },
      { library: 'H5P.Column 1.18', template: { params: { params: { content: [{ content: { library: 'H5P.Audio 1.5' } }] } } } }]) {
      await expect(generateStudioActivity({ ...input, instructions: 'Create a narration of the lesson.', complete, catalog }))
        .rejects.toMatchObject({ code: 'H5P_AI_AUTHORING_REQUIRED', status: 400 });
    }
    expect(complete).not.toHaveBeenCalled();
  });
  test('legacy planning refuses Audio before its planner completion regardless of global registry availability', async () => {
    const complete = jest.fn(), catalog = { types: [], libraries: new Map() };
    expect(() => validateStudioQuestionPlan('H5P.Column 1.18', [{ questionType: 'audio', count: 1 }], catalog))
      .toThrow(expect.objectContaining({ code: 'H5P_AI_AUTHORING_REQUIRED' }));
    await expect(proposeStudioQuestionPlan({ library: 'H5P.Column 1.18', kind: 'collection', selectedQuestionTypes: ['audio'],
      instructions: 'Create a lesson narration.', complete, catalog })).rejects.toMatchObject({ code: 'H5P_AI_AUTHORING_REQUIRED' });
    expect(complete).not.toHaveBeenCalled();
  });
});
