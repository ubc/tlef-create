import { expect, test } from '@jest/globals';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { collectTemplateMedia, studioMediaPaths } from '../../services/h5pStudioSemantics.js';
import { copyMediaReferences } from '../../services/authoring/artifactVersionService.js';
import { virtualTourOwnedFixture } from '../fixtures/virtualTourOwnedFixture.js';

test.each(['reading', 'all'])('native-fork %s copies real owned files and preserves opaque teacher metadata', actions => {
  const { source, files } = virtualTourOwnedFixture({ actions, audio: true });
  const parameters = source.parameters, image = parameters.threeImage.scenes[0].scenesrc;
  const popup = parameters.threeImage.scenes[0].interactions.find(item => item.action.library === 'H5P.AdvancedText 1.1').action;
  // Both fields survive the real SDK save/reopen oracle. Adding mime also
  // checks that attribution cannot become a fictitious media inventory entry.
  image.copyright.path = image.path;
  image.copyright.mime = 'image/png';
  image.copyright.extra = [{ path: image.path, nested: { path: image.path } }];
  popup.metadata.path = image.path;
  popup.metadata.mime = 'image/png';
  popup.metadata.opaque = { params: { path: image.path, mime: 'image/png' } };
  const before = structuredClone(parameters);
  const media = collectTemplateMedia(source.library, parameters, getStudioCatalog().libraries, 'teacher-source');
  expect(new Set(media.keys())).toEqual(new Set(files.keys()));
  const mapped = copyMediaReferences(parameters, media);
  expect(parameters).toEqual(before);
  const mappedImage = mapped.threeImage.scenes[0].scenesrc;
  const mappedPopup = mapped.threeImage.scenes[0].interactions.find(item => item.action.library === 'H5P.AdvancedText 1.1').action;
  expect(mappedImage.path).toBe(`../content/teacher-source/${image.path}`);
  expect(mappedImage.copyright).toEqual(image.copyright);
  expect(mappedPopup.metadata).toEqual(popup.metadata);
  expect(mappedPopup.params.text).toBe(popup.params.text);
  expect(new Set(studioMediaPaths(mapped))).toEqual(new Set([...files.keys()].map(path => `../content/teacher-source/${path}`)));
  expect(studioMediaPaths(mapped)).toHaveLength(studioMediaPaths(parameters).length);
  mappedImage.copyright.extra[0].nested.path = 'independent output';
  mappedPopup.metadata.opaque.params.path = 'independent output';
  expect(parameters).toEqual(before);
});

test('opaque MIME/path pairs never become saved-file checks, while media arrays and nested child params do', () => {
  const parameters = {
    audio: [{ path: 'audio/one.wav', mime: 'audio/wav', copyright: { path: 'opaque/license', mime: 'text/plain' } }],
    child: { params: { image: { path: 'images/one.png', mime: 'image/png' } },
      metadata: { path: 'opaque/teacher', mime: 'image/png', nested: [{ path: 'opaque/nested', mime: 'text/plain' }] } }
  };
  expect(studioMediaPaths(parameters)).toEqual(['audio/one.wav', 'images/one.png']);
});

test('unknown paths, primitives and optional null attribution are copied without granting file access', () => {
  const parameters = { data: [null, false, 3, 'plain', { path: 'unmapped', copyright: null, metadata: null }] };
  const copied = copyMediaReferences(parameters, new Map());
  expect(copied).toEqual(parameters);
  expect(copied).not.toBe(parameters);
  expect(copied.data[4]).not.toBe(parameters.data[4]);
});
