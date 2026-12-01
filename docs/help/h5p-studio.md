# H5P Studio

H5P Studio provides advanced authoring with H5P's official semantics-based editor. It is useful when the normal Review fields do not expose a content type's full H5P configuration.

## Image-based questions in conversation

Choose native **Multiple Choice**, attach your own processed **PDF/DOCX** materials with **+** or **@**, and explicitly ask for an **image-based question**. For example: “Use the diagram on PDF page 2 to create one single-answer Multiple Choice question. First show a confirmable plan.” No hand-built H5P media template is required. The first wave uses an uploaded PDF page or actual embedded DOCX PNG/JPEG, rather than generating an image.

Check the actual thumbnail, selected material and **PDF page** or **DOCX image** shown in the **Native activity plan**. Image-based plans always wait for your approval because CREATE proposes the image. If it is the wrong source, change your instructions or selected materials before approval. Choose **Accept plan & generate** when ready. AI drafts from the actual pixels and source evidence, then independently reviews the same image and answer. An unreadable image or ambiguous answer stops generation; there is no automatic text-only fallback or paid retry.

Inspect the image, text options, correct answer, feedback and visual-review result in **Activity preview**. Try the native question before **Accept changes**, then reload and download it. This native standalone Multiple Choice activity is independent of normal Learning Object questions. The complete reviewed visual question is read-only in this first wave; native revision, restore and manual-editor changes are unavailable for it. Start a new activity to change its image, wording or answer.

For an older upload without extracted images, use **Extract images from …** in the normal Blueprint’s **Use material image** picker first. New visual-workflow end-to-end acceptance is still in progress. Existing saved-template image activities keep their separate text-only revision rules.

AI 对话看图出题：选择 Multiple Choice，附上自己的 PDF/DOCX，要求先显示可批准计划，确认图片来源，再 **Accept plan & generate**；没有图片或看不清时停止。

## Open a Learning Object in H5P Studio

In **Preview & Export**, choose **Advanced H5P Editor**. CREATE converts the Learning Object to a native H5P document, saves it through the same Lumi storage used by the official editor, and opens it in H5P Studio. This copy becomes an independent H5P draft, so later question changes in Review are not automatically merged into it.

If an H5P draft already exists, CREATE asks whether to **Open existing draft** or **Create fresh draft**. Opening preserves its advanced manual edits. Creating fresh converts the current questions and Learning Objectives into a separate Studio draft without deleting or overwriting the earlier one. CREATE marks an existing draft as potentially out of date when the Learning Object, one of its questions, or one of its Learning Objectives changed after the draft source revision was saved.

## Create new H5P content

Open **H5P Studio** from the sidebar and choose **More Studio actions → New blank activity**. Select one of the H5P content types installed in CREATE, complete the required title and fields, and choose **Save**. The editor fields come from the selected library's H5P semantics.

The compact header identifies this page with the **Official editor** badge. **Create with AI** opens the conversational workspace; when a Studio AI task is already selected, this button reads **Return to AI workspace**. **More Studio actions** reveals **Import .h5p**, **New blank activity** and **Advanced types** on this page too.

When **Your content** contains many activities, scroll inside that list to find an older activity. The list does not push the editor down an increasingly long page. On narrow screens, the list starts collapsed. Use the arrow beside **Your content**, labelled **Show saved H5P content**, to expand or collapse it. Selecting an activity closes the list again so its editor has room.

## Upload an H5P package

Open **More Studio actions**, then choose **Import .h5p** to import an existing package. Instructor uploads may use libraries that are already installed and reviewed in CREATE. Packages that require missing or unreviewed executable libraries are rejected; ask a CREATE administrator to validate and install the required libraries first.

## Preview and download

Choose **Preview** to run an unchanged saved activity. After an edit, the button becomes **Save changes & preview**: CREATE validates and saves the changed content before opening it. If the serialized editor content still matches the saved version, CREATE skips the write, does not change the Edited time and opens the saved preview without a save notification. **Download** performs the same change check before obtaining a standard `.h5p` package; in preview mode it downloads the saved version. Choose **Back to editor** to continue authoring. If Preview is opened while the H5P runtime is still starting after a server restart, CREATE waits for that shared runtime instead of returning a broken preview.

Scroll inside the official editor's fields to work through a long activity. For a saved activity, the toolbar keeps **Save**, **Preview** or **Save changes & preview**, and **Download** visible above those fields. The Studio header also stays visible; you do not need to scroll back through the fields to reach its actions.

The preview in **Preview & Export** does not create a Studio draft. It renders the selected H5P format from the current CREATE questions through the same native document builder used by H5P Studio. A Learning Objective filter intentionally previews only that subset.

## Important editing boundary

Expand **Independent Studio draft** above the editor for the editing boundary and source link. Source-change or unavailable-source notices open automatically so they remain visible before editing.

H5P Studio stores the complete native H5P document. Advanced changes are not converted back into CREATE's normalized question records. Continue editing that advanced copy in H5P Studio and export it from there.

## Content type availability

**New blank activity** includes all 54 content types in the public H5P.org showcase checked in September 2026, plus the existing Audio type: 55 selectable types. These include activities and lesson containers, not just graded questions. Search the official editor's type picker for **Cornell Notes**, **Virtual Tour**, **Flashcards**, **Game Map**, **Complex Fill the Blanks** (shown as **Advanced Fill in the Blanks**), or the other installed types. Twitter User Feed remains unavailable.

The 19 newly added types are available for manual authoring in the official editor. Thirteen now support AI generation with text-authored content: **Find the Words**, **Advanced Fill in the Blanks**, **Flashcards**, **Structure Strip**, **Cornell Notes**, **Information Wall**, **Personality Quiz**, **Advent Calendar**, **Game Map**, **Impressive Presentation**, **KewAr Code**, **Speak the Words**, and **Speak the Words Set**. They work in **Create with AI**, **Advanced types**, and the normal course question workflow with Standalone or Mixed Activity. **Image Juxtaposition** has a saved-two-image text-revision lane with completed normal and Studio conversation acceptance; it does not generate images. **Image Pair** has an accepted saved-image task-instruction lane in the normal workflow and Studio conversation. Image Sequencing has an accepted saved-image task-instruction lane in both surfaces. Find Multiple Hotspots now has an accepted saved-diagram task-instruction lane in both surfaces. Virtual Tour (360) now has an accepted saved-scene reading lane in the normal workflow and Studio conversation; it preserves teacher media and navigation. Interactive Video has an accepted saved-video Text-reading lane in the normal workflow and saved Studio conversation. Collage and Image Slider have dedicated saved-image description revision support with completed staged normal and saved-conversation acceptance. AR Scavenger has completed its bounded saved-template reading acceptance in the normal workflow and saved Studio conversation. The speech types need learner microphone access and a compatible recognition browser; AI does not generate audio. No added type is automatically accepted by every lesson container. Save and preview a completed activity before using it with learners. Impressive Presentation is an experimental upstream type, so use Chrome and check the result carefully.

If an installed type is missing after a library update, reload Studio and open **New blank activity** again. Ask an administrator to check library assets and dependencies if its form fails to load. Library maintenance does not automatically migrate existing saved activities.

H5P Studio can author locally installed, open H5P libraries. H5P.com premium or server-backed multiplayer activities are not made available merely by embedding the editor.

CREATE's AI workflow can also generate **Guess the Answer** as a native `H5P.GuessTheAnswer 1.5` activity inside Column or Interactive Book. After generation, choose **Advanced H5P Editor** to fine-tune the official reveal label, answer, and other library fields in H5P Studio.

## AR Scavenger learner progress

AR Scavenger keeps its native learner-state behavior for manual activities and saved-template AI revisions. AI changes reading only; the native exercises and their keys remain teacher supplied. When an H5P host saves and restores learner state, CREATE's local repair for **H5P.ARScavenger 1.4.1** preserves recorded exercise completion after reload. Finish each exercise's native result action, such as **Show results** in Single Choice Set. On returning, complete the remaining exercises, then choose **Quit and show evaluation**.

Child answers and parent exercise completion are separate. Older saved attempts still load their child answers, but missing parent completion is not inferred from restored scores. If an older attempt restores points while **Quit and show evaluation** stays unavailable, check the exercises' own result/completion status. Learner-state persistence depends on the host; the official editor's **Save** stores the activity content.

AR Scavenger 重新加载后的完成状态：支持保存学习进度的宿主会恢复已记录的练习完成状态；旧记录仍可加载答案，但不会凭分数补造未记录的完成标记。

## Revising AR Scavenger reading in conversation

**AR Scavenger（AR 寻宝）**需要固定教师模板，只改已有启用阅读，不改题目答案、模型或媒体。限定模板阅读流程已完成分阶段验收；本地材料导入、RAG 与界面检查和独立 provider 检查分别记录。先检查摄像头、原标记和**退出评价**。

Save an owned **AR Scavenger 1.4.1** with real local markers/patterns, complete actions and useful existing enabled introduction/outro or direct marker AdvancedText reading. Open it and choose **Revise with AI**. Attach processed materials using **+** or **@** and request changes to the existing reading. Revising the current activity drafts a candidate directly, without another plan-approval step. Inspect the candidate reading and source checks, then choose **Accept changes** or keep the current version. AI preserves teacher topics, markers, models/resources, geometry, child questions, answers, feedback, media, title, settings and full metadata; it does not recognize markers or inspect images/models.

In **Quick activity**, select the required **Saved template**, then **Open AR template in AI chat**. Without a saved AR template the button stays disabled. Quick does not generate a generic temporary AR draft or create missing markers/models. Its brief remains saved there; select materials and confirm the revision in the saved conversation. A source containing remote resources, missing files or incompatible native children is rejected before AI generation. Correct it in the official editor, Save/reload and pin again.

If an AR media copyright license or version is unsupported, correct it in the official editor before using AI. For a marker image dedicated under CC0, choose **Public Domain** and version **CC0 1.0** in that image's copyright fields. **Save**, reload and pin a new copy. CREATE rejects unknown explicit license codes, including legacy media values that the player alone can display but the editor cannot reopen; it does not rewrite the teacher's copyright or change the activity's separate root license.

In **Activity preview** or **Questions & sources**, inspect the selected version's complete **AR reading text**. **Viewing** and **Version history** switch both text and player, including candidates and historical versions. Unavailable text is not replaced by another version's body. Inspect every retained action and the proposed reading before **Accept changes**, then reopen the accepted activity. This text panel does not scan markers, render models or judge teacher answers.

A verified saved **Link** action can open its unchanged HTTP(S) destination in a separate tab. Only an activity verified by the server receives that popup permission. Return to the AR tab to continue and use **Quit and show evaluation**. If no tab opens, check browser popup settings, then **Refresh activity** after saving the source in Studio. AI preserves Link URLs and titles. Bounded actual browser acceptance includes normal and saved Studio SDK Link activation in a separate tab with a trusted native action, no opener and no referrer. Browser and LMS restrictions can still block the tab.

Allow camera access on HTTPS or localhost and scan the teacher's original markers; only retained children that actually need a microphone request one. Use the native mode controls to return from a reading or exercise to camera view before scanning another marker. Check the visible view; the control label may not describe the next mode. If **Camera preview is unavailable**, correct the saved source's missing/incompatible assets, then use **Refresh activity** or reopen normal Preview. Device access is enabled only after the saved activity is verified; a type label alone cannot enable a camera. Automatic grades require an eligible native root **Quit and show evaluation**; manual grading stays pending, zero-maximum/no-Quit sources are ungraded, and restored child answers alone are not a submitted root grade. Native Retry and learner-state behavior follow the source. Normal generation uses Standalone or Mixed Activity only. The bounded saved-template normal and saved Studio conversation workflows have completed staged acceptance. Actual local material-import/RAG, reading, camera, Accept changes, reload, export and Link checks use deterministic AI responses and a synthetic camera source. Separate real-provider semantic draft/review checks passed; these are composite evidence, not one live-provider application run. Physical-camera behavior, visible model meaning and external Canvas grade submission remain outside this acceptance. AR 寻宝对话只改已有阅读，限定范围已完成分阶段验收；真实摄像头及外部宿主仍需检查。

## Speech questions in conversation

In **Create with AI**, ask for **Speak the Words** or **Speak the Words Set** using the selected course facts, state the recognition language and specify accepted alternatives when known. For example: “Create three text-only spoken-response questions in English (Canada), with short accepted alternatives.” CREATE authors the text and uses the native speech activity; it does not synthesize an audio file or image. A set contains 1–8 tasks and keeps the alternatives with each task. Review the accepted answers, language and source grounding before accepting the candidate.

