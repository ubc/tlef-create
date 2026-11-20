# Image Pair owned-media task AI rollout

Status on 2026-10-14: **Image Pair milestone acceptance complete**.
The current snapshot is **42 registered normal types / 42 accepted types**,
with **12 available native activities without a normal mapping**. The broader
H5P support goal remains active. Batch11
Juxtaposition's accepted 41-type records and earlier accepted batches remain
frozen; this registration does not retroactively change their counts.

## Bounded teacher template

The normal type is image-pair, exact H5P.ImagePair 1.4.0, GAMIFY, template-required
and graded by its native learner runtime. Only Standalone and CREATE Mixed
Activity support it. Column 1.18/1.20 and Question Set 1.20/1.21 do not allow
this library; Book 1.11/1.13 inherit the Column restriction. Mixed Activity is
an application runtime, not an official H5P container.

An admitted source has 2–100 original teacher-defined pairs, real local images,
required task instructions and a saved native retry choice. Its cards contain
flat image/imageAlt and optional match/matchAlt file fields. They do not contain
H5P.Image children or invented subContentIds. When match is absent, the native
game uses the same image for its partner. Public summaries expose pairCount
and imageCount; private cards remain empty rather than exposing the pairing
key. A pair supplies two playing cards, so file count and playing-card count
are different facts.

Only one existing required task-description slot can be revised. The model
receives the exact trusted opaque ID, existing task text and selected course
evidence, not images, paths, indices, alt text or matching keys. Full ephemeral
drafts contain required outer questionText/explanation and exact textPatches.
Stored Question content contains only nativeActivityVersionId, with a null
authored answer key. Blueprint nativeTemplateVersionId is mandatory.

The slot and outer task have a 2,000-character plain safe Unicode/NFC limit;
the native description cannot be cleared. Native instructions are single-line:
generated CR/LF/CRLF breaks become spaces, with the raw bound enforced before
folding. Existing native sources with literal or decoded line breaks are refused;
resave a single line with word separators in the official editor, then Reload
saved templates and pin again. Outer task/explanation multiline text is unchanged.
AI explanations are required and
bounded to 5,000; manual explanations may be absent or empty. Trusted review
inventory supplies the exact ID, kind and limits before the first review.
Changed text is escaped for the native plain-text sink without adding p/br
markup. Images, exact bytes, original image/match associations, pair order,
alt text, dimensions, copyright, complete metadata/licenses, localization
and settings remain teacher-owned. AI does not inspect images, certify their
meaning, generate media or invent pair answers.

The installed official editor flattens the retry setting to a boolean. Both
true and false are legitimate: true shows Retry, false suppresses it. Missing
or noncanonical object settings are outside this initial lane. The exact 1.4.0
client library-data response supplies maxLength 2,000 instead of the implicit
255. Server LibraryManager semantics retain the original missing maxLength;
the private policy enforces decoded plain-text limits independently. This
prevents Lumi from clipping a valid 2,000-character task after entity escaping.
The editor-model response alone prepares raw double quotes for its initial
HTML attribute, without altering stored text or protected teacher parameters.
An application client widget subtype inherits the real official Text DOM and
validation. It encodes the validated plain value once, preserving literal
entity-like wording through ordinary Save/reopen. The authenticated support
script appears in both outer and editor-iframe asset lists; base Text remains
unchanged. No vendor source, other-field semantics or exported packages change.

Native Studio semantic review uses dedicated production guidance for the exact
H5P.ImagePair 1.4 representation. It reviews the merged native taskDescription
and title against selected sources and the instructor request; it does not
demand compact opaque IDs or an authored key after the trusted patch is applied.
Teacher image meaning still requires human inspection. Source facts recalled
in instructions are not automatically graded: Check grades the preserved pairs.
Unsupported facts, contradictory instructions and misleading grading claims
still fail the independent semantic verdict. The provider harness uses this
same production guidance rather than adding a special reviewer override.

The real Check emits root completed xAPI raw/max points against teacher-defined
pairs; maximum is valid teacher pair count. Image Pair has public
retry/showSolution/displayResult, with no getScore/getMaxScore/resetTask getters.
CREATE must consume genuine root events rather than fabricate those APIs.
Authored key null does not make this game ungraded: Mixed includes its native
score in the denominator. A written handout has no separate visual answer key.

