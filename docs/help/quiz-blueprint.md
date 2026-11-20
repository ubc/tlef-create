# AI Blueprint and Question Generation

The AI Blueprint converts learning objectives into an editable generation plan. Planning first makes question count, purpose, type compatibility, and coverage visible before the model creates full questions.

Open Stage 3, **Generate**, after the Learning Object has assigned materials and at least one learning objective. The page guides you through the teaching purpose, activity format, question plan, and generation in that order.

Start with **Choose your teaching purpose**, then **Choose the student-facing layout**. Below these choices, use **AI Auto Mode** for an AI-proposed plan or **Manual Mode** to build your own Blueprint rows. Reusable prompt settings are collapsed under **Advanced: course prompts** so they do not interrupt the main setup.

In Manual Mode, edit the **Question Plan** directly. Use **Add Row** to add another question type or learning objective. To remove every row, select **Clear all rows** and then **Save Plan**. Generated questions remain available in Review. In AI Auto Mode, **Generate Plan** fills the same editable table.

## Choose a material image in the Blueprint

Use **Manual Mode → Multiple Choice → Single answer**, enable **Use material image** and choose one actual PDF-page or DOCX-image thumbnail. Only materials currently assigned to this Learning Object are offered. No saved H5P media template is required. Keep a linked learning objective or a nonempty Custom Prompt to describe what learners should infer from the image.

**Reload material images** refreshes the list. **Extract images from …** reads a retained older PDF/DOCX without buying a model call. A partial extraction warning means some pages or images were skipped. PDF thumbnails represent whole pages, up to the first 12 pages within extraction limits; DOCX image numbers identify actual embedded PNG/JPEG order.

Use **Save Plan** to save the exact selected image once the row is complete. **Generate** sends its pixels and retrieved course evidence for drafting and an independent review of the same image and answer. If no usable image is selected or the saved image has changed, saving/generation stays blocked until you choose an available image or turn off **Use material image**. Choosing **Multiple answers** or another type clears the image selection.

Use **Column**, **Interactive Book**, **Question Set** or **Mixed Activity**. The normal Standalone menu does not gain Multiple Choice from this option. AI Auto Mode does not select a visual source for you. Check the image, question and key in Review; the generated visual question is read-only, so change the Blueprint and generate a new question when needed.

蓝图看图出题：Manual Mode 的单答案 Multiple Choice 勾选 **Use material image**，选择已分配材料的真实缩略图；无需手工 H5P 模板，失效图片会阻止生成。

## Automatic question count

Automatic length is the default. CREATE begins with at least one question for every learning objective. It estimates additional coverage from each objective's subpoint breadth, Bloom level, and the selected teaching purpose. One question usually samples one or two closely related subpoints, and the automatic estimator caps its initial recommendation at five questions per objective and 100 questions overall.

The recommendation is deterministic input to the Blueprint, not a random number produced only by the language model. The model proposes rows within that budget, and CREATE rebalances the rows to preserve learning-objective coverage.

## Set a fixed question count

Turn off automatic recommendation to enter a whole-number total. The minimum equals the number of learning objectives because every objective must receive at least one question. The maximum is 100. CREATE distributes a fixed total across objectives according to subpoint breadth and Bloom level; it does not simply give every objective the same count.

**Generate Plan** is unavailable while the count is empty, fractional or outside that range. Correct the visible value before submitting; CREATE does not silently substitute an older total.

If the learning object already contains questions, the Blueprint also receives a compressed history so it can prefer uncovered objectives and focus areas. The fixed total describes the new plan, not a guarantee that older questions will be removed.

## Teaching purposes

- **ASSESS — Assess understanding:** scored evidence that learners achieved the objectives, with assessment-oriented types.
- **SUPPORT — Support learning:** practice, recall, scaffolding, and feedback. Automatic budgeting can add practice interactions for objectives with several subpoints.
- **GAMIFY — Gamify learning:** interaction and variety. Automatic budgeting can add an interaction where an objective has multiple subpoints.

The teaching purpose limits the question types initially proposed by AI. Delivery format compatibility is a separate constraint; a type must satisfy both.

## Delivery target and format

Choose **H5P Package** to download a standard `.h5p` package for a compatible player, or **Canvas LTI** to publish through CREATE's Canvas player. H5P Package offers Question Set, Interactive Book, Column, and Standalone, in that order. **Question Set** is a scored quiz format which combines different types of questions in a sequence with text or video feedback. Canvas LTI uses Mixed Activity.

Formats support different question types. Changing target or format can make current Blueprint rows or existing questions incompatible. Read the warning before confirming a change because incompatible content may be removed.

For **Arithmetic Quiz**, choose **GAMIFY** with **Standalone** or **Mixed Activity**. One Blueprint activity holds runtime practice settings; its **Maximum problems** controls the native problem count, not the number of Blueprint rows. AI grounds skill selection in the materials, while the player creates random mathematical problems and computes answers. **Course Presentation** uses **SUPPORT** and 1–8 reading slides per activity; it also works in Column and Interactive Book. Neither type works in Question Set. Attach completed materials and inspect source references after generation.

## Visual layout previews

The **Choose the student-facing layout** cards provide a simple layout preview before generation:

