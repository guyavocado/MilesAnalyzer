async function loadSharedSongReport(query,runId,context={}) {
  const status=document.querySelector('#song-status');
  try {
    const params=new URLSearchParams({title:query,artist:context.artist||'',recordingId:context.recordingId||''});
    const report=await fetchJson(`/.netlify/functions/song-report?${params}`);
    if(runId!==reportRunId) return;
    const primary=report.recording,artist=report.artist,sourceUrl=`https://musicbrainz.org/recording/${primary.id}`;
    const curated=sourcedSongContext(primary.title,artist);
    const article=curated|| (report.article ? enrichSongStory(report.article,report.article.fullExtract) : null);
    if(article) songStoryCache.set(`${canonicalTitle(primary.title)}|${songArtistKey(artist)}`,Promise.resolve(article));
    const theory=await fetchSongTheory(primary.title,artist);
    if(runId!==reportRunId) return;
    const groups=report.groups.map(group=>({...group,versions:new Set(['documented recording']),releaseDates:new Set()}));
    const owned=songOwnedMatches(query,artist,groups);
    const performers=personnelFromRelations(primary.relations||[]);
    const writers=(report.work?.relations||[]).filter(row=>row.artist&&/composer|writer|lyricist/i.test(row.type||''));
    const versions=(report.versions||[]).filter(row=>songArtistMatches(artistCreditName(row),artist));
    const covers=[...new Map([...(report.covers||[]),...(report.versions||[])].filter(row=>!songArtistMatches(artistCreditName(row),artist)).map(row=>[artistCreditName(row),row])).values()];
    registerExploredSong({primary,artist,theory,performers,versions:[primary,...versions],relations:primary.relations||[]});
    const date=article?.originalReleaseYear||primary['first-release-date']||'';
    replaceReportHtml(status,`<div class="report-header song-hero"><p class="eyebrow">A SONG INTELLIGENCE REPORT</p><h2 class="report-title">${escapeHtml(primary.title)}</h2><span class="verdict">${escapeHtml(artist)}${date?` · ${escapeHtml(date)}`:''}</span>${wishlistButton(artist,primary.title,date,'Song')}</div>
      <section class="report-panel context-panel"><p class="eyebrow">THE SONG STORY</p><h3>${escapeHtml(primary.title)}</h3>${article?biographyParagraphs(article.extract)+songStoryDetailsHtml(article):`<p>This recording is credited to ${escapeHtml(artist)}. Its verified credits and release references are below.</p>`}<a href="${escapeHtml(article?.fullurl||sourceUrl)}" target="_blank" rel="noreferrer">Read source ↗</a>${songPurchaseLinks(primary.title,artist,songReleaseAlbum(context,groups,artist))}${songResourceLinks(primary.title,artist)}<div id="shared-song-preview"></div></section>
      ${songTheoryHtml(theory)}${listeningGuideHtml(theory,performers)}
      <section class="report-panel"><p class="eyebrow">THE PERFORMANCE</p><h3>Who played what</h3>${writers.length?`<h4>Songwriting</h4><ul>${writers.map(row=>`<li>${escapeHtml(row.artist.name)} — ${escapeHtml(row.type)}</li>`).join('')}</ul>`:''}${personnelListHtml(performers,'No structured credits are attached to this recording. Consult the linked recording source.')}<a href="${sourceUrl}" target="_blank" rel="noreferrer">Recording credits ↗</a></section>
      ${songOwnedAlbumsHtml(query,owned,artist)}${songUnownedReleasesHtml(groups,owned,artist,false)}
      ${!report.releasesComplete?`<p class="fine-print">Showing the first 100 documented release editions. Additional editions are available at the recording source.</p>`:''}
      ${versions.length?`<details class="report-panel collapsible"><summary>Alternate recordings</summary><ul>${versions.slice(0,30).map(row=>`<li><button type="button" data-report-scope="Song" data-value="${escapeHtml(row.title)}" data-song-artist="${escapeHtml(artist)}" data-recording-id="${escapeHtml(row.id)}">${escapeHtml(row.disambiguation||row.title)} · ${escapeHtml(row['first-release-date']||'Date not listed')}</button></li>`).join('')}</ul></details>`:''}
      ${covers.length?`<details class="report-panel collapsible"><summary>Hear it by another artist</summary><ul>${covers.map(row=>`<li><button type="button" data-report-scope="Song" data-value="${escapeHtml(row.title)}" data-song-artist="${escapeHtml(artistCreditName(row))}" data-recording-id="${escapeHtml(row.id)}">${escapeHtml(artistCreditName(row))}</button></li>`).join('')}</ul></details>`:''}
      ${songConnectionsHtml(primary.id)}${personalNotesHtml('Song',primary.title,artist)}${sourceConfidenceHtml({sourceUrl,story:article,theory,performers,owned})}`);
    hydrateListeningTools();
    for(const key of ['identity','credits','releases','artist']) MilesResearch.done(runId,key);
    (article?MilesResearch.done:MilesResearch.unavailable)(runId,'story');
    (theory?MilesResearch.done:MilesResearch.unavailable)(runId,'music');
    const preview=await MilesResearch.track(runId,'preview',fetchAppleSongPreview(primary.title,artist,context.album||''));
    if(runId===reportRunId) {const panel=document.querySelector('#shared-song-preview');if(panel) panel.innerHTML=applePreviewHtml(preview);}
  } catch(error) {
    if(runId!==reportRunId)return;
    MilesResearch.fail(runId);
    replaceReportHtml(status,`<section class="report-panel"><h2>${escapeHtml(query)}</h2><p>${escapeHtml(error.message)}</p><p>Queued research continues independently of this tab.</p><button type="button" class="button secondary" data-song-refresh>Check research again</button></section>`);
  }
}
