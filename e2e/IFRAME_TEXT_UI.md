# IFrame complete workflow acceptance preparation

This dedicated harness runs the real React build and application with real local
MongoDB, Qdrant, text/PDF/DOCX parsers, Passport sessions, durable generation jobs
and Lumi. Only completion and embedding HTTP responses are deterministic local
fixtures. It performs no speech generation and has no dependency on Audio runs.
Fixture review demonstrates application wiring, not real model semantic quality.

Preparation is source-only. Do not start the backend or Playwright until the
parent agent has reviewed a fresh immutable source/payload plan and given GO.
The current preparation is not an acceptance result.

Use Node 22. Plan-only reads and hashes repository/dependency files, writes a new
plan under output, and performs no service probe or browser operation:

```sh
node e2e/iframeText.plan.mjs --plan-only --plan=output/h5p-iframe-preparation/workflow-plan-first.json
```

After review, the separate execution entry requires that exact plan and SHA:

```sh
node e2e/iframeText.plan.mjs --execute --plan=ABSOLUTE_PLAN --plan-sha256=EXACT_SHA256
```

The runner requires unused application ports 8155/8156, existing loopback MongoDB
27017 and Qdrant 6333, and installed Playwright Chromium. It does not start, stop
or replace those backing services. SAML and Ollama are unused. Authentication is
actual auto-login/Passport for a synthetic instructor in an empty owned database.
Authentication waits for this run's positive startup receipt: actual own MongoDB,
RAG collection, Lumi editor/player and all three persisted prompt templates must
be ready. The optional Agenda initializer must have settled on its own DB and
collection, but its processing loop may remain unavailable. Every poll retains
only safe readiness booleans, including the actual processing=false diagnostic;
this is not a claim that Agenda is healthy. An incomplete core startup keeps its
allocated namespaces and temporary files; an empty Run list is insufficient.
The built frontend uses `http://localhost:8156` for its own API requests, through
the existing Vite preview proxy to the real backend on8155. The actual browser
must confirm its authenticated `/auth/me` result and the real course/material UI
within20seconds before importing anything. This tests browser cookies and normal
application authentication; an API-request-context login alone is insufficient.
A bounded browser-readiness receipt records safe fixed failed-request codes,
without cookies, credential values or request bodies.

The exercised upload route runs RAG directly; text processing uses the in-process
processing service. Normal generation uses its durable worker map and saved
Studio uses its own leases/worker. These paths do not dispatch Agenda jobs. The
legacy optional queue is not a core prerequisite. Cleanup still requires bounded
shutdown of its exact own instance and no processing handle, running or locked
jobs. If its processing interval was never observed, an unresolved original
`start()` can still resume after `shutdown()`: the child retains its owned DB,
collection and temporary storage. Shutdown alone does not prove quiescence.
The separate parent recovery runs only after every observed process and stdio
has closed and all exact app/fixture ports are closed. It rechecks the run ID,
canonical temp and sentinels, current own idle counters and baseline namespace
names, then deletes only those three owned allocations and proves absence.
Append-only recovery claim/before/final receipts preserve the original child
cleanup. Any partial recovery failure has no automatic retry. Other uncertain
cleanup still requires independent scoped audit; workflow idle checks remain.

The plan binds the exact `/usr/local/bin/pdftotext` canonical executable bytes.
Execution verifies them before launching and supplies an owned `tool-bin` symlink
as the first PATH entry. The launcher confirms that the first parser found has
those exact bytes. This does not pin the parser's OS-linked libraries. The PDF
must actually retain two-page metadata, and DOCX parser/RAG evidence must retain
Unicode, literal markup, comparison and URL text before fixture review can pass.

Each execution gets a fresh 32-hex run ID, `create_iframe_ui_<id>` database,
`create-iframe-ui-<id>` Qdrant collection, canonical `mkdtemp` storage and an exact
sentinel. Before allocation, two Qdrant name snapshots and all Mongo database
name hashes are saved. Cleanup may remove only this run's sentinel-owned data
after bounded positive worker drain. Unknown initialization or active work keeps
the DB, collection and temporary storage for diagnosis. Before/after application
snapshots, fixture counts and cleanup receipts are retained under the run output.
Final name preservation does not claim unchanged preexisting record checksums.

