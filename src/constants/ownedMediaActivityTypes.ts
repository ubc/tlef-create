export type OwnedMediaActivityType = 'memory-game' | 'agamotto' | 'image-hotspots' | 'image-juxtaposition' | 'image-pair' | 'find-the-hotspot' | 'multimedia-choice' | 'audio-dictation' | 'image-sequencing' | 'find-multiple-hotspots' | 'virtual-tour' | 'interactive-video' | 'collage' | 'image-slider' | 'ar-scavenger';

export const isOwnedMediaActivityType = (type: string): type is OwnedMediaActivityType =>
  type === 'memory-game' || type === 'agamotto' || type === 'image-hotspots' || type === 'image-juxtaposition' || type === 'image-pair' || type === 'find-the-hotspot' || type === 'multimedia-choice' || type === 'audio-dictation' || type === 'image-sequencing' || type === 'find-multiple-hotspots' || type === 'virtual-tour' || type === 'interactive-video' || type === 'collage' || type === 'image-slider' || type === 'ar-scavenger';
export const isUngradedOwnedMediaActivityType = (type: string) => type === 'agamotto' || type === 'image-hotspots' || type === 'image-juxtaposition' || type === 'virtual-tour' || type === 'collage' || type === 'image-slider';

export const ownedMediaActivityLabel = (type: OwnedMediaActivityType) => ({ 'memory-game': 'Memory Game', agamotto: 'Agamotto', 'image-hotspots': 'Image Hotspots', 'image-juxtaposition': 'Image Juxtaposition', 'image-pair': 'Image Pair', 'find-the-hotspot': 'Find the Hotspot', 'multimedia-choice': 'Multimedia Choice', 'audio-dictation': 'Dictation', 'image-sequencing': 'Image Sequencing', 'find-multiple-hotspots': 'Find Multiple Hotspots', 'virtual-tour': 'Virtual Tour (360)', 'interactive-video': 'Interactive Video', collage: 'Collage', 'image-slider': 'Image Slider', 'ar-scavenger': 'AR Scavenger' })[type];
export const isOwnedMediaVersionId = (value: unknown): value is string => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);

export function ownedMediaTypeForLibrary(library: string): OwnedMediaActivityType | null {
  if (/^H5P\.ARScavenger(?: 1\.4)?$/.test(library)) return 'ar-scavenger';
  if (/^H5P\.Collage(?: 0\.3)?$/.test(library)) return 'collage';
  if (/^H5P\.ImageSlider(?: 1\.1)?$/.test(library)) return 'image-slider';
  if (/^H5P\.InteractiveVideo(?: 1\.28)?$/.test(library)) return 'interactive-video';
  if (/^H5P\.ThreeImage(?: 0\.5)?$/.test(library)) return 'virtual-tour';
  if (/^H5P\.MemoryGame(?: \d+\.\d+)?$/.test(library)) return 'memory-game';
  if (/^H5P\.Agamotto(?: 1\.6)?$/.test(library)) return 'agamotto';
  if (/^H5P\.ImageHotspots(?: 1\.10)?$/.test(library)) return 'image-hotspots';
  if (/^H5P\.ImageJuxtaposition(?: 1\.5)?$/.test(library)) return 'image-juxtaposition';
  if (/^H5P\.ImagePair(?: 1\.4)?$/.test(library)) return 'image-pair';
  if (/^H5P\.ImageHotspotQuestion(?: 1\.8)?$/.test(library)) return 'find-the-hotspot';
  if (/^H5P\.ImageMultipleHotspotQuestion(?: 1\.0)?$/.test(library)) return 'find-multiple-hotspots';
  if (/^H5P\.MultiMediaChoice(?: 0\.3)?$/.test(library)) return 'multimedia-choice';
  if (/^H5P\.ImageSequencing(?: 1\.1)?$/.test(library)) return 'image-sequencing';
  if (/^H5P\.Dictation(?: 1\.3)?$/.test(library)) return 'audio-dictation';
  return null;
}

