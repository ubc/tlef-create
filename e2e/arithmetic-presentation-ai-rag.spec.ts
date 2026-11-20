import { expect, test, type FrameLocator, type Locator, type Page } from '@playwright/test';
import AdmZip from 'adm-zip';
import { buildTextLessonFixtureContent } from '../scripts/e2e-model-fixture.mjs';
import { api, runGroundedGenerationCase, skipTutorials, sourceText, type GroundedCase } from './support/groundedGeneration';

// Real parsers, Qdrant, saved jobs/records and installed players. Model/embedding
// fixtures are deterministic; Arithmetic's native operands are truly random.
const arithmeticObjective = 'Practice the arithmetic skill specified in the selected source.';
const cases: GroundedCase[] = [
  { kind: 'text', type: 'arithmetic-quiz', purpose: 'GAMIFY', root: 'H5P.ArithmeticQuiz', library: 'H5P.ArithmeticQuiz 1.1',
    code: 'RAGMATH5', energy: 'ADD', sugar: 'SUM', organism: 'DRILL', objectiveText: arithmeticObjective,
    arithmeticConfig: { quizType: 'arithmetic', arithmeticType: 'addition', equationType: 'basic', useFractions: false, maxQuestions: 2 } },
  { kind: 'docx', type: 'arithmetic-quiz', purpose: 'GAMIFY', root: 'H5P.ArithmeticQuiz', library: 'H5P.ArithmeticQuiz 1.1',
    code: 'RAGEQ5', energy: 'LINEAR', sugar: 'VALUE', organism: 'PRACTICE', objectiveText: arithmeticObjective,
    arithmeticConfig: { quizType: 'linearEquation', arithmeticType: 'addition', equationType: 'basic', useFractions: true, maxQuestions: 2 } },
  { kind: 'pdf', type: 'course-presentation', purpose: 'SUPPORT', root: 'H5P.CoursePresentation', library: 'H5P.CoursePresentation 1.27',
    code: 'RAGCP5', energy: 'CPLUX', sugar: 'CPSAP', organism: 'CPLEAF' }
];
const expectedContent = (item: GroundedCase) => buildTextLessonFixtureContent(item.type, item);
const plain = (value: string) => value.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/h2>/gi, '\n').replace(/<[^>]*>/g, '').trim();
test.beforeAll(() => {
  expect(process.env.CREATE_E2E_REQUIRE_RAG, 'Strict evidence-only fixture is required.').toBe('true');
  cases.forEach(item => expect(sourceText(item).length).toBeLessThan(300));
});
test.beforeEach(({ page }) => page.setDefaultTimeout(20000));
function verifyNormalizedContent(question: { content: Record<string, any>; correctAnswer: unknown }, item: GroundedCase) {
  const expected = expectedContent(item); expect(question.content).toMatchObject(expected);
  for (const key of Object.keys(expected)) expect(question.content[key]).toEqual(expected[key]);
  // Arithmetic is scored by generated runtime problems, despite no authored key.
  expect(question.correctAnswer).toBeNull();
}
function noAuthoredMedia(value: unknown) {
  if (typeof value === 'string') expect(value).not.toMatch(/https?:\/\/|data:(?:image|audio|video)\/|^(?:image|audio|video)\/|<(?:img|audio|video)\b/i);
  else if (Array.isArray(value)) value.forEach(noAuthoredMedia);
  else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
    if (key === 'path') expect(child).toBeFalsy(); noAuthoredMedia(child);
  }
}
function verifyParameters(params: any, item: GroundedCase) {
  noAuthoredMedia(params); const expected = expectedContent(item);
  if (item.type === 'arithmetic-quiz') {
    expect(params).toMatchObject(expected);
    for (const key of Object.keys(expected)) expect(params[key]).toEqual(expected[key]);
    for (const key of ['questions', 'equations', 'answers', 'maxNumber', 'operandRange']) expect(params[key]).toBeUndefined();
  } else {
    expect(params.override).toMatchObject({ activeSurface: false, hideSummarySlide: true, showSolutionButton: 'off', retryButton: 'off' });
    expect(params.presentation.slides).toHaveLength(3);
    expect(params.presentation.slides.map((slide: any, index: number) => {
      expect(slide.elements).toHaveLength(1);
      const element = slide.elements[0]; expect(element.action.library).toBe('H5P.AdvancedText 1.1');
      expect(element.displayAsButton).toBe(false); expect(element.invisible).toBe(false);
      expect(element.x).toBeGreaterThanOrEqual(0); expect(element.width).toBeGreaterThan(0); expect(element.height).toBeGreaterThan(0);
      expect(element.action.subContentId).toBeTruthy(); expect(slide.keywords[0].main).toBe(expected.slides[index].title);
      return plain(element.action.params.text);
    })).toEqual(expected.slides.map((slide: any) => `${slide.title}\n${slide.text}`));
    expect(new Set(params.presentation.slides.map((slide: any) => slide.elements[0].action.subContentId)).size).toBe(3);
  }
}
function verifyLibrary(zip: AdmZip, item: GroundedCase, kind: 'normal' | 'native' = 'normal') {
  const version = item.type === 'arithmetic-quiz' ? '1.1' : kind === 'native' ? '1.27' : '1.26';
  const [majorVersion, minorVersion] = version.split('.').map(Number);
  // CREATE's package manifest uses canonical version strings; Lumi can use
  // numbers. Both declare the same exact H5P major/minor, with only one root.
  expect(JSON.parse(zip.readAsText('h5p.json')).preloadedDependencies.filter((dependency: any) => dependency.machineName === item.root)
    .map((dependency: any) => ({ machineName: dependency.machineName, majorVersion: String(dependency.majorVersion), minorVersion: String(dependency.minorVersion) })))
    .toEqual([{ machineName: item.root, majorVersion: String(majorVersion), minorVersion: String(minorVersion) }]);
  expect(JSON.parse(zip.readAsText(`${item.root}-${version}/library.json`))).toMatchObject({ machineName: item.root, majorVersion, minorVersion,
    patchVersion: item.type === 'arithmetic-quiz' || kind === 'native' ? 25 : 3 });
}
function verifyPackage(input: Buffer | string, item: GroundedCase, kind: 'normal' | 'native' = 'normal') {
  const zip = new AdmZip(input); expect(JSON.parse(zip.readAsText('h5p.json')).mainLibrary).toBe(item.root); verifyLibrary(zip, item, kind);
  expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName)).toEqual(['content/content.json']);
  const authored = zip.readAsText('content/content.json');
  for (const term of [item.code, item.energy, item.sugar, item.organism]) expect(authored).toContain(term);
  expect(authored).not.toContain('DECOYQA'); verifyParameters(JSON.parse(authored), item);
}

