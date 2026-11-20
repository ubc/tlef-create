import { createHash } from 'node:crypto';
import { describe, expect, jest, test } from '@jest/globals';
import { createAudioNarrationMaterializer, getMaterializedAudioNarrationQuestion } from '../../services/audioNarrationMaterialization.js';
import { normalizeAudioNarrationText } from '../../services/audioNarrationContracts.js';
import { AUDIO_AI_VOICE_DISCLOSURE } from '../../services/audioSynthesisService.js';
import Question from '../../models/Question.js';
import { convertQuestionToH5P } from '../../services/h5pExportService.js';

const owner = '507f1f77bcf86cd799439012', quizId = '507f1f77bcf86cd799439011', questionId = '507f1f77bcf86cd799439010';
const receiptId = 'a'.repeat(32), sha = value => createHash('sha256').update(value).digest('hex');
const narrationText = normalizeAudioNarrationText('An evidence-grounded listening recap.');
function fixture(options = {}) {
  const bytes = Buffer.alloc(44 + 4800 * 2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(24000, 24); bytes.writeUInt32LE(48000, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40);
  bytes.writeInt16LE(1000, 44);
  const question = { _id: questionId, type: 'audio', questionText: 'Listen to the course recap.', content: { narrationText, audioSynthesisReceiptId: receiptId } };
  const quiz = { _id: quizId, createdBy: owner, questions: [question] };
  const readAudio = jest.fn(async query => {
    expect(query).toEqual({ owner, scopeKind: 'quiz', scopeId: quizId, receiptId, scriptSHA256: sha(narrationText), signal: undefined });
    return { receiptId, bytes, asset: { sha256: sha(bytes), bytes: bytes.length, mime: 'audio/wav', metadata: {
      scriptSHA256: sha(narrationText), aiGeneratedVoice: true, disclosure: AUDIO_AI_VOICE_DISCLOSURE } } };
  });
  return { bytes, question, quiz, readAudio, materialize: createAudioNarrationMaterializer({ readAudio, ...options }) };
}
describe('normal Audio question materialization before registration', () => {
  test('unrelated activities keep their identity and cause no private reads', async () => {
    const f = fixture(); f.quiz.questions = [{ type: 'true-false' }];
    const result = await f.materialize(f.quiz); expect(result).toEqual({ quiz: f.quiz, assets: [] });
    expect(result.quiz).toBe(f.quiz); expect(f.readAudio).not.toHaveBeenCalled();
  });
  test('raw API-shaped records cannot reach the synchronous adapter; only the returned object can', async () => {
    const f = fixture(); expect(() => getMaterializedAudioNarrationQuestion(f.question)).toThrow('owned saved audio');
    const result = await f.materialize(f.quiz), question = result.quiz.questions[0];
    expect(question).not.toBe(f.question); expect(() => getMaterializedAudioNarrationQuestion(f.question)).toThrow();
    expect(() => getMaterializedAudioNarrationQuestion(JSON.parse(JSON.stringify(question)))).toThrow();
    const runnable = getMaterializedAudioNarrationQuestion(question);
    expect(convertQuestionToH5P(question, result.quiz)).toEqual(runnable);
    expect(runnable.library).toBe('H5P.Audio 1.5'); expect(runnable.params.files[0].path).toBe(result.assets[0].path);
    expect(runnable.params).toMatchObject({ controls: true, autoplay: false });
    runnable.params.autoplay = true; expect(getMaterializedAudioNarrationQuestion(question).params.autoplay).toBe(false);
    expect(result.assets[0].bytes.equals(f.bytes)).toBe(true); expect(result.assets[0].questionId).toBe(questionId);
    expect(f.readAudio).toHaveBeenCalledTimes(1);
  });
  test('reusing an owned narration deduplicates file bytes but retains distinct native child identities', async () => {
    const f = fixture(); f.quiz.questions.push({ ...f.question, _id: '507f1f77bcf86cd799439009' });
    const result = await f.materialize(f.quiz);
    expect(result.assets).toHaveLength(1); expect(result.quiz.questions).toHaveLength(2); expect(f.readAudio).toHaveBeenCalledTimes(1);
    const children = result.quiz.questions.map(getMaterializedAudioNarrationQuestion);
    expect(children[0].subContentId).not.toBe(children[1].subContentId);
    expect(children[0].params).toEqual(children[1].params);
  });
  test('a real question serializer is used without changing the original saved record', async () => {
    const f = fixture(), json = JSON.stringify(f.question), serialized = { ...f.question };
    f.question.toObject = jest.fn(() => ({ ...serialized }));
    const result = await f.materialize(f.quiz); expect(f.question.toObject).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(f.question)).toBe(json); expect(result.quiz.questions[0].content).toEqual(f.question.content);
  });
  test('an actual hydrated Mongoose Question with shared content defaults previews without mutating saved content', async () => {
    const f = fixture();
    const saved = Question.hydrate({ ...f.question, quiz: quizId, createdBy: owner, correctAnswer: null });
    const before = JSON.stringify(saved.toObject());
    expect(Object.keys(saved.toObject().content).length).toBeGreaterThan(2);
    f.quiz.questions = [saved];
    const result = await f.materialize(f.quiz);
    expect(getMaterializedAudioNarrationQuestion(result.quiz.questions[0]).library).toBe('H5P.Audio 1.5');
    expect(f.readAudio).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(saved.toObject())).toBe(before);
  });
  test('aggregate audio bytes are bounded before a successful native result can escape', async () => {
    const f = fixture({ maximumBytes: 44 });
    await expect(f.materialize(f.quiz)).rejects.toThrow('media size limit');
    expect(() => getMaterializedAudioNarrationQuestion(f.question)).toThrow();
  });
  test('an unsaved question, pending narration or malformed quiz fails without reading audio', async () => {
    const f = fixture(); delete f.question._id;
    await expect(f.materialize(f.quiz)).rejects.toThrow('Save this Audio question');
    f.question._id = questionId; delete f.question.content.audioSynthesisReceiptId;
    await expect(f.materialize(f.quiz)).rejects.toThrow('Generate and save audio');
    await expect(f.materialize(undefined)).rejects.toThrow('saved questions'); expect(f.readAudio).not.toHaveBeenCalled();
  });
  test('a foreign-owner private read failure propagates without fabricating a placeholder native path', async () => {
    const f = fixture(); f.readAudio.mockRejectedValue(Object.assign(new Error('Not found'), { code: 'AUDIO_SYNTHESIS_NOT_FOUND' }));
    await expect(f.materialize(f.quiz)).rejects.toMatchObject({ code: 'AUDIO_SYNTHESIS_NOT_FOUND' });
    expect(() => getMaterializedAudioNarrationQuestion(f.question)).toThrow();
  });
  test('a long Unicode task receives a valid title without splitting a surrogate pair', async () => {
    const f = fixture(); f.question.questionText = 'x'.repeat(199) + '🌿 more detail';
    const result = await f.materialize(f.quiz), child = getMaterializedAudioNarrationQuestion(result.quiz.questions[0]);
    expect(child.metadata.title).toBe('x'.repeat(199));
  });
  test.each([
    ['Listen to the recap.\nThen explain the cause.', 'Listen to the recap. Then explain the cause.'],
    ['Listen and compare 1 < 2.', 'Listen and compare 1 2.']
  ])('a valid task %p derives a safe native title while keeping its complete saved text', async (task, title) => {
    const f = fixture(); f.question.questionText = task;
    const result = await f.materialize(f.quiz), saved = result.quiz.questions[0];
    expect(saved.questionText).toBe(task); expect(f.question.questionText).toBe(task);
    expect(getMaterializedAudioNarrationQuestion(saved).metadata.title).toBe(title);
    expect(saved.content.narrationText).toBe(narrationText); expect(f.readAudio).toHaveBeenCalledTimes(1);
  });
});
