import {configured} from '../../server/database.mjs';
import {wikipediaRequest} from '../../server/requests.mjs';
import {resourceResponse,response as jsonResponse} from '../../server/resource-api.mjs';
// Fixed upstream and read-only query parameters; never proxy arbitrary URLs.
const allowed = new Set(['action','titles','pageids','redirects','prop','exintro','exlimit','explaintext','inprop','piprop','pithumbsize','generator','gsrsearch','gsrlimit','format','origin']);
export const handler = async event => {
  if(configured()) {
    try {return await resourceResponse(event,'wikipedia',wikipediaRequest(event.queryStringParameters || {}));}
    catch (_) {return jsonResponse(400,{error:'Unsupported Wikipedia request'});}
  }
  const input = event.queryStringParameters || {};
  const headers = {'Content-Type':'application/json','Cache-Control':'no-store'};
  if (input.action !== 'query' || Object.keys(input).some(key => !allowed.has(key)) ||
      Object.values(input).some(value => String(value).length > 1000)) {
    return {statusCode:400,headers,body:JSON.stringify({error:'Unsupported reference query'})};
  }
  const params = new URLSearchParams({...input,format:'json'});
  for (let attempt=0; attempt<2; attempt++) {
    try {
      const response = await fetch(`https://en.wikipedia.org/w/api.php?${params}`,{
        headers:{Accept:'application/json','User-Agent':'MilesAnalyzer/0.4 (https://miles-analyzer.netlify.app/)'},
        signal:AbortSignal.timeout(6500)
      });
      if (!response.ok) continue;
      const data = await response.json();
      if (data.error) continue;
      // Browser-side reference cache keys include the complete request URL.
      return {statusCode:200,headers,body:JSON.stringify(data)};
    } catch (_) {}
  }
  return {statusCode:502,headers,body:JSON.stringify({error:'Reference retrieval temporarily unavailable'})};
};
