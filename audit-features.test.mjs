// Tests for features added after the church software audit:
// dated service log & YouTube chapters, comma-separated verse lists, spoken navigation & self-corrections,
// audio health watchdog & context expiry, Yoruba song section headings, quick templates with {blanks},
// Clear words (keep background), Camera only clear & restore, auto-hide lower thirds & graphics,
// dual-version lower third, stage attention flash, and dual-network NDI diagnostics warning.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
import {createServiceLog,summarizeServiceDay,buildYouTubeChapters,formatTimecode,localDate} from './service-log.mjs';
import {parseReference,filterSelectedVerses} from './dist/reference.mjs';
import {versesReference} from './dist/scripture.mjs';
import {phoneReference} from './remote-content.mjs';
import {findSpokenReferences} from './dist/spoken-reference.mjs';
import {createListener} from './listen.mjs';
import {sectionKind,editSong,newSong,templateBlanks,fillTemplate,cleanSettings,DEFAULT_QUICK_TEXTS} from './dist/songs.mjs';
import {fromPlainText} from './dist/song-import.mjs';
import {applyLiveOp,diffLiveOp,noteLive,freshSince,lateHide,snapshot,DEFAULT} from './dist/core.mjs';
import {cleanLowerThird,lowerThirdContent} from './dist/lowerthird.mjs';
import {cleanGraphics} from './dist/graphics.mjs';
import {stageMarkup,lowerThirdMarkup} from './dist/slide-render.mjs';
import {stageState} from './dist/stage.mjs';
import {buildDiagnostics} from './diagnostics.mjs';

const cwd=path.dirname(fileURLToPath(import.meta.url));

test('Comma-separated and mixed verse lists parse, filter, preserve gaps, and work on phone remote',()=>{
 const p=parseReference('Genesis 1:1, 5, 7');
 assert.equal(p.reference,'Genesis 1:1, 5, 7');
 assert.deepEqual(p.verses,[1,5,7]);
 assert.equal(p.verse,1);assert.equal(p.endVerse,7);

 const mixed=parseReference('Romans 8:1, 28-30');
 assert.deepEqual(mixed.verses,[1,28,29,30]);
 assert.equal(mixed.reference,'Romans 8:1, 28-30');

 const singleBook=parseReference('Jude 1, 24-25');
 assert.deepEqual(singleBook.verses,[1,24,25]);
 assert.equal(singleBook.chapter,1);

 // Continuous ranges keep verses unset for full backward compatibility.
 const plain=parseReference('John 3:16-18');
 assert.equal(plain.verses,undefined);

 // Filter selected verses from a spanning range.
 const raw=[1,2,3,4,5,6,7].map(v=>({bookId:'GEN',book_name:'Genesis',chapter:1,verse:v,text:'V'+v}));
 const picked=filterSelectedVerses(raw,p,'KJV');
 assert.deepEqual(picked.map(v=>v.verse),[1,5,7]);

 // versesReference spans first..last cleanly; makeDeck matches secondVerses by bookId-chapter-verse key.
 assert.equal(versesReference(picked),'Genesis 1:1-7');
 assert.equal(versesReference([1,2,3].map(v=>({bookId:'GEN',book_name:'Genesis',chapter:1,verse:v,text:'V'+v}))),'Genesis 1:1-3');

 // Phone shorthand accepts comma lists with and without a book name.
 assert.deepEqual(phoneReference('Genesis 1 1,5,7').verses,[1,5,7]);
 assert.deepEqual(phoneReference('1,5,7',{bookId:'GEN',chapter:1,verse:1}).verses,[1,5,7]);
 assert.deepEqual(phoneReference('2:1,4-5',{bookId:'GEN',chapter:1,verse:1}).verses,[1,4,5]);
});

