import {randomUUID} from 'node:crypto';
import {rpc} from './database.mjs';
import {upstreamUrl} from './requests.mjs';
import {buildSongReport,DependenciesPending} from './song-report.mjs';
export function retryAfter(value,now=Date.now()) {
  if(!value) return 0;
  const seconds=Number(value);
  return Math.min(86400,Math.max(0,Number.isFinite(seconds)?Math.ceil(seconds):Math.ceil((Date.parse(value)-now)/1000)||0));
}
export async function workOnce(provider,{db=rpc,fetcher=fetch}={}) {
  const token=randomUUID();
  const job=await db('claim',{provider,token});
  if(!job) return false;
  const start=Date.now();let body=null,error=null,delay=0;
  try {
    if(provider==='report') body=await buildSongReport(job.request,db);
    else {
    const upstream=await fetcher(upstreamUrl(provider,job.request),{headers:{Accept:'application/json','User-Agent':'MilesAnalyzer/1.0 (https://miles-analyzer.netlify.app/)'},signal:AbortSignal.timeout(12000)});
    if(!upstream.ok) {delay=retryAfter(upstream.headers.get('retry-after'));throw new Error(`upstream_${upstream.status}`);}
    const text=await upstream.text();
    if(text.length>4_000_000) throw new Error('response_too_large');
    body=JSON.parse(text);
    if(body.error) throw new Error('upstream_error');
    }
  } catch(cause) {
    if(cause instanceof DependenciesPending) {await db('defer',{key:job.key,token});return true;}
    error=cause.name==='TimeoutError'?'upstream_timeout':String(cause.message).slice(0,150);
  }
  const completed=await db('finish',{key:job.key,token,body,error,delay});
  console.log(JSON.stringify({event:completed?'research_result':'research_lease_lost',provider,key:job.key,ok:!error,durationMs:Date.now()-start}));
  return true;
}
export async function drain({durationMs=45000}={}) {
  const deadline=Date.now()+durationMs;
  let idle=0;
  while(Date.now()<deadline-13000) {
    const results=await Promise.all(['musicbrainz','wikipedia','report'].map(provider=>workOnce(provider)));
    idle=results.some(Boolean)?0:idle+1;
    if(idle>=5) break;
    await new Promise(resolve=>setTimeout(resolve,1150));
  }
}
