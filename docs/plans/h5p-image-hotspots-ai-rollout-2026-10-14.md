# Image Hotspots owned-media text AI rollout

Status on 2026-10-14: **this Image Hotspots milestone has completed staged
workflow acceptance**. The current normal-workflow catalogue has **40 registered
and accepted types**. Image Juxtaposition remains a separate, unregistered future
implementation leaf; **14 available native activities have no normal mapping**.
The broader H5P support goal is active. This acceptance is bounded to the
teacher-owned popup-reading template lane described below.

## Bounded activity and admission

Image Hotspots is a SUPPORT reading resource using H5P.ImageHotspots 1.10.17.
The initial lane requires a teacher-owned, saved local background image and
1–20 existing hotspots. Every hotspot must contain at least one meaningful
existing H5P.Text 1.1 body; the total is at most 40 Text bodies and 60 text
slots including optional headers. Existing local H5P.Image 1.1 popup children
may remain. These are application admission limits, not claims about the
native library's maximum size.

Only predefined/preset icons are admitted. Uploaded image icons, Audio/Video
children, remote content and media-only or header-only hotspots are outside
this first lane. Correct an ineligible source in the official editor, save it,
then reload the saved-template picker. Empty activities and another user's
content cannot provide a template.

AI revises existing optional popup headers within 120 characters and required,
nonempty Text bodies within 2,000 characters. Drafts contain a full outer task,
explanation and exact opaque text-slot patches. Trusted IDs, kinds, limits and
projected source text define the inventory; model-provided paths, coordinates,
child IDs or media are forbidden. Changed text is escaped to native markup;
unchanged projected text preserves the teacher's original markup and presence.
Task and optional manual explanation are plain text bounded to 2,000 and 5,000
characters. AI explanations must be nonempty.

The template's coordinate values including zero, hotspot/child order and
associations, UUIDs, background/popup images and exact bytes, alt/image titles,
icons, colors, behavior, accessibility strings and complete metadata/licenses
remain protected. AI does not inspect pixels, infer unseen visual facts or
generate images. The instructor must check the text-to-region associations.

## Workflow and container boundaries

Normal Manual Mode uses SUPPORT → Image Hotspots → Saved Studio activity →
Use saved media template. An immutable private version is selected under Saved
media template. Blueprint nativeTemplateVersionId is required; persisted
Question content holds only nativeActivityVersionId and a null authored key.
Missing, foreign, incomplete or wrong-library versions fail before generation
replaces existing questions. Source edits/deletion cannot change the pinned
copy. AI Auto Mode does not allocate Image Hotspots automatically.

Review edits the outer task and optional explanation without changing popup
reading. Regeneration revises those existing reading slots using selected
sources. Saved activity identifies the actual result; Open native preview
opens the real player. Studio Revise with AI adopts a protected accepted
baseline without a model call. Attach processed source materials and objectives,
request a reading revision, inspect the candidate and Accept changes or retain
the baseline, then reload.

Registered formats are Column, Interactive Book, Standalone and CREATE Canvas
LTI Mixed Activity. Column 1.18 and 1.20 admit the 1.10 child; Books 1.11 and
1.13 inherit those lists. CREATE uses healthy Book 1.11.8 rather than incomplete
1.13.5 compiled assets. Question Set 1.20 and 1.21 exclude this library. Mixed
Activity is a CREATE runtime, not an official H5P container.

The native activity has no score API, scored result or automatic all-hotspots-
viewed completion event. Reading popups does not verify an answer. Mixed
Activity excludes Image Hotspots from its grading denominator. PDF and Markdown
contain the outer task and Activity Notes only; native popup bodies, background
and popup images require the player/package. Paper exports do not reconstruct
media or fabricate a visual solution.

## Selected acceptance evidence

The leaf contract and canonical foundation have proportionate offline gates:
seven distinct suites, 365 tests, comprising the 159-case pure contract,
65-case canonical boundary, Agamotto/Memory/registry regressions and the focused
model HTTP regression. The selected raw reports are
output/h5p-ai-batch10/backend-canonical-integration-final.json and
output/h5p-ai-batch10/memory-model-http-regression-final.json; their selection is
recorded in backend-canonical-integration-summary.json. The first canonical
attempt is retained separately: three fixture expectations failed before their
correction; product validation was not loosened.

Root integration reports separately record eight core suites / 192 passing
tests, five HTTP/factory suites / 76 passing tests and two print-export suites /
12 passing tests. Their raw reports are backend-core-factories-native-final.json,
backend-http-factory-regression.json and backend-export-final.json in the same
output directory. These reports overlap other gates and are not summed here.
The initial native prompt exposed protected template structure; the corrected
prompt projects text slots only. A first Book-export failure came from a test
helper using the wrong chapter shape; correcting that helper changed no product
behavior. Initial reports remain preserved.

These foundation checks establish bounded schemas, real Mongoose ref handling,
strict actual-library checks, true server WeakMap materialization, private
ownership resolution, real PNG bytes and preservation rules. They are foundation
subsets, not additional tests to sum on top of the deduplicated backend union.
The final selected union is **76 distinct backend test files / 2,357 passing
tests**, recorded by root in output/h5p-ai-batch10/verification-results.json.
Frontend selection records
**23 distinct files / 334 passing tests** in frontend-summary.json. The
final accepted production Vite build passes, with Node 22.22.3 and exit code
zero in output/h5p-ai-batch10/production-build-accepted-final.json and its
production-build-accepted-final.log. It does not imply broad unrelated
TypeScript configuration repairs. These are the frozen Batch10 counts; future
registrations and test gates must not be retroactively added to this snapshot.

