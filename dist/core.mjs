// @ts-check
import {cleanVerseRange,cleanBibleVerses,cleanScriptureSource} from './scripture.mjs';
import {cleanSong,songSlides,songCredit,songTextLength,expandedSize,SONG_LIMITS,settings,songSlideId} from './songs.mjs';
import {stripMarkdown} from './markdown.mjs';
// The Bible reference line: its size on the full screen and on the lower third, in canvas pixels.
export const REFERENCE_SIZE={min:24,max:90,default:58},LOWER_REFERENCE_SIZE={min:18,max:72,default:32};
const sizeIn=(v,limits)=>v===''||v==null||!Number.isFinite(Number(v))?limits.default:Math.round(Math.max(limits.min,Math.min(limits.max,Number(v))));
export function referenceSize(v){return sizeIn(v,REFERENCE_SIZE);}
export function lowerReferenceSize(v){return sizeIn(v,LOWER_REFERENCE_SIZE);}
export const FONTS={serif:{name:'Noto Serif (Bundled)',css:"'Wordlight Serif',Georgia,serif"},sans:{name:'Inter (Bundled)',css:"'Wordlight Sans','Segoe UI',sans-serif"},arial:{name:'Arial (system)',css:"Arial,sans-serif"},verdana:{name:'Verdana (system)',css:"Verdana,sans-serif"},trebuchet:{name:'Trebuchet MS (system)',css:"'Trebuchet MS',sans-serif"},times:{name:'Times New Roman (system)',css:"'Times New Roman',serif"},palatino:{name:'Palatino (system)',css:"'Palatino Linotype',Palatino,serif"},mono:{name:'Courier New (system)',css:"'Courier New',monospace"}};
export const THEMES = {
 midnight:{name:'Midnight',bg:'#141e29',fg:'#f4eedf',accent:'#9fc3e6',glow:'#4e596c66',line:'#cbd5e133',line2:'#cbd5e10a',line3:'#cbd5e105'},
 obsidian:{name:'Obsidian',bg:'#0b0f17',fg:'#f1f5f9',accent:'#38bdf8',glow:'#1e3a5f66',line:'#38bdf833',line2:'#38bdf80a',line3:'#38bdf805'},
 cobalt:{name:'Sanctuary Blue',bg:'#0f2342',fg:'#f4f7fb',accent:'#60a5fa',glow:'#2563eb55',line:'#93c5fd33',line2:'#93c5fd0a',line3:'#93c5fd05'},
 forest:{name:'Olive Grove',bg:'#163b31',fg:'#f2efdf',accent:'#86d3b5',glow:'#7a906a55',line:'#a7d3b033',line2:'#a7d3b00a',line3:'#a7d3b005'},
 ember:{name:'Crimson Slate',bg:'#1c1218',fg:'#f8f3f4',accent:'#f472b6',glow:'#9d174d55',line:'#f9a8d433',line2:'#f9a8d40a',line3:'#f9a8d405'},
 plum:{name:'Evening',bg:'#2a2033',fg:'#f2e9de',accent:'#e6b8aa',glow:'#936e8655',line:'#e2b8aa33',line2:'#e2b8aa08',line3:'#e2b8aa04'},
 alabaster:{name:'Alabaster',bg:'#f3f6fa',fg:'#111827',accent:'#0284c7',glow:'#bae6fd55',line:'#0284c733',line2:'#0284c70a',line3:'#0284c705'},
 parchment:{name:'Parchment',bg:'#eee4cd',fg:'#423c30',accent:'#8b5b31',glow:'#b5a69033',line:'#67472833',line2:'#67472808',line3:'#67472804'}
};
export const DEFAULT = {
 schema:1,title:'New show',reference:'John 1:1',translation:'KJV',
 passage:'In the beginning was the Word, and the Word was with God, and the Word was God.',
 notes:[],
 theme:'midnight',font:'serif',fontSize:96,bold:true,wordsPerSlide:45,brand:'',accent:'',previewId:'passage-0',selectedNoteId:''
};
const str=(v,max=2000)=>typeof v==='string'?v.slice(0,max):'';
export function cleanDraft(v){
 if(!v || v.schema!==1 || typeof v.passage!=='string') throw new Error('This is not a Wordlight session file.');
 const d={...DEFAULT,...v};
 delete d.library;delete d.shows;d.verseRange=cleanVerseRange(v.verseRange);d.bibleVerses=cleanBibleVerses(v.bibleVerses);d.passageLayout=v.passageLayout==='flow'?'flow':'verses';d.excludedSlides=(Array.isArray(v.excludedSlides)?v.excludedSlides:[]).filter(x=>typeof x==='string').slice(0,25000);
 d.scriptureAttribution=str(v.scriptureAttribution,1000);d.scriptureSource=cleanScriptureSource(v.scriptureSource);
 // A second version of the same verses, shown under each verse slide, with its own short name and licence line.
 d.secondVerses=cleanBibleVerses(v.secondVerses);d.secondTranslation=str(v.secondTranslation,30);d.secondAttribution=str(v.secondAttribution,1000);
 d.title=str(v.title,100)||'Sunday Service'; d.reference=str(v.reference,100);
 d.translation=str(v.translation,30); d.passage=str(v.passage,500000);
 d.theme=THEMES[v.theme]?v.theme:'midnight';d.font=FONTS[v.font]?v.font:'serif';d.bold=!!v.bold;d.italic=!!v.italic;
 d.fontSize=Math.max(52,Math.min(112,Number(v.fontSize)||88));d.wordsPerSlide=Math.max(20,Math.min(80,Number(v.wordsPerSlide)||45));
 d.brand=str(v.brand,80);d.accent=/^#[a-f0-9]{6}$/i.test(v.accent)?v.accent:'';
 // Background image: an id in the companion's image store (never the image itself) and how much the theme color fades it.
 const dim=Number(v.backgroundDim);d.backgroundAssetId=assetId(v.backgroundAssetId);d.backgroundDim=v.backgroundDim!=null&&Number.isFinite(dim)?Math.max(0,Math.min(80,Math.round(dim))):45;
 d.referenceSize=referenceSize(v.referenceSize);d.lowerReferenceSize=lowerReferenceSize(v.lowerReferenceSize);d.referenceColor=safeColor(v.referenceColor)||'';
 d.notes=(Array.isArray(v.notes)?v.notes:[]).slice(0,200).map((n,i)=>({
 id:str(n.id,100)||'word-'+i,word:str(n.word,200),original:str(n.original,200),transliteration:str(n.transliteration,200),
 strong:str(n.strong,20),meaning:str(n.meaning,30000),source:str(n.source,1000),color:safeColor(n.color),emphasis:safeEmphasis(n.emphasis),slideId:str(n.slideId,100),bold:!!n.bold,italic:!!n.italic
 // example-word was a demo study that older versions put in every new show; it is not the church's own work.
 })).filter(n=>n.word&&n.id!=='example-word');
 d.textSlides=(Array.isArray(v.textSlides)?v.textSlides:[]).slice(0,200).map(cleanTextSlide);d.slideOrder=(Array.isArray(v.slideOrder)?v.slideOrder:[]).filter(x=>typeof x==='string').slice(0,25000);d.bibleHistory=(Array.isArray(v.bibleHistory)?v.bibleHistory:[]).slice(-50).map(h=>{
 const saved=cleanDraft({schema:1,passage:str(h?.passage,500000),reference:h?.reference,translation:h?.translation,verseRange:h?.verseRange,bibleVerses:h?.bibleVerses,scriptureAttribution:h?.scriptureAttribution,scriptureSource:h?.scriptureSource,notes:Array.isArray(h?.notes)?h.notes.filter(n=>!n.slideId):[]});
 return {reference:saved.reference,translation:saved.translation,passage:saved.passage,verseRange:saved.verseRange,bibleVerses:saved.bibleVerses,scriptureAttribution:saved.scriptureAttribution,scriptureSource:saved.scriptureSource,notes:saved.notes};
});
 // Songs are snapshots copied into the show, so the show runs offline and never changes when the song library does.
 // A damaged song is an error for the whole show, so storage recovery can step in; it is never dropped silently.
 const songs=Array.isArray(v.songs)?v.songs:[];if(songs.length>SONG_LIMITS.songsPerShow)throw new Error('A show can hold up to '+SONG_LIMITS.songsPerShow+' songs.');
 const entryIds=new Set();
 d.songs=songs.map((entry,i)=>{const entryId=str(entry?.entryId,100)||'song-entry-'+i;if(entryIds.has(entryId))throw new Error('Song entries in a show must be unique.');entryIds.add(entryId);try{return {entryId,song:cleanSong(entry?.song)};}catch(err){throw new Error('A song in this show could not be read: '+err.message);}});
 const expanded=d.songs.reduce((n,s)=>{const x=expandedSize(s.song);return {slides:n.slides+x.slides,chars:n.chars+x.chars};},{slides:0,chars:0});
 if(expanded.slides>SONG_LIMITS.expandedSlidesPerShow)throw new Error('The songs in this show expand to '+expanded.slides+' slides; a show supports up to '+SONG_LIMITS.expandedSlidesPerShow+'. Put some songs in another scene.');
 if(expanded.chars>SONG_LIMITS.expandedTextPerShow)throw new Error('The songs in this show expand to '+expanded.chars+' characters; a show supports up to '+SONG_LIMITS.expandedTextPerShow+'. Put some songs in another scene.');
 const songText=d.songs.reduce((n,s)=>n+songTextLength(s.song),0);if(songText>SONG_LIMITS.textPerShow)throw new Error('The songs in this show have '+songText+' characters of lyrics; a show supports up to '+SONG_LIMITS.textPerShow+'.');
 // Fit to screen is on unless a show turned it off: the church uses it for every service.
 d.fit=v.fit!==false;d.fitPadding=fitPadding(v.fitPadding);
 d.includePassage=v.includePassage!==false;d.previewId=str(v.previewId,120);d.selectedNoteId=str(v.selectedNoteId,100);return d;
}
export const assetId=v=>typeof v==='string'&&/^[a-f0-9]{16}$/.test(v)?v:'';
export function paginate(text,words=45,chars=630){
 const tokens=text.match(/\S+\s*|\s+/gu)||[];const pages=[];let page='',count=0;
 for(let token of tokens){
  while(token.length>chars){if(page.trim()){pages.push(page.trim());page='';count=0;} pages.push(token.slice(0,chars));token=token.slice(chars);}
  if((count>=words||page.length+token.length>chars)&&page.trim()){pages.push(page.trim());page='';count=0;}
  page+=token;if(token.trim())count++;
 }
 if(page.trim())pages.push(page.trim());return pages;
}
// Blank lines (empty or whitespace-only, LF or CRLF) mark explicit slide breaks in typed or pasted text.
// A single line break stays on the same slide, and each section still splits by length to fit.
export function paginateSections(text,words=45,chars=630){
 return String(text).replace(/\r\n?/g,'\n').split(/\n[^\S\n]*\n\s*/).flatMap(section=>paginate(section,words,chars));
}
export function matchRegex(word){
 const escaped=word.replace(/[$.*+?^{}()|[\]\\]/g,'\\$&');
 return new RegExp('(^|[^\\p{L}\\p{N}\\p{M}])('+escaped+')(?=$|[^\\p{L}\\p{N}\\p{M}])','giu');
}
export function occurrences(text,word){if(!word.trim())return 0;return [...text.matchAll(matchRegex(word.trim()))].length;}
/** @returns {WL.Slide[]} */
export function makeDeck(d){
 const excluded=new Set(d.excludedSlides||[]);
 const verses=d.includePassage===false?[]:cleanBibleVerses(d.bibleVerses).filter(v=>!excluded.has('passage-'+v.bookId+'-'+v.chapter+'-'+v.verse));
 const passage=(d.bibleVerses||[]).length?verses.map(v=>v.text).join('\n'):d.passage;
 const pages=d.includePassage===false?[]:(d.bibleVerses||[]).length?paginate(passage,d.wordsPerSlide):paginateSections(passage,d.wordsPerSlide);
 // The second version goes with one verse per slide only: flowing text has no verse boundaries to line it up with.
 /** @type {Map<string,string>} */
 const second=new Map(cleanBibleVerses(d.secondVerses).map(v=>[v.bookId+'-'+v.chapter+'-'+v.verse,v.text]));
 const secondFor=v=>second.has(v.bookId+'-'+v.chapter+'-'+v.verse)?{second:{text:second.get(v.bookId+'-'+v.chapter+'-'+v.verse),translation:d.secondTranslation}}:{};
 /** @type {WL.Slide[]} */
 const slides=verses.length&&d.passageLayout!=='flow'?verses.map((v,i)=>({id:'passage-'+v.bookId+'-'+v.chapter+'-'+v.verse,type:'passage',text:v.text,reference:v.reference,translation:d.translation,versePoint:{bookId:v.bookId,chapter:v.chapter,verse:v.verse},page:i+1,pages:verses.length,title:v.reference,...secondFor(v)})):pages.map((text,i)=>({id:'passage-'+i,type:'passage',text,reference:d.reference,translation:d.translation,page:i+1,pages:pages.length,title:pages.length>1?'Passage '+(i+1):'Passage'}));
 for(const n of d.includePassage===false?[]:d.notes){
  if(n.slideId)continue;
  if(![n.meaning,n.original,n.transliteration,n.strong].some(v=>typeof v==='string'&&v.trim()))continue;
  const verseContext=verses.find(v=>occurrences(v.text,n.word));
  const contexts=paginate(verseContext?.text||d.passage,30,400);
  const context=contexts.find(t=>occurrences(t,n.word))||contexts[0]||'';
  const meaningPages=paginate(n.meaning,45,420);if(!meaningPages.length)meaningPages.push('');
  meaningPages.forEach((meaning,i)=>slides.push({
   id:'study-'+n.id+'-'+i,type:'study',text:context,reference:verseContext?.reference||d.reference,translation:d.translation,
   note:{...n,meaning},page:i+1,pages:meaningPages.length,title:n.word+(meaningPages.length>1?' '+(i+1):'')
  }));
 }
 for(const raw of d.textSlides||[]){const s=cleanTextSlide(raw);const chunks=paginateSections(s.body,120,1000);if(!chunks.length)chunks.push('');const rawTitle=s.heading||s.name||s.footer||(s.markdown?stripMarkdown(chunks[0],{bullet:'',join:' '}).slice(0,80):'')||(s.image?'Picture':'Untitled slide');chunks.forEach((text,i)=>slides.push({id:'text-'+s.id+(i?'-page-'+i:''),sourceId:s.id,type:'text',text,title:rawTitle,heading:s.heading,subtitle:s.subtitle,reference:s.footer,translation:'',format:{...s},page:i+1,pages:chunks.length}));}
 // Song slides are text slides that follow the show's Design, fitted to the screen, with the song credit.
 for(const {entryId,song} of d.songs||[]){
  const credit=songCredit(song);
  const removed=(position,page)=>excluded.has('song-'+entryId+'-'+position+'-'+page);
  for(const page of songSlides(song,entryId,settings(),removed)){
   const footer=settings().songFooter?song.title+' · '+page.section+(page.pages>1?' ('+(page.page+1)+'/'+page.pages+')':''):'';
   slides.push({id:songSlideId(entryId,page.position,page.page),type:'text',song:{entryId,...(/^wl-/.test(song.id)?{songId:song.id}:{}),title:song.title,section:page.section,kind:page.kind,number:page.number,position:page.position,...(page.part?{part:page.part}:{})},text:page.text,title:song.title+' · '+page.section,heading:'',subtitle:'',reference:footer,translation:'',
    format:cleanTextSlide({id:'song-'+entryId,layout:'content',align:'center',body:'',footer,attribution:credit,bodySize:64,fit:true,fitPadding:d.fitPadding,bold:d.bold,italic:d.italic}),page:page.page+1,pages:page.pages});
  }
 }
 const ranks=new Map((d.slideOrder||[]).map((id,i)=>[id,i]));const key=s=>s.song?'song-'+s.song.entryId:s.sourceId?'text-'+s.sourceId:s.versePoint?s.id:s.note?'study-'+s.note.id:'bible';
 const visible=slides.filter(s=>!excluded.has(s.id)&&!excluded.has(key(s)));
 // A page can have its own position (moved in the deck) or follow its item (moved in the organizer).
 // A page with neither, such as a new continuation page, goes right after the last placed page of its item.
 const placed=s=>ranks.get(s.id)??ranks.get(key(s)),last=new Map();
 for(const s of visible){const r=placed(s);if(r!==undefined&&!(last.get(key(s))>=r))last.set(key(s),r);}
 const rank=s=>placed(s)??(last.has(key(s))?last.get(key(s))+.5:1e9);
 return visible.sort((a,b)=>rank(a)-rank(b));
}
// The studio asks for the deck many times per keystroke. Drafts are edited in place, so the cache
// is keyed on a streaming 64-bit hash of the deck's inputs (no giant JSON.stringify allocations)
// instead of object identity. Callers must treat the result as read-only; snapshot() keeps calling
// makeDeck so live decks never share objects with the cache.
const deckCache=new WeakMap(),songIds=new WeakMap();let nextSongId=0;
const songIdentity=song=>{if(!songIds.has(song))songIds.set(song,++nextSongId);return songIds.get(song);};
// Two independent 32-bit FNV-1a lanes give a 64-bit structural fingerprint with zero allocations.
const H={a:0,b:0};
function hashByte(x){
 H.a=Math.imul(H.a^(x&0xff),0x01000193);
 H.b=Math.imul(H.b^((x+0x9e)&0xff),0x01000193);
}
function hashStr(s){
 hashByte(4);
 for(let i=0,n=s.length;i<n;i++){
  const c=s.charCodeAt(i);
  H.a=Math.imul(H.a^(c&0xff),0x01000193);
  H.b=Math.imul(H.b^(c>>>8),0x01000193);
  H.a=Math.imul(H.a^(c>>>8),0x01000193);
  H.b=Math.imul(H.b^(c&0xff),0x01000193);
 }
 hashByte(0xff);
}
function hashNum(v){
 hashByte(3);
 if(!Number.isFinite(v)){hashByte(0xfe);return;}
 // Integer fast path covers nearly every Wordlight field (wordsPerSlide, fitPadding, chapter, verse, songIdentity).
 const n=v|0;
 if(n===v){
  H.a=Math.imul(H.a^(n&0xff),0x01000193);H.a=Math.imul(H.a^((n>>>8)&0xff),0x01000193);
  H.b=Math.imul(H.b^((n>>>16)&0xff),0x01000193);H.b=Math.imul(H.b^((n>>>24)&0xff),0x01000193);
 }else hashStr(String(v));
}
function hashAny(v){
 if(v===null||v===undefined){hashByte(1);return;}
 const t=typeof v;
 if(t==='boolean'){hashByte(v?21:20);return;}
 if(t==='number'){hashNum(v);return;}
 if(t==='string'){hashStr(v);return;}
 if(Array.isArray(v)){
  hashByte(5);hashNum(v.length);
  for(let i=0;i<v.length;i++)hashAny(v[i]);
  hashByte(0xfd);return;
 }
 if(t==='object'){
  hashByte(6);
  for(const k in v){if(Object.hasOwn(v,k)){hashStr(k);hashAny(v[k]);}}
  hashByte(0xfc);
 }
}
function deckFingerprint(d){
 H.a=0x811c9dc5;H.b=0x9e3779b9;
 hashAny(d.includePassage);hashAny(d.passageLayout);hashAny(d.wordsPerSlide);
 hashAny(d.translation);hashAny(d.reference);hashAny(d.passage);
 hashAny(d.bibleVerses);hashAny(d.secondVerses);hashAny(d.secondTranslation);
 hashAny(d.excludedSlides);hashAny(d.notes);hashAny(d.textSlides);hashAny(d.slideOrder);
 // Song snapshots are never edited in place except for the chosen arrangement, so key by identity + arrangement.
 const songs=d.songs;
 hashByte(5);hashNum(songs?songs.length:0);
 if(songs)for(let i=0;i<songs.length;i++){const s=songs[i];hashStr(String(s.entryId||''));hashStr(String(s.song?.arrangementId||''));hashNum(songIdentity(s.song));}
 hashByte(0xfd);
 hashAny(d.fitPadding);hashAny(d.bold);hashAny(d.italic);hashAny(settings());
 return (H.a>>>0).toString(36)+'-'+(H.b>>>0).toString(36);
}
/** @returns {WL.Slide[]} */
export function deckFor(d){
 const key=deckFingerprint(d);
 const hit=deckCache.get(d);if(hit&&hit.key===key)return hit.deck;
 const deck=makeDeck(d);deckCache.set(d,{key,deck});return deck;
}
/** @returns {WL.Standby} */
export function cleanStandby(v){
 const s=v&&typeof v==='object'?v:{};
 const id=typeof s.id==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(s.id.trim())?s.id.trim():'';
 const label=str(s.label,60),asset=assetId(s.assetId),obsScene=str(s.obsScene,120);
 return asset||obsScene||label?{id,label,assetId:asset,obsScene}:{id:'',label:'',assetId:'',obsScene:''};
}
const sameStandby=(a,b)=>{const x=cleanStandby(a),y=cleanStandby(b);return x.id===y.id&&x.label===y.label&&x.assetId===y.assetId&&x.obsScene===y.obsScene;};
// When each part of the screen last changed, kept beside the live object and never sent or saved. `updated` moves on
// with every change, so on its own it cannot tell a timer start from a new slide. A press made from an older copy of
// the screen is still good while the parts it touches have not changed since that copy. After a restart nothing is
// known about the parts, so all of them count as changed at `updated`, which is the strict answer.
const sameValue=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b);
/** @type {(a:WL.LiveState,b:WL.LiveState)=>boolean} */
export const sameDeck=(a,b)=>a.slides.length===b.slides.length&&sameValue(a.slides,b.slides)&&(a.showId||'')===(b.showId||'')&&(a.sceneId||'')===(b.sceneId||'');
/** @type {Record<WL.LivePart,(a:WL.LiveState,b:WL.LiveState)=>boolean>} */
const SAME_PART={
 // What the audience reads: the slides, which one is up, and whether it is hidden or has its words cleared.
 screen:(a,b)=>a.index===b.index&&!!a.blank===!!b.blank&&!!a.blankBlack===!!b.blankBlack&&!!a.clearText===!!b.clearText&&sameDeck(a,b),
 look:(a,b)=>sameValue(a.style,b.style),
 timer:(a,b)=>sameValue(a.timer,b.timer),
 lowerThird:(a,b)=>sameValue(a.lowerThird,b.lowerThird),
 graphics:(a,b)=>sameValue(a.graphics,b.graphics),
 standby:(a,b)=>sameStandby(a.standby,b.standby)
};
const partTimes=new WeakMap();
const changedAt=(live,part)=>partTimes.get(live)?.[part]??Number(live?.updated||0);
export const screenChangedAt=live=>changedAt(live,'screen');
// Call for every new live screen, with the one it replaces, and the op that made it if there is one. A Hide counts as a change
// of the screen even when it was hidden already, so a Show pressed before it and only here now is refused.
/** @type {<T extends WL.LiveState>(prev:WL.LiveState,next:T,op?:WL.LiveOp|null)=>T} */
export function noteLive(prev,next,op=null){
 const hides=op?.blank===true||op?.clearText===true;
 if(next!==prev)partTimes.set(next,Object.fromEntries(Object.entries(SAME_PART).map(([part,same])=>[part,same(prev,next)&&!(hides&&part==='screen')?changedAt(prev,part):Number(next.updated||0)])));
 return next;
}
// Whether these parts are still as they were on the copy of the screen numbered `base`.
/**
 * @param {WL.LiveState} live
 * @param {any} base
 * @param {WL.LivePart[]} [parts]
 */
