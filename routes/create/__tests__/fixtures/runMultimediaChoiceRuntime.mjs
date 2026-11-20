// Offline proof: unmodified installed core/editor and Multimedia Choice.
// Only editor chrome formatting is supplied; no answer or score state is injected.
import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { multimediaChoiceOwnedFixture } from './multimediaChoiceOwnedFixture.js';
const root = process.cwd(), base = path.join(root, 'routes/create/h5p-libs');
const read = filename => fs.readFile(filename, 'utf8');
const assert = (value, label) => { if (!value) throw new Error(label); };
async function player(parameters, id) {
  const dom = new JSDOM('<!doctype html><body><div id="hotspot"></div><div id="editor"></div></body>',
    { runScripts: 'outside-only', url: 'https://offline-multimedia-choice.invalid/', pretendToBeVisual: true });
  const w = dom.window, trace = [], loaded = new Set();
  // JSDOM has no layout observation API; this transport shim does not change
  // native question parameters, hit callbacks, score state or xAPI events.
  w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  w.fetch = () => { throw new Error('NETWORK_FORBIDDEN'); }; w.XMLHttpRequest = class { constructor() { throw new Error('NETWORK_FORBIDDEN'); } };
  w.H5PIntegration = { url: '/offline', baseUrl: 'https://offline-multimedia-choice.invalid', postUserStatistics: false, l10n: { H5P: {} },
    contents: { [`cid-${id}`]: { library: 'H5P.MultiMediaChoice 0.3', metadata: { title: 'Teacher image choice task' }, jsonContent: JSON.stringify(parameters) } } };
  for (const file of ['jquery.js','h5p-jquery-bridge.js','h5p-event-dispatcher.js','h5p-content-type.js','h5p.js','h5p-x-api-event.js','h5p-x-api.js'])
    w.eval(await read(path.join(root, 'routes/create/h5p-core/js', file)));
  async function load(library) {
    if (loaded.has(library)) return;
    const folder = path.join(base, library.replace(' ', '-')), descriptor = JSON.parse(await read(path.join(folder, 'library.json')));
    for (const dep of descriptor.preloadedDependencies || []) await load(`${dep.machineName} ${dep.majorVersion}.${dep.minorVersion}`);
    for (const asset of descriptor.preloadedJs || []) w.eval(await read(path.join(folder, asset.path)));
    loaded.add(library);
  }
  await load('H5P.MultiMediaChoice 0.3');
  const instance = w.H5P.newRunnable({ library: 'H5P.MultiMediaChoice 0.3', params: w.JSON.parse(JSON.stringify(parameters)), metadata: { title: 'Teacher image choice task' } }, id);
  instance.on('xAPI', event => trace.push(JSON.parse(JSON.stringify(event.data.statement))));
  instance.attach(w.H5P.jQuery(w.document.querySelector('#hotspot')));
  return { w, dom, instance, trace, close: () => dom.window.close() };
}
const click=(w,node)=>{assert(node,'Missing actual native control');node.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,clientX:10,clientY:10}));};
const key=(w,node,code)=>node.dispatchEvent(new w.KeyboardEvent('keydown',{key:code,code:code===' '?'Space':code,bubbles:true,cancelable:true}));
const waitTick=()=>new Promise(resolve=>setTimeout(resolve,40));
const report={mode:'offline unmodified native/editor runtime',RAG_SKIP_AUTO_INIT:process.env.RAG_SKIP_AUTO_INIT,
  realNetwork:false,scoreStateOrEventsMutated:false,physicalPointerClaimed:false,fullCKEditorClaimed:false};
const button=(w,id)=>w.document.querySelector('.h5p-question-'+id);
const state=run=>({score:run.instance.getScore(),max:run.instance.getMaxScore(),given:run.instance.getAnswerGiven(),
  state:run.instance.getCurrentState(),snapshot:JSON.parse(JSON.stringify(run.instance.getXAPIData().statement)),
  trace:run.trace.filter(statement=>statement.result?.score),retryStyle:button(run.w,'try-again')?.getAttribute('style')??null,
  retryClass:button(run.w,'try-again')?.className??null});
