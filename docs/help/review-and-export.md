# Review, Edit, and Export

Step 4, **Review**, is the required human quality-control stage after generation. A question can be grounded in a source and still be ambiguous, inaccurate, too easy, or unsuitable for the intended learners. Step 5, **Preview & Export**, separates the learner-facing experience and delivery actions from question editing.

## Reviewing material-image questions

A material-image **Multiple Choice** displays the reviewed source image with text options. Check that the visible diagram is clear, the question actually requires it, exactly one answer is defensible and the explanation and feedback agree with that answer. The independent visual check reads the same pixels used for drafting; it can still miss errors. Do not treat a passed check as certification of the whole source document.

Source references retain the selected material, PDF page or DOCX image identity and supporting retrieved text. The saved question keeps its reviewed image with its answer. A missing or changed image is an integrity problem; do not replace it with an unrelated thumbnail or a text-only interpretation.

The complete first-wave visual question is **read-only**: image, question, options, correct key, feedback and alternative text remain together. Per-question **Edit** and **Regenerate** are unavailable for it. To change the visual task, return to the Blueprint, select the intended image and generate a new question. In native Studio, create a new activity. Existing saved-template image activities retain their separate protected editing rules.

Use native Preview to check wrong and correct responses, the score and **Retry**, then inspect the downloaded **H5P** package. Normal delivery follows Multiple Choice’s Column, Interactive Book, Question Set and Mixed Activity support; native Studio can create standalone Multiple Choice. **PDF and Markdown export are blocked** for Learning Objects containing these image-dependent questions. Choose H5P; a text-only handout would omit a required diagram.

图片题复核：核对真实图片、唯一正确答案、反馈和来源。首批图题整题只读；要改题请从蓝图重新生成，不要沿用旧视觉复核结论。

## Review order and completeness

In **Review**, select a question number in **Questions** to jump to its card. On wide screens, this list appears beside the question cards. Use **Hide context** to give the question cards more room.

Questions appear in the generation plan order. Review all generated items, including any added or regenerated questions. Check the prompt, answer key, distractors, explanation, hint, feedback, objective, source evidence, and compatibility with the selected target where those fields apply.

Check goal coverage against the actual activity contract. A resource needs substantive learner-facing explanations; an open-response activity needs relevant prompts and response structures; a scored activity needs a sound answer and evaluation mechanism. Do not add a key or rubric merely because the objective uses a verb such as explain. Supplied answers and criteria must still be correct, and an explicit request to assess correctness must be supported. For activities with saved media and native child questions, text checks preserve the original scoring and do not verify the media itself. These checks do not prove learner mastery.

Once questions are saved, the Quiz is complete and you can open **Preview**. **Review** is optional and available whenever you want to check, edit, or reorder questions. Save any edits you want to see in Preview.

## Questions marked Needs your review

A **Needs your review** label means the AI check doubted this question after its automatic rework, and CREATE kept it for you instead of discarding it. Expand the note under the question header to read the AI observations. Edit or regenerate the question if you agree; AI notes can be wrong. Review these questions before export.

## Cancel edits and delete questions

**Cancel** discards the current question's unsaved changes, including options, feedback and explanations, and restores its saved version immediately. **Save** keeps the changes. Deleting a question opens a confirmation dialog; cancel that dialog to retain the question.

## Recovered unsaved edits

Open question edits remain available when you switch workflow tabs or leave and return to a Learning Object in the same browser session. They are kept in memory and cleared when you sign out or change accounts, so save them before refreshing, closing the page, or signing out; the browser warns when unsaved Review edits are present. These local edits are separate from saved AI generation tasks, which can recover after a refresh.

If another batch publishes or a question is removed while you are editing, **Recovered unsaved edits** keeps your draft outside the saved question list. It is not included in learner previews or exports. **View recovered content** shows the question, nested options, feedback, answer and explanation. **Copy draft** copies this content; **Download draft** saves a JSON recovery file to keep before a refresh.

**Save as new question** adds the recovered content with a new question ID and retains its objective when that objective still exists. It does not overwrite the retired question. Review the newly saved question and its evidence before export: recovery is a manual addition and does not recreate AI source grounding. If the current layout does not support the type or its original objective was removed, copy or download the draft and use Add Question with a compatible type and current objective. Failed recovery keeps the draft available; check the saved list before retrying when the result is unconfirmed. **Discard edits** asks for confirmation before removing the recovery copy.

## Reorder questions

Use **Move up** or **Move down** on a question card in Review. Each successful move saves the new order automatically. Select **All Objectives** and finish or cancel any question edit first; moving is disabled while a filtered subset or edit is active. If saving fails, the existing order stays in place and an error appears.

## Multiple-choice answer modes

**Single answer** allows one correct option. **Multiple answers** allows two or more correct options and exports as an H5P multiple-choice activity with multiple correct choices. Make the wording clear when learners must select more than one answer.

Answer-level fields can include a hint shown before checking, feedback shown when an option is selected, and feedback shown when it is not selected. Test the complete feedback experience, not only the correct-answer marker.

