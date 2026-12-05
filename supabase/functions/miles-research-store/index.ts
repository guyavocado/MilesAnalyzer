// Authenticated server-to-server gateway. No privileged key leaves this function.
Deno.serve(async (req:Request) => {
  const headers={'Content-Type':'application/json','Cache-Control':'no-store'};
  if(req.method!=='POST') return new Response('{}',{status:405,headers});
  const token=(req.headers.get('authorization')||'').replace(/^Bearer /,'');
  if(!/^[A-Za-z0-9_-]{43,100}$/.test(token)) return new Response('{}',{status:401,headers});
  try {
    const raw=await req.text();
    if(raw.length>5_000_000) return new Response('{}',{status:413,headers});
    const {op,args}=JSON.parse(raw);
    const keys=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}');
    const key=keys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const upstream=await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/miles_backend`,{
      method:'POST',headers:{apikey:key,'Content-Type':'application/json',...(key?.startsWith('eyJ')?{Authorization:`Bearer ${key}`}:{})},
      body:JSON.stringify({p_token:token,p_op:op,p_args:args||{}}),signal:AbortSignal.timeout(8000)
    });
    if(!upstream.ok) return new Response('{}',{status:upstream.status===401||upstream.status===403?401:503,headers});
    return new Response(await upstream.text(),{status:200,headers});
  } catch (_) {return new Response('{}',{status:503,headers});}
});
