# CREATE Supported Question Types

This document records the question types currently exposed in the CREATE question creation flows.

## Material-image vision Multiple Choice — real normal v2 and repaired local workflows passed; native supplement pending

This first wave adds image-aware generation to existing `multiple-choice`; the **54 registered / 54 previously scoped acceptances** remain the catalogue baseline. It is not an additional type, a new normal Standalone mapping, or a completed new vision-workflow acceptance claim.

Uploaded PDFs supply bounded full-page renderings from up to the first 12 pages; DOCX supplies actual referenced embedded PNG/JPEG images from the main document body, with source context and captions. Partial extraction is reported. This does not crop individual PDF figures, follow remote image links, generate media or replace text parsing/indexing. Older uploads can explicitly extract from their retained source through the Blueprint picker.

Normal **Manual Mode → Multiple Choice → Single answer → Use material image** selects one exact image from current assigned materials without a saved H5P template. Blueprint save/restore, readiness and question generation preserve the material/image/hash binding. Generation drafts and independently reviews the actual same pixels with selected RAG evidence. Unreadable/nonvisual/ambiguous output fails; unsupported providers, changed sources or uncertain paid operations have no automatic text fallback, model replacement or paid retry.

Normal compatibility remains **Column / Interactive Book / Question Set / CREATE Mixed Activity**. Native Studio separately supports standalone **H5P.MultiChoice 1.16**: attach selected owned materials, request an image-based question, verify the proposed material/page/image in the plan and choose **Accept plan & generate** before reviewing the candidate and **Accept changes**.

The first-wave reviewed visual question, choices, answer, feedback, alternative text and image form a read-only unit. A new Blueprint question or native activity is required for changes; native revision, restore and manual-editor changes are blocked. Image plans always require explicit approval of the proposed image. H5P packages resolve the reviewed image from its owned immutable generation receipt. PDF/Markdown exports containing these questions are explicitly refused with `MATERIAL_IMAGE_PRINT_EXPORT_UNAVAILABLE`; use H5P. Existing saved-media template adapters keep their separate protections and acceptance records.

Authenticated local browser acceptance passed for normal Column and native Studio initial creation: actual text/PDF/DOCX import, parsing/extraction, Mongo/Qdrant indexing and retrieval, image selection/approval, draft and independent review with the exact same pixels, save/reload, two wrong-answer retries followed by a correct 1/1 answer, native Accept/reload and exact-image H5P exports. The model responses in this browser run were deterministic local fixtures. Column/Interactive Book/Question Set and the Mixed Activity child additionally have actual registered-route/native-builder regression coverage; this is not a full browser grading run for each container. Root inspected the actual normal preview, native preapproval image and native candidate screenshots. The isolated resources were removed after positive process/stdio/port closure, with preexisting namespace names preserved.

After explicit approval for this batch's synthetic Lumen text, PDF/DOCX and images, the first real-provider run stopped on failure after **5 Responses / 7 embeddings / 0 TTS**. Normal import/RAG, visual answer, persistence and H5P export worked, but the correct option's omitted-answer feedback contradicted its key and the reviewer missed it. Native planning lacked extracted-image metadata and requested reupload before reaching image approval or vision generation. Neither complete real normal quality nor complete real native acceptance passed. The planning-discovery and per-option-feedback fixes passed a fresh full local browser/RAG run with saved v2 receipts, image approval, grading, two retries, reload and exact-image exports. That run used local model fixtures with zero external calls. The first-failure rule requires a new explicit approval for any subsequent paid round. Both runs' owned resources were removed, and original evidence remains unchanged. See the [implementation and validation record](plans/h5p-material-image-vision-rollout-2026-10-17.md).

The instructor authorized a second complete round. **Normal real v2 generation now passed**: actual three-material import/RAG, image-based answer, all selected/unselected option feedback, independent visual review, immutable receipt, replay and exact H5P export were verified. That round still stopped overall after **6 Responses / 7 embeddings / 0 TTS**, with no native vision call. Native topic extraction changed the current scope hash and discarded this same request's source reads, causing redundant reads and exhaustion of the four-decision planning allocation. A free, authorized current-scope refresh has been implemented and passed a fresh full local browser/RAG run with the actual three-decision topic transition, both players' grading/two retries, Accept/reload and exports. That local run used model fixtures and zero external calls. A new native-only **6 Responses / 16 embeddings / 0 TTS** supplement will combine fresh native evidence with the separately qualified normal sample and requires separate explicit approval. Overall new real vision-workflow acceptance remains incomplete until that native check passes.

## Native Studio AI activities

There are **two authoring surfaces**. The 54 registered normalized question types below
still drive Quiz blueprints, evidence links, the review list and multi-format
exports. **H5P Studio → Create with AI** instead creates a standalone native H5P
activity using installed semantics and Lumi's official save/export pipeline.
Generate Questions links to it through **Explore AI activities**. A Studio draft
does not automatically become a Quiz question or acquire source citations.

The Studio catalog is discovered at runtime by `h5pStudioCatalog.js`; it is not
the Quiz/container compatibility matrix. The current catalog has 55 usable
selectable types plus the unavailable retired Twitter User Feed. The 19 later
installed types and their staged AI audit are recorded in
[the text-only AI rollout](plans/h5p-text-only-ai-rollout-2026-10-13.md).
Thirteen additions now have native AI generation and normalized course-question
support: Find the Words, Advanced Fill in the Blanks, Flashcards, Structure Strip,
Cornell Notes, Information Wall, Personality Quiz, Advent Calendar, Game Map,
Impressive Presentation, KewAr Code, Speak the Words, and Speak the Words Set.
Image Juxtaposition now has an accepted saved-template reading bridge in the
normal workflow and Studio conversation. Image Pair now has an accepted saved-image
task-instruction lane in both surfaces. Image Sequencing now has an accepted saved-image instruction lane in both surfaces. Find Multiple Hotspots now has an accepted saved-diagram instruction lane in both surfaces; Virtual Tour now has an accepted, template-required scene-reading lane in the normal workflow and Studio conversation. Interactive Video now has an accepted owned-video Text-reading lane in the normal workflow and saved Studio conversation. AR Scavenger has completed its bounded saved-template reading acceptance in the normal workflow and saved Studio conversation. Speech AI authors text,
while learner playback requires browser recognition and a microphone.

| Availability | Types |
| --- | --- |
| AI draft from instructions (40) | Accordion, Advanced Fill in the Blanks, Advent Calendar, Arithmetic Quiz, Audio, Audio Recorder, Branching Scenario, Chart, Cornell Notes, Course Presentation, Crossword, Dialog Cards, Documentation Tool, Drag and Drop, Drag the Words, Essay, Fill in the Blanks, Find the Words, Flashcards, Game Map, Guess the Answer, Iframe Embedder, Impressive Presentation, Information Wall, Interactive Book, KewAr Code, Mark the Words, Multiple Choice, Page (Column), Personality Quiz, Question Set, Questionnaire, Single Choice Set, Sort the Paragraphs, Speak the Words, Speak the Words Set, Structure Strip, Summary, Timeline, True/False |
| AI adaptation requiring an owned saved template (15) | Agamotto, AR Scavenger, Collage, Dictation, Find the Hotspot, Find Multiple Hotspots, Image Hotspots, Image Juxtaposition, Image Pair, Image Sequencing, Image Slider, Interactive Video, Memory Game, Multimedia Choice, Virtual Tour |
| Manual authoring pending staged AI support (0) | None |
| Unavailable retired external service (1) | Twitter User Feed |

Drag and Drop creates fresh pure-text activities without a template. Its separate
owned media-template adaptation path remains available and preserves real files,
geometry, associations and unrequested settings; AI does not inspect images.

Audio creates a reviewed narration and synthesized voice with a compatible
speech key; it needs no instructor media template or learner microphone. In
Studio, Quick opens **AI chat** for this type. Audio has completed staged acceptance through qualified real normal generation, local normal and saved Studio UI/RAG checks, separate real native generation and synthesis, and playback of the new native export. These are composite checks, not one uninterrupted provider-and-browser application run.

Registration and workflow acceptance are separate facts. **54 normal types are registered; all 54 have completed staged workflow acceptance within their documented scope**, including the accepted
bounded Dictation (`audio-dictation`) owned-recording, Image Sequencing (`image-sequencing`) owned-image and Find Multiple Hotspots (`find-multiple-hotspots`) owned-diagram instruction lanes, Virtual Tour owned-scene reading and Interactive Video owned-video reading lanes.
Native Studio now has **40 direct-generation /
15 template-required / 0 manual-only / 1 unavailable** entries; Dictation already
had generic template mode, which alone did not prove this dedicated workflow.
The current machine-name mapping leaves **0 usable native activities without a normal
mapping**. AR Scavenger is registered for existing teacher-template reading only. IFrame Embed is registered for a
bounded local plain-text reading lane with completed staged acceptance. AR Scavenger also has completed its bounded saved-template reading acceptance. There is
**0 usable native activities without completed staged workflow acceptance** within the mapped, documented activity scopes. Audio acceptance combines qualified real normal generation, local application checks, real native generation/synthesis and a separate new-export playback check. IFrame and AR acceptance combines actual local application checks with separate real-provider semantic checks. These are staged composite results, not one live-provider application run.
Interactive Video has completed its bounded owned-reading workflow acceptance. This
mapping count and native mode are separate from workflow acceptance; the frozen [Batch17 registration catalogue audit](../output/h5p-ai-batch17/normal-catalog-registration-audit.json) recorded the prior47 accepted/7 unmapped snapshot, and the [accepted B18 rollout](plans/h5p-virtual-tour-ai-rollout-2026-10-16.md) remains its historical48 accepted/6 unmapped snapshot. The [B19 rollout](plans/h5p-interactive-video-ai-rollout-2026-10-16.md) records completed bounded Interactive Video workflow acceptance. The mapping excludes the three
container entries and matches explicit equivalent adapters, rather than subtracting54
from55. The [frozen Batch14 catalogue audit](../output/h5p-ai-batch14/normal-catalog-audit.json)
records the earlier44 accepted /10 unmapped snapshot. Historical Batch11, Batch12
and Batch13 retain their accepted41-,42- and43-type snapshots.

This is **beta structural coverage**. AI output must pass installed-field validation before being saved;
instructors must check answers, layout, accessibility and playback before use.
Saved-media template adaptation sends supplied text for revision and preserves
the teacher's existing assets and visual key. The material-image Multiple Choice
lane above additionally sends selected extracted pixels for drafting and
independent visual review. Media templates must already contain usable owned
files or approved external sources. External services can independently block embedding.

Branching Scenario 1.10.1 now uses the official core/editor 1.28 pair and its
complete compiled runtime and editor dependency tree. Existing Branching 1.9.2
and older child-library minors remain installed. Studio offers native Branching
authoring again; normalized questions support Standalone H5P and Canvas LTI Mixed
Activity, not Column, Interactive Book or Question Set. Missing runtime assets
still block authoring/generation and package export with a recovery message.
See the [pinned upgrade and validation record](plans/branching-runtime-upgrade.md).

The core upgrade also makes already installed Page/Column 1.20.0 and Question Set
1.21.11 eligible in the Studio catalog. Studio selects Course Presentation
1.27.25, Interactive Video 1.28.37 and Drag and Drop 1.15.16. The normalized Quiz
exporter retains its existing container/library mappings, including Column 1.18
and Question Set 1.20; a Studio catalog upgrade does not rewrite saved activities.

Interactive Book selects the healthy installed 1.11 release, not incomplete
1.13. Agamotto's missing 1.6.8 compiled assets were restored from its exact
upstream tag. Dictation uses official 1.3.9 (core 1.27), installed alongside the
incomplete 1.4 release; no version numbers were lowered. Preparing a template
from the AI builder opens the selected compatible version directly.
See [the implementation and verification record](plans/h5p-studio-ai-authoring.md).

