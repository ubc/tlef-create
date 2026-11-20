import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { afterEach, expect, jest, test } from '@jest/globals';
import AdmZip from 'adm-zip';
import { H5PConfig } from '@lumieducation/h5p-server';
import { H5P_CORE_API } from '../../config/h5pRuntime.js';
import H5PMediaVersion from '../../models/H5PMediaVersion.js';
import { InteractiveVideoOwnedTemplatePolicy as policy } from '../../services/ownedMediaPolicies/interactiveVideoOwnedTemplatePolicy.js';
import { interactiveVideoPackageFixture as interactiveVideoNativeFixture } from '../fixtures/interactiveVideoPackageFixture.js';
import { assertInteractiveVideoArchive } from '../../../../e2e/support/interactiveVideoAssertions.mjs';
import { interactiveVideoSelectedLibraries } from '../../../../e2e/support/interactiveVideoFixtures.mjs';

const owner = '11'.repeat(12), quizId = '22'.repeat(12), versionId = '33'.repeat(12), clone = structuredClone;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const native = interactiveVideoNativeFixture({ profile: 'graded' });
const saved = (source = native) => ({ id: versionId, library: source.library, digest: 'a'.repeat(64),
  parameters: clone(source.parameters), metadata: clone(source.metadata), files: new Map(source.files),
  assets: [...source.files].map(([name, bytes]) => ({ path: name, bytes: bytes.length, sha256: sha(bytes),
    mime: name.endsWith('.png') ? 'image/png' : name.endsWith('.mp4') ? 'video/mp4' : name.endsWith('.webm') ? 'video/webm' : 'text/vtt' })) });
const actualStore = await import('../../services/h5pMediaVersionService.js');
const resolve = jest.fn(async () => saved());
jest.unstable_mockModule('../../services/h5pMediaVersionService.js', () => ({ ...actualStore,
  resolveMediaActivityVersion: resolve, resolveMediaTemplate: resolve }));
const { default: Question } = await import('../../models/Question.js');
const { default: Quiz } = await import('../../models/Quiz.js');
const { getH5PTypeAdapter, listH5PTypeAdapters } = await import('../../config/h5pTypeAdapterRegistry.js');
const { getStudioCatalog } = await import('../../services/h5pStudioCatalog.js');
const { isUngradedOwnedMediaActivityType } = await import('../../services/ownedMediaActivityContracts.js');
const { normalizeOwnedMediaBinding, validateOwnedMediaPlanBindings } = await import('../../services/memoryGameGuards.js');
const { materializeMediaQuestions } = await import('../../services/h5pMediaMaterialization.js');
const { convertInteractiveVideoToH5P } = await import('../../services/h5pTypeAdapters/interactiveVideoAdapter.js');
const { buildNativeH5PDocument, createH5PPackage } = await import('../../services/h5pExportService.js');
const { validateStudioMediaTemplate } = await import('../../services/h5pStudioSemantics.js');
const { structuredActivityQuestionBlocks, structuredActivityAnswerBlocks, isNonGradedStructuredActivity } = await import('../../services/structuredTextExport.js');
const question = () => ({ _id: '44'.repeat(12), quiz: quizId, createdBy: owner, type: 'interactive-video',
  difficulty: 'easy', questionText: 'Read the existing safety relationships.', content: { nativeActivityVersionId: versionId }, correctAnswer: null });
const object = () => ({ _id: quizId, createdBy: owner, name: 'Outer display title', questions: [question()],
  settings: { deliveryTarget: 'h5p-package', targetFormat: 'standalone' } });
const directories = [];
afterEach(async () => { resolve.mockImplementation(async () => saved()); for (const directory of directories.splice(0)) await fs.rm(directory, { recursive: true, force: true }); });

