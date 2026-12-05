import {JSDOM} from 'jsdom';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
test('shared song report renders sourced details without uploading a collection',async()=>{
  const dom=new JSDOM(await readFile('index.html','utf8'),{url:'https://miles.example/',runScripts:'outside-only'});
  const w=dom.window,requests=[];
  w.structuredClone=structuredClone;
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.scrollTo=()=>{};
  w.fetch=async url=>{
    requests.push(String(url));
    if(String(url).includes('research-config'))return {ok:true,status:200,json:async()=>({enabled:true})};
    if(String(url).includes('/song-report?'))return {ok:true,status:200,json:async()=>({artist:'Lynyrd Skynyrd',recording:{id:'11111111-1111-4111-8111-111111111111',title:'Tuesday’s Gone','artist-credit':[{name:'Lynyrd Skynyrd'}],relations:[]},groups:[],versions:[],covers:[],releasesComplete:true})};
    return {ok:true,status:200,json:async()=>({results:[]})};
  };
  try {
    const sources=await Promise.all([...w.document.querySelectorAll('script[src]')].map(script=>readFile(script.getAttribute('src').split('?')[0],'utf8')));
    w.eval(sources.join('\n;\n'));
    await w.renderSongReport('Tuesday’s Gone');
    for(let i=0;i<50&&!w.document.querySelector('#song-status').textContent.includes('Robert Nix');i++)await new Promise(r=>setTimeout(r,10));
    const text=w.document.querySelector('#song-status').textContent;
    assert.match(text,/Robert Nix/);
    assert.match(text,/4\/4/);
    assert.doesNotMatch(text,/Your research job is stored/);
    assert.equal(requests.filter(url=>url.includes('/song-report?')).length,1);
    assert(!requests.some(url=>url.includes('Plex-Music-Library')));
  } finally {w.close();}
});
