import {test,expect} from '@jest/globals';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
test('actual native Text SDK and inert DOM codec whole53cases run under native Node ESM',()=>{
  const probe=fileURLToPath(new URL('../fixtures/ownedImageDescriptionCodecProbe.mjs',import.meta.url));
  const result=spawnSync(process.execPath,['--test',probe],{encoding:'utf8',timeout:30000,env:{...process.env,RAG_SKIP_AUTO_INIT:'true'},maxBuffer:1024*1024});
  expect({status:result.status,error:result.error?.message,stderr:result.stderr}).toEqual({status:0,error:undefined,stderr:''});
  expect(result.stdout).toContain('# tests 53');expect(result.stdout).toContain('# pass 53');expect(result.stdout).toContain('# fail 0');
  // These53 native Node cases are separate child evidence, not53 additional
  // parent Jest cases. No browser, network or service is involved.
},30000);