## Currently Exposed to Users

The Generate Questions page and Review & Edit Add Question modal currently allow users to select these question types:

1. Multiple Choice (`multiple-choice`)
2. True/False (`true-false`)
3. Flashcard (`flashcard`)
4. Guess the Answer (`guess-the-answer`)
5. Summary (`summary`)
6. Discussion (`discussion`)
7. Matching (`matching`)
8. Ordering (`ordering`)
9. Fill in the Blank / Cloze (`cloze`)
10. Mark the Words (`mark-the-words`)
11. Single Choice Set (`single-choice-set`)
12. Essay (`essay`)
13. Sort Paragraphs (`sort-paragraphs`)
14. Crossword (`crossword`)
15. Branching Scenario (`branching-scenario`)
16. Documentation Tool (`documentation-tool`)
17. Find the Words (`find-the-words`)
18. Advanced Fill in the Blanks (`advanced-blanks`)
19. Flashcards (`flashcards`)
20. Structure Strip (`structure-strip`)
21. Cornell Notes (`cornell-notes`)
22. Information Wall (`information-wall`)
23. Personality Quiz (`personality-quiz`)
24. Advent Calendar (`advent-calendar`)
25. Game Map (`game-map`)
26. Impressive Presentation (`impressive-presentation`)
27. KewAr Code (`kewar-code`)
28. Speak the Words (`speak-the-words`)
29. Speak the Words Set (`speak-the-words-set`)
30. H5P Summary (`h5p-summary`)
31. Questionnaire (`questionnaire`)
32. Timeline (`timeline`)
33. Chart (`chart`)
34. Arithmetic Quiz (`arithmetic-quiz`)
35. Course Presentation (`course-presentation`)
36. Audio Recorder (`audio-recorder`)
37. Text Drag and Drop (`drag-and-drop`)
38. Memory Game (`memory-game`)
39. Agamotto (`agamotto`)
40. Image Hotspots (`image-hotspots`) — requires a saved owned template
41. Image Juxtaposition (`image-juxtaposition`) — requires a saved owned template
42. Image Pair (`image-pair`) — accepted owned-template task-instruction lane
43. Find the Hotspot (`find-the-hotspot`) — accepted owned-template task-instruction lane
44. Multimedia Choice (`multimedia-choice`) — accepted owned-template question-body lane
45. Dictation (`audio-dictation`) — accepted owned-recording instruction lane
46. Image Sequencing (`image-sequencing`) — accepted owned-image instruction lane
47. Find Multiple Hotspots (`find-multiple-hotspots`) — accepted owned-diagram instruction lane
48. Virtual Tour (360) (`virtual-tour`) — accepted owned-scene reading lane
49. Interactive Video (`interactive-video`) — accepted owned-video Text-reading lane
50. Collage (`collage`) — accepted bounded owned-image description lane
51. Image Slider (`image-slider`) — accepted bounded owned-image description lane
52. Audio (`audio`) — accepted reviewed narration and generated voice lane
53. IFrame Embed (`iframe-embed`) — accepted complete local TXT reading lane
54. AR Scavenger (`ar-scavenger`) — accepted existing owned-template reading lane

Items 17–19 are the first text-only AI batch from the newly installed Studio
libraries. They use `H5P.FindTheWords 1.4`, `H5P.AdvancedBlanks 1.4`, and
`H5P.Flashcards 1.7`, respectively. Flashcards is a typed-answer deck and is
distinct from the existing singular Flashcard / `H5P.Dialogcards 1.9` adapter.
AI intentionally leaves their optional media fields empty.

Items 20–27 form the next text-only AI batch. Their installed native libraries
are StructureStrip 1.0, Cornell 0.3, InfoWall 0.4, PersonalityQuiz 1.0,
AdventCalendar 0.3, GameMap 1.5, ImpressPresentation 1.0, and KewArCode 1.2.
Items 28–29 add scored browser-speech tasks using SpeakTheWords 1.5.7 and
SpeakTheWordsSet 1.3.4. Their authored content remains text-only; learners need
speech recognition, a microphone and permission during playback.
All thirteen new AI types are supported in **H5P Package / Standalone** and
**Canvas LTI / Mixed Activity**. They are absent from the installed Column
1.18.1 and 1.20.0 and Question Set 1.20.31 and 1.21.11 child-type allowlists.
Interactive Book 1.11.8 uses Column 1.18 pages; Interactive Book 1.13.5 uses
Column 1.20 pages. Both therefore inherit that restriction. A runnable root
library alone is not sufficient evidence that an H5P container supports it.

The Studio **Create with AI** conversation routes explicit requests for these
types to a native independent activity. The older linked course-assistant task
uses Column and keeps its narrower compatible type list. Normal course
Blueprint generation can select the new types with Standalone or Mixed Activity.

Items 30–33 add native Summary 1.10, Questionnaire 1.3, Timeline 1.1 and Chart
1.2. **H5P Summary** is a scored statement-selection activity, distinct from
legacy `summary` → Accordion. Questionnaire, Timeline and Chart are ungraded.
All four accept text/data without authored media and support Column 1.18/1.20,
Interactive Book 1.11/1.13 through Column, Standalone, and CREATE Mixed Activity.
Question Set 1.20/1.21 excludes all four. Course Presentation 1.27's native
allowlist includes only Summary from this fourth batch; Course Presentation is a generated activity, rather than a normalized
workflow delivery format. Library presence does not guarantee asset integrity:
CREATE selects healthy installed versions and checks declared runtime assets.
See [the fourth-batch implementation record](plans/h5p-data-ai-rollout-2026-10-13.md).

Items 34–35 enable Arithmetic Quiz 1.1.25 and Course Presentation. Arithmetic Quiz has a null authored key but is runtime-scored; AI selects settings for addition, subtraction, multiplication, division or linear equations. Its native generator creates the actual random problems. It supports Standalone and CREATE Mixed Activity, and is excluded by both installed Column and Question Set allowlists. The maximum 2–100 is a ceiling; multiplication/division have 81 candidate problems.

Course Presentation's compact normal contract is 1–8 reading-only text slides with title/text; it is ungraded. Normal exports use 1.26.3, matching Column 1.18 and Interactive Book 1.11. Native Studio uses healthy 1.27.25 and retains exact versions. Column 1.20 accepts 1.27; Interactive Book 1.13 uses that Column version but lacks compiled assets, so it is not selected for normal exports. Course Presentation supports Column, Interactive Book, Standalone and Mixed Activity, and is excluded by Question Set. Both AI paths reject authored media or extra assessment children in compact drafts. Advanced native text-only templates preserve unrequested native settings.

Item 36 enables Audio Recorder 1.0.33 in the normal workflow and the shared native Studio AI path. The AI authors a source-grounded recording task, while the learner's browser captures their own microphone audio. It is ungraded, with a null answer key and no transcription or accepted-answer matching. Column 1.18/1.20 include AudioRecorder 1.0; Interactive Book 1.11/1.13 inherit that support through their Column pages. Both installed Question Set versions exclude it. Standalone and CREATE Mixed Activity also support it.

The normalized content is `{recordingPrompt}`: 1–2,000 characters of trimmed NFC plain text, without HTML, URLs or invalid UTF-16. The outer task has the same 2,000-character bound; manual explanation is optional plain text up to 5,000 characters. The native task is `params.title` and interface labels use official defaults. Human editing exposes **Recording prompt**, with no recognition language, accepted answers, duration limit or grading fields. AI does not create authored audio, images or other media assets.

The installed recorder uses browser microphone capture and a WAV worker. Learners use Record, Pause, Continue and Done, listen locally, and Download a mono PCM16 WAV. Retry requires confirmation and clears the current recording. No recording is automatically uploaded, stored on CREATE or submitted to the instructor. Secure device access and permission require a supported browser on HTTPS or localhost; generated-text validation cannot establish actual device success.

Item 37 enables source-grounded Text Drag and Drop. Normal exports pin DragQuestion 1.14; new native Studio activities use 1.15.16, and saved activities retain their exact installed minor. Column 1.18, Interactive Book 1.11 and Question Set 1.20 accept the 1.14 child. Column 1.20 and Question Set 1.21 accept 1.15; Book 1.13 inherits Column 1.20. Standalone and CREATE Mixed Activity also support the type. The normal authoring purpose is GAMIFY.

The normalized content has 2–6 `dropPairs`, each with plain `draggableText` (up to 120 characters), `dropZoneLabel` (up to 160), required `explanation` (up to 1,000) and optional `tip` (up to 500, absent/blank becomes empty). Both sides are separately unique under trimmed NFC/case-insensitive matching. The task allows 2,000 characters; manual outer explanation is optional up to 5,000. The derived `string[][]` answer retains one `[draggableText, dropZoneLabel]` pair per row. Human fields expose complete associations and optional hints, with add/remove/reorder preserving each group.

Fresh normal and native text AI drafts require no background image or media; an application-owned static AdvancedText caption contains the real task. The application supplies geometry, subcontent IDs and index mappings. Every target accepts every draggable, but permits only one placed item; correct mappings are stored separately. A rotated text bank avoids revealing answers through aligned initial rows. Native scoring adds one point per correct placement, subtracts one for a wrong placement and floors the total at zero; the maximum equals pair count. Retry clears placements and score. The separate saved media-template lane uses installed semantics and trusted owned media without applying the compact text-only pair/count/layout rules; no visual-inspection claim is made.

### Structured text contracts and editing

| Type | Normalized text content | Answer contract |
| --- | --- | --- |
| Structure Strip | 1–8 sections with title, writing guidance and relative weight 1–10 | No answer key; native feedback checks writing-length proportions |
| Cornell Notes | Reading text and optional cue, notes and summary prompts | Learner reflection; no answer key |
| Information Wall | 1–8 unique properties and 1–12 titled panels with one value per property | Information resource; no answer key |
| Personality Quiz | 2–6 named outcomes and 1–8 questions, each with 2–6 answers associated with existing outcomes | Outcome associations; no correctness, diagnosis or proficiency score |
| Advent Calendar | Exactly 24 doors with title and substantive text | Content reveal; no answer key |
| Game Map | 1–8 stages, each with title, question, 2–6 options, exactly one correct option and explanation | Derived correct-answer array in stage order |
| Impressive Presentation | 1–8 titled text slides | Presentation; no answer key |
| KewAr Code | Plain encoded course text, at most 1,200 UTF-8 bytes (about 400 Chinese characters or 300 emoji) | QR utility; no answer key |

Seven types persist `correctAnswer: null`. The Game Map converter owns the
linear stage links and coordinates. Personality outcome renames rewrite answer
associations, and referenced outcomes cannot be removed. Wall property changes
update every panel's entry array. Human-readable repeaters expose the full
content for manual creation and save/reload; instructors do not edit raw JSON.
All fields use plain text without authored HTML or media. QR generation also
rejects URLs, contact cards, action payloads and incomplete Unicode characters.
Its byte limit is checked after trimming and NFC normalization; ordinary Chinese
and emoji retain their original text and count by their actual UTF-8 bytes.
Impressive Presentation's
upstream runtime remains experimental. Cornell learner-note persistence depends
on host state support and must be checked in the intended environment.

SUPPORT planning includes Structure Strip, Cornell Notes, Information Wall,
Impressive Presentation and KewAr Code. GAMIFY includes Personality Quiz,
Advent Calendar and Game Map. Standalone is one activity even when it contains
24 doors, several stages or several slides; Canvas Mixed Activity combines
isolated native roots in CREATE's runtime rather than an official H5P container.

### Speech authoring and learner requirements

