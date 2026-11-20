import { expect, test, type APIRequestContext, type FrameLocator, type Locator, type Page } from '@playwright/test';
import AdmZip from 'adm-zip';
import { buildTextLessonFixtureContent } from '../scripts/e2e-model-fixture.mjs';
import { runGroundedGenerationCase, skipTutorials, type GroundedCase } from './support/groundedGeneration';

// Real parsers, Qdrant writes/search/filtering, controllers, jobs and browser.
// Embeddings and model responses are deterministic: this tests evidence flow,
// source isolation and native playback, not semantic ranking or AI accuracy.
const api = 'http://localhost:8051/api/create';
const cases = [
  { kind: 'text', type: 'find-the-words', purpose: 'GAMIFY', library: 'H5P.FindTheWords 1.4', root: 'H5P.FindTheWords', code: 'RAGTEXT20261013', energy: 'SOLARA', sugar: 'GLUCORA', organism: 'VERDARA' },
  { kind: 'pdf', type: 'advanced-blanks', purpose: 'ASSESS', library: 'H5P.AdvancedBlanks 1.4', root: 'H5P.AdvancedBlanks', code: 'RAGPDF20261013', energy: 'LUMERA', sugar: 'SACCHARA', organism: 'HERBARA' },
  { kind: 'docx', type: 'flashcards', purpose: 'SUPPORT', library: 'H5P.Flashcards 1.7', root: 'H5P.Flashcards', code: 'RAGDOCX20261013', energy: 'RADIARA', sugar: 'NECTARA', organism: 'FOLIARA' },
  { kind: 'text', type: 'structure-strip', purpose: 'SUPPORT', library: 'H5P.StructureStrip 1.0', root: 'H5P.StructureStrip', code: 'RAGSTRIP20261013', energy: 'STRIPLUX', sugar: 'STRIPSUGAR', organism: 'STRIPLEAF' },
  { kind: 'pdf', type: 'cornell-notes', purpose: 'SUPPORT', library: 'H5P.Cornell 0.3', root: 'H5P.Cornell', code: 'RAGCORNELL20261013', energy: 'CORNLUX', sugar: 'CORNSUGAR', organism: 'CORNLEAF' },
  { kind: 'docx', type: 'information-wall', purpose: 'SUPPORT', library: 'H5P.InfoWall 0.4', root: 'H5P.InfoWall', code: 'RAGWALL20261013', energy: 'WALLLUX', sugar: 'WALLSUGAR', organism: 'WALLLEAF' },
  { kind: 'text', type: 'personality-quiz', purpose: 'GAMIFY', library: 'H5P.PersonalityQuiz 1.0', root: 'H5P.PersonalityQuiz', code: 'RAGPERSON20261013', energy: 'PERSONLUX', sugar: 'PERSONSUGAR', organism: 'PERSONLEAF' },
  { kind: 'pdf', type: 'advent-calendar', purpose: 'GAMIFY', library: 'H5P.AdventCalendar 0.3', root: 'H5P.AdventCalendar', code: 'RAGADVENT20261013', energy: 'ADVENTLUX', sugar: 'ADVENTSUGAR', organism: 'ADVENTLEAF' },
  { kind: 'docx', type: 'game-map', purpose: 'GAMIFY', library: 'H5P.GameMap 1.5', root: 'H5P.GameMap', code: 'RAGMAP20261013', energy: 'MAPLUX', sugar: 'MAPSUGAR', organism: 'MAPLEAF' },
  { kind: 'text', type: 'impressive-presentation', purpose: 'SUPPORT', library: 'H5P.ImpressPresentation 1.0', root: 'H5P.ImpressPresentation', code: 'RAGIMPRESS20261013', energy: 'IMPRESSLUX', sugar: 'IMPRESSSUGAR', organism: 'IMPRESSLEAF' },
  { kind: 'docx', type: 'kewar-code', purpose: 'SUPPORT', library: 'H5P.KewArCode 1.2', root: 'H5P.KewArCode', code: 'RAGQR20261013', energy: '能量甲', sugar: '糖分乙', organism: '植物丙🌱' }
];
type Case = GroundedCase;
test.beforeAll(() => { expect(process.env.CREATE_E2E_REQUIRE_RAG, 'Run with CREATE_E2E_REQUIRE_RAG=true to require actual source context in the model fixture.').toBe('true'); });
test.beforeEach(async ({ page }) => { page.setDefaultTimeout(20000); });

