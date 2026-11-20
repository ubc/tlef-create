# Image Juxtaposition owned-media text AI rollout

Status on 2026-10-14: **this Image Juxtaposition milestone is accepted and complete**.
The current normal-workflow catalogue has **41 registered / 41 accepted types**
and **13 available native activities without a normal mapping**. Normal RAG
generation and the saved native Studio conversation are accepted within the
bounded teacher-owned template lane below. The broader H5P support goal is
active. Image Pair is an unregistered candidate for a later batch and does not
advance these counts. Batch10 Image Hotspots and the fifth batch retain their
frozen historical acceptance snapshots.

## Bounded template and text contract

Image Juxtaposition is SUPPORT, ungraded and template-required, using installed
H5P.ImageJuxtaposition 1.5.4. The first lane requires a teacher-owned saved
comparison with two actual local images. It is admitted only in Standalone and
CREATE Canvas LTI Mixed Activity, not Column, Interactive Book or Question Set.
Column 1.18/1.20 and Question Set 1.20/1.21 exclude this library; Books 1.11/1.13
inherit Column's restriction. CREATE Mixed Activity is an application runtime,
not an official H5P container.

Only the single existing optional native taskDescription slot can be revised
or cleared. It accepts at most 2,000 plain-text characters, with safe Unicode,
trim/NFC normalization and no HTML/URLs. The full ephemeral AI response includes
required outer questionText, explanation and content.textPatches for the exact
trusted opaque ID once. The required outer task is bounded to 2,000 and the AI
explanation to 5,000; manual explanations may be absent or empty. The first
review already receives trusted IDs/kinds/limits rather than trying to infer
them from model output. Source rich text is projected to reading text; changed
text is escaped, while no-op projections retain original markup/presence.

The two images and their exact bytes, before/after assignment, labels,
alternative text, image titles, dimensions, child libraries/identities, slider
start including zero, orientation/color, behavior, accessibility strings and
complete metadata/licenses stay teacher-owned. Model paths, indices, coordinates,
native references, media or labels cannot authorize a patch. AI may invite
learners to compare the existing images; it does not inspect pixels, certify
visual differences, establish factual before/after changes or generate media.
The official editor handles protected media, label and settings changes.

The native resource has no automatic score or scored/completed result for
moving its slider. All-viewed completion and written visual answer keys are
not invented. Mixed Activity excludes it from the grading denominator.

## Workflow boundaries

Manual Mode → SUPPORT → Image Juxtaposition → Saved Studio activity → Use
saved media template creates an immutable private pin selected under Saved
media template. Missing, foreign, wrong-type or incomplete templates fail
before generation replaces existing questions. AI Auto Mode cannot allocate
an unbound template. A Standalone plan has one row with count one; that count
is one comparison activity, not two images. Editing or deleting the mutable
Studio source leaves the pinned copy intact. Reload saved templates refreshes
the source choices after completing and saving both local images.

Blueprint nativeTemplateVersionId is required. Persisted Question content is
only nativeActivityVersionId, with a null authored key. Generic Question, Quiz
and H5PMediaVersion casting/hydration support this representation without model
schema changes. Only actual server WeakMap materialization can supply native
params, the exact library and media manifest; forged raw JSON/clones fail.

Normal Review edits outer task/explanation without changing saved comparison
reading; regenerate to revise that description from selected course text.
Saved activity identifies the real two-image version and Open native preview
opens its comparison handle. Test pointer movement and Home/End/arrow keys,
read the task against source evidence and check the text/image association.

The upstream saved-label ARIA defect is reproduced independently. CREATE's
native and Lumi players apply a narrow exact-1.5 repair so assistive tools read
the teacher's literal comparison labels. Source/private params, vendor files
and exported bundles are unchanged. On another H5P host the unmodified bundle
may still announce encoded label characters; that host needs its own check.
Root's three focused native DOM files pass 24 tests, including both orientations,
Home/End, literal alt entities, unchanged params and the ungraded boundary.
This focused repair is not full application or external-host acceptance.

The separate offline Chrome selection passes five actual native cases: raw
normal/Lumi comparison parameters in both orientations plus a narrow 340-pixel
view. Pointer, Home/End/arrow/Shift-arrow controls, endpoint visibility, literal
saved labels/ARIA including ampersands and CJK, unchanged protected parameters
and absence of scoring/root completion are recorded in
output/h5p-ai-batch11/offline-native-selection.json. These served native fixtures
do not establish full application RAG/chat or configured-provider acceptance.

Saved Studio Revise with AI adopts a protected accepted baseline without a
model call. Attach processed source materials and objectives with + or @,
request a bounded reading revision, inspect the candidate and Accept changes
or retain the baseline, then reload. This route uses the existing authoring
conversation lifecycle, not a fabricated fresh image-generation shortcut.

