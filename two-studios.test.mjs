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

const cwd=path.dirname(fileURLToPath(import.meta.url)),port=18950,site='http://127.0.0.1:'+port+'/';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const browserPath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p));
if(!browserPath&&process.env.WORDLIGHT_RELEASE_CHECK)throw new Error('The release check needs Chrome or Edge for the studio tests. Install one or set CHROME_PATH.');
const skip=browserPath?false:'No Chrome or Edge on this computer';
let dir,server,desk,church;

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
 if(skip)return;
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
