import { expect, type FrameLocator } from '@playwright/test';
import AdmZip from 'adm-zip';
import type { GroundedCase } from './groundedGeneration';

export function firstTask(item: GroundedCase) { return `${item.code}: Which source energy term does ${item.organism} use to produce ${item.sugar}?`; }
export function speechQuestions(item: GroundedCase) { return [
  { question: firstTask(item), acceptedAnswers: [item.energy, item.energyAlias], inputLanguage: 'en-US' },
  { question: `${item.code}: Which stored sugar does ${item.organism} produce using ${item.energy}?`, acceptedAnswers: [item.sugar, item.sugarAlias], inputLanguage: 'en-CA' }
]; }
export function verifyNormalizedContent(question: { content: Record<string, any>; correctAnswer: unknown }, item: GroundedCase) {
  if (item.type === 'speak-the-words') {
    expect(question.content.acceptedAnswers).toEqual([item.energy, item.energyAlias]);
    expect(question.content.inputLanguage).toBe('en-US');
    expect(question.correctAnswer).toEqual([item.energy, item.energyAlias]);
  } else {
    expect(question.content.speechQuestions).toEqual(speechQuestions(item));
    expect(question.correctAnswer).toEqual([[item.energy, item.energyAlias], [item.sugar, item.sugarAlias]]);
  }
}
export function verifyPackage(input: Buffer | string, item: GroundedCase) {
  const zip = new AdmZip(input);
  expect(JSON.parse(zip.readAsText('h5p.json')).mainLibrary).toBe(item.root);
  expect(zip.getEntries().filter(entry => !entry.isDirectory && entry.entryName.startsWith('content/')).map(entry => entry.entryName)).toEqual(['content/content.json']);
  const content = zip.readAsText('content/content.json');
  for (const term of [item.code, item.energy, item.sugar, item.organism, item.energyAlias!]) expect(content).toContain(term);
  expect(content).not.toContain('DECOYQA');
  const parameters = JSON.parse(content);
  const noMedia = (value: unknown) => {
    if (typeof value === 'string') expect(value).not.toMatch(/https?:\/\/|data:(?:image|audio|video)\/|^(?:image|audio|video)\/|<(?:img|audio|video)\b/i);
    else if (Array.isArray(value)) value.forEach(noMedia);
    else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) { if (key === 'path') expect(child).toBeFalsy(); noMedia(child); }
  };
  noMedia(parameters);
  if (item.type === 'speak-the-words') expect(parameters).toMatchObject({ question: expect.stringContaining(firstTask(item)), acceptedAnswers: [item.energy, item.energyAlias], inputLanguage: 'en-US' });
  else {
    expect(parameters.questions).toHaveLength(2);
    expect(new Set(parameters.questions.map((question: { subContentId: string }) => question.subContentId)).size).toBe(2);
    expect(parameters.questions.map((question: { library: string; params: Record<string, any> }) => {
      expect(question.library).toBe('H5P.SpeakTheWords 1.5');
      return { question: question.params.question, acceptedAnswers: question.params.acceptedAnswers, inputLanguage: question.params.inputLanguage };
    })).toEqual(speechQuestions(item));
  }
}
export async function findRoot(frame: FrameLocator, item: GroundedCase) {
  let index = -1;
  await expect.poll(async () => {
    index = await frame.locator('body').evaluate((_body, machine) => {
      const h5p = (window as any).H5P;
      return h5p?.instances?.findIndex((instance: any) => instance.libraryInfo?.machineName === machine
        || typeof h5p[machine.split('.')[1]] === 'function' && instance instanceof h5p[machine.split('.')[1]]) ?? -1;
    }, item.root).catch(() => -1);
    return index;
  }, { timeout: 30000 }).toBeGreaterThanOrEqual(0);
  return index;
}
export async function scores(frame: FrameLocator, rootIndex: number, isSet: boolean) {
  return frame.locator('body').evaluate((_body, { rootIndex, isSet }) => {
    const root = (window as any).H5P.instances[rootIndex];
    return isSet ? root.questionInstances.map((child: any) => child.getScore()) : [root.getScore()];
  }, { rootIndex, isSet });
}
