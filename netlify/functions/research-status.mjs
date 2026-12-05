import {configured,rpc} from '../../server/database.mjs';
import {response} from '../../server/resource-api.mjs';
export const handler=async event => {
  if(!configured()) return response(503,{error:'Shared research is not configured'});
  const key=event.queryStringParameters?.key;
  if(!/^[a-f0-9]{64}$/.test(key||'')) return response(400,{error:'Invalid research key'});
  try {
    const row=await rpc('status',{key});
    if(!row) return response(404,{error:'Research job not found'});
    return response(200,row,{'Cache-Control':'public, max-age=3','Netlify-CDN-Cache-Control':'public, durable, max-age=3','Netlify-Vary':'query=key'});
  } catch (_) {return response(503,{error:'Research status temporarily unavailable'},{'Retry-After':'15'});}
};