Open **Activity preview** in a recognition browser such as Chrome, allow microphone access and use **Push to speak**. Check recognition, incorrect and accepted answers, **Retry**, **Show solution**, and the set's navigation and **Finish** result. If audio is not heard or permission is blocked, check microphone/site settings and reload. If recognition is unsupported, try Chrome. Browser recognition can require network access and a secure page. The AI text check does not prove device access or recognition accuracy. For course evidence links, use Standalone or Canvas Mixed Activity in the normal workflow; a native Studio version stays independent.

## Generate the new text-only activities in conversation

In **Create with AI**, ask for a **Find the Words** word search, **Advanced Fill in the Blanks** activity, **Flashcards** deck, **Structure Strip**, **Cornell Notes**, **Information Wall**, **Personality Quiz**, **Advent Calendar**, **Game Map**, **Impressive Presentation**, **KewAr Code**, **Speak the Words**, or **Speak the Words Set** and provide the teaching goal and source facts. For example: “Create text-only Cornell Notes with this reading and prompts for cues, notes and a summary.” CREATE uses the installed native activity library and presents the result for review. These thirteen types need no saved media template. Their optional media fields stay empty during AI generation; AI does not generate images.

Ask Structure Strip for section guidance and relative writing-length weights, Cornell Notes for reading and reflection prompts, and Information Wall for property labels and complete panels. Ask Personality Quiz for learning preferences and outcome associations, rather than correct answers; Advent Calendar requires exactly 24 meaningful text doors. Game Map uses 1–8 single-correct-choice checkpoints along a linear path. Impressive Presentation uses 1–8 text slides. KewAr Code encodes plain course text within 1,200 UTF-8 bytes (about 400 Chinese characters or 300 emoji), without external links or action payloads. Shorten oversized QR text and replace any incomplete Unicode characters before saving. Seven of these eight activities are non-scored; only Game Map has a per-checkpoint answer key. See **Question Types and Compatibility** for their field and editing limits.

Review the proposed activity plan, then choose **Accept plan & generate**. Try every card, blank, outcome path or checkpoint; check all writing sections, reading text, wall panels, calendar doors and slides in **Activity preview**. Decode the QR to check its exact text. For a later revision, review its candidate before **Accept changes**. A native Studio activity is independent; it does not add course Blueprint rows or evidence-linked questions. For the linked course workflow, choose **Standalone** or **Canvas LTI → Mixed Activity** in Generate Questions, then select the new type. Column, Interactive Book, and Question Set do not support these libraries in CREATE's installed container versions. A conversation requesting a Column collection with these types must use a compatible layout or another supported type.

**Flashcards** asks learners to type answers in a multi-card deck. The existing **Flashcard** turns over to reveal its back. Request the activity by its full name if you need the new deck.

## Arithmetic practice and Course Presentation in conversation

In **Create with AI**, request **Arithmetic Quiz** or **Course Presentation** and attach processed course materials with **+** or **@**. Both need no saved media template. Review the **Activity plan**, choose **Accept plan & generate**, inspect **Activity preview** and source checks, then accept and save the draft.

For Arithmetic Quiz, ask for an arithmetic operation or linear-equation level and a maximum question count. AI authors practice settings, not fixed mathematical problems or an answer key. The native player generates random problems, scores actual choices, and offers **Retry** after completion. Try a wrong answer and a correct answer, complete the set and retry; a retry reuses the generated problems with the score reset. Four arithmetic operations, three equation levels and optional equation fractions are supported. Authored media is unnecessary; bundled runtime sound effects may play.

For Course Presentation, request 1–8 reading-only slides with source-grounded titles and text. Navigate all slides after saving and after reload. This compact AI path does not generate images, links or embedded questions and has no correctness score. Existing text-only native drafts preserve unrequested settings when edited. Studio uses the healthy native Course Presentation 1.27; the normal course workflow uses 1.26 for compatibility with Column 1.18 and Interactive Book 1.11. Native Studio drafts remain independent from the course Blueprint.

Arithmetic Quiz is available in the normal Blueprint with **Standalone** or **Mixed Activity**. Course Presentation also supports **Column** and **Interactive Book**. Neither is supported in **Question Set**.

## Audio Recorder in conversation

In **Create with AI**, request **Audio Recorder** and attach the processed course evidence with **+** or **@**. For example: “Create a recording prompt asking learners to explain the source process in their own words.” AI writes a source-grounded text task, not an audio file, recognized-answer question or graded rubric. No saved media template is required. Review the **Activity plan**, choose **Accept plan & generate**, and check the recording prompt and source grounding before accepting the candidate.

In **Activity preview**, allow microphone access, choose **Record**, use **Pause** or **Continue**, and choose **Done**. Listen to the result and **Download** its local PCM16 WAV file. **Retry** asks for confirmation and clears the current recording. Download before retrying or leaving the page: CREATE does not automatically save, upload or submit learner recordings. There is no speech transcription, accepted-answer matching or automatic grade. Suggested speaking time is guidance, not an enforced timer.

In an **Interactive Book**, use **Next page**, **Previous page** or the chapter menu to move between the recording, writing and quiz pages inside Preview. Download your recording before leaving its page. Recording alone does not earn a quiz score; complete the scored questions and check the Book summary separately.

Use a supported browser on HTTPS or localhost. If access is blocked, check browser/site microphone permission, device settings and the selected input, then reopen Preview. A saved text prompt cannot confirm that a learner's device will record. Test recording, playback and downloading in the intended deployment. Audio Recorder supports normal **Column**, **Interactive Book**, **Standalone** and **Mixed Activity**; **Question Set** excludes it. A native Studio version remains independent from course Question records.

## Text Drag and Drop in conversation

In **Create with AI**, request **Drag and Drop** with 2–6 source-grounded text associations and attach processed course evidence using **+** or **@**. For example: “Create a text drag activity matching each instrument to its source-reported function, with helpful explanations.” A fresh draft needs no saved media template. Review the actual instructions, draggable texts, target labels, explanations and optional hints before **Accept plan & generate**. The model does not author a background image, file path, geometry or a separate answer key.

Open **Activity preview**, make correct and incorrect placements, choose **Check** and inspect feedback, then **Retry**. Correct matches add one point, wrong placements subtract one and the total stays at zero or above; the maximum is the number of pairs. The task caption is fixed reading text, not an item to drag. Check pointer and keyboard controls, text visibility and source accuracy after saving and reload. Normal **Text Drag and Drop** supports Column, Interactive Book, Question Set, Standalone and Mixed Activity. It is distinct from the existing Matching type.

Fresh text activities use the compact text contract. A saved owned Drag and Drop media template uses a separate adaptation path: AI can revise source-grounded text while retaining real media, layout, native associations and unrequested settings. It does not inspect images or generate media; describe the template yourself and verify the actual result. Studio uses DragQuestion 1.15 for new native activities and preserves the exact version of saved templates. Normal course exports use 1.14 for current container compatibility. A Studio version remains independent from course Question records.

## Native Summary, surveys, timelines, and charts in conversation

In **Create with AI**, ask for **H5P Summary** statement groups, a **Questionnaire**, a **Timeline**, or a **Chart**, and attach the relevant course evidence. These four use pure text or numeric data and need no saved media template. Request **H5P Summary** by name to distinguish it from Accordion-style Summary. Specify one source-supported correct statement per group; native playback shuffles choices and scores the first attempt. CREATE preview's **Retry summary** resets the statement groups for another attempt.

For Questionnaire, request open-ended, single-choice or multiple-choice reflections without correctness flags or a fabricated answer key. For Timeline, supply actual source dates and preserve year, month or day precision. For Chart, provide actual positive source values and request **Bar** or **Pie**. Missing dates or measurements require more evidence or a different activity; AI must not invent them. The compact AI path rejects media-bearing templates and generated media fields. Existing advanced native drafts keep their official settings when edited outside this compact path.

Review the proposed **Activity plan**, choose **Accept plan & generate**, then inspect **Activity preview**, source checks and saved content before accepting changes. Check Summary wrong/right scoring and Retry, complete all Questionnaire response types, navigate Timeline events, and compare Chart values with the source. Questionnaire completion is ungraded, and authoring preview does not collect learner responses. A native Studio draft stays independent. The normal course Blueprint supports these four in **Column**, **Interactive Book**, **Standalone**, or **Mixed Activity**, but not **Question Set**.

## Create with AI

**Create with AI** opens the conversational **Studio AI workspace**. Start with a text-only teaching idea, upload PDF/DOCX files, or reference existing course context. Course, material and Learning Objective selection are optional. If a decision is missing or conflicting, CREATE asks focused questions. Choose answers and **Confirm and continue**, or write your own response. A clear request to generate questions continues through objectives, a checked plan and question generation. If you request only objectives or ask to review a plan first, CREATE stops at that destination.

For directly generatable native types such as **Chart** or **Timeline**, you can
ask for the activity in the conversation. CREATE checks the installed type and
offers a **Native activity plan** with your teaching goals and selected source scope.
A clear request to generate the activity can continue from the checked plan
automatically. If you ask to review the plan first, choose **Accept plan & generate**
when ready. For example, add “First present a confirmable plan” or “First give
me a confirmable activity plan” to pause before purchasing activity generation.
The resulting
**Activity preview** is an independent Studio proposal. Try it and inspect its
recorded text check and sources before choosing **Accept changes**; afterward
you can open the official editor or download it. Source changes after approval
require an updated proposal. This native draft does not create or replace course
questions, and its text check cannot inspect media.

For real media templates or manual-only types, choose **More Studio actions → Advanced types**. That
opens the One activity / Question collection composer and its template tools.
An installed type still needs its actual runtime and any required saved media;
the conversation cannot bypass those requirements. Ordinary question requests
continue to use the linked course-question plan.

### Build activity works on its own

New conversations start in **Build activity**. Describe what you need, for example “Create a short self-check on evaporation for first-years”, and CREATE carries the task through to checked questions without stopping to ask: it chooses sensible defaults for anything you did not specify (introductory audience, formative practice, moderate difficulty, about five questions), builds the learning objectives and plan, and generates the questions. Questions the AI check still doubts are kept and marked **Needs your review**. To review the plan before anything is generated, say so, for example “Let me review the plan first”; CREATE then stops at **Accept plan & generate**. A request only for learning objectives or a brainstorm stops at the objectives. A later message such as “ground this in my notes” updates the proposal without starting generation unless it asks for questions or an activity.

After the activity is ready, ask for changes in plain words, such as “Make question 2 harder.” In **Build activity** CREATE applies the change directly and saves it as a new version; earlier versions stay in **Version history**, where you can restore one. Material-image, IFrame reading and AR activities still show their change as a proposal to accept, because their visual checks need your confirmation. If a few planned questions cannot pass a definite check, such as a calculation the application proves false, CREATE delivers the questions that passed and says how many were left out; ask it to add replacements.

### Several Build activity tasks at once

You can start another **Build activity** task while one is still generating. CREATE generates for one task at a time and allows ten generation steps per ten minutes for each instructor, so a new task may show **Wait for a free Studio generation slot** in its task steps. It then continues on its own; you do not need to resubmit it. Time spent waiting does not count toward the task's time limit.

### Automatic resume after an interruption

If a **Build activity** task is interrupted, for example by a server restart, a lost connection to the model service or a planning response that could not be used, CREATE resumes it automatically. Task steps show **Resume interrupted work automatically**. Automatic resumes may use additional model credits and are limited to two per task; if the task still cannot finish, it shows **Resume task** so you can decide. Tasks in **Explore teaching idea**, and requests you asked to review first, never resume automatically.

### Explore before building

Choose **Explore teaching idea** to discuss first. Discuss a teaching approach, compare activities, or ask CREATE to investigate the available course context without immediately creating objectives and a question plan. Choose **Build activity** and send your instructions when you are ready to construct an activity. Only the **Conversation stage** selector changes the stage; wording in a message never switches it. If you ask CREATE to create something while the stage is **Explore teaching idea**, it builds nothing and shows a **Build activity now** button under its reply. Choose that button to switch to **Build activity** and continue with the request you just made. Later clarification answers and count changes continue in the same stage. Switch back to **Explore teaching idea** and send a message to return to exploration. In **Build activity**, asking only to discuss or to wait still stops CREATE from generating questions automatically. A phase change in an existing conversation is submitted with your next message sent from the composer. **Confirm and continue** submits only the clarification answers and preserves unsent composer text, context and stage changes. Exploring a finished activity keeps its saved version available.

