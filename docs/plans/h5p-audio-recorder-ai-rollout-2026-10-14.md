# Audio Recorder AI support — batch 6

Status: complete. Implementation, unit, provider, package and native browser gates passed. The later Book companion regression also passed with local chapter navigation. This batch is progress toward the broader H5P support goal, not completion of that goal.

## Supported authoring and delivery

`audio-recorder` authors one plain-text `recordingPrompt` (1–2,000 characters), a plain task and source-grounded explanation. Both normal generation and the Studio chatbox use installed `H5P.AudioRecorder 1.0.33`. The activity has no authored media, recognition settings, accepted answers or correctness key; persisted `correctAnswer` is null. It belongs to **Support Learning**.

| Delivery | Supported |
| --- | --- |
| Column 1.18 / 1.20 | Yes |
| Interactive Book 1.11 / 1.13, through Column | Yes |
| Standalone | Yes |
| CREATE Mixed Activity | Yes |
| Question Set 1.20 / 1.21 | No |

Course Presentation allows this child in its native editor, but CREATE's current compact Course Presentation AI contract still generates reading slides only. That existing contract was not expanded here.

The learner records with the microphone, pauses, continues, finishes, plays their recording, downloads a WAV and confirms Retry to discard it. This library uses native `getUserMedia`, Web Audio and a Blob Worker that encodes mono PCM16 WAV. It does not use speech recognition, transcribe, grade, upload or submit the learner's audio. Speak the Words remains the separate speech-recognition activity.

## Implementation

- `audioRecorderContracts.js` validates full normal responses and plain-text boundaries; `audioRecorderAdapter.js` projects the native task and validates native labels before device privileges.
- `studioAudioRecorderStrategy.js` generates compact text tasks and preserves unrequested native template text, labels and exact library identity.
- The backend adapter, schemas, raw API checks, review guidance and frontend plan/manual/review editors share that contract. Recorder activities are omitted from aggregate correctness grading.
- Generated recorder previews require a stable origin, microphone delegation, Blob Worker and downloads. `h5pAudioRecorderPreviewPolicy.js` applies installed semantics and strips executable companion HTML before granting those capabilities. Verified Documentation Tool text children and Interactive Book Question Set assessment chapters also remain supported; the documentation converter now emits the installed text-input size as the required select string. It refuses external embeds and unverified media companions. Existing non-recorder previews retain their opaque sandbox; existing prepared Speak the Words previews keep microphone delegation.
- Legacy converters' empty optional feedback arrays are canonicalized to absence in a cloned preview input. Saved records and general Studio validation are unchanged.
- PDF and Markdown include the task and Activity Notes, preserve bilingual text and do not fabricate a transcript or answer key. Help retrieval covers the visible controls, privacy, microphone recovery and container exclusions.

## Recorded checks

Reports are retained under `output/h5p-ai-batch6/`.

- Backend: 43 distinct suites / 1,046 tests passed, using the latest result for each file. Includes native preview sanitization, unsafe embed refusal, recorder HTTP headers, owner-scoped prepared preview and existing speech permissions, API/schema round trips, material references and actual Unicode PDF extraction.
- Frontend: 15 distinct suites / 256 tests passed. Includes parent iframe permissions derived from the actual viewed question/version, manual and review edits, blueprint selection and prior activity regressions.
- Configured provider: two drafts, three reviews and six guarded embedding calls; two accepted paths. Synthetic text, DOCX and two-page PDF were parsed and indexed in a fresh isolated namespace. Selected PDF references retained page, chunk, section and source metadata; contradictory foreign-owner evidence was rejected.
- The first native review rejected the harness's normal-only field wording, although the native parameters were correct. The same saved draft passed one representation-neutral re-review, with no new generation or embeddings. Both raw drafts and the first rejection remain available.
- Two offline packages contain the exact reviewed normal/native content, declared runtime assets and no authored audio/image/video files. The package audit made no model calls.
- Browser: six distinct functional cases and two authentication cases passed. Full text/DOCX/PDF material import, indexing, LO/blueprint generation, normal question persistence, source inspection and native Studio chat generation were exercised. Nine selected native players produced 18 downloaded PCM16 WAV files; eight authored-text H5P archives were checked. Capture uses Chrome's synthetic microphone input with the real native device/worker/audio/download pipeline, without mocking H5P, `getUserMedia` or the Worker. Pause excludes the paused interval from PCM; Retry acquires a new stream; finishing stops tracks and closes the audio context. These checks do not claim a human hardware-microphone test.
- The first browser runs found test mismatches: icon prefixes in button names, labels hidden in narrow Studio previews, the native timer's 200 ms display refresh, and a selector matching both the presentation menu and panel. Raw failures are preserved. Five affected cases passed a scoped rerun; the passed Interactive Book case was retained. No native runtime or device-policy failure remained. The vendor's narrow controls still lack explicit accessible labels.
- The production frontend build passed through the isolated browser launcher. The final read-only cleanup audit confirmed all three browser namespaces and both provider/review receipts absent, all temporary roots removed, ports 8051/8092 closed and the original 54 Qdrant collection / three MongoDB database names unchanged.

## Later composite Book regression

Batch 7 added an actual Book with an Audio Recorder and Documentation input page, followed by a Question Set assessment chapter. This found the native Book's parent-hash navigation failing inside the recording iframe sandbox. Application-owned support now keeps fragments in the player window; the sandbox is unchanged. Real Next page changes chapter 0 to 1, the parent hash remains unchanged, the Documentation field uses the installed string value `3`, and the assessment scores 1/1, resets and scores 1/1 again.

The companion case passed and produced two further PCM16 WAV downloads and one Book archive. Together with the original selected cases, Audio acceptance covers seven distinct functional cases, ten selected recorder players, 20 WAV files and nine authored-text archives. `output/h5p-ai-batch6/playwright-composite-accepted.json` preserves this later evidence without regenerating the original AI drafts. The 14 new navigation unit tests and independent cleanup audit are recorded under batch 7. Original batch 6 counts above remain the historical core gate.

## Scope and remaining work

The actual frontend/backend catalog agrees on 36 normal AI types and 18 usable native activities still unavailable in normal workflow. Drag and Drop has now passed an isolated pure-text engine proof for 1.14 and 1.15; registration and real pointer/keyboard acceptance belong to batch 7. The remaining activities require real media or an external resource; they need an owned template bridge and runtime validation rather than invented assets.

External Canvas launch/grade return and other H5P hosts were not tested. No full repository typecheck pass is claimed: the prior TypeScript configuration, JSX and legacy-union diagnostics remain. No commit, push, PR or deployment was requested.
