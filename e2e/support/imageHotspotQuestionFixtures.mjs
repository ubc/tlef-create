import { decodeHTML } from 'entities';
import { imageHotspotQuestionOwnedFixture as backendFixture } from '../../routes/create/__tests__/fixtures/imageHotspotQuestionOwnedFixture.js';
import { memoryFileSha } from './memoryGameFixtures.mjs';
import { createOwnedImagePackage } from './ownedImagePackage.mjs';
export const imageHotspotQuestionPlainText = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export function imageHotspotQuestionOwnedFixture({ popup = false, variant = 'alpha' } = {}) {
  if (typeof popup !== 'boolean' || !['alpha', 'beta'].includes(variant)) throw new Error('Choose an explicit teacher popup variant.');
  const { source, teacher, files } = backendFixture({ popup }), params = structuredClone(source.parameters), metadata = structuredClone(source.metadata);
  const settings = params.imageHotspotQuestion.hotspotSettings;
  settings.taskDescription = imageHotspotQuestionPlainText('Find the teacher-defined "target" & follow source guidance.');
  settings.hotspot[0].userSettings.feedbackText = imageHotspotQuestionPlainText('Teacher correct "target" & literal "&amp;" — 正确 2 < 3.');
  settings.hotspot[1].userSettings.feedbackText = imageHotspotQuestionPlainText('Teacher incorrect "region" & literal "&amp;" — 再试 3 > 2.');
  settings.noneSelectedFeedback = imageHotspotQuestionPlainText('Teacher empty "region" & literal "&amp;".');
  settings.l10n.retryText = imageHotspotQuestionPlainText('Teacher Retry "task" & literal "&amp;"');
  settings.l10n.closeText = imageHotspotQuestionPlainText('Teacher Close "feedback" & literal "&amp;"');
  params.scoreBarLabel = imageHotspotQuestionPlainText('Teacher :num / :total "points" & literal "&amp;"');
  params.a11yRetry = imageHotspotQuestionPlainText('Teacher retry "task" & literal "&amp;"');
  const background = params.imageHotspotQuestion.backgroundImageSettings;
  const images = new Map([...files].map(([filename, bytes]) => [filename, Buffer.from(bytes)]));
  if (variant === 'beta') {
    const second = teacher.params.items[1].image.params.file;
    params.imageHotspotQuestion.backgroundImageSettings = { ...structuredClone(second), path: background.path };
    images.set(background.path, Buffer.from(teacher.images.get('images/view-2.png')));
  }
  const hotspots = settings.hotspot.map((item, index) => ({ index, correct: item.userSettings.correct, ...item.computedSettings,
    feedback: decodeHTML(item.userSettings.feedbackText) }));
  return { variant, popup, library: source.library, nativeVersion: '1.8.22', title: `Teacher ${variant} Find the Hotspot`, metadata, params, images, hotspots,
    readingText: decodeHTML(settings.taskDescription), childLibraries: [], media: [...images].map(([filename, bytes]) => ({ filename, sha256: memoryFileSha(bytes) })),
    source: 'Teacher-created licensed PNG and explicit visual regions. No AI image generation or vision.' };
}
export const createOwnedImageHotspotQuestionPackage = createOwnedImagePackage;
// Fixtures start in the exact native plain-Text serialized representation.
// The real installed enforcer package test independently proves identity.
export const imageHotspotQuestionLumiSaveFixture = fixture => ({ ...fixture, params: structuredClone(fixture.params) });
