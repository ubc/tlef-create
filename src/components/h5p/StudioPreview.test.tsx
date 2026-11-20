import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import StudioPreview from './StudioPreview';

const profile = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', () => ({ h5pEditorApi: { getDeviceProfile: profile } }));
beforeEach(() => { vi.clearAllMocks(); profile.mockResolvedValue({ success: true, data: { camera: false, recording: false } }); });

describe('StudioPreview', () => {
  it('delegates a checked collection containing a recorder while leaving ordinary collection previews unchanged', () => {
    const view = render(<StudioPreview contentId="123" title="Collection" library="H5P.Column 1.18" requiresMicrophone />);
    expect(screen.getByTitle('Preview Collection')).toHaveAttribute('allow', "fullscreen; microphone *; camera 'none'");
    expect(screen.getByTitle('Preview Collection')).not.toHaveAttribute('sandbox');
    view.rerender(<StudioPreview contentId="124" title="Collection" library="H5P.Column 1.18" />);
    expect(screen.getByTitle('Preview Collection')).toHaveAttribute('allow', "fullscreen; camera 'none'");
  });
  it.each(['H5P.AudioRecorder', 'H5P.AudioRecorder 1.0'])('delegates recording access for viewed %s without changing the existing ordinary Studio iframe', library => {
    render(<StudioPreview contentId="123" title="Recorder" library={library} />);
    expect(screen.getByTitle('Preview Recorder')).toHaveAttribute('allow', "fullscreen; microphone *; camera 'none'");
    expect(screen.getByTitle('Preview Recorder')).not.toHaveAttribute('sandbox');
  });
  it.each(['H5P.SpeakTheWords 1.5', 'H5P.SpeakTheWordsSet', 'H5P.SpeakTheWordsSet 1.3'])('delegates the microphone only for known speech library %s', library => {
    render(<StudioPreview contentId="123" title="Speech" library={library} />);
    expect(screen.getByTitle('Preview Speech')).toHaveAttribute('allow', "fullscreen; microphone *; camera 'none'");
  });
  it.each([undefined, 'H5P.MultiChoice 1.16', 'H5P.SpeakTheWordsInjected 1.5', 'H5P.AudioRecorderInjected 1.0', 'H5P.AudioRecorder 9.0'])('keeps microphone access undelegated for %s', library => {
    render(<StudioPreview contentId="123" title="Text" library={library} />);
    expect(screen.getByTitle('Preview Text')).toHaveAttribute('allow', "fullscreen; camera 'none'");
  });
  it('grants camera and a stable origin only from the owned server profile, not a client AR library label', async () => {
    let resolve: (value: unknown) => void = () => {};
    profile.mockImplementation(() => new Promise(r => { resolve = r; }));
    render(<StudioPreview contentId="ar1" title="AR" library="H5P.ARScavenger 1.4" requiresMicrophone />);
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('src', 'about:blank');
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('sandbox', 'allow-scripts');
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('allow', "fullscreen; camera 'none'");
    await waitFor(() => expect(profile).toHaveBeenCalledWith('ar1'));
    await act(async () => resolve({ success: true, data: { camera: true, recording: false } }));
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('src', '/api/create/h5p-editor/contents/ar1/preview');
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin');
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('allow', "fullscreen; camera 'self'");
  });
  it('delegates AR microphone and download only for a verified retained recording child', async () => {
    profile.mockResolvedValue({ success: true, data: { camera: true, recording: true } });
    render(<StudioPreview contentId="ar-recording" title="AR" library="H5P.ARScavenger 1.4" />);
    await waitFor(() => expect(screen.getByTitle('Preview AR')).toHaveAttribute('allow', "fullscreen; microphone *; camera 'self'"));
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-downloads');
  });
  it('enables native Link popups solely from the verified owned profile without enabling recording', async () => {
    profile.mockResolvedValue({ success: true, data: { camera: true, recording: false, popups: true } });
    render(<StudioPreview contentId="ar-link" title="AR" library="H5P.ARScavenger 1.4" />);
    await waitFor(() => expect(screen.getByTitle('Preview AR')).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox'));
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('allow', "fullscreen; camera 'self'");
  });
  it('revokes popup permission while a changed saved revision with the same content ID is being rechecked', async () => {
    profile.mockResolvedValueOnce({ success: true, data: { camera: true, recording: false, popups: true } });
    const view = render(<StudioPreview contentId="same" title="AR" library="H5P.ARScavenger 1.4" revision="before" />);
    await waitFor(() => expect(screen.getByTitle('Preview AR').getAttribute('sandbox')).toContain('allow-popups'));
    profile.mockImplementation(() => new Promise(() => {}));
    view.rerender(<StudioPreview contentId="same" title="AR" library="H5P.ARScavenger 1.4" revision="after" />);
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('sandbox', 'allow-scripts');
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('src', 'about:blank');
    await waitFor(() => expect(profile).toHaveBeenCalledTimes(2));
  });
  it.each([true, 'true'])('never grants popup privilege from an unverified ordinary response (%s)', async popups => {
    profile.mockResolvedValue({ success: true, data: { camera: false, recording: false, popups } });
    render(<StudioPreview contentId="ordinary" title="Read" library="H5P.AdvancedText 1.1" />);
    await waitFor(() => expect(profile).toHaveBeenCalled());
    expect(screen.getByTitle('Preview Read')).not.toHaveAttribute('sandbox');
  });
  it.each([{ success: true, data: { camera: 'true', recording: true } }, { success: false, data: { camera: true, recording: true } }, { success: true, data: { camera: true } }])('fails closed for an invalid profile (%j)', async response => {
    profile.mockResolvedValue(response);
    render(<StudioPreview contentId="ar-invalid" title="AR" library="H5P.ARScavenger 1.4" requiresMicrophone />);
    await screen.findByText(/Camera preview is unavailable/);
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('allow', "fullscreen; camera 'none'");
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('sandbox', 'allow-scripts');
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('src', 'about:blank');
  });
  it('ignores a stale profile and immediately removes old permissions when the saved content changes', async () => {
    const resolves = new Map<string, (value: unknown) => void>();
    profile.mockImplementation(id => new Promise(resolve => resolves.set(id, resolve)));
    const view = render(<StudioPreview contentId="old" title="AR" library="H5P.ARScavenger 1.4" />);
    await waitFor(() => expect(resolves.has('old')).toBe(true));
    view.rerender(<StudioPreview contentId="new" title="AR" library="H5P.ARScavenger 1.4" />);
    await act(async () => resolves.get('old')?.({ success: true, data: { camera: true, recording: true } }));
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('allow', "fullscreen; camera 'none'");
    await waitFor(() => expect(resolves.has('new')).toBe(true));
    await act(async () => resolves.get('new')?.({ success: true, data: { camera: true, recording: false } }));
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('src', '/api/create/h5p-editor/contents/new/preview');
    view.rerender(<StudioPreview contentId="third" title="AR" library="H5P.ARScavenger 1.4" />);
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('allow', "fullscreen; camera 'none'");
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('src', 'about:blank');
    view.rerender(<StudioPreview contentId="new" title="AR" library="H5P.ARScavenger 1.4" />);
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('allow', "fullscreen; camera 'none'");
    expect(screen.getByTitle('Preview AR')).toHaveAttribute('src', 'about:blank');
  });
  it('follows H5P resize handshakes, growing and shrinking after interactions', () => {
    render(<StudioPreview contentId="123" title="Activity" />);
    const frame = screen.getByTitle('Preview Activity') as HTMLIFrameElement;
    const post = vi.spyOn(frame.contentWindow!, 'postMessage');
    const receive = (data: object) => fireEvent(window, new MessageEvent('message', {
      origin: window.location.origin, source: frame.contentWindow,
      data: { context: 'h5p', ...data }
    }));
    fireEvent.load(frame);
    expect(post).toHaveBeenCalledWith({ context: 'h5p', action: 'ready' }, window.location.origin);
    receive({ action: 'hello' });
    expect(post).toHaveBeenCalledWith({ context: 'h5p', action: 'hello' }, window.location.origin);
    receive({ action: 'prepareResize', clientHeight: 1400 });
    expect(post).toHaveBeenCalledWith({ context: 'h5p', action: 'resizePrepared' }, window.location.origin);
    receive({ action: 'resize', scrollHeight: 1450.5 });
    expect(frame.style.height).toBe('1451px');
    receive({ action: 'prepareResize', clientHeight: 200 });
    receive({ action: 'resize', scrollHeight: 220 });
    expect(frame.style.height).toBe('220px');
    expect(frame).toHaveAttribute('allowfullscreen');
  });

  it('ignores unrelated frames, origins, malformed dimensions and unmounted previews', () => {
    const view = render(<StudioPreview contentId="123" title="Activity" />);
    const frame = screen.getByTitle('Preview Activity') as HTMLIFrameElement;
    const origin = window.location.origin;
    const source = frame.contentWindow;
    for (const data of [
      { origin: 'https://other.example', source, data: { context: 'h5p', action: 'resize', scrollHeight: 800 } },
      { origin, source: window, data: { context: 'h5p', action: 'resize', scrollHeight: 800 } },
      ...[-5, Infinity, NaN, '800', 100001].map(scrollHeight => ({ origin, source, data: { context: 'h5p', action: 'resize', scrollHeight } })),
      { origin, source, data: null }
    ]) fireEvent(window, new MessageEvent('message', data));
    expect(frame.style.height).toBe('');
    view.unmount();
    fireEvent(window, new MessageEvent('message', { origin, source, data: { context: 'h5p', action: 'resize', scrollHeight: 900 } }));
    expect(frame.style.height).toBe('');
  });
});
