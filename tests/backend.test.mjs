import test from 'node:test';
import assert from 'node:assert/strict';
import {musicbrainzRequest,wikipediaRequest,resourceKey,upstreamUrl,clientKey} from '../server/requests.mjs';
import {workOnce,retryAfter} from '../server/worker.mjs';
test('canonical cache keys consolidate equivalent request orders',()=>{
  const a=musicbrainzRequest('/ws/2/recording/?query=hello&limit=10');
  const b=musicbrainzRequest('/ws/2/recording/?limit=10&query=hello&fmt=json');
  assert.equal(resourceKey('musicbrainz',a),resourceKey('musicbrainz',b));
  assert.throws(()=>musicbrainzRequest('https://evil.test/ws/2/recording/?query=x'));
  assert.throws(()=>musicbrainzRequest('/ws/2/recording/?limit=10000'));
  assert.throws(()=>wikipediaRequest({action:'edit',titles:'x'}));
  assert.throws(()=>wikipediaRequest({action:'query',url:'https://evil.test'}));
  assert.throws(()=>upstreamUrl('musicbrainz',a,{MILES_MUSICBRAINZ_ORIGIN:'http://evil.test'}));
  assert.throws(()=>clientKey({headers:{'x-forwarded-for':'attacker'}},'secret'));
});
test('worker respects retry-after without destroying stored successes',async()=>{
  const calls=[];
  const db=async(op,args)=>{calls.push({op,args});return op==='claim'?{key:'key',provider:'musicbrainz',request:{path:'/ws/2/recording/?query=test'}}:true;};
  await workOnce('musicbrainz',{db,fetcher:async()=>({ok:false,status:429,headers:new Headers({'retry-after':'120'})})});
  assert.equal(calls[1].args.body,null);
  assert.equal(calls[1].args.error,'upstream_429');
  assert.equal(calls[1].args.delay,120);
  assert.equal(retryAfter('garbage'),0);
});
