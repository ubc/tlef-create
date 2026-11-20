import { addManualBlueprintRow } from './support/manualBlueprint';
import { expect, test, type APIRequestContext, type FrameLocator, type Page } from '@playwright/test';
import AdmZip from 'adm-zip';

// Uses the real controllers, durable generation jobs, Mongo records, native
// H5P runtime and export. Only model responses are deterministic fixtures.
const api = 'http://localhost:8051/api/create';
const types = [
  { type: 'find-the-words', label: 'Find the Words', library: 'H5P.FindTheWords 1.4', machineName: 'H5P.FindTheWords' },
  { type: 'advanced-blanks', label: 'Advanced Fill in the Blanks', library: 'H5P.AdvancedBlanks 1.4', machineName: 'H5P.AdvancedBlanks' },
  { type: 'flashcards', label: 'Flashcards', library: 'H5P.Flashcards 1.7', machineName: 'H5P.Flashcards' }
];
test.beforeEach(async ({ page }) => { page.setDefaultTimeout(15000); });

async function course(request: APIRequestContext, label: string) {
  const response = await request.post(`${api}/folders`, { data: { name: `Text AI QA ${label} ${Date.now()}`, quizCount: 1 } });
  expect(response.ok(), await response.text()).toBeTruthy();
  return (await response.json()).data.folder as { _id: string; quizzes: Array<{ _id: string }> };
}

