import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {getOwnedImageDescriptionNativeCodec,finalizeOwnedImageDescriptionStorage as S} from '../../services/ownedImageDescriptionNativeCodec.js';
import {collageTextCallback,sliderTextCallback} from '../../services/ownedImageDescriptionEditorCompatibility.js';
const dom=new JSDOM('<!doctype html><html><body></body></html>');after(()=>dom.window.close());
const D1=raw=>{const el=dom.window.document.createElement('textarea');el.innerHTML=raw;return el.textContent;};
const D2=raw=>{const parsed=new dom.window.DOMParser().parseFromString(raw,'text/html'),el=dom.window.document.createElement('div');el.innerHTML=parsed.documentElement.textContent;return el.textContent;};
const values=['R&D','A&B','A & B','literal &amp; and &quot; &#039; &lt;','x<y','x<=y','x < y','x ≤ y','2 < 3 > 1','Quote " and apostrophe\'s','中文 😀 e\u0301','&'.repeat(255),'"'.repeat(255),'😀'.repeat(127)+'A'];
for(const type of ['collage','image-slider']){
 const codec=getOwnedImageDescriptionNativeCodec(type),callback=type==='collage'?collageTextCallback:sliderTextCallback,decode=type==='collage'?D1:D2;
 for(const [index,value] of values.entries())test(`${type} measured SDK/DOM/source/new roundtrip ${index}`,()=>{
  const raw=codec.encodeChanged({text:value});assert.equal(raw,S(callback(value)));assert.equal(S(raw),raw);assert.equal(decode(raw),value);
  assert.equal(codec.projectExisting({raw,present:true}).plain,value);assert.equal(codec.encodeChanged({text:value}),raw);
 });
 test(`${type} absent/empty hover retains inventory absence and empty status`,()=>{assert.deepEqual(codec.projectExisting({present:false}),{plain:'',useful:false});assert.deepEqual(codec.projectExisting({raw:'',present:true}),{plain:'',useful:false});});
 for(const value of ['x'.repeat(256),'a\nb',' leading','trailing ','\ud800','<img src=x onerror=bad>','https://foreign.invalid','a\u0000b'])test(`${type} rejects unsafe or out-of-bound new text ${JSON.stringify(value).slice(0,24)}`,()=>assert.throws(()=>codec.encodeChanged({text:value}),{code:'H5P_MEDIA_CONTENT'}));
 test(`${type} raw SDK-changing legacy input fails before draft; raw no-op source not rewritten`,()=>{
  for(const raw of ['A & B','<b>Teacher</b>',null])assert.throws(()=>codec.projectExisting({raw,present:true}),{code:'H5P_MEDIA_CONTENT'});
  const raw=codec.encodeChanged({text:'R&D'});assert.equal(codec.projectExisting({raw}).plain,'R&D');assert.equal(raw,S(raw));
 });
 test(`${type} actual JSON expansion bound includes all legal BMP units and worst witness`,()=>{
  const factor=type==='collage'?5:10;let units='';
  for(let n=32;n<=0xffff;n++)if(!(n>=0x7f&&n<=0x9f||n>=0xd800&&n<=0xdfff||n===0x2028||n===0x2029))units+=String.fromCharCode(n);
  const actual=S(callback(units));assert.ok(JSON.stringify(actual).length-2<=factor*units.length);
  const worst=type==='collage'?'&':'"';assert.equal(JSON.stringify(S(callback(worst.repeat(255)))).length-2,factor*255);
  assert.equal(codec.maxSerializedChangedLength({aggregatePlainUTF16:8000,slots:[]}),factor*8000);
  const raw='&#x000000041;';assert.equal(D1(raw),'A');assert.equal(codec.maxSerializedChangedLength({aggregatePlainUTF16:8000,slots:[{text:'A',raw}]}),factor*8000+Math.max(0,JSON.stringify(raw).length-2-factor));
 });
}
test('Slider protects literal-markup intermediate while canonical x<y uses safe entity DATA',()=>{
 const codec=getOwnedImageDescriptionNativeCodec('image-slider');for(const raw of ['&lt;img src=x onerror=bad&gt;','&lt;script&gt;bad&lt;/script&gt;','&lt;table&gt;text&lt;/table&gt;','&lt;svg&gt;'])assert.throws(()=>codec.projectExisting({raw}),{code:'H5P_MEDIA_CONTENT'});
 const raw=codec.encodeChanged({text:'x<y'});assert.equal(codec.projectExisting({raw}).plain,'x<y');
});
test('Hidden raw native Text may exceed255 and is separately SDK stable; null is not',()=>{assert.equal(S('x'.repeat(600)),'x'.repeat(600));assert.throws(()=>S(null),{code:'H5P_MEDIA_CONTENT'});});
test('Inherited/coercible type names never select codec',()=>{for(const type of ['__proto__','constructor',[],{},null])assert.throws(()=>getOwnedImageDescriptionNativeCodec(type),{code:'H5P_MEDIA_CONTENT'});});
