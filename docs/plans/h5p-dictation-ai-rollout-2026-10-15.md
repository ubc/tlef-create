# Dictation AI rollout — Batch 15, accepted

Batch 15 completed staged acceptance on 2026-10-16. CREATE now has **45 registered
and 45 accepted normal types**, with **nine usable native activities still without
a normal mapping**. The broader support goal remains active. Native Studio modes
remain **38 generate / 13 template-required / 4 manual / 1 unavailable**; a native
mode alone does not establish normal-workflow acceptance. Historical Batch 14 and
older acceptance records remain frozen.

The new `audio-dictation` type uses healthy **H5P.Dictation 1.3.9**, ASSESS and an
immutable instructor-owned recording template. It supports **Standalone** and
**CREATE Mixed Activity**. Installed Column and Question Set allowlists exclude
this minor; Interactive Book inherits Column's restriction. Hidden legacy
`dictation` 1.4 records and their read/edit/export identity are unchanged.

## Accepted authoring behavior

Teachers supply real local sentence recordings, optional slower variants,
transcription answers and spelling alternatives. AI revises exactly one existing
listening-instruction slot, using **1–2,000 visible UTF-16 plain-text characters**
with line breaks allowed. It preserves the original listening/transcription
target and grounds new written course claims in selected materials. Recordings,
transcripts, descriptions, sentence order, feedback, scoring, Retry, translations,
native titles, complete teacher metadata and per-file licenses remain protected.

Normal drafts use `audio_dictation_task_text`; native drafts use
`studio_audio_dictation_task_text`. Draft prompts receive the trusted written
slot and course evidence. Native review can inspect the complete written native
document and original task, but cannot hear audio or certify transcript/audio
alignment. Any negative value among the six semantic-review dimensions rejects
the candidate; no failed verdict is overridden.

Manual Blueprint requires a typed saved `nativeTemplateVersionId`; automatic
planning cannot invent an unbound template. Stored Questions hold only an
immutable `nativeActivityVersionId` and a null authored key. Missing, foreign and
wrong-type versions fail before replacement or paid generation. Studio's saved
**Revise with AI** adopts a baseline without a model call, then accepts a
separately reviewed candidate through the conversation.

Dictation is **listening and typing**, with native Check scoring against teacher
transcripts and root `answered` raw/max events. It is not ASR and needs no
microphone. The null authored key does not mean ungraded. Review edits change
outer task/explanation only; regeneration revises native instructions. PDF and
Markdown contain outer text and Activity Notes, without audio, transcript keys,
private paths or invented scores.

## Scoped compatibility and source protection

The application retains real installed Text, Html, AV and List constructors.
Exact Dictation1.3.9 helpers preserve valid quotes/entities, per-encoding
copyrights, the intentional SPACE word separator, independent localization and
explicit empty feedback lists. Deliberate copyright edits still use native
synchronization; adding a real feedback range remains possible. Transcript
bounds are **1,000 decoded visible UTF-16 characters before and after NFC**;
other protected plain inputs generally retain 255. Root content titles separately
must fit the native serialized 255 and visible limits and stable title/alias
rules. Sources that cannot survive native saving unchanged require official
**Save → reload → pin a new copy**, without an AI repair of teacher answers.

Two distinct encoded-length boundaries were fixed. The raw Lumi transcript
semantics hook removes only its serialized 1000 ceiling and is paired with early
editor-save and shared ContentManager visible guards, including PackageImporter.
The later genuine blank HTTP Save exposed the same issue in
`validateStudioMediaTemplate`: it read the original catalogue cap before the
Lumi guard. Its **validation-only, exact1.3.9 detached semantics map** now checks
the existing visible/NFC/Unicode guard first and removes only that transcript
encoded cap. It returns original parameters, changes no catalogue/global
semantics and does not replace the strict AI source policy. The focused HTTP,
SDK, editor and controller gate passed **7 whole files / 192 tests**; these are
included in the final broader gate, not added again. See the
[HTTP receipt](../../output/h5p-ai-batch15/http-visible-boundary-focused-first-run-receipt.json)
and [independent review](../../output/h5p-ai-batch15/editor-http-visible-limit-independent-review.json).

Actual raw Lumi/private-save probes also found unstable protected entity
spellings. Source admission now uses the real detached text enforcer and requires
an exact roundtrip, retaining visible limits rather than silently rewriting
answers. Raw quotes, canonical ampersands, literal entity-looking text, CJK and
full 1,000/255 boundaries remain supported. Mutable task text escapes only `&<>`,
keeps text-node quotes/apostrophes literal and emits canonical `<br />`.
Projection removes only a tracked synthetic closing-block LF; authored trailing
LF and 2,001-character tasks remain over limit. See the
[source/task canonical evidence](../../output/h5p-ai-batch15/native-plain-task-canonical-readiness.json).

