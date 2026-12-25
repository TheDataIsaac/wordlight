// Songs: FreeShow show files to Wordlight song snapshots, and song slides in a show's deck.
// FreeShow keeps one song per .show file: a JSON array [id, show] (hand-made files may be the bare show).
// A section is a slide with a group label (Verse 1, Chorus...) plus its continuation slides listed in `children`.
// An arrangement is a layout: an ordered list of section ids where repeats are allowed. A layout entry can be
// disabled, or hide some continuation pages for that one occurrence; Wordlight plays them the same way.
// Nothing is silently dropped: content over the limits is refused with exact counts, and anything not carried
// over (media, non-text items, styling) is listed in `skipped`.
// textPerSong and textPerShow bound the total lyrics, so saves (25 MB) and the bridge (10 MB) stay well within limits.
// expanded* bound what arrangements expand to (repeats included), which is what the deck and the live screen carry.
import {phoneticWords,phoneticSqueeze} from './phonetic.mjs';
import {cleanSavedGraphics} from './saved-graphics.mjs';
export const SONG_LIMITS={songsPerShow:60,sections:200,pagesPerSection:60,arrangements:20,arrangementLength:400,textLength:20000,textPerSong:200000,textPerShow:1500000,
 titleLength:300,metaLength:2000,expandedSlidesPerSong:1000,expandedTextPerSong:300000,expandedSlidesPerShow:3000,expandedTextPerShow:2000000};