Speak the Words stores the spoken task in `questionText` and 1–6 accepted
alternatives plus the exact installed `inputLanguage` in `content`. Speak the
Words Set stores 1–8 `speechQuestions`, each with its own question, alternatives
and language. Questions allow 2,000 characters; accepted answers are single-line
plain text up to 160 characters. The native matcher ignores case, periods and
surrounding spaces, so equivalent variants must not be duplicated. Punctuation
alone is not an answer. The Single answer key is `string[]`; the Set key is
`string[][]`, retaining one alternatives array per question through edit/save,
move, export and reload. Both use ASSESS planning and Standalone/Mixed delivery.

The language selector mirrors the 122 installed `inputLanguage` options and
defaults to `en-US`; labels include English (Canada) and Mandarin Chinese.
The AI authors questions and accepted alternatives, not audio files or images.
Native scoring uses recognized text (0/1 per task, summed by the Set); it is not
a pronunciation or fluency assessment. Instructors must test Chrome/browser
speech support, an enabled microphone, permission, HTTPS or localhost, Retry,
Show solution and Set navigation/Finish. Recognition can depend on browser
service/network availability. AI structural/text checks alone do not verify
device recognition. Blocked access requires checking site/microphone settings
and reloading; an unsupported browser requires a recognition-capable browser.

## Temporarily Hidden from Generate Questions

These question types still have partial code and/or H5P export support in the codebase, but they are not currently exposed in user-facing question type dropdowns:

1. Free Text (`free-text`)
2. Open Ended (`open-ended`)
3. Simple Multi Choice (`simple-multi-choice`)
4. Legacy Dictation (`dictation`, H5P.Dictation 1.4)
5. Question Set (`question-set`)

They were hidden because their current generation/export/rendering behavior is not reliable enough for users. Keeping the underlying code in place makes it easier to revisit them later without breaking historical data. The new `audio-dictation` entry is separate and pins healthy H5P.Dictation 1.3.9; it does not migrate, expose or change historical `dictation` records or their1.4 read/edit/export behavior.

Question Set is a container export format rather than a normal single question type. It should be selected as a target container, not generated as one question inside a quiz.

## Delivery Target and Format Selection

The Generate Questions page now separates delivery/runtime from H5P package structure:

1. H5P Package
   - Question Set
   - Interactive Book
   - Column
   - Standalone
2. Canvas LTI
   - Mixed Activity

Manual Mode filters the Question Type dropdown based on the selected delivery target and format.

H5P Package formats follow official H5P container compatibility. These packages are intended for Lumi, h5p.org, WordPress H5P, Moodle H5P, and similar official H5P players.

Canvas LTI / Mixed Activity is different: Canvas launches CREATE's LTI/player runtime, so it can render mixed CREATE-supported question types that may not be valid inside an official downloadable H5P container.

Review & Edit displays the selected delivery target and format as read-only metadata. If users export a Canvas LTI / Mixed Activity learning object as a downloadable H5P package, CREATE should warn that some question types may fail in official H5P players.

## Interactive Book Export Notes

Interactive Book 1.11 stores each page as `H5P.Column 1.18`. That means the practical child-content support is inherited from Column, not defined directly by Interactive Book.

The currently mapped CREATE-generated Interactive Book child question types are
listed below:

1. Multiple Choice (`multiple-choice`)
2. True/False (`true-false`)
3. Fill in the Blank / Cloze (`cloze`)
4. Mark the Words (`mark-the-words`)
5. Ordering (`ordering`)
6. Matching (`matching`)
7. Single Choice Set (`single-choice-set`)
8. Essay (`essay`)
9. Flashcard (`flashcard`)
10. Summary (`summary`)
11. Discussion (`discussion`)
12. Documentation Tool (`documentation-tool`)
13. H5P Summary (`h5p-summary`)
14. Questionnaire (`questionnaire`)
15. Timeline (`timeline`)
16. Chart (`chart`)
17. Course Presentation (`course-presentation`)
18. Audio Recorder (`audio-recorder`)
19. Text Drag and Drop (`drag-and-drop`)
20. Guess the Answer (`guess-the-answer`)
21. Memory Game (`memory-game`)
22. Agamotto (`agamotto`)
23. Image Hotspots (`image-hotspots`) — requires a saved owned template
24. Find the Hotspot (`find-the-hotspot`) — accepted task-instruction lane requiring a saved owned template
25. Multimedia Choice (`multimedia-choice`) — accepted owned-template question-body lane
26. Audio (`audio`) — accepted reviewed narration resource
27. IFrame Embed (`iframe-embed`) — accepted complete local TXT reading lane

Several of these are exported through equivalent H5P content libraries:

- Discussion exports as Text (`H5P.AdvancedText 1.1`).
- Summary exports as Accordion (`H5P.Accordion 1.0`).
- Flashcard exports as Dialog Cards (`H5P.Dialogcards 1.9`).
- Ordering and Matching export through Drag the Words (`H5P.DragText 1.10`).
- Documentation Tool exports as Documentation Tool (`H5P.DocumentationTool 1.8`).

Other CREATE-supported question types may need dedicated H5P library mapping and parameter conversion before they can be safely embedded inside Interactive Book.

The underlying `H5P.Column 1.18` semantics allow a much wider set of content libraries:

1. Accordion (`H5P.Accordion 1.0`)
2. Agamotto (`H5P.Agamotto 1.6`)
3. Audio (`H5P.Audio 1.5`)
4. Audio Recorder (`H5P.AudioRecorder 1.0`)
5. Fill in the Blanks (`H5P.Blanks 1.14`)
6. Chart (`H5P.Chart 1.2`)
7. Collage (`H5P.Collage 0.3`)
8. Course Presentation (`H5P.CoursePresentation 1.26`)
9. Dialog Cards (`H5P.Dialogcards 1.9`)
10. Documentation Tool (`H5P.DocumentationTool 1.8`)
11. Drag and Drop (`H5P.DragQuestion 1.14`)
12. Drag the Words (`H5P.DragText 1.10`)
13. Essay (`H5P.Essay 1.5`)
14. Guess the Answer (`H5P.GuessTheAnswer 1.5`)
15. Table (`H5P.Table 1.2`)
16. Text (`H5P.AdvancedText 1.1`)
17. Iframe Embedder (`H5P.IFrameEmbed 1.0`)
18. Image (`H5P.Image 1.1`)
19. Image Hotspots (`H5P.ImageHotspots 1.10`)
20. Find the Hotspot (`H5P.ImageHotspotQuestion 1.8`)
21. Image Slider (`H5P.ImageSlider 1.1`)
22. Interactive Video (`H5P.InteractiveVideo 1.27`)
23. Link (`H5P.Link 1.3`)
24. Mark the Words (`H5P.MarkTheWords 1.11`)
25. Memory Game (`H5P.MemoryGame 1.3`)
26. Multiple Choice (`H5P.MultiChoice 1.16`)
27. Questionnaire (`H5P.Questionnaire 1.3`)
28. Question Set (`H5P.QuestionSet 1.20`)
29. Single Choice Set (`H5P.SingleChoiceSet 1.11`)
30. Summary (`H5P.Summary 1.10`)
31. Timeline (`H5P.Timeline 1.1`)
32. True/False (`H5P.TrueFalse 1.8`)
33. Video (`H5P.Video 1.6`)
34. Multimedia Choice (`H5P.MultiMediaChoice 0.3`)

This broad Column list should not be treated as a promise that CREATE can safely generate and export every type. Complex container-like types still need explicit exporter support and real-player validation.

## Question Set Export Notes

Question Set 1.20 is a quiz container. It supports fewer child types than Column because it is designed around quiz-question navigation, scoring, and result pages.

The underlying `H5P.QuestionSet 1.20` semantics allow these child libraries:

1. Multiple Choice (`H5P.MultiChoice 1.16`)
2. Drag and Drop (`H5P.DragQuestion 1.14`)
3. Fill in the Blanks (`H5P.Blanks 1.14`)
4. Mark the Words (`H5P.MarkTheWords 1.11`)
5. Drag the Words (`H5P.DragText 1.10`)
6. True/False (`H5P.TrueFalse 1.8`)
7. Essay (`H5P.Essay 1.5`)
8. Multimedia Choice (`H5P.MultiMediaChoice 0.3`)

CREATE currently has accepted Question Set export support for:

1. Multiple Choice (`multiple-choice`)
2. True/False (`true-false`)
3. Fill in the Blank / Cloze (`cloze`)
4. Mark the Words (`mark-the-words`)
5. Essay (`essay`)
6. Text Drag and Drop (`drag-and-drop`)

Multimedia Choice (`multimedia-choice`) is additionally supported in Question Set through its accepted owned-template bridge.

Essay is explicitly supported by `H5P.QuestionSet 1.20` via `H5P.Essay 1.5` and is implemented in CREATE's Question Set exporter.

Text Drag and Drop uses `H5P.DragQuestion 1.14`, explicitly accepted by Question Set 1.20. Its text associations are different from the DragText-based Matching and Ordering adapters.

Drag the Words is supported by H5P Question Set through `H5P.DragText 1.10`, but CREATE does not currently expose it as a dedicated user-facing question type. The current `ordering` and `matching` exports also use `H5P.DragText` internally, but they should be validated separately before being documented as stable Question Set support.

## Canvas LTI / Mixed Activity Notes

Canvas LTI / Mixed Activity is not an official H5P container. It is a CREATE delivery mode that composes isolated native H5P players into one learner page. Standalone-only types therefore keep their own root library instead of being inserted into H5P Column. Canvas uses LTI for secure launch context and grade passback; the renderer itself is also available in CREATE Preview without an LTI launch.

Because of that, the compatibility rule is different:

- H5P Package compatibility asks: "Can this question type be embedded in the selected official H5P container and opened by Lumi or another official H5P player?"
- Canvas LTI compatibility asks: "Can CREATE generate the question and can the CREATE player render it in Canvas?"

Canvas LTI / Mixed Activity currently exposes all registered CREATE user-facing
types:

1. Multiple Choice (`multiple-choice`)
2. True/False (`true-false`)
3. Flashcard (`flashcard`)
4. Guess the Answer (`guess-the-answer`)
5. Summary (`summary`)
6. Discussion (`discussion`)
7. Matching (`matching`)
8. Ordering (`ordering`)
9. Fill in the Blank / Cloze (`cloze`)
10. Mark the Words (`mark-the-words`)
11. Single Choice Set (`single-choice-set`)
12. Essay (`essay`)
13. Sort Paragraphs (`sort-paragraphs`)
14. Crossword (`crossword`)
15. Branching Scenario (`branching-scenario`)
16. Documentation Tool (`documentation-tool`)
17. Find the Words (`find-the-words`)
18. Advanced Fill in the Blanks (`advanced-blanks`)
19. Flashcards (`flashcards`)
20. Structure Strip (`structure-strip`)
21. Cornell Notes (`cornell-notes`)
22. Information Wall (`information-wall`)
23. Personality Quiz (`personality-quiz`)
24. Advent Calendar (`advent-calendar`)
25. Game Map (`game-map`)
26. Impressive Presentation (`impressive-presentation`)
27. KewAr Code (`kewar-code`)
28. Speak the Words (`speak-the-words`)
29. Speak the Words Set (`speak-the-words-set`)
30. H5P Summary (`h5p-summary`)
31. Questionnaire (`questionnaire`)
32. Timeline (`timeline`)
33. Chart (`chart`)
34. Arithmetic Quiz (`arithmetic-quiz`)
35. Course Presentation (`course-presentation`)
36. Audio Recorder (`audio-recorder`)
37. Text Drag and Drop (`drag-and-drop`)
38. Memory Game (`memory-game`)
39. Agamotto (`agamotto`)
40. Image Hotspots (`image-hotspots`) — requires a saved owned template
41. Image Juxtaposition (`image-juxtaposition`) — requires a saved owned template
42. Image Pair (`image-pair`) — accepted owned-template task-instruction lane
43. Find the Hotspot (`find-the-hotspot`) — accepted owned-template task-instruction lane
44. Multimedia Choice (`multimedia-choice`) — accepted owned-template question-body lane
45. Dictation (`audio-dictation`) — accepted owned-recording instruction lane
46. Image Sequencing (`image-sequencing`) — accepted owned-image instruction lane
47. Find Multiple Hotspots (`find-multiple-hotspots`) — accepted owned-diagram instruction lane
48. Virtual Tour (360) (`virtual-tour`) — accepted owned-scene reading lane
49. Interactive Video (`interactive-video`) — accepted owned-video Text-reading lane
50. Collage (`collage`) — accepted bounded owned-image description lane
51. Image Slider (`image-slider`) — accepted bounded owned-image description lane
52. Audio (`audio`) — accepted reviewed narration and generated voice lane
53. IFrame Embed (`iframe-embed`) — accepted complete local TXT reading lane
54. AR Scavenger (`ar-scavenger`) — accepted existing owned-template reading lane

