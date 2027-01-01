// Dated service log: records what goes live on screen (songs, verses, slides, standby sections, clip markers and
// verses heard by Listen) to one JSONL file per local date under <dataDir>/logs/service-YYYY-MM-DD.jsonl.
// Writes run asynchronously after the live broadcast, so a slow or full disk never holds up a slide.
import {appendFile,mkdir,readdir,readFile,rm} from 'node:fs/promises';
import path from 'node:path';

const DATE_RE=/^\d{4}-\d{2}-\d{2}$/;
const FILE_RE=/^service-(\d{4}-\d{2}-\d{2})\.jsonl$/;
const MAX_LINE_BYTES=4096;
const MAX_LOG_DAYS=180;
const YT_MIN_GAP_SEC=10;
const YT_MIN_CHAPTERS=3;

const str=(v,max=200)=>typeof v==='string'?v.replace(/[\r\n\t]+/g,' ').trim().slice(0,max):'';
const safeStreamMs=v=>v===null||v===undefined||v===''||typeof v==='boolean'?null:Number.isFinite(Number(v))&&Number(v)>=0?Math.round(Number(v)):null;

export function localDate(now=Date.now()){
 const d=new Date(now);
 const pad=n=>String(n).padStart(2,'0');
 return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
}

export function formatClock(ms){
 const d=new Date(ms);
 const pad=n=>String(n).padStart(2,'0');
 return pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds());
}

export function formatTimecode(ms){
 const total=Math.max(0,Math.floor(Number(ms||0)/1000));
 const h=Math.floor(total/3600),m=Math.floor((total%3600)/60),s=total%60;
 const pad=n=>String(n).padStart(2,'0');
 return h>0?h+':'+pad(m)+':'+pad(s):pad(m)+':'+pad(s);
}

function bookChapterOf(ref){
 const m=String(ref||'').trim().match(/^(.+?\s+\d+)\s*:/);
 return m?m[1].toLowerCase().replace(/\s+/g,' '):'';
}

function passageReference(live,slide){
 const list=(Array.isArray(live?.slides)?live.slides:[]).filter(s=>(s?.type==='passage'||s?.type==='study')&&s?.reference);
 const pointed=list.filter(s=>s.versePoint);
 if(pointed.length>1){
  const first=pointed[0],last=pointed.at(-1);
  if(first.versePoint.bookId===last.versePoint.bookId){
   const bookName=String(first.reference).replace(/\s+\d+.*$/,'').trim();
   if(bookName){
    const a=first.versePoint,b=last.versePoint;
    if(a.chapter===b.chapter)return bookName+' '+a.chapter+':'+a.verse+(b.verse>a.verse?'-'+b.verse:'');
    return bookName+' '+a.chapter+':'+a.verse+'-'+b.chapter+':'+b.verse;
   }
  }
 }
 return slide?.reference||live?.showTitle||'Scripture';
}

// Describes what is visibly on screen right now for service-log transition detection.
export function describeLiveItem(live){
 if(!live||typeof live!=='object')return {kind:'blank',key:'blank',title:''};
 const slide=Array.isArray(live.slides)?live.slides[live.index]:null;
 if(live.blank||!slide){
  if(live.blankBlack)return {kind:'blank',key:'black',title:'Blackout',black:true};
  const label=str(live.standby?.label,80),obsScene=str(live.standby?.obsScene,120);
  if(label||obsScene)return {kind:'standby',key:'standby:'+(label||obsScene),title:label||obsScene,label,obsScene};
  return {kind:'blank',key:'blank',title:'Hidden',black:false};
 }
 if(live.clearText)return {kind:'blank',key:'clear-text',title:'Words cleared',clearText:true};
 if(slide.song){
  const songId=str(slide.song.songId||'',100),title=str(slide.song.title||live.showTitle||'Song',160);
  const section=str(slide.song.section||'',80);
  return {kind:'song',key:'song:'+(songId||title.toLowerCase()),songId,title,section,showTitle:str(live.showTitle,120),sceneName:str(live.sceneName,100)};
 }
 if(slide.type==='passage'||slide.type==='study'){
  const reference=str(passageReference(live,slide),120);
  const bookChapter=bookChapterOf(reference);
  const translation=str(slide.translation||'',30);
  const secondTranslation=str(slide.second?.translation||'',30);
  // Key by book+chapter (or full passage) so stepping verse-by-verse through one reading logs once instead of 20 times.
  return {kind:'scripture',key:'scripture:'+(bookChapter||reference.toLowerCase())+'|'+translation.toLowerCase(),reference,bookChapter,title:reference,translation,secondTranslation,showTitle:str(live.showTitle,120),sceneName:str(live.sceneName,100)};
 }
 const heading=str(slide.heading||slide.format?.heading||'',160);
 const title=str(heading||slide.title||live.sceneName||live.showTitle||'Slide',160);
 return {kind:'slide',key:'slide:'+(live.sceneName||'')+':'+title.toLowerCase(),title,heading,showTitle:str(live.showTitle,120),sceneName:str(live.sceneName,100)};
}

