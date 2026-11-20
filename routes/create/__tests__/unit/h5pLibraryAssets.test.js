import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { describe, expect, test } from '@jest/globals';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import LIBRARY_REGISTRY, { getNeededLibraries } from '../../config/h5pLibraryRegistry.js';

const TEST_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const LIBRARIES_DIRECTORY = path.resolve(TEST_DIRECTORY, '../../h5p-libs');

function readLibraryJson(machineName) {
  const registryEntry = LIBRARY_REGISTRY[machineName];
  expect(registryEntry).toBeDefined();

  const libraryDirectory = path.join(LIBRARIES_DIRECTORY, registryEntry.dirName);
  const libraryJsonPath = path.join(libraryDirectory, 'library.json');
  expect(fs.existsSync(libraryJsonPath)).toBe(true);

  return {
    libraryDirectory,
    libraryJson: JSON.parse(fs.readFileSync(libraryJsonPath, 'utf8'))
  };
}

function expectDeclaredDirectoryAssetsToExist(directoryName) {
  const libraryDirectory = path.join(LIBRARIES_DIRECTORY, directoryName);
  const libraryJsonPath = path.join(libraryDirectory, 'library.json');
  expect(fs.existsSync(libraryJsonPath)).toBe(true);

  const libraryJson = JSON.parse(fs.readFileSync(libraryJsonPath, 'utf8'));
  const declaredAssets = [
    ...(libraryJson.preloadedJs || []),
    ...(libraryJson.preloadedCss || [])
  ];

  for (const { path: relativePath } of declaredAssets) {
    const assetPath = path.join(libraryDirectory, relativePath);
    expect(fs.existsSync(assetPath)).toBe(true);

    if (relativePath.endsWith('.css')) {
      expectLocalCssAssetsToExist(assetPath);
    }
  }
}

