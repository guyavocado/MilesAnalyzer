import {timingSafeEqual} from 'node:crypto';
import {configured,rpc} from '../../server/database.mjs';
import {response} from '../../server/resource-api.mjs';
export const handler=async event=>{
  const expected=Buffer.from(`Bearer ${process.env.MILES_STORE_SECRET||''}`),received=Buffer.from(event.headers?.authorization||'');
  if(!process.env.MILES_STORE_SECRET||received.length!==expected.length||!timingSafeEqual(received,expected))return response(401,{error:'Unauthorized'});
  if(!configured())return response(503,{enabled:false});
  try {return response(200,{enabled:true,...await rpc('metrics')});}
  catch {return response(503,{error:'Research storage unavailable'});}
};
