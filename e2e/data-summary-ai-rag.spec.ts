import { expect, test, type FrameLocator, type Locator } from '@playwright/test';
import AdmZip from 'adm-zip';
import { writeFile } from 'node:fs/promises';
import { buildTextLessonFixtureContent } from '../scripts/e2e-model-fixture.mjs';
import { api, runGroundedGenerationCase, skipTutorials, sourceText, type GroundedCase } from './support/groundedGeneration';

// Real material parsers, Qdrant, jobs/controllers and installed H5P players.
// Deterministic embeddings/model fixtures test evidence flow, not AI quality.
const cases: GroundedCase[] = [
  { kind: 'text', type: 'h5p-summary', purpose: 'ASSESS', library: 'H5P.Summary 1.10', root: 'H5P.Summary', code: 'RAGH5PSUM4', energy: 'LUMEN', sugar: 'NECTAR', organism: 'FERN' },
  { kind: 'docx', type: 'questionnaire', purpose: 'SUPPORT', library: 'H5P.Questionnaire 1.3', root: 'H5P.Questionnaire', code: 'RAGSURVEY4', energy: 'FLARE', sugar: 'SAP', organism: 'SPROUT' },
  { kind: 'pdf', type: 'timeline', purpose: 'SUPPORT', library: 'H5P.Timeline 1.1', root: 'H5P.Timeline', code: 'RAGTIME4', energy: 'SPARK', sugar: 'SYRUP', organism: 'REED', eventDates: ['2001', '2001-04', '2003-06-07'] },
  { kind: 'text', type: 'chart', purpose: 'SUPPORT', library: 'H5P.Chart 1.2', root: 'H5P.Chart', code: 'RAGCHART4', energy: 'BEAM', sugar: 'MELT', organism: 'STEM', dataValues: [2.25, 7.5, 11.125], dataUnit: 'grams', chartType: 'bar' }
];
const plain = (value: string) => value.replace(/<br\s*\/?\s*>/g, '\n').replace(/<[^>]*>/g, '').trim();
const compact = (item: GroundedCase) => buildTextLessonFixtureContent(item.type, item);
test.beforeAll(() => {
  expect(process.env.CREATE_E2E_REQUIRE_RAG, 'Strict selected-source evidence fixture is required.').toBe('true');
  for (const item of cases) expect(sourceText(item).length).toBeLessThan(300);
});
test.beforeEach(({ page }) => page.setDefaultTimeout(20000));

function verifyNormalizedContent(question: { content: Record<string, any>; correctAnswer: unknown }, item: GroundedCase) {
  const expected = compact(item);
  expect(question.content).toMatchObject(expected);
  for (const key of Object.keys(expected)) expect(question.content[key]).toEqual(expected[key]);
  expect(question.correctAnswer).toEqual(item.type === 'h5p-summary' ? expected.statementGroups.map((group: any) => [group.statements[0]]) : null);
}

