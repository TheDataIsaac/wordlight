// WordLight 2.0 feature tests: Markdown parser & XSS safety, rich slide customization & shared renderer,
// song preview column & migration, 3-mode song search views, in-place song editing & scratch preview,
// universal double-click send, and dark/light booth toggle.
import {test,describe,before,after} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {parseSlideMarkdown,renderMarkdownHtml,stripMarkdown,markdownBlocksPlain} from './dist/markdown.mjs';
import {THEMES,SLIDE_PRESETS,cleanTextSlide,cleanDraft,highlightPalette,makeDeck,cleanStandby,applyLiveOp,diffLiveOp,snapshot} from './dist/core.mjs';
import {stageMarkup,lowerThirdMarkup} from './dist/slide-render.mjs';
import {applyMarkdownFormat} from './dist/studio-slides.mjs';
import {songResultsMarkup,songSplitPreviewMarkup} from './dist/studio-songs.mjs';
import {createSongStore} from './song-store.mjs';
import {newSong,editSong,cleanSettings,MAX_STANDBY_PRESETS} from './dist/songs.mjs';

const cwd=path.dirname(fileURLToPath(import.meta.url));
const wait=ms=>new Promise(r=>setTimeout(r,ms));

test('Standby holding screens: state sanitization, delta ops, settings cap, and transparent/blackout isolation',()=>{
 const asset='0123456789abcdef';
 assert.deepEqual(cleanStandby({id:'sb-1',label:'Praise & Worship',assetId:asset,obsScene:'Section · Praise'}),{id:'sb-1',label:'Praise & Worship',assetId:asset,obsScene:'Section · Praise'});
 assert.deepEqual(cleanStandby({id:'../bad',label:'X',assetId:'not-hex',obsScene:''}),{id:'',label:'X',assetId:'',obsScene:''});
 const cleaned=cleanSettings({standbyPresets:[
  {id:'p1',name:'Praise',assetId:asset,obsScene:'Section · Praise'},
  {id:'bad',name:'Missing target',assetId:'',obsScene:''},
  ...Array.from({length:30},(_,i)=>({id:'s'+i,name:'Section '+i,assetId:asset,obsScene:''}))
 ]});
 assert.equal(cleaned.standbyPresets.length,MAX_STANDBY_PRESETS,'caps presets at 24 and drops empty ones');

 const base={...snapshot(cleanDraft({schema:1,passage:'Hello world',reference:'John 1:1',translation:'KJV'})),updated:100};
 const standby={id:'p1',label:'Praise',assetId:asset,obsScene:'Section · Praise'};
 const withSb={...base,blank:true,standby,blankBlack:false,updated:101};
 const op=diffLiveOp(base,withSb);
 assert.ok(op&&op.blank===true&&op.standby?.assetId===asset);
 const applied=applyLiveOp(base,op);
 assert.equal(applied.blank,true);assert.equal(applied.standby.assetId,asset);assert.equal(!!applied.blankBlack,false);
 const blacked=applyLiveOp(applied,{blank:true,blankBlack:true,updated:102});
 assert.equal(blacked.blankBlack,true);
 const revealed=applyLiveOp(blacked,{blank:false,updated:103});
 assert.equal(revealed.blank,false);assert.equal(revealed.blankBlack,false,'revealing a slide clears blackout');
 assert.equal(revealed.standby.assetId,asset,'revealing keeps the chosen standby preset');

 const slide=base.slides[0],style=base.style;
 const shownStandby=stageMarkup(slide,style,{blank:true,standby,blankBlack:false});
 assert.match(shownStandby.html,/stage-canvas blank has-standby/);
 assert.match(shownStandby.html,/class="stage-standby"[^>]+src="\/api\/assets\/0123456789abcdef"/);
 const shownBlack=stageMarkup(slide,style,{blank:true,standby,blankBlack:true});
 assert.doesNotMatch(shownBlack.html,/stage-standby/);assert.doesNotMatch(shownBlack.html,/has-standby/);
 const shownTransparent=stageMarkup(slide,style,{blank:true,standby,blankBlack:false,transparent:true});
 assert.doesNotMatch(shownTransparent.html,/stage-standby/,'transparent OBS output stays see-through when hidden');
 const lowerBlank=lowerThirdMarkup(slide,style,{blank:true});
 assert.doesNotMatch(lowerBlank,/stage-standby/);
});

test('Markdown parser renders blocks, inline styles, strips cleanly and escapes XSS payloads',()=>{
 const md='# Main Title\n## Section\nA **bold** and *italic* ==key== `tag` line\n> Faith comes by hearing\n- First bullet\n- Second bullet\n1. Step one\n2. Step two\n---\n<script>alert(1)</script> <img src=x onerror=alert(2)>';
 const blocks=parseSlideMarkdown(md);
 assert.equal(blocks[0].type,'h1');
 assert.equal(blocks[1].type,'h2');
 assert.equal(blocks[2].type,'p');
 assert.equal(blocks[3].type,'quote');
 assert.equal(blocks[4].type,'ul');
 assert.equal(blocks[5].type,'ol');
 assert.equal(blocks[6].type,'hr');
 const html=renderMarkdownHtml(md,{bodySize:56,bodyColor:'#ffffff'});
 assert.match(html,/class="md-h1"/);
 assert.match(html,/class="md-h2"/);
 assert.match(html,/<strong>bold<\/strong>/);
 assert.match(html,/<em>italic<\/em>/);
 assert.match(html,/class="md-mark">key<\/mark>/);
 assert.match(html,/class="md-pill">tag<\/code>/);
 assert.match(html,/class="md-quote"/);
 assert.match(html,/data-base-size="/);
 assert.ok(!/<script/i.test(html),'script tag must be escaped');
 assert.ok(!/<img/i.test(html),'img tag must be escaped');
 assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);

 const stripped=stripMarkdown('## Grace\n**Saved** by ==faith==\n- Love\n> Peace');
 assert.ok(!stripped.includes('##')&&!stripped.includes('**')&&!stripped.includes('=='));
 assert.match(stripped,/Grace/);assert.match(stripped,/Saved by faith/);assert.match(stripped,/Peace/);

 const plain=markdownBlocksPlain(md,4,40);
 assert.equal(plain.length,4);
 assert.ok(plain.every(b=>b.text.length<=40));
});

test('Core themes, highlightPalette (no gold) and cleanTextSlide keep defaults backward-compatible',()=>{
 for(const id of ['obsidian','cobalt','ember','alabaster','midnight','forest','plum','parchment']){
  assert.ok(THEMES[id],'theme '+id+' exists');
 }
 const palette=highlightPalette({theme:'obsidian'});
 assert.ok(palette.length>=6);
 assert.ok(!palette.some(p=>/gold/i.test(p.name)),'no gold in highlight palette');

 const legacy=cleanTextSlide({id:'old',heading:'Welcome',body:'Hello church'});
 assert.equal(legacy.markdown,false);
 assert.equal(legacy.headerStyle,'plain');
 assert.equal(legacy.display,'standard');
 assert.equal(legacy.valign,'center');
 assert.equal(legacy.shadow,'none');
 assert.equal(legacy.scrim,'none');

 const rich=cleanTextSlide({
  id:'r1',kicker:'SUNDAY',heading:'Faith Moves Mountains',subtitle:'Mark 11:23',
  body:'## Three truths\n- **Pray** boldly\n- ==Believe== fully',
  layout:'image-left',headerStyle:'banner',headerColor:'#38bdf8',display:'caps',
  align:'left',valign:'bottom',lineHeight:1.6,tracking:0.05,shadow:'strong',
  scrim:'card',scrimColor:'#0f141b',scrimOpacity:75,markdown:true,image:'0123456789abcdef'
 });
 assert.equal(rich.kicker,'SUNDAY');
 assert.equal(rich.layout,'image-left');
 assert.equal(rich.headerStyle,'banner');
 assert.equal(rich.display,'caps');
 assert.equal(rich.valign,'bottom');
 assert.equal(rich.lineHeight,1.6);
 assert.equal(rich.tracking,0.05);
 assert.equal(rich.shadow,'strong');
 assert.equal(rich.scrim,'card');
 assert.equal(rich.scrimOpacity,75);
 assert.equal(rich.markdown,true);

 const deck=makeDeck(cleanDraft({schema:1,passage:'',includePassage:false,textSlides:[rich]}));
 const stage=stageMarkup(deck[0],{theme:'obsidian',font:'sans',fontSize:96},{});
 assert.match(stage.html,/header-banner/);
 assert.match(stage.html,/display-caps/);
 assert.match(stage.html,/valign-bottom/);
 assert.match(stage.html,/shadow-strong/);
 assert.match(stage.html,/scrim-card/);
 assert.match(stage.html,/layout-image-left/);
 assert.match(stage.html,/text-split-media/);
 assert.match(stage.html,/class="md-h2"/);
 assert.match(stage.html,/class="md-mark"/);

 const lt=lowerThirdMarkup(deck[0],{theme:'obsidian',font:'sans'},{});
 assert.ok(!lt.includes('##')&&!lt.includes('**')&&!lt.includes('=='),'lower third strips markdown');
 assert.match(lt,/Three truths/);

 assert.ok(SLIDE_PRESETS.length>=6);
});

