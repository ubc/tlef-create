import { describe, expect, test } from '@jest/globals';
import { normalizeIFrameText, normalizeIFrameTextContent, normalizeIFrameTextDraft,
  normalizeIFrameTextTask, normalizeIFrameTextExplanation, createIFrameTextQuestionStrategy } from '../../services/iframeTextContracts.js';

describe('complete inert IFrame reading contract', () => {
  test('normalizes NFC and outer whitespace without interpreting literal code or URLs', () => {
    expect(normalizeIFrameText('  Cafe\u0301\n<script>alert(1)</script> https://example.invalid\t中文  '))
      .toBe('Café\n<script>alert(1)</script> https://example.invalid\t中文');
    expect(normalizeIFrameTextExplanation(undefined)).toBe(''); expect(normalizeIFrameTextExplanation('  ')).toBe('');
  });
  test.each(['', ' '.repeat(6001), 'x'.repeat(6001), '\ud800', '\udfff', '\u0000', '\u000b', '\u007f', '\u0085', '\ufeffbody', 'body\ufeff'])('rejects malformed/bounded raw body %j', value => {
    expect(() => normalizeIFrameText(value)).toThrow();
  });
  test('enforces raw and canonical UTF16 plus UTF8 bounds, with exact upper limits', () => {
    expect(normalizeIFrameText('中'.repeat(6000))).toHaveLength(6000);
    expect(() => normalizeIFrameText('中'.repeat(6000), { utf8Bytes: 17999 })).toThrow();
    expect(() => normalizeIFrameText('e\u0301'.repeat(3001))).toThrow();
    expect(normalizeIFrameTextTask('x'.repeat(2000))).toHaveLength(2000);
    expect(() => normalizeIFrameTextTask('x'.repeat(2001))).toThrow();
    expect(normalizeIFrameTextExplanation('x'.repeat(5000))).toHaveLength(5000);
    expect(() => normalizeIFrameTextExplanation('x'.repeat(5001))).toThrow();
  });
  test('accepts harmless Mongoose defaults and discards them, refusing nonempty settings/media/answers', () => {
    expect(normalizeIFrameTextContent({ readingText: 'Body', options: [], cards: [], selectionMode: 'single' })).toEqual({ readingText: 'Body' });
    for (const extra of [{ source: 'local.txt' }, { image: {} }, { options: ['answer'] }, { selectionMode: 'multiple' }, { readingURL: '' }]) {
      expect(() => normalizeIFrameTextContent({ readingText: 'Body', ...extra })).toThrow();
    }
    expect(normalizeIFrameTextDraft({ questionText: 'Task', content: { readingText: 'Body' } })).toEqual({
      questionText: 'Task', content: { readingText: 'Body' }, correctAnswer: null, explanation: '' });
    expect(() => normalizeIFrameTextDraft({ questionText: 'Task', content: { readingText: 'Body' }, correctAnswer: 'yes' })).toThrow();
  });
  test('normal strategy uses real relevantContent fallback and instructs all learner instructions inside reading', () => {
    const strategy = createIFrameTextQuestionStrategy(), prompt = strategy.buildPrompt({ customPrompt: 'Retain the exclusions', relevantContent: [{ content: 'Exact source fact.' }], contentText: '  ' });
    expect(prompt).toContain('Exact source fact.'); expect(prompt).toContain('Retain the exclusions');
    expect(prompt).toContain('ALL learner-facing instructions'); expect(prompt).toContain('instructor-facing task label');
    expect(strategy.validateNormalize({ responseContent: JSON.stringify({ questionText: 'Task', content: { readingText: 'Body' }, explanation: '' }) }).correctAnswer).toBeNull();
  });
});