Instructor-facing help describes the actual picker, Review and conversation
labels, rejected templates and recovery. The focused CREATE Guide retrieval
suite passes **250 tests**, including 16 new Image Hotspots cases and unchanged
previous-workflow regressions. Selected raw evidence is
output/h5p-ai-batch10/help-retrieval-accepted-final.json, with scope and limits in
documentation-accepted-summary.json. Earlier pending-state and initial
248-pass/two-failure reports are retained:
an early bilingual limitation sentence fixes the Chinese excerpt boundary, and
the picker query now names its actual Blueprint context. Neither correction
changes retrieval ranking or product behavior. The current catalogue audit reports 38 native
direct-generation types, 11 template-required types, six manual-only types and
14 available native activities without a normal mapping. Registration and
completed acceptance are distinct concepts; both now count 40 normal types.

### Whole browser workflows

The accepted selection contains **eight distinct whole cases: six functional
and two authentication setups**. RAG text/PDF/DOCX, Column and Interactive Book
are selected from browser-rag-final-2026-10-14; Mixed Activity and authentication
are selected from browser-mixed-final-2026-10-14. There was **no single green
eight-case run**. A late repeated Mixed helper race in the earlier selection
does not make that partial case accepted; the fresh Mixed/auth three-case scope
is the whole passing evidence. browser-summary.json identifies exact selections,
attachments and all preserved attempts.

These are real application parser, Qdrant, controller/job, picker, save/restore,
Review, official editor and native player flows with deterministic model and
embedding fixtures. Normal generation retrieves selected vector evidence;
native Studio receives its actual selected material inventory. The fixtures
prove indexing/retrieval mechanics and filtering, not semantic vector relevance.
All three source formats exercise actual Revise with AI, source/objective
attachment, candidate preview, Accept changes and reload. Independent Advanced
Editor header edits/save/reload preserve normal Question references and the
teacher's remaining fields. Normal regeneration identical replay preserves the
result; changed intent and later teacher edits return conflicts.

Actual player evidence records **20 Hotspots loads and 156 popup open/close
cycles**, with real pointer/keyboard input, readable source-only bodies, images
and zero-coordinate controls. No Hotspots score APIs or scored/answered/completed
root events are invented. Two Memory companion loads complete four scored
games independently of the ungraded reading. **38 archive download checks**
verify versions, child identities/metadata, licenses, image associations and
bytes; this is an operation count, not 38 unique activities. Known official
Lumi entity/line-break serialization is admitted only where native saves
actually perform it; original normal/private parameters remain exact.

Signed anonymous assets, opaque generated frames, foreign/quiz/version/file
and cross-type denial, immutable colliding-media snapshots and source deletion
are whole-case assertions. The Mixed grading test uses the pure application
wrapper, real signed child players and a synthetic intercepted observation
endpoint. It establishes the local grading denominator, not an external Canvas
launch or grade passback. Healthy Book 1.11 is exercised; broken 1.13 is excluded.

### Configured-provider service supplement

real-provider-summary.json selects the reviewed, packaged normal path from run
30d52f60d40b482d8b654bbe49fe7b00 and the complete native save/export path from
native-only run e61c5fdb8a274b06b657af720b4099e8. Across the two explicitly bounded
runs there are **six real draft/review calls and 16 application embedding calls**,
with SDK retries disabled and at most 4,000 output tokens per model call.
The first native draft and review returned successfully but its whole path
failed a strict archive expectation after actual Lumi text entity encoding.
That known failure and all raw usage/response receipts remain preserved. The
second native-only scope establishes complete saved/exported acceptance without
repurchasing the already-passed normal path; no single full four-call run is
claimed green.

Both scopes use real text/PDF/DOCX parsing/indexing and independently scoped
retrieval with distinct real vectors and rejected foreign-owner decoys. The
normal draft uses both PDF pages and two complete references, preserving the
production three-reference cap; the native inventory uses all three formats
and four references. Independent semantic review accepts the source-grounded
text. Private normal and actual native Lumi packages contain the two exact
licensed teacher PNGs, zero coordinates, all child associations/metadata and
declared runtime dependency closure. These service checks do not claim image
inspection or establish physical image semantics.

Normal replay exercises the **actual durable generator receipt**, with zero
additional model calls. Native provider replay uses **only the local harness
cache**, with applicationReplayVerified false; application chat/candidate/Accept
evidence comes from the browser selection. The service harness composes normal
Question references from actual retrieved chunks; whole job/controller lineage
is browser evidence. Native service reference persistence is run-local evidence,
not an AuthoringVersion application receipt. Report flags classifying the
ungraded contract are distinct from the browser's actual event observations.

### Independent current namespace audit

The final read-only namespace-cleanup-audit.json observes **seven allocated
scopes absent**: five browser and two provider allocations. Mongo databases,
Qdrant collections/descriptors and exact temporary roots are currently absent;
ports 8051 and 8092 are closed. The exact preexisting **55 Qdrant collection and
three Mongo database name hashes are unchanged**, with no additions or removals.
This proof queries current state rather than trusting cleanup claimed flags.
The unattributed extra preexisting collection is preserved, not repaired to the
prior Agamotto count of 54. No preexisting record-checksum audit is claimed.

## Limits and next work

No external Canvas launch, grade passback, AI vision, new-image generation or
all-hotspots-viewed completion is claimed. Earlier accepted milestones and all
failed attempts are preserved. The current accepted lane excludes uploaded
icons, remote/audio/video content and hotspots without existing meaningful Text
bodies. Image Juxtaposition is unregistered, and the remaining 14 native
activities require their own scoped implementation and acceptance. Completing
this milestone does not complete the broader H5P support goal.