const str=(v,max=500)=>typeof v==='string'?v.slice(0,max):'';
export const SECTION_KINDS=['verse','chorus','pre-chorus','bridge','intro','outro','tag','vamp','spoken','interlude','ending'];
const SECTION_ALIASES={prechorus:'pre-chorus',egbe:'chorus',refrain:'chorus',ese:'verse',afikun:'ending',ipari:'ending'};
export function sectionKind(label){
 const word=String(label||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s*\d+\s*$/,'').trim().replace(/\s+/g,'-');
 return SECTION_KINDS.includes(word)?word:SECTION_ALIASES[word]||'other';
}
export function sectionNumber(label){const m=String(label||'').match(/(\d+)\s*$/);return m?Number(m[1]):null;}
const over=(what,count,limit)=>{if(count>limit)throw new Error('This song has '+count+' '+what+'; Wordlight supports up to '+limit+'. Nothing was imported.');};
// Text of one FreeShow slide: every run of every line kept exactly, lines joined by line breaks, and text items
// (for example one per language) kept in their original order on separate lines. A slide with no text is a blank cue.
function slideText(slide){
 return (Array.isArray(slide?.items)?slide.items:[]).filter(it=>!it.type||it.type==='text')
  .map(it=>(Array.isArray(it.lines)?it.lines:[]).map(line=>(Array.isArray(line.text)?line.text:[]).map(run=>typeof run?.value==='string'?run.value:'').join('')).join('\n'))
  .filter(t=>t.trim()).join('\n');
}
export function freeShowToSong(raw,{categoryName=''}={}){
 const envelope=Array.isArray(raw)&&raw.length===2&&typeof raw[0]==='string';
 const id=envelope?raw[0]:str(raw?.id,100),show=envelope?raw[1]:raw;
 if(!show||typeof show!=='object'||Array.isArray(show)||!show.slides||typeof show.slides!=='object')throw new Error('This is not a FreeShow show.');
 const slides=show.slides,skipped=[];
 const childIds=new Set(Object.values(slides).flatMap(s=>Array.isArray(s?.children)?s.children:[]));
 const sections=[];let nonText=0;
 for(const [slideId,slide] of Object.entries(slides)){
  if(childIds.has(slideId)||!slide||typeof slide!=='object')continue;
  const children=(Array.isArray(slide.children)?slide.children:[]).filter(c=>slides[c]);
  const pages=[slide,...children.map(c=>slides[c])];
  over('continuation slides in '+(slide.group||'one section'),pages.length,SONG_LIMITS.pagesPerSection);
  for(const p of pages)nonText+=(p.items||[]).filter(it=>it.type&&it.type!=='text').length;
  const texts=pages.map(slideText);
  for(const t of texts)over('characters on one slide',t.length,SONG_LIMITS.textLength);
  const label=str(slide.group,60)||'Slide';
  sections.push({id:str(slideId,100),label,kind:sectionKind(label),number:sectionNumber(label),slides:texts,childIds:children});
 }
 over('sections',sections.length,SONG_LIMITS.sections);
 if(nonText)skipped.push(nonText+' non-text item'+(nonText===1?'':'s')+' (images, video or other media on slides)');
 const known=new Map(sections.map(s=>[s.id,s]));let unknown=0;
 const layouts=Object.entries(show.layouts&&typeof show.layouts==='object'?show.layouts:{});
 over('arrangements',layouts.length,SONG_LIMITS.arrangements);
 const arrangements=layouts.map(([layoutId,layout])=>{
  const order=[],hidden={};
  for(const ref of Array.isArray(layout?.slides)?layout.slides:[]){
   if(!ref||ref.disabled)continue;
   const section=known.get(ref.id);if(!section){unknown++;continue;}
   // Continuation pages hidden for this occurrence only (FreeShow layout child overrides).
   const pages=section.childIds.map((c,i)=>ref.children?.[c]?.disabled?i+1:null).filter(i=>i!==null);
   if(pages.length)hidden[order.length]=pages;
   order.push(section.id);
  }
  over('entries in one arrangement',order.length,SONG_LIMITS.arrangementLength);
  return {id:str(layoutId,100),name:str(layout?.name,80)||'Default',order,hidden};
 }).filter(a=>a.order.length);
 if(unknown)skipped.push(unknown+' layout entr'+(unknown===1?'y points':'ies point')+' to slides that are not in the file');
 // A show without a usable layout plays its sections in file order.
 if(!arrangements.length)arrangements.push({id:'all',name:'All sections',order:sections.map(s=>s.id),hidden:{}});
 const active=arrangements.find(a=>a.id===show.settings?.activeLayout)?.id||arrangements[0].id;
 const media=show.media&&typeof show.media==='object'?Object.keys(show.media).length:0;if(media)skipped.push(media+' media file'+(media===1?'':'s'));
 skipped.push('FreeShow text styles, positions and backgrounds (Wordlight uses the show’s Design)');
 const m=show.meta||{},meta={};
 for(const [key,from] of [['title','title'],['author','author'],['artist','artist'],['composer','composer'],['copyright','copyright'],['ccli','CCLI'],['publisher','publisher'],['collection','collection'],['number','number'],['year','year'],['key','key']]){const v=String(m[from]??'').trim();if(v)meta[key]=v;}
 const title=String(show.name||'').trim()||meta.title||'Untitled song';
 return cleanSong({format:'wordlight-song',version:1,id:str(id,100)||str(show.name,100),title,meta,category:categoryName,
  source:{app:'freeshow',id:str(id,100),name:title,modified:Number(show.timestamps?.modified)||0},
  sections:sections.map(({childIds,...s})=>s),arrangements,arrangementId:active,skipped});
}
// Checks a saved or imported song snapshot. Invalid or over-limit data is refused, never trimmed.
export function cleanSong(v){
 if(!v||v.format!=='wordlight-song'||v.version!==1||!Array.isArray(v.sections)||!Array.isArray(v.arrangements))throw new Error('This is not a Wordlight song.');
 over('sections',v.sections.length,SONG_LIMITS.sections);over('arrangements',v.arrangements.length,SONG_LIMITS.arrangements);
 const seen=new Set();
 const sections=v.sections.map((s,i)=>{
  const id=str(s?.id,100);if(!id||seen.has(id))throw new Error('Song section IDs must be unique.');seen.add(id);
  if(!Array.isArray(s.slides)||!s.slides.length||s.slides.some(t=>typeof t!=='string'))throw new Error('A song section has no readable slides.');
  over('continuation slides in one section',s.slides.length,SONG_LIMITS.pagesPerSection);for(const t of s.slides)over('characters on one slide',t.length,SONG_LIMITS.textLength);
  const label=str(s.label,60)||'Slide';return {id,label,kind:sectionKind(label),number:sectionNumber(label),slides:[...s.slides]};
 });
 over('characters of lyrics',songTextLength({sections}),SONG_LIMITS.textPerSong);
 const byId=new Map(sections.map(s=>[s.id,s]));
 const arrangements=v.arrangements.map((a,i)=>{
  const order=Array.isArray(a?.order)?a.order:[];
  if(!order.length||order.some(x=>!byId.has(x)))throw new Error('A song arrangement refers to a missing section.');
  over('entries in one arrangement',order.length,SONG_LIMITS.arrangementLength);
  const hidden={};
  for(const [pos,pages] of Object.entries(a.hidden&&typeof a.hidden==='object'?a.hidden:{})){
   const n=Number(pos),section=byId.get(order[n]);
   if(!Number.isInteger(n)||!section||!Array.isArray(pages))continue;
   const valid=pages.filter(p=>Number.isInteger(p)&&p>0&&p<section.slides.length);if(valid.length)hidden[n]=[...new Set(valid)];
  }
  return {id:str(a.id,100)||'arrangement-'+i,name:str(a.name,80)||'Arrangement',order:[...order],hidden};
 });
 // Every arrangement must stay within the expanded limits, since any of them can be chosen and sent.
 for(const a of arrangements){const size=expandedSize({sections,arrangements:[a],arrangementId:a.id});over('slides when “'+a.name+'” is expanded',size.slides,SONG_LIMITS.expandedSlidesPerSong);over('characters when “'+a.name+'” is expanded',size.chars,SONG_LIMITS.expandedTextPerSong);}
 const meta={};
 for(const [k,x] of Object.entries(v.meta&&typeof v.meta==='object'?v.meta:{})){
  if(typeof x!=='string'||!x.trim())continue;
  if(k.length>30)throw new Error('A song detail has an unexpected name.');
  over('characters in “'+k+'”',x.length,SONG_LIMITS.metaLength);meta[k]=x;
 }
 const title=typeof v.title==='string'&&v.title.trim()?v.title:'Untitled song';over('characters in the title',title.length,SONG_LIMITS.titleLength);
 return {format:'wordlight-song',version:1,id:str(v.id,100)||'song',title,meta,category:str(v.category,200),
  source:{app:str(v.source?.app,30),id:str(v.source?.id,100),name:typeof v.source?.name==='string'&&v.source.name.length<=SONG_LIMITS.titleLength?v.source.name:title,modified:Number(v.source?.modified)||0},
  sections,arrangements,arrangementId:arrangements.some(a=>a.id===v.arrangementId)?v.arrangementId:arrangements[0].id,
  skipped:(Array.isArray(v.skipped)?v.skipped:[]).filter(x=>typeof x==='string').slice(0,20),edited:v.edited===true};
}
// Slides and characters the chosen arrangement expands to (repeats counted each time, hidden pages left out).
export function expandedSize(song){
 const a=song.arrangements.find(x=>x.id===song.arrangementId)||song.arrangements[0],byId=new Map(song.sections.map(s=>[s.id,s]));
 let slides=0,chars=0;
 a.order.forEach((id,position)=>{const s=byId.get(id),hidden=new Set(a.hidden?.[position]||[]);if(!s)return;s.slides.forEach((t,page)=>{if(!hidden.has(page)){slides++;chars+=t.length;}});});
 return {slides,chars};
}
export function songTextLength(song){return song.sections.reduce((n,s)=>n+s.slides.reduce((m,t)=>m+t.length,0),0);}
// The credit line shown on song slides: copyright and CCLI number as stored in the song, never looked up.
export function songCredit(song){return [song.meta.copyright,song.meta.ccli?'CCLI Song # '+song.meta.ccli:''].filter(Boolean).join(' · ');}
// Deck slides for one song in its chosen arrangement: each page of each section, in order, repeats included,
// minus pages hidden for that occurrence.
// Settings shared by the studio and the phone, kept by the companion. Song display settings change how songs look on
// screen and never touch the stored words, so changing one back restores the song exactly.
export const LINES_PER_SLIDE=[0,1,2,3,4,5,6,8];
export const QUICK_TEXT_TARGETS=['slide','ticker','stage'];
// Ready-made notices for the screen, ticker or stage. Placeholders like {plate} or {name} ask for a value before sending.
export const DEFAULT_QUICK_TEXTS=[
 {id:'welcome',label:'Welcome',heading:'Welcome to church',body:'We are glad you are worshipping with us today.',target:'slide'},
 {id:'phones',label:'Silence phones',heading:'',body:'Please place your phone on silent during the service.',target:'slide'},
 {id:'offering',label:'Offering',heading:'Tithes & Offering',body:'Give cheerfully as the Lord has blessed you.',target:'slide'},
 {id:'parking',label:'Car alert',heading:'Parking notice',body:'Will the owner of the vehicle blocking the exit please move it.',target:'slide'},
 {id:'car-plate',label:'Car plate',heading:'Parking notice',body:'Will the owner of car {plate} blocking the gate please see the ushers.',target:'ticker'},
 {id:'usher-call',label:'Call someone',heading:'',body:'{name}, please come to {place}.',target:'ticker'}
];
const BLANK_TOKEN=/\{([A-Za-z0-9 _-]{1,24})\}/g;
// Lists unique placeholder names inside a quick-text preset (e.g. ['plate'] or ['name', 'place']).
export function templateBlanks(item){
 const text=typeof item==='string'?item:[item?.heading||'',item?.body||''].join(' ');
 const found=[],seen=new Set();
 for(const m of String(text).matchAll(BLANK_TOKEN)){
  const name=m[1].trim();const key=name.toLowerCase();
  if(!name||seen.has(key))continue;
  seen.add(key);found.push(name);
  if(found.length>=6)break;
 }
 return found;
}
// Replaces {token} blanks with the values typed by the operator (case-insensitive token match).
export function fillTemplate(text,values={}){
 const lookup=new Map(Object.entries(values&&typeof values==='object'?values:{}).map(([k,v])=>[k.trim().toLowerCase(),String(v??'').trim()]));
 return String(text??'').replace(BLANK_TOKEN,(whole,raw)=>{
  const val=lookup.get(raw.trim().toLowerCase());
  return val!==undefined&&val!==''?val:whole;
 });
}
const copyQuickTexts=list=>list.map(item=>({...item}));
export const MAX_STANDBY_PRESETS=24;
export const DEFAULT_SETTINGS={linesPerSlide:0,hideRepeatMarks:true,allCaps:false,songFooter:true,resultClick:'preview',phoneTap:'select',checkFirst:true,searchFreeShow:true,searchReserve:true,secondVersion:'',fadeSlides:true,stageNextLines:2,
 projectorDisplay:'',quickTexts:copyQuickTexts(DEFAULT_QUICK_TEXTS),pinnedVersions:[],standbyPresets:[],savedGraphics:[],sundayOrder:[]};