1. **Question Set — A sequence of questions:** students move through questions, then see their score and feedback.
2. **Interactive Book — Chapters and pages:** a chapter menu organizes a structured, multi-page activity.
3. **Column — One scrolling page:** text and mixed activities are stacked vertically.
4. **Standalone — One focused activity:** a dedicated native player for one text activity, reflection, presentation or learning game. Choices include Branching Scenario, Crossword, Sort Paragraphs and the new text-only Studio types. Use **Add Row** to plan multiple Standalone activities. In **Preview & Export**, choose which activity to preview or select several to download as separate H5P files. A Branching Scenario is one activity with several decision paths and outcome screens, even when its teaching task spans several learning objectives. In its Blueprint row, choose a primary learning objective and optionally check other objectives to cover in the same scenario. **Layers** sets the decision depth; **Choices** sets the minimum choices at each decision. Final decisions may use more distinct options from the source, up to six. Review every path before sharing.

The black outline and check identify the selected card. These sketches explain navigation and structure; they are not screenshots of generated questions. Use Step 5, **Preview & Export**, to experience the actual saved content. Canvas LTI has a separate **Mixed Activity** layout and does not use the four H5P package layouts.

## Back to AI Plan Configuration

After questions have been generated, **Back to AI Plan Configuration** returns to the top of setup: **ASSESS / SUPPORT / GAMIFY**, followed by the visual layout selection. It opens AI Auto Mode and preserves the selected teaching purpose, layout, additional instructions, and existing questions. Blueprint rows are reconciled with the current saved question inventory, including edits made in Review. The editable **Question Plan** is below the setup controls.

Returning to configuration does not call AI, regenerate questions, or delete content. Generate a new plan only when you want new recommendations. A layout change is separate: CREATE first asks about incompatible plan rows, then asks before removing incompatible existing questions. Cancel either confirmation to leave the current layout and questions unchanged. Save the Blueprint to persist your configuration changes.

## Read and edit Blueprint rows

After adding or deleting questions in **Review**, the left sidebar and Blueprint & Generate results use the current saved question inventory. Selecting **Back to AI Plan Configuration** reconciles the Question Plan counts and rows with those current questions while preserving matching row details such as focus and difficulty. Review the reconciled plan before generating again.

Each row normally connects a question type, learning objective, count, pedagogical intent, Bloom level, difficulty, focus area, and rationale. Expand Blueprint details to see why the row was recommended. Edit rows when the type is unsuitable, the focus duplicates another row, or the difficulty does not match the learners.

Goal coverage follows the chosen activity: a resource must teach the required concepts, an open-response activity must elicit meaningful learner engagement, and an assessment must support its real answer and evaluation mechanism. CREATE does not invent an answer key or rubric for a reading, reflection, notes or recording contract that has none. If you explicitly request checking or grading answers, the selected type must support that behavior. A goal mention in teacher notes does not supply missing learner-facing coverage.

To generate **Find the Words**, **Advanced Fill in the Blanks**, **Flashcards**, **Structure Strip**, **Cornell Notes**, **Information Wall**, **Personality Quiz**, **Advent Calendar**, **Game Map**, **Impressive Presentation**, **KewAr Code**, **Speak the Words**, or **Speak the Words Set**, choose **Standalone** or **Canvas LTI → Mixed Activity** and select that type in the Blueprint. These thirteen Studio types author pure text; speech activities use the learner microphone during playback. A deck, a 24-door calendar, a map with several stages or a multi-slide presentation counts as one activity. They do not accept an AI request to create images. If the type is absent, check the delivery format and teaching purpose before changing the prompt.

**SUPPORT** offers Structure Strip, Cornell Notes, Information Wall, Impressive Presentation and KewAr Code. **GAMIFY** offers Personality Quiz, Advent Calendar and Game Map. **ASSESS** offers Advanced Fill in the Blanks, Speak the Words and Speak the Words Set. The seven new scaffold/resource/outcome types have no right/wrong answer key; Game Map has one correct answer at each checkpoint. Describe the reading, writing task, outcomes, door content, stages, slides or QR text you need in the row's instructions, then review every generated field. Use the question count to plan multiple Standalone activities in AI Auto Mode.

AI Auto Mode sends the selected layout to the planner and checks the returned types before applying the Blueprint. Standalone AI Auto Mode can plan activities for several learning objectives. An incompatible AI response produces a validation message; retry or edit the plan manually.

Choose **No Learning Objective** only for an intentionally custom activity. That row must include a non-empty Custom Prompt so CREATE has enough task context. The custom prompt is saved with the Blueprint and used during question generation; a row with neither a valid objective nor a custom prompt cannot be saved or generated.

The sum of row counts is the number of questions to generate. Keep at least one planned question per objective. A row count represents repeated generation from that row's configuration; subpoint alignment can split one recommendation into more focused rows.

## Plan a Find the Words activity

Use **Find the Words** with a vocabulary objective, such as recognizing key terms in the assigned material. If the review says the draft did not follow the instructions and the selected objective asks learners to explain, calculate, or compare, choose a question type that lets learners perform that task. To keep the word search, link a focused vocabulary objective. Use correctly spelled single words for the grid.

