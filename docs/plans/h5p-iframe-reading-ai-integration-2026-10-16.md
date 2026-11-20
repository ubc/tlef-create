# IFrame Embed AI reading integration

Started: 2026-10-16. Bounded staged acceptance completed on 2026-10-17 for the
normal and saved Studio workflows. The checkpoints below distinguish actual
local application/RAG/browser evidence from separate real-provider semantic
checks; they do not establish one uninterrupted live-provider application run.

The normalized `iframe-embed` activity creates one complete source-grounded
reading in the installed `H5P.IFrameEmbed 1.0` library. It is an ungraded support
resource. The model supplies a short outer task, `content.readingText` and
optional learning notes; CREATE supplies a local UTF-8 TXT file with BOM and the
fixed native layout. No image, remote iframe URL, teacher media template,
microphone, learner answer key or automatic grade is required.

The body is bounded to 6,000 UTF-16 code units and 18,000 UTF-8 bytes, before and
after trimming/NFC normalization. Task and notes have independent bounds. Invalid
surrogates, embedded BOM and inappropriate control characters are rejected.
Literal angle brackets, code and URL text remain reading text. They never become
native source configuration. React displays them as text, TXT has inert response
headers, and Markdown escapes literal HTML.

The installed allowlists admit this exact library in Column 1.18/1.20 and
Interactive Book through Column. Normal exports use the existing healthy pinned
Column/Book versions. Standalone and CREATE Mixed Activity also support it.
Question Set and Course Presentation exclude it. Mixed Activity excludes reading
from its grade denominator and grants no microphone access.

Permanent TXT storage is a distinct typed lane because `source` is a scalar,
unlike ordinary H5P media `.path` references. A generated document binds each TXT
asset to its exact IFrame source slot, canonical reading and hashes. The normal
package carries those bytes explicitly. Studio saving creates owned content,
adds the permanent text file, saves again and verifies the reopened source and
file bytes. Combined documents must preserve their existing files as well.
Generic Quick generation directs this type to AI chat before model admission.

Normal preview replaces only verified IFrame source slots with short-lived
relative capability paths. The capability binds owner, learning object,
question, content ID and exact file digest; the file resolver checks the current
owned Question or owned immutable Canvas export snapshot. The LTI player points
H5P's content base at the main API for this typed resource. There is no core
runtime or global CSP change.

Native chat must review the complete reading before permanent file creation.
Current, proposed and historical versions expose the complete reading only
after matching their owned saved native parameters and actual TXT bytes. Missing
or altered content must return an unavailable projection. A source filename or a
model summary is not a substitute for the complete reading.

The earlier [local TXT runtime foundation](h5p-iframe-local-txt-foundation-2026-10-16.md)
remains bounded evidence for that exact library patch. It does not establish this
new application workflow or complete 200% reflow acceptance. No new browser
foundation run is implied by this integration.

At this integration's earlier snapshot, registration was 53 normal types, with
51 previously accepted within their staged scopes. AR Scavenger has since been
registered at a 54 registered / 51 accepted / 0 unmapped snapshot. The subsequent
IFrame and AR checkpoints bring the current total to 54 registered / 53 accepted /
0 unmapped. Audio real-provider native acceptance remains pending.

## Completed local verification

The frozen implementation passed one combined backend run of 25 whole test
files, 494 tests, in
`output/h5p-iframe-txt-preparation/root-final-first-jest.json`. It includes normal
streaming and fallback with an offline model transport, Mongoose validation,
manual REST edits, actual signed TXT HTTP responses, native generation receipts,
replay/Accept gates, full version projections, and existing Audio/native
regressions. Earlier failed diagnostic runs remain in their original files.

The official offline SDK passed four profiles: native IFrame root, Column 1.18,
Interactive Book 1.11, and TXT mixed with a synthetic PCM media file. Each profile
saved, reopened, saved normally again, exported, imported through the real SDK
and re-exported. The exact UTF-8 BOM text survived; original mixed media bytes
also survived. Actual PDF text extraction retained CJK, literal code, the final
reading line and learning notes. Markdown retained inert text.