// John 3:16-18 reads John 3:16–18 in chapters and summaries. Logged entries keep the plain hyphen.
const refText=text=>String(text??'').replace(/(\d+:\d+)-(?=\d)/g,'$1–');

function chapterLabel(entry){
 if(entry.kind==='song')return entry.title||'Song';
 if(entry.kind==='scripture')return refText(entry.reference)+(entry.translation?' ('+entry.translation+')':'');
 if(entry.kind==='standby')return entry.label||entry.obsScene||'Standby';
 if(entry.kind==='marker')return entry.label||'Marked moment'+(entry.liveTitle?' ('+refText(entry.liveTitle)+')':'');
 if(entry.kind==='slide')return refText(entry.title||'Slide');
 return '';
}

// Splits OBS stream-clock entries into monotonic segments whenever OBS restarts (either stream clock moves backwards
// by >2 s, or wall-clock time advances >5 s ahead of stream elapsed time, e.g. a pre-service test stream followed later
// by the real service broadcast).
function pickStreamSegment(withStream){
 const segments=[];
 let cur=[];
 for(const entry of withStream){
  const prev=cur.at(-1);
  const backwards=prev&&entry.streamMs+2000<prev.streamMs;
  const drifted=prev&&Number.isFinite(entry.at)&&Number.isFinite(prev.at)&&(entry.at-prev.at)-(entry.streamMs-prev.streamMs)>5000;
  if(backwards||drifted){segments.push(cur);cur=[entry];}
  else cur.push(entry);
 }
 if(cur.length)segments.push(cur);
 if(segments.length<=1)return {source:withStream,restarted:false,segmentCount:segments.length};
 // Choose the segment with the most logged items (ties go to the latest segment, e.g. real broadcast after a test).
 let best=segments[0];
 for(const seg of segments)if(seg.length>=best.length)best=seg;
 return {source:best,restarted:true,segmentCount:segments.length};
}

