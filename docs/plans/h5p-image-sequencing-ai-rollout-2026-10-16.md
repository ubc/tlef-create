# Image Sequencing owned-template AI support

Status: **Batch16 accepted**. The current catalogue has **46 registered and 46
accepted normal types**, with **8 usable native activities still unmapped**.
The broader support goal remains active. Batch15 and earlier accepted snapshots
remain frozen; native catalogue modes are a separate classification.

## Supported behavior

`image-sequencing` uses **H5P.ImageSequencing 1.1.0**, **GAMIFY**, and an
explicitly selected immutable teacher-owned template. It supports **Standalone**
and **CREATE Mixed Activity**. Installed Column, Interactive Book, Question Set
and Course Presentation child allowlists exclude this library. It remains
separate from Ordering/DragText and Sort Paragraphs.

One fixed template supplies **3–100 real images**. AI may revise one existing
`taskDescription` slot, using **1–2,000 single-line UTF-16 characters before and
after NFC**, while retaining the original written ordering target. Teacher
images and their source-order key, captions, alternate task, optional audio
encodings and associations, settings, localization and complete native
metadata/licenses remain protected. AI does not inspect images, listen to
recordings or certify the teacher's visual key. The normal Question stores only
its private immutable version reference and a null authored key; native Check
still scores correct image positions and emits root **answered** raw/max.

Normal Blueprint pin/save/restore/generation, Review, regeneration and native
preview are supported. Saved Studio **Revise with AI** adopts a protected
baseline, accepts processed text/PDF/DOCX context, proposes a candidate and
supports **Accept changes** and reload. Outer Review task/explanation edits do
not overwrite the native instructions. PDF/Markdown provide the outer task and
Activity Notes without private references, media, captions or an invented
written ordering key.

## Native editor, runtime and package compatibility

The scoped editor helper was measured with the actual Form, MetadataForm, Text,
Image and AV widgets, raw Lumi SDK and FileStorage. It preserves legal historical
manual text longer than the AI limit, per-instance localization and each audio
encoding's copyright. Existing manual/imported content retains the original raw
SDK boundary, including optional empty audio arrays and more than 100 images;
these are separate from the narrower AI source admission. Private/AI versions
preserve optional-field absence. Ordinary human Save may add only the measured
native defaults documented in the [preservation matrix](../../output/h5p-ai-batch16/editor-native-preservation-matrix.json).
Unstable source text or titles require official-editor review, Save, reload and
a new pin; protected values are not silently repaired.

Dependency resolution starts from the exact root and retains **Audio1.2**;
other activities' shared Audio1.5 registry pin is unchanged. Two guarded local
patch stages retain the upstream 1.1.0 version label. The first repairs xAPI
choice/response mapping, Retry selection state, native Home/End movement and the
actual image's text alternative. The second makes the existing Check-disabled
audio control genuinely disabled, including its assistive state, so pointer,
Space and Enter cannot restart it. Show Solution, Retry and Resume rebuild
enabled controls with their native playback behavior. Teacher order, positional
scoring, shared Audio1.2 and the emitted answered verb remain unchanged.
The [first apply receipt](../../output/h5p-ai-batch16/native-runtime-apply-first.json),
[audio apply receipt](../../output/h5p-ai-batch16/native-audio-disable-apply-first.json)
and [independent audio review](../../output/h5p-ai-batch16/disabled-audio-independent-review.json)
retain exact hashes, external backups, provenance and rollback guards. They do
not establish that the entire existing core/editor tree has no prior lock drift.

## Selected acceptance evidence

| Gate | Actual selected result and scope |
| --- | --- |
| Backend before accepted-documentation refresh | [One whole 81-file run, 3438 passing assertions](../../output/h5p-ai-batch16/backend-broad-third-run-receipt.json), 6553 inputs unchanged. Editor 60, HTTP 16, print 8/help 17 and live-harness 184 are included subsets, not additional totals. |
| Final help refresh | [Two whole files / 382 assertions](../../output/h5p-ai-batch16/help-accepted-second-run-receipt.json): helpKnowledgeService and imageSequencingHelpRetrieval, with their current raw results and before/after source hashes. These replace the corresponding two files in the earlier backend selection; this does not claim all 81 reran after documentation changed. |
| Frontend and build | [23 whole files / 321 assertions](../../output/h5p-ai-batch16/frontend-broad-third-receipt.json) and [Vite build PASS](../../output/h5p-ai-batch16/build-broad-third-receipt.json), each 383 inputs unchanged at that run. These precede the accepted-documentation refresh; no whole-project TypeScript pass is claimed. |
| Actual native browser | [One complete 10-profile Chrome run](../../output/h5p-ai-batch16/native-chrome-acceptance-summary.json): pointer/keyboard, narrow layout, flags, empty/real audio, Resume and Show Solution. Real media events and byte hashes are observed; isolated loopback media maps are not authenticated-route or RAG evidence. |
| Authenticated application | [Main 8 plus blank 3, each whole PASS](../../output/h5p-ai-batch16/application-acceptance-summary.json): 11 executions, 9 distinct cases after deduplicating auth 2, comprising 7 functional and 2 auth cases. Each run binds 6608 inputs unchanged. |
| Configured provider | [One successful bounded scope](../../output/h5p-ai-batch16/configured-provider-first-run-receipt.json): normal draft/review and native draft/review, **4 model calls and 8 physical embedding calls**, no automatic paid retry; 6553 product inputs unchanged. |
| Actual provider ZIP playback | [Two exported packages played independently in Chrome](../../output/h5p-ai-batch16/native-zip-independent-summary.json): each uses its actual ZIP library/media bytes, unchanged params, and native 0/3 → 1/3 → 3/3 answered events. The listener and browser closed; this does not add auth/RAG or audio-listening certification. |
| Independent final cleanup | [Read-only audit of all 3 allocated scopes](../../output/h5p-ai-batch16/namespace-cleanup-audit-fe74f476af3447bb986df71f83a174b9.json): allocated DB/Qdrant/temp roots absent, exact baseline 54 collection / 3 database name hashes unchanged, ports 8051/8092 closed. No deletion or existing-record checksum claim. |