test('Mixed Activity previews all three text types in isolated native learners', async ({ page, request }) => {
  test.setTimeout(120000);
  const folder = await course(request, 'mixed');
  const quizId = folder.quizzes[0]._id;
  const errors = runtimeErrors(page);
  const contents = [
    { wordList: ['SUNLIGHT', 'GLUCOSE', 'PLANTS'] },
    { textWithBlanks: 'Plants use ___ to produce ___.', correctAnswers: ['sunlight', 'glucose'], blankOptions: [['sunlight', 'sound'], ['glucose', 'oxygen']] },
    { cards: [{ question: 'Which energy source powers photosynthesis?', answer: 'Sunlight' }, { question: 'Which sugar do plants produce?', answer: 'Glucose' }] }
  ];
  try {
    const layout = await request.put(`${api}/quizzes/${quizId}`, { data: { settings: { deliveryTarget: 'canvas-lti', targetFormat: 'mixed-activity' } } });
    expect(layout.ok(), await layout.text()).toBeTruthy();
    for (let index = 0; index < types.length; index += 1) {
      const created = await request.post(`${api}/questions`, { data: { quizId, type: types[index].type, difficulty: 'moderate',
        questionText: `Photosynthesis ${types[index].label}`, content: contents[index], correctAnswer: ['SUNLIGHT', 'GLUCOSE', 'PLANTS'],
        explanation: 'Plants use sunlight to produce glucose.' } });
      expect(created.ok(), await created.text()).toBeTruthy();
    }
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`);
    await skipTutorials(page);
    const shell = page.frameLocator('iframe[title="H5P Quiz Preview"]');
    await page.locator('iframe[title="H5P Quiz Preview"]').scrollIntoViewIfNeeded();
    await expect(shell.locator('.mixed-item-frame')).toHaveCount(3, { timeout: 30000 });
    for (let index = 0; index < types.length; index += 1) {
      await shell.locator('.mixed-item-frame').nth(index).scrollIntoViewIfNeeded();
      const child = shell.frameLocator('.mixed-item-frame').nth(index);
      await expect(child.locator('#h5p-native-preview')).toBeVisible();
      await checkLearner(child, types[index].type);
      await expect(child.locator('.h5p-placeholder')).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  } finally { await request.delete(`${api}/folders/${folder._id}`); }
});
async function skipTutorials(page: Page) {
  const button = page.getByRole('button', { name: 'Skip tutorials', exact: true }).first();
  await button.waitFor({ state: 'visible', timeout: 2000 }).catch(() => {});
  if (await button.isVisible()) await button.click();
}
function runtimeErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', error => { errors.push(error.stack || error.message); console.log('H5P runtime error:', error.stack || error.message); });
  page.on('console', message => {
    if (/Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text());
  });
  return errors;
}
function verifyTextPackage(input: Buffer | string, machineName: string) {
  const zip = new AdmZip(input);
  expect(JSON.parse(zip.readAsText('h5p.json')).mainLibrary).toBe(machineName);
  expect(zip.getEntries().some(entry => /^content\/(?:images|videos|audios)\//.test(entry.entryName))).toBe(false);
  const content = zip.readAsText('content/content.json');
  expect(content.toLowerCase()).toContain('sunlight');
  expect(content).not.toContain('images/');
  expect(content).not.toContain('http://');
  expect(content).not.toContain('https://');
}
async function checkLearner(frame: FrameLocator, type: string) {
  const learner = frame;
  let activityIndex = -1;
  const machineName = types.find(item => item.type === type)!.machineName;
  await expect.poll(async () => {
    activityIndex = await frame.locator('body').evaluate((_body, machine) => {
      const runtime = (window as any).H5P;
      return runtime?.instances?.findIndex((instance: any) => instance.libraryInfo?.machineName === machine
        || typeof runtime[machine.split('.')[1]] === 'function' && instance instanceof runtime[machine.split('.')[1]]) ?? -1;
    }, machineName).catch(() => -1);
    return activityIndex;
  }, { timeout: 30000 }).toBeGreaterThanOrEqual(0);
  const score = () => frame.locator('body').evaluate((_body, index) => {
    const runtime = window as unknown as { H5P: { instances: Array<{ getScore(): number; getMaxScore(): number }> } };
    const activity = runtime.H5P.instances[index];
    return { score: activity.getScore(), maximum: activity.getMaxScore() };
  }, activityIndex);
  if (type === 'find-the-words') {
    await expect(learner.getByRole('button', { name: 'Check', exact: true })).toBeVisible();
    await learner.getByRole('button', { name: 'Check', exact: true }).click();
    expect(await score()).toEqual({ score: 0, maximum: 3 });
    await learner.getByRole('button', { name: /^Show solution$/i }).click();
    await expect(learner.locator('.vocabulary-container')).toContainText('SUNLIGHT');
    await expect(learner.locator('.word-solved')).toHaveCount(3);
    await learner.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(learner.getByRole('button', { name: 'Check', exact: true })).toBeVisible();
  } else if (type === 'advanced-blanks') {
    const inputs = learner.locator('.h5p-advanced-blanks input[type="text"]');
    await expect(inputs).toHaveCount(2);
    await inputs.nth(0).fill('sunlight'); await inputs.nth(1).fill('glucose');
    await learner.locator('.h5p-advanced-blanks').getByRole('button', { name: /Check the answers/ }).click();
    expect(await score()).toEqual({ score: 2, maximum: 2 });
    await learner.locator('.h5p-advanced-blanks').getByRole('button', { name: /Retry the task/ }).click();
    await expect(inputs.nth(0)).toHaveValue('');
    expect(await score()).toEqual({ score: 0, maximum: 2 });
  } else {
    const hint = learner.locator('.h5p-current .joubel-tip-container');
    if (await hint.count()) await hint.click();
    await learner.locator('.h5p-current .h5p-textinput').fill('Sunlight');
    await learner.locator('.h5p-current .h5p-theme-check').click();
    expect(await score()).toEqual({ score: 1, maximum: 2 });
    await learner.locator('.h5p-theme-next').click();
    await learner.locator('.h5p-current .h5p-textinput').fill('Glucose');
    await learner.locator('.h5p-current .h5p-theme-check').click();
    expect(await score()).toEqual({ score: 2, maximum: 2 });
  }
}

for (const type of types) {
  test(`normal workflow AI: Standalone ${type.label}`, async ({ page, request }) => {
    test.setTimeout(120000);
    const folder = await course(request, type.type);
    const quizId = folder.quizzes[0]._id;
    const errors = runtimeErrors(page);
    try {
      const objective = await request.post(`${api}/objectives?mode=append`, { data: [{ quizId, text: 'Recall photosynthesis inputs and products.' }] });
      expect(objective.ok(), await objective.text()).toBeTruthy();
      const blueprint = await request.post(`${api}/plans/generate-ai`, { data: { quizId, totalQuestions: 1,
        targetFormat: 'standalone', approach: type.type === 'find-the-words' ? 'gamify' : type.type === 'flashcards' ? 'support' : 'assess',
        additionalInstructions: `E2E requested type: ${type.type}. Use text only.` } });
      expect(blueprint.ok(), await blueprint.text()).toBeTruthy();
      expect((await blueprint.json()).data.planItems[0].type).toBe(type.type);
      await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=generation`);
      await skipTutorials(page);
      await expect(page.getByRole('heading', { name: 'Generate Questions', exact: true })).toBeVisible();
      await page.locator('label.generation-layout-choice').filter({ has: page.getByRole('radio', { name: 'Standalone', exact: true }) }).click();
      const updatePlan = page.getByRole('button', { name: 'Update plan', exact: true });
      if (await updatePlan.isVisible()) await updatePlan.click();
      await expect(page.getByRole('radio', { name: 'Standalone', exact: true })).toBeChecked();
      await addManualBlueprintRow(page, type.type);
      const row = page.locator('.plan-editor-row').first();
      await row.locator('.count-input').fill('1');
      await row.locator('.plan-col-lo select').selectOption('');
      await row.getByPlaceholder('Required: describe what to generate (used as primary context instead of a learning objective)…').fill('Create text-only photosynthesis practice. Plants use sunlight, carbon dioxide and water to produce glucose and oxygen. No images or external media.');
      await page.getByRole('button', { name: 'Generate 1 Question', exact: true }).click();
      const review = page.getByRole('heading', { name: 'Review Questions', exact: true });
      const continueToReview = page.getByRole('button', { name: 'Continue to Review', exact: true });
      await expect.poll(async () => await review.isVisible() || await continueToReview.isVisible(), { timeout: 60000 }).toBe(true);
      if (!(await review.isVisible())) await continueToReview.click();
      await expect(review).toBeVisible();
      const saved = await request.get(`${api}/quizzes/${quizId}`);
      const quiz = (await saved.json()).data.quiz;
      expect(quiz.settings.targetFormat).toBe('standalone');
      expect(quiz.questions).toHaveLength(1);
      expect(quiz.questions[0].type).toBe(type.type);
      const generatedQuestions = await request.get(`${api}/questions/quiz/${quizId}`);
      expect(generatedQuestions.ok(), await generatedQuestions.text()).toBeTruthy();
      expect((await generatedQuestions.json()).data.questions[0].generationMetadata.reviewSummary.kind).toBe('semantic');
      const card = page.locator('.question-item').first();
      await card.getByTitle('Edit question', { exact: true }).click();
      if (type.type === 'find-the-words') await card.getByLabel('Word list (one per line)').fill('SUNLIGHT\nGLUCOSE\nCHLOROPHYLL');
      else if (type.type === 'advanced-blanks') await card.getByLabel('Text with blanks (use ___)').fill('Green plants use ___ to produce ___.');
      else await card.getByRole('textbox', { name: 'Card 1 question', exact: true }).fill('Which source provides the energy for photosynthesis?');
      const changed = page.waitForResponse(response => response.url().endsWith(`/questions/${quiz.questions[0]._id}`) && response.request().method() === 'PUT');
      await card.getByRole('button', { name: 'Save', exact: true }).click();
      expect((await changed).ok()).toBeTruthy();
      await page.reload();
      if (type.type === 'find-the-words') await expect(page.getByText('CHLOROPHYLL', { exact: true })).toBeVisible();
      else if (type.type === 'advanced-blanks') await expect(page.getByText('Green plants use ___ to produce ___.', { exact: true })).toBeVisible();
      else await expect(page.getByText('Which source provides the energy for photosynthesis?', { exact: true })).toBeVisible();
      await page.getByRole('navigation', { name: 'Quiz creation steps' }).getByRole('button', { name: /^Preview/ }).click();
      await expect(page.frameLocator('iframe[title="H5P Quiz Preview"]').locator('#h5p-native-preview')).toBeVisible({ timeout: 30000 });
      await page.locator('iframe[title="H5P Quiz Preview"]').scrollIntoViewIfNeeded();
      await checkLearner(page.frameLocator('iframe[title="H5P Quiz Preview"]'), type.type);
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export to H5P', exact: true }).click();
      const file = await (await download).path();
      verifyTextPackage(file!, type.machineName);
      expect(errors).toEqual([]);
    } finally { await request.delete(`${api}/folders/${folder._id}`); }
  });

  test(`native AI chat: ${type.label} plan → generation → preview → export`, async ({ page, request }) => {
    test.setTimeout(120000);
    const folder = await course(request, `chat-${type.type}`);
    const errors = runtimeErrors(page);
    let contentId = '';
    try {
      await page.goto(`/h5p-studio?create=workspace&courseId=${folder._id}`);
      await skipTutorials(page);
      await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
      await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(`Create an activity plan for native ${type.library} text-only photosynthesis practice. First show a plan for approval. Use sunlight and glucose vocabulary. No images or external media.`);
      const created = page.waitForResponse(response => response.url().endsWith('/h5p-editor/authoring/sessions') && response.request().method() === 'POST');
      await page.getByRole('button', { name: 'Start learning activity', exact: true }).click();
      const sessionId = (await (await created).json()).data.session.id;
      const read = async () => (await (await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`)).json()).data.session;
      await expect.poll(async () => {
        const session = await read();
        if (session.status === 'needs_attention') throw new Error(session.error);
        return session.status;
      }, { timeout: 45000 }).toBe('awaiting_approval');
      expect((await read()).nativePlan.library).toBe(type.library);
      await expect(page.getByRole('button', { name: 'Accept plan & generate', exact: true })).toBeEnabled({ timeout: 15000 });
      await page.getByRole('button', { name: 'Accept plan & generate', exact: true }).click();
      await expect.poll(async () => {
        const session = await read();
        if (session.status === 'needs_attention') throw new Error(session.error);
        return session.status;
      }, { timeout: 45000 }).toBe('ready');
      const session = await read();
      const version = session.versions[0];
      expect(version.representation).toBe('native-fork');
      expect(version.reviewSummary.kind).toBe('semantic');
      contentId = version.contentId;
      await page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ }).click();
      await expect(page.frameLocator('iframe[title^="Preview "]').locator('.h5p-container')).toBeVisible({ timeout: 30000 });
      await checkLearner(page.frameLocator('iframe[title^="Preview "]'), type.type);
      const download = await request.get(`${api}/h5p-editor/contents/${contentId}/download`);
      expect(download.ok(), await download.text()).toBeTruthy();
      verifyTextPackage(await download.body(), type.machineName);
      expect(errors).toEqual([]);
    } finally {
      if (contentId) await request.delete(`${api}/h5p-editor/contents/${contentId}`);
      await request.delete(`${api}/folders/${folder._id}`);
    }
  });
}