## One-time instructions

Additional instructions affect the current Blueprint or generation request. Use them for audience, terminology, scenario constraints, exclusions, tone, or required emphasis. Do not paste API keys, student records, or other sensitive data. Course prompts are the better place for reusable behavior.

## Spoken-response Blueprint rows

For **Speak the Words** or **Speak the Words Set**, choose **ASSESS** and **Standalone** or **Canvas LTI → Mixed Activity**. State the question or sequence, the recognition language and equivalent accepted answers in the row instructions. A Speak the Words Set counts as one activity even when it has several tasks. The generated content contains text only, with no authored audio or images. Review every accepted alternative and test microphone recognition in Chrome before sharing. A score reflects the recognized answer text, not pronunciation or fluency.

## Generate questions

After approving the Blueprint, start generation. Live progress is optional: you can leave the tab or refresh, and CREATE checks the saved task automatically. Questions retain the Blueprint order when the completed batch is saved. CREATE provides the objective, focus area, relevant evidence, and a compressed memory of existing questions to reduce repeated stems, scenarios, answer patterns, and misconceptions.

**AI review** is on by default. To test generation, turn it off beside **Generate Questions**. This skips optional review even in a mixed batch. CREATE still validates the question format and marks eligible results **AI review skipped** in **Review**. Material-image questions, Audio narration and activities that use saved media templates still receive their required AI review. A retry keeps the original batch setting.

CREATE saves the current Blueprint before starting generation. If that save fails, generation stops before existing questions are replaced or new generation begins. Correct the incomplete row or the validation message, save again, and then retry generation.

CREATE also checks assigned materials before replacing existing questions. Pending, failed or missing materials block material-grounded generation and leave existing questions in place. A deliberately selected custom-prompt-only row with non-empty instructions can generate without course evidence; merely having a Custom Prompt does not bypass the material check.

If any question exceeds the generation time limit or fails its checks, the batch is not published and the existing questions remain available. Check the saved task result before starting another generation.

Generation can still produce incorrect or weak content. Always complete Step 4, Review, before using or exporting the result.

On the results page, choose **Preview & Export** to open the saved Quiz, **Review** in the workflow navigation to check or edit the questions, or **Back to AI Plan Configuration** to revisit setup. **Generation Prompt Analysis** is collapsed by default; **Show Details** opens the technical information when needed.

## Regenerate without duplication

Regeneration should target a different subpoint or framing and receives recent question history. Add a concise instruction when the desired difference is specific, such as a new scenario, a higher Bloom level, or a misconception that has not been tested. Verify the result; duplication avoidance reduces repetition but cannot guarantee uniqueness.

## Explore more native H5P activities

Choose **Explore AI activities** below the Blueprint workflow to open Studio's **Create with AI** flow with this Quiz's saved objectives and questions as context. Use it for charts, presentations, media templates and other native types beyond the standard Quiz question picker. It creates an independent Studio draft, not additional Blueprint rows. Review and download that activity in Studio; the original Quiz, evidence references and question counts remain unchanged.


## Recover question generation and safely replace questions

**Generation task status** tracks the original generation after a refresh, lost connection, or reopened learning object. It never submits another AI generation just to recover status. The browser stores only an opaque request identifier for this recovery, not your teaching prompt. If the connection is unavailable, choose **Check task status** after reconnecting. Signing in again may be necessary after your session expires.

**Replace Existing Questions** keeps the saved questions visible in Review throughout generation. CREATE prepares the whole new batch first, then replaces the saved list only when every question succeeds. **Add New Questions** saves the questions that pass their checks, even when some questions in the batch fail. **Checked questions saved; some need attention** lists the failures. Review the saved questions or choose **Retry unfinished questions** to reuse the checked work and generate only the unfinished items. This retry requires the original Blueprint and unchanged saved content. If you need to change the instructions, edit the Blueprint and start a new task for the items you still need. A prepared draft or live text preview is not yet a saved question.

An open Review edit or recovered draft in this Learning Object disables **Replace Existing Questions**. Save, cancel, or resolve **Recovered unsaved edits** in Review before replacing the list; **Add New Questions** remains available. CREATE checks again just before starting in case you opened an editor while the Blueprint was saving. Edits in a different Learning Object do not block this one. If a batch already running elsewhere replaces the list, Review retains your local edits in the recovery area rather than saving them to retired question IDs. Save or download those edits before refreshing the page.

If any question fails during replacement, no questions pass during an addition, the server restarts and the task lease expires, or the saved content changes during generation, the batch is not published. **Saved questions preserved** explains the result. When available, **Retry unfinished questions** reuses checked drafts from the failed task. Recovery reports the existing task's result and does not resume unfinished model work after a server restart.

Leaving the page lets generation continue. To stop a running batch, select **Stop generation** above the progress panel. Your saved questions stay available. If CREATE has already started saving the batch, wait for the save to finish. If the service restarts, the page checks the saved task status and reports an interruption once it confirms the old task has ended.

## Close unregistered request

