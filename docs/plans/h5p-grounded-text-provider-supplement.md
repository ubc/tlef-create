# IFrame and AR provider semantic supplements

This is source-only preparation. It does not authorize an external request,
read a credential, or establish that a configured account can use the provider.
Root must first review a newly frozen plan and give separate execution approval.
The earlier Audio request remains separate; no Audio or TTS is attempted here.

Each type has its own fresh process and immutable plan, with at most four actual
requests: normal draft, independent normal review, native draft, and independent
whole-native review. Both types together have a maximum of eight requests. The
only external destination is `POST https://api.openai.com/v1/chat/completions`,
using `gpt-4o-mini`. There are no external embedding, LO, Blueprint, agent, media,
speech, website, camera or fallback requests. Draft output is capped at 4,000
tokens and review at 3,000, for at most 14,000 output tokens per type. Each request
has a 120-second deadline and each type a ten-minute total deadline. Monetary
cost is not estimated by this source-only preparation.

The input plan contains the complete fixed Cedar text, two PDF-page strings,
DOCX text, objective, normal request and native request from the existing local
workflow fixtures. It does not create a new material, parse a document, retrieve
vectors or access a course. IFrame retains all supplied literal Unicode,
comparison, code-like notation and URL as inert reading text. AR retains the
complete enabled introduction, marker reading and outro, two protected Single
Choice Set questions/keys, metadata, settings and a typed nine-file local asset
manifest. No PNG, marker pattern or GLB bytes are sent to the provider. The tiny
synthetic marker fixture does not certify camera recognition.

Normal probes call the production prompt, normalizer and semantic reviewer
contracts. Native probes call the actual production IFrame/AR candidate helper,
including its whole-activity review, exact required-goal coverage and returned
contract validation. Their `fresh` callback binds an immutable local synthetic
source. It is not an application lease or a Mongo owner/version assertion.
These are service-level real-provider semantic supplements, not saved workflow
or browser acceptance. Full durable application, parsing/RAG, UI, rendering,
camera, grading, Accept/reload and export evidence remains separately necessary.
Combining the two reports must not be described as one uninterrupted live flow.

The real returned draft is recorded before validation. The reviewer sees that
complete returned draft and the supplied evidence. Known review rejections,
invalid JSON, truncated output or transport uncertainty stop the invocation;
there is no substitution with a known sample, forced pass, automatic repair or
retry. IFrame materialization checks the exact BOM plus reading bytes. AR
materialization verifies every original typed asset and the complete protected
parameter hash after the only allowed text patches.

The AR reading policy v2 explicitly distinguishes the authored reading patches
from the protected native child questions and their source-native scoring. The
CREATE root keeps `correctAnswer:null`; no new root answer input or rubric is
invented or demanded. Contradictions with evidence or inherited written keys and
feedback, missing requested coverage, and every false semantic verdict still
reject the candidate. New normal operations use strategy v2; new native review
contexts use v2 while fully bound historical v1 checkpoints remain readable.
Unknown versions remain invalid, and an old verdict is never reused to review
new text.

Future AR probe requests explicitly name every instrument/function/time,
sunrise→noon→sunset order, readiness mapping and the exact literal `中文 café`
required in the combined actual readings. Exact coverage/literal checks remain.
The earlier real AR normal draft/review rejection is preserved as a failure;
it is not repaired, substituted or re-reviewed. Any later four-call candidate
requires a fresh plan and separately reviewed budget accounting for the earlier
real calls. Prior IFrame real-provider evidence stays scoped to its unchanged
IFrame inputs/contracts; this AR correction does not turn it into a new run or
complete saved-application acceptance.

Only the separately authorized execute path reads the canonical project `.env`,
after exact plan/current-source validation and an exclusive per-plan execution
claim. The execute-only helper reads the bounded regular nonsymlink file through
an `O_NOFOLLOW` descriptor, checks its size and stability, and passes only those
bytes to `dotenv.parse` into isolated maps. It does not call `dotenv.config` or
consult `DOTENV_KEY`, `.env.vault`, dotenv debug/quiet settings or another file;
it never merges into global `process.env`. It first validates file `LLM_PROVIDER || 'openai'` and
`OPENAI_API_ENDPOINT || 'https://api.openai.com/v1'`: provider must be `openai`,
endpoint must have the exact official HTTPS origin and `/v1` path, without
userinfo, query, fragment, control characters or backslashes. A custom endpoint
or different provider refuses before selecting the file's `OPENAI_API_KEY`.
The returned key is nonenumerable and never appears in arguments, hashes,
receipts or output; input bytes and parsed maps are discarded and scrubbed. There is no ambient
environment-key fallback, alternate key, per-user database resolver, endpoint
redirection or organization/project environment setting. This file-config scope
does not reproduce every ambient application override or per-user configuration.
The fixed `gpt-4o-mini` model is a separately reviewed probe choice rather than
an inherited `OPENAI_MODEL` setting. Preparation and injected loader tests never
read the actual `.env` or credentials. SDK retries are disabled, fetch admits one exact request
fingerprint per phase, redirects fail, and every physical dispatch is counted.
Inherited SDK/Node debug logging or disabled TLS certificate verification causes
an early refusal, without printing the configuration or reading the API key.
A process socket guard admits only official-host port 443 connections inside
that validated fetch call, with public DNS results. Other sockets fail closed.
Its actual provider compatibility is still untested until separately approved
execution; the preparation does not loosen the existing loopback app guards.

Started, returned and uncertain responses use separate append-only files in a
private output directory. Raw/partial synthetic output is retained on failure;
provider error bodies, credentials and private dependency errors are not logged.
An execution claim cannot be reused after failure or interruption. A deliberate
new attempt needs a fresh plan and new review. The probe allocates no database,
vector collection, runtime service or temporary media store, and deletes none.

Prepare each plan with Node 22 (no network or credential access):

```sh
node scripts/h5p-grounded-text-provider-plan.mjs --type=iframe-embed --plan=output/h5p-grounded-text-provider-preparation/iframe-plan-first.json
node scripts/h5p-grounded-text-provider-plan.mjs --type=ar-scavenger --plan=output/h5p-grounded-text-provider-preparation/ar-plan-first.json
```

Only after separate review and approval, the proposed entry is:

```sh
node scripts/h5p-grounded-text-provider-probe.mjs --execute --plan=ABSOLUTE_REVIEWED_PLAN --plan-sha256=EXACT_SHA256
```

Without `--execute`, that script also prepares a plan. Source changes invalidate
the plan. The direct production/library/dependency bytes and package lock are
bound; unlisted transitive dependencies and OS libraries are not fully pinned.
No actual execution or real-provider result is claimed by this document.
