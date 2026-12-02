// API Service Layer for TLEF-CREATE Backend Integration
import { API_URL } from '../config/api';
import { notifyAuthExpired } from '../utils/authEvents';

const API_BASE = API_URL;

// Types for API responses
export interface ApiResponse<T = unknown> {
  success?: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
    timestamp: string;
  };
}

export type BloomLevel = 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';

export interface LearningObjectiveInput {
  text: string;
  order: number;
  bloomLevel?: BloomLevel | '';
  subpoints?: string[];
}

export interface FolderQuizSummary {
  _id: string;
  name?: string;
  questions?: string[];
  materials?: string[];
  learningObjectives?: string[];
  status?: Quiz['status'];
  progress?: Quiz['progress'];
  createdAt?: string;
  updatedAt?: string;
}

export interface FolderMaterialSummary {
  _id: string;
  name?: string;
  processingStatus?: Material['processingStatus'];
  updatedAt?: string;
}

export interface Folder {
  _id: string;
  name: string;
  instructor: string;
  materials: Array<string | FolderMaterialSummary>;
  quizzes: Array<string | FolderQuizSummary>;
  canvasCourseId?: string | null;
  stats: {
    totalQuizzes: number;
    totalQuestions: number;
    totalMaterials: number;
    lastActivity: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface Material {
  _id: string;
  name: string;
  type: 'pdf' | 'docx' | 'url' | 'text';
  originalFileName?: string;
  filePath?: string;
  url?: string;
  content?: string;
  fileSize?: number;
  checksum?: string;
  canvasSource?: {
    instance: string;
    courseId: string;
    resourceType: 'file' | 'page';
    resourceId: string;
    updatedAt?: string;
    importedAt: string;
  };
  folder: string;
  uploadedBy: string;
  processingStatus: 'pending' | 'processing' | 'completed' | 'failed';
  processingError?: {
    message: string;
    timestamp: string;
  };
  processingMetadata?: {
    pageCount?: number;
    chunkCount?: number;
    embeddedChunkCount?: number;
    failedChunkIndices?: number[];
    parserVersion?: string;
    processedAt?: string;
  };
  qdrantDocumentId?: string;
  timesUsedInQuiz: number;
  lastUsed?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SourceReference {
  materialId?: string;
  materialName?: string;
  sourceFile?: string;
  chunkIndex?: number;
  pageNumber?: number;
  pageStart?: number;
  pageEnd?: number;
  excerpt?: string;
  relevanceScore?: number;
  section?: string;
  sectionId?: string;
  previewMode?: 'material';
  materialImageId?: string;
  materialImageSha256?: string;
}

export interface MaterialImageSelection {
  materialId: string;
  imageId: string;
  sha256: string;
}

export interface MaterialImageMetadata {
  imageId: string;
  materialId: string;
  materialName: string;
  sourceFile?: string;
  sourceKind: 'pdf-page-render' | 'docx-embedded';
  pageNumber?: number;
  docxImageIndex?: number;
  sourcePart?: string;
  relationshipId?: string;
  context: string;
  caption: string;
  mimeType: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
  byteSize: number;
  sha256: string;
  sourceReference: SourceReference;
}

export interface MaterialImageExtraction {
  version: 'uploaded-material-images-v1';
  status: 'not-applicable' | 'ready' | 'partial' | 'failed';
  imageCount: number;
  skippedCount: number;
  totalBytes?: number;
  pageCount?: number;
  warnings: string[];
  errorCode?: string;
  processedAt: string;
  sourceSha256?: string;
}

export interface MaterialImageInventory {
  images: MaterialImageMetadata[];
  extraction: MaterialImageExtraction | null;
}

export interface MaterialReferenceDetail {
  materialId: string;
  materialName: string;
  materialType: Material['type'];
  sourceFile?: string;
  pageNumber?: number;
  pageCount?: number;
  chunkIndex: number;
  section?: string;
  excerpt?: string;
  pageContext?: string;
  hasSourceFile: boolean;
  sourceUrl?: string;
  mimeType?: string;
  previewKind: 'pdf' | 'url' | 'document' | 'text';
}

export interface CoverageMap {
  quizId: string;
  generatedAt: string;
  materials: Array<{
    id: string;
    name: string;
    type: string;
    processingStatus?: string;
  }>;
  summary: {
    topicCount: number;
    learningObjectiveCount: number;
    linkedQuestionCount: number;
    uncoveredLearningObjectiveCount: number;
  };
  topics: Array<{
    id: string;
    label: string;
    sourceReferences: SourceReference[];
    linkedLearningObjectiveIds: string[];
    linkedQuestionIds: string[];
    subtopics: Array<{
      id: string;
      label: string;
      learningObjective: {
        id: string;
        text: string;
        order: number;
        bloomLevel?: string;
        rationale?: string;
        subpoints?: string[];
        sourceReferences?: SourceReference[];
      };
      sourceReferences: SourceReference[];
      linkedQuestions: Array<{
        id: string;
        type: string;
        text: string;
        order: number;
        difficulty?: string;
        focusArea?: string;
        subObjective?: string;
        plannedSlice?: string;
        bloomLevel?: string;
        sourceReferences?: SourceReference[];
      }>;
      coverageStatus: 'covered' | 'needs-questions';
    }>;
  }>;
  uncoveredLearningObjectiveIds: string[];
}

export interface Quiz {
  _id: string;
  name: string;
  folder: string | Pick<Folder, '_id' | 'name' | 'canvasCourseId'>;
  materials: string[] | Material[];
  learningObjectives: string[];
  questions: string[];
  generationPlans: string[];
  activePlan?: string;
  settings: {
    pedagogicalApproach: 'support' | 'assess' | 'gamify' | 'custom';
    questionsPerObjective: number;
    questionTypes: Array<{
      type: string;
      count: number;
      scope?: 'per-lo' | 'whole-quiz';
      percentage?: number;
    }>;
    totalPerLO?: number;
    totalWholeQuiz?: number;
    difficulty: 'easy' | 'moderate' | 'hard';
    // NEW: Plan-based system
    planMode?: 'manual' | 'ai-auto';
    deliveryTarget?: 'h5p-package' | 'canvas-lti';
    targetFormat?: 'column' | 'interactive-book' | 'question-set' | 'standalone' | 'mixed-activity';
    planCleared?: boolean;
    planItems?: Array<{
      type: string;
      learningObjective: string | null;
      count: number;
      pedagogicalIntent?: 'support' | 'assess' | 'gamify';
      bloomLevel?: 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';
      difficulty?: 'easy' | 'moderate' | 'hard';
      focusArea?: string;
      rationale?: string;
      selectionMode?: 'single' | 'multiple';
      customPrompt?: string;
      useCustomPromptOnly?: boolean;
      nativeTemplateVersionId?: string;
      materialImage?: MaterialImageSelection;
      branchingLayers?: number;
      branchingChoices?: number;
      supportingLearningObjectives?: string[];
    }>;
    aiConfig?: {
      autoRecommendTotalQuestions?: boolean;
      autoRecommendTotalQuestionsUserSet?: boolean;
      selectedQuestionTypes?: string[];
      totalQuestions: number;
      approach: 'support' | 'assess' | 'gamify';
      additionalInstructions?: string;
    };
  };
  status: 'draft' | 'materials-assigned' | 'objectives-set' | 'plan-generated' | 'plan-approved' | 'generating' | 'generated' | 'reviewing' | 'completed';
  progress: {
    materialsAssigned: boolean;
    objectivesSet: boolean;
    planGenerated: boolean;
    planApproved: boolean;
    questionsGenerated: boolean;
    reviewCompleted: boolean;
  };
  containerMode?: 'column' | 'question-set' | 'interactive-book';
  chapters?: Array<{
    _id?: string;
    title: string;
    questionIds: string[];
    containerType: 'column' | 'question-set';
    passPercentage: number;
    disableBackwardsNavigation: boolean;
    randomizeQuestions: boolean;
  }>;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LearningObjective {
  _id: string;
  text: string;
  quiz: string;
  order: number;
  generatedFrom: string[];
  generationMetadata: {
    isAIGenerated: boolean;
    aiEnriched?: boolean;
    llmModel?: string;
    generationPrompt?: string;
    sourceReferences?: Array<{
      materialId?: string;
      materialName?: string;
      sourceFile?: string;
      chunkIndex?: number;
      pageNumber?: number;
      pageStart?: number;
      pageEnd?: number;
      excerpt?: string;
      relevanceScore?: number;
      section?: string;
      sectionId?: string;
    }>;
    title?: string;
    topic?: string;
    subtopic?: string;
    sourceOutlineSection?: string;
    sourceSectionIds?: string[];
    subpoints?: string[];
    bloomLevel?: BloomLevel;
    instructorAuthoredFields?: Array<'bloomLevel' | 'subpoints'>;
    rationale?: string;
    promptSource?: string;
    promptVersion?: number;
    coverageDiagnostics?: {
      requiredSectionCount?: number;
      coveredSectionCount?: number;
      missingSectionIds?: string[];
      repairApplied?: boolean;
    };
    enrichmentDiagnostics?: Record<string, unknown>;
    confidence?: number;
    processingTime?: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface GenerationPlan {
  _id: string;
  quiz: string;
  approach: 'support' | 'assess' | 'gamify' | 'custom';
  questionsPerLO: number;
  totalQuestions: number;
  customFormula?: {
    questionTypes: Array<{
      type: string;
      count: number;
      percentage: number;
      scope: 'per-lo' | 'whole-quiz';
      editMode: 'count' | 'percentage';
    }>;
    totalPerLO: number;
    totalWholeQuiz: number;
    totalQuestions: number;
  };
  breakdown: Array<{
    learningObjective: string | LearningObjective;
    questionTypes: Array<{
      type: string;
      count: number;
      reasoning: string;
    }>;
  }>;
  distribution: Array<{
    type: string;
    totalCount: number;
    percentage: number;
  }>;
  status: 'draft' | 'approved' | 'modified' | 'used';
  generationMetadata?: {
    llmModel: string;
    generationPrompt: string;
    processingTime: number;
    confidence: number;
    reasoning: string;
  };
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type CoursePromptType =
  | 'quiz-blueprint'
  | 'learning-objectives'
  | 'question-generation'
  | 'coverage-map'
  | 'history-summary'
  | 'question-validation';

export type CoursePromptApproach = 'support' | 'assess' | 'gamify' | 'general';

export interface PromptValidationResult {
  status: 'valid' | 'warning' | 'invalid';
  errors: string[];
  warnings: string[];
  suggestions: string[];
  validatedAt?: string;
  isSystemDefault?: boolean;
  suggestedPrompt?: string;
  changeSummary?: string[];
  aiReview?: {
    attempted: boolean;
    available: boolean;
    provider?: string;
    model?: string;
    error?: string;
  };
}

export interface CoursePromptOverride {
  _id: string;
  folder: string;
  user: string;
  promptType: CoursePromptType;
  approach: CoursePromptApproach;
  name: string;
  customInnerPrompt: string;
  version: number;
  isActive: boolean;
  validation?: PromptValidationResult;
  parentVersion?: string;
  sourceOverride?: string;
  sourceFolder?: string;
  createdAt: string;
  updatedAt: string;
}

export type CoursePromptLibraryItem = Omit<CoursePromptOverride, 'folder'> & {
  folder: {
    _id: string;
    name: string;
  };
};

export interface EffectiveCoursePrompt {
  promptType: CoursePromptType;
  approach: CoursePromptApproach;
  source: 'course' | 'user' | 'system';
  innerPrompt: string;
  editablePrompt: string;
  lockedPrompt: string;
  lockedGuardrails: string[];
  hasDynamicRuntimeContext: boolean;
  outerPrompt: string;
  systemDefault: string;
  systemDefaultEditablePrompt: string;
  activeOverride?: CoursePromptOverride | null;
  userOverride?: Record<string, unknown> | null;
  systemTemplate?: Record<string, unknown> | null;
}

// Base API client with error handling
class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private async request<T>(
    endpoint: string, 
    options: RequestInit = {}
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    
    const config: RequestInit = {
      credentials: 'include', // Include session cookies for SAML auth
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      ...options,
    };

    try {
      const response = await fetch(url, config);
      
      // Handle different response types
      const contentType = response.headers.get('content-type');
      let data;
      
      if (contentType?.includes('application/json')) {
        data = await response.json();
      } else {
        data = await response.text();
      }

      if (!response.ok) {
        if (response.status === 401) {
          notifyAuthExpired();
        }

        // Backend returns structured error responses
        if (data && typeof data === 'object' && data.error) {
          const apiError = new ApiError(data.error.message, response.status, data.error.code, data.error.details);
          if (data.error.code === 'NO_API_KEY') {
            window.dispatchEvent(new CustomEvent('tlef:no-api-key'));
          }
          throw apiError;
        } else {
          throw new ApiError(`HTTP ${response.status}: ${response.statusText}`, response.status);
        }
      }

      return data;
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      
      // Network or other errors
      console.error('API Request failed:', error);
      throw new ApiError('Network error or server unavailable', 0);
    }
  }

  async get<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: 'GET' });
  }

  async post<T>(endpoint: string, data?: unknown): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
    });
  }

