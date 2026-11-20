import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import RegeneratePromptModal from './RegeneratePromptModal';
import { audioNarrationRegenerationRecovery } from './review/audioNarrationReview';

const question = { _id: 'audio1', type: 'audio', questionText: 'Listen to the source.' };
describe('Audio regeneration recovery notice', () => {
  it('keeps the safe operation guidance visible in the real modal and preserves submitted instructions', () => {
    const regenerate = vi.fn();
    render(<RegeneratePromptModal isOpen onClose={vi.fn()} question={question} onRegenerate={regenerate}
      recoveryMessage={audioNarrationRegenerationRecovery({ code: 'AUDIO_SYNTHESIS_OUTCOME_UNCERTAIN' })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('same instructions to check the same request');
    fireEvent.change(screen.getByLabelText('Additional Instructions (Optional)'), { target: { value: 'Preserve the source context. 中文🧠' } });
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate Question' }));
    expect(regenerate).toHaveBeenCalledWith('Preserve the source context. 中文🧠');
  });
  it('does not expose provider errors and distinguishes conflict, rejected checks and unknown results', () => {
    const details = { message: 'secret-provider-details', code: 'AUDIO_NARRATION_REGENERATION_CONFLICT' };
    expect(audioNarrationRegenerationRecovery(details)).toContain('Refresh Review');
    expect(audioNarrationRegenerationRecovery(details)).not.toContain(details.message);
    expect(audioNarrationRegenerationRecovery({ code: 'AUDIO_NARRATION_REGENERATION_REJECTED' })).toContain('not accepted');
    expect(audioNarrationRegenerationRecovery(new Error('secret-provider-details'))).toContain('same request');
    render(<RegeneratePromptModal isOpen onClose={vi.fn()} question={{ ...question, type: 'true-false' }} onRegenerate={vi.fn()} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
