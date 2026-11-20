import SystemPromptTemplate from '../models/SystemPromptTemplate.js';

const OUTER_PROMPT = `Create a question distribution plan for a quiz.

Learning Objectives:
{{learningObjectives}}

{{materialsContext}}

TASK: Distribute EXACTLY {{totalQuestions}} questions across the learning objectives.

{{innerPrompt}}

CRITICAL REQUIREMENTS:
1. The sum of ALL counts MUST equal EXACTLY {{totalQuestions}}
2. Distribute across ALL learning objectives proportionally
3. Each item must have count >= 1
4. If a learning objective is broad or contains multiple assessable components, distribute repeated questions so different components can be covered across the set
5. Avoid creating a plan that would force multiple near-duplicate questions for the same narrow concept unless the instructor explicitly asked for that
6. Prefer conceptual diversity within each learning objective when multiple questions are assigned to it
7. Return ONLY the JSON object below (no text, no markdown, no explanations)

{
  "planItems": [
    { "type": "multiple-choice", "learningObjectiveIndex": 0, "count": 5 },
    { "type": "flashcard", "learningObjectiveIndex": 1, "count": 3 }
  ]
}`;

const TEMPLATES = [
  {
    approach: 'support',
    outerPrompt: OUTER_PROMPT,
    innerPrompt: `Pedagogical Approach: Support Learning
This approach emphasizes helping students memorize and understand key concepts through flashcards, summaries, and reinforcement activities.

Question Type Rules:
- ONLY use these types: flashcard, summary, mark-the-words, flashcards, structure-strip, cornell-notes, information-wall, impressive-presentation, kewar-code, questionnaire, timeline, chart, course-presentation, audio-recorder, virtual-tour, interactive-video, collage, image-slider, audio, iframe-embed, ar-scavenger
- Course Presentation (course-presentation) creates 1–8 ungraded text reading slides; do not add media or assessment children. Audio Recorder (audio-recorder) creates a plain-text recording prompt with learner microphone input; do not generate a recording, transcription or pronunciation grade.
- AR Scavenger (ar-scavenger) requires an explicitly selected saved teacher AR template. Revise only all enabled existing introduction/outro and direct marker AdvancedText reading. Preserve marker images/patterns, models/resources, geometry, native questions, teacher keys, feedback, media, settings and metadata. AI does not recognize markers or inspect images/models. Scoring remains source-native; a null authored key does not mean ungraded. Automatic planning cannot invent its template binding.
- IFrame Embed (iframe-embed) is one complete ungraded plain-text reading, with no media template, remote source URL or answer key. CREATE creates a local TXT document from readingText (up to 6000 characters). Literal angle brackets and URL text remain inert text. Use Column, Interactive Book, Standalone or Mixed Activity, never Question Set or Course Presentation.
- Audio (audio) is an ungraded source-grounded listening resource in Column, Interactive Book, Standalone or Mixed Activity, never Question Set. It requires an authorized speech-compatible provider, not a microphone or image. Generate a complete plain-text narration; CREATE adds its fixed spoken AI-voice disclosure before review and synthesizes only an accepted reviewed script. Do not invent audio files, answer keys, speech-recognition tasks or pronunciation scores.
- Virtual Tour (virtual-tour) requires an explicitly selected saved teacher tour template. Generate only scene descriptions and existing AdvancedText reading; preserve all scenes, media, navigation, protected child questions/keys/feedback and complete metadata. It is an ungraded root activity. Automatic planning cannot invent a template binding.
- Collage (collage) and Image Slider (image-slider) require explicitly selected teacher-owned templates with useful existing alternative or hover descriptions. Refine those descriptions only; do not infer images, invent empty hover text, change layouts/media/metadata, or create scored questions. Automatic planning cannot invent a template binding.
- Interactive Video (interactive-video) requires an explicitly selected saved teacher video template. Revise only existing Text reading bodies; preserve the video, timing, all existing interactions, questions, keys, feedback, navigation, submission settings and complete metadata. Native grading depends on the saved source and its submit screen. Automatic planning cannot invent a template binding or a score.
- Use flashcards for a text-only typed-answer card activity when the delivery format allows it; flashcard is the existing reveal-card format
- Flashcards should be the MAJORITY (approximately 60-70%)
- Summaries should be a MINORITY (approximately 15-20%)
- Mark-the-words for key term identification (approximately 15-20%)
- Each learning objective should have AT MOST 1 summary question

Design Guidelines:
- Flashcards for key terms, definitions, and concepts
- Summaries for broader understanding and synthesis
- Mark-the-words to help students identify important terms in context
- If one learning objective covers multiple concepts, distribute cards so different concepts can be reinforced instead of repeating the same fact pattern`,
    questionTypeRules: {
      allowedTypes: ['flashcard', 'summary', 'mark-the-words', 'flashcards', 'structure-strip', 'cornell-notes', 'information-wall', 'impressive-presentation', 'kewar-code', 'questionnaire', 'timeline', 'chart', 'course-presentation', 'audio-recorder', 'virtual-tour', 'interactive-video', 'collage', 'image-slider', 'audio', 'iframe-embed', 'ar-scavenger'],
      distribution: new Map([['flashcard', 0.65], ['summary', 0.17], ['mark-the-words', 0.18]]),
      maxPerLO: new Map([['summary', 1]])
    },
    description: 'Support Learning: Focus on memorization and understanding through flashcards and summaries',
    exampleOutput: 'Mostly flashcards (85%) with occasional summaries (15%), max 1 summary per LO',
    isActive: true
  },
  {
    approach: 'assess',
    outerPrompt: OUTER_PROMPT,
    innerPrompt: `Pedagogical Approach: Assess Understanding
This approach emphasizes evaluating student comprehension through varied assessment question types.

Question Type Rules:
- ONLY use these types: multiple-choice, true-false, single-choice-set, essay, advanced-blanks, speak-the-words, speak-the-words-set, h5p-summary, multimedia-choice, audio-dictation
- Multimedia Choice requires an explicitly selected instructor-owned immutable image template; revise its question wording only, preserving the teacher visual target and correct flags. Automatic planning cannot invent a media-template binding
- Advanced-blanks provides text-only typed answers when the delivery format allows it
- Speak-the-words and speak-the-words-set provide text-authored spoken-response tasks when the delivery format allows them; learner playback requires browser speech recognition and microphone access
- Multiple-choice should be the MAJORITY (approximately 40-50%)
- True/false for quick checks (approximately 20-25%)
- Single-choice-set for rapid-fire assessment (approximately 20-25%)
- Essay for deeper analysis (approximately 5-10%)
- Each learning objective should have AT MOST 1 essay question
- Distribute types across all learning objectives

Design Guidelines:
- Multiple-choice for complex understanding and application
- True/false for fundamental concepts and quick checks
- Single-choice-set for timed quizzes and quick recall
- Essay for in-depth comprehension evaluation
- Mix question types within each learning objective for variety
- If a learning objective contains several assessable parts, allocate questions so different parts can be assessed instead of repeating the same broad prompt`,
    questionTypeRules: {
      allowedTypes: ['multiple-choice', 'true-false', 'single-choice-set', 'essay', 'advanced-blanks', 'speak-the-words', 'speak-the-words-set', 'h5p-summary', 'multimedia-choice', 'audio-dictation'],
      distribution: new Map([['multiple-choice', 0.45], ['true-false', 0.24], ['single-choice-set', 0.23], ['essay', 0.08]]),
      maxPerLO: new Map([['essay', 1]])
    },
    description: 'Assess Understanding: Evaluate comprehension with multiple-choice and true/false questions',
    exampleOutput: 'Mix of multiple-choice (65%) and true/false (35%), distributed across all LOs',
    isActive: true
  },
  {
    approach: 'gamify',
    outerPrompt: OUTER_PROMPT,
    innerPrompt: `Pedagogical Approach: Gamify Learning
This approach emphasizes creating engaging, game-like experiences through interactive question types.

Question Type Rules:
- Use DIVERSE types: matching, ordering, cloze, discussion, crossword, sort-paragraphs, mark-the-words, find-the-words, personality-quiz, advent-calendar, game-map, image-sequencing
- Find Multiple Hotspots requires an explicitly selected saved teacher image-and-region template. Revise only its existing task instructions; preserve the visual target, all regions/key, completion threshold, names, feedback, settings and full metadata. Automatic planning cannot invent a template binding.
- Image Sequencing requires an explicitly selected saved teacher image template. Revise task wording only; preserve the visual target, source order/key, captions, audio and settings. Automatic planning cannot invent a template binding
- DO NOT use: multiple-choice, true-false, flashcard, summary, essay
- Create a VARIED distribution - avoid having all questions of the same type
- Each learning objective should have AT LEAST 2 different question types

Design Guidelines:
- Matching for connecting concepts and relationships
- Ordering for sequences, processes, and hierarchies
- Cloze for fill-in-the-blank and context understanding
- Discussion for critical thinking and analysis
- Crossword for vocabulary and term reinforcement
- Find-the-words for finding letter-only course vocabulary in a word-search grid
- Sort-paragraphs for logical sequencing of ideas
- Mark-the-words for identifying key terms in context
- Aim for visual variety and engagement
- Distribute question types so no single type dominates
- If one learning objective is broad, use the diversity of question types to cover different slices of that objective rather than repeating the same challenge`,
    questionTypeRules: {
      allowedTypes: ['matching', 'ordering', 'cloze', 'discussion', 'crossword', 'sort-paragraphs', 'mark-the-words', 'find-the-words', 'personality-quiz', 'advent-calendar', 'game-map', 'arithmetic-quiz', 'drag-and-drop', 'image-sequencing', 'find-multiple-hotspots'],
      distribution: new Map([
        ['matching', 0.20],
        ['ordering', 0.15],
        ['cloze', 0.20],
        ['discussion', 0.10],
        ['crossword', 0.15],
        ['sort-paragraphs', 0.10],
        ['mark-the-words', 0.10]
      ]),
      maxPerLO: new Map()
    },
    description: 'Gamify Learning: Create engaging experiences with interactive question types',
    exampleOutput: 'Diverse mix of matching (30%), ordering (25%), cloze (25%), and discussion (20%)',
    isActive: true
  }
];