Private and AI paths preserve optional-field absence strictly. The separately
measured **ordinary human form Save** can add absent `defaultLanguage:'en'`,
seven `l10n` strings and 35 `a11y` strings for the tested installed-default source.
Already supplied values, including non-English values, remain protected; second
Save/reopen cycles are stable. This measured human-only oracle is not a private
or AI defaults waiver. See the [actual complete-form probe](../../output/h5p-ai-batch15/appfixture-human-form-additions-review-summary.json)
and [bounded oracle checks](../../output/h5p-ai-batch15/ordinary-save-full-form-oracle-readiness.json).

This new type preserves the teacher native title and any present matching
`extraTitle` in both normal standalone packages and Advanced Editor copies.
CREATE's Learning Object label and download filename remain separate. Existing
teacher metadata and optional presence stay exact; ordinary human alias/default
additions require their measured oracle. Earlier accepted types' envelopes are
unchanged. Structural dependency manifests are derived: the accepted normal ZIP
has **nine root dependencies versus ten in the normalized pin**, with jQuery.ui
still present transitively and every declared runtime asset verified. This is
not a teacher-license/author/changes exception. See the [independent archive audit](../../output/h5p-ai-batch15/provider-acceptance-independent.json).

The installed extensionless `LICENSE` failed the real SDK PackageValidator.
A per-instance native exporter alias and normal append retain the exact bytes as
`LICENSE.txt`; source fixtures use the same verified alias. No vendor filename,
SDK or validator rule was altered. See the
[actual package compatibility receipt](../../output/h5p-ai-batch15/package-compatibility-run-receipt.json).

The narrow compiled Dictation pause patch replaces two CSS-only call sites with
the existing per-instance Audio toggle APIs. It does not change shared Audio,
scoring, parameters or other library lock entries. The installed bundle SHA is
`c0308dd2367644dc737b2a226982ef9296bc169990eb02da265842bed660539f`;
stock `c413771d987ce72bb762a1cb4201f57fceb01db94c9ab5208f2427bc7580efa9`
and guarded backups remain retained. Preexisting core/editor lock drift is
qualified; no whole-tree integrity-clean claim is made. See the
[pause readiness](../../output/h5p-ai-batch15/pause-patch-readiness.json).

## Final automated and application evidence

| Gate | Actual final result and evidence |
| --- | --- |
| Backend, including current help retrieval | **67 whole files / 2,889 tests PASS**, including all 365 help tests; 5,490 recorded input hashes unchanged during this fresh run. [Sixth-run receipt](../../output/h5p-ai-batch15/backend-preapplication-sixth-run-receipt.json) |
| Frontend | **21 whole files / 306 tests PASS**; 381 recorded inputs unchanged. [Third-run receipt](../../output/h5p-ai-batch15/frontend-preapplication-third-receipt.json) |
| Vite production build | **PASS**, with the same 381-input before/after binding. [Third-build receipt](../../output/h5p-ai-batch15/build-preapplication-third-receipt.json). No whole-project TypeScript-clean claim. |
| Current normal and saved Studio application paths | Main sixth run: **one whole 8/8**, six functional cases plus two auth setups. [Raw Playwright report](../../output/h5p-ai-batch15/browser-main-sixth-full-2026-10-15/playwright.json) |
| Genuine blank official editor | Blank sixth run: **one whole 3/3**, one functional case plus two auth setups. [Raw Playwright report](../../output/h5p-ai-batch15/browser-blank-sixth-2026-10-15/playwright.json) |
| Independent cleanup | **14 allocated scopes absent**, exact 54 Qdrant/3 Mongo name hashes unchanged, ports 8051/8092 closed. [Read-only audit](../../output/h5p-ai-batch15/namespace-cleanup-audit-5ab42376f0924c6094b5084e5cf30468.json) |

The current main and blank runs contain **nine distinct whole cases**: seven
functional plus two shared auth setups, or 11 selected executions. Main covers
actual text/DOCX/two-page PDF HTTP import, completed processing, selected-material
RAG and decoy exclusion, saved Blueprint pins, generation and UUID replay/
conflicts, references and PDF page resolution, task editing/reload, saved Studio
adoption/candidate/Accept/reload, Advanced Editor Save/reopen, protected fields,
archives and signed-media/foreign-owner boundaries. Blank uses genuine keyboard
authoring and four native WAV uploads, preserves copyrights and a 1,000-visible
transcript, then saves, reopens, passes source admission and plays 0→3→6 scoring.
Its giant accepted alternative is boundary stress, not certified audio alignment.