function rational(text: string) {
  const match = text.trim().match(/^(-?\d+)(?:\s*\/\s*(\d+))?$/);
  if (!match) throw new Error(`Unexpected native numeric alternative: ${text}`);
  return Number(match[1]) / Number(match[2] || 1);
}
function solveRenderedProblem(text: string, mode: string) {
  if (mode === 'linearEquation') {
    const equation = text.match(/^\s*(\d+)([xyzab])\s*=\s*(-?\d+(?:\s*\/\s*\d+)?)\s*$/);
    if (!equation) throw new Error(`Unexpected basic native equation: ${text}`);
    return rational(equation[3]) / Number(equation[1]);
  }
  const operation = text.match(/^\s*(\d+)\s*([+−×÷])\s*(\d+)\s*=\s*\?\s*$/);
  if (!operation) throw new Error(`Unexpected native arithmetic expression: ${text}`);
  const x = Number(operation[1]), y = Number(operation[3]);
  return operation[2] === '+' ? x + y : operation[2] === '−' ? x - y : operation[2] === '×' ? x * y : x / y;
}
async function playSourceAnswers(frame: FrameLocator, item: GroundedCase, scope?: Locator, _index = 0, requirePreviewRoot = true) {
  await expect.poll(() => frame.locator('body').evaluate((_body, machine) => {
    const w = window as any; const queue = [...(w.H5P?.instances || [])]; const seen = new Set();
    while (queue.length) {
      const candidate = queue.shift(); if (!candidate || seen.has(candidate)) continue; seen.add(candidate);
      if (candidate.libraryInfo?.machineName === machine) { w.__practicePlayer = candidate; return true; }
      if (typeof candidate.getInstances === 'function') queue.push(...candidate.getInstances());
      if (candidate.chapters) queue.push(...candidate.chapters.map((chapter: any) => chapter.instance));
    }
    return false;
  }, item.root), { timeout: 30000 }).toBe(true);
  const player = scope || frame;
  const expected = expectedContent(item);
  const observed: Record<string, any> = { type: item.type, source: item.code,
    runtime: await frame.locator('body').evaluate(() => ({ origin: window.origin, library: (window as any).__practicePlayer.libraryInfo })) };
  expect(observed.runtime.library.versionedName).toBe(item.type === 'arithmetic-quiz' ? 'H5P.ArithmeticQuiz 1.1'
    : observed.runtime.origin === 'null' ? 'H5P.CoursePresentation 1.26' : 'H5P.CoursePresentation 1.27');
  await frame.locator('body').evaluate(() => {
    const w = window as any; w.__practiceEvents = []; w.__practicePlayer.on('xAPI', (event: any) => w.__practiceEvents.push(JSON.parse(JSON.stringify(event.data.statement))));
    w.__practiceObject = w.__practicePlayer.createXAPIEventTemplate('answered').data.statement.object;
  });
  if (item.type === 'course-presentation') {
    const root = player.locator('.h5p-course-presentation');
    await expect(root.locator('.h5p-slide')).toHaveCount(3);
    const state = () => frame.locator('body').evaluate(() => (window as any).__practicePlayer.getCurrentSlideIndex());
    observed.slides = [];
    for (const [index, slide] of expected.slides.entries()) {
      await expect.poll(state).toBe(index);
      await expect(root.locator('.h5p-slide.h5p-current')).toContainText(slide.title);
      await expect(root.locator('.h5p-slide.h5p-current')).toContainText(slide.text);
      await expect(root.locator('.h5p-slide.h5p-current .h5p-advanced-text')).toHaveCount(1);
      observed.slides.push({ index, text: await root.locator('.h5p-slide.h5p-current').innerText() });
      await expect(root.locator('.h5p-slide.h5p-current')).not.toHaveClass(/h5p-animate/);
      if (index < 2) await root.getByRole('button', { name: 'Next slide', exact: true }).click();
    }
    await root.getByRole('button', { name: 'Previous slide', exact: true }).click(); await expect.poll(state).toBe(1);
    await expect(root.locator('.h5p-slide.h5p-current')).not.toHaveClass(/h5p-animate/);
    await root.getByRole('tab', { name: new RegExp(expected.slides[0].title) }).locator('a').click(); await expect.poll(state).toBe(0);
    expect(await frame.locator('body').evaluate(() => { const root = (window as any).__practicePlayer; return { score: root.getScore(), max: root.getMaxScore(), children: root.elementInstances.flat().map((child: any) => child.libraryInfo.machineName) }; }))
      .toEqual({ score: 0, max: 0, children: ['H5P.AdvancedText', 'H5P.AdvancedText', 'H5P.AdvancedText'] });
    await expect(root.locator('.h5p-summary-slide')).toHaveCount(0);
    expect(await frame.locator('body').evaluate(() => (window as any).__practiceEvents.some((entry: any) => entry.result?.score?.max > 0))).toBe(false);
    observed.navigation = [0, 1, 2, 1, 0]; observed.score = { raw: 0, max: 0 };
  } else {
    const root = player.locator('.h5p-baq'); await expect(root.locator('.h5p-baq-intro-page')).toContainText(expected.intro);
    expect(await frame.locator('body').evaluate(() => (window as any).__practicePlayer.gamePage.quizzes.length)).toBe(2);
    await root.getByRole('button', { name: 'Start', exact: true }).click();
    observed.rounds = [];
    const round = async (wrongFirst: boolean) => {
      const played = { wrongFirst, problems: [] as any[], score: null as any, rootStatement: null as any };
      for (let index = 0; index < 2; index++) {
        const active = root.locator('.question-page.current');
        await expect(active).toBeVisible({ timeout: 15000 });
        const expression = await active.locator('.question').first().innerText();
        const answer = solveRenderedProblem(expression, expected.quizType);
        const options = active.getByRole('radio'); const texts = await options.allTextContents();
        expect(texts).toHaveLength(6);
        const correct = texts.map((text, option) => ({ text, option, correct: Math.abs(rational(text) - answer) < 1e-10 })).filter(row => row.correct);
        expect(correct).toHaveLength(1);
        const selected = wrongFirst && index === 0 ? texts.findIndex(text => Math.abs(rational(text) - answer) > 1e-10) : correct[0].option;
        played.problems.push({ expression, independentlyComputedAnswer: answer, alternatives: texts, selected: texts[selected], correct: !(wrongFirst && index === 0) });
        await options.nth(selected).click();
        await expect(active.locator('.reveal-correct')).toHaveCount(1); await expect(active.locator('.reveal-wrong')).toHaveCount(5);
        if (index === 0) await expect.poll(() => frame.locator('body').evaluate(() => (window as any).__practicePlayer.gamePage.sliding)).toBe(false);
      }
      await expect(root.locator('.h5p-baq-result-page.current')).toBeVisible({ timeout: 15000 });
      const score = wrongFirst ? 1 : 2;
      await expect(root.locator('.h5p-baq-result-page .h5p-joubelui-score-bar')).toContainText(`${score}/2`);
      expect(await frame.locator('body').evaluate(() => (window as any).__practicePlayer.gamePage.score)).toBe(score);
      const final = await frame.locator('body').evaluate(() => { const w = window as any; return w.__practiceEvents.filter((entry: any) => entry.object.id === w.__practiceObject.id && entry.verb.id.endsWith('/answered') && entry.result?.score?.max === 2).at(-1); });
      expect(final).toMatchObject({ result: { score: { raw: score, max: 2 } } });
      if (requirePreviewRoot) expect(final.object.definition.extensions['http://h5p.org/x-api/h5p-subContentId']).toBe('preview-container');
      played.score = { raw: score, max: 2 }; played.rootStatement = final; observed.rounds.push(played);
    };
    await round(true); await root.getByRole('button', { name: 'Retry', exact: true }).click();
    expect(await frame.locator('body').evaluate(() => (window as any).__practicePlayer.gamePage.score)).toBe(0); await round(false);
  }
  await expect(player.locator('.h5p-placeholder')).toHaveCount(0);
  await test.info().attach(`${item.type}-${item.code}-${observed.runtime.origin === 'null' ? 'generated' : 'studio'}-runtime`, {
    body: Buffer.from(JSON.stringify(observed, null, 2)), contentType: 'application/json'
  });
}
async function assertGeneratedFrame(element: Locator, frame: FrameLocator) {
  await expect(element).toHaveAttribute('sandbox', 'allow-scripts');
  expect(await frame.locator('body').evaluate(() => window.origin)).toBe('null');
}
async function assertPreviewPolicy(page: Page, kind: 'normal' | 'native', frame: FrameLocator) {
  const element = page.locator(kind === 'normal' ? 'iframe[title="H5P Quiz Preview"]' : 'iframe[title^="Preview "]');
  if (kind === 'normal') await assertGeneratedFrame(element, frame);
  else {
    // Existing authenticated Studio uses an ordinary Lumi iframe.
    expect(await element.getAttribute('sandbox')).toBeNull();
    expect(await frame.locator('body').evaluate(() => window.origin)).not.toBe('null');
  }
}
async function editStructuredFields(card: Locator, item: GroundedCase, question: { content: any }) {
  if (item.type === 'arithmetic-quiz') {
    await card.getByRole('textbox', { name: 'Arithmetic introduction (optional)', exact: true }).fill(question.content.intro);
    await card.getByRole('combobox', { name: 'Quiz mode', exact: true }).selectOption(question.content.quizType);
    await card.getByRole('spinbutton', { name: 'Maximum problems', exact: true }).fill('2');
    if (item.arithmeticConfig!.quizType === 'linearEquation') {
      await card.getByRole('combobox', { name: 'Equation level', exact: true }).selectOption('basic');
      await expect(card.getByRole('checkbox', { name: 'Enable fractions', exact: true })).toBeChecked();
    } else await card.getByRole('combobox', { name: 'Arithmetic operation', exact: true }).selectOption('addition');
  } else {
    await card.getByRole('textbox', { name: 'Slide 1 title', exact: true }).fill(question.content.slides[0].title);
    await card.getByRole('textbox', { name: 'Slide 2 text', exact: true }).fill(question.content.slides[1].text);
  }
}
for (const item of cases) test(`real RAG ${item.kind}: ${item.type} ${item.arithmeticConfig?.quizType || 'reading'} normal and native Studio`, async ({ page, request }) => {
  test.setTimeout(240000);
  await runGroundedGenerationCase(page, request, item, { verifyNormalizedContent, verifyPackage, playSourceAnswers, assertPreviewPolicy, editStructuredFields, reloadNativePreview: true, acceptNativeVersion: true });
});

