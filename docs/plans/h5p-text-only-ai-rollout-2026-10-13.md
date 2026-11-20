# Staged AI support for the newly installed H5P Studio types

The September Studio expansion installed 19 additional official content types
for manual authoring. This rollout adds AI support in batches, beginning with
types that can produce a complete activity without uploaded images, audio,
video, camera input, or speech recognition.

## Batch 1: text-only questions

| CREATE type | Installed native library | Generated normalized fields | Optional media |
| --- | --- | --- | --- |
| Find the Words (`find-the-words`) | `H5P.FindTheWords 1.4.4` | `content.wordList: string[]` | None required |
| Advanced Fill in the Blanks (`advanced-blanks`) | `H5P.AdvancedBlanks 1.4.0` | `content.textWithBlanks` with `___` markers, `content.blankOptions: string[][]`, `content.correctAnswers: string[]` | Media field stays empty |
| Flashcards (`flashcards`) | `H5P.Flashcards 1.7.23` | `content.cards: [{question, answer, tip?}]` | Card images stay empty |

Flashcards uses typed answers and multiple cards in one activity. It is distinct
from the existing singular Flashcard (`H5P.Dialogcards 1.9`), which reveals a
back face. A Flashcards deck or word-search vocabulary list counts as one
Blueprint activity, not one saved question per card or target word.

The normal workflow supports all three with **H5P Package / Standalone** or
**Canvas LTI / Mixed Activity**. Standalone retains its existing requirement of
one Blueprint row with count one. Teaching-purpose defaults add Flashcards to
Support Learning, Advanced Fill in the Blanks to Assess Understanding, and Find
the Words to Gamify Learning. Blueprint planning must filter its choices by
both teaching purpose and selected format before making an AI request.

The Studio **Create with AI** conversation and **Advanced types** can generate
these native activities directly. Native proposals use installed semantics and
the existing review/acceptance lifecycle. They remain independent Studio
activities. The older linked course assistant creates a Column activity and
keeps its existing narrower list; it must not accept a new standalone-only type
as a Column child.

## Batch 2: all remaining pure-text additions

The second batch includes all eight remaining additions that can produce a
complete activity without authored media or microphone/camera input. It combines
the previously proposed reflection and composite batches at the user's request.
The user explicitly deferred both Speak the Words types to the next batch.

| CREATE type | Installed native library | Text contract and learner behavior |
| --- | --- | --- |
| Structure Strip (`structure-strip`) | `H5P.StructureStrip 1.0.6` | Weighted writing sections with title and instructions; length/proportion feedback is not factual correctness grading |
| Cornell Notes (`cornell-notes`) | `H5P.Cornell 0.3.2` | A native Advanced Text reading plus cue, notes and summary writing prompts |
| Information Wall (`information-wall`) | `H5P.InfoWall 0.4.9` | Property labels and aligned text panels; search/filter enabled and fallback images disabled |
| Personality Quiz (`personality-quiz`) | `H5P.PersonalityQuiz 1.0.8` | Declared outcomes and preference questions whose answers associate with exact outcome names; no right/wrong grading or psychological diagnosis |
| Advent Calendar (`advent-calendar`) | `H5P.AdventCalendar 0.3.4` | Exactly 24 titled text doors; native design mode keeps them accessible year-round |
| Game Map (`game-map`) | `H5P.GameMap 1.5.4` | A bounded linear map of text-only native multiple-choice checkpoints with one correct option per stage |
| Impressive Presentation (`impressive-presentation`) | `H5P.ImpressPresentation 1.0.3` | Titled text slides using native Advanced Text; application-owned slide positions and navigation |
| KewAr Code (`kewar-code`) | `H5P.KewArCode 1.2.2` | A literal plain-text QR payload; the runtime renders its QR symbol without an authored image asset |

All eight use **H5P Package / Standalone** or **Canvas LTI / Mixed Activity**.
Game Map stores answer keys per checkpoint. The other seven store
`correctAnswer: null`, and CREATE review/export surfaces present their reading,
writing prompts, outcomes or encoded text without inventing an answer key.
Teaching-purpose defaults use Gamify Learning for Personality Quiz, Advent
Calendar and Game Map; the remaining five use Support Learning.