export function freshSince(live,base,parts=['screen']){
 return Number(base)<=Number(live?.updated||0)&&parts.every(part=>Number(base)>=changedAt(live,part));
}
// The parts a small change touches. Lit words belong to the slide they were lit on.
/**
 * @param {WL.LiveOp} op
 * @returns {WL.LivePart[]}
 */
export function liveOpParts(op){
 /** @type {WL.LivePart[]} */
 const parts=/** @type {const} */(['timer','lowerThird','graphics','standby']).filter(part=>op[part]!==undefined);
 if(op.highlights!==undefined)parts.push('look');
 if(op.highlights!==undefined||['index','blank','blankBlack','clearText'].some(key=>op[key]!==undefined))parts.push('screen');
 return parts;
}
// A Hide or Blackout is never refused, however old the screen it was pressed on. This makes it a change to the screen as
// it is now: only the hiding, with any other part nobody has touched since. A blackout stays black. Null means the
// change does not hide, so it can be refused. Clear words is taken late in the same way, on a screen that is showing. It
// never lifts a Hide or a Blackout.
/**
 * @param {WL.LiveState} live
 * @param {WL.LiveOp} op
 * @param {any} base
 * @returns {WL.LiveOp|null}
 */
export function lateHide(live,op,base){
 if(op&&op.clearText===true&&op.blank!==true&&op.blank!==false&&op.blankBlack!==true&&op.index===undefined&&op.slides===undefined)return live.blank?null:{clearText:true,updated:op.updated};
 if(op.index!==undefined||op.blank===false||(op.blank!==true&&op.blankBlack!==true))return null;
 /** @type {WL.LiveOp} */
 const hide={blank:true,blankBlack:op.blankBlack===true||!!(live.blank&&live.blankBlack),clearText:false};
 for(const part of /** @type {const} */(['timer','lowerThird','graphics','standby']))if(op[part]!==undefined&&freshSince(live,base,[part]))hide[part]=op[part];
 return hide;
}
// Applies a small live screen delta (next slide, hide/show, clearText, standby, timer, lower third, graphics, lit words)
// without cloning or resending the whole slide deck. Returns a new live object sharing unchanged slides.
/**
 * @param {WL.LiveState} live
 * @param {WL.LiveOp} op
 * @returns {WL.LiveState|null}
 */