**Close unregistered request** appears only after the server reports that no saved task receipt exists for that request. It asks the server to close that unused request identifier so a delayed submission cannot start later, then allows you to submit a new request. It does not cancel an accepted generation task. If the original request was accepted meanwhile, CREATE returns its actual task and continues checking that result instead.

## Plan native Summary, surveys, timelines, and charts

**H5P Summary**, **Questionnaire**, **Timeline**, and **Chart** can be generated in **Column**, **Interactive Book**, **Standalone**, or **Canvas LTI → Mixed Activity**. They are absent from **Question Set**. Choose **ASSESS** for H5P Summary and **SUPPORT** for the other three. One set of statement groups, survey, timeline or chart counts as one activity. Use source materials containing actual dates for Timeline and actual positive numeric values for Chart. Pure text generation does not create images or invent missing dates and measurements. H5P Summary differs from the existing Accordion-style Summary.

If Timeline reports that it needs source material that explicitly dates events, open **Blueprint details → Focus Area** and point to a dated case that fits the learning objective, or assign material that dates the events you want to cover. A course term or slide footer does not establish when an event happened. For a process with ordered steps and no calendar dates, choose **GAMIFY → Ordering**.

## Plan an Audio Recorder prompt

Choose **SUPPORT — Support learning** and **Audio Recorder** in **Column**, **Interactive Book**, **Standalone**, or **Canvas LTI → Mixed Activity**. **Question Set** excludes it. Each row item is one recording activity. In the row instructions, state what learners should explain or reflect on using the selected materials. AI writes the recording prompt and teaching explanation, not an audio file or accepted-answer key.

Review **Recording prompt**, then test native Record, Pause, Continue, Done, listening, Download and Retry. Suggested speaking time is guidance; this type has no author-configurable duration limit or recognition language. Audio Recorder does not transcribe or automatically grade speech. Learners must allow microphone access and download their local PCM16 WAV before retrying or leaving; CREATE does not automatically save or submit it. If the type is missing, check the teaching purpose and delivery format before rewriting your instructions.

## Plan text Drag and Drop

Choose **GAMIFY — Gamify learning** and **Text Drag and Drop** in any of the five supported formats, including **Question Set**. Each row item is one activity containing 2–6 text pairs. State the source concepts to associate and any hint requirements in the row instructions. AI creates draggable texts, target labels, source explanations and optional hints; no background image, coordinates or generated media is required.

Review every pair for a unique, evidence-supported association. Edit the human pair fields in Review, then Save and reload before Preview. Moving or removing a pair keeps its explanation and hint with it and updates the grouped pair answer key. Test incorrect and correct placements, **Check** feedback and **Retry** in the native player. The existing Matching type remains a separate choice.

## Selecting an Image Pair matching template

In **Manual Mode**, choose **GAMIFY — Gamify learning** and **Image Pair** with **Standalone** or **Canvas LTI → Mixed Activity**. Column, Interactive Book and Question Set exclude it. Normal generation and the saved Studio conversation have completed staged acceptance.

Save your own Studio game with **2–100 teacher-defined pairs**, real local images, required task instructions and the retry choice you intend. Choose **Saved Studio activity → Use saved media template** and wait for the fixed version in **Saved media template**; an earlier pin can also be selected. **Reload saved templates** refreshes sources after correction and save. Missing, foreign, incomplete or wrong-type templates block Blueprint save and generation before any existing questions are replaced. Source edits or deletion do not change the pinned copy.

Add the row manually, link an objective or provide a Custom Prompt and attach processed course text. AI Auto Mode does not assign Image Pair automatically. The count is games, not pairs or files. AI writes the outer task/explanation and adapts only the existing required pairing instructions, within **2,000 plain text characters**, without HTML or URLs. Images, matching answers, order, alternative text, retry/localization and full licenses remain teacher-owned. AI does not inspect images or establish a new matching key.

Test actual matches and **Check** in native Preview. Runtime points are graded; a missing written answer key does not make this game ungraded. **Retry** depends on the teacher's saved setting. Use the official editor for media, pair-association or setting changes.

Pairing instructions must use **single-line text**, within **2,000 characters**. Generated line breaks become spaces; an overlong task must still be shortened before pinning. If saved instructions contain line breaks, rewrite them in the official editor as one line with spaces between words, **Save**, choose **Reload saved templates** and pin the corrected source. The Blueprint's outer task and explanation may remain multiline.

## Selecting an Image Juxtaposition comparison template

In **Manual Mode**, choose **SUPPORT — Support learning** and **Image Juxtaposition** with **Standalone** or **Canvas LTI → Mixed Activity**. Column, Interactive Book and Question Set exclude it. Normal generation and the saved Studio conversation have completed staged acceptance.

Save an owned Studio comparison with **both real local images**. Select **Saved Studio activity**, choose **Use saved media template** and wait for its fixed version in **Saved media template**; an earlier pinned version may be selected directly. If the source is unavailable or incomplete, finish and save its two images, then **Reload saved templates**. A missing or wrong-type template blocks Blueprint saving and generation before any existing questions are replaced. Source edits or deletion leave the pinned copy unchanged.

