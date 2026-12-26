// Two studios open on two computers (the Desk laptop and the church laptop over its tunnel), each in its own browser
// with its own storage. Clicking around in either must never fill the show library with copies.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createShow,addScene,switchScene,sceneDraft,showMarks,mergeShow,cleanLibrary} from './dist/library.mjs';
import {newSong,editSong} from './dist/songs.mjs';

const cwd=path.dirname(fileURLToPath(import.meta.url)),port=18950,site='http://127.0.0.1:'+port+'/';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const browserPath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p));
if(!browserPath&&process.env.WORDLIGHT_RELEASE_CHECK)throw new Error('The release check needs Chrome or Edge for the studio tests. Install one or set CHROME_PATH.');
const skip=browserPath?false:'No Chrome or Edge on this computer';
let dir,server,desk,church;
const outAc=new AbortController();

// One computer: its own browser profile and one studio page.
async function openStudio(name,debugPort){
 if(await fetch('http://127.0.0.1:'+debugPort+'/json').then(()=>true,()=>false))throw new Error('Port '+debugPort+' is still held by a browser from an earlier run. Close it first.');
 const chrome=spawn(browserPath,['--headless=new','--remote-debugging-port='+debugPort,'--user-data-dir='+path.join(dir,name),'--no-first-run','--disable-gpu','--window-size=1600,1000','about:blank'],{stdio:'ignore'});
 let target;for(let i=0;i<100&&!target;i++){try{target=(await (await fetch('http://127.0.0.1:'+debugPort+'/json')).json()).find(t=>t.type==='page');}catch{}await wait(100);}
 const socket=new WebSocket(target.webSocketDebuggerUrl),waiting=new Map(),errors=[];let nextId=0;
 await new Promise(r=>{socket.onopen=r;});
 socket.onmessage=ev=>{const m=JSON.parse(ev.data);if(m.id&&waiting.has(m.id)){waiting.get(m.id)(m.result||{});waiting.delete(m.id);}if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(m.params.args.map(a=>a.description||a.value).join(' '));if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);};
 const cdp=(method,params={})=>{const id=++nextId;socket.send(JSON.stringify({id,method,params}));return new Promise(r=>waiting.set(id,r));};
 const run=async expression=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 const until=async(expression,what)=>{for(let i=0;i<200;i++){if(await run(expression))return;await wait(50);}assert.fail(name+': timed out waiting for '+what);};
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Page.navigate',{url:site});
 const studio={name,run,until,errors,
  saved:()=>until("document.querySelector('#saveStatus').textContent.startsWith('Saved on this computer')",'its save to finish'),
  click:selector=>run('document.querySelector('+JSON.stringify(selector)+').click()'),
  itemNames:()=>run("[...document.querySelectorAll('#rundown .item-row .item-name')].map(n=>n.textContent)"),
  selected:()=>run("document.querySelector('#rundown .item-row.selected .item-name').textContent"),
  openItem:name=>run("[...document.querySelectorAll('#rundown .item-row')].find(r=>r.querySelector('.item-name').textContent==="+JSON.stringify(name)+").querySelector('.item-name').click()"),
  newItem:()=>run("document.querySelector('[data-action=item-new]').click()"),
  rename:name=>run("(()=>{document.querySelector('#rundown .item-actions').open=true;const i=document.querySelector('#itemName');i.value="+JSON.stringify(name)+";i.dispatchEvent(new Event('change',{bubbles:true}));})()"),
  words:text=>run("(()=>{if(!document.querySelector('#passageText'))document.querySelector('[data-tab=passage]').click();const p=document.querySelector('#passageText');p.value="+JSON.stringify(text)+";p.dispatchEvent(new Event('input',{bubbles:true}));})()"),
  title:text=>run("(()=>{const t=document.querySelector('#sessionTitle');t.value="+JSON.stringify(text)+";t.dispatchEvent(new Event('input',{bubbles:true}));})()"),
  close:async()=>{const gone=new Promise(r=>chrome.once('exit',r));cdp('Browser.close');await Promise.race([gone,wait(3000)]);chrome.kill();}};
 await until("document.querySelector('[data-action=settings-open]')!==null",'the studio to open');await studio.saved();
 return studio;
}
const library=async()=>(await (await fetch(site+'api/state')).json()).library;
const items=show=>show.scenes.map(s=>s.name);
const COPY='(copy from this tab)',copies=lib=>lib.shows.filter(s=>s.draft.title.includes(COPY));

