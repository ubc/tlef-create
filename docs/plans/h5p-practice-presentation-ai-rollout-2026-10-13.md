# Arithmetic Quiz and Course Presentation AI rollout

The fifth batch adds two normal-workflow types and bounded native Studio AI
generation. At fifth-batch acceptance, the normal catalogue had 35 types; later
batches extend that catalogue separately. Arithmetic Quiz creates a
configuration for native mathematical practice; Course Presentation creates
reading slides grounded in selected materials.

## Text contracts and delivery

| Activity | Contract and purpose | Normal delivery |
| --- | --- | --- |
| Arithmetic Quiz | GAMIFY; plain intro up to 100 characters, arithmetic/linearEquation mode, four operations, three equation levels, fraction flag, integer maximum 2–100 | Standalone, CREATE Mixed Activity |
| Course Presentation | SUPPORT; 1–8 slides, unique title up to 120 characters and text up to 4,000 characters | Column, Interactive Book, Standalone, CREATE Mixed Activity |

Both authored keys are null, for different reasons. Arithmetic's native runtime
generates random operands, choices and mathematical answers, and scores the
learner's actual choices. It does not accept fixed questions, authored operand
ranges or a course-derived static key. Multiplication and division have an
81-problem pool, so the maximum is a ceiling. Native Retry resets the score and
replays the same generated problems; a fresh player generates a fresh set.
Bundled runtime sounds are interface assets rather than authored media.

Course Presentation's compact path creates visible AdvancedText reading
elements with application-owned layout, IDs and navigation. It does not create
embedded assessment questions, authored HTML, images, audio, video or URLs. The
reading resource is ungraded and is excluded from Mixed Activity's grade
denominator. Arithmetic remains scored in that composition despite its null
authored key.

Installed Column 1.18 accepts Course Presentation 1.26, and Column 1.20 accepts
1.27. Neither allows Arithmetic Quiz. Interactive Book 1.11 uses Column 1.18;
1.13 uses Column 1.20 but lacks compiled runtime assets. Normal exports use the
healthy existing Column 1.18/Interactive Book 1.11 with Course Presentation
1.26.3. Studio uses healthy native 1.27.25. Explicit native aliases retain
normal catalogue availability and semantic review while preserving exact
library versions in native drafts. Both installed Question Set allowlists
exclude both new activities.

## Workflow integration

Shared contracts cover AI response validation, raw manual create/update,
Mongoose persistence, review editing, native conversion and semantic review.
The frontend capability matrix, generation purpose defaults, Blueprint choices,
add/edit cards, chapter compatibility and interactive review all use these
contracts. Studio generates compact content for new drafts, then converts it to
the explicitly selected native version. Accepted text-only native templates
retain unrequested text, ordering, layout and interface settings. Media-bearing
or assessment-child templates are rejected by this compact path.

Historical Arithmetic records use operation-valued `quizType` and
`numQuestions`. Read/export conversion preserves that operation and count in
the new native settings contract; new authoring remains strict. The old
`maxNumber` field never reached the native generator, so the compatibility read
does not claim to support that range.

PDF and Markdown export all Course Presentation slide titles and bodies, using
Activity Notes in answer exports. Arithmetic exports an honest practice
settings sheet and runtime-key explanation, without fabricating a fixed
worksheet. Help pages explain the actual editor labels, native scoring/Retry,
slide navigation, material evidence and container/version constraints; retrieval
regressions cover the new terminology.

## Verification

Verification evidence is recorded in `output/h5p-ai-batch5/`. Browser
fixtures exercise real controllers, parsers, Qdrant retrieval, persisted jobs,
references and installed native players; separate bounded live-provider runs
verify real embeddings and AI generation/review with synthetic material only.
The latest passing per-file backend selection contains **40 suites / 966 tests**:
39 broader suites passed 959 tests, then a six-suite 112-test check validates the
changed outer prompt and preview storage guard. A final 198-test help retrieval check adds one optional-explanation recovery
regression. The selection counts overlapping suites once. Frontend evidence contains **11 suites / 152 distinct tests** across
the original 146-test run and a changed three-suite 46-test run with six added
cases. Production builds are exercised by the browser runner. Full project
`tsc` was not re-established; previously reported repository-wide TypeScript
6/JSX/test/store/legacy-union errors remain outside this batch.

