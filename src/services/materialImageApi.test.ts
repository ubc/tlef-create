import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient, materialsApi } from './api';
import { materialImagePlanFields } from '../components/generation/generationTypes';

afterEach(() => vi.restoreAllMocks());
describe('material image API and Blueprint pointer boundary', () => {
  it('lists and explicitly extracts images through the existing authenticated API client', async () => {
    const inventory = { images: [], extraction: null };
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: inventory });
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: inventory });
    expect(await materialsApi.listImages('material/id')).toBe(inventory);
    expect(post).not.toHaveBeenCalled();
    expect(await materialsApi.extractImages('material/id')).toBe(inventory);
    expect(get).toHaveBeenCalledExactlyOnceWith('/materials/material%2Fid/images');
    expect(post).toHaveBeenCalledExactlyOnceWith('/materials/material%2Fid/images/extract', {});
  });
  it('builds an authenticated application image URL from encoded identifiers', () => {
    const url = new URL(materialsApi.getImageUrl('material/id', 'image/id'));
    expect(url.pathname).toBe('/api/create/materials/material%2Fid/images/image%2Fid'); expect(url.search).toBe('');
  });
  it('copies only the three image identity fields for both save and generation', () => {
    const materialImage = { materialId: 'material', imageId: 'image', sha256: 'a'.repeat(64), bytes: 'private-bytes', filePath: '/private/source', image_url: 'https://private.invalid' };
    expect(materialImagePlanFields({ type: 'multiple-choice', selectionMode: 'single', materialImage })).toEqual({ materialImage: { materialId: 'material', imageId: 'image', sha256: 'a'.repeat(64) } });
  });
  it.each(['true-false', 'image-pair', 'multimedia-choice'])('omits a stale image selection on unsupported %s rows', type => {
    expect(materialImagePlanFields({ type, materialImage: { materialId: 'material', imageId: 'image', sha256: 'a'.repeat(64) } })).toEqual({});
  });
  it('omits an image selection when multiple answers are selected', () => {
    expect(materialImagePlanFields({ type: 'multiple-choice', selectionMode: 'multiple', materialImage: { materialId: 'material', imageId: 'image', sha256: 'a'.repeat(64) } })).toEqual({});
  });
});