AI Auto Mode does not allocate Image Juxtaposition automatically. Add its row manually, link a learning objective or provide a Custom Prompt and attach the processed course text. A row item is one comparison activity. AI writes source-grounded task/explanation and revises only the existing optional comparison description, within **2,000 plain text characters**. Images, before/after assignment, labels, alternative text, slider settings and complete licenses remain protected. It does not inspect images or invent visual differences.

Preview the comparison handle and reading before sharing. This ungraded resource has no answer key or automatic all-viewed completion and is excluded from the Mixed Activity grading denominator. Use the official editor to change the images, labels or slider configuration; do not ask the text-revision lane to make those changes.

## Selecting an Image Hotspots reading template

In **Manual Mode**, choose **SUPPORT — Support learning** and **Image Hotspots** in **Column**, **Interactive Book**, **Standalone**, or **Canvas LTI → Mixed Activity**. **Question Set** excludes it. Normal generation and the saved Studio conversation have completed staged acceptance. Interactive Book uses healthy 1.11 rather than the incomplete 1.13 runtime.

Save your own Studio source with a real local background, **1–20 hotspots**, at least one existing **Text** body per hotspot and at most **40 Text bodies total**. The first lane uses a **predefined icon (preset icon)** only; uploaded image icons, audio, video and remote content cannot be pinned. Existing local popup images can remain. Choose the source under **Saved Studio activity**, select **Use saved media template** and wait for its fixed version under **Saved media template**. Alternatively select an earlier pinned version. Use **Reload saved templates** after correcting and saving an incomplete source.

AI Auto Mode does not allocate Image Hotspots automatically. Add its row manually, link a learning objective or supply a Custom Prompt, and attach the processed source materials. Each row item counts one complete activity. A missing, unavailable or wrong-type template blocks saving and generation before existing questions are replaced. Later editing or deletion of the Studio source does not change the pinned version.

Describe the source-grounded popup reading you want. AI updates only existing optional headers (120 plain text characters each) and required, nonempty Text bodies (2,000 each). It preserves the background and popup images, coordinates including zero, region and child order, native identities, alternative text, settings and complete licenses. It does not inspect images or choose new hotspot positions. Preview the result, check every text/region association yourself and reload it before sharing. This is ungraded reading, with no automatic all-viewed completion.

## Selecting an Agamotto reading template

In **Manual Mode**, choose **Agamotto** under **SUPPORT — Support learning** with **Column**, **Interactive Book**, **Standalone**, or **Canvas LTI → Mixed Activity**. **Question Set** excludes it. Choose an owned activity under **Saved Studio activity**, select **Use saved media template**, and wait for the fixed version in **Saved media template**. Alternatively select a previously pinned version. Use **Reload saved templates** after completing and saving the real images in Studio. An eligible source has 2–50 images; an empty draft is not a usable template.

AI Auto Mode does not assign Agamotto automatically. Add the row manually and select its media, link a learning objective or enter a Custom Prompt, and attach the relevant processed materials. Each row item is one reading activity, not one image. Save the Blueprint before generating: a missing, unavailable or wrong-type template blocks generation before any existing questions are replaced. The selected copy stays fixed when the original Studio activity changes or is deleted.

Describe the source-grounded reading focus. AI changes only the existing heading, item labels and reading descriptions, with bounds of 120, 60 and 2,000 characters respectively. Every existing slot remains attached to its teacher-selected image. Images, alternative text, order, native child identities, settings and licenses stay unchanged; AI does not inspect images or create media. Review the saved result in native Preview and reload it before sharing. Agamotto is ungraded.

## Use your own media from H5P Studio

A **Saved media template** is a fixed copy of one of your own saved H5P activities of the same type as the Blueprint row. CREATE uses the media and settings from that copy. AI adapts the supported text, such as existing reading descriptions or question instructions.

If the list is empty, choose **Open H5P Studio (new tab)**. In Studio, choose **New blank activity** or **Import .h5p**, complete the activity with your media, and choose **Save**. Return to your Blueprint and choose **Reload saved templates**. Select the activity under **Saved Studio activity**, then choose **Use saved media template**. The copied version appears under **Saved media template**. To reuse an earlier copy, select it directly from that list.

## Selecting a Memory Game media template

In **Manual Mode**, choose **Memory Game** under **GAMIFY** with Column, Interactive Book, Standalone or Mixed Activity. Select an owned **Saved Studio activity**, choose **Use saved media template**, and wait for the fixed version in **Saved media template**. Alternatively choose a version that you pinned earlier. Save and Generate retain that exact version reference; later Studio edits do not replace it. A missing template blocks Blueprint saving and generation before any existing questions are replaced.

AI Auto Mode does not assign Memory Game automatically. Add its row yourself and choose the media. Its count is the number of activities, not the number of image pairs. Describe the teaching focus in the learning objective or custom prompt. AI adapts existing card descriptions while preserving real images, pair relationships, alternative text and settings. It does not inspect images or create new ones. If the template cannot load, use **Reload saved templates** or complete the source in Studio before pinning again.

## Selecting a Find the Hotspot target template