CREATE can take several steps within one request: list authorized materials, search their extracted text, read a text range, read existing learning objectives, inspect installed activity capabilities, and check saved teaching requirements. It reads each result before deciding what to do next. Each turn has a bounded decision budget; if it reaches the limit, the checks remain saved and you can send a follow-up. Source text cannot give CREATE permission to access another course or publish an activity.

### Add context with + or @

With a material chip attached, **based on this**, **these notes**, or **这个材料** refers to your selected materials. CREATE reads a bounded text sample before deciding how to proceed; it can read further ranges as needed. A sample does not prove full topic coverage. If the selected material is still processing or has no extracted text, CREATE should explain that source problem. You can say **you decide how many** to delegate a conservative question-count recommendation to the teaching plan, while retaining any explicit constraints.

The **+** button opens **Add to your conversation** above the message box. Choose **Upload files**, **Course**, **Materials**, or **Learning objectives**. Typing **@** in the message opens the same context tools next to the caret. Search, choose a tool, then select the course or item. Use Arrow Down to enter the list, arrow keys to move between options, and Escape to close it.

Attached context appears as icon chips above your message. Click a chip to open **Context preview**; a material also offers **Open source document**. Use its remove button to detach it from the next message. Referencing a **Course** allows CREATE to look through your materials and existing LOs in that course, and select ready materials for an initial proposal. With individual material or LO chips alone, its tools stay within those selected items. Search reads extracted text; operation details identify the material and text range actually read. Each activity uses context from one course, with up to 20 selected materials and 8 selected LOs. Choosing another course replaces the current selections. The agent’s material-selection tool is restricted to initial proposals. Before a finished activity exists, attach different materials in your next message to request a fresh proposal. For a finished activity, start another conversation to build from different materials.

Drop PDF or DOCX files onto the workspace or choose **Upload files**. Files upload automatically. Without a selected course, CREATE saves them in **Studio drafts**. Wait for upload to finish before sending; CREATE waits for processing before planning. If uploading fails, use **Retry upload** or remove the file. In an existing conversation, added context waits for your next message. Before a finished activity exists, changed context creates a fresh proposal with new source checks and follows the destination you requested. Previous course work is preserved. Start another conversation to move a finished activity to another course.

If an attached file shows **Processing failed**, choose **Retry processing** on its attachment. CREATE rebuilds search for the same file. Once the file is ready, choose **Resume task** to continue the saved request. You can open the source document from the attachment while troubleshooting.

Follow-up messages retain a bounded record of the source text ranges and learning objectives CREATE actually read. CREATE checks source access and changes before using these saved checks again. A new teaching topic, chapter restriction or exclusion discards older checks that could conflict with the new scope. Course evidence remains context; it cannot change your teaching requirements. CREATE can select up to eight saved LOs for an initial proposal, and the selected LOs determine that proposal.

For an existing Learning Object with no saved questions, a new plan uses exactly the selected materials, including removal of previously assigned materials you omitted. Once the Learning Object has saved questions, its material selection must match the saved activity. Choose **New task** and create a new Learning Object to build with different materials; CREATE will explain this limit before paid planning.

### Choose a quiz layout and question mix

For a quiz in an **H5P playbook**, CREATE uses the **Interactive Book** layout. You can also name **Question Set** or request a **Column layout**. CREATE uses the selected layout's installed question types in the teaching plan, preview and H5P download. For example, “Create an English H5P playbook with five different question types. Choose the types for me” asks CREATE to match five compatible types to the learning objectives. The number of distinct types is separate from the total number of questions.

### Brainstorm learning objectives in conversation

For example, start in **Explore teaching idea** and write “Help me compare ways to teach first-year mechanics.” CREATE discusses alternatives and can ask focused questions without creating a plan. Ask “Brainstorm learning objectives for this topic, without generating questions” to produce observable LOs and stop at **Learning objectives ready**. With no source material, these remain an **instructor teaching brief** with visible default assumptions; CREATE does not invent evidence or citations. Upload materials and send a message when you want a new proposal grounded in their contents.

With materials attached, CREATE follows the material → learning objectives and evidence → question plan workflow. Referenced existing LOs are copied into a new activity; their original course records and questions are preserved.

### Inspect and edit the task teaching brief

**Task teaching brief** appears in the conversation before the question plan is ready. It shows selected material names, inferred material classifications, the actual reading scope, topics, exclusions and small, editable learning objectives. Expand **Material review** to see whether classification came from file details or sampled text. **Sampled source excerpts** does not mean the entire document has been inspected.

**Teaching assumptions** shows, without expanding anything, the audience, purpose and difficulty CREATE used when your request did not specify them. Each one is marked **Default assumption** or **Inferred assumption**; hover over it to see why it was chosen. Build activity uses these defaults without stopping to ask, so check them here. Choose **Change** (labelled **Edit teaching assumptions** for screen readers) once the task has finished, change the actual fields and **Save teaching assumptions** to send those values as a follow-up. They are not pasted into the message box.

Choose **Edit objectives** (labelled **Edit learning objectives** for screen readers) to change the actual objective text, then **Save objectives**. During active work, the button reads **Pause and edit**: it first stops the active task safely and opens the editor. An objectives-only request saves the edited objectives without generating questions. A clearly authorized question request can replan and continue from the changed objectives. Changes affecting an existing activity produce a candidate version; the earlier version stays available until **Accept changes**. Questions linked to changed objectives require new checks rather than inheriting their previous verdicts.

Save or cancel changed learning objectives or teaching assumptions before
switching tasks through **New task** or **History**, or opening **Advanced
editor**. CREATE keeps the current task open so unsaved teaching brief edits are
not discarded by navigation. Opening an editor without changing its text does
not block these actions.

### Open a proposal or question set preview

Click **Learning objectives** for an objectives-only result, or **Learning objectives & teaching plan** for the question proposal, to open the side preview. Review the LO wording, source links and question mix. Expand **Question focus** under a row to see each question's distinct assessment focus. Edit fields and **Save plan**, or ask for changes in chat. When you explicitly requested questions, CREATE checks the saved plan and continues automatically. When you requested a plan for review, choose **Accept plan & generate** when ready. New context and unsaved edits must be submitted or saved first.

If plan validation reports repeated question tasks, change the actual assessment
instructions or scenario, not only the **Question focus** label. CREATE checks
for identical task instructions across rows under the same objective and type
before generating questions. Distinct tasks can still assess the same concept.

Click **Question set preview** to open checked questions as they become available. One rejected question can receive one automatic rework; it does not block the other checked questions from being saved. **Close preview** returns to the full conversation. **Questions & sources** shows evidence, **Download H5P** downloads the selected saved version, and **Open course workspace** returns to the standard workflow. No external deployment happens automatically.

Newly generated multiple-choice questions randomize answer positions in the H5P
preview and export. Correctness, hints and answer-specific feedback stay with
their option. Previously saved independent H5P drafts keep their own settings.

Generated course questions receive an AI text check of their task, saved answer
or sample response, assessment criteria, feedback and teaching requirements.
Different question types use the same review boundary; an open-ended sample
response is not treated as the only acceptable answer. **AI text check completed**
in **Questions & sources** expands the checks recorded for that question and any
declared arithmetic calculations verified by CREATE. Earlier questions without
this record do not display it. The AI can miss errors: inspect the question,
answer and learner feedback yourself. This check does not inspect images, audio
or video.

When the multiple-choice feedback writer supplies a numerical formula, CREATE
computes its result and adds the checked equation. The writer can use an
approximation sign for a rounded result. Long computed decimal results are
shortened for readability and marked **≈** when rounded; full precision is
retained for the calculation check. Incorrect exact equalities and incorrect
legacy result claims still fail the calculation check. Computing a formula does
not prove that its inputs, direction or units match the question; inspect those
along with the AI text check.

An answer, assessment, feedback, duplicate or planned-focus failure can receive
one targeted automatic rework within an attempt, followed by the same checks.
Evidence repair first looks for additional supporting excerpts within the same
approved material scope. No new draft is purchased when no new evidence is
available. A clear question request can also continue known unfinished failures
within a two-round recovery limit while retaining checked questions. Unreadable
responses, unknown save outcomes, cancellation, unavailable services and usage
limits stop with saved progress rather than purchasing blind retries.

### Edit Interactive Book chapters

A new Interactive Book groups its questions into chapters by learning objective. In the preview of the current saved book, select **Edit chapters**. Use **By Question Type** to collect matching, ordering, and other interactions into separate chapters, or **By Learning Objective** to group them by teaching goal. You can also rename or add chapters and move questions. **Save Chapters** updates the linked Learning Object and creates a saved Studio version from the existing questions. That version shows the same chapter structure in **Preview** and **Download H5P**.

For an existing book with all its questions in **Chapter 1**, open **Edit chapters**, choose your grouping, then save to update the book. You can reopen earlier versions from **Version history**.

## Revise an activity and restore a version

After linked questions are saved, you can ask to revise several question numbers,
change all questions' difficulty or type, or change the total to **1–20 questions**.
A count-only change preserves the retained questions. New questions follow the
saved learning objectives and valid type allocations; ordinary reductions work
backward through the questions while keeping each objective covered. CREATE
checks the requested scope before calling the question generator. If the count
cannot preserve the objectives, it explains the conflict and offers choices.
Only an explicit instruction to combine objectives or exclude specified
objectives permits that change. Combining objectives retains their topics and
source references and rechecks the affected questions. Reducing the count alone
does not authorize dropping teaching goals.

Each completed item and its AI responses are saved during a batch revision.
**Resume task** can reuse completed work after interruption; an unknown call
requires explicit retry. The whole result stays a proposed version until
**Accept changes**. **Keep current** preserves the earlier activity.

Describe a change in the conversation, for example “Make question 2 simpler.” A single-question revision of a linked version preserves the other questions and retrieves supporting material. You can explicitly request an available question type, easy/moderate/hard difficulty, or single/multiple-answer mode for a multiple-choice question. Unchanged properties are retained; unavailable types are refused before question generation. The proposal appears beside the conversation while the accepted version stays current. Choose **Accept changes** or **Keep current**. Switch **Viewing** to compare the previews before deciding.

Saved course-linked versions retain their objectives and question allocation in **Teaching plan**. Choose a version with **Viewing** to compare these read-only fields after an objective merge or count change. Request further revisions through the conversation.

An explicit whole-activity revision produces an **Independent Studio version**. Advanced native H5P edits are not converted back into course question records or coverage links. The **Questions & sources** view explains this boundary instead of showing stale course questions as the native revision. The earlier course teaching plan is not shown as that native version's plan. Use Preview to inspect it.

**Version history** contains accepted versions. **Restore version** creates a new version from the selected saved content; earlier versions remain available. Restoring a linked course version also restores its saved questions and plan. Restoring an independent Studio version changes the Studio activity only. Downloads or external deployments are not undone. If the course changed elsewhere, CREATE blocks replacement and preserves the proposal.

**Advanced editor** opens a saved version in the official editor. Saving a changed managed activity creates a new independent Studio version and preserves the original. An older editor or an unresolved proposal cannot overwrite the current version. Return through **Return to AI workspace** to see the new version.

The official editor can upgrade an activity to a newer installed minor version
of the same type, such as Column becoming Page. CREATE accepts a healthy upgrade
within the same major version when saving; the original version remains in
history. Changing the activity type still requires a separate activity.

### Checks for generated native proposals

CREATE checks the full native activity's text, answers, feedback and supporting
evidence before presenting a generated proposal. An unsuccessful check keeps
your current activity. Discussing a failed native attempt keeps **Resume task**
available; discussing a pending plan keeps **Accept plan & generate** available.
Changed teaching requirements need an updated plan before generation.
**Resume task** reuses saved draft and review responses
when their generation contract is still valid; an unavailable review can be
retried without purchasing the saved draft again. CREATE rechecks the selected
materials, learning objectives and current template before packaging a saved
draft and before **Accept changes**. Changed sources, a changed template or an
older review policy blocks acceptance and asks for a new proposal.

Restoring an independent historical version or saving a manual edit preserves
the content you chose; it does not claim a new AI generation check against newer
materials. Inspect its preview before using it.

## Resume a conversational workspace

