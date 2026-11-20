import { describe, expect, it } from 'vitest';
import type { Question } from '../services/api';
import type { PlanItem } from '../components/generation/generationTypes';
import { reconcilePlanItemsWithQuestions } from './questionPlanSync';

const planItem = (overrides: Partial<PlanItem> = {}): PlanItem => ({
  id: 'plan-1',
  type: 'multiple-choice',
  learningObjectiveId: 'objective-1',
  count: 5,
  difficulty: 'moderate',
  focusArea: 'Apply the model',
  rationale: 'Assess application',
  ...overrides
});

const question = (
  id: string,
  overrides: Partial<Question> = {}
): Question => ({
  _id: id,
  quiz: 'quiz-1',
  learningObjective: 'objective-1',
  type: 'multiple-choice',
  difficulty: 'moderate',
  questionText: `Question ${id}`,
  content: { selectionMode: 'single' },
  correctAnswer: 'A',
  order: 0,
  reviewStatus: 'pending',
  createdBy: 'user-1',
  createdAt: '2026-07-27T00:00:00.000Z',
  updatedAt: '2026-07-27T00:00:00.000Z',
  ...overrides
});

describe('reconcilePlanItemsWithQuestions', () => {
  it('keeps text-only and distinct image rows separate even with the same objective and question type', () => {
    const first = { materialId: 'material', imageId: 'image-a', sha256: 'a'.repeat(64) };
    const second = { materialId: 'material', imageId: 'image-b', sha256: 'b'.repeat(64) };
    const visual = (id: string, image: typeof first) => question(id, { content: { selectionMode: 'single', materialImage: {
      ...image, version: 'material-image-single-choice-v1', generationReceiptId: 'receipt', mime: 'image/png', width: 100, height: 100, alt: 'Diagram'
    } } });
    const rows = [planItem({ id: 'text' }), planItem({ id: 'image-a', materialImage: first }), planItem({ id: 'image-b', materialImage: second })];
    const restored = reconcilePlanItemsWithQuestions(rows, [question('text'), visual('first', first), visual('second', second), visual('third', second)]);
    expect(restored.map(row => [row.id, row.count])).toEqual([['text', 1], ['image-a', 1], ['image-b', 2]]);
  });
  it('recreates an image row with only its original extracted image pointer', () => {
    const pointer = { materialId: 'material', imageId: 'image', sha256: 'a'.repeat(64) };
    const imageQuestion = question('image-question', { content: { selectionMode: 'single', materialImage: {
      ...pointer, version: 'material-image-single-choice-v1', generationReceiptId: 'receipt', mime: 'image/png', width: 100, height: 100, alt: 'Diagram'
    } } });
    expect(reconcilePlanItemsWithQuestions([], [imageQuestion])[0].materialImage).toEqual(pointer);
  });
  it.each(['memory-game', 'agamotto', 'image-hotspots', 'image-juxtaposition', 'image-pair', 'find-the-hotspot', 'multimedia-choice', 'audio-dictation'] as const)('keeps two %s template rows separate and restores the original base rather than the generated result', type => {
    const a = 'a'.repeat(24), b = 'b'.repeat(24), result = 'c'.repeat(24);
    const rows = [planItem({ id: 'memory-a', type, nativeTemplateVersionId: a }), planItem({ id: 'memory-b', type, nativeTemplateVersionId: b })];
    const media = (id: string, base: string) => question(id, { type, correctAnswer: null,
      content: { nativeActivityVersionId: result }, generationMetadata: { nativeTemplateVersionId: base, generatedFrom: [], llmModel: 'test', generationPrompt: '', confidence: 1, processingTime: 1 } });
    const restored = reconcilePlanItemsWithQuestions(rows, [media('a1', a), media('b1', b), media('b2', b)]);
    expect(restored.map(row => [row.id, row.nativeTemplateVersionId, row.count])).toEqual([['memory-a', a, 1], ['memory-b', b, 2]]);
    const added = reconcilePlanItemsWithQuestions([], [media('fresh', b)]);
    expect(added[0]).toMatchObject({ type, nativeTemplateVersionId: b, count: 1 });
  });
  it('can recreate a manual Memory row from its unchanged owned version reference', () => {
    const id = 'a'.repeat(24);
    expect(reconcilePlanItemsWithQuestions([], [question('manual', { type: 'memory-game', learningObjective: undefined, content: { nativeActivityVersionId: id }, correctAnswer: null })])[0])
      .toMatchObject({ nativeTemplateVersionId: id, customPrompt: 'Question manual', useCustomPromptOnly: true });
  });
  it('reduces a persisted plan count to the current Redux question count', () => {
    const currentPlan = [planItem()];
    const reconciled = reconcilePlanItemsWithQuestions(
      currentPlan,
      [question('question-1')]
    );

    expect(reconciled).toEqual([
      expect.objectContaining({
        id: 'plan-1',
        count: 1,
        focusArea: 'Apply the model',
        rationale: 'Assess application'
      })
    ]);
  });

  it('adds a plan row for a manually added question that has no matching row', () => {
    const reconciled = reconcilePlanItemsWithQuestions(
      [planItem()],
      [
        question('question-1'),
        question('question-2', {
          learningObjective: 'objective-2',
          type: 'true-false'
        })
      ]
    );

    expect(reconciled).toEqual([
      expect.objectContaining({ id: 'plan-1', count: 1 }),
      expect.objectContaining({
        id: 'synced-question-2',
        learningObjectiveId: 'objective-2',
        type: 'true-false',
        count: 1
      })
    ]);
  });

  it('preserves separate focus rows when question metadata identifies them', () => {
    const currentPlan = [
      planItem({ id: 'focus-a', count: 2, focusArea: 'Focus A' }),
      planItem({ id: 'focus-b', count: 2, focusArea: 'Focus B' })
    ];
    const reconciled = reconcilePlanItemsWithQuestions(currentPlan, [
      question('question-1', {
        generationMetadata: {
          generatedFrom: [],
          llmModel: 'test',
          generationPrompt: 'test',
          focusArea: 'Focus B',
          confidence: 1,
          processingTime: 1
        }
      })
    ]);

    expect(reconciled).toEqual([
      expect.objectContaining({ id: 'focus-b', count: 1, focusArea: 'Focus B' })
    ]);
  });
});
