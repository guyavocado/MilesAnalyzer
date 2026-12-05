import {configured,rpc} from '../../server/database.mjs';
export const config={schedule:'* * * * *'};
export default async () => {
  if(configured()) {
    await rpc('maintenance');
    const metrics=await rpc('metrics');
    if(metrics.queued||metrics.running) {
      const result=await fetch('https://miles-analyzer.netlify.app/.netlify/functions/research-worker-background',{method:'POST',headers:{Authorization:`Bearer ${process.env.MILES_STORE_SECRET}`},signal:AbortSignal.timeout(4000)});
      if(!result.ok)throw Error(`Worker dispatch returned ${result.status}`);
    }
  }
  return new Response('ok');
};