New native AI drafts use the same bounded text contracts as normal generation.
Trusted conversion code supplies the official nested parameters, stage IDs,
paths and slide positions before installed-semantics and media validation.
Existing native text templates use installed parameter contracts so editing
preserves unrequested content and layout. Media-bearing templates remain
outside this text-only AI path.

Mixed Activity previews now use the same isolated native players as the
published CREATE runtime. The legacy preview core omitted child xAPI identifiers,
which prevented a completed Game Map checkpoint from unlocking the next stage.
The canonical native core preserves those identifiers. Child preview URLs use
signed tokens bound to the owner, learning object and individual question;
learning-objective filtering also limits which children receive tokens.

Mixed Activity grading excludes the seven non-graded types. Game Map forwards
only its root completion score, so an individual completed checkpoint cannot
submit a premature map grade. Reflection-only activities do not submit a grade.

## Container evidence

The compatibility decision is based on the locally installed semantics, not a
general claim that every runnable H5P type works in every lesson layout:

- `H5P.Column 1.18/semantics.json` and 1.20 have explicit child-library allowlists. None
  of the 19 added libraries appear in it.
- `H5P.InteractiveBook 1.11/semantics.json` uses Column 1.18 pages, inheriting its
  child-type restriction; installed Interactive Book 1.13 uses Column 1.20 and
  inherits the same exclusion. This 1.13 descriptor comparison is not a runtime
  acceptance claim: its compiled assets are incomplete in the existing checkout,
  so Studio selects the healthy 1.11 installation.
- `H5P.QuestionSet 1.20/semantics.json` and 1.21 also have explicit question-library
  allowlist; it excludes all 19 additions.
- Standalone uses the native library as the root. Mixed Activity is CREATE's
  composition of isolated native players, not an official H5P container.

Do not broaden a Column or Question Set allowlist merely to make a new selector
option appear. Future container upgrades require their own dependency and real
player validation.

## Audit of the remaining additions

After the first two batches, the remaining eight additions require device input
or authored media. They remain manual-only.

| Proposed batch | Installed type | Text/media classification and required work |
| --- | --- | --- |
| Device-dependent | Speak the Words 1.5.7 | No authored media required, but microphone permission and speech recognition require device/browser testing |
| Device-dependent | Speak the Words Set 1.3.4 | Same speech requirements plus set navigation and scoring |
| Media-dependent | Multiple Hotspots 1.0.1 (`H5P.ImageMultipleHotspotQuestion`) | Required background image and verified hotspot geometry |
| Media-dependent | Image Juxtaposition 1.5.4 | Required before/after images |
| Media-dependent | Image Pairing 1.4.0 (`H5P.ImagePair`) | Images required for each card |
| Media-dependent | Image Sequencing 1.1.0 | At least three images required |
| Media-dependent | Virtual Tour 0.5.8 (`H5P.ThreeImage`) | Scene images required for a usable tour |
| Media-dependent | AR Scavenger 1.4.1 | Camera/markers/patterns or 3D files and real device testing |

The text batches neither synthesize images nor pretend text can replace
required media. Future media batches should begin with owned saved templates
and a clearly defined editing/review contract.

## Export behavior

PDF and Markdown render substantive text for all three types. Find the Words
includes its vocabulary and target-word answer list; its runtime generates the
grid, so printable exports do not claim fixed coordinates. Advanced Fill in the
Blanks includes the passage, per-blank alternatives, and answers in marker
order. Flashcards includes every card and optional hint, with answers only in
Answers or Combined exports.

There is no normalized question Word export service or API. Documentation Tool
has its own native learner-response document export; that capability does not
export a Word answer key for these new types.

Batch 2 PDF and Markdown exports include writing-section weights, Cornell
reading/prompts, property-aligned wall panels, all preference questions/outcomes,
all 24 calendar doors, every Game Map checkpoint, all presentation slides and
the literal QR payload. Questions-only exports omit Game Map answer keys and
Personality Quiz outcome associations. The other seven activities have no
invented correctness key.

## Verification requirements

Check each new type across the normal workflow and native chat paths before
calling the batch complete:

