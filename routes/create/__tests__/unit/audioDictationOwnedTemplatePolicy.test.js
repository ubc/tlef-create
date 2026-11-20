import {expect,test} from '@jest/globals';
import {createHash} from 'node:crypto';
import {ContentMetadata} from '@lumieducation/h5p-server/build/src/ContentMetadata.js';
import EnforcerModule from '@lumieducation/h5p-server/build/src/SemanticsEnforcer.js';
import {readStudioLibraries} from '../../services/h5pStudioCatalog.js';
import {AudioDictationOwnedTemplatePolicy as policy,audioDictationValidationLibraries,audioDictationNativeReviewContext} from '../../services/ownedMediaPolicies/audioDictationOwnedTemplatePolicy.js';
import {audioDictationOwnedFixture} from '../fixtures/audioDictationOwnedFixture.js';
const libraries=readStudioLibraries(),validate=source=>policy.validateSource(source,libraries);
const Enforcer=EnforcerModule.default||EnforcerModule;
const setAt=(object,path,value)=>{for(let i=0;i<path.length-1;i++)object=object[path[i]]??=(typeof path[i+1]==='number'?[]:{});object[path.at(-1)]=value;};
test('actual installed1.3.9 validates two teacher sentences/four audio arrays with immutable full source and licensed WAV byte hashes',()=>{
 const f=audioDictationOwnedFixture(),before=structuredClone(f.source),r=validate(f.source);expect(r.parameters).toEqual(f.source.parameters);expect(r.metadata).toEqual(f.source.metadata);expect(f.source).toEqual(before);expect([...r.kinds.values()]).toEqual(['audio','audio','audio','audio']);
 for(const[path,file]of r.media){expect(file).toEqual(f.source.parameters.sentences.flatMap(s=>[...s.sample,...s.sampleAlternative]).find(v=>v.path===path));const b=f.files.get(path);expect(b.toString('ascii',0,4)).toBe('RIFF');expect(b.toString('ascii',8,12)).toBe('WAVE');expect(b.readUInt16LE(20)).toBe(1);expect(b.readUInt16LE(34)).toBe(16);expect(createHash('sha256').update(b).digest('hex')).toBe(f.media.find(m=>m.filename===path).sha256);}
});
test('exact single patch changes escaped instructions only and no-op keeps raw rich HTML',()=>{
 const{source}=audioDictationOwnedFixture(),slots=policy.extractSlots(source.parameters,{idFactory:()=> 'task'});
 expect(slots[0]).toMatchObject({id:'task',kind:'description',path:['taskDescription'],maxLength:2000});expect(policy.mergeExactPatches(source.parameters,slots,[{slotId:'task',text:slots[0].text}])).toEqual(source.parameters);
 const changed=policy.mergeExactPatches(source.parameters,slots,[{slotId:'task',text:'Listen & write.\nUse the same recordings.'}]);expect(changed.taskDescription).toBe('<div>Listen &amp; write.<br />Use the same recordings.</div>');expect(policy.stripProtected({...source,parameters:changed})).toEqual(policy.stripProtected(source));validate({...source,parameters:changed});
});
test.each(['Listen to "teacher" recordings and write their words.',"Listen to the teacher's recordings.",
 'Recall colors & artists; keep the same listening target.','Literal &quot; and &amp; entity text.',
 'Recall 1 < 2 and 3 > 2.','Listen first.\nWrite the original words.','听'.repeat(2000)])(
 'changed task is byte-stable under the actual native HTML enforcer and preserves visible text %#',text=>{
  const{source}=audioDictationOwnedFixture(),slots=policy.extractSlots(source.parameters,{idFactory:()=> 'task'});
  const changed=policy.mergeExactPatches(source.parameters,slots,[{slotId:'task',text}]);
  const field=libraries.get(policy.library).semantics.find(field=>field.name==='taskDescription'),copy=structuredClone(changed);
  new Enforcer({}).enforceTextSemantics(field,changed.taskDescription,copy,['taskDescription']);
  expect(copy.taskDescription).toBe(changed.taskDescription);expect(policy.extractSlots(copy)[0].text).toBe(text);
  expect(policy.stripProtected(copy)).toEqual(policy.stripProtected(source.parameters));expect(validate({...source,parameters:copy}).parameters).toEqual(copy);
 });
