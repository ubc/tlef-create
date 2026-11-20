import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient, h5pEditorApi, ownedMediaTemplateApi, questionsApi } from './api';

afterEach(() => vi.restoreAllMocks());
describe('typed owned media API boundary', () => {
  it('binds device profile reads to the exact saved content or visible quiz question IDs without posting generation', async () => {
    const profile = { success: true, data: { camera: true, recording: false } };
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue(profile);
    const post = vi.spyOn(apiClient, 'post');
    expect(await h5pEditorApi.getDeviceProfile('content/id')).toBe(profile);
    expect(await questionsApi.getPreviewDeviceProfile('quiz/id', ['q1', 'q2'])).toBe(profile);
    expect(get.mock.calls).toEqual([['/h5p-editor/contents/content%2Fid/device-profile'], ['/h5p-preview/quiz/quiz%2Fid/device-profile?ids=q1%2Cq2']]);
    expect(post).not.toHaveBeenCalled();
  });
  it('preserves default Memory request URLs and pin body', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { templates: [], contents: [] } });
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { template: { id: 'owned' } } });
    await ownedMediaTemplateApi.list('quiz'); await ownedMediaTemplateApi.sources('quiz'); await ownedMediaTemplateApi.pin('quiz', 'source', 'request');
    expect(get.mock.calls).toEqual([['/quizzes/quiz/media-templates'], ['/quizzes/quiz/media-template-sources']]);
    expect(post).toHaveBeenCalledWith('/quizzes/quiz/media-templates/pin', { contentId: 'source', requestId: 'request' });
  });
  it.each(['agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation', 'ar-scavenger'] as const)('scopes %s sources, versions and pinning to the exact activity type', async type => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { templates: [], contents: [] } });
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { template: { id: 'owned' } } });
    await ownedMediaTemplateApi.list('quiz', type); await ownedMediaTemplateApi.sources('quiz', type); await ownedMediaTemplateApi.pin('quiz', 'source', 'request', type);
    expect(get.mock.calls).toEqual([[`/quizzes/quiz/media-templates?type=${type}`], [`/quizzes/quiz/media-template-sources?type=${type}`]]);
    expect(post).toHaveBeenCalledWith('/quizzes/quiz/media-templates/pin', { contentId: 'source', requestId: 'request', type });
  });
});
