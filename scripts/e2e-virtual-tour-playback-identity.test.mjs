import { test } from 'node:test';
import assert from 'node:assert/strict';
import { virtualTourExpectedRootContentId as identity, virtualTourConfiguredCamera as camera, virtualTourScoredChildIdentity as scoreIdentity } from '../e2e/support/virtualTourPlayback.mjs';
const quiz='0123456789abcdef01234567', question='abcdef0123456789abcdef01';
const base=`http://localhost:8051/api/create/h5p-preview/quiz/${quiz}`;
test('normal root identity is exactly controller text-quizId with canonical Standalone query',()=>{
  assert.equal(identity(`${base}/render?containerMode=standalone`),`text-${quiz}`);
});
test('Mixed root identity is exactly signed render-item questionId, never quizId or token',()=>{
  assert.equal(identity(`${base}/render-item/${question}?token=synthetic-redacted`),`mixed-${question}`);
});
test('explicit independent returned-ZIP host identity matches the renderer default',()=>{
  for(const lane of ['normal','native'])assert.equal(identity(`http://127.0.0.1:49101/player/${lane}`,{expectedRootContentId:'preview-container'}),'preview-container');
});
for(const [name,url] of Object.entries({badQuiz:`http://localhost:8051/api/create/h5p-preview/quiz/x/render`,badQuestion:`${base}/render-item/x`,unknownEndpoint:`${base}/render-other`,extraSegment:`${base}/render/child`,unrelated:`http://localhost:8051/api/create/h5p-editor/editor-model/${quiz}`,foreignHost:`http://example.invalid/api/create/h5p-preview/quiz/${quiz}/render`,opaque:'about:blank',wrongProtocol:`https://localhost:8051/api/create/h5p-preview/quiz/${quiz}/render`}))test(`root identity rejects ${name}`,()=>assert.throws(()=>identity(url)));
test('explicit ZIP override cannot bypass app identity or arbitrary routes/IDs',()=>{
  for(const url of [`${base}/render`,`http://127.0.0.1:8051/player/normal`,`http://localhost:8092/player/native`,`http://localhost:49101/other/normal`,`http://foreign.invalid:49101/player/normal`])assert.throws(()=>identity(url,{expectedRootContentId:'preview-container'}));
  assert.throws(()=>identity('http://127.0.0.1:49101/player/normal',{expectedRootContentId:'child-1'}));
});

test('reset camera key is the protected configured yaw,pitch, never the popup focus position',()=>{
  const scene={cameraStartPosition:'-1.1,0'},before=structuredClone(scene);
  assert.deepEqual(camera(scene),{yaw:-1.1,pitch:0});assert.notDeepEqual(camera(scene),{yaw:-1.25,pitch:-.15});assert.deepEqual(scene,before);
});
test('configured camera parser rejects absent, incomplete and nonfinite reset keys',()=>{
  for(const cameraStartPosition of [undefined,'','1','1,2,3','Infinity,0','NaN,0'])assert.throws(()=>camera({cameraStartPosition}));
});

const rootKey='http://h5p.org/x-api/h5p-local-content-id',childKey='http://h5p.org/x-api/h5p-subContentId';
const children=['18000000-0000-4000-8000-000000000008','18000000-0000-4000-8000-000000000009'];
const anchor=id=>({object:{id:`undefined?subContentId=${id}`,definition:{extensions:{[rootKey]:'preview-container',[childKey]:id}}}});
const scored=(direct,parent)=>({object:{definition:{extensions:{[rootKey]:'preview-container',...(direct===undefined?{}:{[childKey]:direct})}}},...(parent===undefined?{}:{context:{contextActivities:{parent:[{id:parent}]}}}),result:{score:{raw:1,max:1}}});
const options={rootContentId:'preview-container',childIDs:children,events:children.map(anchor)};
test('genuine direct aggregate and parent-bound per-question scored forms bind exact teacher children',()=>{
  const direct=scored(children[0]),question=scored(undefined,anchor(children[1]).object.id),before=structuredClone([direct,question,options]);
  assert.equal(scoreIdentity(direct,options).childId,children[0]);assert.equal(scoreIdentity(question,options).childId,children[1]);
  assert.deepEqual([direct,question,options],before);
});
test('matching direct and observed-parent identities remain exact',()=>assert.equal(scoreIdentity(scored(children[0],anchor(children[0]).object.id),options).childId,children[0]));
test('foreign direct child identity fails even with a valid parent',()=>assert.throws(()=>scoreIdentity(scored('foreign',anchor(children[0]).object.id),options)));
test('unknown parent identity fails even with a valid direct child',()=>assert.throws(()=>scoreIdentity(scored(children[0],'undefined?subContentId=foreign'),options)));
test('conflicting two known teacher child identities fail',()=>assert.throws(()=>scoreIdentity(scored(children[0],anchor(children[1]).object.id),options)));
test('score missing direct and canonical parent identity fails',()=>assert.throws(()=>scoreIdentity(scored(),options)));
test('wrong local root identity fails for both native forms',()=>{
  for(const event of [scored(children[0]),scored(undefined,anchor(children[0]).object.id)]){event.object.definition.extensions[rootKey]='other-root';assert.throws(()=>scoreIdentity(event,options));}
});
test('a parent URL containing the expected UUID is insufficient without an observed native identity anchor',()=>assert.throws(()=>scoreIdentity(scored(undefined,anchor(children[0]).object.id),{...options,events:[]})));
test('wrong-root, foreign-child or conflicting anchors cannot authorize a parent',()=>{
  const wrong=anchor(children[0]);wrong.object.definition.extensions[rootKey]='other-root';
  assert.throws(()=>scoreIdentity(scored(undefined,wrong.object.id),{...options,events:[wrong]}));
  const conflict=anchor(children[0]);conflict.object.definition.extensions[childKey]=children[1];
  assert.throws(()=>scoreIdentity(scored(undefined,conflict.object.id),{...options,events:[anchor(children[0]),conflict]}));
});

test('absent local root identity or expected root cannot authorize scored native events',()=>{
  const event=scored(children[0]);delete event.object.definition.extensions[rootKey];assert.throws(()=>scoreIdentity(event,options));
  assert.throws(()=>scoreIdentity(scored(children[0]),{...options,rootContentId:undefined}));
});