The actual UI imports all three material formats, assigns them, generates an LO,
creates an Auto Blueprint, streams one normal IFrame question, opens source
evidence, edits its complete body, saves/reloads, reads its native TXT and exports
the package. Saved Studio chat selects the same three materials and saved LO,
requires explicit plan approval, creates a native candidate, displays the full
owned text, accepts it, reloads and exports byte-identical TXT. Reading checks use
real frame content and trusted keyboard input; no CSS, scroll state or native
player API is replaced. Read-only DOM ranges check tail text intersects the
viewport, and real screenshots are retained for visual inspection. A screenshot
still needs inspection before claiming a visible browser-reading pass. Existing
native document revision/restore is excluded.
Selecting PDF and DOCX together dispatches one actual upload request per file.
The harness awaits both filename-matched responses, verifies unique returned
material IDs in source-file order, then waits for all three materials to finish
before checking their embedding metadata. Response order never substitutes for
processing completion; every original embedding and literal-text gate remains.
Blueprint **Additional Instructions** belong to planning. After generating its
row, the test opens **Blueprint details** and edits the real **Focus Area** with
the bounded Cedar reading request while keeping its generated LO linked. The
actual saved row and normal-generation HTTP request must retain that request and
LO. No hidden custom-prompt control, API plan injection or React state editing is
used. Bounded fixture diagnostics separate phase-marker and complete-evidence
booleans without retaining prompt/source text; the original rejection gate stays.
The fixture review response follows the actual requested schema: `goalCoverage`
is present only when explicitly required, with every exact goal ID. Ordinary LO
linkage still contributes its complete task context; it does not invent a new
required-goal contract. Real shared-reviewer regressions cover zero, one and two
explicit goals while preserving all six semantic checks and full-draft matching.

The model router accepts only exact recognized request families with the Cedar
fixture source markers, exact complete drafts, review types and bounded dispatch
counts. Unexpected request, missing evidence, altered draft or exhausted budget
closes the fixture dispatch gate. Neither speech nor any external endpoint is
allowed. Both OpenAI SDK module systems must use guarded Web Fetch, with redirects
disabled. Browser resources are restricted to application ports; no component,
controller, RAG or document save response is mocked.
Backend Axios and other native transports have an additional socket admission
boundary, installed after the owned fixture port is known and before Mongo/app
startup. It permits only exact loopback8155/8156, that fixture port, Mongo27017
and Qdrant6333; localhost DNS results must also remain loopback. Other TCP, HTTPS
or Unix destinations fail closed with fixed safe codes. The existing fetch,
Qdrant path and credential guards remain required. The socket guard covers all
asynchronous drain/cleanup, then restores and saves final evidence synchronously
immediately before process exit. Acceptance requires both denial counters zero,
the exact profile/ports and restored=true. Admitted calls count native connect
delegations, not successful connections. The shared guard/test are source-pinned;
its pure tests substitute the underlying transport and create zero real sockets.

The outer runner has a 420-second deadline, observes descendant process identity,
waits up to 65 seconds after TERM, then bounded KILL if necessary. It independently
checks application and owned fixture port closure. A first failure is retained;
there is no automatic rerun, provider fallback or silent cleanup claim.

Both Playwright web servers explicitly start from the repository root. Bounded
stdout/stderr logs retain infrastructure errors and stacks, with authentication,
configuration and ordinary body/response lines omitted. The real first
Playwright startup/test error is reported before missing secondary cleanup proof.
The failed first startup attempt remains under its original run directory.

The existing local Qdrant requires authentication. Only actual execution extracts
`QDRANT_API_KEY` from the explicit repository `.env` into memory; source-only
preparation never reads or hashes that file. No real AI credentials or other
configuration values are consumed. The key and its hash are never retained in
plans, reports, fixture responses or logs. Baseline and cleanup requests explicitly
attach it only to the exact allowed local Qdrant origin and namespace paths.
Production RAG receives its ordinary key configuration and must transmit its own
header; the guard never fills in missing authentication. It refuses credential
leakage to fixture/app/other origins and keeps redirects and external access
disabled. A safe startup stage/status/code receipt is saved before cleanup.
