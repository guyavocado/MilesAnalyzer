import assert from 'node:assert/strict';
import {handler} from '../netlify/functions/wikipedia.mjs';
let calls = 0;
globalThis.fetch = async url => {
  calls++;
  assert.equal(new URL(url).hostname, 'en.wikipedia.org');
  if (calls===1) throw Error('temporary outage');
  return {ok:true,json:async()=>({query:{pages:{1:{title:'Example'}}}})};
};
const result = await handler({queryStringParameters:{action:'query',titles:'Example',prop:'extracts'}});
assert.equal(result.statusCode,200);
assert.equal(calls,2);
assert.equal((await handler({queryStringParameters:{action:'query',url:'https://example.com'}})).statusCode,400);
globalThis.fetch = async () => {throw Error('offline');};
const failed = await handler({queryStringParameters:{action:'query',titles:'Example'}});
assert.equal(failed.statusCode,502);
assert.equal(failed.headers['Cache-Control'],'no-store');
console.log('PASS: upstream retry, fixed upstream, invalid query rejection, failures not cached');
