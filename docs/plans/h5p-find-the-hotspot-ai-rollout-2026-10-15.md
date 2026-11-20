# Find the Hotspot owned-template AI rollout — Batch13

Status: **Batch13 Find the Hotspot milestone accepted**. The broader H5P support goal remains active. Previous accepted milestones, including Batch12, stay frozen.

## Current scope and snapshot

- Normal registration and staged acceptance: **43** types, including the bounded Find the Hotspot owned-template lane.
- Actual native catalogue: **38 generate / 13 template / 4 manual / 1 unavailable**, 56 entries. Find the Hotspot already had generic template mode; mode alone did not prove its dedicated task-only or normal workflow.
- Actual remaining audit: **11** usable native activities without a normal mapping, excluding container entries and explicit equivalent mappings: seven template-required and four manual-only.
- Audit evidence: [normal catalogue](../../output/h5p-ai-batch13/current-catalog-audit.json), [native modes](../../output/h5p-ai-batch13/current-native-modes.json).

## Bounded contract

`find-the-hotspot` uses exact installed **H5P.ImageHotspotQuestion 1.8.22**, **GAMIFY**, runtime grading and an explicit teacher-owned immutable template. Column 1.18/1.20 admit it; Interactive Book inherits Column children and CREATE uses healthy1.11. Standalone and CREATE Mixed Activity are supported; Question Set excludes it. This registration does not make incomplete Book1.13 runnable.

The owned source has one real local background image and 1–20 teacher-defined circle/rectangle regions. Correctness flags, order, shapes, coordinates including0, background bytes/copyright, feedback, popup choice, localization, accessibility strings and complete metadata/licenses remain protected. The native background is a flat file, not an invented Image child library.

The initial lane requires meaningful existing task text of1–255 single-line plain characters. Every present native plain-text field must fit its native input bound, be trim-stable and have no raw or decoded CR/LF; invalid saved fields are refused rather than normalized away. Generated task-description line breaks become spaces. The outer task remains required≤2000 and AI explanation required≤5000; manual explanation may be absent or empty. Outer fields may remain multiline.

Different-correctness bounding boxes must not overlap in this conservative lane. Same-correctness overlaps are allowed. Native circles use percentage bounding boxes and CSS border-radius; they can be elliptical and must not be forced to equal percentage width/height. The application never moves or reorders teacher regions to repair a template. The earlier fully occluded correct-region finding is retained in [read-only evidence](../../output/h5p-ai-batch13/find-the-hotspot-occlusion-readonly-review.json), explicitly qualified as native DOM-order plus analytic containment, without a JSDOM physical-hit claim.

Drafts contain the full outer task/explanation and exact one opaque text-slot patch. Stored Question content contains only `nativeActivityVersionId`; Blueprint `nativeTemplateVersionId` is required. Native parameters, background paths, geometry, feedback, answer flags, localization and media cannot be supplied by client Blueprint JSON or model output. The model receives existing task text and course evidence, without image inspection or visual answer certification. Rewording must retain the original teacher target.

## User workflow

Choose Manual Mode → GAMIFY → Find the Hotspot in an admitted format. Select Saved Studio activity → Use saved media template, wait for the immutable Saved media template, then save the Blueprint before generation. A missing, wrong-type or unavailable pin blocks generation before replacing existing questions. Automatic planning cannot invent a template. Count means activities, not regions; Standalone uses one row with count1.

Manual Add reuses the unchanged owned template. Review edits only the outer task and optional explanation. The actual result summary reports hotspot and image-file counts. Open native preview for the complete activity. Saved Studio Revise with AI adopts an owned baseline without a model call; attach processed sources/objectives, request existing-task wording changes, preview and Accept changes or keep the baseline. These paths have actual application browser acceptance, including candidate acceptance and reload.

Repair unsupported text or region geometry in the official editor, Save, return and Reload saved templates, then pin again. An earlier immutable pin does not change when its Studio source is edited or deleted.

## Honest learner and grading behavior

The first native pointer click immediately emits root `answered` with0/1 or1/1. Grade handling must use emitted raw/max, not the upstream snapshot getter's hardcoded success flag. Native defaults enable Retry. No completed verb, hotspot-count maximum or native keyboard hotspot answering is claimed. The null authored key represents teacher-owned visual regions, not an ungraded activity. Mixed Activity includes its runtime score; no external Canvas launch has been established for this milestone.

Paper exports retain the outer task and Activity Notes, without reproducing native instructions/background/regions, private IDs or a fabricated written visual key. The teacher must verify image meaning, key accessibility and task compatibility before sharing.

