import {timingSafeEqual} from 'node:crypto';
import {configured} from '../../server/database.mjs';
import {drain} from '../../server/worker.mjs';
export const handler=async event=>{
  const expected=Buffer.from(`Bearer ${process.env.MILES_STORE_SECRET||''}`),received=Buffer.from(event.headers?.authorization||'');
  if(!process.env.MILES_STORE_SECRET||received.length!==expected.length||!timingSafeEqual(received,expected)) return {statusCode:401};
  if(configured()) await drain({durationMs:240000});
  return {statusCode:200};
};
