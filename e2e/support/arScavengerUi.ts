import { expect, type APIRequestContext, type FrameLocator, type Page, type Response, type APIResponse } from '@playwright/test';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import AdmZip from 'adm-zip';
import PDFDocument from 'pdfkit';
import { once } from 'node:events';
import { source } from './arScavengerFixture.mjs';
import { inspectARPackage } from './arScavengerPackages.mjs';
import { arScavengerPlainText } from '../../routes/create/services/arScavengerActivityContracts.js';
import { installARRuntimeObserver } from '../../scripts/support/ar-runtime-observer.mjs';
import type { Frame } from '@playwright/test';
import { arCameraNavigationDecision, assertARReadingGeometry, readARReadingGeometry, sameARReadingGeometry } from './arScavengerInteraction.mjs';

export const api = 'http://localhost:8165/api/create';
export const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
export async function data(response: APIResponse | Response) {
  expect(response.ok(), `HTTP ${response.status()} ${new URL(response.url()).pathname}`).toBe(true);
  return (await response.json()).data;
}
export async function processed(request: APIRequestContext, id: string) {
  await expect.poll(async () => {
    const material = (await data(await request.get(`${api}/materials/${id}/status`))).material;
    if (material.processingStatus === 'failed') throw new Error('AR_UI_MATERIAL_PROCESSING_FAILED');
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
  const isolation = JSON.parse(await fs.readFile(path.resolve('output/h5p-ar-workflow', process.env.CREATE_AR_UI_RUN_ID!, 'isolation.json'), 'utf8'));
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

export function assertARPreserved(bytes: Buffer, baseline: Buffer, expectedTexts?: string[]) {
  const actual = inspectARPackage(bytes), original = inspectARPackage(baseline);
  const protect = (params: any) => { const copy = structuredClone(params); delete copy.titleScreen.titleScreenIntroduction;
    delete copy.markers[0].interaction.interaction.params.text; delete copy.endScreen.endScreenOutro; return copy; };
  expect(protect(actual.parameters)).toEqual(protect(original.parameters));
  expect([...actual.assets.keys()].sort()).toEqual([...original.assets.keys()].sort());
  for (const [filename, data] of original.assets) expect(actual.assets.get(filename)?.equals(data), filename).toBe(true);
  for (const field of ['title', 'license', 'authors', 'changes', 'defaultLanguage']) expect(actual.metadata[field]).toEqual(original.metadata[field]);
  const texts = [actual.parameters.titleScreen.titleScreenIntroduction, actual.parameters.markers[0].interaction.interaction.params.text,
    actual.parameters.endScreen.endScreenOutro].map(arScavengerPlainText);
  if (expectedTexts) expect(texts).toEqual(expectedTexts);
  return { fileSHA256: hash(bytes), contentAssetSHA256: Object.fromEntries([...actual.assets].map(([name, data]) => [name, hash(data)])), texts };
}
export function assertARImported(bytes: Buffer, teacher: Buffer) {
  const proof = assertARPreserved(bytes, teacher);
  expect(inspectARPackage(bytes).parameters).toEqual(inspectARPackage(teacher).parameters);
  return { ...proof, originalTeacherPackageSHA256: hash(teacher), fullTeacherParametersRetained: true };
}
export async function findNativeARFrame(page: Page): Promise<Frame> {
  const studio = page.locator('iframe.h5p-studio-preview');
  expect(await studio.count()).toBeLessThanOrEqual(1);
  if (await studio.count() === 1) {
    await studio.scrollIntoViewIfNeeded({ timeout: 10000 });
    await expect(studio).toBeInViewport({ timeout: 10000 });
  }
  let selected: Frame | undefined;
  await expect.poll(async () => {
    const matches: Frame[] = [];
    for (const frame of page.frames()) {
      try { if (await frame.evaluate(() => (window as any).H5P?.instances?.some((value: any) => value.libraryInfo?.machineName === 'H5P.ARScavenger'))) matches.push(frame); } catch { /* A real frame may still be booting. */ }
    }
    if (matches.length === 1) selected = matches[0]; return matches.length;
  }, { timeout: 40000 }).toBe(1);
  // SDK writes its iframe's about:blank document. Verify inherited security
  // origin on every real ancestor, rather than treating its URL as an origin.
  for (let current: Frame | null = selected!; current; current = current.parentFrame()) {
    const identity = await current.evaluate(() => ({ origin: self.origin, url: location.href, base: document.baseURI }));
    expect(identity.origin).toBe('http://localhost:8166');
    if (/^https?:/u.test(identity.url)) expect(new URL(identity.url).origin).toBe('http://localhost:8166');
  }
  return selected!;
}
export async function startActualAR(frame: Frame) {
  const start = frame.getByRole('button', { name: 'Start', exact: true }); await expect(start).toBeVisible({ timeout: 40000 });
  await frame.evaluate(installARRuntimeObserver, { force: true, reason: 'ar-full-app-live-sdk-ready' });
  await start.click();
  await frame.waitForFunction(() => (window as any).__AR_PRODUCTION_QA.trusted.some((value: any) => value.trusted && value.type === 'click' && value.text === 'Start'), null, { timeout: 5000 });
}
export async function assertARCamera(frame: Frame) {
  const observed = await frame.evaluate(() => [...document.querySelectorAll('iframe')].flatMap(frame => {
    try { return [...frame.contentDocument!.querySelectorAll('video')].map(video => ({ width: video.videoWidth, height: video.videoHeight,
      ready: video.readyState, tracks: (video.srcObject as MediaStream)?.getVideoTracks().map(track => ({ label: track.label, state: track.readyState })) })); } catch { return []; }
  }));
  expect(observed.some(video => video.width === 320 && video.height === 240 && video.ready >= 2)).toBe(true);
  const tracks = observed.flatMap(video => video.tracks || []); expect(tracks.length).toBeGreaterThan(0);
  for (const track of tracks) expect(track).toEqual({ label: process.env.CREATE_AR_UI_CAMERA, state: 'live' });
  return observed;
}

async function readARMode(frame: Frame) {
  return frame.evaluate(() => {
    const roots = (window as any).H5P.instances.filter((root: any) => root.libraryInfo?.machineName === 'H5P.ARScavenger');
    if (roots.length !== 1) throw Error('AR_UI_ROOT_IDENTITY');
    const content = roots[0].content;
    return { cameraMode: content.isCameraMode, markerId: content.currentInstanceId };
  });
}

// This exact native toggle can have a stale accessibility label after automatic
// marker opening. Observe actual mode and record the label; never infer mode
// from that label or call the native handler ourselves.
async function toggleActualARView(frame: Frame, cameraMode: boolean, timeout: number) {
  const before = await readARMode(frame); expect(before.cameraMode).not.toBe(cameraMode);
  const control = frame.locator('.h5p-ar-scavenger-button-switch-view'); await expect(control).toHaveCount(1, { timeout });
  const identity = await control.evaluate(node => {
    const root = (window as any).H5P.instances.find((value: any) => value.libraryInfo?.machineName === 'H5P.ARScavenger');
    const button = root.content.titlebar.buttons.switchView;
    return { owned: button.getDOM() === node, tag: node.tagName, label: node.getAttribute('aria-label'),
      labels: [root.content.params.a11y.buttonSwitchViewAction, root.content.params.a11y.buttonSwitchViewCamera],
      trustedBefore: (window as any).__AR_PRODUCTION_QA.trusted.length };
  });
  expect(identity.owned).toBe(true); expect(identity.tag).toBe('BUTTON'); expect(identity.labels).toContain(identity.label);
  await expect(control).toBeVisible({ timeout }); await expect(control).toBeEnabled({ timeout });
  await control.click({ timeout });
  await expect.poll(() => readARMode(frame), { timeout, intervals: [100] }).toMatchObject({ cameraMode });
  const trusted = await frame.evaluate(start => (window as any).__AR_PRODUCTION_QA.trusted.slice(start), identity.trustedBefore);
  expect(trusted.some((value: any) => value.trusted && value.type === 'click' && value.tag === 'BUTTON'
    && value.classes.split(' ').includes('h5p-ar-scavenger-button-switch-view'))).toBe(true);
  return { before, after: await readARMode(frame), actualLabel: identity.label, labelDoesNotDetermineMode: true, trusted };
}

export async function scanActualARMarker(frame: Frame, target: number) {
  const deadline = Date.now() + 90000, switches: any[] = [], modes: any[] = []; let targetReached = false;
  try {
    await expect.poll(async () => {
      const mode = await readARMode(frame), decision = arCameraNavigationDecision(mode, target, switches.length);
      if (JSON.stringify(modes.at(-1)) !== JSON.stringify(mode)) modes.push(mode);
      if (decision === 'target') return targetReached = true;
      if (decision === 'switch') switches.push(await toggleActualARView(frame, true, Math.max(1, Math.min(5000, deadline - Date.now()))));
      return false;
    }, { timeout: Math.max(1, deadline - Date.now()), intervals: [100] }).toBe(true);
  } finally {
    await fs.writeFile(path.resolve('output/h5p-ar-workflow', process.env.CREATE_AR_UI_RUN_ID!, 'sdk-link-scan.json'),
      JSON.stringify({ target, targetReached, switches, modes, totalBudgetMs: 90000 }, null, 2), { flag: 'wx' });
  }
  return { target, switches, modes, nativeHandlersInvokedDirectly: false, syntheticMarkerEvents: false, totalBudgetMs: 90000 };
}

export async function assertActualARReading(page: Page, frame: Frame, expectedText: string, prefix: string) {
  const before = await readARMode(frame); expect(before.markerId).toBe(0);
  const switchInput = before.cameraMode ? await toggleActualARView(frame, false, 5000) : null;
  const output = path.resolve('output/h5p-ar-workflow', process.env.CREATE_AR_UI_RUN_ID!);
  let latest: any;
  const stableGeometry = async () => {
    let stableFrom: any;
    await expect.poll(async () => {
      latest = await frame.evaluate(readARReadingGeometry);
      if (!sameARReadingGeometry(stableFrom, latest)) stableFrom = latest;
      return latest.capturedAt - stableFrom.capturedAt;
    }, { timeout: 5000, intervals: [100] }).toBeGreaterThanOrEqual(250);
    return { snapshot: latest, stableMs: latest.capturedAt - stableFrom.capturedAt };
  };
  const initialMeasurement = await stableGeometry(), initial = initialMeasurement.snapshot;
  // Persist the real measurements and screenshot before judging them, so a
  // readability failure retains its native layout instead of just a timeout.
  await fs.writeFile(path.join(output, prefix + '-reading-initial.json'), JSON.stringify({ before, switchInput, ...initialMeasurement }, null, 2), { flag: 'wx' });
  await page.screenshot({ path: path.join(output, prefix + '-reading-settled.png') });
  expect(arScavengerPlainText(initial.rawHTML)).toBe(expectedText);
  let tailVisible = assertARReadingGeometry(initial, expectedText);
  const wheels: any[] = [], deadline = Date.now() + 10000;
  while (!tailVisible && wheels.length < 12 && Date.now() < deadline) {
    const geometry = await frame.evaluate(readARReadingGeometry); assertARReadingGeometry(geometry, expectedText);
    expect(geometry.wheelPoint.hit).toBe(true);
    await page.mouse.move(geometry.wheelPoint.x, geometry.wheelPoint.y);
    const deltaY = Math.max(80, Math.min(600, geometry.clip.height * 0.7)); await page.mouse.wheel(0, deltaY);
    await expect.poll(async () => {
      latest = await frame.evaluate(readARReadingGeometry);
      return latest.tail[0].top < geometry.tail[0].top - 1 || assertARReadingGeometry(latest, expectedText);
    }, { timeout: Math.max(1, Math.min(2000, deadline - Date.now())), intervals: [100] }).toBe(true);
    wheels.push({ deltaY, before: geometry, after: latest }); tailVisible = assertARReadingGeometry(latest, expectedText);
  }
  expect(tailVisible, 'Actual native final paragraph is visible without horizontal clipping').toBe(true);
  const finalMeasurement = await stableGeometry(), settled = finalMeasurement.snapshot;
  expect(assertARReadingGeometry(settled, expectedText)).toBe(true);
  expect(settled.tailText?.trim()).toBe(expectedText.split('\n\n').at(-1));
  await fs.writeFile(path.join(output, prefix + '-reading-tail.json'), JSON.stringify({ wheels, ...finalMeasurement }, null, 2), { flag: 'wx' });
  await page.screenshot({ path: path.join(output, prefix + '-reading-tail.png') });
  return { before, switchInput, stableMs: initialMeasurement.stableMs, tailStableMs: finalMeasurement.stableMs, initial, wheels, settled,
    exactNativeBody: true, visibleNativeTail: true, embedded: true, fullscreen: false };
}