## Review scope and retained repairs

The server supplies the original teacher task separately from the revised native instructions. Native review checks textual target consistency and source support for added course claims. Lack of image pixels alone does not invalidate an otherwise supported text revision of the unchanged teacher key. The original visual meaning, region placement and key remain human-unverified. Visible text, feedback and mathematics, including inherited text, still receive normal checks; changed targets, new unsupported visual assertions and unsupported course claims remain invalid. Every false review dimension still blocks publication, and mechanical arithmetic verification remains active.

The Find-specific native activity review context is **find-the-hotspot-teacher-task-review-v2**. Old v1 plans, source contracts and failed/completed receipts cannot be resumed, replayed or accepted as v2. The normal generation strategy remains **find-the-hotspot-owned-task-template-v2**; its prompt was not changed for the native-only review repair. No global media policy was removed and no negative reviewer verdict was rewritten as true. See [scope regression](../../output/h5p-ai-batch13/native-task-review-scope-final.json) and [scope summary](../../output/h5p-ai-batch13/native-task-review-scope-summary.json).

The saved-activity default adoption brief formerly matched the official name “Find the Hotspot” as a command to locate a hotspot. The guard now recognizes that exact label only in bounded saved-template noun-reference context. Direct target-finding, image inspection, geometry/key/media changes and later-clause protected requests remain refused. The actual frontend adoption text and user chat request were preserved. See [guard regression](../../output/h5p-ai-batch13/official-label-guard-final.json).

## Automated acceptance evidence

The selected current backend regression contains **41 whole files /1,063 assertions PASS**. With the separate315-assertion CREATE Guide retrieval file included once, the selected union is **42 whole files /1,378 assertions PASS**. The selected backend sources were unchanged across that gate. See [backend selection](../../output/h5p-ai-batch13/backend-acceptance-selection.json).

The earlier canonical foundation passed **5 whole suites /181 assertions**, including115 new canonical cases and66 legacy cases. Evidence: [raw gate](../../output/h5p-ai-batch13/backend-canonical-complete.json), [scope summary](../../output/h5p-ai-batch13/backend-canonical-integration-summary.json). Generic Question/Quiz models cast and hydrate the new type without schema changes; source metadata, null-LO custom rows and template references survive reload. Exact-library/cross-type/owner-bound resolver calls and Blueprint native-authority denials are tested. Strategy delegation uses a mocked service and makes no provider call. This historical focused count is not added to the current selected whole-file union.

Frontend regression: **27 whole files /406 assertions PASS**, with355 frontend source hashes unchanged. The earlier focused9-file/159 gate covers capability parity, typed owned-media API/IDs, real Plan/restore/save/generation hooks, template pinning and cross-type retry protection, manual/AI Add, Review edit/save, Chapter compatibility and saved Studio adoption. Evidence: [current frontend gate](../../output/h5p-ai-batch13/frontend-broad-final.json), [earlier focused gate](../../output/h5p-ai-batch13/frontend-complete.json). These are component tests with mocked application APIs; browser and real-provider evidence is separate. Production Vite build passed again after the final acceptance-document refresh, with366 source/help hashes unchanged during the build. See the [post-documentation build receipt](../../output/h5p-ai-batch13/production-build-final.json). No whole-project TypeScript pass is claimed.

CREATE Guide retrieval: **1 whole suite /315 assertions PASS**, including22 English/Chinese Find-the-Hotspot workflow, compatibility, text/geometry admission, recovery, scoring, accessibility and bounded text-review cases. Evidence: [final retrieval gate](../../output/h5p-ai-batch13/help-retrieval-accepted-final.json), [documentation acceptance summary](../../output/h5p-ai-batch13/documentation-accepted-summary.json). Catalogue queries now confirm43 registered and43 accepted while retaining the saved-template requirement; native mode and remaining-type counts come from the actual runtime audit.

## Actual application browser acceptance

The final selection is **one fourth full run with8/8 whole cases PASS**, six functional cases and two authentication setups, with no flaky or skipped cases. It is not a union of partial cases. Text, DOCX and two-page PDF each exercise normal pin/save/restore/generation, regenerated UUID replay and conflicts, independent Advanced Editor Save/reopen, actual saved Studio adoption, selected source/objective context, candidate **Accept changes**, reload, exports and learner playback. Column, healthy Book1.11 and Mixed are the other three functional cases. See [browser summary](../../output/h5p-ai-batch13/browser-summary.json), [selected evidence](../../output/h5p-ai-batch13/browser-selected-evidence.json) and [root whole-run verification](../../output/h5p-ai-batch13/root-full-browser-verification.json).