function sourceFact(item: Case) { return `${item.code}: ${item.organism} uses ${item.energy} to produce ${item.sugar}.`; }
function sourceRoles(item: Case) { return [['Energy input', item.energy], ['Stored sugar', item.sugar], ['Organism', item.organism]]; }
function nativePlain(value: string) { return value.replace(/<br\s*\/?\s*>/g, '\n').replace(/<[^>]*>/g, '').trim(); }

function verifyNormalizedContent(question: { content: Record<string, any>; correctAnswer: unknown }, item: Case) {
  const content = question.content;
  const fact = sourceFact(item);
  if (item.type === 'find-the-words') expect(content.wordList).toEqual([item.energy, item.sugar, item.organism]);
  else if (item.type === 'advanced-blanks') expect(content.correctAnswers).toEqual([item.energy, item.sugar]);
  else if (item.type === 'flashcards') expect(content.cards.map((card: { answer: string }) => card.answer)).toEqual([item.energy, item.sugar, item.organism]);
  else if (item.type === 'structure-strip') expect(content.sections).toEqual(sourceRoles(item).map(([title, term]) => ({ title, description: `${fact} Write about ${term} as ${title.toLowerCase()}.`, weight: 1 })));
  else if (item.type === 'cornell-notes') expect(content).toMatchObject({ readingText: fact, cuePrompt: `Record a cue about ${item.energy}.`, notesPrompt: `Explain the source role of ${item.organism}.`, summaryPrompt: `Summarize how ${item.sugar} is produced.` });
  else if (item.type === 'information-wall') {
    expect(content.properties).toEqual(['Term', 'Source role']);
    expect(content.panels).toEqual(sourceRoles(item).map(([title, term]) => ({ title, entries: [term, `${item.code}: ${title.toLowerCase()} for ${item.organism}.`] })));
  } else if (item.type === 'personality-quiz') {
    const names = [`${item.energy} reader`, `${item.sugar} reader`];
    expect(content.personalities.map((entry: { name: string }) => entry.name)).toEqual(names);
    expect(content.personalityQuestions).toHaveLength(2);
    for (const [index, entry] of content.personalityQuestions.entries()) expect(entry.answers).toEqual([{ text: `Review ${item.energy}.`, personalities: index === 0 ? names : [names[0]] }, { text: `Review ${item.sugar}.`, personalities: [names[1]] }]);
  } else if (item.type === 'advent-calendar') expect(content.doors).toEqual(Array.from({ length: 24 }, (_, index) => ({ title: `Glossary practice ${index + 1}`, text: `${fact} Practice ${index + 1}: explain ${sourceRoles(item)[index % 3][1]} in your own words.` })));
  else if (item.type === 'game-map') {
    expect(content.stages).toHaveLength(2);
    expect(content.stages.map((stage: { options: Array<{ text: string; isCorrect: boolean }> }) => stage.options.find(option => option.isCorrect)?.text)).toEqual([item.energy, item.sugar]);
    for (const stage of content.stages) expect(stage.explanation).toBe(fact);
    expect(question.correctAnswer).toEqual([item.energy, item.sugar]);
  } else if (item.type === 'impressive-presentation') expect(content.slides).toEqual(sourceRoles(item).map(([title, term]) => ({ title, text: `${item.code}: ${term} is the source glossary term for ${title.toLowerCase()}.` })));
  else if (item.type === 'kewar-code') expect(content.encodedText).toBe(fact);
  else throw new Error(`Missing authored-content acceptance for ${item.type}`);
  if (!['find-the-words', 'advanced-blanks', 'flashcards', 'game-map'].includes(item.type)) expect(question.correctAnswer).toBeNull();
}

