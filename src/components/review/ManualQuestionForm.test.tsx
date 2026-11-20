import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ManualQuestionForm from './ManualQuestionForm';
import { GenerationOutcomeUnconfirmedError } from '../../utils/questionGenerationOutcome';

const createQuestion = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', () => ({ questionsApi: { createQuestion } }));

describe('structured text manual creation API contracts', () => {
  it('submits the complete text drag mapping, explanations and hints with a grouped pair key after repairing a required field', async () => {
    createQuestion.mockClear(); createQuestion.mockResolvedValue({ question: { _id: 'drag1' } }); const added = vi.fn();
    render(<ManualQuestionForm isOpen onClose={vi.fn()} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: 'drag-and-drop', label: 'Text Drag and Drop' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    const add = screen.getByRole('button', { name: 'Add Question' }); expect(add).toBeDisabled();
    const values = [['Task description', 'Match the source terms to their roles.'], ['Pair 1 draggable text', 'Talva'], ['Pair 1 drop-zone label', 'Measures wind direction'], ['Pair 1 explanation', 'The source explains the wind-direction role.'], ['Pair 1 hint (optional)', 'Recall the wind observation.'], ['Pair 2 draggable text', 'Merin'], ['Pair 2 drop-zone label', 'Measures temperature'], ['Pair 2 explanation', 'The source explains the temperature role.']];
    for (const [label, value] of values) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.change(screen.getByLabelText('Pair 2 explanation'), { target: { value: '<img src="fake.png">' } });
    expect(add).toBeDisabled(); fireEvent.click(add); expect(createQuestion).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Pair 2 explanation'), { target: { value: 'The source explains the temperature role.' } });
    fireEvent.change(screen.getByLabelText('Explanation (optional)'), { target: { value: 'Use the selected course evidence.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move pair 2 up' }));
    fireEvent.click(add); await waitFor(() => expect(added).toHaveBeenCalled());
    expect(createQuestion).toHaveBeenCalledWith(expect.objectContaining({ type: 'drag-and-drop', explanation: 'Use the selected course evidence.',
      content: { dropPairs: [{ draggableText: 'Merin', dropZoneLabel: 'Measures temperature', explanation: 'The source explains the temperature role.', tip: '' }, { draggableText: 'Talva', dropZoneLabel: 'Measures wind direction', explanation: 'The source explains the wind-direction role.', tip: 'Recall the wind observation.' }] },
      correctAnswer: [['Merin', 'Measures temperature'], ['Talva', 'Measures wind direction']] }));
  });
  it.each(['', 'This activity invites a source-grounded spoken reflection.'])('submits only the recording prompt and null key with optional explanation %j after validating every authored field', async explanationText => {
    createQuestion.mockClear(); createQuestion.mockResolvedValue({ question: { _id: 'recorder1' } }); const added = vi.fn();
    render(<ManualQuestionForm isOpen onClose={vi.fn()} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: 'audio-recorder', label: 'Audio Recorder' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    const add = screen.getByRole('button', { name: 'Add Question' });
    expect(add).toBeDisabled();
    expect(screen.queryByLabelText(/accepted answer|recognition language|duration/i)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: 'Explain the selected energy evidence aloud.' } });
    fireEvent.change(screen.getByLabelText('Recording prompt'), { target: { value: 'Record how the source relates energy input and storage. 录音🧠' } });
    expect(add).toBeEnabled();
    for (const [label, bad, repaired] of [['Recording prompt', '<audio src="invented.wav">', 'Record how the source relates energy input and storage. 录音🧠'], ['Task description', 'https://example.test', 'Explain the selected energy evidence aloud.'], ['Explanation (optional)', '\uD800', explanationText]]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: bad } });
      expect(add).toBeDisabled(); fireEvent.click(add); expect(createQuestion).not.toHaveBeenCalled();
      fireEvent.change(screen.getByLabelText(label), { target: { value: repaired } });
    }
    fireEvent.click(add); await waitFor(() => expect(added).toHaveBeenCalled());
    expect(createQuestion).toHaveBeenCalledWith(expect.objectContaining({ type: 'audio-recorder', questionText: 'Explain the selected energy evidence aloud.',
      content: { recordingPrompt: 'Record how the source relates energy input and storage. 录音🧠' }, correctAnswer: null, explanation: explanationText }));
  });
  it.each(['arithmetic-quiz', 'course-presentation'])('%s manual creation retains fields while the optional explanation is repaired', async type => {
    createQuestion.mockClear(); createQuestion.mockResolvedValue({ question: { _id: 'new1' } }); const added = vi.fn();
    render(<ManualQuestionForm isOpen onClose={vi.fn()} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: type, label: type }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: 'Use the source learning activity.' } });
    if (type === 'course-presentation') {
      fireEvent.change(screen.getByLabelText('Slide 1 title'), { target: { value: 'Source reading' } });
      fireEvent.change(screen.getByLabelText('Slide 1 text'), { target: { value: 'Read the course explanation.' } });
    }
    const explanation = screen.getByLabelText('Explanation (optional)');
    expect(screen.getByRole('button', { name: 'Add Question' })).toBeEnabled();
    for (const value of ['<b>Unsafe</b>', 'https://example.test', '\uD800']) {
      fireEvent.change(explanation, { target: { value } });
      expect(screen.getByRole('button', { name: 'Add Question' })).toBeDisabled();
      expect(screen.getByRole('status')).toHaveTextContent('plain-text explanation');
      expect(createQuestion).not.toHaveBeenCalled();
    }
    fireEvent.change(explanation, { target: { value: 'Supports source-grounded learning.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' })); await waitFor(() => expect(added).toHaveBeenCalled());
    expect(createQuestion).toHaveBeenLastCalledWith(expect.objectContaining({ type, correctAnswer: null, explanation: 'Supports source-grounded learning.' }));
  });
  it('submits all arithmetic generator settings with a null authored key, retaining a maximum above the native multiplication pool', async () => {
    createQuestion.mockResolvedValue({ question: { _id: 'arithmetic1' } }); const added = vi.fn();
    render(<ManualQuestionForm isOpen onClose={vi.fn()} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: 'arithmetic-quiz', label: 'Arithmetic Quiz' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: 'Practice multiplication with random problems.' } });
    fireEvent.change(screen.getByLabelText('Arithmetic introduction (optional)'), { target: { value: 'Practice multiplication.' } });
    fireEvent.change(screen.getByLabelText('Arithmetic operation'), { target: { value: 'multiplication' } });
    fireEvent.change(screen.getByLabelText('Maximum problems'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' })); await waitFor(() => expect(added).toHaveBeenCalled());
    expect(createQuestion).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'arithmetic-quiz', correctAnswer: null,
      content: { intro: 'Practice multiplication.', quizType: 'arithmetic', arithmeticType: 'multiplication', equationType: 'intermediate', useFractions: false, maxQuestions: 100 } }));
  });
  it('submits complete ordered Course Presentation text slides without graded answers', async () => {
    createQuestion.mockResolvedValue({ question: { _id: 'presentation1' } }); const added = vi.fn();
    render(<ManualQuestionForm isOpen onClose={vi.fn()} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: 'course-presentation', label: 'Course Presentation' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    for (const [label, value] of [['Task description', 'Read source energy notes.'], ['Slide 1 title', 'Input'], ['Slide 1 text', 'Plants use sunlight.']]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Add slide' }));
    for (const [label, value] of [['Slide 2 title', 'Storage'], ['Slide 2 text', 'Plants store glucose.']]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Move slide 2 up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' })); await waitFor(() => expect(added).toHaveBeenCalled());
    expect(createQuestion).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'course-presentation', correctAnswer: null,
      content: { slides: [{ title: 'Storage', text: 'Plants store glucose.' }, { title: 'Input', text: 'Plants use sunlight.' }] } }));
  });
  it('submits native Summary groups with the selected correct statements first and a grouped answer key', async () => {
    createQuestion.mockResolvedValue({ question: { _id: 'summary1' } }); const added = vi.fn();
    render(<ManualQuestionForm isOpen onClose={vi.fn()} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: 'h5p-summary', label: 'H5P Summary' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    for (const [label, value] of [['Task description', 'Choose a source-supported statement.'], ['Group 1 statement 1', 'Plants use sound.'], ['Group 1 statement 2', 'Plants use sunlight.'], ['Group 1 hint (optional)', 'Review energy input.']]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByLabelText('Group 1 correct statement 2'));
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' })); await waitFor(() => expect(added).toHaveBeenCalled());
    expect(createQuestion).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'h5p-summary', correctAnswer: [['Plants use sunlight.']],
      content: { intro: 'Choose the correct statement.', statementGroups: [{ statements: ['Plants use sunlight.', 'Plants use sound.'], tip: 'Review energy input.' }] } }));
  });
  it('submits questionnaire response kinds, choices and required settings with no answer key', async () => {
    createQuestion.mockResolvedValue({ question: { _id: 'survey1' } }); const added = vi.fn();
    render(<ManualQuestionForm isOpen onClose={vi.fn()} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: 'questionnaire', label: 'Questionnaire' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: 'Choose topics to revisit.' } });
    fireEvent.change(screen.getByLabelText('Survey item 1 type'), { target: { value: 'multiple-choice' } });
    for (const [label, value] of [['Survey item 1 question', 'Which topics would you review?'], ['Survey item 1 choice 1', 'Energy'], ['Survey item 1 choice 2', 'Storage']]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByLabelText('Survey item 1 required'));
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' })); await waitFor(() => expect(added).toHaveBeenCalled());
    expect(createQuestion).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'questionnaire', correctAnswer: null,
      content: { questionnaireItems: [{ kind: 'multiple-choice', question: 'Which topics would you review?', choices: ['Energy', 'Storage'], required: true }] } }));
  });
  it('submits a complete chronological timeline while retaining year-only date precision', async () => {
    createQuestion.mockResolvedValue({ question: { _id: 'timeline1' } }); const added = vi.fn();
    render(<ManualQuestionForm isOpen onClose={vi.fn()} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: 'timeline', label: 'Timeline' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    for (const [label, value] of [['Task description', 'Read the source milestones.'], ['Timeline title', 'Observed milestones'], ['Event 1 start date', '1840'], ['Event 1 title', 'First observation'], ['Event 1 description', 'The source gives only the year.']]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' })); await waitFor(() => expect(added).toHaveBeenCalled());
    expect(createQuestion).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'timeline', correctAnswer: null,
      content: { title: 'Observed milestones', introduction: '', events: [{ startDate: '1840', endDate: '', title: 'First observation', description: 'The source gives only the year.' }] } }));
  });
  it('submits a source-data chart with its selected mode and exact numeric precision', async () => {
    createQuestion.mockResolvedValue({ question: { _id: 'chart1' } }); const added = vi.fn();
    render(<ManualQuestionForm isOpen onClose={vi.fn()} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: 'chart', label: 'Chart' }]} onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Chart type'), { target: { value: 'pie' } });
    for (const [label, value] of [['Task description', 'Compare the observed source totals.'], ['Chart description', 'Comparable source amounts.'], ['Data item 1 label', 'First sample'], ['Data item 1 value', '1.2345']]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' })); await waitFor(() => expect(added).toHaveBeenCalled());
    expect(createQuestion).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'chart', correctAnswer: null,
      content: { chartType: 'pie', description: 'Comparable source amounts.', data: [{ label: 'First sample', value: 1.2345 }] } }));
  });
  it('submits accepted speech alternatives and the selected recognition language', async () => {
    createQuestion.mockResolvedValue({ question: { _id: 'speech1' } });
    const added = vi.fn();
    render(<ManualQuestionForm isOpen onClose={vi.fn()} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: 'speak-the-words', label: 'Speak the Words' }]}
      onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: 'Name the organelle containing DNA.' } });
    fireEvent.change(screen.getByLabelText('Accepted answers (one per line)'), { target: { value: 'Nucleus\nCell nucleus' } });
    fireEvent.change(screen.getByLabelText('Speech recognition language'), { target: { value: 'en-CA' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' }));
    await waitFor(() => expect(added).toHaveBeenCalled());
    expect(createQuestion).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'speak-the-words',
      questionText: 'Name the organelle containing DNA.', content: { acceptedAnswers: ['Nucleus', 'Cell nucleus'], inputLanguage: 'en-CA' }, correctAnswer: ['Nucleus', 'Cell nucleus'] }));
  });
  it('submits speech set answers grouped by their question without flattening alternatives', async () => {
    createQuestion.mockResolvedValue({ question: { _id: 'speechset1' } });
    const added = vi.fn();
    render(<ManualQuestionForm isOpen onClose={vi.fn()} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: 'speak-the-words-set', label: 'Speak the Words Set' }]}
      onQuestionAdded={added} showNotification={vi.fn()} />);
    for (const [label, value] of [['Task description', 'Answer the organelle questions aloud.'], ['Speech question 1', 'Name the organelle containing DNA.'], ['Speech question 1 accepted answers (one per line)', 'Nucleus\nCell nucleus']]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Add speech question' }));
    fireEvent.change(screen.getByLabelText('Speech question 2'), { target: { value: 'Name the structure converting energy.' } });
    fireEvent.change(screen.getByLabelText('Speech question 2 accepted answers (one per line)'), { target: { value: 'Mitochondrion\nMitochondria' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' }));
    await waitFor(() => expect(added).toHaveBeenCalled());
    expect(createQuestion).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'speak-the-words-set', correctAnswer: [['Nucleus', 'Cell nucleus'], ['Mitochondrion', 'Mitochondria']],
      content: { speechQuestions: [{ question: 'Name the organelle containing DNA.', acceptedAnswers: ['Nucleus', 'Cell nucleus'], inputLanguage: 'en-US' },
        { question: 'Name the structure converting energy.', acceptedAnswers: ['Mitochondrion', 'Mitochondria'], inputLanguage: 'en-US' }] } }));
  });
  it('submits a QR utility with its complete encoded text and a null answer key', async () => {
    createQuestion.mockResolvedValue({ question: { _id: 'qr1' } });
    const added = vi.fn();
    render(<ManualQuestionForm isOpen onClose={vi.fn()} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: 'kewar-code', label: 'KewAr Code' }]}
      onQuestionAdded={added} showNotification={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Task description'), { target: { value: 'Carry the source reflection prompt.' } });
    fireEvent.change(screen.getByLabelText('Encoded text'), { target: { value: 'Compare energy sources & storage molecules.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' }));
    await waitFor(() => expect(added).toHaveBeenCalledWith({ _id: 'qr1', isEditing: false }));
    expect(createQuestion).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'kewar-code',
      content: { encodedText: 'Compare energy sources & storage molecules.' }, correctAnswer: null }));
  });

  it('submits a complete game checkpoint with a derived stage answer key', async () => {
    createQuestion.mockResolvedValue({ question: { _id: 'game1' } });
    const added = vi.fn();
    render(<ManualQuestionForm isOpen onClose={vi.fn()} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: 'game-map', label: 'Game Map' }]}
      onQuestionAdded={added} showNotification={vi.fn()} />);
    for (const [label, value] of [['Task description', 'Complete the energy checkpoint.'], ['Stage 1 title', 'Energy'],
      ['Stage 1 question', 'What supplies plant energy?'], ['Stage 1 option 1', 'Sound'], ['Stage 1 option 2', 'Sunlight'],
      ['Stage 1 explanation', 'The source identifies sunlight as the energy supply.']]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByLabelText('Stage 1 correct option 2'));
    fireEvent.click(screen.getByRole('button', { name: 'Add Question' }));
    await waitFor(() => expect(added).toHaveBeenCalled());
    expect(createQuestion).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'game-map', correctAnswer: ['Sunlight'],
      content: { stages: [{ title: 'Energy', question: 'What supplies plant energy?', options: [
        { text: 'Sound', isCorrect: false }, { text: 'Sunlight', isCorrect: true }
      ], explanation: 'The source identifies sunlight as the energy supply.' }] } }));
  });
});

describe('AI addition outcome messages', () => {
  it.each([
    [new GenerationOutcomeUnconfirmedError(), 'warning', 'Generation Result Unconfirmed'],
    [new Error('Feedback review rejected the draft.'), 'error', 'Generation Failed']
  ])('distinguishes %s and retains the instructions', async (error, tone, title) => {
    const notify = vi.fn();
    const close = vi.fn();
    const generate = vi.fn().mockRejectedValue(error);
    render(<ManualQuestionForm isOpen onClose={close} quizId="quiz1" learningObjectives={[]}
      availableQuestionTypes={[{ value: 'multiple-choice', label: 'Multiple Choice' }]}
      onQuestionAdded={vi.fn()} onGenerateAI={generate} showNotification={notify} />);
    fireEvent.click(screen.getByRole('button', { name: 'AI Generate' }));
    const instructions = screen.getByPlaceholderText('Describe what you want the question to be about... (required)');
    fireEvent.change(instructions, { target: { value: 'Create a water cycle question.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Generate Question' }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith(tone, title, error.message));
    expect(instructions).toHaveValue('Create a water cycle question.');
    expect(close).not.toHaveBeenCalled();
    expect(generate).toHaveBeenCalledOnce();
  });
});
