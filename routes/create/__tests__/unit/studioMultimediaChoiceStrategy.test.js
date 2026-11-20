import { expect, jest, test } from '@jest/globals';
import { multimediaChoiceOwnedFixture } from '../fixtures/multimediaChoiceOwnedFixture.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { MultimediaChoiceOwnedTemplatePolicy as policy } from '../../services/ownedMediaPolicies/multimediaChoiceOwnedTemplatePolicy.js';
import { multimediaChoiceAuthoringStrategy as strategy } from '../../services/studioMultimediaChoiceStrategy.js';
import { studioAuthoringStrategies } from '../../services/studioAuthoringStrategies.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';

const catalog = getStudioCatalog(), libraries = catalog.libraries;
const patches = text => ({ textPatches: [{ slotId: 'multimedia-choice-question-body-slot', text }] });
function fixture(options) {
  const value = multimediaChoiceOwnedFixture(options);
  return { ...value, template: { library: value.source.library,
    params: { params: value.source.parameters, metadata: value.source.metadata } } };
}

test('the exact native strategy exposes only the original question slot without images, answer flags or protected teacher fields', () => {
  const f = fixture({ header: true });
  const contract = strategy.buildContract({ library: f.source.library, libraries, template: f.template, templateParameters: f.source.parameters });
  expect(studioAuthoringStrategies.resolve(f.source.library).id).toBe(strategy.id);
  expect(catalog.types.find(type => type.library === f.source.library)).toMatchObject({ mode: 'template', category: 'Media activities' });
  expect(contract.outputSchema.name).toBe('studio_multimedia_choice_question_text');
  expect(contract.paramsSchema.properties.textPatches.items.properties.text).toMatchObject({ minLength: 1, maxLength: 2000 });
  expect(contract.templatePromptData.textSlots).toEqual([{ slotId: 'multimedia-choice-question-body-slot', kind: 'body',
    existingText: policy.extractSlots(f.source.parameters)[0].text }]);
  const prompt = JSON.stringify([contract.templatePromptData, contract.guidance]);
  for (const child of [f.source.parameters.media.type, ...f.source.parameters.options.map(option => option.media)]) {
    for (const value of [child.params.file.path, child.params.alt, child.subContentId, child.metadata.licenseExtras]) {
      expect(prompt).not.toContain(value);
    }
  }
  expect(prompt).not.toMatch(/"correct":|"behaviour":|"copyright":/);
});

test.each([
  { header: false }, { header: true }, { header: true, mode: 'single' },
  { header: true, singlePoint: true }, { header: false, retry: false }
])('actual native generation preserves every teacher field and copied media with %j', async options => {
  const f = fixture(options), before = structuredClone(f.source);
  const text = 'Recall source energy facts & retain the original teacher image target.\nUse 2 < 3 as source context.';
  const complete = jest.fn().mockResolvedValue({ model: 'offline-multimedia-choice',
    content: JSON.stringify({ title: 'Source-grounded visual choice', params: patches(text) }) });
  const result = await generateStudioActivity({ library: f.source.library,
    instructions: 'Revise only the existing question wording using course facts. Preserve image choices, correct flags, option order, feedback, settings and full licenses.',
    template: f.template, templateContentId: 'teacher-multimedia-choice', complete, catalog });
  const expected = strategy.prepareParameters({ parameters: patches(text), template: f.template, title: 'Source-grounded visual choice' });
  const images = [...expected.options.map(option => option.media), ...(options.header ? [expected.media.type] : [])];
  for (const child of images) {
    const originalPath = child.params.file.path;
    expect(result.trustedMedia.get(originalPath)).toBeDefined();
    child.params.file.path = result.trustedMedia.get(originalPath).path;
    expect(child.params.file.path).toBe(`../content/teacher-multimedia-choice/${originalPath}`);
  }
  expect(result.document.parameters).toEqual(expected);
  expect(result.document.metadata).toEqual(before.metadata);
  expect(result.document.parameters.question).toContain('&amp;');
  expect(result.document.parameters.question).toContain('&lt;');
  expect(result.document.parameters.question).toMatch(/<br\s*\/?\s*>/);
  expect(result.document.parameters.options.map(option => option.correct)).toEqual(before.parameters.options.map(option => option.correct));
  expect(result.provenance).toMatchObject({ strategyId: strategy.id, attempts: 1 });
  expect(complete).toHaveBeenCalledTimes(1); expect(f.source).toEqual(before);
  const prompt = complete.mock.calls[0][0].prompt;
  expect(prompt).toContain('multimedia-choice-question-body-slot');
  for (const child of before.parameters.options.map(option => option.media)) expect(prompt).not.toContain(child.params.file.path);
});

test('native validator defaults cannot rewrite protected keys, child UUIDs, metadata, localization or image fields', () => {
  const f = fixture({ header: true }), prepared = strategy.prepareParameters({
    parameters: patches('Retain the original teacher target while recalling selected source context.'), template: f.template, title: 'Source task' });
  const media = policy.validateSource(f.source, libraries).media;
  const normalized = normalizeStudioParameters(f.source.library, prepared, libraries, media);
  normalized.options[0].correct = false;
  normalized.options[0].media.subContentId = 'untrusted-validator-default';
  normalized.options[0].media.metadata.title = 'Untrusted title';
  normalized.media.type.params.alt = 'Untrusted header alt';
  normalized.behaviour.enableRetry = false;
  normalized.l10n.result = 'Untrusted result label';
  const restored = strategy.postValidate({ parameters: normalized, template: f.template, trustedMedia: media });
  expect(policy.stripProtected(restored)).toEqual(policy.stripProtected(f.source.parameters));
});