function verifyPackage(input: Buffer | string, item: Case) {
  const zip = new AdmZip(input);
  expect(JSON.parse(zip.readAsText('h5p.json')).mainLibrary).toBe(item.root);
  const content = zip.readAsText('content/content.json');
  for (const term of [item.code, item.energy, item.sugar, item.organism]) expect(content).toContain(term);
  expect(content).not.toContain('DECOYQA');
  expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName)).toEqual(['content/content.json']);
  const parameters = JSON.parse(content);
  const verifyNoAuthoredMedia = (value: unknown) => {
    if (typeof value === 'string') expect(value).not.toMatch(/https?:\/\/|data:(?:image|audio|video)\/|^(?:image|audio|video)\/|<(?:img|audio|video)\b/i);
    else if (Array.isArray(value)) value.forEach(verifyNoAuthoredMedia);
    else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
      if (key === 'path') expect(child).toBeFalsy();
      verifyNoAuthoredMedia(child);
    }
  };
  verifyNoAuthoredMedia(parameters);
  if (item.type === 'find-the-words') expect(parameters.wordList.split(',')).toEqual([item.energy, item.sugar, item.organism]);
  else if (item.type === 'advanced-blanks') expect(parameters.content.blanksList.map((row: Array<{ text: string; isCorrect: boolean }>) => row.find(answer => answer.isCorrect)?.text)).toEqual([item.energy, item.sugar]);
  else if (item.type === 'flashcards') expect(parameters.cards.map((card: { answer: string }) => card.answer)).toEqual([item.energy, item.sugar, item.organism]);
  else if (item.type === 'structure-strip') expect(parameters.sections.map(({ title, description, weight }: { title: string; description: string; weight: number }) => ({ title, description: nativePlain(description), weight })))
    .toEqual(sourceRoles(item).map(([title, term]) => ({ title, description: `${sourceFact(item)} Write about ${term} as ${title.toLowerCase()}.`, weight: 1 })));
  else if (item.type === 'cornell-notes') {
    expect(parameters.exerciseContent.library).toBe('H5P.AdvancedText 1.1');
    expect(parameters.exerciseContent.params.text).toContain(sourceFact(item));
    expect(parameters.notesFields).toMatchObject({ recallPlaceholder: `Record a cue about ${item.energy}.`, notesPlaceholder: `Explain the source role of ${item.organism}.`, summaryPlaceholder: `Summarize how ${item.sugar} is produced.` });
  } else if (item.type === 'information-wall') {
    expect(parameters.infoWall.behaviour.useFallbackImage).toBe(false);
    expect(parameters.infoWall.propertiesGroup.properties.map((property: { label: string }) => property.label)).toEqual(['Term', 'Source role']);
    expect(parameters.infoWall.panels.map((panel: { panelTitle: string; entries: string[] }) => ({ title: panel.panelTitle, entries: panel.entries.map(nativePlain) })))
      .toEqual(sourceRoles(item).map(([title, term]) => ({ title, entries: [term, `${item.code}: ${title.toLowerCase()} for ${item.organism}.`] })));
  } else if (item.type === 'personality-quiz') {
    expect(parameters.personalities.map((entry: { name: string }) => entry.name)).toEqual([`${item.energy} reader`, `${item.sugar} reader`]);
    expect(parameters.questions).toHaveLength(2);
    for (const [index, question] of parameters.questions.entries()) expect(question.answers.map((answer: { text: string; personality: string }) => ({ text: answer.text, personality: answer.personality })))
      .toEqual([{ text: `Review ${item.energy}.`, personality: index === 0 ? `${item.energy} reader, ${item.sugar} reader` : `${item.energy} reader` }, { text: `Review ${item.sugar}.`, personality: `${item.sugar} reader` }]);
  } else if (item.type === 'advent-calendar') {
    expect(parameters.behaviour.designMode).toBe(true);
    expect(parameters.doors).toHaveLength(24);
    for (const [index, door] of parameters.doors.entries()) {
      expect(door.type).toBe('text'); expect(door.text.library).toBe('H5P.AdvancedText 1.1');
      expect(door.text.params.text).toContain(sourceFact(item));
      expect(door.text.params.text).toContain(`Practice ${index + 1}: explain ${sourceRoles(item)[index % 3][1]} in your own words.`);
    }
  } else if (item.type === 'game-map') {
    const stages = parameters.gamemapSteps.gamemap.elements;
    expect(stages).toHaveLength(2);
    expect(new Set(stages.map((stage: { id: string }) => stage.id)).size).toBe(2);
    expect(stages.map((stage: { canBeStartStage: boolean }) => stage.canBeStartStage)).toEqual([true, false]);
    expect(stages.map((stage: { neighbors: string[] }) => stage.neighbors)).toEqual([['1'], ['0']]);
    expect(stages.map((stage: { contentsList: Array<{ contentType: { library: string; params: { answers: Array<{ text: string; correct: boolean }> } } }> }) => {
      expect(stage.contentsList).toHaveLength(1); expect(stage.contentsList[0].contentType.library).toBe('H5P.MultiChoice 1.16');
      expect(stage.contentsList[0].contentType.params.answers.filter(answer => answer.correct)).toHaveLength(1);
      return nativePlain(stage.contentsList[0].contentType.params.answers.find(answer => answer.correct)!.text);
    })).toEqual([item.energy, item.sugar]);
    expect(parameters.gamemapSteps.gamemap.paths).toEqual([expect.objectContaining({ from: 0, to: 1 })]);
    expect(parameters.behaviour.finishScore).toBe(2);
  } else if (item.type === 'impressive-presentation') {
    expect(parameters.viewsGroup.views).toHaveLength(3);
    expect(new Set(parameters.viewsGroup.views.map((view: { ordering: { uniqueId: number } }) => view.ordering.uniqueId)).size).toBe(3);
    for (const [index, view] of parameters.viewsGroup.views.entries()) {
      expect(view.action.library).toBe('H5P.AdvancedText 1.1'); expect(view.ordering.includeInPath).toBe(true);
      expect(view.action.params.text).toContain(`${item.code}: ${sourceRoles(item)[index][1]} is the source glossary term for ${sourceRoles(item)[index][0].toLowerCase()}.`);
    }
  } else if (item.type === 'kewar-code') expect(parameters).toMatchObject({ codeType: 'text', text: sourceFact(item) });
  else throw new Error(`Missing native package acceptance for ${item.type}`);
}

