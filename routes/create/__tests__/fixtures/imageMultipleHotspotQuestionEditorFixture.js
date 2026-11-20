import { imageMultipleHotspotQuestionOwnedFixture } from './imageMultipleHotspotQuestionOwnedFixture.js';

// Synthetic teacher content with real PNG bytes. These explicit author values
// precede every form/save test; no missing defaults are retrofitted after AI.
export function imageMultipleHotspotQuestionEditorFixture(index = 0) {
  const fixture = imageMultipleHotspotQuestionOwnedFixture();
  const source = structuredClone(fixture.source);
  source.metadata.title = `Teacher ${index} &quot;multiple targets&quot; & 中文`;
  source.metadata.extraTitle = source.metadata.title;
  source.metadata.defaultLanguage = 'fr';
  source.metadata.language = 'ja';
  source.metadata.authors[0].name = `Teacher ${index} "author" & literal &amp; 中文`;
  const settings = source.parameters.imageMultipleHotspotQuestion;
  settings.backgroundImageSettings.questionTitle = `Teacher ${index} "statistics" &amp; literal &amp;amp; 中文`;
  settings.hotspotSettings.taskDescription = `Teacher ${index}: find both existing "targets" &amp; literal &amp;amp; 中文`;
  settings.hotspotSettings.hotspotName = `Teacher ${index} "target name" &amp; literal &amp;amp; 中文`;
  settings.hotspotSettings.noneSelectedFeedback = `Teacher ${index} "empty" &amp; literal &amp;amp; 中文`;
  settings.hotspotSettings.alreadySelectedFeedback = `Teacher ${index} "found" &amp; literal &amp;amp; 中文`;
  settings.hotspotSettings.hotspot.forEach((region, i) => {
    region.userSettings.feedbackText = `Teacher ${index}.${i} "feedback" &amp; literal &amp;amp; 中文`;
  });
  return { ...source, files: new Map([...fixture.files].map(([name, bytes]) => [name, Buffer.from(bytes)])) };
}