New AI multiple-choice drafts with option feedback receive an additional AI feedback check before saving. It checks answer consistency and calculations, and each explanation must match its original option and answer flag. CREATE adds the selected/not-selected verdict from that answer flag, so leaving an incorrect option unselected receives the appropriate feedback. A rejected answer is not silently replaced with a different answer key; refine the instructions and regenerate. For explicitly declared ordinary arithmetic, CREATE also calculates the expressions locally and rejects false equalities, division by zero or unsupported expressions before saving. This covers bounded numeric arithmetic, not all mathematical prose, symbolic algebra or the truth of course premises. An empty calculation list is not evidence that mathematics was verified. This extra check adds generation time and model usage and can still miss errors, so instructor review remains required. It does not rewrite older saved questions automatically.

## Add or regenerate a question

The Add Question dialog follows the current delivery target and format compatibility. AI Generate uses the selected objective plus optional one-time instructions. Manual mode lets you enter content directly. Regeneration replaces or supplements content according to the action shown in the interface, so re-check the answer key and evidence afterward.

Material-grounded regeneration retrieves current evidence and saves its source references with the new question. Failed retrieval stops the replacement and preserves the original question. Intentionally custom-prompt-only questions retain that mode and their instructions when regenerated.

**AI Generate** in Add Question waits for the actual saved result, including feedback checks that take longer than 30 seconds. Its controls are locked while generation runs. A successful result refreshes the list and closes the form. If you refresh or navigate away, the saved task is recovered automatically without repeating the AI request. If CREATE says the result is unconfirmed, use Check task status after reconnecting because the original request may still finish. If it says **Question Saved** but the list could not refresh, refresh the page instead of generating a duplicate.

When you select an objective and enter **Custom Prompt**, the prompt narrows the task. Specify the scenario, required facts, or exclusions; novelty guidance should stay within those constraints. The multiple-choice feedback check also checks whether the draft follows that request. An instruction-check failure saves no new question; your instructions remain available to refine and retry. Always check the final topic yourself because AI checks can still miss a mismatch.

## Inspect question evidence

Open a question's evidence graph to trace the question to its learning objective, relevant subpoint, source material, and cited excerpt. Select an evidence node to preview its source. Evidence should support both the question and the correct answer; a topically related excerpt is not sufficient.

Newly generated or regenerated questions retain references to every retrieved excerpt supplied for that question, including a fourth or later excerpt. Several references may point to different pages of the same material. Assigning a material alone does not mean it was retrieved or used. Source previews keep the available page, section and chunk information so you can check each excerpt. Older saved questions are not automatically updated; regenerate and review an affected question to refresh missing source references.

## Pre-export checklist

- No duplicate or near-duplicate questions remain.
- Every correct answer is defensible from the cited source or intended course knowledge.
- Distractors are plausible but unambiguously incorrect.
- Wording, accessibility, and reading level fit the audience.
- Feedback does not reveal an answer too early.
- Coverage Map shows the intended balance across objectives and materials.
- Every question type is supported by the selected target and format.

## H5P export

H5P export creates a downloadable `.h5p` package. Column and Interactive Book support mixed content, Question Set supports a smaller assessment-oriented subset, and each Standalone package contains one activity. A Canvas LTI/Mixed Activity learning object can contain types that are not valid in one downloadable H5P package; CREATE warns before an H5P export from that configuration.

Before downloading, CREATE checks declared runtime files and dependencies. Missing required assets stop the export with an explanation instead of producing an incomplete package. Branching Scenario is available again with the upgraded native runtime and editor. Test each branch and ending before delivery, and verify the package in your target H5P host.

Open **Preview & Export** to check the questions using CREATE's shared H5P review engine. Column and **Mixed Activity** load the minimal H5P core and question libraries once, then render each question with its actual H5P controls in the same page. **Standalone** types can appear alongside other questions because they are isolated H5P players with separate runnable instances, not children of an official H5P Column. Question Set and Interactive Book retain their container previews.

**Advanced H5P Editor** opens an independent Studio draft using the official H5P runtime. Studio edits do not automatically update CREATE questions. The same native H5P builder is still used for package export and Studio conversion. Preview uses the current question content rather than the version in a separately edited Studio draft. Preview does not create a saved Studio item.

## Standalone activities

For a Standalone quiz with several activities, use **Preview activity**, select a question in the **Question overview**, or use **Previous question** and **Next question** below the player. All three controls follow the learning objective filter.

Select **Export to H5P**, tick the activities you want or use **Select all**, then choose **Download selected**. Each selected activity downloads as a separate .h5p file. If your browser blocks multiple downloads, use the individual file buttons below the selection.

## Test the learner preview

**Current question set** in Preview & Export uses the same installed H5P theme, fonts and question controls as the Studio saved preview. CREATE's surrounding headers and question labels can differ. H5P controls retain their native colours. In **Question Set**, test **Next question** and **Previous question** after checking an answer, then **Finish**, **Show solution** and **Retry**. Retry clears the learner responses; it does not delete or regenerate saved questions.

For multiple-choice **Multiple answers**, try both a partial selection and all correct choices. Column and Interactive Book currently score this activity as one point for the whole question; Question Set scores the correct choices individually. Compare the same container when checking scores. In Interactive Book, answering a question updates its completion marker and summary; visiting a page alone does not complete its questions.

