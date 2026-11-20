import { useEffect, useRef, useState } from 'react';
import { h5pPreviewAllow, isAudioRecorderH5PLibrary, isSpeechH5PLibrary } from '../../utils/h5pSpeechPermissions';
import { h5pEditorApi } from '../../services/api';

/** H5P's embed protocol, scoped to this authenticated, same-origin preview. */
export default function StudioPreview({ contentId, title, library, requiresMicrophone = false, revision }: { contentId: string; title: string; library?: string | null; requiresMicrophone?: boolean; revision?: string }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [verified, setVerified] = useState<{ scope: string; camera: boolean; recording: boolean; popups: boolean } | null>(null);
  const scope = JSON.stringify([contentId, revision, library]);
  const arHint = /^H5P\.ARScavenger(?:\s|$)/u.test(library || '');
  const camera = verified?.scope === scope && verified.camera === true;
  const recording = camera && verified?.recording === true;
  const popups = camera && verified?.popups === true;
  const microphone = arHint || camera ? recording : requiresMicrophone || isSpeechH5PLibrary(library) || isAudioRecorderH5PLibrary(library);
  useEffect(() => {
    let active = true;
    // Re-selecting a previous content ID must perform a new owned-source check.
    setVerified(null);
    void Promise.resolve().then(() => h5pEditorApi.getDeviceProfile(contentId)).then(response => {
      const data = response?.data;
      if (active && response.success === true && typeof data?.camera === 'boolean' && typeof data.recording === 'boolean') {
        setVerified({ scope, camera: data.camera, recording: data.recording, popups: data.camera === true && data.popups === true });
      }
      else if (active) setVerified({ scope, camera: false, recording: false, popups: false });
    }).catch(() => { if (active) setVerified({ scope, camera: false, recording: false, popups: false }); });
    return () => { active = false; };
  }, [contentId, scope]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const origin = window.location.origin;
    const respond = (action: string) => frame.contentWindow?.postMessage({ context: 'h5p', action }, origin);
    const setHeight = (height: unknown) => {
      if (typeof height === 'number' && Number.isFinite(height) && height > 0 && height <= 100000) {
        frame.style.height = `${Math.ceil(height)}px`;
      }
    };
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.origin !== origin || event.data?.context !== 'h5p') return;
      const data = event.data;
      if (data.action === 'hello') respond('hello');
      if (data.action === 'prepareResize') {
        // Let the iframe shrink before H5P measures its final scroll height.
        setHeight(data.clientHeight);
        respond('resizePrepared');
      }
      if (data.action === 'resize') setHeight(data.scrollHeight);
    };
    const ready = () => respond('ready');
    const resize = () => respond('resize');
    let width = frame.clientWidth;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (frame.clientWidth !== width) {
        width = frame.clientWidth;
        resize();
      }
    });
    observer?.observe(frame);
    window.addEventListener('message', receive);
    window.addEventListener('resize', resize);
    frame.addEventListener('load', ready);
    ready();
    return () => {
      observer?.disconnect();
      window.removeEventListener('message', receive);
      window.removeEventListener('resize', resize);
      frame.removeEventListener('load', ready);
    };
  }, [contentId, camera, recording, popups]);

  return <>
  {arHint && !camera && <p role="status">{verified?.scope === scope ? 'Camera preview is unavailable until this saved activity is verified. Refresh the activity or check its complete local assets in Studio.' : 'Checking this saved activity before allowing camera access…'}</p>}
  <iframe
    ref={frameRef}
    key={`${scope}:${camera}:${recording}:${popups}`}
    className="h5p-studio-preview"
    src={arHint && !camera ? 'about:blank' : `/api/create/h5p-editor/contents/${encodeURIComponent(contentId)}/preview`}
    title={`Preview ${title}`}
    sandbox={camera ? `allow-scripts allow-same-origin${recording ? ' allow-downloads' : ''}${popups ? ' allow-popups allow-popups-to-escape-sandbox' : ''}` : arHint ? 'allow-scripts' : undefined}
    allow={`${h5pPreviewAllow(microphone)}; camera ${camera ? "'self'" : "'none'"}`}
    allowFullScreen
  />
  </>;
}
