import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import OwnedImageDescriptions from './OwnedImageDescriptions';

describe('plain readonly image description review', () => {
  it('renders server-projected text exactly without decoding, clipping, normalization or HTML', () => {
    const text = 'R&D · A&B · A & B · x < y · x <= y · 中文 "引号" · &amp; · e\u0301';
    const malicious = '<img src="x" onerror="alert(1)">';
    const { container } = render(<OwnedImageDescriptions slots={[
      { kind: 'alt', label: 'Image 1', text }, { kind: 'title', label: '<b>Image 2</b>', text: malicious },
      { kind: 'alt', label: 'Image 3', text: '&'.repeat(255) }
    ]} />);
    expect([...container.querySelectorAll('dd')].map(item => item.textContent)).toEqual([text, malicious, '&'.repeat(255)]);
    expect(screen.getByText('Image 1 · Alternative text')).toBeInTheDocument();
    expect(screen.getByText('<b>Image 2</b> · Hover text')).toBeInTheDocument();
    expect(container.querySelector('img, b, input, textarea, button')).toBeNull();
  });
  it('does not create hover or decorative-alt rows that the actual projection did not return', () => {
    const { container } = render(<OwnedImageDescriptions slots={[{ kind: 'alt', label: 'Image 2', text: 'Existing teacher meaning' }]} />);
    expect(container.querySelectorAll('dt')).toHaveLength(1);
    expect(screen.queryByText(/Hover text/)).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
  it('never falls back from a missing candidate projection to a previously viewed version', () => {
    const { container, rerender } = render(<OwnedImageDescriptions slots={[{ kind: 'alt', label: 'Image 1', text: 'Original version A' }]} />);
    rerender(<OwnedImageDescriptions slots={[{ kind: 'alt', label: 'Image 1', text: 'Actual candidate B' }]} />);
    expect(container.querySelector('dd')?.textContent).toBe('Actual candidate B');
    expect(screen.queryByText('Original version A')).not.toBeInTheDocument();
    rerender(<OwnedImageDescriptions unavailableMessage="Refresh this version before reviewing its text." />);
    expect(screen.getByRole('status')).toHaveTextContent('Refresh this version');
    expect(container.querySelector('dl')).toBeNull();
    expect(screen.queryByText('Actual candidate B')).not.toBeInTheDocument();
  });
  it('distinguishes a valid empty inventory from missing data without creating empty fields', () => {
    const { container, rerender } = render(<OwnedImageDescriptions unavailableMessage="Descriptions unavailable" />);
    expect(screen.getByRole('status')).toHaveTextContent('Descriptions unavailable');
    rerender(<OwnedImageDescriptions slots={[]} unavailableMessage="Descriptions unavailable" />);
    expect(screen.getByRole('status')).toHaveTextContent('no existing alternative or hover text to revise');
    expect(container.querySelector('dl')).toBeNull();
    expect(screen.queryByText('Descriptions unavailable')).not.toBeInTheDocument();
  });
  it.each([null, 0, {}, { length: 1 }, 'text', [null], [{ kind: 'alt', label: 'Image 1', text: 0 }],
    [{ kind: 'metadata-title', label: 'Root title', text: 'Protected' }], [{ kind: 'title', text: 'Missing label' }]])
    ('refuses malformed runtime projection data without rendering partial or stale values (%j)', invalid => {
      const { container, rerender } = render(<OwnedImageDescriptions slots={[{ kind: 'alt', label: 'Source', text: 'Old source A' }]} />);
      rerender(<OwnedImageDescriptions slots={invalid as never} unavailableMessage="Descriptions unavailable" />);
      expect(screen.getByRole('status')).toHaveTextContent('Descriptions unavailable');
      expect(container.querySelector('dl')).toBeNull();
      expect(screen.queryByText('Old source A')).not.toBeInTheDocument();
    });
});
