import { expect, type APIRequestContext, type FrameLocator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import AdmZip from 'adm-zip';
import PDFDocument from 'pdfkit';
import { once } from 'node:events';
import { source } from './iframeTextFixture.mjs';
import { revealIFrameTextPreview, focusIFrameText, prepareIFrameTextWheelPoint, nativeReadingEnd, nativeReadingScrollMetrics } from './iframeTextInteraction.mjs';

export const api = 'http://localhost:8155/api/create';
export const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
export async function data(response: Awaited<ReturnType<APIRequestContext['get']>>) {
  expect(response.ok(), `HTTP ${response.status()} ${new URL(response.url()).pathname}`).toBe(true);
  return (await response.json()).data;
}
export async function processed(request: APIRequestContext, id: string) {
  await expect.poll(async () => {
    const material = (await data(await request.get(`${api}/materials/${id}/status`))).material;
    if (material.processingStatus === 'failed') throw new Error('IFRAME_UI_MATERIAL_PROCESSING_FAILED');
    return material.processingStatus;
  }, { timeout: 60000 }).toBe('completed');
}
export async function uploads() {
  const pdf = new PDFDocument({ margin: 50 }), chunks: Buffer[] = [];
  pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
  pdf.text(source.pdfPages[0]); pdf.addPage().text(source.pdfPages[1]); const end = once(pdf, 'end'); pdf.end(); await end;
  const docx = new AdmZip(), xml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  docx.addFile('[Content_Types].xml', Buffer.from('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'));
  docx.addFile('_rels/.rels', Buffer.from('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'));
  docx.addFile('word/document.xml', Buffer.from('<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + source.docx.split('\n').map((line: string) => '<w:p><w:r><w:t>' + xml(line) + '</w:t></w:r></w:p>').join('') + '<w:sectPr/></w:body></w:document>'));
  return [{ name: 'cedar-schedule.pdf', mimeType: 'application/pdf', buffer: Buffer.concat(chunks) },
    { name: 'cedar-markers.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: docx.toBuffer() }];
}
export async function fixtureProof(request: APIRequestContext) {
  const isolation = JSON.parse(await fs.readFile(path.resolve('output/h5p-iframe-workflow', process.env.CREATE_IFRAME_UI_RUN_ID!, 'isolation.json'), 'utf8'));
  const url = new URL(isolation.fixtureOrigin); expect(url.hostname).toBe('127.0.0.1');
  const response = await request.get(url.origin + '/proof'); expect(response.ok()).toBe(true); return response.json();
}
export function references(refs: any[], ids: string[], pdfId: string) {
  expect([...new Set(refs.map(ref => String(ref.materialId)))].sort()).toEqual([...ids].sort());
  for (const ref of refs) {
    expect(ids).toContain(String(ref.materialId)); expect(ref.materialName).toBeTruthy(); expect(ref.sourceFile).toBeTruthy();
    expect(ref.excerpt).toBeTruthy(); expect(Number.isInteger(ref.chunkIndex)).toBe(true);
    if (String(ref.materialId) === pdfId) { expect([1, 2]).toContain(ref.pageNumber); expect(ref.pageStart).toBe(ref.pageNumber); expect(ref.pageEnd).toBe(ref.pageNumber); }
  }
}

export function packageBytes(bytes: Buffer, readingText: string) {
  const zip = new AdmZip(bytes), metadata = JSON.parse(zip.readAsText('h5p.json')), parameters = JSON.parse(zip.readAsText('content/content.json'));
  expect(metadata.mainLibrary).toBe('H5P.IFrameEmbed');
  expect(parameters).toMatchObject({ width: '500px', minWidth: '300px', height: '500px', resizeSupported: true });
  expect(parameters.source).toMatch(/^iframe-text\/(?:[a-f0-9]{24}-)?reading-[a-f0-9]{64}\.txt$/);
  const actual = zip.readFile('content/' + parameters.source)!;
  expect(actual.equals(Buffer.from('\ufeff' + readingText))).toBe(true);
  expect(parameters.source).toContain(hash(actual));
  const library = JSON.parse(zip.readAsText('H5P.IFrameEmbed-1.0/library.json'));
  expect(library).toMatchObject({ majorVersion: 1, minorVersion: 0, patchVersion: 29 });
  for (const entry of zip.getEntries().filter(item => item.entryName.endsWith('/library.json'))) {
    const descriptor = JSON.parse(entry.getData().toString('utf8')), directory = entry.entryName.slice(0, -'library.json'.length);
    for (const asset of [...(descriptor.preloadedJs || []), ...(descriptor.preloadedCss || [])]) expect(zip.getEntry(directory + asset.path)).not.toBeNull();
  }
  return { fileSHA256: hash(actual), textSHA256: hash(Buffer.from(readingText)), bytes: actual.length };
}
export async function readNativeText(page: Page, request: APIRequestContext, outer: FrameLocator, readingText: string, normal: boolean) {
  const top = page.locator(normal ? 'iframe[title="H5P Quiz Preview"]' : 'iframe[title^="Preview "]');
  await expect(top).toHaveCount(1); await expect(top).toBeVisible({ timeout: 30000 });
  const ancestorVisibility = await revealIFrameTextPreview({ page, target: await top.elementHandle() });
  const element = outer.locator('iframe.h5p-iframe-content'); await expect(element).toBeVisible({ timeout: 30000 });
  expect(await element.getAttribute('scrolling')).toBe('auto');
  const url = await element.getAttribute('src'); expect(url).toBeTruthy();
  const absolute = new URL(url!, normal ? 'http://localhost:8156' : 'http://localhost:8155');
  expect(['http://localhost:8155', 'http://localhost:8156']).toContain(absolute.origin);
  const response = await request.get(absolute.href, { maxRedirects: 0 }); expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']?.split(';')[0].trim().toLowerCase()).toBe('text/plain');
  const bytes = await response.body(); expect(bytes.equals(Buffer.from('\ufeff' + readingText))).toBe(true);
  const inner = outer.frameLocator('iframe.h5p-iframe-content');
  const text = inner.locator('body'); await expect(text).toContainText('END OF CEDAR READING');
  expect((await text.textContent())?.replace(/^\ufeff/, '')).toBe(readingText);
  expect(await text.locator('script, img, audio, video, a, form').count()).toBe(0);
  expect(await text.locator('pre').count()).toBe(1);
  // TXT deliberately disables scripts/RAF. Parent-frame hit checks and trusted
  // top-level pointer input focus it without a TXT locator actionability wait.
  const focus = await focusIFrameText({ page, target: await element.elementHandle() });
  await expect.poll(() => text.evaluate(() => document.hasFocus()), { timeout: 2000 }).toBe(true);
  const metrics = () => text.evaluate(nativeReadingScrollMetrics), initial = await metrics();
  expect(initial.top).toBe(0);
  const keyboardInputs = []; let pageDownCount = 0; const scrollDeadline = Date.now() + 15000;
  while (!nativeReadingEnd(await metrics()) && pageDownCount < 40 && Date.now() < scrollDeadline) {
    const before = await metrics();
    await page.keyboard.press('PageDown'); pageDownCount++;
    await expect.poll(async () => { const current = await metrics(); return current.top > before.top || nativeReadingEnd(current); },
      { timeout: Math.max(1, Math.min(2000, scrollDeadline - Date.now())) }).toBe(true);
    keyboardInputs.push({ key: 'PageDown', before, after: await metrics() });
  }
  const keyboardEnd = await metrics(); expect(nativeReadingEnd(keyboardEnd)).toBe(true);
  // Separate wheel proof follows keyboard success; it cannot rescue a failed
  // keyboard gate. Restore the final paragraph with actual wheel input only.
  const wheelInputs = [];
  if (keyboardEnd.height > keyboardEnd.client + 3) {
    const wheelPoint = await prepareIFrameTextWheelPoint({ page, target: await element.elementHandle(), ancestor: await top.elementHandle() });
    const up = -Math.min(keyboardEnd.client / 2, (keyboardEnd.height - keyboardEnd.client) / 2);
    await page.mouse.move(wheelPoint.point.x, wheelPoint.point.y);
    await page.mouse.wheel(0, up);
    await expect.poll(async () => (await metrics()).top < keyboardEnd.top, { timeout: 2000 }).toBe(true);
    const afterUp = await metrics(); wheelInputs.push({ deltaY: up, before: keyboardEnd, after: afterUp, pointProof: wheelPoint });
    const finalPoint = await prepareIFrameTextWheelPoint({ page, target: await element.elementHandle(), ancestor: await top.elementHandle() });
    const down = Math.min(10000, keyboardEnd.height);
    await page.mouse.move(finalPoint.point.x, finalPoint.point.y);
    await page.mouse.wheel(0, down);
    await expect.poll(async () => nativeReadingEnd(await metrics()), { timeout: 2000 }).toBe(true);
    wheelInputs.push({ deltaY: down, before: afterUp, after: await metrics(), pointProof: finalPoint });
  }
  const visibleTail = await text.evaluate(() => {
    const pre = document.querySelector('pre'), node = pre?.firstChild, marker = 'END OF CEDAR READING';
    if (!pre || node?.nodeType !== Node.TEXT_NODE) return { visible: false };
    const index = node.textContent?.indexOf(marker) ?? -1;
    if (index < 0) return { visible: false };
    const range = document.createRange(); range.setStart(node, index); range.setEnd(node, index + marker.length);
    const style = getComputedStyle(pre), rects = [...range.getClientRects()].map(rect => ({ top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }));
    return { visible: style.visibility === 'visible' && style.display !== 'none' && Number(style.opacity) > 0
      && rects.some(rect => rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth),
    color: style.color, viewport: { width: window.innerWidth, height: window.innerHeight }, rects };
  });
  expect(visibleTail.visible).toBe(true);
  await page.screenshot({ path: testScreenshotPath(normal ? 'normal-visible-tail.png' : 'native-visible-tail.png') });
  await expect(outer.locator('.h5p-placeholder')).toHaveCount(0);
  expect((await top.getAttribute('allow')) || '').not.toMatch(/microphone|camera (?!'none')/);
  return { bytes: bytes.length, fileSHA256: hash(bytes), textSHA256: hash(Buffer.from(readingText)), literalMarkup: true,
    fullTailReached: true, pageDownCount, visibleTail, ancestorVisibility, focus, initial, keyboardInputs, keyboardEnd, wheelInputs };
}

const testScreenshotPath = (filename: string) => path.resolve('output/h5p-iframe-workflow', process.env.CREATE_IFRAME_UI_RUN_ID!, filename);