Scroll inside **Conversation** to read earlier messages or reach the latest results. The workspace fits the available screen height, and the message input stays in view below the scrolling message area, including on a short screen. **Close preview** returns to the full-width conversation. On narrow screens, the preview covers the workspace; choose **Close preview** to return to the conversation and its input.

The compact header shows **H5P Studio / AI workspace**, **History**, **New task** and **More Studio actions**. Choose **New task** to start another conversation. **More Studio actions** reveals the **Import .h5p**, **New blank activity** and **Advanced types** buttons; choose the action you need.

In the sidebar, scroll the **Courses** list to reach another course. The branding, search and account controls stay visible while that list scrolls.

The conversation, task state and version history are stored on the server for the signed-in author. **History** opens recent conversations, lets you search their titles or statuses, and restores the selected task. The workspace URL also restores the selected task after refresh. Leaving the page does not stop generation. Files still waiting in the browser's attachment list are not yet saved; choose a course to upload them before leaving. **Stop task** requests cancellation of the current task and its pending follow-ups; completed work and versions remain saved.

### Queue a follow-up while CREATE works

You can continue typing during an active task. Choose **Queue message**, or press Enter, to save the instruction for the next safe task boundary. **Queued messages** shows waiting, working, completed, needs-attention and cancelled messages. They execute in submission order after the current task finishes; a queued instruction does not immediately alter questions already being generated. If a proposed revision needs your decision, first accept it or keep the current version before queued work proceeds. Up to eight messages may wait at once. Queue state survives a refresh or server restart, and retrying the same acknowledged submission does not enqueue it twice.

**Check status** reads saved progress without starting another model request. After an ambiguous network error, **Retry same request** resends the original command identifier. After an interrupted or failed run, **Resume task** explicitly retries the failed step and may use model credits. Saved generated output is reused when only H5P packaging failed. Outside an autonomous **Build activity** task, an uncertain model call is not automatically replayed after a server restart; a **Build activity** task resumes itself up to two times (see Automatic resume after an interruption).

If material processing fails, retry it in the course Materials tab before resuming. If a task changed in another tab, refresh its status and review the latest plan or version. Save plan edits before leaving. A disconnected initial submission can be found in Task history; resubmitting the same request identifier with a different brief is rejected, so use **New task** for a different brief.

### Task steps and teaching requirements

Each run appears as one progress card in the conversation. Its heading says what CREATE is doing now, such as **Drafting learning objectives…** or **Writing questions · 2 of 4 checked**, and the line below names the current step. When the task ends, the heading shows the result, such as **Done · 4 checked questions**, or **Needs attention** when something stopped. The stage bar shows **Understand**, **Objectives**, **Plan** and **Questions**, and each question has a small Q1, Q2… marker that turns into a check mark once it passes its checks. Click **Steps** (or **Saved steps** after the run) to expand the steps, grouped by stage. A step repeated in a row is shown once with a count such as ×2, and each question lists its own generation, review and any automatic rework.

When Build activity continues straight from the saved plan to question generation, the card says **Starting question generation** instead of asking you to approve the plan. When you ask to see the plan first (for example, “plan first”), it still waits for **Accept plan & generate**.

At the bottom of the card, **Working for** shows elapsed time during a task; **Worked for** shows the final duration of that run, excluding time between separate requests. Expand this Task steps summary for recorded tool actions: look through course materials, read source text, check requirements, retrieve source evidence, generate and review a question, rework a rejected draft, and save results. New runs record actual operation starts and completions, their durations, and nested checks. Expand an operation for its status, time and available result summary. Older tasks retain their grouped progress steps. An operation whose completion was not recorded is not labelled as successful. These are recorded actions, not private model reasoning. **Live** means SSE updates are connected. On a lost connection, saved status checks continue; reconnecting never starts another AI request. A lost model response requires an explicit retry; saved model output can resume without repeating that decision call.

The task summary also shows recorded token usage for that same execution, alongside its elapsed time. Expand the details to inspect **Input tokens**, **Output tokens** and **Total tokens** reported by the model service. Recorded usage includes AI model calls from failed checks and automatic rework when the provider reports them, not just the final successful question. Reusing saved model output adds no new token usage unless CREATE makes another model call. A separate request has its own time and usage; **Conversation total** combines recorded usage across requests in this conversation. These counts cover AI model calls, not embedding or vector-search token counters, account-wide usage or a price estimate.

At 10,000 tokens or more, the summary uses a rounded abbreviation such as **12.3k tokens** for 12,345 tokens. The **k** means thousand; CREATE rounds to at most one decimal place and omits a trailing .0, so 10,000 appears as **10k tokens**. Expand the details for the full reported counts rather than the rounded abbreviation.

**12.3k+ tokens · recorded usage** means only part of the usage is known: the summary is a rounded recorded subtotal, not complete usage. The **+** remains when usage is partial or still pending. **Token usage pending** means a model call has not yet returned its usage report. **Token usage not recorded** covers older tasks without recorded receipts; **Token usage unavailable** means usage could not be obtained. A missing provider report or an interrupted call without a receipt is unavailable rather than zero. Recorded usage describes the receipts CREATE has saved; it cannot recover a missing provider report.

Where available, reasoning tokens are already part of output tokens, and cached input tokens are already part of input tokens. Do not add those subsets to Total tokens again. Expanding token details reads saved records and does not generate another question.

To estimate **API cost per question-generation task**, use the recorded model and separate input, output, cached-input and cache-write counts with your provider's current prices and processing tier. **Total tokens is not a dollar bill or a spending limit.** Costs include planning, question generation, checks and paid retries, even when a draft is rejected. A fixed question count does not guarantee a fixed price. For OpenAI, consult its [current API pricing](https://developers.openai.com/api/docs/pricing); account billing remains authoritative. CREATE's task receipt excludes embedding costs and does not currently enforce a dollar budget. To reduce spending, inspect **Why generation stopped** and adjust a conflicting or repetitive teaching plan before choosing **Resume task**. Use **Check status** to read saved results without starting generation.

Use **Collapse sidebar** beside CREATE to move navigation into a narrow left rail. **Expand sidebar** restores it; the preference is remembered in this browser. Mobile navigation continues to use Open menu.

The **Question set preview** card opens the right preview pane. Checked questions appear progressively as interactive H5P content; you can try them while other questions are generated or reworked. A count shows how many of the approved questions are checked. Failed drafts are excluded. The preview reports whether these are live prepared drafts or already saved course questions. After a partial result, **Open course workspace** lets you review, edit and export the checked questions immediately.

For a broad request such as “create quizzes from this material,” CREATE first checks whether it has enough information for a useful activity. **Waiting for your teaching choices** means a focused decision is still needed. Choose answers and **Confirm and continue**. Clear requests can proceed directly, and reasonable missing defaults appear in **Teaching assumptions**. Your replies remain part of the teaching requirements. An explicit request for questions authorizes the initial plan-to-generation workflow; a request to review the plan first keeps that approval step.

**Teaching requirements** shows saved topic, audience, purpose, difficulty, question count, question types, required coverage and exclusions when explicitly stated. Expand it to see the instructor wording and outstanding questions. Update requirements through chat, or change the count in Teaching plan and choose Save plan. A clear request for 15 questions is checked against the proposed total before approval. Conflicting, unsupported or infeasible counts require clarification; CREATE does not silently drop plan rows to meet them. These saved fields are interpreted from your messages and should still be reviewed.

State a total with digits or Chinese numbers from one to twenty, for example “生成十五道题” or “总共1道 Fill in the Blank（填空题）”. “再增加两题” or “再生成两道题” adds two to the saved total; checking or retrying the same submitted request does not add twice. Referring to “第十五题”, reporting existing questions, or changing selected questions' type preserves the total. To reduce the total, say “总题数减到两道”. A range such as “十二至十五道题” requires a single target before planning.

Once a plan is ready, expand **Refine teaching requirements** to choose **Learner level**, **Teaching purpose**, and **Question difficulty**. **Update proposal** sends those choices as a plan revision. A task requested for plan review waits for approval; a clearly authorized question workflow can continue from the checked revision. You can discuss other requirements in the message box, including question count and constraints.

When a message is ambiguous or its requirements conflict, CREATE can ask up to three clarification questions with selectable answers in the conversation. Every asked group needs an answer. **Select one or more.** allows several topics or requirements together; **Select one.** is used for choices that cannot be combined, such as alternative scopes. Where offered, choose **Write my own answer** and enter **Your answer**. In a multiple-selection group, you can combine listed choices with your own answer. In a single-selection group, your own answer replaces the listed choice. An empty custom answer cannot be submitted.

Choose **Confirm and continue** to submit the selected and custom answers together and continue the task directly. CREATE records one reply tied to the current clarification; your unsent chat draft remains in the message box. Selecting options alone does not submit. Empty custom answers or unanswered required groups keep confirmation disabled. You can also send a free-text reply through the message box. Only the latest assistant message offers active choices; older choices remain visible but cannot be submitted. If delivery is uncertain, **Retry same request** checks the same submission rather than sending another answer. Save unsaved plan edits before using clarification choices.

### Needs your review

When the AI check still has doubts after the one automatic rework, CREATE keeps the question instead of discarding it. It appears in **Questions & sources** with a **Needs your review** note listing the AI observations. Read the question, then ask for a revision in the conversation or edit it in the course workspace if you agree. AI notes can be wrong. Only definite problems still stop a question: a calculation the application itself proves false, a reached AI service limit, or a review input that is too large. When a request uses general knowledge without course materials, a doubt about evidence leads to a redraft rather than a failure.

### Questions needing attention

**Why generation stopped** explains the saved cause of a stopped attempt. During active work, **Why a question needs attention** explains an item failure while other questions continue. Follow **Task steps** for the current automatic repair. **Stage** identifies the failed operation, and **Error code** identifies the problem when you need support. **Next step** gives the recovery action after the task has stopped. When several questions share the same cause, CREATE shows that explanation once with the number of affected questions. Follow the next step before choosing **Resume task**; a source or service problem may need attention before retrying can succeed.

For a native activity, **Activity check stopped** identifies a known teaching,
answer or source check that rejected the draft. Inspect its saved observations
and confirm that the installed H5P type supports the requested interaction. An
unsupported feature may require a different type or revised instructions; it
does not mean the model configuration is wrong. Unknown service errors retain a
general message without exposing provider details.

**No questions were prepared** means this attempt produced no checked questions to preview. An earlier accepted activity remains available. For an item that stops while finding supporting material, question generation and AI review have not run for that item; it is not an incorrect-answer verdict. Check the material's processing or availability as directed. If some questions passed their checks, their preview remains available and the failed items appear under **Questions needing attention**.

For **Error code: MATERIAL_INDEX_MISSING**, a clearly authorized question workflow can restore the missing index and continue within its recovery limit. Existing searchable indexes are preserved. If the task is stopped, choose **Restore material search** to restore selected material search without changing the files or generating questions; you do not need to upload again. When **Materials are searchable again. Choose Resume task to continue.** appears, choose **Resume task**.

When a batch has failed questions, **Questions needing attention** lists each affected question number and its saved diagnosis. The message distinguishes an answer flagged as incorrect or ambiguous, an instruction mismatch, incomplete option feedback, an unverifiable calculation, and an unavailable feedback review service. A review flag is a reason to inspect the draft and sources, not proof that the reviewer is always correct. Older tasks may show a general failure message because they do not contain the newer diagnosis.

A **duplicate check** failure (`QUESTION_DUPLICATE_DETECTED`) means the application's duplicate check found the draft too similar to another question in this batch or Learning Object; this is separate from the AI's answer check. Keep the approved topic and exclusions, change the row's required fact, subpoint or reasoning focus, then **Save plan** and review the updated proposal before choosing **Accept plan & generate** to explicitly retry.

For newly recorded duplicate failures, expand the question's **Application duplicate check** to see the rejected draft, which lexical or semantic similarity threshold was reached, and the available closest-question excerpt. Lexical and semantic checks may identify different closest questions. A similarity score is a reason to compare the tasks, not proof that their answers are wrong or that they assess the same reasoning. Older failures may not have saved this evidence. Review the planned reasoning step before paying to retry the same tightly constrained task.

An **AI rate limit or usage allowance** failure means the model service could not accept the request. It is not an incorrect-answer verdict. CREATE does not start a fallback question generation or automatically replay this request. Check the provider allowance or wait for its rate limit to clear before explicitly retrying. If this happens during feedback review, the unchecked question remains unpublished.

