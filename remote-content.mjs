// Phone remote content: everything the phone asks for runs here on the laptop. The phone sends a typed reference or a
// song id; this file finds the text and builds the screen, so the phone only ever receives short summaries.
// Bibles work as in the studio: an installed Bible first, then NKJV through the API.Bible key or bolls.life, then the
// public online sources. A failed lookup is reported; another version is never used instead. Versions from the AO
// catalogue ("ao:BSB") are read online from bible.helloao.org one chapter at a time, as in the studio.
import {cleanDraft,snapshot,cleanTextSlide,getHighlights,nextHighlightColor} from './dist/core.mjs';
import {songSlides,matchedSlide,songSlideId} from './dist/songs.mjs';
import {applyBiblePassage,activeShow} from './dist/library.mjs';
import {BIBLE_BOOKS,parseReference,filterSelectedVerses} from './dist/reference.mjs';
import {VERSE_COUNTS} from './dist/versification.mjs';
import {TRANSLATIONS,adjacentVerse,adjacentByChapter} from './dist/scripture.mjs';
import {lookupYoruba} from './dist/yoruba.mjs';
import {bollsPassage,bollsChapter} from './dist/bolls.mjs';
import {readLimitedJSON} from './dist/readlimit.mjs';
import {AO_KEY,aoChapter,lookupAO} from './dist/versions.mjs';

const VERSION_NAMES={kjv:'King James Version',web:'World English Bible',asv:'American Standard Version',bbe:'Bible in Basic English',darby:'Darby Bible','oeb-us':'Open English Bible (US)',oycb:'Yoruba Contemporary Bible',nkjv:'New King James Version'};
const ONLINE_TIMEOUT_MS=12000,CHAPTERS_KEPT=60;
const fail=(status,message)=>Object.assign(new Error(message),{status});

// Books, chapters and verse counts for the phone's picker. Sent once after sign-in.
export function bibleBooks(){return BIBLE_BOOKS.map(b=>({id:b.id,name:b.english,verses:VERSE_COUNTS[b.id]||[]}));}

// A phone keyboard hides the colon, so "John 3 16" and "1 Cor 13 4 7" are read as "John 3:16" and "1 Cor 13:4-7".
// With a verse on screen, "17" and "14-16" mean that chapter, and "4:2" or "4 2" mean that book.
export function phoneReference(input,onScreen=null){
 let text=String(input??'').trim().replace(/\s+/g,' ');
 if(text.length>100)throw fail(400,'That reference is too long.');
 const numbers=text.match(/^(\d+(?:-\d+)?(?:,\s*\d+(?:-\d+)?)*)$/);
 const colonNums=text.match(/^(\d+)[:; ](\d+(?:-\d+)?(?:,\s*\d+(?:-\d+)?)*)$/);
 if(numbers||colonNums){
  if(!onScreen)throw fail(400,'Add the book name, such as John 3:16.');
  text=colonNums?onScreen.bookId+' '+colonNums[1]+':'+colonNums[2]:onScreen.bookId+' '+onScreen.chapter+':'+numbers[1];
 }
 const spaced=text.match(/^(.*[^\d\s]\s*\d+) (\d+(?:-\d+)?(?:,\s*\d+(?:-\d+)?)*)(?: (\d+))?$/);
 if(spaced)text=spaced[1]+':'+spaced[2]+(spaced[3]?'-'+spaced[3]:'');
 return parseReference(text);
}

