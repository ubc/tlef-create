// Runnable output candidate, not activated product support. Initial teacher
// authoring only; no imported, adopted or generated source is ever repaired.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Writable, Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { collageTextCallback, sliderTextCallback } from '../../routes/create/services/ownedImageDescriptionEditorCompatibility.js';
import { getOwnedImageDescriptionNativeCodec } from '../../routes/create/services/ownedImageDescriptionNativeCodec.js';
import { projectOwnedImageDescriptionSummary } from '../../routes/create/services/ownedMediaPolicies/ownedImageDescriptionPolicy.js';
import { syntheticMemoryPng } from './memoryGameFixtures.mjs';
import { H5P_CORE_API } from '../../routes/create/config/h5pRuntime.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url), H5P = require('@lumieducation/h5p-server');
const SemanticsEnforcer = require('@lumieducation/h5p-server/build/src/SemanticsEnforcer.js').default;
const DependencyGetter = require('@lumieducation/h5p-server/build/src/DependencyGetter.js').default;
const fifth = 'output/h5p-ai-batch20-preparation/foundation-fifth-8b22bc1eb188481c81eac688ab99e5ba';
export const ownedDescriptionSourceBasis = Object.freeze({ directory: fifth,
  collage: 'save-1-stored.json', 'image-slider': 'save-4-stored.json',
  qualification: 'Genuine FIFTH supplies initial structure/defaults only, not its failed text codec. This fixture explicitly authors new teacher strings through approved callback + actual unchanged SDK S. SIXTH measured native Save/reopen/display passed separately; no imported/adopted source is repaired.' });