test('Markdown formatting toolbar wraps selections and toggles line prefixes cleanly',()=>{
 const makeTa=(value,s,e)=>({value,selectionStart:s,selectionEnd:e,focus(){},setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;}});
 const ta1=makeTa('Praise the Lord',7,10);
 assert.equal(applyMarkdownFormat(ta1,'bold'),'Praise **the** Lord');
 const ta2=makeTa('First point\nSecond point',0,24);
 assert.equal(applyMarkdownFormat(ta2,'ul'),'- First point\n- Second point');
 assert.equal(applyMarkdownFormat(ta2,'ul'),'First point\nSecond point');
 const ta3=makeTa('Heading',0,7);
 assert.equal(applyMarkdownFormat(ta3,'h2'),'## Heading');
 const ta4=makeTa('key',0,3);
 assert.equal(applyMarkdownFormat(ta4,'mark'),'==key==');
});

test('Song store populates preview snippets and migrates older SQLite DBs without preview column',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'wordlight-v2-songs-'));
 try{
  const store=createSongStore({dataDir:dir});
  const song=editSong(newSong('Grace Like Rain'),{
   meta:{artist:'Worship Team',status:'checked'},
   lyrics:'[Verse 1]\nAmazing grace how sweet the sound\nThat saved a wretch like me\n\n[Chorus]\nHallelujah grace like rain\nFalls down on me\n\n[Bridge]\nI once was lost',
   arrangement:'Verse 1, Chorus, Bridge'
  });
  await store.save(song);

  const browse=await store.search({query:''});
  assert.equal(browse.items.length,1);
  assert.equal(browse.items[0].preview.first,'Amazing grace how sweet the sound');
  assert.equal(browse.items[0].preview.second,'That saved a wretch like me');
  assert.equal(browse.items[0].preview.chorus,'Hallelujah grace like rain');
  assert.deepEqual(browse.items[0].preview.order,['Verse 1','Chorus','Bridge']);

  const matched=await store.search({query:'grace like rain'});
  assert.equal(matched.items[0].section,'Chorus');
  assert.equal(matched.items[0].line,'Hallelujah grace like rain');
  assert.equal(matched.items[0].nextLine,'Falls down on me');

  // Cards, compact and split view markup helpers render expected previews and pills.
  const btn=(t,a)=>'<button data-action="'+a+'">'+t+'</button>';
  const cardsHtml=songResultsMarkup({state:{items:browse.items,total:1,native:1,freeshow:0,query:'',error:''},view:'cards',selectedId:'',highlightIndex:0,button:btn});
  assert.match(cardsHtml,/Amazing grace how sweet the sound/);
  assert.match(cardsHtml,/Chorus:/);
  assert.match(cardsHtml,/data-action="song-peek-section"[^>]*data-section="Bridge"/);
  const splitHtml=songSplitPreviewMarkup({song,hit:matched.items[0],loading:false,creditLine:'Worship Team'});
  assert.match(splitHtml,/data-action="song-jump-position" data-position="1"/);
  assert.match(splitHtml,/Falls down on me/);

  store.close();

  // Simulate an older pre-2.0 songs.db lacking the preview column and verify migration backfills it.
  const oldDir=await mkdtemp(path.join(tmpdir(),'wordlight-v2-olddb-'));
  try{
   await mkdir(path.join(oldDir,'songs'),{recursive:true});
   const dbPath=path.join(oldDir,'songs','songs.db');
   const raw=new DatabaseSync(dbPath);
   raw.exec(`
    CREATE TABLE songs (
     seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, title TEXT NOT NULL,
     author TEXT NOT NULL, artist TEXT NOT NULL, ccli TEXT NOT NULL, collection TEXT NOT NULL,
     category TEXT NOT NULL, status TEXT NOT NULL, modified INTEGER NOT NULL, uses INTEGER NOT NULL DEFAULT 0,
     base_rank INTEGER NOT NULL DEFAULT 0, head TEXT NOT NULL, all_lyrics TEXT NOT NULL,
     squeezed TEXT NOT NULL, dedupe_key TEXT NOT NULL, lines_json TEXT NOT NULL, song_json TEXT NOT NULL
    );
    CREATE TABLE removed_songs (id TEXT PRIMARY KEY, title TEXT NOT NULL, removed_at INTEGER NOT NULL, song_json TEXT NOT NULL);
    CREATE VIRTUAL TABLE songs_fts USING fts5(head, all_lyrics, content='songs', content_rowid='seq', tokenize='unicode61');
    CREATE VIRTUAL TABLE songs_squeezed_fts USING fts5(squeezed, content='songs', content_rowid='seq', tokenize='trigram');
   `);
   const lines=JSON.stringify([['Opening line one','opening line one','Verse 1',0,0],['Opening line two','opening line two','Verse 1',0,0],['Chorus line one','chorus line one','Chorus',1,0]]);
   raw.prepare('INSERT INTO songs (id,title,author,artist,ccli,collection,category,status,modified,uses,base_rank,head,all_lyrics,squeezed,dedupe_key,lines_json,song_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('wl-legacy1','Legacy Song','','Choir','','','Hymns','checked',1000,0,20,'legacy song','opening line one chorus line one','legacy','legacy|opening',lines,JSON.stringify({...song,id:'wl-legacy1',title:'Legacy Song'}));
   raw.close();

   const migrated=createSongStore({dataDir:oldDir});
   const res=await migrated.search({query:''});
   assert.equal(res.items.length,1);
   assert.equal(res.items[0].preview.first,'Opening line one');
   assert.equal(res.items[0].preview.chorus,'Chorus line one');
   assert.deepEqual(res.items[0].preview.order,['Verse 1','Chorus']);
   // Phonetic FTS migration backfilled older rows too ("korus" finds "Chorus line one").
   const phRes=await migrated.search({query:'korus line'});
   assert.equal(phRes.items[0]?.id,'wl-legacy1');
   assert.equal(phRes.items[0]?.match,'heard');
   migrated.close();
   const check=new DatabaseSync(dbPath,{readOnly:true});
   try{assert.equal(check.prepare('PRAGMA integrity_check').get().integrity_check,'ok');}finally{check.close();}
  }finally{await rm(oldDir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});}
 }finally{await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});}
});

// ---- End-to-end headless Chrome tests for WordLight 2.0 Studio & Output ----
const browserPath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p));
if(!browserPath&&process.env.WORDLIGHT_RELEASE_CHECK)throw new Error('The release check needs Chrome or Edge for the v2 studio tests.');
const skipBrowser=browserPath?false:'No Chrome or Edge on this computer';
const port=18862,debugPort=18863,site='http://127.0.0.1:'+port+'/';

describe('Studio 2.0 browser',{skip:skipBrowser},()=>{
let bDir,bServer,bChrome,bSocket,bNextId=0;const bWaiting=new Map(),bErrors=[];

function cdp(method,params={}){const id=++bNextId;bSocket.send(JSON.stringify({id,method,params}));return new Promise((resolve,reject)=>bWaiting.set(id,{resolve,reject}));}
async function run(expr){const r=await cdp('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function until(expr,what){for(let i=0;i<160;i++){if(await run(expr))return;await wait(50);}assert.fail('Timed out waiting for '+what);}
async function dblClick(selector){
 const box=await run('(()=>{const el=document.querySelector('+JSON.stringify(selector)+');el.scrollIntoView({block:"center"});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()');
 for(const count of [1,2]){
  for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,x:box.x,y:box.y,button:'left',clickCount:count});
 }
}

before(async()=>{
 bDir=await mkdtemp(path.join(tmpdir(),'wordlight-v2-browser-'));
 await mkdir(path.join(bDir,'data','bibles','kjv'),{recursive:true});
 await writeFile(path.join(bDir,'data','bibles','kjv','manifest.json'),JSON.stringify({id:'kjv',abbreviation:'KJV',name:'King James Version',credit:'Public Domain',verses:3}));
 await writeFile(path.join(bDir,'data','bibles','kjv','JHN.json'),JSON.stringify([['In the beginning was the Word','The same was in the beginning','All things were made by him']]));
 bServer=spawn(process.execPath,['server.mjs','--no-open'],{cwd,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(port+5),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:path.join(bDir,'data'),WORDLIGHT_FREESHOW_INDEX:path.join(bDir,'none.json')},stdio:'ignore'});
 for(let i=0;i<60;i++){try{if((await fetch(site+'api/health')).ok)break;}catch{}await wait(100);}
 const songA=editSong(newSong('Alpha Grace'),{meta:{artist:'Choir A',status:'checked'},lyrics:'[Verse 1]\nAlpha opening line one\nAlpha opening line two\n\n[Chorus]\nAlpha chorus soaring high\n\n[Bridge]\nAlpha bridge forever',arrangement:'Verse 1, Chorus, Bridge'});
 const songB=editSong(newSong('Beta Praise'),{meta:{artist:'Choir B',status:'checked'},lyrics:'[Verse 1]\nBeta opening line one\n\n[Chorus]\nBeta chorus rejoicing',arrangement:'Verse 1, Chorus'});
 const songC=editSong(newSong('Ẹ ṣe Baba'),{meta:{artist:'Choir C',status:'checked'},lyrics:'[Verse 1]\nẸ ṣe Baba, Kábíyèsí\nWorthy is the Lamb',arrangement:'Verse 1'});
 for(const song of [songA,songB,songC]){
  await fetch(site+'api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song})});
 }
 bChrome=spawn(browserPath,['--headless=new','--remote-debugging-port='+debugPort,'--user-data-dir='+path.join(bDir,'browser'),'--no-first-run','--disable-gpu','--window-size=1440,900','about:blank'],{stdio:'ignore'});
 let target;for(let i=0;i<100&&!target;i++){try{target=(await (await fetch('http://127.0.0.1:'+debugPort+'/json')).json()).find(t=>t.type==='page');}catch{}await wait(100);}
 bSocket=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>{bSocket.onopen=r;});
 bSocket.onmessage=ev=>{const m=JSON.parse(ev.data);if(m.id&&bWaiting.has(m.id)){const w=bWaiting.get(m.id);bWaiting.delete(m.id);w.resolve(m.result||{});}if(m.method==='Runtime.exceptionThrown')bErrors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);};
 await cdp('Runtime.enable');await cdp('Page.enable');
 await cdp('Page.navigate',{url:site});
 await until("document.querySelector('[data-action=settings-open]')!==null",'studio loaded');
});