The application selection covers real text, DOCX and two-page PDF import,
completed processing, RAG ownership/selection filters, foreign decoy exclusion,
both PDF pages, fixed-template Blueprint save/restore, source references, native
chat adoption/candidate/Accept/reload, three regeneration replay/conflict paths
and three Advanced Editor Save/reopen paths, including an actual 2000-character
plain-text boundary. The genuine blank case uses trusted keyboard input and
four native uploads, then actual Save/reopen, export, source-policy admission
and native positional scoring. It does not inject fixture parameters into the
blank form or claim generated-ZIP reimport.

The [application summary](../../output/h5p-ai-batch16/application-acceptance-summary.json)
records 20 Image Sequencing playback proofs, 60 image decodes and 58 actual answered
statements, 41 ZIP attachment operations with 39 distinct ZIP payload hashes.
Authenticated opaque playback verifies the exact WAV bytes, real play/pause/end,
Check-disabled pointer/Space/Enter rejection, and enabled rebuilt controls after
Resume/Retry. Mixed observes actual native root events and two 7/7 POSTs through
a synthetic observation endpoint; **no external Canvas launch or remote grade
passback is claimed**.

Browser models and embeddings are deterministic fixtures. The separate
[real-provider report](../../output/h5p-live-image-sequencing-abec58053e4e4bcfa9fb7c9e52fa0a9d/report.json)
uses real three-format parsing/indexing and scoped retrieval. Normal generation
uses two PDF references and proves actual durable replay adds no paid calls.
Native generation uses a four-reference text/PDF/DOCX inventory; its repeated
harness call is only a local cache check, with
`applicationReplayVerified:false`. Actual native application adoption and
Accept/reload are proved by the browser flow separately. Both reviewed packages
retain the three PNGs, optional WAV, teacher metadata/order/associations and 36
declared runtime assets, and pass the actual Lumi package validator. This
service supplement does not execute learner scoring or certify the visual key.
The separate exported-ZIP playback supplies actual learner scoring evidence for
both provider packages. Their preserved explicit empty audio array retains the
native Audio1.2 unsupported-message behavior; it is not a successful recording
playback claim. Real optional-audio playback is covered by the authenticated
application profile separately.

## Retained history and remaining scope

Earlier raw failures remain alongside the selected evidence: initial
preallocation Mongo authentication failure (no allocated DB writes), the
byte-preserving reporter-directory relocation, the strict wrapper's subsequent
receipt-classification failure, earlier static/editor/native diagnostic attempts
and their fixes. The original-four JSDOM Resume precondition could randomly make
zero moves; the QA now proves a real native move before checking Resume. This
was reproduced under both Node 20 and Node 22 and is not attributed to an engine.
See the [application summary](../../output/h5p-ai-batch16/application-acceptance-summary.json),
[relocation receipt](../../output/h5p-ai-batch16/application-main-first-preallocation-relocation.json)
and [precondition review](../../output/h5p-ai-batch16/jsdom-resume-precondition-independent-review.json).
No earlier failed receipt is rewritten as a pass.
The first accepted-documentation help refresh retained one stale exact-string
assertion for the prior Dictation-only introduction; its raw 381/382 result is
preserved. The final two-file run updates that assertion to the current
Dictation-and-Image-Sequencing wording without changing retrieval behavior.

The [normal catalogue audit](../../output/h5p-ai-batch16/normal-catalog-registration-audit.json)
records 46 mappings and 8 remaining usable native activities. The
[next-candidate audit](../../output/h5p-ai-batch16/next-unmapped-resource-feasibility.md)
is read-only design evidence, not new registration or acceptance. Title, alt or
media-control label editing alone is not complete AI question support. The
broader support goal remains active.
