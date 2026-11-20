export const OWNED_MEDIA_DEFAULT_FILE_BYTES = 10 * 1024 * 1024;
const DEFAULT_TOTAL_BYTES = 45 * 1024 * 1024;
const TOUR_VIDEO_BYTES = 50 * 1024 * 1024;
const TOUR_TOTAL_BYTES = 100 * 1024 * 1024;

// Both native video activities carry existing uploaded Video files. Other
// activity types, and image/audio/track files, retain their earlier limits.
const carriesVideo = library => ['H5P.ThreeImage 0.5', 'H5P.InteractiveVideo 1.28'].includes(library);
export const ownedMediaFileByteLimit = (library, kind) =>
  carriesVideo(library) && kind === 'video' ? TOUR_VIDEO_BYTES : OWNED_MEDIA_DEFAULT_FILE_BYTES;
export const ownedMediaTotalByteLimit = library =>
  carriesVideo(library) ? TOUR_TOTAL_BYTES : DEFAULT_TOTAL_BYTES;
