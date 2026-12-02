import { useState, useRef, useEffect, useId, type ReactNode } from 'react';
import { Upload, Link, FileText, X, Plus, Loader2, Eye, RotateCcw } from 'lucide-react';
import { usePubSub } from '../hooks/usePubSub';
import { useFeatureOnboarding } from '../hooks/useFeatureOnboarding';
import { materialsApi } from '../services/api';
import FeatureCoachmark from './onboarding/FeatureCoachmark';
import SourceReferencePreviewModal from './SourceReferencePreviewModal';
import CanvasMaterialImportModal from './CanvasMaterialImportModal';
import '../styles/components/MaterialUpload.css';

interface Material {
  id: string;
  name: string;
  type: 'pdf' | 'docx' | 'url' | 'text';
  uploadDate: string;
  content?: string;
  uploadProgress?: number;
  isUploading?: boolean;
  processingStatus?: 'pending' | 'processing' | 'completed' | 'failed';
  processingError?: string;
  parserVersion?: string;
  canvasSource?: { resourceType: 'file' | 'page' };
}

interface MaterialUploadProps {
  folderId?: string;
  linkedCanvasCourseId?: string | null;
  onLinkedCanvasCourseChange?: (canvasCourseId: string) => void;
  materials: Material[];
  onAddMaterial: (
    material: { name: string; type: 'pdf' | 'docx' | 'url' | 'text'; content?: string; file?: File },
    onProgress?: (progress: number) => void
  ) => void | Promise<void>;
  onRemoveMaterial: (id: string) => void;
  onMaterialReprocessed?: () => void | Promise<void>;
  embedded?: boolean;
  compact?: boolean;
  panelStatus?: ReactNode;
}

