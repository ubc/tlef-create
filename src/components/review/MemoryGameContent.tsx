import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ownedMediaTemplateApi, type OwnedMediaActivitySummary } from '../../services/api';
import { isOwnedMediaVersionId, ownedMediaActivityTextError, ownedMediaItemCount, ownedMediaTypeForLibrary, type OwnedMediaActivityType } from '../../constants/ownedMediaActivityTypes';

import OwnedImageDescriptions from './OwnedImageDescriptions';
import ArScavengerReading, { ArScavengerGuidance } from './ArScavengerReading';

export function memoryGameTextError(task: string, explanation?: string, versionId?: string): string | null {
  return ownedMediaActivityTextError('memory-game', task, explanation, versionId);
}

export default function MemoryGameContent({ quizId, versionId, type = 'memory-game' }: { quizId: string; versionId?: string; type?: OwnedMediaActivityType }) {
  const [summary, setSummary] = useState<OwnedMediaActivitySummary | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true; setSummary(null); setError('');
    if (!isOwnedMediaVersionId(versionId)) { setError('This activity needs a saved media version. Choose a valid template before generating again.'); return; }
    void ownedMediaTemplateApi.activity(quizId, versionId).then(value => {
      if (ownedMediaTypeForLibrary(value.library) !== type) throw new Error('The saved activity type does not match.');
      if (active) setSummary(value);
    })
      .catch(() => { if (active) setError('The saved activity version could not be loaded. Reload Review or check the template in Studio.'); });
    return () => { active = false; };
  }, [quizId, versionId, type]);
  return <div className="memory-game-content">
    {summary ? <p><strong>Saved activity:</strong> {summary.title} · {ownedMediaItemCount(type, summary)} · {summary.library}{summary.sourceTitle ? ` · From ${summary.sourceTitle}` : ''}</p> : !error && <p>Loading saved activity version…</p>}
    {error && <p role="alert">{error}</p>}
    {summary && (type === 'collage' || type === 'image-slider') && <OwnedImageDescriptions slots={summary.descriptionSlots} unavailableMessage="The image descriptions for this saved version are unavailable. Reload this view or review the source in Studio." />}
    {type === 'ar-scavenger' && <ArScavengerReading slots={summary?.textSlots} />}
    {type === 'ar-scavenger' ? <>
      <p>Editing this outer task or explanation keeps the saved AR reading unchanged. Regenerate to revise the complete enabled reading inventory in its owned template.</p>
      <ArScavengerGuidance />
    </> : type === 'collage' || type === 'image-slider' ? <>
      <p>AI revises only existing alternative text on non-decorative images and existing nonempty hover text using your materials while retaining each teacher meaning. Images, layout, crop, order, decorative flags, the native activity title and complete metadata and licenses stay protected. Editing this outer task or explanation leaves the saved descriptions unchanged. Regenerate to revise them.</p>
      <p>This is an ungraded image resource with no written answer key. Review the descriptions above and every image in the native preview before sharing. AI does not inspect images, invent missing hover text or add alternative text to decorative images.</p>
    </> : type === 'interactive-video' ? <>
      <p>Play the saved video and open its reading text in the native preview. AI revises existing reading bodies using your materials while preserving the teacher topics, video, captions, timing, interactions, questions, answers, feedback, navigation, settings and full metadata. Editing this outer task or explanation leaves the saved reading unchanged. Regenerate to revise it.</p>
      <p>Scoring follows the saved activity. Reading-only videos do not earn points. Check each question, its Retry controls and the configured Submit answers screen in Preview. Responses requiring manual grading cannot supply an automatic grade. AI does not inspect images, listen to audio or interpret video.</p>
    </> : type === 'virtual-tour' ? <>
      <p>Open the saved scenes and reading popups in the native preview. AI revises existing scene descriptions and AdvancedText reading bodies using your materials while preserving scene topics, navigation, positions, camera, all selected actions, child practice questions and answers, media, settings and full metadata. Editing this outer task or explanation leaves the saved reading text unchanged. Regenerate to revise it.</p>
      <p>This tour is an ungraded reading resource with no separate written answer key or automatic all-scenes-viewed completion. Existing Summary or Single Choice Set practice remains inside the tour; its child score does not become a root tour grade. Check every scene, popup, recording, video and text track in Preview before sharing. AI does not inspect images, listen to audio or interpret video.</p>
    </> : type === 'find-multiple-hotspots' ? <>
      <p>Select the teacher-defined target regions in the native image preview. AI can adapt only the existing task instructions using your materials; the background image, region shapes, coordinates, correct flags, order, completion threshold, hotspot name and all feedback, copyright and complete native metadata remain teacher supplied. Editing this outer task or explanation leaves the saved instructions unchanged. Regenerate to revise them.</p>
      <p>The native player reports accumulated correct-region points against the teacher-required total. Check the actual regions, partial credit and Retry behavior in Preview before sharing. This activity has no separate written answer key; AI does not inspect images or certify the visual answer. Native keyboard hotspot answering is unavailable.</p>
    </> : type === 'image-sequencing' ? <>
      <p>Arrange the saved images, then use Check in the native preview. AI can adapt only the existing task instructions using your materials. Images, their teacher-defined correct order, captions, alternate task, optional recordings, settings and licenses remain teacher supplied. Editing this outer task or explanation leaves the saved native instructions unchanged. Regenerate to revise them.</p>
      <p>The native player scores images in their correct positions and can award partial credit. Retry, Resume and Show Solution follow the saved settings. Check every image, the correct order and optional recording in Preview before sharing. AI does not inspect images or certify the visual answer.</p>
    </> : type === 'audio-dictation' ? <>
      <p>Listen to each recording, type its words and use Check in the native preview. AI can adapt only the existing listening task instructions using your materials; recordings, transcription answers and alternatives, sentence descriptions, feedback and settings remain teacher supplied. Editing this outer task or explanation leaves the saved listening instructions unchanged. Regenerate to revise them.</p>
      <p>The native player scores typed words against the teacher transcripts and can award partial credit. Retry and Show Solution follow the saved settings. No microphone or speech recognition is needed. Check every recording, transcript and score in Preview before sharing.</p>
    </> : type === 'multimedia-choice' ? <>
      <p>Select the teacher-defined image choices and use Check in the native preview. AI can adapt only the existing question body using your materials while retaining the same visual target; images, options, correct flags, order, alternative text, child metadata, feedback, scoring, retry settings and licenses remain teacher supplied. Editing this outer task or explanation leaves the saved question body unchanged. Check the actual images and answers in Preview before sharing.</p>
      <p>The native player scores the teacher-defined choices. Checkbox questions can award partial credit; radio and single-point questions have a maximum of 1. Retry appears when the teacher enabled it. Use a pointer or the native Tab, Space, Enter and radio arrow controls. There is no separate written answer key; AI does not inspect images or certify the visual answer.</p>
    </> : type === 'find-the-hotspot' ? <>
      <p>Click the teacher-defined target in the native image preview. AI can adapt only the existing task instructions using your materials; the background, hotspot shapes, coordinates, correct regions, order, feedback, popup settings and licenses remain teacher supplied. Editing this outer task or explanation leaves the saved native instructions unchanged. Check the actual target in Preview before sharing.</p>
      <p>A pointer click immediately reports 0/1 or 1/1 from the teacher-defined regions. Use Retry to reset the native task. This activity has no separate written answer key; AI does not inspect the image or certify the visual answer. Native keyboard hotspot answering is unavailable.</p>
    </> : type === 'image-pair' ? <>
      <p>Drag the saved images to their teacher-defined matches, or use the native keyboard controls and Check. AI can adapt only the existing pairing task instructions using your materials; images, matching associations, order, alternative text, copyright and settings remain teacher supplied. Editing this task or explanation leaves the saved instructions unchanged. Check the activity in Preview before sharing.</p>
      <p>The native Check reports points from the teacher-defined pairs; there is no separate written answer key. Retry appears when the teacher enabled it in Studio.</p>
    </> : type === 'image-juxtaposition' ? <>
      <p>Use the native comparison handle with a mouse or Home, End and arrow keys to reveal the two saved images and read the comparison description. AI can adapt only the existing reading description using your materials; both images, their before/after assignment, labels, alternative text and slider settings remain teacher supplied. Editing this task or explanation leaves the saved reading description unchanged. Check it in Preview before sharing.</p>
      <p>This is an ungraded reading resource with no written answer key. Moving the slider does not produce an automatic score or completion result.</p>
    </> : type === 'image-hotspots' ? <>
      <p>Open the saved hotspots with a mouse, Enter or Space to read the teacher's popup text. AI can adapt existing popup headers and reading text using your materials; background and popup images, positions, icons, alternative text and settings remain teacher supplied. Editing this task or explanation leaves the saved popup text unchanged. Check it in Preview before sharing.</p>
      <p>This is an ungraded reading resource with no written answer key. Opening popups does not produce an automatic score or completion result.</p>
    </> : type === 'agamotto' ? <>
      <p>Use the native slider or arrow keys to compare the saved image sequence and read each item's description. AI can adapt the heading, item labels and reading descriptions using your materials; the images, order, alternative text and slider settings remain teacher supplied. Editing this task or explanation leaves the saved reading text unchanged. Check it in Preview before sharing.</p>
      <p>This is an ungraded reading resource with no written answer key. Viewing every image records completion without points.</p>
    </> : <>
      <p>Find the matching image cards in the native player. AI can adapt card descriptions using your materials; the saved images, pair associations and alternative text remain teacher supplied. Editing this task or explanation leaves the card descriptions unchanged. Check them in Preview before sharing.</p>
      <p>The game records completion as 1/1; it has no separate written answer key. Use Reset to play again.</p>
    </>}
    <Link className="btn btn-outline" to="?tab=preview">Open native preview</Link>
  </div>;
}