  async put<T>(endpoint: string, data?: unknown): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'PUT',
      body: data ? JSON.stringify(data) : undefined,
    });
  }

  async patch<T>(endpoint: string, data?: unknown): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'PATCH',
      body: data ? JSON.stringify(data) : undefined,
    });
  }

  async delete<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: 'DELETE' });
  }

  async getBlob(endpoint: string): Promise<Blob> {
    const url = `${this.baseUrl}${endpoint}`;
    
    const config: RequestInit = {
      credentials: 'include',
      method: 'GET',
    };

    try {
      const response = await fetch(url, config);
      
      if (!response.ok) {
        if (response.status === 401) {
          notifyAuthExpired();
        }

        // Try to get error message if available
        const contentType = response.headers.get('content-type');
        if (contentType?.includes('application/json')) {
          const data = await response.json();
          if (data && data.error) {
            throw new ApiError(data.error.message, response.status, data.error.code, data.error.details);
          }
        }
        throw new ApiError(`HTTP ${response.status}: ${response.statusText}`, response.status);
      }

      return await response.blob();
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      console.error('Blob download failed:', error);
      throw new ApiError('Failed to download file', 0);
    }
  }

  // For file uploads (multipart/form-data) with progress tracking
  async upload<T>(
    endpoint: string,
    formData: FormData,
    onProgress?: (progress: number) => void
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      // Track upload progress
      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable && onProgress) {
          const percentComplete = Math.round((event.loaded / event.total) * 100);
          onProgress(percentComplete);
        }
      });

      // Handle completion
      xhr.addEventListener('load', () => {
        try {
          const contentType = xhr.getResponseHeader('content-type');
          let data: unknown;

          if (contentType?.includes('application/json')) {
            data = JSON.parse(xhr.responseText) as unknown;
          } else {
            data = xhr.responseText;
          }

          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(data as T);
          } else {
            if (xhr.status === 401) {
              notifyAuthExpired();
            }

            // Handle error responses
            const errorData = data as Record<string, Record<string, unknown>>;
            if (data && typeof data === 'object' && (data as Record<string, unknown>).error) {
              const err = (data as Record<string, Record<string, unknown>>).error;
              reject(new ApiError(err.message as string, xhr.status, err.code as string, err.details as Record<string, unknown>));
            } else if (data && typeof data === 'object' && errorData.data && Array.isArray(errorData.data.errors) && (errorData.data.errors as unknown[]).length > 0) {
              const firstError = (errorData.data.errors as Record<string, unknown>[])[0];
              const errorMessage = (firstError.error as string) || 'File upload failed';
              reject(new ApiError(`Upload failed: ${errorMessage}`, xhr.status, 'FILE_UPLOAD_ERROR', errorData.data.errors as unknown as Record<string, unknown>));
            } else {
              reject(new ApiError(`HTTP ${xhr.status}: ${xhr.statusText}`, xhr.status));
            }
          }
        } catch (error) {
          console.error('❌ Error parsing upload response:', error);
          reject(new ApiError('Failed to parse server response', xhr.status));
        }
      });

      // Handle network errors
      xhr.addEventListener('error', () => {
        console.error('❌ Network error during upload');
        reject(new ApiError('Network error or server unavailable', 0));
      });

      // Handle timeout
      xhr.addEventListener('timeout', () => {
        console.error('❌ Upload timeout');
        reject(new ApiError('Upload request timed out', 0));
      });

      // Handle abort
      xhr.addEventListener('abort', () => {
        console.error('❌ Upload aborted');
        reject(new ApiError('Upload was aborted', 0));
      });

      // Open connection and send
      xhr.open('POST', url, true);
      xhr.withCredentials = true; // Include cookies for SAML auth
      xhr.timeout = 5 * 60 * 1000; // 5 minute timeout for large files
      xhr.send(formData);
    });
  }
}

// Custom error class for API errors
export class ApiError extends Error {
  public status: number;
  public code?: string;
  public details?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  // Check if error is due to authentication issues
  isAuthError(): boolean {
    return this.status === 401 || this.code === 'AUTH_ERROR';
  }

  // Check if error is due to validation issues
  isValidationError(): boolean {
    return this.status === 400 || this.code === 'VALIDATION_ERROR';
  }

  // Check if error is due to not found
  isNotFoundError(): boolean {
    return this.status === 404 || this.code === 'NOT_FOUND';
  }
}

// Create API client instance
const apiClient = new ApiClient(`${API_BASE}/api/create`);

// Folders API
export const foldersApi = {
  // GET /api/create/folders - Get user's folders
  getFolders: async (): Promise<{ folders: Folder[] }> => {
    const response = await apiClient.get<{ success: boolean; data: { folders: Folder[] }; message: string }>('/folders');
    return response.data; // Extract the data object which contains { folders: [...] }
  },

  // POST /api/create/folders - Create new folder with quizzes
  createFolder: async (name: string, quizCount: number = 1, canvasCourseId?: string): Promise<{ folder: Folder }> => {
    const response = await apiClient.post<{ success: boolean; data: { folder: Folder }; message: string }>('/folders', { name, quizCount, canvasCourseId });
    return response.data;
  },

  // GET /api/create/folders/:id - Get specific folder
  getFolder: async (id: string): Promise<{ folder: Folder }> => {
    const response = await apiClient.get<{ success: boolean; data: { folder: Folder }; message: string }>(`/folders/${id}`);
    return response.data;
  },

  // PUT /api/create/folders/:id - Link (or unlink with null) a Canvas course
  setLinkedCanvasCourse: async (id: string, canvasCourseId: string | null): Promise<{ folder: Folder }> => {
    const response = await apiClient.put<{ success: boolean; data: { folder: Folder }; message: string }>(`/folders/${id}`, { canvasCourseId });
    return response.data;
  },

  // PUT /api/create/folders/:id - Update folder name
  updateFolder: async (id: string, name: string): Promise<{ folder: Folder }> => {
    const response = await apiClient.put<{ success: boolean; data: { folder: Folder }; message: string }>(`/folders/${id}`, { name });
    return response.data;
  },

  // DELETE /api/create/folders/:id - Delete folder
  deleteFolder: async (id: string): Promise<{ message: string }> => {
    const response = await apiClient.delete<{ success: boolean; message: string }>(`/folders/${id}`);
    return { message: response.message };
  },
};

// Course Prompt API
export const coursePromptsApi = {
  getPrompt: async (
    folderId: string,
    promptType: CoursePromptType = 'quiz-blueprint',
    approach: CoursePromptApproach = 'support'
  ): Promise<{ prompt: EffectiveCoursePrompt }> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { prompt: EffectiveCoursePrompt };
      message: string;
    }>(`/course-prompts/folder/${folderId}?promptType=${encodeURIComponent(promptType)}&approach=${encodeURIComponent(approach)}`);
    return response.data;
  },

  getHistory: async (
    folderId: string,
    promptType: CoursePromptType = 'quiz-blueprint',
    approach: CoursePromptApproach = 'support'
  ): Promise<{ history: CoursePromptOverride[] }> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { history: CoursePromptOverride[] };
      message: string;
    }>(`/course-prompts/folder/${folderId}/history?promptType=${encodeURIComponent(promptType)}&approach=${encodeURIComponent(approach)}`);
    return response.data;
  },

  getLibrary: async (
    folderId: string,
    promptType: CoursePromptType = 'quiz-blueprint',
    approach: CoursePromptApproach = 'support'
  ): Promise<{ library: CoursePromptLibraryItem[] }> => {
    const response = await apiClient.get<{
      success: boolean;
      data: { library: CoursePromptLibraryItem[] };
      message: string;
    }>(`/course-prompts/library?promptType=${encodeURIComponent(promptType)}&approach=${encodeURIComponent(approach)}&excludeFolderId=${encodeURIComponent(folderId)}`);
    return response.data;
  },

  validatePrompt: async (
    customInnerPrompt: string,
    promptType: CoursePromptType = 'quiz-blueprint',
    approach: CoursePromptApproach = 'support'
  ): Promise<{ validation: PromptValidationResult }> => {
    const response = await apiClient.post<{
      success: boolean;
      data: { validation: PromptValidationResult };
      message: string;
    }>('/course-prompts/validate', { customInnerPrompt, promptType, approach });
    return response.data;
  },

  savePrompt: async (
    folderId: string,
    data: {
      customInnerPrompt: string;
      promptType?: CoursePromptType;
      approach?: CoursePromptApproach;
      name?: string;
    }
  ): Promise<{ prompt: CoursePromptOverride; validation: PromptValidationResult }> => {
    const response = await apiClient.put<{
      success: boolean;
      data: { prompt: CoursePromptOverride; validation: PromptValidationResult };
      message: string;
    }>(`/course-prompts/folder/${folderId}`, data);
    return response.data;
  },

  resetPrompt: async (
    folderId: string,
    promptType: CoursePromptType = 'quiz-blueprint',
    approach: CoursePromptApproach = 'support'
  ): Promise<{ prompt: EffectiveCoursePrompt }> => {
    const response = await apiClient.post<{
      success: boolean;
      data: { prompt: EffectiveCoursePrompt };
      message: string;
    }>(`/course-prompts/folder/${folderId}/reset`, { promptType, approach });
    return response.data;
  },

  applyPrompt: async (
    folderId: string,
    overrideId: string
  ): Promise<{
    prompt: EffectiveCoursePrompt;
    appliedOverride: CoursePromptOverride;
    validation: PromptValidationResult;
  }> => {
    const response = await apiClient.post<{
      success: boolean;
      data: {
        prompt: EffectiveCoursePrompt;
        appliedOverride: CoursePromptOverride;
        validation: PromptValidationResult;
      };
      message: string;
    }>(`/course-prompts/folder/${folderId}/apply/${overrideId}`, {});
    return response.data;
  },
};