export function applyLiveOp(live,op){
 if(!live||!Array.isArray(live.slides)||!op||typeof op!=='object')return null;
 const next={...live};
 if(op.index!==undefined){
  const idx=Number(op.index);
  if(!Number.isInteger(idx)||idx<0||(live.slides.length>0&&idx>=live.slides.length)||(live.slides.length===0&&idx!==0))return null;
  next.index=idx;
  // Moving to another slide brings the new slide's words back automatically unless explicitly cleared.
  if(op.clearText===undefined)next.clearText=false;
 }
 if(op.blank!==undefined)next.blank=!!op.blank;
 if(op.blankBlack!==undefined)next.blankBlack=!!op.blankBlack;
 else if(op.blank===false)next.blankBlack=false;
 if(op.clearText!==undefined)next.clearText=!!op.clearText;
 if(next.blank)next.clearText=false;
 if(op.standby!==undefined)next.standby=cleanStandby(op.standby);
 if(op.timer!==undefined)next.timer=op.timer;
 if(op.lowerThird!==undefined)next.lowerThird=op.lowerThird;
 if(op.graphics!==undefined)next.graphics=op.graphics;
 if(op.highlights!==undefined&&op.highlights&&typeof op.highlights==='object'&&live.style){
  next.style={...live.style,highlights:Array.isArray(op.highlights.highlights)?op.highlights.highlights:[],highlightWords:Array.isArray(op.highlights.highlightWords)?op.highlights.highlightWords:[]};
 }
 if(op.updated!==undefined&&Number.isFinite(Number(op.updated)))next.updated=Number(op.updated);
 return next;
}
// Builds a compact liveOp when two live snapshots share the exact same deck and core styling.
// Returns null if slides or non-highlight style fields changed (requiring a full live broadcast).
/**
 * @param {WL.LiveState} prev
 * @param {WL.LiveState} next
 * @returns {WL.LiveOp|null}
 */
