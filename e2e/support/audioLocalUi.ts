// Audio-only QA copy; original IFrame/AR sources are unchanged.
import { expect, type APIRequestContext, type FrameLocator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import AdmZip from 'adm-zip';
import PDFDocument from 'pdfkit';
import { once } from 'node:events';
import { source } from './audioLocalFixture.mjs';
import { isPausedForwardKeyboardSeek } from './audioLocalPlaybackState.mjs';

export const api = 'http://localhost:8151/api/create';
export const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
export async function data(response: Awaited<ReturnType<APIRequestContext['get']>>) {
  expect(response.ok(), `HTTP ${response.status()} ${new URL(response.url()).pathname}`).toBe(true);
  return (await response.json()).data;
}
export async function processed(request: APIRequestContext, id: string) {
  await expect.poll(async () => {
    const material = (await data(await request.get(`${api}/materials/${id}/status`))).material;
    if (material.processingStatus === 'failed') throw new Error('AUDIO_UI_MATERIAL_PROCESSING_FAILED');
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
  return [{ name: 'lumen-schedule.pdf', mimeType: 'application/pdf', buffer: Buffer.concat(chunks) },
    { name: 'lumen-markers.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: docx.toBuffer() }];
}
export async function fixtureProof(request: APIRequestContext) {
  const isolation = JSON.parse(await fs.readFile(path.resolve('output/h5p-audio-local-ui', process.env.CREATE_AUDIO_LOCAL_UI_RUN_ID!, 'isolation.json'), 'utf8'));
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
export function packageBytes(bytes: Buffer, sample: { wav: Buffer; audioSHA256: string }) {
  const zip = new AdmZip(bytes), metadata = JSON.parse(zip.readAsText('h5p.json')), params = JSON.parse(zip.readAsText('content/content.json'));
  expect(metadata.mainLibrary).toBe('H5P.Audio');
  expect(params).toMatchObject({ controls: true, autoplay: false, playerMode: 'full', fitToWrapper: true }); expect(params.files).toHaveLength(1);
  expect(params.files[0].mime).toBe('audio/wav'); expect(params.files[0].path).not.toMatch(/https?:|\.\./);
  const wave = zip.readFile('content/' + params.files[0].path)!; expect(hash(wave)).toBe(sample.audioSHA256); expect(wave.equals(sample.wav)).toBe(true);
  expect(JSON.parse(zip.readAsText('H5P.Audio-1.5/library.json'))).toMatchObject({ majorVersion: 1, minorVersion: 5, patchVersion: 28 });
  for (const entry of zip.getEntries().filter(item => item.entryName.endsWith('/library.json'))) {
    const library = JSON.parse(entry.getData().toString('utf8')), directory = entry.entryName.slice(0, -'library.json'.length);
    for (const asset of [...(library.preloadedJs || []), ...(library.preloadedCss || [])]) expect(zip.getEntry(directory + asset.path)).not.toBeNull();
  }
}
export async function nativeControls(page: Page, request: APIRequestContext, frame: FrameLocator,
  sample: { wav: Buffer; audioSHA256: string; durationSeconds: number }, normal: boolean) {
  const element = page.locator(normal ? 'iframe[title="H5P Quiz Preview"]' : 'iframe[title^="Preview "]');
  if (normal) { await expect(element).toHaveAttribute('sandbox', 'allow-scripts'); expect(await frame.locator('body').evaluate(() => window.origin)).toBe('null'); }
  else { expect(await element.getAttribute('sandbox')).toBeNull(); expect(await frame.locator('body').evaluate(() => window.origin)).not.toBe('null'); }
  expect((await element.getAttribute('allow')) || '').not.toMatch(/microphone/);
  const audio = frame.locator('audio.h5p-audio'); await expect(audio).toHaveCount(1); await expect(audio).toBeVisible();
  await expect.poll(() => audio.evaluate(el => Number.isFinite(el.duration) && el.readyState >= 2)).toBe(true);
  const before = await audio.evaluate(el => ({ duration: el.duration, paused: el.paused, controls: el.controls, autoplay: el.autoplay,
    src: el.currentSrc, nativePlay: /\[native code\]/.test(String(HTMLMediaElement.prototype.play)), nativeTime: !!Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')?.set }));
  expect(before).toMatchObject({ paused: true, controls: true, autoplay: false, nativePlay: true, nativeTime: true });
  expect(Math.abs(before.duration - sample.durationSeconds)).toBeLessThan(0.1);
  expect(['http://localhost:8151', 'http://localhost:8152']).toContain(new URL(before.src).origin);
  const response = await request.get(before.src, { maxRedirects: 0 }); expect(response.ok()).toBe(true);
  expect(['audio/wav', 'audio/wave']).toContain(response.headers()['content-type']?.split(';')[0].trim().toLowerCase());
  expect(hash(await response.body())).toBe(sample.audioSHA256);
  await audio.press('Space'); await expect.poll(() => audio.evaluate(el => !el.paused && el.currentTime > 0.2)).toBe(true);
  await audio.press('Space'); await expect.poll(() => audio.evaluate(el => el.paused)).toBe(true);
  const pausedBeforeSeek = await audio.evaluate(el => ({ currentTime: el.currentTime, duration: el.duration, paused: el.paused }));
  // Chrome controls choose their own increment. Verify native forward movement
  // within this clip while paused; the prior one-second threshold was arbitrary.
  await audio.press('ArrowRight');
  await expect.poll(async () => {
    const after = await audio.evaluate(el => ({ currentTime: el.currentTime, duration: el.duration, paused: el.paused }));
    return isPausedForwardKeyboardSeek(pausedBeforeSeek, after);
  }).toBe(true);
  const pausedAfterSeek = await audio.evaluate(el => ({ currentTime: el.currentTime, duration: el.duration, paused: el.paused }));
  expect(isPausedForwardKeyboardSeek(pausedBeforeSeek, pausedAfterSeek)).toBe(true);
  await audio.press('Home'); await expect.poll(() => audio.evaluate(el => el.currentTime)).toBeLessThan(0.2);
  await audio.press('Space'); await expect.poll(() => audio.evaluate(el => !el.paused && el.currentTime > 0.2)).toBe(true);
  await audio.press('Space'); await expect.poll(() => audio.evaluate(el => el.paused)).toBe(true);
  await expect(frame.locator('.h5p-placeholder')).toHaveCount(0);
  await expect(frame.getByRole('button', { name: /check|retry|record|microphone/i })).toHaveCount(0);
  return { ...before, src: undefined, pausedAt: pausedBeforeSeek.currentTime, pausedKeyboardSeek: { before: pausedBeforeSeek, after: pausedAfterSeek,
    deltaSeconds: pausedAfterSeek.currentTime - pausedBeforeSeek.currentTime, input: 'ArrowRight', remainedPaused: true }, replay: true, byteSHA256: sample.audioSHA256 };
}
