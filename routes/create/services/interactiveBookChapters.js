import { getH5PTypeAdapter } from '../config/h5pTypeAdapterRegistry.js';

const referenceId = value => String(value?._id ?? value ?? '');
export const isBookQuestion = question => getH5PTypeAdapter(question.type)?.containers.includes('interactive-book');
const newChapter = (title, questionIds) => ({ title, questionIds, containerType: 'column',
  passPercentage: 50, disableBackwardsNavigation: false, randomizeQuestions: false });

export function resolveInteractiveBookChapters(quiz) {
  const questions = (quiz.questions || []).filter(isBookQuestion);
  if (quiz.chapters?.length) {
    const visible = new Set(questions.map(referenceId));
    const chapters = quiz.chapters.map(chapter => ({
      ...newChapter(chapter.title || 'Chapter', []),
      containerType: chapter.containerType || 'column',
      passPercentage: chapter.passPercentage ?? 50,
      disableBackwardsNavigation: !!chapter.disableBackwardsNavigation,
      randomizeQuestions: !!chapter.randomizeQuestions,
      questionIds: (chapter.questionIds || []).map(referenceId).filter(id => visible.has(id))
    })).filter(chapter => chapter.questionIds.length);
    const assigned = new Set(chapters.flatMap(chapter => chapter.questionIds));
    const unassigned = questions.map(referenceId).filter(id => !assigned.has(id));
    if (unassigned.length) chapters.push(newChapter('Unassigned', unassigned));
    return chapters;
  }

  const objectives = (quiz.learningObjectives || []).filter(objective => objective?.text)
    .sort((left, right) => (left.order ?? 0) - (right.order ?? 0));
  const questionsByObjective = new Map(objectives.map(objective => [referenceId(objective), []]));
  const unassigned = [];
  for (const question of questions) {
    (questionsByObjective.get(referenceId(question.learningObjective)) || unassigned).push(referenceId(question));
  }
  const chapters = objectives.flatMap((objective, index) => {
    const questionIds = questionsByObjective.get(referenceId(objective));
    const title = (objective.generationMetadata?.title?.trim() || objective.text.trim()).slice(0, 100);
    return questionIds.length ? [newChapter(title || `Learning Objective ${index + 1}`, questionIds)] : [];
  });
  if (unassigned.length) chapters.push(newChapter(chapters.length ? 'Other questions' : 'Chapter 1', unassigned));
  return chapters;
}
