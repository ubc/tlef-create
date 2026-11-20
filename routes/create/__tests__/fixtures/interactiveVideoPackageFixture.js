// Licensed native package fixture only; no normal registration or grading claim.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { virtualTourOwnedFixture } from './virtualTourOwnedFixture.js';

const libraryRoot = fileURLToPath(new URL('../../h5p-libs/', import.meta.url));
const clone = structuredClone;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const INTERACTIVE_VIDEO_NATIVE_LIBRARY = 'H5P.InteractiveVideo 1.28';
export const INTERACTIVE_VIDEO_CLIP_DURATION = 1.5;
export const INTERACTIVE_VIDEO_ACTION_LIBRARIES = Object.freeze([
  'H5P.Nil 1.0', 'H5P.Text 1.1', 'H5P.Table 1.2', 'H5P.Link 1.3', 'H5P.Image 1.1',
  'H5P.Summary 1.10', 'H5P.SingleChoiceSet 1.11', 'H5P.MultiChoice 1.16', 'H5P.TrueFalse 1.8',
  'H5P.Blanks 1.14', 'H5P.DragQuestion 1.15', 'H5P.MarkTheWords 1.11', 'H5P.DragText 1.10',
  'H5P.GoToQuestion 1.3', 'H5P.IVHotspot 1.2', 'H5P.Questionnaire 1.3',
  'H5P.FreeTextQuestion 1.0', 'H5P.MultiMediaChoice 0.3'
]);
const directory = library => path.join(libraryRoot, library.replace(' ', '-'));
const semantics = library => JSON.parse(fs.readFileSync(path.join(directory(library), 'semantics.json'), 'utf8'));
// These are teacher-fixture choices made from actual installed defaults, not an
// AI-source normalizer. Existing imported data is never passed through this.
function defaults(fields, isRoot = true) {
  if (!isRoot && fields.length === 1) return fieldDefault(fields[0]);
  return Object.fromEntries(fields.flatMap(field => {
    const value = fieldDefault(field); return value === undefined ? [] : [[field.name, value]];
  }));
}
function fieldDefault(field) {
  if (field.default !== undefined) return clone(field.default);
  if (field.type === 'group') return defaults(field.fields || [], false);
  return undefined;
}
function merge(base, extra) {
  for (const [key, value] of Object.entries(extra)) {
    if (value && typeof value === 'object' && !Array.isArray(value) && base[key] && typeof base[key] === 'object' && !Array.isArray(base[key])) merge(base[key], value);
    else base[key] = clone(value);
  }
  return base;
}
const meta = title => ({ title, extraTitle: title, language: 'en', license: 'CC BY', licenseVersion: '4.0',
  authors: [{ name: 'Synthetic QA teacher', role: 'Author' }], source: 'https://example.org/synthetic-teacher-safety-video',
  licenseExtras: 'Preserve video, captions, interaction timing and all existing teacher keys.',
  changes: [{ date: '16-10-26 12:00:00', author: 'Synthetic QA teacher', log: 'Created native interactive video fixture' }] });
const feedback = [{ from: 0, to: 100, feedback: 'Use the existing teacher safety relationship.' }];

