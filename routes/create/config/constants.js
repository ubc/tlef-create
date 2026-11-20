// Application constants for TLEF-CREATE
export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  GONE: 410,
  UNPROCESSABLE_ENTITY: 422,
  BAD_GATEWAY: 502,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
  GATEWAY_TIMEOUT: 504
};

export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  AUTH_ERROR: 'AUTH_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  DUPLICATE_RESOURCE: 'DUPLICATE_RESOURCE',
  FILE_UPLOAD_ERROR: 'FILE_UPLOAD_ERROR',
  AI_SERVICE_ERROR: 'AI_SERVICE_ERROR',
  DATABASE_ERROR: 'DATABASE_ERROR',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR'
};

export const MATERIAL_TYPES = {
  PDF: 'pdf',
  DOCX: 'docx',
  URL: 'url',
  TEXT: 'text'
};

export const PROCESSING_STATUS = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed'
};

export const QUESTION_TYPES = {
  MULTIPLE_CHOICE: 'multiple-choice',
  TRUE_FALSE: 'true-false',
  FLASHCARD: 'flashcard',
  GUESS_THE_ANSWER: 'guess-the-answer',
  SUMMARY: 'summary',
  DISCUSSION: 'discussion',
  MATCHING: 'matching',
  ORDERING: 'ordering',
  CLOZE: 'cloze',
  MARK_THE_WORDS: 'mark-the-words',
  SINGLE_CHOICE_SET: 'single-choice-set',
  ESSAY: 'essay',
  QUESTION_SET: 'question-set',
  FREE_TEXT: 'free-text',
  OPEN_ENDED: 'open-ended',
  SIMPLE_MULTI_CHOICE: 'simple-multi-choice',
  SORT_PARAGRAPHS: 'sort-paragraphs',
  CROSSWORD: 'crossword',
  DICTATION: 'dictation',
  ARITHMETIC_QUIZ: 'arithmetic-quiz',
  BRANCHING_SCENARIO: 'branching-scenario',
  DOCUMENTATION_TOOL: 'documentation-tool',
  FIND_THE_WORDS: 'find-the-words',
  ADVANCED_BLANKS: 'advanced-blanks',
  FLASHCARDS: 'flashcards',
  STRUCTURE_STRIP: 'structure-strip',
  CORNELL_NOTES: 'cornell-notes',
  INFORMATION_WALL: 'information-wall',
  PERSONALITY_QUIZ: 'personality-quiz',
  ADVENT_CALENDAR: 'advent-calendar',
  GAME_MAP: 'game-map',
  IMPRESSIVE_PRESENTATION: 'impressive-presentation',
  KEWAR_CODE: 'kewar-code',
  SPEAK_THE_WORDS: 'speak-the-words',
  SPEAK_THE_WORDS_SET: 'speak-the-words-set',
  H5P_SUMMARY: 'h5p-summary',
  QUESTIONNAIRE: 'questionnaire',
  TIMELINE: 'timeline',
  CHART: 'chart',
  COURSE_PRESENTATION: 'course-presentation',
  AUDIO: 'audio',
  IFRAME_EMBED: 'iframe-embed',
  AR_SCAVENGER: 'ar-scavenger',
  AUDIO_RECORDER: 'audio-recorder',
  DRAG_AND_DROP: 'drag-and-drop',
  MEMORY_GAME: 'memory-game',
  AGAMOTTO: 'agamotto',
  IMAGE_HOTSPOTS: 'image-hotspots',
  IMAGE_JUXTAPOSITION: 'image-juxtaposition',
  IMAGE_PAIR: 'image-pair',
  FIND_THE_HOTSPOT: 'find-the-hotspot',
  MULTIMEDIA_CHOICE: 'multimedia-choice',
  AUDIO_DICTATION: 'audio-dictation',
  IMAGE_SEQUENCING: 'image-sequencing',
  IMAGE_MULTIPLE_HOTSPOT_QUESTION: 'find-multiple-hotspots',
  VIRTUAL_TOUR: 'virtual-tour',
  INTERACTIVE_VIDEO: 'interactive-video',
  COLLAGE: 'collage',
  IMAGE_SLIDER: 'image-slider'
};