For example, Sort Paragraphs may not be valid inside a standard H5P Column package opened in Lumi, but it can still render in Canvas when delivered through CREATE's LTI player.

## Printable export of the text-only batches

PDF and Markdown support Questions, Answers, and Combined exports for all thirteen
new types. Find the Words exports its vocabulary and target-word answer list;
its H5P runtime creates the grid, so printable exports do not invent fixed grid
coordinates. Advanced Fill in the Blanks exports the passage, per-blank options,
and answers in blank order. Flashcards exports each card question and hint, with
the corresponding answer included only in Answers or Combined.

Structure Strip includes section guidance and weights; Cornell Notes includes
the reading and prompts; Information Wall includes all property/value pairs;
Advent Calendar includes all 24 doors; Impressive Presentation includes every
slide; and KewAr Code includes its exact encoded text. The native runtime
generates the QR graphic. Personality Quiz's learner handout contains questions
and choices, while its facilitation notes list outcomes and associations.
Game Map's learner handout contains stages and options; Answers or Combined
adds stage keys and explanations. Seven non-scored types label their exported
notes **Activity Notes** and explicitly state that no right/wrong key exists.

Speak the Words and Speak the Words Set print task text, recognition language
and response space. Accepted alternatives appear only in Answers or Combined,
grouped by task for a Set. Print exports do not listen to or score audio. A
portable Noto Sans SC fallback preserves common Chinese question/answer text in
PDF while Latin-only exports retain DejaVu typography; font license and source
hashes are documented in `routes/create/assets/fonts/README.md`.

There is no normalized course-question Word exporter. Documentation Tool's
native export collects written learner responses in that activity; it does not
provide a Word export for these question types.

Arithmetic Quiz print exports preserve the practice settings and explain that problems and answer keys are generated at runtime. They do not fabricate fixed worksheet problems. Course Presentation prints every reading slide; its answer exports use Activity Notes. The native practice remains scored even though its stored authored key is null.

Audio Recorder PDF and Markdown exports include the complete recording prompt, browser permission guidance, local PCM16 WAV download and Retry behavior. Answers and Combined use Activity Notes, with no fabricated answer key or speech-recognition alternatives. The paper snapshot does not record, play, store or grade learner audio.

Text Drag and Drop prints a rotated, lettered text bank separately from numbered labels and optional hints. Questions-only hides the pair solutions and explanations. Answers and Combined give each correct letter/target mapping and its source explanation. Printable output does not simulate dragging or invent media; native Preview remains the actual scored interaction.

## Implementation Notes

- The delivery target and format matrix is defined in `src/constants/questionTypeCapabilities.ts`.
- Native H5P library, dependency, container, AI-enabled, and direct-export metadata is defined in `routes/create/config/h5pTypeAdapterRegistry.js`.
- `h5pExportService.js` routes question conversion through the adapter registry. Hidden historical types remain registered as legacy adapters so existing content can still export.
- `buildNativeH5PDocument()` is shared by Review & Edit Preview, downloadable package export, and H5P Studio. Standard H5P previews render one native root document without persistence. Mixed Activity renders each question through its compatible native root and combines the isolated players in `renderMixedActivityPreview()`. H5P Studio saves its document directly through Lumi instead of creating and re-importing a temporary package.
- Guess the Answer is the first phase-three adapter expansion: CREATE generates its normalized fields, converts them through an isolated adapter to official `H5P.GuessTheAnswer 1.5` parameters, and can continue editing the saved native document in H5P Studio. Future phase-three types should use the same isolated adapter boundary instead of extending the legacy converter.
- The Generate Questions dropdown is defined in `src/components/generation/PlanEditor.tsx`.
- Review & Edit manual creation is defined in `src/components/review/ManualQuestionForm.tsx`; the shared text activity editors in that directory preserve the complete content.
- Default system prompt templates are initialized from:
  - `routes/create/services/promptTemplateInitializer.js`
  - `routes/create/scripts/initializeSystemPrompts.js`
- The hidden types were removed from the exposed question creation options and default prompt template allowed lists.
- The backend schema, preview, and export code still retain the hidden types for historical compatibility and future work.

## Owned-media Image Pair task-instruction bridge

The registered normal **image-pair** type uses exact **H5P.ImagePair 1.4.0**,
GAMIFY, runtime grading and an explicit owned-template binding. It supports
**Standalone** and **CREATE Mixed Activity** only; Column 1.18/1.20, Book 1.11/1.13
and Question Set 1.20/1.21 exclude it. At the accepted Batch12 snapshot, registration and accepted normal types
both totalled 42, with 12 unmapped native activities. The bounded normal
and saved Studio conversation workflows have passed full browser and separate
configured-provider gates. See the
[accepted Batch12 rollout](plans/h5p-image-pair-ai-rollout-2026-10-14.md).

An admitted source contains 2–100 teacher-defined pairs, required taskDescription,
local image files and an explicit saved retry choice. Native cards have flat
image/imageAlt and optional match/matchAlt file fields; these are not H5P.Image
library children and do not have invented child UUIDs. An omitted match uses
the same image again. Public summary exposes pairCount and imageCount rather
than the private pairing map; one entry creates two playing cards, and the
file count can be smaller than the displayed-card count.

Only the single required task-description slot may change, with plain safe
Unicode, trim/NFC and a 2,000-character limit. It cannot be cleared. The temporary
full AI draft includes required outer questionText/explanation and exact opaque
textPatches once; stored Question content contains only nativeActivityVersionId.
Blueprint nativeTemplateVersionId is mandatory. The outer task is bounded to 2,000,
AI explanation to 5,000; manual explanations may be absent or empty. Trusted review
includes slot identity/bounds and original task context before the first review.
No model file paths, image/match maps, alternative text or score keys can supply
native content. Images/bytes, matching associations/order, alt, dimensions,
copyright, full metadata/licenses, localization and retry settings remain protected.

Native behaviour is an actual boolean: true exposes Retry and false suppresses
it. The native task-description slot is single-line: generated CR/LF line breaks
become spaces, while outer tasks/explanations retain multiline text. Sources
containing literal or decoded native line breaks are refused; correct them to
one line in the official editor, Save, Reload saved templates and pin again.
The exact 1.4.0 client library-data response supplies a 2,000-character input
bound instead of the default 255. Raw server semantics retain their original
missing maxLength so Lumi cannot clip valid escaped entities; the owned policy
independently bounds decoded plain text. A client-only subtype inherits the
actual official Text markup/validation and encodes its validated plain value
once, preserving literal entity-like text through Save/reopen. The editor-model
response alone prepares raw double quotes for the initial attribute. Stored
teacher parameters, other fields/libraries, vendor files and package semantics
remain unchanged. Changed plain text is escaped for the native task sink without
adding p/br HTML.
The native Check emits completed raw/max points against teacher pairs; max is
valid teacher pair count. Its public retry/showSolution/displayResult behavior
is distinct from absent getScore/getMaxScore/resetTask getters; CREATE must use
the actual root event rather than fabricate those APIs. Stored correctAnswer
is null while graded remains true, so Mixed includes this game in its denominator.

Manual pin/save/reload uses the usual Saved Studio activity → Use saved media
template → Saved media template picker. Missing/foreign/wrong-type pins fail
before replacement; AI Auto cannot invent a pin. Mutable source edits/deletion
leave the immutable copy intact. Normal Review edits outer task/explanation
without changing saved instructions; regenerate to adapt those instructions.
Revise with AI adopts a protected native baseline without a model call, followed
by source/objective attachment, chat revision, candidate review/Accept and reload.
AI cannot inspect the images, certify their meaning or change pairing answers.
PDF/Markdown print task and Activity Notes with runtime grading/conditional
Retry guidance, without visual keys, image recreation or private identifiers.

## Owned-media Image Juxtaposition comparison-reading bridge

The registered normal **image-juxtaposition** type is SUPPORT, ungraded and
template-required using installed **H5P.ImageJuxtaposition 1.5.4**. It is allowed
only in **Standalone** and **CREATE Mixed Activity**. Column 1.18/1.20 and
Question Set 1.20/1.21 exclude this native minor; Interactive Book 1.11/1.13
inherit Column's restriction. Installing a runnable root does not make it an
eligible child of those containers. Batch11 normal and saved Studio workflow
acceptance is complete; its provider and browser evidence are qualified separately.

The first lane requires an owned saved comparison with two actual local images.
Blueprint nativeTemplateVersionId is mandatory and Question content contains
only nativeActivityVersionId, with a null authored key. Manual Mode → SUPPORT
→ Image Juxtaposition → Saved Studio activity → Use saved media template pins
an immutable private version. Missing, foreign, wrong-type or incomplete pins
fail before replacement. AI Auto Mode cannot allocate an unbound template;
source edits/deletion cannot change the pinned copy. Manual creation reuses an
owned pinned comparison unchanged.

The ephemeral full draft contains outer questionText, explanation and
content.textPatches with exactly one trusted opaque slot ID. Only the existing
optional native taskDescription may be revised or cleared, within 2,000 safe
plain-text characters. The required outer task is bounded to 2,000 and the
required AI explanation to 5,000; manual explanations may be absent or empty.
Trusted review inventory includes the exact ID, kind and limits. No model index,
native path, image reference, coordinates, before/after assignment or child ID
can authorize a patch. Changed text is escaped, and unchanged projected text
retains the original markup/presence.

Both images and exact bytes, before/after assignments, labels, alternative
text, image titles, child libraries/identities, dimensions, slider start including
zero, orientation/color, behavior, accessibility strings and complete metadata/
licensing remain protected. AI can ask learners to compare the teacher's images
but cannot inspect pixels, establish visual differences or certify a factual
before/after change. Protected media, labels or settings require the official
editor. Conversion uses only the server-owned materialized WeakMap identity;
raw JSON or a copied reference cannot supply native params.

Revise with AI adopts the owned saved baseline without a model call. Attach
processed sources/objectives with + or @, request a reading revision, inspect
the candidate, then Accept changes or retain the baseline and reload. Normal
Review edits only outer task/explanation; regenerate to adapt saved reading.
The native comparison handle has no automatic score, answer key or all-viewed
completion result. Mixed Activity excludes it from the grading denominator.
CREATE's native and Lumi players apply a narrow exact-1.5 accessibility repair
to announce the teacher's literal saved comparison labels. It changes the
player's ARIA presentation, not private parameters, media, vendor source or
exported package bundles. The unmodified upstream library on an external H5P
host can still announce encoded labels; test that delivery host separately.
PDF/Markdown preserve the task and Activity Notes, not native reading, images,
labels, slider geometry or invented visual solutions. The [accepted Batch11 rollout](plans/h5p-image-juxtaposition-ai-rollout-2026-10-14.md)
records the foundation gates and remaining full-flow evidence. The accepted
Batch10 Image Hotspots record below remains its historical 40-type snapshot.

## Owned-media Image Hotspots popup-reading bridge

