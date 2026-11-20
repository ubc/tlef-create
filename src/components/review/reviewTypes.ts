import { Question } from '../../services/api';
import { LearningObjectiveData } from '../generation/generationTypes';
import { QUESTION_TYPES } from '../../constants/questionTypeCapabilities';

export interface ReviewEditProps {
  quizId: string;
  learningObjectives: LearningObjectiveData[];
  workflowMode?: 'review' | 'preview-export';
}

export interface ExtendedQuestion extends Question {
  isEditing?: boolean;
}

export const questionTypes = QUESTION_TYPES.map(({ value, label }) => ({ id: value, label }));
