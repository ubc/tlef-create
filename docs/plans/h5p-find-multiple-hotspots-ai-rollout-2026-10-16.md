# Find Multiple Hotspots owned-template AI support

Status: **milestone accepted**. Current normal registration and staged acceptance
are both 47 types, with 7 usable native activities unmapped. The broader goal
remains active; B16 remains a
frozen 46-accepted / 8-unmapped snapshot. Native catalogue modes are separately
38 direct-generation / 15 template-required / 2 manual-only / 1 unavailable.

## Bounded activity contract

`find-multiple-hotspots` uses exact **H5P.ImageMultipleHotspotQuestion1.0.1**,
GAMIFY and a fixed instructor-owned diagram. Only Standalone and CREATE Mixed
Activity support it. Column, Interactive Book and Question Set exclude the
native child. It remains separate from Find the Hotspot (one target) and
Image Hotspots (ungraded popup reading).

AI changes one existing `imageMultipleHotspotQuestion.hotspotSettings.taskDescription`
slot, 1–2000 single-line plain UTF-16 characters before/after NFC. It retains the
same original written visual target. The diagram, all 1–100 admitted regions,
figures/coordinates/correct flags/order, completion threshold, statistics title,
hotspot name and every region/empty/already-found feedback, copyright and full
native metadata/title/licenses stay protected. Complete written context is
bounded rather than truncated. Semantic review compares the revision with the
original teacher task and retains the complete written title/name/feedback
checks; unsupported new claims, changed targets and contradictory inherited
written feedback remain invalid. Native manual capacity is unchanged. At least
one correct region is required; answer bounding boxes must not overlap other
region boxes in this conservative lane. AI does not inspect images, certify
teacher region correctness or infer new answer keys.

An absent or zero threshold, or one above the correct-region count, uses all
correct regions. Other admitted thresholds are safe nonnegative integers.
The model does not set them. Normal content is a private immutable version
reference only, with null authored key and runtime grading. Public summary
separates total regions/image files from the server-derived effective required
count, without exposing the correct flags.

## Editor foundation and requirements

The exact client helper and two new whole test files pass 58 foundation assertions,
including 42 actual Form/Wizard/DragNBar/Hotspot/Text/Image/MetadataForm → raw
Lumi/FileStorage cases. 6560 input hashes were unchanged during that run.
[Readiness](../../output/h5p-ai-batch17/editor-foundation-readiness.json) and the
[whole gate](../../output/h5p-ai-batch17/editor-foundation-first-run-receipt.json)
record exact sources and content-addressed raw proof.

The task's native Text field has no server maxLength; ordinary input defaults 255.
The helper gives new tasks 2000 characters and preserves longer historical values
only in their existing instances. Protected plain inputs similarly retain their
native 255 default or existing longer value. Actual SDK saves preserve 2000
visible ampersands / 10000 serialized characters and a legal 2500-character manual
task. No new save/import/server ceiling or global native prototype change is
introduced. Exact native response clones prepare raw quotes for display, and
real Text subtypes preserve literal entities through callbacks. Background
copyright and full metadata are opaque. Two-cycle no-op/task-only/all-input
callbacks preserve all teacher parameters and permanent PNG bytes.

The custom editor calls processSemanticsChunk five times, resetting its child
list, and its own validator returns true. Actual task/name/feedback inputs and
detached region forms must therefore be exercised directly; generic descendant
validation is not a complete save oracle. Untouched malformed numeric threshold
values also survive native SDK/Form, so independent owned-source admission is
required. Actual number-input clear removes the optional field; entering 2 stores
numeric 2. Title/alias rawquotes and encoded ampersands can change in the native
MetadataForm; canonical quoted titles, plain ampersands and Unicode are stable.
Absent alias/defaultLanguage may be added only by measured human Save; private
AI absence is strict. LF/CR single-line source text joins words on a real input
change, so the AI lane refuses it before model calls and offers Save/reload/new
pin recovery.

The [editor/workflow requirements](../../output/h5p-ai-batch17/editor-frontend-print-help-requirements.md)
include actual blank selectors. Genuine blank evidence uses native background
upload, both Wizard steps and pointer drawing/positioning with the actual region
Correct/Feedback dialogs, without injecting prefilled geometry. The foundation
run itself does not establish application acceptance; that requires the separate
whole blank browser evidence in the final selection.

## Staged evidence and limitations