The normal **image-hotspots** type is SUPPORT, ungraded and template-required.
It uses installed **H5P.ImageHotspots 1.10.17**. Column 1.18 and 1.20 allow
the 1.10 child; Interactive Book 1.11 and 1.13 inherit those Column lists.
CREATE selects the healthy Book 1.11.8 runtime rather than the incomplete
1.13.5 assets. Standalone and CREATE Mixed Activity are registered; Question
Set 1.20 and 1.21 exclude this library. All four supported formats have actual
player evidence in the completed Batch10 acceptance selection.

The first owned-template lane requires a real local background image and
**1–20 existing hotspots**, each with at least one existing **H5P.Text 1.1**
body. There may be at most **40 Text bodies total**. Existing local
**H5P.Image 1.1** popup children may remain. These bounds are application
admission rules. Only predefined/preset icons are admitted: uploaded image
icons, Audio/Video children and remote content are rejected. Media-only or
header-only hotspots require manual authoring outside this lane.

Blueprint nativeTemplateVersionId selects a private immutable owned template;
Question content contains only nativeActivityVersionId, with a null authored
answer key. AI Auto Mode does not allocate this template-based type. Manual
Mode → SUPPORT → Image Hotspots → Saved Studio activity → Use saved media
template establishes the binding. Missing, foreign, wrong-type or incomplete
templates block saving and generation before existing questions are replaced.
Later source edits or deletion cannot change the pinned copy.

The ephemeral draft contains the full outer questionText, explanation and
content.textPatches. Every exact opaque text-slot ID must appear once. Optional
popup headers allow 120 plain-text characters; existing Text bodies require
nonempty reading text within 2,000 characters. The model receives only trusted
IDs, kinds, limits and projected reading text, never native paths, coordinates
or media references. Changed text is escaped; unchanged projected text retains
the teacher's original markup. Image inspection, media generation, hotspot
addition/removal, coordinate changes, labels outside these reading slots,
reordering and settings changes are outside this lane.

The application preserves hotspot coordinates including zero, order, child
UUIDs and associations, images and their exact bytes, alternative text, complete
metadata/licenses, preset icons, behavior and accessibility settings. Native
conversion requires a server-materialized owned document; client-supplied
native parameters cannot stand in for an immutable reference.

Saved Studio activities use Revise with AI to adopt a protected accepted
baseline without a model call. Attach processed materials with + or @, request
existing popup-text revisions, inspect the candidate, then Accept changes or
retain the baseline and reload. Normal Review edits only the outer task and
optional explanation; regenerate to change popup reading text. Signed private
media reads remain bound to the owned version and its actual file digest, with
no general iframe-origin privilege for this reading resource.

Image Hotspots implements no numeric score and emits no automatic all-hotspots-
viewed completion result. Opening popups does not verify an answer; Mixed
Activity excludes it from the grading denominator. PDF and Markdown preserve
the outer task and Activity Notes only. Popup reading bodies and images require
native Preview or the H5P package; paper exports do not reconstruct them or
invent a visual key. The completed Batch10 milestone selects eight distinct
whole browser cases across isolated runs, rather than claiming a single green
eight-case run. Real text/PDF/DOCX parsing, normal retrieval and the actual saved
Studio conversation/candidate acceptance are exercised with deterministic model
and embedding fixtures; these prove application mechanics and material filtering,
not vector relevance. Separate configured-provider service runs supply real
embeddings plus reviewed normal/native generation and saved package evidence.
Normal durable replay adds no model calls; native provider replay is qualified
as a local harness cache, with application conversation evidence provided by the
browser checks. Native Lumi's known text entity serialization is verified without
loosening original normal/private template preservation. All failures remain
recorded. The final independent audit finds seven allocated namespaces absent,
the exact preexisting 55 Qdrant/3 Mongo name hashes unchanged and app ports closed;
it does not certify preexisting record checksums. No external Canvas launch or
grade passback is established. See the [accepted Batch10 rollout](plans/h5p-image-hotspots-ai-rollout-2026-10-14.md)
for the selected evidence and limitations.

## Owned-media Agamotto reading bridge

The normal `agamotto` type is SUPPORT and ungraded. It requires an explicitly
pinned owned template using installed **H5P.Agamotto 1.6.8**, with **2–50 actual
local images**. Column 1.18 and 1.20 both allow the 1.6 child; Interactive Book
1.11 and 1.13 inherit those Column lists. CREATE selects healthy Book 1.11.8:
Book 1.13.5 lacks its compiled JS/CSS and is not selected. Standalone and CREATE
Mixed Activity are supported. Question Set 1.20 and 1.21 exclude Agamotto.

Blueprint `nativeTemplateVersionId` pins a private immutable template. Question
content contains only `{nativeActivityVersionId}` and `correctAnswer: null`;
native parameters, asset paths and trusted slot paths are never client/model
Question fields. Manual creation can reuse an owned pinned version unchanged.
AI Auto Mode excludes Agamotto without an explicit pin. **Manual Mode → SUPPORT
→ Agamotto → Saved Studio activity → Use saved media template** establishes that
binding. Missing, foreign, wrong-type or incomplete templates block saving and
generation before replacement. Mutable Studio source edits/deletion cannot alter
an existing pinned copy.

The ephemeral AI response has full outer `questionText`, `content.textPatches`
and `explanation`. It supplies every exact opaque slot ID once: one native
heading (120 characters), one label (60) and one description (2,000) per image.
Text is plain, Unicode-safe and source grounded; optional slots may be empty.
The application escapes changed text and preserves all image children, alt/hover
text, order, IDs, native geometry/settings, a11y, licenses and private media bytes.
AI does not inspect image pixels, generate media, infer unseen visual facts or
change the slot-to-image associations. Optional source audio is preserved by
policy/unit tests, with no Agamotto audio browser acceptance yet.

**Revise with AI** adopts a saved owned Agamotto into a protected accepted native
baseline without buying a model call. Attach processed sources with **+** or **@**
and select objectives, request a bounded reading revision, preview the candidate,
then **Accept changes** or retain the baseline and reload. Normal regeneration
uses the shared durable owned-media receipts and frozen intent: identical
completed replay makes no new draft/review/version/publication, changed intent
or later teacher edits conflict, and uncertain paid outcomes do not auto-rebuy.
Six normalized usage counts and complete evidence-reference metadata are retained.

The native runtime records completion when every image has been viewed. It has
no `getScore`/`getMaxScore` implementation and emits no scored xAPI event; this is
not a fabricated 0/0 score. Mixed Activity excludes it from the grade denominator.
Native preview uses narrowly scoped signed private-asset URLs and anonymous CORS
asset reads; Question/version/digest/file binding remains
required, with no iframe sandbox relaxation for this image resource. Both
authenticated Mixed preview and the same application wrapper with a synthetic
score endpoint have passed local browser acceptance. An external Canvas launch
and grade passback are not established by these checks.

PDF/Markdown preserve the outer task and Activity Notes only. The native heading,
labels, reading body, images and optional audio require native preview/package;
paper exports do not reconstruct them or invent a visual answer key. The
complete staged acceptance records eight distinct whole browser cases selected
from passing container and final RAG/Mixed runs, plus separate bounded real
provider evidence. It does not claim a single whole eight-case run or a full
real-provider browser run. See the Agamotto rollout record for source, player,
package, authorization and cleanup evidence.

## Owned-media Memory Game bridge

Saved Memory Game content can enter the real authoring chat through **Revise with AI**. The authenticated adoption copies it to an accepted, protected native baseline without generating new descriptions. The instructor then attaches processed sources and requests a description revision; the normal candidate preview/accept lifecycle applies. Fresh creation and Quick activity remain separate entry points.

The normal `memory-game` type is GAMIFY and requires an explicit saved, owned media template. Installed MemoryGame 1.3.29 is allowed by Column 1.18/1.20; Interactive Book 1.11/1.13 inherit those Column child allowlists. Standalone and CREATE Mixed Activity can deliver it; Question Set 1.20/1.21 exclude it. Studio Memory Game remains template-only, so adding this bridge does not increase the native direct-generation count.

Blueprint rows store `nativeTemplateVersionId`; the Question content stores only the immutable result `nativeActivityVersionId`, with `correctAnswer: null`. The backend resolves ownership and copies local image assets into a protected media version. References do not grant the model authority over content IDs, files or URIs. The native template has 2–100 pair entries, each producing two playing cards; preserved native settings may select a subset for playback. AI changes one bounded description per pair for the existing exact opaque ID set; images, pair mappings, alternative text, settings and licenses remain intact. Text review does not inspect image pixels or certify a visual match. Manual creation can reuse an owned pinned version unchanged. Task/explanation edits retain its result reference. The native runtime scores completed matching as 1/1; this null text key does not make the game ungraded.

Normal AI Auto Mode excludes Memory Game. Its manual Blueprint rows require an explicitly selected template. Missing templates block save/generation before replacement. Print exports contain the task plus Activity Notes for template-based matching, never an invented visual answer key or a reconstruction of media. Native preview/export resolve the exact owned version, including its private assets; actual file-copy, package and player gates are required before claiming delivery acceptance.

## Owned-media Find the Hotspot target-instruction bridge — accepted

The **find-the-hotspot** adapter is **GAMIFY**, runtime graded, template-required and pinned to **H5P.ImageHotspotQuestion 1.8.22**. It supports **Column 1.18/1.20**, **Interactive Book** through those Column pages, **Standalone** and **CREATE Mixed Activity**; both installed Question Set allowlists exclude it. CREATE selects healthy Book 1.11, not incomplete 1.13. The frozen Batch13 milestone had **43** registered and accepted types, with **11** usable unmapped native activities (seven template-required, four manual-only); see the current catalogue snapshot above for later registration. Native modes remain **38 generate / 13 template / 4 manual / 1 unavailable**: Find the Hotspot already had a generic template mode, which alone did not prove this dedicated workflow.

An admitted owned source contains one real local background image, 1–20 existing teacher hotspots and meaningful **1–255 single-line** task text. The native file is flat backgroundImageSettings, not a fabricated H5P.Image child. Shapes are circle/rectangle boxes in percent coordinates: finite positive size, wholly within the background, with coordinate zero preserved. The circle uses CSS border-radius and may be elliptical; equal percentage width/height is not required. The first lane conservatively refuses bounding-box overlaps across different correctness flags, even when their visible curves do not intersect; same-correctness overlaps remain allowed. It never reorders or repairs teacher geometry.

All present native plain-text fields must remain within their actual input limit (default255), trim-stable and free of raw or decoded CR/LF. The AI task slot is required even though the native field is optional. Generated description CR/LF becomes spaces; outer task2000/explanation5000 retain multiline text. Source text or geometry outside admission must be corrected in the official editor, saved, reloaded and pinned again. The existing background bytes/copyright, correct flags, shape geometry/order, feedback, popup setting, localization, accessibility strings and complete metadata/licenses stay protected.

Temporary AI output is full outer questionText/explanation/content.textPatches with the exact one server-owned opaque slot ID; stored content contains only nativeActivityVersionId. Blueprint nativeTemplateVersionId is mandatory and automatic planning cannot invent it. The model receives existing task text and selected course evidence, not pixels, coordinates, paths or answer regions. It must retain the teacher's original task target and cannot certify the visual key.

A native pointer click immediately emits root **answered** with actual raw/max **0/1 or1/1**; grading reads that emitted score, not the upstream getXAPIData snapshot's hardcoded success flag. Native defaults enable Retry. No completed event or hotspot-count maximum is claimed, and native keyboard hotspot answering is unavailable. The authored answer key stays null because correct regions belong to the teacher template; the activity is still runtime graded. Paper exports contain the outer task and Activity Notes without private IDs, native image/instruction reproduction or invented visual answers.

Text review compares the revised instructions with the separately supplied original teacher task and requires support for added course claims. It does not certify the unchanged image, region placement or visual key. Changed targets, unsupported visual assertions, unsupported course facts and visible text/feedback/math contradictions remain invalid; all negative review dimensions still block publication.

