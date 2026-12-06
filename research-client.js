// Shared research responses can be immediate (200) or durable jobs (202).
// Browser collections, notes and wishlists are never sent to these endpoints.
window.MilesShared = (() => {
  const pause=(ms,signal)=>new Promise((resolve,reject)=>{
    if(signal?.aborted) return reject(new DOMException('Aborted','AbortError'));
    const done=()=>{signal?.removeEventListener('abort',abort);resolve();};
    const timer=setTimeout(done,ms);
    const abort=()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));};
    signal?.addEventListener('abort',abort,{once:true});
  });
  async function fetchReference(url,options={}) {
    for(let attempt=0;;attempt++) {
      try {
        const response=await fetch(url,options);
        if(![429,502,503,504].includes(response.status)||attempt===2)return response;
        const retryAfter=Number(response.headers?.get('retry-after'));
        await pause(Math.min(15000,Math.max(500*2**attempt,Number.isFinite(retryAfter)?retryAfter*1000:0))+Math.random()*250,options.signal);
      } catch(error) {
        if(options.signal?.aborted||error.name==='AbortError'||attempt===2)throw error;
        await pause(500*2**attempt+Math.random()*250,options.signal);
      }
    }
  }
  async function read(url,signal) {
    let response=await fetchReference(url,{headers:{Accept:'application/json'},signal});
    if(!response.ok) throw new Error(`Reference request returned ${response.status}`);
    let data=await response.json();
    if(response.status!==202) return data;
    if(!/^\/\.netlify\/functions\/research-status\?key=[a-f0-9]{64}$/.test(data.statusUrl||'')) throw new Error('Invalid research status address');
    const statusUrl=data.statusUrl,deadline=Date.now()+300000;
    let attempt=0;
    while(Date.now()<deadline) {
      await pause(Math.min(15000,4000+attempt++*500)+Math.random()*1000,signal);
      try {response=await fetchReference(statusUrl,{signal});}
      catch(error) {if(signal?.aborted||error.name==='AbortError')throw error;continue;}
      if([429,502,503,504].includes(response.status)) continue;
      if(!response.ok) throw new Error(`Research status returned ${response.status}`);
      data=await response.json();
      if(data.body) return data.body;
      if(data.state==='failed') throw new Error('Research is saved and scheduled for another attempt. Reopen this report later.');
    }
    throw new Error('Research is still queued and will continue in the background. Reopen this report later.');
  }
  const ready=fetchReference('/.netlify/functions/research-config').then(r=>r.ok?r.json():({enabled:false})).catch(()=>({enabled:false}));
  return {ready,read};
})();
