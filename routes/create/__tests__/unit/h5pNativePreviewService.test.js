import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, test, jest } from '@jest/globals';
import {
  renderMixedActivityPreview,
  renderNativeH5PPreview,
  resolveNativePreviewAssets
} from '../../services/h5pNativePreviewService.js';

async function writeLibrary(basePath, name, libraryJson, assets = {}) {
  const libraryPath = path.join(basePath, name);
  await fs.mkdir(libraryPath, { recursive: true });
  await fs.writeFile(path.join(libraryPath, 'library.json'), JSON.stringify(libraryJson));
  for (const [relativePath, content] of Object.entries(assets)) {
    const assetPath = path.join(libraryPath, relativePath);
    await fs.mkdir(path.dirname(assetPath), { recursive: true });
    await fs.writeFile(assetPath, content);
  }
}

describe('native H5P preview service', () => {
  test('renders mixed activities as isolated question players with responsive height forwarding', () => {
    const html = renderMixedActivityPreview({
      title: 'Mixed <Activity>',
      items: [
        { title: 'Question 1', url: '/preview/one' },
        { title: 'Question 2', url: '/preview/two' }
      ]
    });

    expect(html).toContain('&lt;Activity&gt;');
    expect(html).toContain('data-src="/preview/one"');
    expect(html).toContain('data-src="/preview/two"');
    expect(html).toContain('stagedLoader');
    expect(html).toContain('}, 500);');
    expect(html).toContain('Math.min(frames.length, 4)');
    expect(html.match(/class="mixed-item-frame"/g)).toHaveLength(2);
    expect(html).toContain("candidate.contentWindow === event.source");
    expect(html).toContain("type: 'tlef:h5p-preview-height'");
    expect(html).toContain('Object.keys(scores).length === scoredFrames.length');
  });

  test('submits only scored players, while reflection completion cannot fabricate a grade', () => {
    const html = renderMixedActivityPreview({ items: [
      { title: 'Notes', url: '/notes', scored: false },
      { title: 'Map', url: '/map' },
      { title: 'Question', url: '/question' }
    ], scoreEndpoint: '/score' });
    expect(html).toContain('data-scored="false"');
    const frames = [false, true, true].map((scored, index) => ({
      dataset: { scored: String(scored), src: `/item-${index}` }, contentWindow: {}, addEventListener() {}, closest: () => ({ dataset: {} })
    }));
    let handler;
    const fetch = jest.fn();
    vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
      document: { querySelectorAll: () => frames, body: { scrollHeight: 260 }, documentElement: { scrollHeight: 260 } },
      window: { parent: { postMessage() {} }, addEventListener: (name, callback) => { if (name === 'message') handler = callback; }, setInterval: () => 1 }, fetch
    });
    const answer = (frame, raw, max, questionId = 'authored-id') => handler({ source: frame.contentWindow, data: {
      type: 'tlef:h5p-xapi', questionId, statement: { verb: { id: 'http://adlnet.gov/expapi/verbs/completed' }, result: { score: { raw, max } } }
    } });
    answer(frames[0], 999, 999);
    answer(frames[1], 2, 2);
    answer(frames[1], 2, 2, 'another-id-from-the-same-player');
    expect(fetch).not.toHaveBeenCalled();
    answer(frames[2], 1, 1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ score: 3, maxScore: 3 });
  });

  test('a reflection-only Mixed Activity does not submit a score', () => {
    const html = renderMixedActivityPreview({ items: [{ title: 'Scaffold', url: '/write', scored: false }], scoreEndpoint: '/score' });
    const frame = { dataset: { scored: 'false', src: '/write' }, contentWindow: {}, addEventListener() {} };
    let handler;
    const fetch = jest.fn();
    vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
      document: { querySelectorAll: () => [frame], body: { scrollHeight: 260 }, documentElement: { scrollHeight: 260 } },
      window: { parent: { postMessage() {} }, addEventListener: (name, callback) => { if (name === 'message') handler = callback; }, setInterval: () => 1 }, fetch
    });
    handler({ source: frame.contentWindow, data: { type: 'tlef:h5p-xapi', statement: {
      verb: { id: 'http://adlnet.gov/expapi/verbs/completed' }, result: { score: { raw: 1, max: 1 } }
    } } });
    expect(fetch).not.toHaveBeenCalled();
  });

  test.each(['H5P.GameMap 1.5', 'H5P.SpeakTheWordsSet 1.3', 'H5P.Summary 1.10', 'H5P.MemoryGame 1.3', 'H5P.ImagePair 1.4'])('%s bridge forwards its final root score without child answer scores', async library => {
    const libraryPath = await fs.mkdtemp(path.join(os.tmpdir(), 'tlef-map-bridge-'));
    const [machineName, version] = library.split(' ');
    const [majorVersion, minorVersion] = version.split('.').map(Number);
    try {
      await writeLibrary(libraryPath, `${machineName}-${version}`, { machineName, majorVersion, minorVersion });
      const html = await renderNativeH5PPreview({ library, metadata: {
        title: 'Speech or map', preloadedDependencies: [{ machineName, majorVersion, minorVersion }]
      }, parameters: {} }, { libraryPath, xapiBridge: { questionId: 'map-question' } });
      let handler;
      const postMessage = jest.fn();
      const document = { createElement: () => ({}), getElementById: () => null };
      const H5P = { jQuery: () => ({ ready: callback => callback() }), init() {}, newRunnable: () => ({}), instances: [],
        externalDispatcher: { on: (name, callback) => { if (name === 'xAPI') handler = callback; } } };
      const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
      vm.runInNewContext(scripts.at(-1)[1], { H5P, document, window: { parent: { postMessage }, setTimeout() {} } });
      const event = (subContentId, verb) => ({ data: { statement: {
        object: { definition: { extensions: { 'http://h5p.org/x-api/h5p-subContentId': subContentId } } },
        verb: { id: `http://adlnet.gov/expapi/verbs/${verb}` }, result: { score: { raw: 2, max: 2 } }
      } } });
      const finalVerb = library.startsWith('H5P.Summary ') ? 'answered' : 'completed';
      const intermediateVerb = finalVerb === 'answered' ? 'completed' : 'answered';
      handler(event('child-stage', 'completed'));
      handler(event('child-stage', 'answered'));
      handler(event('preview-container', intermediateVerb));
      expect(postMessage).not.toHaveBeenCalled();
      handler(event('preview-container', finalVerb));
      expect(postMessage).toHaveBeenCalledTimes(1);
      expect(postMessage.mock.calls[0][0]).toMatchObject({ type: 'tlef:h5p-xapi', questionId: 'map-question' });
    } finally { await fs.rm(libraryPath, { recursive: true, force: true }); }
  });

  test('loads transitive runtime dependencies before their parent library', async () => {
    const libraryPath = await fs.mkdtemp(path.join(os.tmpdir(), 'tlef-h5p-preview-'));
    try {
      await writeLibrary(libraryPath, 'H5P.Child-1.0', {
        machineName: 'H5P.Child',
        majorVersion: 1,
        minorVersion: 0,
        preloadedJs: [{ path: 'child.js' }]
      }, { 'child.js': 'window.Child = true;' });
      await writeLibrary(libraryPath, 'H5P.Parent-1.0', {
        machineName: 'H5P.Parent',
        majorVersion: 1,
        minorVersion: 0,
        preloadedDependencies: [{ machineName: 'H5P.Child', majorVersion: 1, minorVersion: 0 }],
        preloadedJs: [{ path: 'parent.js' }],
        preloadedCss: [{ path: 'parent.css' }]
      }, {
        'parent.js': 'window.Parent = true;',
        'parent.css': '.parent {}'
      });

      const assets = await resolveNativePreviewAssets({
        preloadedDependencies: [{ machineName: 'H5P.Parent', majorVersion: 1, minorVersion: 0 }]
      }, { libraryPath });

      expect(assets.jsFiles).toEqual([
        'H5P.Child-1.0/child.js',
        'H5P.Parent-1.0/parent.js'
      ]);
      expect(assets.cssFiles).toEqual(['H5P.Parent-1.0/parent.css']);
      expect(assets.missingFiles).toEqual([]);
    } finally {
      await fs.rm(libraryPath, { recursive: true, force: true });
    }
  });

  test('renders the canonical root document and safely serializes authored text', async () => {
    const libraryPath = await fs.mkdtemp(path.join(os.tmpdir(), 'tlef-h5p-preview-'));
    try {
      await writeLibrary(libraryPath, 'H5P.Example-1.0', {
        machineName: 'H5P.Example',
        majorVersion: 1,
        minorVersion: 0,
        preloadedJs: [{ path: 'example.js' }]
      }, { 'example.js': 'window.Example = true;' });

      const html = await renderNativeH5PPreview({
        library: 'H5P.Example 1.0',
        metadata: {
          title: 'Example',
          mainLibrary: 'H5P.Example',
          preloadedDependencies: [{ machineName: 'H5P.Example', majorVersion: 1, minorVersion: 0 }]
        },
        parameters: { text: '</script><script>alert("unsafe")</script>' }
      }, { libraryPath });

      expect(html).toContain('H5P.Example 1.0');
      // Official composite overlays locate this container in the parent page.
      expect(html).toContain('id="h5p-native-preview" class="h5p-content h5p-container');
      expect(html).toContain('H5P.Example-1.0/example.js');
      expect(html).not.toContain('</script><script>alert');
      expect(html).toContain('\\u003c/script\\u003e');
      expect(html).toContain("type: 'tlef:h5p-preview-height'");
      expect(html).toContain("observe(document.getElementById('h5p-native-preview'))");
      // Install after the real runtime and before its first runnable is made.
      const navigationSupport = html.indexOf('function installInteractiveBookNavigationSupport');
      expect(navigationSupport).toBeGreaterThan(html.indexOf('H5P.Example-1.0/example.js'));
      expect(navigationSupport).toBeLessThan(html.indexOf('var instance = H5P.newRunnable'));
    } finally {
      await fs.rm(libraryPath, { recursive: true, force: true });
    }
  });

  test('fails explicitly when a declared runtime asset is absent', async () => {
    const libraryPath = await fs.mkdtemp(path.join(os.tmpdir(), 'tlef-h5p-preview-'));
    try {
      await writeLibrary(libraryPath, 'H5P.Broken-1.0', {
        machineName: 'H5P.Broken',
        majorVersion: 1,
        minorVersion: 0,
        preloadedJs: [{ path: 'missing.js' }]
      });

      await expect(renderNativeH5PPreview({
        library: 'H5P.Broken 1.0',
        metadata: {
          title: 'Broken',
          mainLibrary: 'H5P.Broken',
          preloadedDependencies: [{ machineName: 'H5P.Broken', majorVersion: 1, minorVersion: 0 }]
        },
        parameters: {}
      }, { libraryPath })).rejects.toMatchObject({
        code: 'MISSING_H5P_PREVIEW_ASSETS'
      });
    } finally {
      await fs.rm(libraryPath, { recursive: true, force: true });
    }
  });
});