Flashcard **Turn** reveals the back with the installed H5P card transition. Single Choice Set uses **Next question** after feedback in CREATE's generated activities. Question Set success/failure videos are optional author-supplied media, so a result page without an ending video is expected when none is configured. Studio changes to media or behaviour are independent of the CREATE question records.

## PDF and Markdown export

导出 PDF 或 Markdown：在 **Preview & Export** 选择格式，再选择 **Questions**、**Answers** 或 **Combined**。题目修改后需重新导出。

PDF and Markdown exports can include questions only, answers only, or a combined version. Use questions-only for a learner handout and answers/combined for review or facilitation. These are snapshots: edits made after download require a new export.

PDF uses an embedded font for common mathematical symbols and keeps a question together when it fits on a page. Long questions may continue onto another page. Check the downloaded document before printing, especially for scripts outside the font's supported range. PDF and Markdown avoid adding a second option letter when a complete sequential A/B/C list already has labels.

PDF exports preserve printable content appropriate to each type. Saved-media activities such as Dictation use the outer task and Activity Notes; they do not reproduce their audio or private teacher answer keys. Mark the Words includes the statement without revealing the marked answers; Fill in the Blank uses printed blank lines instead of internal `$$` markers; Single Choice Set includes every subquestion and option; Documentation Tool includes its pages and response fields; Summary includes its knowledge points; and Essay includes the essay topic. Answer and combined exports add the corresponding answer or instructor-review guidance.

For **Find the Words**, PDF and Markdown include the vocabulary list; the interactive H5P activity creates the grid, so the documents do not reproduce its randomized positions. **Advanced Fill in the Blanks** includes the passage and options for each blank; answer exports give each accepted answer in blank order. **Flashcards** includes every card question and optional hint, with card answers added only in Answers or Combined. Questions-only exports omit the card answers.

The eight further text-only types also have substantive PDF and Markdown exports. **Structure Strip** includes section guidance and relative weights; **Cornell Notes** includes the reading and cue, notes and summary prompts; **Information Wall** includes every panel's property/value pairs; **Advent Calendar** includes all 24 doors; **Impressive Presentation** includes every text slide. **KewAr Code** includes its exact encoded text, while the native H5P player generates the QR graphic. **Personality Quiz** includes its questions and choices; Answers or Combined adds outcome descriptions and answer-to-outcome associations as facilitation notes. **Game Map** includes every stage and option, with correct answers and explanations added only in Answers or Combined. Questions-only exports hide those game answer keys and outcome associations. The seven non-scored types use **Activity Notes**, explicitly stating that there is no right/wrong answer key.

There is no course question export to Word. Documentation Tool's native document export is for learner-written responses within that activity, rather than a Word answer key for other question types.

**Speak the Words** and **Speak the Words Set** print each task with its recognition language and response space. Questions-only PDF and Markdown omit accepted answers. Answers and Combined include every accepted alternative, grouped under its task for a set. A printable file does not listen to or score audio; use the native preview for **Push to speak**, microphone permission, recognition and set navigation.

**H5P Summary** prints every statement group and hint, with a stable shuffled choice order; Answers and Combined identify each correct statement with the matching printed label. **Questionnaire** prints every survey question, required flag and choice, without a right/wrong answer key. **Timeline** preserves source date precision and ranges with every event's text. **Chart** prints a data table with exact labels and values rather than recreating an interactive graphic. Questionnaire, Timeline and Chart use **Activity Notes** in answer exports and do not acquire a correctness score.

**Arithmetic Quiz** exports a practice settings sheet in PDF and Markdown. It explains that the native runtime randomly generates the problems and computes answers; printable exports do not invent a fixed worksheet or answer key. The interactive preview shows actual wrong/correct feedback, the final score and **Retry**. **Course Presentation** exports every slide title and text; Answers and Combined use **Activity Notes** because reading slides are ungraded. Verify slide navigation in the native preview and after saving or reload.

**Audio Recorder** exports the complete recording prompt and device/download guidance in PDF and Markdown. Answers and Combined use **Activity Notes**, with no right/wrong answer key or recognized-answer alternatives. A printable file cannot record or play audio. In native Preview, allow the microphone, use **Record**, **Pause**, **Continue** and **Done**, listen to the result, then **Download** its local PCM16 WAV. **Retry** asks for confirmation and clears the current recording. Download before retrying or leaving the page; CREATE does not transcribe, automatically grade, upload or submit learner recordings. Save and reload the text prompt separately from the learner's local recording.

When a **Column** includes **Audio Recorder** alongside media or a local **IFrame Embed** reading, **Preview & Export** can open the activities in separate players on the same scrolling page. This lets the recorder request the microphone while the other activities load independently. The selected export layout stays **Column**.

**Text Drag and Drop** prints a lettered text bank, numbered target labels, optional hints and written match space in PDF and Markdown. The bank is rotated so matching row positions do not reveal the answers. Questions-only omits pair solutions and explanations; Answers or Combined includes every correct letter-to-target mapping and its source explanation. The grouped answer key stays with the pairs during edits and reordering. Use native Preview for actual dragging, Check feedback, scoring and Retry; paper exports do not recreate the interactive layout or require an image.