The selected run records20 actual Find players,40 trusted physical region clicks,20 native Retry clicks and8 correct-popup Close clicks. Forty actual root `answered` statements comprise20 wrong0/1 and20 correct1/1. Two companion Memory players produce four root completions. Mixed uses actual signed native children and the unchanged application shell; its observed posts are2/3,2/3 and3/3 to a **synthetic observation endpoint**, not an external Canvas launch or grade passback.

There are38 archive verification operations,37 distinct ZIP SHA values,40 archive PNG hash checks and28 runtime PNG checks across four distinct media SHA values. Three real chat adoptions/Accept/reloads, three normal exact-UUID regeneration replays with both409 conflict variants, and three independent Advanced Editor saves/reopens passed. One editor case checks the actual255-character boundary with quotes, comparison symbols and literal entities; the seven protected text instances are retained. No native answer/score/placement methods are overridden for the Find input proof.

Browser generation and embeddings are deterministic local fixtures. Actual parsers, indexing, Qdrant selected-material filtering/retrieval and persisted references are exercised, but identical fixture vectors establish mechanics/filtering, not semantic vector relevance. Native chat uses the selected processed material inventory and linked objective; it is not claimed as a Qdrant similarity query. Generic console/error interception covers container cases; explicit placeholder assertions cover all Find players. This is not a comprehensive all-path console audit.

## Configured-provider acceptance

The accepted real-provider selection spans **two bounded runs, six actual model calls and16 embedding application calls**, with no implicit retries. It is not one fully green four-call run. Both runs use synthetic course facts and genuine licensed teacher PNG bytes, real text/DOCX/PDF parsing, scoped indexing/retrieval and isolated namespaces. See [root provider selection](../../output/h5p-ai-batch13/configured-provider-selection.json).

- Run **4dcf99270bce482a88efefa452093fbc**: normal draft/review/private publication/package passed with two PDF page references, one unchanged PNG and48 declared runtime asset checks. Actual durable application replay adds zero model calls. The whole run remains false: its native draft/review returned a negative answer/evidence verdict solely because it tried to re-certify the unchanged visual teacher key. The returned negative and failed receipt remain preserved and were not overridden. [First run](../../output/h5p-live-find-the-hotspot-4dcf99270bce482a88efefa452093fbc/report.json).
- Run **74ed68eb912e47a69cc0e9b7d06d2621**: an explicitly authorized fresh **native-only v2** draft/review/save/package passed. Normal was not executed again. Native has four source references across text/PDF/DOCX, one unchanged PNG and36 declared runtime asset checks. Exact reviewed task text survives saved/exported bytes. Zero-call replay here is a **local harness cache only**; application replay is false, and actual native chat acceptance is demonstrated separately by the browser. [Native-only run](../../output/h5p-live-find-the-hotspot-74ed68eb912e47a69cc0e9b7d06d2621/report.json).

The provider harness does not execute learner grading, keyboard input, image inspection or visual-key certification. Real browser pointer/Retry/root-answer evidence supplies runtime grading proof. No synthetic provider result substitutes for the actual configured-provider selection.

## Cleanup and preserved history

The root's final independent read-only audit checks **all six allocated browser/provider scopes absent**, including each exact database, Qdrant collection and temporary storage directory. The original **54 Qdrant collections /3 MongoDB databases** retain exact name hashes;8051 and8092 are closed. Actual current absence/name/port observations, rather than cleanup-reported flags, are the proof. No preexisting record checksum claim is made. See [final namespace audit](../../output/h5p-ai-batch13/namespace-cleanup-audit.json).

All earlier failures remain: browser-first passed5/8 because QA did not open the second editor step; browser-second passed5/8 due to the product's official-name guard false positive; browser-third was8/8 at native review-contextv1 and is historical, superseded by the full fresh fourth v2 run. The first provider native rejection remains part of the two-run selection. No earlier partial case is counted as a final whole-case pass, and no accepted older batch record is changed.

Remaining limits: teacher image meaning and the visual key require human inspection; native keyboard hotspot answering is unavailable; the upstream snapshot getter's hardcoded success is not used for grading; Book1.13's compiled assets remain incomplete; no external Canvas launch, external-host editor acceptance or AI vision is claimed. The documentation pass itself starts no services and makes no model, database or vector calls.
