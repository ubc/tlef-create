# Text Drag and Drop AI support — batch 7

Status: complete. Implementation, provider, package, portable layout and real-browser gates passed. The broader H5P support goal remains active.

## Contract and containers

`drag-and-drop`, labelled **Text Drag and Drop**, generates 2–6 one-to-one text pairs. A pair stores `draggableText` (120 characters), `dropZoneLabel` (160), a source-grounded `explanation` (1,000) and an optional `tip` (500). The actual task is plain text up to 2,000 characters; the manual outer explanation can be empty or up to 5,000. Both sides are distinct after trimming, NFC normalization and case normalization. The stored answer is a grouped `[draggableText, dropZoneLabel]` array for each pair.

It belongs to **Gamify** and supports Column, Interactive Book, Question Set, Standalone and CREATE Mixed Activity. Normal generation pins installed `H5P.DragQuestion 1.14.22`; native Studio selects `1.15.16`. Native collection parents resolve an explicitly compatible version rather than treating minor versions as interchangeable.

CREATE generates escaped text children, a genuine task caption, a rotated bank, geometry, IDs and correct-element indices. No image, background, audio or model-generated geometry is needed. Every draggable can be placed in every zone; each zone holds one item. The native engine scores one point per correct pair, penalizes a wrong placement and floors the score at zero. Retry clears placements and score. Existing owned native media templates keep their separate, verified-file editing path; the normal contract remains text-only.

## Repairs and verification

The normal adapter, model/schema, raw API checks, LLM response validation, semantic review, frontend plan/manual/review editors, help retrieval and PDF/Markdown exporters share this contract. Questions-only print separates a rotated bank from targets; answer output preserves exact labels and explanations.

Package testing caught an older hardcoded Question Set conversion branch that omitted new Drag and Drop children. It now uses the registered converter, and packages/chapter regressions check that pairs remain present.

Maximum-length text testing exposed overlapping CJK instructions and clipped target labels. The converter now wraps escaped text into native paragraph blocks and budgets the instruction, label, bank and target heights using the installed EM geometry. Native padding fits inside the target. This repair travels with exported content and uses neither a vendor change nor preview-only styling. Both installed engines preserve the full 2,000-character CJK task, 120-character draggable text and 160-character Latin labels at a 620-pixel viewport.

The recorder companion Book exposed a separate same-origin iframe failure: the native Book could listen to the parent hash but the sandbox prohibited navigating it. Application-owned support retargets the installed Book's public hash listener to its player window after factory construction. It preserves native instances, scoring, classes and sandbox permissions. Actual navigation changes chapter 0 to 1 and leaves the outer URL unchanged. The ordinary Studio renderer loads the same support. A real 1.11 runtime unit proof also checks Previous, the opaque fallback and passive parent events; 1.13 wrapper identity is VM-tested only because that installed descriptor lacks its declared browser bundle.

The first configured native review confused application-generated HTML, EM geometry and index encoding with forbidden AI-authored fields. The review now grants a narrow representation distinction only when the exact installed native document matches the deterministic application converter after removing generated child IDs. It retains the original native document, instructor request, evidence and all correctness/count/feedback checks. Normal compact content, custom layouts, extra authored markup, malformed associations and media templates do not receive that distinction. The identical saved draft passed one bounded re-review.

Recorded evidence under `output/h5p-ai-batch7/`:

- Frontend: 16 distinct suites / 277 tests passed; build is coordinated by the browser launcher.
- Help and real PDF/Markdown export: three distinct suites / 266 latest tests passed, including Chinese text extraction, exact answer-label mapping and recorder Book navigation retrieval. These suites are included in the backend count.
- Backend: 49 distinct suites / 1,177 latest tests passed. `backend-final.json` deduplicates files across broad and focused runs, includes 14 Book navigation tests, and excludes the corrected VM-modules launcher-only diagnostic.
- Configured provider: two drafts, three reviews and six guarded embedding calls, yielding two accepted normal/native paths. Text, DOCX and a two-page PDF were parsed/indexed in a fresh namespace; source references and foreign-owner exclusions passed. The native draft and instructor request were reused without regeneration.
- Two offline packages preserve the accepted content and exact native version, every declared asset and zero authored media; no extra model calls.
- Unmodified native 1.14 and 1.15 engine proofs check wrong/partial/correct scores, Check and Retry. JSDOM does not establish physical pointer behavior or visual readability.
- Browser: nine distinct Drag functional cases and one recorder companion case passed, plus two authentication cases. Text/DOCX/two-page PDF imports exercise real parsing, indexing, objective/Blueprint generation, normal persistence, evidence resolution and native Studio conversation/save/reload. Browser model and embedding responses are deterministic fixtures; configured-provider acceptance is recorded separately.
- Twelve genuine Drag players performed 36 selected scoring rounds: wrong swap scores zero, a single correct placement scores one, and complete native keyboard placement scores two or six. Retry clears placements. Both maximum-text engines explicitly use Space, ArrowRight and Enter, with 27 trusted ArrowRight events each; earlier short-text profiles prove Space/Enter placement without claiming arrow traversal. Book aggregate and Question Set root completion each report 2/2.
- Twelve Drag archive checks cover 11 authored package scenarios, including the manual synthetic maximum-text native 1.15 import/playback/re-export. That stress package is not described as AI-generated. A separate recorder Book archive preserves Recorder, Documentation input and a Question Set assessment chapter. Its real local microphone/worker pipeline yields two WAV downloads; the quiz scores 1/1, resets and scores 1/1 again. Recorder itself remains ungraded.
- Raw initial failures remain available. They distinguish test observers/selectors from the repaired layout and Book navigation failures. The latest scoped run passes all five cases; `playwright-summary.json` selects and deduplicates earlier successful source/container profiles rather than declaring an earlier entire run green.
- Production build passed. All five browser namespaces and two provider/review namespaces, with temporary uploads, are absent. API/frontend test services stopped; preexisting MongoDB and Qdrant names remain exactly unchanged at three databases and 54 collections. The audit does not checksum every preexisting record.

The current catalog agrees on 37 normal AI types. Native Studio has 38 direct generation types, 11 template types and six manual types; one retired type is unavailable. Seventeen usable activities remain outside normal generation and require real media or an external resource. No full repository TypeScript pass, external Canvas launch or external-host runtime test is claimed.

The next audited bridge candidate is Memory Game with an owned, fixed media template. Its installed container lists allow Column and Interactive Book, while Question Set excludes it. It needs private immutable version/asset handling, bounded text adaptation and real media preview/export acceptance before normal type registration; the current count does not include that future work.
