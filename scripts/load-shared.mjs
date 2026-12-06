import {mkdir,writeFile,readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {setDefaultAutoSelectFamilyAttemptTimeout} from 'node:net';
import {lookup} from 'node:dns/promises';
setDefaultAutoSelectFamilyAttemptTimeout(2000);
const origin=process.argv[2],concurrency=Number(process.argv[3]||1000),rounds=Number(process.argv[4]||3);
if(!/^https:\/\/[a-z0-9-]+--miles-analyzer\.netlify\.app$/.test(origin||''))throw Error('Load tests require a Miles staging URL');
if(!Number.isInteger(concurrency)||concurrency<1||concurrency>1000||!Number.isInteger(rounds)||rounds<1||rounds>10)throw Error('Invalid load bounds');
const url=origin+'/.netlify/functions/song-report?title=Sweet%20Caroline';
const addresses=await lookup(new URL(origin).hostname,{all:true});
console.log(JSON.stringify({phase:'connectivity',platform:process.platform,node:process.version,addresses}));
const barrier=Number(process.env.MILES_LOAD_START||0);
if(barrier>Date.now()+180000)throw Error('Load barrier exceeds three minutes');
if(barrier>Date.now()+10000)await new Promise(resolve=>setTimeout(resolve,barrier-Date.now()-10000));
const warm=await fetch(url,{signal:AbortSignal.timeout(30000)});if(warm.status!==200||!(await warm.json()).recording)throw Error('Warm the report first; this test must not fan out upstream requests');
const timings=[],statuses={},errors=[];let cacheHits=0,active=0,peakActive=0;
const browserMode=process.env.MILES_TEST_CLIENT==='browser';
let attempts=0;const transientErrors=[];
let browser;
if(browserMode){
  const context={window:{},DOMException,Date,Math,setTimeout,clearTimeout,fetch:async(address,options)=>{
    if(address==='/'.concat('.netlify/functions/research-config'))return {ok:true,status:200,json:async()=>({enabled:true})};
    attempts++;
    try {
      const r=await fetch(address,options);
      statuses[r.status]=(statuses[r.status]||0)+1;
      if(r.headers.get('cache-status')?.includes('hit'))cacheHits++;
      if(r.status!==200)transientErrors.push(`HTTP ${r.status}`);
      return r;
    }catch(error){transientErrors.push(`${error.name}:${error.cause?.code||error.message}`);throw error;}
  }};
  vm.runInNewContext(await readFile('research-client.js','utf8'),context);
  browser=context.window.MilesShared;
}
if(barrier&&Date.now()>barrier)throw Error('Missed synchronized load start');
if(barrier>Date.now())await new Promise(resolve=>setTimeout(resolve,barrier-Date.now()));
const intervals=[],startedAt=Date.now();
const started=performance.now();
await Promise.all(Array.from({length:concurrency},async()=>{
  for(let i=0;i<rounds;i++){
    const start=performance.now();
    const enteredAt=Date.now();
    peakActive=Math.max(peakActive,++active);
    try {
      if(browserMode){
        const body=await browser.read(url,AbortSignal.timeout(30000));
        if(body.artist!=='Neil Diamond')throw Error('Incorrect report artist');
        continue;
      }
      const r=await fetch(url,{signal:AbortSignal.timeout(30000)});
      statuses[r.status]=(statuses[r.status]||0)+1;
      if(r.headers.get('cache-status')?.includes('hit'))cacheHits++;
      const text=await r.text();
      if(r.status!==200){errors.push(`HTTP ${r.status}; bytes=${text.length}; retry-after=${r.headers.get('retry-after')}; request-id=${r.headers.get('x-nf-request-id')}`);continue;}
      let body;try{body=JSON.parse(text);}catch{errors.push(`Invalid JSON; status=${r.status}; bytes=${text.length}; content-type=${r.headers.get('content-type')}; request-id=${r.headers.get('x-nf-request-id')}`);continue;}
      if(r.status!==200||body.artist!=='Neil Diamond')errors.push(`Invalid report: ${r.status}`);
    }catch(error){errors.push(`${error.name}:${error.cause?.code||error.message}`);}
    finally {active--;timings.push(performance.now()-start);intervals.push([enteredAt,Date.now()]);}
  }
}));
timings.sort((a,b)=>a-b);
const durationMs=performance.now()-started;
const result={at:new Date().toISOString(),origin,workload:'cached Sweet Caroline report; one load generator',concurrency,rounds,requests:timings.length,durationMs:Math.round(durationMs),requestsPerSecond:Math.round(timings.length/(durationMs/1000)),p50Ms:Math.round(timings[Math.floor(timings.length*.50)]),p95Ms:Math.round(timings[Math.floor(timings.length*.95)]),p99Ms:Math.round(timings[Math.floor(timings.length*.99)]),statuses,cacheHits,errors:errors.length,errorExamples:errors.slice(0,5)};
Object.assign(result,{peakActive,platform:process.platform,node:process.version,addresses,client:browserMode?'production browser recovery':'raw fetch',attempts:browserMode?attempts:timings.length,retries:browserMode?attempts-timings.length:0,recoveredAttemptErrors:transientErrors.length,transientErrorExamples:transientErrors.slice(0,5),startedAt,endedAt:Date.now(),shard:process.env.MILES_LOAD_SHARD||'single'});
await mkdir('load-results',{recursive:true});await writeFile(`load-results/cached-burst-${Date.now()}.json`,JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));if(errors.length)process.exitCode=1;
await writeFile('load-results/intervals.json',JSON.stringify(intervals));
