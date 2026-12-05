import {songRequest} from '../../server/song-report.mjs';
import {resourceResponse,response} from '../../server/resource-api.mjs';
export const handler=async event=>{
  try {return await resourceResponse(event,'report',songRequest(event.queryStringParameters||{}));}
  catch(_){return response(400,{error:'Invalid song request'});}
};
