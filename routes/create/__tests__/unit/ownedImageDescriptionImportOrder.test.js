import {test,expect} from '@jest/globals';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const registry=new URL('../../config/h5pTypeAdapterRegistry.js',import.meta.url).href,contract=new URL('../../services/collageActivityContracts.js',import.meta.url).href,help=new URL('../../services/helpKnowledgeService.js',import.meta.url).href;
for(const first of ['registry','contract/help'])test(`fresh process ${first} entry initializes the real51adapter graph`,()=>{
 const code=(first==='registry'?'':`await import(${JSON.stringify(contract)});await import(${JSON.stringify(help)});`)+`const m=await import(${JSON.stringify(registry)});if(m.listH5PTypeAdapters({aiEnabled:true}).length!==51||m.getH5PTypeAdapter('collage').mainLibrary!=='H5P.Collage 0.3'||m.getH5PTypeAdapter('image-slider').mainLibrary!=='H5P.ImageSlider 1.1')throw Error('REGISTRY_IDENTITY_CHANGED');`;
 const result=spawnSync(process.execPath,['--input-type=module','-e',code],{encoding:'utf8',timeout:30000,env:{...process.env,RAG_SKIP_AUTO_INIT:'true'}});
 expect({status:result.status,error:result.error?.message,stderr:result.stderr}).toEqual({status:0,error:undefined,stderr:''});
},30000);
