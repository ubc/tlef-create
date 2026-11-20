// Pure runtime-function probes only. No browser, camera, SDK host or grade event.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {createHash} from 'node:crypto';

const root=process.cwd(), sourcePath='routes/create/h5p-libs/H5P.ARScavenger-1.4/dist/h5p-ar-scavenger.js';
const candidatePath=path.resolve(process.argv[2] || path.join(root,sourcePath));
const patchPath=path.resolve(process.argv[3] || path.join(root,'scripts/h5p/patches/ar-scavenger-completed-resume.py'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const candidate=await fs.readFile(candidatePath);
assert.equal(sha(candidate),'31f928198aee7973256a532800bd207e61c47340f6600505a0673d291fa997d1');
// Reconstruct the exact archived source only from the reviewed reverse anchors.
// The independent complete source digest prevents an altered fixture passing.
const reverse=`from pathlib import Path
import sys,types,hashlib
patch=Path(sys.argv[1]);module=types.ModuleType('ar_probe_reverse');module.__file__=str(patch)
exec(compile(patch.read_bytes(),str(patch),'exec'),module.__dict__)
value=Path(sys.argv[2]).read_bytes()
assert hashlib.sha256(value).hexdigest()=='31f928198aee7973256a532800bd207e61c47340f6600505a0673d291fa997d1'
text=value.decode('utf8')
for before,after in reversed(module.REPLACEMENTS):
 assert text.count(after)==1,'Exact reverse anchor mismatch'
 text=text.replace(after,before)
value=text.encode('utf8')
assert hashlib.sha256(value).hexdigest()=='2aa5f670704478d9859c5f42a1dab3b91608d1ef80700c34384d1bfacc91e23c'
sys.stdout.buffer.write(value)
`;
const reversed=spawnSync('python3',['-c',reverse,patchPath,candidatePath],{
  cwd:root,env:{PATH:process.env.PATH,PYTHONDONTWRITEBYTECODE:'1'},maxBuffer:1024*1024
});
assert.equal(reversed.status,0,reversed.stderr?.toString());
const original=reversed.stdout;
assert.equal(sha(original),'2aa5f670704478d9859c5f42a1dab3b91608d1ef80700c34384d1bfacc91e23c');
const plain=value=>JSON.parse(JSON.stringify(value));
function load(bytes) {
  const H5P={Question:function(){},jQuery:value=>value};
  const document={createElement:()=>({classList:{add(){}}})};
  const context=vm.createContext({H5P,document,Set,JSON});
  const ending='H5P.ARScavenger=b}();';
  const text=bytes.toString();assert.equal(text.split(ending).length,2);
  // Unit-only access to unchanged closure functions; never served to a browser.
  const expose="H5P.ARScavenger=b;e.addMixins(p,[u,m]);H5P.__pureAR={Content:p,read:typeof createArReadMarkerState==='function'?createArReadMarkerState:null,append:typeof createArAppendMarkerState==='function'?createArAppendMarkerState:null,identities:typeof createArMarkerStateIdentities==='function'?createArMarkerStateIdentities:null}}();";
  vm.runInContext(text.replace(ending,expose),context,{timeout:1000});
  return {H5P,...H5P.__pureAR};
}
const stock=load(original),patched=load(candidate),cases=[];
const test=(name,fn)=>{fn();cases.push(name)};
const marker=(index,library='H5P.SingleChoiceSet 1.11')=>({actionType:'h5p',markerImage:{path:`images/${index}.png`},markerPattern:{path:`patterns/${index}.txt`},interaction:{interaction:{library,subContentId:`21000000-0000-4000-8000-${String(index).padStart(12,'0')}`,params:{}}}});
const markers=[marker(0,'H5P.AdvancedText 1.1'),marker(1),marker(2),{actionType:'model',markerImage:{path:'images/3.png'},markerPattern:{path:'patterns/3.txt'},model:{file:{path:'models/triangle.glb'}}}];
const childStates=[{}, {progress:1,answers:{corrects:1,wrongs:0},userResponses:[1]},null,{}];
const metadata=flags=>patched.append(structuredClone(childStates),markers,flags);
function makeContext(previous,options={}) {
  const read=patched.read(previous,markers),runnables=[];
  const context={params:{markers,behaviour:{}},contentId:'unit-root',extras:{previousState:read.children},
    instances:[],instanceDOMs:[],instancesH5P:0,tasksH5P:0,markersFound:new Array(markers.length),
    createArResumeState:read,createArTaskMarkers:new Array(markers.length).fill(false),
    resize(){},completedCalls:0,handleCompleted(){this.completedCalls++}};
  patched.H5P.newRunnable=(interaction,id,wrapper,attach,extras)=>{
    const index=markers.findIndex(m=>m.interaction?.interaction.subContentId===interaction.subContentId);
    const max=interaction.library==='H5P.AdvancedText 1.1'?0:options.manualIndex===index?null:1;
    const child={getMaxScore:()=>max,getScore:()=>options.wrong?0:1,getAnswerGiven:()=>true,
      getCurrentState:()=>extras.previousState,on(){},resetTask(){}};
    runnables.push({index,previousState:extras.previousState,child});return child;
  };
  patched.Content.prototype.instantiateMarkers.call(context);
  return {context,runnables,instantiate(index){patched.Content.prototype.instantiateContent.call(context,index)},
    instantiateAll(){context.instances.forEach((child,index)=>{if(child)this.instantiate(index)})},
    restore(){patched.Content.prototype.restoreMarkerCompletion.call(context)},
    state(){return patched.Content.prototype.getCurrentState.call(context)}};
}
test('stock has no parent restoration function',()=>assert.equal(stock.Content.prototype.restoreMarkerCompletion,undefined));
test('first N child state entries exactly match stock serialization',()=>{
  const instances=childStates.map(state=>({getCurrentState:()=>state}));
  const originalState=stock.Content.prototype.getCurrentState.call({instances});
  const next=patched.Content.prototype.getCurrentState.call({instances,params:{markers},markersFound:markers.map(()=>({completed:false})),createArTaskMarkers:[false,true,true,false]});
  assert.equal(JSON.stringify(next.slice(0,4)),JSON.stringify(originalState));assert.equal(next.length,5);
});
test('legacy array children preserved with no invented completion',()=>{
  const read=patched.read(childStates,markers);assert.deepEqual(plain(read.children),childStates);assert.deepEqual(plain(read.completed),[false,false,false,false]);
});
test('old runtime ignores added metadata tail when dispatching children',()=>{
  const previous=metadata([false,true,false,false]);const context={params:{markers},extras:{previousState:previous},contentId:'legacy-reader',markersFound:[],instances:[],instanceDOMs:[],instancesH5P:0};
  stock.Content.prototype.instantiateMarkers.call(context);
  for(let index=0;index<3;index++)assert.equal(context.instances[index].uninstantiated.previousState,previous[index]===null?undefined:previous[index]);
  assert.equal(context.instances[3],null);
});
test('new reader strips metadata before child state dispatch',()=>{
  const c=makeContext(metadata([false,true,false,false]));c.instantiateAll();assert.deepEqual(c.runnables.map(x=>plain(x.previousState??null)),childStates.slice(0,3));
});
test('completed wrong score restores from recorded flag not score',()=>{
  const c=makeContext(metadata([false,true,true,false]),{wrong:true});c.instantiateAll();c.restore();assert.equal(c.context.instances[1].getScore(),0);assert.equal(c.context.markersFound[1].completed,true);assert.equal(c.context.completedCalls,1);
});
test('answered correct partial state never manufactures parent completion',()=>{
  const c=makeContext(metadata([false,false,false,false]));c.instantiateAll();c.restore();assert.equal(c.context.instances[1].getScore(),1);assert.equal(c.context.instances[1].getAnswerGiven(),true);assert.equal(c.context.markersFound[1].completed,false);assert.equal(c.context.completedCalls,0);
});
test('one completed child does not enable parent Quit',()=>{const c=makeContext(metadata([false,true,false,false]));c.instantiateAll();c.restore();assert.equal(c.context.completedCalls,0)});
test('all recorded task completions enable parent after registration',()=>{const c=makeContext(metadata([false,true,true,false]));c.instantiateAll();assert.equal(c.context.completedCalls,0);c.restore();assert.equal(c.context.tasksH5P,2);assert.equal(c.context.completedCalls,1)});
test('late task only restores after native registration',()=>{
  const c=makeContext(metadata([false,false,true,false]));c.instantiate(1);c.restore();assert.equal(c.context.markersFound[2].completed,false);assert.equal(c.context.completedCalls,0);c.instantiate(2);c.restore();assert.equal(c.context.markersFound[2].completed,true);assert.equal(c.context.completedCalls,0);
});
test('reading and model completion bits are ignored',()=>{const c=makeContext(metadata([true,false,false,true]));c.instantiateAll();c.restore();assert.equal(c.context.markersFound[0].completed,false);assert.equal(c.context.markersFound[3].completed,false);assert.equal(c.context.completedCalls,0)});
test('manual null-max child remains outside task mask',()=>{const c=makeContext(metadata([false,true,true,false]),{manualIndex:1});c.instantiateAll();c.restore();assert.equal(c.context.tasksH5P,1);assert.equal(c.context.markersFound[1].completed,false);assert.equal(c.context.markersFound[2].completed,true)});
test('only native registered task completion is serialized',()=>{
  const c=makeContext(metadata([false,false,false,false]));c.instantiateAll();c.context.markersFound.forEach(x=>x.completed=true);const tail=c.state()[4].__createARScavengerState;assert.deepEqual(plain(tail.completed),[false,true,true,false]);
});
test('native reset clears restored flags and serialized completion',()=>{
  const c=makeContext(metadata([false,true,true,false]));c.instantiateAll();c.restore();
  c.context.titlebar={toggleButtonActive(){},toggleButtonDisabled(){}};
  c.context.isCameraMode=true;c.context.action={hideContent(){}};
  c.context.instances.forEach(child=>{if(child)child.resetTask=()=>{child.getCurrentState=()=>({reset:true})}});
  patched.Content.prototype.reset.call(c.context);
  assert.ok(c.context.markersFound.every(marker=>marker.completed===false));
  assert.deepEqual(plain(c.state()[4].__createARScavengerState.completed),[false,false,false,false]);
});
test('zero task mask never enables Quit from metadata',()=>{
  const c=makeContext(metadata([true,true,true,true]));c.context.instances=[];
  c.context.createArTaskMarkers=[false,false,false,false];c.context.tasksH5P=0;c.restore();assert.equal(c.context.completedCalls,0);
});
test('ordered source identity mismatch refuses completion',()=>{const input=metadata([false,true,true,false]);const reordered=[markers[0],markers[2],markers[1],markers[3]];assert.deepEqual(plain(patched.read(input,reordered).completed),[false,false,false,false])});
for(const [name,mutate]of [
  ['child id',m=>m[1].interaction.interaction.subContentId='changed'],
  ['child library',m=>m[1].interaction.interaction.library='H5P.Essay 1.5'],
  ['marker pattern path',m=>m[1].markerPattern.path='patterns/changed.txt'],
  ['marker image path',m=>m[1].markerImage.path='images/changed.png'],
  ['model path',m=>m[3].model.file.path='models/changed.glb'],
  ['action type',m=>m[1].actionType='model']
])test('changed '+name+' refuses completion',()=>{const changed=structuredClone(markers);mutate(changed);assert.deepEqual(plain(patched.read(metadata([false,true,true,false]),changed).completed),[false,false,false,false])});
for(const [name,mutate]of [
  ['version',x=>x[4].__createARScavengerState.version=2],
  ['boolean type',x=>x[4].__createARScavengerState.completed[1]='true'],
  ['length',x=>x[4].__createARScavengerState.completed.pop()],
  ['unknown metadata field',x=>x[4].__createARScavengerState.other=true],
  ['unknown tail field',x=>x[4].other=true],
  ['missing sentinel',x=>x[4]={other:true}],
  ['array tail',x=>x[4]=[]],
  ['null tail',x=>x[4]=null],
  ['array metadata',x=>x[4].__createARScavengerState=[]],
  ['null metadata',x=>x[4].__createARScavengerState=null],
  ['object boolean vector',x=>x[4].__createARScavengerState.completed={0:false,1:true,2:true,3:false}],
  ['object identity vector',x=>x[4].__createARScavengerState.markerIdentities={}],
  ['extra tail',x=>x.push({})]
])test('malformed '+name+' refuses flags but preserves children',()=>{const x=plain(metadata([false,true,true,false]));mutate(x);const read=patched.read(x,markers);assert.deepEqual(plain(read.completed),[false,false,false,false]);assert.deepEqual(plain(read.children),childStates)});
test('missing identities refuse completion',()=>{const changed=structuredClone(markers);delete changed[1].interaction.interaction.subContentId;assert.equal(patched.identities(changed),null);assert.deepEqual(plain(patched.read(metadata([false,true,true,false]),changed).completed),[false,false,false,false])});
test('legitimate repeated source identities remain positional and accepted',()=>{const changed=structuredClone(markers);changed[2]=structuredClone(changed[1]);const state=patched.append(childStates,changed,[false,true,false,false]);assert.equal(patched.identities(changed).length,4);assert.deepEqual(plain(patched.read(state,changed).completed),[false,true,false,false])});
test('undefined and legacy reset object preserve empty child contract',()=>{for(const x of [undefined,{}]){const read=patched.read(x,markers);assert.deepEqual(plain(read.children),[]);assert.deepEqual(plain(read.completed),[false,false,false,false])}});
test('restored completion helper is called after all eager registrations',()=>{const text=candidate.toString();assert.ok(text.includes('this.instances.forEach(((t,e)=>{t&&this.instantiateContent(e)})),this.restoreMarkerCompletion(),this.params.showEndScreen'))});
console.log(JSON.stringify({passed:cases.length,cases,sourceSHA256:sha(original),candidateSHA256:sha(candidate),browserExecutions:0,qualification:'Unit-only VM access to actual runtime functions; not learner camera/grade acceptance.'},null,2));
