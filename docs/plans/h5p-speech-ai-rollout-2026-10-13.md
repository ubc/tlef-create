# H5P speech AI support — third batch

This batch enables the two speech types deferred from the text-only rollout.
It generates written tasks and accepted answers, with no authored images,
audio files or model-generated speech. Learners answer through the native
browser speech-recognition API.

| CREATE type | Installed library | Authored content | Grading |
| --- | --- | --- | --- |
| Speak the Words (`speak-the-words`) | `H5P.SpeakTheWords 1.5.7` | One task, 1–6 accepted alternatives, installed input-language tag | Zero or one point |
| Speak the Words Set (`speak-the-words-set`) | `H5P.SpeakTheWordsSet 1.3.4` | 1–8 tasks, each with its own 1–6 accepted alternatives and language | Sum of genuine native child tasks |

Both types support **H5P Package / Standalone** and **CREATE Canvas LTI /
Mixed Activity**. Installed Column 1.18/1.20 and Question Set 1.20/1.21 omit both
libraries from their child allowlists. Interactive Book 1.11/1.13 uses those
Column versions and inherits the exclusion. Speak the Words Set is its own
standalone activity, not the H5P Question Set delivery format. A whole spoken
set occupies one Standalone Blueprint row with count one. Both types join
ASSESS planning defaults, filtered against the selected format.

## Contracts and UI

Single normal content stores `acceptedAnswers: string[]` and `inputLanguage`,
with `questionText` as the spoken task. Set content stores `speechQuestions`,
each containing `question`, `acceptedAnswers` and `inputLanguage`. Alternatives
are bounded at 160 characters and tasks at 2,000 characters. Normal answers
are derived as `string[]` for a Single and `string[][]` for a Set, retaining
each task's alternatives. Raw POST/PUT validation runs before Mongoose can
discard media fields or coerce a malformed list. Defaulted serialized content
survives edit/save/reload; a stale UI key cannot overwrite the derived key.

The 122 language values come from installed semantics, with English (US) as
the default. The actual native matcher removes periods, trims outer spaces
and lowercases; it does not judge pronunciation or accept semantic paraphrases.
Equivalent accepted alternatives are not distractors. The contract rejects
duplicate alternatives under that matcher, punctuation-only answers, invalid
Unicode, invented language tags, HTML, links and authored media.

Human-readable editors expose the task, one accepted answer per line and a
language selector. Set add/remove/reorder controls retain language and answer
groups with their task. Review cards and printable exports display substantive
tasks and grouped keys. Questions-only PDF/Markdown omit answers; Answers and
Combined include every declared alternative. Chinese PDF text uses the bundled
unmodified Noto Sans SC 2.004 subset, with its OFL license and source/hash
provenance retained under `routes/create/assets/fonts/README.md`; Latin-only
exports retain their existing DejaVu fonts. This does not claim every speech
language has complete printable glyph coverage.

Native AI drafts use bounded compact text contracts. Trusted converters create
official native parameters and actual `H5P.SpeakTheWords 1.5` children before
installed-semantics and media validation. Saved text templates keep their native
parameter contract and preserve unrequested alternatives, language, order,
introduction and feedback. Missing Set overall feedback receives a neutral
native default so the result screen can render. Media templates remain outside
this text-authored AI path. Independent authoring versions now persist their
actual library; an older version without that metadata receives no inferred
microphone grant from the session's current plan.

## Native microphone and error behavior

Normal Review, native Studio and Mixed Activity delegate microphone capability
only to the known speech roots. Mixed parents delegate it to their speech
children. Normal generated previews retain `sandbox="allow-scripts"`, including
their opaque origin; no same-origin permission was added. Studio's existing
authenticated Lumi iframe retains its ordinary same-origin boundary, with its
microphone grant based on the actual viewed library. Real Chrome probing shows
that its Web Speech API can capture synthetic audio with this isolation when
the frame chain delegates `microphone *`. Arbitrary imported-package previews
do not receive a new microphone grant.

CREATE's native preview and Lumi renderer add an application-owned recovery
helper because the installed recognizer handles successful results but omits
browser-error recovery. Denied permission, network/audio/language failures,
empty recognition endings and a 30-second recognition timeout stop listening
and display a retry instruction. They do not invent a wrong answer or emit a
grade. Intentional stop and Set navigation suppress false failure messages.
Leaving/hiding the page aborts capture; browser history restoration resets the
guard for a new session. Notices participate in native preview sizing, and
the helper never stores transcripts or recordings.

Mixed Activity forwards a spoken Set's **root completed** score. A child answer
cannot prematurely submit the whole Set's grade. Exported H5P packages contain
the original installed speech bundles; CREATE's recovery helper belongs to its
player rather than rewriting those upstream packages. External host error UX,
microphone delegation, recognition service and Canvas launch/grade passback
require destination acceptance.

