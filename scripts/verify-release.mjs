import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const origin=process.argv[2];
if(!/^https:\/\/(?:[a-z0-9-]+--)?miles-analyzer\.netlify\.app$/.test(origin||''))throw Error('Expected Miles deployment URL');
for(const path of ['app.js','research-client.js','shared-song-report.js']){
  const response=await fetch(`${origin}/${path}`,{signal:AbortSignal.timeout(30000)});
  assert.equal(response.status,200);
  assert.equal((await response.text()).replaceAll('\r\n','\n'),(await readFile(path,'utf8')).replaceAll('\r\n','\n'),`${path} differs from committed source`);
  console.log(`${path}: matches committed source`);
}
const config=await fetch(`${origin}/.netlify/functions/research-config`,{signal:AbortSignal.timeout(30000)});
assert.equal(config.status,200);assert.equal((await config.json()).enabled,true);
for(const [title,artist]of [['Sweet Caroline','Neil Diamond'],["Tuesday's Gone",'Lynyrd Skynyrd']]){
  const report=await fetch(`${origin}/.netlify/functions/song-report?${new URLSearchParams({title})}`,{signal:AbortSignal.timeout(30000)});
  assert.equal(report.status,200);const body=await report.json();assert.equal(body.artist,artist);
  if(title==='Sweet Caroline')assert(body.covers.some(row=>JSON.stringify(row['artist-credit']).includes('Frank Sinatra')));
  assert(body.article?.extract);assert(body.groups.length>0);
  console.log(`${title}: correct artist, sourced article and ${body.groups.length} release groups`);
}
const privateResponse=await fetch(`${origin}/.netlify/functions/research-health`,{signal:AbortSignal.timeout(30000)});
assert.equal(privateResponse.status,401);
console.log('Shared research enabled; monitoring endpoint requires authentication.');