The separate frontend run passed nine whole files and 165 tests. Help retrieval
and Blueprint constraints passed two whole backend files and 413 tests.
Production build passed. These reports and exact source bindings are in
`output/h5p-iframe-preparation/frontend-help-handoff-first.json` and
`output/h5p-iframe-txt-preparation/leaf-foundation-first/handoff-first.json`.

Copying/restoring an IFrame with local scalar files is rejected before a new
content/version is created. Existing manual HTTP(S) URL-only copying retains its
old behavior. Native AI reading revision remains unsupported. Reused content,
existing version recovery and every generated-reading Accept path verify the
actual owned root, fixed parameters and TXT bytes; an intact replay purchases
nothing, while a changed or missing file cannot become accepted reviewed text.

This verification starts no actual CREATE application, MongoDB/Qdrant or
browser, and makes no external AI request. Temporary HTTP listeners and SDK
storage are test fixtures. Full text/PDF/DOCX material import, real RAG/provider
generation and complete application browser flows remain outstanding. The
separate pending Audio provider authorization is not an executed IFrame test;
its frozen source plan must be rebound after these source changes.

## Subsequent runtime and application checkpoints

The separate [runtime verification](../../output/h5p-iframe-preparation/runtime-verification-first.json)
covers real native IFrame reading in Standalone, Column 1.18, healthy Interactive
Book 1.11 and CREATE Mixed Activity. Complete literal TXT bytes, end-of-reading
scroll access, inert markup/URLs, opaque-frame restrictions and the Mixed native
question's actual 1/1 aggregate have passing checks. Preserved attempts and
visual capture limitations are recorded separately; this is not authenticated
application/RAG or real-provider acceptance.

The isolated full-application harness uses actual React, Passport, MongoDB,
Qdrant, parsers and generation services. Only completion/embedding HTTP is a
declared local deterministic fixture. Its retained runs now establish actual
text/PDF/DOCX import, page-aware PDF indexing, all-three-source objective
references and an automatically generated IFrame Blueprint. A later run reached
the normal draft and independent review, but did not complete saved question
generation or the saved native conversation. Original
failures and scoped post-process cleanup receipts remain unchanged under
`output/h5p-iframe-workflow/`.

That application test found real DOCX text loss in the toolkit's final
Markdown-to-text conversion: its HTML-tag regexp deleted literal `2 < 3` and
code examples from Word text. The application now uses the existing Mammoth
raw-text API only for DOCX plain-text extraction. Real Word archives, cached
content and indexed evidence retain comparisons, literal tags, entity notation
and Unicode. Six focused backend files passed 436 tests, including material
indexing, scoped retrieval, reference resolution and help retrieval; exact
sources and the retained first failure are in the [fix verification](../../output/h5p-iframe-preparation/docx-import-fix-verification-first.json).
Existing materials were not migrated or silently re-indexed.

Other retained failures were test setup assumptions: the UI uploads one file
per request; Standalone must autosave one manual row with count one before
switching modes; Blueprint-only additional instructions are not automatically
the per-question Focus Area. The corrected harness uses the actual UI controls
and keeps all evidence checks. It does not inject saved plans or weaken model
sample validation. The earlier fetch-only network boundary did not prove that
independent transports such as SDK Axios were blocked; no external Hub access
was observed in these IFrame workspace runs. The backend socket boundary is now
installed before Mongo/application startup and held through asynchronous cleanup.
The [ELEVENTH application checkpoint](../../output/h5p-iframe-workflow/5d3ff51993d543bba4e33e724163c4b1/root-checkpoint-first.json)
records zero denied connections/lookups, final guard restoration, all owned
processes/ports closed and verified removal of its own database, collection and
temporary files. Its draft received all three materials' facts and literal text.
The normal review was correctly rejected because the QA response included
`goalCoverage: []` when the actual zero-required-goal schema excluded that field.
The fixture correction follows the requested schema; production validation stays
unchanged. This failed run remains failed. Complete workflow and configured-provider
acceptance remain pending.