1. Registry/schema and generation validation accept complete pure-text content
   and reject incomplete content; advanced blanks must preserve blank order.
2. AI and manual Blueprint choices filter correctly for Standalone/Mixed
   Activity and reject Column/Interactive Book/Question Set.
3. Normal streaming generation, AI addition, regeneration, Review edit/save,
   native preview, and H5P conversion retain all normalized fields.
4. Native chat requests resolve the installed library, generate valid activity
   parameters without media, and keep the native proposal acceptance boundary.
5. Dependencies and declared runtime assets exist, and exported packages open
   with the expected native controls.
6. PDF and Markdown Questions/Answers/Combined retain substantive content while
   questions-only Flashcards omit answers. PDF checks should inspect extracted
   text from an actual generated file as well as the renderer.
7. CREATE Guide retrieves the new terminology, compatibility limits, and the
   difference between Flashcard and Flashcards.

Focused export verification lives in `markdownExportService.test.js` and
`pdfExportService.test.js`; help retrieval coverage lives in
`helpKnowledgeService.test.js`. The final task report records executed checks
and any live-provider or browser limitations. Mocked generation tests validate
contracts and routing, not teaching accuracy or real provider availability.

## Executed browser acceptance on 2026-10-13

`e2e/text-ai-generation.spec.ts` passed all **9 tests** (seven feature scenarios
plus two authentication setup checks) against the production-built frontend,
real Express controllers, an isolated MongoDB database and temporary H5P
storage. Only the model responses were deterministic test fixtures.

| Browser scenario | Verified behavior |
| --- | --- |
| Normal workflow, each of the three types | Teaching-purpose AI Blueprint API chooses the requested Standalone type; a custom-only Manual Blueprint generates through the real durable job; semantic-review metadata persists; Review edit/save/reload retains changed text; native preview and downloaded H5P package use the expected library with no authored media |
| Native Studio AI conversation, each of the three types | Capability discovery selects the installed library; a real native plan awaits approval; approving generates a checked independent version; native player and H5P download work |
| Mixed Activity with all three types | Existing preview renders all three native learners together without runtime errors |

Learner interactions checked Find the Words **Check → Show Solution → Retry**
with all target words shown, Advanced Fill in the Blanks typed answers and
**2/2 → Retry → 0/2**, and Flashcards hint, typed **Check**, **Next**, and **2/2**.
The browser checks exposed and fixed an omitted AdvancedBlanks
`overallFeedback` array: both generation paths now supply an empty neutral
feedback range, so the native Check handler can safely calculate feedback.
Find the Words also receives its installed orientation defaults even when the
optional editor settings were absent. New Standalone previews use the same
native document builder as package export; incompatible container requests
return an explicit layout error rather than rendering a partial activity.

These initial scenarios use instructor prompts and manually seeded objectives;
they do not claim course-evidence retrieval acceptance. Qdrant was initially
unavailable. After the user authorized starting the required services, Docker
and the existing local Qdrant container started successfully. The subsequent
material-import/RAG acceptance is recorded below.

## Executed service and build checks

Focused backend tests cover streaming and non-streaming generation, strict
text-only parsing, semantic review, manual POST/PUT ownership and no-save
failures, GET/edit roundtrips, runtime availability, container rejection,
native conversion, and three actual H5P archives with declared assets.
PDF/Markdown verification includes 34 tests and extracted text from real PDFs;
CREATE Guide retrieval includes 173 passing checks. Frontend verification
covers capability parity, Blueprint configuration, manual creation and review,
and editing complete cards and blanks. The production build passes.

The configured live `gpt-6-luna` model generated all three types through both
normal streaming and the native generation/review services used by chat: six
initial drafts and six reviews, without database writes or fallback. Human
inspection found an invented word-search grid in one normal draft. Dedicated
prompt constraints and a structural guard now reject that pattern. A follow-up
review incorrectly required an authored grid; the canonical adapter now
supplies trusted runtime context explaining that H5P constructs the grid at
playback. The final live retest returned a simple task description and passed
review. Regression checks retain wrong-answer rejection and explicit fixed-grid
requirements. Total live calls were 16, including these two bounded follow-ups.
Safe synthetic outputs and the before/after evidence are retained locally in
`output/h5p-ai-batch1/live-generation-results.json`.

