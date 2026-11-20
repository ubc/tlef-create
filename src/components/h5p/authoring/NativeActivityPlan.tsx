import type { AuthoringSession } from '../../../services/api';

export default function NativeActivityPlan({ plan }: { plan: NonNullable<AuthoringSession['nativePlan']> }) {
  return <div className="authoring-plan">
    <div className="authoring-section-heading"><span className="authoring-kicker">NATIVE ACTIVITY PLAN</span></div>
    <h3>{plan.title}</h3><p>{plan.brief}</p>
    {plan.materialImage && <section aria-label="Planned material image">
      <h4>Material image</h4>
      <p>{plan.materialImage.materialName}{plan.materialImage.pageNumber ? ` · PDF page ${plan.materialImage.pageNumber}` : ` · DOCX image ${plan.materialImage.docxImageIndex}`}</p>
      <img src={`/api/create/materials/${encodeURIComponent(plan.materialImage.materialId)}/images/${encodeURIComponent(plan.materialImage.imageId)}`}
        alt="Selected material image for the proposed visual question" style={{ maxWidth: '100%', maxHeight: 420, objectFit: 'contain' }} />
      <p>{plan.materialImage.sourceKind === 'pdf-page-render' ? 'This is a full PDF page image.' : 'This image was extracted from the uploaded DOCX.'} Approval generates one image-based Multiple Choice question with text options and an independent visual review.</p>
    </section>}
    <p>{plan.materialIds.length} selected materials · {plan.objectiveIds.length} selected learning objectives</p>
    <p>This creates an independent Studio activity. Review its brief and type, or ask for changes in the conversation before generating.</p>
  </div>;
}
