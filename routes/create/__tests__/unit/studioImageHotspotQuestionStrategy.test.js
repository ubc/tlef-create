import { expect,jest,test } from '@jest/globals';
import { imageHotspotQuestionOwnedFixture } from '../fixtures/imageHotspotQuestionOwnedFixture.js';
import { getStudioCatalog } from '../../services/h5pStudioCatalog.js';
import { normalizeStudioParameters } from '../../services/h5pStudioSemantics.js';
import { ImageHotspotQuestionOwnedTemplatePolicy as policy,stripImageHotspotQuestionProtectedComparison } from '../../services/ownedMediaPolicies/imageHotspotQuestionOwnedTemplatePolicy.js';
import { imageHotspotQuestionAuthoringStrategy as strategy } from '../../services/studioImageHotspotQuestionStrategy.js';
import { studioAuthoringStrategies } from '../../services/studioAuthoringStrategies.js';
import { generateStudioActivity } from '../../services/h5pStudioAIService.js';
const catalog=getStudioCatalog(),libraries=catalog.libraries;
const patches=text=>({textPatches:[{slotId:'hotspot-question-task-description-slot',text}]});
function fixture(popup=false){const value=imageHotspotQuestionOwnedFixture({popup});return {...value,template:{library:value.source.library,params:{params:value.source.parameters,metadata:value.source.metadata}}};}
const task=params=>params.imageHotspotQuestion.hotspotSettings;

test('registered native strategy exposes only the useful existing task, withholding teacher pixels, key, coordinates and protected feedback',()=>{
  const f=fixture(),built=strategy.buildContract({library:f.source.library,libraries,template:f.template,templateParameters:f.source.parameters});
  expect(studioAuthoringStrategies.resolve(f.source.library).id).toBe(strategy.id);
  expect(catalog.types.find(type=>type.library===f.source.library)).toMatchObject({mode:'template',category:'Media activities'});
  expect(built.paramsSchema.properties.textPatches.items.properties.text).toMatchObject({minLength:1,maxLength:255});
  expect(built.templatePromptData.textSlots).toEqual([{slotId:'hotspot-question-task-description-slot',kind:'description',existingText:task(f.source.parameters).taskDescription}]);
  const prompt=JSON.stringify([built.templatePromptData,built.guidance]);
  for(const value of ['images/teacher-hotspot-question.png','computedSettings','Teacher correct region & original feedback','Teacher Retry'])expect(prompt).not.toContain(value);
});

test.each([true,false])('actual native generation restores popup=%s and every teacher field through semantics/media copy and complete metadata',async popup=>{
  const f=fixture(popup),before=structuredClone(f.source),text='Recall the source energy facts & keep the original teacher target.\nUse 2 < 3 as context.';
  const complete=jest.fn().mockResolvedValue({model:'offline-hotspot-fixture',content:JSON.stringify({title:'Source visual task',params:patches(text)})});
  const result=await generateStudioActivity({library:f.source.library,instructions:'Revise only the task instructions using selected course facts. Preserve the teacher background, geometry, correct flags, feedback and licenses.',
    template:f.template,templateContentId:'owned-hotspot-question',complete,catalog});
  const expected=strategy.prepareParameters({parameters:patches(text),template:f.template,title:'Source visual task'}),file=expected.imageHotspotQuestion.backgroundImageSettings;
  file.path=result.trustedMedia.get(file.path).path;
  expect(result.document.parameters).toEqual(expected);expect(result.document.metadata).toEqual({...before.metadata,title:'Source visual task'});
  expect(task(result.document.parameters).showFeedbackAsPopup).toBe(popup);expect(task(result.document.parameters).taskDescription).toContain('&amp;');
  expect(task(result.document.parameters).taskDescription).not.toMatch(/<p>|<br|\n/);
  expect(result.provenance).toMatchObject({strategyId:strategy.id,attempts:1});expect(complete).toHaveBeenCalledTimes(1);expect(f.source).toEqual(before);
  const prompt=complete.mock.calls[0][0].prompt;expect(prompt).toContain('hotspot-question-task-description-slot');expect(prompt).not.toContain('images/teacher-hotspot-question.png');
});

test('native normalizer defaults cannot rewrite teacher geometry, answer flags, feedback or licenses',()=>{
  const f=fixture(),prepared=strategy.prepareParameters({parameters:patches('Retain the teacher target while recalling source context.'),template:f.template,title:'Source task'});
  const media=policy.validateSource(f.source,libraries).media,normalized=normalizeStudioParameters(f.source.library,prepared,libraries,media);
  normalized.imageHotspotQuestion.hotspotSettings.hotspot[0].userSettings.feedbackText='Untrusted normalized feedback';
  normalized.imageHotspotQuestion.hotspotSettings.hotspot[0].computedSettings.x=12;
  const restored=strategy.postValidate({parameters:normalized,template:f.template,trustedMedia:media});
  expect(stripImageHotspotQuestionProtectedComparison(restored)).toEqual(stripImageHotspotQuestionProtectedComparison(f.source.parameters));
});

test.each(['missing-template','change-key','change-feedback','inspect-image','empty-teacher-task','overlapping-answers'])('native %s preflight refuses before any completion',async invalid=>{
  const f=fixture(),complete=jest.fn();
  if(invalid==='empty-teacher-task')task(f.source.parameters).taskDescription='';
  if(invalid==='overlapping-answers')task(f.source.parameters).hotspot[1].computedSettings={x:0,y:0,width:100,height:100,figure:'rectangle'};
  const instructions=invalid==='change-key'?'Change the correct flags.':invalid==='change-feedback'?'Rewrite teacher feedback.':invalid==='inspect-image'?'Inspect the image and locate correct regions.':'Revise task instructions.';
  await expect(generateStudioActivity({library:f.source.library,instructions,template:invalid==='missing-template'?undefined:f.template,templateContentId:'owned-hotspot-question',complete,catalog})).rejects.toMatchObject({status:400});
  expect(complete).not.toHaveBeenCalled();
});