Normal generation, actual saved Studio conversation, native editing, browser playback and configured-provider gates have completed staged acceptance. The final browser evidence is one complete eight-case run; the real-provider selection combines the unchanged normal path from the first run with a fresh native-only run after the native review-scope repair. It is not a claim that one four-call provider run passed both paths. Teacher visual keys remain human-unverified, and Mixed score observations use a synthetic endpoint rather than an external Canvas launch. See [the accepted Batch13 rollout](plans/h5p-find-the-hotspot-ai-rollout-2026-10-15.md) for receipts and limits. Earlier accepted batch records remain frozen.


## Owned-media Multimedia Choice question-body bridge — accepted

The **multimedia-choice** adapter pins **H5P.MultiMediaChoice 0.3.44**, uses **ASSESS**, is runtime graded and requires an immutable instructor-owned template. It is registered in all five formats: **Column**, healthy **Interactive Book1.11**, **Question Set**, **Standalone** and **CREATE Mixed Activity**. The installed Column1.18/1.20 and Question Set1.20/1.21 allow the0.3 child; Book inherits Column's list. Incomplete Book1.13 assets are not selected. At the frozen Batch14 milestone, registration and staged acceptance were both44, with10 usable native activities still unmapped. See the current registration and acceptance counts above. The bounded normal and saved-conversation lane has completed browser and configured-provider acceptance.

The admitted template has **2–20 existing Image1.1 options**, the original correctness flags and a meaningful question body. An optional image header is preserved, including when it reuses an option file. The public summary reports `optionCount` and unique `imageCount`, not card pairs or answer flags. Only the immutable `content.nativeActivityVersionId` is stored on a normalized Question. The authored key is null because the native teacher options own scoring; this does not make the activity ungraded.

The model receives one trusted opaque question-body slot and the original written teacher task. It returns a full outer task/explanation plus that exact text patch, **1–2,000 plain characters**, converted to escaped native paragraphs/line breaks. No media path, option array, coordinate, child ID or answer flag is model authority. Image files, option order, all native associations, alternative text, root/child licenses, authors, metadata, feedback, confirmation, scoring and retry settings are preserved. Text review checks compatibility with the original visual target and source-supported new course claims; it cannot certify image meaning or the teacher visual key.

This first MMC lane preserves the complete native root metadata, including `title` and `extraTitle`; it has no native-title generation exception. The outer Question task and CREATE display label can be generated separately. Native MMC metadata titles must be stable under the official editor's title synchronization: a present `extraTitle` must match `title`, while an absent one stays absent. Root `metadata.title` must fit both the native255-character serialized UTF-16 package-title ceiling and255 decoded visible characters before/after NFC; the longer entity serialization allowed in native parameter plain-text inputs does not remove that root-title bound. Unstable title/entity representations are refused rather than silently normalized. Review/correct **Content title** in the official editor, Save/reload and pin a new copy. This restriction is not applied to Image1.1 metadata titles: its installed `disableExtraTitleField` behavior differs, and ordinary supported literal quotes, entity-looking text and Unicode remain valid there.

Protected plain inputs retain up to255 decoded visible UTF-16 characters before and after NFC, without raw/decoded line breaks or unstable surrounding whitespace. Serialized entities can be longer; quotes, ampersands and literal entity-looking words are supported. Legitimate empty optional titles/feedback remain valid; `title:null` and present hidden alt on a decorative image require official-editor Save/reload before pinning. The actual Text, ShowWhen and Library constructors are retained. Client-only MMC-parent/nearest-Image specialization prevents global common-text overwrites while leaving unrelated Image1.1 behavior and raw server semantics unchanged. Rich question/confirmation bodies use their actual allowed native HTML palettes; unsupported attributes or stripped formatting are refused, not silently repaired.

Manual Blueprint/add require a typed saved pin. Save/restore and durable generation retain its exact base; missing/foreign/wrong-type versions block before replacement. Automatic planning does not allocate an unbound template. Review's outer task/explanation edits leave the saved body unchanged; regenerate to revise it. Studio's saved **Revise with AI** adopts a baseline without a model call, then accepts a separately reviewed candidate through the existing chat workflow. Normal generation and actual saved-conversation candidate/Accept/reload have completed staged acceptance.

Checkbox Check supports partial credit; radio and single-point modes have max1. Retry and Show Solution depend on teacher settings. Native maxima, not option/file counts, determine container grading. Paper PDF/Markdown preserve the outer task, optional explanation and Activity Notes without images, native body/options, private refs or a fabricated visual key. No external Canvas, AI vision or teacher-key certification is claimed. See the [accepted Batch14 rollout](plans/h5p-multimedia-choice-ai-rollout-2026-10-15.md).


## Owned-audio Dictation instruction bridge — accepted

The new **Dictation** type (`audio-dictation`) pins healthy **H5P.Dictation 1.3.9**, uses **ASSESS**, is runtime graded and requires a fixed instructor-owned recording template. It is registered only for **Standalone** and **CREATE Mixed Activity**. Both installed Column and Question Set allowlists exclude Dictation1.3; Interactive Book inherits Column's restriction. Native Studio's template-required mode count is unchanged. The bounded normal and saved Studio instruction-revision lane has completed staged browser and configured-provider acceptance.

The template supplies real local sentence recordings, optional slower recordings and fixed transcription answers with spelling alternatives. It needs existing meaningful listening instructions. The draft call receives only the existing written task and selected course evidence, and revises exactly that one **1–2,000-visible-character plain-text multiline** instruction slot while retaining the same listening target. Native text review can read the saved written document and settings; it cannot hear recordings or certify transcript alignment. Unchanged native HTML stays unchanged; changed plain text is escaped to safe native formatting. AI does not listen to, generate, replace or certify audio or its transcript alignment. Sentence descriptions, transcripts and alternatives, order, feedback, audio files and their per-encoding copyrights, scoring/retry/solution settings, native title, complete metadata and licenses remain teacher-owned and unchanged.

Native transcript inputs support **1,000 decoded visible UTF-16 characters before and after NFC**; other protected native plain inputs generally retain their **255-visible-character** bound. Encoded entity length is not the visible parameter limit. Literal quotes, ampersands and supported rich task formatting are preserved through the scoped official-editor compatibility path. Saved transcript/plain-input line breaks, trim-unstable text and unstable root content titles are refused rather than silently repaired. Root titles also have the native serialized255 ceiling; a present title alias must agree, while private AI versions preserve absent fields. Correct refused teacher content in the official editor, **Save**, reload, then **Reload saved templates → Use saved media template** to pin a new copy. An ordinary official Save can add its proven default title alias; AI/private materialization does not invent it.

Manual Blueprint uses **ASSESS → Dictation → Saved Studio activity → Use saved media template**. AI Auto Mode cannot invent an unbound template. The Blueprint keeps `nativeTemplateVersionId`; a stored Question has only `{nativeActivityVersionId}` and a null authored answer key. Missing, foreign or wrong-type versions are denied before replacement or paid generation. Null authored keys do not mean ungraded: the native runtime scores typed words against the preserved teacher transcripts, with partial credit, typo/punctuation rules, Retry and Show Solution controlled by saved settings. No microphone or speech recognition is required.

In saved Studio, **Revise with AI** adopts the protected baseline; attach processed text/PDF/DOCX sources, request wording changes for the same listening task, inspect the candidate and choose **Accept changes**. In normal Review, **Task description** and optional **Explanation** edit only the outer fields; regenerate to revise the saved native listening instructions. PDF/Markdown retain the outer task, optional explanation and **Activity Notes**, without recordings, transcript/alternative keys, private references, native instruction reproduction or fabricated grades. Open native Preview to check the real recordings and teacher answers. Acceptance covers the bounded saved-recording instruction workflow; it does not establish audio understanding, transcript/audio alignment certification or an external Canvas launch.

Dictation's normal standalone H5P package and **Advanced H5P Editor** preserve the complete teacher root metadata, including the native `title` and any present matching `extraTitle`. The CREATE Learning Object name, outer task/display label and download filename remain separate. This Dictation-specific metadata envelope rule prevents an ordinary native Save from replacing the teacher title alias with a different Learning Object name; earlier accepted type envelopes are unchanged. Private materialization preserves an absent alias, while the ordinary editor may add only its measured default alias as described above.

## Owned-image Image Sequencing instruction bridge — accepted

The **image-sequencing** adapter pins **H5P.ImageSequencing 1.1.0**, is **GAMIFY**, template-required and runtime graded. Only **Standalone** and **CREATE Mixed Activity** are registered. Both installed Column, Book, Question Set and Course Presentation child allowlists exclude it. It remains separate from Ordering/DragText and Sort Paragraphs. Normal generation and the saved Studio conversation have completed staged acceptance.

One immutable teacher template supplies **3–100 real images** and their exact source order/key, captions, alternate task, optional audio arrays/files and associations, all behaviour/l10n fields and full title/metadata/licenses. AI changes exactly one existing single-line task-description slot, **1–2,000 UTF-16 characters before and after NFC**, with no image/audio inspection or key-generation authority. The normal Question stores only `{nativeActivityVersionId}` and a null separate written key. The native root emits **answered** with positional raw/max scoring. Root-only score forwarding ignores child events and other verbs. AI source admission and editor compatibility are separately checked; legal longer historical manual text remains editable through the original native SDK boundary.

Dependencies seed only the exact ImageSequencing root, resolving the native **Audio1.2** closure rather than changing the shared Audio1.5 registry pin. Guarded local repairs address native xAPI choice/response mapping, Retry selection state, Home/End and actual img alt. A separate repair also sets the native audio button's disabled and assistive state where Check already disables its wrapper, blocking keyboard reactivation of that stopped control. Fresh controls rebuilt by Show Solution, Retry or Resume keep their native playback behavior; shared Audio1.2 is unchanged. Upstream version labels stay1.1.0. Acceptance includes real browser ordering/keyboard/audio, genuine blank editor Save/reopen, authenticated normal and saved-chat materials/RAG, strict packages and bounded configured-provider draft/review checks. Browser models and embeddings are deterministic fixtures; the configured-provider supplement is separate. The teacher visual ordering key remains human owned, and no external Canvas launch or whole-project TypeScript pass is claimed. See the [Batch16 accepted rollout](plans/h5p-image-sequencing-ai-rollout-2026-10-16.md) for selected raw evidence, replay qualifications and independent cleanup. Frozen prior batch reports are retained.


## Owned-diagram Find Multiple Hotspots instruction bridge

The **find-multiple-hotspots** adapter uses exact **H5P.ImageMultipleHotspotQuestion 1.0.1**, **GAMIFY**, runtime grading and an instructor-owned immutable template. It supports **Standalone** and **CREATE Mixed Activity** only; installed Column1.18/1.20, healthy Interactive Book1.11 and Question Set1.20/1.21 do not admit this child. It remains distinct from the single-target Find the Hotspot and ungraded Image Hotspots reading activities. This bounded normal and saved Studio conversation workflow has completed staged acceptance.

AI revises one existing single-line **Task description** of **1–2,000 UTF-16 characters before and after NFC**. The **1–100 existing region** bound and complete written-context budget are application admission limits, not native manual limits. Background bytes/copyright, region figures/coordinates/correct flags/order, `numberHotspots` completion threshold, statistics `questionTitle`, hotspot name, every region/empty/already-found feedback and full native metadata/title/licenses stay protected. At least one correct region is required. Correct answer bounding boxes cannot overlap any other region box in this lane; teacher geometry is never repaired or reordered. An absent/zero threshold, or one above the correct-region count, uses all correct regions. The normal Question stores only `{nativeActivityVersionId}` and a null authored key; null does not mean ungraded. Public summary exposes total region/image counts and the server-derived required count without exporting correct flags.

