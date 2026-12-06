import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=await readFile('research-client.js','utf8');
const response=(status,body)=>({ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>body});
function client(fetcher){
  const context={window:{},fetch:fetcher,DOMException,Date,Math,setTimeout:fn=>setImmediate(fn),clearTimeout:clearImmediate};
  vm.runInNewContext(source,context);return context.window.MilesShared;
}
test('network failures retry admission and polling without losing the durable job',async()=>{
  let admission=0,polls=0;
  const api=client(async url=>{
    if(url.includes('research-config'))return response(200,{enabled:true});
    if(url.includes('research-status')){
      if(++polls<=3)throw new TypeError('Temporary connection failure');
      return response(200,{state:'done',body:{artist:'Neil Diamond'}});
    }
    if(++admission===1)throw new TypeError('Temporary connection failure');
    return response(202,{statusUrl:'/.netlify/functions/research-status?key='+'a'.repeat(64)});
  });
  assert.equal((await api.read('/.netlify/functions/song-report')).artist,'Neil Diamond');
  assert.equal(admission,2);assert.equal(polls,4);
});
test('aborted requests do not retry and arbitrary poll URLs are rejected',async()=>{
  let calls=0;
  const api=client(async url=>{
    if(url.includes('research-config'))return response(200,{enabled:true});
    calls++;throw new DOMException('Aborted','AbortError');
  });
  await assert.rejects(api.read('/report'),{name:'AbortError'});assert.equal(calls,1);
  const invalid=client(async url=>url.includes('research-config')?response(200,{enabled:true}):response(202,{statusUrl:'https://other.example/status'}));
  await assert.rejects(invalid.read('/report'),/Invalid research status/);
});
