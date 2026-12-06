import {readdir,readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root='load-results/distributed',results=[],events=[],durations=[];
for(const dir of await readdir(root)){
  for(const file of await readdir(`${root}/${dir}`)){
    if(file.startsWith('cached-burst-'))results.push(JSON.parse(await readFile(`${root}/${dir}/${file}`,'utf8')));
    if(file==='intervals.json')for(const [start,end] of JSON.parse(await readFile(`${root}/${dir}/${file}`,'utf8'))){events.push([start,1],[end,-1]);durations.push(end-start);}
  }
}
events.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);let active=0,peak=0;
for(const [,change]of events){active+=change;peak=Math.max(peak,active);}
durations.sort((a,b)=>a-b);
const result={at:new Date().toISOString(),shards:results.length,virtualUsers:results.reduce((n,r)=>n+r.concurrency,0),requests:results.reduce((n,r)=>n+r.requests,0),errors:results.reduce((n,r)=>n+r.errors,0),cacheHits:results.reduce((n,r)=>n+r.cacheHits,0),peakConcurrentRequests:peak,p50Ms:durations[Math.floor(durations.length*.5)],p95Ms:durations[Math.floor(durations.length*.95)],p99Ms:durations[Math.floor(durations.length*.99)],durationMs:Math.max(...results.map(r=>r.endedAt))-Math.min(...results.map(r=>r.startedAt)),retries:0,origins:[...new Set(results.map(r=>r.origin))],shardResults:results};
Object.assign(result,{retries:results.reduce((n,r)=>n+r.retries,0),recoveredAttemptErrors:results.reduce((n,r)=>n+(r.recoveredAttemptErrors||0),0),client:results[0]?.client});
await writeFile('load-results/distributed-summary.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
assert.equal(result.shards,10);assert.equal(result.virtualUsers,1000);assert.equal(result.requests,3000);assert.equal(result.errors,0);assert.equal(result.peakConcurrentRequests,1000);