// Builds YouTube-compliant chapter lines from service log entries:
// - Starts at 00:00
// - Strictly ascending timestamps (handles OBS stream restarts by selecting the main broadcast segment with a note)
// - At least 10 seconds between consecutive chapters (shorter items merge into the previous chapter)
// - Reports valid:true when there are at least 3 chapters (YouTube's minimum)
export function buildYouTubeChapters(entries){
 const relevant=entries.filter(e=>['song','scripture','slide','standby','marker'].includes(e.kind));
 if(!relevant.length)return {text:'',chapters:[],count:0,valid:false,usedStreamClock:false,streamRestarted:false,note:'',reason:'Nothing has been logged yet.'};
 const withStream=relevant.filter(e=>e.streamMs!==null&&Number.isFinite(e.streamMs));
 const usedStreamClock=withStream.length>0;
 const picked=usedStreamClock?pickStreamSegment(withStream):{source:relevant,restarted:false,segmentCount:1};
 const source=picked.source;
 const note=picked.restarted?'OBS stream restarted during this day ('+picked.segmentCount+' stream segments). Chapters below use the main stream segment.':'';
 const baseAt=source[0].at;
 const raw=[];
 for(const entry of source){
  const label=chapterLabel(entry);
  if(!label)continue;
  const offsetSec=usedStreamClock?Math.max(0,Math.floor(entry.streamMs/1000)):Math.max(0,Math.floor((entry.at-baseAt)/1000));
  const groupKey=entry.kind==='scripture'?(entry.bookChapter||bookChapterOf(entry.reference)):entry.kind==='song'?(entry.songId||entry.title?.toLowerCase()||''):'';
  raw.push({sec:offsetSec,label,kind:entry.kind,groupKey,at:entry.at});
 }
 if(!raw.length)return {text:'',chapters:[],count:0,valid:false,usedStreamClock,streamRestarted:picked.restarted,note,reason:'No chapter-worthy items found.'};

 const chapters=[];
 if(raw[0].sec>0){
  // YouTube requires the very first chapter to start at 00:00.
  if(raw[0].sec<YT_MIN_GAP_SEC){
   raw[0].sec=0;
  }else{
   chapters.push({sec:0,timecode:'00:00',label:'Service Start',kind:'start',groupKey:''});
  }
 }
 for(const item of raw){
  const prev=chapters.at(-1);
  if(prev){
   // Skip duplicate adjacent labels or consecutive verse steps inside the same chapter.
   if(prev.label.toLowerCase()===item.label.toLowerCase())continue;
   if(item.kind==='scripture'&&prev.kind==='scripture'&&item.groupKey&&prev.groupKey===item.groupKey)continue;
   // YouTube requires every chapter to be at least 10 seconds long; merge short hops.
   if(item.sec-prev.sec<YT_MIN_GAP_SEC){
    // Markers are intentional bookmarks: if the previous item was just a brief standby, replace its label; otherwise skip.
    if(item.kind==='marker'&&prev.kind==='standby'&&prev.sec>0){prev.label=item.label;prev.kind='marker';prev.groupKey='';}
    continue;
   }
  }
  chapters.push({sec:item.sec,timecode:formatTimecode(item.sec*1000),label:item.label,kind:item.kind,groupKey:item.groupKey});
 }
 const cleanChapters=chapters.map(({groupKey,...c})=>c);
 const text=cleanChapters.map(c=>c.timecode+' '+c.label).join('\n');
 const valid=cleanChapters.length>=YT_MIN_CHAPTERS;
 const reason=valid?'':'YouTube needs at least '+YT_MIN_CHAPTERS+' chapters (at least 10 s apart). Currently '+cleanChapters.length+'.';
 return {text,chapters:cleanChapters,count:cleanChapters.length,valid,usedStreamClock,streamRestarted:picked.restarted,note,reason};
}