after(async()=>{
 bSocket?.close();bChrome?.kill();bServer?.kill();await wait(400);await rm(bDir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});
});

test('Studio 2.0: song cards show previews & pills, in-place song swap creates zero extra items, scratch preview keeps rundown clean',async()=>{
 // Start in a new empty item, switch to Songs tab.
 await run("document.querySelector('[data-action=item-new]').click()");
 await run("document.querySelector('[data-tab=songs]').click()");
 await until("document.querySelectorAll('.song-card').length>=2",'song preview cards');
 const cardsText=await run("document.querySelector('#songResults').innerText");
 assert.match(cardsText,/Alpha opening line one/);
 assert.match(cardsText,/Alpha chorus soaring high/);
 assert.match(cardsText,/Bridge/);

 const itemsBefore=await run("document.querySelectorAll('#rundown .item-row').length");
 // Click Alpha Grace -> fills current empty item in place.
 await run("[...document.querySelectorAll('[data-action=song-peek]')].find(b=>b.innerText.includes('Alpha Grace')).click()");
 await until("document.querySelector('#preview').innerText.includes('Alpha opening line one')",'Alpha Grace in preview');
 assert.equal(await run("document.querySelectorAll('#rundown .item-row').length"),itemsBefore,'no extra item created');

 // Now ALREADY in a Song item (Alpha Grace), pick Beta Praise -> replaces IN PLACE, zero extra items!
 await run("[...document.querySelectorAll('[data-action=song-peek]')].find(b=>b.innerText.includes('Beta Praise')).click()");
 await until("document.querySelector('#preview').innerText.includes('Beta opening line one')",'Beta Praise in preview');
 assert.equal(await run("document.querySelectorAll('#rundown .item-row').length"),itemsBefore,'replacing song in a Song item creates zero extra items');

 // Switch to Split preview view and verify full lyrics sections render.
 await run("document.querySelector('[data-action=song-view][data-view=split]').click()");
 await until("document.querySelectorAll('.song-split-sec').length>=2",'split preview sections');
 assert.match(await run("document.querySelector('#songSplit').innerText"),/Beta chorus rejoicing/);
 // ArrowDown in Split view previews via scratch without overwriting the item's song (R2).
 await run("const q=document.querySelector('#songQuery');q.focus();q.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));");
 await until("document.querySelector('#previewCaption').innerText.includes('not in show')",'arrow key in split view uses scratch preview');
 assert.match(await run("document.querySelector('#songsInItem').innerText"),/Beta Praise/,'planned song in item stays untouched while arrowing in Split view');
 await run("document.querySelector('[data-action=song-scratch-close]').click()");
 await run("document.querySelector('[data-action=song-view][data-view=cards]').click()");

 // Double-clicking a section pill ("Bridge" on Alpha Grace) sends Bridge straight to screen!
 await dblClick(".song-pill[data-section='Bridge']");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes('Alpha bridge forever'))",'double-click section pill to send Bridge');

 // Switch to a Presentation item, then click a song -> opens non-destructive scratch preview (rundown untouched!).
 await run("document.querySelector('[data-tab=slides]').click()");
 await run("document.querySelector('[data-action=template-content]').click()");
 await until("document.querySelector('#textHeading')!==null",'presentation item created');
 const itemsOnPres=await run("document.querySelectorAll('#rundown .item-row').length");
 await run("document.querySelector('[data-tab=songs]').click()");
 await until("document.querySelectorAll('.song-card').length>=2",'song cards back');
 await run("[...document.querySelectorAll('[data-action=song-peek]')].find(b=>b.innerText.includes('Beta Praise')).click()");
 await until("document.querySelector('#previewCaption').innerText.includes('not in show')",'scratch preview caption');
 assert.equal(await run("document.querySelectorAll('#rundown .item-row').length"),itemsOnPres,'scratch preview leaves rundown untouched');
 await run("document.querySelector('[data-action=song-scratch-close]').click()");
 await until("!document.querySelector('#previewCaption').innerText.includes('not in show')",'scratch preview closed');

 // Type-what-you-hear search in live studio: highlights matched words, shows Sounds like badge, real status count (not stuck Loading), and Escape / Clear resets cleanly.
 await run("{const q=document.querySelector('#songQuery');q.value='eshe baba';q.dispatchEvent(new Event('input',{bubbles:true}));}");
 await until("document.querySelector('#songResults').innerText.includes('Ẹ ṣe Baba')&&document.querySelector('#songResults mark.match-hl')!==null&&document.querySelector('#songResults .match-kind')!==null",'phonetic match with highlight and badge');
 assert.match(await run("document.querySelector('#songStatus').textContent"),/found · 3 in library/,'song status shows real counts instead of stuck Loading');
 assert.equal(await run("document.querySelector('#songClear').hidden"),false,'clear button visible while query is non-empty');
 await run("document.querySelector('#songClear').click()");
 await until("document.querySelector('#songQuery').value===''&&document.querySelectorAll('.song-card').length>=3",'clear button resets song search');
 assert.deepEqual(bErrors,[],'no script errors');
});