// One Bible setting lives here too: a second version shown under each looked-up verse (for example Yoruba under NKJV).
export const SECOND_VERSIONS=['kjv','web','asv','bbe','darby','oeb-us','oycb','nkjv'];
export function cleanSettings(v){
 const s=v&&typeof v==='object'?v:{},flag=(key)=>typeof s[key]==='boolean'?s[key]:DEFAULT_SETTINGS[key],lines=Number(s.linesPerSlide);
 return {linesPerSlide:LINES_PER_SLIDE.includes(lines)?lines:0,hideRepeatMarks:flag('hideRepeatMarks'),allCaps:flag('allCaps'),songFooter:flag('songFooter'),
  resultClick:s.resultClick==='send'?'send':'preview',phoneTap:s.phoneTap==='send'?'send':'select',checkFirst:flag('checkFirst'),searchFreeShow:flag('searchFreeShow'),searchReserve:flag('searchReserve'),secondVersion:SECOND_VERSIONS.includes(s.secondVersion)?s.secondVersion:'',fadeSlides:flag('fadeSlides'),stageNextLines:[0,1,2].includes(Number(s.stageNextLines))?Number(s.stageNextLines):2,
  projectorDisplay:cleanProjectorDisplay(s.projectorDisplay),quickTexts:Array.isArray(s.quickTexts)?cleanQuickTexts(s.quickTexts):copyQuickTexts(DEFAULT_QUICK_TEXTS),pinnedVersions:cleanPinnedVersions(s.pinnedVersions),standbyPresets:cleanStandbyPresets(s.standbyPresets),savedGraphics:cleanSavedGraphics(s.savedGraphics),sundayOrder:cleanSundayOrder(s.sundayOrder)};
}
const trimmed=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
// The item names a new Sunday show starts with, in order. Empty means the item names of the show that is open.
function cleanSundayOrder(list){return (Array.isArray(list)?list:[]).map(name=>trimmed(name,80)).filter(Boolean).slice(0,60);}
function cleanStandbyPresets(list){
 const out=[],ids=new Set();
 for(const raw of Array.isArray(list)?list:[]){
  if(out.length>=MAX_STANDBY_PRESETS||!raw||typeof raw!=='object')continue;
  const name=trimmed(raw.name,60),assetId=typeof raw.assetId==='string'&&/^[a-f0-9]{16}$/.test(raw.assetId)?raw.assetId:'',obsScene=trimmed(raw.obsScene,120);
  if(!name||(!assetId&&!obsScene))continue;
  let id=trimmed(raw.id,40).replace(/[^A-Za-z0-9_-]/g,'');
  if(!id||ids.has(id))id='sb-'+(out.length+1);
  while(ids.has(id))id+='x';
  ids.add(id);out.push({id,name,assetId,obsScene});
 }
 return out;
}
// The screen the projector window opens on, by its display id. Anything unexpected means "let Wordlight choose".
function cleanProjectorDisplay(v){
 // Too long is refused, not cut: a shortened id would name a different screen.
 const id=typeof v==='string'?v.trim():'';
 return /^[A-Za-z0-9_.\-]{0,64}$/.test(id)?id:'';
}
// Up to 12 notices. One needs a button label and some words to show; a missing or repeated id gets a new one.
// An empty list stays empty, so the operator can clear the starter notices.
function cleanQuickTexts(list){
 const out=[],ids=new Set();
 for(const item of list){
  if(out.length>=12)break;
  if(!item||typeof item!=='object')continue;
  const label=trimmed(item.label,40),heading=trimmed(item.heading,120),body=trimmed(item.body,500);
  if(!label||!(heading||body))continue;
  let id=trimmed(item.id,32).replace(/[^A-Za-z0-9_-]/g,'');
  for(let n=out.length+1;!id||ids.has(id);n++)id='quick-'+n;
  const target=QUICK_TEXT_TARGETS.includes(item.target)?item.target:'slide';
  ids.add(id);out.push({id,label,heading,body,target});
 }
 return out;
}
// Bible versions pinned for quick switching in the studio and on the phone. key is a built-in id ("kjv") or an
// installed one ("ao:BSB"); anything else is dropped, and each version is pinned once.
function cleanPinnedVersions(list){
 if(!Array.isArray(list))return [];
 const out=[],keys=new Set();
 for(const item of list){
  if(out.length>=12)break;
  const key=typeof item?.key==='string'?item.key:'';
  if(!(/^ao:[A-Za-z0-9_-]{2,40}$/.test(key)||/^[a-z-]{2,10}$/.test(key))||keys.has(key))continue;
  keys.add(key);
  out.push({key,label:trimmed(item.label,20)||key.replace(/^ao:/,'').toUpperCase().slice(0,20),name:trimmed(item.name,120),credit:trimmed(item.credit,400)});
 }
 return out;
}
let current=cleanSettings();
export const settings=()=>current;
export function applySettings(v){current=cleanSettings(v);return current;}
// "(2x)", "x3", "[repeat]" or "2X" at the end of a line. "repeat" alone is a word, so it only counts in brackets.
const REPEAT_MARK=/(?:[([]\s*(?:x\s*\d+|\d+\s*x|repeat[^)\]]*|rpt|twice|thrice|\d+\s*times)\s*[)\]]|(?<=\s)(?:x\d+|\d+x))$/i;
const withoutRepeat=line=>{const clean=line.trimEnd().replace(REPEAT_MARK,'').trimEnd();return clean.trim()?clean:line;};
function shownText(text,display){
 let shown=display.hideRepeatMarks?text.split('\n').map(withoutRepeat).join('\n'):text;
 if(display.allCaps)shown=shown.toLocaleUpperCase();
 return shown;
}
// A blank line in the lyrics always starts a new slide. The chosen size is a limit: longer pages are cut to it, and
// shorter ones stay as typed. A blank cue stays where it is.
function reflow(pages,size){
 const out=[];
 for(const page of pages){
  if(!page.text.trim()){out.push(page);continue;}
  const lines=page.text.split('\n').filter(line=>line.trim());
  for(let i=0;i<lines.length;i+=size)out.push({text:lines.slice(i,i+size).join('\n'),page:page.page});
 }
 return out;
}
// One stored slide as it goes on screen: usually one slide, or several when Lines per slide cuts it.
export function shownPages(text,display=current){
 const page={text:shownText(text,display),page:0};
 return (display.linesPerSlide?reflow([page],display.linesPerSlide):[page]).map(p=>p.text);
}
// Slide ids carry the split. A page removed or moved at one split never points at different words at another.
export const songSlideId=(entryId,position,page,display=current)=>'song-'+entryId+'-'+position+'-'+page+(display.linesPerSlide?'-x'+display.linesPerSlide:'');
// A page removed from the deck stays out however the song is split. `removed` says so by its typed position and page.
// Lyrics added with no section names are one long verse, so each block between blank lines is also a numbered part.
// The number stays with the block when Settings cuts it into smaller slides. A blank cue belongs to the part before it.
export function songSlides(song,entryId,display=current,removed=()=>false){
 const arrangement=song.arrangements.find(a=>a.id===song.arrangementId)||song.arrangements[0],byId=new Map(song.sections.map(s=>[s.id,s]));
 const slides=[],untagged=arrangement.order.length===1;
 arrangement.order.forEach((sectionId,position)=>{
  const section=byId.get(sectionId),hidden=new Set(arrangement.hidden?.[position]||[]);if(!section)return;
  const pages=section.slides.map((text,page)=>({text:shownText(text,display),page})).filter(p=>!hidden.has(p.page)&&!(display.linesPerSlide&&removed(position,p.page)));
  const shown=display.linesPerSlide?reflow(pages,display.linesPerSlide):pages;
  const blocks=untagged?pages.filter(p=>p.text.trim()).map(p=>p.page):[];
  const partOf=page=>blocks.length>1?Math.max(1,blocks.filter(block=>block<=page).length):0;
  shown.forEach(({text,page},i)=>slides.push({entryId,position,page:i,pages:shown.length,sourcePage:page,part:partOf(page),section:section.label,kind:section.kind,number:section.number,text}));
 });
 return slides;
}
// Search over the song index (names only). Accent- and case-insensitive; exact matches first, then phonetic sound-alikes.
const ASCII_ONLY=/^[\x00-\x7f]*$/;
export const foldText=s=>{const v=String(s||'');return ASCII_ONLY.test(v)?v.replace(/['`]/g,'').toLowerCase():v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/['‘’ʼ`]/g,'').toLowerCase();};
// The same, for matching lyric lines: anything that is not a letter or a number separates words.
export const foldWords=s=>{const v=String(s||'');return ASCII_ONLY.test(v)?v.replace(/['`]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim():foldText(v).replace(/[^\p{L}\p{N}]+/gu,' ').trim();};
// A connected song catalog (song-catalog.mjs) is asked only once at least three letters are typed. Numbers and
// apostrophes do not count, and only the first 120 characters are sent: the catalog refuses anything else.
export const asksCatalog=q=>(foldWords(String(q??'').trim().slice(0,120)).match(/\p{L}/gu)||[]).length>=3;
export function searchSongs(index,{query='',category='',offset=0,limit=50}={}){
 const words=foldText(query).split(/\s+/).filter(Boolean);
 const pool=category?index.filter(s=>s.category===category):index;
 if(!words.length){
  return {total:pool.length,offset,items:pool.slice(offset,offset+Math.min(100,Math.max(1,limit))).map(({folded,...s})=>s)};
 }
 const exact=pool.filter(s=>words.every(w=>s.folded.includes(w)));
 const seen=new Set(exact.map(s=>s.id));
 const phWords=phoneticWords(foldWords(query)),phSq=phoneticSqueeze(foldWords(query));
 const heard=[];
 if(exact.length<20&&(phWords.length||phSq.length>=5)){
  for(const s of pool){
   if(seen.has(s.id))continue;
   const titleFolded=foldWords(s.name||s.folded||'');
   const phTitle=' '+phoneticWords(titleFolded).join(' ');
   const phTitleSq=phoneticSqueeze(titleFolded);
   if((phWords.length&&phWords.every(w=>phTitle.includes(' '+w)))||(phSq.length>=5&&phTitleSq.includes(phSq))){
    heard.push({...s,match:'heard'});
   }
  }
 }
 const hits=[...exact,...heard];
 return {total:hits.length,offset,items:hits.slice(offset,offset+Math.min(100,Math.max(1,limit))).map(({folded,...s})=>s)};
}
// Editing. Lyrics are plain text: a "[Section label]" line starts a section, a blank line starts a new slide in
// it, and a section with no lines is one blank cue. The arrangement is the section labels in order, comma
// separated, with repeats allowed ("Verse 1, Chorus, Verse 2, Chorus"). Edits change the show's copy only.
// A slide containing only "(blank)" is a blank cue, so blank slides inside a section survive editing.
const BLANK='(blank)';
// Imported songs can repeat a label ("Slide", "Verse"). The editor gives each section its own name, so the lyrics and
// the arrangement can both say which one they mean: the first keeps the label, the next becomes "Slide 2".
function editorLabels(song){
 const taken=new Set(song.sections.map(s=>s.label.toLowerCase())),seen=new Set(),names=new Map();
 for(const s of song.sections){
  let name=s.label;
  if(seen.has(s.label.toLowerCase())){
   for(let n=2;taken.has(name.toLowerCase());n++)name=s.label+' '+n;
   taken.add(name.toLowerCase());
  }
  seen.add(s.label.toLowerCase());names.set(s.id,name);
 }
 return names;
}
// A lyric line that looks like a label, such as [x2], is written with a backslash so it stays a lyric.
const LOOKS_LIKE_LABEL=/^\s*\[.+\]\s*$/;
const asLyric=text=>text.split('\n').map(line=>LOOKS_LIKE_LABEL.test(line)?'\\'+line:line).join('\n');
export function songToText(song){
 const names=editorLabels(song);
 return song.sections.map(s=>'['+names.get(s.id)+']\n'+s.slides.map(t=>t===''?BLANK:asLyric(t)).join('\n\n')).join('\n\n');
}
export function arrangementText(song,arrangementId=song.arrangementId){
 const names=editorLabels(song),a=song.arrangements.find(x=>x.id===arrangementId)||song.arrangements[0];
 return a.order.map(id=>names.get(id)).join(', ');
}
// Lyrics to sections, plus the labels in the order they were typed. Pasted lyrics with no labels are one verse, split
// at blank lines. A label typed again with the same words is a repeat; with other words it becomes the next number.
function readLyrics(text){
 const typed=[];let current=null,page=[];
 const open=label=>{current={label,slides:[]};typed.push(current);};
 const closePage=()=>{
  if(!current||!page.length)return;
  // Lyrics pasted under the "(blank)" of a new section replace it.
  const lines=page.length>1&&page[0].trim()===BLANK?page.slice(1):page,text=lines.join('\n');
  current.slides.push(text.trim()===BLANK?'':text);page=[];
 };
 for(const raw of String(text).replace(/\r\n?/g,'\n').split('\n')){
  const header=raw.trim().match(/^\[(.+)\]$/);
  if(header){closePage();open(header[1].trim().slice(0,60));continue;}
  // The same plain headings the song importer reads (Verse 1, Chorus, Pre-chorus 2, Bridge:, Ègbè/Egbe, Ẹsẹ/Ese), so a typed song
  // matches an imported one and the names never show on screen as lyrics.
  const foldedHead=raw.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  if(raw.trim().length<=60&&PLAIN_HEADING.test(foldedHead)){closePage();open(raw.trim().replace(/\s*:\s*$/,'').replace(/^./,c=>c.toUpperCase()));continue;}
  if(!raw.trim()){closePage();continue;}
  if(!current)open('Verse 1');
  // trimEnd, not /\s+$/: that pattern rescans every long run of spaces that is not at the end of the line.
  page.push(raw.trimEnd().replace(/^\\(?=\s*\[)/,''));
 }
 closePage();
 if(!typed.length)throw new Error('Add the lyrics, or at least one section such as [Verse 1].');
 const sections=[],order=[],byLabel=new Map();
 for(const s of typed){
  if(!s.slides.length)s.slides.push('');
  const same=byLabel.get(s.label.toLowerCase());
  if(same&&same.slides.join('\n\n')===s.slides.join('\n\n')){order.push(same.label);continue;}
  const base=s.label;for(let n=2;byLabel.has(s.label.toLowerCase());n++)s.label=base+' '+n;
  byLabel.set(s.label.toLowerCase(),s);sections.push(s);order.push(s.label);
 }
 return {sections,order};
}
export function parseSongText(text){return readLyrics(text).sections;}
// Returns an edited copy of the song. Sections keep their ids when their label is unchanged, so other saved
// arrangements stay valid; an arrangement that still uses a removed section is an error, not a silent change.
export function editSong(song,{title,meta={},lyrics,arrangement}){
 const {sections:parsed,order:typedOrder}=readLyrics(lyrics),names=editorLabels(song),byLabel=new Map(song.sections.map(s=>[names.get(s.id).toLowerCase(),s.id])),used=new Set();
 let n=0;const newId=()=>{let id;do id='s'+(++n);while(byLabel.has(id)||used.has(id)||song.sections.some(s=>s.id===id));return id;};
 const sections=parsed.map(s=>{const id=byLabel.get(s.label.toLowerCase())||newId();used.add(id);return {id,label:s.label,slides:s.slides};});
 const idFor=new Map(sections.map(s=>[s.label.toLowerCase(),s.id]));
 let labels=String(arrangement||'').split(',').map(x=>x.trim()).filter(Boolean);
 // An arrangement left as it was follows the lyrics: sections taken out leave it, and new ones go where they were typed.
 if(String(arrangement||'').trim()===arrangementText(song)){
  const known=label=>byLabel.has(label.toLowerCase());
  labels=labels.filter(label=>idFor.has(label.toLowerCase()));
  let at=-1;
  for(const label of typedOrder){
   if(!known(label)){labels.splice(at+1,0,label);at++;continue;}
   const next=labels.findIndex((x,i)=>i>at&&x.toLowerCase()===label.toLowerCase());
   if(next>=0)at=next;
  }
 }
 const order=labels.map(label=>{const id=idFor.get(label.toLowerCase());if(!id)throw new Error('The arrangement uses “'+label+'”, which is not a section label.');return id;});
 if(!order.length)throw new Error('List at least one section in the arrangement.');
 const current=song.arrangements.find(a=>a.id===song.arrangementId)||song.arrangements[0];
 const unchanged=current.order.length===order.length&&current.order.every((id,i)=>id===order[i]);
 const others=song.arrangements.filter(a=>a.id!==current.id).map(a=>{const missing=a.order.filter(id=>!used.has(id));if(missing.length)throw new Error('The arrangement “'+a.name+'” still uses '+missing.length+' removed section'+(missing.length===1?'':'s')+'. Keep those sections or remove that arrangement.');return a;});
 const kept=Object.fromEntries(Object.entries(meta).map(([k,v])=>[k,String(v||'').trim()]).filter(([,v])=>v));
 return cleanSong({...song,title:String(title||'').trim()||song.title,meta:{...Object.fromEntries(Object.entries(song.meta).filter(([k])=>!(k in meta))),...kept},
  sections,arrangements:[{...current,order,hidden:unchanged?current.hidden:{}},...others],arrangementId:current.id,edited:true});
}
// A line that is only a section name, as lyric sheets write them (including Yoruba Ègbè/Egbe and Ẹsẹ/Ese). Kept in step with HEADING_PATTERN in song-import.mjs.
const PLAIN_HEADING=/^(verse|chorus|bridge|pre-?chorus|refrain|tag|ending|intro|outro|interlude|instrumental|vamp|misc|coda|slide|egbe|ese)(?:\s*\d+)?\s*(?::\s*)?$/i;
export function newSong(title='New song'){
 return cleanSong({format:'wordlight-song',version:1,id:'native-'+(globalThis.crypto?.randomUUID?.()||Date.now()),title,meta:{},category:'',source:{app:'wordlight'},sections:[{id:'s1',label:'Verse 1',slides:['']}],arrangements:[{id:'main',name:'Default',order:['s1'],hidden:{}}],arrangementId:'main',skipped:[]});
}
// Quick capture: the operator types a line while it is sung and it goes straight to screen. Each line is its own
// verse, so the number keys can bring it back. The song is a draft until someone fluent has checked the words.
export function captureSong(line,day=new Date().toISOString().slice(0,10)){
 const text=String(line).trim();
 return cleanSong({format:'wordlight-song',version:1,id:'capture-'+(globalThis.crypto?.randomUUID?.()||Date.now()),title:text.split('\n')[0].slice(0,80)||'Captured song',meta:{status:'draft',origin:'Quick capture '+day},category:'',source:{app:'capture'},
  sections:[{id:'s1',label:'Verse 1',slides:[text]}],arrangements:[{id:'main',name:'Default',order:['s1'],hidden:{}}],arrangementId:'main',skipped:[]});
}
export function addCapturedLine(song,line){
 const n=song.sections.length+1,id='s'+n,main=song.arrangements[0];
 return cleanSong({...song,sections:[...song.sections,{id,label:'Verse '+n,slides:[String(line).trim()]}],arrangements:[{...main,order:[...main.order,id]}]});
}
// Pasted setlist lines to search text: numbers and bullets at the start are dropped, and blank lines ignored.
export function setlistLines(text){return String(text||'').split(/\r?\n/).map(line=>line.replace(/^\s*(?:\d+[.)]|[-*•])\s*/,'').trim()).filter(Boolean).slice(0,30);}
// Song files for export/import without FreeShow.
export function songFile(song){return {format:'wordlight-song-file',version:1,song};}
// The slide that holds a matched lyric line. Slides can be split or capitalised differently from the stored words,
// so the line is compared folded, without its repeat mark.
export function matchedSlide(slides,line){
 const want=foldWords(withoutRepeat(String(line||'').trim()));
 return want?slides.find(s=>foldWords(s.text).includes(want)):undefined;
}
export function readSongFile(raw){
 if(raw?.format==='wordlight-song-file'&&raw.version===1)return cleanSong(raw.song);
 if(raw?.format==='wordlight-song')return cleanSong(raw);
 return freeShowToSong(raw);
}