export function interactiveVideoPackageFixture({ profile = 'graded' } = {}) {
  if (!['graded', 'text-only', 'all-actions'].includes(profile)) throw new TypeError('Unknown B19 fixture profile.');
  const tour = virtualTourOwnedFixture({ actions: 'all', audio: true });
  const video = tour.source.parameters.threeImage.scenes[0].interactions.find(item => item.action.library === 'H5P.Video 1.6').action.params;
  const sources = clone(video.sources), poster = clone(video.visuals.poster), track = clone(video.a11y[0]);
  // Exact original Tour bytes and declared media metadata, including codecs and
  // per-encoding copyright. No synthetic extension of the real 1.5-second clip.
  const files = new Map([...sources.map(file => file.path), poster.path, track.track.path].map(name => [name, Buffer.from(tour.files.get(name))]));
  let serial = 0;
  const action = (library, params, title) => ({ library, params: merge(defaults(semantics(library)), params),
    subContentId: `19000000-0000-4000-8000-${String(++serial).padStart(12, '0')}`, metadata: meta(title) });
  const image = () => action('H5P.Image 1.1', { file: poster, decorative: false, alt: 'Teacher supplied geometric poster', title: 'Teacher poster' }, 'Teacher image interaction');
  const singleChoice = () => action('H5P.SingleChoiceSet 1.11', {
    choices: [{ question: '<p>Which existing teacher safety relationship applies?</p>',
      answers: ['Reporting hazards protects workers.', 'Ignoring hazards protects workers.'] }], overallFeedback: feedback,
    behaviour: { autoContinue: false, timeoutCorrect: 2000, timeoutWrong: 3000, soundEffectsEnabled: false,
      enableRetry: true, enableSolutionsButton: true, passPercentage: 100 }
  }, 'Teacher one-point safety question');
  const interaction = (child, from, to, pause = false) => ({ duration: { from, to }, pause, displayType: 'button', buttonOnMobile: true,
    label: `<p>${child.metadata.title}</p>`, x: 25, y: 25, width: 45, height: 35,
    libraryTitle: child.metadata.title, action: child, visuals: { backgroundColor: 'rgb(255, 255, 255)', boxShadow: true } });
  const text1 = action('H5P.Text 1.1', { text: '<p>Safety inspections reduce risks. Keep the teacher target &amp; literal &amp;amp; entity, "quotes" and 中文.</p>' }, 'Teacher inspection reading');
  const text2 = action('H5P.Text 1.1', { text: '<p>Reporting hazards protects workers.<br />Recall the existing reporting relationship.</p>' }, 'Teacher reporting reading');
  const interactions = [interaction(text1, 0.1, 0.45),
    ...(profile === 'text-only' ? [] : [interaction(singleChoice(), 0.5, 1.15, true)]), interaction(text2, 1.2, 1.45)];
  if (profile === 'all-actions') {
    const add = child => interactions.push(interaction(child, 0.2, 1.3));
    add(action('H5P.Nil 1.0', { nil: true }, 'Teacher decorative Nil'));
    add(action('H5P.Table 1.2', { text: '<table><tbody><tr><th>Practice</th><th>Effect</th></tr><tr><td>Inspection</td><td>Reduced risk</td></tr></tbody></table>' }, 'Teacher safety table'));
    add(action('H5P.Link 1.3', { title: 'Teacher safety reference', linkWidget: { protocol: 'https://', url: 'example.org/safety' } }, 'Teacher external reference'));
    add(image());
    add(action('H5P.Summary 1.10', { intro: '<p>Select the teacher statement.</p>', summaries: [{ summary: ['Safety inspections reduce risks.', 'Safety inspections increase risks.'], tip: 'Recall the inspection relationship.' }], overallFeedback: feedback }, 'Teacher summary interaction'));
    add(action('H5P.MultiChoice 1.16', { question: '<p>Which action protects workers?</p>', answers: [{ text: '<p>Report hazards.</p>', correct: true }, { text: '<p>Ignore hazards.</p>', correct: false }], overallFeedback: feedback }, 'Teacher multiple choice'));
    add(action('H5P.TrueFalse 1.8', { question: '<p>Reporting hazards protects workers.</p>', correct: 'true' }, 'Teacher true or false'));
    add(action('H5P.Blanks 1.14', { text: '<p>Complete the existing safety relationship.</p>', questions: ['Inspections reduce *risks*.'], overallFeedback: feedback }, 'Teacher fill in the blank'));
    add(action('H5P.DragQuestion 1.15', { question: { settings: { size: { width: 620, height: 310 } }, task: {
      elements: [{ type: action('H5P.AdvancedText 1.1', { text: '<p>Inspection</p>' }, 'Teacher draggable text'), x: 5, y: 10, width: 25, height: 15, dropZones: ['0'], multiple: false }],
      dropZones: [{ label: '<p>Reduces risk</p>', showLabel: true, x: 55, y: 10, width: 35, height: 20, correctElements: ['0'], autoAlign: true, tipsAndFeedback: {} }]
    } }, overallFeedback: feedback }, 'Teacher drag question'));
    add(action('H5P.MarkTheWords 1.11', { taskDescription: '<p>Mark the teacher safety action.</p>', textField: '*Reporting* hazards protects workers.', overallFeedback: feedback }, 'Teacher mark the words'));
    add(action('H5P.DragText 1.10', { taskDescription: '<p>Complete the safety statement.</p>', textField: 'Reporting hazards protects *workers*.', overallFeedback: feedback }, 'Teacher drag text'));
    add(action('H5P.GoToQuestion 1.3', { text: 'Choose an existing video destination.', choices: [{ text: 'Inspection segment', goTo: 0.1 }, { text: 'Reporting segment', goTo: 1.2 }] }, 'Teacher branching jump'));
    add(action('H5P.IVHotspot 1.2', { destination: { type: 'timecode', time: 0.1 }, visuals: { animation: false }, texts: { alternativeText: 'Return to inspection reading', label: 'Inspection', showLabel: true } }, 'Teacher navigation hotspot'));
    add(action('H5P.Questionnaire 1.3', { questionnaireElements: [{ library: action('H5P.OpenEndedQuestion 1.0', { question: 'Describe one safety reporting practice.', inputRows: '2' }, 'Teacher open response'), requiredField: false }] }, 'Teacher ungraded questionnaire'));
    add(action('H5P.FreeTextQuestion 1.0', { question: 'Explain the teacher reporting relationship.', isRequired: false, maxScore: 1 }, 'Teacher manually graded response'));
    add(action('H5P.MultiMediaChoice 0.3', { question: '<p>Use the teacher-provided image association.</p>', options: [{ media: image(), correct: true }, { media: image(), correct: false }], overallFeedback: feedback }, 'Teacher multimedia choice'));
  }
  const parameters = merge(defaults(semantics(INTERACTIVE_VIDEO_NATIVE_LIBRARY)), {
    interactiveVideo: { video: { files: sources, startScreenOptions: { title: 'Teacher safety video', hideStartTitle: false, shortStartDescription: 'Recall the teacher safety relationships.', poster },
      textTracks: { videoTrack: [track], defaultTrackLabel: 'Teacher captions' } }, assets: {
      interactions, bookmarks: [{ time: 0.1, label: 'Inspection' }, { time: 1.2, label: 'Reporting' }],
      endscreens: [{ time: 1.45, label: 'Submit teacher safety answer' }]
    }, summary: { task: { library: 'H5P.Summary 1.10', params: {} }, displayAt: 3 } },
    override: { startVideoAt: 0, autoplay: false, loop: false, hasNoAutoPause: false, showSolutionButton: 'on', retryButton: 'on',
      showBookmarksmenuOnLoad: false, showRewind10: false, preventSkippingMode: 'none', deactivateSound: false }
  });
  const readingSlots = interactions.flatMap((item, index) => item.action.library === 'H5P.Text 1.1'
    ? [{ path: ['interactiveVideo', 'assets', 'interactions', index, 'action', 'params', 'text'], childId: item.action.subContentId, originalHTML: item.action.params.text }] : []);
  return { library: INTERACTIVE_VIDEO_NATIVE_LIBRARY, exactVersion: '1.28.37', profile, parameters,
    metadata: meta(`Teacher safety interactive video (${profile})`), files, readingSlots,
    media: [...files].map(([filename, bytes]) => ({ filename, bytes: bytes.length, sha256: sha(bytes) })),
    expectations: { sourceClipDurationSeconds: INTERACTIVE_VIDEO_CLIP_DURATION, sourceVideoVariants: 2, sourceVttCues: 2,
      textSlots: 2, nativeMainSummaryEmpty: true, teacherEndscreenTime: 1.45,
      expectedAutomaticMax: profile === 'graded' ? 1 : profile === 'text-only' ? 0 : null,
      all18StructuralOnly: profile === 'all-actions', manuallyGradedChildPresent: profile === 'all-actions',
      browserSubmissionRetryScoringVerified: false, canonicalRegistration: false, accepted: false }
  };
}
