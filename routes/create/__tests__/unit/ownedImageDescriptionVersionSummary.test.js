import { jest } from '@jest/globals';
// Isolate owner/actual-version selection from the still-pending native codec.
// These projection doubles do not certify any SDK or browser representation.
const project=jest.fn(params=>[{kind:'alt',label:'Image 1 alternative text',text:params.actualDescription}]);
jest.unstable_mockModule('../../services/ownedMediaPolicies/collageOwnedTemplatePolicy.js',()=>({COLLAGE_LIBRARY:'H5P.Collage 0.3',collageDescriptionSlots:project}));
jest.unstable_mockModule('../../services/ownedMediaPolicies/imageSliderOwnedTemplatePolicy.js',()=>({IMAGE_SLIDER_LIBRARY:'H5P.ImageSlider 1.1',imageSliderDescriptionSlots:project}));
const{ownerImageDescriptionVersionSummary}=await import('../../services/authoring/ownedImageDescriptionVersionSummary.js');
const version={owner:'111111111111111111111111',library:'H5P.Collage 0.3',contentId:'candidate-content'};
describe('actual owner-version description DTO selection',()=>{
  beforeEach(()=>project.mockClear());
  test('old types make no SDK read',async()=>{const read=jest.fn();expect(await ownerImageDescriptionVersionSummary({...version,library:'H5P.InteractiveVideo 1.28'},version.owner,{read})).toEqual({});expect(read).not.toHaveBeenCalled();});
  test('foreign owner fails before reading content',async()=>{const read=jest.fn();await expect(ownerImageDescriptionVersionSummary(version,'222222222222222222222222',{read})).rejects.toMatchObject({status:404});expect(read).not.toHaveBeenCalled();expect(project).not.toHaveBeenCalled();});
  test('actual candidate B wins over seed A and reads exact owner contentId',async()=>{
    const read=jest.fn(async()=>({library:version.library,params:{params:{actualDescription:'Candidate B'}}}));
    expect(await ownerImageDescriptionVersionSummary({...version,descriptionSlots:[{text:'Source A'}]},version.owner,{read})).toEqual({descriptionSlots:[{kind:'alt',label:'Image 1 alternative text',text:'Candidate B'}]});
    expect(read).toHaveBeenCalledWith('candidate-content',version.owner);expect(project).toHaveBeenCalledWith({actualDescription:'Candidate B'});
  });
  test('changed native type and missing current document never expose seed text',async()=>{
    for(const value of [undefined,{library:'H5P.ImageSlider 1.1',params:{params:{actualDescription:'Wrong type'}}}]){const read=jest.fn(async()=>value);expect(await ownerImageDescriptionVersionSummary({...version,descriptionSlots:[{text:'Source A'}]},version.owner,{read})).toEqual({});}
    expect(project).not.toHaveBeenCalled();
  });
  test('unrepresentable/read failure is unavailable without original inventory',async()=>{
    expect(await ownerImageDescriptionVersionSummary(version,version.owner,{read:async()=>{throw new Error('Missing content');}})).toEqual({});
    project.mockImplementationOnce(()=>{throw new Error('Unrepresentable current description');});
    expect(await ownerImageDescriptionVersionSummary(version,version.owner,{read:async()=>({library:version.library,params:{params:{actualDescription:'Candidate B'}}})})).toEqual({});
  });
});