## Configured-provider material/RAG acceptance

The bounded live harness imported and indexed synthetic text, DOCX and a
two-page PDF using the actual configured embedding provider. Single DOCX and
Set PDF evidence then grounded both normal generation and the native service
used by AI chat. All **four paths** passed their independent semantic reviews:
four drafts and four reviews, seven embedding calls, no automatic retry or
fallback. Both PDF pages, material/filename/chunk/excerpt metadata and persisted
source references remained intact. Foreign-owner indexing/context selection
were rejected. Normal questions were saved and reloaded; native service source
persistence uses isolated proof records, with authenticated session/version
persistence checked separately in browser acceptance.

All four final H5P archives passed offline parameter, grouping, child-library,
media and declared-asset validation without another model call. Evidence is in
`output/h5p-live-material-ef0818a6b2c242bcb56e40969ed6f28f` and
`output/h5p-ai-batch3/package-audit.json`. The allocated live database, vector
collection and uploads were removed; all original collection-name hashes matched
the live run's final snapshot.

## Initial real recognition probes

Fresh Chrome 155.0.8059.40 profiles were probed with locally synthesized English
PCM audio, fake microphone capture and a Web Audio `MediaStreamTrack`. No
physical user microphone was recorded. Real browser `start`, `audiostart`,
`soundstart` and `speechstart` events were observed, including an opaque iframe
with microphone delegation. These probes **did not obtain a final transcript**.
The cloud path ended without a result or reported no speech; local English
recognition was reported downloadable but its installation returned false,
including with component downloads enabled. One headed attempt closed before
completion. The reports retain these limits and do not diagnose an unproven
network/provider cause.

Controlled Web Speech events exercise the actual native recognizer integration,
matching, scores, error recovery and navigation in automated browser tests.
They do not establish real microphone transcription accuracy. A final spoken
answer acceptance still requires Chrome with a working recognition service.

## Executed automated verification

Final evidence is retained under `output/h5p-ai-batch3`:

- Backend: **32 files / 732 unique passing tests**, deduplicating the initial
  31-file run and subsequent focused runs. The final five-file run passed all
  231 tests after delayed abort/end restoration and fatal E2E cleanup fixes.
- Frontend: **11 files / 111 passing tests**, including generation controls,
  blueprint restoration, human editors, preview permissions and review.
- Browser: **26 distinct functional cases plus two shared authentication
  setup cases** pass in the selected final reports. This combines the prior
  RAG/MCQ partition, final speech 8-case report and first-batch 9-case report;
  the final recovery supplement reruns one existing case plus authentication.
  Earlier raw failures remain intact and are explicitly separated in
  `playwright-summary.json`; this is not a claim of one clean combined run.
- Native runtime checks cover real Single/Set instances, grouped languages and
  alternatives, manual stop, wrong/correct/solution/retry, Set navigation and
  unique root completion with score 2/2. Permission/network/no-speech and
  delayed old `onend` after page restoration produce no fabricated answer.
  Both root identity and score are checked. Transport events are controlled.
- Full browser RAG checks import actual DOCX and PDF files, resolve both cited
  PDF pages, exclude an unassigned contradictory material, persist normal
  answers and authenticated native authoring versions, and inspect packages.
  Browser model/embedding responses are fixtures; semantic provider acceptance
  comes from the separate bounded live run described above.
- All production frontend starts use `npm run build && npm run preview` and
  reached the tested app. Existing bundle warnings remain. `git diff --check`
  passes. PDF/Markdown tests and help retrieval are included in backend counts.

An HTTP fixture exception in the first failed browser run left its uniquely
allocated database and collection. The saved receipt was strictly verified
before removing only those resources. The E2E launcher now awaits exact-scope
cleanup for uncaught exceptions and unhandled rejections; isolated subprocess
regressions prove delayed cleanup completes and failure exit codes survive.
Independent final audits confirm all eight browser-run databases, collections
and temporary upload roots are absent. MongoDB has the same three database-name
hashes and Qdrant the same 54 collection-name hashes as before testing. These
checks verify namespace preservation, not a checksum of every existing record.
The browser API/frontend ports 8051/8092 are stopped; existing backing services
remain running. See `namespace-cleanup-audit.json` and `service-audit-after.json`.

## Human microphone acceptance page

`node scripts/h5p-speech-manual-qa.mjs` serves a read-only page at
`http://127.0.0.1:8063/` using the four reviewed synthetic packages and actual
native renderer. It needs no model/database calls and stores no recording or
transcript. The normal frames preserve their opaque sandbox. A UI probe found
all four actual root instances, available real browser recognition APIs, correct
microphone policy and zero runtime exceptions, without starting capture.