## Complete material-import/RAG browser acceptance

The combined `e2e/quiz-workflow.spec.ts` and `e2e/text-ai-rag.spec.ts` run passed
**6/6 tests**: two authentication setup checks, the existing MCQ workflow and
three new material-backed cases. Each new case exercises both normal generation
and the native Studio AI chat proposal/approval/version path.

| Source and new type | Verified learner interaction in both paths |
| --- | --- |
| Text → Find the Words | Exact three source terms; Check reports 0/3 before solving; Show Solution marks all three terms |
| Two-page PDF → Advanced Fill in the Blanks | Both actual source answers typed; score 2/2 |
| DOCX → Flashcards | All three actual source answers typed across the cards; score 3/3 |

All three sources are imported through the browser, parsed by the real material
pipeline, indexed in Qdrant and assigned to the learning object. AI-generated
objectives and an AI Auto Blueprint lead to generation through the real durable
job, then persisted questions, source resolution, native playback and export.
The old MCQ regression also checks saved Blueprint settings after reload,
Question Set playback with a correct 1/1 answer and its H5P archive.

Synthetic glossary facts appear only in source material, not the new question
brief or objective text. Test-only model guards require the glossary to arrive
in the relevant retrieved-evidence sections, rejecting absent context,
brief-only facts and competing glossaries. An unassigned contradictory material
with more than five chunks remains excluded. Native chat explicitly selects
the source and saved objective without whole-course context. Questions and
native versions preserve the exact selected material IDs; PDF references retain
both page numbers, page ranges, original filename and page markers. The source
resolver returns the corresponding original material/page. All six new H5P
archives preserve exact answer fields and expected root libraries without
authored media. Neither path reports page errors or H5P placeholder messages.

Embeddings and model responses in the browser suite are deterministic. These
checks verify real parsers, database/vector writes, search filters, evidence
propagation, controllers, jobs and UI; they do not establish semantic ranking
or model teaching quality. Each small synthetic page fits the actual toolkit
chunk size so identical test embeddings cannot accidentally select a trailing
chunk lacking the glossary. The configured-provider supplement below exercises
real embeddings and model responses independently.

The launcher allocates a fresh local MongoDB database and Qdrant collection per
run, refuses namespace collisions and uses temporary upload/H5P storage. It
routes application exits through cleanup, attempts database and vector cleanup
independently and reports failure via a nonzero exit status. The final read-only
resource audit verifies the allocated databases/collections and temporary
storage are absent. Existing MongoDB and Qdrant services remain running; test
API and frontend servers stop after acceptance.
The final combined rerun exited successfully with all six tests passing;
Qdrant health is 200 and its collection count returned to 54. A safe consolidated
result is retained in `output/h5p-ai-batch1/rag-workflow-results.json`.

Run the deterministic material suite with local MongoDB and Qdrant available:

```bash
CREATE_E2E_REQUIRE_RAG=true \
E2E_MONGODB_URI=mongodb://127.0.0.1:27017/tlef-create-e2e \
npm run test:e2e -- e2e/quiz-workflow.spec.ts e2e/text-ai-rag.spec.ts --workers=1
```

## Configured-provider material/RAG supplement

`scripts/h5p-live-material-smoke.mjs` exercised the actual configured embedding
and generation providers with synthetic text, a two-page PDF and DOCX. Each
source was parsed and indexed into an allocated Qdrant collection; the PDF
retained two chunks and both page numbers. Eight embedding calls produced
distinct vectors. A contradictory foreign-owner source was rejected by both
indexing ownership checks and native chat context selection.

All three normal drafts and three native drafts passed their independent
semantic reviews: **six drafts and six reviews**, with no fallback or implicit
retry. Retrieved material, filename, page, chunk and excerpt metadata survived
normal question persistence. Native services retained references in an isolated
proof record; native session/version persistence is covered by browser
acceptance separately. All six H5P archives preserve the generated parameters,
contain the declared runtime assets and contain no authored media. Native
archive validation reused saved outputs without additional model calls.

