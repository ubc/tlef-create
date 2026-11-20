import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AudioNarrationFields } from './AudioNarrationFields';

const opening = 'This audio uses an AI-generated voice.\n\n';
const narrationText = opening + 'Explain how energy moves through this ecosystem. 生态系统🧠';
const audioSynthesisReceiptId = 'a'.repeat(32);

describe('Audio narration script review', () => {
  it('supports an authenticated version verification without exposing a private receipt', () => {
    render(<AudioNarrationFields content={{ narrationText }} savedAudioVerified />);
    expect(screen.getByRole('status')).toHaveTextContent('verified against its reviewed narration');
    expect(screen.getByText(/use Play or Pause/)).toBeInTheDocument();
    expect(screen.queryByText(/No saved generated audio/)).not.toBeInTheDocument();
  });
  it('shows the complete canonical script, including its spoken disclosure, without an editable field', () => {
    render(<AudioNarrationFields content={{ narrationText, audioSynthesisReceiptId }} isEditing />);
    const script = within(screen.getByRole('region', { name: 'Narration script' }));
    expect(script.getByText(/This audio uses an AI-generated voice/).textContent).toBe(narrationText);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByText(/stays read only in this editor/)).toHaveTextContent('must be reviewed and synthesized again');
    expect(screen.getByText(/stays read only in this editor/)).toHaveTextContent('previous audio cannot be reused for changed text');
  });

  it('distinguishes a saved reference from playback and explains the native controls without inventing a URL', () => {
    const { container } = render(<AudioNarrationFields content={{ narrationText, audioSynthesisReceiptId }} />);
    expect(screen.getByRole('status')).toHaveTextContent('A saved generated audio reference is present');
    expect(screen.getByText(/use Play or Pause/)).toHaveTextContent('progress bar to seek or return to the beginning');
    expect(screen.getByText(/use Play or Pause/)).toHaveTextContent('This panel does not play audio');
    expect(screen.queryByText(audioSynthesisReceiptId)).not.toBeInTheDocument();
    expect(container.querySelector('audio, source, iframe, a')).toBeNull();
    expect(screen.queryByRole('button', { name: /play|pause/i })).not.toBeInTheDocument();
  });

  it('explains an activity that has neither a generated script nor saved audio', () => {
    render(<AudioNarrationFields content={{}} />);
    expect(screen.getByRole('status')).toHaveTextContent('No saved generated audio is attached');
    expect(screen.getByText('No narration script is available.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/use Play or Pause/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps an unsynthesized script visible without claiming an audio file has been saved', () => {
    render(<AudioNarrationFields content={{ narrationText }} />);
    expect(screen.getByText(/This audio uses an AI-generated voice/).textContent).toBe(narrationText);
    expect(screen.getByRole('status')).toHaveTextContent('No saved generated audio is attached');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/use Play or Pause/)).not.toBeInTheDocument();
  });

  it('preserves every line and Unicode codepoint of a long script as literal text', () => {
    const longScript = opening + ('中文 🧠 café e\u0301\n'.repeat(230)) + 'LAST LINE <audio src="invented.wav">';
    const { container } = render(<AudioNarrationFields content={{ narrationText: longScript }} />);
    const paragraph = within(screen.getByRole('region', { name: 'Narration script' })).getByText(/This audio uses/);
    expect(paragraph.textContent).toBe(longScript);
    expect(paragraph).toHaveStyle({ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' });
    expect(container.querySelector('audio')).toBeNull();
  });

  it('flags a missing disclosure without silently inserting text into the saved script', () => {
    const script = 'A lesson without the fixed opening disclosure.';
    render(<AudioNarrationFields content={{ narrationText: script, audioSynthesisReceiptId }} />);
    expect(screen.getByText(script).textContent).toBe(script);
    expect(screen.getByRole('alert')).toHaveTextContent('Regenerate the narration and audio before using it');
    expect(screen.queryByText(/This audio uses an AI-generated voice/)).not.toBeInTheDocument();
  });

  it('requests regeneration through the caller without editing the script or receipt', () => {
    const content = Object.freeze({ narrationText, audioSynthesisReceiptId });
    const regenerate = vi.fn();
    render(<AudioNarrationFields content={content} onRegenerate={regenerate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate narration and audio' }));
    expect(regenerate).toHaveBeenCalledTimes(1);
    expect(regenerate).toHaveBeenCalledWith();
    expect(content).toEqual({ narrationText, audioSynthesisReceiptId });
    expect(screen.getByText(/This audio uses an AI-generated voice/).textContent).toBe(narrationText);
  });

  it('has no learner answer, correctness, microphone or recording controls', () => {
    const { container } = render(<AudioNarrationFields content={{ narrationText, audioSynthesisReceiptId }} />);
    expect(screen.getByText(/ungraded listening activity/)).toHaveTextContent('no answer key or learner score');
    expect(screen.queryByLabelText(/correct|answer|record|microphone/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /check|record|microphone|answer/i })).not.toBeInTheDocument();
    expect(container.querySelector('input, select, textarea')).toBeNull();
  });
});