test('Studio 2.0: rich slide customizer, Markdown toolbar, presets, double-click rundown send and theme toggle',async()=>{
 await run("document.querySelector('[data-action=item-new]').click()");
 await run("document.querySelector('[data-tab=slides]').click()");
 await run("document.querySelector('[data-action=template-content]').click()");
 await until("document.querySelector('#textHeading')!==null",'slide editor');
 assert.equal(await run("document.querySelector('#textMarkdown').checked"),true,'new slides enable Markdown by default');
 await run("const k=document.querySelector('#textKicker');k.value='SUNDAY SERMON';k.dispatchEvent(new Event('input',{bubbles:true}));");
 await run("const h=document.querySelector('#textHeading');h.value='Walking in Faith';h.dispatchEvent(new Event('input',{bubbles:true}));");
 await run("const b=document.querySelector('#textBody');b.value='## Key Points\\n- **Trust** God\\n- ==Move== forward';b.dispatchEvent(new Event('input',{bubbles:true}));");
 await run("document.querySelector('[data-action=slide-header-style][data-header-style=banner]').click()");
 await until("document.querySelector('#preview .header-banner')!==null&&document.querySelector('#preview .md-h2')!==null&&document.querySelector('#preview .md-mark')!==null",'rich header and Markdown in preview');

 // Apply a preset ("Big statement") and verify classes update.
 await run("document.querySelector('[data-action=slide-preset][data-preset=big-statement]').click()");
 await until("document.querySelector('#preview .layout-statement')!==null&&document.querySelector('#preview .header-pill')!==null",'preset applied');

 // Double-click the rundown item itself to send its first slide straight to live!
 await dblClick("#rundown .item-row.selected");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.heading||'')==='Walking in Faith')",'double-click rundown item sends to live');

 // Verify Dark/Light UI booth toggle persists cleanly.
 assert.equal(await run("document.documentElement.dataset.uiTheme"),'dark');
 await run("document.querySelector('#uiThemeToggle').click()");
 assert.equal(await run("document.documentElement.dataset.uiTheme"),'light');
 await run("document.querySelector('#uiThemeToggle').click()");
 assert.equal(await run("document.documentElement.dataset.uiTheme"),'dark');

 // Verify Bible history keeps stable chips, restores notes/verses, and double-clicking sends the clicked passage (R1 + R3).
 await run("document.querySelector('[data-action=item-new]').click()");
 await run("document.querySelector('[data-tab=passage]').click()");
 await until("document.querySelector('#referenceLookup')!==null",'bible tab');
 const lookup=async ref=>{await run("{const i=document.querySelector('#referenceLookup');i.value="+JSON.stringify(ref)+";i.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#lookupButton').click();}");await until("document.querySelector('#preview').innerText.includes("+JSON.stringify(ref)+")",'lookup '+ref);};
 await lookup('John 1:1');
 await lookup('John 1:2');
 await run("document.querySelector('[data-tab=words]').click()");
 await until("document.querySelector('#wordInput')!==null",'words tab');
 await run("{const w=document.querySelector('#wordInput');w.value='beginning';w.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-action=add-word]').click();}");
 await run("document.querySelector('[data-tab=passage]').click()");
 await until("document.querySelector('#referenceLookup')!==null",'bible tab back');
 await lookup('John 1:3');
 await until("document.querySelectorAll('#bibleHistory [data-action=bible-history-open]').length>=2",'history chips');
 // Double-click John 1:2 chip -> must restore its highlight + send John 1:2 (never John 1:3!).
 const j2Sel="#bibleHistory [data-action=bible-history-open][data-history-index='1']";
 assert.match(await run("document.querySelector("+JSON.stringify(j2Sel)+").innerText"),/John 1:2/);
 await dblClick(j2Sel);
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.reference||'')==='John 1:2')",'double-click history chip sends John 1:2');
 const restoredLive=await run("fetch('/api/state').then(r=>r.json()).then(s=>({ref:s.live.slides[s.live.index]?.reference,text:s.live.slides[s.live.index]?.text,words:(s.live.style?.highlights||[]).map(h=>h.word),versePoint:!!s.live.slides[s.live.index]?.versePoint}))");
 assert.equal(restoredLive.ref,'John 1:2');
 assert.match(restoredLive.text,/The same was in the beginning/);
 assert.deepEqual(restoredLive.words,['beginning'],'restored passage brings back its saved word highlight');
 assert.equal(restoredLive.versePoint,true,'restored passage preserves bibleVerses for verse stepping');

 // Re-send the rich Markdown slide and verify lightweight output page renders it identically!
 await run("[...document.querySelectorAll('#rundown .item-row')].find(b=>b.innerText.includes('Walking in Faith')).click()");
 await until("document.querySelector('#preview .header-pill')!==null",'markdown item selected');
 await run("document.querySelector('[data-action=send]').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.heading||'')==='Walking in Faith')",'markdown slide live');

 // Standby holding screen flow: upload a 1x1 PNG, add a Standby preset in Settings, pick it in the toolbar,
 // hide the screen -> standby graphic shows on Live and output, Blackout clears to pure black, Show restores slide with standby intact.
 const tinyPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
 const upRes=await fetch(site+'api/assets?name=praise-poster',{method:'POST',headers:{'Content-Type':'image/png'},body:tinyPng});
 assert.equal(upRes.status,201);
 const assetId=(await upRes.json()).asset.id;
 await run("document.querySelector('[data-action=settings-open]').click()");
 await until("document.querySelector('#standbySection #sbAsset option[value="+JSON.stringify(assetId)+"]')!==null",'standby asset loaded in settings');
 await run(`{
  const n=document.querySelector('#sbName'),a=document.querySelector('#sbAsset'),o=document.querySelector('#sbObsScene');
  n.value='Praise & Worship';n.dispatchEvent(new Event('input',{bubbles:true}));
  a.value=${JSON.stringify(assetId)};a.dispatchEvent(new Event('change',{bubbles:true}));
  o.value='Section · Praise';o.dispatchEvent(new Event('input',{bubbles:true}));
  document.querySelector('[data-extras=sb-add]').click();
 }`);
 await until("document.querySelector('#standbySection .standby-row')?.innerText.includes('Praise & Worship')",'saved standby row');
 // Add a second preset, reorder it up, and edit its name cleanly in Settings.
 await run(`{
  const n=document.querySelector('#sbName'),o=document.querySelector('#sbObsScene');
  n.value='The Word';n.dispatchEvent(new Event('input',{bubbles:true}));
  o.value='Section · Word';o.dispatchEvent(new Event('input',{bubbles:true}));
  document.querySelector('[data-extras=sb-add]').click();
 }`);
 await until("document.querySelectorAll('#standbySection .standby-row').length===2",'two standby presets');
 await run("document.querySelectorAll('#standbySection [data-extras=sb-up]')[1].click()");
 await until("document.querySelector('#standbySection .standby-row strong')?.innerText.includes('The Word')",'reordered second preset to top');
 // Reorder keeps keyboard focus inside #standbySection on the moved preset's enabled arrow (Claude C4).
 assert.equal(await run("document.activeElement?.closest('#standbySection')?.id==='standbySection'&&document.activeElement?.dataset?.extras==='sb-down'"),true,'reorder restores keyboard focus to moved row');
 await run("document.querySelector('#standbySection [data-extras=sb-edit]').click()");
 await until("document.querySelector('#sbName')?.value==='The Word'&&document.querySelector('[data-extras=sb-add]')?.textContent==='Save'",'loaded preset into edit form');
 // Closing Settings via X without saving cancels Edit mode cleanly (Neon C5).
 await run("document.querySelector('[data-action=settings-close]').click()");
 await until("!document.querySelector('#settingsDialog').open",'settings closed from edit mode');
 await run("document.querySelector('[data-action=settings-open]').click()");
 await until("document.querySelector('[data-extras=sb-add]')?.textContent==='Add'&&document.querySelector('#sbName')?.value===''","reopening Settings starts fresh in Add mode");
 await run("document.querySelector('#standbySection [data-extras=sb-edit]').click()");
 await until("document.querySelector('#sbName')?.value==='The Word'&&document.querySelector('[data-extras=sb-add]')?.textContent==='Save'",'loaded preset into edit form again');
 await run("{const n=document.querySelector('#sbName');n.value='Sermon Time';n.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-extras=sb-add]').click();}");
 await until("document.querySelector('#standbySection .standby-row strong')?.innerText.includes('Sermon Time')",'saved edited standby preset name');
 await run("document.querySelector('[data-action=settings-close]').click()");
 await until("[...document.querySelectorAll('#standbySelect option')].some(o=>o.textContent.includes('Praise & Worship'))",'standby option in toolbar');
 await run("{const s=document.querySelector('#standbySelect');s.value=[...s.options].find(o=>o.textContent.includes('Praise & Worship')).value;s.dispatchEvent(new Event('change',{bubbles:true}));}");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.standby?.assetId==="+JSON.stringify(assetId)+")",'standby active on live');
 await run("document.querySelector('#screenToggle').click()");
 await until("document.querySelector('#liveStage .stage-standby')!==null",'standby image shown in live monitor');
 assert.equal(await run("document.querySelector('#liveStage').classList.contains('screen-standby')"),true);
 assert.equal(await run("document.querySelector('#liveStage').classList.contains('screen-hidden')"),false);
 // While Standby is showing, Settings labels other presets "Show now" (Claude U1) and updates live when revealed (Claude U2).
 await run("document.querySelector('[data-action=settings-open]').click()");
 await until("[...document.querySelectorAll('#standbySection .standby-actions .button:first-child')].map(b=>b.textContent).join(',')==='Show now,Showing'",'other preset says Show now while standby is showing');
 const liveHidden=(await (await fetch(site+'api/state')).json()).live;
 await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...liveHidden,updated:Date.now()+2,blank:false,blankBlack:false}})});
 await until("[...document.querySelectorAll('#standbySection .standby-actions .button:first-child')].map(b=>b.textContent).join(',')==='Select,Show now'",'revealing screen updates open Settings standby rows live');
 await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...liveHidden,updated:Date.now()+5,blank:true,blankBlack:false}})});
 await until("[...document.querySelectorAll('#standbySection .standby-actions .button:first-child')].map(b=>b.textContent).join(',')==='Show now,Showing'",'hiding screen updates open Settings standby rows back to Showing');
 // Changing live state while typing in a Standby input defers repaint until focus leaves the field (Claude C6).
 await run("document.querySelector('#sbName').focus()");
 await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...liveHidden,updated:Date.now()+8,blank:false,blankBlack:false}})});
 await wait(120);
 assert.equal(await run("document.activeElement?.id"),'sbName','typing focus preserved while live changed');
 await run("document.querySelector('#sbName').blur()");
 await until("[...document.querySelectorAll('#standbySection .standby-actions .button:first-child')].map(b=>b.textContent).join(',')==='Select,Show now'",'blurring standby input refreshes deferred live state');
 await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...liveHidden,updated:Date.now()+11,blank:true,blankBlack:false}})});
 await until("[...document.querySelectorAll('#standbySection .standby-actions .button:first-child')].map(b=>b.textContent).join(',')==='Show now,Showing'",'restored hidden standby state');
 await run("document.querySelector('[data-action=settings-close]').click()");
 // Enabling OBS sync shows the OBS sync bar and its Settings link opens Settings cleanly (Claude/Neon C1).
 const obsOn=await fetch(site+'api/obs/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:true,url:'ws://127.0.0.1:49999',rules:{scripture:'',song:'',text:'',blank:''}})});
 assert.equal(obsOn.status,200);
 await until("!document.querySelector('#liveObsBar').hidden&&document.querySelector('#liveObsBar .obs-open-settings')!==null",'OBS sync bar visible with Settings link');
 await run("document.querySelector('#liveObsBar .obs-open-settings').click()");
 await until("document.querySelector('#settingsDialog').open===true",'OBS bar Settings button opens Settings dialog');
 await run("document.querySelector('[data-action=settings-close]').click()");
 // Connected OBS with 15 scenes + 11-verse live song keeps Live Monitor >= 180px wide at 1280x720 and 1366x768, and scrolls active verse into view (Claude U8-U10).
 const obsScenes=['Camera 1','Songs','Scripture',...Array.from({length:12},(_,i)=>'Section · '+(i+1))];
 // OBS also holds scenes that are only building blocks; the studio must never list them (15 usable scenes stay 15).
 const blockedScenes=['INPUT - Camera 1','OVERLAY - Timer','CLEAN - Program','Spare (do not take live)'];
 let obsCurrentScene='Camera 1';
 const wsFrame=body=>{const b=Buffer.from(body);return Buffer.concat([b.length<126?Buffer.from([0x81,b.length]):Buffer.from([0x81,126,b.length>>8,b.length&255]),b]);};
 const obsSrv=http.createServer((_,res)=>{res.writeHead(404);res.end();});
 const obsSockets=new Set();
 obsSrv.on('upgrade',(req,sock)=>{
  obsSockets.add(sock);sock.on('close',()=>obsSockets.delete(sock));sock.on('error',()=>{});
  const acc=createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+acc+'\r\nSec-WebSocket-Protocol: obswebsocket.json\r\n\r\n');
  const send=m=>sock.write(wsFrame(JSON.stringify(m)));
  send({op:0,d:{obsWebSocketVersion:'5.5.0',rpcVersion:1}});
  let buf=Buffer.alloc(0);
  sock.on('data',chunk=>{
   buf=Buffer.concat([buf,chunk]);
   while(buf.length>=2){
    const opcode=buf[0]&15;let len=buf[1]&127,off=2;
    if(len===126){if(buf.length<4)break;len=buf.readUInt16BE(2);off=4;}
    if(buf.length<off+4+len)break;
    const mask=buf.subarray(off,off+4),pay=Buffer.from(buf.subarray(off+4,off+4+len));
    for(let i=0;i<pay.length;i++)pay[i]^=mask[i%4];
    buf=buf.subarray(off+4+len);
    if(opcode!==1)continue;
    const {op,d}=JSON.parse(pay.toString('utf8'));
    if(op===1)send({op:2,d:{negotiatedRpcVersion:1}});
    else if(op===6&&d.requestType==='GetSceneList')send({op:7,d:{requestType:'GetSceneList',requestId:d.requestId,requestStatus:{result:true,code:100},responseData:{currentProgramSceneName:obsCurrentScene,currentPreviewSceneName:null,scenes:[...blockedScenes,...obsScenes].map((sceneName,sceneIndex)=>({sceneIndex,sceneName}))}}});
    else if(op===6&&d.requestType==='SetCurrentProgramScene'){
     obsCurrentScene=d.requestData?.sceneName||obsCurrentScene;
     send({op:7,d:{requestType:'SetCurrentProgramScene',requestId:d.requestId,requestStatus:{result:true,code:100}}});
     send({op:5,d:{eventType:'CurrentProgramSceneChanged',eventIntent:4,eventData:{sceneName:obsCurrentScene}}});
    }
   }
  });
 });
 await new Promise(r=>obsSrv.listen(0,'127.0.0.1',r));
 try{
  const obsUrl='ws://127.0.0.1:'+obsSrv.address().port;
  await fetch(site+'api/obs/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:true,url:obsUrl,rules:{scripture:'',song:'',text:'',blank:''}})});
  await until("document.querySelectorAll('#liveObsBar .obs-quick [data-obs-scene]').length===1",'camera shown beside the live copy');
  const longSlides=Array.from({length:11},(_,i)=>({id:'ls-'+i,type:'text',title:"I'm Singing · Verse "+(i+1),text:'Verse '+(i+1)+' words',reference:"I'm Singing · Verse "+(i+1),page:1,song:{entryId:'long-1',title:"I'm Singing",section:'Verse',kind:'verse',number:i+1,position:i}}));
  const savedLive=(await (await fetch(site+'api/state')).json()).live;
  await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...savedLive,updated:Date.now()+15,blank:false,blankBlack:false,index:0,slides:longSlides}})});
  await until("document.querySelectorAll('#liveSongBar [data-action=song-live-jump]').length===11",'11-verse live song bar rendered');
  for(const [w,h] of [[1280,720],[1366,768]]){
   await cdp('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
   await wait(120);
   const m=await run(`(()=>{const f=document.querySelector('#liveStage').getBoundingClientRect(),m=document.querySelector('.main');return {w:Math.round(f.width),h:Math.round(f.height),scrollH:m.scrollHeight,clientH:m.clientHeight};})()`);
   assert.ok(m.w>=180,`Live Monitor width ${m.w}px >= 180px at ${w}x${h} with 15 OBS scenes connected`);
   assert.ok(m.scrollH<=m.clientH+2,`No vertical overflow at ${w}x${h} (${m.scrollH} vs ${m.clientH})`);
  }
  const refused=await fetch(site+'api/obs/scene',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scene:'INPUT - Camera 1'})});
  assert.equal(refused.status,400);assert.match((await refused.json()).error,/INPUT - Camera 1/);assert.equal(obsCurrentScene,'Camera 1','OBS was not asked to change');
  // Every scene is in one panel that never scrolls sideways and leaves the live copy and Hide screen free.
  await cdp('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await run("document.querySelector('[data-obs-all]').click()");
  await until("document.querySelectorAll('#obsScenePanel [data-obs-scene]').length===15",'all 15 OBS scenes in the panel');
  const panel=await run(`(()=>{const p=document.querySelector('#obsScenePanel'),r=p.getBoundingClientRect(),free=s=>r.right<=document.querySelector(s).getBoundingClientRect().left;return {sideways:p.scrollWidth-p.clientWidth,inside:r.left>=0&&r.bottom<=innerHeight,live:free('#liveStage'),hide:free('#screenToggle'),headings:[...p.querySelectorAll('h3')].map(h=>h.textContent)};})()`);
  assert.deepEqual(panel,{sideways:0,inside:true,live:true,hide:true,headings:['Scenes','Section']});
  // Double-click a scene with real mouse events: nothing moves under the cursor, the panel stays, and OBS ends on that exact scene.
  const pointOf=name=>run(`(()=>{const r=[...document.querySelectorAll('#obsScenePanel [data-obs-scene]')].find(b=>b.dataset.obsScene===${JSON.stringify(name)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  const chipPt=await pointOf('Section · 6');
  for(let click=1;click<=2;click++){
   for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,x:chipPt.x,y:chipPt.y,button:'left',clickCount:click});
   if(click===1)await wait(160);
  }
  await until("document.querySelector('#obsScenePanel [data-obs-scene].active')?.dataset.obsScene==='Section · 6'",'double-clicked OBS scene active');
  assert.equal(obsCurrentScene,'Section · 6','double-clicking an OBS scene switches OBS to the exact clicked scene');
  assert.deepEqual(await pointOf('Section · 6'),chipPt,'the clicked scene does not move under the cursor');
  assert.equal(await run("document.querySelector('.obs-now strong').textContent"),'Section · 6','the scene OBS is on is named beside the live copy');
  const quickRow="[...document.querySelectorAll('#liveObsBar .obs-quick [data-obs-scene]')].map(b=>b.dataset.obsScene).join('|')";
  assert.equal(await run(quickRow),'Camera 1|Section · 6','the camera and the scene just picked stay on show');
  // In Live only the full list opens over the next slide, so the slide on screen and Hide screen stay in reach.
  await run("document.querySelector('#liveOnlyToggle').click()");assert.equal(await run("document.querySelector('#obsScenePanel').hidden"),true);
  await run("document.querySelector('[data-obs-all]').click()");
  assert.deepEqual(await run(`(()=>{const p=document.querySelector('#obsScenePanel'),r=p.getBoundingClientRect(),clear=s=>{const b=document.querySelector(s).getBoundingClientRect();return b.right<=r.left||b.top>=r.bottom;};return {shown:!p.hidden,sideways:p.scrollWidth-p.clientWidth,live:clear('#liveStage'),scenes:clear('#liveObsBar')};})()`),{shown:true,sideways:0,live:true,scenes:true});
  await run("document.querySelector('#liveOnlyToggle').click()");await run("document.querySelector('[data-obs-all]').click()");
  // Going back and forth between the two never moves either button.
  await run("document.querySelector('#liveObsBar [data-obs-scene=\"Camera 1\"]').click()");
  await until("document.querySelector('#liveObsBar .obs-quick .active')?.dataset.obsScene==='Camera 1'",'back on the camera in one press');
  assert.equal(await run(quickRow),'Camera 1|Section · 6');
  await fetch(site+'api/obs/pause',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({paused:true})});
  await until("document.querySelector('#liveObsBar .obs-auto-toggle')?.textContent==='Auto: Paused'",'OBS auto paused reflected');
  assert.equal(await run("document.querySelector('#obsScenePanel').hidden"),false,'a status update leaves the panel open');
  // Pressing the preview puts the panel away, and so does Escape.
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',x:700,y:758,button:'left',clickCount:1});await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',x:700,y:758,button:'left',clickCount:1});
  await until("document.querySelector('#obsScenePanel').hidden",'pressing elsewhere closes the panel');
  await run("document.querySelector('[data-obs-all]').click()");
  await run("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  assert.equal(await run("document.querySelector('#obsScenePanel').hidden"),true,'Escape closes the panel');
  await fetch(site+'api/obs/pause',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({paused:false})});
  // Standby can be any scene in OBS: picked once from the list, used on Hide screen, and kept for next time.
  const pickStandby=value=>run(`{const s=document.querySelector('#standbySelect');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change',{bubbles:true}));}`);
  const presetsBefore=(await (await fetch(site+'api/settings')).json()).standbyPresets;
  await until("document.querySelectorAll('#standbySelect option[value^=\"scene:\"]').length===15",'every OBS scene can be standby');
  assert.deepEqual(await run("[...document.querySelectorAll('#standbySelect optgroup')].map(g=>g.label)"),['OBS: Scenes','OBS: Section']);
  await pickStandby('scene:Section · 9');
  await until("document.querySelector('#standbySelect').selectedOptions[0].textContent==='Standby: Section · 9'",'the scene is the standby');
  assert.equal(obsCurrentScene,'Camera 1','OBS stays put while a slide is on screen');
  await run("document.querySelector('#screenToggle').click()");
  for(let i=0;i<40&&obsCurrentScene!=='Section · 9';i++)await wait(50);
  assert.equal(obsCurrentScene,'Section · 9','hiding the screen takes OBS to that scene');
  await pickStandby('__keep');
  await until("(()=>{const s=document.querySelector('#standbySelect');return s.selectedOptions[0].textContent==='Standby: Section · 9'&&s.value.startsWith('sb-');})()",'kept in the list and still chosen');
  const kept=(await (await fetch(site+'api/settings')).json()).standbyPresets;
  assert.deepEqual(kept.map(p=>[p.name,p.obsScene]),[...presetsBefore.map(p=>[p.name,p.obsScene]),['Section · 9','Section · 9']]);
  assert.equal(await run("document.querySelector('#standbySelect option[value=__keep]')"),null,'nothing left to keep');
  await fetch(site+'api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({standbyPresets:presetsBefore})});
  // Apostrophe song title keeps #liveSongBar scrollLeft intact on Hide/Show (Claude C9), while stepping to Verse 10 scrolls it into view (Claude U10).
  await cdp('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await wait(80);
  await run("document.querySelector('#liveSongBar').scrollLeft=160");
  await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...savedLive,updated:Date.now()+18,blank:true,blankBlack:false,index:0,slides:longSlides}})});
  await until("document.querySelector('#liveSongBar').classList.contains('standby-muted')",'song bar muted on hide');
  assert.equal(await run("document.querySelector('#liveSongBar').scrollLeft"),160,'apostrophe song preserves song bar scrollLeft on hide');
  await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...savedLive,updated:Date.now()+20,blank:false,blankBlack:false,index:9,slides:longSlides}})});
  await until("(()=>{const b=document.querySelector('#liveSongBar'),a=b?.querySelector('.button.active');if(!b||!a||!a.textContent.includes('Verse 10'))return false;const r=b.getBoundingClientRect(),q=a.getBoundingClientRect();return q.left>=r.left-1&&q.right<=r.right+1;})()",'Verse 10 scrolled into view in #liveSongBar');
  // Restore original live state and desktop viewport.
  await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...savedLive,updated:Date.now()+25}})});
  await cdp('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  await until("document.querySelector('#liveStage .stage-standby')!==null",'restored standby live state after layout test');
 }finally{
  await fetch(site+'api/obs/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:false})});
  for(const s of obsSockets)s.destroy();
  await new Promise(r=>obsSrv.close(r));
 }

 // Blackout button switches from standby graphic to solid black.
 await run("document.querySelector('#blackoutToggle').click()");
 await until("document.querySelector('#liveStage .stage-standby')===null&&document.querySelector('#blackoutToggle').classList.contains('active')",'blackout clears standby');
 // Clicking Blackout again returns safely to Standby (without flashing a slide), then Show screen restores the slide.
 await run("document.querySelector('#blackoutToggle').click()");
 await until("document.querySelector('#liveStage .stage-standby')!==null",'second blackout click returns to standby');

 // Verify lightweight output shows standby when hidden, and transparent OBS output stays clear.
 await cdp('Page.navigate',{url:site+'?view=output&obs=1'});
 await until("document.querySelector('#outputStage .stage-standby')!==null",'output renders standby image while hidden');
 await cdp('Page.navigate',{url:site+'?view=output&obs=1&transparent=1'});
 await until("document.querySelector('#outputStage .stage-canvas.transparent-canvas.blank')!==null",'transparent output blank');
 assert.equal(await run("document.querySelector('#outputStage .stage-standby')"),null,'transparent output never paints standby image');

 // Navigate back to studio, show screen, and verify output renders rich Markdown slide identically with standby still saved.
 await cdp('Page.navigate',{url:site});
 await until("document.querySelector('[data-action=settings-open]')!==null&&document.querySelector('#screenToggle')&&!document.querySelector('#screenToggle').disabled",'studio reloaded and connected');
 await run("document.querySelector('#screenToggle').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>!s.live.blank&&!s.live.blankBlack&&s.live.standby?.assetId==="+JSON.stringify(assetId)+")",'show screen keeps standby preset');

 // Phone Remote standby picker & blackout UI parity in real browser.
 await fetch(site+'api/remote/password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'standby-pass'})});
 await fetch(site+'api/remote/enabled',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:true})});
 const remoteUrl='http://127.0.0.1:'+(port+5)+'/remote';
 await cdp('Page.navigate',{url:remoteUrl});
 await until("document.querySelector('#password')&&!document.querySelector('#login').hidden",'phone login for standby test');
 await run("document.querySelector('#password').value='standby-pass';document.querySelector('#login').requestSubmit()");
 await until("!document.querySelector('#remote').hidden&&!document.querySelector('#standbyBar').hidden",'phone remote standby bar visible');
 // Heading-only text slides never fall back to "Nothing on screen yet" on Phone Remote.
 assert.notEqual(await run("document.querySelector('#liveTitle').textContent"),'Nothing on screen yet','phone shows real slide title instead of Nothing on screen yet');
 await run("document.querySelector('#blank').click()");
 await until("document.querySelector('#liveLabel').textContent==='STANDBY'&&document.querySelector('#liveStandby').textContent==='Praise & Worship'&&document.querySelector('.live').classList.contains('standby')",'phone shows STANDBY badge, section label, and cyan tally class');
 // Focused #standbyPick stays synced when settings/standby change remotely (Claude R3 + Neon N6), and OBS-only preset shows STANDBY (Claude R5 + Neon N5).
 await run("document.querySelector('#standbyPick').focus()");
 const curSet=await (await fetch(site+'api/settings')).json();
 const obsOnly={id:'sb-obs-only',name:'Sermon Loop',assetId:'',obsScene:'Section · The Word'};
 await fetch(site+'api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...curSet,standbyPresets:[...curSet.standbyPresets,obsOnly]})});
 const curLive=(await (await fetch(site+'api/state')).json()).live;
 await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...curLive,updated:Date.now()+10,blank:true,blankBlack:false,standby:{id:obsOnly.id,label:obsOnly.name,assetId:'',obsScene:obsOnly.obsScene}}})});
 await until("document.querySelector('#standbyPick').value==='sb-obs-only'&&document.querySelector('#liveLabel').textContent==='STANDBY'&&document.querySelector('#liveStandby').textContent==='Sermon Loop'",'focused phone picker syncs to new OBS-only preset via settings SSE');
 await run("document.querySelector('#blackout').click()");
 await until("document.querySelector('#liveLabel').textContent==='BLACK'&&document.querySelector('#blackout').classList.contains('on')",'phone shows BLACK badge on blackout');
 await run("document.querySelector('#blank').click()");
 await until("document.querySelector('#liveLabel').textContent==='SENT · No output'",'phone honestly reports SENT · No output when no screen is open');
 {
  const outAc=new AbortController();
  fetch(site+'api/events?view=output',{signal:outAc.signal}).catch(()=>{});
  try{await until("document.querySelector('#liveLabel').textContent==='LIVE'",'phone shows LIVE once an output is open');}
  finally{outAc.abort();}
 }
 // Unlabeled custom standby (label:'') still inserts Standby: Custom option instead of colliding with Black (Neon N9).
 const customLive=(await (await fetch(site+'api/state')).json()).live;
 await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...customLive,updated:Date.now()+15,blank:true,blankBlack:false,standby:{id:'',label:'',assetId,obsScene:''}}})});
 await until("document.querySelector('#standbyPick').value==='__current'&&document.querySelector('#standbyPick').selectedOptions[0]?.textContent==='Standby: Custom'",'unlabeled custom standby builds Custom option cleanly');
 // With no slides sent (live.count===0), Phone Remote keeps #blank disabled and shows STANDBY rather than LIVE (Neon N5).
 const emptyLive=(await (await fetch(site+'api/state')).json()).live;
 await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...emptyLive,updated:Date.now()+20,slides:[],index:0,blank:false,blankBlack:false}})});
 await until("document.querySelector('#blank').disabled===true&&document.querySelector('#liveLabel').textContent==='STANDBY'",'empty live disables hide/show and shows STANDBY');
 // Restore the rich Markdown slide for the output verification below.
 await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...emptyLive,updated:Date.now()+30,blank:false,blankBlack:false}})});
 await fetch(site+'api/remote/enabled',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:false})});

 await cdp('Page.navigate',{url:site+'?view=output&obs=1'});
 await until("document.querySelector('#outputStage .header-pill')!==null&&document.querySelector('#outputStage .md-mark')!==null",'output renders rich Markdown slide identically');
 assert.deepEqual(bErrors,[],'no script errors');
});

