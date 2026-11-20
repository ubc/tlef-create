import { isIFrameReadingActivity } from './IFrameReadingFields';
import { isOwnedMediaActivityType, ownedMediaActivityTextError, type OwnedMediaActivityType } from '../../constants/ownedMediaActivityTypes';
import { lazy, Suspense, useState } from 'react';
import { Edit, Trash2, Plus, EyeOff, Save, RotateCcw, Share2, X, ArrowUp, ArrowDown } from 'lucide-react';
import { ExtendedQuestion } from './reviewTypes';
import { useQuestionEditHandlers } from './useQuestionEditHandlers';
import BranchingScenarioTreeView from './BranchingScenarioTreeView';
import SourceReferencePreviewModal from '../SourceReferencePreviewModal';
import FeatureCoachmark from '../onboarding/FeatureCoachmark';
import { CoverageMap, SourceReference } from '../../services/api';
import { QUESTION_TYPES } from '../../constants/questionTypeCapabilities';
import { isTextActivity, TextActivityContent, TextActivityFields, textActivityError } from './TextActivityFields';
import { isSpeechActivity } from './SpeechActivityFields';
import { isTextDataActivity } from './TextDataActivityFields';
import { isPracticePresentationActivity } from './PracticePresentationFields';
import { isAudioRecordingActivity } from './AudioRecordingFields';
import { isTextDragDropActivity } from './TextDragDropFields';
import MemoryGameContent from './MemoryGameContent';
import { AudioNarrationFields } from './AudioNarrationFields';
import { audioNarrationEditError, isAudioNarrationActivity } from './audioNarrationReview';

const KnowledgeGraph = lazy(() => import('../KnowledgeGraph'));

interface QuestionCardProps {
  question: ExtendedQuestion;
  index: number;
  handlers: ReturnType<typeof useQuestionEditHandlers>;
  onToggleEdit: (questionId: string) => void;
  onSave: (questionId: string) => void;
  onDelete: (questionId: string) => void;
  onRegenerate: (questionId: string) => void;
  onMove?: (questionId: string, direction: -1 | 1) => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  reorderDisabledReason?: string;
  actionsDisabled?: boolean;
  evidenceMapOpen: boolean;
  coverageMap: CoverageMap | null;
  coverageLoading: boolean;
  coverageError: string | null;
  onToggleEvidenceMap: (questionId: string) => void;
  showEvidenceTutorial?: boolean;
  onEvidenceTutorialComplete?: () => void;
  onSkipTutorials?: () => void;
}