test('projected block separators do not consume the native text budget or conceal authored overflow',()=>{
 const{source}=audioDictationOwnedFixture();
 for(const html of ['<div>'+'听'.repeat(2000)+'</div>','<div><p>'+'听'.repeat(2000)+'</p></div>',
  '<div>'+'听'.repeat(999)+'</div><div>'+'写'.repeat(1000)+'</div>']){
  source.parameters.taskDescription=html;expect(policy.extractSlots(source.parameters)[0].text).toHaveLength(2000);expect(validate(source).parameters.taskDescription).toBe(html);
 }
 for(const html of ['<div>'+'听'.repeat(2001)+'</div>','<div>'+'听'.repeat(2000)+'<br /></div>',
  '<div>'+'听'.repeat(2000)+'\n</div>','<div>'+'听'.repeat(2000)+' </div>']){
  source.parameters.taskDescription=html;expect(()=>validate(source)).toThrow();
 }
 const slots=policy.extractSlots(audioDictationOwnedFixture().source.parameters,{idFactory:()=> 'task'});
 expect(()=>policy.mergeExactPatches(audioDictationOwnedFixture().source.parameters,slots,[{slotId:'task',text:'听'.repeat(2001)}])).toThrow();
});
test.each(['div','span','p','strong','em','b','i','u','ul','ol','li','h2','h3','pre','code'])('actual native HTML palette %s is preserved through source and no-op',tag=>{
 const{source}=audioDictationOwnedFixture();source.parameters.taskDescription=`<${tag}>Listen &amp; write</${tag}>`;const r=validate(source),slots=policy.extractSlots(r.parameters,{idFactory:()=> 'task'});expect(policy.mergeExactPatches(r.parameters,slots,[{slotId:'task',text:slots[0].text}]).taskDescription).toBe(source.parameters.taskDescription);
});
test('legal teacher links/list/pre boundaries are not stripped or concatenated',()=>{
 const{source}=audioDictationOwnedFixture();source.parameters.taskDescription='<div>Listen</div><ul><li>First</li><li>Second</li></ul><pre>A B</pre><a href="https://example.test/teacher">Teacher guide</a><hr>End';
 const r=validate(source);expect(policy.extractSlots(r.parameters,{idFactory:()=> 'task'})[0].text).toBe('Listen\nFirst\nSecond\nA B\nTeacher guide\nEnd');expect(r.parameters.taskDescription).toBe(source.parameters.taskDescription);
});
test.each(['sub','sup','table','blockquote','script'])('native-stripped rich tag %s refuses source rather than changing it',tag=>{const{source}=audioDictationOwnedFixture();source.parameters.taskDescription=`<${tag}>Listen</${tag}>`;expect(()=>validate(source)).toThrow();});
test.each(['&amp;'.repeat(1000),'"'.repeat(1000),'听'.repeat(1000),'color|colour and literal\\|pipe'])('full native visible1000 transcript is intact %#',text=>{const{source}=audioDictationOwnedFixture();source.parameters.sentences[0].text=text;expect(validate(source).parameters.sentences[0].text).toBe(text);});
test.each(['x'.repeat(1001),'e\u0301'.repeat(501),'first\nsecond','first&#10;second',' first','first ','\ud800',null])('unstable or overlong transcript is refused %#',text=>{const{source}=audioDictationOwnedFixture();source.parameters.sentences[0].text=text;expect(()=>validate(source)).toThrow();});
test.each(['&amp;'.repeat(255),'"'.repeat(255),'教师'.repeat(127),''])('optional teacher description retains native255-visible field %#',description=>{const{source}=audioDictationOwnedFixture();source.parameters.sentences[0].description=description;expect(validate(source).parameters.sentences[0].description).toBe(description);});
test.each([
 ['sentences',0,'text'],['sentences',0,'description'],['overallFeedback',0,'feedback'],
 ['l10n','checkAnswer'],['a11y','play'],['behaviour','textual','wordSeparator']
])('unstable encoded quote at protected %j requires official save/reload before pinning',(...path)=>{
 const{source}=audioDictationOwnedFixture();setAt(source.parameters,path,'Saved &quot;teacher&quot; &amp; source');
 const before=structuredClone(source);
 expect(()=>validate(source)).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT',status:400}));
 expect(()=>validate(source)).toThrow(/Save the template.*reload.*pin a new copy/);
 expect(source).toEqual(before);
});
test.each(['&#34;','&#x22;','&#039;','&#65;'])('native-normalized protected entity %s is refused rather than silently rewritten',entity=>{
 const{source}=audioDictationOwnedFixture();source.parameters.sentences[0].description='Teacher '+entity;
 expect(()=>validate(source)).toThrow(expect.objectContaining({code:'H5P_MEDIA_CONTENT'}));
});
test.each(['Teacher "quote" and \'apostrophe\' &amp; source','Literal &amp;quot; entity &amp;amp; text','教师听写 e\u0301',
 '&amp;'.repeat(1000),'"'.repeat(1000),'e\u0301'.repeat(500)])('canonical native text and full visible limits remain legal without source rewriting %#',text=>{
 const{source}=audioDictationOwnedFixture();source.parameters.sentences[0].text=text;
 expect(validate(source).parameters.sentences[0].text).toBe(text);
});
test('actual unmodified SDK sanitizer proves the source guard distinction without using the root-title encoding rule',()=>{
 const enforcer=new Enforcer({}),field={name:'text',type:'text'};
 for(const [source,expected]of [['Teacher &quot;quote&quot;','Teacher "quote"'],['Teacher &#65;','Teacher A'],
  ['Teacher "quote" &amp; source','Teacher "quote" &amp; source'],['Literal &amp;quot;','Literal &amp;quot;'],
  ['&amp;'.repeat(1000),'&amp;'.repeat(1000)]]){
  const params={text:source};enforcer.enforceTextSemantics(field,source,params,['sentences',0,'text']);expect(params.text).toBe(expected);
 }
 expect(libraries.get(policy.library).semantics.find(f=>f.name==='sentences').field.fields.find(f=>f.name==='text').maxLength).toBe(1000);
});
test.each([s=>s.parameters.unknown=true,s=>s.parameters.sentences[0].correct=true,s=>s.parameters.sentences[0].sample='audio.wav',s=>s.parameters.sentences[0].sample=[],s=>s.parameters.sentences[0].sample[0].path='https://example.test/audio.wav',s=>s.parameters.sentences[0].sample[0].path='../other.wav',s=>s.parameters.sentences[0].sample[0].mime='video/mp4',s=>s.parameters.sentences[0].sample[0].newField=true,s=>s.parameters.sentences[0].sampleAlternative={},s=>s.parameters.media={type:{library:'H5P.Audio 1.5',params:{files:s.parameters.sentences[0].sample}}},s=>delete s.parameters.overallFeedback,s=>s.parameters.sentences[0].description='x'.repeat(256),s=>s.parameters.behaviour.enableRetry='true',s=>s.parameters.behaviour.scoring.typoFactor='invented',s=>s.library='H5P.Dictation 1.4',s=>s.parameters.taskDescription='',s=>s.parameters.taskDescription='<p>'+'x'.repeat(2001)+'</p>'])('malformed source/media/settings denied %#',mutate=>{const{source}=audioDictationOwnedFixture();mutate(source);expect(()=>validate(source)).toThrow();});
test('optional absence/empty slow arrays, existing empty feedback, codecs and SPACE separator preserve exact source presence',()=>{
 const{source}=audioDictationOwnedFixture({slow:false});source.parameters.sentences[0].sampleAlternative=[];source.parameters.overallFeedback=[];source.parameters.sentences[0].sample[0].codecs='pcm_s16le';source.parameters.media={disableImageZooming:false};
 const r=validate(source);expect(r.parameters).toEqual(source.parameters);expect(r.parameters.sentences[1]).not.toHaveProperty('sampleAlternative');expect(r.parameters.behaviour.textual.wordSeparator).toBe(' ');
});
test.each([{}, {params:{}}])('an unselected empty optional header %j stays inert and exact, without adding a child library',type=>{
 const{source}=audioDictationOwnedFixture();source.parameters.media={type,disableImageZooming:false};
 const result=validate(source);expect(result.parameters.media).toEqual(source.parameters.media);expect(result.media.size).toBe(4);
});
test('actual Lumi optional undefined metadata becomes absence but undefined arrays/classes are not discarded',()=>{
 const{source}=audioDictationOwnedFixture();source.metadata=new ContentMetadata(source.metadata);source.metadata.unused=undefined;expect(validate(source).metadata).not.toHaveProperty('unused');source.parameters.sentences[0].sample.push(undefined);expect(()=>validate(source)).toThrow();const f=audioDictationOwnedFixture().source;f.metadata=new Date();expect(()=>validate(f)).toThrow();
});
test('local exact-library validation map does not mutate vendor fields or permit visible overflow',()=>{
 const{source}=audioDictationOwnedFixture(),before=structuredClone(libraries.get(policy.library).semantics),map=audioDictationValidationLibraries(source.parameters,libraries);expect(map).not.toBe(libraries);expect(libraries.get(policy.library).semantics).toEqual(before);source.parameters.sentences[0].text='x'.repeat(1001);expect(()=>validate(source)).toThrow();
});
test.each([(s,p)=>p[0].slotId='other',(s,p)=>p[0].path=['sentences',0,'text'],(s,p)=>s[0].path=['sentences',0,'text'],(s,p)=>s[0].text='forged',(s,p)=>p.push({...p[0]}),(s,p)=>p[0].text='<audio src="new.wav">'])('exact server inventory and patch deny forged authority %#',mutate=>{const{source}=audioDictationOwnedFixture(),s=policy.extractSlots(source.parameters,{idFactory:()=> 'task'}),p=[{slotId:'task',text:'Listen to teacher recordings.'}];mutate(s,p);expect(()=>policy.mergeExactPatches(source.parameters,s,p)).toThrow();});
test('native reviewer receives original written task, not teacher transcripts/audio/metadata',()=>{const{source}=audioDictationOwnedFixture(),r=audioDictationNativeReviewContext({library:source.library,parameters:source.parameters});expect(r.trustedBaselineTaskInstructions.originalTeacherTask).toContain('Listen to the existing teacher');expect(JSON.stringify(r)).not.toMatch(/teacher-1.wav|Colours|inspire artists|copyright/);expect(audioDictationNativeReviewContext({library:'H5P.Dictation 1.4',parameters:source.parameters})).toEqual({});});
test.each(['Teacher title','Teacher & title','Teacher &quot;title&quot;','教师听写','&quot;'.repeat(42)])('actual-editor stable root title preserves every metadata field: %s',title=>{
 const{source}=audioDictationOwnedFixture();source.metadata.title=title;source.metadata.extraTitle=title;expect(validate(source).metadata).toEqual(source.metadata);
 delete source.metadata.extraTitle;expect(validate(source).metadata).not.toHaveProperty('extraTitle');
});
test.each(['Teacher "title"','Teacher &amp; title','Teacher &amp;amp; title','&quot;'.repeat(43),'x'.repeat(256),' title','title\nnext',null])('unstable or non-exportable root title is refused before any patch: %#',title=>{
 const{source}=audioDictationOwnedFixture();source.metadata.title=title;source.metadata.extraTitle=title;expect(()=>validate(source)).toThrow();
});
test('present title alias must agree; omission stays omitted; root protection covers fields beyond title',()=>{
 const{source}=audioDictationOwnedFixture();source.metadata.extraTitle='Other teacher title';expect(()=>validate(source)).toThrow();
 delete source.metadata.extraTitle;const result=validate(source);expect(result.metadata).toEqual(source.metadata);
 const changed={...source,metadata:{...source.metadata,license:'U'}};expect(policy.stripProtected(changed)).not.toEqual(policy.stripProtected(source));
});
