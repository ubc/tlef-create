import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CourseView from './CourseView';
import quizReducer from '../store/slices/quizSlice';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  publish: vi.fn(),
  subscribe: vi.fn(),
  createQuiz: vi.fn(),
  getFolder: vi.fn(),
  getMaterials: vi.fn(),
  listStudioContents: vi.fn(),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => mocks.navigate,
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a>,
  useParams: () => ({ courseId: 'course-1' }),
}));

vi.mock('../hooks/usePubSub', () => ({
  usePubSub: () => ({
    publish: mocks.publish,
    subscribe: mocks.subscribe,
    showNotification: vi.fn(),
  }),
}));

vi.mock('./MaterialUpload', () => ({
  default: () => <section aria-label="Course Materials">Materials</section>,
}));

vi.mock('../services/api', () => {
  class MockApiError extends Error {
    isNotFoundError() { return false; }
    isAuthError() { return false; }
  }

  return {
    ApiError: MockApiError,
    h5pEditorApi: { listContents: mocks.listStudioContents },
    foldersApi: {
      getFolder: mocks.getFolder,
      deleteFolder: vi.fn(),
    },
    materialsApi: {
      getMaterials: mocks.getMaterials,
    },
    quizApi: {
      createQuiz: mocks.createQuiz,
    },
  };
});

const existingQuiz = {
  _id: 'quiz-1',
  name: 'Quiz 1',
  questions: ['question-1'],
  progress: {
    materialsAssigned: true,
    objectivesSet: true,
    planGenerated: true,
    planApproved: false,
    questionsGenerated: true,
    reviewCompleted: false,
  },
};

const createdQuiz = {
  _id: 'quiz-2',
  name: 'Quiz 2',
  folder: 'course-1',
  materials: [],
  learningObjectives: [],
  questions: [],
  generationPlans: [],
  settings: {
    pedagogicalApproach: 'support',
    questionsPerObjective: 3,
    questionTypes: [],
    difficulty: 'moderate',
  },
  status: 'draft',
  progress: {
    materialsAssigned: false,
    objectivesSet: false,
    planGenerated: false,
    planApproved: false,
    questionsGenerated: false,
    reviewCompleted: false,
  },
  createdBy: 'user-1',
  createdAt: '2026-07-20T00:00:00.000Z',
  updatedAt: '2026-07-20T00:00:00.000Z',
};

describe('CourseView quiz creation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.subscribe.mockReturnValue('subscription-token');
    mocks.getFolder.mockResolvedValue({
      folder: {
        _id: 'course-1',
        name: 'Test Course',
        quizzes: [existingQuiz],
      },
    });
    mocks.getMaterials.mockResolvedValue({ materials: [] });
    mocks.listStudioContents.mockResolvedValue({ data: { contents: [] } });
    mocks.createQuiz.mockResolvedValue({ quiz: createdQuiz });
  });

  it('shows Add Quiz when quizzes exist and stores a newly created quiz in Redux', async () => {
    const store = configureStore({ reducer: { quiz: quizReducer } });

    render(
      <Provider store={store}>
        <CourseView />
      </Provider>
    );

    expect(await screen.findByText('Quizzes (1)')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Course Materials' })).toBeInTheDocument();
    expect(await screen.findByText('Linked Studio activities · 0')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add Quiz' }));

    await waitFor(() => {
      expect(store.getState().quiz.quizzes).toEqual([createdQuiz]);
      expect(store.getState().quiz.selectedFolderId).toBe('course-1');
    });

    expect(mocks.publish).toHaveBeenCalledWith('quiz-created', {
      quizId: 'quiz-2',
      courseId: 'course-1',
      quizName: 'Quiz 2',
      quiz: createdQuiz,
    });
    expect(mocks.navigate).toHaveBeenCalledWith('/course/course-1/quiz/quiz-2');
  });

  it('marks a Quiz with saved questions complete and opens Preview from its row', async () => {
    mocks.getMaterials.mockResolvedValue({
      materials: [{
        _id: 'material-1',
        name: 'Lecture notes',
        type: 'pdf',
        createdAt: '2026-07-20T00:00:00.000Z',
        processingStatus: 'completed',
      }],
    });
    const store = configureStore({ reducer: { quiz: quizReducer } });

    render(
      <Provider store={store}>
        <CourseView />
      </Provider>
    );

    const quizRow = await screen.findByRole('button', { name: /Quiz 1.*1 question.*Complete.*Preview and export/ });
    expect(screen.queryByText(/Next in Quiz 1/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open Quiz 1' })).not.toBeInTheDocument();

    fireEvent.click(quizRow);
    expect(mocks.navigate).toHaveBeenCalledWith('/course/course-1/quiz/quiz-1?tab=preview');
  });

  it('keeps materials first in reading order and filters the Quiz list', async () => {
    mocks.getMaterials.mockResolvedValue({
      materials: [{
        _id: 'material-1',
        name: 'Lecture notes',
        type: 'pdf',
        createdAt: '2026-07-20T00:00:00.000Z',
        processingStatus: 'completed',
      }],
    });
    const store = configureStore({ reducer: { quiz: quizReducer } });

    render(
      <Provider store={store}>
        <CourseView />
      </Provider>
    );

    const materials = await screen.findByText('Materials');
    const quizzes = screen.getByRole('heading', { name: 'Quizzes (1)' });
    expect(materials.compareDocumentPosition(quizzes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const search = screen.getByRole('searchbox', { name: 'Find Quiz' });
    fireEvent.change(search, { target: { value: 'missing' } });
    expect(screen.getByText('No matching quizzes.')).toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'quiz 1' } });
    expect(screen.getByRole('button', { name: /Quiz 1.*Complete.*Preview and export/ })).toBeInTheDocument();
  });

  it('shows the three most recent linked activities and can expand the full list', async () => {
    mocks.listStudioContents.mockResolvedValue({
      data: {
        contents: [1, 4, 2, 3].map(day => ({
          contentId: `activity-${day}`,
          title: `Activity ${day}`,
          quizId: day === 4 ? 'quiz-1' : undefined,
          status: 'ready',
          updatedAt: `2026-07-0${day}T00:00:00Z`
        }))
      }
    });
    const store = configureStore({ reducer: { quiz: quizReducer } });
    render(<Provider store={store}><CourseView /></Provider>);

    expect(await screen.findByRole('link', { name: 'Activity 4' })).toHaveAttribute('href', '/h5p-studio?contentId=activity-4');
    expect(screen.getByRole('link', { name: 'Quiz 1' })).toHaveAttribute('href', '/course/course-1/quiz/quiz-1?tab=review');
    expect(screen.queryByRole('link', { name: 'Activity 1' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 4 activities' }));
    expect(screen.getByRole('link', { name: 'Activity 1' })).toBeInTheDocument();
  });
});
