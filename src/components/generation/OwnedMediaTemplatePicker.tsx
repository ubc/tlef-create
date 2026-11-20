import { useEffect, useRef, useState } from 'react';
import { ownedMediaTemplateApi, type OwnedMediaActivitySummary, type OwnedMediaTemplateSource } from '../../services/api';
import { isOwnedMediaVersionId, ownedMediaActivityLabel, ownedMediaItemCount, ownedMediaTemplatePlanError, ownedMediaTypeForLibrary, type OwnedMediaActivityType } from '../../constants/ownedMediaActivityTypes';

import OwnedImageDescriptions from '../review/OwnedImageDescriptions';
import ArScavengerReading from '../review/ArScavengerReading';

export { isOwnedMediaVersionId };
export const memoryTemplatePlanError = ownedMediaTemplatePlanError;

export default function OwnedMediaTemplatePicker({ quizId, type = 'memory-game', value, onChange, readOnly = false, onPinningChange }: {
  quizId: string; type?: OwnedMediaActivityType; value?: string; onChange: (versionId: string) => void; readOnly?: boolean; onPinningChange?: (pinning: boolean) => void;
}) {
  const label = ownedMediaActivityLabel(type);
  const [templates, setTemplates] = useState<OwnedMediaActivitySummary[]>([]);
  const [sources, setSources] = useState<OwnedMediaTemplateSource[]>([]);
  const [source, setSource] = useState('');
  const [loading, setLoading] = useState(true);
  const [pinning, setPinning] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const scope = useRef(0);
  const changed = useRef(onChange);
  changed.current = onChange;
  const pinningChanged = useRef(onPinningChange);
  pinningChanged.current = onPinningChange;
  useEffect(() => { pinningChanged.current?.(pinning); }, [pinning]);
  useEffect(() => () => { pinningChanged.current?.(false); }, []);
  const attempt = useRef<{ source: string; requestId: string } | null>(null);
  useEffect(() => {
    const current = ++scope.current;
    setLoading(true); setError(''); setSource(''); setPinning(false); attempt.current = null;
    setTemplates([]); setSources([]);
    void Promise.allSettled(type === 'memory-game'
      ? [ownedMediaTemplateApi.list(quizId), ownedMediaTemplateApi.sources(quizId)]
      : [ownedMediaTemplateApi.list(quizId, type), ownedMediaTemplateApi.sources(quizId, type)]).then(results => {
      if (current !== scope.current) return;
      const [pinned, saved] = results;
      if (pinned.status === 'fulfilled') setTemplates(pinned.value.filter(item => ownedMediaTypeForLibrary(item.library) === type));
      if (saved.status === 'fulfilled') setSources(saved.value.filter(item => ownedMediaTypeForLibrary(item.library) === type));
      if (pinned.status === 'rejected' || saved.status === 'rejected') setError('Could not load saved media templates. Try loading them again.');
      setLoading(false);
    });
    return () => { ++scope.current; };
  }, [quizId, type, reload]);
  const pin = async () => {
    if (!source || pinning || readOnly) return;
    const current = scope.current;
    if (attempt.current?.source !== source) attempt.current = { source, requestId: crypto.randomUUID() };
    setPinning(true); setError('');
    try {
      const template = type === 'memory-game'
        ? await ownedMediaTemplateApi.pin(quizId, source, attempt.current.requestId)
        : await ownedMediaTemplateApi.pin(quizId, source, attempt.current.requestId, type);
      if (current !== scope.current) return;
      if (!isOwnedMediaVersionId(template.id)) throw new Error('The saved template version was not returned.');
      if (ownedMediaTypeForLibrary(template.library) !== type) throw new Error(`Choose a saved ${label} media template.`);
      setTemplates(previous => [template, ...previous.filter(item => item.id !== template.id)]);
      changed.current(template.id); attempt.current = null;
    } catch (problem) {
      if (current === scope.current) setError(problem instanceof Error ? problem.message : 'The template could not be saved. Complete its real images in Studio and try again.');
    } finally { if (current === scope.current) setPinning(false); }
  };
  const selected = templates.find(template => template.id === value);
  return <div className="edit-field owned-media-template-picker">
    {!readOnly && <>
      <strong>Use your own media in {label}</strong>
      <p className="input-hint">A media template is a saved copy of a {label} activity you built in H5P Studio. CREATE uses its media and settings while AI adapts the supported text.</p>
      <p className="input-hint">Choose a <strong>Saved Studio activity</strong> and select <strong>Use saved media template</strong>. You can also reuse a copy already listed under <strong>Saved media template</strong>.</p>
      <p><a href={`/h5p-studio?quizId=${encodeURIComponent(quizId)}`} target="_blank" rel="noopener noreferrer">Open H5P Studio (new tab)</a></p>
    </>}
    <label style={{ display: 'block' }}>Saved media template<select aria-label="Saved media template" style={{ width: '100%' }} className="select" value={value || ''}
      disabled={readOnly || loading || pinning} onChange={event => onChange(event.target.value)}>
      <option value="">Choose a saved template version</option>
      {value && !selected && <option value={value}>Saved version {loading ? '(loading)' : '(unavailable)'}</option>}
      {templates.map(template => <option key={template.id} value={template.id}>{template.title} · {ownedMediaItemCount(type, template)} · {template.library}{template.createdAt ? ` · ${new Date(template.createdAt).toLocaleString()}` : ''}</option>)}
    </select></label>
    {selected && <p>{selected.title} · {ownedMediaItemCount(type, selected)} · {selected.library}. This saved version stays unchanged when its Studio source is edited.</p>}
    {selected && (type === 'collage' || type === 'image-slider') && <OwnedImageDescriptions slots={selected.descriptionSlots} unavailableMessage="The image descriptions for this template version are unavailable. Reload saved templates or review the source in Studio." />}
    {selected && type === 'ar-scavenger' && <ArScavengerReading slots={selected.textSlots} label="Template AR reading text" />}
    {!readOnly && <>
      <label style={{ display: 'block' }}>Saved Studio activity<select aria-label="Saved Studio activity" style={{ width: '100%' }} className="select" value={source}
        disabled={loading || pinning} onChange={event => setSource(event.target.value)}>
        <option value="">Choose your saved {label}</option>
        {sources.map(item => <option key={item.contentId} value={item.contentId}>{item.title} · {item.library}</option>)}
      </select></label>
      <button type="button" className="btn btn-outline" disabled={loading || pinning || !source} onClick={() => void pin()}>{pinning ? 'Saving template version…' : 'Use saved media template'}</button>
      <button type="button" className="btn btn-ghost" disabled={loading || pinning} onClick={() => setReload(previous => previous + 1)}>Reload saved templates</button>
      {!loading && !sources.length && <p>No saved {label} activities are available. In Studio, choose <strong>New blank activity</strong> or <strong>Import .h5p</strong>, add real {type === 'ar-scavenger' ? 'markers, complete local actions and existing enabled reading' : type === 'audio-dictation' ? 'recordings and transcription answers' : type === 'interactive-video' ? 'video and existing reading text' : type === 'virtual-tour' ? 'scene backgrounds and existing reading text' : type === 'collage' || type === 'image-slider' ? 'images and existing descriptions' : 'images'}, and choose <strong>Save</strong>. Return to this tab and choose <strong>Reload saved templates</strong>.</p>}
    </>}
    <p className="input-hint">{type === 'ar-scavenger'
      ? 'Use an owned saved AR Scavenger 1.4.1 containing real marker images/patterns and at least one enabled introduction/outro or direct marker AdvancedText reading. AI revises every eligible reading, up to 2,000 characters each and 12,000 in total; a longer original may remain only unchanged. Models and their complete local resources, media, geometry, native child questions, keys, feedback and settings stay protected. Incomplete or remote assets and incompatible children are refused before generation. AI does not recognize markers or inspect images/models. Correct a refused source in the official editor, Save/reload, then pin a new copy.'
      : type === 'collage' || type === 'image-slider'
      ? 'AI revises only existing alternative text on non-decorative images and existing nonempty hover text while retaining each teacher meaning. Images, layout, crop, order, decorative flags, the native activity title and full metadata and licenses stay protected. AI does not inspect images or create descriptions for empty fields. Review the actual descriptions and images in Preview. If a source is refused, review it in the official editor, Save, reload and pin a new copy.'
      : type === 'interactive-video'
      ? 'AI revises every existing reading body using your course materials. New text is at most 2,000 characters per reading and 12,000 in total; a longer original can remain only unchanged. Video, captions, timing, existing interactions, questions, answers, feedback, navigation, submission settings and complete metadata stay protected. AI does not watch or transcribe video. Review scoring and Submit answers in Preview. If a source is refused, correct it in the official editor, Save, reload and pin a new copy.'
      : type === 'virtual-tour'
      ? 'AI revises every existing scene description and AdvancedText reading body using your course materials. New text is at most 2,000 characters per slot and 12,000 across the complete reading inventory; a longer original can remain only as an exact no-op. Scene titles, navigation, positions, camera, all selected action kinds, child questions and answers, images, audio, video, text tracks, settings and full native metadata stay protected. AI does not inspect images, listen to audio or interpret video. If a source is refused, review it in the official editor, Save, reload and pin a new copy.'
      : type === 'find-multiple-hotspots'
      ? 'AI adapts only the existing task instructions, in one line of 1–2,000 characters. Your background image, region shapes, coordinates, correct flags, order, completion threshold, hotspot name and feedback, image copyright and complete native title and metadata are preserved. AI does not inspect images or verify the visual answer. Correct refused source content in the official editor, Save, Reload saved templates and pin it again.'
      : type === 'image-sequencing'
      ? 'AI adapts only the existing task instructions, in one line of 1–2,000 characters. Your images, correct source order, captions, alternate task, optional recordings, settings and licenses are preserved. AI does not inspect images or verify the visual answer. If a source is refused, correct it in the official editor, Save, Reload saved templates and pin it again.'
      : type === 'audio-dictation'
      ? 'AI adapts only the existing listening task instructions. Your recordings, slower variants, teacher transcription answers and alternatives, sentence descriptions, feedback, scoring, retry settings and licenses are preserved. AI does not listen to or generate audio. If a source is refused, correct it in the official editor, Save, Reload saved templates and pin it again.'
      : type === 'multimedia-choice'
      ? 'AI adapts only the existing question body while retaining the teacher-defined visual target. Your images, image choices, correct flags, order, alternative text, child metadata, feedback, scoring, retry settings and licenses are preserved. AI does not inspect images or verify the visual answer. If a saved source is refused, correct its question or protected text in the official editor, Save, Reload saved templates and pin it again.'
      : type === 'find-the-hotspot'
      ? 'AI adapts only the existing hotspot task instructions. Your background, hotspot shapes, coordinates, correct regions, order, feedback, popup settings and licenses are preserved. AI does not inspect images or verify the visual answer. The saved task must contain 1–255 single-line characters. Correct and incorrect hotspot boxes must not overlap. If a source is refused, correct its task, protected text or regions in the official editor, Save, Reload saved templates and pin it again.'
      : type === 'image-pair'
      ? 'AI adapts only the existing pairing task instructions. Your images, matching associations, order, alternative text, copyright and retry setting are preserved. AI does not inspect images, create them or invent pair answers.'
      : type === 'image-juxtaposition'
      ? 'AI adapts only the existing comparison reading description. Your two images, before/after assignment, labels, alternative text and slider settings are preserved. AI does not inspect images or create them.'
      : type === 'image-hotspots'
      ? 'AI adapts the existing popup headers and reading text. Your background and popup images, coordinates, icons, order, alternative text and settings are preserved. AI does not inspect images or create them.'
      : type === 'agamotto'
      ? 'AI adapts the existing heading, item labels and reading descriptions. Your images, order, alternative text and slider settings are preserved. AI does not inspect images or create them.'
      : 'AI adapts existing card descriptions. Your images, card pairs, alternative text and settings are preserved. AI does not inspect images or create them.'}</p>
    {!value && !loading && <p className="input-hint">Choose a saved template before saving or generating this activity.</p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