The exact client editor helper preserves quotes, stable literal entities, Chinese and longer historical native Text values. New task input is2000; protected plain inputs keep their native default255 or the longer existing per-instance length. Raw SDK/manual/import capacity is unchanged; no new server/import ceiling is introduced. Full Form/Wizard/DragNBar/Hotspot/Text/Image/MetadataForm → raw SDK/FileStorage tests exercise all actual visible and detached per-region feedback inputs. The custom editor does not retain all its inputs in its `children` traversal, so generic whole-form validation alone is not proof of source admission. Native title/alias stability, single-line protected Text and complete written-context checks remain independent pre-AI requirements. Correct refused source content in the official editor, Save/reload and pin a new copy; AI/private versions do not inherit human-only default additions.

The guarded native repair addresses observed Retry/reset/solution/attempt/completion defects and a remote CSS loader. Its repaired native controls are distinct from explicit QA-host `resetTask`/`showSolutions` calls: Show Solutions is not exposed as a native learner button. The repair does not authorize teacher-key changes, keyboard hotspot answering or visual inspection. Native grading reads emitted root answered raw/max values with completion only at the unchanged effective threshold; it does not use snapshot success or infer an extra completed verb. Semantic review retains the original written target and full inherited written feedback checks without certifying image pixels or the visual key. PDF/Markdown retain the outer task/explanation and Activity Notes without diagrams, geometry/answers, feedback or private references. Authenticated fixture-model browser proof, real configured-provider results, actual exported-ZIP playback and independent namespace absence are separate evidence classes; no external Canvas launch is claimed. See the [current B17 rollout](plans/h5p-find-multiple-hotspots-ai-rollout-2026-10-16.md); B16 and earlier accepted records remain frozen.

## Owned-scene Virtual Tour reading bridge

The **virtual-tour** adapter uses exact **H5P.ThreeImage 0.5.8**, learning support (`support`, the canonical SUPPORT purpose), an ungraded root and an instructor-owned immutable template. Only **Standalone** and **CREATE Mixed Activity** are offered. Both installed Columns, their Interactive Book chapter wrappers, both Question Sets and both Course Presentations exclude ThreeImage in their actual library allowlists. The normal and saved Studio conversation workflows have completed staged acceptance, with authenticated browser/RAG, genuine CREATE blank Save/reopen, configured-provider, exact returned-ZIP playback and independent cleanup evidence recorded separately. The frozen Batch17 milestone remains its historical47 accepted/7 unmapped snapshot.

Every existing scene-description slot and AdvancedText popup body is selected by exact opaque server ID. New plain multiline text is bounded at2000 UTF-16 characters before/after NFC, with12000 aggregate reading/context limits and the derived full-review envelope budget. Optional scene descriptions can stay empty. Exact unchanged longer source text is allowed without rewriting original HTML; new long replacements and truncation are refused. Scenes, titles, labels, IDs, order, camera/coordinates, navigation, all seven action kinds, protected child questions/answers/feedback, root/scene audio, selected image/audio/video actions, local VTT tracks, all files/copyright and complete root/nested metadata remain protected. No media/route/key creation, image/audio/video inspection or visual-key certification is implied.

Public summaries expose sceneCount, slotCount and deduplicated imageCount/audioCount/videoCount/textTrackCount only. Normal content stays `{nativeActivityVersionId}`; Blueprint rows keep the immutable nativeTemplateVersionId. Missing/foreign/wrong-type pins fail before replacement or paid generation. Typed private-store bounds are video50MiB/file and total100MiB; image/audio/text-track10MiB bounds remain separate. These application bounds do not cap ordinary native manual/import capacity. Signed private preview and authenticated Studio video/VTT/HEAD/Range delivery have separate actual HTTP/browser evidence.

Dense always-visible teacher labels can overlap at narrow player widths. Native Tab/Enter remains an alternative for reading actions; instructors can manually adjust labels/positions in Studio, Save/reload and pin a new template. AI preserves the original teacher geometry. This is a source-layout limitation, not an automatic repair or certification that every action works with a centre-point mouse click.

CREATE’s existing Summary adapter supplies **Retry summary** through Summary’s native `resetTask`; stock Summary does not supply that learner control. SingleChoiceSet keeps its own native Retry. Neither child control creates a Tour-root Retry or grade, and the CREATE host adapter is not a portable package runtime modification.

Existing Summary and SingleChoiceSet practice is preserved, but its events must not contribute a root tour grade or Mixed denominator. No all-scenes-viewed completion is invented. PDF/Markdown print only outer text and Activity Notes; native reading, media, navigation/private IDs and child keys remain in the interactive activity. Authenticated native Studio streams and signed private preview media are distinct HTTP paths and require actual playback/export proof. No external Canvas launch is claimed.

## Owned-video Interactive Video reading bridge

The registered **interactive-video** adapter uses exact **H5P.InteractiveVideo1.28.37**, learning support (`support`), an owned immutable media template and source-native scoring. Its normal formats are **Standalone** and **CREATE Mixed Activity** only. The bounded normal and saved Studio conversation lane has completed staged acceptance. Current registration is **54 registered /54 accepted /0 pending /0 unmapped** within documented scopes; Audio, IFrame Embed and AR Scavenger have completed their bounded staged acceptance. Native Studio mode counts are40 generate/15 template/0 manual/1 unavailable.

Container support is version-specific. **Column1.18** and **Course Presentation1.26** admit IV1.27; **Column1.20** and **Course Presentation1.27** admit IV1.28. Healthy **Interactive Book1.11** contains Column1.18 pages, while Book1.13 contains Column1.20 but lacks its declared compiled JS/CSS. Both installed Question Sets omit Interactive Video. CREATE's normal Column/Book pins therefore do not offer the new IV1.28 lane; newer native Column/Presentation authoring support does not silently expand the normal matrix. This does not change existing IV1.27 activities or older parent pins.

AI selects every existing useful timed **H5P.Text1.1** body by opaque server-owned slot ID, with at least one body required. New authored text is plain multiline1–2000 UTF-16 characters before/after NFC, within the12000 aggregate reading/written-context budget and complete reviewer envelope. Exact unchanged longer originals keep their original native HTML. Changed bodies are server-escaped text nodes in native `<p>`/`<br />`; the model cannot supply native parameters, markup, media paths or interaction objects. Source admission allows at most100 existing interactions in this lane, not a new native editor/import ceiling. All18 allowed action kinds remain protected, including questions, answers, feedback, timing/order/pause/display/geometry, navigation/adaptivity, endscreen submission, UUIDs, settings, encodings, poster, local WebVTT, file copyright and complete root/child metadata/title/licenses. Root titles must retain native MetadataForm stability and the serialized package255 limit; no source repair or silent truncation is performed.

The normal Question is reference-only with a null authored key; this does not mean every saved video is ungraded. Source-derived policy and actual loaded native APIs distinguish **pending readiness**, **ungraded zero-max/no-submit**, **manual-grading pending** and **positive automatic grading**. An automatic grade requires an exact root-local/subContent identity, root **completed** submission, finite positive native maximum and matching source/native readiness. Child events, `getXAPIData` answered snapshots,0/0 success or video-ended events cannot substitute. Zero-max/no-submit activities do not enter the Mixed score denominator; manual responses remain pending instead of becoming an automatic zero. Actual CREATE application verification covers zero-max reading, manual-pending and a graded native Submit, including the Mixed denominator. All 18 families/19 interaction entries were preserved; all runnable children were instantiated and checked for readiness. The native Nil placeholder is nonrunnable, not an instantiated or scored child. This does not certify that all children were answered or graded. No external Canvas result is claimed.

The UI uses **Manual Mode → SUPPORT → Interactive Video → Saved Studio activity → Use saved media template** and **Revise with AI** for a saved Studio conversation. Pins survive Blueprint save/reload; missing/foreign/wrong-type sources fail before replacement or paid generation. Source and semantic checks retain the original timed reading topics and full inherited written questions/keys/feedback, reject unsupported audiovisual claims and keep all six negative review dimensions fatal. If source text, media, title or native formatting would not survive ordinary Save, review/correct it in the official editor, Save/reload and pin a new copy. AI does not watch, listen to or transcribe the video or certify its audiovisual key or time alignment.

Typed private-media bounds are50MiB per video and100MiB total; image/audio/track files keep10MiB bounds. Ordinary native manual/import capacity remains separate. Native SDK export compatibility omits only five exact, checksum-verified, unreferenced `crowdin.yml` translation-service configs rejected by the installed SDK's own whitelist. Declared/referenced/changed targets cause an export error; the whitelist is not widened. All other files and streams remain native, including descriptors, semantics, languages, runtime, local assets, media, metadata and licenses. Actual offline SDK save/export/strict-validator foundation remains separate from application and configured-provider scope evidence. The selected application encoding was WebM with native playback/ended evidence; alternate MP4 bytes were fetched and Range checked, not separately certified for native playback. Genuine blank authoring and ordinary Advanced Editor Form Save/reopen were not exercised in this batch. The observed theme close control lacks an accessible label; a unique active, connected, enabled physical close control was used without changing native runtime. External Canvas gradebook deployment was not executed. PDF/Markdown retain the outer task/explanation and Activity Notes, excluding private timed reading, media paths, questions/keys/feedback and fabricated scores. See the [accepted B19 rollout](plans/h5p-interactive-video-ai-rollout-2026-10-16.md).

## Owned-image Collage and Image Slider description bridge

The registered **collage** and **image-slider** adapters are template-required, ungraded learning-support resources. The bounded normal generation and saved Studio conversation workflows have completed staged acceptance. The catalogue has54 registered /54 accepted /0 pending /0 unmapped types within documented scopes. Audio, IFrame Embed and AR Scavenger have completed their bounded staged acceptance. Native Studio modes are40 generate/15 template/0 manual/1 unavailable. Frozen B19 counts remain historical evidence.

The bounded lane refines existing useful alternative and hover descriptions in exact Collage0.3.25 and ImageSlider1.1.9→ImageSlide1.1.4→Image1.1.33. It does not create lesson bodies, inspect images, invent absent/empty hover text, change decorative flags or reveal hidden alternative text. A useful decorative Slider hover remains eligible. Only currently rendered Collage descriptions are writable; hidden clips and the full supplied file set remain protected. New descriptions are single-line plain text1–255 UTF-16 characters before/after NFC, at most8000 total; AI list/context/envelope budgets are separate from native manual capacity. Exact plain no-op preserves original raw values and presence.

Container compatibility is version-specific: Column1.18.1 and1.20 admit both types; healthy Book1.11.8 inherits Column1.18. Standalone and CREATE Mixed Activity are also supported. Neither installed QuestionSet1.20/1.21 nor CoursePresentation1.26/1.27 admits either child. Incomplete Book1.13 assets are not selected. Slider's dynamic ImageSlide→Image→Components chain must be included through exact selected child minors and the existing descriptor traversal.

Instructor review includes the actual selected saved version's read-only description list. A native candidate version reads its own owner-filtered contentId JSON; missing or mismatched content never falls back to a seed inventory. Neither resource supplies a score or Retry exercise, and both are excluded from the Mixed Activity denominator. PDF and Markdown retain only outer task, optional explanation and Activity Notes. The [sixth isolated official-editor foundation](../output/h5p-ai-batch20-preparation/native-text-compat-measured-sixth.json) proved the scoped callback→unchanged SDK→Save/two-reopen/native-display codec, including quotes, entities, CJK and math; the first five diagnostics remain retained history. [Actual SDK hidden-field controls](../output/h5p-ai-batch20-preparation/native-sdk-controls-measured-second.json) separately preserve absent fields and long hidden decorative alternative text. Neither foundation claims actual CREATE blank authoring or ordinary Advanced Editor Form Save/reopen. The selected [actual CREATE application](../output/h5p-ai-batch20/browser-main-fifth-full-2026-10-16/run-summary.json) passed all10 cases (8functional+2setup), covering both types with text/DOCX/two-pagePDF materials, normal revision/replay and saved Studio candidate/Accept/reload plus all four formats. Its [independent38-archive audit](../output/h5p-ai-batch20/application-artifact-audit-e322b7b2-first/report.json) preserves strict SDK validation, full media and producer-specific dependency closure. Four failed application attempts remain preserved; their fixes were QA-only. Real configured-provider [Collage](../output/h5p-live-collage-6332f31a3d194d6bbffc38fee5e8c0a7/report.json) and [Slider](../output/h5p-live-image-slider-64250ee05d604b4887d5018b3686858e/report.json) scopes each passed normal+native draft/review (4model/8physical embeddings; total8/16), with all six verdicts true and no implicit retry. Native harness cache replay is separate from the durable saved Studio conversation exercised in CREATE. Normal/native package manifests are independently derived from the known explicit producer; other author metadata ownpresence/values, child settings/IDs and media associations/bytes remain exact. No image interpretation, score/Retry contract or external Canvas deployment is certified.

