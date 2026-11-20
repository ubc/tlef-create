import { fileTypeFromBuffer } from 'file-type';

// These are file-container checks, not a codec/playback or content certificate.
// The owned source policy still decides which kinds each native activity uses.
const binaryMimes = Object.freeze({
  image: new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp']),
  audio: new Set(['audio/mpeg', 'audio/ogg', 'audio/opus', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/x-m4a', 'audio/flac']),
  video: new Set(['video/mp4', 'video/webm', 'video/ogg'])
});
const fail = () => { throw Object.assign(new Error('Save supported real local media or a UTF-8 WebVTT track in the owned template.'), {
  code: 'H5P_MEDIA_FILE_TYPE', status: 422
}); };

export async function detectOwnedMediaFileType(bytes, expectedKind) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) fail();
  if (expectedKind === 'text-track') {
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { fail(); }
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text)) fail();
    const header = text.match(/^WEBVTT(?:[ \t][^\r\n]*)?(?:\r\n|\r|\n|$)/u);
    if (!header || header[0].includes('-->')) fail();
    // WebVTT may contain cue markup, NOTE, STYLE and REGION blocks. They remain
    // opaque teacher bytes, served as inert text/vtt, never generated as HTML.
    return 'text/vtt';
  }
  if (!Object.hasOwn(binaryMimes, expectedKind)) fail();
  const detected = await fileTypeFromBuffer(bytes).catch(() => null);
  if (!detected || !binaryMimes[expectedKind].has(detected.mime)) fail();
  return detected.mime;
}