test('Studio 2.3.2: New song in Song item replaces in place, Save to library only leaves rundown untouched, Bible lookup reuses Scripture item, and Clear item resets with Undo',async()=>{
 await cdp('Page.navigate',{url:site});
 await until("document.querySelector('[data-action=settings-open]')!==null",'studio ready');

 // 1. Put a named Song item in place, then add a New song -> replaces IN PLACE with zero extra items and keeps custom name.
 await run("document.querySelector('[data-action=item-new]').click()");
 await run("document.querySelector('[data-tab=songs]').click()");
 await until("document.querySelectorAll('.song-card').length>=2",'song cards');
 await run("[...document.querySelectorAll('[data-action=song-peek]')].find(b=>b.innerText.includes('Alpha Grace')).click()");
 await until("document.querySelector('#preview').innerText.includes('Alpha opening line one')",'Alpha Grace loaded');
 await run("{const d=document.querySelector('#rundown .item-actions');d.open=true;const i=document.querySelector('#itemName');i.value='Worship Songs';i.dispatchEvent(new Event('change',{bubbles:true}));}");
 await until("document.querySelector('#rundown .item-row.selected .item-name').textContent==='Worship Songs'",'item renamed to Worship Songs');

 const itemsBeforeSong=await run("document.querySelectorAll('#rundown .item-row').length");
 // Cancel New song -> zero items created, Worship Songs untouched.
 await run("document.querySelector('[data-action=song-new]').click()");
 await until("document.querySelector('#songDialog').open",'new song dialog open');
 await run("document.querySelector('[data-action=song-editor-close]').click()");
 await until("!document.querySelector('#songDialog').open",'new song dialog closed');
 assert.equal(await run("document.querySelectorAll('#rundown .item-row').length"),itemsBeforeSong,'cancelling New song adds no item');
 assert.match(await run("document.querySelector('#preview').innerText"),/Alpha opening line one/);

 // Save New song from inside Worship Songs -> replaces in place, keeps custom name, zero extra items!
 await run("document.querySelector('[data-action=song-new]').click()");
 await until("document.querySelector('#songDialog').open",'new song dialog open again');
 await run("document.querySelector('#songTitle').value='I Want To See You';document.querySelector('#songLyrics').value='[Verse 1]\\nI want to see you Lord\\nIn a new form in my life';");
 await run("document.querySelector('[data-action=song-editor-save]').click()");
 await until("!document.querySelector('#songDialog').open&&document.querySelector('#preview').innerText.includes('I want to see you Lord')",'new song replaced in place');
 assert.equal(await run("document.querySelectorAll('#rundown .item-row').length"),itemsBeforeSong,'New song inside a Song item creates zero extra items');
 assert.equal(await run("document.querySelector('#rundown .item-row.selected .item-name').textContent"),'Worship Songs','custom item name preserved');
 assert.equal(await run("document.querySelector('[data-action=item-undo]')?.textContent"),'Undo replace song','persistent Undo replace song available under Items');

 // Save to library only -> saves to songs.db, leaves preview and rundown untouched!
 await run("document.querySelector('[data-action=song-new]').click()");
 await until("document.querySelector('#songDialog').open&&document.querySelector('[data-action=song-editor-library-only]')!==null",'library-only button present');
 await run("document.querySelector('#songTitle').value='Library Only Anthem';document.querySelector('#songLyrics').value='[Chorus]\\nSaved straight to library';");
 await run("document.querySelector('[data-action=song-editor-library-only]').click()");
 await until("!document.querySelector('#songDialog').open",'library-only save closed dialog');
 assert.equal(await run("document.querySelectorAll('#rundown .item-row').length"),itemsBeforeSong,'Save to library only creates zero extra items');
 assert.match(await run("document.querySelector('#preview').innerText"),/I want to see you Lord/,'current Song item untouched by Save to library only');
 const libSearch=await (await fetch(site+'api/songs?source=wordlight&q=Library%20Only%20Anthem')).json();
 assert.ok(libSearch.items.some(x=>x.name==='Library Only Anthem'),'Library Only Anthem saved in SQLite library');

 // 2. Bible lookup from a Song / Presentation item reuses existing Scripture item (zero item bloat) and preserves history.
 const itemsBeforeBible=await run("document.querySelectorAll('#rundown .item-row').length");
 await run("document.querySelector('[data-tab=passage]').click()");
 await until("document.querySelector('#referenceLookup')!==null",'Bible tab');
 await run("document.querySelector('#lookupTranslation').value='kjv';document.querySelector('#lookupTranslation').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#referenceLookup').value='John 1:2';document.querySelector('[data-action=lookup]').click();");
 await until("document.querySelector('#preview').innerText.includes('The same was in the beginning')",'John 1:2 loaded');
 assert.equal(await run("document.querySelectorAll('#rundown .item-row').length"),itemsBeforeBible,'lookup from Song item reuses existing Scripture item');

 // Switch to Worship Songs (Song), then look up John 1:3 -> STILL reuses the same Scripture item and saves John 1:2 in history!
 await run("[...document.querySelectorAll('#rundown .item-row')].find(r=>r.querySelector('.item-name').textContent==='Worship Songs').click()");
 await until("document.querySelector('#rundown .item-row.selected .item-name').textContent==='Worship Songs'",'back on Song item');
 await run("document.querySelector('[data-tab=passage]').click()");
 await until("document.querySelector('#referenceLookup')!==null",'Bible tab again');
 await run("document.querySelector('#referenceLookup').value='John 1:3';document.querySelector('[data-action=lookup]').click();");
 await until("document.querySelector('#preview').innerText.includes('All things were made by him')",'John 1:3 loaded');
 assert.equal(await run("document.querySelectorAll('#rundown .item-row').length"),itemsBeforeBible,'second lookup from Song item still creates zero extra items');
 assert.match(await run("document.querySelector('#bibleHistory')?.innerText||''"),/John 1:2/,'previous verse saved in bibleHistory');

 // Explicit "Add passage as new item" still creates a separate Scripture item.
 await run("document.querySelector('#referenceLookup').value='John 1:1';document.querySelector('[data-action=keep-passage]').click();");
 await until("document.querySelectorAll('#rundown .item-row').length==="+(itemsBeforeBible+1),'explicit keep-passage creates a new Scripture item');

 // 3. Clear item resets that Scripture item back to Empty (keeping name) and Undo restores it.
 await run("{const d=document.querySelector('#rundown .item-actions');d.open=true;const i=document.querySelector('#itemName');i.value='Praise Slot';i.dispatchEvent(new Event('change',{bubbles:true}));}");
 await until("document.querySelector('#rundown .item-row.selected .item-name').textContent==='Praise Slot'",'renamed to Praise Slot');
 await run("document.querySelector('[data-action=item-clear]').click()");
 await until("document.querySelector('#rundown .item-row.selected .item-kind').textContent==='Empty'",'item cleared to Empty');
 assert.equal(await run("document.querySelector('#rundown .item-row.selected .item-name').textContent"),'Praise Slot','Clear item keeps item name');
 await run("document.querySelector('[data-action=item-undo]').click()");
 await until("document.querySelector('#rundown .item-row.selected .item-kind').textContent==='Scripture'",'Undo clear restores Scripture');
 assert.deepEqual(bErrors,[],'no script errors');
});