before(async()=>{
 if(skip)return;
 dir=await mkdtemp(path.join(tmpdir(),'wordlight-two-studios-'));
 server=spawn(process.execPath,['server.mjs','--no-open'],{cwd,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(port+5),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:path.join(dir,'data'),WORDLIGHT_FREESHOW_INDEX:path.join(dir,'none.json')},stdio:'ignore'});
 for(let i=0;i<60;i++){try{if((await fetch(site+'api/health')).ok)break;}catch{}await wait(100);}
 [desk,church]=await Promise.all([openStudio('desk',18951),openStudio('church',18952)]);
});
after(async()=>{
 outAc.abort();if(skip)return;
 await Promise.all([desk?.close(),church?.close()]);server?.kill();await wait(500);await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});
});


// One show with three items, and an independent copy of it for each laptop.
function threeItems(){
 const show=createShow('Service');show.scenes[0].name='Songs';show.draft.passage='song words';
 for(const name of ['Sermon','Notices']){const scene=addScene(show,name);scene.draft.passage=name+' words';switchScene(show,scene.id);}
 switchScene(show,show.scenes[0].id);return show;
}
const both=()=>{const was=threeItems();return {was:showMarks(was),mine:structuredClone(was),theirs:structuredClone(was),ids:was.scenes.map(s=>s.id)};};
const wordsIn=show=>Object.fromEntries(show.scenes.map(s=>[s.name,sceneDraft(show,s.id).passage]));

test('Looking at another item or slide is not an edit, and each laptop keeps its own place',()=>{
 const {was,mine,theirs,ids}=both();switchScene(mine,ids[1]);mine.draft.previewId='passage-1';theirs.draft.previewId='passage-2';
 const r=mergeShow(was,mine,theirs);
 assert.deepEqual([r.conflict,r.changed],[false,false]);assert.equal(r.show.activeSceneId,ids[1]);assert.equal(r.show.draft.previewId,'passage-1');
 assert.deepEqual(wordsIn(r.show),wordsIn(theirs));assert.equal(r.show.updated,theirs.updated);
});
test('Edits to different items, a new item, a removed item and a new title all end up in the one show',()=>{
 const {was,mine,theirs,ids}=both();
 mine.draft.passage='my song words';mine.draft.title='Thanksgiving';const added=addScene(mine,'Offering');
 switchScene(theirs,ids[1]);theirs.draft.passage='their sermon words';theirs.scenes=theirs.scenes.filter(s=>s.id!==ids[2]);
 const r=mergeShow(was,mine,theirs);
 assert.deepEqual([r.conflict,r.changed],[false,true]);assert.equal(r.show.draft.title,'Thanksgiving');
 assert.deepEqual(wordsIn(r.show),{Songs:'my song words',Offering:'',Sermon:'their sermon words'});
 assert.ok(r.show.scenes.some(s=>s.id===added.id));assert.ok(r.show.updated>theirs.updated);
 cleanLibrary({format:'wordlight-library',version:1,activeShowId:r.show.id,shows:[r.show]});
});
test('An item removed on one laptop and edited on the other is kept',()=>{
 for(const flip of [false,true]){
  const {was,mine,theirs,ids}=both(),[remover,editor]=flip?[theirs,mine]:[mine,theirs];
  remover.scenes=remover.scenes.filter(s=>s.id!==ids[2]);editor.scenes.find(s=>s.id===ids[2]).draft.passage='edited';
  const r=mergeShow(was,mine,theirs);assert.equal(r.conflict,false);assert.equal(wordsIn(r.show).Notices,'edited');
 }
});
test('Only the same item changed in two ways is a conflict, and the other items still merge',()=>{
 const {was,mine,theirs,ids}=both();
 mine.draft.passage='mine';theirs.draft.passage='theirs';mine.scenes.find(s=>s.id===ids[1]).draft.passage='my sermon';
 const r=mergeShow(was,mine,theirs);
 assert.equal(r.conflict,true);assert.deepEqual(wordsIn(r.show),{Songs:'theirs',Sermon:'my sermon',Notices:'Notices words'});
 theirs.draft.passage='mine';assert.equal(mergeShow(was,mine,theirs).conflict,false,'the same change on both is no conflict');
});

