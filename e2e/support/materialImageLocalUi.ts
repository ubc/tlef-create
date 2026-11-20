import { expect, type APIRequestContext, type FrameLocator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import AdmZip from 'adm-zip';

export const api = 'http://localhost:8151/api/create';
export const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
export async function data(response: Awaited<ReturnType<APIRequestContext['get']>>) {
  expect(response.ok(), `HTTP ${response.status()} ${new URL(response.url()).pathname}`).toBe(true);
  return (await response.json()).data;
}
export async function processed(request: APIRequestContext, id: string) {
  await expect.poll(async () => {
    const material = (await data(await request.get(`${api}/materials/${id}/status`))).material;
    if (material.processingStatus === 'failed') throw new Error('MATERIAL_IMAGE_UI_PROCESSING_FAILED');
    return material.processingStatus;
  }, { timeout: 60000 }).toBe('completed');
}
export async function fixtureProof(request: APIRequestContext) {
  const isolation = JSON.parse(await fs.readFile(path.resolve('output/h5p-material-image-local-ui', process.env.CREATE_MATERIAL_IMAGE_LOCAL_UI_RUN_ID!, 'isolation.json'), 'utf8'));
  const url = new URL(isolation.fixtureOrigin); expect(url.hostname).toBe('127.0.0.1');
  const response = await request.get(url.origin + '/proof'); expect(response.ok()).toBe(true); return response.json();
}
export function references(refs: any[], ids: string[], image: any) {
  expect(refs.length).toBeGreaterThan(0);
  for (const ref of refs) { expect(ids).toContain(String(ref.materialId)); expect(ref.excerpt).toBeTruthy(); expect(ref.materialName).toBeTruthy(); }
  expect(refs).toEqual(expect.arrayContaining([expect.objectContaining({ materialId: image.materialId,
    materialImageId: image.imageId, materialImageSha256: image.sha256 })]));
}
export function packageBytes(bytes: Buffer, sample: any, expectedRoot: 'H5P.Column' | 'H5P.MultiChoice') {
  const zip = new AdmZip(bytes), metadata = JSON.parse(zip.readAsText('h5p.json')), rootParams = JSON.parse(zip.readAsText('content/content.json'));
  expect(metadata.mainLibrary).toBe(expectedRoot);
  if (expectedRoot === 'H5P.Column') {
    expect(rootParams.content).toHaveLength(1);
    expect(rootParams.content[0].content.library).toBe('H5P.MultiChoice 1.16');
  }
  const params = expectedRoot === 'H5P.Column' ? rootParams.content[0].content.params : rootParams;
  expect(params.media.type.library).toBe('H5P.Image 1.1');
  const image = params.media.type.params; expect(image.decorative).toBe(false); expect(image.alt).toBe(sample.draft.alt);
  expect(image.file.mime).toBe('image/png'); expect(image.file.path).not.toMatch(/https?:|\.\./);
  const pixels = zip.readFile('content/' + image.file.path)!; expect(hash(pixels)).toBe(sample.imageSHA256);
  expect(params.question.replace(/<[^>]*>/gu, '').trim()).toBe(sample.draft.questionText);
  const answers = params.answers.filter((answer: any) => answer.correct); expect(answers).toHaveLength(1);
  expect(answers[0].text.replace(/<[^>]*>/gu, '').trim()).toBe(sample.draft.correctAnswer);
  expect(params.behaviour).toMatchObject({ type: 'single', enableRetry: true, enableCheckButton: true });
  for (const entry of zip.getEntries().filter(item => item.entryName.endsWith('/library.json'))) {
    const library = JSON.parse(entry.getData().toString('utf8')), directory = entry.entryName.slice(0, -'library.json'.length);
    for (const asset of [...(library.preloadedJs || []), ...(library.preloadedCss || [])]) expect(zip.getEntry(directory + asset.path)).not.toBeNull();
  }
  return { mainLibrary: metadata.mainLibrary, imageSHA256: hash(pixels), imagePath: image.file.path,
    questionText: sample.draft.questionText, answer: sample.draft.correctAnswer, bytes: bytes.length };
}
export async function nativeQuestion(page: Page, request: APIRequestContext, frame: FrameLocator, sample: any, normal: boolean) {
  const element = page.locator(normal ? 'iframe[title="H5P Quiz Preview"]' : 'iframe[title^="Preview "]');
  if (normal) { await expect(element).toHaveAttribute('sandbox', 'allow-scripts'); expect(await frame.locator('body').evaluate(() => window.origin)).toBe('null'); }
  expect((await element.getAttribute('allow')) || '').not.toMatch(/microphone|camera 'self'/);
  await expect(frame.locator('.h5p-placeholder')).toHaveCount(0);
  const image = frame.getByRole('img', { name: sample.draft.alt, exact: true });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((item: HTMLImageElement) => item.complete && item.naturalWidth > 0)).toBe(true);
  const pixels = await image.evaluate((item: HTMLImageElement) => ({ src: item.currentSrc, width: item.naturalWidth, height: item.naturalHeight }));
  expect(pixels.width).toBe(sample.width); expect(pixels.height).toBe(sample.height);
  expect(['http://localhost:8151', 'http://localhost:8152']).toContain(new URL(pixels.src).origin);
  const response = await request.get(pixels.src, { maxRedirects: 0 }); expect(response.ok()).toBe(true);
  expect(hash(await response.body())).toBe(sample.imageSHA256);
  await expect(frame.locator('.h5p-question-introduction')).toContainText(sample.draft.questionText);
  const answer = (text: string) => frame.getByRole('radio').filter({ has: frame.getByText(text, { exact: true }) });
  await answer('Blue').click(); await frame.getByRole('button', { name: /^Check/ }).click();
  await expect(frame.locator('.h5p-joubelui-score-bar')).toContainText('0/1');
  await frame.getByRole('button', { name: /^Retry/ }).click();
  await expect(frame.locator('.h5p-joubelui-score-bar')).toHaveCount(0);
  await answer('Blue').click(); await frame.getByRole('button', { name: /^Check/ }).click();
  await expect(frame.locator('.h5p-joubelui-score-bar')).toContainText('0/1');
  await frame.getByRole('button', { name: /^Retry/ }).click();
  await expect(frame.locator('.h5p-joubelui-score-bar')).toHaveCount(0);
  await answer(sample.draft.correctAnswer).click(); await frame.getByRole('button', { name: /^Check/ }).click();
  await expect(frame.locator('.h5p-joubelui-score-bar')).toContainText('1/1');
  return { imageSHA256: sample.imageSHA256, actualImageLoaded: true, wrongScore: 0, correctScore: 1, maxScore: 1, retries: 2,
    replayedWrongScore: 0, noPlaceholder: true };
}