export interface MaterialIndexRestoration {
  materialId: string;
  chunksCount: number;
  restored: true;
  embeddingProvider?: string;
  embeddingModel?: string;
  embeddingDimensions?: number;
}

// Materials API
export const materialsApi = {
  listImages: async (materialId: string): Promise<MaterialImageInventory> => {
    const response = await apiClient.get<{ data: MaterialImageInventory }>(`/materials/${encodeURIComponent(materialId)}/images`);
    return response.data;
  },

  extractImages: async (materialId: string): Promise<MaterialImageInventory> => {
    const response = await apiClient.post<{ data: MaterialImageInventory }>(`/materials/${encodeURIComponent(materialId)}/images/extract`, {});
    return response.data;
  },

  getImageUrl: (materialId: string, imageId: string): string =>
    `${API_BASE}/api/create/materials/${encodeURIComponent(materialId)}/images/${encodeURIComponent(imageId)}`,

  // POST /api/create/materials/upload - Upload files (PDF, DOCX)
  uploadFiles: async (
    folderId: string,
    files: FileList | File[],
    onProgress?: (progress: number) => void
  ): Promise<{ materials: Material[] }> => {
    const formData = new FormData();
    formData.append('folderId', folderId);

    // Add all files to FormData
    Array.from(files).forEach(file => {
      formData.append('files', file);
    });

    const response = await apiClient.upload<{ success: boolean; data: { materials: Material[] }; message: string }>(
      '/materials/upload',
      formData,
      onProgress
    );
    return response.data;
  },

  // POST /api/create/materials/url - Add URL material
  addUrl: async (folderId: string, url: string, name?: string): Promise<{ material: Material }> => {
    const response = await apiClient.post<{ success: boolean; data: { material: Material }; message: string }>('/materials/url', {
      folderId,
      url,
      name
    });
    return response.data;
  },

  // POST /api/create/materials/text - Add text material
  addText: async (folderId: string, content: string, name: string): Promise<{ material: Material }> => {
    const response = await apiClient.post<{ success: boolean; data: { material: Material }; message: string }>('/materials/text', {
      folderId,
      content,
      name
    });
    return response.data;
  },

  // GET /api/create/materials/folder/:folderId - Get folder's materials
  getMaterials: async (folderId: string): Promise<{ materials: Material[] }> => {
    const response = await apiClient.get<{ success: boolean; data: { materials: Material[] }; message: string }>(`/materials/folder/${folderId}`);
    return response.data;
  },

  // DELETE /api/create/materials/:id - Delete material
  deleteMaterial: async (id: string): Promise<{ message: string }> => {
    const response = await apiClient.delete<{ success: boolean; message: string }>(`/materials/${id}`);
    return { message: response.message };
  },

  // GET /api/create/materials/:id/status - Get processing status
  getProcessingStatus: async (id: string): Promise<{ material: Material }> => {
    const response = await apiClient.get<{ success: boolean; data: { material: Material }; message: string }>(`/materials/${id}/status`);
    return response.data;
  },

  // POST /api/create/materials/:id/reprocess - Retry parsing and embedding
  reprocessMaterial: async (id: string): Promise<{ material: Material }> => {
    const response = await apiClient.post<{ success: boolean; data: { material: Material }; message: string }>(`/materials/${id}/reprocess`, {});
    return response.data;
  },

  // Restore the saved material's search index without changing its source.
  reindexMaterial: async (id: string): Promise<{ processing: MaterialIndexRestoration }> => {
    const response = await apiClient.post<{ success: boolean; data: { processing: MaterialIndexRestoration }; message: string }>(
      `/materials/${encodeURIComponent(id)}/reindex`, {}
    );
    return response.data;
  },

  // GET /api/create/materials/allowed-domains - Get allowed URL domains
  getAllowedDomains: async (): Promise<{ domains: string[] | null }> => {
    const response = await apiClient.get<{ success: boolean; data: { domains: string[] | null }; message: string }>('/materials/allowed-domains');
    return response.data;
  },

  getReference: async (reference: SourceReference): Promise<MaterialReferenceDetail> => {
    if (!reference.materialId) {
      throw new Error('A material ID is required to preview a source reference.');
    }
    const response = await apiClient.post<{ success: boolean; data: MaterialReferenceDetail; message: string }>(
      `/materials/${reference.materialId}/reference/resolve`,
      reference
    );
    return response.data;
  },

  getSourceFile: async (materialId: string): Promise<Blob> => {
    return apiClient.getBlob(`/materials/${materialId}/file`);
  },

};

// Quiz API
export const quizApi = {
  // GET /api/create/quizzes/folder/:folderId - Get folder's quizzes
  getQuizzes: async (folderId: string): Promise<{ quizzes: Quiz[] }> => {
    const response = await apiClient.get<{ success: boolean; data: { quizzes: Quiz[] }; message: string }>(`/quizzes/folder/${folderId}`);
    return response.data;
  },

  // POST /api/create/quizzes - Create new quiz
  createQuiz: async (name: string, folderId: string): Promise<{ quiz: Quiz }> => {
    const response = await apiClient.post<{ success: boolean; data: { quiz: Quiz }; message: string }>('/quizzes', { name, folderId });
    return response.data;
  },

  // GET /api/create/quizzes/:id - Get specific quiz
  getQuiz: async (id: string): Promise<{ quiz: Quiz }> => {
    const response = await apiClient.get<{ success: boolean; data: { quiz: Quiz }; message: string }>(`/quizzes/${id}`);
    return response.data;
  },

  // PUT /api/create/quizzes/:id - Update quiz basic info
  updateQuiz: async (id: string, updates: { name?: string; settings?: Partial<Quiz['settings']>; containerMode?: Quiz['containerMode']; chapters?: Quiz['chapters'] }): Promise<{ quiz: Quiz }> => {
    const response = await apiClient.put<{ success: boolean; data: { quiz: Quiz }; message: string }>(`/quizzes/${id}`, updates);
    return response.data;
  },

  completeReview: async (id: string): Promise<{ quiz: Quiz }> => {
    const response = await apiClient.put<{ success: boolean; data: { quiz: Quiz }; message: string }>(`/quizzes/${id}/review`, {});
    return response.data;
  },

  // DELETE /api/create/quizzes/:id - Delete quiz
  deleteQuiz: async (id: string): Promise<{ message: string }> => {
    const response = await apiClient.delete<{ success: boolean; message: string }>(`/quizzes/${id}`);
    return { message: response.message };
  },

  // PUT /api/create/quizzes/:id/materials - Assign materials to quiz
  assignMaterials: async (id: string, materialIds: string[]): Promise<{ quiz: Quiz }> => {
    const response = await apiClient.put<{ success: boolean; data: { quiz: Quiz }; message: string }>(`/quizzes/${id}/materials`, { materialIds });
    return response.data;
  },

  // PUT /api/create/quizzes/:id/review-status - Mark Review step complete or reopen it
  setReviewStatus: async (id: string, completed: boolean): Promise<{ quiz: Quiz }> => {
    const response = await apiClient.put<{ success: boolean; data: { quiz: Quiz }; message: string }>(`/quizzes/${id}/review-status`, { completed });
    return response.data;
  },

  // GET /api/create/quizzes/:id/progress - Get quiz progress
  getQuizProgress: async (id: string): Promise<{ progress: Quiz['progress'] }> => {
    const response = await apiClient.get<{ success: boolean; data: { progress: Quiz['progress'] }; message: string }>(`/quizzes/${id}/progress`);
    return response.data;
  },

  // POST /api/create/quizzes/:id/duplicate - Duplicate quiz
  duplicateQuiz: async (id: string, name?: string): Promise<{ quiz: Quiz }> => {
    const response = await apiClient.post<{ success: boolean; data: { quiz: Quiz }; message: string }>(`/quizzes/${id}/duplicate`, { name });
    return response.data;
  },
};

// Learning Objectives API
export const objectivesApi = {
  // GET /api/create/objectives/quiz/:quizId - Get quiz objectives
  getObjectives: async (quizId: string): Promise<{ objectives: LearningObjective[] }> => {
    const response = await apiClient.get<{ success: boolean; data: { objectives: LearningObjective[] }; message: string }>(`/objectives/quiz/${quizId}`);
    return response.data;
  },

  // POST /api/create/objectives/generate - AI generate from materials
  generateObjectives: async (quizId: string, materialIds: string[], targetCount?: number, customPrompt?: string, replaceExisting = false, sessionId?: string): Promise<{ objectives: LearningObjective[] }> => {
    const response = await apiClient.post<{ success: boolean; data: { objectives: LearningObjective[] }; message: string }>('/objectives/generate', {
      quizId,
      materialIds,
      targetCount,
      customPrompt,
      replaceExisting,
      sessionId
    });
    return response.data;
  },

  // POST /api/create/objectives/classify - AI classify user text into LOs
  classifyObjectives: async (quizId: string, text: string): Promise<{ objectives: LearningObjective[] }> => {
    const response = await apiClient.post<{ success: boolean; data: { objectives: LearningObjective[] }; message: string }>('/objectives/classify', { quizId, text });
    return response.data;
  },

  // POST /api/create/objectives - Add single LO or save batch
  saveObjectives: async (quizId: string, objectives: LearningObjectiveInput[]): Promise<{ objectives: LearningObjective[] }> => {
    // Send as array with quizId included in each objective for batch creation
    const objectivesWithQuizId = objectives.map(obj => ({ ...obj, quizId }));
    const response = await apiClient.post<{ success: boolean; data: { objectives: LearningObjective[] }; message: string }>('/objectives?mode=append', objectivesWithQuizId);
    return response.data;
  },

  // POST /api/create/objectives/enrich - Add AI subpoints and source links to existing objectives
  enrichObjectives: async (quizId: string, objectiveIds?: string[]): Promise<{ objectives: LearningObjective[] }> => {
    const response = await apiClient.post<{ success: boolean; data: { objectives: LearningObjective[] }; message: string }>('/objectives/enrich', {
      quizId,
      objectiveIds
    });
    return response.data;
  },

  // PUT /api/create/objectives/:id - Update objective
  updateObjective: async (
    id: string,
    updates: Pick<LearningObjectiveInput, 'text' | 'bloomLevel' | 'subpoints'>
  ): Promise<{ objective: LearningObjective }> => {
    const response = await apiClient.put<{ success: boolean; data: { objective: LearningObjective }; message: string }>(`/objectives/${id}`, updates);
    return response.data;
  },

  // DELETE /api/create/objectives/:id - Delete objective
  deleteObjective: async (id: string, confirmed: boolean = false): Promise<{ 
    message: string; 
    requiresConfirmation?: boolean; 
    questionCount?: number;
    objectiveId?: string;
  }> => {
    const url = confirmed ? `/objectives/${id}?confirmed=true` : `/objectives/${id}`;
    const response = await apiClient.delete<{ 
      success: boolean; 
      data?: {
        requiresConfirmation?: boolean;
        questionCount?: number;
        objectiveId?: string;
        deletedQuestions?: number;
      };
      message: string;
    }>(url);
    
    return { 
      message: response.message,
      requiresConfirmation: response.data?.requiresConfirmation,
      questionCount: response.data?.questionCount,
      objectiveId: response.data?.objectiveId
    };
  },

  // POST /api/create/objectives/:id/regenerate - Regenerate single objective
  regenerateSingleObjective: async (id: string, customPrompt?: string): Promise<{ objective: LearningObjective }> => {
    const response = await apiClient.post<{ success: boolean; data: { objective: LearningObjective }; message: string }>(`/objectives/${id}/regenerate`, {
      customPrompt
    });
    return response.data;
  },

  // DELETE /api/create/objectives/quiz/:quizId/all - Delete all objectives for a quiz
  deleteAllObjectives: async (quizId: string): Promise<{ deletedCount: number; quizId: string }> => {
    try {
      const response = await apiClient.delete<{ success: boolean; data: { deletedCount: number; quizId: string }; message: string }>(`/objectives/quiz/${quizId}/all`);
      return response.data;
    } catch (error) {
      console.error('API deleteAllObjectives error:', error);
      throw error;
    }
  },
};