The subsequent TWELFTH run completed normal drafting, semantic review and
question persistence, then exposed a production provenance defect: four chunks
were supplied to generation but only the first three were saved as references.
The second PDF page and DOCX occupied those first three positions, so the text
material's evidence disappeared from the saved question despite being supplied
to the model. The original failed run remains preserved at
`output/h5p-iframe-workflow/ccb7dcf07caf495f831e86452ee8f9fd/`.

The shared question-reference builder now preserves every supplied retrieved
chunk by default, and streaming generation no longer applies a three-reference
cap. Retrieval limits, 500-character reference excerpts and the independent LO
and Coverage Map display policies are unchanged. This also covers regeneration
and linked course revisions through their shared builder. References describe
provided generation context; they do not prove each excerpt caused the answer
or passed every semantic-review truncation boundary.

Seven whole backend suites passed 79 tests, including four-chunk streaming saves
for IFrame, AR and Multiple Choice. A separate real local HTTP route suite passed
8 tests, including four complete saved references and exact regeneration replay;
its model-input projection intentionally excludes retrieval scores while saved
references retain them. The first route attempt's incorrect score-projection
expectation remains recorded separately. Help retrieval passed 406 tests. Exact
receipts are `evidence-persistence-second-jest.json`,
`evidence-persistence-route-second-jest.json` and `full-evidence-help-first.json`
under `output/h5p-iframe-preparation/`. These regression tests use declared mocked
model/database boundaries and are not full-app or real-provider acceptance.
The THIRTEENTH full-app plan binds the production fix and updated help text while
retaining the original all-three-material requirement and unchanged QA behavior.


The THIRTEENTH run confirms the provenance fix in the actual application: the
saved normal question retains four references from all three imported materials,
and the real source-reference preview resolves. Full task/body/notes checks also
pass. It then reaches the runner deadline while filling the exact-label reading
editor after clicking Edit; it never reaches native TXT interaction or Studio.
The [root checkpoint](../../output/h5p-iframe-workflow/c869bb48c1194bd9974ff6df1df0704c/root-checkpoint-first.json)
retains the original failed report and trace. All 14 observed processes, stdio and
ports closed, followed by verified recovery of the run's own database, collection
and temporary directory with baseline names preserved. Only the pre-close socket
proof exists (zero denials); final socket restoration is not claimed for this
interrupted run. The suspected later TXT locator-action/RAF issue is independent
of this first observed edit-field failure.


The FOURTEENTH browser run passes actual reading edit, PUT save and reload with
no additional model dispatch. The original implicit-label selector mismatch was
reproduced using the actual React field and installed Playwright label engine,
then fixed in QA with explicit field identity and value checks. Single actions
are now bounded at 30 seconds. A separate TXT trusted-input helper preserves the
script-disabled response policy, but this run never reaches that helper: both
the browser and independent request receive HTTP 404 for the owned normal-preview
TXT body. This is an application preview failure under investigation, not a
successful native-reading or native-conversation result. Its retained
[root checkpoint](../../output/h5p-iframe-workflow/ecfb4b65b7a149c3b705602fb515ce9c/root-checkpoint-first.json)
records zero socket denials, final boundary restoration, all 15 processes/ports
closed and verified own-resource recovery. Signed preview URLs are omitted from
the checkpoint. The failure screenshot shows the Preview page above the TXT
frame; no visible-reading acceptance is claimed.


The normal-preview 404 is now reproduced with the actual saved question and real
Mongoose hydration. Hydrated nested content enumerates undefined fields from
other question types; the unchanged strict IFrame contract correctly rejects
those fields. The authorized current-question query now uses `.lean()` after its
existing owner, quiz, publication and type checks. Plain persisted reading data
then passes the same normalization and exact file-digest comparison. The
immutable Canvas snapshot fallback is unchanged because those questions use a
Mixed schema and already return plain content.

Five whole focused backend suites pass 58 tests, including the default resolver
with real Mongoose Query/hydration and rejected owner, publication, expiry, digest,
noncanonical and unrelated-field cases. The separate signed HTTP route suite
passes all 8 tests, retaining inert headers, HEAD/Range, ownership and snapshot
coverage. Receipts are `preview-hydration-focused-first-jest.json` and
`preview-persistence-routes-first-jest.json` under
`output/h5p-iframe-preparation/`. This narrow read-boundary fix awaits its new
full-application browser run; the original FOURTEENTH failure remains failed.


