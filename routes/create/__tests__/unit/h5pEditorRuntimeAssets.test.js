import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, jest, test } from '@jest/globals';
import { getEditor, initializeLumi, renderPlayerPage, rewriteLtiAssetUrls } from '../../services/lumiService.js';
import vm from 'node:vm';
import { H5P_CORE_API, H5P_RUNTIME_REVISION, H5P_CORE_STYLES } from '../../config/h5pRuntime.js';
import { IMAGE_PAIR_EDITOR_SUPPORT_URL, imagePairEditorTextSupportScript } from '../../services/imagePairEditorSemantics.js';
import { IMAGE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL, imageHotspotQuestionEditorTextSupportScript } from '../../services/imageHotspotQuestionEditorSemantics.js';
import { MULTIMEDIA_CHOICE_EDITOR_SUPPORT_URL, multimediaChoiceEditorTextSupportScript } from '../../services/multimediaChoiceEditorSemantics.js';
import { AUDIO_DICTATION_EDITOR_SUPPORT_URL, audioDictationEditorTextSupportScript } from '../../services/audioDictationEditorSemantics.js';
import { IMAGE_SEQUENCING_EDITOR_SUPPORT_URL, imageSequencingEditorTextSupportScript } from '../../services/imageSequencingEditorSemantics.js';
import { IMAGE_MULTIPLE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL, imageMultipleHotspotQuestionEditorTextSupportScript } from '../../services/imageMultipleHotspotQuestionEditorSemantics.js';
import { OWNED_IMAGE_DESCRIPTION_EDITOR_SUPPORT_URL, ownedImageDescriptionEditorDescriptors, ownedImageDescriptionEditorSupportScript } from '../../services/ownedImageDescriptionEditorCompatibility.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';

const TEST_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const CREATE_DIRECTORY = path.resolve(TEST_DIRECTORY, '../..');