## Workflow integration

Manual Mode → GAMIFY → Image Pair → Saved Studio activity → Use saved media
template pins a private immutable version, selected under Saved media template.
An earlier pin can be reused. Missing, foreign, wrong-type or incomplete pins
fail before saving/generation replaces existing questions. AI Auto Mode does
not allocate an unbound template. One row item is one game, not a pair/file
count; Standalone has one row with count one. Source edits or deletion leave
the immutable copy intact. Reload saved templates refreshes completed sources.

Manual creation reuses an owned pin unchanged. Normal Review edits outer
task/explanation without rewriting the saved native instructions; regeneration
revises that slot using selected sources. Saved activity displays actual
pair/image-file counts. Open native preview supplies the real matching game.

Revise with AI adopts a saved owned baseline without a model call. The teacher
attaches processed sources/objectives with + or @, requests a description
revision, reviews the candidate, chooses Accept changes or retains the baseline,
then reloads. Protected image or matching changes use the official editor.
These normal and saved Studio conversation paths have completed staged
application acceptance, with separate configured-provider evidence below.

PDF and Markdown retain the bilingual outer task and Activity Notes. Notes
explain runtime matching points and Retry only when teacher-enabled; they do
not reproduce private instructions, images, visual pair solutions or version/
file identifiers. The runtime remains graded even though print uses notes.

## Offline foundation evidence

The selected canonical gate passes **seven distinct files / 351 tests**, including
**82 new Pair cases**. Actual generic Mongoose Question/Quiz/private-version
casting and hydration retain ref-only content, derived null key, source/page/
section/usage metadata and pinned custom-only rows. No model or
questionContentService schema edits were required. Strict primitive type
resolution, required pins/Auto exclusion, exact owner/quiz/library checks,
cross-type cache isolation, malformed historical-read preservation and prior
Memory defaults/errors remain covered.

Actual WeakMap materialization retains the flat image/match associations,
alternative text, copyright/full metadata and four real PNG files. Both
retry booleans and absent optional match fields survive. Forged raw objects
and copied materialized objects cannot supply native parameters. See
output/h5p-ai-batch12/backend-canonical-integration-summary.json and its
per-file raw selection. Its first single failure is retained: an Auto test
used Ordering as a Standalone fallback, although the matrix excludes it;
Find the Words corrected the fixture without a product change.

The new export integration passes **12 tests**: actual Standalone
document/preview/ZIP for both retry choices, original pair/media/meta
preservation, exact 1.4.0 root, no invented Image dependency, repeated-image
absence, public count privacy, unsupported containers and two-item Standalone
refusal, and actual Unicode-extracted PDF plus Markdown in all three modes.
Declared dependency JS/CSS and active CSS resources are checked. Initial three
asset-scanner failures are preserved: deprecated URL-encoded references were
inside CSS comments, so the scanner now ignores nonexecuting comments while
still rejecting a missing active resource. Production/vendor code was unchanged.
See output/h5p-ai-batch12/backend-pair-export-first.json and
backend-pair-export-final.json.

The existing pure contract/policy activation subset passes **158 tests** with
only stale inactive headings and the unregistered-adapter expectation updated.
Its exact patch/assets, metadata/media rejection, real native/editor retry and
completed-score proofs remain intact. These are not new physical-browser or
provider tests. The separately owned private/durable subset passes **112 tests**
across three files, covering store45/generation31/regeneration36, real PNG/
Mongoose handling, all four earlier owned-type denials, required slots,
references/usage, receipt replay and regeneration CAS. Counts here are scoped
subsets; the final root deduplicated union is separate.

The root-owned earlier native-review selection passes six files / 210 tests,
including nine actual production prompt/verdict regressions, existing native
strategy and semantic checks, and the bounded harness/pin/baseline gates. See
output/h5p-ai-batch12/native-review-final.json. The earlier ordinary editor-limit
selection passed three files / 26 tests; that raw receipt remains
editor-limit-final.json. Subsequent read-only review found real text issues:
source line breaks collapsed adjacent words in the single-line input; a shared
server maxLength clipped escaped entities; raw quotes truncated the initial
attribute; and the base widget's unescaped ampersand callback changed literal
entity wording. The current client-only hook, quote response preparation,
dedicated real Text subtype and single-line slot contract supersede that earlier
shared server-hook approach.

