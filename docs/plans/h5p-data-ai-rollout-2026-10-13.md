# Native H5P Summary, Questionnaire, Timeline and Chart — fourth AI batch

This batch adds four normalized workflow types and bounded text/data generation
contracts for their native Studio AI activities. Legacy `summary` remains
Accordion with the same stored fields and label. New `h5p-summary` is the native
statement-selection assessment. The normalized catalogue now has 33 types.

| CREATE type | Native library | Teaching purpose | Authored content | Grading |
| --- | --- | --- | --- | --- |
| H5P Summary (`h5p-summary`) | H5P.Summary 1.10.32 | ASSESS | 1–8 groups of 2–6 statements; first authored statement correct; introduction and optional hints | One point for each correct first attempt |
| Questionnaire (`questionnaire`) | H5P.Questionnaire 1.3.11 | SUPPORT | 1–8 open-ended, single-choice or multiple-choice survey items; required flags; 2–6 choices for choice items | None |
| Timeline (`timeline`) | H5P.Timeline 1.1.25 | SUPPORT | 1–12 chronological events; source dates/ranges; titles and descriptions | None |
| Chart (`chart`) | H5P.Chart 1.2.22 | SUPPORT | Bar or pie; 1–12 unique labels and source-supported positive values | None |

## Installed container evidence

All four are allowed in Column 1.18 and 1.20 and therefore in Interactive Book
1.11 and 1.13 through their Column pages. All four support a single Standalone
root and CREATE's Canvas LTI Mixed Activity. None appears in Question Set 1.20
or 1.21 child allowlists. These facts come from installed semantics rather than
assuming that a runnable library supports every container. Course Presentation
1.27 accepts Summary only, but it is not a normal workflow delivery format.

The adapter/container matrix, frontend selectors, saved blueprints, normal
question schema, raw create/update validation, LLM strategies, installed native
conversion, preview and package export agree on these four types. Preview
routing now follows each adapter's allowed containers; previous standalone-only
text and speech types retain their restrictions.

## Text and data contracts

Summary groups preserve their correct statement at authored index zero;
native playback shuffles choices. The grouped saved key is derived from those
statements, so a stale edited answer key cannot overwrite correctness.
Questionnaire uses actual OpenEndedQuestion 1.0 and SimpleMultiChoice 1.1
children; preferences and reflections never receive correctness flags or a
fabricated key. Required flags control response completion only.

Timeline accepts real Gregorian dates from 0001–9999 in YYYY, YYYY-MM or
YYYY-MM-DD form, retaining source precision. A range cannot end before its
start and events must remain chronological. BCE, approximate and missing dates
cannot become fabricated exact dates. Chart accepts finite positive values
0.0001–1,000,000,000 with at most four decimal places. Both installed modes have
this bounded value restriction; zero/negative/missing values cannot be altered
to fit the contract. Pie data must describe comparable parts of one whole.

Every compact field is bounded plain, normalized Unicode text. HTML, links,
authored media and unsupported child-library instructions are rejected before
Mongoose can drop unknown fields or coerce malformed content. Timeline's inert
native asset objects and Chart's locally rendered SVG are not authored images.
A saved native text template retains accepted unrequested interface settings,
feedback, dimensions, colors and date precision through its native contract;
media-bearing templates use the official editor outside this compact AI path.

Human editors expose group statements and hints, survey response modes and
required flags, event dates/ranges and bar/pie data rows. Preview, edit, reorder,
save and reload preserve these structures. PDF/Markdown contain substantive
content: Summary uses a stable shuffled print order with matching answer labels,
Questionnaire includes responses and required flags, Timeline preserves dates
and ranges, and Chart prints the exact data table. The three ungraded types use
Activity Notes rather than an answer key. There is no normalized Word export.

## Summary retry and score boundaries

Installed Summary has public resetTask() but no native learner retry button.
CREATE's application-owned helper observes the public H5P factory and supplies
**Retry summary**, including nested Column/Interactive Book instances. It invokes
the public reset and resize contracts; it does not alter vendor classes or
first-attempt scoring. A wrong selection followed by the correct statement
advances with the lost point retained. Reset starts a fresh attempt.

