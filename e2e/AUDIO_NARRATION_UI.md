Audio UI regression is prepared, not executed. Use the dedicated runner; do not
start the Playwright configuration directly. A source/artifact plan must be
reviewed before execution. `CREATE_AUDIO_UI_EXECUTE` is an internal fixture gate,
not a substitute for that review.

The test uses real React pages, an actual Passport login cookie, Express
controllers, Mongo persistence/jobs, PDF/DOCX/text parsers, Qdrant indexing and
retrieval, Lumi saving/export, and stock Audio playback. Course setup uses one
authenticated API call; material import, assignment, LO generation, Blueprint,
normal generation, native conversation, approval and acceptance use the UI.
Completion and embedding responses are deterministic local HTTP fixtures. The
two speech responses replay independently qualified real-provider WAV files;
the complete reviewed script must match exactly. No script is rewritten to fit
a clip, and the old capability probe and forensic orphan WAVs are rejected.

Evidence stays separate:

- The successful normal stage in SECOND run
  `61a39c39d9c24c60ae1ecd033e424009` is qualified by its exact stage checkpoint,
  completed owned generation/synthesis receipts, original pre-review SHA,
  actual saved Question, preservation manifest and matching WAV bytes. The
  overall report remains failed because native planning failed before speech.
- A separate successful `audio-native-live-material-acceptance-v1` native-only
  report is still required, including actual HTTP task/script/notes projection,
  completed owned receipts, acceptance/reload/export and preservation. Until then,
  the candidate plan is deliberately `ready: false` and execution is refused.
- The later UI run proves real app behavior with model/speech replay. It does
  not prove a new live model response, pronunciation or intelligibility.

Preparation, with complete absolute artifact directories and full report SHAs:

```sh
node e2e/audioNarration.plan.mjs --plan-only \
  --normal-run=/absolute/qualified-normal-run \
  --normal-report-sha256=FULL_NORMAL_REPORT_SHA \
  --native-run=/absolute/qualified-native-run \
  --native-report-sha256=FULL_NATIVE_REPORT_SHA \
  --plan=/absolute/new-plan.json
```

After independent review and execution authorization:

```sh
node e2e/audioNarration.plan.mjs --execute \
  --plan=/absolute/reviewed-plan.json --plan-sha256=FULL_PLAN_SHA
```

Prerequisites are Node 22, installed Playwright Chromium, unoccupied localhost
8151/8152 ports, and local unauthenticated MongoDB on 27017 and Qdrant on 6333.
The launcher allocates UUID namespaces and refuses collisions. Its private
storage uses `realpath(os.tmpdir())`, an ownership sentinel and a write/read/
delete probe before app startup. It changes cwd before loading the app so it
does not load the repository `.env`. Login is the actual local auto-login path
for a new synthetic `audio-ui-admin`; this does not test SAML.

All completion/speech/embedding requests use the loopback fixture through the
real SDK. Web Fetch rejects non-allowlisted destinations and redirects. Qdrant
permits only exact GET `/`, GET `/collections`, and the allocated collection.
Browser network is limited to app ports 8151/8152. The fixed upper budgets are
in `audioNarrationReplay.mjs`: one profile, digest, LO, Blueprint, normal/native
draft, normal/native review and normal/native speech; at most one requirements
assessment, five capability/agent decisions and 64 deterministic embedding
requests. Unexpected routes, source facts, draft text, recipe, repeats or excess
requests close the fixture. Playwright has one worker and zero retries.

The test inspects full task/transcript/notes, persistence after reload, explicit
native approval before speech, accept/reload, saved WAV hashes and export
dependencies. Playback uses genuine native controls through keyboard input:
Play, Pause, seek, return to start and replay. It never writes `currentTime`,
mocks a media API/event/clock, requests a microphone or invents a score.

The intended frontend command makes an isolated Vite build and preview; neither
has run as part of this source-only preparation. Its empty `envDir` and the
backend's private cwd avoid loading the repository `.env`.

Output is private to `output/h5p-audio-ui/<UUID>/`. Shutdown first preserves
actual Question/Generation/Synthesis/Run/session/material/Quiz state and fixture
counts, closes fixture dispatch, cancels owned native work and polls until
actual Run/material/normal-job states are terminal. RAG/Agenda startup must be
confirmed complete; a partial failed app import retains originals. Only
confirmed idle owned resources are deleted; active work retains its DB,
collection and temporary root. The top-level 300-second child deadline uses
observed descendant PIDs plus unchanged process start times to terminate and
wait for Playwright, backend, frontend and Chromium, with bounded shutdown grace.
It independently checks that app and recorded fixture ports have closed.
Runner success also requires cleanup proof, zero network violations and
unchanged bound sources. Browser or data failures
must be reported honestly before any rerun; no external provider is retried.