The page can be used for individual hardware acceptance. Press **Push to speak** on the
first card and say **ready**; require correct feedback and 1/1. Then try a wrong
answer and Retry. For the Set, say **sunrise**, **noon**, **sunset**, navigate
through the tasks and require Finish to report 3/3. Repeat on the native cards
and record failures or recognition-service errors. The initial probes did not
close real recognition acceptance. The follow-up below now verifies the actual
browser recognizer using synthetic microphone input; an individual's physical
device, room acoustics and deployment still need their own check.

## Follow-up: actual browser recognition passed

The missing-transcript diagnosis was a **test input routing problem**. With the
original fake-device/file flags, `getUserMedia` measured non-silent synthetic
audio while Web Speech emitted no sound/speech and returned `no-speech`.
Chromium's [fake stream](https://raw.githubusercontent.com/chromium/chromium/main/media/audio/fake_audio_input_stream.cc)
reads the WAV only on its fake audio format; its
[audio manager](https://raw.githubusercontent.com/chromium/chromium/main/media/audio/audio_manager_base.cc)
and [speech capture](https://raw.githubusercontent.com/chromium/chromium/main/content/browser/speech/speech_recognizer_impl.cc)
use different format selection paths. Adding `--disable-audio-input` to an
isolated QA browser forces synthetic input for the native capture route.
The same natural English WAV then returned a trusted final transcript with
`recognition.start()`. No learner-facing browser flag or recognition workaround
was added to CREATE.

Non-looping WAVs include 1.5 seconds of leading silence and three seconds of
trailing silence. A separate six-attempt probe reused the actual recognizer
and swapped audio between starts: ready, banana, ready, sunrise, noon, sunset
were all recognized. Native HTTP continuous recognition and final-only results
were retained. Raw initial failures remain available; only final passing runs
establish acceptance. Original unforced probes did not verify the hardware
input source; the final runs explicitly disable physical audio input.

The final **pure-observer full-application run passed 4/4 tests** in 91.7 seconds:
two authentication setups and two RAG scenarios covering all four normal/Studio
learner paths. It received **14 trusted final recognition events**: four wrong
banana attempts scored zero, and ten correct sunrise/noon attempts scored one.
Both normal and Studio Sets completed **2/2 twice**, with a real whole-set Retry
between attempts and root xAPI identity/completion assertions. English (US) and
English (Canada) configurations were observed. Actual material parsers, Qdrant
selection, source references, LO/Blueprint jobs, edits, authenticated AI chat,
versions and media-free H5P exports ran; model/embedding responses were fixtures.
No native constructor, prototype, start, results or events were replaced, and
the final QA observer did not call start/stop/abort. No H5P placeholder or
uncaught browser error occurred. Evidence and actual product screenshots are
under `output/h5p-speech-real-qa/playwright-real-asr-summary.json`.

Additionally, the four **already-reviewed configured-provider outputs** were
played using actual recognition in the native renderer: **18 audio attempts**,
Single wrong → Retry → correct 1/1, and each three-question Set completing
**3/3 twice** after whole-set Retry. All four passed without a recognition mock
or a test-side flush. The local four-card QA gallery now keeps fixed iframe
heights: dynamic gallery resizing had moved a pointer outside the child frame
during scoring. This change affects that read-only QA page, not CREATE's normal
or Studio renderer. See `reviewed-player-real-asr.json`. Single's official UI
hides Retry after a fully correct answer; retry acceptance uses a wrong answer
first. Set exposes a whole-set Retry on its results screen.

The final independent audit confirms the three new E2E databases, vector
collections and temporary upload directories are absent; the three database
names and 54 Qdrant collection names still match the earlier batch baseline.
API 8051 and production frontend 8092 are stopped. The tests establish actual
Chrome 155 recognition and grading with synthesized input, not physical-user
microphone acoustics, Chinese ASR accuracy or deployed Canvas grade passback.

To reproduce on this macOS development host, prepare the synthetic audio with
`node scripts/prepare-real-speech-audio.mjs`, then run with Node 22 on PATH:

```bash
E2E_MONGODB_URI=mongodb://127.0.0.1:27017/tlef-create-e2e \
CREATE_E2E_REQUIRE_RAG=true CREATE_E2E_REAL_ASR=true \
CREATE_E2E_REAL_ASR_MANIFEST="$PWD/output/h5p-speech-real-qa/audio/manifest.json" \
npx playwright test e2e/speech-real-asr.spec.ts --workers=1
```

The separate reviewed-package check uses the local manual server:
`node scripts/h5p-speech-real-player-qa.mjs`. These are opt-in diagnostics;
ordinary tests remain independent of Chrome's external recognition service.