## Canvas export

Use **Connect to Canvas** to authorize your Canvas account, then choose a course and module for the learning object. CREATE uses the UBC GenAI Toolkit for Canvas authorization and API requests, including token refresh and loading all pages of courses and modules. If Canvas asks you to reconnect, reconnect Canvas and retry; your CREATE login and saved learning object are separate. Disconnecting Canvas removes the local connection and attempts to revoke its authorization in Canvas. If Canvas is unavailable, you can also revoke CREATE access from your Canvas account settings. An administrator must configure the Canvas Developer Key permissions and install the CREATE LTI tool when instructor accounts cannot install tools themselves.

Canvas export opens the Canvas connection and destination workflow. It requires a valid Canvas connection and appropriate permissions. Canvas LTI supplies the secure Canvas launch, learner identity and grade-return boundary. CREATE's Mixed Activity player supplies the learner rendering. The course Preview runs without requiring Canvas. Canvas delivery uses its own launch path with LTI authentication and grade passback; check the deployed activity separately when comparing it with the course Preview. This is different from uploading a standard H5P package into Canvas.

If Export to Canvas says the CREATE LTI tool is unavailable or its setup is incomplete, ask the CREATE or Canvas administrator to check the LTI Developer Key, install the tool in the selected course, and configure the public launch URL. Keep the selected course and module, then retry after the setup is corrected. A 500 Internal server error needs the CREATE server log from the time of the failed export; the message alone does not identify the failed step.

## If export fails

Confirm the learning object contains questions, the selected types are compatible, and the Canvas connection is active when applicable. Retry once after saving recent edits. If the failure persists, report the target, format, export type, visible error, and the question type that was being exported.


## Recover an AI question addition

An AI addition in Review uses a saved generation task. You can refresh or return to the learning object while it runs; **Generation task status** checks its result without repeating the AI request. A question appears in the saved list only after the full task succeeds. A failed or interrupted task preserves existing questions. If status is unavailable, restore your connection and choose **Check task status** before trying to generate again.

### Connecting Canvas when creating a course

When Canvas is configured, Create Course includes an optional Canvas step even before you connect your account. Choose Connect to Canvas there, or connect from Export to Canvas. You can skip linking and create a local course. If the sign-in window is blocked, allow pop-ups for CREATE and try again.

## Reviewing template-based Image Pair

**Image Pair** shows the actual **Saved activity** version, **image pairs**, **image files** and native library. Edit the outer task within **2,000 plain text characters** and **Explanation (optional)** within **5,000**. Saving these fields leaves the saved pairing instructions unchanged; regenerate to revise those instructions from selected sources. The required native instructions cannot be cleared. Normal generation and the saved Studio conversation have completed staged acceptance.

Choose **Open native preview**, drag images to the teacher-defined matches or use the native keyboard controls, then **Check**. Correct matches earn points from the teacher's saved associations. **Retry** appears only when the teacher enabled it; **Show Solution** appears for an incomplete score. Test incorrect and correct matches and the saved retry choice. Both images and their matching associations, order, alternative text, copyright, full licenses and settings stay protected. AI does not inspect images or verify that their meanings establish the intended pair.

This game is graded at runtime and contributes to the Mixed Activity grading denominator. It has no separate written answer key in CREATE. **Standalone** and **Mixed Activity** support it; Column, Interactive Book and Question Set exclude it. One item is one game, not one point per image file.

PDF and Markdown retain the outer task and **Activity Notes**. Notes explain runtime matching scores and conditional retry; they do not reproduce native images, pairing instructions or visual answers, and do not expose private version IDs or file paths. Use the native preview or H5P package for the full game. If its version cannot load, reload Review and check your saved owned template rather than replacing it with an empty game.

The native instruction field is **single-line text**, up to **2,000 characters**. AI line breaks become spaces, while the outer task/explanation can remain multiline. In CREATE's **Advanced H5P Editor**, literal quotes, ampersands, comparison symbols and entity-looking wording survive Save and reopen without the earlier 255-character restriction. If the saved source contains line breaks, correct its instructions to one line with spaces between words, **Save**, **Reload saved templates** and pin again. Recheck the actual wording and the unchanged teacher pairings in Preview.

## Reviewing template-based Image Juxtaposition

**Image Juxtaposition** shows the actual **Saved activity** version, **two comparison images** and native library. Edit the outer task within 2,000 plain text characters and **Explanation (optional)** within 5,000. Saving these fields leaves the saved comparison description unchanged; regenerate to revise only that existing reading from selected sources. Its normal and saved Studio workflows have completed staged acceptance.

Choose **Open native preview**, move the comparison handle with a pointer and try Home, End and arrow keys. Read the description alongside both images and compare it with the cited course material. Check the text/image association yourself: AI does not inspect images or certify before/after visual changes. Both images, their assignments, labels, alt/image titles, identities, complete metadata/licenses, slider start including zero, orientation, color and accessibility settings stay protected.