const source=multimediaChoiceOwnedFixture().source,current=await player(source.parameters,741);
try{
  const {w,instance}=current,options=[...w.document.querySelectorAll('.h5p-multi-media-choice-list-item')];
  assert(options.length===3,'Actual native image options missing');
  report.native={initial:state(current),roles:options.map(node=>node.getAttribute('role')),tabIndexes:options.map(node=>node.tabIndex),
    alt:[...w.document.querySelectorAll('.h5p-multi-media-choice-list-item img')].map(node=>node.getAttribute('alt'))};
  click(w,options[1]);click(w,button(w,'check-answer'));await waitTick();report.native.wrong=state(current);
  assert(report.native.wrong.score===0&&report.native.wrong.max===2,'Actual wrong selection score differs');
  click(w,button(w,'try-again'));await waitTick();report.native.afterRetry=state(current);
  options[0].focus();key(w,options[0],'Enter');click(w,button(w,'check-answer'));await waitTick();report.native.partial=state(current);
  assert(report.native.partial.score===1&&report.native.partial.max===2,'Actual partial score differs');
  click(w,button(w,'try-again'));await waitTick();options[0].focus();key(w,options[0],' ');options[2].focus();key(w,options[2],'Enter');
  click(w,button(w,'check-answer'));await waitTick();report.native.full=state(current);
  assert(report.native.full.score===2&&report.native.full.max===2,'Actual keyboard correct selection score differs');
  report.native.publicApis=Object.fromEntries(['getScore','getMaxScore','getAnswerGiven','resetTask','showSolutions','checkAnswer','getXAPIData','getCurrentState'].map(name=>[name,typeof instance[name]]));
  // Actual official library editor constructor: an HTML contenteditable body,
  // not plain Text's rawvalue attribute. Only trusted chrome helpers are stubbed.
  const semantics=JSON.parse(await read(path.join(base,'H5P.MultiMediaChoice-0.3/semantics.json'))),field=semantics.find(field=>field.name==='question');
  w.ns={widgets:{},$:w.H5P.jQuery,t:()=> 'Editor',getNextFieldId:()=> 'question-body',getDescriptionId:()=> 'question-body-description',
    createFieldMarkup:(_field,html)=>'<div><div class="h5p-errors"></div>'+html+'</div>',createImportantDescription:()=>'',bindImportantDescriptionEvents:()=>{},
    createError:message=>'<div>'+message+'</div>'};
  const core=await read(path.join(root,'routes/create/h5p-editor-core/scripts/h5peditor.js'));
  const begin=core.indexOf('ns.checkErrors = function');w.eval(core.slice(begin,core.indexOf('\n};',begin)+3));
  w.eval(await read(path.join(root,'routes/create/h5p-editor-core/scripts/h5peditor-html.js')));
  const cases=[['quotes-math','<p>Choose the "teacher" image &amp; use 2 &lt; 3.<br>第二行</p>'],['amp2000','<p>'+'&amp;'.repeat(2000)+'</p>'],['text2000','<p>'+'字'.repeat(2000)+'</p>']];
  report.editor={fieldType:field.type,widget:field.widget,nativeMaxLength:field.maxLength??null,bodyPath:['question'],cases:[]};
  for(const[name,value]of cases){
    const writes=[],html=new w.ns.Html({},w.JSON.parse(JSON.stringify(field)),value,(_field,saved)=>writes.push(saved));
    const host=w.H5P.jQuery('<div/>').appendTo(w.document.querySelector('#editor'));html.appendTo(host);
    const initialText=html.$input.text(),initialHTML=html.$input.html(),validated=html.validate();
    report.editor.cases.push({name,inputLength:value.length,initialTextLength:initialText.length,initialText:name==='quotes-math'?initialText:undefined,
      initialHTML:name==='quotes-math'?initialHTML:undefined,validatedLength:validated.length,savedLength:writes.at(-1).length,
      saved:name==='quotes-math'?writes.at(-1):undefined,hasMaxlength:html.$input.attr('maxlength')??null});host.remove();
  }
  // Official Group proves the 3-field option remains an object, including its
  // real library child object. Library/Boolean widgets here are inert transports
  // for already saved teacher values, not a simulated full file-upload editor.
  w.ns.getWidgetName=field=>field.widget||field.type;w.ns.renderableCommonFields={};w.ns.constants={otherLibraries:'other'};w.H5PEditor={createImportance:()=>''};
  const chunkStart=core.indexOf('ns.processSemanticsChunk = function');w.eval(core.slice(chunkStart,core.indexOf('\n};',chunkStart)+3));
  for(const kind of['library','boolean','showWhen'])w.ns.widgets[kind]=function(_parent,field,params,setValue){this.field=field;this.appendTo=()=>setValue(field,params);this.change=()=>{};};
  w.eval(await read(path.join(root,'routes/create/h5p-editor-core/scripts/h5peditor-group.js')));
  const optionField=semantics.find(field=>field.name==='options').field,writes=[];
  const optionGroup=new w.ns.Group({library:'H5P.MultiMediaChoice 0.3'},w.JSON.parse(JSON.stringify(optionField)),w.JSON.parse(JSON.stringify(source.parameters.options[0])),(_field,value)=>writes.push(value));
  optionGroup.appendTo(w.H5P.jQuery(w.document.querySelector('#editor')));
  report.editor.optionGroup={singleChild:optionGroup.hasSingleChild(),isSubContent:optionGroup.isSubContent(),saved:optionGroup.params};
}finally{current.close();}
for(const retry of[false,true]){
  const fixture=multimediaChoiceOwnedFixture({retry,mode:'single'}),run=await player(fixture.source.parameters,retry?743:742);
  try{const options=[...run.w.document.querySelectorAll('.h5p-multi-media-choice-list-item')];
    options[0].focus();key(run.w,options[0],'ArrowRight');const focusedIndex=options.indexOf(run.w.document.activeElement);
    click(run.w,options[1]);click(run.w,button(run.w,'check-answer'));await waitTick();
    report['retry'+retry]={...state(run),roles:options.map(node=>node.getAttribute('role')),arrowRightFocusedIndex:focusedIndex};
  }finally{run.close();}
}
const onePoint=multimediaChoiceOwnedFixture({singlePoint:true}),one=await player(onePoint.source.parameters,745);
try{const options=[...one.w.document.querySelectorAll('.h5p-multi-media-choice-list-item')];
  click(one.w,options[0]);click(one.w,button(one.w,'check-answer'));await waitTick();const partial=state(one);
  click(one.w,button(one.w,'try-again'));await waitTick();click(one.w,options[0]);click(one.w,options[2]);click(one.w,button(one.w,'check-answer'));await waitTick();
  report.singlePoint={partial,full:state(one),passPercentage:onePoint.source.parameters.behaviour.passPercentage};
}finally{one.close();}
const missing=structuredClone(source.parameters);delete missing.overallFeedback;
const absent=await player(missing,744);
try{let error;try{absent.instance.checkAnswer();}catch(cause){error=cause.message;}report.missingFeedback={checkError:error??null};}
finally{absent.close();}
process.stdout.write(JSON.stringify(report));
