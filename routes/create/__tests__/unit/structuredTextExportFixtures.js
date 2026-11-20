export const memoryGameExportQuestions = [{ type: 'memory-game', questionText: 'Match the saved coastal species cards. 配对已保存的物种图片。', correctAnswer: null,
  explanation: 'Use the selected course vocabulary.', content: { nativeActivityVersionId: 'a'.repeat(24) } }];
export const structuredExportQuestions = [
  { type: 'structure-strip', questionText: 'Develop a supported claim.', correctAnswer: null, content: {
    sections: [{ title: 'Claim', description: 'State the evidence-based claim.', weight: 1.5 }, { title: 'Evidence', description: 'Connect two observations to the claim.', weight: 3 }]
  } },
  { type: 'cornell-notes', questionText: 'Take structured notes.', correctAnswer: null, content: {
    readingText: 'Aster plants store energy as starch. Compare the evidence from the classroom experiment.',
    cuePrompt: 'What distinguishes stored energy?', notesPrompt: 'Record the starch observation.', summaryPrompt: 'Summarize the evidence.'
  } },
  { type: 'information-wall', questionText: 'Explore plant concepts.', correctAnswer: null, content: {
    properties: ['Definition', 'Example'], panels: [{ title: 'Starch', entries: ['An energy storage molecule.', 'Potato storage tissue.'] }]
  } },
  { type: 'personality-quiz', questionText: 'Explore study preferences.', correctAnswer: null, content: {
    personalities: [{ name: 'Planner', description: 'Preparation-oriented study preference.' }, { name: 'Explorer', description: 'Discovery-oriented study preference.' }],
    personalityQuestions: [{ question: 'How do you begin studying?', answers: [
      { text: 'Outline an approach.', personalities: ['Planner'] }, { text: 'Try an experiment.', personalities: ['Explorer'] }
    ] }]
  } },
  { type: 'advent-calendar', questionText: 'Explore the evidence over 24 days.', correctAnswer: null, content: {
    doors: Array.from({ length: 24 }, (_, index) => ({ title: `Evidence day ${index + 1}`, text: `Day ${index + 1} source reflection: observe the plant.` }))
  } },
  { type: 'game-map', questionText: 'Complete two checkpoints.', correctAnswer: ['Sunlight', 'Starch'], content: {
    stages: [{ title: 'Energy', question: 'What supplies plant energy?', options: [{ text: 'A) Sunlight', isCorrect: true }, { text: 'B) Sound', isCorrect: false }], explanation: 'GAMEKEY: light supplies energy.' },
      { title: 'Storage', question: 'What stores energy?', options: [{ text: 'A) Water', isCorrect: false }, { text: 'B) Starch', isCorrect: true }], explanation: 'GAMEKEY: starch stores energy.' }]
  } },
  { type: 'impressive-presentation', questionText: 'Review energy transfer.', correctAnswer: null, content: {
    slides: [{ title: 'Energy source', text: 'Sunlight supplies plant energy.' }, { title: 'Energy storage', text: 'Starch stores energy.' }]
  } },
  { type: 'kewar-code', questionText: 'Carry a reflection prompt.', correctAnswer: null, content: { encodedText: 'Compare the energy source and storage molecule in the plant.' } }
];

export const speechExportQuestions = [
  { type: 'speak-the-words', questionText: 'Name the organelle containing DNA.', correctAnswer: ['Nucleus', 'Cell nucleus'], content: {
    acceptedAnswers: ['Nucleus', 'Cell nucleus'], inputLanguage: 'en-CA'
  } },
  { type: 'speak-the-words-set', questionText: 'Answer the bilingual cell questions aloud.', correctAnswer: [['Mitochondrion', 'Mitochondria'], ['叶绿体']], content: {
    speechQuestions: [{ question: 'Name the organelle converting energy.', acceptedAnswers: ['Mitochondrion', 'Mitochondria'], inputLanguage: 'en-US' },
      { question: '说出植物细胞进行光合作用的结构。', acceptedAnswers: ['叶绿体'], inputLanguage: 'zh-CN' }]
  } }
];