In **Manual Mode**, choose **GAMIFY → Find the Hotspot** with **Column**, **Interactive Book**, **Standalone** or **Mixed Activity**. Question Set excludes it. Select your **Saved Studio activity**, choose **Use saved media template**, then wait for its fixed version under **Saved media template**. The source must have a real local background, 1–20 teacher-defined hotspots and meaningful existing **1–255 single-line** task instructions. AI Auto Mode does not assign this activity without your explicit template choice. Each count is one visual question, not the number of regions.

Link a learning objective or provide a **Custom Prompt** and attach processed course materials. Ask for source-grounded wording for the **same teacher-defined target**. AI cannot inspect the image, choose a new correct region, move shapes, change feedback or create media. The outer task is limited to 2,000 plain text characters and its optional manual explanation to 5,000; the native instructions remain within 255. This bounded normal workflow and the saved Studio conversation have completed staged acceptance.

A missing, unavailable or wrong-type pin blocks saving and generation **before any existing questions are replaced**. The pinned copy survives Studio source edits or deletion. If source admission refuses protected text or overlapping correct/incorrect bounding boxes, correct the teacher activity in the official editor, **Save → Reload saved templates → Use saved media template**. Generated native line breaks become spaces; saved native text with raw or decoded line breaks must be repaired before pinning. Same-correctness overlaps are permitted; the AI never repairs geometry.


## Selecting a Multimedia Choice image-choice template

In **Manual Mode**, choose **ASSESS → Multimedia Choice** and **Column**, **Interactive Book**, **Question Set**, **Standalone** or **Mixed Activity**. Select an owned **Saved Studio activity**, choose **Use saved media template**, and wait for the fixed **Saved media template** version. Its summary shows **image options** and unique **image files**, not card pairs. AI Auto Mode does not allocate Multimedia Choice without your explicit saved-template selection. Normal generation and the saved Studio conversation have completed staged acceptance.

Link an objective or use a nonempty **Custom Prompt** with processed course materials. Each count produces one complete question, not one option. The selected base version survives Blueprint save and reload. A missing, foreign or wrong-type version blocks saving and generation **before any existing questions are replaced**. Editing or deleting the Studio source leaves the pinned copy unchanged.

AI revises only the existing **1–2,000-character question body**, preserving its original written visual target and teacher answer meaning. It cannot inspect or replace images, alter options, change correctness, rewrite protected alternative text or change scoring and retry settings. Use the official editor to change those teacher-owned fields. For refused source text, complete the activity and choose **Save → Reload saved templates → Use saved media template**. Fix protected plain-input line breaks, overlong visible text or unsupported formatting there; do not ask AI to repair the visual answer.

The fixed template also keeps the teacher's native activity title and complete metadata. A generated outer **Task description** or CREATE display label is separate. If the **content title** is refused because an official-editor save would change it, review and correct it in Studio, **Save**, reload the saved activity and pin a new template before generating. AI cannot rename the saved native activity.


## Selecting a Dictation recording template

In **Manual Mode**, choose **ASSESS → Dictation** with **Standalone** or **Canvas LTI → Mixed Activity**. Column, Interactive Book and Question Set exclude healthy Dictation 1.3.9. Select your **Saved Studio activity**, choose **Use saved media template**, and wait for its fixed version under **Saved media template**. The summary shows **sentences** and unique **audio files**; each count produces one complete activity, not one sentence or recording. Normal generation and the saved Studio conversation have completed staged acceptance.

Link a learning objective or supply a nonempty **Custom Prompt**, and attach processed materials. Ask for source-grounded instructions for the **same existing listening task**, within **1–2,000 plain text characters**, allowing multiple lines. AI Auto Mode does not allocate Dictation without an explicit saved template. AI cannot listen to or generate recordings, alter teacher transcription answers or alternatives, change sentence descriptions, reorder sentences, rewrite feedback/settings or rename the native activity.

A missing, foreign or wrong-type pin blocks saving and generation **before any existing questions are replaced**. Blueprint save/reload keeps the selected base version; Studio source edits or deletion do not change that fixed copy. CREATE checks stable protected text before AI runs. If imported text changes when saved or a native title is refused, review it in the official editor, **Save**, reload the activity, then **Reload saved templates → Use saved media template** to pin a new fixed version. Valid literal quotes and Chinese remain supported; AI does not rewrite the source to make it eligible. Protected transcripts allow 1,000 visible characters; other native plain inputs generally 255. Do not insert raw or decoded line breaks into those single-line protected inputs; the editable task instructions can be multiline.

Dictation is graded by the native player against teacher-owned transcripts, with partial credit and saved typo/punctuation settings. **No microphone or speech recognition is required.** The null separate authored key is not a non-graded flag. 听写蓝图需要固定教师已有录音模板；AI 只改原听写说明，不改标准答案。正常流程与保存后 Studio 对话流程已完成分批验收。

Dictation packages and **Advanced H5P Editor** retain the fixed template title and its existing matching alias. The Learning Object name labels CREATE and its download filename. 听写蓝图保留教师活动标题，学习对象名称是独立标签。

## Selecting an Image Sequencing image template

In **Manual Mode**, choose **GAMIFY → Image Sequencing**, with **Standalone** or **Canvas LTI → Mixed Activity**. Select an owned **Saved Studio activity**, choose **Use saved media template**, and wait for its fixed **Saved media template** version. The summary shows **image positions** and unique **audio files**. Each count produces one full activity. AI Auto Mode cannot invent an unbound media template. Normal generation and the saved Studio conversation have completed staged acceptance.

