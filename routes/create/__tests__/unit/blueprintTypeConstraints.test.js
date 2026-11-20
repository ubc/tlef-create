import { describe, expect, jest, test } from '@jest/globals';
import { blueprintTypeConstraints } from '../../services/blueprintTypeConstraints.js';
import SystemPromptTemplate from '../../models/SystemPromptTemplate.js';

describe('delivery-aware AI Blueprint types', () => {
  test('honors explicit compatible selections while preserving saved type restrictions', () => {
    const options = { targetFormat: 'question-set', approach: 'support', allowedTypes: ['mark-the-words'] };
    expect(blueprintTypeConstraints({ ...options, selectedTypes: ['multiple-choice', 'essay'] }).types)
      .toEqual(['multiple-choice', 'essay']);
    expect(() => blueprintTypeConstraints({ ...options, selectedTypes: ['chart'] })).toThrow(/unavailable/);
    expect(() => blueprintTypeConstraints({ ...options, selectedTypes: ['multimedia-choice'] })).toThrow(/unavailable/);
    expect(() => blueprintTypeConstraints({ ...options, customRules: true, selectedTypes: ['essay'] }))
      .toThrow(/saved type rules/);
  });
  test('fresh support templates include IFrame Embed without a media-template or answer-key instruction', async () => {
    const count = jest.spyOn(SystemPromptTemplate, 'countDocuments').mockResolvedValue(0);
    const find = jest.spyOn(SystemPromptTemplate, 'find').mockReturnValue({ lean: async () => [] });
    const create = jest.spyOn(SystemPromptTemplate, 'create').mockImplementation(async input => input);
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const { initializePromptTemplates } = await import('../../services/promptTemplateInitializer.js');
      await initializePromptTemplates();
      const support = create.mock.calls.map(([value]) => value).find(value => value.approach === 'support');
      expect(support.questionTypeRules.allowedTypes).toContain('iframe-embed');
      expect(support.innerPrompt).toContain('no media template, remote source URL or answer key');
      expect(support.innerPrompt).toContain('Literal angle brackets and URL text remain inert text');
      expect(support.questionTypeRules.allowedTypes).toContain('ar-scavenger');
      expect(support.innerPrompt).toContain('a null authored key does not mean ungraded');
      expect(support.innerPrompt).toContain('Automatic planning cannot invent its template binding');
      const listedTypes = support.innerPrompt.match(/ONLY use these types: ([^\n]+)/u)[1].split(', ');
      expect(listedTypes).toEqual(support.questionTypeRules.allowedTypes);
      expect(support.innerPrompt).toContain('1–8 ungraded text reading slides');
    } finally { count.mockRestore(); find.mockRestore(); create.mockRestore(); log.mockRestore(); }
  });
  test('never invents an AR template binding in automatic or custom-only planning', () => {
    for (const targetFormat of ['standalone', 'mixed-activity']) {
      expect(blueprintTypeConstraints({ targetFormat, approach: 'support', allowedTypes: ['iframe-embed', 'ar-scavenger'] }).types).not.toContain('ar-scavenger');
      expect(() => blueprintTypeConstraints({ targetFormat, approach: 'support', allowedTypes: ['ar-scavenger'], customRules: true })).toThrow(/no compatible activity/);
    }
  });
  test.each(['column', 'interactive-book', 'standalone', 'mixed-activity'])('adds IFrame Embed to existing system support rules in %s without overriding custom exclusions', targetFormat => {
    const allowedTypes = ['summary'];
    const result = blueprintTypeConstraints({ targetFormat, approach: 'support', allowedTypes });
    expect(result.types.filter(type => type === 'iframe-embed')).toHaveLength(1);
    expect(result.instruction).toContain('complete ungraded plain-text reading');
    expect(result.instruction).toContain('application creates its local TXT document');
    expect(result.instruction).toContain('Literal angle brackets and URL text');
    expect(allowedTypes).toEqual(['summary']);
    const excluded = blueprintTypeConstraints({ targetFormat, approach: 'support', allowedTypes: ['audio'], customRules: true });
    expect(excluded.types).toEqual(['audio']); expect(excluded.instruction).not.toContain('For IFrame Embed');
    expect(blueprintTypeConstraints({ targetFormat, approach: 'support', allowedTypes: ['iframe-embed'], customRules: true }).types).toEqual(['iframe-embed']);
  });
  test('never adds IFrame Embed to Question Set or non-support defaults', () => {
    for (const customRules of [false, true]) expect(blueprintTypeConstraints({ targetFormat: 'question-set', approach: 'support',
      allowedTypes: ['multiple-choice', 'iframe-embed'], customRules }).types).not.toContain('iframe-embed');
    for (const approach of ['assess', 'gamify']) expect(blueprintTypeConstraints({ targetFormat: 'column', approach,
      allowedTypes: ['multiple-choice'] }).types).not.toContain('iframe-embed');
  });
  test.each(['column', 'interactive-book', 'standalone', 'mixed-activity'])('adds Audio to existing system support rules in %s without editing stored rules', targetFormat => {
    const allowedTypes = ['flashcard', 'summary', 'mark-the-words'];
    const result = blueprintTypeConstraints({ targetFormat, approach: 'support', allowedTypes });
    expect(result.types).toContain('audio'); expect(result.types.filter(type => type === 'audio')).toHaveLength(1);
    expect(result.instruction).toContain('complete ungraded narration');
    expect(result.instruction).toContain('saved voice after text review');
    expect(result.instruction).toContain('Never invent audio files, URLs or recording identifiers');
    expect(allowedTypes).toEqual(['flashcard', 'summary', 'mark-the-words']);
  });
  test('keeps Audio out of Question Set even when stored or custom rules explicitly include it', () => {
    for (const customRules of [false, true]) {
      const result = blueprintTypeConstraints({ targetFormat: 'question-set', approach: 'support',
        allowedTypes: ['multiple-choice', 'audio'], customRules });
      expect(result.types).toContain('multiple-choice'); expect(result.types).not.toContain('audio');
    }
  });
  test('preserves an explicit custom support exclusion and accepts an explicit compatible Audio-only rule', () => {
    const excluded = blueprintTypeConstraints({ targetFormat: 'column', approach: 'support', allowedTypes: ['summary'], customRules: true });
    expect(excluded.types).toEqual(['summary']); expect(excluded.instruction).not.toContain('For Audio');
    expect(blueprintTypeConstraints({ targetFormat: 'standalone', approach: 'support', allowedTypes: ['audio'], customRules: true }).types).toEqual(['audio']);
  });
  test.each(['assess', 'gamify'])('does not add Audio to existing %s rules', approach => {
    expect(blueprintTypeConstraints({ targetFormat: 'column', approach, allowedTypes: ['multiple-choice'] }).types).not.toContain('audio');
  });
  test.each([
    ['support', ['flashcard', 'summary', 'mark-the-words'], 'flashcards'],
    ['assess', ['multiple-choice', 'true-false', 'essay'], 'advanced-blanks'],
    ['gamify', ['matching', 'cloze', 'crossword'], 'find-the-words']
  ])('extends existing %s system rules for Standalone', (approach, allowedTypes, type) => {
    const result = blueprintTypeConstraints({ targetFormat: 'standalone', approach, allowedTypes });
    expect(result.types).toContain(type);
    expect(result.types).not.toContain(allowedTypes[0]);
    expect(result.instruction).toContain('exactly one plan row');
    expect(allowedTypes).not.toContain(type);
  });
  test('keeps standalone additions out of official container planning', () => {
    const result = blueprintTypeConstraints({ targetFormat: 'column', approach: 'assess', allowedTypes: ['multiple-choice', 'advanced-blanks'] });
    expect(result.types).toEqual(['multiple-choice', 'h5p-summary']);
    expect(result.types).not.toContain('advanced-blanks');
  });
  test('respects explicit custom type restrictions', () => {
    expect(() => blueprintTypeConstraints({ targetFormat: 'standalone', approach: 'assess', allowedTypes: ['multiple-choice'], customRules: true })).toThrow(/no compatible activity/);
    expect(blueprintTypeConstraints({ targetFormat: 'standalone', approach: 'gamify', allowedTypes: ['crossword'], customRules: true }).types).toEqual(['crossword']);
  });
  test('rejects invalid formats and preserves older clients', () => {
    expect(() => blueprintTypeConstraints({ targetFormat: 'bogus', approach: 'support' })).toThrow(/supported delivery/);
    expect(blueprintTypeConstraints({ approach: 'support', allowedTypes: ['flashcard'] })).toBeNull();
  });
});
