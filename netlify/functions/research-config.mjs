import {configured} from '../../server/database.mjs';
import {response} from '../../server/resource-api.mjs';
export const handler=async()=>response(200,{enabled:configured(),personalData:'browser-only'},{'Cache-Control':'public, max-age=60'});