test('An item added on one laptop appears on the other, which stays on its own item',{skip},async()=>{
 await desk.rename('Songs');await church.until("document.querySelector('#rundown .item-name').textContent==='Songs'",'the new item name');
 await desk.newItem();await desk.rename('Sermon');await desk.words('Sermon words');
 await church.until("[...document.querySelectorAll('#rundown .item-name')].some(n=>n.textContent==='Sermon')",'the new item');
 assert.equal(await church.selected(),'Songs');assert.equal(await desk.selected(),'Sermon');
});
test('Clicking around on both laptops makes no copies',{skip},async()=>{
 for(let i=0;i<4;i++)for(const s of [desk,church]){await s.openItem(i%2?'Songs':'Sermon');await s.run("document.querySelector('.slide-card')?.click()");await wait(250);}
 await wait(1500);const lib=await library();assert.equal(lib.shows.length,1,JSON.stringify(lib.shows.map(s=>s.draft.title)));
});
test('Edits made on both laptops at the same moment, to different items, both land in the service',{skip},async()=>{
 await desk.openItem('Songs');await church.openItem('Sermon');await wait(1200);
 await Promise.all([desk.words('Typed on Desk'),church.words('Typed on the church laptop')]);
 for(const s of [desk,church])await s.until("fetch('/api/state').then(r=>r.json()).then(s=>JSON.stringify(s.library).includes('Typed on Desk')&&JSON.stringify(s.library).includes('Typed on the church laptop'))",'both edits');
 await wait(1500);const lib=await library();assert.equal(lib.shows.length,1);
 assert.deepEqual(wordsIn(lib.shows[0]),{Songs:'Typed on Desk',Sermon:'Typed on the church laptop'});
 assert.equal(await church.run("document.querySelector('#passageText').value"),'Typed on the church laptop','the box being typed in is left alone');
});
test('The same item changed on both laptops at the same moment keeps both versions, with one copy',{skip},async()=>{
 await desk.openItem('Songs');await church.openItem('Songs');await wait(1200);
 await Promise.all([desk.words('Desk version'),church.words('Church version')]);await wait(3000);
 const lib=await library(),text=JSON.stringify(lib);
 assert.ok(text.includes('Desk version')&&text.includes('Church version'),'neither version is lost');assert.equal(copies(lib).length,1);assert.equal(lib.shows.length,2);
 assert.deepEqual([desk.errors,church.errors],[[],[]],'no script error in either page');
});
// Another laptop's save must not cut the open editor, or an Undo, off from the show it belongs to.
test('A slide or word being edited still saves after the other laptop saves something else',{skip},async()=>{
 const type=(selector,text)=>desk.run("(()=>{const el=document.querySelector("+JSON.stringify(selector)+");el.focus();el.value="+JSON.stringify(text)+";el.dispatchEvent(new Event('input',{bubbles:true}));})()");
 const otherSaves=async name=>{await church.rename(name);await church.saved();await desk.until("[...document.querySelectorAll('#rundown .item-name')].some(n=>n.textContent==="+JSON.stringify(name)+")",'the other laptop\u2019s change');await wait(300);};
 const reaches=async(text,what)=>{await desk.until("fetch('/api/state').then(r=>r.json()).then(s=>JSON.stringify(s.library).includes("+JSON.stringify(text)+"))",what);};
 await church.openItem('Sermon');await desk.openItem('Songs');await desk.run("document.querySelector('[data-tab=slides]').click()");await desk.run("document.querySelector('[data-action=slide-preset]').click()");
 await type('#textBody','Before');await reaches('Before','the first words');
 await otherSaves('Sermon part 1');
 await type('#textBody','Typed after the other laptop saved');await reaches('Typed after the other laptop saved','the slide words');
 await desk.run("document.querySelector('[data-tab=words]').click()");await type('#wordInput','other');await desk.run("document.querySelector('[data-action=add-word]').click()");
 await desk.until("document.querySelector('#noteOriginal')!==null",'the word editor');await desk.saved();
 await otherSaves('Sermon part 2');
 await type('#noteOriginal','allos');await reaches('allos','the word details');
});
test('Undo in a show that was left for a moment still works after the other laptop saves',{skip},async()=>{
 await church.newItem();await church.rename('To remove');await church.saved();await desk.until("[...document.querySelectorAll('#rundown .item-name')].some(n=>n.textContent==='To remove')",'the new item');
 const open=id=>desk.run("(()=>{const s=document.querySelector('#showSwitcher');s.value="+JSON.stringify(id)+";s.dispatchEvent(new Event('change',{bubbles:true}));})()");
 const service=await desk.run("document.querySelector('#showSwitcher').value"),other=(await library()).shows.find(s=>s.id!==service).id;
 await desk.openItem('To remove');await desk.run("document.querySelector('[data-action=item-remove]').click()");await wait(800);await desk.saved();
 await open(other);await wait(800);await desk.saved();
 await church.openItem('Songs');await church.rename('Songs again');await church.saved();await wait(800);
 await open(service);await desk.run("document.querySelector('[data-action=item-undo]').click()");
 await desk.until("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.find(x=>x.id==="+JSON.stringify(service)+").scenes.some(i=>i.name==='To remove'))",'the item to come back');
 assert.deepEqual([desk.errors,church.errors],[[],[]],'no script error in either page');
});