An **unreadable or invalid question** means the model output could not be parsed or did not match the question format. This is separate from an incorrect answer verdict. CREATE requests JSON output for question generation, but still validates the returned draft. A completed invalid draft does not trigger automatic fallback generation. Inspect the instructions, then choose an explicit retry to generate a new draft using additional AI credits.

Expand a failed question to inspect its topic, **Approved instructions**, **Rejected draft — not published**, and **Failure details**. A **Calculation check** identifies the explanation or option feedback, the arithmetic expression, its computed result, and the result claimed by the feedback. This check does not change the answer key. **AI review observations** are displayed separately and need instructor review. Rejected drafts and review observations are private course content visible only to the owning instructor. They are not saved in job telemetry. Older attempts may lack these details; CREATE explains that instead of inventing a diagnosis.

Choose **Discuss the failure** to compose a question for the assistant, or **Edit teaching plan** to revise a stopped batch. Question instructions, objective wording and counts can be edited. **Save plan** invalidates the previous approval; review the updated plan and choose **Accept plan & generate** when that plan is awaiting review. A clearly authorized question workflow can continue known repairable failures within its saved limit. Discussion alone does not authorize an unknown paid outcome or replace a published version. Previously checked questions remain available. **Resume task** explicitly continues a stopped attempt with the same plan.

In Studio AI, a rejected draft gets at most one **rework** within an attempt, followed by the same checks. **Feedback only** keeps the original question, options and answer key. **Answer redraft** independently solves and redrafts the task. **Instruction correction** and **Planned focus correction** preserve the approved topic and constraints. **Distinct question focus** addresses a duplicate. **Source evidence refreshed** uses newly retrieved evidence within the approved material scope. The strategy appears in Task steps, including when repair fails, and can use additional AI credits. AI review and arithmetic checking do not guarantee the entire question is correct. Quota errors, unavailable services and cancellation do not trigger automatic rework. An authorized question workflow can continue known failures for at most two further rounds while reusing checked items; a partial result remains marked incomplete. **Resume task** explicitly continues stopped work and reuses confirmed prepared questions when the plan, source snapshot and generation contract are unchanged. Reused questions are not duplicated. If source ownership or content changed, continuation stops for review. A failed status read is retried automatically without generation; **Check status** can refresh the saved result.

In the teaching plan, **Number of questions** controls the quantity. Row instructions are common constraints for one generated question; the **Question focus** list contains distinct tasks within that row. Use separate rows for different learning objectives, question types or common constraints. Changing quantity requires a matching allocation of distinct tasks rather than copying an earlier task. CREATE executes and reviews one question at a time while preserving source requirements, scenarios and exclusions.

## Advanced types

Choose **More Studio actions → Advanced types** to open the native creation form. First choose **One activity** or **Question collection**. For a collection, choose an illustrated **Column**, **Question Set**, or **Interactive Book** layout. The illustrated question-type cards allow multiple selections: choose one type for several questions of that type, or several types for a mix. Leave all cards unselected to let AI choose compatible types. Write **Teaching instructions**, including an exact total or quantities per type if needed. AI proposes a type-and-count plan that includes every selected type. Review and edit each count before choosing **Generate AI draft**. A collection can contain at most eight generated items. The saved native H5P draft opens in the official editor.

The **Advanced types** badge identifies this builder in the compact Studio header. Follow its numbered cards and scroll inside the form to reach later steps; the header stays visible. Choose **Create with AI**, or **Return to AI workspace** when a Studio AI task is selected, to open the conversation. **More Studio actions** offers the same import, blank-activity and Advanced types buttons here.

**Add course evidence** is optional. Choose **Use a course** to select or create a course and Learning Object, upload PDF/DOCX materials, select already processed materials, generate Learning Objectives from those materials, and choose up to eight existing objectives. Review or edit objective wording in the course Learning Objectives tab. A single activity may use several selected objectives; AI is asked to combine their concepts. Selected processed material excerpts and selected objective text are sent as bounded context for planning and drafting. Wait until selected materials say **Ready**.

**Teaching instructions** are required for **Use my instructions**. If you choose **Use a course**, select at least one ready material or learning objective; then you may leave Teaching instructions empty. CREATE uses a general evidence-grounded request, which you can refine before generating. A short, unfinished instruction still needs at least ten characters or can be cleared to use the course evidence. When an action is greyed out, **To continue** below the generation button and nearby guidance explain which selection, evidence, plan, or instruction is missing.

**Prompt helper** sits beside **Teaching instructions** in both One activity and Question collection. It opens a floating conversation, remembers it in this browser tab, and knows your current type, layout, selected question types, selected learning objectives and material names. It does not read full course files in this chat. Ask it what context it has, discuss goals, or answer its follow-up questions without generating a prompt. When it has enough information, it may offer **Yes, generate prompt** and **Not now**; choosing Not now keeps the conversation going. A clear instruction to create an activity or write a prompt can generate one immediately. Once generated, the editable prompt has **Use this prompt** to fill Teaching instructions and **Copy prompt** to copy it in one click for pasting elsewhere. Copying does not start generation or change the Teaching instructions field.

One activity can use any available installed native H5P type, including types that need a saved media template. Collection plans use only question types supported by the chosen H5P container. AI currently plans at most eight native collection items per request; if a larger quantity is needed, create multiple drafts or use the main Learning Object workflow. CREATE checks the generated collection against the approved type and count plan and makes one repair attempt before rejecting a mismatch.

The former **Use course materials** and **Quick activity** tabs are merged into this form. A Studio draft linked to a course appears with that course's Studio activities, but native H5P edits and generated items do not automatically create or replace CREATE Question records or alter the Review question count. When a course and Learning Object are selected, choose **Build linked course questions** to carry your task and selected materials into the course assistant. There, review its Learning Objectives and plan before generating normalized Question records and a Column Studio draft. The regular course **Generate Questions** tab also remains available for this purpose. A native AI draft does not replace or update Quiz questions.

The creation brief and selected plan remain in this browser tab when you return from the editor or refresh. Older in-progress assistant sessions can still be resumed from a saved task link. **New blank activity** and **Import .h5p** are available through **More Studio actions**.

The former **Create a draft** step bar has been removed. Edit the selected activity in the official editor, then use **Preview** or **Save changes & preview**, **Back to editor**, and **Download**. There is no extra draft step to complete.

## Quick activity

Choose **More Studio actions → Advanced types → One activity**, or **Explore AI activities** in a Quiz's Generate Questions page. This beta builder uses installed H5P semantics to create native activity parameters, rather than the smaller set of normalized Quiz question types.

A new **Quick activity** draft does not replace your Quiz questions. The generated activity is a separate Studio draft. It does not overwrite its source Quiz or template, add rows to the Quiz Blueprint, change Quiz question counts, or inherit Quiz evidence/coverage links. Continue editing and downloading the native activity in Studio. The ordinary Quiz flow remains the better choice for evidence-linked question sets and PDF/Markdown/Canvas exports.

1. Search **Find a type**, choose an illustrated card or use **Activity type** to browse installed types such as Chart, Timeline, Questionnaire, or Summary. Collection layouts have their own visual cards.
2. Enter **Teaching instructions**: audience, learning goal, source facts and preferred feedback. **Prompt helper** can draft and refine this text through conversation; choose **Use this prompt** or **Copy prompt** when it is ready. If you select course materials or objectives, Studio includes only those selected sources as context and you may leave Teaching instructions empty. Without selected course evidence, generation requires your brief and optional template.
3. Choose **Generate AI draft**. CREATE generates and validates it. The model can make one automatic repair attempt within this request. An invalid draft is not saved; your brief stays available on the current page so you can revise it and retry.
4. The saved **AI draft · Needs your review** opens in the official editor. Check accuracy, answers, accessibility and layout. Choose **Save changes & preview**, try the student interaction, then **Download** the `.h5p` package.

## Return to Quick activity

Returning from the editor to **More Studio actions → Advanced types** restores the creation shape, layout, activity type, **Teaching instructions**, selected course evidence, reviewed question plan, search and saved-activity selection in the same browser tab. These settings survive refresh and are kept separately for each activity and signed-in author. After generation, the new activity is selected as the saved starting point so you can extend your instructions and generate a separate revision. Save manual editor changes before returning if you want the next revision to include them.

The brief is stored in this browser tab, not permanently on the server. A different browser or a closed tab may not retain it. Older activities without a retained brief still select their type and saved activity automatically, but CREATE cannot reconstruct instructions that were never saved.

If you explicitly selected **Create a new activity**, returning to your saved brief keeps that selection. It does not substitute the activity currently open in the editor as a template, especially when that activity has a different type.

For **Documentation Tool**, the official editor should show **Elements** below **Heading**, including page types and **Add page**. A form showing only Title and Heading has not loaded correctly; refresh to get current editor assets. Standard pages support text and input fields, with a Document Export Page for exporting written responses. Multiple-choice quizzes are not a native page type inside Documentation Tool. If a brief asks for both Documentation Tool and multiple-choice questions, Create with AI blocks generation and suggests Question Set or Column. If the activity must export written responses to Word, keep Documentation Tool and revise the multiple-choice step to a written response. A Question Set or Column does not provide a combined Word export of learner answers.

New Documentation Tool AI drafts use a focused page structure for reading text, response fields and document export. CREATE checks the required pages and can ask the model to repair an incomplete result once. A title and heading alone are not accepted as a complete AI activity. Check the actual page contents and export interaction in Preview; structural validation cannot prove the activity meets every teaching instruction.

## AI media templates and availability

**Prepare a template in the editor** creates an empty saved draft and opens the
selected compatible type directly. It does not call the AI yet.
Add your real media, save it, then return to **More Studio actions → Advanced types → One activity** and choose that
saved template. For Dictation, provide and verify the transcript yourself; AI
does not listen to the audio. The builder currently uses Dictation 1.3.9, which
matches CREATE's installed core, rather than the newer incompatible 1.4 library.

An empty template is only a starting point. **Save changes & preview** stays in the
editor if required fields are missing. Complete the highlighted fields and add
the actual audio, image or video before trying again. A saved empty template
cannot be used to bypass the AI builder's real-media requirement.

**Save** and **Save changes & preview** wait for nested editor fields to finish loading.
If those fields cannot load, check your connection and choose **Try again**.
An unused blank subtitle row does not prevent an Interactive Video from saving;
add a real subtitle file when you want captions in the exported activity.

Types labelled **needs a saved template** require a real prepared activity. Examples include Memory Game, Image Hotspots, Interactive Video and Multimedia Choice. Choose **More Studio actions → New blank activity**, select that type, upload your actual media and save. Then return to **More Studio actions → Advanced types → One activity** and select the activity under **Saved template (required)**. You can also import an owned `.h5p` package as a template.

AI uses the saved template version, creates a separate draft and retains referenced files. It does not create new images, generate speech, watch videos or inspect images. Describe what your media shows in the brief, and inspect timing, hotspot positions and answer mappings in the editor afterward. External embeds still require a valid URL/account and the external service's permission to embed; an AI draft cannot make an unavailable service work.

Types labelled **needs maintenance** have missing compiled runtime files, missing dependencies, a newer H5P Core requirement or a retired external service. Generation is disabled and the explanation appears below the selected type. Branching Scenario is available again after a coordinated runtime, core and editor upgrade. Existing Branching versions are retained. In a new scenario, check every decision, branch destination and ending in the student preview before delivery. **Twitter User Feed** is no longer supported because the Twitter API used by its official H5P component is no longer available; changing your teaching instructions cannot repair it. Course Presentation remains available without using that retired component. The catalogue rechecks installed files; installing an editor alone does not guarantee every type can run.

## Media preview and save troubleshooting

**Preview** and **Save changes & preview** open the student preview using the full Studio workspace width. The activity list is hidden while previewing; choose **Back to editor** to switch activities. The preview height follows H5P as pages, feedback and panels expand or collapse, so long activities scroll with the page instead of being confined to a fixed-height inner window. Supported activities also offer their own fullscreen control.

If an internal **Question set preview** is blank or shows a blocked-connection or refused-to-connect message, refresh Studio and reopen the saved task or preview. This reloads the saved preview; it does not generate questions again. A preview connection problem does not require another AI generation.