for (const mode of ['column', 'interactive-book', 'mixed-activity']) test(`${mode}: supported native practice/presentation playback and rejected incompatible containers`, async ({ page, request }) => {
  test.setTimeout(180000);
  const created = await request.post(`${api}/folders`, { data: { name: `Practice/presentation ${mode} ${Date.now()}`, quizCount: 1 } });
  expect(created.ok(), await created.text()).toBeTruthy(); const folder = (await created.json()).data.folder; const quizId = folder.quizzes[0]._id;
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.stack || error.message));
  page.on('console', message => { if (/Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text()); });
  const items = mode === 'mixed-activity' ? [cases[0], cases[2]] : [cases[2]];
  try {
    const layout = await request.put(`${api}/quizzes/${quizId}`, { data: { settings: { deliveryTarget: mode === 'mixed-activity' ? 'canvas-lti' : 'h5p-package', targetFormat: mode } } });
    expect(layout.ok(), await layout.text()).toBeTruthy();
    for (const item of items) { const response = await request.post(`${api}/questions`, { data: { quizId, type: item.type, difficulty: 'moderate', questionText: `Native ${item.code}`, content: expectedContent(item), explanation: 'Source-defined practice settings or reading content.' } });
      expect(response.ok(), await response.text()).toBeTruthy(); verifyNormalizedContent((await response.json()).data.question, item); }
    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=preview`); await skipTutorials(page);
    await page.locator('iframe[title="H5P Quiz Preview"]').scrollIntoViewIfNeeded(); const shell = page.frameLocator('iframe[title="H5P Quiz Preview"]');
    await assertGeneratedFrame(page.locator('iframe[title="H5P Quiz Preview"]'), shell);
    if (mode === 'mixed-activity') {
      await expect(shell.locator('.mixed-item-frame')).toHaveCount(2, { timeout: 30000 });
      for (const [index, item] of items.entries()) {
        await expect(shell.locator('.mixed-item-frame').nth(index)).toHaveAttribute('data-scored', item.type === 'arithmetic-quiz' ? 'true' : 'false');
        await shell.locator('.mixed-item-frame').nth(index).scrollIntoViewIfNeeded();
        await assertGeneratedFrame(shell.locator('.mixed-item-frame').nth(index), shell.frameLocator('.mixed-item-frame').nth(index));
        await playSourceAnswers(shell.frameLocator('.mixed-item-frame').nth(index), item);
      }
      for (const rejectedMode of ['column', 'interactive-book', 'question-set']) expect((await request.get(`${api}/h5p-preview/quiz/${quizId}/render?containerMode=${rejectedMode}`)).status()).toBe(400);
    } else {
      await expect(shell.locator('#h5p-native-preview')).toBeVisible({ timeout: 30000 }); await playSourceAnswers(shell, items[0], undefined, 0, false);
      const exported = await request.post(`${api}/export/h5p/${quizId}`); expect(exported.ok(), await exported.text()).toBeTruthy();
      const exportId = (await exported.json()).data.exportId; const downloaded = await request.get(`${api}/export/${exportId}/download`); expect(downloaded.ok()).toBeTruthy();
      const zip = new AdmZip(await downloaded.body()); expect(JSON.parse(zip.readAsText('h5p.json')).mainLibrary).toBe(mode === 'column' ? 'H5P.Column' : 'H5P.InteractiveBook');
      const params = JSON.parse(zip.readAsText('content/content.json')); const entries = mode === 'column' ? params.content : params.chapters.flatMap((chapter: any) => chapter.params.content);
      const child = entries.map((entry: any) => entry.content).filter((entry: any) => entry.library === 'H5P.CoursePresentation 1.26'); expect(child).toHaveLength(1);
      verifyParameters(child[0].params, items[0]); verifyLibrary(zip, items[0]);
      expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName)).toEqual(['content/content.json']);
      expect((await request.get(`${api}/h5p-preview/quiz/${quizId}/render?containerMode=question-set`)).status()).toBe(400);
    }
    expect(errors).toEqual([]);
  } finally { await request.delete(`${api}/folders/${folder._id}`).catch(() => {}); }
});