Summary emits child answers and a final root answered event. CREATE forwards
only that root identity's final score for a Summary item. Existing Game Map and
Speak the Words Set still require root completed events. Questionnaire, Timeline
and Chart are excluded from Mixed Activity score aggregation. Survey submission
is not a grade and authoring preview does not collect learner responses.

The retry helper belongs to CREATE's native/Lumi player, not the exported vendor
bundles. An external H5P host retains its own retry/reset controls. External
survey reporting and actual Canvas launch/grade return need host acceptance.

## Opaque-origin Timeline loading

Actual browser playback found that Timeline reads its installed library.json
with an XMLHttpRequest that triggers a JSON-header preflight. Global Express
CORS ended that OPTIONS request before public asset headers could be added.
After fixing Express, a second real probe found Vite's own CORS ended the
frontend request before the API proxy. Both layers now install the same
read-only library preflight before their ordinary CORS middleware. The policy
covers only `/api/create/h5p-preview/libs/`, GET/HEAD, and Content-Type or
X-Requested-With; mutation methods, authentication/custom headers and protected
course/render APIs receive no new grant. It does not add an iframe same-origin
permission or change credentialed API CORS. Eleven local HTTP regressions and
ten actual Vite dev/preview probes verify the seam and exclusions. Browser
acceptance confirms Timeline's real descriptor GET succeeds with CORS headers.

## Configured-provider acceptance

All eight normal/native paths passed using real configured-provider generation,
independent semantic review and actual source parsing/embeddings. Synthetic text,
DOCX and a two-page PDF reached completed and remained limited to the selected
owner/materials. Date precision/ranges and Chart's exact Direction12,
Temperature7 and Rainfall3 values were explicitly checked. Normal questions
were saved/reloaded with evidence. Native service evidence uses isolated proof
records; actual authenticated Studio session/version persistence is verified
separately in browser acceptance.

The first bounded run accepted six paths. It rejected normal Chart's assessment
wording and returned400 for native Timeline's structured-output request. The
three non-graded strategies now own a resource prompt instead of inheriting
assessment/distractor/hypothetical-data instructions. Chart review explicitly
allows ungraded comparison/reflection questions while forbidding grading claims
and fabricated values. Timeline's structured schema now uses a positive-year
regular expression without lookaround; Gregorian and precision checks remain
strict. The original400 had no preserved provider detail, so regex incompatibility
is an inference from the before/after behavior, not a recorded provider reason.

A targeted two-path follow-up accepted normal Chart and generated/validated the
correct native Timeline. Its reviewer incorrectly compared H5P's native comma
dates with compact hyphen strings. Adapter guidance now explains the encoding:
`2022,3` retains the exact month precision of `2022-03`; `2024,2,29` retains the
exact day of `2024-02-29`. The exact existing Timeline parameters and saved source
excerpts were reused for one successful review without another draft, parser,
embedding, database or collection. Wrong dates/ranges still fail validation.

In total: ten generation requests (including the rejected400), ten review
requests and eighteen embedding calls across these explicitly bounded runs;
zero automatic retries. Original failures are retained. Final eight packages
were rebuilt and independently checked offline for exact parameters, semantic
verdicts, media absence, main libraries and every declared JS/CSS asset, with no
additional model calls. Evidence:

- `output/h5p-ai-batch4/live-provider-summary.json`
- `output/h5p-ai-batch4/package-audit.json`
- `output/h5p-live-material-0ee5bb80c8b04bd98896e37a352fc661/report.json`
- `output/h5p-live-material-0f22dcf4f28d4688be9a708a509a2749/report.json`
- `output/h5p-live-material-5ba820b4ef1e48ea982ca2998c5056ba/report.json`

## Executed automated verification

- Backend: **37 files / 882 unique passing tests**, taking the latest complete
  result per file across the initial broader run and changed-file follow-ups.
  Old fresh-native Chart fixtures and a stale default-type expectation were
  updated for the new compact contract; privacy, repair and source assertions
  remain. Original failed reports are retained, rather than called a clean
  first run. See `backend-final-summary.json`.
