# Coverage Map and Source References

Coverage tools show how course evidence flows into objectives and questions. They support review and explanation; they do not automatically certify factual accuracy or instructional quality.

## Coverage Map

Choose **Coverage Map** in the Quiz header, above the five workflow steps, to inspect relationships among assigned materials, learning objectives, evidence, and generated questions. This supporting quality tool is available after you create learning objectives. Use it again after question generation. **Return to** in the header takes you back to the workflow step you were using.

In Graph view, CREATE fits the complete map into the canvas when Coverage Map becomes visible. Drag nodes to rearrange the map, pan or zoom the canvas, select a node to inspect its properties and direct relationships, and double-click a node to isolate its one-hop neighborhood. Use Node Labels and Relationship Types to filter the map, search for a visible entity, and choose **Show complete map** to reset exploration and fit all nodes back into view. Evidence nodes with a resolved material can open the cited source.

The lines are generated from saved evidence and coverage relationships. CREATE does not let an instructor draw an arbitrary new line in this view because an unsaved line would falsely represent source support; update the objective, Blueprint, question, or source reference that owns the relationship instead.

Objective labels use the current displayed sequence, starting at **LO 1**, consistently with the Blueprint. Evidence chunk labels start at **Chunk 1**; a chunk number is not a PDF page number. Named sections keep their actual section titles.

Look for objectives with no evidence, objectives with no questions, heavily reused source passages, and clusters of questions that test the same subpoint. A sparse map can indicate missing coverage; an extremely dense area can indicate duplication.

## Learning-objective references

Objective references point to excerpts used during objective generation or enrichment. Open a reference to review its material, page or section, and surrounding text. If the excerpt does not support the objective, edit the objective, assign better evidence, or regenerate with clearer constraints.

## Question evidence graph

In Review, open the evidence graph for one question. The graph uses the same drag, zoom, filter, selection, and relationship-line interactions as the full Coverage Map, but starts with only that question's relevant neighborhood. Select an evidence node and choose **Open cited source** to inspect the source preview.

The evidence graph is question-specific, while Coverage Map summarizes the learning object. Use the graph for close review and the map for balance across the whole design.

## PDF page highlighting

When a PDF reference has a valid page number, CREATE opens the owned source file near that page and highlights the best available excerpt. Extracted PDF text and rendered page text can differ in whitespace or line breaks, so the highlight may cover a nearby passage rather than an exact character range.

DOCX, URL, and pasted-text materials do not always have a stable printed page. Their preview uses the available extracted section or chunk instead.

## Help citations are different

Source cards in CREATE Guide cite this product manual. Selecting one opens the Help Center and highlights the cited manual section. Learning-objective and question references cite course materials and open the source-reference preview. The two reference systems intentionally use different destinations.

## Resolve weak or missing evidence

Question retrieval searches within the assigned materials before selecting the most relevant excerpts. Higher-scoring content from another course does not displace the selected course's sources. This scope still cannot guarantee that a relevant passage exists or that an AI answer interprets it correctly.

1. Confirm the source finished processing and is assigned to the learning object.
2. Preview the extracted content and locate the expected passage.
3. Remove duplicate or irrelevant sources.
4. Enrich or regenerate the objective, or regenerate the question with a clearer focus.
5. Re-open the reference and verify the new evidence before export.