The fresh MongoDB database, fresh Qdrant collection and allocated uploads were
removed. The report records a concurrent browser-QA snapshot limitation: the
original full collection-name baseline was not persisted, so a complete
per-name preservation comparison is unavailable. Writes and deletion targets
were confined to this run's allocated namespaces; a read-only cleanup audit
confirmed their absence and 54 persistent collections after excluding known
concurrent QA namespaces. Evidence is retained locally in
`output/h5p-live-material-1c565d50d44847728854ca68d37421e4/report.json` and
`cleanup-audit.json` in the same directory.

## Batch 2 configured-provider material/RAG acceptance

The same isolated live harness imported synthetic text, a two-page PDF and
DOCX through the real parsers, indexed them with real configured-provider
embeddings, and exercised each of the eight types through normal generation
and the native generation/review service used by Studio chat. Foreign-owner
indexing and native context selection were rejected; retrieved references
retained the selected material, original filename, page/chunk and excerpt data.

The first bounded run accepted 13 of 16 paths. A normal calendar with duplicate
door titles was correctly rejected. The native reviews exposed two false
rejections: declarative calendar readings were treated as incomplete prompts,
and empty optional Game Map audio defaults were treated as authored sound.
Prompts now require unique numbered calendar titles. Review guidance explains
verified native behavior: reading or reflection is valid, design mode keeps all
doors accessible, and actual media file paths remain prohibited.

An explicit three-path retest accepted both calendar paths and native Game Map.
Thus all **16 final paths** passed independent review. The two bounded runs used
**19 drafts and 19 reviews** in total, with no fallback or automatic retry.
Native live source persistence uses an isolated proof record; authenticated
Studio session/version persistence is checked separately by browser acceptance.
Evidence is in `output/h5p-live-material-72282e3dd7624bab9adeb162e4f7a626`
and `output/h5p-live-material-e8ce9d1d759f46d5b95185ab24e0926c`.

`scripts/h5p-batch2-package-audit.mjs` reuses those final reviewed outputs without
model calls. All 16 final archives preserve the native parameters, contain every
declared runtime asset, and contain no authored media. Both QR archives also
contain the exact corrected installed bundle. The run's allocated databases,
vector collections and uploads were removed; each live run preserved its full
hashed collection-name snapshot, including a concurrent browser-QA namespace.

## Batch 2 native runtime fixes and Unicode QR maintenance

Advent Calendar's native overlay requires a `.h5p-container` root. Canonical and
legacy preview roots now provide that class, allowing all 24 text doors to open.
Personality Quiz outcome associations now use the native runtime's comma-space
separator, including when an existing text template uses another comma spacing.

KewAr Code 1.2.2 included a UTF-8 encoder but selected its older byte-truncating
default. Chinese QR text therefore produced incorrect encoded bytes even when
the displayed payload looked correct. The trusted Hub package and upstream
1.2.3/master did not contain a correction. A local source patch explicitly
selects the existing UTF-8 encoder. The unmodified pinned 1.2.2 source reproduced
the installed JS/CSS exactly; only the compiled JS changes by 50 bytes, with no
descriptor, dependency or version change. The manifest records this as a CREATE
patch, and `scripts/h5p/patches/kewar-utf8.patch` preserves the source change.

Normal, native and frontend validation now limit QR text to 1,200 UTF-8 bytes,
reject malformed Unicode, and preserve Chinese/emoji. Independent jsQR decoding
confirms exact text and byte values for ASCII, Chinese, accents, emoji and the
400-Chinese/300-single-codepoint-emoji boundary; ASCII matrices are unchanged.
Repository tests exercise the actual compiled QR factory and exported bundle.
A real blank native editor accepted keyboard-entered Chinese and emoji, saved,
and reopened the exact text without browser errors. Its temporary storage was
removed. Provenance, guarded apply, decoder QA and editor evidence are retained
under `output/h5p-ai-batch2/kewar-maintenance`.

Maintenance inventory preserves two existing limitations: Interactive Book 1.13
has incomplete compiled assets (the healthy 1.11 runtime is selected), and the
pre-existing `h5p-core` directory digest differs from its stored lock. The QR
apply guards captured the actual base tree and updated only KewAr's manifest and
library digest; unrelated core assets and their recorded baseline were retained.

