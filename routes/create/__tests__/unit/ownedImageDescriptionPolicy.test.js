import { createOwnedImageDescriptionPolicy, projectOwnedImageDescriptionSummary, ownedImageDescriptionWrittenContext, ownedImageDescriptionValidationLibraries, assertOwnedImageDescriptionReviewEnvelope } from '../../services/ownedMediaPolicies/ownedImageDescriptionPolicy.js';
// Mechanical test double only. It is deliberately not an oracle for native
// entity decoding, official callbacks, SDK save or runtime image attributes.
const codec={projectExisting:({raw})=>({plain:typeof raw==='string'?raw:'',useful:typeof raw==='string'&&!!raw.trim()}),
  assertExistingPipelineStable(){},assertNewPlain(){},encodeChanged:({text})=>text,maxSerializedChangedLength:()=>40000};
const collage=()=>({collage:{template:'1',options:{heightRatio:.75,spacing:.5,frame:true},clips:[{image:{path:'images/a.png',mime:'image/png',width:1,height:1},alt:'Teacher A',title:'Hover A',offset:{top:0,left:0},scale:1},{image:{path:'images/b.png',mime:'image/png',width:1,height:1,copyright:{path:'images/a.png'}},alt:'Hidden source',title:'Hidden hover',offset:{top:1,left:2},scale:2}]}});
const slider=()=>({imageSlides:[{library:'H5P.ImageSlide 1.1',subContentId:'11111111-1111-4111-8111-111111111111',metadata:{title:'Teacher slide'},params:{image:{library:'H5P.Image 1.1',subContentId:'22222222-2222-4222-8222-222222222222',metadata:{title:'Teacher image',path:'images/a.png'},params:{file:{path:'images/a.png',mime:'image/png',width:1,height:1},decorative:true,alt:null,title:'Useful decorative hover',contentName:'Teacher name'}}}}],a11y:{nextSlide:'Next',prevSlide:'Previous',gotoSlide:'Image %slide'},aspectRatioMode:'auto'});
describe('new description policy factory mechanics',()=>{
  test('inherited definitions cannot construct a policy or detached validation copy',()=>{
    for(const type of ['__proto__','constructor','toString','valueOf','hasOwnProperty',null,undefined,1,true,[],{}]){
      expect(()=>createOwnedImageDescriptionPolicy(type,{codec})).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT'}));
    }
  });
  test('default measured codec projects actual stable teacher text',()=>{expect(createOwnedImageDescriptionPolicy('collage').extractSlots(collage())).toHaveLength(2);});
  test('Collage hidden extras and opaque file copyright preserved; summary reads actual candidate',()=>{
    const p=collage(),before=structuredClone(p),policy=createOwnedImageDescriptionPolicy('collage',{codec});let id=0;const slots=policy.extractSlots(p,{idFactory:()=>`s${++id}`});
    expect(slots.map(s=>s.path)).toEqual([['collage','clips',0,'alt'],['collage','clips',0,'title']]);
    const merged=policy.mergeExactPatches(p,slots,slots.map(s=>({slotId:s.id,text:s.kind==='alt'?'Candidate B':s.text})));
    expect(p).toEqual(before);expect(merged.collage.clips[1]).toEqual(before.collage.clips[1]);
    expect(policy.descriptionSlots(merged)).toEqual([{kind:'alt',label:'Image 1 alternative text',text:'Candidate B'},{kind:'title',label:'Image 1 hover text',text:'Hover A'}]);
    expect(policy.mergeExactPatches(p,slots,slots.map(s=>({slotId:s.id,text:s.text})))).toEqual(p);
    const bad=structuredClone(slots);bad[0].path=['collage','clips',1,'alt'];expect(()=>policy.mergeExactPatches(p,bad,slots.map(s=>({slotId:s.id,text:s.text})))).toThrow();
  });
  test('decorative hover is useful; hidden alt/null, flags, metadata and child IDs remain exact',()=>{
    const p=slider(),policy=createOwnedImageDescriptionPolicy('image-slider',{codec}),slots=policy.extractSlots(p,{idFactory:()=> 'hover'});
    expect(slots).toHaveLength(1);expect(slots[0].kind).toBe('title');const m=policy.mergeExactPatches(p,slots,[{slotId:'hover',text:'Refined hover'}]);
    const expected=structuredClone(p);expected.imageSlides[0].params.image.params.title='Refined hover';expect(m).toEqual(expected);
    delete p.imageSlides[0].params.image.params.title;expect(()=>policy.extractSlots(p)).toThrow();
  });
  test('noneligible hidden text has no writable255 restriction; hidden missing image is not invented',()=>{
    const p=collage(),policy=createOwnedImageDescriptionPolicy('collage',{codec});p.collage.clips[1].alt='z'.repeat(9000);p.collage.clips.push({title:'q'.repeat(10000)});
    const before=structuredClone(p);let i=0;const slots=policy.extractSlots(p,{idFactory:()=>`s${++i}`});expect(slots).toHaveLength(2);
    const context=ownedImageDescriptionWrittenContext('collage',p,{title:'Teacher collage'},{codec});
    expect(context.protectedHiddenDescriptionState).toEqual({noneligibleFieldCount:4,presentFieldCount:3,hiddenClipCount:2});
    expect(JSON.stringify(context)).not.toContain('z'.repeat(1000));expect(policy.collectKinds(p).size).toBe(2);
    expect(policy.mergeExactPatches(p,slots,slots.map(s=>({slotId:s.id,text:s.text})))).toEqual(before);
    p.collage.clips[2].image={path:'https://foreign.test/a.png',mime:'image/png',width:1,height:1};expect(()=>policy.collectKinds(p)).toThrow();
  });
  test('hidden optional validation map is detached; visible requirement remains in source extraction',()=>{
    const semantics=[{name:'collage',type:'group',fields:[{name:'clips',type:'list',field:{type:'group',fields:[{name:'image',type:'image'},{name:'alt',type:'text'},{name:'title',type:'text',optional:true}]}}]}];
    const libraries=new Map([['H5P.Collage 0.3',{semantics,descriptor:{patchVersion:25}}]]),before=structuredClone(semantics),p=collage();
    const detached=ownedImageDescriptionValidationLibraries('collage',p,libraries);expect(detached).not.toBe(libraries);expect(semantics).toEqual(before);
    expect(detached.get('H5P.Collage 0.3').semantics[0].fields[0].field.fields[0].optional).toBe(true);
    p.collage.clips[0].alt='';expect(()=>createOwnedImageDescriptionPolicy('collage',{codec}).extractSlots(p)).toThrow();
  });
  test('no absent hover invented and public summary contains no path/IDs',()=>{
    const p=collage();delete p.collage.clips[0].title;const summary=projectOwnedImageDescriptionSummary('collage',p,{codec});expect(summary).toEqual([{kind:'alt',label:'Image 1 alternative text',text:'Teacher A'}]);
    expect(JSON.stringify(summary)).not.toMatch(/images\/|slotId|subContentId|metadata/);
  });
});

// The reserve uses the actual stored JSON expansion and removes old writable
// values from the baseline exactly once; no native/manual text cap is inferred.
test.each(['collage','image-slider'])('100000 envelope exact boundary and100001 reject: %s',type=>{
  const path=['alt'],params={alt:'A',protected:''},inventory=[{path,text:'A'}],codec={maxSerializedChangedLength:()=>type==='collage'?40000:80000};
  const first=assertOwnedImageDescriptionReviewEnvelope(type,params,{title:'Teacher'},inventory,codec);
  params.protected='p'.repeat(100000-first.maximumEnvelope);
  expect(assertOwnedImageDescriptionReviewEnvelope(type,params,{title:'Teacher'},inventory,codec).maximumEnvelope).toBe(100000);
  params.protected+='p';expect(()=>assertOwnedImageDescriptionReviewEnvelope(type,params,{title:'Teacher'},inventory,codec)).toThrow();
});