function runtimeUrlToFile(url) {
  const pathname = new URL(url, 'http://localhost').pathname;

  if (pathname.includes('/h5p-editor/runtime/core/')) {
    return path.join(
      CREATE_DIRECTORY,
      'h5p-core',
      pathname.replace(/^.*\/h5p-editor\/runtime\/core\//, '')
    );
  }

  if (pathname.includes('/h5p-editor/runtime/editor/')) {
    return path.join(
      CREATE_DIRECTORY,
      'h5p-editor-core',
      pathname.replace(/^.*\/h5p-editor\/runtime\/editor\//, '')
    );
  }

  return null;
}

describe('H5P Studio runtime assets', () => {
  test('renders a responsive native player without the demo download link', () => {
    const html = renderPlayerPage({
      contentId: '123', downloadPath: '/download/123', styles: ['/native.css'],
      scripts: ['/api/create/h5p-editor/runtime/core/js/jquery.js', '/api/create/h5p-editor/runtime/core/js/h5p.js'],
      integration: { title: '</script><script>alert(1)</script>' }
    });
    expect(html).toContain('name="viewport" content="width=device-width, initial-scale=1"');
    expect(html.indexOf('jquery.js')).toBeLessThan(html.indexOf('h5p-jquery-bridge.js'));
    expect(html.indexOf('h5p-jquery-bridge.js')).toBeLessThan(html.indexOf('/core/js/h5p.js'));
    expect(html).not.toContain('>Download</button>');
    expect(html).not.toContain('</script><script>alert(1)');
    expect(html).toContain('data-content-id="123"');
  });
  test('resolves preview media inside the authenticated activity content directory', async () => {
    const { h5pPlayer } = await initializeLumi();
    expect(h5pPlayer.urlGenerator.contentFilesUrl('12345')).toBe('/api/create/h5p-editor/runtime/content/12345');
    expect(h5pPlayer.urlGenerator.contentFilesUrl('67890')).toBe('/api/create/h5p-editor/runtime/content/67890');
  });
  test('initializes a single-choice nested library exactly once', () => {
    const ns = { createOption: () => '', widgets: {} };
    vm.runInNewContext(fs.readFileSync(path.join(CREATE_DIRECTORY, 'h5p-editor-core/scripts/h5peditor-library.js'), 'utf8'), { ns, H5P: { EventDispatcher: function () {} } });
    const select = { html: () => select, change: () => select, hide: () => select, children: () => ({ val: () => 'H5P.Column 1.18' }) };
    const instance = {
      params: { library: 'H5P.Column 1.18' }, $select: select,
      $myField: { children: () => ({ hide: () => {} }) }, $clearfix: { hide: () => {} },
      loadLibrary: jest.fn(), updateCopyPasteButtons: jest.fn()
    };
    ns.Library.prototype.librariesLoaded.call(instance, [{ uberName: 'H5P.Column 1.18', title: 'Column' }]);
    expect(instance.loadLibrary).toHaveBeenCalledTimes(1);
    expect(instance.loadLibrary).toHaveBeenCalledWith('H5P.Column 1.18', true);
  });

  test('falls back to the standard widget if an optional custom widget is absent', () => {
    const chain = new Proxy({}, { get: () => () => chain });
    const H5P = { jQuery: () => chain, EventDispatcher: function () {} };
    H5P.EventDispatcher.prototype.trigger = () => {};
    const append = jest.fn();
    const H5PEditor = { getNextFieldId: () => 'field', createImportance: () => '', DefaultList: function () { this.appendTo = append; } };
    const context = vm.createContext({ H5P, H5PEditor });
    vm.runInContext(fs.readFileSync(path.join(CREATE_DIRECTORY, 'h5p-editor-core/scripts/h5peditor-semantic-structure.js'), 'utf8'), context);
    vm.runInContext('new H5PEditor.SemanticStructure({name: "items", type: "list", widgets: [{name: "MissingWidget"}]}, {name: "DefaultList"}).appendTo({})', context);
    expect(append).toHaveBeenCalledTimes(1);
  });
  test('shares one Lumi runtime across concurrent startup callers', async () => {
    const [first, second] = await Promise.all([initializeLumi(), initializeLumi()]);

    expect(first.h5pEditor).toBe(second.h5pEditor);
    expect(first.h5pPlayer).toBe(second.h5pPlayer);
  });

  test('the official editor model references runtime source assets and all seven exact application-owned text support scripts', async () => {
    await initializeLumi();
    const model = await getEditor().render(undefined, 'en', {
      id: 'runtime-asset-test',
      name: 'Runtime asset test',
      type: 'local'
    });
    const assetUrls = [...(model.scripts || []), ...(model.styles || [])];

    const patched = [...model.scripts, ...model.integration.editor.assets.js].filter(url => /h5peditor-(library|semantic-structure)\.js/.test(url));
    expect(patched.length).toBeGreaterThan(0);
    expect(patched.every(url => new URL(url, 'http://localhost').searchParams.get('createRevision') === H5P_RUNTIME_REVISION)).toBe(true);
    expect(getEditor().config.coreApiVersion).toEqual(H5P_CORE_API);
    for (const asset of H5P_CORE_STYLES) {
      expect(model.styles.some(url => url.includes(`/core/${asset}?`))).toBe(true);
      expect(model.integration.editor.assets.css.some(url => url.includes(`/core/${asset}?`))).toBe(true);
    }

    expect(assetUrls.length).toBeGreaterThan(0);
    expect(model.scripts.filter(url => url === IMAGE_PAIR_EDITOR_SUPPORT_URL)).toHaveLength(1);
    expect(model.integration.editor.assets.js.filter(url => url === IMAGE_PAIR_EDITOR_SUPPORT_URL)).toHaveLength(1);
    expect(imagePairEditorTextSupportScript()).toContain('ns.widgets.createImagePairTaskText');
    expect(model.scripts.filter(url => url === IMAGE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL)).toHaveLength(1);
    expect(model.integration.editor.assets.js.filter(url => url === IMAGE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL)).toHaveLength(1);
    expect(imageHotspotQuestionEditorTextSupportScript()).toContain('ns.widgets.createImageHotspotQuestionPlainText');
    expect(model.scripts.filter(url => url === MULTIMEDIA_CHOICE_EDITOR_SUPPORT_URL)).toHaveLength(1);
    expect(model.integration.editor.assets.js.filter(url => url === MULTIMEDIA_CHOICE_EDITOR_SUPPORT_URL)).toHaveLength(1);
    expect(multimediaChoiceEditorTextSupportScript()).toContain('ns.widgets.createMultimediaChoicePlainText');
    expect(model.scripts.filter(url => url === AUDIO_DICTATION_EDITOR_SUPPORT_URL)).toHaveLength(1);
    expect(model.integration.editor.assets.js.filter(url => url === AUDIO_DICTATION_EDITOR_SUPPORT_URL)).toHaveLength(1);
    expect(audioDictationEditorTextSupportScript()).toContain('ns.widgets.createAudioDictationPlainText');
    expect(model.scripts.filter(url => url === IMAGE_SEQUENCING_EDITOR_SUPPORT_URL)).toHaveLength(1);
    expect(model.integration.editor.assets.js.filter(url => url === IMAGE_SEQUENCING_EDITOR_SUPPORT_URL)).toHaveLength(1);
    expect(imageSequencingEditorTextSupportScript()).toContain('ns.widgets.createImageSequencingPlainText');
    expect(model.scripts.filter(url => url === IMAGE_MULTIPLE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL)).toHaveLength(1);
    expect(model.integration.editor.assets.js.filter(url => url === IMAGE_MULTIPLE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL)).toHaveLength(1);
    expect(imageMultipleHotspotQuestionEditorTextSupportScript()).toContain('ns.widgets.createImageMultipleHotspotQuestionPlainText');
    expect(model.scripts.filter(url => url === OWNED_IMAGE_DESCRIPTION_EDITOR_SUPPORT_URL)).toHaveLength(1);
    expect(model.integration.editor.assets.js.filter(url => url === OWNED_IMAGE_DESCRIPTION_EDITOR_SUPPORT_URL)).toHaveLength(1);
    const descriptionSupport = ownedImageDescriptionEditorSupportScript(ownedImageDescriptionEditorDescriptors(getStudioCatalog().libraries));
    expect(descriptionSupport).toContain('scoped.createOwnedImageTextCompatibility = true');
    expect(() => new vm.Script(descriptionSupport)).not.toThrow();
    for (const url of assetUrls) {
      if ([IMAGE_PAIR_EDITOR_SUPPORT_URL, IMAGE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL, MULTIMEDIA_CHOICE_EDITOR_SUPPORT_URL, AUDIO_DICTATION_EDITOR_SUPPORT_URL, IMAGE_SEQUENCING_EDITOR_SUPPORT_URL, IMAGE_MULTIPLE_HOTSPOT_QUESTION_EDITOR_SUPPORT_URL, OWNED_IMAGE_DESCRIPTION_EDITOR_SUPPORT_URL].includes(url)) continue;
      const assetPath = runtimeUrlToFile(url);
      expect(assetPath).not.toBeNull();
      expect(fs.existsSync(assetPath)).toBe(true);
    }

    const expectBridgeBeforeCore = scripts => {
      const jqueryIndex = scripts.findIndex(url => /\/core\/js\/jquery\.js(?:\?|$)/.test(url));
      const bridgeIndex = scripts.findIndex(url => /\/core\/js\/h5p-jquery-bridge\.js(?:\?|$)/.test(url));
      const coreIndex = scripts.findIndex(url => /\/core\/js\/h5p\.js(?:\?|$)/.test(url));

      expect(jqueryIndex).toBeGreaterThanOrEqual(0);
      expect(bridgeIndex).toBe(jqueryIndex + 1);
      expect(coreIndex).toBe(bridgeIndex + 1);
    };

    expectBridgeBeforeCore(model.scripts);
    expectBridgeBeforeCore(model.integration.editor.assets.js);
  });

  test('authors receive installed types without Hub installation permission', async () => {
    await initializeLumi();
    // Test local availability/permissions independently from H5P Hub uptime.
    const hub = jest.spyOn(getEditor().contentTypeCache, 'get').mockResolvedValue([]);
    try {
    const cache = await getEditor().getContentTypeCache({
      id: 'content-type-test',
      name: 'Content type test',
      type: 'local'
    });

    expect(cache.libraries.length).toBeGreaterThan(0);
    expect(cache.libraries.every(library => library.installed)).toBe(true);
    expect(cache.libraries.every(library => library.canInstall === false)).toBe(true);
    expect(cache.libraries.find(library => library.machineName === 'H5P.Dictation')).toMatchObject({ majorVersion: 1, minorVersion: 3 });
    expect(cache.libraries.find(library => library.machineName === 'H5P.BranchingScenario')).toMatchObject({ majorVersion: 1, minorVersion: 10, patchVersion: 1 });
    } finally { hub.mockRestore(); }
  });
  test('the configured Lumi editor specializes only MMC client semantics while preserving server and unrelated Image semantics', async () => {
    await initializeLumi();
    const editor = getEditor(), library = { machineName: 'H5P.MultiMediaChoice', majorVersion: 0, minorVersion: 3 };
    const before = await editor.libraryManager.getSemantics(library);
    const client = await editor.getLibraryData(library.machineName, 0, 3, 'en');
    const l10n = client.semantics.find(field => field.name === 'l10n');
    expect(l10n.common).toBe(false);
    expect(l10n.fields.find(field => field.name === 'result')).toMatchObject({ widget: 'createMultimediaChoicePlainText', maxLength: 255 });
    expect(client.semantics.find(field => field.name === 'question').widget).toBe('html');
    expect(await editor.libraryManager.getSemantics(library)).toEqual(before);
    const image = await editor.getLibraryData('H5P.Image', 1, 1, 'en');
    expect(image.semantics.find(field => field.name === 'alt').widget).toBe('showWhen');
    expect(image.semantics.find(field => field.name === 'alt')).not.toHaveProperty('maxLength');
    expect(image.semantics.find(field => field.name === 'contentName').common).toBe(true);
  });

  test('the configured Lumi manager removes only Dictation1.3 serialized transcript limit and its client restores the native visible limit', async () => {
    await initializeLumi();
    const editor = getEditor(), library = { machineName: 'H5P.Dictation', majorVersion: 1, minorVersion: 3 };
    const transcript = semantics => semantics.find(field => field.name === 'sentences').field.fields.find(field => field.name === 'text');
    const rawPath = path.join(CREATE_DIRECTORY, 'h5p-libs/H5P.Dictation-1.3/semantics.json');
    const original = fs.readFileSync(rawPath, 'utf8');
    const server = await editor.libraryManager.getSemantics(library);
    const client = await editor.getLibraryData('H5P.Dictation', 1, 3, 'en');
    expect(transcript(server)).not.toHaveProperty('maxLength');
    expect(transcript(client.semantics)).toMatchObject({ maxLength: 1000, widget: 'createAudioDictationPlainText' });
    expect(client.semantics.find(field => field.name === 'l10n').common).toBe(false);
    expect(client.semantics.find(field => field.name === 'taskDescription').widget).toBe('html');
    const legacy = await editor.libraryManager.getSemantics({ ...library, minorVersion: 4 });
    expect(transcript(legacy).maxLength).toBe(1000);
    expect(fs.readFileSync(rawPath, 'utf8')).toBe(original);
  });

  test('the configured native exporter streams the original Dictation license with a portable name while preserving runtime bytes', async () => {
    await initializeLumi();
    const pending = [];
    const zip = { addReadStream(stream, name) {
      pending.push((async () => {
        const chunks = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
        return { name, bytes: Buffer.concat(chunks) };
      })());
    } };
    await getEditor().packageExporter.addLibraryFiles({ preloadedDependencies: [
      { machineName: 'H5P.Dictation', majorVersion: 1, minorVersion: 3 }
    ] }, zip);
    const files = await Promise.all(pending);
    expect(files.filter(file => file.name === 'H5P.Dictation-1.3/LICENSE.txt')).toHaveLength(1);
    expect(files.some(file => file.name === 'H5P.Dictation-1.3/LICENSE')).toBe(false);
    for (const [name, source] of [
      ['H5P.Dictation-1.3/LICENSE.txt', 'H5P.Dictation-1.3/LICENSE'],
      ['H5P.Dictation-1.3/dist/h5p-dictation.js', 'H5P.Dictation-1.3/dist/h5p-dictation.js'],
      ['H5P.Audio-1.5/scripts/audio.js', 'H5P.Audio-1.5/scripts/audio.js']
    ]) expect(files.find(file => file.name === name)?.bytes).toEqual(fs.readFileSync(path.join(CREATE_DIRECTORY, 'h5p-libs', source)));
  });

  test('official editor rejects invalid required fields before Lumi saves', () => {
    const ns = {};
    vm.runInNewContext(fs.readFileSync(path.join(CREATE_DIRECTORY, 'h5p-editor-core/scripts/h5peditor-library-selector.js'), 'utf8'), {
      ns, H5P: { EventDispatcher: function () {} }, window: {}, document: {}
    });
    const validate = jest.fn().mockReturnValue(false);
    const form = { metadataForm: { children: [] }, children: [{ validate }], params: { answer: '' } };
    expect(ns.LibrarySelector.prototype.getParams.call({ form })).toBe(false);
    validate.mockReturnValue(true);
    expect(ns.LibrarySelector.prototype.getParams.call({ form })).toBe(form.params);
  });

});

test('Canvas player assets use the public runtime origin, not authenticated Studio paths', () => {
  const html = renderPlayerPage({contentId:'123', styles:['/api/create/h5p-editor/runtime/libraries/Test-1.0/style.css'],
    scripts:['/api/create/h5p-editor/runtime/core/js/jquery.js'],
    integration:{baseUrl:'/api/create/h5p-editor/runtime',contents:{'cid-123':{contentUrl:'/api/create/h5p-editor/runtime/content/123'}}}});
  const result = rewriteLtiAssetUrls(html,'http://localhost:8051/');
  expect(result).not.toContain('/h5p-editor/runtime');
  expect(result).toContain('http://localhost:8051/api/create/h5p/core/js/jquery.js');
  expect(result).toContain('http://localhost:8051/api/create/h5p/libraries/Test-1.0/style.css');
  expect(result).toContain('http://localhost:8051/api/create/h5p/content/123');
});