// Static authored fixture structure is copied from the genuine native Save.
// No canonical fixture imports generated output or depends on runtime proof files.
const authoredNativeStructure = {
  "collage": {
    "metadata": {
      "defaultLanguage": "en",
      "embedTypes": [
        "iframe"
      ],
      "language": "en",
      "license": "U",
      "mainLibrary": "H5P.Collage",
      "preloadedDependencies": [
        {
          "machineName": "H5P.Collage",
          "majorVersion": 0,
          "minorVersion": 3
        }
      ],
      "title": "Synthetic teacher collage descriptions",
      "extraTitle": "Synthetic teacher collage descriptions"
    },
    "params": {
      "collage": {
        "template": "1-1",
        "options": {
          "heightRatio": 0.75,
          "spacing": 0.5,
          "frame": true
        },
        "clips": [
          {
            "image": {
              "height": 405,
              "mime": "image/png",
              "path": "images/image-94Y6NUUH.png",
              "width": 720,
              "copyright": {
                "license": "U"
              }
            },
            "scale": 1,
            "offset": {
              "top": 0,
              "left": 0
            },
            "alt": "Teacher existing alt 0: xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx \"quotes\" 'apostrophe' &amp; literal &amp; 中文 😀 2 &lt; 3 &gt; 1 alt0",
            "title": "Teacher existing hover 0: xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx \"quotes\" 'apostrophe' &amp; literal &amp; 中文 😀 2 &lt; 3 &gt; 1 hover0"
          },
          {
            "image": {
              "height": 512,
              "mime": "image/png",
              "path": "images/image-a5dTf2bP.png",
              "width": 1024,
              "copyright": {
                "license": "U"
              }
            },
            "scale": 1,
            "offset": {
              "top": 0,
              "left": 0
            },
            "alt": "Teacher existing alt 1: xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx \"quotes\" 'apostrophe' &amp; literal &amp; 中文 😀 2 &lt; 3 &gt; 1 alt1"
          }
        ]
      }
    }
  },
  "image-slider": {
    "metadata": {
      "defaultLanguage": "en",
      "embedTypes": [
        "iframe"
      ],
      "language": "en",
      "license": "U",
      "mainLibrary": "H5P.ImageSlider",
      "preloadedDependencies": [
        {
          "machineName": "H5P.Image",
          "majorVersion": 1,
          "minorVersion": 1
        },
        {
          "machineName": "H5P.Components",
          "majorVersion": 1,
          "minorVersion": 0
        },
        {
          "machineName": "jQuery.ui",
          "majorVersion": 1,
          "minorVersion": 10
        },
        {
          "machineName": "H5P.ImageSlide",
          "majorVersion": 1,
          "minorVersion": 1
        },
        {
          "machineName": "H5P.ImageSlider",
          "majorVersion": 1,
          "minorVersion": 1
        }
      ],
      "title": "Synthetic teacher slider descriptions",
      "extraTitle": "Synthetic teacher slider descriptions"
    },
    "params": {
      "imageSlides": [
        {
          "params": {
            "image": {
              "params": {
                "decorative": false,
                "contentName": "Image",
                "expandImage": "Expand Image",
                "minimizeImage": "Minimize Image",
                "file": {
                  "path": "images/image-LYXs6WCt.png",
                  "mime": "image/png",
                  "copyright": {
                    "license": "U"
                  },
                  "width": 720,
                  "height": 405
                },
                "alt": "Teacher existing alt 0: xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx \"quotes\" 'apostrophe' &amp; literal &amp; 中文 😀 2 &lt; 3 &gt; 1 alt0",
                "title": "Teacher existing hover 0: xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx \"quotes\" 'apostrophe' &amp; literal &amp; 中文 😀 2 &lt; 3 &gt; 1 hover0"
              },
              "library": "H5P.Image 1.1",
              "subContentId": "bb9f47df-342e-4065-946f-205064a3bfaf",
              "metadata": {
                "contentType": "Image",
                "license": "U",
                "title": "Untitled Image",
                "authors": [],
                "changes": []
              }
            }
          },
          "library": "H5P.ImageSlide 1.1",
          "subContentId": "95895826-ac6f-403b-9bd0-4827357e9162",
          "metadata": {
            "contentType": "Image Slide",
            "license": "U",
            "title": "Untitled Image Slide",
            "authors": [],
            "changes": [],
            "extraTitle": "Untitled Image Slide"
          }
        },
        {
          "params": {
            "image": {
              "params": {
                "decorative": true,
                "contentName": "Image",
                "expandImage": "Expand Image",
                "minimizeImage": "Minimize Image",
                "file": {
                  "path": "images/image-KSZjccUP.png",
                  "mime": "image/png",
                  "copyright": {
                    "license": "U"
                  },
                  "width": 1024,
                  "height": 512
                }
              },
              "library": "H5P.Image 1.1",
              "subContentId": "1721ae48-0afa-420e-b3fc-003dbdafb58a",
              "metadata": {
                "contentType": "Image",
                "license": "U",
                "title": "Untitled Image",
                "authors": [],
                "changes": []
              }
            }
          },
          "library": "H5P.ImageSlide 1.1",
          "subContentId": "4d70c8e0-180b-4502-a4b3-913d92b5f16f",
          "metadata": {
            "contentType": "Image Slide",
            "license": "U",
            "title": "Untitled Image Slide",
            "authors": [],
            "changes": [],
            "extraTitle": "Untitled Image Slide"
          }
        },
        {
          "params": {
            "image": {
              "params": {
                "decorative": true,
                "contentName": "Image",
                "expandImage": "Expand Image",
                "minimizeImage": "Minimize Image",
                "file": {
                  "path": "images/image-0lPMrlrC.png",
                  "mime": "image/png",
                  "copyright": {
                    "license": "U"
                  },
                  "width": 720,
                  "height": 405
                },
                "title": "Teacher existing decorative-hover 2: xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx \"quotes\" 'apostrophe' &amp; literal &amp; 中文 😀 2 &lt; 3 &gt; 1 decorative-hover2"
              },
              "library": "H5P.Image 1.1",
              "subContentId": "c4d043e1-da52-4924-a2b6-66a1c7a6e544",
              "metadata": {
                "contentType": "Image",
                "license": "U",
                "title": "Untitled Image",
                "authors": [],
                "changes": []
              }
            }
          },
          "library": "H5P.ImageSlide 1.1",
          "subContentId": "070e8104-da5d-476e-8a94-4216d365eef7",
          "metadata": {
            "contentType": "Image Slide",
            "license": "U",
            "title": "Untitled Image Slide",
            "authors": [],
            "changes": [],
            "extraTitle": "Untitled Image Slide"
          }
        }
      ],
      "aspectRatioMode": "auto",
      "aspectRatio": {
        "aspectWidth": 4,
        "aspectHeight": 3
      },
      "a11y": {
        "nextSlide": "Next Image",
        "prevSlide": "Previous Image",
        "gotoSlide": "Go to image %slide"
      }
    }
  }
};
export const ownedDescriptionSha = value => createHash('sha256').update(value).digest('hex');
const copy = value => structuredClone(value), own = (value, key) => Object.hasOwn(value, key);
export function ownedDescriptionRecords(type, parameters) {
  if (type === 'collage') {
    assert.ok(parameters?.collage && Array.isArray(parameters.collage.clips));
    return parameters.collage.clips.map((clip, index) => ({ index, object: clip,
      file: clip.image, filePath: ['collage','clips',index,'image'], decorative: false }));
  }
  assert.equal(type, 'image-slider'); assert.ok(Array.isArray(parameters?.imageSlides));
  return parameters.imageSlides.map((slide, index) => {
    assert.equal(slide.library, 'H5P.ImageSlide 1.1'); assert.equal(slide.params?.image?.library, 'H5P.Image 1.1');
    const object = slide.params.image.params;
    return { index, object, file: object.file,
      filePath: ['imageSlides',index,'params','image','params','file'], decorative: object.decorative === true };
  });
}
export function ownedDescriptionPlain(type, raw, kind = 'alt') {
  assert.equal(typeof raw, 'string');
  return getOwnedImageDescriptionNativeCodec(type).projectExisting({type,raw,present:true,kind}).plain;
}
export function projectMeasuredDescriptionSlots(fixtureOrType, parameters) {
  const type = typeof fixtureOrType === 'string' ? fixtureOrType : fixtureOrType.type;
  const params = parameters || fixtureOrType.params || fixtureOrType.parameters;
  return projectOwnedImageDescriptionSummary(type, params);
}
export function encodeInitialAuthoredDescription(type, plain) {
  assert.equal(typeof plain, 'string'); assert.ok(plain.length <= 255 && plain.normalize('NFC').length <= 255);
  assert.ok(!/[\u0000-\u001f\u007f-\u009f]/u.test(plain) && Buffer.from(plain).toString('utf8') === plain);
  const callback = (type === 'collage' ? collageTextCallback : sliderTextCallback)(plain), parent = { value: callback };
  new SemanticsEnforcer({}).enforceTextSemantics({ type: 'text', name: 'value' }, callback, parent, ['value']);
  assert.equal(ownedDescriptionPlain(type, parent.value), plain, 'CANDIDATE_CALLBACK_S_PROJECTION_MISMATCH');
  assert.equal(parent.value, getOwnedImageDescriptionNativeCodec(type).encodeChanged({type,text:plain,kind:'alt'}), 'PUBLIC_CODEC_AND_REAL_S_CALLBACK_DISAGREE');
  return parent.value;
}
const uuid = value => { const h = ownedDescriptionSha(value); return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`; };
const metadataFor = (title, contentType) => ({ title, ...(contentType && { contentType }), license: 'CC BY', licenseVersion: '4.0',
  authors: [{ name: 'Synthetic relationship teacher 教师', role: 'Author' }],
  changes: [{ date: '16-10-26 12:00:00', author: 'Synthetic relationship teacher', log: 'Authored existing teacher descriptions and licensed geometric images.' }] });
export function ownedImageDescriptionFixture({ type, variant = 'alpha' } = {}) {
  assert.ok(['collage','image-slider'].includes(type)); assert.ok(['alpha','beta'].includes(variant));
  const document = copy(authoredNativeStructure[type]);
  const params = copy(document.params), metadata = copy(document.metadata);
  const library = type === 'collage' ? 'H5P.Collage 0.3' : 'H5P.ImageSlider 1.1', machine = library.split(' ')[0];
  const title = `Teacher ${variant} ${type} relationship descriptions`;
  Object.assign(metadata, metadataFor(title), { extraTitle: title });
  const files = new Map(), records = ownedDescriptionRecords(type, params);
  for (const { index, object, file } of records) {
    const name = `images/teacher-${index + 1}.png`, bytes = syntheticMemoryPng(variant, index);
    Object.assign(file, { path: name, width: 128, height: 128, mime: 'image/png',
      copyright: { license: 'CC BY', version: '4.0', author: 'Synthetic relationship teacher', title: `Teacher image ${index + 1}` } });
    files.set(name, bytes);
    if (index === 0) {
      object.alt = encodeInitialAuthoredDescription(type, 'Energy input supports the organism.');
      object.title = encodeInitialAuthoredDescription(type, 'Energy input is used by the organism.');
    } else if (type === 'collage') {
      object.alt = encodeInitialAuthoredDescription(type, 'The organism produces stored sugar.');
      if (variant === 'beta') object.title = ''; else delete object.title;
    } else {
      assert.equal(object.decorative, true); delete object.alt;
      if (index === 2) object.title = encodeInitialAuthoredDescription(type, 'Stored sugar is produced by the organism.');
      else if (variant === 'beta') object.title = ''; else delete object.title;
    }
    if (type === 'image-slider') {
      const slide = params.imageSlides[index], image = slide.params.image;
      slide.subContentId = uuid(`${type}:${variant}:slide:${index}`); image.subContentId = uuid(`${type}:${variant}:image:${index}`);
      slide.metadata = { ...slide.metadata, ...metadataFor(`Teacher slide ${index + 1}`, 'Image Slide'), extraTitle: `Teacher slide ${index + 1}` };
      image.metadata = { ...image.metadata, ...metadataFor(`Teacher image ${index + 1}`, 'Image') };
    }
  }
  const media = records.map(({ index, file, filePath }) => ({ index, path: file.path, field: filePath, mime: file.mime,
    width: file.width, height: file.height, sha256: ownedDescriptionSha(files.get(file.path)) }));
  const fixture = { type, variant, root: machine, library, nativeVersion: type === 'collage' ? '0.3.25' : '1.1.9',
    title, params, parameters: params, metadata, files, images: files, media,
    childLibraries: type === 'collage' ? [] : ['H5P.ImageSlide 1.1','H5P.Image 1.1'],
    source: { library, parameters: params, metadata }, codecStatus: 'approved per-library callback + unchanged SDK S; genuine native-sixth evidence is separately retained' };
  fixture.descriptionSlots = projectMeasuredDescriptionSlots(fixture); return fixture;
}
export const sourceFixture = item => ownedImageDescriptionFixture({ type: item.type, variant: item.variant || 'alpha' });
export function expectedRevisionFixture(item, source) {
  const params = copy(source.params);
  for (const record of ownedDescriptionRecords(source.type, params)) for (const kind of ['alt','title']) {
    if (kind === 'alt' && record.decorative || !own(record.object, kind) || !record.object[kind].trim()) continue;
    const original = ownedDescriptionPlain(source.type, record.object[kind]);
    const plain = /stored sugar/iu.test(original)
      ? `${item.organism} produces ${item.sugar} as stored sugar.`
      : `${item.organism} uses ${item.energy} as energy input.`;
    record.object[kind] = encodeInitialAuthoredDescription(source.type, plain);
  }
  const next = { ...source, params, parameters: params, grounded: { ...item }, originalDescriptionSlots: source.descriptionSlots,
    source: { library: source.library, parameters: params, metadata: source.metadata } };
  next.descriptionSlots = projectMeasuredDescriptionSlots(next); return next;
}
export async function createOwnedImageDescriptionPackage(fixture, { temporaryDirectory = os.tmpdir() } = {}) {
  const allocated = await fs.mkdtemp(path.join(temporaryDirectory, 'owned-image-description-package-'));
  try {
    const config = new H5P.H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API }; config.sendUsageStatistics = false;
    const libraries = new H5P.fsImplementations.FileLibraryStorage(path.join(root, 'routes/create/h5p-libs'));
    const storage = new H5P.fsImplementations.FileContentStorage(path.join(allocated, 'content'));
    const editor = new H5P.H5PEditor({ load: async () => undefined, save: async () => {} }, config, libraries, storage,
      new H5P.fsImplementations.DirectoryTemporaryFileStorage(path.join(allocated, 'temporary')));
    const actor = { id: 'synthetic-owned-description-author', type: 'local' };
    const seeds = [fixture.library, ...fixture.childLibraries].map(name => { const m = /^(\S+) (\d+)\.(\d+)$/u.exec(name); assert.ok(m); return { machineName:m[1], majorVersion:+m[2],minorVersion:+m[3] }; });
    const dependencies = await new DependencyGetter(libraries).getDependentLibraries(seeds, { preloaded: true });
    const metadata = { ...copy(fixture.metadata), mainLibrary: fixture.root, preloadedDependencies: dependencies };
    const id = await storage.addContent(metadata, copy(fixture.params), actor);
    for (const [name, bytes] of fixture.files) await storage.addFile(id, name, Readable.from([bytes]), actor);
    const chunks = [], output = new Writable({ write(chunk, _enc, callback) { chunks.push(Buffer.from(chunk)); callback(); } });
    const completed = finished(output); await editor.exportContent(id, output, actor); await completed;
    return Buffer.concat(chunks);
  } finally { await fs.rm(allocated, { recursive: true, force: true }); }
}
export const createOwnedDescriptionPackage = createOwnedImageDescriptionPackage;
