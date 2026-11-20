import { useEffect, useRef } from 'react';
import { studioAssistantApi } from '../../../services/api';
import { h5pPreviewAllow, h5pPreviewSandbox } from '../../../utils/h5pSpeechPermissions';

export default function PreparedQuestionPreview({ id, version, recording = false, requiresMicrophone = false }: { id: string; version: number; recording?: boolean; requiresMicrophone?: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const resize = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow
        || event.data?.type !== 'tlef:h5p-preview-height') return;
      const height = event.data.height;
      if (typeof height === 'number' && Number.isFinite(height)) frame.current.style.height = `${Math.max(320, Math.min(20000, Math.ceil(height)))}px`;
    };
    window.addEventListener('message', resize);
    return () => window.removeEventListener('message', resize);
  }, []);
  return <iframe ref={frame} className="authoring-prepared-preview" title="Checked question set preview"
    src={studioAssistantApi.previewUrl(id, version)} sandbox={h5pPreviewSandbox(recording)} allow={`${h5pPreviewAllow(recording || requiresMicrophone)}; camera 'none'`} />;
}