function verifyNoMedia(value: unknown) {
  if (typeof value === 'string') expect(value).not.toMatch(/https?:\/\/|data:(?:image|audio|video)\/|^(?:image|audio|video)\/|<(?:img|audio|video)\b/i);
  else if (Array.isArray(value)) value.forEach(verifyNoMedia);
  else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
    if (key === 'path') expect(child).toBeFalsy();
    verifyNoMedia(child);
  }
}
function verifyParameters(parameters: any, item: GroundedCase) {
  verifyNoMedia(parameters);
  const expected = compact(item);
  if (item.type === 'h5p-summary') {
    expect(plain(parameters.intro)).toBe(expected.intro);
    expect(parameters.summaries.map((group: any) => ({ statements: group.summary.map(plain), tip: plain(group.tip) }))).toEqual(expected.statementGroups);
    expect(parameters.overallFeedback).toEqual([{ from: 0, to: 100, feedback: '' }]);
  } else if (item.type === 'questionnaire') {
    expect(parameters.questionnaireElements.map((element: any) => {
      const child = element.library;
      expect(child.library).toBe(element.library.params.inputType ? 'H5P.SimpleMultiChoice 1.1' : 'H5P.OpenEndedQuestion 1.0');
      return { kind: child.library === 'H5P.OpenEndedQuestion 1.0' ? 'open-ended' : child.params.inputType === 'radio' ? 'single-choice' : 'multiple-choice',
        question: plain(child.params.question), choices: child.params.alternatives?.map((answer: any) => plain(answer.text)) || [], required: element.requiredField };
    })).toEqual(expected.questionnaireItems);
    expect(parameters.successScreenOptions.enableSuccessScreen).toBe(true);
  } else if (item.type === 'timeline') {
    expect(parameters.timeline).toMatchObject({ headline: expected.title, language: 'en', asset: {} });
    expect(plain(parameters.timeline.text)).toBe(expected.introduction);
    expect(parameters.timeline.date.map((event: any) => {
      expect(event.asset).toEqual({});
      const date = (value: string) => value ? value.split(',').map((part, index) => part.padStart(index === 0 ? 4 : 2, '0')).join('-') : '';
      return { startDate: date(event.startDate), endDate: date(event.endDate), title: plain(event.headline), description: plain(event.text) };
    })).toEqual(expected.events);
  } else {
    expect(parameters.graphMode).toBe(item.chartType === 'pie' ? 'pieChart' : 'barChart');
    expect(parameters.figureDefinition).toBe(expected.description);
    expect(parameters.listOfTypes.map((row: any) => ({ label: row.text, value: row.value }))).toEqual(expected.data);
  }
}
function verifyPackage(input: Buffer | string, item: GroundedCase) {
  const zip = new AdmZip(input);
  expect(JSON.parse(zip.readAsText('h5p.json')).mainLibrary).toBe(item.root);
  verifyInstalledVersion(zip, item);
  expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName)).toEqual(['content/content.json']);
  const authored = zip.readAsText('content/content.json');
  for (const term of [item.code, item.energy, item.sugar, item.organism]) expect(authored).toContain(term);
  expect(authored).not.toContain('DECOYQA');
  verifyParameters(JSON.parse(authored), item);
}
function verifyInstalledVersion(zip: AdmZip, item: GroundedCase) {
  const [machineName, version] = item.library.split(' ');
  const [majorVersion, minorVersion] = version.split('.').map(Number);
  const patch = { 'H5P.Summary': 32, 'H5P.Questionnaire': 11, 'H5P.Timeline': 25, 'H5P.Chart': 22 }[machineName];
  expect(JSON.parse(zip.readAsText(`${machineName}-${version}/library.json`))).toMatchObject({ machineName, majorVersion, minorVersion, patchVersion: patch });
}

