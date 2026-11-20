import { expect, test, type APIRequestContext, type FrameLocator, type Locator, type Page } from '@playwright/test';
import PDFDocument from 'pdfkit';
import AdmZip from 'adm-zip';
import { once } from 'node:events';

export const api = 'http://localhost:8051/api/create';
export type GroundedCase = { kind: string; type: string; purpose: string; library: string; root: string;
  code: string; energy: string; sugar: string; organism: string; energyAlias?: string; sugarAlias?: string;
  dataValues?: number[]; dataUnit?: string; eventDates?: string[]; chartType?: 'bar' | 'pie';
  arithmeticConfig?: { quizType: 'arithmetic' | 'linearEquation'; arithmeticType: 'addition' | 'subtraction' | 'multiplication' | 'division'; equationType: 'basic' | 'intermediate' | 'advanced'; useFractions: boolean; maxQuestions: number };
  objectiveText?: string };
export type Reference = { materialId: string; materialName?: string; sourceFile?: string; excerpt: string; chunkIndex?: number;
  pageNumber?: number; pageStart?: number; pageEnd?: number; relevanceScore?: number };
export type GroundedContext = { folder: any; quizId: string; material: any; objective: any; decoyId: string; nativeContentIds: string[]; question?: any };
export type GroundedHooks = {
  verifyNormalizedContent(question: { content: Record<string, any>; correctAnswer: unknown }, item: GroundedCase): void;
  verifyPackage(input: Buffer | string, item: GroundedCase, kind?: 'normal' | 'native'): void | Promise<void>;
  playSourceAnswers(frame: FrameLocator, item: GroundedCase, scope?: Locator, instanceIndex?: number, requirePreviewRoot?: boolean): Promise<void>;
  assertPreviewPolicy?(page: Page, kind: 'normal' | 'native', frame: FrameLocator): Promise<void>;
  editStructuredFields?(card: Locator, item: GroundedCase, question: { content: Record<string, any> }): Promise<void>;
  reloadNativePreview?: boolean;
  acceptNativeVersion?: boolean;
  configureBlueprint?(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext): Promise<void>;
  nativeTemplateWorkflow?(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext): Promise<void>;
  afterNormal?(page: Page, request: APIRequestContext, item: GroundedCase, context: GroundedContext): Promise<void>;
};

