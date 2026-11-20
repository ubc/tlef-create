import { decodeHTML } from 'entities';
import { MULTIMEDIA_CHOICE_FIXTURE_TEACHER_BODY, multimediaChoiceQuestionTextFixture } from '../../scripts/e2e-model-fixture.mjs';
import { multimediaChoiceOwnedFixture as backendFixture } from '../../routes/create/__tests__/fixtures/multimediaChoiceOwnedFixture.js';
import { agamottoOwnedFixture } from './agamottoFixtures.mjs';
import { memoryFileSha } from './memoryGameFixtures.mjs';
import { createOwnedImagePackage } from './ownedImagePackage.mjs';

export const multimediaChoiceNativePlainText = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export const multimediaChoiceBodyHTML = text => `<p>${multimediaChoiceNativePlainText(text).replace(/\r\n?/g, '\n').replaceAll('\n', '<br>')}</p>`;
export const multimediaChoicePlainBody = html => decodeHTML(html.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/p>\s*<p>/gi, '\n\n').replace(/<[^>]+>/g, '')).trim();
export const MULTIMEDIA_CHOICE_TEACHER_BODY = MULTIMEDIA_CHOICE_FIXTURE_TEACHER_BODY;
export const multimediaChoiceBodyTextFixture = multimediaChoiceQuestionTextFixture;
export function multimediaChoiceOwnedFixture({ retry = true, header = false, mode = 'multi', singlePoint = false, variant = 'alpha' } = {}) {
  if (![retry, header, singlePoint].every(value => typeof value === 'boolean') || !['multi', 'single', 'auto'].includes(mode)
    || !['alpha', 'beta'].includes(variant)) throw new Error('Choose explicit teacher-owned native choice settings.');
  const { source } = backendFixture({ retry, header, mode: mode === 'single' ? 'single' : 'multi', singlePoint });
  const teacher = agamottoOwnedFixture(variant, 3), params = structuredClone(source.parameters), metadata = structuredClone(source.metadata);
  params.question = multimediaChoiceBodyHTML(MULTIMEDIA_CHOICE_TEACHER_BODY);
  params.behaviour.questionType = mode;
  params.overallFeedback[0].feedback = multimediaChoiceNativePlainText('Teacher preserved "feedback" & literal "&amp;" — 教师反馈');
  for (const [key, value] of Object.entries(params.l10n)) {
    if (typeof value === 'string') params.l10n[key] = multimediaChoiceNativePlainText(`${value} "teacher" & literal "&amp;"`);
    else for (const [nested, text] of Object.entries(value)) if (nested !== 'body')
      value[nested] = multimediaChoiceNativePlainText(`${text} "teacher" & literal "&amp;"`);
  }
  const protectImageText = (child, index, location = `option ${index + 1}`) => {
    child.params.alt = multimediaChoiceNativePlainText(`Teacher ${variant} choice ${index + 1} "image" & literal "&amp;" — 教师图片`);
    child.params.title = multimediaChoiceNativePlainText(`Teacher ${variant} choice ${index + 1} "hover" & literal "&amp;"`);
    for (const field of ['contentName', 'expandImage', 'minimizeImage']) child.params[field] = multimediaChoiceNativePlainText(`Teacher ${variant} ${location} ${field} "image" & literal "&amp;"`);
  };
  params.options.forEach((option, index) => protectImageText(option.media, index));
  if (params.media.type) protectImageText(params.media.type, 0, 'header');
  // These are distinct teacher-authored variants, established before pinning;
  // runtime tests never reorder or rewrite a native question.
  if (variant === 'beta') params.options = [params.options[1], params.options[2], params.options[0]];
  const images = new Map([...teacher.images].map(([filename, bytes]) => [filename, Buffer.from(bytes)]));
  const options = params.options.map((option, index) => ({ index, correct: option.correct, childId: option.media.subContentId,
    path: option.media.params.file.path, sha256: memoryFileSha(images.get(option.media.params.file.path)),
    alt: decodeHTML(option.media.params.alt), title: decodeHTML(option.media.params.title) }));
  const maxScore = mode === 'single' || singlePoint ? 1 : options.filter(option => option.correct).length;
  return { variant, retry, header, mode, singlePoint, maxScore, library: source.library, nativeVersion: '0.3.44',
    title: `Teacher ${variant} Multimedia Choice`, metadata, params, images, options, childLibraries: ['H5P.Image 1.1'],
    readingText: multimediaChoicePlainBody(params.question), media: [...images].map(([filename, bytes]) => ({ filename, sha256: memoryFileSha(bytes) })),
    source: 'Teacher-created licensed PNGs and explicit original answer bindings; no model-generated images, pixel interpretation or visual-key certification.' };
}
export const createOwnedMultimediaChoicePackage = createOwnedImagePackage;
// Only this body <br> serialization is admitted, after its separate actual
// Lumi enforcer receipt. Protected image text starts in canonical native form.
export function multimediaChoiceLumiSaveFixture(fixture) {
  const params = structuredClone(fixture.params); params.question = params.question.replace(/<br\s*\/?\s*>/g, '<br />');
  return { ...fixture, params };
}