test('Spoken reference detection handles mishearings, relative navigation, chapter rollover, and self-corrections',()=>{
 // Mishearings
 assert.equal(findSpokenReferences('open to collisions 1 13').references[0]?.reference,'Colossians 1:13');
 assert.equal(findSpokenReferences('in genius 1 1').references[0]?.reference,'Genesis 1:1');

 // Relative navigation with chapter rollover
 const next=findSpokenReferences('let us read the next verse',{book:{id:'JHN',english:'John'},chapter:3,verse:16}).references;
 assert.equal(next[0]?.reference,'John 3:17');
 assert.equal(next[0]?.kind,'nav');

 const prev=findSpokenReferences('go back to the previous verse',{book:{id:'JHN',english:'John'},chapter:3,verse:16}).references;
 assert.equal(prev[0]?.reference,'John 3:15');

 // Rollover from last verse of Genesis 1 (31 verses) to Genesis 2:1
 const roll=findSpokenReferences('next verse please',{book:{id:'GEN',english:'Genesis'},chapter:1,verse:31}).references;
 assert.equal(roll[0]?.reference,'Genesis 2:1');

 const prevRoll=findSpokenReferences('previous verse',{book:{id:'GEN',english:'Genesis'},chapter:2,verse:1}).references;
 assert.equal(prevRoll[0]?.reference,'Genesis 1:31');

 const nextCh=findSpokenReferences('next chapter',{book:{id:'JHN',english:'John'},chapter:3,verse:16}).references;
 assert.equal(nextCh[0]?.reference,'John 4:1');

 // Self-corrections drop the retracted earlier reference; ordinary preaching prose keeps both.
 const corrected=findSpokenReferences('turn to John 6, no, John 5 verse 24').references;
 assert.deepEqual(corrected.map(r=>r.reference),['John 5:24']);
 const sorry=findSpokenReferences('Romans 8 verse 1 sorry Romans 8 verse 28').references;
 assert.deepEqual(sorry.map(r=>r.reference),['Romans 8:28']);
 const imean=findSpokenReferences('John 6 verse 1 i mean John 5 verse 24').references;
 assert.deepEqual(imean.map(r=>r.reference),['John 5:24']);
 const prose=findSpokenReferences('John 3:16 and not only that John 3:17').references;
 assert.deepEqual(prose.map(r=>r.reference),['John 3:16','John 3:17']);
});

