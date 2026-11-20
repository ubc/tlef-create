import { describe, expect, jest, test } from '@jest/globals';

const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012', questionId = '507f1f77bcf86cd799439013', versionId = '507f1f77bcf86cd799439014';
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ resolveMediaActivityVersion: jest.fn(async () => ({ id: versionId, library: 'H5P.MemoryGame 1.3' })) }));
const { default: Question } = await import('../../models/Question.js');
const { default: Quiz } = await import('../../models/Quiz.js');

describe('genuine Mongoose regeneration save revision guard', () => {
  test('save sends an ordinary scoped revision condition to Mongo, and a lost race cannot overwrite the newer question', async () => {
    const updatedAt = new Date('2026-10-14T00:00:00.000Z');
    const question = Question.hydrate(new Question({ _id: questionId, quiz: quizId, createdBy: owner, type: 'memory-game', difficulty: 'easy',
      questionText: 'Match the existing cards.', content: { nativeActivityVersionId: versionId }, correctAnswer: null, __v: 3, updatedAt }).toObject());
    const exists = jest.spyOn(Quiz, 'exists').mockResolvedValue(true);
    const acquire = jest.spyOn(Quiz, 'findOneAndUpdate').mockImplementation(async (_filter, change) => ({ _id: quizId, createdBy: owner,
      __v: 1, questions: [questionId], questionMutation: change.$set.questionMutation }));
    const release = jest.spyOn(Quiz, 'updateOne').mockResolvedValue({ matchedCount: 1 });
    const update = jest.spyOn(Question.collection, 'updateOne').mockResolvedValue({ acknowledged: true, matchedCount: 0, modifiedCount: 0 });
    try {
      question.$where = { createdBy: question.createdBy, quiz: question.quiz, type: 'memory-game', __v: 3, updatedAt };
      question.questionText = 'A generated source-grounded task.';
      question.editHistory.push({ editedBy: owner, changes: 'AI regeneration with LLM' });
      await expect(question.save()).rejects.toMatchObject({ name: 'VersionError' });
      const [filter, changes] = update.mock.calls[0];
      expect(filter).toMatchObject({ _id: question._id, createdBy: question.createdBy, quiz: question.quiz, type: 'memory-game', __v: 3, updatedAt });
      expect(filter.createdBy._bsontype).toBe('ObjectId'); expect(filter.quiz._bsontype).toBe('ObjectId');
      expect(filter).not.toHaveProperty('$where'); expect(changes.$set.questionText).toBe('A generated source-grounded task.');
      expect(acquire).toHaveBeenCalledTimes(1); expect(release).toHaveBeenCalledTimes(1);
    } finally { exists.mockRestore(); acquire.mockRestore(); release.mockRestore(); update.mockRestore(); }
  });
});