All four actual configured-provider packages also passed SDK import and native Chrome image/description/navigation checks. See the [accepted B20 rollout](plans/h5p-owned-image-descriptions-ai-rollout-2026-10-16.md) for source, scope, cost, cleanup and staged verification details.

## Generated Audio narration — accepted

The registered **audio** adapter uses **H5P.Audio1.5.28** as an ungraded learning
support resource. AI authors a complete source-grounded task, narration and
optional activity notes. The script includes the spoken AI-voice disclosure
before semantic review. Only an accepted, current narration reaches the speech
provider; new audio requires a compatible speech key. No image, instructor
recording, learner microphone, speech-recognition answer or score is required.

Normal formats are **Column1.18**, healthy **Interactive Book1.11** through its
Column chapter, **Standalone** and **CREATE Mixed Activity**. Installed
Column1.20 also admits Audio; both Question Set1.20/1.21 versions exclude it.
Course Presentation1.26/1.27 allows native Audio children, but this does not
change CREATE's existing text-slide AI contract or add a delivery format.

Review shows the full transcript, disclosure and notes. The script and saved
WAV change together through regeneration; task and notes can be edited
separately. Native chat verifies the actual owned version before showing its
transcript. A newly restored version currently lacks that provenance mapping
and displays narration as unavailable. PDF and Markdown retain the complete
transcript and notes; playback remains in the interactive artifact.

The real text/PDF/DOCX import, RAG, LO generation, normal persistent publication,
replay, signed preview HTTP and export scope has passed. The same run stopped
before native generation because plan-first wording was misclassified as
discussion. Its successful normal WAV and receipts are preserved; the combined
report remains failed. Its preserved normal package additionally passes actual
ordinary and opaque-sandbox playback, natural completion and replay after
strict SDK import/save/export. A separate local authenticated React workflow has now passed material import/RAG, normal and saved Studio creation/review, full transcript, native playback controls, Accept/reload and export checks using deterministic model responses and replay of that exact qualified normal script/WAV in both lanes. These are local UI checks, not independent real-provider native generation and synthesis acceptance.

An earlier native launch was rejected by automatic approval review before execution. Explicit human authorization was subsequently obtained for the fixed synthetic Lumen payload and official OpenAI destinations. The authorized native attempt `af774fa20cc64d4a9c730a09d95ce678` remains failed: it recorded 5 LLM calls, 7 embedding calls and 0 TTS calls. Independent semantic review rejected instruction compliance because it demanded the already-approved Activity plan inside the narration. That instructor-facing planning card belongs outside the audible content. The retained failed candidate is not being reused or re-reviewed.

After the approved-plan scope correction, the separately authorized FOURTH attempt `cc73cf5b19514c9fa94596a698df878f` also stopped at semantic review, with 6 Responses calls, 7 embedding calls and 0 TTS calls; cleanup passed. The approved-plan scope was accepted, but the reviewer required a learner response, key or rubric for the ungraded listening goal and miscounted the actual 51-unit narration body as 44. Both failed attempts remain failed historical evidence.

The current source correction supplies a deterministic count of Unicode-whitespace-separated narration-body units, excluding the fixed spoken disclosure. This is not a universal word-count rule across languages or a duration measurement. Goal checks follow the exact activity contract: substantive learner-facing content for a reading/listening resource, meaningful prompts and response structures for open-response support, and the actual answer/evaluation mechanism for a scored assessment. Missing concepts, wrong supplied answers, or explicitly requested assessment behavior remain grounds for rejection; no key or rubric is invented for a contract that does not use one. Protected source-native scoring remains intact, and text review does not inspect media. These source/test corrections alone did not qualify a new real-service run. Separate earlier capability-recording checks do not substitute for these workflows.

The separately authorized FIFTH attempt `c71a71553ddc4c6da71d98c2166f4d55` passed fresh native material import/RAG, explicit plan approval, independent text/goal review with the actual 46-unit body count, one new synthesis, owned receipt persistence, HTTP Accept/reload, full transcript projection and export. It used 5 Responses calls, 7 embedding calls and 1 TTS call. Its exact new 25.25-second WAV then passed a separate native exported-package browser check: trusted keyboard play/pause, paused seeking, return to the beginning and replay, with unchanged native media methods.

Audio has completed staged acceptance within this bounded contract. The evidence combines the earlier qualified normal real-provider scope, [SIXTH local normal and saved Studio UI/RAG checks using the qualified prior normal recording](../output/h5p-audio-local-ui-preparation/independent-local-closure-third.json), [FIFTH real native service qualification](../output/h5p-audio-native-live-acceptance/independent-actual-fifth-qualification-first.json), and [the new native export browser playback report](../output/h5p-audio-native-export-browser/32fa4d57ad614dfeb20acbafdbb041c4/report.json). It is not one uninterrupted provider-and-browser application run. The old denied/failed attempts remain unchanged. These checks do not certify sound quality, pronunciation or audio/transcript alignment; Audio still has no learner recording, speech recognition, answer key or score.
See the [Audio integration record](plans/h5p-generated-audio-ai-foundation-2026-10-16.md)
for evidence and limitations.

## IFrame Embed plain-text reading — accepted

The registered `iframe-embed` type creates a complete, ungraded support reading
in `H5P.IFrameEmbed 1.0`. The AI supplies plain text; CREATE writes a local UTF-8
TXT file and controls its source path and layout. Images, external websites,
microphones, learner submissions and answer keys are not needed. Literal code
or URL text remains part of the reading.

Column 1.18/1.20, Interactive Book through Column, Standalone and CREATE Mixed
Activity admit the library. Question Set and Course Presentation exclude it.
The existing Audio Recorder combination restrictions still apply; choose Mixed
Activity when a recorder needs an isolated player. Reading contributes no grade.

Normal Review & Edit can display and edit the complete reading, task and notes.
PDF and Markdown retain the full reading and notes. Native chat creates a new
reading after an independent full-text review; Quick directs this type to AI
chat. Current, proposed and historical native versions display the reading only
when their actual owned parameters and TXT bytes match the saved review. Native
reading revisions and local-file version copying/restoration are not yet
supported; create a new task for a new reading.

The bounded normal and saved Studio initial-creation workflows have completed staged acceptance. The authenticated local application imported text/PDF/DOCX, parsed/indexed/retrieved the actual material, preserved evidence references and exercised normal editing/save/reload plus native candidate review/Accept/reload/export. The full TXT and painted Unicode/literal final lines were checked; native keyboard and trusted wheel input reached the end. The normal reading fit its viewport, so that run makes no normal scrolling claim. Separate four-call real-provider semantic production-contract checks passed for normal/native draft and independent review, preserving exact generated TXT bytes. These local fixture-model and real-provider reports are composite evidence, not one live-provider parser/RAG/browser run. Four-format runtime checks remain separate from full application acceptance for each container. No native revision/restore, 200% zoom/fullscreen or external editor-save portability qualification is added. See the [independent staged closure](../output/h5p-iframe-preparation/independent-staged-closure-first.json) and the
[IFrame integration record](plans/h5p-iframe-reading-ai-integration-2026-10-16.md).

## AR Scavenger saved-template reading — accepted

The registered `ar-scavenger` adapter pins **H5P.ARScavenger 1.4.1**. It is a
learning-support activity whose grade follows the saved native teacher activity.
AI revises only existing enabled introduction/outro and marker-level AdvancedText
reading. Every marker image, 3,072-value pattern, model, geometry, native child
question, key, feedback, identity, metadata and setting remains fixed. AI does
not inspect images/models, infer spatial meaning or generate new markers.

Only **Standalone** and **CREATE Mixed Activity** are supported. Installed Column,
Interactive Book, Question Set and Course Presentation child allowlists exclude
AR Scavenger. An owned immutable template with a useful existing reading is
required before normal generation or the saved Studio conversation can proceed.
Quick directs AR templates into that conversation. Current, proposed and historical
native text panels display full readings only after actual owned parameters and
the complete saved asset closure have been verified.

The bounded resource lane includes real local images, native marker patterns,
self-contained GLB 2 models, and glTF 2 with embedded buffers and checked relative
image sidecars. Original filenames, hierarchy, model URIs and resource bytes are
preserved through ordinary Save and export/import. External binary buffers and
unavailable selected child versions fail admission before generation. There is no
global file-whitelist expansion. Unsafe saved child fields require correction in
the native editor and a new pin; the AI lane does not silently rewrite them.

Camera and same-origin playback require a server-certified actual owned AR
document. An actual safe Audio Recorder child additionally requires microphone
access; AR alone does not. Native root **Quit → answered** is the only automatic
AR grading event accepted by Mixed Activity. Positive native maximum, actual
child identities, frame, root xAPI identity, per-load session and Retry attempt
must agree. Manual grading stays pending; zero-maximum or no-Quit activities are
excluded from the automatic denominator. Retry clears the previous attempt's
score. A null authored key does not classify an AR activity as ungraded.

Verified owned AR sources with a safe saved Link receive scoped popup permission
through the server-sealed native route and its required ancestors. A local
production-renderer checkpoint passed trusted native activation with a null
opener and empty referrer; the Link URL, title and source bytes stay fixed.
Bounded actual browser acceptance now includes the authenticated normal and saved Studio SDK popup paths. Native controls returned from the reading/exercise view to camera mode before the retained Link marker was activated; the unchanged destination opened once in its separate tab. Use the native mode controls and inspect the visible view before scanning another marker; this does not claim that native accessibility labels were repaired. Browser or LMS restrictions can still block new tabs. Unsafe encoded
plain labels and Link attribute values fail admission before AI generation,
with no teacher-source rewriting.

Offline contracts, normal/reference persistence, typed full-closure storage,
HTTP capabilities, native version reuse/Accept/adoption, exact SDK round trips,
dynamic child dependencies and transport scoring have focused regression coverage.
The bounded saved-template normal and saved Studio conversation workflows have completed staged acceptance. The authenticated local application imported text/PDF/DOCX, parsed/indexed/retrieved the material and preserved four references across three materials, protected source keys and every resource byte. Manual Blueprint generation, native reading/camera, direct candidate review, Accept/reload/export and Studio SDK Link playback passed with deterministic model responses and an owned synthetic camera source. All text fit the tested reading viewport; no artificial or natural scrolling pass is claimed there. A separate fresh four-call real-provider semantic normal/native draft-and-review supplement passed after the AR-only review-scope clarification and explicit coverage request. The earlier two-call rejected draft remains failed and unchanged. Prior bounded runtime evidence supplies native Quit/Retry grading checks. These are distinct composite evidence, not one live-provider application or physical-camera run. Physical-camera behavior, visible model meaning, teacher visual-key certification and external Canvas deployment remain excluded. See the [independent staged closure](../output/h5p-ar-production-runtime-preparation/independent-staged-closure-first.json) and the
[AR integration record](plans/h5p-ar-scavenger-ai-integration-2026-10-16.md).