// Generation Plan API
/** How the Blueprint applied the instructor's Additional Instructions. */
export interface InstructionOutcome {
  instructions: string;
  applied: string[];
  /** Guidance beyond counts/types/difficulty, restated by the model. */
  otherGuidance?: string;
  passedToQuestions: boolean;
}

export const plansApi = {
  // POST /api/create/plans/generate-ai - Generate AI-powered plan (NEW)
  generateAIPlan: async (
    quizId: string,
    totalQuestions: number | undefined,
    approach: 'support' | 'assess' | 'gamify',
    additionalInstructions?: string,
    sessionId?: string,
    targetFormat?: string
  ): Promise<{
    recommendedTotalQuestions?: number;
    totalQuestionStrategy?: 'user-specified' | 'ai-recommended';
    totalQuestionRationale?: string;
    questionBudget?: {
      method: string;
      approach: 'support' | 'assess' | 'gamify';
      total: number;
      allocations: Array<{
        learningObjectiveIndex: number;
        count: number;
        subpointCount: number;
        bloomLevel?: 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';
        rationale: string;
      }>;
    };
    promptProvenance?: {
      promptType: 'quiz-blueprint';
      source: 'course' | 'user' | 'system';
      version: number | null;
      approach: 'support' | 'assess' | 'gamify';
    };
    instructionOutcome?: InstructionOutcome | null;
    planItems: Array<{
      type: string;
      learningObjectiveIndex: number;
      count: number;
      pedagogicalIntent?: 'support' | 'assess' | 'gamify';
      bloomLevel?: 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';
      difficulty?: 'easy' | 'moderate' | 'hard';
      focusArea?: string;
      rationale?: string;
    }>
  }> => {
    const response = await apiClient.post<{
      success: boolean;
      data: {
        recommendedTotalQuestions?: number;
        totalQuestionStrategy?: 'user-specified' | 'ai-recommended';
        totalQuestionRationale?: string;
        questionBudget?: {
          method: string;
          approach: 'support' | 'assess' | 'gamify';
          total: number;
          allocations: Array<{
            learningObjectiveIndex: number;
            count: number;
            subpointCount: number;
            bloomLevel?: 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';
            rationale: string;
          }>;
        };
        promptProvenance?: {
          promptType: 'quiz-blueprint';
          source: 'course' | 'user' | 'system';
          version: number | null;
          approach: 'support' | 'assess' | 'gamify';
        };
        instructionOutcome?: InstructionOutcome | null;
        planItems: Array<{
          type: string;
          learningObjectiveIndex: number;
          count: number;
          pedagogicalIntent?: 'support' | 'assess' | 'gamify';
          bloomLevel?: 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';
          difficulty?: 'easy' | 'moderate' | 'hard';
          focusArea?: string;
          rationale?: string;
        }>
      };
      message: string
    }>('/plans/generate-ai', {
      quizId,
      totalQuestions,
      approach,
      additionalInstructions,
      sessionId,
      targetFormat
    });
    return response.data;
  },

  // POST /api/create/plans/generate - Generate AI plan for quiz (OLD)
  generatePlan: async (quizId: string, approach: 'support' | 'assess' | 'gamify' | 'custom', questionsPerLO: number = 3, customFormula?: GenerationPlan['customFormula']): Promise<{ plan: GenerationPlan }> => {
    const requestData: { quizId: string; approach: string; questionsPerLO: number; customFormula?: GenerationPlan['customFormula'] } = {
      quizId,
      approach,
      questionsPerLO
    };

    // Add custom formula if provided
    if (customFormula) {
      requestData.customFormula = customFormula;
    }

    const response = await apiClient.post<{ success: boolean; data: { plan: GenerationPlan }; message: string }>('/plans/generate', requestData);
    return response.data;
  },

  // GET /api/create/plans/quiz/:quizId - Get plans for quiz
  getPlans: async (quizId: string): Promise<{ plans: GenerationPlan[] }> => {
    const response = await apiClient.get<{ success: boolean; data: { plans: GenerationPlan[] }; message: string }>(`/plans/quiz/${quizId}`);
    return response.data;
  },

  // GET /api/create/plans/:id - Get specific plan details
  getPlan: async (id: string): Promise<{ plan: GenerationPlan }> => {
    const response = await apiClient.get<{ success: boolean; data: { plan: GenerationPlan }; message: string }>(`/plans/${id}`);
    return response.data;
  },

  // PUT /api/create/plans/:id - Modify plan breakdown
  updatePlan: async (id: string, breakdown: GenerationPlan['breakdown']): Promise<{ plan: GenerationPlan }> => {
    const response = await apiClient.put<{ success: boolean; data: { plan: GenerationPlan }; message: string }>(`/plans/${id}`, { breakdown });
    return response.data;
  },

  // POST /api/create/plans/:id/approve - Approve plan (set as active)
  approvePlan: async (id: string): Promise<{ plan: GenerationPlan }> => {
    const response = await apiClient.post<{ success: boolean; data: { plan: GenerationPlan }; message: string }>(`/plans/${id}/approve`, {});
    return response.data;
  },

  // DELETE /api/create/plans/:id - Delete plan
  deletePlan: async (id: string): Promise<{ message: string }> => {
    const response = await apiClient.delete<{ success: boolean; message: string }>(`/plans/${id}`);
    return { message: response.message };
  },
};

export const coverageMapApi = {
  getQuizCoverageMap: async (quizId: string): Promise<CoverageMap> => {
    const response = await apiClient.get<{
      success: boolean;
      data: CoverageMap;
      message: string;
    }>(`/coverage-map/quiz/${quizId}`);

    return response.data;
  }
};

// Types for streaming question generation
export interface QuestionConfig {
  questionType: string;
  difficulty: string;
  learningObjectiveIndex?: number;
  learningObjective?: LearningObjective;
  learningObjectiveId?: string;
  scope?: 'per-lo' | 'whole-quiz';
  selectionMode?: 'single' | 'multiple';
  customPrompt?: string;
  useCustomPromptOnly?: boolean;
  branchingLayers?: number;
  branchingChoices?: number;
  supportingLearningObjectiveIds?: string[];
  nativeTemplateVersionId?: string;
  materialImage?: MaterialImageSelection;
}

export interface GenerationPlanReference {
  _id: string;
  approach: string;
  breakdown: GenerationPlan['breakdown'];
}

export interface StreamingQuestionConfig {
  questionType: string;
  difficulty?: string;
  learningObjective?: string;
  learningObjectiveId?: string;
  customPrompt?: string;
  useCustomPromptOnly?: boolean;
  nativeTemplateVersionId?: string;
  materialImage?: MaterialImageSelection;
}

export interface QuestionGenerationJob {
  requestId: string;
  jobId: string;
  abandoned?: boolean;
  quizId: string;
  sessionId: string;
  mode: 'append' | 'replace';
  skipAiReview?: boolean;
  status: 'running' | 'committing' | 'succeeded' | 'partial' | 'failed' | 'interrupted' | 'conflict';
  totalQuestions: number;
  completedQuestions: number;
  reusedQuestions?: number;
  failedQuestions: number;
  questionIds: string[];
  items: Array<{ index: number; questionId: string; status: 'queued' | 'generating' | 'ready' | 'failed'; savedQuestionId?: string; code?: string; reason?: string; message?: string }>;
  message?: string;
  createdAt: string;
  updatedAt: string;
}

