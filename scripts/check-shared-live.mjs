import {setDefaultAutoSelectFamilyAttemptTimeout} from 'node:net';
setDefaultAutoSelectFamilyAttemptTimeout(2000);
const origin=process.argv[2],title=process.argv[3]||'Sweet Caroline';
if(!/^https:\/\/(?:[a-z0-9-]+--)?miles-analyzer\.netlify\.app$/.test(origin||''))throw Error('Expected Miles deployment URL');
const response=await fetch(`${origin}/.netlify/functions/song-report?${new URLSearchParams({title})}`,{signal:AbortSignal.timeout(20000)});
let data=await response.json();
console.log(JSON.stringify({status:response.status,state:data.state,artist:data.artist,title:data.title}));
if(response.status===202){
  const until=Date.now()+240000;
  while(Date.now()<until){
    await new Promise(r=>setTimeout(r,5000));
    const status=await fetch(origin+data.statusUrl,{signal:AbortSignal.timeout(15000)});
    const job=await status.json();
    console.log(JSON.stringify({state:job.state,retryAt:job.retryAt,artist:job.body?.artist}));
    if(job.body){data=job.body;break;}
    if(job.state==='failed')throw Error('Report failed');
  }
}
if(data.recording){
  const {mkdir,writeFile}=await import('node:fs/promises');
  await mkdir('load-results',{recursive:true});
  await writeFile(`load-results/${title.toLowerCase().replace(/[^a-z]+/g,'-')}.json`,JSON.stringify(data));
  if(title==='Sweet Caroline'&&(data.artist!=='Neil Diamond'||!data.covers?.some(r=>JSON.stringify(r['artist-credit']).includes('Frank Sinatra'))))throw Error('Song identity regression');
  console.log(JSON.stringify({ready:true,artist:data.artist,covers:data.covers?.length,groups:data.groups?.length,article:!!data.article}));
}else throw Error('Report did not complete within four minutes');
