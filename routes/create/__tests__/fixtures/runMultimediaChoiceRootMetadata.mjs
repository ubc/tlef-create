// Offline actual MetadataForm transport proof. No patched editor constructors,
// application services, backing stores, provider, or network are used.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createRequire} from 'node:module';
import {JSDOM} from 'jsdom';
import {multimediaChoiceOwnedFixture} from './multimediaChoiceOwnedFixture.js';
const root=path.resolve(fileURLToPath(new URL('../../../..',import.meta.url))),require=createRequire(import.meta.url);
assert.equal(process.env.RAG_SKIP_AUTO_INIT,'true');
const core=['jquery.js','h5p-jquery-bridge.js','h5p-event-dispatcher.js','h5p-content-type.js','h5p.js','h5p-confirmation-dialog.js'];
const widgets=['h5peditor.js','h5peditor-semantic-structure.js','h5peditor-text.js','h5peditor-textarea.js','h5peditor-number.js',
 'h5peditor-boolean.js','h5peditor-select.js','h5peditor-group.js','h5peditor-list-editor.js','h5peditor-list.js',
 'h5peditor-metadata-author-widget.js','h5peditor-metadata-changelog-widget.js','h5peditor-metadata.js'];
const metadata=require('@lumieducation/h5p-server/build/assets/defaultMetadataSemantics.json');
const sources=await Promise.all([...core.map(file=>`routes/create/h5p-core/js/${file}`),...widgets.map(file=>`routes/create/h5p-editor-core/scripts/${file}`)].map(file=>fs.readFile(path.join(root,file),'utf8')));
const cases=[['raw-quotes','Teacher "quoted"'],['amp-entity','Teacher &amp; literal'],['double-amp-entity','Teacher &amp;amp; literal'],
 ['canonical-quote','Teacher &quot;quoted&quot;'],['plain-amp','Teacher & literal'],['Unicode','教师 中文 🙂'],
 ['one-character','T'],['255 CJK','文'.repeat(255)],['252 serialized canonical quotes','&quot;'.repeat(42)],['258 serialized canonical quotes','&quot;'.repeat(43)],['255 visible canonical quotes','&quot;'.repeat(255)],['256 CJK','文'.repeat(256)],
 ['NFD pre-NFC over255','e\u0301'.repeat(128)],['NFC expansion beyond255','\u0344'.repeat(128)],['missing-alias','Teacher absent alias',false]];
const result={actualUnmodifiedMetadataForm:true,fullEditorSaveClaimed:false,realNetwork:false,services:false,cases:[]};
for(const[label,title,alias=true]of cases){
 const dom=new JSDOM('<!doctype html><div class="h5peditor" id="metadata"></div>',{runScripts:'outside-only',url:'https://offline-mmc-metadata.invalid/'}),w=dom.window;
 try{
  w.fetch=()=>{throw Error('NETWORK_FORBIDDEN');};w.XMLHttpRequest=class{constructor(){throw Error('NETWORK_FORBIDDEN');}};
  Object.defineProperty(w.HTMLElement.prototype,'innerText',{configurable:true,get(){return this.textContent;},set(value){this.textContent=value;}});
  w.H5PIntegration={url:'/offline',baseUrl:'https://offline-mmc-metadata.invalid',l10n:{H5P:{}},contents:{}};
  for(let i=0;i<core.length;i++)w.eval(sources[i]);
  w.H5PEditor={t:(_lib,key)=>key,metadataSemantics:w.JSON.parse(JSON.stringify(metadata)),contentLanguage:'en',contentId:91,basePath:'/offline/editor'};
  for(let i=core.length;i<sources.length;i++)w.eval(sources[i]);
  const ns=w.H5PEditor,before=structuredClone(multimediaChoiceOwnedFixture().source.metadata);before.title=title;if(alias)before.extraTitle=title;
  const params=w.JSON.parse(JSON.stringify(before)),parent={currentLibrary:'H5P.MultiMediaChoice 0.3',passReadies:false};
  const form=new ns.MetadataForm(parent,params,ns.$('#metadata'),true,false);
  const titleField=ns.findField('title',form),extra=ns.findField('extraTitle',form);
  result.cases.push({label,sourceTitle:title,sourceExtraTitle:before.extraTitle,sourceAliasPresent:Object.hasOwn(before,'extraTitle'),
   savedTitle:params.title,savedExtraTitle:params.extraTitle,savedAliasPresent:Object.hasOwn(params,'extraTitle'),
   titleStable:params.title===before.title,aliasStable:params.extraTitle===before.extraTitle,
   inputLength:titleField.$input.val().length,titleValid:titleField.validate()!==false,extraValid:extra.validate()!==false,
   authorsUnchanged:JSON.stringify(params.authors)===JSON.stringify(before.authors),inputMax:titleField.$input.attr('maxlength')});
 }finally{w.close();}
}
process.stdout.write(JSON.stringify(result));