All **four real configured-provider paths** passed generation, independent
semantic review, source persistence and package validation: two normal paths
and two native Studio paths. Every run parses and indexes text, DOCX and a
two-page PDF, verifies source ownership against an indexed foreign-owner decoy,
checks real vectors are distinct, and preserves citation metadata. A DOCX source
is parser-only in the live supplement; the browser suite also generates the
fractional-equation activity from actual DOCX evidence. Normal generation uses
scoped Qdrant retrieval; Studio uses bounded context from selected completed
materials, with its own persisted source references.

The three live runs record eight draft and four review calls, plus 24 guarded
embedding calls. The first run accepted both native drafts but rejected both
normal responses before saving. First normal raw output was not retained. A
normal-only reproduction preserved two valid **bare content objects** and their
strict-parser rejection: the prompt's last schema described content without the
required outer task/explanation fields. The normal prompt now ends with the
full outer schema. A final normal-only run accepts both complete responses; no
native draft was regenerated, and missing fields are never synthesized to
accept incomplete responses. Four original offline packages preserve reviewed text and settings, exact main
dependency versions, all declared JS/CSS and zero AI-authored media. The original
QA normalization regenerated Course Presentation native child IDs; those
archives do not establish byte-identical reviewed parameters. The current-tree
recheck separately validates and packages the original reviewed parameters
without that normalization step. The QA exact-version packager keeps editor assets in the
archive without treating their dependency closure as learner runtime preloads.

Initial browser tests observed correct playback but caught an uncaught
GuidedTour storage exception in normal Standalone, Interactive Book and Mixed
Activity. The installed library tries to read `window.localStorage` before its
intended dummy-store fallback; an opaque sandbox origin throws at that getter.
An application-owned guard, injected before runtime scripts, supplies ephemeral
per-document storage only for this opaque-origin SecurityError. Accessible
storage and ordinary-origin Studio behavior remain intact, and iframe origin,
cookies and permissions are not changed. Tests load the actual GuidedTour
library with a throwing getter, and final browser checks retain zero page-error
assertions and the opaque sandbox policy. No vendored runtime was changed.

## Final browser acceptance

The final selected reports are `playwright-grounded-final.json` (34 passing
executions), `playwright-prior-custom-final.json` (10), and
`playwright-arithmetic-presentation-final.json` (8). They cover **40 distinct
functional cases and two distinct authentication cases**; 52 passing executions
include repeated new cases and auth setup. Sixty archive checks include those
repeats; 52 exclude the repeated new-case checks. The strict material/RAG run
uses deterministic model and embedding fixtures, while parsers, Qdrant,
controllers, jobs, persistence and native players are real. The separately
accepted real-provider paths above validate the configured AI and embeddings.

New browser acceptance imports actual text for addition, DOCX for basic linear
equations with fractions, and a two-page PDF for three reading slides. Each
passes objectives, Blueprint, streaming normal generation, evidence resolution,
manual edit/save/reload, native preview, Studio conversational generation,
save/restored native version, playback and export. CP Column/Interactive Book
packages retain native 1.26; Studio standalone retains 1.27. Arithmetic rejects
Column/Interactive Book/Question Set; CP rejects Question Set. Mixed Activity
keeps Arithmetic scored and reading slides ungraded.

The final observed players record five genuine Arithmetic players with 20
independently computed problem attempts, five partial 1/2 results and five
Retry 2/2 results, with root `answered` statements. Retry reuses each player's
two generated problems. Five CP players navigate 0→1→2→1→0, retain all slide
text, report score/max 0/0, and instantiate only AdvancedText children. Exact
main dependency versions, runtime `libraryInfo.versionedName`, saved/restored
native library and iframe policy all pass. Production builds pass at browser
startup; no runtime errors remain. External Canvas launch/grade return and
external H5P hosts were not tested.