// Turns raw JSONL entries for one date into a clean operator-friendly report.
export function summarizeServiceDay(entries,date){
 const list=Array.isArray(entries)?entries.filter(e=>e&&typeof e==='object'&&Number.isFinite(e.at)).sort((a,b)=>a.at-b.at):[];
 // ProPresenter rule: count each song once per service day (first occurrence + repeat count when sung again after
 // another non-blank item; Hide or Clear words mid-song does not inflate the repeat count).
 const songMap=new Map(),scriptureMap=new Map(),markers=[],timeline=[];
 let lastContentKind='',lastContentId='';
 for(const entry of list){
  if(entry.kind==='song'&&entry.title){
   const k=(entry.songId||entry.title.toLowerCase());
   const resumedSame=lastContentKind==='song'&&lastContentId===k;
   const existing=songMap.get(k);
   if(existing){if(!resumedSame)existing.times++;}
   else songMap.set(k,{songId:entry.songId||'',title:entry.title,firstAt:entry.at,timeLabel:formatClock(entry.at),streamTimecode:entry.streamMs!=null?formatTimecode(entry.streamMs):'',times:1});
   lastContentKind='song';lastContentId=k;
  }else if(entry.kind==='scripture'&&entry.reference){
   const k=entry.bookChapter||bookChapterOf(entry.reference)||entry.reference.toLowerCase();
   const existing=scriptureMap.get(k);
   if(existing){if(!(lastContentKind==='scripture'&&lastContentId===k))existing.times++;}
   else scriptureMap.set(k,{reference:entry.reference,translation:entry.translation||'',secondTranslation:entry.secondTranslation||'',firstAt:entry.at,timeLabel:formatClock(entry.at),streamTimecode:entry.streamMs!=null?formatTimecode(entry.streamMs):'',times:1});
   lastContentKind='scripture';lastContentId=k;
  }else if(entry.kind==='slide'){
   lastContentKind='slide';lastContentId=String(entry.title||'').toLowerCase();
  }
  if(entry.kind==='marker'){
   markers.push({at:entry.at,timeLabel:formatClock(entry.at),streamMs:entry.streamMs??null,streamTimecode:entry.streamMs!=null?formatTimecode(entry.streamMs):'',label:entry.label||'Marked moment',liveTitle:entry.liveTitle||'',liveKind:entry.liveKind||''});
  }
  if(['song','scripture','slide','standby','marker'].includes(entry.kind)){
   timeline.push({at:entry.at,timeLabel:formatClock(entry.at),streamTimecode:entry.streamMs!=null?formatTimecode(entry.streamMs):'',kind:entry.kind,label:chapterLabel(entry),durationSec:null});
  }
 }
 for(let i=0;i+1<timeline.length;i++){
  timeline[i].durationSec=Math.max(0,Math.round((timeline[i+1].at-timeline[i].at)/1000));
 }
 const songs=[...songMap.values()],scriptures=[...scriptureMap.values()];
 const youtubeChapters=buildYouTubeChapters(list);
 const firstAt=list[0]?.at||0,lastAt=list.at(-1)?.at||0;
 const spanMinutes=firstAt&&lastAt?Math.round((lastAt-firstAt)/60000):0;

 const lines=['Service log · '+date];
 if(songs.length)lines.push('','Songs sung ('+songs.length+'):',...songs.map(s=>'- '+s.timeLabel+'  '+s.title+(s.times>1?' (×'+s.times+')':'')));
 if(scriptures.length)lines.push('','Scriptures shown ('+scriptures.length+'):',...scriptures.map(v=>'- '+v.timeLabel+'  '+refText(v.reference)+(v.translation?' ('+v.translation+(v.secondTranslation?' / '+v.secondTranslation:'')+')':'')));
 if(markers.length)lines.push('','Marked moments ('+markers.length+'):',...markers.map(m=>'- '+(m.streamTimecode||m.timeLabel)+'  '+m.label+(m.liveTitle?' ['+refText(m.liveTitle)+']':'')));
 if(youtubeChapters.text)lines.push('','YouTube chapters:',youtubeChapters.text);

 return {date,totalEvents:list.length,firstAt,lastAt,spanMinutes,songs,scriptures,markers,timeline,youtubeChapters,plainSummary:lines.join('\n')};
}

