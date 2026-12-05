import {configured,enqueue,rpc} from './database.mjs';
import {resourceKey,clientKey} from './requests.mjs';
export function response(statusCode,data,headers={}) {
  return {statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store',...headers},body:JSON.stringify(data)};
}
export async function resourceResponse(event,provider,request) {
  if(!configured()) return response(503,{error:'Shared research is not configured'});
  if(event.httpMethod && event.httpMethod!=='GET') return response(405,{error:'Method not allowed'},{Allow:'GET'});
  try {
    const key=resourceKey(provider,request);
    const result=await enqueue(key,provider,request,clientKey(event,process.env.MILES_QUOTA_SECRET));
    if(result.state==='queued') {
      try {
        if(await rpc('dispatch')) {
          // Netlify's build DEPLOY_URL is not guaranteed in function runtime.
          // Allow only this site's hostnames before attaching the backend secret.
          const incoming=new URL(event.rawUrl||process.env.URL||'https://miles-analyzer.netlify.app');
          if(incoming.protocol!=='https:'||! /^(?:[a-z0-9-]+--)?miles-analyzer\.netlify\.app$/.test(incoming.hostname)) throw new Error('Invalid worker origin');
          const dispatched=await fetch(new URL('/.netlify/functions/research-worker-background',incoming.origin),{method:'POST',headers:{Authorization:`Bearer ${process.env.MILES_STORE_SECRET}`},signal:AbortSignal.timeout(4000)});
          if(!dispatched.ok) throw new Error(`Worker dispatch returned ${dispatched.status}`);
        }
      } catch(error) {console.error(JSON.stringify({event:'research_dispatch_error',message:error.message}));}
    }
    if(result.body) return response(200,result.body,{'Cache-Control':'public, max-age=60','Netlify-CDN-Cache-Control':'public, durable, max-age=60','Netlify-Vary':'query','X-Miles-Research':result.state==='ready'?'saved':'refreshing'});
    if(result.state==='limited'||result.state==='busy') return response(429,{state:result.state,key},{'Retry-After':'60'});
    if(result.state==='failed') return response(503,{state:'retry_scheduled',key},{'Retry-After':'60'});
    return response(202,{state:result.state,key,statusUrl:`/.netlify/functions/research-status?key=${key}`},{'Retry-After':'5'});
  } catch(error) {
    console.error(JSON.stringify({event:'research_api_error',provider,message:error.message.replace(/postgres(?:ql)?:\/\/\S+/g,'[redacted]')}));
    return response(503,{error:'Research storage temporarily unavailable'},{'Retry-After':'15'});
  }
}