// On screen mode: one laptop finds and sends songs while the other steps through whatever is on screen.
const state=async()=>(await fetch(site+'api/state')).json();
const deckTitles=s=>s.run("[...document.querySelectorAll('#deck .slide-card .card-title')].map(t=>t.textContent)");
const liveCard=s=>s.run("(()=>{const c=document.querySelector('#deck .slide-card.live-current');return c?{index:Number(c.dataset.liveIndex),pin:c.querySelector('.live-pin')?.textContent,muted:c.classList.contains('standby-muted')}:null;})()");
// A marker on the first card shows whether the strip was drawn again (a redraw makes new cards).
const markStrip=s=>s.run("window.stripMark=document.querySelector('#deck .slide-card');true");
const sameStrip=s=>s.run("document.querySelector('#deck .slide-card')===window.stripMark&&document.body.contains(window.stripMark)");
async function previewSong(s,title){
 await s.run("document.querySelector('[data-tab=songs]').click()");await s.until("document.querySelector('#songQuery')!==null",'the song search box');
 await s.run("(()=>{const q=document.querySelector('#songQuery');q.focus();q.value="+JSON.stringify(title)+";q.dispatchEvent(new Event('input',{bubbles:true}));})()");
 const hit="[...document.querySelectorAll('#songResults .song-hit')].find(h=>h.innerText.includes("+JSON.stringify(title)+"))";
 await s.until(hit+"!==undefined",title+' in song search');await s.run(hit+".querySelector('[data-action=song-peek]').click()");
 await s.until("document.querySelector('#deck').innerText.includes("+JSON.stringify(title)+")",title+' in the preview strip');
}
async function sendFrom(s,title){
 await s.click('[data-action=send]');
 await s.until("fetch('/api/state').then(r=>r.json()).then(x=>x.live.slides[x.live.index]?.song?.title==="+JSON.stringify(title)+")",title+' on screen');
}
const onScreenCards=async(s,title)=>{
 const {live}=await state();
 await s.until("(()=>{const c=[...document.querySelectorAll('#deck .slide-card[data-action=live-deck-jump]')];return c.length==="+live.slides.length+"&&c.every(x=>x.querySelector('.card-title').textContent.includes("+JSON.stringify(title)+"));})()",'the cards of '+title);
 return live;
};
let showsBefore=0;
// An open audience output, as an OBS full-screen source holds it: its own event stream, read until the tests end.
async function openOutput(){
 const r=await fetch(site+'api/events?view=output',{signal:outAc.signal});assert.ok(r.ok);
 (async()=>{for await(const _ of r.body);})().catch(()=>{});
}