test('Listen context expires after idle timeout and audio health flags quiet or stuck input',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'wl-listen-audit-'));
 let clock=1_000_000;
 const heard=[];
 const listener=createListener({
  dataDir:dir,
  search:{search:()=>({results:[],searched:[]})},
  now:()=>clock,
  contextTimeoutMs:90_000,
  quietWarnMs:12_000,
  noWordsWarnMs:45_000,
  onSuggest:entry=>heard.push(entry)
 });
 try{
  // Spoken verse sets context and calls onSuggest.
  const first=await listener.hear('Open to John 3:16');
  assert.equal(first.suggestions[0]?.reference,'John 3:16');
  assert.equal(heard.length,1);
  // Within 90 s, "next verse" works.
  clock+=30_000;
  const second=await listener.hear('next verse');
  assert.equal(second.suggestions[0]?.reference,'John 3:17');
  // After > 90 s silence, context expires so bare "next verse" does not guess a stale book.
  clock+=100_000;
  const beforeCount=heard.length;
  await listener.hear('next verse');
  assert.equal(heard.length,beforeCount,'stale context does not trigger another suggestion');

  // Audio health: sustained quiet audio flags "quiet".
  const silence=Buffer.alloc(3200);
  const loudArr=new Int16Array(1600);for(let i=0;i<loudArr.length;i++)loudArr[i]=i%2?4000:-4000;
  const loud=Buffer.from(loudArr.buffer);
  listener.noteAudioLevel(silence,clock);
  assert.equal(listener.state().health.status,'ok');
  clock+=13_000;
  listener.noteAudioLevel(silence,clock);
  assert.equal(listener.state().health.status,'quiet');

  // Audible audio clears quiet, then after 45 s with no transcript flags "no-words".
  clock+=1000;
  listener.noteAudioLevel(loud,clock);
  assert.equal(listener.state().health.status,'ok');
  clock+=46_000;
  listener.noteAudioLevel(loud,clock);
  assert.equal(listener.state().health.status,'no-words');

  // Arriving speech clears health back to ok.
  clock+=500;
  await listener.hear('Amen praise the Lord');
  assert.equal(listener.state().health.status,'ok');
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('Yoruba song headings and quick text templates with {blanks} work end to end',()=>{
 assert.equal(sectionKind('Ègbè'),'chorus');
 assert.equal(sectionKind('Egbe 2'),'chorus');
 assert.equal(sectionKind('Ẹsẹ 1'),'verse');
 assert.equal(sectionKind('Ese 3'),'verse');
 assert.equal(sectionKind('Ipari'),'ending');

 const imported=fromPlainText('Ẹsẹ 1\nOluwa mi\n\nÈgbè\nOse baba\n\nẸsẹ 2\nA dupe','Oluwa Mi');
 assert.deepEqual(imported.sections.map(s=>[s.label,s.kind]),[['Ẹsẹ 1','verse'],['Ègbè','chorus'],['Ẹsẹ 2','verse']]);

 const edited=editSong(newSong('Yoruba Song'),{title:'Yoruba Song',lyrics:'Ẹsẹ 1\nLine one\n\nÈgbè\nChorus line',arrangement:'Ẹsẹ 1, Ègbè'});
 assert.deepEqual(edited.sections.map(s=>s.kind),['verse','chorus']);

 assert.deepEqual(templateBlanks({heading:'Parking',body:'Car {plate} at {gate}, see {plate}'}),['plate','gate']);
 assert.equal(fillTemplate('Car {plate} blocking {gate}.',{plate:'ABC 123',gate:'main exit'}),'Car ABC 123 blocking main exit.');
 const cleaned=cleanSettings({quickTexts:[{id:'p1',label:'Plate',heading:'',body:'Car {plate}',target:'ticker'},{id:'p2',label:'BadTarget',heading:'',body:'Hi',target:'invalid'}]});
 assert.deepEqual(cleaned.quickTexts.map(q=>q.target),['ticker','slide']);
 assert.ok(DEFAULT_QUICK_TEXTS.some(q=>q.label==='Car alert'&&/blocking the exit/.test(q.body)),'Car alert preset preserves existing text');
 assert.ok(DEFAULT_QUICK_TEXTS.some(q=>templateBlanks(q).includes('plate')),'plate template preset included');
});

test('clearText keeps background in stageMarkup, blanks lowerThirdMarkup, and resets on slide change or blank',()=>{
 const base={...snapshot(DEFAULT),slides:[
  {id:'s1',type:'passage',text:'For God so loved the world.',reference:'John 3:16',translation:'KJV',second:{text:'Nitori ti Olorun fe araye.',translation:'OYCB'}},
  {id:'s2',type:'text',text:'Second slide'}
 ],index:0,blank:false,clearText:false,style:{...snapshot(DEFAULT).style,backgroundAssetId:'0123456789abcdef',secondAttribution:'OYCB'},updated:100};

 // applyLiveOp & diffLiveOp
 const cleared={...base,clearText:true,updated:101};
 const op=diffLiveOp(base,cleared);
 assert.equal(op.clearText,true);
 const applied=applyLiveOp(base,op);
 assert.equal(applied.clearText,true);

 // Moving to index 1 resets clearText automatically.
 const moved=applyLiveOp(applied,{index:1,updated:102});
 assert.equal(moved.clearText,false);

 // Blanking resets clearText and lateHide clears clearText.
 const blanked=applyLiveOp(applied,{blank:true,updated:103});
 assert.equal(blanked.clearText,false);
 const h=lateHide(applied,{blank:true},99);
 assert.equal(h.clearText,false);

 // Stage markup keeps background image and adds text-cleared class (not blank).
 const stageHtml=stageMarkup(base.slides[0],base.style,{blank:false,clearText:true}).html;
 assert.match(stageHtml,/stage-canvas[^"]*text-cleared/);
 assert.doesNotMatch(stageHtml,/stage-canvas[^"]*blank/);
 assert.match(stageHtml,/stage-background/);

 // Lower third markup blanks on clearText, defaults showSecond to false, and gates credit on showSecond.
 assert.equal(cleanLowerThird({}).showSecond,false,'showSecond is opt-in by default');
 assert.match(lowerThirdMarkup(base.slides[0],base.style,{blank:false,clearText:true}),/lower-canvas blank/);
 const ltDual=lowerThirdMarkup(base.slides[0],base.style,{blank:false,settings:cleanLowerThird({showSecond:true})});
 assert.match(ltDual,/lower-second/);assert.match(ltDual,/Nitori ti Olorun/);assert.match(ltDual,/KJV · OYCB/);assert.match(ltDual,/lower-credit.*OYCB/);
 const ltSingle=lowerThirdMarkup(base.slides[0],base.style,{blank:false,settings:cleanLowerThird({showSecond:false})});
 assert.doesNotMatch(ltSingle,/lower-second/);
 assert.doesNotMatch(ltSingle,/lower-credit.*OYCB/,'credit omits second version when showSecond is off');
 const ltContent=lowerThirdContent(base.slides[0],base.style,{showSecond:true});
 assert.equal(ltContent.secondText,'Nitori ti Olorun fe araye.');
 assert.equal(ltContent.secondTranslation,'OYCB');
 assert.match(ltContent.credit,/OYCB/);
 assert.doesNotMatch(lowerThirdContent(base.slides[0],base.style,{showSecond:false}).credit,/OYCB/);

 // Lower third & graphics auto-hide limits
 assert.equal(cleanLowerThird({autoHideSeconds:15}).autoHideSeconds,15);
 assert.equal(cleanLowerThird({autoHideSeconds:999}).autoHideSeconds,300);
 assert.equal(cleanLowerThird({autoHideSeconds:-5}).autoHideSeconds,0);
 assert.equal(cleanGraphics({name:{title:'Pastor',autoHideSeconds:10}}).name.autoHideSeconds,10);
 assert.equal(cleanGraphics({card:{title:'Welcome',autoHideSeconds:500}}).card.autoHideSeconds,300);

 // Stage display carries clearText and flashAt
 const st=stageState(applied,null,{flashAt:12345});
 assert.equal(st.clearText,true);assert.equal(st.flashAt,12345);
});

test('Service log records dated entries, deduplicates songs, builds valid YouTube chapters, and marks moments',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'wl-slog-'));
 let clock=Date.UTC(2026,11,25,9,0,0),streamMs=0;
 const slog=createServiceLog({dataDir:dir,now:()=>clock,getStreamMs:async()=>streamMs});
 try{
  const makeSong=(title,sec)=>({blank:false,clearText:false,index:0,showTitle:'Christmas',sceneName:title,slides:[{id:'song-1',type:'text',text:'Lyrics',song:{title,section:sec}}]});
  const makeVerse=(ref,verse=6)=>({blank:false,clearText:false,index:0,showTitle:ref,sceneName:ref,slides:[{id:'p-'+verse,type:'passage',reference:ref,translation:'KJV',text:'Verse text',versePoint:{bookId:'ISA',chapter:9,verse}}]});

  await slog.noteLiveChange(null,makeSong('O Come All Ye Faithful','Verse 1'));
  // Verse 2 of same song does not duplicate song entry.
  clock+=15_000;streamMs+=15_000;
  await slog.noteLiveChange(makeSong('O Come All Ye Faithful','Verse 1'),makeSong('O Come All Ye Faithful','Chorus'));

  // Clear words and Hide mid-song must NOT inflate the song's repeat count.
  clock+=10_000;streamMs+=10_000;
  await slog.noteLiveChange(makeSong('O Come All Ye Faithful','Chorus'),{...makeSong('O Come All Ye Faithful','Chorus'),clearText:true});
  clock+=5_000;streamMs+=5_000;
  await slog.noteLiveChange(null,makeSong('O Come All Ye Faithful','Chorus'));
  clock+=5_000;streamMs+=5_000;
  await slog.noteLiveChange(null,{...makeSong('O Come All Ye Faithful','Chorus'),blank:true});
  clock+=5_000;streamMs+=5_000;
  await slog.noteLiveChange(null,makeSong('O Come All Ye Faithful','Chorus'));

  clock+=95_000;streamMs+=95_000;
  await slog.noteLiveChange(null,makeVerse('Isaiah 9:6',6));
  // Stepping to Isaiah 9:7 within the same chapter groups into one scripture reading instead of flooding chapters.
  clock+=20_000;streamMs+=20_000;
  await slog.noteLiveChange(makeVerse('Isaiah 9:6',6),makeVerse('Isaiah 9:7',7));

  clock+=40_000;streamMs+=40_000;
  await slog.markMoment('Great illustration on peace',makeVerse('Isaiah 9:7',7));

  clock+=60_000;streamMs+=60_000;
  await slog.noteLiveChange(null,makeSong('Joy to the World','Verse 1'));

  const day=localDate(clock);
  assert.deepEqual(await slog.listDays(),[day]);
  const sum=await slog.summary(day);
  assert.equal(sum.songs.length,2);
  assert.equal(sum.songs[0].title,'O Come All Ye Faithful');
  assert.equal(sum.songs[0].times,1);
  assert.equal(sum.scriptures.length,1,'stepping verses in same chapter logs one scripture reading');
  assert.equal(sum.scriptures[0].reference,'Isaiah 9:6');
  assert.equal(sum.markers.length,1);
  assert.equal(sum.markers[0].label,'Great illustration on peace');
  assert.equal(sum.youtubeChapters.valid,true);
  assert.equal(sum.youtubeChapters.usedStreamClock,true);
  assert.ok(sum.youtubeChapters.text.startsWith('00:00 '));
  assert.match(sum.youtubeChapters.text,/02:15 Isaiah 9:6/);
  assert.match(sum.youtubeChapters.text,/03:15 Great illustration on peace/);
  assert.equal(formatTimecode(3665_000),'1:01:05');

  // OBS stream restart (backwards clock): pre-service test stream followed by main stream selects main segment.
  const restarted=buildYouTubeChapters([
   {at:1000,kind:'song',title:'Test Song',streamMs:5_000},
   {at:20000,kind:'song',title:'Opening Hymn',streamMs:0},
   {at:80000,kind:'scripture',reference:'John 3:16',translation:'KJV',streamMs:60_000},
   {at:140000,kind:'song',title:'Closing Song',streamMs:120_000}
  ]);
  assert.equal(restarted.streamRestarted,true);
  assert.equal(restarted.valid,true);
  assert.match(restarted.note,/restarted/i);
  assert.match(restarted.text,/00:00 Opening Hymn/);
  assert.match(restarted.text,/02:00 Closing Song/);

  // OBS stream restart (forward clock after gap, e.g. soundcheck then real service starting at 6:00): detected via drift.
  const drifted=buildYouTubeChapters([
   {at:30_000,kind:'song',title:'Soundcheck Song',streamMs:30_000},
   {at:90_000,kind:'slide',title:'Test Slide',streamMs:90_000},
   {at:1_050_000,kind:'song',title:'Real Opening Song',streamMs:360_000},
   {at:1_110_000,kind:'scripture',reference:'Psalms 23:1',translation:'KJV',streamMs:420_000},
   {at:1_170_000,kind:'song',title:'Real Closing Song',streamMs:480_000}
  ]);
  assert.equal(drifted.streamRestarted,true);
  assert.doesNotMatch(drifted.text,/Soundcheck Song|Test Slide/);
  assert.match(drifted.text,/06:00 Real Opening Song/);
  assert.match(drifted.text,/08:00 Real Closing Song/);

  // Missing OBS stream time (getStreamMs returns null): stays null (never 0) and uses wall-clock chapters cleanly.
  const noObsDir=await mkdtemp(path.join(tmpdir(),'wl-slog-noobs-'));
  let noObsClock=Date.UTC(2026,11,25,10,0,0);
  const noObsLog=createServiceLog({dataDir:noObsDir,now:()=>noObsClock,getStreamMs:async()=>null});
  try{
   await noObsLog.noteLiveChange(null,makeSong('Song One','Verse 1'));
   noObsClock+=120_000;
   await noObsLog.noteLiveChange(null,makeVerse('John 3:16',16));
   noObsClock+=120_000;
   await noObsLog.noteLiveChange(null,makeSong('Song Two','Verse 1'));
   const noObsDay=localDate(noObsClock);
   const rawEntries=await noObsLog.readEntries(noObsDay);
   assert.ok(rawEntries.every(e=>e.streamMs===null),'null streamMs never becomes 0');
   const noObsSum=await noObsLog.summary(noObsDay);
   assert.equal(noObsSum.youtubeChapters.usedStreamClock,false);
   assert.equal(noObsSum.youtubeChapters.streamRestarted,false);
   assert.equal(noObsSum.youtubeChapters.valid,true);
   assert.match(noObsSum.youtubeChapters.text,/00:00 Song One/);
   assert.match(noObsSum.youtubeChapters.text,/02:00 John 3:16/);
   assert.match(noObsSum.youtubeChapters.text,/04:00 Song Two/);
   assert.equal(noObsSum.songs[0].streamTimecode,'','no fake 00:00 stream timecode');
  }finally{await rm(noObsDir,{recursive:true,force:true});}

  // Multi-verse deck with trailing word-study slide (no versePoint) still logs the verse range.
  const withStudy={blank:false,clearText:false,index:0,slides:[
   {id:'v1',type:'passage',reference:'Romans 8:1',translation:'KJV',text:'V1',versePoint:{bookId:'ROM',chapter:8,verse:1}},
   {id:'v2',type:'passage',reference:'Romans 8:2',translation:'KJV',text:'V2',versePoint:{bookId:'ROM',chapter:8,verse:2}},
   {id:'st1',type:'study',reference:'Romans 8:1',translation:'KJV',text:'V1',note:{word:'condemnation'}}
  ]};
  const studyLogDir=await mkdtemp(path.join(tmpdir(),'wl-slog-study-'));
  const studyLog=createServiceLog({dataDir:studyLogDir,now:()=>clock,getStreamMs:async()=>null});
  try{
   await studyLog.noteLiveChange(null,withStudy);
   const studySum=await studyLog.summary(localDate(clock));
   assert.equal(studySum.scriptures[0].reference,'Romans 8:1-2');
  }finally{await rm(studyLogDir,{recursive:true,force:true});}

  // Fewer than 3 chapters gets an honest warning.
  const few=buildYouTubeChapters([{at:1000,kind:'song',label:'One'}]);
  assert.equal(few.valid,false);assert.match(few.reason,/at least 3/i);
  assert.equal(summarizeServiceDay([],day).totalEvents,0);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('Diagnostics detects dual Wi-Fi + Ethernet active adapters for NDI safety',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'wl-diag-net-'));
 try{
  const diag=await buildDiagnostics({
   version:'2.7.5',build:'test',dataDir:dir,port:18765,
   live:{blank:false,clearText:true,slides:[{type:'text',text:'Hi'}],index:0},
   serviceLogToday:4,
   interfaces:{
    'Wi-Fi':[{family:'IPv4',internal:false,address:'192.168.1.25'}],
    'Ethernet':[{family:'IPv4',internal:false,address:'192.168.1.30'}]
   }
  });
  assert.deepEqual(diag.readiness.map(c=>c.id),['companion','bibles','outputs','disk','backups','remote','obsWs']);
  assert.equal(diag.network.dualWarning,true);
  assert.match(diag.report,/Wi-Fi and Ethernet are both active/);
  assert.match(diag.report,/words cleared/);
  assert.equal(diag.serviceLog.todayEvents,4);
 }finally{await rm(dir,{recursive:true,force:true});}
});

// ---- End-to-end companion server + phone remote integration tests ----
const port=18922,remotePort=18923,localHeaders={Origin:'http://127.0.0.1:'+port},remoteOrigin='http://127.0.0.1:'+remotePort;
let server,dataDir,cookie='';
function req(targetPort,method,pathname,{headers={},body}={}){
 return new Promise((resolve,reject)=>{
  const data=body===undefined?undefined:Buffer.from(typeof body==='string'?body:JSON.stringify(body));
  const r=http.request({host:'127.0.0.1',port:targetPort,method,path:pathname,headers:{Host:'127.0.0.1:'+targetPort,...(data&&!headers['Content-Type']?{'Content-Type':'application/json'}:{}),...(data?{'Content-Length':data.length}:{}),...headers}},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{const raw=Buffer.concat(chunks);let json=null;try{json=JSON.parse(raw);}catch{}resolve({status:res.statusCode,headers:res.headers,body:json,raw:raw.toString()});});
  });r.on('error',reject);if(data)r.write(data);r.end();
 });
}
const api=(m,p,o)=>req(port,m,p,{...o,headers:{...localHeaders,...o?.headers}});
const phone=(m,p,o)=>req(remotePort,m,p,{...o,headers:{Origin:remoteOrigin,...(cookie?{Cookie:cookie}:{}),...o?.headers}});

