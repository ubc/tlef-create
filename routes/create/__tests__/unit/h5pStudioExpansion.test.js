import fs from 'node:fs';
import { describe, test, expect, jest } from '@jest/globals';
import { getStudioCatalog, libraryProblems } from '../../services/h5pStudioCatalog.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
import { initializeLumi, getEditor } from '../../services/lumiService.js';
const targets = JSON.parse(fs.readFileSync(new URL('../../config/h5p-studio-targets.json', import.meta.url)));
const catalog = getStudioCatalog();

describe('expanded official Studio editor', () => {
  test('every named public target is usable and exposed to an ordinary author', async () => {
    expect(new Set(targets.types.map(type => type.machineName)).size).toBe(54);
    await initializeLumi();
    const hub = jest.spyOn(getEditor().contentTypeCache, 'get').mockResolvedValue([]);
    try {
      const picker = await getEditor().getContentTypeCache({ id: 'expansion-test', name: 'Teacher', type: 'local' });
      for (const target of targets.types) {
        const type = catalog.types.find(type => type.machineName === target.machineName);
        expect(type).toBeDefined();
        expect(type.mode).not.toBe('unavailable');
        expect(libraryProblems(type.library, catalog.libraries)).toEqual([]);
        expect(picker.libraries.find(item => item.machineName === target.machineName)).toMatchObject({ installed: true, canInstall: false });
      }
      expect(picker.libraries.some(item => item.machineName === 'H5P.TwitterUserFeed')).toBe(false);
    } finally { hub.mockRestore(); }
  });
  test('all usable target types have a generation or bounded saved-template lane', () => {
    for (const target of targets.types) {
      const type = catalog.types.find(item => item.machineName === target.machineName);
      expect(['generate', 'template']).toContain(type.mode);
    }
  });
  test('the registered AR reading lane requires the owned saved-conversation route before any model call', async () => {
    const type = catalog.types.find(item => item.machineName === 'H5P.ARScavenger');
    expect(type).toMatchObject({ library: 'H5P.ARScavenger 1.4', mode: 'template' });
    const complete = jest.fn();
    await expect(generateStudioActivity({ library: type.library, instructions: 'Revise existing reading.', complete }))
      .rejects.toMatchObject({ code: 'H5P_AI_AUTHORING_REQUIRED' });
    expect(complete).not.toHaveBeenCalled();
  });
  test('the validated Juxtaposition bridge requires an owned template before any model call', async () => {
    const type = catalog.types.find(item => item.machineName === 'H5P.ImageJuxtaposition');
    expect(type.mode).toBe('template');
    const complete = jest.fn();
    await expect(generateStudioActivity({ library: type.library, instructions: 'Create a source-grounded comparison reading.', complete }))
      .rejects.toMatchObject({ code: 'H5P_AI_TEMPLATE_REQUIRED' });
    expect(complete).not.toHaveBeenCalled();
  });
  test('the bounded Pair bridge requires an owned template before any model call', async () => {
    const type = catalog.types.find(item => item.machineName === 'H5P.ImagePair');
    expect(type).toMatchObject({ library: 'H5P.ImagePair 1.4', mode: 'template' });
    const complete = jest.fn();
    await expect(generateStudioActivity({ library: type.library, instructions: 'Revise the existing pairing task instructions from the course source.', complete }))
      .rejects.toMatchObject({ code: 'H5P_AI_TEMPLATE_REQUIRED' });
    expect(complete).not.toHaveBeenCalled();
  });
  test('the bounded Find Multiple Hotspots bridge requires an owned template before any model call', async () => {
    const type = catalog.types.find(item => item.machineName === 'H5P.ImageMultipleHotspotQuestion');
    expect(type).toMatchObject({ library: 'H5P.ImageMultipleHotspotQuestion 1.0', mode: 'template' });
    const complete = jest.fn();
    await expect(generateStudioActivity({ library: type.library, instructions: 'Revise the existing multiple-hotspot task wording from course sources.', complete }))
      .rejects.toMatchObject({ code: 'H5P_AI_TEMPLATE_REQUIRED' });
    expect(complete).not.toHaveBeenCalled();
  });
  test('the bounded Virtual Tour bridge requires an owned template before any model call', async () => {
    const type = catalog.types.find(item => item.machineName === 'H5P.ThreeImage');
    expect(type).toMatchObject({ library: 'H5P.ThreeImage 0.5', version: '0.5.8', mode: 'template' });
    const complete = jest.fn();
    await expect(generateStudioActivity({ library: type.library, instructions: 'Revise the existing scene reading from course sources.', complete }))
      .rejects.toMatchObject({ code: 'H5P_AI_TEMPLATE_REQUIRED' });
    expect(complete).not.toHaveBeenCalled();
  });
  test('the bounded Image Sequencing bridge requires an owned template before any model call', async () => {
    const type = catalog.types.find(item => item.machineName === 'H5P.ImageSequencing');
    expect(type).toMatchObject({ library: 'H5P.ImageSequencing 1.1', mode: 'template' });
    const complete = jest.fn();
    await expect(generateStudioActivity({ library: type.library, instructions: 'Revise the existing ordering task wording from course sources.', complete }))
      .rejects.toMatchObject({ code: 'H5P_AI_TEMPLATE_REQUIRED' });
    expect(complete).not.toHaveBeenCalled();
  });
});