export function createBibleLookup({bibles,apiBible,search=null,request=fetch}){
 const chapters=new Map();
 function keep(key,value){chapters.delete(key);chapters.set(key,value);while(chapters.size>CHAPTERS_KEPT)chapters.delete(chapters.keys().next().value);return value;}
 async function online(url){
  if(chapters.has(url))return keep(url,chapters.get(url));
  let response;
  try{response=await request(url,{signal:AbortSignal.timeout(ONLINE_TIMEOUT_MS)});}
  catch{throw fail(502,'This version needs the internet and the laptop could not reach it. Use an installed version.');}
  if(response.status===429)throw fail(429,'Bible lookup is busy. Wait a moment and try again.');
  if(!response.ok)throw fail(response.status===404?404:502,'Could not load the passage. Check the reference.');
  const data=await readLimitedJSON(response,2e6,'The passage');
  if(data.error)throw fail(404,String(data.error));
  return keep(url,data);
 }
 const nkjvKey=async()=>!!(await apiBible.status()).ready;
 // The paths the shared verse-stepping code asks for.
 async function get(path){
  const installed=path.match(/^\/local\/([a-z-]+)\/([A-Z0-9]{3})\/(\d+)$/);
  if(installed)return bibles.passage(installed[1],{bookId:installed[2],chapter:Number(installed[3])});
  const nkjv=path.match(/^\/nkjv\/([A-Z0-9]{3})\/(\d+)$/);
  if(nkjv){
   const chapter=Number(nkjv[2]);
   return await nkjvKey()?apiBible.passage({bookId:nkjv[1],chapter,verse:null,endChapter:chapter,endVerse:null}):bollsChapter(nkjv[1],chapter);
  }
  const ao=path.match(/^\/ao\/([A-Za-z0-9_-]{2,40})\/([A-Z0-9]{3})\/(\d+)$/);
  if(ao){
   const chapter=Number(ao[3]);
   return {verses:aoChapter(await online('https://bible.helloao.org/api/'+ao[1]+'/'+ao[2]+'/'+chapter+'.simple.json'),ao[2],chapter)};
  }
  const yoruba=path.match(/^\/yoruba\/([A-Z0-9]{3})\/(\d+)$/);
  return online(yoruba?'https://bible.helloao.org/api/yor_bib/'+yoruba[1]+'/'+yoruba[2]+'.simple.json':'https://bible-api.com'+path);
 }
 async function lookup(version,p){
  const range={bookId:p.book.id,chapter:p.chapter,verse:p.verse,endChapter:p.endChapter,endVerse:p.endVerse,...(p.verses?{verses:p.verses}:{})};
  if(AO_KEY.test(version))return lookupAO(version,p.reference,get);
  if(await bibles.installed(version))return bibles.passage(version,range);
  if(version==='nkjv')return await nkjvKey()?apiBible.passage(range):bollsPassage(p);
  if(version==='oycb')return lookupYoruba(p.reference,get);
  const fetchRef=p.verses?p.book.english+' '+p.chapter+':'+p.verse+(p.endVerse>p.verse?'-'+p.endVerse:''):p.reference;
  const data=await online('https://bible-api.com/'+encodeURIComponent(fetchRef)+'?translation='+version+'&single_chapter_book_matching=indifferent');
  if(p.verses&&Array.isArray(data?.verses))return {...data,verses:filterSelectedVerses(data.verses,p,version.toUpperCase())};
  return data;
 }
 return {
  // Versions pinned in the studio come first, in their order, then the rest with those installed on the laptop first:
  // they need no internet and answer at once. Each version is listed once.
  async versions(pinned=[]){
   const installed=new Set((await bibles.list()).filter(b=>b.installed).map(b=>b.id)),nkjvReady=await nkjvKey();
   const offline=id=>installed.has(id)||(id==='nkjv'&&nkjvReady);
   const first=[],listed=new Set();
   for(const p of Array.isArray(pinned)?pinned.slice(0,12):[]){
    const key=typeof p?.key==='string'?p.key:'';
    if(listed.has(key)||!(TRANSLATIONS.includes(key)||AO_KEY.test(key)))continue;
    listed.add(key);
    const label=typeof p.label==='string'&&p.label.trim()?p.label.trim().slice(0,20):key.replace(/^ao:/,'').toUpperCase();
    const name=typeof p.name==='string'&&p.name.trim()?p.name.trim().slice(0,120):VERSION_NAMES[key]||label;
    first.push({id:key,label,name,installed:TRANSLATIONS.includes(key)&&offline(key),pinned:true});
   }
   const rest=TRANSLATIONS.filter(id=>!listed.has(id)).map(id=>({id,label:id.toUpperCase(),name:VERSION_NAMES[id],installed:offline(id),pinned:false}));
   return [...first,...rest.sort((a,b)=>b.installed-a.installed)];
  },
  async passage(version,p){
   if(!TRANSLATIONS.includes(version)&&!AO_KEY.test(version))throw fail(400,'Choose a Bible version.');
   const data=await lookup(version,p);
   if(!Array.isArray(data?.verses)||!data.verses.length)throw fail(404,'No passage found.');
   return {...data,reference:p.reference,text:data.verses.map(v=>v.text).join('\n')};
  },
  // Verses that contain the typed words, from the Bibles installed on the laptop.
  async search(query){
   if(!search)return {results:[],searched:[]};
   return search.search(query);
  },
  // The verse before or after a point, or null at either end of the Bible.
  async adjacent(version,point,delta){
   const range={translation:version,start:point,end:point};
   if(AO_KEY.test(version))return adjacentByChapter(range,delta,get,'/ao/'+version.slice(3));
   if(await bibles.installed(version))return adjacentByChapter(range,delta,get,'/local/'+version);
   return adjacentVerse(range,delta,get);
  }
 };
}
// The version key of a slide on screen, when the phone can look up its neighbours. AO ids keep their capitals
// ("ao:BSB"): the online source needs them as written.
export function slideVersion(live,slide){
 const raw=live?.bibleVersion||String(slide?.translation||''),key=AO_KEY.test(raw)?raw:raw.toLowerCase();
 return TRANSLATIONS.includes(key)||AO_KEY.test(key)?key:'';
}