export function ownedMediaItemCount(type: OwnedMediaActivityType, summary: { cardCount: number; imageCount?: number; hotspotCount?: number; effectiveRequiredCount?: number; pairCount?: number; optionCount?: number; sentenceCount?: number; sequenceCount?: number; audioCount?: number; sceneCount?: number; slotCount?: number; markerCount?: number; modelCount?: number; patternCount?: number; videoCount?: number; textTrackCount?: number; hasSubmitScreen?: boolean; descriptionSlots?: ReadonlyArray<{ kind: 'alt' | 'title'; label: string; text: string }> }): string {
  if (type === 'ar-scavenger') return `${summary.markerCount ?? 0} markers · ${summary.slotCount ?? 0} reading slots · ${summary.modelCount ?? 0} ${summary.modelCount === 1 ? 'model' : 'models'} · source-native scoring`;
  if (type === 'collage' || type === 'image-slider') return `${summary.descriptionSlots?.length ?? summary.slotCount ?? 0} descriptions · ${summary.imageCount ?? 0} image files`;
  if (type === 'interactive-video') return `${summary.slotCount ?? 0} reading slots · ${summary.videoCount ?? 0} video ${summary.videoCount === 1 ? 'file' : 'files'} · ${summary.textTrackCount ?? 0} text ${summary.textTrackCount === 1 ? 'track' : 'tracks'} · ${summary.hasSubmitScreen ? 'submission configured; check native scoring' : 'no native submission screen'}`;
  if (type === 'virtual-tour') return `${summary.sceneCount ?? 0} scenes · ${summary.slotCount ?? 0} reading slots · ${summary.imageCount ?? 0} image files · ${summary.audioCount ?? 0} audio files · ${summary.videoCount ?? 0} video ${summary.videoCount === 1 ? 'file' : 'files'} · ${summary.textTrackCount ?? 0} text ${summary.textTrackCount === 1 ? 'track' : 'tracks'}`;
  if (type === 'image-sequencing') return `${summary.sequenceCount ?? summary.imageCount ?? 0} image positions · ${summary.audioCount ?? 0} audio files`;
  if (type === 'audio-dictation') return `${summary.sentenceCount ?? 0} sentences · ${summary.audioCount ?? 0} audio files`;
  if (type === 'multimedia-choice') return `${summary.optionCount ?? 0} image options · ${summary.imageCount ?? 0} image files`;
  if (type === 'find-multiple-hotspots') return `${summary.hotspotCount ?? 0} hotspots · ${summary.imageCount ?? 0} image ${summary.imageCount === 1 ? 'file' : 'files'}${Number.isSafeInteger(summary.effectiveRequiredCount) && summary.effectiveRequiredCount! > 0 ? ` · find ${summary.effectiveRequiredCount}` : ''}`;
  if (type === 'find-the-hotspot') return `${summary.hotspotCount ?? 0} hotspots · ${summary.imageCount ?? 0} image ${summary.imageCount === 1 ? 'file' : 'files'}`;
  if (type === 'image-hotspots') return `${summary.hotspotCount ?? 0} hotspots · ${summary.imageCount ?? 0} image files`;
  if (type === 'image-juxtaposition') return `${summary.imageCount ?? 0} comparison images`;
  if (type === 'image-pair') return `${summary.pairCount ?? 0} image pairs · ${summary.imageCount ?? 0} image files`;
  return type === 'agamotto' ? `${summary.imageCount ?? 0} image items` : `${summary.cardCount} card pairs`;
}

export function ownedMediaTemplatePlanError(rows: Array<{ type: string; nativeTemplateVersionId?: string }>): string | null {
  const index = rows.findIndex(row => isOwnedMediaActivityType(row.type) && !isOwnedMediaVersionId(row.nativeTemplateVersionId));
  return index < 0 ? null : `Plan row ${index + 1} needs a saved ${ownedMediaActivityLabel(rows[index].type as OwnedMediaActivityType)} media template. Choose a saved activity and select Use saved media template.`;
}

export function ownedMediaActivityTextError(type: OwnedMediaActivityType, task: string, explanation?: string, versionId?: string): string | null {
  if (!isOwnedMediaVersionId(versionId)) return `Choose a saved ${ownedMediaActivityLabel(type)} media template.`;
  const forbidden = type !== 'memory-game'
    ? /<\/?[a-z!][^>]*>|(?:https?:|ftp:|mailto:|www\.|data:|javascript:|vbscript:|blob:|file:)|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/i
    : /<\/?[a-z!][^>]*>|(?:https?:\/\/|www\.|data:|javascript:|vbscript:|blob:|file:\/\/)/i;
  const plain = (value: string) => !forbidden.test(value)
    && new TextDecoder().decode(new TextEncoder().encode(value)) === value;
  const within = (value: string, limit: number) => value.length <= limit
    && (type === 'memory-game' || value.trim().normalize('NFC').length <= limit);
  if (!task.trim() || !within(task, 2000) || !plain(task)) return 'Enter a plain text task of 1–2,000 characters without links or HTML.';
  if (explanation && (!within(explanation, 5000) || !plain(explanation))) return 'Keep the optional explanation within 5,000 plain text characters without links or HTML.';
  return null;
}