Link an objective or supply a nonempty **Custom Prompt** with processed course materials. Request source-grounded wording for the same existing ordering target, in **one line of 1–2,000 plain text characters**. Teacher images, correct source order, captions, optional audio, settings and full native metadata stay fixed. Missing, foreign or wrong-type pins block saving and generation **before any existing questions are replaced**. Blueprint save/reload keeps the fixed version; editing or deleting its Studio source does not change that copy.

If the source is refused, correct unstable text or the native title in the official editor, **Save**, reload, then **Reload saved templates → Use saved media template**. AI does not repair the visual key. 图片排序蓝图需要固定教师图片模板；AI 只改说明，不改图片顺序或答案。 Use native Preview to check the learner order, Check, partial credit and saved Retry/Resume/Show Solution settings.


## Selecting a Find Multiple Hotspots diagram template

In **Manual Mode**, choose **GAMIFY → Find Multiple Hotspots**, with **Standalone** or **Canvas LTI → Mixed Activity**. Choose an owned **Saved Studio activity**, select **Use saved media template** and wait for its fixed **Saved media template** version. The summary distinguishes total **hotspots**, the background **image file** and the server-derived required count, for example **3 hotspots · 1 image file · find 2**. It does not display a model-authored answer. Each count produces one complete activity. AI Auto Mode cannot invent an unbound template. The bounded normal Blueprint and saved Studio conversation workflows have completed staged acceptance.

Link an objective or supply a nonempty **Custom Prompt** with processed course materials. Request source-grounded wording for the same original visual target in **1–2,000 single-line plain text characters**. The background, region geometry, correct flags, order, completion threshold, hotspot name and feedback, copyright and complete native metadata stay fixed. Missing, foreign or wrong-type pins block saving and generation **before any existing questions are replaced**. Blueprint save/reload retains the immutable version even if its Studio source is later edited or deleted.

If the source is refused, review it in the official editor, **Save**, reload, then **Reload saved templates → Use saved media template**. Use Preview to verify the actual target regions and completion rule yourself. 多热点蓝图需要固定教师图像模板；AI 只改原任务说明，不改正确区域、完成数量或反馈。

## Selecting a Virtual Tour scene template

Use **Manual Mode → SUPPORT → Virtual Tour (360)** with **Standalone** or **Mixed Activity**. Choose **Saved Studio activity**, then **Use saved media template**. A summary such as **3 scenes · 5 reading slots · 4 image files · 3 audio files · 1 video file · 1 text track** reports the server's saved scene/reading inventory and unique media-file counts, not a score or number of media appearances.

The immutable template reference survives Blueprint save and reload. A missing, foreign or wrong-type template blocks generation **before any existing questions are replaced**. A row may use a custom prompt without a learning objective, while preserving the same teacher tour and reading inventory. Automatic planning does not invent an unbound tour or new media. The normal saved-template workflow has completed staged acceptance. 虚拟漫游蓝图必须固定教师已有场景模板；缺少模板时不会替换已有问题。

## Selecting an Interactive Video template

Use **Manual Mode → SUPPORT → Interactive Video** with **Standalone** or **Mixed Activity**. Choose an owned **Saved Studio activity**, then **Use saved media template**. The summary shows reading slots, unique video files/text tracks and whether submission is configured; these counts do not promise a score. Each row count creates one complete activity. The bounded normal and saved Studio conversation workflow has completed staged acceptance.

Link a learning objective or supply a nonempty **Custom Prompt**, and attach processed course materials. Ask to revise every existing timed **Text** body from those sources while retaining the original teacher topic and target. New text is plain multiline, **1–2,000 characters per body**, within the **12,000-character aggregate reading/context budget**. A longer original can remain only unchanged. AI cannot create video, captions, interactions or timestamps, or change teacher questions, keys, feedback, submission, timing, navigation, settings or full metadata/licenses.

The immutable template survives Blueprint save/reload and later Studio source edits or deletion. A missing, foreign or wrong-type template blocks generation **before any existing questions are replaced**. Automatic planning cannot invent an unbound template. If refused, review the source in the official editor, **Save**, reload, then **Reload saved templates → Use saved media template**. Check the saved activity's native questions and **Submit answers** before using any grade: reading-only/zero-max or no-submit activities are ungraded, while manual grading remains pending. 交互视频蓝图必须固定教师已有视频模板；AI 只改已有定时阅读文字，不改视频、答案或提交规则。

## Selecting a Collage or Image Slider template

Use **Manual Mode → SUPPORT → Collage** or **Image Slider**, choose an owned **Saved Studio activity**, then **Use saved media template**. Column, healthy Interactive Book, Standalone and Mixed Activity are compatible; Question Set and Course Presentation do not admit these installed child libraries. Each row count creates one complete resource.

The immutable template pin survives Blueprint save and reload. Material status must be **completed** before generation uses it. Missing, foreign, wrong-type or unsuitable saved templates fail before paid generation or replacement of existing questions. If refused, correct the activity in the official editor, **Save**, reload and pin a new saved template. A large original activity may exceed the bounded AI lane even when manual authoring remains available. The bounded normal generation and saved Studio conversation workflows have completed staged acceptance.