CREATE's player restores literal saved comparison labels for screen readers (ARIA). Exported H5P packages retain the original upstream library: another H5P host may announce encoded label characters, such as an ampersand, rather than the teacher's literal label. Check label announcements in the actual delivery host; CREATE's Preview repair does not establish accessibility on an external host.

There is no correctness score, written answer key or automatic all-viewed completion result. Moving the slider is not a verified learner response. Mixed Activity excludes Image Juxtaposition from its grading denominator. It supports only Standalone and Mixed Activity; Column, Interactive Book and Question Set exclude it.

PDF and Markdown preserve the outer task and **Activity Notes** only. They do not reproduce the saved comparison description, images, labels, slider or private file paths, and do not invent a visual answer key. Use native Preview or the H5P package for the full resource. If its version cannot load, reload Review and verify your owned template rather than replacing it with an empty comparison.

## Reviewing template-based Image Hotspots

**Image Hotspots** shows the actual **Saved activity** version, its hotspot count and native library. Edit the outer task and optional explanation using plain text within 2,000 and 5,000 characters respectively. Saving these fields leaves the saved popup headers, Text bodies and media unchanged; regenerate to revise reading from the selected sources. Its normal workflow and saved Studio conversation have completed staged acceptance.

Choose **Open native preview** and activate each existing hotspot to read its popup headers and bodies and inspect any existing popup images. Compare the text with the cited source and verify its association with the image region yourself. AI preserves the background, popup media, coordinates including zero, hotspot and child order, native identities, alternative text, behavior and complete licenses; it does not inspect images, move regions or create media. The current lane requires predefined icons and excludes uploaded image icons, audio, video and remote content.

There is no correctness score, answer key or automatic “all hotspots viewed” completion event. Mixed Activity excludes Image Hotspots from its grading denominator. Opening and closing popups does not verify a learner response.

PDF and Markdown include the outer task and **Activity Notes** only. They do not reproduce the native popup headers or Text bodies, background or popup images, coordinates, private file paths or a visual answer key. Use native Preview and the H5P package for the full popup-reading activity. Column, Interactive Book, Standalone and Mixed Activity are supported; Question Set is excluded. Interactive Book uses healthy 1.11 rather than the incomplete 1.13 runtime. If a saved version cannot load, reload Review and check the owned template instead of replacing it with an empty activity.

## Reviewing a template-based Agamotto

**Agamotto** shows the actual **Saved activity** version, its image count and native library. Edit the outer task and optional explanation as plain text. Saving these fields leaves the saved heading, labels, reading descriptions and media unchanged; regenerate to revise existing reading text from the selected sources. AI keeps all image associations, item order, alternative text, slider settings, native identities and licenses. It does not inspect images or make new ones.

Choose **Open native preview** and move the slider or use arrow keys to visit every image and read its description. Compare the written text with the cited material and check its association with each image yourself. Visiting every image records completion without points; no numeric score or right/wrong answer key is available. Mixed Activity excludes this ungraded resource from its grading denominator. Check the intended delivery before sharing.

PDF and Markdown contain the outer task and **Activity Notes** only. They do not reproduce the saved native heading, item labels, reading-description body, images or optional audio, and they do not invent visual solutions. Use native Preview and the H5P package for the complete image-reading resource. Column, Interactive Book, Standalone and Mixed Activity are registered; Question Set is excluded. If the saved version cannot load, reload Review and check the owned template rather than substituting an empty activity.

## Reviewing a template-based Memory Game

**Memory Game** shows its actual **Saved activity** version, including title, pair count and native library. Edit the task and optional explanation as plain text. These edits preserve the result version and its card descriptions; regenerate to adapt descriptions using the selected materials. Images, associations, teacher-supplied alternative text and native settings remain unchanged. **Open native preview** plays the actual game; match pairs and use **Reset** to start again. Native completion is 1/1, not a per-pair written score.

PDF and Markdown include the task and **Activity Notes** for this saved-media activity. They do not reconstruct its images, expose internal file paths or invent a written answer key. Use native Preview and the H5P package to check and deliver the image-card interaction. Memory Game supports Column, Interactive Book, Standalone and Canvas LTI Mixed Activity; Question Set excludes it. If a saved version is unavailable, reload Review and check the owned template rather than replacing it with empty cards.

## Reviewing template-based Find the Hotspot

**Find the Hotspot** shows the actual **Saved activity**, hotspot count, image-file count and native library. Edit its outer **Task description** and **Explanation (optional)** within 2,000 and 5,000 plain text characters. Saving these fields preserves the immutable result and leaves the saved native instructions unchanged; regenerate to adapt those instructions from selected sources. Normal generation and the saved Studio conversation have completed staged acceptance.

Choose **Open native preview** and click the teacher image using a pointer. The first selection immediately submits the response and reports **0/1 or 1/1**; no Check button is needed. **Retry** resets the native attempt and is enabled by default. This activity is graded at runtime and contributes to the **Mixed Activity grading denominator**, despite having no separate written answer key. Native keyboard hotspot answering is unavailable. AI preserves the teacher background, coordinates, correct regions, order, feedback, popup settings and licenses; it does not inspect the image or certify the visual key.