## Batch 2 complete material/browser acceptance

The final strict `e2e/quiz-workflow.spec.ts` + `e2e/text-ai-rag.spec.ts` run passed
**15/15 tests**, with zero failures, skips or flaky results. This includes two
authentication setup checks, the existing MCQ regression, all eleven first- and
second-batch RAG cases, and a Mixed Activity containing all eight batch-2 types.
It ran against the production-built frontend, real Express controllers, a fresh
MongoDB database, real Qdrant and temporary upload/native storage. Browser model
responses and embeddings are deterministic; configured-provider acceptance is
recorded separately above.

| Batch 2 source/type | Native learner behavior checked in normal and AI chat paths |
| --- | --- |
| Text → Structure Strip | All source-grounded guidance, three weighted writing fields and native length feedback |
| Two-page PDF → Cornell Notes | Exact reading, three note inputs/state and cue hide/show behavior |
| DOCX → Information Wall | All aligned property values and working search/filter |
| Text → Personality Quiz | Multi-outcome associations, two preference answers and correct resulting category |
| Two-page PDF → Advent Calendar | Every one of the 24 authored doors opens with its source text |
| DOCX → Game Map | Two linked checkpoints unlock sequentially, both keys work, map finishes with 2/2 |
| Text → Impressive Presentation | Three source slides, forward/back navigation and visible text |
| Chinese/emoji DOCX → KewAr Code | Exact Unicode payload in native parameters, QR SVG and text popup; independent matrix decoding is recorded above |

Each material is imported through the browser, reaches `completed`, is assigned
to its learning object, then grounds an AI objective, AI Auto Blueprint and the
real durable generation job. Source facts appear only in material, not the
objective or generation brief. Evidence guards reject missing, brief-only and
contradictory context. An unassigned contradictory decoy has more than five
chunks. Native chat pins the material and saved objective while excluding
whole-course context, then follows actual plan approval and saved-version flow.

Review edit/save/reload preserves complete nested authored fields and source
references. Both PDF pages resolve to their exact original page markers; PDF and
DOCX references retain their original filenames. Both paths download their
canonical H5P package with exact fields, expected root/dependencies and no
authored media. Mixed Activity additionally verifies non-graded flags for the
seven reflection/resource types and Game Map root completion, alongside actual
playback of all eight roots without page errors or placeholders.

Consolidated verification uses installed Node **22.22.3**: **27 backend suites /
645 tests**, **9 frontend files / 90 tests**, and the production build pass.
The first consolidated attempt used the host's default Node 18; three existing
JSDOM runtime tests failed because that runtime cannot load the installed ESM
dependency. The complete rerun with Node 22 passed without changing dependency
versions or relaxing assertions. Raw results are retained in
`output/h5p-ai-batch2/backend-results.json`, `frontend-results.json` and
`playwright-rag-final.json`.

This acceptance verifies local CREATE Preview/Mixed Activity. It does not claim
an external Canvas LTI launch or live grade passback. Cornell host-level note
persistence and the upstream experimental presentation runtime still require
verification in the instructor's intended delivery environment.

The separate non-RAG `e2e/text-ai-generation.spec.ts` regression passed **9/9
tests**, again with no failures, skips or flaky results. Its custom-only Manual
Blueprint cases follow the actual Continue to Review action when the generated
result stays on the generation tab. It retains edit/save/reload, native chat,
learner playback, package assertions and the first three types together in
isolated Mixed Activity players. The two final browser runs therefore contain
24 passing executions: 20 functional scenarios and four authentication setup
checks. The second result is `playwright-first-batch-final.json`.

The final read-only `scripts/h5p-batch2-service-audit.mjs --after` probe confirms
Qdrant health 200, the exact original 54 collection names and three MongoDB
database names (stored only as hashes), and absence of the final allocated
database, collection and temporary storage. Full name lists match the retained
pre-batch baseline, so prior failed test attempts did not leave extra namespaces
or remove an original namespace. Both final run receipts are retained. Ports
8051 and 8092 have no test listeners; existing MongoDB and Qdrant stay running.
The consolidated record is `output/h5p-ai-batch2/verification-results.json`.
