import { useEffect, useId, useRef, useState } from 'react';
import { materialsApi, quizApi, type MaterialImageInventory, type MaterialImageMetadata, type MaterialImageSelection } from '../../services/api';

interface MaterialImages extends MaterialImageInventory {
  materialId: string;
  name: string;
  type?: string;
  error?: string;
}

export interface MaterialImagePickerProps {
  quizId: string;
  materialIds?: string[];
  value?: MaterialImageSelection;
  onChange: (value: MaterialImageSelection | undefined) => void;
  readOnly?: boolean;
  onSelectionPendingChange?: (pending: boolean) => void;
}

const imageLocation = (image: MaterialImageMetadata) => image.sourceKind === 'pdf-page-render'
  ? `PDF page ${image.pageNumber || '?'}` : `DOCX image ${image.docxImageIndex || '?'}`;
const sameImage = (left: MaterialImageSelection | undefined, right: MaterialImageSelection) =>
  !!left && left.materialId === right.materialId && left.imageId === right.imageId && left.sha256 === right.sha256;
const safeImages = (materialId: string, inventory: MaterialImageInventory) => (inventory.images || []).filter(image =>
  image.materialId === materialId && typeof image.imageId === 'string' && !!image.imageId && /^[a-f0-9]{64}$/.test(image.sha256));