The installed stock runtime independently reproduced reset/Retry, answerGiven,
Show Solutions and scored-completion defects, plus a remote CSS loader. The
[reviewed narrow repair](../../output/h5p-ai-batch17/native-runtime-independent-review-first.json)
was [guardedly applied](../../output/h5p-ai-batch17/native-runtime-real-apply-first.json).
It preserves source geometry/key/threshold/scorer and shared Question, uses pure
solution outlines without earned score/xAPI, clears transient attempt state,
passes a true completion boolean only at target score, and uses a byte-identical
local loader SVG. No keyboard answering is added. The 19 disposable tests and
six-player JSDOM proof are separate from the
[13-profile actual Chrome gate](../../output/h5p-ai-batch17/native-chrome-acceptance-summary-first.json):
67 root answered statements, 31 trusted native Retry clicks, unchanged source,
no errors/external requests, with explicit QA-host reset/solution controls
reported separately. Show Solutions is a labelled QA-host public contract, not a
native learner button. This native gate alone is not authenticated
application/RAG/package acceptance.

Normal/frontend capabilities, typed pin/save/restore/Add/review and actual saved
Studio adoption/default-instruction boundaries pass the
[focused nine whole-file gate](../../output/h5p-ai-batch17/frontend-focused-second-run-receipt.json)
(191 assertions, 626 inputs unchanged). The
[new help retrieval whole file](../../output/h5p-ai-batch17/help-focused-first-run-receipt.json)
passes 18 cases with 23 inputs unchanged. The first frontend run's three copied
Image Sequencing test-oracle failures remain preserved; only the new test was
corrected. These are focused checks, not a whole-project TypeScript claim.

The accepted evidence selection retains complete runs and their raw attachments:

- [Main browser second run](../../output/h5p-ai-batch17/application-second-main-sequence-receipt.json):
  8/8 executions, including two authentication and six functional scenarios.
  Actual text/DOCX/two-page PDF import, completed processing, owned RAG filters,
  source references, normal generation and saved Studio chat candidate/Accept/
  reload all pass. The earlier 7/8 run retains its offscreen-iframe QA failure;
  only the parent test's scroll was corrected.
- [Blank browser first run](../../output/h5p-ai-batch17/application-first-blank-sequence-receipt.json):
  3/3 executions, including genuine native wizard/image upload, pointer-created
  circle and rectangular regions, actual Correct/Feedback controls, a 2000-character
  instruction, Save/reopen, strict archives, partial/full scoring and Retry.
- [Application attachment summary](../../output/h5p-ai-batch17/application-evidence-f179685c75c948648fd96511603f7785/summary.json):
  nine unique cases across eleven executions, 153 exact body attachments,
  41 ZIP attachment operations and 38 distinct ZIP hashes. Nineteen hotspot
  playback observations contain 152 root answered events and 76 native Retry
  clicks. These are execution observations, not unique activity counts.
  Mixed Activity observes 3/5, 4/5 and 5/5 using the synthetic grade endpoint.
- [Configured-provider run](../../output/h5p-live-multiple-hotspots-d81f46f5810542f2918c0fcca45d33a7/report.json):
  normal and native draft/review both pass, with four model calls, eight physical
  embedding requests, retry0 and strict validated returned H5P packages.
- [Actual returned-ZIP Chrome playback](../../output/h5p-ai-batch17/native-zip-independent-d81f46f5810542f2918c0fcca45d33a7/report.json):
  both profiles pass wrong/partial/full scoring and four genuine Retry clicks
  each, serving exact ZIP library/media bytes. Chrome and its listener close.
- [Independent final namespace audit](../../output/h5p-ai-batch17/namespace-cleanup-audit-3b2a77c78f344f0ebcd7c16da84cc4e1.json):
  all four receipt-owned DB/Q/temp scopes are absent, the original 54 Qdrant
  collection and three MongoDB database name hashes match, and 8051/8092 close.
  Existing record checksums are not claimed.

Browser fixture models and configured-provider results remain separate. Normal
durable receipt replay adds zero calls; native harness cache replay is not
application durability proof. Native grading uses emitted root answered raw/max, with true completion
only at the unchanged required score; no snapshot-success grading, keyboard
answering or image/key certification is claimed. Mixed synthetic observation
is not an external Canvas launch. No whole-tree-clean claim is made.

The [normal registration audit](../../output/h5p-ai-batch17/normal-catalog-registration-audit.json)
reports47 mappings and 7 remaining native activities. The B16 historical proofs
and prior failures are unchanged.