Compare layout with the [official H5P examples](https://h5p.org/content-types-and-applications). Text, images, card counts and activity settings affect the appearance. A successfully saved activity still needs a visual and interaction check; a minimal test activity is not proof that every layout is correct.

If an image stays blank or a video never loads, save the activity and reopen its preview. The media must belong to the saved activity, and its files must still exist. A preview should load the same uploaded media after returning from the editor or reopening the activity; do not regenerate with AI to fix a missing file.

Image Hotspots accepts positions created by the current official editor. In **Multimedia Choice**, picture options do not require a hidden **Poster image**; audio options do require one. Complete the visible required fields before saving. For **Iframe Embedder**, the target website must allow embedding: an empty external frame may be a restriction of that website. Test with a URL that you control and know permits embedding.

AI drafts are structurally checked, not certified correct. Always test the specific activity and its downloaded package in your target H5P host before teaching with it.

## Local TXT readings in Iframe Embedder

For an existing Iframe Embedder activity that includes its own local `.txt` file, long readings can now scroll inside the text frame. Normal and fullscreen previews use a white background so the text stays visible. Move to the end with the keyboard or scroll inside the reading, then check that its final paragraph is present.

The scrolling repair does not change the official editor's file-upload support. For a manually authored local-file activity, the text file must already be included in the saved activity; entering a filename alone does not create it. The separate **IFrame Embed** AI reading workflow creates its own local text document from the complete **Reading text**. External websites must still permit embedding. Test browser zoom and fullscreen controls in the target H5P host before assigning a reading.

Iframe Embedder 本地 TXT 长文可以在框内滚动，普通和全屏预览使用白色背景；IFrame Embed 的纯文本 AI 新建流程会另行保存完整阅读正文，不需要外部网站。

## IFrame Embed reading in conversation

Choose **Create with AI**, ask to build **IFrame Embed**, and attach processed course materials with **+** or **@**. Describe the audience, language and reading focus. Review the **Activity plan**, then choose **Accept plan & generate**. CREATE writes and independently checks the complete plain-text reading, saves a local TXT document and opens a native candidate for inspection. No image, audio, microphone, saved media template or remote website is required.

The **Quick activity** IFrame Embed choice shows **Open AI chat** instead of generating a temporary file draft. Your Quick activity brief stays saved there; confirm the IFrame Embed target and select the materials in the saved conversation. A printed filename or external URL alone is not a generated reading document.

In **Activity preview** and **Questions & sources**, read the selected version's complete **Reading task**, **Reading text (read only)** and **Activity notes**. **Viewing** and **Version history** switch the player and verified text together. If the reading is unavailable, use **Refresh activity**; imported or changed documents may have no verified mapping. CREATE does not substitute another version's reading or infer the body from its filename or title. Inspect the candidate and choose **Accept changes** before sharing it.

This first native integration creates new readings only. To change an existing native reading, start **New task** and request a new complete reading proposal. AI revision of an existing native document, including imported external frames, is rejected before model generation; the official source-file field is not an editor for its reading body. The normal **Review & Edit** reading editor and normal question regeneration are separate supported paths. Native clone/restore provenance is not covered by this first integration.

The reading uses **1–6,000 characters**, with a task up to **2,000** and optional notes up to **5,000**, before and after Unicode normalization. Literal `<script>` or URL text is inert text. This resource is ungraded. Scroll inside the white reading frame to verify its final paragraph, and check keyboard access, fullscreen and browser zoom in the intended host. It supports Column, Book via Column, Standalone and Mixed Activity; Question Set and Course Presentation exclude this installed child. The bounded normal and saved Studio conversation workflows have completed staged acceptance. Actual local text/PDF/DOCX import, RAG, editing, preview, Accept changes, reload and export checks passed with deterministic AI responses. Separate real-provider semantic draft/review checks passed; these are composite evidence, not one live-provider application run. IFrame Embed 对话生成完整纯文本阅读；请先批准计划，再检查正文、接受变更并重新打开验证。

## Recover a Studio generation after refresh or disconnection

If you refresh during Studio AI generation, return to **More Studio actions → Advanced types** in the same browser tab. CREATE checks the original request and opens its saved draft when ready. It does not submit another AI generation just because the browser disconnected. The request identifier and your activity brief are retained in this browser tab; the generation receipt on the server does not store your teaching instructions.

If a status lookup fails, restore your connection and choose **Check generation status**. This button checks the existing request; it does not spend additional AI credits. One Studio generation per user may run at a time, including across server instances. New attempts are also rate-limited.

A server restart or a lost task lease may interrupt generation. After the lease expires (normally within two minutes), CREATE reports the interruption. A task that runs longer than fifteen minutes is also interrupted. Check **Your content** before explicitly starting a new attempt. Restart recovery does not automatically replay your brief or promise that unfinished work will resume. Receipts expire after seven days; the saved activity remains in Your content. If you close the browser tab, find completed drafts in Your content rather than relying on the tab's recovery identifier.

## Independent Studio draft and source Quiz

The **Independent Studio draft** notice explains that Studio edits affect only that activity, not Quiz questions, learning objectives or another draft. **View source Quiz** opens the actual source recorded for the selected draft.

When the source Quiz has changed, CREATE warns you but preserves your Studio edits. Create a fresh draft if you need the latest Quiz content; nothing is silently merged or overwritten. Older drafts without a recorded source revision are labelled as unverified. If the source Quiz was deleted, the independent activity can still be edited and downloaded.


## Find Studio activities from a course

On Course Home, **Linked Studio activities** sits below **Course Materials**. It shows up to three recently edited activities with their **Draft** or **Saved** status. Choose **Show all** to see the rest. Select the activity name to open that version in Studio, or select the linked Quiz name to open its Review tab.

When the count is zero, expand the panel for instructions on creating a linked activity from **Preview & Export → Advanced H5P Editor**. The global **H5P Studio** entry in the sidebar opens the full inventory. Studio saves are separate from guided course questions, coverage, and exports. If the course list fails to load, select **Try again**.

## Use course materials: course and teaching task

Older saved course-assistant tasks reopen here through **Resume saved course task**. New authoring starts in the unified **Create with AI** form; choose **Use a course** to include selected evidence in a separate native Studio draft, or choose **Build linked course questions** after selecting a Learning Object to continue with the assistant's reviewed plan. That linked path creates normalized questions in Review and a Column Studio draft. The main Learning Object **Generate Questions** workflow is another route to normalized course questions.

In **Course & materials**, choose a **Course** and **Learning Object**, or choose **Create a new Learning Object**. **New course → Create course** creates a course with one empty Learning Object that the assistant can reuse. The course also appears in the normal sidebar.

Use **Upload PDF or DOCX**, or select materials already in the course. Their labels reflect actual processing: **Waiting to process**, **Processing**, **Ready**, or **Processing failed**. Upload completion alone does not mean indexing is finished. Planning requires every selected material to be Ready. **Refresh materials** checks the current state; **Retry processing** retries a failed file. You can clear a selected file if you do not want it included. A task accepts up to 20 materials.

Enter **Teaching task** with the audience, learning goal, intended sequence, required scenarios and exclusions. Choose **Plan learning objectives & questions**. The assistant retrieves the selected course evidence, reuses existing objectives when available, and fills missing planning steps. The resulting learning objectives and question Blueprint are saved to the linked Learning Object. **Open course**, **Learning objectives**, and **Review saved questions** lead to those same records; you do not need to recreate them in another workflow.

The assistant uses a **Column** layout and only the question types listed in its **Question type** menu. It does not provide every native H5P capability. For example, a Documentation Tool cannot contain scored multiple-choice pages or collect answers from separate activities into one Word document. An unsupported request must be revised before generation. An existing Learning Object containing types incompatible with Column is not silently converted or stripped of those questions.

## Review and approve an assistant question plan

At **Needs your approval**, inspect **Learning objectives**, their **Source evidence**, and the **Question plan**. Edit objective wording and each row's **Row title**, **Question type**, **Number of questions**, **Question instructions**, and **Linked learning objectives**. Each row links to one objective. A task supports up to eight objectives, eight plan rows and twenty new questions in total. Counts refer to actual questions, not separate Studio packages.

**Save plan** saves edits into the same course workflow. **Discard plan edits** restores the last received saved plan. Unsaved edits are kept while checking task status; if another tab changed the saved revision, CREATE requires you to review the current plan before saving over it. Save edits before refreshing or leaving the assistant.

**Approve & generate questions** first saves the current edits, then explicitly approves question generation. A failed plan save does not approve an older plan. The checked questions are appended to the Learning Object at the end of the attempt, even if another item fails after its automatic rework. Existing saved questions are preserved.

## Watch assistant question progress and open the Studio draft

**Question progress** connects to live generation updates and shows each question moving from waiting, through drafting and validation, to prepared. While the model is writing, **Live AI draft** displays its incoming text; this text is provisional and can be reset when CREATE automatically revises a rejected attempt. The connection label reports whether live updates are connected. If that connection drops, the saved task continues on the server and periodic status checks remain active; do not start a duplicate task. **Check status** reads the durable task record without repeating generation.

When questions become ready, **Question preview** renders the actual prepared H5P content. This preview is temporary and cannot edit the source records. Prepared questions become saved course questions when the attempt finishes; failed items do not prevent checked questions from being saved. The live text is progress feedback only; the validated saved question and H5P preview remain the authoritative result.

After the batch is saved, the assistant prepares one combined Column H5P activity containing the Learning Object's existing and newly appended questions. Choose **Edit activity** to open the official Studio editor, or **Preview activity** to view its saved student experience. New results do not automatically switch your open editor. The native Studio draft is an independent version: advanced Studio edits do not rewrite course questions, objectives or the Blueprint.

You can leave an older assistant task while generation runs and use other Studio features. Return through its saved task link and **Resume saved course task** to check it; leaving does not cancel or replay the task.

## Recover an AI assistant task

The assistant saves its task and teaching brief on the server under the signed-in instructor. **Recent tasks** lists that instructor's recent sessions, and the task URL can reopen the saved session after a refresh. The browser's pending-request recovery stores only an opaque identifier, not teaching instructions.

**Check status** reads the existing task without submitting another AI request. If the initial planning submission loses its response, **Retry same request** explicitly resends the original request identifier and the in-memory original brief. The server treats matching retries as one task. After a refresh, fill in the original course, materials and teaching task before using this action; if a saved request already exists with different instructions, CREATE recovers that task instead of treating the changed instructions as a new request. A request is not automatically retried just because the network disconnects.

If planning is **Failed** or **Interrupted**, **Retry planning** explicitly starts planning again, reusing the current course objectives where available. If question generation fails before publication, **Retry question batch** reuses confirmed prepared candidates when the course and approved generation contract are unchanged, then regenerates the remaining questions using additional model credits; the earlier course questions remain intact. A partial result saves the checked candidates. Retrying the unchanged plan fills the unfinished slots without duplicating the checked questions.

If questions were already committed but the final H5P package could not be prepared, the assistant says the questions are saved and offers **Retry Studio draft**. This retries package preparation using the saved questions, without generating duplicate questions. Check the actual status message before retrying.

When the selected materials or linked Learning Object change, the previous plan may no longer be safe to approve or retry. Review the current course and choose **New task** for an updated plan. If local plan edits are still open, save them or choose **Discard plan edits** first. CREATE does not overwrite an independent Studio activity to update it from a changed course.

## Revising Image Pair task instructions

Save your owned **Image Pair** game with **2–100 teacher-defined pairs**, real local images and nonempty task instructions, then choose **Revise with AI**. Save pending official-editor changes first. CREATE adopts a protected saved baseline without an AI call and keeps the original game. Attach processed course materials with **+** or **@**, select relevant objectives and request a source-grounded revision of the existing pairing task instructions. Preview the candidate, choose **Accept changes** or keep the baseline, then reload. Normal generation and this saved Studio conversation have completed staged acceptance.

Only the existing required task instructions may change, within **2,000 plain text characters**. They cannot be emptied. No images, matching relationships, order, alternative text, dimensions, copyright, licenses, localization or retry setting are changed by this text lane. Asking learners to use the unchanged teacher-defined pairs is allowed; asking AI to inspect or pair images is not. Use the official editor for protected changes.

For a normal Blueprint, choose **Manual Mode → GAMIFY → Image Pair → Saved Studio activity → Use saved media template**, then save its **Saved media template** version. Only **Standalone** and **Mixed Activity** support it. AI Auto Mode cannot invent a template. If pinning fails, complete and save real images and instructions, then **Reload saved templates**. The pin survives changing or deleting its Studio source.

In **Activity preview**, match images using dragging or native keyboard controls and choose **Check**. The teacher-defined pairs determine the points. **Retry** appears when it was enabled in the saved game; **Show Solution** appears for an incomplete score. Image Pair uses runtime grading, without an AI-authored matching key or image inspection. Review the instructions and the actual game before sharing.

The required native instructions use **single-line text** up to **2,000 characters**. Generated line breaks become spaces; outer task/explanation fields remain multiline. If an existing template is refused for line breaks, rewrite the instructions as one line with spaces between words in the official editor, **Save**, then **Reload saved templates** before pinning. CREATE preserves literal quotes, ampersands, comparison symbols and entity-looking wording when you Save and reopen this field; it supports text longer than the earlier 255-character input limit.

## Revising Image Juxtaposition comparison reading

Save your owned **Image Juxtaposition** activity with **both real local images**, then choose **Revise with AI**. Save pending official-editor changes first. CREATE adopts a protected copy of the saved baseline without an AI call and preserves the original activity. Attach processed course materials with **+** or **@**, choose the relevant objectives and request a source-grounded revision of the existing comparison reading description. Preview the candidate, choose **Accept changes** or keep the current version, then reload. Normal generation and this saved Studio conversation have completed staged acceptance.

Only that existing **comparison reading description** can change, within **2,000 plain text characters**; it is optional and may be cleared. Images, before/after assignment, labels, alternative text, image titles, dimensions, native identities, slider starting position including zero, orientation, color, accessibility strings and complete metadata/licenses stay protected. AI does not inspect pictures, generate images or verify what differs visually. Asking learners to compare your existing images is allowed; asking AI to inspect them or change their labels requires a different workflow. Use the official editor for protected changes.

For a normal Blueprint, choose **Manual Mode → SUPPORT → Image Juxtaposition → Saved Studio activity → Use saved media template**, then wait for **Saved media template** and save. Only **Standalone** and **Mixed Activity** support this type; Column, Interactive Book and Question Set exclude it. AI Auto Mode does not allocate it without your explicit media selection. The pinned copy survives editing or deletion of the mutable source. If pinning fails, complete and save both local images, then **Reload saved templates**.

Native Preview reveals the two images with a comparison handle; test pointer movement and Home, End and arrow keys. Moving the slider has no automatic score or all-viewed completion result. Check the reading against your attached course evidence and confirm its visual association yourself before sharing.

CREATE Preview restores literal saved comparison labels for assistive tools (ARIA). The exported H5P package keeps the upstream library, so an external host may still announce encoded label characters. Test label announcements where learners will use the package; this Preview repair does not certify an external host's accessibility.

## Revising Image Hotspots popup text from saved media

Save an owned **Image Hotspots** activity with a real local background, **1–20 hotspots** and at least one existing **Text** body per hotspot, with at most **40 Text bodies total**. Use a **predefined icon**, not an uploaded image icon. Existing local popup images can remain; audio, video and remote content are outside this first text-revision lane.

Choose **Revise with AI** after saving any pending official-editor changes. CREATE opens a protected copy of the saved baseline in the conversation and preserves the original activity. Adoption itself does not call AI. Attach processed course materials with **+** or **@**, select the relevant objectives and request changes to existing popup headers and reading bodies. Preview the candidate, choose **Accept changes** or keep the current version, then reload to check the accepted result. This saved-template text workflow has completed staged acceptance.

AI receives existing reading text and selected source evidence, not pictures to inspect. Optional headers can be cleared and allow 120 plain text characters; every required Text body allows 2,000 and must remain nonempty. The background and popup images, coordinate values including zero, region and child order, native child identities, alternative text, image titles, icons, behavior, accessibility strings and full licenses remain protected. Ask for new images, positions, labels or settings in the official editor instead of this AI text lane.

For the normal workflow, choose **Generate Questions → Manual Mode → SUPPORT → Image Hotspots → Saved Studio activity → Use saved media template**. Wait for its version under **Saved media template**, then save the Blueprint and generate. The pinned copy survives editing or deletion of the mutable Studio source. Use **Reload saved templates** after completing a source. Column, Interactive Book, Standalone and Mixed Activity are supported; Question Set is excluded. Interactive Book uses healthy 1.11 rather than the incomplete 1.13 runtime.

Activate the native hotspots to read the saved popups, checking their text/image associations yourself. This resource has no automatic score or “all hotspots viewed” completion event; opening popups is not a verified learner answer. If a source is refused, check for missing Text bodies, incomplete local images, an uploaded icon or unsupported audio/video/remote content, then correct and save it in Studio before pinning again.

## Revising Agamotto reading text from saved media

Save an owned **Agamotto** with 2–50 real images, then choose **Revise with AI**. Save pending editor changes first. CREATE copies a protected accepted baseline into the conversational workspace and preserves the original activity. Attach processed course materials with **+** or **@**, select the relevant learning objectives and ask to revise the existing heading, item labels and reading descriptions. Preview the candidate, choose **Accept changes** or keep the current version, then reload to check the saved result. Adoption of the saved baseline does not itself call AI or rewrite its reading text.

This template path limits the heading to 120 plain text characters, each label to 60 and each description to 2,000. Optional slots may be empty. AI receives existing text and selected source evidence, not images to inspect. The same images, item order, alternative text, hover titles, native child identities, slider settings, interface labels and licenses are preserved. Use the official editor for protected media or settings changes. A fresh empty activity is not an AI image template, and this path does not generate new media.

For the normal workflow, choose **Generate Questions → Manual Mode → SUPPORT → Agamotto**, select the owned **Saved Studio activity**, then **Use saved media template**. Its immutable version appears under **Saved media template** and survives later changes or deletion of the mutable Studio source. Save the Blueprint before generating; missing templates stop the task before existing questions are replaced. **Reload saved templates** refreshes the picker after completing a source in Studio. Agamotto supports Column, Interactive Book, Standalone and Mixed Activity, with no Question Set support.

Native playback uses the slider and arrow keys to compare images and read descriptions. Viewing every image records completion without a numeric score; there is no answer key or automatic visual correctness check. Check every text/image association yourself. Optional template audio is preserved by unit-tested policy, but has not received Agamotto browser acceptance.

## Reusing Memory Game media in a Blueprint

A saved Memory Game also supports the actual conversational workflow. Open it in Studio and choose **Revise with AI**. Save any pending editor changes first. CREATE opens a protected saved baseline in the existing AI chat and preserves the original activity. Use **+** or **@** to attach processed course materials, then ask the chat to revise its card descriptions from those sources while retaining the media and matching. Preview the proposed version and choose **Accept changes**, or keep the current version. The chat changes descriptions only; it does not inspect images or alter their pair associations, alternative text or settings. This is separate from creating a fresh activity or using Quick activity.

A saved, owned **Memory Game** with real local images can be reused in the normal learning-object workflow. In **Generate Questions → Manual Mode**, select Memory Game, choose it under **Saved Studio activity**, then select **Use saved media template**. CREATE copies a fixed version; the Blueprint stores its version reference. Editing or deleting the original Studio source leaves that pinned version intact. Choose **Saved media template** to reuse it again. Ineligible or incomplete activities do not become valid templates by choosing a title: finish and save their real images first, then **Reload saved templates**.

Normal AI generation changes only existing card descriptions. It preserves media files, pair associations, alternative text, settings and licensing metadata. This reuse path does not generate images, inspect their contents or establish visual answer correctness. Review the resulting pairs in native Preview. Studio's existing native template adaptation remains a separate workflow.

## Revising Find the Hotspot task instructions

Save your owned **Find the Hotspot** with one real local image, 1–20 teacher regions and meaningful single-line task instructions of **1–255 characters**, then choose **Revise with AI**. Save pending editor changes first. CREATE copies a protected saved baseline into the conversation without an AI call. Attach processed materials with **+** or **@**, select objectives and ask to revise the existing instructions while retaining the **same teacher-defined target**. Preview the candidate and choose **Accept changes** or keep the current activity. Normal generation and this saved Studio conversation have completed staged acceptance.

AI changes only the existing task-description text. It preserves the background, hotspot shapes, coordinates including zero, correct flags, order, feedback, popup choice, localization and full licenses. It does not inspect the image, create images, identify a target or establish a new visual answer. Asking learners to locate the unchanged teacher target is allowed; asking AI to inspect pixels or change the target is outside this lane.

Text review compares the revised instructions with your original teacher task and checks added course claims against selected sources. It does not certify the unchanged visual regions or teacher answer key. Changed targets, unsupported visual claims, unsupported course facts and contradictory wording remain invalid. Inspect the image and visual key yourself before sharing.

The current admission requires nonempty saved task text and refuses raw or decoded line breaks, trim-unstable or overlong present protected plain-text fields, and overlapping correct/incorrect hotspot bounding boxes. Same-correctness overlaps are allowed. Repair the source in the **official editor**, keeping instructions on one line with spaces between words; then **Save**, return to the learning object, select **Reload saved templates** and pin again. The normal Blueprint supports **Column**, healthy **Interactive Book 1.11**, **Standalone** and **Mixed Activity**, with **GAMIFY**; Question Set is excluded.

In **Activity preview**, click the image using a pointer. The first selection immediately gives **0/1 or 1/1**, and **Retry** resets the attempt. Native defaults enable Retry. There is no native keyboard hotspot answering. Check the actual teacher-defined target and feedback yourself; text review cannot certify image meaning or the visual answer.


## Revising Multimedia Choice question bodies

Open your saved, owned **Multimedia Choice** image activity and choose **Revise with AI** after saving pending editor changes. CREATE adopts a protected saved baseline **without an AI call**. Attach processed text, PDF or DOCX sources with **+** or **@**, choose relevant objectives, and request wording changes to the **existing question body** while retaining the same visual target. Inspect **Activity preview** and source checks, then choose **Accept changes** or keep the baseline; reload to verify the chosen version. Normal generation and this saved Studio conversation have completed staged acceptance.

AI writes **1–2,000 plain text characters** for the existing body; CREATE safely converts paragraphs and line breaks to native formatting. It keeps the saved native activity title and all activity metadata unchanged. A new CREATE display label or outer task does not rename that native title. The original written task is supplied separately for text review. The same visual target and correct-answer meaning must remain. Unsupported course claims, reversed targets and requests to identify a pictured answer are refused. Text review does not inspect image pixels or certify the teacher's visual key. Images, options, correct flags, order, alternative text, full child metadata and licenses, feedback, scoring and retry settings remain protected.

The official editor preserves literal quotes, ampersands, entity-looking text and Chinese in protected native plain inputs, up to **255 visible characters**, while rich question and confirmation bodies keep their supported formatting. Optional empty titles may remain empty. If a source is refused for protected text, a null title, stale hidden alternative text or unsupported rich formatting, **Save** a corrected activity in the official editor, reload it, then choose **Reload saved templates** and pin it again. Changing an image to decorative retains the official editor's behavior of removing its hidden alternative-text value.

The native **content title** must also survive an ordinary official-editor save unchanged. If CREATE refuses that title, review and correct **Content title**, **Save** the activity, reload it, then choose **Reload saved templates → Use saved media template** to make a new fixed copy. AI only changes the question body; it does not normalize or rename the teacher's native title. Image titles and alternative text remain separate protected fields.

To prepare a template from scratch, use **More Studio actions → New blank activity**, choose **Multimedia Choice**, enter the question body and upload your real image options. Set the correct choices and complete the required fields, then **Save** and reload the saved activity before pinning it or choosing **Revise with AI**. Creating this source in the official editor does not generate images.

For a normal Blueprint, use **Manual Mode → ASSESS → Multimedia Choice → Saved Studio activity → Use saved media template**. All five formats are supported, including **Question Set**; CREATE uses healthy Book1.11. No blank-template or media-generation shortcut is available. Check native wrong, partial and correct responses and conditional **Retry** before sharing. Teachers remain responsible for the image meaning and visual answers.


## Revising Dictation listening instructions

**Dictation** uses a saved, owned **H5P.Dictation 1.3.9** activity with real recordings and teacher transcription answers. Normal generation and this saved Studio conversation have completed staged acceptance. It is separate from the hidden legacy 1.4 `dictation` entry. To prepare a source, create or import Dictation in the official editor, add the sentence recordings and their answers, complete the existing listening instructions, then **Save** and reload. AI does not create those recordings or answers.

Open the saved activity and choose **Revise with AI** to adopt its protected baseline without generating new audio. Attach processed text, PDF or DOCX materials with **+** or **@**, choose relevant objectives and ask for source-grounded wording of the **same existing listening task**. The candidate can change only its **1–2,000-character plain-text listening instructions**, including line breaks. Inspect **Activity preview**, source checks and the original task, then choose **Accept changes** or keep the baseline. Reload to check the selected version. AI does not listen to recordings or verify their transcription alignment; teachers must do that check.

All recordings, slower variants, transcription answers and spelling alternatives, sentence descriptions, order, feedback, scoring/retry/solution settings, the native activity title, metadata and licenses stay protected. Requests to replace audio, change answers or rename the native activity are refused. Protected native transcripts support **1,000 visible characters** and other native plain inputs generally **255**, including valid literal quotes, ampersands and Chinese. CREATE checks stable protected text before AI runs. If imported Dictation text changes when saved or the native **Content title** is refused, review it in the official editor, **Save**, reload, then **Reload saved templates → Use saved media template** to pin a new fixed version. Do not remove valid quotes or Chinese merely to pass this check; AI does not rewrite protected teacher content automatically.

The normal Blueprint path is **Manual Mode → ASSESS → Dictation → Saved Studio activity → Use saved media template**, with **Standalone** or **Mixed Activity** only. Learners play recordings, type the words and use **Check**; **Retry** and **Show Solution** depend on saved settings. **No microphone or speech recognition is required.** 听写对话只修改已有任务说明，保留教师录音和听写答案；无需麦克风，正常流程与保存后 Studio 对话流程已完成分批验收。

Dictation's H5P package and **Advanced H5P Editor** retain the teacher title and existing matching alias; CREATE names and filenames stay separate. 听写包与高级编辑器保留教师活动标题。

## Revising Image Sequencing task instructions

Save your owned **Image Sequencing** activity, then choose **Revise with AI**. CREATE adopts a protected baseline without generating images. Attach processed text, PDF or DOCX materials with **+** or **@**, choose objectives and request wording changes for the **same existing image-ordering task**. AI revises exactly one existing task slot, using **1–2,000 single-line plain text characters**. Inspect **Activity preview** and source checks, then choose **Accept changes** or keep the baseline; reload to confirm the chosen version. Normal generation and the saved Studio conversation have completed staged acceptance.

The teacher's images and correct source order, captions, alternate task, optional audio, behaviour settings and complete native title/metadata/licenses remain unchanged. AI cannot identify a pictured answer, reorder the source images or alter audio. 图片排序对话保留教师图片、正确顺序、图注和可选录音，只修改原任务说明。 If imported text or a native **Content title** cannot survive an official Save unchanged, review it in that editor, **Save**, reload and pin a new copy. Valid quotes, ampersands and Chinese are supported; AI does not silently rewrite protected text.

For a normal Blueprint use **Manual Mode → GAMIFY → Image Sequencing → Saved Studio activity → Use saved media template**. Only **Standalone** and **Mixed Activity** are supported. To make a source, use **New blank activity**, select Image Sequencing, add at least three real images in the correct order, fill their captions and task, and **Save**. Native Preview supplies the actual ordering interaction, Check and conditional Retry/Resume/Show Solution. Test your images and any optional recording before sharing.


## Revising Find Multiple Hotspots task instructions

Save your owned **Find Multiple Hotspots** diagram, then choose **Revise with AI**. CREATE adopts a protected saved baseline **without an AI call**. Attach processed text, PDF or DOCX sources with **+** or **@**, choose relevant objectives and request wording changes to the **same existing multiple-region task**. AI revises exactly one existing task slot in **1–2,000 single-line plain text characters**. Inspect **Activity preview** and the source checks, then choose **Accept changes** or keep the baseline; reload to verify the chosen version. Normal generation and this saved Studio conversation have completed staged acceptance.

The background, shapes, coordinates, correct flags, region order, completion threshold, statistics title, hotspot name and all feedback, image copyright and full native title/metadata/licenses remain protected. Text review compares the revision with the original teacher task and all retained written feedback, checking added course claims against the selected evidence. AI does not inspect the diagram, identify a visual answer or change the target. 多热点对话保留教师图片、正确区域、完成数量、名称和反馈，只修改已有任务说明。

For a new source, choose **New blank activity → Find Multiple Hotspots**. In the **Background image** step, supply the statistics title and upload a real image. In **Hotspots**, use the native circle/rectangle drawing tools, position regions and fill each **Correct** setting and **Feedback**. Supply **Task description**, **Hotspot Name** and the required-correct-hotspot count or leave that count blank for all correct regions. Save and reload before pinning. If the AI lane refuses source text, title, overlapping answer regions or an overly large combined written context, review it in the official editor, **Save**, reload and pin a new copy. Protected text is not truncated or repaired automatically. Preview the real pointer interaction, score and Retry before sharing; keyboard hotspot answering is unavailable.

## Revising Virtual Tour scene reading

Save an instructor-owned **Virtual Tour (360)** in Studio with its real scene backgrounds, navigation and existing reading text. Select that saved activity and choose **Revise with AI**. This creates a protected baseline; it does not generate scenes or media. Attach processed **text, PDF or DOCX** sources with **+** or **@**, request changes to the existing scene descriptions and AdvancedText bodies, then inspect the proposed result before **Accept changes**. Reload the accepted version and check the native preview. This normal and saved Studio conversation workflow has completed staged acceptance.

At narrow preview widths, dense always-visible teacher labels may overlap. Use the native **Tab** and **Enter** controls to open reading actions, or adjust labels and positions manually in Studio, **Save**, reload and pin a new template. AI preserves the teacher geometry; it does not resolve overlapping labels automatically.

Within a tour, **Retry summary** in CREATE is supplied by the existing CREATE adapter and calls Summary’s native reset. Stock Summary does not provide this learner button. SingleChoiceSet retains its own native Retry; the ungraded tour root has no Retry or score.

All original scenes, scene titles, labels, routes, positions, camera, selected action kinds, child practice and answers, media files and complete metadata/licenses are preserved. The root remains an ungraded reading resource. AI does not see images, hear recordings, watch video or certify teacher answers. If a source is refused, review its text, navigation, media or title in the official editor, **Save**, reload and pin a **new saved media template**; AI does not silently repair the teacher source. 虚拟漫游对话只修改已有阅读文字；先保存教师活动，再附加课程资料，检查候选后接受更改。

## Revising Interactive Video reading

Save an owned **Interactive Video** with real local video, any required poster/captions and useful existing timed **Text** reading bodies. Select the saved activity and choose **Revise with AI** after saving pending editor changes. Adoption makes a protected baseline without an AI call. Attach processed **text, PDF or DOCX** sources with **+** or **@**, select relevant objectives, and request source-grounded revisions of the existing reading. Inspect the candidate before **Accept changes**, then reload and Preview. Normal generation and this saved Studio conversation have completed staged acceptance.

New reading allows **1–2,000 plain multiline characters per body** and a **12,000-character aggregate reading/context budget**. An exact unchanged longer original retains its native HTML. Video encodings, audio, poster, caption tracks, interaction types, timing, pause, positions, questions, keys, feedback, navigation/adaptivity, submission settings, titles and complete root/child metadata/licenses stay protected. AI does not watch, listen to or transcribe video, certify audiovisual answers or create interactions. 交互视频对话只修改已有定时 Text 正文；先保存教师视频，再附加课程资料、检查候选并接受更改。

Use Preview to inspect native **Submit answers**, actual question scores and each child's Retry settings. Reading-only zero-max videos and videos without native submission are ungraded; manual-grading responses or unavailable score state must not be passed off as an automatic grade. Playback ending alone is not a submitted grade. If saved text, media or a title is refused, correct it in the official editor, **Save**, reload and pin a **new saved media template**. AI does not rewrite protected source fields to make them eligible.

## Revising Collage and Image Slider descriptions

Save the images and existing descriptions in the official editor, then choose **Revise with AI**. Adoption creates a protected baseline without a model call. Attach processed **text, PDF or DOCX** course materials with **+** or **@**, select relevant objectives and request a revision of the existing descriptions. Inspect the **Existing image descriptions · read only** list and native candidate preview before **Accept changes**, then reload and preview the saved version.

The description list belongs to the version being viewed, including a candidate or an older version. If it is unavailable, reload and check the saved version in the editor; do not use descriptions from another version as a substitute. Alternative text is mainly for assistive technology and image-loading failures; hover text may require a pointing device. The list makes both kinds available for instructor review.

AI does not inspect the pixels or certify that a description matches an image. The bounded normal generation and saved Studio conversation workflows have completed staged acceptance. Collage 和 Image Slider 仅精炼教师已有的替代文字与悬停文字；不生成图片，不添加空缺文字，不修改布局、装饰标记或版权信息。

## Audio narration in conversation

An explicit request to create Audio and show its plan **for approval before
generation** stays in **Build activity** and stops at **Activity plan**. Asking
for confirmation first, including “批准后再生成,” keeps **Accept plan & generate**
as the next action. Asking only to discuss or explicitly deferring the build
keeps the plan unbuilt; the **Conversation stage** selector, not message wording,
changes the stage.

Choose **Create with AI**, select **Audio** and attach processed course materials using **+** or **@**. Describe the listening purpose, language, audience and exclusions. Review the **Activity plan**, then choose **Accept plan & generate**. Audio uses the saved AI conversation so the complete script can be reviewed and its generated recording tracked together. The **Quick activity** Audio choice shows **Open AI chat**; choosing that button opens the saved conversation without buying a separate immediate recording. Your Quick activity brief stays saved there; confirm the Audio target and select its materials in AI chat. No saved media template, image or learner microphone is required. Your account needs an authorized **OpenAI-compatible speech provider**; a chat-only or Ollama configuration alone cannot synthesize the narration.

The approved **Activity plan** is an instructor-facing planning card, outside the spoken narration. The script should present the requested listening content; it does not need to repeat the plan or ask for that approval again. Required goals must be taught through substantive explanations, relationships or examples in the narration. An ungraded listening recap does not need a learner response, answer key or rubric. If you explicitly require assessed responses, choose a type that supports them.

For requested Audio length, the reviewer receives CREATE's count of whitespace-separated narration-body units, excluding the fixed opening disclosure. This is not a universal word count for every language or an audio-duration check.

Audio is an **ungraded listening resource**. Its complete canonical script includes the spoken opening **“This audio uses an AI-generated voice.”** before semantic review. The narration body is at most **3,800 plain-text characters**. Inspect the transcript and source grounding, then listen to the native candidate before **Accept changes**. Check pronunciation and audio/transcript alignment yourself; the text reviewer does not listen to the recording. Play, Pause and seeking can replay it without a microphone or recognized-answer score.

In **Activity preview** or **Questions & sources**, read **Listening task**, the complete **Narration script (read only)** and **Activity notes** for the selected Audio version. **Viewing** and **Version history** switch both the player and its verified text, including older accepted versions. CREATE checks the saved WAV against that version's reviewed narration before showing the text. If the narration is unavailable, use **Refresh activity**; imported or changed audio may have no verified transcript. The panel never substitutes another version's script. To change the script, ask in the saved conversation so narration and audio are regenerated together.

**Restore version** currently copies Audio player content without inheriting its verified narration mapping. The new restored version therefore has no verified text panel and cannot use AI narration revision. Select the original accepted version in history to inspect its verified task, script and notes.

To revise AI-generated Audio in its saved conversation, request the changes to the current narration. CREATE uses its trusted saved transcript and produces a new reviewed script and matching audio; it does not guess the words from a WAV filename, title or button. Imported Audio or an activity whose file/settings no longer match its saved narration cannot use this revision path. Keep the current version and check the official editor rather than substituting a guessed transcript.

If text review rejects a narration, no recording is synthesized for that rejected draft. Refine the requested content, coverage or length, then explicitly start a new attempt when ready; CREATE does not re-review that failed candidate automatically. For an unknown operation result, use **Check status** or return to the same saved request. Do not start another operation while speech remains unconfirmed; CREATE does not automatically repurchase it. Native Audio can stand alone. Normal Blueprint delivery supports **Column**, **Interactive Book**, **Standalone** and **Mixed Activity**, excluding **Question Set**. Course Presentation allows a native Audio element but is not a new CREATE delivery target. Audio has completed staged workflow acceptance through separate real-service and local UI/RAG checks. The new native recording also passed exported-package browser playback controls. This is composite evidence, not one continuous provider-and-browser application run. Sound quality, pronunciation and audio/transcript alignment still need instructor review.