const MaterialUpload = ({
  folderId,
  linkedCanvasCourseId,
  onLinkedCanvasCourseChange,
  materials,
  onAddMaterial,
  onRemoveMaterial,
  onMaterialReprocessed,
  embedded = false,
  compact = false,
  panelStatus
}: MaterialUploadProps) => {
  const titleId = useId();
  const [submittingType, setSubmittingType] = useState<'url' | 'text' | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [textInput, setTextInput] = useState('');
  const [showUrlForm, setShowUrlForm] = useState(false);
  const [showTextForm, setShowTextForm] = useState(false);
  const [showCanvasImport, setShowCanvasImport] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [previewMaterial, setPreviewMaterial] = useState<Material | null>(null);
  const [reprocessingMaterialIds, setReprocessingMaterialIds] = useState<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Track upload progress for each file
  const [uploadingFiles, setUploadingFiles] = useState<Map<string, number>>(new Map());

  const [allowedDomains, setAllowedDomains] = useState<string[] | null>(null);

  const { showNotification } = usePubSub('MaterialUpload');
  const materialsTutorial = useFeatureOnboarding('course-materials', materials.length > 0);

  useEffect(() => {
    materialsApi.getAllowedDomains().then(({ domains }) => {
      setAllowedDomains(domains);
    }).catch(() => {
      // silently ignore — fallback UI will show static list
    });
  }, []);

  const handleReprocessMaterial = async (material: Material) => {
    setReprocessingMaterialIds(previous => new Set(previous).add(material.id));
    try {
      await materialsApi.reprocessMaterial(material.id);
      await onMaterialReprocessed?.();
      showNotification('success', 'Material Ready', `${material.name} was processed successfully.`);
    } catch (error) {
      showNotification(
        'error',
        'Retry Failed',
        error instanceof Error
          ? error.message
          : `CREATE could not process ${material.name}. Check the embedding configuration and try again.`
      );
      await onMaterialReprocessed?.();
    } finally {
      setReprocessingMaterialIds(previous => {
        const next = new Set(previous);
        next.delete(material.id);
        return next;
      });
    }
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) {
      processFiles(files);
    }

    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const processFiles = (files: FileList) => {
    Array.from(files).forEach(async (file) => {
      // Validate file type
      const validTypes = ['.pdf', '.docx', '.doc'];
      const fileExtension = '.' + file.name.split('.').pop()?.toLowerCase();

      if (!validTypes.includes(fileExtension)) {
        showNotification('error', 'Invalid File Type', `${file.name} is not a supported file type. Please upload PDF or DOCX files.`);
        return;
      }

      // Validate file size (100MB limit)
      if (file.size > 100 * 1024 * 1024) {
        showNotification('error', 'File Too Large', `${file.name} is too large. Please upload files smaller than 100MB.`);
        return;
      }

      // Add file to uploading state
      const fileId = `${file.name}-${Date.now()}`;
      setUploadingFiles(prev => {
        const newMap = new Map(prev);
        newMap.set(fileId, 0);
        return newMap;
      });

      // Call onAddMaterial with progress callback
      try {
        await onAddMaterial(
          {
            name: file.name,
            type: file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'docx',
            file: file
          },
          (progress) => {
            // Update progress state
            setUploadingFiles(prev => {
              const newMap = new Map(prev);
              newMap.set(fileId, progress);
              return newMap;
            });
          }
        );

        // Remove from uploading state when complete
        setUploadingFiles(prev => {
          const newMap = new Map(prev);
          newMap.delete(fileId);
          return newMap;
        });

        showNotification('success', 'Upload Complete', `${file.name} uploaded successfully!`);
      } catch (error) {
        // Remove from uploading state on error
        setUploadingFiles(prev => {
          const newMap = new Map(prev);
          newMap.delete(fileId);
          return newMap;
        });
        // Error notification already handled in CourseView
      }
    });
  };

  const handleDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.target as Node) || !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.target as Node)) return;
    const { files, types } = e.dataTransfer;
    if (!files.length && !types.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (files.length > 0) {
      processFiles(files);
    }
  };


  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || submittingType) return;
    setSubmittingType('url');
    try {
      await onAddMaterial({
        name: `URL: ${urlInput.trim()}`,
        type: 'url',
        content: urlInput.trim()
      });
      setUrlInput('');
      setShowUrlForm(false);
      showNotification('success', 'URL Added', 'Website URL has been added to materials');
    } catch {
      // The caller reports the failure; retain the draft for correction and retry.
    } finally {
      setSubmittingType(null);
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim() || submittingType) return;
    setSubmittingType('text');
    try {
      await onAddMaterial({
        name: `Text: ${textInput.substring(0, 30)}...`,
        type: 'text',
        content: textInput
      });
      setTextInput('');
      setShowTextForm(false);
      showNotification('success', 'Text Added', 'Text content has been added to materials');
    } catch {
      // The caller reports the failure; retain the draft for correction and retry.
    } finally {
      setSubmittingType(null);
    }
  };

  const handlePreview = (material: Material) => {
    // Don't allow preview for materials not yet uploaded (local-only materials)
    if (material.id.length !== 24) {
      showNotification('info', 'Preview Not Available', 'Please upload the material first to preview its content.');
      return;
    }

    setPreviewMaterial(material);
  };

  const getFileIcon = (type: string) => {
    switch (type) {
      case 'pdf':
      case 'docx':
        return <FileText size={20} />;
      case 'url':
        return <Link size={20} />;
      case 'text':
        return <FileText size={20} />;
      default:
        return <FileText size={20} />;
    }
  };

  // Use materials directly since we don't have uploading files anymore
  const allMaterials = materials;
  const Container = compact ? 'section' : 'div';

  return (
      <Container
        className={`material-upload ${embedded ? 'material-upload-embedded' : ''}${compact ? ' material-upload-compact course-workspace-section course-workspace-materials' : ''}${compact && isDragOver ? ' material-panel-drag-over' : ''}`}
        aria-labelledby={compact ? titleId : undefined}
        tabIndex={compact ? 0 : undefined}
        onDragOver={compact ? handleDragOver : undefined}
        onDragLeave={compact ? handleDragLeave : undefined}
        onDrop={compact ? handleDrop : undefined}
      >
        {compact && (
          <div className="course-workspace-section-heading">
            <h3 id={titleId}>Course Materials</h3>
            {panelStatus}
          </div>
        )}
        <div className={embedded ? 'material-upload-content' : 'card'}>
          {!embedded && (
            <div className="card-header">
              <h3 className="card-title">Course Materials</h3>
              <p className="card-description">
                Upload files or add links to your course content
              </p>
            </div>
          )}

          {/* Upload Actions */}
          <div className="upload-actions">
            {!compact && <div
                className={`upload-zone ${isDragOver ? 'drag-over' : ''}`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
            >
              <Upload size={24} />
              <p>{isDragOver ? 'Drop files here' : 'Click to upload files or drag and drop'}</p>
              <span className="upload-hint">PDF, DOCX files accepted</span>
            </div>}

            <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.doc"
                onChange={handleFileUpload}
                style={{ display: 'none' }}
            />

            <div className="upload-buttons">
              {compact && (
                <button
                  type="button"
                  className={`btn btn-outline compact-file-upload ${isDragOver ? 'drag-over' : ''}`}
                  onClick={() => fileInputRef.current?.click()}
                  title="Upload or drop PDF and Word files"
                >
                  <Upload size={16} />
                  {isDragOver ? 'Drop files here' : 'Upload files'}
                </button>
              )}
              {folderId && <button type="button" className="btn btn-outline" onClick={() => setShowCanvasImport(true)}>Import from Canvas</button>}
              <button
                  className="btn btn-outline"
                  disabled={submittingType !== null}
                  onClick={() => setShowUrlForm(!showUrlForm)}
              >
                <Link size={16} />
                Add URL
              </button>

              <button
                  className="btn btn-outline"
                  disabled={submittingType !== null}
                  onClick={() => setShowTextForm(!showTextForm)}
              >
                <Plus size={16} />
                Add Text
              </button>
            </div>
          </div>

          {folderId && <CanvasMaterialImportModal isOpen={showCanvasImport} folderId={folderId} linkedCanvasCourseId={linkedCanvasCourseId} onLinkedCanvasCourseChange={onLinkedCanvasCourseChange} onClose={() => setShowCanvasImport(false)} onImported={onMaterialReprocessed} />}

          {/* URL Form */}
          {showUrlForm && (
              <div className="url-form">
                <form onSubmit={handleUrlSubmit}>
                  <input
                      type="url"
                      className="input"
                      placeholder="Enter website URL..."
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      disabled={submittingType !== null}
                      required
                  />
                  <div className="url-allowlist-info">
                    {allowedDomains ? (
                      <>
                        <p className="allowlist-title">Allowed Domains:</p>
                        <ul className="allowlist-items">
                          {allowedDomains.map(domain => (
                            <li key={domain}>✓ {domain} (and subdomains)</li>
                          ))}
                        </ul>
                        <p className="allowlist-note">Only URLs from the above domains are accepted.</p>
                      </>
                    ) : (
                      <>
                        <p className="allowlist-title">Accepted URL Types:</p>
                        <ul className="allowlist-items">
                          <li>✓ Direct PDF links</li>
                          <li>✓ Static websites with text content</li>
                          <li>✗ Google Drive, Dropbox, OneDrive links</li>
                          <li>✗ Direct image, video, or audio files</li>
                          <li>✗ Archive files (ZIP, RAR, etc.)</li>
                        </ul>
                        <p className="allowlist-note">For cloud storage files, please download and upload directly.</p>
                      </>
                    )}
                  </div>
                  <div className="form-actions">
                    <button type="button" className="btn btn-secondary" disabled={submittingType !== null} onClick={() => setShowUrlForm(false)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={submittingType !== null}>
                      {submittingType === 'url' ? 'Adding URL…' : 'Add URL'}
                    </button>
                  </div>
                </form>
              </div>
          )}

          {/* Text Form */}
          {showTextForm && (
              <div className="text-form">
                <form onSubmit={handleTextSubmit}>
              <textarea
                  className="textarea"
                  placeholder="Paste your text content here..."
                  rows={4}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  disabled={submittingType !== null}
                  required
              />
                  <div className="form-actions">
                    <button type="button" className="btn btn-secondary" disabled={submittingType !== null} onClick={() => setShowTextForm(false)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={submittingType !== null}>
                      {submittingType === 'text' ? 'Adding Text…' : 'Add Text'}
                    </button>
                  </div>
                </form>
              </div>
          )}

          {/* Uploading Files Progress */}
          {uploadingFiles.size > 0 && (
              <div className="uploading-files-list">
                <h4>Uploading ({uploadingFiles.size})</h4>
                <div className="uploading-files">
                  {Array.from(uploadingFiles.entries()).map(([fileId, progress]) => {
                    const fileName = fileId.split('-').slice(0, -1).join('-'); // Remove timestamp
                    return (
                      <div key={fileId} className="uploading-file-card">
                        <div className="upload-info">
                          <Upload size={20} />
                          <div className="upload-details">
                            <div className="upload-name">{fileName}</div>
                            <div className="upload-progress-bar">
                              <div
                                className="upload-progress-fill"
                                style={{ width: `${progress}%` }}
                              />
                            </div>
                            <div className="upload-percentage">{progress}%</div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
          )}

          {/* Materials List */}
          {allMaterials.length > 0 && (
            <FeatureCoachmark
              isOpen={materialsTutorial.isActive}
              title="Your course knowledge base is ready"
              description="CREATE processes each source for grounded learning objectives and questions. Use the preview icon to inspect extracted content before building a learning object."
              eyebrow="Materials"
              block
              onPrimary={materialsTutorial.complete}
              onDismiss={materialsTutorial.complete}
              onSkip={materialsTutorial.skipAll}
            >
              <div className="materials-list">
                {!compact && <h4>Materials ({materials.length})</h4>}
                <div className="materials-grid">
                  {allMaterials.map((material) => {
                    const isProcessing = material.processingStatus === 'pending' || material.processingStatus === 'processing';
                    const isFailed = material.processingStatus === 'failed';
                    const isRetrying = reprocessingMaterialIds.has(material.id);

                    return (
                      <div key={material.id} className={`material-card ${isFailed ? 'material-card-failed' : ''}`}>
                        <div className="material-info">
                          {getFileIcon(material.type)}
                          <div className="material-details">
                            <div className="material-name" title={material.name}>{material.name}</div>
                            <div className="material-meta">
                              {material.type.toUpperCase()} • {material.uploadDate}
                              {material.canvasSource && <span> · Canvas {material.canvasSource.resourceType}</span>}
                              {isProcessing && (
                                <span className="processing-badge">
                                  Processing...
                                </span>
                              )}
                              {isFailed && (
                                <span className="processing-badge failed-badge">
                                  Processing failed
                                </span>
                              )}
                            </div>
                            {isFailed && material.processingError && (
                              <div className="material-processing-error">{material.processingError}</div>
                            )}
                          </div>
                        </div>
                        {isProcessing || isRetrying ? (
                          <div className="material-processing">
                            <Loader2 size={16} className="spinner" />
                          </div>
                        ) : (
                          <div className="material-actions">
                            {isFailed && (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm material-retry"
                                onClick={() => void handleReprocessMaterial(material)}
                                title="Retry material processing"
                              >
                                <RotateCcw size={14} />
                                Retry
                              </button>
                            )}
                            {/* Only show preview for uploaded materials (MongoDB ObjectId is 24 chars) */}
                            {material.id.length === 24 && !isFailed && (
                              <button
                                  className="btn btn-ghost material-preview"
                                  onClick={() => handlePreview(material)}
                                  title="Preview content"
                              >
                                <Eye size={16} />
                              </button>
                            )}
                            <button
                                className="btn btn-ghost material-remove"
                                onClick={() => onRemoveMaterial(material.id)}
                                title="Remove material"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </FeatureCoachmark>
          )}

          {previewMaterial && (
            <SourceReferencePreviewModal
              mode="material"
              reference={{
                materialId: previewMaterial.id,
                materialName: previewMaterial.name
              }}
              onClose={() => setPreviewMaterial(null)}
            />
          )}
        </div>
      </Container>
  );
};

export default MaterialUpload;
