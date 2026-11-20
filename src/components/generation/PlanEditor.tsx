import { isOwnedMediaActivityType, ownedMediaActivityLabel, type OwnedMediaActivityType } from '../../constants/ownedMediaActivityTypes';
import { useState } from 'react';
import { Plus, Minus, X, Trash2 } from 'lucide-react';
import { PlanItem, LearningObjectiveData } from './generationTypes';
import OwnedMediaTemplatePicker from './OwnedMediaTemplatePicker';
import MaterialImagePicker from './MaterialImagePicker';
import {
  TargetFormat,
  UNAVAILABLE_QUESTION_TYPES,
  getFallbackQuestionType,
  getQuestionTypesForTarget
} from '../../constants/questionTypeCapabilities';

const DIFFICULTY_OPTIONS = [
  { value: 'easy', label: 'Easy' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'hard', label: 'Hard' }
] as const;

const BLOOM_LEVEL_OPTIONS = [
  { value: '', label: 'Not specified' },
  { value: 'remember', label: 'Remember' },
  { value: 'understand', label: 'Understand' },
  { value: 'apply', label: 'Apply' },
  { value: 'analyze', label: 'Analyze' },
  { value: 'evaluate', label: 'Evaluate' },
  { value: 'create', label: 'Create' }
] as const;

interface PlanEditorProps {
  planItems: PlanItem[];
  learningObjectives: LearningObjectiveData[];
  onPlanItemsChange: (items: PlanItem[]) => void;
  targetFormat: TargetFormat;
  readOnly?: boolean;
  quizId?: string;
  onTemplatePinningChange?: (rowId: string, pinning: boolean) => void;
  assignedMaterials?: string[];
  onMaterialImagePendingChange?: (rowId: string, pending: boolean) => void;
}

