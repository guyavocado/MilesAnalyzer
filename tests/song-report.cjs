const fs = require('fs'), vm = require('vm'), assert = require('assert/strict');
const source = fs.readFileSync('app.js', 'utf8');
const ctx = vm.createContext({URLSearchParams, console});
function load(name) {
  const start = source.indexOf('function ' + name + '(');
  vm.runInContext(source.slice(start, source.indexOf('\n}', start) + 2), ctx);
}
vm.runInContext(source.match(/^const EDITION_DESCRIPTOR = .*$/m)[0], ctx);
['referenceAlbumTitle','canonicalTitle','referenceArtistName','songArtistKey','escapeHtml','isWikipediaDisambiguation','matchesSongArticle','enrichSongStory','tuesdaysGoneReference','sourcedSongContext','fetchSongStory','fetchSongTheory','songTheoryHtml'].forEach(load);
vm.runInContext(source.slice(source.indexOf('const SONG_THEORY_TOPICS ='), source.indexOf('function songTheoryHtml')), ctx);
vm.runInContext('const songStoryCache = new Map(); const songTheoryCache = new Map();', ctx);
const article = {pageid:1, title:"Tuesday's Gone", extract:'Tuesday’s Gone is the second track on Lynyrd Skynyrd’s debut album.'};
assert(ctx.matchesSongArticle(article, 'Tuesday’s Gone', 'Lynyrd Skynyrd'));
assert(!ctx.matchesSongArticle(article, 'Tuesday’s Gone', 'Metallica'));
assert(!ctx.matchesSongArticle({...article,pageprops:{disambiguation:''}}, 'Tuesday’s Gone', 'Lynyrd Skynyrd'));
const enriched = ctx.enrichSongStory(article, 'Intro\n== History ==\nRecording details.\n== Charts ==\nChart details.');
assert.equal(enriched.storySections.length, 1);
assert.equal(enriched.storySections[0].title, 'History');
assert.equal(ctx.tuesdaysGoneReference('Tuesday’s Gone', 'Metallica'), null);
assert.equal(ctx.songTheoryHtml(null), '');
assert(!ctx.songTheoryHtml(ctx.tuesdaysGoneReference("Tuesday's Gone", 'Lynyrd Skynyrd').theory).includes('No sourced detail'));
ctx.fetchWikipediaTitleSummary = async () => {throw Error('offline');};
ctx.fetchWikipediaSummary = async () => {throw Error('offline');};
(async () => {
  const story = await ctx.fetchSongStory('Tuesday’s Gone', 'Lynyrd Skynyrd');
  const theory = await ctx.fetchSongTheory("Tuesday's Gone", 'Lynyrd Skynyrd');
  assert(story.extract.includes('Robert Nix'));
  assert(theory.points[1].includes('A–G–D'));
  // A failed full-article request must not discard a usable introduction.
  ctx.fetchWikipediaTitleSummary = async () => ({pageid:2,title:'Example',extract:'Example is a song by Example Artist.'});
  ctx.fetchWikipediaArticleText = async () => {throw Error('offline');};
  const fallback = await ctx.fetchSongStory('Example', 'Example Artist');
  assert(fallback.extract.includes('Example Artist'));
  console.log('PASS: track intros, history sections, cover isolation, offline research, partial-source recovery, empty analysis panels');
})().catch(error => {console.error(error); process.exitCode = 1;});
