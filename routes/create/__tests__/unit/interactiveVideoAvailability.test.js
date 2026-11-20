import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from '@jest/globals';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { getQuestionTypeAvailability } from '../../utils/questionTypeAvailability.js';

const libraries = getStudioCatalog().libraries;
const restored = new Map();
const directories = [];
function replace(library, value) {
  if (!restored.has(library)) restored.set(library, libraries.get(library));
  if (value) libraries.set(library, value);
  else libraries.delete(library);
}
afterEach(() => {
  for (const [library, entry] of restored) libraries.set(library, entry);
  restored.clear();
  for (const directory of directories.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

describe('Interactive Video deployed runtime readiness', () => {
  test('accepts the healthy pinned runtime alongside existing question types', () => {
    for (const type of ['interactive-video', 'virtual-tour', 'memory-game', 'multiple-choice']) {
      expect(getQuestionTypeAvailability(type)).toEqual({ available: true });
    }
  });

  test('rejects a missing exact pinned root even when another minor is installed', () => {
    expect(libraries.has('H5P.InteractiveVideo 1.27')).toBe(true);
    replace('H5P.InteractiveVideo 1.28', null);
    expect(getQuestionTypeAvailability('interactive-video')).toMatchObject({
      available: false, status: 503, code: 'QUESTION_TYPE_UNAVAILABLE',
      message: expect.stringContaining('Missing installed dependency: H5P.InteractiveVideo 1.28')
    });
    expect(getQuestionTypeAvailability('memory-game')).toEqual({ available: true });
  });

  test('rejects an installed descriptor whose actual declared root assets are missing', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'create-iv-missing-assets-'));
    directories.push(directory);
    replace('H5P.InteractiveVideo 1.28', { ...libraries.get('H5P.InteractiveVideo 1.28'), directory });
    const availability = getQuestionTypeAvailability('interactive-video');
    expect(availability).toMatchObject({ available: false, status: 503, code: 'QUESTION_TYPE_UNAVAILABLE' });
    expect(availability.message).toContain('Missing runtime asset in H5P.InteractiveVideo 1.28:');
    expect(availability.message).toContain('Existing activities are kept');
  });

  test('rejects an incomplete pinned editor dependency through the real dependency traversal', () => {
    replace('H5PEditor.InteractiveVideo 1.26', null);
    expect(getQuestionTypeAvailability('interactive-video')).toMatchObject({
      available: false, status: 503, code: 'QUESTION_TYPE_UNAVAILABLE',
      message: expect.stringContaining('Missing installed dependency: H5PEditor.InteractiveVideo 1.26')
    });
  });
});