async function playSourceAnswers(frame: FrameLocator, item: GroundedCase, scope?: Locator, _index = 0, requirePreviewRoot = true) {
  // Column exposes its real children through getInstances; Book exposes the
  // native chapter/section instances. Observe them without replacing factories.
  await expect.poll(async () => frame.locator('body').evaluate((_body, machine) => {
    const w = window as any; const runtime = w.H5P; const queue = [...(runtime?.instances || [])]; const seen = new Set();
    while (queue.length) {
      const value = queue.shift(); if (!value || typeof value !== 'object' || seen.has(value) || value instanceof Node) continue;
      seen.add(value);
      if (value.libraryInfo?.machineName === machine || typeof runtime[machine.split('.')[1]] === 'function' && value instanceof runtime[machine.split('.')[1]]) {
        w.__dataActivityPlayer = value; return true;
      }
      if (typeof value.getInstances === 'function') queue.push(...value.getInstances());
      if (Array.isArray(value)) queue.push(...value);
      else for (const key of ['instance', 'instances', 'chapters', 'sections', 'navigation', 'content', 'children', 'pages', 'book']) if (value[key]) queue.push(value[key]);
    }
    return false;
  }, item.root).catch(() => false), { timeout: 30000, message: `Actual installed ${item.library} instance` }).toBe(true);
  const events = await frame.locator('body').evaluate(() => {
    const w = window as any; const instance = w.__dataActivityPlayer;
    w.__dataActivityEvents = [];
    if (typeof instance.on === 'function') instance.on('xAPI', (event: any) => w.__dataActivityEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
    return typeof instance.createXAPIEventTemplate === 'function' ? instance.createXAPIEventTemplate('answered').data.statement.object : null;
  });
  const state = () => frame.locator('body').evaluate(() => (window as any).__dataActivityPlayer.getCurrentState());
  const score = () => frame.locator('body').evaluate(() => { const instance = (window as any).__dataActivityPlayer; return { score: instance.getScore(), maximum: instance.getMaxScore() }; });
  const player = scope || frame;
  const expected = compact(item);
  if (item.type === 'h5p-summary') {
    const root = player.locator('.h5p-summary');
    const choose = async (text: string) => {
      const alternative = root.getByRole('radio', { name: text, exact: true });
      await expect(alternative).toBeVisible(); await alternative.click();
    };
    await choose(expected.statementGroups[0].statements[1]);
    await expect(root.locator('.summary-failed')).toHaveCount(1);
    expect(await score()).toEqual({ score: 0, maximum: 2 });
    await choose(expected.statementGroups[0].statements[0]);
    await choose(expected.statementGroups[1].statements[0]);
    await expect.poll(score).toEqual({ score: 1, maximum: 2 });
    await expect(root.locator('.h5p-joubelui-score-bar')).toContainText('1/2');
    const rootEvents = await frame.locator('body').evaluate((_body, object) => (window as any).__dataActivityEvents.filter((entry: any) => entry.object.id === object.id && entry.result?.score?.max === 2), events);
    expect(rootEvents.at(-1)).toMatchObject({ verb: { id: 'http://adlnet.gov/expapi/verbs/answered' }, result: { score: { raw: 1, max: 2 } } });
    if (requirePreviewRoot) expect(rootEvents.at(-1).object.definition.extensions['http://h5p.org/x-api/h5p-subContentId']).toBe('preview-container');
    await player.getByRole('button', { name: 'Retry summary', exact: true }).click();
    await choose(expected.statementGroups[0].statements[0]);
    await choose(expected.statementGroups[1].statements[0]);
    await expect.poll(score).toEqual({ score: 2, maximum: 2 });
    await expect(root.locator('.h5p-joubelui-score-bar')).toContainText('2/2');
    const final = await frame.locator('body').evaluate((_body, object) => (window as any).__dataActivityEvents.filter((entry: any) => entry.object.id === object.id && entry.result?.score?.max === 2).at(-1), events);
    expect(final.result.score).toMatchObject({ raw: 2, max: 2 });
    expect(final.object).toEqual(events);
  } else if (item.type === 'questionnaire') {
    const root = player.locator('.h5p-questionnaire');
    await root.getByRole('button', { name: /^(?:Continue|Next)/ }).click();
    await expect(root.getByRole('alert')).toBeVisible();
    await expect(root.getByRole('alert')).toHaveText('This question requires an answer');
    expect((await state()).progress || 0).toBe(0);
    await root.getByRole('button', { name: 'Close error message', exact: true }).click();
    await root.locator('textarea').fill(`${item.organism} uses ${item.energy} to produce ${item.sugar}.`);
    // OpenEndedQuestion commits its real answer on blur; keyboard focus leaves
    // the field before we navigate, as a learner can do after closing the alert.
    await root.locator('textarea').press('Tab');
    await root.getByRole('button', { name: /^(?:Continue|Next)/ }).click();
    await expect.poll(async () => (await state()).progress).toBe(1);
    const surveyRadio = root.getByRole('radio', { name: item.energy, exact: true });
    try { await expect(surveyRadio).toBeVisible({ timeout: 3000 }); }
    catch (error) {
      console.log('Questionnaire active native DOM', await root.evaluate(element => ({ html: element.innerHTML,
        inputs: [...element.querySelectorAll('input')].map(input => ({ type: input.type, label: input.closest('label')?.textContent, visible: input.getBoundingClientRect().width > 0 })) })));
      throw error;
    }
    await surveyRadio.check();
    await root.getByRole('button', { name: /^(?:Continue|Next)/ }).click();
    await root.getByRole('checkbox', { name: item.energy, exact: true }).check();
    await root.getByRole('checkbox', { name: item.sugar, exact: true }).check();
    await root.getByRole('button', { name: /^(?:Continue|Next)/ }).click();
    await root.getByRole('button', { name: /^Submit/ }).click();
    await expect(root.locator('.h5p-questionnaire-success')).toBeVisible();
    const saved = await state(); expect(saved.finished).toBe(true); expect(saved.questions).toHaveLength(3);
    expect(saved.questions).toEqual([`${item.organism} uses ${item.energy} to produce ${item.sugar}.`, '0', '0[,]1']);
    const completed = await frame.locator('body').evaluate((_body, object) => (window as any).__dataActivityEvents.filter((entry: any) => entry.object.id === object.id && entry.verb.id.endsWith('/completed')).at(-1), events);
    expect(completed).toBeTruthy(); expect(completed.result?.score).toBeUndefined();
    expect(await frame.locator('body').evaluate(() => typeof (window as any).__dataActivityPlayer.getScore)).toBe('undefined');
  } else if (item.type === 'timeline') {
    const root = player.locator('.h5p-timeline');
    await expect(root.locator('.vco-slider')).toBeVisible({ timeout: 30000 });
    await expect(root.locator('.h5p-timeline-data-not-valid')).toHaveCount(0);
    const projected = await frame.locator('body').evaluate(() => (window as any).__dataActivityPlayer.options.timeline);
    expect(projected.language).toBe('en');
    expect(projected.date.map((event: any) => [event.startDate, event.endDate || ''])).toEqual([[item.eventDates![0].split('-').map(Number).join(','), item.eventDates![1].split('-').map(Number).join(',')], [item.eventDates![2].split('-').map(Number).join(','), '']]);
    const next = root.locator('.nav-next');
    const currentSlide = async () => root.locator('.slider-item').evaluateAll(nodes => {
      const slider = nodes[0]?.closest('.vco-slider')?.getBoundingClientRect();
      return nodes.findIndex(node => { const box = node.getBoundingClientRect(); return slider && box.width > 0 && Math.abs((box.left + box.right - slider.left - slider.right) / 2) < slider.width / 3; });
    });
    await expect.poll(currentSlide).toBe(0);
    await next.click(); await expect.poll(currentSlide).toBe(1);
    await expect(root.locator('.slider-item').nth(1)).toContainText(expected.events[0].title);
    await expect(root.locator('.slider-item').nth(1)).toContainText(expected.events[0].description);
    await expect(root.locator('.slider-item').nth(1)).toContainText('2001');
    await next.click(); await expect.poll(currentSlide).toBe(2);
    await expect(root.locator('.slider-item').nth(2)).toContainText(expected.events[1].title);
    await expect(root.locator('.slider-item').nth(2)).toContainText('2003');
    await root.locator('.nav-previous').click(); await expect.poll(currentSlide).toBe(1);
  } else {
    const root = player.locator('.h5p-chart');
    await expect(root.locator(`.h5p-chart-${item.chartType}`)).toBeVisible();
    for (const row of expected.data) await expect(root).toContainText(`${row.label}: ${row.value}`);
    if (item.chartType === 'bar') {
      const bars = root.locator('svg rect'); await expect(bars).toHaveCount(3);
      const actual = await bars.evaluateAll(nodes => nodes.map(node => ({ label: (node as any).__data__.text, value: (node as any).__data__.value, height: Number(node.getAttribute('height')) })));
      expect(actual.map(({ label, value }) => ({ label, value }))).toEqual(expected.data);
      actual.forEach(row => expect(row.height).toBeGreaterThan(0));
      expect(actual[0].height / actual[2].height).toBeCloseTo(item.dataValues![0] / item.dataValues![2], 4);
    } else {
      const slices = root.locator('svg .arc path'); await expect(slices).toHaveCount(3);
      const actual = await slices.evaluateAll(nodes => nodes.map(node => ({ label: (node as any).__data__.data.text, value: (node as any).__data__.data.value,
        angle: (node as any).__data__.endAngle - (node as any).__data__.startAngle, path: node.getAttribute('d') })));
      expect(actual.map(({ label, value }) => ({ label, value }))).toEqual(expected.data);
      const total = item.dataValues!.reduce((a, b) => a + b, 0);
      actual.forEach((row, index) => { expect(row.path).toBeTruthy(); expect(row.angle / (Math.PI * 2)).toBeCloseTo(item.dataValues![index] / total, 4); });
    }
    expect(await frame.locator('body').evaluate(() => typeof (window as any).__dataActivityPlayer.getScore)).toBe('undefined');
  }
  await expect(player.locator('.h5p-placeholder')).toHaveCount(0);
}

async function editStructuredFields(card: Locator, item: GroundedCase, question: { content: any }) {
  const content = question.content;
  if (item.type === 'h5p-summary') {
    await card.getByRole('textbox', { name: 'Summary introduction', exact: true }).fill(content.intro);
    await expect(card.getByRole('radio', { name: 'Group 1 correct statement 1', exact: true })).toBeChecked();
    await card.getByRole('textbox', { name: 'Group 1 hint (optional)', exact: true }).fill(content.statementGroups[0].tip);
  } else if (item.type === 'questionnaire') {
    await card.getByRole('textbox', { name: 'Survey item 1 question', exact: true }).fill(content.questionnaireItems[0].question);
    await expect(card.getByLabel('Survey item 1 required', { exact: true })).toBeChecked();
    await card.getByRole('combobox', { name: 'Survey item 2 type', exact: true }).selectOption('single-choice');
  } else if (item.type === 'timeline') {
    await card.getByRole('textbox', { name: 'Event 1 start date', exact: true }).fill(item.eventDates![0]);
    await card.getByRole('textbox', { name: 'Event 1 end date (optional)', exact: true }).fill(item.eventDates![1]);
    await card.getByRole('textbox', { name: 'Event 2 start date', exact: true }).fill(item.eventDates![2]);
    await card.getByRole('textbox', { name: 'Event 1 description', exact: true }).fill(content.events[0].description);
  } else {
    await card.getByRole('combobox', { name: 'Chart type', exact: true }).selectOption(item.chartType!);
    await card.getByRole('spinbutton', { name: 'Data item 2 value', exact: true }).fill('7.5000');
    await card.getByRole('spinbutton', { name: 'Data item 3 value', exact: true }).fill('11.1250');
  }
}

for (const item of cases) test(`real RAG ${item.kind}: ${item.type} normal workflow and native Studio chat`, async ({ page, request }) => {
  test.setTimeout(180000);
  const timelineDescriptorResponses: Array<{ url: string; method: string; status: number; allowOrigin?: string }> = [];
  if (item.type === 'timeline') page.on('response', response => {
    if (response.url().includes('/h5p-preview/libs/H5P.Timeline-1.1/library.json')) timelineDescriptorResponses.push({
      url: response.url(), method: response.request().method(), status: response.status(), allowOrigin: response.headers()['access-control-allow-origin']
    });
  });
  await runGroundedGenerationCase(page, request, item, { verifyNormalizedContent, verifyPackage, playSourceAnswers, editStructuredFields });
  if (item.type === 'timeline') {
    expect(timelineDescriptorResponses).toContainEqual({ url: 'http://localhost:8092/api/create/h5p-preview/libs/H5P.Timeline-1.1/library.json', method: 'GET', status: 200, allowOrigin: '*' });
    await writeFile('output/h5p-ai-batch4/timeline-browser-descriptor-responses.json', JSON.stringify(timelineDescriptorResponses, null, 2));
  }
});

for (const mode of ['column', 'interactive-book', 'mixed-activity']) test(`${mode} runs all four data activities with native playback and compatible export`, async ({ page, request }) => {
  test.setTimeout(180000);
  const created = await request.post(`${api}/folders`, { data: { name: `Data activity ${mode} ${Date.now()}`, quizCount: 1 } });
  expect(created.ok(), await created.text()).toBeTruthy();
  const folder = (await created.json()).data.folder; const quizId = folder.quizzes[0]._id;
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.stack || error.message));
  page.on('console', message => { if (/Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text()); });
  const items = cases.map(item => item.type === 'chart' ? { ...item, chartType: 'pie' as const } : item);
  try {
    const settings = await request.put(`${api}/quizzes/${quizId}`, { data: { settings: { deliveryTarget: mode === 'mixed-activity' ? 'canvas-lti' : 'h5p-package', targetFormat: mode } } });
    expect(settings.ok(), await settings.text()).toBeTruthy();
    for (const item of items) {
      const question = await request.post(`${api}/questions`, { data: { quizId, type: item.type, difficulty: 'moderate', questionText: `Container task ${item.code}`, content: compact(item), explanation: `Synthetic explicit data ${item.code}.` } });
      expect(question.ok(), await question.text()).toBeTruthy();
      verifyNormalizedContent((await question.json()).data.question, item);
    }
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`); await skipTutorials(page);
    const outer = page.locator('iframe[title="H5P Quiz Preview"]'); await outer.scrollIntoViewIfNeeded();
    const shell = page.frameLocator('iframe[title="H5P Quiz Preview"]');
    if (mode === 'mixed-activity') {
      await expect(shell.locator('.mixed-item-frame')).toHaveCount(4, { timeout: 30000 });
      for (const [index, item] of items.entries()) {
        await expect(shell.locator('.mixed-item-frame').nth(index)).toHaveAttribute('data-scored', item.type === 'h5p-summary' ? 'true' : 'false');
        await shell.locator('.mixed-item-frame').nth(index).scrollIntoViewIfNeeded();
        await playSourceAnswers(shell.frameLocator('.mixed-item-frame').nth(index), item);
      }
    } else {
      await expect(shell.locator('#h5p-native-preview')).toBeVisible({ timeout: 30000 });
      await expect.poll(() => shell.locator('body').evaluate(() => (window as any).H5P?.instances?.[0]?.libraryInfo?.machineName)).toBe(mode === 'column' ? 'H5P.Column' : 'H5P.InteractiveBook');
      for (const item of items) await playSourceAnswers(shell, item, undefined, 0, false);
      expect(await shell.locator('body').evaluate(() => { const root = (window as any).H5P.instances[0]; return { score: root.getScore(), maximum: root.getMaxScore() }; })).toEqual({ score: 2, maximum: 2 });
      const exported = await request.post(`${api}/export/h5p/${quizId}`); expect(exported.ok(), await exported.text()).toBeTruthy();
      const exportId = (await exported.json()).data.exportId;
      const download = await request.get(`${api}/export/${exportId}/download`); expect(download.ok()).toBeTruthy();
      const zip = new AdmZip(await download.body());
      expect(JSON.parse(zip.readAsText('h5p.json')).mainLibrary).toBe(mode === 'column' ? 'H5P.Column' : 'H5P.InteractiveBook');
      const parameters = JSON.parse(zip.readAsText('content/content.json'));
      const content = mode === 'column' ? parameters.content : parameters.chapters.flatMap((chapter: any) => chapter.params.content);
      const children = content.map((entry: any) => entry.content).filter((entry: any) => items.some(item => entry.library === item.library));
      expect(children).toHaveLength(4);
      items.forEach((item, index) => { expect(children[index].library).toBe(item.library); verifyParameters(children[index].params, item); verifyInstalledVersion(zip, item); });
      expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName)).toEqual(['content/content.json']);
    }
    // Unsupported Question Set must report incompatibility, never omit these.
    const rejected = await request.get(`${api}/h5p-preview/quiz/${quizId}/render?containerMode=question-set`);
    expect(rejected.status()).toBe(400);
    expect(await rejected.text()).toMatch(/INCOMPATIBLE_H5P_CONTAINER|does not allow|not support/i);
    expect(errors).toEqual([]);
  } finally { await request.delete(`${api}/folders/${folder._id}`).catch(() => {}); }
});