The independent actual editor roundtrip suite now passes **26 tests**. One
Node22 subprocess loads the full vendored jQuery/editor/Text scripts and the
production subtype, with actual FileLibraryStorage/LibraryManager/Enforcer.
It verifies draft → exact policy patch → Lumi → actual input/change callback
→ ordinary submitted field → Lumi → slot read/no-op/reopen. ASCII and Chinese
2,000-character tasks, all-ampersand/quote/apostrophe/comparison-symbol extremes,
near-limit suffixes and literal entity wording survive exactly. Both retry
booleans and protected image/match/license fields remain intact. Raw/encoded
source line breaks are refused, draft breaks fold to spaces, outer multiline
fields remain unchanged, and 2,001-character input still fails. Base Text
constructor/validation are not replaced. See editor-text-roundtrip-final.json.
Two initial JSDOM/Jest loader failures and the actual 25-pass/one-fail literal
entity receipt remain preserved; the native subprocess resolved only the loader,
while the production subtype resolved the real entity defect.

These selections overlap earlier foundation files and must be deduplicated
in the final acceptance union. They remain offline evidence, separate from
the accepted whole-browser and configured-provider gates below.

The narrow catalogue-activation regression passes seven selected cases across
two files; 37 unrelated cases were intentionally skipped in this focused run.
Both promoted owned-template types are excluded individually from the manual-only
assertion, while every unpromoted editor-only activity remains manual. Pair's
fresh generation without a template fails before a model call. See
output/h5p-ai-batch12/backend-catalogue-activation-final.json.

CREATE Guide retrieval passes **293 tests**, including 24 new Image Pair cases
and a teaching-purpose row check for GAMIFY rather than SUPPORT. Its current
current counts match registered 42 and accepted 42; all
earlier accepted help terminology remains covered. The first four stale
41-type count expectations are retained in help-retrieval-first.json; only
current catalogue assertions were updated. The earlier 289-pass receipt remains
help-retrieval-final.json. Four single-line, source-recovery, literal-character
and input-limit cases were added in help-retrieval-text-boundary-final.json and
documentation-text-boundary-summary.json. Final accepted wording is checked by
help-retrieval-accepted-final.json. Earlier documentation hashes remain in their
original receipts as pre-repair and pre-acceptance snapshots.

The actual read-only catalog snapshot is **38 native direct-generation /
13 template-required / four manual-only / one unavailable retired type**.
There are 12 unmapped usable activities (eight template-required and four
manual-only). Its evidence is
output/h5p-ai-batch12/catalogue-audit-pending.json.

## Whole-browser acceptance

The second isolated application run, 3d4dc199, passes **one complete eight-case
suite**: six functional cases plus two authentication setups, with no failed,
flaky or skipped cases. This is a single full run, rather than a union of partial
successes. Text/DOCX/two-page-PDF RAG cases exercise normal pin/save/reload/
generate/edit/regenerate/replay and actual saved Studio adoption/chat/candidate
Accept/reload. Selected-only source references, both PDF pages, private signed
images, wrong-owner/quiz/type denials and unchanged pinned sources are checked.
Standalone and Mixed are the only admitted formats; Retry-disabled playback
has its own whole case. Evidence is browser-summary.json,
browser-selected-evidence.json and browser-second-2026-10-14/playwright.json
under output/h5p-ai-batch12/.

The run records **18 Image Pair player executions across 16 distinct records**,
52 genuine Pair root completed events, 34 physical drag placements, 52 native
keyboard pair placements, 34 Retry actions and one Show Solution. Trusted input
includes 66 ArrowRight, 35 ArrowLeft, 156 Home, 52 End, 104 Enter and 69 Space
events. Native scores cover 0/2, 1/2 and 2/2; Retry-disabled Show Solution does
not rewrite its submitted partial score. Two Memory companion executions
produce four independent root completions. No native placement/score methods
are replaced.