## Plan an Audio narration

Choose **SUPPORT → Audio** with **Column**, **Interactive Book**, **Standalone**, or **Canvas LTI → Mixed Activity**. Question Set excludes Audio. Each row count creates one complete listening resource, not one sentence. Audio uses generated speech from an authorized **OpenAI-compatible speech provider** and needs no saved media template, image or learner microphone. Check that your account can use a speech service before choosing it; chat-only model access is insufficient.

Assign completed course materials and an objective, or supply a clear **Custom Prompt** for a deliberately custom activity. Request the language, audience, focus, sequence and exclusions, keeping the narration body within **3,800 plain-text characters**. CREATE inserts the fixed spoken **“This audio uses an AI-generated voice.”** disclosure before checking the complete script. Text drafting, independent review and accepted speech synthesis can each use provider credits. A rejected draft does not become a listening activity merely because it contains a filename.

In Studio's separate conversation workflow, approve the **Activity plan** before generation. That planning card stays outside the spoken narration; request the learner's listening content in the script. Audio must explain the required concepts in the narration itself. For length review, CREATE supplies a whitespace-separated body count excluding the fixed disclosure; it is not a universal word count or audio-duration measurement.

A rejected text review stops before speech synthesis. Refine the requested coverage or length before explicitly starting a new attempt. An unknown result is different: check the same saved task first so an unresolved operation is not purchased again.

After generation, inspect **Narration script (read only)** and the source references in Review, then use native Preview to listen. Audio is ungraded and contributes no points to Mixed Activity. Use **Regenerate narration and audio** to change the script and recording together. If generation reports an unknown outcome, check the same saved task or request rather than creating another operation; uncertain speech is not automatically purchased again. Audio has completed staged workflow acceptance through separate real-service and local UI/RAG checks. The new native recording also passed exported-package browser playback controls. This is composite evidence, not one continuous provider-and-browser application run. Sound quality, pronunciation and audio/transcript alignment still need instructor review.

## Plan an IFrame Embed reading

Choose **SUPPORT → IFrame Embed** with **Column**, **Interactive Book**, **Standalone**, or **Canvas LTI → Mixed Activity**. Question Set excludes it; Course Presentation also cannot embed this installed library. Each row count creates one complete ungraded reading, not one paragraph. No **Saved media template**, image, audio or website address is needed.

Assign completed materials and a learning objective, or enter a **Custom Prompt** for a deliberately custom row. Describe the audience, language, source focus and exclusions. AI writes the complete **Reading text**, task and activity notes; CREATE saves the local TXT document. Keep the reading within **6,000 characters**, the task within **2,000** and optional notes within **5,000**, before and after Unicode normalization. Do not ask the model to invent a file path, HTML document or remote source URL.

In **Review & Edit**, inspect and edit **Reading text** against the source references, then **Save** and use native Preview. Literal angle brackets and URL text remain printable text. Check the last paragraph by scrolling inside the reading. This resource has no accepted answer or score. The bounded normal and saved Studio conversation workflows have completed staged acceptance. Actual local text/PDF/DOCX import, RAG, editing, preview, Accept changes, reload and export checks passed with deterministic AI responses. Separate real-provider semantic draft/review checks passed; these are composite evidence, not one live-provider application run.

## Selecting an AR Scavenger template

Use **Manual Mode → SUPPORT → AR Scavenger** with **Standalone** or **Mixed Activity**. Choose your owned **Saved Studio activity**, review its complete **Template AR reading text**, then choose **Use saved media template**. Every row count produces one complete AR activity. A missing binding blocks generation before replacement; **AI Auto Mode cannot invent a template binding**.

AI Auto Mode excludes template-based activities even after you have pinned a saved template. Stay in **Manual Mode**, select the AR row and its saved template, link the learning objective and enter the **Focus Area**, then choose **Generate 1 Question**. Manual Mode selects the Blueprint configuration; AI still drafts and independently reviews the reading. If an automatic plan returns a template-based type, use this Manual Mode path instead of retrying the same automatic request.

Describe the selected course evidence and the revision while keeping the existing marker topics. AI revises all existing enabled introduction/outro and direct marker AdvancedText readings, not child questions or answers. New reading is at most **2,000 characters per slot** and **12,000 total**; a longer original may remain only unchanged. The outer task is at most **2,000** and optional explanation **5,000**, using plain text without authored HTML or URLs. Markers, patterns, models/resources, media, geometry and native scoring stay protected.

If the saved source is refused, complete its local assets and compatible children in the official editor, **Save**, then **Reload saved templates** and pin a new copy. Review every reading and the actual camera interaction, questions and **Quit and show evaluation** before teaching. The bounded saved-template normal and saved Studio conversation workflows have completed staged acceptance. Actual local material-import/RAG, reading, camera, Accept changes, reload, export and Link checks use deterministic AI responses and a synthetic camera source. Separate real-provider semantic draft/review checks passed; these are composite evidence, not one live-provider application run. This does not establish physical-camera behavior or certify teacher visual answers.