PDF and Markdown preserve outer task plus Activity Notes only. The native
description, images, labels and slider require Preview or the H5P package;
paper exports do not recreate them or produce a visual solution.

## Foundation evidence

Seven distinct focused canonical/legacy suites pass **421 tests**, including
79 new Juxtaposition cases. The selected raw reports are
output/h5p-ai-batch11/backend-canonical-integration-first.json and
memory-workflow-guard-regression-final.json; their per-file selection is in
backend-canonical-integration-summary.json. These gates cover strict type/ref
checks, actual Mongoose new/hydrated Question/Quiz/private-version shapes,
source/page/section/usage preservation, unsupported-container refusal before
ownership resolution, required pins/Auto exclusion, exact-library denial,
cross-type cache isolation, real PNG WeakMap materialization, labels/metadata/
slider-zero preservation and unchanged Memory defaults/errors.

The pure contract's 153 cases are included in that 421-test subset, not an
additional sum. Previously prepared policy and native leaf tests are separate
offline evidence. The private-store/durable-generation/regeneration selection
adds three focused files with **101 passing tests** (38/30/33), recorded by
the owning agent; it exercises real media/version-model handling and exact
Memory/Agamotto/Hotspots cross-type denial without app or paid-provider calls.
Root owns the complete shared HTTP/native/export integration and its final
deduplicated union; foundation counts are not full workflow acceptance.

Current read-only catalogue audit: **38 native direct-generation / 12
template-required / five manual-only / one unavailable retired type**. There
are **13 available native activities without a normal mapping**, comprising
eight template-required and five manual-only entries. Juxtaposition moves from
manual to template-required because it now has a bounded saved-reading strategy;
its images are still supplied by the teacher. Registration, native catalog
mode and completed application acceptance are different facts.

Instructor help explains the actual picker/conversation/Review labels,
description limits, empty-slot behavior, refused-template recovery, protected
before/after fields, container exclusions and lack of grading/completion.
Focused retrieval raw reports and scope summaries are saved under
output/h5p-ai-batch11. No earlier Batch10 or fifth-batch acceptance artifact is
rewritten to include this new registration.

## Selected completed acceptance

The final proportional backend selection passes **94 distinct files / 3,045
tests** and the frontend selection passes **25 files / 368 tests**. These are
per-file selections, not sums of repeated runs. The foundation, private-store,
HTTP/native/export, ordinary-save and provider-harness subsets above are
included where selected, not added again. See
[backend acceptance selection](../../output/h5p-ai-batch11/backend-acceptance-selection.json)
and [frontend summary](../../output/h5p-ai-batch11/frontend-summary.json).
The coordinated production build passed under Node22 with all **351 frontend
input hashes unchanged**; see
[production build](../../output/h5p-ai-batch11/production-build-current.json).
Instructor help retrieval passes **269 tests** after the acceptance wording
synchronization; see
[final help retrieval](../../output/h5p-ai-batch11/help-retrieval-accepted-final.json).

The whole browser selection contains **eight distinct passing cases: six
functional and two authentication cases**. It selects three complete
Standalone-horizontal, Standalone-vertical/optional-empty and Mixed cases from
[browser third run](../../output/h5p-ai-batch11/browser-third-2026-10-14/playwright.json),
and the three complete text/DOCX/two-page-PDF RAG cases plus two authentication
cases from
[final scoped RAG run](../../output/h5p-ai-batch11/browser-final-rag-2026-10-14/playwright.json).
**No single full-eight run was entirely green.** Earlier attempts and partial
results remain recorded; a partial assertion does not count as a passing case.

The browser exercises actual parsing/indexing/selected material references,
Blueprint source choice/pin/save/reload, generation, normal edits/regeneration
and request replay/conflicts, Advanced H5P Editor reading edit/save/reload,
immutable source deletion, native Revise with AI adoption/source attachments/
chat/candidate/Accept changes/reload, exact package text/images/licenses and
signed anonymous/foreign/cross-type boundaries. Native comparison controls use
real trusted pointer and Home/End/arrow/Shift-arrow inputs, actual image loading
and endpoint pixels, original visible/accessibility labels, and no invented
score or slider completion. These application browser runs use deterministic
model responses and embeddings: the source-only gates and scope filtering prove
the workflow mechanics, not semantic-vector quality or a live-provider browser
run. Native chat uses the selected file inventory; its evidence is distinct
from the normal question-specific vector retrieval.

The selected browser evidence records **18 Juxtaposition player executions**
across 16 distinct played activity records (seven horizontal and eleven vertical)
and two Memory companion executions. These supply 144 slider states, 18 trusted
pointer sessions, 18 Home and 18 End actions, 36 ordinary and 36 Shift-arrow
actions, and 108 endpoint pixel readings. The Juxtaposition players expose no
score APIs and emit zero root xAPI events. There are 38 archive validation
operations across 37 distinct ZIP hashes, four distinct teacher PNG hashes and
76 PNG checks; operation counts are not unique generated-activity counts. Three
real native chat Accept/reloads, three independent Advanced Editor saves and
three normal regeneration replay/security closures pass. The Memory companion
produces four actual root completions and two synthetic local observation POSTs
of 1/1, with a grading denominator of 1. See
[browser summary](../../output/h5p-ai-batch11/browser-summary.json) and
[selected browser evidence](../../output/h5p-ai-batch11/browser-selected-evidence.json).