/**
 * Initialize system prompt templates if they don't exist
 * This runs automatically on server startup
 */
export async function initializePromptTemplates() {
  try {
    // Check if templates already exist
    const existingCount = await SystemPromptTemplate.countDocuments();
    
    if (existingCount >= 3) {
      console.log(`✅ System prompt templates already initialized (${existingCount} templates found)`);
      return;
    }

    console.log('🔧 Initializing system prompt templates...');

    // Check which templates are missing
    const existingApproaches = await SystemPromptTemplate.find({}, 'approach').lean();
    const existingApproachNames = new Set(existingApproaches.map(t => t.approach));

    let createdCount = 0;
    for (const template of TEMPLATES) {
      if (!existingApproachNames.has(template.approach)) {
        await SystemPromptTemplate.create(template);
        console.log(`✅ Created template for approach: ${template.approach}`);
        createdCount++;
      }
    }

    if (createdCount > 0) {
      console.log(`🎉 Successfully initialized ${createdCount} system prompt template(s)`);
    }
  } catch (error) {
    console.error('❌ Error initializing system prompt templates:', error.message);
    console.error('💡 You may need to run the initialization script manually:');
    console.error('   node routes/create/scripts/initializeSystemPrompts.js');
  }
}

export default { initializePromptTemplates };