before(async()=>{
 dataDir=await mkdtemp(path.join(tmpdir(),'wl-audit-e2e-'));
 server=spawn(process.execPath,[path.join(cwd,'server.mjs')],{
  cwd,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(remotePort),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:dataDir,WORDLIGHT_NO_OPEN:'1'}
 });
 for(let i=0;i<60;i++){
  try{const h=await api('GET','/api/health');if(h.status===200)break;}catch{}
  await new Promise(r=>setTimeout(r,100));
 }
 // Enable phone remote and sign in.
 const pw=await api('POST','/api/remote/password',{body:{password:'audit pass 1'}});
 assert.equal(pw.status,200);
 const on=await api('POST','/api/remote/enabled',{body:{enabled:true}});
 assert.equal(on.status,200);
 const login=await phone('POST','/remote/api/login',{body:{password:'audit pass 1'}});
 assert.equal(login.status,200);
 cookie=String(login.headers['set-cookie']?.[0]||'').split(';')[0];
});
after(async()=>{
 server?.kill();
 await new Promise(r=>setTimeout(r,200));
 if(dataDir)await rm(dataDir,{recursive:true,force:true});
});

test('Server auto-hides lower third and restores it on the next slide, while manual hide stays hidden',async()=>{
 const base={...snapshot(DEFAULT),blank:false,clearText:false,index:0,slides:[
  {id:'a1',type:'passage',reference:'John 3:16',translation:'KJV',text:'For God so loved the world.'},
  {id:'a2',type:'passage',reference:'John 3:17',translation:'KJV',text:'For God sent not his Son.'}
 ],lowerThird:cleanLowerThird({visible:true,autoHideSeconds:1}),updated:Date.now()};
 assert.equal((await api('POST','/api/state',{body:{live:base}})).status,200);

 // Wait slightly over 1 s for auto-hide timer.
 await new Promise(r=>setTimeout(r,1350));
 let st=(await api('GET','/api/state')).body.live;
 assert.equal(st.lowerThird.visible,false,'lower third auto-hid after 1 s');
 assert.equal(st.lowerThird.autoHidden,true,'flagged as auto-hidden');

 // Advancing to the next slide restores lower third automatically.
 const nextRes=await api('POST','/api/state',{body:{liveOp:{index:1},base:st.updated}});
 assert.equal(nextRes.status,200);
 st=(await api('GET','/api/state')).body.live;
 assert.equal(st.lowerThird.visible,true,'restored on next slide');
 assert.equal(st.lowerThird.autoHidden,false);

 // Manual hide via /api/lower-third must NOT auto-restore on slide change.
 assert.equal((await api('POST','/api/lower-third',{body:{visible:false}})).status,200);
 st=(await api('GET','/api/state')).body.live;
 assert.equal(st.lowerThird.visible,false);assert.equal(st.lowerThird.autoHidden,false);
 assert.equal((await api('POST','/api/state',{body:{liveOp:{index:0},base:st.updated}})).status,200);
 st=(await api('GET','/api/state')).body.live;
 assert.equal(st.lowerThird.visible,false,'manual hide stays hidden on slide change');
});