The configured-provider supplement passes normal and native paths in **one
bounded successful run**, with **four real model calls** (one draft plus one
independent review per path) and **eight embedding application calls**. There
were no automatic model retries. Actual text/DOCX/two-page-PDF parsing, distinct
real vectors, exact per-material retrieval filters and foreign-owner/decoy
refusal are checked. Normal paid generation uses the two PDF page references,
respecting the production three-reference cap; native paid generation uses
four references across the selected three-format inventory. Both reviewed
results are saved and packaged with two exact teacher PNGs, protected
assignments/labels/child IDs/metadata/licenses/start-zero, actual exported
reviewed reading and 38 declared runtime asset checks per archive. See
[real-provider selection](../../output/h5p-ai-batch11/real-provider-summary.json)
and [successful original report](../../output/h5p-live-image-juxtaposition-69add4c50e9e44b38c52db7b2d683ff5/report.json).

Normal replay is an **actual durable generation-receipt replay with zero new
model calls**. Native provider replay is a **harness-local cache only** and does
not claim application receipt idempotence; real native chat adoption/Accept/
reload and replay boundaries have their separate application browser evidence.
Provider archive classifications do not themselves prove runtime xAPI behavior;
the actual browser comparison players supply that evidence.

## Repairs and retained attempts

The ordinary official-editor POST/PATCH path initially rejected an absent
invisible a11y.Dummy field. The exact 1.5.4 compatibility map now makes only the
native text/none widget optional for validation. It is a local semantics clone;
no Dummy value is invented, populated fields remain validated, and original
presence, params, media and vendor semantics are preserved. The native template,
normal conversion and protected manual version paths use the same bounded
compatibility. Its focused HTTP/semantics/export/policy/native regression subset
passes 153 tests; see
[ordinary save compatibility](../../output/h5p-ai-batch11/ordinary-save-compatibility-summary.json).

The preserved browser attempts distinguish this product repair from test
preconditions: CK5 creates a separate editable rather than changing the source
field's class; the legacy containerMode enum does not contain standalone; and
foreign/cross-quiz media denials must use a valid Standalone target to reach the
ownership check. First/second/third failure classifications are retained beside
their raw reports. The app-owned saved-label ARIA repair remains narrowly
versioned, with the external-package limitation described above.

Both early provider preflights purchased **zero model and zero embedding calls**.
The first refused the obsolete 55-collection count when the current snapshot
was 54. The second refused a 64-byte MongoDB database name; the new harness uses
a 58-byte name, an explicit byte-length guard and exact namespace/sentinel
cleanup. Their original failed reports remain preserved. Archive QA also now
checks the actual saved/exported reading against the reviewed revision and
source-only terms; native accepts only the installed Lumi BR serialization.
Returned ZIP bytes are retained before guard failures. No production reading
loss is claimed by that earlier guard finding.

## Cleanup and practical limits

The final independent read-only namespace audit passes **all seven allocated
receipts**: owned temporary/private-storage roots and valid allocated database/
vector namespaces are absent; the invalid database name was never created.
Current **54 Qdrant collections / three MongoDB databases** match the frozen
Batch11 SHA-name baseline exactly, with application ports 8051/8092 closed. See
[final namespace audit](../../output/h5p-ai-batch11/namespace-cleanup-audit.json)
and [current baseline](../../output/h5p-ai-batch11/service-baseline-current.json).
The previously unattributed collection hash that disappeared between the prior
55-count snapshot and Batch11 is preserved separately in
[namespace difference](../../output/h5p-ai-batch11/pre-provider-namespace-difference.json).
Its cause remains unknown. This milestone does **not** claim that the prior 55
snapshot stayed unchanged, that preexisting record checksums were verified, or
that an unrelated collection was restored or deleted by these tests.

There is no external Canvas launch/grade passback, AI vision, new-image
generation, automatic comparison score or all-viewed completion claim. Mixed
Activity's real signed child players and application shell use a synthetic
local score observation endpoint for the Memory companion; that is distinct
from an external Canvas deployment. Only Standalone and CREATE Mixed Activity
support Juxtaposition. The healthy Book 1.11 runtime remains the Book used for
other types; installed Book 1.13 is incomplete and this comparison is excluded
from both. The standard exported upstream 1.5 bundle does not include CREATE's
ARIA helper, so external hosts must check saved-label announcements themselves.
Earlier failed receipts and earlier accepted milestones remain unchanged.
