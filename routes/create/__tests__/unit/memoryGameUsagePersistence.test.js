import { describe, expect, jest, test } from '@jest/globals';

const owner = '507f1f77bcf86cd799439011', quizId = '507f1f77bcf86cd799439012', versionId = '507f1f77bcf86cd799439013';
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ resolveMediaActivityVersion: jest.fn(async () => ({ id: versionId, library: 'H5P.MemoryGame 1.3' })) }));
const { default: Question } = await import('../../models/Question.js');
const input = (usage, metadata = {}) => ({ quiz: quizId, createdBy: owner, type: 'memory-game', difficulty: 'easy', questionText: 'Match the teacher-selected cards.',
  content: { nativeActivityVersionId: versionId }, correctAnswer: null, generationMetadata: { ...metadata, ...(usage === undefined ? {} : { usage }) } });

describe('real Mongoose optional generation usage persistence', () => {
  test('the genuine Mongoose save serializes known usage into its collection write', async () => {
    const usage = { promptTokens: 46, completionTokens: 40, totalTokens: 86, cachedTokens: 0 };
    let persisted;
    const insert = jest.spyOn(Question.collection, 'insertOne').mockImplementation(async document => {
      persisted = document; return { acknowledged: true, insertedId: document._id };
    });
    try {
      const model = new Question(input(usage)); await model.save();
      expect(insert).toHaveBeenCalledTimes(1); expect(persisted.generationMetadata.usage).toEqual(usage);
      expect(Question.hydrate(persisted).toJSON().generationMetadata.usage).toEqual(usage);
      expect(persisted.generationMetadata.usage).not.toHaveProperty('reasoningTokens');
    } finally { insert.mockRestore(); }
  });
  test('new→stored BSON-shaped object→hydrate→JSON retains all known counts including genuine zeros', async () => {
    const usage = { promptTokens: 46, completionTokens: 40, totalTokens: 86, cachedTokens: 0, cacheWriteTokens: 0, reasoningTokens: 7 };
    const model = new Question(input(usage, { nativeTemplateVersionId: versionId, llmModel: 'configured-model' }));
    await model.validate(); const stored = model.toObject(); const restored = Question.hydrate(stored); await restored.validate();
    expect(restored.toJSON().generationMetadata.usage).toEqual(usage);
    expect(restored.toJSON().generationMetadata.usage).not.toHaveProperty('_id');
    expect(restored.toJSON().generationMetadata.nativeTemplateVersionId).toBe(versionId);
  });
  test('partially known usage preserves absent fields rather than inventing zeros', async () => {
    const model = new Question(input({ totalTokens: 86 })); await model.validate();
    const restored = Question.hydrate(model.toObject()); await restored.validate();
    expect(restored.toJSON().generationMetadata.usage).toEqual({ totalTokens: 86 });
    expect(restored.toJSON().generationMetadata.usage).not.toHaveProperty('promptTokens');
  });
  test('historical Memory and unrelated question types do not acquire a usage default', async () => {
    const memory = Question.hydrate(new Question(input()).toObject()); await memory.validate();
    const old = new Question({ quiz: quizId, createdBy: owner, type: 'multiple-choice', difficulty: 'easy', questionText: 'Choose energy.',
      content: { options: [{ text: 'Energy', isCorrect: true }, { text: 'Sugar', isCorrect: false }] }, correctAnswer: 'Energy' }); await old.validate();
    expect(memory.toJSON().generationMetadata).not.toHaveProperty('usage'); expect(old.toJSON().generationMetadata).not.toHaveProperty('usage');
  });
  test.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity])('invalid token count %s cannot persist', async value => {
    await expect(new Question(input({ totalTokens: value })).validate()).rejects.toThrow('usage.totalTokens');
  });
  test('schema strips unrelated usage payload rather than preserving provider request details', async () => {
    const model = new Question(input({ totalTokens: 2, unrecognized: 'not persisted' })); await model.validate();
    expect(model.toJSON().generationMetadata.usage).toEqual({ totalTokens: 2 });
  });
});
