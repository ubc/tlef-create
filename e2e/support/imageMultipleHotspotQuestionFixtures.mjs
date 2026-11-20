import { decodeHTML } from 'entities';
import { createHash } from 'node:crypto';
import { imageMultipleHotspotQuestionOwnedFixture as backendFixture } from '../../routes/create/__tests__/fixtures/imageMultipleHotspotQuestionOwnedFixture.js';
import { agamottoOwnedFixture as geometricImages } from './agamottoFixtures.mjs';
import { createOwnedImagePackage } from './ownedImagePackage.mjs';
import { IMAGE_MULTIPLE_HOTSPOTS_FIXTURE_TEACHER_TASK } from '../../scripts/e2e-image-multiple-hotspots-model.mjs';

export const imageMultipleHotspotQuestionSha = bytes => createHash('sha256').update(bytes).digest('hex');
export function imageMultipleHotspotQuestionOwnedFixture({ variant = 'alpha', numberHotspots = 2 } = {}) {
  if (!['alpha','beta'].includes(variant)) throw new Error('Choose the independent alpha or beta teacher diagram.');
  const {source,files}=backendFixture({numberHotspots}),params=structuredClone(source.parameters),metadata=structuredClone(source.metadata);
  const group=params.imageMultipleHotspotQuestion.backgroundImageSettings;
  if(variant==='beta') {
    const alternative=geometricImages('beta',2),image=alternative.params.items[0].image.params.file,filename=group.backgroundImage.path;
    group.backgroundImage={...structuredClone(image),path:filename};files.set(filename,Buffer.from(alternative.images.get(image.path)));
    metadata.title=metadata.extraTitle='Teacher beta multiple-region identification';
  }
  const settings=params.imageMultipleHotspotQuestion.hotspotSettings;settings.taskDescription=IMAGE_MULTIPLE_HOTSPOTS_FIXTURE_TEACHER_TASK;
  const correctCount=settings.hotspot.filter(h=>h.userSettings.correct).length,background=group.backgroundImage;
  return{variant,library:source.library,nativeVersion:'1.0.1',title:metadata.title,metadata,params,
    files:new Map(files),images:new Map(files),childLibraries:[],
    image:{path:background.path,sha256:imageMultipleHotspotQuestionSha(files.get(background.path)),width:background.width,height:background.height},
    regions:settings.hotspot.map((region,sourceIndex)=>({sourceIndex,correct:region.userSettings.correct,shape:structuredClone(region.computedSettings)})),
    maxScore:settings.numberHotspots>0&&settings.numberHotspots<=correctCount?settings.numberHotspots:correctCount,
    media:[...files].map(([filename,bytes])=>({filename,sha256:imageMultipleHotspotQuestionSha(bytes)})),readingText:settings.taskDescription,
    qualification:'One licensed teacher-authored geometric PNG; teacher-defined two-hazard target and region key are protected. No AI vision or visual correctness certification.'};
}
export const createOwnedImageMultipleHotspotQuestionPackage=createOwnedImagePackage;
export const imageMultipleHotspotQuestionPlainBody=value=>decodeHTML(value);
export const imageMultipleHotspotQuestionNativeTaskText=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
// Actual pinned SDK/native plain Text spelling is independently verified. There
// is no serialization waiver for protected feedback, title, geometry or media.
export function imageMultipleHotspotQuestionLumiSaveFixture(fixture){return{...fixture,params:structuredClone(fixture.params),metadata:structuredClone(fixture.metadata)};}