export function createServiceLog({dataDir,getStreamMs=()=>Promise.resolve(null),now=()=>Date.now()}=/** @type {any} */({})){
 const logsDir=path.join(dataDir,'logs');
 let writes=Promise.resolve(),pending=Promise.resolve();
 let lastLiveKey='',prunedDate='';
 let lastListenRef='',lastListenAt=0;

 function fileFor(date){
  if(!DATE_RE.test(date))throw Object.assign(new Error('Use a YYYY-MM-DD date.'),{status:400});
  const file=path.resolve(logsDir,'service-'+date+'.jsonl');
  if(path.dirname(file)!==path.resolve(logsDir))throw Object.assign(new Error('Invalid service log date.'),{status:400});
  return file;
 }

 async function pruneOldLogs(){
  let names=[];try{names=await readdir(logsDir);}catch{return;}
  const dates=names.map(n=>({name:n,date:FILE_RE.exec(n)?.[1]})).filter(x=>x.date).sort((a,b)=>b.date.localeCompare(a.date));
  for(const old of dates.slice(MAX_LOG_DAYS))await rm(path.join(logsDir,old.name),{force:true}).catch(()=>{});
 }

 function append(entry){
  const date=localDate(entry.at);
  const line=JSON.stringify(entry)+'\n';
  if(Buffer.byteLength(line,'utf8')>MAX_LINE_BYTES)return Promise.resolve();
  writes=writes.catch(()=>{}).then(async()=>{
   await mkdir(logsDir,{recursive:true});
   await appendFile(fileFor(date),line,'utf8');
   if(prunedDate!==date){prunedDate=date;await pruneOldLogs();}
  }).catch(()=>{});
  return writes;
 }

 async function resolveStreamMs(){
  try{return safeStreamMs(await Promise.race([Promise.resolve(getStreamMs()),new Promise(r=>setTimeout(()=>r(null),300))]));}
  catch{return null;}
 }

 // Fire-and-forget hook called after broadcast(). Resolves OBS stream time asynchronously so slides never wait.
 function noteLiveChange(prev,next){
  const desc=describeLiveItem(next);
  if(desc.key===lastLiveKey)return;
  const hadPrev=lastLiveKey!=='';
  lastLiveKey=desc.key;
  // Ignore an initial blank screen before anything has been shown.
  if(!hadPrev&&desc.kind==='blank')return;
  const at=now();
  const op=resolveStreamMs().then(streamMs=>{
   const {key,...fields}=desc;
   return append({at,...fields,streamMs});
  }).catch(()=>{});
  pending=pending.then(()=>op,()=>op);
 }

 // Logs a verse detected by Listen (deduplicated for 60 s per reference).
 function noteListenVerse(item){
  if(!item?.reference)return;
  const at=now();
  if(item.reference===lastListenRef&&at-lastListenAt<60000)return;
  lastListenRef=item.reference;lastListenAt=at;
  const op=resolveStreamMs().then(streamMs=>append({
   at,kind:'listen',reference:str(item.reference,100),source:str(item.source||'said',20),heard:str(item.heard||'',160),streamMs
  })).catch(()=>{});
  pending=pending.then(()=>op,()=>op);
 }

 // Explicit "Mark this moment" bookmark from the studio or phone remote, for sermon clips and chapters.
 async function markMoment(label,live){
  const at=now();
  const desc=describeLiveItem(live);
  const streamMs=await resolveStreamMs();
  const entry={
   at,kind:'marker',
   label:str(label,160)||'Marked moment',
   liveTitle:desc.kind==='blank'?'':str(desc.title,160),
   liveKind:desc.kind,
   streamMs
  };
  await append(entry);
  return {...entry,timeLabel:formatClock(at),streamTimecode:streamMs!=null?formatTimecode(streamMs):''};
 }

 async function listDays(){
  let names=[];try{names=await readdir(logsDir);}catch{return [];}
  return names.map(n=>FILE_RE.exec(n)?.[1]).filter(Boolean).sort().reverse().slice(0,365);
 }

 async function readEntries(date){
  await pending.catch(()=>{});
  await writes.catch(()=>{});
  const file=fileFor(date);
  let text;try{text=await readFile(file,'utf8');}catch(err){if(err.code==='ENOENT')return [];throw err;}
  const out=[];
  for(const line of text.split(/\r?\n/)){
   if(!line.trim())continue;
   try{const row=JSON.parse(line);if(row&&typeof row==='object')out.push(row);}catch{}
  }
  return out;
 }

 async function summary(date=localDate(now())){
  const d=DATE_RE.test(String(date||''))?String(date):localDate(now());
  const entries=await readEntries(d);
  return summarizeServiceDay(entries,d);
 }

 return {
  noteLiveChange,noteListenVerse,markMoment,listDays,readEntries,summary,
  idle:()=>pending.catch(()=>{}).then(()=>writes.catch(()=>{}))
 };
}