async function playSourceAnswers(frame: FrameLocator, item: Case, scope?: Locator, instanceIndex = 0, requirePreviewRoot = true) {
  await expect.poll(async () => {
    instanceIndex = await frame.locator('body').evaluate((_body, machine) => {
      const runtime = (window as any).H5P;
      return runtime?.instances?.findIndex((instance: any) => instance.libraryInfo?.machineName === machine
        || typeof runtime[machine.split('.')[1]] === 'function' && instance instanceof runtime[machine.split('.')[1]]) ?? -1;
    }, item.root).catch(() => -1);
    return instanceIndex;
  }, { timeout: 30000, message: `Real native instance for ${item.type}` }).toBeGreaterThanOrEqual(0);
  const player = scope || frame;
  const score = () => frame.locator('body').evaluate((_body, index) => {
    const runtime = window as unknown as { H5P: { instances: Array<{ getScore(): number; getMaxScore(): number }> } };
    return { score: runtime.H5P.instances[index].getScore(), maximum: runtime.H5P.instances[index].getMaxScore() };
  }, instanceIndex);
  const currentState = () => frame.locator('body').evaluate((_body, index) => (window as any).H5P.instances[index].getCurrentState(), instanceIndex);
  if (item.type === 'find-the-words') {
    for (const term of [item.energy, item.sugar, item.organism]) await expect(player.locator('.vocabulary-container')).toContainText(term);
    await player.getByRole('button', { name: 'Check', exact: true }).click();
    expect(await score()).toEqual({ score: 0, maximum: 3 });
    await player.getByRole('button', { name: /^Show solution$/i }).click();
    await expect(player.locator('.word-solved')).toHaveCount(3);
  } else if (item.type === 'advanced-blanks') {
    const blanks = player.locator('.h5p-advanced-blanks input[type="text"]');
    await expect(blanks).toHaveCount(2);
    await blanks.nth(0).fill(item.energy); await blanks.nth(1).fill(item.sugar);
    await player.getByRole('button', { name: /^Check the answers/ }).click();
    expect(await score()).toEqual({ score: 2, maximum: 2 });
  } else if (item.type === 'flashcards') {
    for (const [index, answer] of [item.energy, item.sugar, item.organism].entries()) {
      await player.locator('.h5p-current .h5p-textinput').fill(answer);
      await player.locator('.h5p-current .h5p-theme-check').click();
      if (index < 2) await player.locator('.h5p-theme-next').click();
    }
    expect(await score()).toEqual({ score: 3, maximum: 3 });
  } else if (item.type === 'structure-strip') {
    const fields = player.locator('.h5p-structure-strip-text-strip-input-field');
    await expect(fields).toHaveCount(3);
    for (const field of await fields.all()) await field.fill(sourceFact(item));
    await player.getByRole('button', { name: /Check/ }).click();
    await expect(player.locator('.h5p-structure-strip')).toContainText("Your sections' lengths are all fine.");
    expect((await currentState()).texts).toEqual(Array(3).fill(sourceFact(item)));
  } else if (item.type === 'cornell-notes') {
    await expect(player.locator('.h5p-cornell')).toContainText(sourceFact(item));
    const openNotes = player.getByRole('button', { name: /Open notes|Switch to the notes/ }); if (await openNotes.isVisible()) await openNotes.click();
    const fields = player.locator('textarea'); await expect(fields).toHaveCount(3);
    for (const [index, text] of [item.energy, `${item.organism} uses ${item.energy}.`, item.sugar].entries()) await fields.nth(index).fill(text);
    const state = await currentState();
    expect(state.recall.inputField).toBe(item.energy); expect(state.mainNotes.inputField).toBe(`${item.organism} uses ${item.energy}.`); expect(state.summary.inputField).toBe(item.sugar);
    await player.getByRole('button', { name: /Hide (?:Cue|Recall) notes/ }).click();
    await expect(fields.nth(0)).toBeDisabled();
    expect((await currentState()).recall.notesInvisible).toBe(true);
    await player.getByRole('button', { name: /Show (?:Cue|Recall) notes/ }).click();
    await expect(fields.nth(0)).toBeEnabled();
    await expect(fields.nth(0)).toHaveValue(item.energy);
    await expect(player.locator('.h5p-cornell')).toContainText(sourceFact(item));
  } else if (item.type === 'information-wall') {
    const panels = player.locator('.h5p-info-wall-panel'); await expect(panels).toHaveCount(3);
    const filter = player.getByRole('textbox', { name: /Enter a query to filter/ });
    await filter.fill(item.energy); await filter.press('Enter');
    const visiblePanels = player.locator('.h5p-info-wall-panel:visible');
    await expect(visiblePanels).toHaveCount(1);
    await expect(visiblePanels).toContainText(item.energy);
    await filter.fill(''); await filter.press('Enter'); await expect(visiblePanels).toHaveCount(3);
  } else if (item.type === 'personality-quiz') {
    const start = player.getByRole('button', { name: 'Start', exact: true }); await start.click();
    for (let index = 0; index < 2; index++) {
      await expect.poll(async () => frame.locator('body').evaluate((_body, index) => (window as any).H5P.instances[index].index, instanceIndex)).toBe(index + 1);
      await player.locator('.h5p-personality-quiz-question').nth(index).locator('.h5p-personality-quiz-answer').filter({ hasText: `Review ${item.energy}.` }).click();
    }
    await expect.poll(async () => frame.locator('body').evaluate((_body, index) => (window as any).H5P.instances[index].completed, instanceIndex)).toBe(true);
    expect(await frame.locator('body').evaluate((_body, index) => (window as any).H5P.instances[index].personalities.map((outcome: any) => outcome.count), instanceIndex)).toEqual([2, 1]);
    await expect(player.locator('.h5p-personality-quiz-result:visible')).toContainText(`${item.energy} reader`);
    await expect(player.locator('.h5p-personality-quiz-result:visible')).toContainText(sourceFact(item));
    await player.getByRole('button', { name: 'Retake the quiz', exact: true }).click();
    await expect.poll(async () => await start.isVisible() || await player.locator('.h5p-personality-quiz-question:visible').count() > 0).toBe(true);
  } else if (item.type === 'advent-calendar') {
    await expect(player.getByRole('button', { name: /^Door \d+\.$/ })).toHaveCount(24);
    for (let day = 1; day <= 24; day++) {
      await player.getByRole('button', { name: `Door ${day}.`, exact: true }).click();
      const dialog = player.getByRole('dialog'); await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(sourceFact(item)); await expect(dialog).toContainText(`Practice ${day}:`);
      await dialog.getByRole('button', { name: 'Close window', exact: true }).click();
    }
    await expect(player.locator('.h5p-advent-calendar-open')).toHaveCount(24);
  } else if (item.type === 'game-map') {
    await frame.locator('body').evaluate(() => {
      (window as any).__ragXapi = [];
      (window as any).H5P.externalDispatcher.on('xAPI', (event: any) => (window as any).__ragXapi.push(event.data.statement));
    });
    for (const [title, answer] of [['Energy input', item.energy], ['Stored sugar', item.sugar]]) {
      // Closing a checkpoint queues the map's progression updates. A button
      // labelled "Stage: … Locked" is focusable but ignores clicks until unlocked.
      await player.getByRole('button', { name: `Stage: ${title}`, exact: true }).click();
      const dialog = player.locator('.h5p-game-map-overlay-dialog:not(.transparent)');
      try { await expect(dialog).toBeVisible(); } catch (error) {
        console.log(`Game Map stage diagnostic (${title}):`, JSON.stringify(await frame.locator('body').evaluate((_body, index) => {
          const root = (window as any).H5P.instances[index];
          return { root: root.libraryInfo, rootId: root.subContentId, score: root.getScore(), state: root.getCurrentState(),
            dialogs: Array.from(document.querySelectorAll('.h5p-game-map-overlay-dialog')).map(element => ({ classes: element.className, text: element.textContent?.slice(0, 300) })),
            mainKeys: Object.keys(root.main || {}) };
        }, instanceIndex)));
        throw error;
      }
      await dialog.locator('.h5p-alternative-container').filter({ hasText: answer }).click();
      await dialog.getByRole('button', { name: /^Check the answers/ }).click();
      const ok = dialog.getByRole('button', { name: 'OK', exact: true }); if (await ok.isVisible()) await ok.click();
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      if (title === 'Stored sugar') await player.getByRole('button', { name: 'OK', exact: true }).click();
    }
    expect(await score()).toEqual({ score: 2, maximum: 2 });
    await player.locator('button.toolbar-button-finish').click();
    await player.getByRole('button', { name: 'Yes', exact: true }).click();
    await expect(player.locator('.h5p-game-map').first()).toContainText('You have completed the map!');
    const rootCompletion = await frame.locator('body').evaluate((_body, index) => ({
      rootId: (window as any).H5P.instances[index].subContentId,
      statements: (window as any).__ragXapi.filter((statement: any) => /completed$/.test(statement.verb.id) && statement.result?.score?.max === 2)
    }), instanceIndex);
    expect(rootCompletion.statements.length).toBeGreaterThan(0);
    expect(rootCompletion.statements.at(-1).result.score.raw).toBe(2);
    if (requirePreviewRoot) expect(rootCompletion.rootId).toBe('preview-container');
    if (requirePreviewRoot || rootCompletion.rootId === 'preview-container') expect(rootCompletion.statements.at(-1).object.definition.extensions['http://h5p.org/x-api/h5p-subContentId']).toBe('preview-container');
  } else if (item.type === 'impressive-presentation') {
    const current = player.locator('.jmpress section.active');
    await expect(current).toContainText(item.energy);
    await player.locator('.h5p-impress-nav-button.next').click(); await expect(current).toContainText(item.sugar);
    await player.locator('.h5p-impress-nav-button.next').click(); await expect(current).toContainText(item.organism);
    await player.locator('.h5p-impress-nav-button:not(.next)').click(); await expect(current).toContainText(item.sugar);
  } else if (item.type === 'kewar-code') {
    const code = player.getByRole('button', { name: 'QRCode. Display information.', exact: true });
    await expect(code.locator('img')).toBeVisible();
    const image = await code.locator('img').getAttribute('src');
    expect(image).toMatch(/^data:image\/svg\+xml;base64,/);
    const svg = Buffer.from(image!.split(',')[1], 'base64').toString('utf8'); expect(svg).toContain('<path');
    await code.click(); await expect(player.getByRole('dialog')).toContainText(sourceFact(item));
    await player.getByRole('button', { name: 'Hide information.', exact: true }).click(); await expect(code).toBeVisible();
  } else throw new Error(`Missing native learner acceptance for ${item.type}`);
}