export function diffLiveOp(prev,next){
 if(!prev||!next||prev.slides!==next.slides||prev.showTitle!==next.showTitle||prev.sceneName!==next.sceneName)return null;
 const sameStyle=prev.style===next.style;
 let highlights;
 if(!sameStyle){
  if(!prev.style||!next.style)return null;
  for(const k of Object.keys(next.style)){if(k!=='highlights'&&k!=='highlightWords'&&prev.style[k]!==next.style[k])return null;}
  for(const k of Object.keys(prev.style)){if(k!=='highlights'&&k!=='highlightWords'&&prev.style[k]!==next.style[k])return null;}
  highlights={highlights:next.style.highlights||[],highlightWords:next.style.highlightWords||[]};
 }
 /** @type {WL.LiveOp} */
 const op={base:Number(prev.updated||0),updated:Number(next.updated||Date.now())};
 if(next.index!==prev.index)op.index=next.index;
 if(next.blank!==prev.blank)op.blank=!!next.blank;
 if(!!next.blankBlack!==!!prev.blankBlack)op.blankBlack=!!next.blankBlack;
 if(!!next.clearText!==!!prev.clearText)op.clearText=!!next.clearText;
 if(!sameStandby(prev.standby,next.standby))op.standby=cleanStandby(next.standby);
 if(!sameValue(next.timer,prev.timer))op.timer=next.timer;
 if(!sameValue(next.lowerThird,prev.lowerThird))op.lowerThird=next.lowerThird;
 if(!sameValue(next.graphics,prev.graphics))op.graphics=next.graphics;
 if(highlights)op.highlights=highlights;
 return op;
}
/** @returns {WL.LiveState} */
export function snapshot(d,id=d.previewId){
 const slides=makeDeck(d);const index=Math.max(0,slides.findIndex(s=>s.id===id));
 return {schema:1,slides,index,blank:false,style:{scriptureAttribution:d.scriptureAttribution,secondAttribution:slides.some(s=>s.second)?d.secondAttribution:'',fit:!!d.fit,fitPadding:fitPadding(d.fitPadding),theme:d.theme,font:d.font,fontSize:d.fontSize,brand:d.brand,accent:d.accent,backgroundAssetId:assetId(d.backgroundAssetId),backgroundDim:d.backgroundDim??45,referenceSize:referenceSize(d.referenceSize),lowerReferenceSize:lowerReferenceSize(d.lowerReferenceSize),referenceColor:safeColor(d.referenceColor)||'',bold:!!d.bold,italic:!!d.italic,highlightWords:d.notes.map(n=>n.word),highlights:getHighlights(d)},updated:Date.now()};
}
/** @returns {v is WL.LiveState} */
export function validLive(v){
 return !!v&&v.schema===1&&Array.isArray(v.slides)&&v.slides.length<=25000&&
 Number.isInteger(v.index)&&v.index>=0&&(v.slides.length===0||v.index<v.slides.length)&&
 v.slides.every(s=>s&&typeof s.text==='string'&&['passage','study','text'].includes(s.type)&&
 (s.type!=='study'||s.note&&typeof s.note.word==='string'))&&v.style&&!!THEMES[v.style.theme];
}