test('Saved graphics: set one up, switch several on and off quickly, type a title, and only what changed moves in OBS',async()=>{
 const live=async()=>(await (await fetch(site+'api/state')).json()).live;
 const tile=name=>"[...document.querySelectorAll('#graphicsDialog .saved-graphic')].find(t=>t.querySelector('strong').textContent==="+JSON.stringify(name)+")";
 await run("document.querySelector('[data-action=graphics-open]').click()");
 await until("document.querySelector('#graphicsDialog').open&&document.querySelector('#graphicsSetup').open",'set-up open while nothing is saved');
 // Save a white screen and a title without words.
 const save=(kind,name,before='')=>run(before+"{const k=document.querySelector('#gSavedKind');k.value='"+kind+"';document.querySelector('#gSavedName').value='"+name+"';document.querySelector('[data-action=graphics-saved-save]').click();}");
 await save('background','White screen',"document.querySelector('#gBgColor').value='#ffffff';");
 await until(tile('White screen')+"!==undefined",'white screen in the list');
 await save('card','Sermon title');
 await until(tile('Sermon title')+"!==undefined",'title in the list');
 await run(tile('Sermon title')+".querySelector('.saved-switch').click()");
 await until("document.querySelector('#toast').innerText.includes('Type the words')",'a title without words says what is missing');
 assert.equal((await live()).graphics.card.visible,false);
 // Typed, then both pressed straight after each other: neither press is lost.
 await run("{const i="+tile('Sermon title')+".querySelector('[data-saved-text=title]');i.value='Walking in faith';"+tile('Sermon title')+".querySelector('.saved-switch').click();"+tile('White screen')+".querySelector('.saved-switch').click();}");
 await until("document.querySelectorAll('#graphicsDialog .saved-graphic.on').length===2",'both on');
 assert.equal((await live()).graphics.card.title,'Walking in faith');
 // The page OBS shows: the title changes while the white screen behind it stays the same element.
 await cdp('Page.navigate',{url:site+'?view=graphics&obs=1'});
 await until("document.querySelector('.graphics-card-title')?.textContent==='Walking in faith'",'title in OBS');
 await run("window.white=document.querySelector('.graphics-background')");
 const now=await live();
 await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...now,updated:Number(now.updated)+1,graphics:{...now.graphics,card:{...now.graphics.card,title:'Second title'},logo:{visible:false}}}})});
 await until("document.querySelector('.graphics-entering .graphics-card-title')?.textContent==='Second title'",'new title comes in');
 assert.equal(await run("document.querySelectorAll('.graphics-leaving').length"),1,'the old title goes out');
 await until("document.querySelectorAll('[data-graphics-kind]').length===2",'the old title is gone');
 assert.equal(await run("document.querySelector('.graphics-background')===window.white"),true,'the picture behind never blinked');
 assert.equal(await run("document.querySelector('.graphics-canvas').firstElementChild===window.white"),true,'and stays behind the title');
 await cdp('Page.navigate',{url:site});
 await until("document.querySelector('[data-action=graphics-open]')!==null",'studio again');
 // The same buttons are in Timer, and taking one off leaves the other.
 await run("document.querySelector('[data-action=timer]').click()");
 await until("document.querySelectorAll('#timerDialog .saved-graphic.on').length===2",'both shown as on in Timer');
 await run("document.querySelector('#timerDialog .saved-switch').click()");
 await until("document.querySelectorAll('#timerDialog .saved-graphic.on').length===1",'white screen off');
 assert.equal((await live()).graphics.background.visible,false);assert.equal((await live()).graphics.card.visible,true);
 // With a real mouse the words are saved as the button goes down, which must not lose the press.
 const pressSwitch=async()=>{
  const at=await run("(()=>{const b=document.querySelectorAll('#timerDialog .saved-switch')[1];b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',...at,button:'left',clickCount:1});await wait(250);
  await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',...at,button:'left',clickCount:1});
 };
 const typeTitle=async text=>{await run("(()=>{const i=document.querySelectorAll('#timerDialog .saved-graphic')[1].querySelector('[data-saved-text=title]');i.focus();i.select();})()");await cdp('Input.insertText',{text});};
 await typeTitle('Third title');await pressSwitch();
 await until("document.querySelectorAll('#timerDialog .saved-graphic.on').length===0",'typing and then pressing takes it off');
 await typeTitle('Fourth title');await pressSwitch();
 await until("document.querySelectorAll('#timerDialog .saved-graphic.on').length===1",'typing and then pressing puts it on');
 assert.equal((await live()).graphics.card.title,'Fourth title');
 assert.deepEqual(bErrors,[],'no script errors');
});

