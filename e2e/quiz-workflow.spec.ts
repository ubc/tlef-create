import { expect, test } from '@playwright/test';
import AdmZip from 'adm-zip';

test('materials → objectives → blueprint → questions → review → native export', async ({ page, request }) => {
  test.setTimeout(120000);
  page.setDefaultTimeout(20000);
  const api = 'http://localhost:8051/api/create';
  const created = await request.post(`${api}/folders`, { data: { name: `Workflow acceptance ${Date.now()}`, quizCount: 1 } });
  const folder = (await created.json()).data.folder;
  const quizId = folder.quizzes[0]._id;
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(`/course/${folder._id}`);
    const skipTour = page.getByRole('button', { name: 'Skip tutorials', exact: true }).first();
    await skipTour.waitFor({ state: 'visible', timeout: 5000 }).then(() => skipTour.click()).catch(() => {});
    await page.getByRole('button', { name: 'Add Text', exact: true }).click();
    await page.getByPlaceholder('Paste your text content here...').fill('Photosynthesis. Plants use sunlight, carbon dioxide and water to produce glucose and oxygen. Chlorophyll captures light energy in chloroplasts. Glucose stores chemical energy that plants use for growth. Sunlight is the energy source, while carbon dioxide supplies the carbon used in sugar.');
    const materialRequest = page.waitForResponse(r => r.url().endsWith('/materials/text') && r.request().method() === 'POST');
    await page.locator('.text-form').getByRole('button', { name: 'Add Text', exact: true }).click();
    const materialId = (await (await materialRequest).json()).data.material._id;
    await expect.poll(async () => {
      const result = await request.get(`${api}/materials/${materialId}/status`);
      return (await result.json()).data?.material?.processingStatus;
    }, { timeout: 45000 }).toBe('completed');
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=materials`);
    const assignment = page.waitForResponse(response => response.url().endsWith(`/quizzes/${quizId}/materials`) && response.request().method() === 'PUT');
    await page.getByText('Click to assign', { exact: true }).click();
    expect((await assignment).ok()).toBeTruthy();
    await page.getByRole('button', { name: 'Next: Set Learning Objectives' }).click();
    await page.getByRole('button', { name: 'Generate Complete Learning Objectives' }).click();
    await expect(page.getByRole('button', { name: 'Next: Generate Questions' })).toBeVisible({ timeout: 45000 });
    await page.getByRole('button', { name: 'Next: Generate Questions' }).click();
    await expect(page.getByRole('radio', { name: 'ASSESS', exact: true })).toBeVisible();
    await page.locator('label').filter({ has: page.getByRole('radio', { name: 'ASSESS', exact: true }) }).click();
    await page.locator('label.generation-layout-choice').filter({ has: page.getByRole('radio', { name: 'Question Set', exact: true }) }).click();
    await page.getByRole('button', { name: 'AI Auto Mode', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Let CREATE recommend the quiz length based on LO complexity and materials' }).uncheck();
    await page.getByLabel('How many questions do you want to generate?').fill('1');
    await page.getByRole('button', { name: 'Generate Plan', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Generate 1 Question', exact: true })).toBeEnabled({ timeout: 30000 });
    await page.getByRole('button', { name: 'Generate 1 Question', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Review Questions', exact: true })).toBeVisible({ timeout: 45000 });
    const savedQuiz = (await (await request.get(`${api}/quizzes/${quizId}`)).json()).data.quiz;
    expect(savedQuiz.settings).toMatchObject({ targetFormat: 'question-set', planMode: 'ai-auto', planItems: [{ type: 'multiple-choice', count: 1 }] });
    await page.getByRole('navigation', { name: 'Quiz creation steps' }).getByRole('button', { name: /^Generate/ }).click();
    await page.getByRole('button', { name: 'Back to AI Plan Configuration' }).click();
    await expect(page.getByRole('radio', { name: 'Question Set', exact: true })).toBeChecked();
    await page.reload();
    const backToPlan = page.getByRole('button', { name: 'Back to AI Plan Configuration' });
    const questionSet = page.getByRole('radio', { name: 'Question Set', exact: true });
    await expect.poll(async () => {
      if (await backToPlan.isVisible()) return true;
      return await questionSet.count() > 0 && await questionSet.isChecked({ timeout: 500 }).catch(() => false);
    }, { timeout: 20000 }).toBe(true);
    if (await backToPlan.isVisible()) await backToPlan.click();
    await expect(page.getByRole('radio', { name: 'Question Set', exact: true })).toBeChecked();
    await expect(page.locator('.plan-col-type select').first()).toHaveValue('multiple-choice');
    await expect(page.locator('.plan-editor-row').first().locator('.count-input')).toHaveValue('1');
    await page.getByRole('navigation', { name: 'Quiz creation steps' }).getByRole('button', { name: /^Review/ }).click();
    await expect(page.getByRole('heading', { name: 'Review Questions', exact: true })).toBeVisible();
    await page.getByRole('navigation', { name: 'Quiz creation steps' }).getByRole('button', { name: /^Preview/ }).click();
    await page.locator('iframe[title="H5P Quiz Preview"]').scrollIntoViewIfNeeded();
    const learner = page.frameLocator('iframe[title="H5P Quiz Preview"]');
    await expect(learner.locator('#h5p-qs-container')).toBeVisible({ timeout: 30000 });
    await learner.locator('.h5p-alternative-container').filter({ hasText: 'Sunlight' }).click();
    await learner.getByRole('button', { name: /^Check the answers/ }).click();
    expect(await learner.locator('body').evaluate(() => {
      const runtime = window as unknown as { H5P: { instances: Array<{ getScore(): number; getMaxScore(): number }> } };
      return { score: runtime.H5P.instances[0].getScore(), maximum: runtime.H5P.instances[0].getMaxScore() };
    })).toEqual({ score: 1, maximum: 1 });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export to H5P', exact: true }).click();
    const file = await (await download).path();
    const zip = new AdmZip(file!);
    expect(JSON.parse(zip.readAsText('h5p.json')).mainLibrary).toBe('H5P.QuestionSet');
    expect(zip.readAsText('content/content.json')).toContain('Sunlight');
    expect(errors).toEqual([]);
  } finally {
    await request.delete(`${api}/folders/${folder._id}`).catch(() => {});
  }
});