// Question API
export const questionsApi = {
  getPreviewDeviceProfile: (quizId: string, questionIds: string[]): Promise<ApiResponse<H5PDeviceProfile>> => {
    const query = new URLSearchParams({ ids: questionIds.join(',') });
    return apiClient.get(`/h5p-preview/quiz/${encodeURIComponent(quizId)}/device-profile?${query}`);
  },
  startQuestionGeneration: async (
    quizId: string, sessionId: string, questionConfigs: StreamingQuestionConfig[],
    options: { requestId: string; mode: 'append' | 'replace'; retryFromRequestId?: string; skipAiReview?: boolean }
  ): Promise<{ success: boolean; sessionId: string; job: QuestionGenerationJob }> => {
    return apiClient.post('/streaming/generate-questions', { quizId, sessionId, questionConfigs, ...options });
  },

  getGenerationJob: async (requestId: string): Promise<QuestionGenerationJob> => {
    const response = await apiClient.get<{ data: { job: QuestionGenerationJob } }>(
      `/streaming/generation-jobs/${encodeURIComponent(requestId)}`
    );
    return response.data.job;
  },

  abandonUnconfirmedGeneration: async (quizId: string, requestId: string): Promise<QuestionGenerationJob> => {
    const response = await apiClient.post<{ data: { job: QuestionGenerationJob } }>(
      `/streaming/generation-jobs/${encodeURIComponent(requestId)}/abandon`, { quizId }
    );
    return response.data.job;
  },

  stopQuestionGeneration: async (requestId: string): Promise<QuestionGenerationJob> => {
    const response = await apiClient.post<{ data: { job: QuestionGenerationJob } }>(
      `/streaming/generation-jobs/${encodeURIComponent(requestId)}/stop`
    );
    return response.data.job;
  },

  listGenerationJobs: async (quizId: string): Promise<QuestionGenerationJob[]> => {
    const response = await apiClient.get<{ data: { jobs: QuestionGenerationJob[] } }>(
      `/streaming/generation-jobs?quizId=${encodeURIComponent(quizId)}`
    );
    return response.data.jobs;
  },

  checkGenerationReadiness: async (
    quizId: string,
    questionConfigs: Array<{
      questionType: string;
      difficulty?: string;
      learningObjectiveId?: string;
      customPrompt?: string;
      useCustomPromptOnly?: boolean;
      materialImage?: MaterialImageSelection;
    }>
  ): Promise<{ ready: boolean }> => {
    const response = await apiClient.post<{ success: boolean; data: { ready: boolean } }>(
      '/streaming/generation-readiness', { quizId, questionConfigs }
    );
    return response.data;
  },

  // GET /api/create/questions/quiz/:quizId - Get quiz questions
  getQuestions: async (quizId: string): Promise<{ questions: Question[] }> => {
    const response = await apiClient.get<{ success: boolean; data: { questions: Question[] }; message: string }>(`/questions/quiz/${quizId}`);
    return response.data; // Extract the data object which contains { questions: [...] }
  },

  // DEPRECATED: Old generation endpoints - Use /streaming/generate-questions instead
  // generateFromPlan: REMOVED - Use streaming generation
  // generateFromPlanStream: REMOVED - Use streaming generation

  // NOTE: All question generation now goes through /api/create/streaming/generate-questions
  // This provides real-time streaming updates and uses the modern LLM service

  // POST /api/create/questions/generate-from-plan-stream (OLD - KEEPING FOR REFERENCE)
  generateFromPlanStream_DEPRECATED: async (
    quizId: string,
    onStream: (event: string, data: Record<string, unknown>) => void,
    onComplete: (data: Record<string, unknown>) => void,
    onError: (error: string) => void
  ): Promise<void> => {
    try {
      const response = await fetch(`${API_BASE}/questions/generate-from-plan-stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token') || ''}`
        },
        body: JSON.stringify({ quizId })
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('No response body');
      }

      let buffer = '';
      let currentEvent = '';

      while (true) {
        const { done, value } = await reader.read();

        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
            continue;
          }

          if (line.startsWith('data:')) {
            const dataStr = line.slice(5).trim();
            if (!dataStr) continue;

            try {
              const data = JSON.parse(dataStr);

              // Handle based on event type
              if (currentEvent === 'stream') {
                onStream('stream', data);
              } else if (currentEvent === 'question-created') {
                onStream('question-created', data);
              } else if (currentEvent === 'complete') {
                onComplete(data);
                return;
              } else if (currentEvent === 'status') {
                onStream('status', data);
              } else if (currentEvent === 'error') {
                console.error('❌ Error:', data.message);
                onError(data.message);
                return;
              }

              // Reset event after processing
              currentEvent = '';
            } catch (e) {
              console.error('Failed to parse SSE data:', e);
            }
          }
        }
      }
    } catch (error: unknown) {
      console.error('❌ Streaming error:', error);
      onError(error instanceof Error ? error.message : 'Streaming failed');
    }
  },

  // POST /api/create/streaming/generate-questions - Start streaming question generation
  generateQuestionsStreaming: async (
    quizId: string,
    questionConfigs: QuestionConfig[],
    generationPlan?: GenerationPlanReference
  ): Promise<{ sessionId: string; jobId: string; sseEndpoint: string }> => {
    const response = await apiClient.post<{ 
      success: boolean; 
      sessionId: string; 
      jobId: string; 
      message: string;
      sseEndpoint: string;
    }>('/streaming/generate-questions', { 
      quizId, 
      questionConfigs, 
      generationPlan 
    });
    
    return {
      sessionId: response.sessionId,
      jobId: response.jobId,
      sseEndpoint: response.sseEndpoint
    };
  },

  // POST /api/create/questions - Create manual question
  createQuestion: async (questionData: {
    quizId: string;
    learningObjectiveId: string;
    type: string;
    difficulty: string;
    questionText: string;
    content?: Question['content'];
    correctAnswer: string | string[] | string[][] | boolean | null;
    explanation?: string;
  }): Promise<{ question: Question }> => {
    const response = await apiClient.post<{ success: boolean; data: { question: Question }; message: string }>('/questions', questionData);
    return response.data;
  },

  // PUT /api/create/questions/:id - Update question
  updateQuestion: async (id: string, updates: Partial<Question>): Promise<{ question: Question }> => {
    const response = await apiClient.put<{ success: boolean; data: { question: Question }; message: string }>(`/questions/${id}`, updates);
    return response.data;
  },

  // DELETE /api/create/questions/:id - Delete question
  deleteQuestion: async (id: string): Promise<{ message: string }> => {
    const response = await apiClient.delete<{ success: boolean; message: string }>(`/questions/${id}`);
    return { message: response.message };
  },

  // POST /api/create/questions/:id/regenerate - Regenerate specific question
  regenerateQuestion: async (id: string, customPrompt?: string, requestId?: string): Promise<{ question: Question }> => {
    const response = await apiClient.post<{ success: boolean; data: { question: Question }; message: string }>(`/questions/${id}/regenerate`, {
      customPrompt: customPrompt || undefined,
      ...(requestId && { requestId })
    });
    return response.data;
  },

  // PUT /api/create/questions/reorder - Reorder questions
  reorderQuestions: async (quizId: string, questionIds: string[]): Promise<{ questions: Question[] }> => {
    const response = await apiClient.put<{ success: boolean; data: { questions: Question[] }; message: string }>('/questions/reorder', { quizId, questionIds });
    return response.data;
  },

  // DELETE /api/create/questions/quiz/:quizId - Delete all questions for a quiz
  deleteAllQuestions: async (quizId: string): Promise<{ deletedCount: number; quizId: string }> => {
    const response = await apiClient.delete<{ success: boolean; data: { deletedCount: number; quizId: string }; message: string }>(`/questions/quiz/${quizId}`);
    return response.data;
  },
};

// Question interface
export interface QuestionReviewSummary {
  kind: 'feedback' | 'semantic';
  policyVersion: string;
  checks: Partial<Record<'contentIsValid' | 'answerIsCorrect' | 'rubricIsAppropriate' | 'feedbackIsConsistent' | 'followsInstructorRequest' | 'evidenceIsSufficient', boolean>>;
  arithmeticChecks: number;
  mediaInspection: 'not-performed' | 'vision-performed';
  imageSHA256?: string;
  materialImageGenerationReceiptId?: string;
  visualChecks?: { imageIsReadable: boolean; questionRequiresImage: boolean; answerIsUnambiguous: boolean };
  goalCoveragePolicyVersion?: string;
  goalCoverage?: Array<{ id: string; isCovered: boolean }>;
}