test('Each graphic shows where its ticks say, and can be dragged into place in the preview',async()=>{
 const live=async()=>(await (await fetch(site+'api/state')).json()).live;
 const slide={id:'s1',type:'text',title:'Welcome',text:'Welcome',reference:'Welcome',page:1};
 const start=await live();
 const image=(await (await fetch(site+'api/assets',{method:'POST',headers:{'Content-Type':'image/png','X-Wordlight-Name':'logo.png'},body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')})).json()).asset;
 await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...start,updated:Number(start.updated)+1,slides:[slide],index:0,blank:false,blankBlack:false}})});
 await run("document.querySelector('#timerDialog').close();document.querySelector('[data-action=graphics-open]').click()");
 const tile="[...document.querySelectorAll('#graphicsDialog .saved-graphic')].find(t=>t.querySelector('strong').textContent==='Sermon title')";
 const tick=(field,on)=>run("{const b="+tile+".querySelector('[data-saved-set="+field+"]');if(b.checked!=="+on+")b.click();}");
 await until(tile+"?.classList.contains('on')",'the title is on');
 assert.deepEqual(await run("(()=>{const t="+tile+";return ['onScreen','onObs'].map(f=>t.querySelector('[data-saved-set='+f+']').checked);})()"),[false,true],'OBS only to begin with');
 await tick('onObs',false);
 await until("document.querySelector('#toast').innerText.includes('It has to show somewhere')",'one place always stays ticked');
 assert.equal(await run(tile+".querySelector('[data-saved-set=onObs]').checked"),true);
 await tick('onScreen',true);
 for(let i=0;i<40&&!(await live()).graphics.card.onScreen;i++)await wait(50);
 await tick('onObs',false);
 for(let i=0;i<40&&(await live()).graphics.card.onObs;i++)await wait(50);
 await run("{const s="+tile+".querySelector('[data-saved-set=position]');s.value='top-center';s.dispatchEvent(new Event('change',{bubbles:true}));}");
 for(let i=0;i<40&&(await live()).graphics.card.position!=='top-center';i++)await wait(50);
 const card=(await live()).graphics.card;
 assert.deepEqual([card.onScreen,card.onObs,card.position,card.visible],[true,false,'top-center',true]);
 // Drag the logo with a real mouse: the position and both distances follow, measured from the nearest corner.
 await run("{document.querySelector('#graphicsSetup').open=true;const set=(id,v)=>{document.querySelector(id).value=v;};const a=document.querySelector('#gLogoAsset');if(![...a.options].some(o=>o.value==='"+image.id+"'))a.add(new Option('logo','"+image.id+"'));set('#gLogoAsset','"+image.id+"');set('#gLogoPosition','top-left');set('#gLogoSize','200');set('#gLogoMargin','40');set('#gLogoMarginY','40');document.querySelector('#gLogoAsset').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#gLogoAsset').dispatchEvent(new Event('change',{bubbles:true}));}");
 await until("document.querySelector('#graphicsPreview .graphics-logo')?.getBoundingClientRect().height>5",'the logo in the preview');
 const at=await run("(()=>{const f=document.querySelector('#graphicsPreview');f.scrollIntoView({block:'center'});const c=f.firstElementChild.getBoundingClientRect(),l=f.querySelector('.graphics-logo').getBoundingClientRect();return {x:l.x+l.width/2,y:l.y+l.height/2,s:c.width/1920};})()");
 const mouse=(type,dx,dy)=>cdp('Input.dispatchMouseEvent',{type,x:at.x+dx*at.s,y:at.y+dy*at.s,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
 await mouse('mousePressed',0,0);await mouse('mouseMoved',700,400);await mouse('mouseMoved',1400,700);await mouse('mouseReleased',1400,700);
 const placed=await run("['Position','Margin','MarginY'].map(f=>document.querySelector('#gLogo'+f).value)");
 assert.equal(placed[0],'bottom-right');
 assert.ok(Math.abs(placed[1]-280)<=4&&Math.abs(placed[2]-140)<=4,'dropped where the mouse let go: '+placed);
 await mouse('mouseMoved',0,0);
 assert.deepEqual(await run("['Position','Margin','MarginY'].map(f=>document.querySelector('#gLogo'+f).value)"),placed,'and it stays there afterwards');
 // The projector shows the title over the slide; the OBS pages do not, nor does a projector that was made black.
 const post=async change=>{const now=await live();await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...now,updated:Number(now.updated)+1,...change(now)}})});};
 const title="document.querySelector('.screen-graphics .graphics-card-title')?.textContent";
 await run("window.onbeforeunload=null");
 await cdp('Page.navigate',{url:site+'?view=output'});
 await until(title+"==='Fourth title'",'the title over the slide on the projector');
 assert.ok(await run("document.querySelector('.screen-graphics').getBoundingClientRect().width>=innerWidth-1"),'across the whole slide');
 await post(now=>({graphics:{...now.graphics,timer:{visible:true,onScreen:true,onObs:false,position:'top-left'}},timer:{...now.timer,visible:false,valueMs:90000,running:false}}));
 await until("document.querySelector('.screen-graphics [data-graphics-timer]')?.textContent.includes('1:30')",'its own timer on the projector');
 await post(()=>({blank:true,blankBlack:true}));
 await until("document.querySelector('.screen-graphics')===null",'a black screen is black');
 await post(()=>({blank:false,blankBlack:false}));
 await until(title+"==='Fourth title'",'back with the slide');
 await cdp('Page.navigate',{url:site+'?view=output&obs=1'});
 await until("document.querySelector('#outputStage')?.innerText.includes('Welcome')",'the slide in OBS');
 assert.equal(await run(title),undefined);
 await cdp('Page.navigate',{url:site+'?view=graphics&obs=1'});
 await until("document.querySelector('.graphics-canvas')!==null",'the graphics page');
 assert.equal(await run("document.querySelectorAll('[data-graphics-kind]').length"),0,'nothing of the projector in OBS');
 assert.deepEqual(bErrors,[],'no script errors');
});
});
