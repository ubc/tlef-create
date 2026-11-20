import { expect, test } from '@jest/globals';
import helpKnowledgeService from '../../services/helpKnowledgeService.js';

test.each([
  ['AR Scavenger saved Link separate tab blocked browser popup settings return continue Quit show evaluation URL title unchanged', 'question-types', 'AR Scavenger with a saved marker activity', 'separate-tab', 'actual browser acceptance'],
  ['AR Scavenger conversation Activity preview saved Link HTTP HTTPS new tab Refresh activity popup settings unchanged URLs titles', 'h5p-studio', 'Revising AR Scavenger reading in conversation', 'separate-tab', 'actual browser acceptance']
])('help retrieves the retained Link action and honest browser acceptance boundary: %s', async (query, id, section, _term, boundary) => {
  const sources = await helpKnowledgeService.retrieve(query, {}, 5);
  const source = sources.find(item => item.documentId === id && item.section === section && item.content.includes(boundary));
  expect(source).toBeDefined(); expect(source.content).toMatch(/popup settings/iu);
  expect(source.content).toMatch(/Return to the AR tab/iu);
  expect(source.navigationPath).toBe(`/help?doc=${id}&section=${id === 'question-types' ? 'ar-scavenger-with-a-saved-marker-activity' : 'revising-ar-scavenger-reading-in-conversation'}`);
});