The browser verifies 38 archives with 38 distinct ZIP hashes, 152 packaged PNG
byte checks and 80 runtime image checks (72 Pair and eight Memory). Four distinct
Pair PNG hashes supply the teacher template. Three actual Advanced Editor
save/reopen paths retain media, matching and licenses; one uses exactly 2,000
visible characters with literal entities, ampersands, math symbols and quotes,
including an actual raw native PATCH. Three saved chat Accept/reloads, three
durable regeneration/replay/conflict paths and three full private-security
closures pass. There are no uncaught page errors or native placeholders; the
container cases also capture every console.error and record none.

Mixed uses actual signed native children in the unchanged application shell,
loaded through a real loopback opaque wrapper. Two native Pair scores plus
Memory produce **5/5**, observed twice at a synthetic POST endpoint. This proves
the grading denominator and real event routing; it is not an external Canvas
launch or grade-passback test. The first application run's five QA keyboard-entry
focus failures remain preserved and excluded from acceptance.

This browser run uses deterministic model/embedding fixtures. Its RAG checks
prove actual parsing, indexing, material filters, source metadata and workflow
mechanics. Identical fixture vectors do not test embedding semantics, and the
fixture LLM does not test the configured provider. The separate supplement uses
real embeddings and independently reviewed provider outputs; it is not a broad
retrieval or model-quality benchmark.

## Configured-provider acceptance

The single bounded run f99564fac1114eac9d2a0a1e0b2347c5 passes both paths with
**four real model calls and eight application embedding calls**: one normal
draft plus independent review, and one native draft plus independent review.
SDK retries and implicit regeneration are disabled. Actual text, DOCX and
two-page PDF parsers feed a scoped Qdrant collection; distinct genuine vectors,
per-format retrieval and foreign-owner/decoy denials pass. Normal generation
uses the two PDF page references; native context uses all three source formats
with four inventory references. The normal source-reference cap is unchanged.

Both reviewed results save and package the exact reviewed task wording with
two original teacher pairs, four real licensed PNGs and 30 declared runtime
asset checks each. Normal replay uses its actual durable application receipt
and buys zero additional calls. Native replay is a local harness cache with
applicationReplayVerified:false; actual native chat adoption/Accept/reload is
proved separately by the browser gate. The provider script does not play or
score the runtime. Raw synthetic outputs, usage and saved archives remain at
output/h5p-live-image-pair-f99564fac1114eac9d2a0a1e0b2347c5/; report.json records
both successes and these qualifications.

## Cleanup and limits

The independent root read-only namespace audit passes all three allocations:
both browser attempts and the configured-provider run. Each allocated database,
vector collection/descriptor and temporary root is absent. Current **54 Qdrant
collections / three Mongo databases** match the exact baseline name hashes,
with ports 8051 and 8092 closed. The audit does not rely on cleanup-claimed flags,
delete preexisting resources or claim record-level checksums. See
output/h5p-ai-batch12/namespace-cleanup-audit.json. Earlier unsuccessful attempts
and historical batch baselines remain unchanged.

Acceptance applies to this bounded owned-template task-instruction lane.
Teacher images and matching answers are preserved, but neither AI review nor
the synthetic geometric fixtures certify their visual meaning or instructional
correctness. Inspect the actual teacher game yourself. No images are generated,
no image understanding is claimed, and no external Canvas launch/passback or
external-host editor compatibility is established. CREATE's client editor
support is not added to exported standard H5P library bundles. The remaining
12 unmapped activities and inactive Find the Hotspot leaf are outside this
accepted milestone; the broader H5P support goal continues.

## Final automated acceptance selection

The final complete-file backend selection contains **108 distinct files and
3,652 passing assertions**, including the 293 help-retrieval assertions. One
latest passing whole-file result is selected per file. The raw broad run's six
failed assertions remain preserved; four complete focused file runs (210
assertions) supersede them. Two stale expected values were updated for the
intentional single-line text contract and exact application-owned editor script;
the other two complete files passed unchanged on rerun after timing failures.
No failed subcases are discarded within selected files.

Frontend acceptance is **26 distinct files / 387 passing assertions**, with all
354 captured source hashes unchanged. The final production Vite build succeeds
with all 365 captured source/help files unchanged during and after compilation.
This does not claim a whole-project TypeScript check. See
output/h5p-ai-batch12/backend-acceptance-selection.json and
output/h5p-ai-batch12/verification-results.json for the final deduplicated
selection, source receipts, browser/provider/cleanup links and qualifications.