export function safeColor(value){
 return typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value)?value.toLowerCase():'';
}
export function highlightPalette(d){
 const light=d.theme==='parchment'||d.theme==='alabaster';
 const colors=light?['#0284c7','#7c3aed','#db2777','#15803d','#0f766e','#c2410c']:['#38bdf8','#c084fc','#f472b6','#4ade80','#2dd4bf','#fb923c'];
 return colors.map((color,i)=>({color,name:['Sky','Violet','Rose','Green','Teal','Coral'][i]}));
}
export function getHighlights(d){
 const fallback=safeColor(d.accent)||(THEMES[d.theme]||THEMES.midnight).accent;
 return (d.notes||[]).filter(n=>typeof n.word==='string'&&n.word.trim()).map(n=>({word:n.word.trim(),color:safeColor(n.color)||fallback,emphasis:safeEmphasis(n.emphasis),slideId:str(n.slideId,100),bold:!!n.bold,italic:!!n.italic}));
}
export function nextHighlightColor(d){
 const used=new Set(getHighlights(d).map(h=>h.color));
 const palette=highlightPalette(d);
 return palette.find(h=>!used.has(h.color))?.color||palette[d.notes.length%palette.length].color;
}
export function highlightSegments(text,entries,fallback='#38bdf8'){
 const defaultColor=safeColor(fallback)||'#38bdf8';
 const highlights=(Array.isArray(entries)?entries:[]).map(h=>typeof h==='string'?{word:h,color:defaultColor}:h)
 .filter(h=>h&&typeof h.word==='string'&&h.word.trim())
 .map(h=>({word:h.word.trim(),color:safeColor(h.color)||defaultColor,emphasis:safeEmphasis(h.emphasis),bold:!!h.bold,italic:!!h.italic})).sort((a,b)=>b.word.length-a.word.length);
 let spans=[{text,color:''}];
 for(const h of highlights){
  const next=[];
  const pattern=matchRegex(h.word);
  for(const s of spans){
   if(s.color){next.push(s);continue;}
   let cursor=0;
   for(const m of s.text.matchAll(pattern)){
    const start=m.index+m[1].length;
    if(start>cursor)next.push({text:s.text.slice(cursor,start),color:''});
    next.push({text:m[2],color:h.color,emphasis:h.emphasis,bold:h.bold,italic:h.italic});cursor=start+m[2].length;
   }
   if(cursor<s.text.length)next.push({text:s.text.slice(cursor),color:''});
  }
  spans=next;
 }
 return spans;
}