Initial GuidedTour failures and a later test-only manifest assertion mismatch
are retained in raw reports. H5P manifests legitimately use string version
numbers; the exact-version assertion now accepts their canonical string/number
representation while continuing to reject incorrect minors or duplicate main
dependencies. The final fresh eight-case run executes those strengthened
assertions successfully.

## Remaining activities

At fifth-batch acceptance, the catalogue audit counted 55 usable native Studio
types. Excluding the three existing container formats, 19 native activities
remained unavailable in the normal workflow: Audio Recorder, twelve media/external template activities and
six manual media activities. This counts native activities, including resources
and recording tools, rather than only scored questions. See
`output/h5p-ai-batch5/catalog-audit.json` for the exact list.

## Service isolation

The fresh read-only baseline contains 57 Qdrant collection names and three
MongoDB database names. Tests allocate fresh receipt-owned namespaces and
temporary uploads. Cleanup is scoped to those exact allocations; unrelated
collections are not removed to restore a global count. Final audits compare
name hashes and test receipts, not checksums of all preexisting records.

An independent final audit confirms all five browser-run and three live-run
MongoDB/Qdrant namespaces and temporary upload roots are absent, and ports
8051/8092 are closed. Existing MongoDB/Qdrant services remain running. All 57
baseline Qdrant name hashes and all three MongoDB name hashes are preserved.
One additional collection appeared that matches none of this batch's allocation
receipts; attribution was not established, and it was not deleted. The final
Qdrant count is therefore 58, with no unchanged-count or record-checksum claim.
See `namespace-cleanup-audit.json` and `service-audit-after.json`.

Completed on 2026-10-14. The consolidated acceptance record is
`output/h5p-ai-batch5/verification-results.json`. No commit, push, PR or external
deployment was requested; the implementation and evidence remain reviewable in
the existing working tree.

## Current-tree recheck on 2026-10-14

A separate recheck preserves the original fifth-batch records and packages in
place. The current working tree passes 13 backend files / 603 tests and seven
frontend files / 137 tests. A fresh browser run passes all eight cases: two
authentication cases, three complete material-to-normal-generation-and-Studio
conversation cases, and Column, Interactive Book and Mixed Activity playback.
Both browser launches build the production frontend successfully.

The three material cases now explicitly click **Accept changes** in the real
Studio conversation, verify the accepted current version and cleared candidate,
then reload, play and export that accepted native version. This stronger check
passes all five selected executions, including authentication setup. These
replace the corresponding three earlier functional cases when counting unique
coverage; the combined selection contains six functional and two authentication
cases, not thirteen distinct cases. Text exercises arithmetic addition, DOCX
exercises basic linear equations with fractions, and a two-page PDF exercises
reading slides. This is not a full two-types-by-three-materials cross product.

The browser model and embedding responses remain isolated deterministic
fixtures. Parsing, chunking, Qdrant indexing, material assignment, objectives,
Blueprint, streaming jobs, question/source persistence, evidence resolution,
editing, accepted Studio versions and installed native players are real. Normal
generation uses scoped Qdrant retrieval; native Studio uses bounded context from
the selected completed materials. The four earlier accepted configured-provider
service paths remain separate evidence; no new model or provider embedding call
was needed for this recheck.

Four reviewed real-provider outputs were repackaged offline using current
validation and dependency resolution. Native parameters, including their
reviewed child IDs, are retained exactly in the new packages. Every declared
JS/CSS asset exists, the selected library versions are exact, and authored media
is absent. The original records and packages retain their recorded hashes.

Both new runs removed only their allocated MongoDB database, Qdrant collection
and temporary storage. Each after-audit confirms the exact baseline namespace
names: 54 Qdrant collections and three MongoDB databases. Ports 8051 and 8092
are closed afterward. This does not claim checksums of preexisting database
records. Existing backing services remain running.

The new consolidated record is
`output/h5p-ai-batch5/recheck-2026-10-14/verification-results.json`. External
Canvas grade return, external H5P hosts and a full-project TypeScript pass remain
outside the verified scope. The broader catalogue expansion is still ongoing.
