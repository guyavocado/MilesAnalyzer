export function configured() { return process.env.MILES_SHARED_RESEARCH==='true'; }
export async function rpc(op,args={}) {
  const origin=process.env.MILES_STORE_URL,secret=process.env.MILES_STORE_SECRET;
  if(!origin || !secret) throw new Error('Research storage is not configured');
  const response=await fetch(origin,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${secret}`},body:JSON.stringify({op,args}),signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error(`Research storage returned ${response.status}`);
  return response.json();
}
export function enqueue(key,provider,request,client=null) {return rpc('enqueue',{key,provider,request,client});}
