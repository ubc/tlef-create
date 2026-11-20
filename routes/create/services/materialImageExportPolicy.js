export function assertMaterialImagePrintableExport(quiz) {
  if ((quiz?.questions || []).some(question => question.content?.materialImage)) {
    throw Object.assign(new Error('This learning object contains image-based questions. Use H5P export to include their required images; PDF and Markdown export are not available for this first image-generation batch.'), {
      status: 422, code: 'MATERIAL_IMAGE_PRINT_EXPORT_UNAVAILABLE'
    });
  }
}