test.each(['missing-template', 'change-key', 'change-feedback', 'inspect-image', 'change-target',
  'empty-question', 'no-correct', 'single-two-correct', 'audio-child', 'invalid-uuid', 'missing-feedback', 'unstable-decorative-alt'])(
  '%s native preflight stops before a paid completion', async invalid => {
    const f = fixture({ header: true }), params = f.source.parameters, complete = jest.fn();
    if (invalid === 'empty-question') params.question = '';
    if (invalid === 'no-correct') params.options.forEach(option => { option.correct = false; });
    if (invalid === 'single-two-correct') params.behaviour.questionType = 'single';
    if (invalid === 'audio-child') params.options[0].media.library = 'H5P.Audio 1.5';
    if (invalid === 'invalid-uuid') params.options[0].media.subContentId = 'not-a-native-uuid';
    if (invalid === 'missing-feedback') delete params.overallFeedback;
    if (invalid === 'unstable-decorative-alt') params.options[0].media.params.decorative = true;
    const instructions = ({ 'change-key': 'Change the correct flags.', 'change-feedback': 'Rewrite teacher feedback.',
      'inspect-image': 'Inspect images and identify the visual answer.', 'change-target': 'Change the teacher visual target.' })[invalid]
      || 'Revise only the existing question wording.';
    await expect(generateStudioActivity({ library: f.source.library, instructions, template: invalid === 'missing-template' ? undefined : f.template,
      templateContentId: 'teacher-multimedia-choice', complete, catalog })).rejects.toMatchObject({ status: 400 });
    expect(complete).not.toHaveBeenCalled();
  });

test.each(['Teacher "quoted"','Teacher &amp; literal','Teacher &amp;amp; literal','文'.repeat(256)])(
  'unstable root metadata %j is validated with native params before completion',async title=>{
    const f=fixture({rootTitle:title}),complete=jest.fn();
    await expect(generateStudioActivity({library:f.source.library,instructions:'Revise only existing question wording.',template:f.template,
      templateContentId:'teacher-content',catalog,complete})).rejects.toMatchObject({code:'H5P_AI_INPUT',status:400});
    expect(complete).not.toHaveBeenCalled();
  });
test.each(['Rename the content title.','Change the native activity title.','Rename the activity.','修改标题','重命名活动'])(
  'native root title mutation request %s stops before completion',async instructions=>{
    const f=fixture(),complete=jest.fn();
    await expect(generateStudioActivity({library:f.source.library,instructions,template:f.template,templateContentId:'teacher-content',catalog,complete}))
      .rejects.toMatchObject({code:'H5P_AI_INPUT',status:400});expect(complete).not.toHaveBeenCalled();
  });
test.each([false,true])('native generation preserves matching root title aliases presence=%s and all child metadata',async alias=>{
  const title='&quot;'.repeat(42),f=fixture({header:true,rootTitle:title,...(alias&&{rootExtraTitle:title})}),before=structuredClone(f.source),complete=jest.fn(async()=>({content:JSON.stringify({title:'New CREATE proposal label',params:patches('Retain the original teacher visual question target.')})}));
  const result=await generateStudioActivity({library:f.source.library,instructions:'Revise only existing question wording.',template:f.template,
    templateContentId:'teacher-content',catalog,complete});
  expect(result.document.metadata).toEqual(before.metadata);expect(Object.hasOwn(result.document.metadata,'extraTitle')).toBe(alias);
  expect(result.document.parameters.options.map(option=>option.media.metadata)).toEqual(before.parameters.options.map(option=>option.media.metadata));
  expect(result.document.parameters.media.type.metadata).toEqual(before.parameters.media.type.metadata);expect(result.provenance).toMatchObject({strategyId:'multimedia-choice-owned-question-template-v2',contractVersion:2});
});

test.each(['invented-options', 'foreign-slot', 'empty-body', 'over-limit', 'duplicate-slot'])(
  '%s draft cannot change the native teacher template', invalid => {
    const f = fixture({ header: true }), params = patches('Retain the existing teacher image target.'), before = structuredClone(f.source);
    if (invalid === 'invented-options') params.options = [{ correct: true, image: 'invented.png' }];
    if (invalid === 'foreign-slot') params.textPatches[0].slotId = 'foreign-child-alt';
    if (invalid === 'empty-body') params.textPatches[0].text = '';
    if (invalid === 'over-limit') params.textPatches[0].text = 'x'.repeat(2001);
    if (invalid === 'duplicate-slot') params.textPatches.push({ ...params.textPatches[0] });
    expect(() => strategy.prepareParameters({ parameters: params, template: f.template, title: 'Source task' })).toThrow();
    expect(f.source).toEqual(before);
  });