export const dataTextExportQuestions = [
  { type: 'h5p-summary', questionText: 'Select the source-supported statements.', correctAnswer: [['Talva measures direction.'], ['Faren means ready.']], content: {
    intro: 'Choose the correct statement in each group.', statementGroups: [
      { statements: ['Talva measures direction.', 'Talva measures temperature.', 'Talva measures rainfall.'], tip: 'Recall the instrument function.' },
      { statements: ['Faren means ready.', 'Faren means stop.'], tip: '' }
    ]
  } },
  { type: 'questionnaire', questionText: 'Reflect on the observation activities.', correctAnswer: null, content: {
    questionnaireItems: [
      { kind: 'open-ended', question: 'What would you observe first?', choices: [], required: true },
      { kind: 'single-choice', question: 'Which observation interests you?', choices: ['Wind direction', 'Temperature'], required: false },
      { kind: 'multiple-choice', question: 'Which records would you review?', choices: ['Rainfall', 'Direction', 'Temperature'], required: true }
    ]
  } },
  { type: 'timeline', questionText: 'Explore the fictional station chronology.', correctAnswer: null, content: {
    title: 'Lumen milestones', introduction: 'Three dated milestones from the source.', events: [
      { startDate: '2021', endDate: '', title: 'Station established', description: 'A station opened.' },
      { startDate: '2022-03', endDate: '', title: '雨量观测', description: 'Rainfall observations began.' },
      { startDate: '2024-02-29', endDate: '2024-03-02', title: 'Survey period', description: 'A leap-day survey began.' }
    ]
  } },
  { type: 'chart', questionText: 'Compare source observation totals.', correctAnswer: null, content: {
    chartType: 'bar', description: 'Observation counts from the synthetic source.',
    data: [{ label: 'Direction', value: 12 }, { label: 'Temperature', value: 7.125 }, { label: 'Rainfall', value: 3 }]
  } }
];

export const practicePresentationExportQuestions = [
  { type: 'arithmetic-quiz', questionText: 'Practice adding whole numbers.', correctAnswer: null, content: {
    intro: 'Practise addition.', quizType: 'arithmetic', arithmeticType: 'addition', equationType: 'basic', useFractions: false, maxQuestions: 4
  } },
  { type: 'arithmetic-quiz', questionText: 'Solve linear equations.', correctAnswer: null, content: {
    intro: 'Solve for x.', quizType: 'linearEquation', arithmeticType: 'addition', equationType: 'advanced', useFractions: true, maxQuestions: 6
  } },
  { type: 'course-presentation', questionText: 'Review instrument functions.', correctAnswer: null, content: {
    slides: [{ title: 'Talva', text: 'Talva measures wind direction at sunrise.' }, { title: 'Merin', text: 'Merin measures temperature at noon.' }, { title: '雨量', text: 'Sorin records rainfall at sunset.' }]
  } }
];

export const audioRecorderExportQuestions = [
  { type: 'audio-recorder', questionText: 'Explain the selected source process aloud.', correctAnswer: null, content: {
    recordingPrompt: 'Record how Auralux supplies the energy that Auraleaf stores as Aurasap. 请根据材料解释能源与储存物的关系。'
  } }
];

export const textDragDropExportQuestions = [
  { type: 'drag-and-drop', questionText: 'Match the source instrument to its role.', correctAnswer: [['Talva', 'Measures wind direction'], ['温度计', '测量温度']], content: {
    dropPairs: [{ draggableText: 'Talva', dropZoneLabel: 'Measures wind direction', explanation: 'PAIRKEY: the source gives Talva the wind-direction role.', tip: 'Recall the wind observation.' },
      { draggableText: '温度计', dropZoneLabel: '测量温度', explanation: 'PAIRKEY: 材料说明温度计测量温度。', tip: '' }]
  } }
];

export const ownedImageDescriptionExportQuestions = ['collage', 'image-slider'].map(type => ({
  type, questionText: 'Review the saved image descriptions. 检查已保存的图片说明。', correctAnswer: null,
  explanation: 'Compare the outer instructions with your course evidence.',
  content: { nativeActivityVersionId: 'b'.repeat(24),
    descriptionSlots: [{ kind: 'alt', label: 'PRIVATE_NATIVE_DESCRIPTION_LABEL', text: 'PRIVATE_NATIVE_DESCRIPTION_TEXT' }],
    parameters: { image: { path: 'images/PRIVATE_NATIVE_FILE.png' } } }
}));
