// Offline proof: unmodified installed core/editor and Find the Hotspot.
// Only editor chrome formatting is supplied; no answer or score state is injected.
import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { imageHotspotQuestionOwnedFixture } from './imageHotspotQuestionOwnedFixture.js';
const root = process.cwd(), base = path.join(root, 'routes/create/h5p-libs');
const read = filename => fs.readFile(filename, 'utf8');
const assert = (value, label) => { if (!value) throw new Error(label); };
async function player(parameters, id) {
  const dom = new JSDOM('<!doctype html><body><div id="hotspot"></div><div id="editor"></div></body>',
    { runScripts: 'outside-only', url: 'https://offline-hotspot-question.invalid/', pretendToBeVisual: true });
  const w = dom.window, trace = [], loaded = new Set();
  // JSDOM has no layout observation API; this transport shim does not change
  // native question parameters, hit callbacks, score state or xAPI events.
  w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  w.fetch = () => { throw new Error('NETWORK_FORBIDDEN'); }; w.XMLHttpRequest = class { constructor() { throw new Error('NETWORK_FORBIDDEN'); } };
  w.H5PIntegration = { url: '/offline', baseUrl: 'https://offline-hotspot-question.invalid', postUserStatistics: false, l10n: { H5P: {} },
    contents: { [`cid-${id}`]: { library: 'H5P.ImageHotspotQuestion 1.8', metadata: { title: 'Teacher hotspot task' }, jsonContent: JSON.stringify(parameters) } } };
  for (const file of ['jquery.js','h5p-jquery-bridge.js','h5p-event-dispatcher.js','h5p-content-type.js','h5p.js','h5p-x-api-event.js','h5p-x-api.js'])
    w.eval(await read(path.join(root, 'routes/create/h5p-core/js', file)));
  async function load(library) {
    if (loaded.has(library)) return;
    const folder = path.join(base, library.replace(' ', '-')), descriptor = JSON.parse(await read(path.join(folder, 'library.json')));
    for (const dep of descriptor.preloadedDependencies || []) await load(`${dep.machineName} ${dep.majorVersion}.${dep.minorVersion}`);
    for (const asset of descriptor.preloadedJs || []) w.eval(await read(path.join(folder, asset.path)));
    loaded.add(library);
  }
  await load('H5P.ImageHotspotQuestion 1.8');
  const instance = w.H5P.newRunnable({ library: 'H5P.ImageHotspotQuestion 1.8', params: w.JSON.parse(JSON.stringify(parameters)), metadata: { title: 'Teacher hotspot task' } }, id);
  instance.on('xAPI', event => trace.push(JSON.parse(JSON.stringify(event.data.statement))));
  instance.attach(w.H5P.jQuery(w.document.querySelector('#hotspot')));
  return { w, dom, instance, trace, close: () => dom.window.close() };
}
const click=(w,node)=>{assert(node,'Missing actual native control');node.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,clientX:10,clientY:10}));};
const key=(w,node,code)=>node.dispatchEvent(new w.KeyboardEvent('keydown',{keyCode:code,which:code,bubbles:true,cancelable:true}));
const waitTick=()=>new Promise(resolve=>setTimeout(resolve,40));
const report={mode:'offline unmodified native/editor runtime',RAG_SKIP_AUTO_INIT:process.env.RAG_SKIP_AUTO_INIT,realNetwork:false,
  scoreStateOrEventsMutated:false,physicalPointerClaimed:false,layoutAndImageLoadTransport:'JSDOM readonly dimensions from the owned PNG metadata; no pixel-rendering claim'};