test('Server auto-hides graphics.name and Camera only clears and restores all stream overlays',async()=>{
 const base=(await api('GET','/api/state')).body.live;
 const withGraphics={...base,
  lowerThird:cleanLowerThird({visible:true,autoHideSeconds:0}),
  graphics:cleanGraphics({
   logo:{visible:true,assetId:'0123456789abcdef',onObs:true},
   name:{visible:true,title:'Pastor Segun',subtitle:'Senior Pastor',autoHideSeconds:1,onObs:true},
   card:{visible:true,title:'Christmas Service',autoHideSeconds:0,onObs:true}
  }),
  updated:Number(base.updated||0)+10
 };
 assert.equal((await api('POST','/api/state',{body:{live:withGraphics}})).status,200);

 // Wait for graphics.name 1 s auto-hide.
 await new Promise(r=>setTimeout(r,1350));
 let st=(await api('GET','/api/state')).body.live;
 assert.equal(st.graphics.name.visible,false,'name graphic auto-hid after 1 s');
 assert.equal(st.graphics.card.visible,true,'card without auto-hide stayed visible');
 assert.equal(st.lowerThird.visible,true,'lower third stayed visible');

 // Camera only clears lower third + logo + card in one call (explicit on:true).
 const camOn=await api('POST','/api/camera-only',{body:{on:true}});
 assert.equal(camOn.status,200);assert.equal(camOn.body.cameraOnly,true);assert.equal(camOn.body.changed,true);
 st=(await api('GET','/api/state')).body.live;
 assert.equal(st.lowerThird.visible,false);
 assert.equal(st.graphics.logo.visible,false);
 assert.equal(st.graphics.card.visible,false);

 // Explicit on:true again is idempotent (does not toggle back).
 const camOnAgain=await api('POST','/api/camera-only',{body:{on:true}});
 assert.equal(camOnAgain.body.cameraOnly,true);assert.equal(camOnAgain.body.changed,false);

 // If studio manually turns lower third back on, Camera only clears itself and a stale on:false does NOT clear overlays.
 assert.equal((await api('POST','/api/lower-third',{body:{visible:true}})).status,200);
 const phoneLive=(await phone('GET','/remote/api/live')).body;
 assert.equal(phoneLive.cameraOnly,false,'phone receives cleared cameraOnly immediately');
 const staleRestore=await phone('POST','/remote/api/command',{body:{id:'cmd-stale-restore',action:'camera-only',on:false}});
 assert.equal(staleRestore.status,200);assert.equal(staleRestore.body.changed,false);
 assert.equal((await api('GET','/api/state')).body.live.lowerThird.visible,true,'stale Restore never clears overlays');

 // Turn overlays on, enter camera-only, then restore cleanly with on:false.
 assert.equal((await api('POST','/api/state',{body:{live:{...withGraphics,updated:Date.now()+500}}})).status,200);
 assert.equal((await api('POST','/api/camera-only',{body:{on:true}})).body.cameraOnly,true);
 const camOff=await api('POST','/api/camera-only',{body:{on:false}});
 assert.equal(camOff.status,200);assert.equal(camOff.body.cameraOnly,false);assert.equal(camOff.body.restored,true);
 st=(await api('GET','/api/state')).body.live;
 assert.equal(st.lowerThird.visible,true);
 assert.equal(st.graphics.logo.visible,true);
 assert.equal(st.graphics.card.visible,true);
});