test('Mixed Activity runs all eight text structures with scored Game Map and non-scored neighbours', async ({ page, request }) => {
  test.setTimeout(180000);
  const response = await request.post(`${api}/folders`, { data: { name: `Mixed text structures ${Date.now()}`, quizCount: 1 } });
  expect(response.ok(), await response.text()).toBeTruthy();
  const folder = (await response.json()).data.folder; const quizId = folder.quizzes[0]._id;
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.stack || error.message));
  page.on('console', message => { if (/Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text()); });
  const mixedCases = cases.slice(3);
  try {
    const layout = await request.put(`${api}/quizzes/${quizId}`, { data: { settings: { deliveryTarget: 'canvas-lti', targetFormat: 'mixed-activity' } } });
    expect(layout.ok(), await layout.text()).toBeTruthy();
    for (const item of mixedCases) {
      const created = await request.post(`${api}/questions`, { data: { quizId, type: item.type, difficulty: 'moderate',
        questionText: `Mixed activity ${item.code}`, content: buildTextLessonFixtureContent(item.type, item), explanation: sourceFact(item) } });
      expect(created.ok(), await created.text()).toBeTruthy();
    }
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`); await skipTutorials(page);
    const shell = page.frameLocator('iframe[title="H5P Quiz Preview"]');
    await page.locator('iframe[title="H5P Quiz Preview"]').scrollIntoViewIfNeeded();
    await expect(shell.locator('.mixed-item-frame')).toHaveCount(8, { timeout: 30000 });
    await expect(shell.locator('.question-block')).toHaveCount(0);
    for (const [index, item] of mixedCases.entries()) {
      await expect(shell.locator('.mixed-item-frame').nth(index)).toHaveAttribute('data-scored', item.type === 'game-map' ? 'true' : 'false');
      await shell.locator('.mixed-item-frame').nth(index).scrollIntoViewIfNeeded();
      const child = shell.frameLocator('.mixed-item-frame').nth(index);
      await expect(child.locator('#h5p-native-preview')).toBeVisible();
      await playSourceAnswers(child, item);
      await expect(child.locator('.h5p-placeholder')).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  } finally { await request.delete(`${api}/folders/${folder._id}`).catch(() => {}); }
});

for (const item of cases) {
  test(`real RAG ${item.kind}: ${item.type} normal workflow and native chat with selected evidence`, async ({ page, request }) => {
    test.setTimeout(180000);
    await runGroundedGenerationCase(page, request, item, { verifyNormalizedContent, verifyPackage, playSourceAnswers });
  });
}