PDF and Markdown include the outer task and **Activity Notes**. They do not recreate the background, native instructions, regions or visual answer key and do not expose private version IDs or file paths. Use native Preview or the H5P package for the complete question. Column, healthy Interactive Book 1.11, Standalone and Mixed Activity are supported; Question Set is excluded. If the source is refused, fix its single-line task or protected text and any mixed-correctness region overlap in the official editor, **Save → Reload saved templates → pin again**. If the saved result cannot load, reload Review and check the owned template rather than replacing it with an empty question.


## Reviewing template-based Multimedia Choice

**Multimedia Choice** displays the actual **Saved activity**, **image options**, unique **image files** and exact native library. Its optional header may reuse an option image, so three options can still use three files. In Review, edit **Task description** within **2,000 plain text characters** and **Explanation (optional)** within **5,000**. Saving these outer fields leaves the saved native question body unchanged; regenerate to revise that body from selected materials. Manual Add reuses the chosen fixed template without changing its images or options. Normal generation and the saved Studio conversation have completed staged acceptance.

Body regeneration keeps the original saved native activity title and complete metadata. Review's outer **Task description** and the CREATE display label do not rename that title. If a template is refused for its **content title**, review and correct the title in the official Studio editor, **Save**, reload and pin a new saved template; AI does not silently repair protected titles.

Use **Open native preview**, select the actual teacher-defined choices, then choose **Check**. Checkbox questions allow partial credit; radio and single-point questions have a maximum of1. **Retry** depends on the teacher's saved setting. The native activity is graded even though CREATE stores no separate written answer key. Its actual maximum contributes to the **Question Set** or **Mixed Activity grading denominator**; option count, image count and private-reference presence do not define that maximum. Review image meaning, feedback and correctness yourself; AI does not inspect or certify the visual key.

**PDF and Markdown** keep the outer task, optional explanation and **Activity Notes**. They do not reproduce the saved question body, images or choices, expose private version IDs or paths, or fabricate a visual answer key. Use native Preview and the H5P package for complete playback. All five delivery formats are registered, including Column and healthy Interactive Book1.11. If the saved version cannot load, reload Review and check the owned template in Studio instead of substituting an empty activity.


## Reviewing template-based Dictation

**Dictation** shows its **Saved activity**, sentence and unique audio-file counts, and healthy **H5P.Dictation 1.3** library. It supports **Standalone** and **Mixed Activity** only, with normal generation and saved Studio conversation acceptance completed. In Review, **Task description** allows **2,000 plain text characters** and **Explanation (optional)** allows **5,000**. Saving these outer fields leaves the saved native listening instructions unchanged. Regenerate to revise those existing instructions from selected materials while keeping the same listening target. Manual Add reuses the fixed teacher template.

Use **Open native preview**, play each teacher recording, type the words, and choose **Check**. The native player can award partial credit from the preserved transcripts and spelling alternatives; saved typo and punctuation settings apply. **Retry** and **Show Solution** follow teacher settings. **No microphone or speech recognition is needed.** Recordings, slower variants, transcription answers, sentence descriptions, feedback, order, settings, native title, complete metadata and licenses remain teacher supplied. AI does not listen to audio or certify its match to the transcription. Inspect both yourself before sharing; sentence/audio-file counts do not define the native grading maximum.

If a saved source is refused for protected text or **Content title**, correct it in Studio's official editor, **Save**, reload, then **Reload saved templates → Use saved media template**. Transcript inputs support 1,000 visible characters and other native plain inputs generally 255; quotes and ampersands are supported, but protected single-line input breaks must be repaired. AI does not rename or silently repair teacher metadata. Reload Review or check the owned source if the fixed version cannot load.

**PDF and Markdown** keep only the outer task, optional explanation and **Activity Notes** for this saved listening activity. They do not reproduce recordings, saved native instructions, teacher transcripts or spelling alternatives, expose private version IDs/audio paths, or invent an answer key or score. Use the native activity for complete listening playback and grading. 听写纸质导出只含外层任务和活动说明，不含录音、听写标准答案或私有路径。

For **Dictation H5P export** and **Advanced H5P Editor**, the native title stays the teacher's saved activity title, including any existing matching title alias. The CREATE **Learning Object** name and download filename remain separate; changing them does not rename the native activity. 听写包与高级编辑器保留教师活动标题；CREATE 学习对象名称是独立标签。

## Reviewing template-based Image Sequencing

**Image Sequencing** displays the **Saved activity**, **image positions**, unique **audio files** and exact native library. In Review, **Task description** allows **2,000 plain text characters**, and **Explanation (optional)** allows **5,000**. Saving these outer fields leaves the saved native ordering instructions unchanged; regenerate to revise those instructions from selected materials. Manual Add reuses the fixed teacher template. Normal generation and the saved Studio conversation have completed staged acceptance.

Choose **Open native preview**, arrange the images and use **Check**. The native player scores correct image positions and can award partial credit. **Retry**, **Resume** and **Show Solution** follow the teacher's saved settings. Images, correct order, captions, alternate task, optional recordings, native title, metadata and licenses remain teacher supplied. Inspect the actual images and answer order yourself; AI does not certify the visual answer.

