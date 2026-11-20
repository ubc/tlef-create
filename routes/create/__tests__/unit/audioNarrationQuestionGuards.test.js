import { createHash } from 'node:crypto';
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { audioNarrationQuestionGuards, createAudioNarrationQuestionValidator } from '../../services/audioNarrationQuestionGuards.js';
import { normalizeAudioNarrationText } from '../../services/audioNarrationContracts.js';
import Question from '../../models/Question.js';

const owner = '507f1f77bcf86cd799439012', quizId = '507f1f77bcf86cd799439011', receiptId = 'a'.repeat(32);
const narrationText = normalizeAudioNarrationText('A grounded course recap.'), scriptSHA256 = createHash('sha256').update(narrationText).digest('hex');
const input = () => ({ content: { narrationText, audioSynthesisReceiptId: receiptId }, owner, quizId,
  questionText: 'Listen to the recap.\nThen compare 1 < 2.', explanation: 'Grounded activity notes.' });
afterEach(() => jest.restoreAllMocks());
describe('saved normal Audio Question validation', () => {
  test('checks the exact canonical script and private file using the actual owner and quiz scope', async () => {
    const readAudio = jest.fn(async () => ({ receiptId, asset: { metadata: { scriptSHA256 } } }));
    const validate = createAudioNarrationQuestionValidator({ readAudio });
    expect(await validate(input())).toEqual(input().content);
    expect(readAudio).toHaveBeenCalledWith({ owner, scopeKind: 'quiz', scopeId: quizId, receiptId, scriptSHA256 });
  });
  test.each(['pending', 'changed-script', 'bad-owner', 'html-task', 'broken-notes'])('%s fails before any private read', async change => {
    const readAudio = jest.fn(), value = input(), validate = createAudioNarrationQuestionValidator({ readAudio });
    if (change === 'pending') delete value.content.audioSynthesisReceiptId;
    if (change === 'changed-script') value.content.narrationText = 'An unreviewed replacement.';
    if (change === 'bad-owner') value.owner = 'invalid';
    if (change === 'html-task') value.questionText = '<script>invented()</script>';
    if (change === 'broken-notes') value.explanation = '\uD800';
    await expect(validate(value)).rejects.toMatchObject({ code: 'AUDIO_NARRATION_CONTENT' });
    expect(readAudio).not.toHaveBeenCalled();
  });
  test.each(['foreign-scope', 'missing-file', 'script-mismatch'])('%s cannot be repaired by validation or silently saved', async change => {
    const readAudio = jest.fn(async () => {
      if (change !== 'script-mismatch') throw Object.assign(new Error('Saved audio unavailable'), { code: 'AUDIO_SYNTHESIS_NOT_FOUND' });
      return { receiptId, asset: { metadata: { scriptSHA256: 'b'.repeat(64) } } };
    });
    await expect(createAudioNarrationQuestionValidator({ readAudio })(input())).rejects.toThrow();
    expect(readAudio).toHaveBeenCalledTimes(1);
  });
  test('the actual Mongoose validation hook resolves the owned file, projects defaults and removes a fake answer key', async () => {
    const value = input(), readAudio = jest.fn(async () => ({ receiptId, asset: { metadata: { scriptSHA256 } } }));
    const guard = jest.spyOn(audioNarrationQuestionGuards, 'validate').mockImplementation(createAudioNarrationQuestionValidator({ readAudio }));
    const question = new Question({ quiz: quizId, createdBy: owner, type: 'audio', difficulty: 'moderate', order: 0,
      questionText: value.questionText, explanation: value.explanation, content: value.content, correctAnswer: 'invented-key' });
    await question.validate();
    expect(guard).toHaveBeenCalledTimes(1); expect(readAudio).toHaveBeenCalledTimes(1);
    expect(question.correctAnswer).toBeNull(); expect(question.toJSON().content).toEqual(value.content);
    guard.mockRejectedValue(new Error('The private audio does not belong to this learning object.'));
    await expect(question.validate()).rejects.toMatchObject({ errors: { content: expect.anything() } });
  });
  test('existing question types never invoke an Audio asset lookup', async () => {
    const guard = jest.spyOn(audioNarrationQuestionGuards, 'validate');
    const question = new Question({ quiz: quizId, createdBy: owner, type: 'multiple-choice', difficulty: 'moderate', order: 0,
      questionText: 'Which one?', content: { options: [{ text: 'A', isCorrect: true }] }, correctAnswer: 'A' });
    await question.validate(); expect(guard).not.toHaveBeenCalled();
  });
});