The FIFTEENTH full-app run verifies the read-boundary fix: both the actual browser
and independent API request receive HTTP 200, and the API body matches every
expected BOM/text byte. The browser body is still empty because Helmet's inherited
`X-Frame-Options: SAMEORIGIN` rejects the opaque sandbox ancestor. The retained
browser console confirms that cause. This is a separate application framing bug,
not a TXT interaction failure: trusted input, tail visibility, exports and the
Studio conversation remain unreached. The [checkpoint](../../output/h5p-iframe-workflow/66f625606896481aa7e9fa8597a8c325/root-checkpoint-first.json)
keeps the original failed report, omits signed URLs and records verified process,
port and own-allocation cleanup with zero socket denials and final restoration.

The framing correction removes X-Frame-Options only after verifying a canonical
owned TXT reading, its bytes and actual native source slot. The sandbox CSP,
nosniff, private caching and authorization remain enforced. Three whole HTTP/SDK
regression suites pass 59 tests. The SIXTEENTH browser run reaches the actual
inert text; its next failure is a QA actionability wait on an offscreen child.
The SEVENTEENTH run completes the normal application lane, including actual
keyboard/wheel access to the final reading line and H5P export. The saved Studio
conversation also generates and independently reviews a complete candidate with
the correct TXT bytes; it stops before Accept at a redundant focus action whose
trial clicks move the nested viewport. Its [checkpoint](../../output/h5p-iframe-workflow/1e2e54213e3242feadc62d631dd6b952/root-checkpoint-first.json)
preserves the failed overall result and the passing partial evidence separately.

The EIGHTEENTH run exposes a second QA measurement error during initial preview
reveal: the native iframe auto-resizes between two observations, which the test
incorrectly labels a transform. The [retained checkpoint](../../output/h5p-iframe-workflow/b371088d0c9d48459073ef7885a539bb/root-checkpoint-first.json)
records the original failure and verified cleanup. The revised helper pairs
stable read-only geometry observations and checks actual CSS transform evidence;
it retains clipped hit testing and independent keyboard/wheel/tail checks. These
QA changes require another browser run; they do not establish Accept/reload/export.

A separate [real-provider service-level probe](../../output/h5p-grounded-text-provider/iframe-embed-7079e3e2f7c344d6bdd8a40f2652b45f/report.json)
passes four actual gpt-4o-mini requests: normal draft/review and native candidate
draft/review. Both complete returned readings pass the unchanged Cedar coverage
and literal-text checks, and materialization preserves their exact BOM/text
bytes. This probe uses production contracts with frozen synthetic source context;
it does not run a parser, database, browser or saved chat. It supplements the
separate local application evidence and does not represent one uninterrupted
real-provider application flow. Complete saved Studio browser acceptance remains
open until Accept, reload and export pass in one fresh local run.

The TWENTIETH local application run now passes both complete workflows through
Accept, reload and exact H5P export. Text/PDF/DOCX processing, normal semantic
retrieval, all-three-material source references, edit/save/reload and the saved
Studio context/approval/candidate flow pass. Native Studio grounding uses the
full material inventory; numeric semantic relevance scores are not generated
there. The normal reading fits its viewport, so it needs no artificial scroll;
the overflowing native reading passes five real PageDown inputs and wheel
up/down before its final line is visibly accessible. Root and an independent
reviewer inspected both actual screenshots and exact TXT/ZIP bytes.

The [independent closure](../../output/h5p-iframe-preparation/independent-staged-closure-first.json)
clears this bounded staged acceptance. The original report's visual-pending
fields remain unchanged, with a separate root visual checkpoint and an
append-only correction of its initial normal-scroll wording. All 14 observed
processes, ports and stdio close; uncertain optional Agenda startup triggers
verified post-process recovery of only the run's own allocations, with existing
namespace names preserved. The socket guard restores with zero denials.
This local application evidence and the separate four-call provider supplement
do not establish one uninterrupted live-provider application run, physical
devices or complete 200% reflow. Existing native revision/restore exclusions
remain unchanged.