The selected browser evidence records 18 Dictation and two Memory player
executions, 60 actual decode/SHA and native-ended checks, 52 Dictation `answered`
events, 39 verified archive attachments and 37 distinct ZIP hashes. There are
three saved-chat Accept/reload paths, three normal UUID replay/conflict paths and
three Advanced Editor saves. Counts include repeated previews, not 20 distinct
authored activities. Mixed observes native scores 10/13, 10/13, 13/13 through a
synthetic endpoint; it is not an external Canvas launch or passback. Copyright
popover closure is proven with native **keyboard Enter only**; earlier pointer
closure failures remain recorded. Signed audio requests returned 200/full bytes;
no 206 Range support is claimed. See the [current browser summary](../../output/h5p-ai-batch15/current-browser-summary.json)
and [preserved attempt index](../../output/h5p-ai-batch15/current-browser-attempt-index.json).

Browser generation and embeddings use deterministic fixtures with real UI,
parsers, storage and Qdrant. Real provider evidence below is separate. Actual
native Chrome runtime profiles additionally exercise wrong/partial/full scores,
spelling alternatives, slow/no-slow, Retry/no-Retry, finite quotas, no-pause and
media 404 recovery; see the [offline runtime evidence](../../output/h5p-ai-batch15/offline-native-patched-expanded-third/native-runtime-proof.json).
No physical-speaker audibility, human listening or ASR claim is made.

## Configured-provider acceptance across two explicit runs

The first run, [57a281…](../../output/h5p-live-audio-dictation-57a281e7c38447838bcb8eafaa537be2/report.json),
remains **overall false**. Its normal draft, independent review, private Question,
ZIP and actual durable-receipt replay passed with zero new replay model calls.
It made two normal calls and one valid native draft call, then the **harness**
incorrectly used source-template `extractSlots` on native transient
`../content/<id>/` audio paths before native review. Production generation and
metadata preservation passed in the [recorded-response offline diagnostic](../../output/h5p-ai-batch15/provider-native-extraction-offline-diagnostic.json).

Only the harness task-grounding reader changed: it now reads the actual written
`taskDescription` through `audioDictationPlainInstructions`. Strict production
source/media admission, teacher comparisons, review and final local-path ZIP
checks remain intact. The corrected harness gate passed **3 whole files / 190
tests**, with 5,827 inputs unchanged; it also checks physical embedding budgets.
See its [receipt](../../output/h5p-ai-batch15/native-task-grounding-focused-first-run-receipt.json)
and [independent review](../../output/h5p-ai-batch15/provider-native-task-reader-independent-review.json).

The explicit new **`--native-only`** run,
[886faade…](../../output/h5p-live-audio-dictation-886faadea80e49e99470d0eb986589c7/report.json),
passed one native draft and one independent review, actual Lumi save/export,
reviewed-body equality and the strict package checks. It did not repurchase
normal generation. Both runs performed real text/PDF/DOCX parsing, indexing and
scoped retrieval. Accepted normal evidence has two PDF page references; accepted
native evidence has four inventory references across all three formats. Both
packages retain two sentences/four original WAVs and 39 declared runtime assets.

The accepted selection therefore used **five actual model calls and 16 physical
embedding requests across two runs**, including the retained unused first native
draft. It is **not** a single four-call all-pass run. All six review verdicts are
true for each accepted path. Each run is capped at 16 physical SDK embedding
requests, with retry 0, model max 4,000 tokens and request/run abort deadlines;
the second scope is capped at two model calls. Native zero-call replay here is
**local harness cache only**, with `applicationReplayVerified:false`; durable
native conversation behavior is evidenced separately by browser acceptance.
See the [independent provider/archive verification](../../output/h5p-ai-batch15/provider-acceptance-independent.json)
and [actual cumulative usage](../../output/h5p-ai-batch15/configured-provider-cumulative-usage.json).

## Preserved history and limits

All raw failed and superseded runs remain preserved in the attempt index and
original receipts, including initial QA discovery/readiness issues, the normal
metadata envelope repair, human-Save default oracle, copyright pointer limits,
the genuine blank HTTP encoded-limit bug and the first provider task-reader
failure. Earlier partial or historical passes are not relabelled as the current
whole acceptance. Form proof writers now use content-addressed append-only files
rather than overwrite earlier source-bound form evidence.

The final namespace audit independently inspected all 12 browser and two live
allocations, including failed attempts. It used current absence/name/port
observations rather than cleanup-claimed flags, deleted no resources and makes
no checksum claim about preexisting records. The current milestone is complete;
the broader goal is not. Nine unmapped usable native types still require their
own bounded feasibility, implementation and acceptance work.
