import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PreparedQuestionPreview from './PreparedQuestionPreview';

vi.mock('../../../services/api', () => ({ studioAssistantApi: { previewUrl: (id: string, version: number) => `/preview/${id}?v=${version}` } }));

describe('checked question preview device permissions', () => {
  it('keeps the default text-only prepared preview opaque without microphone or downloads', () => {
    render(<PreparedQuestionPreview id="assistant" version={2} />);
    const frame = screen.getByTitle('Checked question set preview');
    expect(frame).toHaveAttribute('src', '/preview/assistant?v=2');
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
    expect(frame).toHaveAttribute('allow', "fullscreen; camera 'none'");
  });

  it('permits a checked recording document to use its microphone, stable origin and local WAV download', () => {
    render(<PreparedQuestionPreview id="assistant" version={1} recording />);
    const frame = screen.getByTitle('Checked question set preview');
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-downloads');
    expect(frame).toHaveAttribute('allow', "fullscreen; microphone *; camera 'none'");
  });

  it('keeps a speech recognition document opaque while delegating only its microphone', () => {
    render(<PreparedQuestionPreview id="assistant" version={1} requiresMicrophone />);
    const frame = screen.getByTitle('Checked question set preview');
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
    expect(frame).toHaveAttribute('allow', "fullscreen; microphone *; camera 'none'");
  });

  it('removes recorder permissions when the visible checked document switches to ordinary content', () => {
    const view = render(<PreparedQuestionPreview id="assistant" version={1} recording />);
    view.rerender(<PreparedQuestionPreview id="assistant" version={2} />);
    expect(screen.getByTitle('Checked question set preview')).toHaveAttribute('sandbox', 'allow-scripts');
    expect(screen.getByTitle('Checked question set preview')).toHaveAttribute('allow', "fullscreen; camera 'none'");
  });

  it('preserves bounded resizing and rejects unrelated-frame messages', () => {
    render(<PreparedQuestionPreview id="assistant" version={1} recording />);
    const frame = screen.getByTitle('Checked question set preview') as HTMLIFrameElement;
    fireEvent(window, new MessageEvent('message', { source: window, data: { type: 'tlef:h5p-preview-height', height: 900 } }));
    expect(frame.style.height).toBe('');
    fireEvent(window, new MessageEvent('message', { source: frame.contentWindow, data: { type: 'tlef:h5p-preview-height', height: 900 } }));
    expect(frame.style.height).toBe('900px');
  });
});