export default function MaterialImagePicker({ quizId, materialIds, value, onChange, readOnly = false, onSelectionPendingChange }: MaterialImagePickerProps) {
  const id = useId();
  const [enabled, setEnabled] = useState(!!value);
  const [materials, setMaterials] = useState<MaterialImages[]>([]);
  const [loading, setLoading] = useState(false);
  const [extracting, setExtracting] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const scope = useRef(0), pendingChanged = useRef(onSelectionPendingChange);
  pendingChanged.current = onSelectionPendingChange;
  const materialScope = materialIds ? [...new Set(materialIds)].sort().join('|') : '';
  const selected = materials.flatMap(material => material.images).find(image => sameImage(value, image));
  const selectionFailed = !!selected && failedImages.includes(`${selected.materialId}/${selected.imageId}`);
  const pending = enabled && (loading || !!extracting || !selected || selectionFailed);

  useEffect(() => { pendingChanged.current?.(pending); }, [pending]);
  useEffect(() => () => { pendingChanged.current?.(false); }, []);
  useEffect(() => { if (value) setEnabled(true); }, [value]);
  useEffect(() => {
    const current = ++scope.current;
    if (!enabled) { setLoading(false); setError(''); return; }
    setLoading(true); setError(''); setMaterials([]); setExtracting(null); setFailedImages([]);
    void (async () => {
      try {
        const { quiz } = await quizApi.getQuiz(quizId);
        if (current !== scope.current) return;
        const requestedIds = materialIds ? new Set(materialScope.split('|').filter(Boolean)) : null;
        const assigned = [...new Map((quiz.materials || []).map(material => {
          const item = typeof material === 'string' ? { materialId: material, name: 'Assigned material', type: undefined }
            : { materialId: material._id, name: material.name, type: material.type };
          return [item.materialId, item] as const;
        })).values()].filter(material => !requestedIds || requestedIds.has(material.materialId));
        const results = await Promise.allSettled(assigned.map(material => materialsApi.listImages(material.materialId)));
        if (current !== scope.current) return;
        setMaterials(assigned.map((material, index) => {
          const result = results[index];
          if (result.status === 'rejected') return { ...material, images: [], extraction: null, error: 'Could not load material images. Reload to try again.' };
          return { ...material, extraction: result.value.extraction, images: safeImages(material.materialId, result.value) };
        }));
      } catch {
        if (current === scope.current) setError('Could not load the learning object’s assigned materials. Reload to try again.');
      } finally { if (current === scope.current) setLoading(false); }
    })();
    return () => { ++scope.current; };
  }, [quizId, materialScope, enabled, reload]);

  const extract = async (materialId: string) => {
    if (extracting || readOnly) return;
    const current = scope.current;
    setExtracting(materialId); setError('');
    try {
      const inventory = await materialsApi.extractImages(materialId);
      if (current !== scope.current) return;
      setMaterials(previous => previous.map(material => material.materialId === materialId
        ? { ...material, extraction: inventory.extraction, images: safeImages(materialId, inventory), error: undefined } : material));
      setFailedImages(previous => previous.filter(key => !key.startsWith(materialId + '/')));
    } catch {
      if (current === scope.current) setError('Images could not be extracted. Check that the uploaded PDF or DOCX has finished processing and its source file is still available.');
    } finally { if (current === scope.current) setExtracting(null); }
  };

  return <div className="edit-field material-image-picker">
    <label htmlFor={id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <input id={id} type="checkbox" checked={enabled} disabled={readOnly} onChange={event => {
        const checked = event.target.checked;
        setEnabled(checked);
        if (!checked) onChange(undefined);
      }} />
      Use material image
    </label>
    {enabled && <div style={{ marginTop: 10 }}>
      <p className="input-hint">Choose one uploaded PDF page or DOCX image. AI reads the image with its source text to create a single-answer Multiple Choice question and checks the answer against the same image. Review the image, question and correct answer before using it.</p>
      {loading && <p role="status">Loading images from assigned materials…</p>}
      {!loading && !error && !materials.length && <p className="input-hint">Assign a processed PDF or DOCX in Materials, then reload the images.</p>}
      <button type="button" className="btn btn-secondary btn-sm" disabled={loading || !!extracting || readOnly} onClick={() => setReload(previous => previous + 1)}>Reload material images</button>
      <div role="radiogroup" aria-label="Material image" style={{ marginTop: 12 }}>
        {materials.map(material => <div key={material.materialId} style={{ marginBottom: 16 }}>
          <strong>{material.images[0]?.materialName || material.name}</strong>
          {material.error && <p role="alert">{material.error}</p>}
          {material.extraction?.status === 'partial' && <p className="input-hint">Some images were skipped during extraction. {material.extraction.warnings.join(' ')}</p>}
          {material.extraction?.status === 'failed' && <p className="input-hint">Image extraction failed. Extract the images again after checking the uploaded source.</p>}
          {material.extraction?.status === 'not-applicable' && <p className="input-hint">This material has no supported uploaded images. Use a PDF or DOCX.</p>}
          {!material.images.length && !material.error && material.extraction?.status !== 'not-applicable' && <p className="input-hint">No extracted images are available yet.</p>}
          {material.extraction?.status !== 'not-applicable' && (!material.type || material.type === 'pdf' || material.type === 'docx') &&
            <button type="button" className="btn btn-secondary btn-sm" disabled={readOnly || !!extracting || loading} onClick={() => void extract(material.materialId)}>
              {extracting === material.materialId ? 'Extracting images…' : `Extract images from ${material.images[0]?.materialName || material.name}`}
            </button>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 10 }}>
            {material.images.map(image => {
              const key = `${image.materialId}/${image.imageId}`, failed = failedImages.includes(key), chosen = sameImage(value, image);
              return <label key={key}
                style={{ width: 210, padding: 10, textAlign: 'left', borderRadius: 8, border: chosen ? '2px solid var(--accent-primary, #635bff)' : '1px solid var(--border-color, #ccc)', background: 'var(--bg-secondary, transparent)' }}>
                <input type="radio" name={`${id}-image`} checked={chosen} aria-checked={chosen} aria-label={`${image.materialName}: ${imageLocation(image)}`}
                  disabled={readOnly || !!extracting || failed} onChange={() => onChange({ materialId: image.materialId, imageId: image.imageId, sha256: image.sha256 })} />
                <img src={materialsApi.getImageUrl(image.materialId, image.imageId)} alt={`${image.materialName}: ${imageLocation(image)}`}
                  loading="lazy" style={{ width: '100%', height: 140, objectFit: 'contain', display: 'block' }}
                  onError={() => setFailedImages(previous => previous.includes(key) ? previous : [...previous, key])} />
                <span style={{ display: 'block', marginTop: 8 }}>{imageLocation(image)}{chosen ? ' · Selected' : ''}</span>
                {!!(image.caption || image.context) && <span className="input-hint" style={{ display: 'block', marginTop: 4 }}>{(image.caption || image.context).slice(0, 200)}</span>}
                {failed && <span className="input-hint">Image unavailable. Reload or extract the images again.</span>}
              </label>;
            })}
          </div>
        </div>)}
      </div>
      {!loading && pending && <p className="input-hint">{value ? 'The saved image selection is unavailable or has changed. Choose an available image or turn off Use material image.' : 'Choose an image before saving or generating.'}</p>}
      {error && <p role="alert">{error}</p>}
    </div>}
  </div>;
}
