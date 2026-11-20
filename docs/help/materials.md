# Course Materials

Materials are the evidence base used for learning-objective generation, question generation, and source references. Materials belong to a course and can be assigned to one or more learning objects in that course.

## Supported material sources

- **Files:** PDF, DOCX, and legacy DOC files through the upload control. The server's default file limit is 50 MB per file and can be changed by deployment configuration.
- **URLs:** direct PDF links and static web pages with extractable text. A deployment may restrict URLs to an allowlist shown beside the URL form.
- **Pasted text:** notes, transcripts, readings, or other text entered directly in CREATE.

Cloud-storage sharing links, direct image/audio/video files, and archive files are not accepted as URL materials. Download a cloud-hosted document first, then upload the file.

## Import from Canvas

In a CREATE course, open **Course Materials → Import from Canvas**. Connect your instructor account if needed, choose a **Canvas course**, then select PDF files, DOCX files, or Canvas pages. You can search by name, select several materials, or use **Select up to 10**. Choose **Import selected** to copy those materials into the current CREATE course. The originals stay in Canvas. This first version lists courses where you have a Canvas Teacher enrollment.

The import accepts up to 10 materials per batch. The file-size limit is displayed in the window; its default is 50 MB per file. Canvas pages import readable text, not interactive elements, embedded media, or page layout. PowerPoint, video, and other unsupported files remain visible with a conversion message and cannot be selected. Convert slides to PDF or DOCX before importing.

**Import results** lists **Imported**, **Already present**, and **Import failed** separately. Unchanged content is skipped without reprocessing. If the Canvas source has changed, CREATE saves a new material with **(Canvas update)** in its name and keeps the previous material. New versions are not automatically assigned to existing learning objects. Continuous background synchronization is not part of this import.

An imported material still needs processing for search before it is ready for generation. Check its material card after closing the window. Embedding usage may apply according to the configured provider; importing does not generate objectives or questions. If processing fails, read the material-card explanation and use **Retry**.

If some imports fail, successful materials are kept and failed selections remain selected. Retry the remaining items. If the response is interrupted, reload or retry; already-present content will be skipped.

If Canvas denies file or page access, select **Reconnect Canvas**. Existing connections may need fresh authorization for material read permissions. If that does not help, ask the administrator to enable the corresponding OAuth Developer Key scopes. An access failure is shown as an error rather than an empty course. Use **Reload materials** after fixing access. Canvas connection expiry does not sign you out of CREATE.

## Upload and processing states

On Course Home, drop PDF or Word files anywhere in **Course Materials** to upload them, or select **Upload files** to choose files. The panel highlights when you drag files over it.

File upload and content processing are separate stages. After a file reaches 100% upload, CREATE parses its content, creates retrievable chunks, and indexes them. URL and pasted-text materials are also processed before use. Do not generate grounded objectives or questions from a material until it reports a completed or ready state.

If processing remains pending, refresh once before retrying. If a source shows **Processing failed**, read the visible reason and select **Retry** on its material card. Re-uploading the same source repeatedly can create duplicate evidence and should be avoided. Learning-objective generation stays unavailable while an assigned source is pending or failed, but objectives can still be imported or entered manually.

All chunks must finish indexing before a material is ready. If embedding stops partway through, including a connection error such as **Premature close**, the material remains failed rather than appearing complete. Retry rebuilds its index after removing the previous partial result. A successful text split alone does not mean embeddings were saved.

If adding a URL or pasted text fails, the form stays open and retains your input. Correct the visible problem and submit again; a failed request is not reported as a successful upload.

If an administrator changes CREATE's retrieval model, previously completed
materials may need to be reprocessed once before they can supply evidence from
the new vector index. CREATE retains newly processed source files. Existing
extracted text can also be reused for re-indexing. If an older upload's file and
extracted text are both unavailable, upload that original again.

## Assign materials to a learning object

Open Step 1, **Materials**, in the Learning Object workflow and select the course materials that should ground that object. Assignment does not copy the source; it connects the existing course material to the learning object.

Choose the smallest relevant set. Unrelated, outdated, or duplicate materials can make retrieval less focused. If two sources conflict, remove the obsolete source or make the intended priority explicit in the one-time generation instructions.

## Preview extracted content

Use the eye icon on a material card to inspect a processed source. PDF materials open in CREATE's existing PDF viewer, starting at page 1 with page navigation and an **Open full PDF** action. URL, DOC/DOCX, and pasted-text materials show the cleaned text CREATE extracted; URL previews also provide an **Open original webpage** action, and Word previews can download the original file.

The extracted-text preview is useful for confirming that headings and important passages are present before generation. A visually correct original file can still produce incomplete extracted text, especially when a PDF contains scanned images rather than selectable text.

DOCX extraction preserves literal comparisons such as `2 < 3`, code examples
such as `<script>plain text only</script>`, Unicode and entity notation as
written text. These are course evidence, not executable HTML. Check the preview
before generating grounded objectives or questions. Existing processed materials
are not automatically re-extracted when the parser changes; if an older preview
is missing passages, paste the complete corrected text as a new material and
assign it to the learning object before regenerating dependent content.

## Page numbers and source locations

PDF evidence retains page numbers when the parser can identify them. DOC/DOCX documents may not have stable printed page numbers, so their references can use sections or extracted chunks. URL and pasted-text materials use a section or chunk location. These differences are expected and do not by themselves mean grounding failed.

Visible chunk labels start at **Chunk 1** in both references and evidence graphs. They identify extracted sections, not printed page numbers.

## Replace or remove a material

Before removing a source, check whether learning objectives or questions cite it. Removing or replacing course evidence can make old references stale; regenerate or re-review dependent content afterward. A newly uploaded revision is a new material and is not automatically substituted into existing learning objects.

## Material troubleshooting

- **Unsupported file:** convert the source to PDF or DOCX and try again.
- **File too large:** reduce the file size or split it into coherent parts.
- **URL rejected:** use an allowed static page/direct PDF, or download and upload the content.
- **Preview is empty or garbled:** use a text-based/OCR version of the PDF or paste the important text.
- **No useful references:** confirm processing completed and the material is assigned to the current learning object.

## Extract images from uploaded materials

Uploaded **PDF** and **DOCX** materials can supply real images for material-image Multiple Choice. Wait for material processing to complete and assign the source to the Learning Object. Text search/RAG and image extraction are separate: an extracted image does not prove that the source text is ready or that every page has been checked.

PDF choices are whole-page images from up to the **first 12 pages**, within size limits. Choose the page containing your diagram; CREATE does not automatically crop individual figures. DOCX choices are actual embedded **PNG or JPEG** images from the document body, with nearby text and available captions. Remote image links, SVG/vector images and headers/footers are outside this first version. Direct image-file uploads are not added by this feature.

In **Manual Mode → Multiple Choice → Single answer**, enable **Use material image**. The picker shows only the current Learning Object’s assigned materials. **Reload material images** refreshes it. For an older processed upload, use **Extract images from …**; this reads the retained original PDF/DOCX without calling the question model. If the original is unavailable, upload it again and assign the new material.

**Some images were skipped during extraction** means the inventory is partial. Read the warning and select an available clear image, or upload a smaller relevant document. Extraction failures and unsupported sources do not become usable images automatically. DOCX image numbers identify embedded-image order, not printed pages.

上传材料看图出题：PDF 使用整页图，DOCX 使用真实内嵌图片；旧材料可点 **Extract images from …**，部分提取不代表所有页面都已检查。