export function safeEmphasis(v){return ['highlight','underline','text','outline','none'].includes(v)?v:'highlight';}
export function contrastInk(color){const hex=safeColor(color)||'#38bdf8';const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);const l=.2126*c[0]+.7152*c[1]+.0722*c[2];return (l+.05)/.05>=1.05/(l+.05)?'#000000':'#ffffff';}
const numberIn=(v,min,max,fallback)=>Math.max(min,Math.min(max,Number(v)||fallback));
export const TEXT_LAYOUTS=['title','content','quote','split','statement','list','image-left','image-right','announce'];
export const HEADER_STYLES=['plain','banner','pill','bar','underline'];
export const DISPLAY_STYLES=['standard','display','condensed','caps'];
export const VALIGN_STYLES=['top','center','bottom'];
export const SHADOW_STYLES=['none','soft','strong','outline'];
export const SCRIM_STYLES=['none','card','gradient-bottom','gradient-full'];
export const SLIDE_PRESETS=[
 {id:'sermon-point',name:'Sermon point',patch:{layout:'content',headerStyle:'bar',display:'standard',align:'left',valign:'center',markdown:true,shadow:'soft',scrim:'none',headingSize:92,bodySize:56,headingBold:true}},
 {id:'announcement',name:'Announcement',patch:{layout:'announce',headerStyle:'banner',display:'caps',align:'center',valign:'center',markdown:true,shadow:'soft',scrim:'card',scrimOpacity:72,headingSize:96,bodySize:52,headingBold:true}},
 {id:'big-statement',name:'Big statement',patch:{layout:'statement',headerStyle:'pill',display:'display',align:'center',valign:'center',markdown:true,shadow:'soft',scrim:'none',headingSize:124,bodySize:58,headingBold:true}},
 {id:'quote-card',name:'Quote',patch:{layout:'quote',headerStyle:'underline',display:'standard',align:'center',valign:'center',markdown:true,shadow:'soft',scrim:'card',scrimOpacity:55,headingSize:76,bodySize:62,italic:true}},
 {id:'checklist',name:'Checklist / steps',patch:{layout:'list',headerStyle:'pill',display:'standard',align:'left',valign:'top',markdown:true,shadow:'none',scrim:'none',headingSize:82,bodySize:52,headingBold:true}},
 {id:'photo-scrim',name:'Photo + caption',patch:{layout:'announce',headerStyle:'pill',display:'display',align:'left',valign:'bottom',markdown:true,shadow:'strong',scrim:'gradient-bottom',scrimOpacity:82,headingSize:88,bodySize:48}},
 {id:'split-spotlight',name:'Split spotlight',patch:{layout:'split',headerStyle:'bar',display:'standard',align:'left',valign:'center',markdown:true,shadow:'none',scrim:'none',headingSize:86,bodySize:52}}
];
const optNumberIn=(v,min,max)=>v===''||v==null||!Number.isFinite(Number(v))?null:Math.round(Math.max(min,Math.min(max,Number(v)))*100)/100;
const optIntIn=(v,min,max,fallback)=>v===''||v==null||!Number.isFinite(Number(v))?fallback:Math.round(Math.max(min,Math.min(max,Number(v))));
// A text slide can hold a picture from the image store (image), shown whole (contain) or filling the screen (cover),
// with any text on top. name is the picture's file name, for lists and the stage display.
export function cleanTextSlide(s={},i=0){
 return {
  id:str(s.id,100)||'slide-'+i,
  image:assetId(s.image),imageFit:s.imageFit==='cover'?'cover':'contain',name:str(s.name,100),
  kicker:str(s.kicker,120),heading:str(s.heading,400),subtitle:str(s.subtitle,600),body:str(s.body,30000),
  footer:str(s.footer,150),attribution:str(s.attribution,1000),
  layout:TEXT_LAYOUTS.includes(s.layout)?s.layout:'content',
  headerStyle:HEADER_STYLES.includes(s.headerStyle)?s.headerStyle:'plain',
  headerColor:safeColor(s.headerColor),
  display:DISPLAY_STYLES.includes(s.display)?s.display:'standard',
  align:['left','center','right'].includes(s.align)?s.align:'left',
  valign:VALIGN_STYLES.includes(s.valign)?s.valign:'center',
  headingSize:numberIn(s.headingSize,36,160,96),subtitleSize:numberIn(s.subtitleSize,24,90,42),bodySize:numberIn(s.bodySize,28,112,56),
  lineHeight:optNumberIn(s.lineHeight,1.0,2.0),tracking:optNumberIn(s.tracking,-0.02,0.18),
  bold:!!s.bold,italic:!!s.italic,bullets:!!s.bullets,markdown:s.markdown===true,
  headingColor:safeColor(s.headingColor),subtitleColor:safeColor(s.subtitleColor),bodyColor:safeColor(s.bodyColor),
  accent:safeColor(s.accent),background:safeColor(s.background),
  shadow:SHADOW_STYLES.includes(s.shadow)?s.shadow:'none',
  scrim:SCRIM_STYLES.includes(s.scrim)?s.scrim:'none',scrimColor:safeColor(s.scrimColor),scrimOpacity:optIntIn(s.scrimOpacity,0,100,60),
  preset:str(s.preset,40),
  theme:THEMES[s.theme]?s.theme:'',font:FONTS[s.font]?s.font:'',
  headingFont:FONTS[s.headingFont]?s.headingFont:'',subtitleFont:FONTS[s.subtitleFont]?s.subtitleFont:'',
  headingBold:s.headingBold!==false,headingItalic:!!s.headingItalic,
  subtitleBold:!!s.subtitleBold,subtitleItalic:!!s.subtitleItalic,
  fit:s.fit!==false,fitPadding:fitPadding(s.fitPadding)
 };
}
// Inset in canvas pixels kept clear around fitted text. Saved designs without it use the default.
export const FIT_PADDING={min:0,max:240,default:64};
export function fitPadding(v){return v===''||v==null||!Number.isFinite(Number(v))?FIT_PADDING.default:Math.round(Math.max(FIT_PADDING.min,Math.min(FIT_PADDING.max,Number(v))));}
