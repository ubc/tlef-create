# Audio local UI fixture

`audio-local-ui-fixture-v1` is a separate, unexecuted full-app UI test. It does
not unblock or execute the rejected native live-provider plan. The original
`audioNarration.plan.mjs` readiness gate and rejection artifacts remain intact.

Both normal and native lanes use the complete, unchanged narration and WAV from
the independently qualified normal stage of SECOND run
`61a39c39d9c24c60ae1ecd033e424009`. That overall report remains failed. Qualification
checks its exact completed owned generation/synthesis receipts, original draft,
reviewed script, saved Question, preservation manifest and export bytes.
No native live report, changed script, probe WAV or orphan is substituted.
The native lane creates its own new real app receipts in authoring-session scope;
it does not inherit the old normal receipt's authorization.

Planned scope: actual isolated React build/preview, Passport login, Express
controllers, Mongo/jobs, real text/PDF/DOCX parsers and Qdrant, LO and Blueprint,
normal generation, full immutable script/task/notes and source preview, native
Play/Pause/seek/replay, saved Studio Build with three selected materials and a
saved LO, explicit plan approval, fresh generation/synthesis receipts, Accept,
reload and byte-identical H5P export. Completion/embedding/speech HTTP responses
are local fixtures. There are zero external provider requests. Both native
screenshots need root visual review. Pronunciation, intelligibility, acoustic
script alignment, new provider quality and the separate native real-provider
requirement remain unproven. Every report keeps `nativeProviderAccepted:false`.

Use Node 22. Preparation reads synthetic artifacts and hashes source, the
installed Chromium executable, Node and canonical pdftotext; it starts no app,
listener, browser or database and reads no credentials:

```sh
node e2e/audioLocal.plan.mjs --plan-only --plan=output/h5p-audio-local-ui-preparation/plan-first.json
```

Root reviews the immutable plan before a single execution:

```sh
node e2e/audioLocal.plan.mjs --execute --plan=ABSOLUTE_REVIEWED_PLAN --plan-sha256=FULL_SHA256
```

Execution allocates its own fresh `create_audio_local_ui_<32hex>` Mongo DB,
`create-audio-local-ui-<same32hex>` Qdrant collection, canonical sentinel-owned
private temp root and output directory. It requires unused 8151/8152 ports,
existing loopback Mongo 27017/Qdrant 6333, the pinned parser and installed browser.
Only during execution, a dedicated reader extracts QDRANT_API_KEY into memory
from the explicit repository .env; its value or hash is never retained. Actual
RAG must send that header itself. No AI credentials are read. The app changes
cwd to its empty private directory so dotenv cannot load repository credentials.

The shared socket helper's fixed Audio profile admits loopback 8151/8152,
27017/6333 and the one allocated fixture port. HTTP/HTTPS/Axios/TLS/net escapes,
foreign profile ports, DNS escapes and Unix sockets are denied. Fetch separately
restricts methods, model/speech paths, Qdrant collection and credential scope;
redirects are errors. Browser traffic stays on the two application origins.
Exactly one draft/review/speech response per lane is allowed, only after the
complete exact draft/evidence/recipe checks. Other model calls have fixed caps.
No retries, fallback provider, media API/time mocks or microphone are used.

Startup, bounded diagnostic redaction, positive worker drain, PID/start-time
tracking, stdio and all app/fixture port closure are mandatory. Pending optional
Agenda start retains allocations. A separate once-only parent recovery may
remove only the exact sentinel-owned allocations after fresh complete process
closure and idle/scope/baseline checks. Unknown state remains retained. Original
failure and cleanup receipts are preserved. Failure stops the run; no automatic
rerun occurs. Source/artifact/executable changes invalidate the reviewed plan.