export interface Question {
  _id: string;
  quiz: string;
  learningObjective: string | LearningObjective;
  generationPlan?: string;
  type: 'multiple-choice' | 'true-false' | 'flashcard' | 'guess-the-answer' | 'summary' | 'discussion' | 'matching' | 'ordering' | 'cloze' | 'find-the-words' | 'advanced-blanks' | 'flashcards' | 'structure-strip' | 'cornell-notes' | 'information-wall' | 'personality-quiz' | 'advent-calendar' | 'game-map' | 'impressive-presentation' | 'kewar-code' | 'speak-the-words' | 'speak-the-words-set' | 'h5p-summary' | 'questionnaire' | 'timeline' | 'chart' | 'arithmetic-quiz' | 'course-presentation' | 'audio' | 'audio-recorder' | 'drag-and-drop' | 'memory-game' | 'agamotto' | 'image-hotspots' | 'image-juxtaposition' | 'image-pair' | 'find-the-hotspot' | 'multimedia-choice' | 'audio-dictation' | 'image-sequencing' | 'find-multiple-hotspots' | 'virtual-tour' | 'interactive-video' | 'collage' | 'image-slider' | 'iframe-embed' | 'ar-scavenger';
  difficulty: 'easy' | 'moderate' | 'hard';
  questionText: string;
  content: {
    options?: Array<{
      text: string;
      isCorrect: boolean;
      order?: number;
      tip?: string;
      chosenFeedback?: string;
      notChosenFeedback?: string;
    }>;
    selectionMode?: 'single' | 'multiple';
    front?: string;
    back?: string;
    solutionLabel?: string;
    solutionText?: string;
    leftItems?: string[];
    rightItems?: string[];
    matchingPairs?: string[][];
    items?: string[];
    correctOrder?: string[];
    textWithBlanks?: string;
    blankOptions?: string[][];
    correctAnswers?: string[];
    title?: string;
    additionalNotes?: string;
    keyPoints?: Array<{ title: string; explanation: string }>;
    wordList?: string[];
    cards?: Array<{ question: string; answer: string; tip?: string }>;
    sections?: Array<{ title: string; description: string; weight: number }>;
    readingText?: string;
    cuePrompt?: string;
    notesPrompt?: string;
    summaryPrompt?: string;
    properties?: string[];
    panels?: Array<{ title: string; entries: string[] }>;
    personalities?: Array<{ name: string; description: string }>;
    personalityQuestions?: Array<{ question: string; answers: Array<{ text: string; personalities: string[] }> }>;
    doors?: Array<{ title: string; text: string }>;
    stages?: Array<{ title: string; question: string; options: Array<{ text: string; isCorrect: boolean }>; explanation: string }>;
    slides?: Array<{ title: string; text: string }>;
    encodedText?: string;
    acceptedAnswers?: string[];
    inputLanguage?: string;
    speechQuestions?: Array<{ question: string; acceptedAnswers: string[]; inputLanguage: string }>;
    intro?: string;
    statementGroups?: Array<{ statements: string[]; tip: string }>;
    questionnaireItems?: Array<{ kind: 'open-ended' | 'single-choice' | 'multiple-choice'; question: string; choices: string[]; required: boolean }>;
    introduction?: string;
    events?: Array<{ startDate: string; endDate: string; title: string; description: string }>;
    chartType?: 'bar' | 'pie';
    description?: string;
    data?: Array<{ label: string; value: number }>;
    quizType?: 'arithmetic' | 'linearEquation';
    arithmeticType?: 'addition' | 'subtraction' | 'multiplication' | 'division';
    equationType?: 'basic' | 'intermediate' | 'advanced';
    useFractions?: boolean;
    maxQuestions?: number;
    narrationText?: string;
    audioSynthesisReceiptId?: string;
    recordingPrompt?: string;
    dropPairs?: Array<{ draggableText: string; dropZoneLabel: string; explanation: string; tip?: string }>;
    nativeActivityVersionId?: string;
    materialImage?: MaterialImageSelection & {
      version: 'material-image-single-choice-v1';
      generationReceiptId: string;
      mime: 'image/png' | 'image/jpeg';
      width: number;
      height: number;
      alt: string;
    };
  };
  correctAnswer: string | string[] | string[][] | boolean | null;
  explanation?: string;
  order: number;
  reviewStatus: 'pending' | 'approved' | 'needs-review' | 'rejected';
  generationMetadata?: {
    instructorPrompt?: string;
    nativeTemplateVersionId?: string;
    materialImageGenerationReceiptId?: string;
    qualityReview?: 'ai-feedback-reviewed' | 'ai-semantic-reviewed' | 'ai-review-skipped' | 'ai-review-flagged';
    reviewSummary?: QuestionReviewSummary;
    reviewFlags?: { reason: string; issues: string[] };
    useCustomPromptOnly?: boolean;
    generatedFrom: string[];
    llmModel: string;
    generationPrompt: string;
    sourceReferences?: Array<{
      materialId?: string;
      materialName?: string;
      sourceFile?: string;
      chunkIndex?: number;
      pageNumber?: number;
      pageStart?: number;
      pageEnd?: number;
      excerpt?: string;
      relevanceScore?: number;
      section?: string;
      sectionId?: string;
      materialImageId?: string;
      materialImageSha256?: string;
    }>;
    focusArea?: string;
    bloomLevel?: string;
    pedagogicalIntent?: string;
    planRationale?: string;
    confidence: number;
    processingTime: number;
  };
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface H5PStudioContent {
  id: string;
  contentId: string;
  title: string;
  mainLibrary?: string | null;
  source: 'editor' | 'import' | 'generated' | 'ai-studio';
  status: 'draft' | 'ready';
  folderId?: string | null;
  quizId?: string | null;
  sourceQuizUpdatedAt?: string | null;
  sourceFingerprint?: string | null;
  lastEditedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface H5PStudioSaveRequest {
  library: string;
  params: {
    metadata: Record<string, unknown>;
    params: unknown;
  };
}

export interface H5PStudioSaveResult {
  contentId: string;
  metadata: Record<string, unknown>;
  content: H5PStudioContent;
}

export interface H5PStudioActivityType {
  library: string;
  machineName: string;
  title: string;
  version: string;
  category: string;
  mode: 'generate' | 'template' | 'manual' | 'unavailable';
  guidance: string;
  problems: string[];
  questionTypes?: Array<{ type: string; title: string; containers: string[] }>;
}

export interface H5PStudioAIRequest {
  library: string;
  instructions: string;
  templateContentId?: string;
  quizId?: string;
  objectiveIds?: string[];
  materialIds?: string[];
  questionPlan?: Array<{ questionType: string; count: number }>;
}

export interface StudioGenerationJob {
  requestId: string;
  status: 'running' | 'succeeded' | 'failed' | 'interrupted';
  contentId: string | null;
  message: string;
}

export interface StudioSourceStatus {
  independent: boolean;
  quizId: string | null;
  folderId: string | null;
  title: string | null;
  state: 'standalone' | 'unavailable' | 'unknown' | 'changed' | 'current';
}

export interface StudioAssistantObjective {
  title?: string;
  order?: number;
  id: string;
  text: string;
  sourceReferences?: SourceReference[];
}

export interface StudioAssistantPlanItem {
  id: string;
  title: string;
  questionType: string;
  count: number;
  objectiveIds: string[];
  instructions: string;
  questionTasks?: Array<{ id: string; focus: string; instructions: string; sourceIds: string[]; visualRequirement: 'none' }>;
}

export interface StudioQuestionFailure {
  code: string;
  stage: string;
  message: string;
  recovery: string;
  retryable: boolean;
}

export interface StudioQuestionNoveltyComparison {
  similarity?: number;
  threshold?: number;
  questionId?: string;
  questionText?: string;
}

export interface StudioQuestionNoveltyCheck {
  method?: 'lexical' | 'lexical-and-semantic';
  similarity?: number;
  noveltyScore?: number;
  lexical?: StudioQuestionNoveltyComparison;
  semantic?: StudioQuestionNoveltyComparison;
}

export interface StudioQuestionGenerationItem {
  index: number;
  questionId?: string;
  status: string;
  phase?: string;
  repairStrategy?: string;
  attempts?: number;
  startedAt?: string;
  completedAt?: string;
  message?: string;
  code?: string;
  reason?: string;
  failure?: StudioQuestionFailure;
  review?: {
    questionText: string;
    correctAnswer: string;
    options: Array<{ text: string; isCorrect: boolean }>;
    issues: string[];
    calculationCheck?: { location: string; expression: string; computed: number; claimed: number };
    novelty?: StudioQuestionNoveltyCheck;
  };
}

export interface StudioAssistantSession {
  targetFormat?: 'column' | 'interactive-book' | 'question-set';
  teachingBrief?: AuthoringTeachingBrief | null;
  teachingRequirements?: TeachingRequirements;
  id: string;
  requestId?: string;
  courseId: string;
  materialIds: string[];
  quizId?: string;
  quizName?: string;
  sourceRevision?: number;
  sourceChanged?: boolean;
  instructions: string;
  revision: number;
  phase?: 'planning' | 'generating';
  errorCode?: string | null;
  status: 'planning' | 'objectives_ready' | 'awaiting_approval' | 'generating' | 'completed' | 'failed' | 'interrupted';
  objectives: StudioAssistantObjective[];
  plan: StudioAssistantPlanItem[];
  outputs: Array<{ planItemId?: string; index?: number; contentId: string; title: string }>;
  events: Array<{ stage: string; message: string; createdAt: string }>;
  error?: { code?: string; message: string } | string | null;
  currentJobId?: string | null;
  promptBased?: boolean;
  previewVersion?: number;
  generation?: {
    requestId: string;
    jobId?: string;
    sessionId?: string;
    status: string;
    readyCount: number;
    published?: boolean;
    questions?: AuthoringVersion['questions'];
    reusedQuestions?: number;
    totalQuestions: number;
    items: StudioQuestionGenerationItem[];
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface StudioAssistantCapabilities {
  questionTypes: Array<{ type: string; title: string }>;
  maxObjectives: number;
  maxPlanRows: number;
  maxQuestions: number;
  maxMaterials?: number;
}

export const studioAssistantApi = {
  // Embedded previews must use the page's proxy origin for SAMEORIGIN framing.
  previewUrl: (id: string, version: number) => `/api/create/h5p-editor/assistant/sessions/${encodeURIComponent(id)}/preview?v=${version}`,
  getCapabilities: (): Promise<ApiResponse<StudioAssistantCapabilities>> =>
    apiClient.get('/h5p-editor/assistant/capabilities'),
  createSession: (request: { courseId: string; quizId?: string; materialIds: string[]; instructions: string; requestId: string }): Promise<ApiResponse<{ session: StudioAssistantSession }>> =>
    apiClient.post('/h5p-editor/assistant/sessions', request),
  listSessions: (): Promise<ApiResponse<{ sessions: StudioAssistantSession[] }>> =>
    apiClient.get('/h5p-editor/assistant/sessions'),
  getSession: (id: string): Promise<ApiResponse<{ session: StudioAssistantSession; job?: unknown }>> =>
    apiClient.get(`/h5p-editor/assistant/sessions/${encodeURIComponent(id)}`),
  savePlan: (id: string, request: { revision: number; objectives: StudioAssistantObjective[]; plan: StudioAssistantPlanItem[] }): Promise<ApiResponse<{ session: StudioAssistantSession }>> =>
    apiClient.put(`/h5p-editor/assistant/sessions/${encodeURIComponent(id)}/plan`, request),
  approve: (id: string, request: { revision: number; requestId: string }): Promise<ApiResponse<{ session: StudioAssistantSession }>> =>
    apiClient.post(`/h5p-editor/assistant/sessions/${encodeURIComponent(id)}/approve`, request),
  resume: (id: string, request: { revision: number; requestId: string }): Promise<ApiResponse<{ session: StudioAssistantSession }>> =>
    apiClient.post(`/h5p-editor/assistant/sessions/${encodeURIComponent(id)}/resume`, request),
};

export type AuthoringAudioNarration = { available: false } | {
  available: true; questionText: string; narrationText: string; explanation: string;
  aiGeneratedVoice: true; disclosure: string;
};

export type AuthoringIFrameText = { available: false; reason?: string } | {
  available: true; questionText: string; readingText: string; explanation: string; textSHA256: string; fileSHA256: string;
};
export type AuthoringArScavengerText = { available: false } | { available: true; slots: OwnedArScavengerTextSlot[] };
export interface AuthoringVersion {
  id: string; number: number; parentId: string | null; restoredFromId: string | null;
  contentId: string; title: string; summary: string; changes: string[];
  library?: string;
  // Owner-authorized projection of this version's actual saved native parameters.
  descriptionSlots?: OwnedImageDescriptionSlot[];
  // Verified against this exact owned version's reviewed script and saved WAV.
  audioNarration?: AuthoringAudioNarration;
  // Verified against this exact owned version's reviewed reading and saved TXT bytes.
  iframeText?: AuthoringIFrameText;
  // Complete enabled reading inventory from this exact owned native version.
  arScavengerText?: AuthoringArScavengerText;
  representation: 'course-linked' | 'native-fork'; state: 'candidate' | 'accepted' | 'rejected'; createdAt: string;
  reviewSummary?: QuestionReviewSummary;
  sourceReferences?: SourceReference[];
  teachingBrief?: AuthoringTeachingBrief | null;
  teachingPlan?: { objectives: StudioAssistantObjective[]; plan: StudioAssistantPlanItem[] } | null;
  chapters?: Quiz['chapters'];
  questions: Array<{ id: string; index: number; type: string; text: string; learningObjectiveId?: string; explanation?: string; sourceReferences: SourceReference[]; reviewSummary?: QuestionReviewSummary; reviewFlags?: { reason: string; issues: string[] } }>;
}
export interface AuthoringClarification {
  question: string; options: string[];
  selectionMode?: 'single' | 'multiple';
  allowCustomInput?: boolean;
}
export interface AuthoringClarificationAnswers {
  messageId: string;
  answers: Array<{ questionIndex: number; selectedOptions: string[]; customAnswer?: string }>;
}
export interface AuthoringOperation {
  id: string; runId: string; parentId?: string; name: string; label: string;
  status: 'running' | 'completed' | 'failed'; startedAt: string; completedAt?: string; durationMs?: number;
  summary?: string;
}
export type AuthoringMode = 'explore' | 'build';
export interface AuthoringQueuedMessage {
  id: string; text: string; createdAt: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
}
export interface TeachingRequirements {
  fields: Record<string, { value: string | number; quote?: string; source: string; approximate?: boolean }>;
  openQuestions?: string[]; countIssue?: string;
}
export interface AuthoringTeachingBrief {
  version: 1;
  grounding: 'material-grounded' | 'instructor-brief';
  summary: string;
  materials: Array<{ id: string; name: string; format: 'pdf' | 'docx' | 'url' | 'text' | 'unknown';
    classification: 'lecture-notes' | 'slides' | 'worked-examples' | 'assessment' | 'reference-reading' | 'mixed' | 'unknown';
    basis: 'metadata' | 'text-excerpts' | 'uncertain'; readStatus: 'sampled' | 'not-read'; sourceCount: number; sourceIds: string[] }>;
  scope: { topics: string[]; exclusions: string[]; coverage: 'sampled' | 'instructor-brief' | 'not-read' };
  objectives: Array<{ id: string; text: string; sourceIds: string[]; grounding: 'material-grounded' | 'instructor-brief' }>;
  assumptions: Array<{ key: string; value: string; reason: string; provenance: 'default' | 'inferred' }>;
  visualSupport: 'text-only' | 'none';
}
export interface AuthoringWorkflow {
  target: 'objectives' | 'questions' | 'native' | 'plan';
  autoContinue: boolean;
}
export interface AuthoringTokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  reasoningTokens: number | null;
  cachedInputTokens: number | null;
  cacheWriteTokens: number | null;
  calls: number;
  reportedCalls: number;
  pendingCalls: number;
  unknownCalls: number;
  untrackedRuns?: number;
  status: 'complete' | 'partial' | 'unavailable' | 'pending';
  models: string[];
}
export interface AuthoringSession {
  mode?: AuthoringMode;
  queuedMessages?: AuthoringQueuedMessage[];
  teachingRequirements?: TeachingRequirements;
  teachingBrief?: AuthoringTeachingBrief | null;
  workflow?: AuthoringWorkflow | null;
  nativePlan?: { version: number; revision: number; status: 'awaiting_approval' | 'generating' | 'generated'; library: string; title: string; brief: string; materialIds: string[]; objectiveIds: string[];
    materialImage?: MaterialImageSelection & { materialName: string; sourceKind: 'pdf-page-render' | 'docx-embedded'; pageNumber?: number; docxImageIndex?: number };
  } | null;
  nativeGeneration?: { phase: string; failure?: { code: string; reason: string; message: string; issues: string[]; reviewSummary?: QuestionReviewSummary } | null } | null;
  operations?: AuthoringOperation[];
  id: string; title: string; courseId: string; quizId: string | null; materialIds: string[];
  instructions: string; autoApprove: boolean; revision: number; objectiveIds?: string[]; contextCourse?: boolean;
  status: 'exploring' | 'waiting_for_materials' | 'awaiting_requirements' | 'planning' | 'objectives_ready' | 'awaiting_approval' | 'generating' | 'ready' | 'working' | 'needs_attention' | 'cancelled';
  error: string; currentVersionId: string | null; candidateVersionId: string | null;
  messages: Array<{ id: string; role: 'user' | 'assistant'; text: string; clarification?: AuthoringClarification[]; suggestedMode?: 'build'; createdAt: string }>;
  versions: AuthoringVersion[]; assistant: StudioAssistantSession | null;
  taskSteps?: Array<{ name: string; createdAt: string }>;
  tokenUsage?: AuthoringTokenUsage;
  run: { id: string; status: string; checkpoint: string; steps?: Array<{ name: string; createdAt: string }>; tokenUsage?: AuthoringTokenUsage; error?: string; createdAt?: string; startedAt?: string; updatedAt?: string } | null; updatedAt: string;
}
export interface AuthoringContextSelection { courseId?: string | null; materialIds: string[]; objectiveIds?: string[]; contextCourse?: boolean }
export interface AuthoringContextCatalog {
  courses: Array<{ id: string; name: string; description: string }>;
  materials: Array<{ id: string; name: string; type: string; status: string; preview: string }>;
  objectives: Array<{ id: string; name: string; quizId: string; quizName: string; sourceReferences: SourceReference[] }>;
}
export const studioAuthoringApi = {
  context: (courseId?: string): Promise<ApiResponse<AuthoringContextCatalog>> => apiClient.get(`/h5p-editor/authoring/context${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ''}`),
  draftCourse: (): Promise<ApiResponse<{ courseId: string; name: string }>> => apiClient.post('/h5p-editor/authoring/draft-course', {}),
  eventsUrl: (id: string) => `${API_BASE}/api/create/h5p-editor/authoring/sessions/${encodeURIComponent(id)}/events`,
  list: (): Promise<ApiResponse<{ sessions: Array<Pick<AuthoringSession, 'id' | 'title' | 'status' | 'updatedAt'>> }>> =>
    apiClient.get('/h5p-editor/authoring/sessions'),
  get: (id: string): Promise<ApiResponse<{ session: AuthoringSession }>> => apiClient.get(`/h5p-editor/authoring/sessions/${encodeURIComponent(id)}`),
  create: (body: AuthoringContextSelection & { requestId: string; quizId?: string; instructions: string; autoApprove: boolean; mode?: AuthoringMode; templateContentId?: string }): Promise<ApiResponse<{ session: AuthoringSession }>> =>
    apiClient.post('/h5p-editor/authoring/sessions', body),
  command: (id: string, command: 'message' | 'save_objectives' | 'save_chapters' | 'approve' | 'retry' | 'accept' | 'reject' | 'restore', body: { requestId: string; revision: number; text?: string; clarificationAnswers?: AuthoringClarificationAnswers; objectives?: Array<{ id: string; text: string }>; assistantRevision?: number; versionId?: string; chapters?: Quiz['chapters']; planRevision?: number; context?: AuthoringContextSelection; delivery?: 'queue'; mode?: AuthoringMode }): Promise<ApiResponse<{ session: AuthoringSession }>> =>
    apiClient.post(`/h5p-editor/authoring/sessions/${encodeURIComponent(id)}/${command}`, body),
  cancel: (id: string, revision: number): Promise<ApiResponse<{ session: AuthoringSession }>> =>
    apiClient.post(`/h5p-editor/authoring/sessions/${encodeURIComponent(id)}/cancel`, { revision }),
};

export interface H5PDeviceProfile { camera: boolean; recording: boolean; popups: boolean }
export const h5pEditorApi = {
  getDeviceProfile: (contentId: string): Promise<ApiResponse<H5PDeviceProfile>> =>
    apiClient.get(`/h5p-editor/contents/${encodeURIComponent(contentId)}/device-profile`),
  suggestPrompt: (request: { messages: Array<{ role: 'user' | 'assistant'; content: string }>; kind: 'single' | 'collection'; layout: string; activityType: string; selectedQuestionTypes: string[]; evidenceSelected: boolean; quizId?: string; objectiveIds?: string[]; materialIds?: string[]; currentInstructions: string; generateNow: boolean }): Promise<ApiResponse<{ reply: string; nextStep: 'continue' | 'offer' | 'draft'; draft: string }>> =>
    apiClient.post('/h5p-editor/ai/brief', request),
  planActivity: (request: { library: string; kind: 'collection' | 'same-type' | 'mixed'; instructions: string; preferredQuestionType?: string; selectedQuestionTypes?: string[]; quizId?: string; objectiveIds?: string[]; materialIds?: string[] }): Promise<ApiResponse<{ plan: Array<{ questionType: string; count: number; title: string }> }>> =>
    apiClient.post('/h5p-editor/ai/plan', request),
  startGeneration: async (request: H5PStudioAIRequest & { requestId: string }): Promise<ApiResponse<{ job: StudioGenerationJob }>> =>
    apiClient.post('/h5p-editor/ai/jobs', request),
  getGeneration: async (requestId: string): Promise<ApiResponse<{ job: StudioGenerationJob; content: H5PStudioContent | null }>> =>
    apiClient.get(`/h5p-editor/ai/jobs/${encodeURIComponent(requestId)}`),
  getSourceStatus: async (contentId: string): Promise<ApiResponse<{ source: StudioSourceStatus }>> =>
    apiClient.get(`/h5p-editor/contents/${encodeURIComponent(contentId)}/source`),
  getActivityCatalog: async (): Promise<ApiResponse<{ types: H5PStudioActivityType[] }>> => {
    return await apiClient.get('/h5p-editor/ai/catalog');
  },

  generateActivity: async (request: H5PStudioAIRequest): Promise<ApiResponse<{ content: H5PStudioContent }>> => {
    return await apiClient.post('/h5p-editor/ai/generate', request);
  },
  prepareTemplate: async (library: string): Promise<ApiResponse<{ content: H5PStudioContent }>> => {
    return await apiClient.post('/h5p-editor/ai/template', { library });
  },
  listContents: async (scope?: { folderId?: string; quizId?: string }): Promise<ApiResponse<{ contents: H5PStudioContent[] }>> => {
    const query = new URLSearchParams();
    if (scope?.folderId) query.set('folderId', scope.folderId);
    if (scope?.quizId) query.set('quizId', scope.quizId);
    return await apiClient.get(`/h5p-editor/contents${query.size ? `?${query}` : ''}`);
  },

  getEditorModel: async (contentId: string): Promise<ApiResponse<{ model: Record<string, unknown> }>> => {
    return await apiClient.get(`/h5p-editor/editor-model/${encodeURIComponent(contentId)}`);
  },

  createContent: async (request: H5PStudioSaveRequest): Promise<ApiResponse<H5PStudioSaveResult>> => {
    return await apiClient.post('/h5p-editor/contents', request);
  },

  updateContent: async (contentId: string, request: H5PStudioSaveRequest): Promise<ApiResponse<H5PStudioSaveResult>> => {
    return await apiClient.patch(`/h5p-editor/contents/${encodeURIComponent(contentId)}`, request);
  },

  importContent: async (file: File): Promise<ApiResponse<{ content: H5PStudioContent }>> => {
    const formData = new FormData();
    formData.append('file', file);
    return await apiClient.upload('/h5p-editor/contents/import', formData);
  },

  createFromQuiz: async (quizId: string, forceNew = false): Promise<ApiResponse<{
    content: H5PStudioContent;
    reused: boolean;
    sourceOutdated: boolean;
  }>> => {
    return await apiClient.post(`/h5p-editor/contents/from-quiz/${encodeURIComponent(quizId)}`, { forceNew });
  },

  downloadContent: async (contentId: string): Promise<Blob> => {
    return await apiClient.getBlob(`/h5p-editor/contents/${encodeURIComponent(contentId)}/download`);
  },

  deleteContent: async (contentId: string): Promise<ApiResponse<{ contentId: string }>> => {
    return await apiClient.delete(`/h5p-editor/contents/${encodeURIComponent(contentId)}`);
  }
};

// Export API
export const exportApi = {
  exportToH5P: async (quizId: string, questionId?: string): Promise<ApiResponse<{ exportId: string; filename: string; downloadUrl: string }>> => {
    return await apiClient.post(`/export/h5p/${quizId}`, questionId ? { questionId } : undefined);
  },

  exportToPDF: async (quizId: string, type: 'questions' | 'answers' | 'combined'): Promise<ApiResponse<{ exportId: string; filename: string; downloadUrl: string }>> => {
    return await apiClient.post(`/export/pdf/${quizId}`, { type });
  },

  exportToMarkdown: async (quizId: string, type: 'questions' | 'answers' | 'combined'): Promise<ApiResponse<{ exportId: string; filename: string; downloadUrl: string }>> => {
    return await apiClient.post(`/export/markdown/${quizId}`, { type });
  },

  downloadExport: async (exportId: string): Promise<Blob> => {
    return await apiClient.getBlob(`/export/${exportId}/download`);
  }
};

// Canvas API
export interface CanvasImportResource {
  id: string;
  resourceType: 'file' | 'page';
  name: string;
  materialType?: 'pdf' | 'docx' | 'text' | null;
  size?: number;
  supported: boolean;
  reason?: string;
}
export interface CanvasImportResult {
  id: string;
  resourceType: 'file' | 'page';
  name: string;
  status: 'imported' | 'skipped' | 'failed';
  materialId?: string;
  message: string;
  code?: string;
}
export interface CanvasImportReport {
  results: CanvasImportResult[];
  summary: { imported: number; skipped: number; failed: number };
}
export const canvasApi = {
  getImportCourses: async (folderId: string): Promise<ApiResponse<{ courses: Array<{ id: string; name: string; courseCode: string }> }>> => {
    return await apiClient.get(`/canvas/material-import/courses?folderId=${encodeURIComponent(folderId)}`);
  },
  getImportMaterials: async (folderId: string, courseId: string): Promise<ApiResponse<{
    resources: CanvasImportResource[]; warnings: Array<{ resourceType: string; code: string; message: string }>;
    batchLimit: number; maxFileBytes: number;
  }>> => {
    return await apiClient.get(`/canvas/material-import/courses/${encodeURIComponent(courseId)}/materials?folderId=${encodeURIComponent(folderId)}`);
  },
  importMaterials: async (folderId: string, courseId: string, resources: Array<Pick<CanvasImportResource, 'id' | 'resourceType'>>): Promise<ApiResponse<CanvasImportReport>> => {
    return await apiClient.post(`/canvas/material-import/courses/${encodeURIComponent(courseId)}/materials`, { folderId, resources });
  },
  getConfig: async (): Promise<ApiResponse<{ enabled: boolean; canvasBaseUrl: string | null; ltiConfigured: boolean }>> => {
    return await apiClient.get('/canvas/config');
  },

  getAuthStatus: async (): Promise<ApiResponse<{ connected: boolean }>> => {
    return await apiClient.get('/canvas/auth/status');
  },

  getConnectUrl: async (): Promise<ApiResponse<{ authUrl: string }>> => {
    return await apiClient.get('/canvas/auth/connect');
  },

  disconnect: async (): Promise<ApiResponse> => {
    return await apiClient.delete('/canvas/auth/disconnect');
  },

  getCourses: async (): Promise<ApiResponse<{ courses: Array<{ id: string; name: string; courseCode: string; term?: string }> }>> => {
    return await apiClient.get('/canvas/courses');
  },

  getModules: async (courseId: string): Promise<ApiResponse<{ modules: Array<{ id: string; name: string; position: number; itemCount: number }> }>> => {
    return await apiClient.get(`/canvas/courses/${courseId}/modules`);
  },

  exportToCanvas: async (quizId: string, courseId: string, moduleId: string): Promise<ApiResponse<{ moduleItemId: string; lumiContentId: string | null; quizName: string; canvasUrl: string }>> => {
    return await apiClient.post(`/canvas/export/${quizId}`, { courseId, moduleId });
  },

  createModule: async (courseId: string, name: string): Promise<ApiResponse<{ module: { id: string; name: string; position: number; itemCount: number } }>> => {
    return await apiClient.post(`/canvas/courses/${courseId}/modules`, { name });
  }
};

// Admin API
export interface AdminUserIdentity {
  _id: string;
  cwlId: string;
  cwlUsername?: string | null;
  displayName?: string | null;
  email?: string | null;
}

export interface AdminGuideInteraction {
  _id: string;
  user?: AdminUserIdentity | null;
  question: string;
  answer: string;
  context?: { route?: string; pageTitle?: string; activeTab?: string };
  sources?: Array<{ title?: string; section?: string; sourcePath?: string; navigationPath?: string }>;
  model?: string;
  fallback: boolean;
  status: 'processing' | 'completed' | 'failed';
  durationMs?: number;
  rating?: { value?: 'helpful' | 'not-helpful'; reasons?: string[]; comment?: string; ratedAt?: string };
  createdAt: string;
}

export interface AdminAuditEvent {
  _id: string;
  actor?: AdminUserIdentity | null;
  action: string;
  resourceType?: string;
  resourceId?: string;
  folder?: { _id: string; name: string };
  quiz?: { _id: string; name: string };
  status: 'success' | 'failed';
  requestId?: string;
  route?: string;
  method?: string;
  statusCode?: number;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface AdminCourseSummary {
  _id: string;
  name: string;
  stats?: { totalQuizzes?: number; totalQuestions?: number; totalMaterials?: number; lastActivity?: string };
  materials?: string[];
  quizzes?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminMaterialMetadata {
  _id: string;
  name: string;
  type?: Material['type'];
  fileSize?: number;
  processingStatus?: Material['processingStatus'];
  processingMetadata?: Material['processingMetadata'];
}

export interface AdminCourseDetail extends Omit<AdminCourseSummary, 'materials' | 'quizzes'> {
  instructor?: AdminUserIdentity | null;
  materials: AdminMaterialMetadata[];
  quizzes: Array<Pick<Quiz, '_id' | 'name' | 'status' | 'questions' | 'learningObjectives'>>;
}

export interface AdminQuizDetail {
  _id: string;
  name: string;
  status?: string;
  settings?: { pedagogicalApproach?: string };
  materials: AdminMaterialMetadata[];
  learningObjectives: Array<Pick<LearningObjective, '_id' | 'text'> & {
    generationMetadata?: { subpoints?: string[] };
  }>;
  questions: Array<Pick<Question, '_id' | 'questionText' | 'type' | 'difficulty' | 'explanation' | 'reviewStatus'> & {
    content?: { front?: string; question?: string };
  }>;
  generationPlans: Array<Pick<GenerationPlan, '_id' | 'approach' | 'totalQuestions' | 'status'>>;
}

export const adminApi = {
  submitReport: async (type: string, description: string, email?: string): Promise<ApiResponse> => {
    return await apiClient.post('/admin/reports', { type, description, email });
  },

  getReports: async (status?: string): Promise<ApiResponse<{ reports: Array<{ _id: string; reporter: AdminUserIdentity | null; type: string; description: string; email: string; status: string; adminNotes: string; createdAt: string }> }>> => {
    const query = status ? `?status=${status}` : '';
    return await apiClient.get(`/admin/reports${query}`);
  },

  updateReport: async (id: string, status?: string, adminNotes?: string): Promise<ApiResponse> => {
    return await apiClient.put(`/admin/reports/${id}`, { status, adminNotes });
  },

  getStats: async (): Promise<ApiResponse<{
    platform: { totalUsers: number; totalFolders: number; totalQuizzes: number; totalQuestions: number; totalGuideInteractions: number; activeUsers30d: number; guideHelpful: number; guideNotHelpful: number; openReports: number };
    users: Array<AdminUserIdentity & { coursesCreated: number; quizzesGenerated: number; questionsCreated: number; lastLogin: string; joinedAt: string }>;
  }>> => {
    return await apiClient.get('/admin/stats');
  },

  getUsers: async (): Promise<ApiResponse<{ users: Array<AdminUserIdentity & { canUseEnvKey: boolean; stats?: Record<string, number | string>; lastLogin: string; createdAt: string }> }>> => {
    return await apiClient.get('/admin/users');
  },

  getGuideInsights: async (params: { rating?: string; status?: string; search?: string; limit?: number } = {}): Promise<ApiResponse<{
    interactions: AdminGuideInteraction[];
    total: number;
    summary: { total: number; helpful: number; notHelpful: number; fallback: number; failed: number; helpfulRate: number | null };
    commonQuestions: Array<{ question: string; count: number }>;
  }>> => {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== '').map(([key, value]) => [key, String(value)]));
    return await apiClient.get(`/admin/guide-insights${query.size ? `?${query}` : ''}`);
  },

  getActivity: async (params: { userId?: string; action?: string; status?: string; from?: string; to?: string; limit?: number } = {}): Promise<ApiResponse<{ events: AdminAuditEvent[]; actions: string[] }>> => {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== '').map(([key, value]) => [key, String(value)]));
    return await apiClient.get(`/admin/activity${query.size ? `?${query}` : ''}`);
  },

  getUserCourses: async (userId: string): Promise<ApiResponse<{ user: AdminUserIdentity; courses: AdminCourseSummary[] }>> => {
    return await apiClient.get(`/admin/users/${userId}/courses`);
  },

  getAdminCourse: async (courseId: string): Promise<ApiResponse<{ course: AdminCourseDetail }>> => {
    return await apiClient.get(`/admin/courses/${courseId}`);
  },

  getAdminQuiz: async (quizId: string): Promise<ApiResponse<{ quiz: AdminQuizDetail }>> => {
    return await apiClient.get(`/admin/quizzes/${quizId}`);
  },

  updateEnvKeyPermission: async (userId: string, canUseEnvKey: boolean): Promise<ApiResponse> => {
    return await apiClient.patch(`/admin/users/${userId}/env-key-permission`, { canUseEnvKey });
  },

  updateAllEnvKeyPermission: async (canUseEnvKey: boolean): Promise<ApiResponse> => {
    return await apiClient.patch('/admin/users/env-key-permission/all', { canUseEnvKey });
  }
};

// Search API
export interface SearchResult {
  type: 'material' | 'question' | 'learning-objective';
  id: string;
  title: string;
  snippet: string;
  courseName: string;
  courseId: string;
  quizName?: string;
  quizId?: string;
  navigationPath: string;
}

export const searchApi = {
  search: async (query: string): Promise<ApiResponse<{ results: SearchResult[]; counts: { materials: number; questions: number; objectives: number; total: number } }>> => {
    return await apiClient.get(`/search?q=${encodeURIComponent(query)}`);
  }
};

// API Key API
export interface ApiKey {
  _id: string;
  provider: string;
  label?: string;
  keyHint: string;
  modelName: string;
  isActive: boolean;
  lastUsedAt?: string;
  createdAt: string;
}

export const apiKeyApi = {
  getKeys: async (): Promise<ApiResponse<{ apiKeys: ApiKey[]; envKey: { provider: string; modelName: string; isEnvKey: boolean } | null }>> => {
    return await apiClient.get('/apiKey');
  },

  createKey: async (provider: string, key: string, modelName: string, label?: string): Promise<ApiResponse<{ apiKey: ApiKey }>> => {
    return await apiClient.post('/apiKey', { provider, key, modelName, label });
  },

  updateKey: async (id: string, updates: { label?: string; isActive?: boolean }): Promise<ApiResponse<{ apiKey: ApiKey }>> => {
    return await apiClient.patch(`/apiKey/${id}`, updates);
  },

  deleteKey: async (id: string): Promise<ApiResponse> => {
    return await apiClient.delete(`/apiKey/${id}`);
  },

  fetchModels: async (key: string): Promise<ApiResponse<{ provider: string; models: string[] }>> => {
    return await apiClient.post('/apiKey/models', { key });
  }
};

// Export the API client for other services
export { apiClient };

export interface OwnedImageDescriptionSlot {
  kind: 'alt' | 'title';
  label: string;
  text: string;
}

export interface OwnedArScavengerTextSlot { id: string; kind: 'introduction' | 'body' | 'outro'; label: string; text: string }

export interface OwnedMediaActivitySummary {
  id: string;
  title: string;
  library: string;
  cardCount: number;
  imageCount?: number;
  hotspotCount?: number;
  effectiveRequiredCount?: number;
  pairCount?: number;
  optionCount?: number;
  sentenceCount?: number;
  sequenceCount?: number;
  sceneCount?: number;
  audioCount?: number;
  videoCount?: number;
  textTrackCount?: number;
  slotCount?: number;
  markerCount?: number;
  modelCount?: number;
  patternCount?: number;
  textSlots?: OwnedArScavengerTextSlot[];
  descriptionSlots?: OwnedImageDescriptionSlot[];
  scoringMode?: 'source-native';
  hasSubmitScreen?: boolean;
  createdAt?: string;
  sourceTitle?: string;
}
export interface OwnedMediaTemplateSource { contentId: string; title: string; library: string; updatedAt: string }
export const ownedMediaTemplateApi = {
  list: async (quizId: string, type?: import('../constants/ownedMediaActivityTypes').OwnedMediaActivityType): Promise<OwnedMediaActivitySummary[]> => {
    const response = await apiClient.get<{ data: { templates: OwnedMediaActivitySummary[] } }>(`/quizzes/${quizId}/media-templates${type ? `?type=${type}` : ''}`);
    return response.data.templates;
  },
  sources: async (quizId: string, type?: import('../constants/ownedMediaActivityTypes').OwnedMediaActivityType): Promise<OwnedMediaTemplateSource[]> => {
    const response = await apiClient.get<{ data: { contents: OwnedMediaTemplateSource[] } }>(`/quizzes/${quizId}/media-template-sources${type ? `?type=${type}` : ''}`);
    return response.data.contents;
  },
  pin: async (quizId: string, contentId: string, requestId: string, type?: import('../constants/ownedMediaActivityTypes').OwnedMediaActivityType): Promise<OwnedMediaActivitySummary> => {
    const response = await apiClient.post<{ data: { template: OwnedMediaActivitySummary } }>(`/quizzes/${quizId}/media-templates/pin`, { contentId, requestId, ...(type && { type }) });
    return response.data.template;
  },
  activity: async (quizId: string, versionId: string): Promise<OwnedMediaActivitySummary> => {
    const response = await apiClient.get<{ data: { activity: OwnedMediaActivitySummary } }>(`/quizzes/${quizId}/media-activities/${versionId}`);
    return response.data.activity;
  }
};