test('On screen with nothing sent shows a clean empty strip and a way back to the item',{skip},async()=>{
 for(const [title,lyrics,arrangement] of [['Morning Light Song','[Verse 1]\nMorning first words\n\n[Chorus]\nMorning chorus words\n\n[Verse 2]\nMorning second words','Verse 1, Chorus, Verse 2'],
  ['Evening Star Song','[Verse 1]\nEvening first words\n\n[Chorus]\nEvening chorus words','Verse 1, Chorus'],
  ['Scratch Hymn Song','[Verse 1]\nScratch first words\n\n[Verse 2]\nScratch second words','Verse 1, Verse 2']])
  assert.ok((await fetch(site+'api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song:editSong(newSong(title),{lyrics,arrangement})})})).ok);
 const {live}=await state();
 assert.ok((await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...live,slides:[],index:0,blank:false,updated:Date.now()}})})).ok);
 showsBefore=(await library()).shows.length;
 const deskItem=await desk.selected();
 await desk.click('[data-action=deck-mode-live]');
 await desk.until("document.querySelector('#deck .deck-empty-live')!==null",'the empty On screen strip');
 assert.equal(await desk.run("document.querySelector('#deckCount').textContent"),'Nothing on screen yet');
 assert.equal(await desk.run("document.querySelector('#deckHeadingTitle').textContent"),'On screen');
 assert.equal(await desk.run("document.querySelector('#deckModeDot').hidden"),true,'no dot when nothing is on screen');
 assert.deepEqual(await desk.run("['#deckSelectToggle','.deck-actions [data-action=organize]','#duplicatePreview','#deletePreview','#undoPreview'].map(q=>document.querySelector(q).hidden)"),[true,true,true,true,true],'item tools leave the strip');
 assert.equal(await desk.run("document.querySelector('.deck-hint').textContent"),'Click a slide to show it on screen · ← → Space step');
 assert.equal(await desk.run("document.querySelectorAll('#deck .add-study-card').length"),0);
 assert.equal(await desk.run("document.querySelector('.deck-heading').offsetHeight===document.querySelector('.deck-heading-main').offsetHeight"),true,'the mode switch adds no height to the heading');
 await desk.click('.deck-empty-live [data-action=deck-mode-item]');
 await desk.until("document.querySelector('#deck .add-study-card')!==null",'this item\u2019s strip');
 assert.equal(await desk.run("document.querySelector('#deckSelectToggle').hidden"),false);
 assert.equal(await desk.run("document.querySelector('.deck-hint').textContent"),'Click to preview · Double-click to send');
 assert.equal(await desk.run("localStorage.getItem('wordlight-deck-mode')"),'item');
 assert.equal(await desk.selected(),deskItem);
});
test('A song the church laptop sends from its own item appears on Desk\u2019s On screen strip, and Desk stays on its item',{skip},async()=>{
 await desk.click('[data-action=deck-mode-live]');const deskItem=await desk.selected();
 await church.newItem();await previewSong(church,'Morning Light Song');await sendFrom(church,'Morning Light Song');
 const live=await onScreenCards(desk,'Morning Light Song');
 assert.equal(live.slides.length,3);
 // Nothing that shows a slide is open yet, so the mark says only that it was sent. It changes by itself when one opens.
 await desk.until("document.querySelector('#liveTally').textContent==='SENT · No output open'",'the tally to say no output is open');
 assert.deepEqual(await liveCard(desk),{index:0,pin:'SENT',muted:false});await markStrip(desk);
 assert.equal(await desk.run("document.querySelector('#deckCount').textContent"),'1 / 3 · Sent');
 await openOutput();
 await desk.until("document.querySelector('#deck .slide-card.live-current .live-pin')?.textContent==='ON SCREEN'",'the mark to change once an output opens');
 assert.equal(await sameStrip(desk),true,'the strip is not drawn again');
 assert.deepEqual(await deckTitles(desk),['Verse 1 · Morning Light Song','Chorus · Morning Light Song','Verse 2 · Morning Light Song']);
 assert.equal(await desk.run("document.querySelector('#deckHeadingTitle').textContent"),'On screen · Morning Light Song');
 assert.equal(await desk.run("document.querySelector('#deckCount').textContent"),'1 / 3 · On screen');
 assert.equal(await desk.run("document.querySelector('#deckModeDot').className"),'live-mode-dot live');
 assert.equal(await desk.run("document.querySelector('#deckModeCount').textContent"),'3');
 assert.deepEqual(await liveCard(desk),{index:0,pin:'ON SCREEN',muted:false});
 assert.equal(await desk.run("document.querySelectorAll('#deck [data-slide],#deck .add-study-card').length"),0,'no item cards or add cards');
 assert.equal(await desk.selected(),deskItem,'Desk stays on its own item');
});
test('A click on Desk\u2019s On screen strip shows that slide on both laptops and saves nothing',{skip},async()=>{
 // The church laptop's own save from sending the song settles first, so only a save caused by the click would count.
 await church.saved();await desk.saved();await wait(1500);
 const before=await library();await markStrip(desk);
 await desk.click('#deck .slide-card[data-live-index="2"]');
 await desk.until("fetch('/api/state').then(r=>r.json()).then(x=>x.live.index===2)",'the third slide on screen');
 await church.until("document.querySelector('#liveCaption').textContent.includes('3 / 3')",'the church laptop\u2019s live copy');
 await desk.until("document.querySelector('#deck .slide-card.live-current')?.dataset.liveIndex==='2'",'the mark to move');
 assert.equal(await sameStrip(desk),true,'the strip is not drawn again');
 await wait(1500);const after=await library();
 assert.equal(after.savedAt,before.savedAt,'no save');assert.equal(after.shows.length,showsBefore,'no copies');
});
test('A step on the church laptop moves the mark on Desk\u2019s On screen strip in place',{skip},async()=>{
 await markStrip(desk);
 await church.click('#toolbarPrev');
 await desk.until("document.querySelector('#deck .slide-card.live-current')?.dataset.liveIndex==='1'",'the mark on the second slide');
 assert.deepEqual(await liveCard(desk),{index:1,pin:'ON SCREEN',muted:false});
 assert.equal(await desk.run("document.querySelectorAll('#deck .live-pin').length"),1);
 await church.click('#screenToggle');
 await desk.until("document.querySelector('#deck .slide-card.live-current')?.classList.contains('standby-muted')",'the hidden mark');
 assert.deepEqual(await liveCard(desk),{index:1,pin:'HIDDEN',muted:true});
 assert.equal(await desk.run("document.querySelector('#deckCount').textContent"),'2 / 3 · Hidden');
 assert.equal(await desk.run("document.querySelector('#deckModeDot').className"),'live-mode-dot hidden');
 await church.click('#screenToggle');await desk.until("document.querySelector('#deckCount').textContent==='2 / 3 · On screen'",'the screen back');
 assert.equal(await sameStrip(desk),true,'stepping and hiding never redraw the strip');
});
test('A song previewed on the church laptop leaves Desk\u2019s On screen strip alone until it is sent',{skip},async()=>{
 await markStrip(desk);const scroll=await desk.run("document.querySelector('#deck').scrollLeft");
 // The same Song item now holds the new song, saved to the show: Desk follows the show but not its strip.
 await previewSong(church,'Evening Star Song');
 await desk.until("[...document.querySelectorAll('#rundown .item-name')].some(n=>n.textContent==='Evening Star Song')",'Desk to follow the church laptop\u2019s save');
 await wait(600);
 assert.equal(await sameStrip(desk),true,'the On screen strip is not drawn again');
 assert.equal(await desk.run("document.querySelector('#deck').scrollLeft"),scroll);
 assert.deepEqual((await deckTitles(desk)).map(t=>t.split(' · ')[1]),['Morning Light Song','Morning Light Song','Morning Light Song']);
 await sendFrom(church,'Evening Star Song');
 await onScreenCards(desk,'Evening Star Song');
 assert.equal(await desk.run("document.querySelector('#deckHeadingTitle').textContent"),'On screen · Evening Star Song');
 assert.deepEqual(await liveCard(desk),{index:0,pin:'ON SCREEN',muted:false});
});
test('A song sent from search on a scripture item, without adding it, appears on Desk\u2019s On screen strip',{skip},async()=>{
 await church.newItem();await church.words('In the beginning was the Word');
 await previewSong(church,'Scratch Hymn Song');
 assert.match(await church.run("document.querySelector('#deckHeadingTitle').textContent"),/^Previewing: Scratch Hymn Song/,'previewed from search, not added');
 await sendFrom(church,'Scratch Hymn Song');
 await onScreenCards(desk,'Scratch Hymn Song');
 assert.deepEqual(await deckTitles(desk),['Verse 1 · Scratch Hymn Song','Verse 2 · Scratch Hymn Song']);
});
test('On screen mode stays after a reload, and This item brings back the item\u2019s slides and tools',{skip},async()=>{
 await desk.run("setTimeout(()=>location.reload(),0);true");await wait(800);
 await desk.until("document.querySelector('[data-action=settings-open]')!==null&&document.querySelectorAll('#deck .slide-card[data-action=live-deck-jump]').length===2",'the On screen strip after the reload');
 assert.equal(await desk.run("document.querySelector('#deckModeLive').classList.contains('active')"),true);
 assert.equal(await desk.run("document.querySelector('#deckSelectToggle').hidden"),true);
 await desk.click('[data-action=deck-mode-item]');
 await desk.until("document.querySelector('#deck .add-study-card')!==null",'this item\u2019s strip');
 assert.equal(await desk.run("document.querySelectorAll('#deck [data-action=live-deck-jump],#deck .live-current').length"),0);
 assert.deepEqual(await desk.run("['#deckSelectToggle','.deck-actions [data-action=organize]','#duplicatePreview','#deletePreview'].map(q=>document.querySelector(q).hidden)"),[false,false,false,false]);
 assert.equal(await desk.run("document.querySelector('#deckHeadingTitle').textContent"),'Slides in this item');
 assert.equal((await library()).shows.length,showsBefore,'no copies from any of this');
 assert.deepEqual([desk.errors,church.errors],[[],[]],'no script error in either page');
});
