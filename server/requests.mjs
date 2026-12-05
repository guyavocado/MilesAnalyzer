import {createHash,createHmac} from 'node:crypto';
export function resourceKey(provider,request) {
  return createHash('sha256').update(provider+'\n'+JSON.stringify(request)).digest('hex');
}
export function clientKey(event,secret) {
  const address=event.headers?.['x-nf-client-connection-ip'];
  if (!address || !secret) throw new Error('Trusted client identity unavailable');
  return createHmac('sha256',secret).update(address).digest('hex');
}
export function musicbrainzRequest(path) {
  if (typeof path!=='string' || path.length>2500 || !/^\/ws\/2\/(artist|release-group|release|recording|work)(\/[0-9a-f-]{36})?\/?\?/i.test(path)) throw new Error('Unsupported MusicBrainz request');
  const url=new URL(path,'https://musicbrainz.org');
  if(url.origin!=='https://musicbrainz.org' || url.hash) throw new Error('Invalid upstream');
  const allowed=new Set(['query','limit','offset','inc','fmt','artist','recording','release-group','work']);
  for(const [key,value] of url.searchParams) if(!allowed.has(key)||value.length>1200) throw new Error('Unsupported query');
  for(const name of ['limit','offset']) if(url.searchParams.has(name) && !/^\d+$/.test(url.searchParams.get(name))) throw new Error('Invalid page');
  if(Number(url.searchParams.get('limit')||25)>100 || Number(url.searchParams.get('offset')||0)>10000) throw new Error('Page limit exceeded');
  url.searchParams.set('fmt','json');url.searchParams.sort();
  return {path:url.pathname+'?'+url.searchParams};
}
export function wikipediaRequest(input) {
  const allowed=new Set(['action','titles','pageids','redirects','prop','exintro','exlimit','explaintext','inprop','piprop','pithumbsize','generator','gsrsearch','gsrlimit','format','origin']);
  if(input.action!=='query'||Object.keys(input).some(key=>!allowed.has(key))||Object.values(input).some(value=>typeof value!=='string'||value.length>1000)) throw new Error('Unsupported Wikipedia request');
  if(input.generator && input.generator!=='search') throw new Error('Unsupported generator');
  if(input.gsrlimit && (!/^\d+$/.test(input.gsrlimit)||Number(input.gsrlimit)>20)) throw new Error('Search limit exceeded');
  const params=new URLSearchParams({...input,format:'json'});params.delete('origin');params.sort();
  return {query:params.toString()};
}
export function upstreamUrl(provider,request,env=process.env) {
  if(provider==='wikipedia') return 'https://en.wikipedia.org/w/api.php?'+request.query;
  if(provider==='musicbrainz') {
    // A private mirror/provider URL is an operator configuration, never user input.
    const base=env.MILES_MUSICBRAINZ_ORIGIN || 'https://musicbrainz.org';
    const url=new URL(base);
    if(url.protocol!=='https:' || url.username || url.password || url.search || url.hash || url.pathname!=='/') throw new Error('Invalid metadata origin');
    return url.origin+request.path;
  }
  throw new Error('Unsupported provider');
}
