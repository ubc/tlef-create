import { configureStore } from '@reduxjs/toolkit';
import { act, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Sidebar from './Sidebar';
import appReducer from '../store/slices/appSlice';
import quizReducer, { createQuiz } from '../store/slices/quizSlice';
import { PUBSUB_EVENTS } from '../services/pubsubService';

const mocks = vi.hoisted(() => ({
  getFolders: vi.fn(),
  subscribe: vi.fn().mockReturnValue('subscription-token'),
}));

vi.mock('../hooks/usePubSub', () => ({
  usePubSub: () => ({
    publish: vi.fn(),
    subscribe: mocks.subscribe,
  }),
}));

vi.mock('./CreateCourseModal', () => ({
  default: ({ isOpen }: { isOpen: boolean }) => isOpen ? <div>Create course modal</div> : null
}));
vi.mock('./SearchModal', () => ({ default: () => null }));

vi.mock('../services/api', () => {
  class MockApiError extends Error {}

  return {
    ApiError: MockApiError,
    foldersApi: {
      getFolders: mocks.getFolders,
      createFolder: vi.fn(),
    },
    materialsApi: {},
    quizApi: {
      createQuiz: vi.fn(),
    },
  };
});

const createdQuiz = {
  _id: 'quiz-2',
  name: 'Quiz 2',
  folder: 'course-1',
  materials: [],
  learningObjectives: [],
  questions: [],
  generationPlans: [],
  settings: {
    pedagogicalApproach: 'support' as const,
    questionsPerObjective: 3,
    questionTypes: [],
    difficulty: 'moderate' as const,
  },
  status: 'draft' as const,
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

describe('Sidebar Redux quiz synchronization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getFolders.mockResolvedValue({
      folders: [{
        _id: 'course-1',
        name: 'Test Course',
        instructor: 'user-1',
        materials: [],
        quizzes: [{ _id: 'quiz-1', name: 'Quiz 1', questions: ['question-1'] }],
        stats: {
          totalQuizzes: 1,
          totalQuestions: 1,
          totalMaterials: 0,
          lastActivity: '2026-07-20T00:00:00.000Z',
        },
        createdAt: '2026-07-20T00:00:00.000Z',
        updatedAt: '2026-07-20T00:00:00.000Z',
      }],
    });
  });

  it('adds a Redux-created quiz to the expanded course without reloading folders', async () => {
    const store = configureStore({
      reducer: { app: appReducer, quiz: quizReducer },
      preloadedState: {
        app: {
          activeCourse: null,
          activeQuiz: null,
          user: {
            id: 'user-1',
            cwlId: 'faculty-user',
            displayName: 'Faculty User',
            isAdmin: false,
            stats: {
              coursesCreated: 1,
              quizzesGenerated: 1,
              questionsCreated: 1,
              totalUsageTime: 0,
            },
          },
        },
      },
    });

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/course/course-1']}>
          <Sidebar />
        </MemoryRouter>
      </Provider>
    );

    expect(await screen.findByRole('button', { name: 'Quiz 1, 1 question' })).toBeInTheDocument();

    const args = { name: 'Quiz 2', folderId: 'course-1' };
    store.dispatch(createQuiz.pending('request-1', args));
    store.dispatch(createQuiz.fulfilled(createdQuiz, 'request-1', args));

    await waitFor(() => {
      expect(screen.getByText('Quiz 2')).toBeInTheDocument();
    });
    expect(mocks.getFolders).toHaveBeenCalledTimes(1);
  });

  it('subscribes to question-count changes from Review & Edit', async () => {
    const store = configureStore({
      reducer: { app: appReducer, quiz: quizReducer },
    });

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/']}>
          <Sidebar />
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => {
      expect(mocks.subscribe).toHaveBeenCalledWith(
        PUBSUB_EVENTS.QUESTIONS_CHANGED,
        expect.any(Function)
      );
    });
    expect(screen.getByRole('link', { name: 'CREATE Dashboard' })).toHaveAttribute('href', '/');
  });

  it('opens course creation when the Dashboard empty-state requests it', async () => {
    const store = configureStore({ reducer: { app: appReducer, quiz: quizReducer } });
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/']}>
          <Sidebar />
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => expect(mocks.subscribe).toHaveBeenCalledWith('open-create-course', expect.any(Function)));
    const openCallback = mocks.subscribe.mock.calls.find(([event]) => event === 'open-create-course')?.[1];
    act(() => openCallback?.());

    expect(screen.getByText('Create course modal')).toBeInTheDocument();
  });
});
