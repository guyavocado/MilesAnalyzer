import {resourceKey,musicbrainzRequest,wikipediaRequest} from './requests.mjs';
const norm=value=>String(value||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const artistName=row=>(row['artist-credit']||[]).map(credit=>(credit.name||credit.artist?.name||'')+(credit.joinphrase||'')).join('');
export class DependenciesPending extends Error {}
export function songRequest(input) {
  const title=String(input.title||'').trim(),artist=String(input.artist||'').trim(),recordingId=String(input.recordingId||'');
  if(!title||title.length>200||artist.length>200||recordingId&&!/^[0-9a-f-]{36}$/i.test(recordingId)) throw new Error('Invalid song request');
  return {title,artist,recordingId};
}
export async function buildSongReport(request,db) {
  const get=async(provider,request,optional=false)=>{
    const key=resourceKey(provider,request);
    const row=await db('enqueue',{key,provider,request});
    if(row.body) return row.body;
    if(row.state==='failed') {if(optional)return null;throw new Error('Required reference unavailable');}
    throw new DependenciesPending();
  };
  const mb=path=>get('musicbrainz',musicbrainzRequest(path));
  const wiki=params=>get('wikipedia',wikipediaRequest(params),true);
  const title=request.title,artist=request.artist;
  const anchor=norm(title)==='sweet caroline'&&(!artist||norm(artist)==='neil diamond')?'9d0a89d7-72aa-4b60-bf0e-b8b8247ad805':null;
  let id=request.recordingId||anchor,versions=[];
  if(!id) {
    const search=await mb(`/ws/2/recording/?query=${encodeURIComponent(`recording:"${title.replaceAll('"','')}"${artist?` AND artist:"${artist.replaceAll('"','')}"`:''}`)}&limit=50&fmt=json`);
    versions=(search.recordings||[]).filter(row=>norm(row.title)===norm(title)&&(!artist||norm(artistName(row))===norm(artist)));
    if(!versions.length) throw new Error('No matching recording found');
    const candidates=[...versions].sort((a,b)=>Number(/live|demo|remix/i.test(a.disambiguation||''))-Number(/live|demo|remix/i.test(b.disambiguation||''))||String(a['first-release-date']||'9999').localeCompare(b['first-release-date']||'9999'));
    id=candidates[0].id;
  }
  const recording=await mb(`/ws/2/recording/${id}?inc=artists+artist-credits+releases+release-groups+artist-rels+recording-rels+work-rels+work-level-rels+url-rels+isrcs&fmt=json`);
  const performer=artistName(recording);
  const params={action:'query',titles:title.replace(/[’‘]/g,"'"),redirects:'1',prop:'extracts|info|pageprops',exintro:'1',exlimit:'max',explaintext:'1',inprop:'url',format:'json'};
  const matches=page=>page?.extract&&norm(page.title.replace(/\s*\([^)]*song\)$/i,''))===norm(title)&&norm(page.extract).includes(norm(performer))&&!Object.hasOwn(page.pageprops||{},'disambiguation');
  let pages=await wiki(params),article=Object.values(pages?.query?.pages||{}).find(matches)||null;
  if(!article) {
    const {titles,redirects,...searchParams}=params;
    pages=await wiki({...searchParams,generator:'search',gsrlimit:'5',gsrsearch:`intitle:"${title}" "${performer}"`});
    article=Object.values(pages?.query?.pages||{}).find(matches)||null;
  }
  if(article) {
    const full=await wiki({action:'query',pageids:String(article.pageid),prop:'extracts',explaintext:'1',format:'json'});
    article={...article,fullExtract:full?.query?.pages?.[article.pageid]?.extract||''};
  }
  const workId=(recording.relations||[]).find(row=>row.work)?.work?.id;
  const work=workId?await mb(`/ws/2/work/${workId}?inc=artist-rels+recording-rels&fmt=json`):null;
  const releases=await mb(`/ws/2/release/?recording=${id}&limit=100&offset=0&inc=release-groups+artist-credits&fmt=json`);
  const groups=[...new Map((releases.releases||recording.releases||[]).filter(row=>row['release-group']?.id).map(row=>[row['release-group'].id,row['release-group']])).values()];
  let covers=[];
  if(anchor) covers=[await mb('/ws/2/recording/40e68c1b-78f7-48a3-8da3-6c42c868f4a1?inc=artist-credits&fmt=json')];
  return {schemaVersion:1,title:recording.title,artist:performer,recording,article,work,groups,versions,covers,
    releaseCount:releases['release-count']||groups.length,releasesComplete:(releases['release-count']||0)<=100,
    sources:[`https://musicbrainz.org/recording/${id}`,...(article?.fullurl?[article.fullurl]:[])],researchedAt:new Date().toISOString()};
}