// ---- Building screens. New content keeps the look of what is on screen now, so it matches the service. ----
function draftWithLook(live,fields){
 const s=live?.style||{};
 return cleanDraft({schema:1,passage:'',reference:'',translation:'',includePassage:false,theme:s.theme,font:s.font,fontSize:s.fontSize,bold:s.bold,italic:s.italic,brand:s.brand,accent:s.accent,fit:s.fit,fitPadding:s.fitPadding,backgroundAssetId:s.backgroundAssetId,backgroundDim:s.backgroundDim,referenceSize:s.referenceSize,lowerReferenceSize:s.lowerReferenceSize,referenceColor:s.referenceColor,...fields});
}
// The studio's words, in the colours of the look on screen. Formatting set for one text slide stays with that slide.
const wordsFor=(style,notes,everySlide=false)=>getHighlights({notes,accent:style.accent,theme:style.theme}).filter(h=>everySlide||!h.slideId);
const withWords=(style,highlights)=>({...style,highlights,highlightWords:highlights.map(h=>h.word)});
// Words highlighted in the studio stay highlighted on a verse from the phone. They go on the look, not the draft, so
// no word-study slides join the verse.
export function bibleScreen(live,data,version,notes=[]){
 const draft=draftWithLook(live,{title:data.reference});
 applyBiblePassage(draft,data,version);
 const screen=snapshot(draft);
 return {...screen,style:withWords(screen.style,wordsFor(screen.style,notes)),bibleVersion:version,showTitle:data.reference};
}
// A word changed in the studio shows at once when the screen has that item, or a verse from the phone. Moving to another
// item or show changes only the preview. Returns the same live object when the screen stays as it is.
export function wordsOnLive(live,before,after){
 const was=activeShow(before),show=activeShow(after),sameItem=live.showId===show.id&&live.sceneId===show.activeSceneId;
 if(was.id!==show.id||was.activeSceneId!==show.activeSceneId||!(sameItem||live.bibleVersion))return live;
 const highlights=wordsFor(live.style,show.draft.notes,sameItem);
 if(JSON.stringify(highlights)===JSON.stringify(wordsFor(live.style,was.draft.notes,sameItem)))return live;
 return {...live,style:withWords(live.style,highlights),updated:Math.max(Date.now(),Number(live.updated||0)+1)};
}
// A tap on the phone lights up a word on the screen showing now, or clears it. It stays with the screen, not the saved show.
export function toggleWord(live,word){
 const style=live.style,list=style.highlights||[],same=h=>h.word.toLowerCase()===word.toLowerCase();
 if(list.some(same))return {...live,style:withWords(style,list.filter(h=>!same(h)))};
 const look={accent:style.accent,theme:style.theme},color=nextHighlightColor({...look,notes:list});
 return {...live,style:withWords(style,[...list,...getHighlights({...look,notes:[{word,color}]})])};
}
// Clears every word lit on the screen showing now, in one tap.
export function clearWords(live){return {...live,style:withWords(live.style||{},[])};}
export function songScreen(live,song,position,line=''){
 // A search match opens at the slide holding that line, however the song is split on screen.
 const entryId='phone',matched=matchedSlide(songSlides(song,entryId).filter(s=>s.position===position),line);
 const first=songSlideId(entryId,position,matched?.page||0);
 const screen=snapshot(draftWithLook(live,{title:song.title,songs:[{entryId,song}]}),first);
 if(!screen.slides.some(s=>s.id===first))throw fail(404,'That part of the song is no longer there.');
 return {...screen,showTitle:song.title};
}
// Text typed on the phone may use simple Markdown: **bold**, - bullets, > quotes and ## headings.
export function textScreen(live,heading,body){
 const slide=cleanTextSlide({id:'phone',heading,body,align:'center',fit:true,markdown:true});
 return {...snapshot(draftWithLook(live,{title:heading||'Text',textSlides:[slide]})),showTitle:heading||'Text'};
}