test('Service log API and phone remote commands (clear-text safety, camera-only, mark, stage flash) work end to end',async()=>{
 const mark1=await api('POST','/api/service-log/mark',{body:{label:'Studio marker'}});
 assert.equal(mark1.status,200);assert.equal(mark1.body.entry.label,'Studio marker');

 const pClear=await phone('POST','/remote/api/command',{body:{id:'cmd-clear-1',action:'clear-text',clear:true}});
 assert.equal(pClear.status,200);assert.equal(pClear.body.live.clearText,true);
 const beforeHide=pClear.body.live.updated;

 // Studio hides the screen for prayer: a stale phone "Show words" (clear:false with old seen) MUST NOT un-hide!
 const hiddenRes=await api('POST','/api/state',{body:{liveOp:{blank:true},base:beforeHide}});
 assert.equal(hiddenRes.status,200);
 const staleShow=await phone('POST','/remote/api/command',{body:{id:'cmd-stale-show',action:'clear-text',clear:false,seen:beforeHide}});
 assert.equal(staleShow.status,409,'stale Show words refused while hidden');
 assert.equal((await api('GET','/api/state')).body.live.blank,true,'screen stayed hidden');

 // Even a fresh Clear words while hidden is refused and never un-hides.
 const clearWhileHidden=await phone('POST','/remote/api/command',{body:{id:'cmd-clear-hidden',action:'clear-text',clear:true}});
 assert.equal(clearWhileHidden.status,409,'Clear words refused while hidden');
 assert.equal((await api('GET','/api/state')).body.live.blank,true,'screen still hidden');

 // Unhide screen, then verify Clear words / Show words toggle cleanly.
 assert.equal((await phone('POST','/remote/api/command',{body:{id:'cmd-unhide-1',action:'blank',blank:false}})).status,200);
 const pClear2=await phone('POST','/remote/api/command',{body:{id:'cmd-clear-2a',action:'clear-text',clear:true}});
 assert.equal(pClear2.status,200);assert.equal(pClear2.body.live.clearText,true);
 const pRestore=await phone('POST','/remote/api/command',{body:{id:'cmd-clear-2b',action:'clear-text',clear:false,seen:pClear2.body.live.updated}});
 assert.equal(pRestore.status,200);assert.equal(pRestore.body.live.clearText,false);

 const pCam=await phone('POST','/remote/api/command',{body:{id:'cmd-cam-01',action:'camera-only',on:true}});
 assert.equal(pCam.status,200);assert.equal(pCam.body.live.cameraOnly,true);
 const pCamBack=await phone('POST','/remote/api/command',{body:{id:'cmd-cam-02',action:'camera-only',on:false}});
 assert.equal(pCamBack.status,200);assert.equal(pCamBack.body.live.cameraOnly,false);

 const pMark=await phone('POST','/remote/api/command',{body:{id:'cmd-mark-1',action:'mark',label:'Phone clip moment'}});
 assert.equal(pMark.status,200);

 const pFlash=await phone('POST','/remote/api/command',{body:{id:'cmd-flash-1',action:'stage',flash:true}});
 assert.equal(pFlash.status,200);
 const stageRes=await api('GET','/api/stage');
 assert.equal(stageRes.status,200);assert.ok(stageRes.body.flashAt>0,'stage flashAt updated');

 const logRes=await api('GET','/api/service-log');
 assert.equal(logRes.status,200);
 assert.ok(logRes.body.markers.some(m=>m.label==='Studio marker'));
 assert.ok(logRes.body.markers.some(m=>m.label==='Phone clip moment'));
 const daysRes=await api('GET','/api/service-log/days');
 assert.equal(daysRes.status,200);assert.ok(daysRes.body.days.length>=1);
});