export default function PlanEditor({
  planItems,
  learningObjectives,
  onPlanItemsChange,
  targetFormat,
  readOnly = false,
  quizId,
  onTemplatePinningChange,
  assignedMaterials,
  onMaterialImagePendingChange
}: PlanEditorProps) {
  const [expandedSummary, setExpandedSummary] = useState(false);
  const questionTypes = getQuestionTypesForTarget(targetFormat);

  const handleAddRow = () => {
    const fallbackType = getFallbackQuestionType(targetFormat);
    const newItem: PlanItem = {
      id: crypto.randomUUID(),
      type: fallbackType,
      learningObjectiveId: learningObjectives[0]?._id || '',
      count: 1,
      difficulty: 'moderate',
      ...(fallbackType === 'multiple-choice' && { selectionMode: 'single' as const })
    };
    onPlanItemsChange([...planItems, newItem]);
  };

  const handleRemoveRow = (id: string) => {
    if (planItems.length <= 1) return;
    onPlanItemsChange(planItems.filter(item => item.id !== id));
  };

  const handleUpdateItem = (id: string, updates: Partial<PlanItem>) => {
    onPlanItemsChange(
      planItems.map(item =>
        item.id === id ? { ...item, ...updates } : item
      )
    );
  };

  const handleTypeChange = (id: string, newType: string) => {
    const updates: Partial<PlanItem> = { type: newType };
    if (newType !== planItems.find(item => item.id === id)?.type) {
      updates.nativeTemplateVersionId = undefined;
      updates.materialImage = undefined;
    }
    if (newType === 'multiple-choice') {
      updates.selectionMode = 'single';
    } else {
      updates.selectionMode = undefined;
    }
    if (newType === 'branching-scenario') {
      updates.count = 1;
      updates.branchingLayers = 2;
      updates.branchingChoices = 2;
    } else {
      updates.branchingLayers = undefined;
      updates.branchingChoices = undefined;
      updates.supportingLearningObjectiveIds = undefined;
    }
    if (newType === 'documentation-tool') {
      updates.count = 1;
    }
    handleUpdateItem(id, updates);
  };

  const handleCountChange = (id: string, delta: number) => {
    onPlanItemsChange(
      planItems.map(item => {
        if (item.id === id) {
          const newCount = Math.max(1, item.count + delta);
          return { ...item, count: newCount };
        }
        return item;
      })
    );
  };

  // Calculate summary stats
  const totalQuestions = planItems.reduce((sum, item) => sum + item.count, 0);

  const typeDistribution = planItems.reduce((acc, item) => {
    const typeName = questionTypes.find(t => t.value === item.type)?.label || item.type;
    acc[typeName] = (acc[typeName] || 0) + item.count;
    return acc;
  }, {} as Record<string, number>);

  const loDistribution = planItems.reduce((acc, item) => {
    const lo = learningObjectives.find(lo => lo._id === item.learningObjectiveId);
    const loLabel = lo ? `LO ${learningObjectives.indexOf(lo) + 1}` : 'No LO (custom prompt)';
    acc[loLabel] = (acc[loLabel] || 0) + item.count;
    return acc;
  }, {} as Record<string, number>);

  const difficultyDistribution = planItems.reduce((acc, item) => {
    const difficulty = item.difficulty || 'moderate';
    acc[difficulty] = (acc[difficulty] || 0) + item.count;
    return acc;
  }, {} as Record<string, number>);

  const bloomDistribution = planItems.reduce((acc, item) => {
    if (!item.bloomLevel) {
      return acc;
    }
    acc[item.bloomLevel] = (acc[item.bloomLevel] || 0) + item.count;
    return acc;
  }, {} as Record<string, number>);

  const truncateText = (text: string | undefined, maxLength: number) => {
    if (!text) return '';
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength) + '...';
  };

  const getLearningObjectiveLabel = (lo: LearningObjectiveData) => {
    const trimmedText = lo.text?.trim();
    return trimmedText
      ? `LO ${learningObjectives.indexOf(lo) + 1}: ${truncateText(trimmedText, 50)}`
      : `LO ${learningObjectives.indexOf(lo) + 1}: (loading objective text...)`;
  };

  return (
    <div className="plan-editor">
      <div className="plan-editor-header">
        <div>
          <h3>Question Plan</h3>
          <p className="plan-editor-subtitle">
            Specify the question types and learning objectives for your quiz
          </p>
        </div>
        {planItems.length > 0 && (
          <button type="button" className="btn btn-outline" disabled={readOnly} onClick={() => onPlanItemsChange([])}>
            <Trash2 size={16} aria-hidden="true" /> Clear all rows
          </button>
        )}
      </div>

      {(targetFormat === 'standalone' || targetFormat === 'mixed-activity') && UNAVAILABLE_QUESTION_TYPES['branching-scenario'] && (
        <p className="input-hint" role="note">{UNAVAILABLE_QUESTION_TYPES['branching-scenario']}</p>
      )}
      {targetFormat === 'standalone' && (
        <p className="input-hint" role="note">Each Standalone activity can be exported as its own H5P file. Add rows to plan different activities.</p>
      )}
      <div className="plan-editor-table">
        <div className="plan-editor-table-header">
          <div className="plan-col-type">Question Type</div>
          <div className="plan-col-lo">Learning Objective</div>
          <div className="plan-col-count">Count</div>
          <div className="plan-col-actions">Actions</div>
        </div>

        <div className="plan-editor-rows">
          {planItems.length === 0 && <p className="plan-editor-empty">No rows in this plan.</p>}
          {planItems.map((item) => {
            const lo = learningObjectives.find(lo => lo._id === item.learningObjectiveId);
            const showCustomPrompt = !item.learningObjectiveId || item.type === 'documentation-tool';
            const customPromptRequired = !item.learningObjectiveId;
            const customPromptError = customPromptRequired && !item.customPrompt?.trim();

            return (
              <div key={item.id} className="plan-editor-row" style={{ flexWrap: 'wrap' }}>
                <div className="plan-col-type">
                  <select
                    value={item.type}
                    onChange={(e) => handleTypeChange(item.id, e.target.value)}
                    disabled={readOnly}
                    className="plan-select"
                  >
                    {questionTypes.map((type, typeIndex) => (
                      <option key={`${type.value}-${typeIndex}`} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                  {item.type === 'arithmetic-quiz' && <p className="input-hint">Each item is one random practice quiz. Specify its mode and maximum problems in the instructions; review the generated settings before playing.</p>}
                  {item.type === 'course-presentation' && <p className="input-hint">Each item is one reading presentation with 1–8 text slides, without graded questions.</p>}
                  {item.type === 'iframe-embed' && <p className="input-hint">Each item is one complete ungraded embedded reading of up to 6,000 text characters. CREATE saves a local text document; no website, media template or answer key is required.</p>}
                  {item.type === 'audio-recorder' && <p className="input-hint">Each item is one recording activity. AI writes the recording prompt; learners use a microphone to record, listen and download their audio. There is no automatic transcription or grading.</p>}
                  {item.type === 'drag-and-drop' && <p className="input-hint">Each item is one text drag activity with 2–6 pairs. AI creates draggable text, target labels, explanations and optional hints; no image is required. Check the pair mappings in Review and play the native interaction in Preview.</p>}
                  {isOwnedMediaActivityType(item.type) && <p className="input-hint">{item.type === 'ar-scavenger' ? 'Each item adapts all enabled existing introduction/outro and marker AdvancedText reading in one saved AR Scavenger. Choose its owned template below; markers, models, media, child questions, answers and scoring remain protected.' : item.type === 'collage' || item.type === 'image-slider' ? 'Each item revises only existing alternative text and nonempty hover text in one saved image resource while preserving teacher meaning and images. Choose its media template below.' : item.type === 'interactive-video' ? 'Each item adapts the existing reading text in one saved Interactive Video. Choose its video template below and check native questions and submission in Preview.' : item.type === 'virtual-tour' ? 'Each item adapts the existing scene descriptions and AdvancedText reading bodies in one saved Virtual Tour. Choose its media template below.' : item.type === 'find-multiple-hotspots' ? 'Each item adapts only the existing task instructions for one saved multiple-hotspot activity. Choose its media template below.' : item.type === 'image-sequencing' ? 'Each item adapts only the task instructions for one saved image-ordering activity. Choose its media template below.' : item.type === 'audio-dictation' ? 'Each item adapts only the existing listening instructions for one saved Dictation activity. Choose its audio template below.' : item.type === 'multimedia-choice' ? 'Each item adapts only the existing question body for one saved image-choice activity. Choose its media template below.' : item.type === 'find-the-hotspot' ? 'Each item adapts only the existing task instructions for one saved visual hotspot question. Choose its media template below.' : item.type === 'image-pair' ? 'Each item adapts only the task instructions for one saved image-pairing game. Choose its media template below.' : item.type === 'image-juxtaposition' ? 'Each item adapts only the reading description for one saved two-image comparison. Choose its media template below.' : item.type === 'image-hotspots' ? 'Each item adapts the popup reading text for one saved hotspot image. Choose its media template below.' : item.type === 'agamotto' ? 'Each item adapts the reading text for one saved image sequence. Choose its media template below.' : 'Each item adapts one saved image-card game. Choose its media template below.'}</p>}
                  {item.type === 'multiple-choice' && (
                    <div style={{ marginTop: 8 }}>
                      <label style={{ display: 'block', fontSize: '0.75rem', opacity: 0.7, marginBottom: 4 }}>
                        Answer Mode
                      </label>
                      <select
                        value={item.selectionMode || 'single'}
                        onChange={(e) => handleUpdateItem(item.id, { selectionMode: e.target.value as 'single' | 'multiple',
                          ...(e.target.value === 'multiple' && { materialImage: undefined }) })}
                        disabled={readOnly}
                        className="plan-select"
                      >
                        <option value="single">Single answer</option>
                        <option value="multiple">Multiple answers</option>
                      </select>
                    </div>
                  )}
                </div>

                <div className="plan-col-lo">
                  <select
                    value={item.learningObjectiveId}
                    onChange={(e) => handleUpdateItem(item.id, { learningObjectiveId: e.target.value })}
                    disabled={readOnly}
                    className="plan-select"
                    title={lo?.text}
                  >
                    <option value="">— No Learning Objective —</option>
                    {learningObjectives.map((lo, objectiveIndex) => (
                      <option key={`${lo._id || 'objective'}-${lo.order}-${objectiveIndex}`} value={lo._id}>
                        {getLearningObjectiveLabel(lo)}
                      </option>
                    ))}
                  </select>
                  {item.type === 'find-the-words' && (
                    <p className="input-hint">Find the Words practices recognizing key terms. Choose a vocabulary objective. For a goal that asks learners to explain, calculate, or compare, choose a question type that lets them do that.</p>
                  )}
                  {item.type === 'branching-scenario' && learningObjectives.length > 1 && (
                    <div className="plan-branching-objectives" style={{ marginTop: 8 }}>
                      <span className="input-hint">Also cover in this one scenario (optional)</span>
                      {learningObjectives.filter(objective => objective._id !== item.learningObjectiveId).map(objective => (
                        <label key={objective._id} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', marginTop: 4 }}>
                          <input
                            type="checkbox"
                            checked={item.supportingLearningObjectiveIds?.includes(objective._id) || false}
                            disabled={readOnly}
                            onChange={event => {
                              const selected = item.supportingLearningObjectiveIds || [];
                              handleUpdateItem(item.id, { supportingLearningObjectiveIds: event.target.checked
                                ? [...selected, objective._id]
                                : selected.filter(id => id !== objective._id) });
                            }}
                          />
                          <span>{getLearningObjectiveLabel(objective)}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <div className="plan-col-count">
                  {item.type === 'branching-scenario' ? (
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                        <span style={{ fontSize: '0.7rem', opacity: 0.6 }}>Layers</span>
                        <select
                          className="plan-select"
                          style={{ width: 56 }}
                          value={item.branchingLayers ?? 2}
                          onChange={(e) => handleUpdateItem(item.id, { branchingLayers: Number(e.target.value) })}
                          disabled={readOnly}
                        >
                          {[2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                        <span style={{ fontSize: '0.7rem', opacity: 0.6 }}>Choices</span>
                        <select
                          className="plan-select"
                          style={{ width: 56 }}
                          value={item.branchingChoices ?? 2}
                          onChange={(e) => handleUpdateItem(item.id, { branchingChoices: Number(e.target.value) })}
                          disabled={readOnly}
                        >
                          {[2, 3].map(n => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </div>
                      <span className="input-hint" style={{ flexBasis: '100%' }}>Minimum choices per decision. Final decisions may use more source options, up to six.</span>
                    </div>
                  ) : (
                    <div className="count-stepper">
                      <button
                        onClick={() => handleCountChange(item.id, -1)}
                        disabled={readOnly || item.count <= 1 || (planItems.length === 1 && item.count <= 1)}
                        className="count-btn"
                        aria-label="Decrease count"
                        title={planItems.length === 1 && item.count <= 1 ? "Cannot reduce below 1 when only one item" : "Decrease count"}
                      >
                        <Minus size={16} />
                      </button>
                      <input
                        type="number"
                        min="1"
                        value={item.count}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          if (!isNaN(val) && val >= 1) {
                            handleUpdateItem(item.id, { count: val });
                          }
                        }}
                        disabled={readOnly}
                        className="count-input"
                      />
                      <button
                        onClick={() => handleCountChange(item.id, 1)}
                        disabled={readOnly}
                        className="count-btn"
                        aria-label="Increase count"
                        title="Increase count"
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  )}
                </div>

                <div className="plan-col-actions">
                  <button
                    onClick={() => handleRemoveRow(item.id)}
                    disabled={readOnly || planItems.length <= 1}
                    className="remove-btn"
                    aria-label="Remove row"
                    title="Remove this row"
                  >
                    <X size={18} />
                  </button>
                </div>

                {item.type === 'timeline' && <p className="input-hint" style={{ gridColumn: '1 / -1' }}>
                  Timeline needs source material that explicitly dates events related to this topic. A course term or slide footer does not date an event. Use Focus Area to point to a dated case in the material.
                </p>}
                {item.type === 'multiple-choice' && item.selectionMode !== 'multiple' && <div style={{ width: '100%', flexBasis: '100%' }}>{quizId
                  ? <MaterialImagePicker quizId={quizId} materialIds={assignedMaterials} value={item.materialImage}
                    onChange={materialImage => handleUpdateItem(item.id, { materialImage })} readOnly={readOnly}
                    onSelectionPendingChange={pending => onMaterialImagePendingChange?.(item.id, pending)} />
                  : <p className="input-hint">Open a learning object to choose an image from its uploaded materials.</p>}</div>}
                {isOwnedMediaActivityType(item.type) && <div style={{ width: '100%', flexBasis: '100%' }}>{quizId
                  ? <OwnedMediaTemplatePicker type={item.type as OwnedMediaActivityType} quizId={quizId} value={item.nativeTemplateVersionId} onChange={nativeTemplateVersionId => handleUpdateItem(item.id, { nativeTemplateVersionId })} readOnly={readOnly} onPinningChange={pinning => onTemplatePinningChange?.(item.id, pinning)} />
                  : <p className="input-hint">Open a learning object to choose a saved {ownedMediaActivityLabel(item.type as OwnedMediaActivityType)} media template.</p>}</div>}
                {showCustomPrompt && (
                  <div className={`plan-custom-prompt${item.type === 'documentation-tool' ? ' plan-custom-prompt-documentation' : ''}`}>
                    <textarea
                      className="plan-select"
                      style={{ borderColor: customPromptError ? 'var(--color-destructive)' : undefined }}
                      value={item.customPrompt || ''}
                      onChange={(e) => handleUpdateItem(item.id, { customPrompt: e.target.value })}
                      disabled={readOnly}
                      placeholder={
                        item.type === 'documentation-tool'
                          ? 'Describe the documentation tool topic and purpose (e.g. "Reflective journal for a clinical ethics case study")…'
                          : customPromptRequired
                            ? 'Required: describe what to generate (used as primary context instead of a learning objective)…'
                            : 'Optional: additional context or instructions for the AI…'
                      }
                    />
                    {customPromptError && (
                      <small style={{ color: 'var(--color-destructive)', fontSize: '0.75rem' }}>
                        Custom prompt is required when no learning objective is selected.
                      </small>
                    )}
                  </div>
                )}

                <details className="plan-row-details">
                  <summary>Blueprint details</summary>
                  <div className="plan-row-details-grid">
                    <label className="plan-field">
                      <span>Difficulty</span>
                      <select
                        value={item.difficulty || 'moderate'}
                        onChange={(e) => handleUpdateItem(item.id, { difficulty: e.target.value as PlanItem['difficulty'] })}
                        disabled={readOnly}
                        className="plan-select"
                      >
                        {DIFFICULTY_OPTIONS.map((option, optionIndex) => (
                          <option key={`${option.value}-${optionIndex}`} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="plan-field">
                      <span>Bloom Level</span>
                      <select
                        value={item.bloomLevel || ''}
                        onChange={(e) => handleUpdateItem(item.id, { bloomLevel: (e.target.value || undefined) as PlanItem['bloomLevel'] })}
                        disabled={readOnly}
                        className="plan-select"
                      >
                        {BLOOM_LEVEL_OPTIONS.map((option, optionIndex) => (
                          <option key={`${option.value || 'unspecified'}-${optionIndex}`} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="plan-field plan-field-wide">
                      <span>Focus Area</span>
                      <input
                        value={item.focusArea || ''}
                        onChange={(e) => handleUpdateItem(item.id, { focusArea: e.target.value })}
                        maxLength={300}
                        disabled={readOnly}
                        className="plan-select"
                        placeholder="Specific concept, skill, misconception, or scenario"
                      />
                    </label>

                    <label className="plan-field plan-field-full">
                      <span>Rationale</span>
                      <textarea
                        value={item.rationale || ''}
                        onChange={(e) => handleUpdateItem(item.id, { rationale: e.target.value })}
                        maxLength={1000}
                        disabled={readOnly}
                        className="plan-select"
                        placeholder="Why this row belongs in the quiz blueprint"
                      />
                    </label>
                  </div>
                </details>
              </div>
            );
          })}
        </div>

        {!readOnly && (
          <div className="plan-editor-add-row">
            <button type="button" onClick={handleAddRow} className="add-row-btn">
              <Plus size={16} />
              Add Row
            </button>
          </div>
        )}
      </div>

      <div className="plan-summary">
        <div className="plan-summary-header">
          <h4>Plan Summary</h4>
          <button
            className="toggle-summary-btn"
            onClick={() => setExpandedSummary(!expandedSummary)}
          >
            {expandedSummary ? 'Hide Details' : 'Show Details'}
          </button>
        </div>

        <div className="plan-summary-total">
          <strong>Total Questions:</strong> {totalQuestions}
        </div>

        {expandedSummary && (
          <>
            <div className="plan-summary-section">
              <strong>By Question Type:</strong>
              <div className="plan-summary-items">
                {Object.entries(typeDistribution).map(([type, count]) => (
                  <div key={type} className="plan-summary-item">
                    <span className="plan-summary-label">{type}:</span>
                    <span className="plan-summary-value">{count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="plan-summary-section">
              <strong>By Learning Objective:</strong>
              <div className="plan-summary-items">
                {Object.entries(loDistribution).map(([lo, count]) => (
                  <div key={lo} className="plan-summary-item">
                    <span className="plan-summary-label">{lo}:</span>
                    <span className="plan-summary-value">{count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="plan-summary-section">
              <strong>By Difficulty:</strong>
              <div className="plan-summary-items">
                {Object.entries(difficultyDistribution).map(([difficulty, count]) => (
                  <div key={difficulty} className="plan-summary-item">
                    <span className="plan-summary-label">{difficulty}:</span>
                    <span className="plan-summary-value">{count}</span>
                  </div>
                ))}
              </div>
            </div>

            {Object.keys(bloomDistribution).length > 0 && (
              <div className="plan-summary-section">
                <strong>By Bloom Level:</strong>
                <div className="plan-summary-items">
                  {Object.entries(bloomDistribution).map(([bloomLevel, count]) => (
                    <div key={bloomLevel} className="plan-summary-item">
                      <span className="plan-summary-label">{bloomLevel}:</span>
                      <span className="plan-summary-value">{count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