const QuestionCard = ({
  question,
  index,
  handlers,
  onToggleEdit,
  onSave,
  onDelete,
  onRegenerate,
  onMove,
  canMoveUp = false,
  canMoveDown = false,
  reorderDisabledReason,
  actionsDisabled = false,
  evidenceMapOpen,
  coverageMap,
  coverageLoading,
  coverageError,
  onToggleEvidenceMap,
  showEvidenceTutorial = false,
  onEvidenceTutorialComplete,
  onSkipTutorials
}: QuestionCardProps) => {
  const [previewReference, setPreviewReference] = useState<SourceReference | null>(null);
  const {
    updateQuestion, updateMultipleChoiceOption, updateMultipleChoiceCorrect,
    toggleMultipleChoiceCorrect, updateMultipleChoiceSelectionMode, updateMultipleChoiceFeedback,
    addMultipleChoiceOption, removeMultipleChoiceOption, updateTrueFalseAnswer,
    updateMatchingLeftItem, updateMatchingRightItem, addMatchingLeftItem,
    addMatchingRightItem, removeMatchingLeftItem, removeMatchingRightItem,
    updateMatchingPair, addMatchingPair, removeMatchingPair,
    updateOrderingItem, addOrderingItem, removeOrderingItem, moveOrderingItem,
    updateClozeText, addClozeBlank, removeClozeBlank, updateClozeBlankOption,
    addClozeBlankOption, removeClozeBlankOption, updateClozeCorrectAnswer,
    updateKeyPoint, addKeyPoint, removeKeyPoint,
  } = handlers;

  const multipleChoiceSelectionMode = question.content?.selectionMode === 'multiple'
    || (question.content?.options?.filter(option => option.isCorrect).length || 0) > 1
    ? 'multiple'
    : 'single';
  const sourceReferences = question.generationMetadata?.sourceReferences || [];
  const primaryReference = sourceReferences[0];
  const hasBlueprintMetadata = !!(
    question.generationMetadata?.focusArea ||
    question.generationMetadata?.bloomLevel ||
    question.generationMetadata?.pedagogicalIntent ||
    question.generationMetadata?.planRationale
  );

  return (
    <div id={`question-${question._id}`} className="question-item">
      <div className="question-header">
        <div className="question-meta">
          <span className="question-number">Q{index + 1}</span>
          <span className="question-type">{QUESTION_TYPES.find(type => type.value === question.type)?.label || question.type.replaceAll('-', ' ')}</span>
          <span className="question-difficulty">{question.difficulty}</span>
          <span className="question-lo">Order {question.order + 1}</span>
          {question.generationMetadata?.qualityReview === 'ai-review-skipped' && <span className="question-lo">AI review skipped</span>}
          {question.generationMetadata?.qualityReview === 'ai-review-flagged' && <span className="question-lo question-review-flag">Needs your review</span>}
        </div>
        <div className="question-actions">
          {onMove && (
            <>
              <button type="button" className="btn btn-ghost btn-sm"
                aria-label={`Move question ${index + 1} up`}
                title={reorderDisabledReason || 'Move question up (saved automatically)'}
                disabled={!canMoveUp} onClick={() => onMove(question._id, -1)}>
                <ArrowUp size={14} />
              </button>
              <button type="button" className="btn btn-ghost btn-sm"
                aria-label={`Move question ${index + 1} down`}
                title={reorderDisabledReason || 'Move question down (saved automatically)'}
                disabled={!canMoveDown} onClick={() => onMove(question._id, 1)}>
                <ArrowDown size={14} />
              </button>
            </>
          )}
          <FeatureCoachmark
            isOpen={showEvidenceTutorial}
            title="See why this question was generated"
            description="Open the evidence map to trace this question to its learning objective, covered subpoint, and exact source material. Select evidence nodes to preview the citation."
            eyebrow="New: Knowledge Map"
            primaryLabel="Show evidence map"
            placement="bottom-end"
            onPrimary={() => {
              onEvidenceTutorialComplete?.();
              if (!evidenceMapOpen) onToggleEvidenceMap(question._id);
            }}
            onDismiss={() => onEvidenceTutorialComplete?.()}
            onSkip={() => onSkipTutorials?.()}
          >
            <button
              className={`btn btn-ghost btn-sm${evidenceMapOpen ? ' is-active' : ''}`}
              onClick={() => {
                onEvidenceTutorialComplete?.();
                onToggleEvidenceMap(question._id);
              }}
              title={evidenceMapOpen ? 'Hide question evidence map' : 'Show why this question was generated'}
              aria-expanded={evidenceMapOpen}
            >
              <Share2 size={14} />
            </button>
          </FeatureCoachmark>
          <button className="btn btn-ghost btn-sm" disabled={actionsDisabled || !!question.content?.materialImage} onClick={() => onRegenerate(question._id)} title={question.content?.materialImage ? "Generate a new visual question from the Blueprint to change the image and answer together" : "Regenerate question with custom prompt"}>
            <RotateCcw size={14} />
          </button>
          <button className="btn btn-ghost btn-sm" disabled={actionsDisabled || !!question.content?.materialImage} onClick={() => onToggleEdit(question._id)} title={question.content?.materialImage ? "Visual questions keep their reviewed image and answer together; generate a new question from the Blueprint" : question.isEditing ? 'Cancel edit' : 'Edit question'}>
            {question.isEditing ? <EyeOff size={14} /> : <Edit size={14} />}
          </button>
          <button className="btn btn-ghost btn-sm text-destructive" disabled={actionsDisabled} onClick={() => onDelete(question._id)} title="Delete question">
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {question.generationMetadata?.qualityReview === 'ai-review-flagged' && !!question.generationMetadata.reviewFlags?.issues?.length && (
        <details className="question-review-notes">
          <summary>The AI check had doubts about this question. Review it before use.</summary>
          <ul>{question.generationMetadata.reviewFlags.issues.map((issue, i) => <li key={i}>{issue}</li>)}</ul>
          <p>Edit or regenerate it if you agree. AI notes can be wrong.</p>
        </details>
      )}

      {primaryReference && (
        <div className="question-source-references">
          {hasBlueprintMetadata && (
            <div className="question-blueprint-metadata">
              {question.generationMetadata?.focusArea && (
                <span><strong>Focus:</strong> {question.generationMetadata.focusArea}</span>
              )}
              {question.generationMetadata?.bloomLevel && (
                <span><strong>Bloom:</strong> {question.generationMetadata.bloomLevel}</span>
              )}
              {question.generationMetadata?.pedagogicalIntent && (
                <span><strong>Intent:</strong> {question.generationMetadata.pedagogicalIntent}</span>
              )}
            </div>
          )}
          <button
            type="button"
            className="source-reference-summary source-reference-button"
            onClick={() => setPreviewReference(primaryReference)}
          >
            <span className="source-reference-label">Based on</span>
            <strong>{primaryReference.materialName || primaryReference.sourceFile || 'Course material'}</strong>
            {typeof primaryReference.pageNumber === 'number' ? (
              <span className="source-reference-chip">Page {primaryReference.pageNumber}</span>
            ) : typeof primaryReference.chunkIndex === 'number' ? (
              <span className="source-reference-chip">Chunk {primaryReference.chunkIndex + 1}</span>
            ) : null}
          </button>
          {primaryReference.excerpt && (
            <div className="source-reference-excerpt">
              <strong>Evidence:</strong> {primaryReference.excerpt}
            </div>
          )}
          {question.generationMetadata?.planRationale && (
            <div className="source-reference-excerpt">
              <strong>Why generated:</strong> {question.generationMetadata.planRationale}
            </div>
          )}
          {sourceReferences.length > 1 && (
            <details className="source-reference-details">
              <summary>Show {sourceReferences.length - 1} more source reference{sourceReferences.length > 2 ? 's' : ''}</summary>
              {sourceReferences.slice(1).map((reference, refIndex) => (
                <button
                  type="button"
                  key={`${reference.materialId || reference.materialName || 'source'}-${refIndex}`}
                  className="source-reference-extra source-reference-extra-button"
                  onClick={() => setPreviewReference(reference)}
                >
                  <div>
                    <strong>{reference.materialName || reference.sourceFile || 'Course material'}</strong>
                    {typeof reference.pageNumber === 'number'
                      ? ` · Page ${reference.pageNumber}`
                      : typeof reference.chunkIndex === 'number'
                        ? ` · Chunk ${reference.chunkIndex + 1}`
                        : ''}
                  </div>
                  {reference.excerpt && <p>{reference.excerpt}</p>}
                </button>
              ))}
            </details>
          )}
        </div>
      )}

      {!primaryReference && hasBlueprintMetadata && (
        <div className="question-source-references">
          <div className="question-blueprint-metadata">
            {question.generationMetadata?.focusArea && (
              <span><strong>Focus:</strong> {question.generationMetadata.focusArea}</span>
            )}
            {question.generationMetadata?.bloomLevel && (
              <span><strong>Bloom:</strong> {question.generationMetadata.bloomLevel}</span>
            )}
            {question.generationMetadata?.pedagogicalIntent && (
              <span><strong>Intent:</strong> {question.generationMetadata.pedagogicalIntent}</span>
            )}
          </div>
          {question.generationMetadata?.planRationale && (
            <div className="source-reference-excerpt">
              <strong>Why generated:</strong> {question.generationMetadata.planRationale}
            </div>
          )}
        </div>
      )}

      {evidenceMapOpen && (
        <section className="question-evidence-map" aria-label={`Evidence map for question ${index + 1}`}>
          <div className="question-evidence-map-header">
            <div>
              <span>Question evidence</span>
              <h4>Why this question?</h4>
              <p>Trace this question to its learning objective, focus points, and cited material.</p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onToggleEvidenceMap(question._id)}
              aria-label="Close question evidence map"
            >
              <X size={16} />
            </button>
          </div>
          {coverageLoading && <div className="question-evidence-map-status">Building the evidence map...</div>}
          {coverageError && <div className="question-evidence-map-status is-error">{coverageError}</div>}
          {!coverageLoading && !coverageError && coverageMap && (
            <Suspense fallback={<div className="question-evidence-map-status">Loading graph...</div>}>
              <KnowledgeGraph coverageMap={coverageMap} focusQuestionId={question._id} compact />
            </Suspense>
          )}
        </section>
      )}

      {question.content?.materialImage && <p className="input-hint">This visual question keeps its reviewed image, options and answer together. To change them, generate a new question from the Blueprint with a material image.</p>}
      {question.isEditing && !question.content?.materialImage ? (
        <div className="question-edit">
          <div className="edit-field">
            <label>{question.type === 'flashcard' ? 'Front side:' : 'Question:'}</label>
            <textarea
              className="textarea"
              maxLength={isIFrameReadingActivity(question.type) || isAudioNarrationActivity(question.type) || isOwnedMediaActivityType(question.type) || isSpeechActivity(question.type) || isTextDataActivity(question.type) || isPracticePresentationActivity(question.type) || isAudioRecordingActivity(question.type) || isTextDragDropActivity(question.type) ? 2000 : undefined}
              value={question.type === 'flashcard' ? (question.content?.front || question.questionText) : question.questionText}
              onChange={(e) => {
                if (question.type === 'flashcard') {
                  updateQuestion(question._id, 'content', { ...question.content, front: e.target.value });
                } else {
                  updateQuestion(question._id, 'questionText', e.target.value);
                }
              }}
              rows={3}
              placeholder={question.type === 'flashcard' ? 'Enter the question/front side content...' : 'Enter your question...'}
            />
          </div>

          {isAudioNarrationActivity(question.type) ? <AudioNarrationFields content={question.content} isEditing onRegenerate={actionsDisabled ? undefined : () => onRegenerate(question._id)} /> : isOwnedMediaActivityType(question.type) ? <MemoryGameContent type={question.type as OwnedMediaActivityType} quizId={question.quiz} versionId={question.content?.nativeActivityVersionId} /> : isTextActivity(question.type) ? (
            <TextActivityFields type={question.type} content={question.content || {}} onChange={content => {
              updateQuestion(question._id, 'content', content);
            }} />
          ) : question.type === 'multiple-choice' && question.content?.options ? (
            <div className="edit-field">
              <label>Answer Options:</label>
              <div style={{ display: 'flex', gap: '16px', alignItems: 'center', marginBottom: '12px' }}>
                <label style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input
                    type="radio"
                    name={`selection-mode-${question._id}`}
                    checked={multipleChoiceSelectionMode === 'single'}
                    onChange={() => updateMultipleChoiceSelectionMode(question._id, 'single')}
                  />
                  Single answer
                </label>
                <label style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input
                    type="radio"
                    name={`selection-mode-${question._id}`}
                    checked={multipleChoiceSelectionMode === 'multiple'}
                    onChange={() => updateMultipleChoiceSelectionMode(question._id, 'multiple')}
                  />
                  Multiple answers
                </label>
              </div>
              <div className="multiple-choice-editor">
                {question.content.options.map((option: { text: string; isCorrect: boolean; order?: number; tip?: string; chosenFeedback?: string; notChosenFeedback?: string }, idx: number) => (
                  <div key={idx} className="option-editor">
                    <div className="option-input-group">
                      <input
                        type={multipleChoiceSelectionMode === 'multiple' ? 'checkbox' : 'radio'}
                        name={multipleChoiceSelectionMode === 'multiple' ? undefined : `correct-${question._id}`}
                        checked={option.isCorrect}
                        onChange={(event) => {
                          if (multipleChoiceSelectionMode === 'multiple') {
                            toggleMultipleChoiceCorrect(question._id, idx, event.target.checked);
                          } else {
                            updateMultipleChoiceCorrect(question._id, idx);
                          }
                        }}
                        className="option-radio"
                      />
                      <textarea className="option-text-input" value={option.text} onChange={(e) => updateMultipleChoiceOption(question._id, idx, e.target.value)} placeholder={`Option ${String.fromCharCode(65 + idx)}`} rows={2} />
                      <button type="button" className="btn btn-ghost btn-sm remove-option" onClick={() => removeMultipleChoiceOption(question._id, idx)} disabled={question.content.options.length <= 2} title="Remove option">
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <small className="option-hint">{option.isCorrect ? 'Correct Answer' : `Option ${String.fromCharCode(65 + idx)}`}</small>
                    <div style={{ marginTop: '8px', marginLeft: '32px', display: 'grid', gap: '8px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>
                          Tip before checking
                        </label>
                        <input
                          type="text"
                          className="input-field"
                          value={option.tip || ''}
                          onChange={(e) => updateMultipleChoiceFeedback(question._id, idx, 'tip', e.target.value)}
                          placeholder="Shown before the learner clicks Check"
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>
                          Feedback if selected
                        </label>
                        <input
                          type="text"
                          className="input-field"
                          value={option.chosenFeedback || ''}
                          onChange={(e) => updateMultipleChoiceFeedback(question._id, idx, 'chosenFeedback', e.target.value)}
                          placeholder="Shown after Check when this option is selected"
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>
                          Feedback if not selected
                        </label>
                        <input
                          type="text"
                          className="input-field"
                          value={option.notChosenFeedback || ''}
                          onChange={(e) => updateMultipleChoiceFeedback(question._id, idx, 'notChosenFeedback', e.target.value)}
                          placeholder="Shown after Check when this option is not selected"
                        />
                      </div>
                    </div>
                  </div>
                ))}
                <button type="button" className="btn btn-outline btn-sm add-option" onClick={() => addMultipleChoiceOption(question._id)} disabled={question.content.options.length >= 6}>
                  <Plus size={14} /> Add Option
                </button>
              </div>
            </div>
          ) : question.type === 'true-false' ? (
            <div className="edit-field">
              <label>Correct Answer:</label>
              <div className="true-false-editor">
                <div className="tf-option">
                  <input type="radio" name={`tf-correct-${question._id}`} value="True" checked={String(question.correctAnswer).toLowerCase() === 'true'} onChange={() => updateTrueFalseAnswer(question._id, 'True')} className="tf-radio" />
                  <label className="tf-label">True</label>
                </div>
                <div className="tf-option">
                  <input type="radio" name={`tf-correct-${question._id}`} value="False" checked={String(question.correctAnswer).toLowerCase() === 'false'} onChange={() => updateTrueFalseAnswer(question._id, 'False')} className="tf-radio" />
                  <label className="tf-label">False</label>
                </div>
              </div>
            </div>
          ) : question.type === 'flashcard' ? (
            <div className="edit-field">
              <label>Back side:</label>
              <textarea className="textarea" value={question.content?.back || question.correctAnswer || ''} onChange={(e) => updateQuestion(question._id, 'content', { ...question.content, back: e.target.value })} rows={3} placeholder="Enter the answer/back side content..." />
            </div>
          ) : question.type === 'summary' ? (
            <div className="edit-field">
              <label>Knowledge Points:</label>
              <div className="summary-keypoints-editor">
                {question.content?.keyPoints && question.content.keyPoints.length > 0 ? (
                  question.content.keyPoints.map((keyPoint: { title: string; explanation: string }, kpIdx: number) => (
                    <div key={kpIdx} className="keypoint-editor">
                      <div className="keypoint-header">
                        <strong>Point {kpIdx + 1}:</strong>
                        <button type="button" className="btn btn-outline btn-sm remove-keypoint" onClick={() => removeKeyPoint(question._id, kpIdx)} disabled={question.content.keyPoints.length <= 1} title="Remove key point"><Trash2 size={14} /></button>
                      </div>
                      <div className="keypoint-fields">
                        <input type="text" className="input-field keypoint-title" value={keyPoint.title || ''} onChange={(e) => updateKeyPoint(question._id, kpIdx, 'title', e.target.value)} placeholder="Enter the knowledge point title..." />
                        <textarea className="textarea keypoint-explanation" value={keyPoint.explanation || ''} onChange={(e) => updateKeyPoint(question._id, kpIdx, 'explanation', e.target.value)} rows={3} placeholder="Enter detailed explanation of this knowledge point..." />
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="no-keypoints"><p>No knowledge points available. Generate the question with AI or add manually.</p></div>
                )}
                <button type="button" className="btn btn-outline btn-sm add-keypoint" onClick={() => addKeyPoint(question._id)} disabled={question.content?.keyPoints?.length >= 8}><Plus size={14} /> Add Knowledge Point</button>
              </div>
            </div>
          ) : question.type === 'matching' ? (
            <div className="edit-field">
              <label>Matching Items:</label>
              <div className="matching-editor">
                <div className="matching-editor-section">
                  <h4>Left Items (Items to Match):</h4>
                  <div className="matching-items-list">
                    {question.content?.leftItems?.map((item: string, idx: number) => (
                      <div key={idx} className="matching-item-editor">
                        <div className="item-input-group">
                          <input type="text" className="input-field matching-item-input" value={item} onChange={(e) => updateMatchingLeftItem(question._id, idx, e.target.value)} placeholder={`Left item ${idx + 1}`} />
                          <button type="button" className="btn btn-ghost btn-sm remove-item" onClick={() => removeMatchingLeftItem(question._id, idx)} disabled={question.content.leftItems.length <= 2} title="Remove item"><Trash2 size={14} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button type="button" className="btn btn-outline btn-sm add-item" onClick={() => addMatchingLeftItem(question._id)} disabled={question.content?.leftItems?.length >= 8}><Plus size={14} /> Add Left Item</button>
                </div>
                <div className="matching-editor-section">
                  <h4>Right Items (Answer Options):</h4>
                  <div className="matching-items-list">
                    {question.content?.rightItems?.map((item: string, idx: number) => (
                      <div key={idx} className="matching-item-editor">
                        <div className="item-input-group">
                          <input type="text" className="input-field matching-item-input" value={item} onChange={(e) => updateMatchingRightItem(question._id, idx, e.target.value)} placeholder={`Right item ${idx + 1}`} />
                          <button type="button" className="btn btn-ghost btn-sm remove-item" onClick={() => removeMatchingRightItem(question._id, idx)} disabled={question.content.rightItems.length <= 2} title="Remove item"><Trash2 size={14} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button type="button" className="btn btn-outline btn-sm add-item" onClick={() => addMatchingRightItem(question._id)} disabled={question.content?.rightItems?.length >= 8}><Plus size={14} /> Add Right Item</button>
                </div>
                <div className="matching-editor-section">
                  <h4>Correct Matches:</h4>
                  <div className="matching-pairs-editor">
                    {question.content?.matchingPairs?.map((pair: string[], pIdx: number) => (
                      <div key={pIdx} className="matching-pair-editor">
                        <div className="pair-input-group">
                          <select className="select-input pair-select" value={pair[0] || ''} onChange={(e) => updateMatchingPair(question._id, pIdx, 0, e.target.value)}>
                            <option value="">Select left item</option>
                            {question.content?.leftItems?.map((item: string, itemIdx: number) => (<option key={itemIdx} value={item}>{item}</option>))}
                          </select>
                          <span className="pair-arrow">→</span>
                          <select className="select-input pair-select" value={pair[1] || ''} onChange={(e) => updateMatchingPair(question._id, pIdx, 1, e.target.value)}>
                            <option value="">Select right item</option>
                            {question.content?.rightItems?.map((item: string, itemIdx: number) => (<option key={itemIdx} value={item}>{item}</option>))}
                          </select>
                          <button type="button" className="btn btn-ghost btn-sm remove-pair" onClick={() => removeMatchingPair(question._id, pIdx)} disabled={question.content.matchingPairs.length <= 1} title="Remove pair"><Trash2 size={14} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button type="button" className="btn btn-outline btn-sm add-pair" onClick={() => addMatchingPair(question._id)} disabled={question.content?.matchingPairs?.length >= 6}><Plus size={14} /> Add Match Pair</button>
                </div>
              </div>
            </div>
          ) : question.type === 'cloze' ? (
            <div className="edit-field">
              <label>Fill in the Blank Question:</label>
              <div className="cloze-editor">
                <div className="cloze-editor-section">
                  <h4>Question Text with Blanks:</h4>
                  <div className="cloze-text-editor">
                    <textarea className="cloze-text-input" value={question.content?.textWithBlanks || ''} onChange={(e) => updateClozeText(question._id, e.target.value)} placeholder="Enter your text with blanks marked by $$" rows={4} />
                    <small className="cloze-hint">Use $$ to mark where blanks should appear. Each $$ will create a fill-in field.</small>
                  </div>
                  <button type="button" className="btn btn-outline btn-sm add-blank" onClick={() => addClozeBlank(question._id)}><Plus size={14} /> Add Blank</button>
                </div>
                <div className="cloze-editor-section">
                  <h4>Blank Options & Correct Answers:</h4>
                  <div className="cloze-blanks-editor">
                    {question.content?.blankOptions?.map((blankOptions: string[], blankIdx: number) => (
                      <div key={blankIdx} className="cloze-blank-editor">
                        <div className="blank-header">
                          <strong>Blank {blankIdx + 1}:</strong>
                          <button type="button" className="btn btn-ghost btn-sm remove-blank" onClick={() => removeClozeBlank(question._id, blankIdx)} disabled={question.content.blankOptions.length <= 1} title="Remove blank"><Trash2 size={14} /></button>
                        </div>
                        <div className="blank-options">
                          <label>Available Options:</label>
                          <div className="options-list">
                            {blankOptions.map((option: string, optIdx: number) => (
                              <div key={optIdx} className="option-input-group">
                                <input type="text" className="input-field option-input" value={option} onChange={(e) => updateClozeBlankOption(question._id, blankIdx, optIdx, e.target.value)} placeholder={`Option ${optIdx + 1}`} />
                                <button type="button" className="btn btn-ghost btn-sm remove-option" onClick={() => removeClozeBlankOption(question._id, blankIdx, optIdx)} disabled={blankOptions.length <= 1} title="Remove option"><Trash2 size={14} /></button>
                              </div>
                            ))}
                          </div>
                          <button type="button" className="btn btn-outline btn-sm add-option" onClick={() => addClozeBlankOption(question._id, blankIdx)}><Plus size={14} /> Add Option</button>
                        </div>
                        <div className="correct-answer">
                          <label>Correct Answer:</label>
                          <input type="text" className="input-field correct-answer-input" value={question.content?.correctAnswers?.[blankIdx] || ''} onChange={(e) => updateClozeCorrectAnswer(question._id, blankIdx, e.target.value)} placeholder="Enter the correct answer for this blank" />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="cloze-editor-section">
                  <h4>Preview:</h4>
                  <div className="cloze-preview">
                    <div className="preview-text">
                      {question.content?.textWithBlanks?.split('$$').map((part: string, partIdx: number) => (
                        <span key={partIdx}>
                          {part}
                          {partIdx < (question.content?.textWithBlanks?.match(/\$\$/g) || []).length && (
                            <input type="text" className="preview-blank" placeholder={`Blank ${partIdx + 1}`} disabled />
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : question.type === 'ordering' ? (
            <div className="edit-field">
              <label>Ordering Items:</label>
              <div className="ordering-editor">
                <div className="ordering-editor-section">
                  <h4>Items to Order:</h4>
                  <div className="ordering-items-list">
                    {question.content?.items?.map((item: string, idx: number) => (
                      <div key={idx} className="ordering-item-editor">
                        <div className="item-input-group">
                          <div className="order-number-display">{idx + 1}</div>
                          <textarea className="ordering-item-input" value={item} onChange={(e) => updateOrderingItem(question._id, idx, e.target.value)} placeholder={`Item ${idx + 1}`} rows={2} />
                          <div className="item-actions">
                            <button type="button" className="btn btn-ghost btn-sm move-up" onClick={() => moveOrderingItem(question._id, idx, Math.max(0, idx - 1))} disabled={idx === 0} title="Move up">↑</button>
                            <button type="button" className="btn btn-ghost btn-sm move-down" onClick={() => moveOrderingItem(question._id, idx, Math.min((question.content?.items?.length || 1) - 1, idx + 1))} disabled={idx === (question.content?.items?.length || 1) - 1} title="Move down">↓</button>
                            <button type="button" className="btn btn-ghost btn-sm remove-item" onClick={() => removeOrderingItem(question._id, idx)} disabled={question.content.items.length <= 2} title="Remove item"><Trash2 size={14} /></button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button type="button" className="btn btn-outline btn-sm add-item" onClick={() => addOrderingItem(question._id)} disabled={question.content?.items?.length >= 8}><Plus size={14} /> Add Item</button>
                </div>
                <div className="ordering-editor-section">
                  <h4>Correct Order Preview:</h4>
                  <div className="correct-order-preview">
                    <ol>{question.content?.correctOrder?.map((item: string, idx: number) => (<li key={idx}>{item}</li>))}</ol>
                  </div>
                  <small className="order-hint">The correct order is automatically updated when you reorder items above.</small>
                </div>
              </div>
            </div>
          ) : (
            <div className="edit-field">
              <label>Correct Answer:</label>
              <textarea className="textarea" value={typeof question.correctAnswer === 'string' ? question.correctAnswer : JSON.stringify(question.correctAnswer)} onChange={(e) => updateQuestion(question._id, 'correctAnswer', e.target.value)} rows={2} />
            </div>
          )}

          <div className="edit-field">
            <label>Explanation (optional):</label>
            <textarea aria-label="Explanation (optional)" className="textarea" maxLength={isIFrameReadingActivity(question.type) || isAudioNarrationActivity(question.type) || isOwnedMediaActivityType(question.type) || isPracticePresentationActivity(question.type) || isAudioRecordingActivity(question.type) || isTextDragDropActivity(question.type) ? 5000 : undefined} value={question.explanation || ''} onChange={(e) => updateQuestion(question._id, 'explanation', e.target.value)} rows={2} />
            {isAudioNarrationActivity(question.type) && audioNarrationEditError(question.content, question.questionText, question.explanation) && <p className="input-hint" role="alert">{audioNarrationEditError(question.content, question.questionText, question.explanation)}</p>}
            {isOwnedMediaActivityType(question.type) && ownedMediaActivityTextError(question.type, question.questionText, question.explanation, question.content?.nativeActivityVersionId) && <p role="status">{ownedMediaActivityTextError(question.type, question.questionText, question.explanation, question.content?.nativeActivityVersionId)}</p>}
            {(isIFrameReadingActivity(question.type) || isPracticePresentationActivity(question.type) || isAudioRecordingActivity(question.type) || isTextDragDropActivity(question.type)) && textActivityError(question.type, question.content, question.questionText, question.explanation) && <p className="input-hint" role="status">{textActivityError(question.type, question.content, question.questionText, question.explanation)}</p>}
          </div>

          <div className="edit-actions">
            <button className="btn btn-primary btn-sm" disabled={actionsDisabled || (isAudioNarrationActivity(question.type) && !!audioNarrationEditError(question.content, question.questionText, question.explanation)) || (isOwnedMediaActivityType(question.type) && !!ownedMediaActivityTextError(question.type, question.questionText, question.explanation, question.content?.nativeActivityVersionId)) || (isTextActivity(question.type) && (!!textActivityError(question.type, question.content, question.questionText, question.explanation) || !question.questionText.trim()))} onClick={() => onSave(question._id)}><Save size={14} /> Save</button>
            <button className="btn btn-outline btn-sm" disabled={actionsDisabled} onClick={() => onToggleEdit(question._id)}>Cancel</button>
          </div>
        </div>
      ) : isAudioNarrationActivity(question.type) ? <div className="question-display"><div className="question-text">{question.questionText}</div>
        <AudioNarrationFields content={question.content} />
        {question.explanation && <div className="question-explanation"><strong>Explanation:</strong> {question.explanation}</div>}
      </div> : isOwnedMediaActivityType(question.type) ? <div className="question-display"><div className="question-text">{question.questionText}</div>
        <MemoryGameContent type={question.type as OwnedMediaActivityType} quizId={question.quiz} versionId={question.content?.nativeActivityVersionId} />
        {question.explanation && <div className="question-explanation"><strong>Explanation:</strong> {question.explanation}</div>}
      </div> : isTextActivity(question.type) ? (
        <div className="question-display">
          <div className="question-text">{question.questionText}</div>
          <TextActivityContent type={question.type} content={question.content} />
          {question.explanation && <div className="question-explanation"><strong>Explanation:</strong> {question.explanation}</div>}
        </div>
      ) : question.type === 'summary' ? (
        <div className="question-display">
          <div className="question-text">{question.questionText}</div>
          <div className="summary-keypoints-display">
            {question.content?.keyPoints && question.content.keyPoints.length > 0 ? (
              <div className="keypoints-list">
                <strong>Knowledge Points:</strong>
                {question.content.keyPoints.map((keyPoint: { title: string; explanation: string }, kpIdx: number) => (
                  <div key={kpIdx} className="keypoint-display">
                    <div className="keypoint-title"><strong>{kpIdx + 1}. {keyPoint.title}</strong></div>
                    <div className="keypoint-explanation">{keyPoint.explanation}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="question-answer"><strong>Answer:</strong> {typeof question.correctAnswer === 'string' ? question.correctAnswer : JSON.stringify(question.correctAnswer)}</div>
            )}
          </div>
          {question.explanation && (<div className="question-explanation"><strong>Explanation:</strong> {question.explanation}</div>)}
        </div>
      ) : question.type === 'matching' ? (
        <div className="question-display">
          <div className="question-text">{question.questionText}</div>
          <div className="matching-display">
            <div className="matching-items-display">
              <div className="matching-left-display"><strong>Items to Match:</strong><ul>{question.content?.leftItems?.map((item: string, idx: number) => (<li key={idx}>{item}</li>))}</ul></div>
              <div className="matching-right-display"><strong>Answer Options:</strong><ul>{question.content?.rightItems?.map((item: string, idx: number) => (<li key={idx}>{item}</li>))}</ul></div>
            </div>
            <div className="matching-pairs-display"><strong>Correct Matches:</strong><ul>{question.content?.matchingPairs?.map((pair: string[], idx: number) => (<li key={idx}><strong>{pair[0]}</strong> → {pair[1]}</li>))}</ul></div>
          </div>
          {question.explanation && (<div className="question-explanation"><strong>Explanation:</strong> {question.explanation}</div>)}
        </div>
      ) : question.type === 'cloze' ? (
        <div className="question-display">
          <div className="question-text">{question.questionText}</div>
          <div className="cloze-display">
            <div className="cloze-text-display">
              <strong>Question Text:</strong>
              <div className="cloze-text-content">
                {question.content?.textWithBlanks?.split('$$').map((part: string, partIdx: number) => (
                  <span key={partIdx}>{part}{partIdx < (question.content?.blankOptions?.length || 0) && (<span className="blank-placeholder">[Blank {partIdx + 1}]</span>)}</span>
                ))}
              </div>
            </div>
            <div className="cloze-answers-display"><strong>Correct Answers:</strong><ul>{question.content?.correctAnswers?.map((answer: string, idx: number) => (<li key={idx}><strong>Blank {idx + 1}:</strong> {answer}</li>))}</ul></div>
            <div className="cloze-options-display">
              <strong>Available Options:</strong>
              {question.content?.blankOptions?.map((blankOptions: string[], blankIdx: number) => (
                <div key={blankIdx} className="blank-options-display"><strong>Blank {blankIdx + 1}:</strong> {blankOptions.filter((opt: string) => opt.trim()).join(', ')}</div>
              ))}
            </div>
          </div>
          {question.explanation && (<div className="question-explanation"><strong>Explanation:</strong> {question.explanation}</div>)}
        </div>
      ) : question.type === 'ordering' ? (
        <div className="question-display">
          <div className="question-text">{question.questionText}</div>
          <div className="ordering-display">
            <div className="ordering-items-display"><strong>Items to Order:</strong><ul>{question.content?.items?.map((item: string, idx: number) => (<li key={idx}>{item}</li>))}</ul></div>
            <div className="correct-order-display"><strong>Correct Order:</strong><ol>{question.content?.correctOrder?.map((item: string, idx: number) => (<li key={idx}>{item}</li>))}</ol></div>
          </div>
          {question.explanation && (<div className="question-explanation"><strong>Explanation:</strong> {question.explanation}</div>)}
        </div>
      ) : question.type === 'multiple-choice' && question.content?.options ? (
        <div className="question-display">
          {question.content.materialImage && <figure>
            <img src={`/api/create/questions/${encodeURIComponent(question._id)}/material-image`} alt={question.content.materialImage.alt}
              style={{ maxWidth: '100%', maxHeight: 560, objectFit: 'contain' }} />
            <figcaption>Image from the uploaded material · AI visual question</figcaption>
          </figure>}
          <div className="question-text">{question.questionText}</div>
          <div className="question-answer">
            <strong>Answer Mode:</strong> {multipleChoiceSelectionMode === 'multiple' ? 'Multiple answers' : 'Single answer'}
          </div>
          <div className="preview-options">
            <strong>Answer Options:</strong>
            <div className="preview-options-list">
              {question.content.options.map((option: { text: string; isCorrect: boolean; tip?: string; chosenFeedback?: string; notChosenFeedback?: string }, idx: number) => (
                <div key={idx} className={`preview-option preview-option-detailed ${option.isCorrect ? 'preview-option-correct' : ''}`}>
                  <div className="preview-option-answer-row">
                    <span className="preview-option-indicator">
                      {option.isCorrect ? (multipleChoiceSelectionMode === 'multiple' ? '☑' : '●') : (multipleChoiceSelectionMode === 'multiple' ? '☐' : '○')}
                    </span>
                    <span className="preview-option-text">{option.text}</span>
                    {option.isCorrect && <span className="preview-correct-label">Correct Answer</span>}
                  </div>
                  {(option.tip || option.chosenFeedback || option.notChosenFeedback) && (
                    <div className="preview-option-feedback">
                      {option.tip && <div><strong>Tip:</strong> {option.tip}</div>}
                      {option.chosenFeedback && <div><strong>Selected feedback:</strong> {option.chosenFeedback}</div>}
                      {option.notChosenFeedback && <div><strong>Not selected feedback:</strong> {option.notChosenFeedback}</div>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
          {question.explanation && (<div className="question-explanation"><strong>Explanation:</strong> {question.explanation}</div>)}
        </div>
      ) : question.type === 'true-false' ? (
        <div className="question-display">
          <div className="question-text">{question.questionText}</div>
          <div className="preview-options">
            <strong>Answer:</strong>
            <div className="preview-options-list">
              <div className={`preview-option ${String(question.correctAnswer).toLowerCase() === 'true' ? 'preview-option-correct' : ''}`}>
                <span className="preview-option-indicator">{String(question.correctAnswer).toLowerCase() === 'true' ? '●' : '○'}</span>
                <span className="preview-option-text">True</span>
                {String(question.correctAnswer).toLowerCase() === 'true' && <span className="preview-correct-label">Correct</span>}
              </div>
              <div className={`preview-option ${String(question.correctAnswer).toLowerCase() === 'false' ? 'preview-option-correct' : ''}`}>
                <span className="preview-option-indicator">{String(question.correctAnswer).toLowerCase() === 'false' ? '●' : '○'}</span>
                <span className="preview-option-text">False</span>
                {String(question.correctAnswer).toLowerCase() === 'false' && <span className="preview-correct-label">Correct</span>}
              </div>
            </div>
          </div>
          {question.explanation && (<div className="question-explanation"><strong>Explanation:</strong> {question.explanation}</div>)}
        </div>
      ) : question.type === 'branching-scenario' ? (
        <div className="question-display">
          {question.content?.nodes?.length > 0 ? (
            <BranchingScenarioTreeView
              introText={question.content.introText || 'Introduction'}
              nodes={question.content.nodes}
            />
          ) : (
            <div style={{ color: '#6b7280', fontSize: 13, padding: '8px 0' }}>
              No branching structure yet. Try regenerating.
            </div>
          )}
        </div>
      ) : question.type === 'flashcard' ? (
        <div className="question-display">
          <div className="question-text"><strong>Front:</strong> {question.content?.front || question.questionText}</div>
          <div className="question-answer"><strong>Back:</strong> {question.content?.back || question.correctAnswer}</div>
          {question.explanation && (<div className="question-explanation"><strong>Explanation:</strong> {question.explanation}</div>)}
        </div>
      ) : question.type === 'guess-the-answer' ? (
        <div className="question-display">
          <div className="question-text">{question.questionText}</div>
          <div className="question-answer">
            <strong>{question.content?.solutionLabel || 'Answer'}:</strong>{' '}
            {question.content?.solutionText || question.correctAnswer}
          </div>
          {question.explanation && (<div className="question-explanation"><strong>Explanation:</strong> {question.explanation}</div>)}
        </div>
      ) : question.type === 'documentation-tool' ? (
        <div className="question-display">
          <div className="question-text"><strong>{question.content?.title || question.questionText}</strong></div>
          {question.content?.pages?.length > 0 && (
            <div style={{ marginTop: 8 }}>
              {question.content.pages.map((page: { type: string; title?: string; introText?: string; fields?: { label: string }[] }, idx: number) => (
                <div key={idx} style={{ marginBottom: 6, paddingLeft: 8, borderLeft: '2px solid var(--color-border)' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                    {page.type === 'goals' ? 'Goals Page' :
                     page.type === 'assessment' ? 'Goals Assessment' :
                     page.type === 'export' ? 'Document Export' :
                     page.title || `Page ${idx + 1}`}
                  </div>
                  {page.introText && <div style={{ fontSize: '0.8rem', opacity: 0.75, marginTop: 2 }}>{page.introText}</div>}
                  {page.fields && page.fields.length > 0 && (
                    <ul style={{ margin: '4px 0 0', paddingLeft: 16, fontSize: '0.8rem' }}>
                      {page.fields.map((f, fi) => <li key={fi}>{f.label}</li>)}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="question-display">
          <div className="question-text">{question.questionText}</div>
          <div className="question-answer"><strong>Answer:</strong> {typeof question.correctAnswer === 'string' ? question.correctAnswer : JSON.stringify(question.correctAnswer)}</div>
          {question.explanation && (<div className="question-explanation"><strong>Explanation:</strong> {question.explanation}</div>)}
        </div>
      )}
      {previewReference && (
        <SourceReferencePreviewModal
          reference={previewReference}
          onClose={() => setPreviewReference(null)}
        />
      )}
    </div>
  );
};

export default QuestionCard;