const source=imageHotspotQuestionOwnedFixture().source,current=await player(source.parameters,701);
try{
  const {w,instance,trace}=current,width=source.parameters.imageHotspotQuestion.backgroundImageSettings.width,height=source.parameters.imageHotspotQuestion.backgroundImageSettings.height;
  Object.defineProperties(instance.imageWrapper,{offsetWidth:{value:width},offsetHeight:{value:height}});
  for(let index=0;index<instance.hotspots.length;index++){
    const box=source.parameters.imageHotspotQuestion.hotspotSettings.hotspot[index].computedSettings;
    Object.defineProperties(instance.hotspots[index],{offsetLeft:{value:box.x*width/100},offsetTop:{value:box.y*height/100},offsetWidth:{value:box.width*width/100},offsetHeight:{value:box.height*height/100}});
  }
  Object.defineProperties(instance.backgroundImage,{naturalWidth:{value:width},naturalHeight:{value:height}});
  instance.backgroundImage.dispatchEvent(new w.Event('load'));
  const result=()=>trace.filter(statement=>statement.result?.score).at(-1);
  // Native hotspot divs have no keyboard listener or focus semantics. Record
  // this actual limit instead of inventing a keyboard handler or grade event.
  const before=trace.length;key(w,instance.hotspots[0],13);key(w,instance.hotspots[0],32);
  report.keyboard={answered:instance.getAnswerGiven(),score:instance.getScore(),eventsAdded:trace.length-before,
    roles:instance.hotspots.map(node=>node.getAttribute('role')),tabIndices:instance.hotspots.map(node=>node.tabIndex)};
  click(w,instance.hotspots[1]);await waitTick();
  const wrong=result();assert(wrong.result.score.raw===0&&wrong.result.score.max===1&&!wrong.result.success,'Actual wrong score differs');
  const wrongGetter=instance.getXAPIData().statement;
  const retry=w.document.querySelector('.h5p-question-retry-button');assert(retry,'Native Retry missing after incorrect answer');
  click(w,retry);await waitTick();
  assert(instance.getScore()===0&&!instance.getAnswerGiven(),'Actual Retry did not reset');
  const resetState=instance.getCurrentState();click(w,instance.hotspots[0]);await waitTick();
  const right=result();assert(right.result.score.raw===1&&right.result.score.max===1&&right.result.success,'Actual correct score differs');
  report.native={wrongStatement:wrong,rightStatement:right,wrongGetXAPIData:wrongGetter,resetState,
    getScore:instance.getScore(),getMaxScore:instance.getMaxScore(),getAnswerGiven:instance.getAnswerGiven(),
    apis:Object.fromEntries(['getScore','getMaxScore','resetTask','getAnswerGiven','getXAPIData','getCurrentState'].map(name=>[name,typeof instance[name]])),
    emittedVerbs:trace.map(statement=>statement.verb.id.split('/').at(-1)),backgroundAlt:instance.backgroundImage.getAttribute('alt'),
    introText:w.document.querySelector('.h5p-question-introduction').textContent};
  // Real official Group flattens one background image child. A minimal image
  // widget transport receives/returns that file; no file/image edit is simulated.
  w.ns={widgets:{},$:w.H5P.jQuery,t:()=> 'Editor',getWidgetName:field=>field.widget||field.type};w.H5PEditor={createImportance:()=>''};
  w.ns.widgets.image=function(_parent,field,params,setValue){this.field=field;this.appendTo=()=>setValue(field,params);};
  w.eval(await read(path.join(root,'routes/create/h5p-editor-core/scripts/h5peditor-group.js')));
  const semantics=JSON.parse(await read(path.join(base,'H5P.ImageHotspotQuestion-1.8/semantics.json'))),groupField=semantics[0].fields.find(field=>field.name==='backgroundImageSettings'),writes=[];
  const group=new w.ns.Group({library:'H5P.ImageHotspotQuestion 1.8'},w.JSON.parse(JSON.stringify(groupField)),w.JSON.parse(JSON.stringify(source.parameters.imageHotspotQuestion.backgroundImageSettings)),(_field,value)=>writes.push(value));
  group.appendTo(w.H5P.jQuery(w.document.querySelector('#editor')));
  const editorCore=await read(path.join(root,'routes/create/h5p-editor-core/scripts/h5peditor.js'));
  const textFunction=editorCore.slice(editorCore.indexOf('ns.createText = function'),editorCore.indexOf('\n};',editorCore.indexOf('ns.createText = function'))+3);
  w.eval(textFunction);
  const actualInput=w.H5P.jQuery(w.ns.createText('Teacher task',undefined,undefined,'task-description'))[0];
  report.editorBackground={singleChild:group.hasSingleChild(),isSubContent:group.isSubContent(),saved:writes[0],taskWidget:'plain text',taskOptional:semantics[0].fields[1].fields[0].optional,nativeTaskMaxLength:semantics[0].fields[1].fields[0].maxLength??null,officialDefaultInputMaxLength:actualInput.maxLength};
}catch(error){process.stderr.write(error.stack);process.exitCode=1;}finally{current.close();}
if(!process.exitCode)process.stdout.write(JSON.stringify(report));