function expectLocalCssAssetsToExist(cssPath) {
  const css = fs.readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const assetReferences = css.matchAll(/url\(\s*['"]?([^'"\s)]+)['"]?\s*\)/g);

  for (const [, reference] of assetReferences) {
    if (/^(?:data:|https?:|#)/.test(reference)) {
      continue;
    }

    const assetPath = path.resolve(path.dirname(cssPath), reference.split(/[?#]/, 1)[0]);
    expect(fs.existsSync(assetPath)).toBe(true);
  }
}

function expectDeclaredAssetsToExist(machineName) {
  const { libraryDirectory, libraryJson } = readLibraryJson(machineName);
  const declaredAssets = [
    ...(libraryJson.preloadedJs || []),
    ...(libraryJson.preloadedCss || [])
  ];

  for (const { path: relativePath } of declaredAssets) {
    const assetPath = path.join(libraryDirectory, relativePath);
    expect(fs.existsSync(assetPath)).toBe(true);

    if (relativePath.endsWith('.css')) {
      expectLocalCssAssetsToExist(assetPath);
    }
  }
}

describe('vendored H5P library assets', () => {
  test('Timeline ships its patched loader and complete declared runtime assets', () => {
    const { libraryJson } = readLibraryJson('H5P.Timeline');
    expect(libraryJson.preloadedDependencies).toContainEqual({ machineName: 'TimelineJS', majorVersion: 1, minorVersion: 1 });
    expectDeclaredDirectoryAssetsToExist('TimelineJS-1.1');
    const loader = 'js/storyjs-embed.js';
    const asset = fs.readFileSync(path.join(LIBRARIES_DIRECTORY, 'TimelineJS-1.1', loader));
    const manifest = JSON.parse(fs.readFileSync(path.resolve(LIBRARIES_DIRECTORY, '../config/h5p-runtime-manifest.json'), 'utf8'));
    const patch = manifest.patches.find(entry => entry.path === `h5p-libs/TimelineJS-1.1/${loader}`);
    expect(patch?.installedAssetSha256[loader]).toBe(createHash('sha256').update(asset).digest('hex'));
  });
  test('Find Multiple Hotspots1.0.1 keeps the exact native dependency and portable locally repaired asset closure', () => {
    const directory = path.join(LIBRARIES_DIRECTORY, 'H5P.ImageMultipleHotspotQuestion-1.0');
    expectDeclaredDirectoryAssetsToExist('H5P.ImageMultipleHotspotQuestion-1.0');
    const descriptor = JSON.parse(fs.readFileSync(path.join(directory, 'library.json'), 'utf8'));
    expect([descriptor.majorVersion, descriptor.minorVersion, descriptor.patchVersion]).toEqual([1, 0, 1]);
    expect(descriptor.preloadedDependencies).toContainEqual({ machineName: 'H5P.Question', majorVersion: 1, minorVersion: 4 });
    const main = fs.readFileSync(path.join(directory, 'image-multiple-hotspot-question.js'));
    const css = fs.readFileSync(path.join(directory, 'image-multiple-hotspot-question.css'), 'utf8');
    expect(css).toContain("url('h5p.svg')");
    expect(css).not.toMatch(/https?:\/\/h5p\.org/);
    const loader = fs.readFileSync(path.join(directory, 'h5p.svg'));
    expect(createHash('sha256').update(loader).digest('hex')).toBe('dafbb2661ab0d3c57e6337a030afaab359ea7bc01e3a0f61afb2658c84049ef0');
    const manifest = JSON.parse(fs.readFileSync(path.resolve(LIBRARIES_DIRECTORY, '../config/h5p-runtime-manifest.json'), 'utf8'));
    const correction = manifest.patches.find(entry => entry.paths?.includes('h5p-libs/H5P.ImageMultipleHotspotQuestion-1.0/image-multiple-hotspot-question.js'));
    expect(correction.sourceAssetSha256['image-multiple-hotspot-question.js']).toBe('d107ef9196e2907b80d59621d7de1c8f2c74963fb4871f5cba97e9a25f976629');
    expect(correction.installedAssetSha256['image-multiple-hotspot-question.js']).toBe(createHash('sha256').update(main).digest('hex'));
    expect(correction.upstream.unrelatedResumeScaffoldingImported).toBe(false);
  });
  test('Studio types with CREATE icon patches provide real SVG picker icons', () => {
    for (const directory of [
      'H5P.ImageMultipleHotspotQuestion-1.0',
      'H5P.ImpressPresentation-1.0',
      'H5P.PersonalityQuiz-1.0'
    ]) {
      const icon = fs.readFileSync(path.join(LIBRARIES_DIRECTORY, directory, 'icon.svg'), 'utf8');
      expect(icon).toMatch(/<svg\b/);
      expect(icon).toMatch(/<\/svg>/);
    }
  });

  test('all Studio target types include their complete dependency assets and CSS resources', () => {
    const targets = JSON.parse(fs.readFileSync(path.resolve(LIBRARIES_DIRECTORY, '../config/h5p-studio-targets.json'), 'utf8'));
    const checked = new Set();
    const visit = name => {
      if (checked.has(name)) return;
      checked.add(name);
      expectDeclaredDirectoryAssetsToExist(name);
      const descriptor = JSON.parse(fs.readFileSync(path.join(LIBRARIES_DIRECTORY, name, 'library.json'), 'utf8'));
      for (const dependency of [...(descriptor.preloadedDependencies || []), ...(descriptor.editorDependencies || []), ...(descriptor.dynamicDependencies || [])]) {
        visit(`${dependency.machineName}-${dependency.majorVersion}.${dependency.minorVersion}`);
      }
    };
    for (const target of targets.types) {
      const selected = getStudioCatalog().types.find(type => type.machineName === target.machineName);
      expect(selected).toBeDefined();
      expect(selected.mode).not.toBe('unavailable');
      visit(selected.library.replace(' ', '-'));
    }
  });
  test('Branching Scenario advertises its actual upstream core and editor requirements', () => {
    const { libraryJson } = readLibraryJson('H5P.BranchingScenario');
    expect(libraryJson.coreApi).toEqual({ majorVersion: 1, minorVersion: 28 });
    expect(libraryJson.editorDependencies).toContainEqual({ machineName: 'H5PEditor.BranchingScenario', majorVersion: 1, minorVersion: 5 });
  });
  test('H5P Studio libraries include their version-matched browser bundles', () => {
    const studioLibraryDirectories = [
      'H5P.Agamotto-1.6',
      'H5P.AudioRecorder-1.0',
      'H5P.CoursePresentation-1.26',
      'H5P.CoursePresentation-1.27',
      'H5P.BranchingScenario-1.9',
      'H5P.BranchingScenario-1.10',
      'H5P.DragQuestion-1.15',
      'H5PEditor.BranchingScenario-1.5',
      'H5PEditor.BranchingQuestion-1.0',
      'H5PEditor.CoursePresentation-1.26',
      'H5PEditor.InteractiveVideo-1.26',
      'jQuery.ui-1.10',
      'H5P.Crossword-0.5',
      'H5P.Dictation-1.3',
      'H5P.ExportableTextArea-1.3',
      'H5P.InteractiveBook-1.11',
      'H5P.InteractiveVideo-1.27',
      'H5P.InteractiveVideo-1.28',
      'H5P.MultiMediaChoice-0.3',
      'H5P.OpenEndedQuestion-1.0',
      'H5P.Questionnaire-1.3',
      'H5P.SimpleMultiChoice-1.1',
      'H5P.SortParagraphs-0.11',
      'H5PEditor.AudioRecorder-1.0',
      'H5PEditor.QuestionSetTextualEditor-1.3'
    ];

    for (const directoryName of studioLibraryDirectories) {
      expectDeclaredDirectoryAssetsToExist(directoryName);
    }
  });

  test('Documentation Tool dependency assets are present', () => {
    const libraries = getNeededLibraries(new Set(['documentation-tool']));

    for (const machineName of libraries) {
      expectDeclaredAssetsToExist(machineName);
    }
  });

  test('SingleChoiceSet1.11.86 preserves exact canonical-xAPI repair bytes and dependency provenance', () => {
    const directoryName = 'H5P.SingleChoiceSet-1.11';
    const directory = path.join(LIBRARIES_DIRECTORY, directoryName);
    expectDeclaredDirectoryAssetsToExist(directoryName);
    const descriptor = JSON.parse(fs.readFileSync(path.join(directory, 'library.json'), 'utf8'));
    expect([descriptor.majorVersion, descriptor.minorVersion, descriptor.patchVersion]).toEqual([1, 11, 86]);
    const main = 'scripts/single-choice-set.js';
    const digest = data => createHash('sha256').update(data).digest('hex');
    expect(digest(fs.readFileSync(path.join(directory, main))))
      .toBe('951d92dbc28294ca886e7cba134cd8a90f50d840a422d0142ad89e61c99012ef');
    const manifest = JSON.parse(fs.readFileSync(path.resolve(LIBRARIES_DIRECTORY, '../config/h5p-runtime-manifest.json'), 'utf8'));
    const entries = manifest.libraries.filter(entry => entry.directory === directoryName);
    expect(entries).toHaveLength(1);
    expect(entries[0].source).toBe('https://hub-api.h5p.org/v1/content-types/H5P.ThreeImage');
    expect(entries[0].archiveSha256).toBe('f683c04750f08d5349f0bf484c5a3438e8bb382a26277570d4a01460169d8818');
    expect(entries[0].installedAssetSha256[main]).toBe('2260f2f47fb73c986ab6c56366a3bf4db383bb7c207af48a28da48e91d2e93d3');
    const corrections = manifest.patches.filter(entry => entry.path === `h5p-libs/${directoryName}/${main}`);
    expect(corrections).toHaveLength(2);
    expect(corrections[0].sourceAssetSha256).toEqual({ [main]: '2260f2f47fb73c986ab6c56366a3bf4db383bb7c207af48a28da48e91d2e93d3' });
    expect(corrections[0].installedAssetSha256).toEqual({ [main]: 'ad097014a05334e82de48d77d46786c35df615b58566c4615773b2704a6bc354' });
    expect(corrections[0].source).toBe(entries[0].source);
    expect(corrections[0].archiveSha256).toBe(entries[0].archiveSha256);
    expect(corrections[0].upstreamVersion).toBe('1.11.86');
    const sortedJSON = value => Array.isArray(value) ? '[' + value.map(sortedJSON).join(', ') + ']'
      : value && typeof value === 'object' ? '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ': ' + sortedJSON(value[key])).join(', ') + '}'
        : JSON.stringify(value);
    expect(corrections.map(record => digest(sortedJSON(record)))).toEqual([
      'a2dd04f6471a593183db230e79c67a2969c45796f3ccf20f0caf19378bb4e380',
      '7c400a9e99ed56ef14e0fb8b782f051d604fae189a706e5849b1a31c70d84ad9'
    ]);
    expect(corrections[1].source).toBe(entries[0].source);
    expect(corrections[1].archiveSha256).toBe(entries[0].archiveSha256);
    expect(corrections[1].upstreamVersion).toBe('1.11.86');
    const expectedFiles = { ...entries[0].installedAssetSha256 };
    for (const correction of corrections) {
      expect(correction.sourceAssetSha256).toEqual({ [main]: expectedFiles[main] });
      Object.assign(expectedFiles, correction.installedAssetSha256);
    }

    const files = {};
    const walk = folder => {
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        if (['.git', 'node_modules', '.DS_Store'].includes(entry.name) || entry.name.endsWith('.d.ts')) continue;
        const filename = path.join(folder, entry.name);
        expect(entry.isSymbolicLink()).toBe(false);
        if (entry.isDirectory()) walk(filename);
        else if (entry.isFile()) files[path.relative(directory, filename).split(path.sep).join('/')] = digest(fs.readFileSync(filename));
      }
    };
    walk(directory);
    expect(files).toEqual(expectedFiles);
    // Match maintenance.py's sorted JSON inventory spelling; exact raw bytes
    // are also checked above, rather than rebaselining pre-existing lock drift.
    const serialized = '{' + Object.keys(files).sort().map(key => JSON.stringify(key) + ': ' + JSON.stringify(files[key])).join(', ') + '}';
    const lock = JSON.parse(fs.readFileSync(path.resolve(LIBRARIES_DIRECTORY, '../config/h5p-library-lock.json'), 'utf8'));
    expect(digest(serialized)).toBe('5467d28ea166344fd7c39d85cb67f760222ca8aaae9dc4b4f8a14cc5d8ef46a8');
    expect(lock.libraries[directoryName].sha256).toBe(digest(serialized));
  });

  test('Dictation1.3.9 keeps its complete asset closure and recorded keyboard-pause correction without changing shared Audio', () => {
    expectDeclaredDirectoryAssetsToExist('H5P.Dictation-1.3');
    expectDeclaredDirectoryAssetsToExist('H5P.Audio-1.5');
    const descriptor = JSON.parse(fs.readFileSync(path.join(LIBRARIES_DIRECTORY, 'H5P.Dictation-1.3/library.json'), 'utf8'));
    expect([descriptor.majorVersion, descriptor.minorVersion, descriptor.patchVersion]).toEqual([1, 3, 9]);
    const bundle = fs.readFileSync(path.join(LIBRARIES_DIRECTORY, 'H5P.Dictation-1.3/dist/h5p-dictation.js'));
    const manifest = JSON.parse(fs.readFileSync(path.resolve(LIBRARIES_DIRECTORY, '../config/h5p-runtime-manifest.json'), 'utf8'));
    const correction = manifest.patches.find(entry => entry.path === 'h5p-libs/H5P.Dictation-1.3/dist/h5p-dictation.js');
    expect(correction.sourceAssetSha256).toBe('c413771d987ce72bb762a1cb4201f57fceb01db94c9ab5208f2427bc7580efa9');
    expect(correction.installedAssetSha256).toBe(createHash('sha256').update(bundle).digest('hex'));
    expect(correction.reviewedUpstreamCandidate.applied).toBe(false);
    expect(correction.reviewedUpstreamSource.applied).toBe(false);
    expect(createHash('sha256').update(fs.readFileSync(path.join(LIBRARIES_DIRECTORY, 'H5P.Audio-1.5/scripts/audio.js'))).digest('hex'))
      .toBe('63d3de8c190aeec3e51210701f3b153295b6ba950e1ec3cdbc018113b0c02ee0');
  });

  test('Components assets used by composite content types are present', () => {
    expectDeclaredAssetsToExist('H5P.Components');
  });

  test('Document Export Page 1.5 uses its version-matched dependencies', () => {
    const { libraryJson } = readLibraryJson('H5P.DocumentExportPage');
    const dependencyNames = libraryJson.preloadedDependencies.map(({ machineName }) => machineName);

    expect(dependencyNames).toContain('H5P.JoubelUI');
    expect(dependencyNames).not.toContain('H5P.Components');
  });
});