export function sourceText(item: GroundedCase, page = 'PAGEONE') {
  // Keep each source page below one real toolkit 300-character chunk, so identical
  // fixture embeddings cannot select a trailing chunk without its glossary.
  const aliases = [item.energyAlias && `RAGQAENERGYALT: ${item.energyAlias}`, item.sugarAlias && `RAGQASUGARALT: ${item.sugarAlias}`].filter(Boolean);
  if (item.dataValues || item.eventDates || item.arithmeticConfig) {
    if (item.dataValues && (item.dataValues.length !== 3 || !item.dataUnit || !item.chartType)) throw new Error('Synthetic measurement source needs three values, a unit and an explicit chart mode.');
    if (item.eventDates && item.eventDates.length !== 3) throw new Error('Synthetic chronology needs an explicit start, end and later event date.');
    // Explicit source-only dates/measurements fit one real 300-character chunk.
    // The old glossary/alias representation remains identical for prior cases.
    return [`RAGQACODE:${item.code}`, `RAGQAENERGY:${item.energy}`, `RAGQASUGAR:${item.sugar}`, `RAGQAORGANISM:${item.organism}`,
      ...(item.dataValues ? [`RAGQAVALUES:${item.dataValues.join(',')}`, `RAGQAUNIT:${item.dataUnit}`, `RAGQACHARTTYPE:${item.chartType}`] : []),
      ...(item.eventDates ? [`RAGQADATES:${item.eventDates.join('|')}`] : []),
      ...(item.arithmeticConfig ? [`RAGQAARITH:${[item.arithmeticConfig.quizType, item.arithmeticConfig.arithmeticType, item.arithmeticConfig.equationType, item.arithmeticConfig.useFractions, item.arithmeticConfig.maxQuestions].join('|')}`] : []),
      `Page marker:${item.code}${page}`, `${item.organism} uses ${item.energy} to produce ${item.sugar}.`,
      ...(item.dataValues ? [`Measurements in ${item.dataUnit}: ${[item.energy, item.sugar, item.organism].map((term, index) => `${term}=${item.dataValues![index]}`).join('; ')}.`] : []),
      ...(item.eventDates ? [`${item.energy} observed ${item.eventDates[0]}–${item.eventDates[1]}; ${item.sugar} recorded ${item.eventDates[2]}.`] : []),
      ...(item.arithmeticConfig ? ['Use the listed skill/settings; native runtime chooses operands and answers.'] : [])].join('\n');
  }
  return `Synthetic fictional glossary\nRAGQACODE: ${item.code}\nRAGQAENERGY: ${item.energy}\nRAGQASUGAR: ${item.sugar}\nRAGQAORGANISM: ${item.organism}\n${aliases.length ? aliases.join('\n') + '\n' : ''}Page marker: ${item.code}${page}\n${item.organism} uses ${item.energy} to produce ${item.sugar}.`;
}
export async function sourcePdf(item: GroundedCase) {
  const document = new PDFDocument({ size: 'LETTER', margin: 45 });
  const chunks: Buffer[] = [];
  document.on('data', (chunk: Buffer) => chunks.push(chunk));
  document.fontSize(12).text(sourceText(item));
  document.addPage().fontSize(12).text(sourceText(item, 'PAGETWO'));
  const ended = once(document, 'end'); document.end(); await ended;
  return Buffer.concat(chunks);
}
export function sourceDocx(item: GroundedCase) {
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const zip = new AdmZip();
  zip.addFile('[Content_Types].xml', Buffer.from('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'));
  zip.addFile('_rels/.rels', Buffer.from('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'));
  zip.addFile('word/document.xml', Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${sourceText(item).split('\n').map(line => `<w:p><w:r><w:t xml:space="preserve">${escape(line)}</w:t></w:r></w:p>`).join('')}<w:sectPr/></w:body></w:document>`));
  return zip.toBuffer();
}
export async function ready(request: APIRequestContext, materialId: string) {
  await expect.poll(async () => {
    const response = await request.get(`${api}/materials/${materialId}/status`);
    expect(response.ok(), await response.text()).toBeTruthy();
    const material = (await response.json()).data.material;
    if (material.processingStatus === 'failed') throw new Error(`Material processing failed: ${material.processingError}`);
    return material.processingStatus;
  }, { timeout: 60000, intervals: [500, 1000, 2000] }).toBe('completed');
}
export async function skipTutorials(page: Page) {
  const skip = page.getByRole('button', { name: 'Skip tutorials', exact: true }).first();
  await skip.waitFor({ state: 'visible', timeout: 1500 }).catch(() => {});
  if (await skip.isVisible()) await skip.click();
}
export function verifyReferences(references: Reference[], item: GroundedCase, materialId: string, decoyId: string, finiteScores: boolean) {
  expect(references.length).toBeGreaterThan(0);
  for (const reference of references) {
    expect(reference.materialId).toBe(materialId);
    expect(reference.materialId).not.toBe(decoyId);
    expect(reference.materialName).toBeTruthy();
    expect(reference.sourceFile).toBeTruthy();
    expect(reference.excerpt).toContain(item.code);
    expect(reference.excerpt).not.toContain('DECOYQA');
    expect(Number.isInteger(reference.chunkIndex) && reference.chunkIndex! >= 0).toBe(true);
    if (finiteScores) expect(Number.isFinite(reference.relevanceScore)).toBe(true);
    if (item.kind === 'pdf') {
      expect(reference.sourceFile).toBe(`synthetic-${item.code}.pdf`);
      expect([1, 2]).toContain(reference.pageNumber);
      expect(reference.pageStart).toBe(reference.pageNumber);
      expect(reference.pageEnd).toBe(reference.pageNumber);
      expect(reference.excerpt).toContain(`${item.code}${reference.pageNumber === 1 ? 'PAGEONE' : 'PAGETWO'}`);
    } else {
      expect(reference.pageNumber).toBeUndefined();
      expect(reference.pageStart).toBeUndefined();
      expect(reference.pageEnd).toBeUndefined();
      if (item.kind === 'docx') expect(reference.sourceFile).toBe(`synthetic-${item.code}.docx`);
    }
  }
  if (item.kind === 'pdf') expect([...new Set(references.map(reference => reference.pageNumber))].sort()).toEqual([1, 2]);
}

export async function runGroundedGenerationCase(page: Page, request: APIRequestContext, item: GroundedCase, hooks: GroundedHooks) {
  const { verifyNormalizedContent, verifyPackage, playSourceAnswers } = hooks;
  const created = await request.post(`${api}/folders`, { data: { name: `Synthetic RAG ${item.kind} ${Date.now()}`, quizCount: 1 } });
  expect(created.ok(), await created.text()).toBeTruthy();
  const folder = (await created.json()).data.folder;
  const quizId = folder.quizzes[0]._id;
  const errors: string[] = [];
  const nativeContentIds: string[] = [];
  page.on('pageerror', error => { errors.push(error.stack || error.message); console.log('H5P runtime error:', error.stack || error.message); });
  page.on('console', message => {
    if (/Failed to create instance|rendering placeholder/.test(message.text())) errors.push(message.text());
  });
  try {
    const decoySource = sourceText({ ...item, code: 'DECOYQA20261013', energy: 'DECOENERGY', sugar: 'DECOSUGAR', organism: 'DECOORGANISM',
      energyAlias: item.energyAlias ? 'DECO ENERGY' : undefined, sugarAlias: item.sugarAlias ? 'DECO SUGAR' : undefined,
      dataValues: item.dataValues ? [91.25, 92.5, 93.75] : undefined, dataUnit: item.dataUnit ? 'DECOUNIT' : undefined,
      eventDates: item.eventDates ? ['1991-01-01', '1991-01-02', '1991-01-03'] : undefined,
      arithmeticConfig: item.arithmeticConfig ? { ...item.arithmeticConfig, arithmeticType: 'subtraction', maxQuestions: 3 } : undefined });
    const decoy = await request.post(`${api}/materials/text`, { data: { folderId: folder._id, name: 'Unassigned competing glossary', content: Array.from({ length: 18 }, (_, index) => `Decoy section ${index + 1}\n${decoySource}`).join('\n\n') } });
    expect(decoy.ok(), await decoy.text()).toBeTruthy();
    const decoyId = (await decoy.json()).data.material._id;
    await ready(request, decoyId);

    await page.goto(`/course/${folder._id}`); await skipTutorials(page);
    let material;
    if (item.kind === 'text') {
      await page.getByRole('button', { name: 'Add Text', exact: true }).click();
      await page.getByPlaceholder('Paste your text content here...').fill(sourceText(item));
      const uploaded = page.waitForResponse(response => response.url().endsWith('/materials/text') && response.request().method() === 'POST');
      await page.locator('.text-form').getByRole('button', { name: 'Add Text', exact: true }).click();
      material = (await (await uploaded).json()).data.material;
    } else {
      const uploaded = page.waitForResponse(response => response.url().endsWith('/materials/upload') && response.request().method() === 'POST');
      await page.locator('.material-upload input[type="file"]').setInputFiles({ name: `synthetic-${item.code}.${item.kind}`,
        mimeType: item.kind === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: item.kind === 'pdf' ? await sourcePdf(item) : sourceDocx(item) });
      const uploadResponse = await uploaded;
      expect(uploadResponse.ok(), await uploadResponse.text()).toBeTruthy();
      material = (await uploadResponse.json()).data.materials[0];
    }
    await ready(request, material._id);
    const listing = await request.get(`${api}/materials/folder/${folder._id}`);
    const indexed = (await listing.json()).data.materials.find((candidate: { _id: string }) => candidate._id === material._id);
    expect(indexed.type).toBe(item.kind);
    expect(indexed.processingMetadata.chunkCount).toBeGreaterThan(0);
    expect(indexed.processingMetadata.embeddedChunkCount).toBe(indexed.processingMetadata.chunkCount);
    expect(indexed.processingMetadata.embeddingCollection).toMatch(/^create-e2e-materials-/);
    if (item.kind === 'pdf') expect(indexed.processingMetadata.pageCount).toBe(2);
    const decoyIndexed = (await (await request.get(`${api}/materials/folder/${folder._id}`)).json()).data.materials.find((candidate: { _id: string }) => candidate._id === decoyId);
    expect(decoyIndexed.processingMetadata.chunkCount).toBeGreaterThan(5);
    // This API reads the actual indexed Qdrant chunks, not material.content.
    const vectorPreview = await request.get(`${api}/materials/${material._id}/preview`);
    expect(vectorPreview.ok(), await vectorPreview.text()).toBeTruthy();
    const stored = (await vectorPreview.json()).data;
    expect(stored.chunkCount).toBeGreaterThan(0);
    expect(stored.content).toContain(item.code);
    expect(stored.content).not.toContain('DECOYQA');

    await page.goto(`/course/${folder._id}/quiz/${quizId}?tab=materials`);
    const targetMaterial = page.locator('.material-assignment-card').filter({ hasText: material.name });
    const assignment = page.waitForResponse(response => response.url().endsWith(`/quizzes/${quizId}/materials`) && response.request().method() === 'PUT');
    await targetMaterial.getByText('Click to assign', { exact: true }).click();
    const assignmentResponse = await assignment;
    expect(assignmentResponse.ok(), await assignmentResponse.text()).toBeTruthy();
    const assigned = (await (await request.get(`${api}/quizzes/${quizId}`)).json()).data.quiz;
    expect(assigned.materials.map((entry: { _id: string }) => entry._id)).toEqual([material._id]);
    await page.getByRole('button', { name: 'Next: Set Learning Objectives' }).click();
    await page.getByRole('button', { name: 'Generate Complete Learning Objectives', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Next: Generate Questions' })).toBeVisible({ timeout: 60000 });
    const objectivesResponse = await request.get(`${api}/objectives/quiz/${quizId}`);
    expect(objectivesResponse.ok(), await objectivesResponse.text()).toBeTruthy();
    const objectives = (await objectivesResponse.json()).data.objectives;
    expect(objectives).toHaveLength(1);
    const objective = objectives[0];
    expect(objective.text).toBe(item.objectiveText || 'Identify the source glossary terms for energy, stored sugar, and the organism.');
    expect(objective.text).not.toContain(item.energy);
    expect(objective.text).not.toContain(item.code);
    verifyReferences(objective.generationMetadata.sourceReferences, item, material._id, decoyId, false);
    await page.getByRole('button', { name: 'Next: Generate Questions' }).click();
    await page.locator('label.pedagogical-stream').filter({ has: page.getByRole('radio', { name: item.purpose, exact: true }) }).click();
    await page.locator('label.generation-layout-choice').filter({ has: page.getByRole('radio', { name: 'Standalone', exact: true }) }).click();
    const update = page.getByRole('button', { name: 'Update plan', exact: true }); if (await update.isVisible()) await update.click();
    const context: GroundedContext = { folder, quizId, material, objective, decoyId, nativeContentIds };
    if (hooks.configureBlueprint) await hooks.configureBlueprint(page, request, item, context);
    else {
      await page.locator('.plan-col-count input.count-input').fill('1');
      await page.getByRole('button', { name: 'AI Auto Mode', exact: true }).click();
      await page.getByRole('checkbox', { name: 'Let CREATE recommend the quiz length based on LO complexity and materials' }).uncheck();
      await page.getByLabel('How many questions do you want to generate?').fill('1');
      await page.getByLabel('Additional Instructions (Optional)').fill(`E2E requested type: ${item.type}. Assess the selected source glossary only. Use text only.`);
      await page.getByRole('button', { name: 'Generate Plan', exact: true }).click();
    }
    await expect(page.getByRole('button', { name: 'Generate 1 Question', exact: true })).toBeEnabled({ timeout: 30000 });
    expect(await page.locator('.plan-col-type select').first().inputValue()).toBe(item.type);
    expect(await page.locator('.plan-col-lo select').inputValue()).toBe(objective._id);
    await page.getByRole('button', { name: 'Generate 1 Question', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Review Questions', exact: true })).toBeVisible({ timeout: 60000 });
    const questions = (await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions;
    expect(questions).toHaveLength(1);
    const question = questions[0];
    expect(question.type).toBe(item.type);
    expect(question.learningObjective._id).toBe(objective._id);
    expect(question.generationMetadata.useCustomPromptOnly).not.toBe(true);
    expect(question.generationMetadata.llmModel).toBe('e2e-fixture-rag-evidence');
    expect([...new Set(question.generationMetadata.generatedFrom)]).toEqual([material._id]);
    verifyNormalizedContent(question, item);
    const authoredQuestion = JSON.stringify({ questionText: question.questionText, content: question.content, correctAnswer: question.correctAnswer, explanation: question.explanation });
    for (const term of [item.code, item.energy, item.sugar, item.organism]) expect(authoredQuestion).toContain(term);
    verifyReferences(question.generationMetadata.sourceReferences, item, material._id, decoyId, true);
    const referencesToResolve = item.kind === 'pdf'
      ? [...new Map(question.generationMetadata.sourceReferences.map((reference: Reference) => [reference.pageNumber, reference])).values()] as Reference[]
      : [question.generationMetadata.sourceReferences[0]];
    for (const reference of referencesToResolve) {
      const resolved = await request.post(`${api}/materials/${material._id}/reference/resolve`, { data: reference });
      expect(resolved.ok(), await resolved.text()).toBeTruthy();
      const resolvedReference = (await resolved.json()).data;
      expect(resolvedReference.materialId).toBe(material._id);
      expect(resolvedReference.excerpt).toContain(item.code);
      if (item.kind === 'pdf') {
        expect(resolvedReference).toMatchObject({ pageNumber: reference.pageNumber, pageCount: 2, previewKind: 'pdf', hasSourceFile: true, sourceFile: `synthetic-${item.code}.pdf` });
        expect(resolvedReference.excerpt).toContain(`${item.code}${reference.pageNumber === 1 ? 'PAGEONE' : 'PAGETWO'}`);
      }
    }
    const card = page.locator('.question-item').first();
    await card.getByTitle('Edit question', { exact: true }).click();
    const editedTask = `${question.questionText} Review confirmed.`;
    await card.locator('textarea').first().fill(editedTask);
    await hooks.editStructuredFields?.(card, item, question);
    const savedEdit = page.waitForResponse(response => response.url().endsWith(`/questions/${question._id}`) && response.request().method() === 'PUT');
    await card.getByRole('button', { name: /^Save(?: changes)?$/ }).click();
    const editResponse = await savedEdit; expect(editResponse.ok(), await editResponse.text()).toBeTruthy();
    await page.reload(); await expect(page.getByRole('heading', { name: 'Review Questions', exact: true })).toBeVisible();
    const roundTrip = (await (await request.get(`${api}/questions/quiz/${quizId}`)).json()).data.questions[0];
    context.question = roundTrip;
    expect(roundTrip.questionText).toBe(editedTask); verifyNormalizedContent(roundTrip, item);
    expect(roundTrip.content).toEqual(question.content);
    verifyReferences(roundTrip.generationMetadata.sourceReferences, item, material._id, decoyId, true);
    await page.getByRole('navigation', { name: 'Quiz creation steps' }).getByRole('button', { name: /^Preview/ }).click();
    await page.locator('iframe[title="H5P Quiz Preview"]').scrollIntoViewIfNeeded();
    await expect(page.frameLocator('iframe[title="H5P Quiz Preview"]').locator('#h5p-native-preview')).toBeVisible({ timeout: 30000 });
    await hooks.assertPreviewPolicy?.(page, 'normal', page.frameLocator('iframe[title="H5P Quiz Preview"]'));
    await playSourceAnswers(page.frameLocator('iframe[title="H5P Quiz Preview"]'), item);
    const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Export to H5P', exact: true }).click();
    await verifyPackage((await (await download).path())!, item, 'normal');

    await hooks.afterNormal?.(page, request, item, context);
    if (hooks.nativeTemplateWorkflow) {
      await hooks.nativeTemplateWorkflow(page, request, item, context);
      expect(errors).toEqual([]);
      return;
    }

    await page.goto(`/h5p-studio?create=workspace&courseId=${folder._id}`); await skipTutorials(page);
    await page.getByRole('combobox', { name: 'Conversation stage' }).selectOption('build');
    await page.getByRole('button', { name: `Remove context ${folder.name}`, exact: true }).click();
    await page.getByRole('button', { name: 'Add tools and materials' }).click();
    await page.getByRole('option', { name: /^Materials/ }).click();
    await page.getByRole('option', { name: new RegExp(material.name.replace(/\s+/g, ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click();
    await page.getByRole('button', { name: 'Add tools and materials' }).click();
    await page.getByRole('option', { name: /^Learning objectives/ }).click();
    await page.getByRole('option', { name: new RegExp(objective.text) }).click();
    await page.getByRole('textbox', { name: 'Message Studio AI' }).fill(`Create an activity plan for native ${item.library} using only the selected material and learning objective. First show a plan for approval. Do not use images or outside facts.`);
    const createdSession = page.waitForResponse(response => response.url().endsWith('/h5p-editor/authoring/sessions') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Start learning activity', exact: true }).click();
    const sessionResponse = await createdSession;
    expect(sessionResponse.request().postDataJSON()).toMatchObject({ materialIds: [material._id], objectiveIds: [objective._id], contextCourse: false });
    const sessionId = (await sessionResponse.json()).data.session.id;
    const readSession = async () => (await (await request.get(`${api}/h5p-editor/authoring/sessions/${sessionId}`)).json()).data.session;
    await expect.poll(async () => { const session = await readSession(); if (session.status === 'needs_attention') throw new Error(session.error); return session.status; }, { timeout: 45000 }).toBe('awaiting_approval');
    expect((await readSession()).nativePlan.library).toBe(item.library);
    await expect(page.getByRole('button', { name: 'Accept plan & generate', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Accept plan & generate', exact: true }).click();
    await expect.poll(async () => { const session = await readSession(); if (session.status === 'needs_attention') throw new Error(session.error); return session.status; }, { timeout: 45000 }).toBe('ready');
    const session = await readSession();
    const version = session.versions[0]; nativeContentIds.push(version.contentId);
    expect(version.representation).toBe('native-fork');
    verifyReferences(version.sourceReferences, item, material._id, decoyId, false);
    if (hooks.acceptNativeVersion) {
      expect(version.state).toBe('candidate'); expect(session.candidateVersionId).toBe(version.id);
      const accepted = page.waitForResponse(response => response.url().endsWith(`/authoring/sessions/${sessionId}/accept`) && response.request().method() === 'POST');
      await page.getByRole('button', { name: 'Accept changes', exact: true }).click();
      const acceptResponse = await accepted; expect(acceptResponse.ok(), await acceptResponse.text()).toBeTruthy();
      expect(acceptResponse.request().postDataJSON()).toMatchObject({ versionId: version.id });
      await expect.poll(async () => { const current = await readSession(); return {
        currentVersionId: current.currentVersionId, candidateVersionId: current.candidateVersionId,
        state: current.versions.find((candidate: any) => candidate.id === version.id)?.state
      }; }, { timeout: 30000 }).toEqual({ currentVersionId: version.id, candidateVersionId: null, state: 'accepted' });
      await test.info().attach('accepted-native-authoring-version', { body: Buffer.from(JSON.stringify({ sessionId,
        acceptedVersionId: version.id, library: version.library, contentId: version.contentId,
        currentVersionId: version.id, candidateVersionId: null, state: 'accepted', materialIds: [material._id], objectiveIds: [objective._id],
        materialType: item.kind, parserAndIndex: indexed.processingMetadata,
        objectiveSourceReferences: objective.generationMetadata.sourceReferences,
        normalQuestion: { id: question._id, type: question.type, linkedObjectiveId: question.learningObjective._id,
          generatedFrom: question.generationMetadata.generatedFrom, useCustomPromptOnly: question.generationMetadata.useCustomPromptOnly,
          sourceReferences: question.generationMetadata.sourceReferences },
        nativeSourceReferences: version.sourceReferences }, null, 2)), contentType: 'application/json' });
    }
    if (hooks.reloadNativePreview) {
      expect(version.library).toBe(item.library);
      await page.reload();
      await expect(page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ })).toBeVisible({ timeout: 30000 });
      const restored = await readSession();
      expect(restored.status).toBe('ready');
      expect(restored.versions[0].contentId).toBe(version.contentId);
      expect(restored.versions[0].library).toBe(item.library);
      if (hooks.acceptNativeVersion) { expect(restored.currentVersionId).toBe(version.id); expect(restored.candidateVersionId).toBeNull(); expect(restored.versions[0].state).toBe('accepted'); }
      verifyReferences(restored.versions[0].sourceReferences, item, material._id, decoyId, false);
    }
    await page.getByRole('button', { name: /Activity preview.*Independent Studio activity/ }).click();
    await page.locator('iframe[title^="Preview "]').scrollIntoViewIfNeeded();
    await expect(page.frameLocator('iframe[title^="Preview "]').locator('.h5p-container')).toBeVisible({ timeout: 30000 });
    await hooks.assertPreviewPolicy?.(page, 'native', page.frameLocator('iframe[title^="Preview "]'));
    await playSourceAnswers(page.frameLocator('iframe[title^="Preview "]'), item, undefined, 0, false);
    const nativePackage = await request.get(`${api}/h5p-editor/contents/${version.contentId}/download`);
    expect(nativePackage.ok()).toBeTruthy(); await verifyPackage(await nativePackage.body(), item, 'native');
    expect(errors).toEqual([]);
  } finally {
    for (const contentId of nativeContentIds) await request.delete(`${api}/h5p-editor/contents/${contentId}`).catch(() => {});
    await request.delete(`${api}/folders/${folder._id}`).catch(() => {});
  }
}