export const DIFFICULTY_LEVELS = {
  EASY: 'easy',
  MODERATE: 'moderate',
  HARD: 'hard'
};

export const PEDAGOGICAL_APPROACHES = {
  SUPPORT: 'support',
  ASSESS: 'assess',
  GAMIFY: 'gamify',
  CUSTOM: 'custom'
};

export const QUIZ_STATUS = {
  DRAFT: 'draft',
  MATERIALS_ASSIGNED: 'materials-assigned',
  OBJECTIVES_SET: 'objectives-set',
  PLAN_GENERATED: 'plan-generated',
  PLAN_APPROVED: 'plan-approved',
  GENERATING: 'generating',
  GENERATED: 'generated',
  REVIEWING: 'reviewing',
  COMPLETED: 'completed'
};

export const REVIEW_STATUS = {
  PENDING: 'pending',
  APPROVED: 'approved',
  NEEDS_REVIEW: 'needs-review',
  REJECTED: 'rejected'
};

export const PLAN_STATUS = {
  DRAFT: 'draft',
  APPROVED: 'approved',
  MODIFIED: 'modified',
  USED: 'used'
};


export const FILE_CONFIG = {
  MAX_FILE_SIZE: parseInt(process.env.MAX_FILE_SIZE) || 50 * 1024 * 1024, // Reduced to 50MB default
  ALLOWED_MIME_TYPES: {
    'application/pdf': 'pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/msword': 'doc',
    'text/plain': 'txt'
  },
  UPLOAD_PATH: process.env.UPLOAD_DIR || './routes/create/uploads/',
  
  // Storage protection limits
  MAX_TOTAL_STORAGE: 10 * 1024 * 1024 * 1024, // 10GB total limit
  MAX_FILES_PER_USER: 100, // Max files per user
  MAX_FILES_TOTAL: 10000,  // Max total files in system
  CLEANUP_DAYS: 30         // Auto-delete files older than 30 days
};

export const RATE_LIMITS = {
  AUTH: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    // Development and staging: 200, Production: 5
    max: process.env.NODE_ENV === 'production' && !process.env.FRONTEND_URL?.includes('staging') ? 5 : 200
  },
  API: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    // Development and staging: 5000, Production: 100
    max: process.env.NODE_ENV === 'production' && !process.env.FRONTEND_URL?.includes('staging') ? 100 : 5000
  },
  UPLOAD: {
    windowMs: 60 * 1000, // 1 minute
    // Development and staging: 50, Production: 10
    max: process.env.NODE_ENV === 'production' && !process.env.FRONTEND_URL?.includes('staging') ? 10 : 50
  }
};

export const QDRANT_CONFIG = {
  URL: process.env.QDRANT_URL || 'http://localhost:6333',
  API_KEY: process.env.QDRANT_API_KEY || 'tlef-qdrant-2024',
  COLLECTION_NAME: process.env.EMBEDDINGS_COLLECTION_NAME
    || 'quiz-materials-openai-text-embedding-3-small-1536',
  VECTOR_SIZE: parseInt(process.env.EMBEDDINGS_DIMENSIONS, 10) || 1536,
  DISTANCE: 'Cosine'
};

export const AI_CONFIG = {
  LLM_MODEL: process.env.LLM_MODEL || 'llama3.1:8b',
  OLLAMA_ENDPOINT: process.env.OLLAMA_ENDPOINT || 'http://localhost:11434',
  TEMPERATURE: 0.7,
  MAX_TOKENS: 2000,
  CHUNK_SIZE: 512,
  CHUNK_OVERLAP: 50,
  TOP_K: 5
};
