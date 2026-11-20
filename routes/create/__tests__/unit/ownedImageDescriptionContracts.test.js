import { jest } from '@jest/globals';
import fs from 'node:fs';
import { createOwnedImageDescriptionContract, normalizeOwnedImageDescriptionOuter, normalizeOwnedImageDescriptionPlain, normalizeOwnedImageDescriptionDraft, ownedImageDescriptionDraftSchema,
  ownedImageDescriptionRequestChangesProtectedFields, OWNED_IMAGE_DESCRIPTION_DEFINITIONS } from '../../services/ownedImageDescriptionContracts.js';
const template={slots:[{id:'a',kind:'alt',text:'Teacher alpha'},{id:'b',kind:'title',text:'Teacher hover'}]};
const draft=(a='Teacher alpha',b='Teacher hover')=>({questionText:'Resource',explanation:'Grounded refinement.',content:{textPatches:[{slotId:'a',text:a},{slotId:'b',text:b}]}});
describe('new owned image description contracts',()=>{
  test('outer CREATE text permits multiline/edge whitespace; descriptions remain single-line',()=>{
    expect(normalizeOwnedImageDescriptionOuter(' \tCafe\u0301\nSecond\r\nThird\tline ')).toBe('Café\nSecond\r\nThird\tline');
    expect(normalizeOwnedImageDescriptionOuter(' \t\n ',{max:5000,empty:true})).toBe('');
    const contract=createOwnedImageDescriptionContract('collage',{writtenContext:()=>({})});expect(contract.explanation(undefined)).toBeUndefined();expect(contract.explanation(' \n ')).toBe('');
    expect(()=>normalizeOwnedImageDescriptionPlain('Description\nnewline')).toThrow();
    expect(normalizeOwnedImageDescriptionDraft({...draft(),questionText:'  Task\nline  ',explanation:' \tExplanation\nline '},template)).toMatchObject({questionText:'Task\nline',explanation:'Explanation\nline'});
    for(const value of ['x'.repeat(2001),'\ud800','<b>HTML</b>','https://example.test','text\u000bcontrol'])expect(()=>normalizeOwnedImageDescriptionOuter(value)).toThrow();
  });
  test('inherited/coercible type keys cannot construct a description contract',()=>{
    const coerce=jest.fn(()=>{throw new Error('Do not coerce unsupported types');});
    for(const type of ['__proto__','constructor','toString','valueOf','hasOwnProperty',null,undefined,1,true,[],{}, {[Symbol.toPrimitive]:coerce}]){
      expect(()=>createOwnedImageDescriptionContract(type,{writtenContext:()=>({})})).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT'}));
    }
    expect(coerce).not.toHaveBeenCalled();
  });
  test('actual Studio adoption default keeps each unsupported action explicitly negative',()=>{
    const source=fs.readFileSync(new URL('../../../../src/pages/H5PStudio.tsx',import.meta.url),'utf8');
    const match=source.match(/mediaType === 'collage' \|\| mediaType === 'image-slider'\s*\? `([\s\S]*?)`/u);
    expect(match).not.toBeNull();
    const request=match[1].replace(/\$\{mediaType === 'collage' \? 'Collage' : 'Image Slider'\}/u,'Collage');
    expect(ownedImageDescriptionRequestChangesProtectedFields(request)).toBe(false);
  });
  test('four intended containers, ungraded reference-only resources and fixed Slider chain',()=>{
    for(const d of Object.values(OWNED_IMAGE_DESCRIPTION_DEFINITIONS)){expect(d.graded).toBe(false);expect(d.containers).toEqual(['column','interactive-book','standalone','mixed-activity']);}
    expect(OWNED_IMAGE_DESCRIPTION_DEFINITIONS['image-slider'].dependencies).toEqual(['H5P.ImageSlider','H5P.ImageSlide','H5P.Image']);
  });
  test('plain255 UTF16 and pre/post NFC bounds preserve exact input',()=>{
    expect(normalizeOwnedImageDescriptionPlain('x'.repeat(255))).toHaveLength(255);expect(()=>normalizeOwnedImageDescriptionPlain('x'.repeat(256))).toThrow();
    expect(normalizeOwnedImageDescriptionPlain('e\u0301')).toBe('e\u0301');expect(normalizeOwnedImageDescriptionPlain('A & B')).toBe('A & B');
    for(const v of ['\ud800','a\nb','a\rb',' a','a ','<b>text</b>','https://example.test/a'])expect(()=>normalizeOwnedImageDescriptionPlain(v)).toThrow();
  });
  test('complete opaque ordered inventory and null key',()=>{
    expect(normalizeOwnedImageDescriptionDraft(draft(),template).correctAnswer).toBeNull();expect(ownedImageDescriptionDraftSchema(template).properties.content.properties.textPatches.minItems).toBe(2);
    for(const mutate of [d=>d.content.textPatches.reverse(),d=>d.content.textPatches.pop(),d=>d.content.textPatches[0].slotId='foreign',d=>d.content.textPatches[0].path='images/a.png',d=>d.correctAnswer='A']){const d=draft();mutate(d);expect(()=>normalizeOwnedImageDescriptionDraft(d,template)).toThrow();}
  });
  test.each(['collage', 'image-slider'])('%s review recognizes unchanged text in the required slot list', type => {
    const { generation } = createOwnedImageDescriptionContract(type, { writtenContext: () => ({}) });
    expect(generation.reviewContext(template)).toContain('If a slot repeats its exact existing plain text, it is a valid no-op.');
    expect(generation.normalize(draft('Revised alpha', 'Teacher hover'), template).content.textPatches)
      .toEqual([{ slotId: 'a', text: 'Revised alpha' }, { slotId: 'b', text: 'Teacher hover' }]);
  });
  test.each(['Change titles.','Replace the images.','Change the layout.','Rename the activity title.','修改图片','更改活动标题'])('reject protected request before model: %s',s=>expect(ownedImageDescriptionRequestChangesProtectedFields(s)).toBe(true));
  test.each(['Change the image descriptions.','Refine the existing alternative and hover descriptions.','Do not replace the images. Do not change the layout.','不要修改图片。请精炼现有替代文字。'])('allow supported/negative request: %s',s=>expect(ownedImageDescriptionRequestChangesProtectedFields(s)).toBe(false));
});
