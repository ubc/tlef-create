import { expect, test } from '@jest/globals';
import helpKnowledgeService from '../../services/helpKnowledgeService.js';

test('unavailable IFrame reading help reopens the saved preview without proposing AI regeneration', async () => {
  const sources = await helpKnowledgeService.retrieve('IFrame Embed Saved reading is unavailable expired previous preview link Reading text save edits close reopen Preview saved Studio activity', {}, 5);
  const source = sources.find(item => item.documentId === 'question-types' && item.section === 'IFrame Embed embedded reading'
    && item.content.includes('Saved reading is unavailable'));
  expect(source).toBeDefined();
  expect(source.content).toContain('close and reopen Preview');
  expect(source.content).toContain('does not regenerate the reading or make another AI request');
  expect(source.content).toContain('Check the final paragraph');
  expect(source.navigationPath).toBe('/help?doc=question-types&section=iframe-embed-embedded-reading');
});