- Frontend: **10 files / 124 passing tests**, covering human editors, grouped/null
  keys, API payloads, date/numeric/Unicode bounds, canonical selectors, chapter
  Question Set switching guards and previous text/speech editor regression.
- New browser acceptance: **9/9 in one clean final run** (seven functional cases
  and two authentication setups). Four full material→LO→Blueprint→normal question
  and native Studio chat scenarios cover text/DOCX/two-page PDF, selected-source
  retrieval, contradictory unassigned material exclusion, PDF page resolution,
  edits, save/reload, actual player interactions and media-free archives. Three
  additional all-four container cases cover Column, Interactive Book and Mixed
  Activity, including native root identity, aggregate2/2 and Question Set
  rejection. All eight normal/native packages and two container packages have
  exact installed patch/asset checks. Summary uses native wrong→right1/2 then
  Retry→2/2; Questionnaire enforces required responses and completes actual
  open/radio/checkbox responses without a score; Timeline navigates exact
  year/month/day/range events; Chart validates bar/pie values and real geometry.
  Model/embedding responses in browser tests are fixtures; actual provider
  semantic acceptance comes from the separate bounded runs above.
- Proportional prior-type browser regression adds the old source/RAG/MCQ and
  controlled speech cases plus manual/native and Studio Chart recovery. Final
  selection contains **34 distinct functional cases plus two distinct
  authentication cases**:42 passing executions with eight authentication
  executions, not42 unique cases. Forty-four H5P archive verifications passed.
  A stale old Studio save-button selector failed after actual Chart rendering;
  it was corrected to the current control, then actual PATCH, refresh, SVG,
  exact values, export and reimport passed in a scoped recovery run. The raw
  failure remains. See `playwright-summary.json` for the exact selection.
- Final production frontend build succeeds. Full standalone TypeScript checking
  does not pass: the direct command stops on TypeScript6 baseUrl deprecation;
  a command-only override exposes repository-wide JSX/test/legacy Question union
  errors. No typecheck success or unrelated config/dependency repair is claimed.
- `git diff --check` passes. No vendored library changes were made in this batch.

Browser evidence is `playwright-data-summary-final.json` and
`timeline-browser-descriptor-responses.json`. Earlier fixture selector/type-ID
mismatches, the required-response popup/blur diagnosis, and both Timeline
preflight failures remain in raw reports and screenshots. They do not establish
acceptance; the final fresh run does.

## Remaining integration and cleanup

The normal catalogue now has **33 types**. Excluding its three existing container
formats, **21 usable native Studio activities** are still unavailable in the normal workflow:
three direct-AI activities (Arithmetic Quiz, Audio Recorder, Course Presentation),
twelve media/external template activities and six manual media additions. See
`catalog-audit.json`; this counts native activities, not just scored questions.

The read-only baseline has54 Qdrant collections and three MongoDB databases.
All browser/live work uses fresh receipt-owned namespaces and temporary uploads.
An independent final read-only audit confirms every namespace and upload folder
from all eight browser runs and two live-resource runs is absent; the saved-review
run allocated no database or collection. Ports8051/8092 are closed. MongoDB has
the same three name hashes; all54 original Qdrant collection-name hashes remain.
Two additional collections appeared that match none of this batch's allocation
receipts. Their attribution was not established, and they were not deleted.
The Qdrant total is therefore56; no exact unchanged-name/count claim is made.
The initial strict-count mismatch and final scoped reconciliation are retained
in `namespace-cleanup-audit-initial.json`, `namespace-cleanup-audit.json` and
`service-audit-after.json`. This verifies namespace preservation, not a checksum
of every preexisting document or vector. External H5P deployment/Canvas grade
return and survey collection were not tested.

The final consolidated record is `output/h5p-ai-batch4/verification-results.json`.
No user database/vector service was stopped, and unrelated working-tree changes
were preserved.
