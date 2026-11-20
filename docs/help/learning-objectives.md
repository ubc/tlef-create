# Learning Objectives

Learning objectives describe what students should be able to do after completing the learning object. They also define the minimum units of coverage used by the AI Blueprint.

Learning Objectives are Step 2 of the Learning Object workflow. The step becomes available after at least one course material is assigned to the object.

## Generate objectives from materials

Assign and finish processing the relevant materials first. In the Objectives form, select **Generate with AI**. Leave **Instructions (optional)** blank to ask CREATE for a complete, non-overlapping set, or add a focus, constraints, audience, desired level, or objectives that must be retained. CREATE analyzes document structure, evidence breadth, and Bloom's taxonomy before recommending objectives.

Generation is a draft, not approval. Check every objective against the intended curriculum and the source material.

## Safely replace learning objectives

When you replace a set of learning objectives, CREATE validates and saves the complete new set before switching the saved list. Invalid input, a failed save, or another edit during preparation leaves the previous objectives available. AI replacement also keeps the existing questions until the new objectives are ready; only a successful replacement clears the question list as described by the confirmation.

If replacement fails, inspect the existing Learning Objectives and Review tabs before trying again. Unpublished drafts and retired objectives are excluded from the current objectives, search, planning, and coverage. Existing questions may still refer to their original objectives after a manual objective replacement, so check their alignment before delivery.

## Understand the generation log

Before the first card appears, the status changes as CREATE reads the assigned materials, organizes teaching topics, and begins drafting. The placeholder card stays visible until the first title or objective text arrives.

When you generate your first set, **Learning Objectives** displays draft cards as titles, objective text, and subpoints arrive. CREATE may revise these cards during its coverage check. After saving, the final cards show the available source references and editing actions. If generation stops, check the error above the form. Your instructions stay in the form so you can adjust them and retry.

GPT-5 models use one output budget for both internal reasoning and the visible objective JSON. CREATE reserves a larger budget for these models. If OpenAI reports that the first request exhausted that budget before completing the draft, CREATE clears the incomplete draft and retries once with more room. If the retry also stops, check the visible error, try a processed-material subset, or select another configured model rather than repeatedly submitting the same request.

## Add existing or manual objectives

In the same Objectives form, switch to **Add Manually** to keep your own wording. Enter one objective per line, choose **Add Objective** or **Add Objectives**, then save the list. Manual entry is available while assigned materials are still processing. With processed materials, you can choose whether AI adds subpoints and links to source evidence after saving. Switch back to **Generate with AI** to draft from sources or select **Import Learning Objectives** when CREATE detects objectives pasted into the instructions.

When objectives already exist, select **Add New** to open the complete manual editor. Enter the objective text, optionally select Remember, Understand, Apply, Analyze, Evaluate, or Create, and add, edit, or remove custom subpoints before saving. The new objective is not written to the course until **Add Learning Objective** succeeds. Editing an existing objective opens the same fields.

An objective should use an observable verb and describe one coherent outcome. Avoid objectives that only say “understand” without showing what learners will demonstrate.

## Subpoints

Subpoints divide a broad objective into smaller assessable slices. They help the automatic question budget estimate breadth, help the Blueprint allocate focus areas, and help generation avoid repeatedly testing the same fact.

Related details can share a subpoint, but unrelated skills should usually become separate objectives. More subpoints can increase the automatic recommendation; they should represent meaningful coverage, not an attempt to force a larger quiz.

## Bloom level and difficulty

Bloom level describes the cognitive action expected by the objective. Higher-order levels such as apply, analyze, evaluate, and create can add coverage pressure to the automatic question recommendation. Difficulty is configured again at the Blueprint row because an objective can be assessed at more than one difficulty.

## Evidence and enrichment

Generated objectives already include source references and generation metadata, so they do not show a separate Enrich action. A manually added objective can be enriched from assigned materials; enrichment adds relevant metadata and references without replacing an instructor-entered Bloom level or instructor-entered subpoints.

Use the **AI Enrich** action beside a manually created objective when only that LO should be enriched. Enrichment keeps the objective wording and manual Bloom/subpoints. Regeneration may rewrite the objective and then refreshes its AI-generated subpoints and source evidence to match the new wording. Hover or focus an icon to read its action label before selecting it. Processed, assigned materials are required for both actions.

After you manually add an objective, a short tutorial highlights the sparkle button on the first manually added LO. AI-generated or imported/classified objectives do not trigger this tutorial. Select **Enrich this LO** to run enrichment immediately, dismiss the tutorial to keep the objective unchanged, or replay the tutorial later from **User Account → Restart Feature Tutorials**.

Use **AI Link Missing** when an existing objective has no subpoints or source references. CREATE first asks the configured model for structured enrichment and then uses a source-grounded inventory fallback if the model is unavailable or returns incomplete JSON. If neither path can retrieve source evidence, the error identifies material processing or empty preview text as the next thing to repair; retrying a model connection alone is not sufficient in that case.

Open a reference to confirm the excerpt actually supports the objective. A citation proves where evidence came from, not that the objective is pedagogically correct.

## Review checklist

- Each objective is measurable and written for the intended learners.
- Objectives are distinct rather than paraphrases of one another.
- Important source content is covered without turning every detail into an objective.
- Subpoints are specific enough to guide questions.
- Bloom levels match the action verbs and teaching purpose.
- Referenced evidence supports the claim and points to the expected source location.

## Editing and deleting objectives

Edit weak objectives before building the Blueprint. If an objective already has linked questions, editing or regenerating it asks whether those questions should also be regenerated. Select **OK** to update the linked questions after the objective is saved, or **Cancel** to save the objective while keeping the existing questions unchanged. Review any regenerated questions and their evidence before export.

Deleting a saved objective always opens a confirmation, even when it has no linked questions. Cancel keeps the objective. When linked questions exist, a separate dependent-question warning may follow according to your warning preference; disabling that extra warning does not disable the first deletion confirmation. Review the warning carefully because deletion can also remove the dependent questions.