**PDF and Markdown** keep the outer task, optional explanation and **Activity Notes**. They do not reproduce images, saved native instructions, captions, optional audio, private IDs/paths or the teacher ordering key, and do not invent a grade. Use the interactive activity for complete playback. 图片排序纸质导出只含外层任务和活动说明，不泄露教师排序答案或私有路径。 H5P export and **Advanced H5P Editor** keep the teacher's native title and existing matching alias separate from the CREATE Learning Object name.


## Reviewing template-based Find Multiple Hotspots

**Find Multiple Hotspots** shows the **Saved activity**, total **hotspots**, background **image file**, required **find** count and exact native library. **Task description** allows **2,000 plain text characters**, and **Explanation (optional)** allows **5,000**. Editing these outer fields leaves the saved native instructions unchanged; regenerate to revise them from selected materials. Manual Add reuses the fixed teacher template. Normal generation and the saved Studio conversation have completed staged acceptance.

Choose **Open native preview** and select the teacher-defined target regions with a pointer. Inspect accumulated correct-region points, the required total, partial credit and Retry behavior. The background, geometry, correct flags, order, completion threshold, hotspot name and all feedback, copyright and complete native metadata remain teacher supplied. AI does not certify the visual answer, and native keyboard hotspot answering is unavailable.

**PDF and Markdown** retain the outer task, optional explanation and **Activity Notes**. They do not reproduce the diagram, region coordinates or answer key, native instructions, feedback, private version IDs or media paths, and do not invent a grade. Open the interactive activity for the actual image, answers and scoring. H5P export and **Advanced H5P Editor** retain the teacher's native title and existing matching alias separately from the CREATE Learning Object name. 多热点纸质导出不泄露正确区域、答案或私有路径；请在原生预览检查教师图像和评分。

## Reviewing template-based Virtual Tour reading

The Virtual Tour card shows the actual saved version, scene/reading-slot counts and unique media-file counts. You may edit the outer **Task description** and optional **Explanation**. Editing those outer fields leaves native scene descriptions and reading popups unchanged; use regeneration to revise the saved reading. Open **native preview** to inspect all scenes, routes, reading, protected child practice and media. The root tour is ungraded even when it contains a scored practice child. This saved-template normal and Studio conversation workflow has completed staged acceptance.

**PDF** and **Markdown** retain the outer task, explanation and **Activity Notes**. They do not reproduce panoramas, scene descriptions, popup bodies, routes, recordings, video, text tracks, private version IDs, child answers or a fabricated tour score. Use the interactive activity for the full tour. 虚拟漫游纸质导出不泄露私有场景、媒体路径或内嵌练习答案，也不伪造评分。

## Reviewing template-based Interactive Video reading

**Interactive Video** shows the saved activity, existing reading slots, unique video/text-track files and submission configuration. **Task description** and **Explanation (optional)** are outer CREATE fields; editing them leaves native timed Text bodies unchanged. Use regeneration to revise every existing reading body from selected materials, or reuse the fixed teacher template in Manual Add. This bounded normal and saved Studio conversation lane has completed staged acceptance.

Choose **Open native preview** and inspect the actual video, captions, all reading, questions, feedback, navigation and **Submit answers**. AI preserves teacher media, timing, keys, title and complete metadata; it does not watch, listen to or transcribe the video. A null separate authored key does not decide grading. Positive automatic scores require an eligible native root submission. Reading-only/zero-max and no-submit activities are ungraded; manual-grading responses or unavailable score state remain pending. A child answer or video ending is not a submitted root grade. Check each child's saved Retry controls rather than assuming a new global Retry button.

**PDF and Markdown** retain the outer task, optional explanation and **Activity Notes**. They do not reproduce video, timed native reading, interaction timing, caption/media paths, private IDs or teacher questions/answers/feedback, and do not invent an automatic score. Use the interactive activity for playback and native submission. 交互视频纸质导出只含外层任务和活动说明，不泄露私有媒体、定时阅读或教师答案；自动评分以原生提交为准。

## Reviewing Collage and Image Slider descriptions

**Task description** and **Explanation (optional)** are outer CREATE fields. Editing them leaves the saved native descriptions unchanged; use regeneration to revise descriptions from the selected materials. The read-only list and Preview show the selected saved resource. If descriptions cannot load, reload and check the saved template rather than substituting an old list.

Both activities remain ungraded in native Preview and Mixed Activity. The bounded normal generation and saved Studio conversation workflows have completed staged acceptance. Collage viewing and Slider navigation do not create a submitted score, answer key or Retry flow. Preview the images and navigation, inspect the descriptions and verify accessibility in the intended host.

**PDF and Markdown** retain the outer task, optional explanation and **Activity Notes**. They do not reproduce private descriptions or images, expose media paths or saved-version IDs, or invent a visual answer key. Use native Preview and the H5P package for the complete activity. 拼图与图片滑块纸质导出只保留外层任务和活动说明；描述内容请在所选版本的只读列表与原生预览中检查。

## Reviewing generated Audio

