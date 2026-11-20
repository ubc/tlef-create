import { expect, test } from '@jest/globals';
import { withExactNativeLibrary } from '../../../../scripts/h5p-native-qa-package.mjs';
import { fileURLToPath } from 'node:url';

test('exact native package closure keeps editors available without preloading their code in the learner player', async () => {
  const document = await withExactNativeLibrary({ metadata: { mainLibrary: 'H5P.CoursePresentation' },
    packaging: { libraryPath: fileURLToPath(new URL('../../h5p-libs', import.meta.url)), allLibs: new Map() } },
  'H5P.CoursePresentation 1.27', { presentation: { slides: [{ elements: [{ action: { library: 'H5P.AdvancedText 1.1', params: { text: '<p>Reading</p>' } } }] }] } });
  expect(document.library).toBe('H5P.CoursePresentation 1.27');
  expect(document.packaging.allLibs.has('H5PEditor.CoursePresentation-1.26')).toBe(true);
  expect(document.metadata.preloadedDependencies).toContainEqual({ machineName: 'H5P.CoursePresentation', majorVersion: 1, minorVersion: 27 });
  expect(document.metadata.preloadedDependencies).toContainEqual({ machineName: 'H5P.AdvancedText', majorVersion: 1, minorVersion: 1 });
  expect(document.metadata.preloadedDependencies.some(dependency => dependency.machineName.startsWith('H5PEditor.'))).toBe(false);
  expect(document.metadata.preloadedDependencies.some(dependency => dependency.machineName === 'H5P.CoursePresentation' && dependency.minorVersion === 26)).toBe(false);
});