test('canonical 49th type is exact template-required source-native SUPPORT, never statically graded or ungraded', () => {
  expect(listH5PTypeAdapters({ aiEnabled: true })).toHaveLength(54);
  expect(getH5PTypeAdapter('interactive-video')).toMatchObject({ mainLibrary: native.library, purpose: 'support',
    requiresNativeTemplate: true, scoringMode: 'source-native', containers: ['standalone', 'mixed-activity'] });
  expect(getH5PTypeAdapter('interactive-video')).not.toHaveProperty('graded');
  expect(isUngradedOwnedMediaActivityType('interactive-video')).toBe(false);
  expect(getStudioCatalog().types.find(item => item.library === native.library)).toMatchObject({ mode: 'template', version: '1.28.37' });
});
test.each(['standalone', 'mixed-activity'])('explicit scoped pin is required for %s', async container => {
  const row = { type: 'interactive-video', learningObjective: null, customPrompt: 'Revise existing reading.', count: 1, nativeTemplateVersionId: versionId };
  expect(await validateOwnedMediaPlanBindings([row], { owner, quizId, container, resolveTemplate: resolve })).toEqual([row]);
  expect(resolve).toHaveBeenCalledWith(versionId, { owner, quizId });
});
test.each(['column', 'interactive-book', 'question-set'])('normal %s refuses before template lookup', async container => {
  resolve.mockClear();
  await expect(validateOwnedMediaPlanBindings([{ type: 'interactive-video', nativeTemplateVersionId: versionId }],
    { owner, quizId, container, resolveTemplate: resolve })).rejects.toThrow('delivery format');
  expect(resolve).not.toHaveBeenCalled();
});
test.each(['interactiveVideo', 'interactions', 'duration', 'endscreens', 'questions', 'answers', 'scored', 'scorePolicy', 'scoringMode'])('Blueprint cannot author %s', field => {
  expect(() => normalizeOwnedMediaBinding({ type: 'interactive-video', nativeTemplateVersionId: versionId, [field]: [] })).toThrow();
});
test('Mongoose stores a reference-only question and custom-prompt Blueprint without inventing a grading hint', async () => {
  const q = new Question(question()); await q.validate();
  expect(q.toJSON()).toMatchObject({ type: 'interactive-video', content: { nativeActivityVersionId: versionId }, correctAnswer: null });
  const quiz = new Quiz({ name: 'Video reading', folder: quizId, createdBy: owner, settings: { targetFormat: 'standalone',
    planItems: [{ type: 'interactive-video', learningObjective: null, count: 1, customPrompt: 'Revise existing reading.', useCustomPromptOnly: true, nativeTemplateVersionId: versionId }] } });
  expect(quiz.settings.planItems[0]).toMatchObject({ type: 'interactive-video', learningObjective: null, nativeTemplateVersionId: versionId, useCustomPromptOnly: true });
});
test('manual classification retains native text capacity while AI admission remains bounded', () => {
  const parameters = clone(native.parameters); parameters.interactiveVideo.assets.interactions[0].action.params.text = '<p>' + 'x'.repeat(51000) + '</p>';
  expect(validateStudioMediaTemplate(native.library, parameters, getStudioCatalog())).toBe(parameters);
  expect(() => policy.validateSource({ library: native.library, metadata: native.metadata, parameters }, getStudioCatalog().libraries)).toThrow();
});
test('private materialization is the only converter authority and preserves complete teacher metadata', async () => {
  expect(() => convertInteractiveVideoToH5P({ ...question(), nativeParams: native.parameters })).toThrow();
  const materialized = await materializeMediaQuestions(object());
  expect(convertInteractiveVideoToH5P(materialized.quiz.questions[0]).metadata).toEqual(native.metadata);
  expect(() => convertInteractiveVideoToH5P({ ...materialized.quiz.questions[0] })).toThrow();
});
test.each(['graded', 'text-only', 'all-actions'])('normal %s package passes actual SDK validation with full metadata/media and exact selected child minors', async profile => {
  const source = interactiveVideoNativeFixture({ profile }); resolve.mockResolvedValue(saved(source));
  const document = await buildNativeH5PDocument(object(), { containerMode: 'standalone' });
  expect(document.library).toBe(source.library);
  for (const [key, value] of Object.entries(source.metadata)) expect(document.metadata[key]).toEqual(value);
  expect(document.metadata.embedTypes).toEqual(['iframe']);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'interactive-video-normal-package-')); directories.push(directory);
  const filename = path.join(directory, 'video.h5p');
  await createH5PPackage(object(), filename, { containerMode: 'standalone' });
  const zip = new AdmZip(filename), entries = zip.getEntries().filter(entry => !entry.isDirectory);
  // Apply the same independent exact native closure guard to actual normal
  // exports, including absence of the unused legacy Column 1.18 seed.
  // Node structuredClone crosses Jest's VM realm. Compare the JSON wire values
  // here so the strict Node assertion tests native data, not realm prototypes.
  assertInteractiveVideoArchive(await fs.readFile(filename), { library: source.library,
    params: JSON.parse(JSON.stringify(source.parameters)), metadata: JSON.parse(JSON.stringify(source.metadata)), files: source.files,
    childLibraries: interactiveVideoSelectedLibraries(source.parameters) });
  expect(zip.getEntry('H5P.Column-1.18/library.json')).toBeNull();
  const pkg = JSON.parse(zip.readAsText('h5p.json'));
  for (const [key, value] of Object.entries(source.metadata)) expect(pkg[key]).toEqual(value);
  expect(JSON.parse(zip.readAsText('content/content.json')).interactiveVideo.assets.interactions.map(item => item.action.library))
    .toEqual(source.parameters.interactiveVideo.assets.interactions.map(item => item.action.library));
  for (const [name, bytes] of source.files) expect(zip.readFile(`content/media/${versionId}/${name}`)).toEqual(bytes);
  if (profile === 'all-actions') { expect(zip.getEntry('H5P.DragQuestion-1.15/library.json')).not.toBeNull(); expect(pkg.preloadedDependencies).toContainEqual(expect.objectContaining({ machineName: 'H5P.DragQuestion', minorVersion: 15 })); }
  expect(entries.some(entry => entry.entryName.endsWith('crowdin.yml'))).toBe(false);
  const require = createRequire(import.meta.url), Validator = require('@lumieducation/h5p-server/build/src/PackageValidator.js').default;
  const extracted = path.join(directory, 'validate'); zip.extractAllTo(extracted, true);
  const config = new H5PConfig(); config.coreApiVersion = { ...H5P_CORE_API };
  await expect(new Validator(config, { libraryExists: async () => false }).validateExtractedPackage(extracted, true, true, false)).resolves.toBe(true);
}, 60000);
test('printable exports describe native source-dependent scoring without leaking private native keys, paths or IDs', () => {
  expect(isNonGradedStructuredActivity('interactive-video')).toBe(false);
  const text = JSON.stringify([structuredActivityQuestionBlocks(question()), structuredActivityAnswerBlocks(question())]);
  expect(text).toContain('Scoring depends on the saved teacher activity'); expect(text).toContain('manual grading');
  expect(text).not.toContain(versionId); expect(text).not.toContain('Ignoring hazards'); expect(text).not.toContain('.mp4');
});