**Audio** shows the complete **Narration script (read only)**, including its opening **“This audio uses an AI-generated voice.”** disclosure. Check source references and listen in the native H5P preview. Use **Play**, **Pause** and the progress bar to seek or return to the beginning. The Review transcript panel does not itself play sound. No learner microphone or speech recognition is required; listening is ungraded, with no answer key, score or scored Retry exercise.

For Audio created in a saved Studio conversation, its approved **Activity plan** stays outside the spoken narration. Check the transcript for the requested listening content, not a repetition of that instructor-facing planning card. Each required goal needs substantive coverage in the narration itself. CREATE supplies the reviewer with a whitespace-separated body count excluding the opening disclosure; that count does not measure duration or define words for every language.

A rejected narration review produces no new speech recording for that candidate. Read the reported content, coverage or length issue, refine the instructions, and explicitly request a fresh attempt when ready. If the result is unknown rather than rejected, check the same saved request before starting another operation.

You may edit the outer listening task and activity notes while keeping the saved script and recording together. To change spoken words, choose **Regenerate narration and audio** and describe the revision; CREATE must review the new script and generate matching saved audio. An old recording is not silently attached to changed text. If the result is unconfirmed, use **Regenerate** with the same instructions to check the same saved request. The saved question is kept; a different operation can spend additional credits. No automatic speech retry or replacement recording is bought during Preview or export.

H5P export includes the saved WAV for compatible **Column**, **Interactive Book** or **Standalone** content; **Question Set** excludes it. Canvas **Mixed Activity** retains the published version's audio even when a later question revision is accepted, and excludes Audio from its grading denominator. **PDF and Markdown** include the full narration transcript and **Activity Notes**, without embedding audio, exposing private file paths or inventing answers. Listen and check the intended host before sharing. Audio has completed staged workflow acceptance through separate real-service and local UI/RAG checks. The new native recording also passed exported-package browser playback controls. This is composite evidence, not one continuous provider-and-browser application run. Sound quality, pronunciation and audio/transcript alignment still need instructor review.

## Reviewing IFrame Embed reading

In **Review & Edit**, inspect the complete **Reading text**, task and source references for **IFrame Embed**. Choose **Edit** to change the reading, task or optional explanation, then **Save**. Reading text is limited to **6,000 characters**, the task to **2,000**, and notes to **5,000**, before and after Unicode normalization. Incomplete Unicode, control characters and embedded byte-order marks block saving; shorten or correct the text instead of expecting it to be silently cut off. Literal `<tags>` and URL text stay printable text. There is no HTML or remote-source editor, media template or correct-answer field.

Choose **Open native preview** to inspect the saved local TXT document. Scroll inside its white reading frame, use the keyboard to reach the last paragraph, and test zoom, fullscreen and narrow screens. IFrame Embed is ungraded, with no score or scored Retry exercise. **Column**, **Interactive Book**, **Standalone** and **Mixed Activity** are compatible; Question Set and Course Presentation are not. Mixed Activity excludes it from the grading denominator.

H5P export must retain the complete local TXT asset. **PDF and Markdown** include the full reading and **Activity Notes**, without inventing an answer key. Playback portability differs from editing in another application: an external H5P editor may not expose or retain local TXT uploads when saving. Reopen the downloaded package and check the final paragraph after any external edit. The bounded normal and saved Studio conversation workflows have completed staged acceptance. Actual local text/PDF/DOCX import, RAG, editing, preview, Accept changes, reload and export checks passed with deterministic AI responses. Separate real-provider semantic draft/review checks passed; these are composite evidence, not one live-provider application run.

## Reviewing saved AR Scavenger reading

Review the complete **AR reading text** for the exact saved version: enabled **Start introduction**, each eligible **Marker N reading** and **End outro**. **Edit** changes only the outer task and explanation; it does not rewrite the saved reading, marker files, models or child answers. Use normal **Regenerate** to request a new complete reading revision from the immutable template. Missing reading projection shows an unavailable message; a title, filename or another version's text is not a substitute.

Choose **Open native preview**, allow the camera and scan the original teacher markers. HTTPS or localhost and a supported camera/browser are required; a retained child may separately need microphone permission. Check all retained models, media, questions, keys, feedback, completion, Retry controls and **Quit and show evaluation** yourself. A null separate answer key is not an ungraded classification: scoring follows the saved native source, manual grading remains pending, and only an eligible root submission can provide an automatic grade. Child events or restored completion alone are not a new root score.

Use **Standalone** or **Mixed Activity**, not Column, Interactive Book, Question Set or Course Presentation. H5P export retains the admitted local assets; reopen it in the intended host and test camera/marker access. Printable **PDF/Markdown** cannot reproduce scanning, models or certify visual answers; use the native activity to inspect protected content and scoring. The bounded saved-template normal and saved Studio conversation workflows have completed staged acceptance. Actual local material-import/RAG, reading, camera, Accept changes, reload, export and Link checks use deterministic AI responses and a synthetic camera source. Separate real-provider semantic draft/review checks passed; these are composite evidence, not one live-provider application run. Physical-camera behavior, visible model meaning and external Canvas grade submission remain outside this acceptance.
