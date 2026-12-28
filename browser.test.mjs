// The studio in a real browser, driven with real key presses: the only test that runs dist/app.js. It uses Chrome or
// Edge if one is installed, and is skipped otherwise. Everything runs on test ports with throwaway folders.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {newSong,editSong} from './dist/songs.mjs';

const cwd=path.dirname(fileURLToPath(import.meta.url)),port=18850,debugPort=18851,site='http://127.0.0.1:'+port+'/';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const browserPath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p));
let dir,server,chrome,socket,nextId=0;const waiting=new Map(),pageErrors=[];

function cdp(method,params={}){const id=++nextId;socket.send(JSON.stringify({id,method,params}));return new Promise((resolve,reject)=>waiting.set(id,{resolve,reject}));}
async function run(expression){const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
// What the studio shows when a wait runs out, so a rare failure can be explained from the log alone.
const SEEN="JSON.stringify({toast:document.querySelector('#toast')?.innerText,box:document.querySelector('#referenceLookup')?.value,status:document.querySelector('#lookupStatus')?.textContent,version:document.querySelector('#lookupTranslation')?.value,preview:document.querySelector('#preview')?.innerText.slice(0,80),focus:document.activeElement?.id||document.activeElement?.tagName,page:location.pathname})";
async function until(expression,what){for(let i=0;i<400;i++){if(await run(expression))return;await wait(50);}assert.fail('Timed out waiting for '+what+': '+await run(SEEN).catch(err=>err.message));}
async function key(name,{code=name,text,modifiers=0}={}){
 const keyCode={Enter:13,PageUp:33,PageDown:34,ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40,' ':32,Escape:27,F2:113,k:75}[name]||0;
 await cdp('Input.dispatchKeyEvent',{type:text?'keyDown':'rawKeyDown',key:name,code,text,modifiers,windowsVirtualKeyCode:keyCode});
 await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:name,code,modifiers,windowsVirtualKeyCode:keyCode});
}
const ALT=1,CTRL=2,SHIFT=8;
async function clickOn(selector){
 const box=await run('(()=>{const r=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()');
 for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,x:box.x,y:box.y,button:'left',clickCount:1});
}
const liveState=async()=>{const r=await run("fetch('/api/state').then(r=>r.json()).then(s=>({index:s.live.index,blank:s.live.blank,count:s.live.slides.length,text:s.live.slides[s.live.index]?.text||''}))");return r;};
async function open(){await run('window.__wlOldPage=1').catch(()=>{});await cdp('Page.navigate',{url:site});await until("!window.__wlOldPage&&document.querySelector('[data-action=settings-open]')!==null",'the studio to reach the companion');}
// A release check (WORDLIGHT_RELEASE_CHECK=1, npm run release-check) refuses to skip: these are the only tests of the studio.
if(!browserPath&&process.env.WORDLIGHT_RELEASE_CHECK)throw new Error('The release check needs Chrome or Edge for the studio tests. Install one or set CHROME_PATH.');
const skip=browserPath?false:'No Chrome or Edge on this computer';

before(async()=>{
 if(skip)return;
 dir=await mkdtemp(path.join(tmpdir(),'wordlight-browser-'));
 // A tiny installed Bible, so the phone has a version that needs no internet.
 await mkdir(path.join(dir,'data','bibles','kjv'),{recursive:true});
 await writeFile(path.join(dir,'data','bibles','kjv','manifest.json'),JSON.stringify({id:'kjv',abbreviation:'KJV',name:'King James Version',credit:'Test',verses:1}));
 await writeFile(path.join(dir,'data','bibles','kjv','JHN.json'),JSON.stringify([['In the beginning was the Word'],[],Array.from({length:20},(_,i)=>'Sample verse '+(i+1))]));
 server=spawn(process.execPath,['server.mjs','--no-open'],{cwd,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(port+5),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:path.join(dir,'data'),WORDLIGHT_FREESHOW_INDEX:path.join(dir,'none.json')},stdio:'ignore'});
 for(let i=0;i<60;i++){try{if((await fetch(site+'api/health')).ok)break;}catch{}await wait(100);}
 const song=editSong(newSong('Test Hymn'),{meta:{artist:'Test Choir',status:'book'},lyrics:'[Verse 1]\nFirst unique words here\n\n[Verse 2]\nSecond unique words here\n\n[Verse 3]\nThird unique words here\n\n[Verse 4]\nFourth unique words here',arrangement:'Verse 1, Verse 2, Verse 3, Verse 4'});
 await fetch(site+'api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song})});
 chrome=spawn(browserPath,['--headless=new','--remote-debugging-port='+debugPort,'--user-data-dir='+path.join(dir,'browser'),'--no-first-run','--disable-gpu','--window-size=1600,1000','about:blank'],{stdio:'ignore'});
 let target;for(let i=0;i<100&&!target;i++){try{target=(await (await fetch('http://127.0.0.1:'+debugPort+'/json')).json()).find(t=>t.type==='page');}catch{}await wait(100);}
 socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>{socket.onopen=r;});
 socket.onmessage=ev=>{const m=JSON.parse(ev.data);if(m.id&&waiting.has(m.id)){const w=waiting.get(m.id);waiting.delete(m.id);w.resolve(m.result||{});}if(m.method==='Runtime.exceptionThrown')pageErrors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);};
 await cdp('Runtime.enable');await cdp('Page.enable');await open();
});
after(async()=>{
 if(skip)return;
 socket?.close();chrome?.kill();server?.kill();await wait(500);await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});
});

async function searchFor(words){
 await run("document.querySelector('[data-tab=songs]').click()");await until("document.querySelector('#songQuery')!==null",'the search box');
 await run("document.querySelector('#songQuery').focus()");await run("document.querySelector('#songQuery').value='';document.querySelector('#songQuery').dispatchEvent(new Event('input',{bubbles:true}))");
 await cdp('Input.insertText',{text:words});await until("(document.querySelector('.song-hit')?.innerText||'').includes('Test Hymn')",'a search result');
}
test('Enter looks at a song, Alt+Enter in the box sends that song, and the first look changes nothing on screen',{skip},async()=>{
 const before=await liveState();
 await searchFor('third unique');await key('Enter');
 await until("document.querySelector('#preview').innerText.includes('Third unique words')",'the matched verse in the preview');
 assert.deepEqual(await liveState(),before,'looking does not change the screen');
 await searchFor('second unique');await key('Enter',{modifiers:ALT});
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes('Second unique'))",'Alt+Enter to send the song that was typed');
});
test('Reloading with a song on screen still reaches the companion',{skip},async()=>{
 await open();
 assert.match((await liveState()).text,/Second unique/);
 assert.deepEqual(pageErrors,[],'no script error in the page');
});
test('Space and clicker keys step the screen forward wherever the focus was left, and never bring back a hidden screen',{skip},async()=>{
 await run("document.querySelector('[data-action=send]').focus()");
 const start=await liveState();
 await key(' ',{code:'Space',text:' '});await until('fetch(\'/api/state\').then(r=>r.json()).then(s=>s.live.index==='+(start.index+1)+')','Space to move on, not press Send');
 await searchFor('fourth unique');
 await key('PageDown');await until('fetch(\'/api/state\').then(r=>r.json()).then(s=>s.live.index==='+(start.index+2)+')','Page Down from the search box');
 await run("document.querySelector('[data-action=blank]')?.click()");await until('fetch(\'/api/state\').then(r=>r.json()).then(s=>s.live.blank===true)','the screen to hide');
 await run('document.activeElement.blur()');await key('PageUp',{code:'PageUp'});await wait(300);
 assert.equal((await liveState()).blank,true,'a hidden screen stays hidden');
 await run("document.querySelector('[data-action=blank]')?.click()");await until('fetch(\'/api/state\').then(r=>r.json()).then(s=>s.live.blank===false)','the screen to come back');
});
test('A second tab does not lose shows: the first tab follows it instead of replacing its work',{skip},async()=>{
 const shows=await run("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.length)");
 await run("fetch('/api/state').then(r=>r.json()).then(s=>{const next=structuredClone(s.library);next.shows.push({...structuredClone(next.shows[0]),id:'second-tab-show'});next.savedAt=Date.now()+1000;return fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library:next,baseSavedAt:s.library.savedAt||0})});})");
 await clickOn('#setupMenu>summary');await clickOn('[data-action=settings-open]');await run("document.querySelector('#settingsDialog').close()");
 await run("document.querySelector('#sessionTitle').value='Edited in the old tab';document.querySelector('#sessionTitle').dispatchEvent(new Event('input',{bubbles:true}))");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.some(x=>x.id==='second-tab-show'))&&(document.querySelector('#toast').textContent.includes('Another Wordlight tab')||true)",'the show to stay');
 await wait(1200);await until("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.some(x=>x.draft.title==='Edited in the old tab'))",'this tab\u2019s edit to be saved');
 assert.equal(await run("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.length)"),shows+1,'the other tab\u2019s show was kept, with no copy made');
 assert.equal(await run("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.filter(x=>x.draft.title==='Edited in the old tab').length)"),1,'this tab\u2019s edit is in the show itself');
});
test('A new song is saved to the song library as well as the show',{skip},async()=>{
 await run("document.querySelector('[data-tab=songs]').click()");await until("document.querySelector('[data-action=song-new]')!==null",'the New song button');
 await run("document.querySelector('[data-action=song-new]').click()");await until("document.querySelector('#songDialog').open",'the song editor');
 assert.equal(await run("document.querySelector('[data-action=song-editor-save]').textContent"),'Save song');
 assert.equal(await run("document.querySelector('[data-action=song-editor-show-only]').hidden"),true,'one button is enough for a new song');
 await run("document.querySelector('#songTitle').value='Brand New Hymn';document.querySelector('#songLyrics').value='[Verse 1]\\nOne\\nTwo\\nThree\\n\\nFour\\nFive'");
 await run("document.querySelector('[data-action=song-editor-save]').click()");await until("!document.querySelector('#songDialog').open",'the song editor to close');
 await until("fetch('/api/songs?source=wordlight&limit=5&q=Brand%20New%20Hymn').then(r=>r.text()).then(t=>t.includes('Brand New Hymn'))",'the song in the library');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.draft.songs?.some(x=>x.song.title==='Brand New Hymn'&&/^wl-/.test(x.song.id)))",'the show to hold the library copy');
});

// A verse as the phone sends it: on screen, but not part of any item in the studio.
const sendPhoneVerse=async text=>{await run("fetch('/api/state').then(r=>r.json()).then(s=>fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...s.live,blank:false,index:0,showId:undefined,sceneId:undefined,showTitle:'John 3:16',bibleVersion:'kjv',slides:[{...(s.live.slides[0]||{}),id:'passage-0',type:'passage',title:'John 3:16',reference:'John 3:16',text:"+JSON.stringify(text)+"}],style:{...s.live.style,highlights:[],highlightWords:[]},updated:Math.max(Date.now(),s.live.updated||0)+1000}})}))");await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.bibleVersion==='kjv')",'the phone verse');};
test('A word on a verse sent from the phone can be clicked in the Words panel and reaches the screen',{skip},async()=>{
 await open();await run("document.querySelector('[data-tab=words]').click()");
 await sendPhoneVerse('For God so loved the world');
 await until("[...document.querySelectorAll('#liveWords .word-token')].some(b=>b.textContent==='loved')",'the verse on screen in the Words panel');
 await run("[...document.querySelectorAll('#liveWords .word-token')].find(b=>b.textContent==='loved').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.style.highlightWords.includes('loved'))",'the word to light up on screen');
 await until("[...document.querySelectorAll('#liveWords .word-token')].find(b=>b.textContent==='loved')?.classList.contains('highlighted')",'the panel to show the word lit');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});
test('The reference size controls reach the preview and stay after a reload',{skip},async()=>{
 await run("document.querySelector('[data-tab=design]').click()");await until("document.querySelector('#referenceSize')!==null",'the reference size control');
 await run("const s=document.querySelector('#referenceSize');s.value='60';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}))");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.draft.referenceSize===60)",'the size to save');
 await open();await run("document.querySelector('[data-tab=design]').click()");await until("document.querySelector('#referenceSize')?.value==='60'",'the size to come back after a reload');
 await run("const s=document.querySelector('#referenceSize');s.value='30';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}))");
});
test('A repeated label no longer stops a song being edited, and pasted lyrics split at blank lines',{skip},async()=>{
 await run("document.querySelector('[data-tab=songs]').click()");await until("document.querySelector('[data-action=song-new]')!==null",'the New song button');
 await run("document.querySelector('[data-action=song-new]').click()");await until("document.querySelector('#songDialog').open",'the song editor');
 await run("document.querySelector('#songTitle').value='Pasted From WhatsApp';document.querySelector('#songLyrics').value='Line one\\nLine two\\n\\nLine three\\n\\n[Chorus]\\nSing\\n\\n[Chorus]\\nSing'");
 await run("document.querySelector('[data-action=song-editor-save]').click()");await until("!document.querySelector('#songDialog').open",'the song editor to close');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.draft.songs?.some(x=>x.song.title==='Pasted From WhatsApp'))",'the song to save');
 const saved=await run("fetch('/api/state').then(r=>r.json()).then(s=>s.draft.songs.find(x=>x.song.title==='Pasted From WhatsApp').song)");
 assert.deepEqual(saved.sections.map(s=>[s.label,s.slides.length]),[['Verse 1',2],['Chorus',1]]);
 assert.equal(saved.arrangements[0].order.length,3,'the repeated chorus stays in the order');
});
test('The phone: every item in a list, a word lit with a tap, and one tap to an installed Bible when a version fails',{skip},async()=>{
 const post=(p,b)=>fetch(site+'api/remote/'+p,{method:'POST',headers:{'Content-Type':'application/json',Origin:site.slice(0,-1)},body:JSON.stringify(b)});
 assert.equal((await post('password',{password:'sample pass 1'})).status,200);assert.equal((await post('enabled',{enabled:true})).status,200);
 await sendPhoneVerse('For God so loved the world');
 await cdp('Page.navigate',{url:'http://127.0.0.1:'+(port+5)+'/remote'});await until("document.querySelector('#password')!==null&&!document.querySelector('#login').hidden",'the sign-in form');
 await run("document.querySelector('#password').value='sample pass 1';document.querySelector('#login').requestSubmit()");await until("!document.querySelector('#remote').hidden",'the remote');
 await run("document.querySelector('#tab-screen').click()");await until("[...document.querySelectorAll('#liveWords button')].some(b=>b.textContent==='world')",'the words of the slide on screen');
 await run("[...document.querySelectorAll('#liveWords button')].find(b=>b.textContent==='world').click()");
 await until("[...document.querySelectorAll('#liveWords button')].find(b=>b.textContent==='world')?.classList.contains('on')",'the word to show as lit');
 assert.deepEqual((await (await fetch(site+'api/state')).json()).live.style.highlightWords,['world']);
 await run("document.querySelector('#tab-shows').click()");await until("document.querySelectorAll('#items button').length>0",'the item list');
 await run("document.querySelector('#tab-bible').click();document.querySelector('#version').value='nkjv';document.querySelector('#reference').value='John 99:1';document.querySelector('#reference').dispatchEvent(new Event('input',{bubbles:true}))");
 await until("[...document.querySelectorAll('#preview button')].some(b=>b.textContent==='Use KJV')",'the offer of an installed Bible');
 assert.deepEqual(pageErrors,[],'no script error in the page');
 await open();
});
test('The projector page is counted, so a second click never opens a second window, and it hides the cursor and buttons',{skip},async()=>{
 await cdp('Page.navigate',{url:site+'?view=output&projector=1'});await until("document.body?.classList.contains('projector')",'the projector page');
 await until("fetch('/api/bridge/code').then(r=>r.json()).then(d=>d.viewers.projector===1)",'the projector to be counted');
 const answer=await run("fetch('/api/projector/open',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.json())");
 assert.equal(answer.already,true);
 assert.equal(await run("getComputedStyle(document.body).cursor"),'none');assert.equal(await run("getComputedStyle(document.querySelector('.output-tools')).display"),'none');
 await open();
});

test('Send next verse follows the screen after the arrow keys moved it on',{skip},async()=>{
 await open();
 await run("document.querySelector('[data-tab=passage]')?.click()");await until("document.querySelector('#referenceLookup')",'the Bible box');
 await run("{const f=document.querySelector('#referenceLookup');f.value='John 3:16-18';f.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#lookupButton').click();}");
 await until("document.querySelector('#preview')?.textContent.includes('Sample verse 16')",'John 3:16 in the preview');
 await run("document.querySelector('[data-action=send]').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index]?.text.includes('Sample verse 16')&&!s.live.blank)",'3:16 on screen');
 await run("document.activeElement?.blur()");await key('ArrowRight');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index]?.text.includes('Sample verse 17'))",'the arrow moving the screen to 3:17');
 await run("document.querySelector('[data-action=verse-next]').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index]?.text.includes('Sample verse 18'))",'Send next verse giving 3:18, not 3:17 again');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Timer Start uses the typed minutes and puts the timer on screen; Reset uses the typed minutes too',{skip},async()=>{
 await open();
 await run("document.querySelector('[data-action=timer]').click()");await until("document.querySelector('#timerDialog')?.open&&document.querySelector('#timerMinutes')",'the timer dialog');
 await run("{const s=document.querySelector('#timerMode');s.value='countdown';s.dispatchEvent(new Event('change'));document.querySelector('#timerMinutes').value='30';}");
 await run("document.querySelector('[data-action=timer-start]').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.timer.durationMs===1800000&&s.live.timer.running&&s.live.timer.visible)",'a running 30-minute timer on screen');
 assert.equal(await run("document.querySelector('#timerMinutes').value"),'30','the typed minutes stay in the box');
 await run("document.querySelector('#timerMinutes').value='10'");
 await run("document.querySelector('[data-action=timer-reset]').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.timer.durationMs===600000&&!s.live.timer.running)",'Reset to the typed 10 minutes');
 // Set new time resets even when the minutes are the same.
 await run("document.querySelector('[data-action=timer-start]').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.timer.running)",'the timer running again');
 await run("document.querySelector('[data-action=timer-apply]').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>!s.live.timer.running&&s.live.timer.valueMs===600000)",'Set new time resetting the running timer to paused');
 // The window is drawn again when that press is answered; the overlay is still on, so the button says Hide.
 await wait(300);await until("document.querySelector('[data-action=timer-hide]')!==null",'the Hide overlay button');
 await run("document.querySelector('[data-action=timer-hide]')?.click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>!s.live.timer.visible)",'the timer hidden again');
 await run("document.querySelector('#timerDialog').close()");
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Send to screen and Hide screen take the click on short laptop screens',{skip},async()=>{
 for(const [width,height] of [[1366,690],[1536,780],[1280,720]]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  await open();await sendPhoneVerse('A verse so Hide screen is on');await wait(300);
  for(const action of ['send','blank']){
   const hit=await run("(()=>{const b=document.querySelector('[data-action="+action+"]');b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect();return !!document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('[data-action="+action+"]');})()");
   assert.equal(hit,true,action+' takes the click at '+width+'x'+height);
  }
 }
 await cdp('Emulation.clearDeviceMetricsOverride');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('New song closed without saving leaves no empty item behind',{skip},async()=>{
 await open();
 const items="document.querySelector('#rundown').textContent";
 const before=await run(items);
 await run("document.querySelector('[data-tab=songs]').click()");await until("document.querySelector('[data-action=song-new]')",'the New song button');
 await run("document.querySelector('[data-action=song-new]').click()");await until("document.querySelector('#songDialog')?.open",'the song editor');
 await run("document.querySelector('[data-action=song-editor-close]').click()");await until("!document.querySelector('#songDialog').open",'the editor to close');
 await wait(300);
 assert.equal(await run(items),before,'the items are as they were');
 assert.equal(await run("[...document.querySelectorAll('.song-entry')].some(x=>/New song/.test(x.textContent))"),false,'no empty New song in the item');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('The timer can show on the TV but not in OBS, and the other way round',{skip},async()=>{
 await open();
 await sendPhoneVerse('A verse on screen under the timer');
 await run("document.querySelector('[data-action=timer]').click()");await until("document.querySelector('#timerDialog')?.open&&document.querySelector('#timerOnObs')",'the timer places');
 await run("document.querySelector('[data-action=timer-show]')?.click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.timer.visible)",'the timer shown');
 // Untick OBS: takes effect without Apply.
 await until("document.querySelector('#timerOnObs')?.checked===true",'the OBS box ticked by default');
 await run("{const b=document.querySelector('#timerOnObs');b.checked=false;b.dispatchEvent(new Event('change'));}");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.timer.onObs===false&&s.live.timer.onScreen===true)",'OBS turned off');
 await until("/TV only/.test(document.querySelector('#timerStatus')?.textContent||'')",'the status naming the TV only');
 // Waits for the page to show the verse (so it has the live screen), then for the overlay when one is expected.
 const overlayOn=async(url,expected)=>{
  await cdp('Page.navigate',{url:site+url});await until("document.body?.classList.contains('output-body')&&document.querySelector('.stage-canvas:not(.blank)')!==null",url);
  if(expected)await until("document.querySelector('.timer-overlay')!==null",'the overlay on '+url).catch(()=>{});else await wait(600);
  return run("document.querySelector('.timer-overlay')!==null");
 };
 assert.equal(await overlayOn('?view=output&projector=1',true),true,'the projector shows the timer');
 assert.equal(await overlayOn('?view=output',true),true,'the Present window shows the timer');
 assert.equal(await overlayOn('?view=output&obs=1',false),false,'OBS does not');
 assert.equal(await overlayOn('?view=lower&obs=1',false),false,'nor the OBS lower third');
 // The other way round. The studio's boxes are checked above, so this sets the timer as the companion stores it.
 const setPlaces=async(onScreen,onObs,visible=true)=>{const st=await (await fetch(site+'api/state')).json();
  const r=await (await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...st.live,timer:{...st.live.timer,onScreen,onObs,visible},updated:Math.max(Date.now(),st.live.updated)+1}})})).json();assert.equal(r.ok,true);};
 await setPlaces(false,true);
 assert.equal(await overlayOn('?view=output&obs=1',true),true,'OBS shows it now');
 assert.equal(await overlayOn('?view=lower&obs=1',true),true,'OBS lower third shows the timer while the lower third is on');
 assert.equal((await fetch(site+'api/lower-third',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:false})})).status,200);
 await until("document.querySelector('.lower-canvas.blank')!==null&&document.querySelector('.timer-overlay')===null&&document.querySelector('.lower-band')===null",'lower third switch off hides both band and timer');
 assert.equal((await fetch(site+'api/lower-third',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:true})})).status,200);
 await until("document.querySelector('.lower-band')!==null&&document.querySelector('.timer-overlay')!==null",'lower third switch back on brings both back');
 assert.equal(await overlayOn('?view=output&projector=1',false),false,'the projector does not');
 // Back to both, hidden, for the tests after this one.
 await setPlaces(true,true,false);
 await open();
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

// The order of events is forced by holding back or dropping one answer in the page.
const editTitle=async title=>{await run("document.querySelector('#sessionTitle').value="+JSON.stringify(title)+";document.querySelector('#sessionTitle').dispatchEvent(new Event('input',{bubbles:true}))");};
const savedTitle=title=>"fetch('/api/state').then(r=>r.json()).then(s=>s.draft.title==="+JSON.stringify(title)+")";
const restoreFetch="if(window.realFetch){window.fetch=window.realFetch;delete window.realFetch;}";
test('A save whose answer was lost, followed by another edit, keeps that edit',{skip},async()=>{
 await open();
 await run("window.realFetch=window.fetch;let dropped=false;window.fetch=async(u,o)=>{const r=await window.realFetch(u,o);if(!dropped&&u==='/api/state'&&o?.body?.includes('First on disk')){dropped=true;throw new TypeError('answer lost');}return r;}");
 await editTitle('First on disk');await until(savedTitle('First on disk'),'the first save to arrive');
 await editTitle('Second must survive');await until(savedTitle('Second must survive'),'the second edit to reach the disk');
 await run(restoreFetch);
 assert.equal(await run("document.querySelector('#sessionTitle').value"),'Second must survive');
});
test('After an outage, a tab with older shows puts its edits into the newer work without overwriting it',{skip},async()=>{
 await open();await editTitle('Before the outage');await until(savedTitle('Before the outage'),'a clean start');await wait(600);
 await cdp('Network.enable');await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1});await wait(300);
 await editTitle('Typed during the outage');await wait(800);
 const s=await (await fetch(site+'api/state')).json(),next=structuredClone(s.library),gone=next.shows.find(x=>x.id!==next.activeShowId);next.shows=next.shows.filter(x=>x!==gone);next.shows.push({...structuredClone(next.shows[0]),id:'other-writer-show'});next.savedAt=Date.now()+60000;
 assert.equal((await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library:next,baseSavedAt:s.library.savedAt})})).status,200);
 await cdp('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.some(x=>x.draft.title==='Typed during the outage'))",'the typed edit to reach the newer shows');
 const after=await (await fetch(site+'api/state')).json();
 assert.ok(after.library.shows.some(x=>x.id==='other-writer-show'),'the other writer\u2019s show is still there');
 assert.ok(!after.library.shows.some(x=>x.draft.title==='Typed during the outage (copy from this tab)'),'and no copy was needed');
 assert.ok(!after.library.shows.some(x=>x.id===gone.id||x.draft.title===gone.draft.title+' (copy from this tab)'),'a show deleted elsewhere and untouched here stays deleted');
});
test('A verse step that finishes late never replaces a newer screen, and stays in preview',{skip},async()=>{
 await open();await run("document.querySelector('[data-tab=passage]')?.click()");await until("document.querySelector('#referenceLookup')!==null",'the Bible panel');
 await until("[...document.querySelector('#lookupTranslation').options].some(o=>o.value==='kjv')",'the versions');
 await run("const s=document.querySelector('#lookupTranslation');s.value='kjv';s.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#referenceLookup').value='John 3:16';document.querySelector('[data-action=lookup]').click()");
 await until("document.querySelector('#preview').innerText.includes('Sample verse 16')",'John 3:16 in the preview');
 await run("document.querySelector('[data-action=send]').click()");await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index]?.text.includes('Sample verse 16'))",'the verse on screen');
 await run("window.realFetch=window.fetch;window.gate=new Promise(r=>{window.openGate=r;});window.fetch=async(u,o)=>{if(String(u).startsWith('/api/bibles/passage'))await window.gate;return window.realFetch(u,o);}");
 await until("document.querySelector('[data-action=verse-next]')&&!document.querySelector('[data-action=verse-next]').disabled",'the Next verse button');
 await run("document.querySelector('[data-action=verse-next]').click()");await wait(100);
 await run("window.realFetch('/api/state').then(r=>r.json()).then(s=>window.realFetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...s.live,slides:[{...s.live.slides[0],text:'NEW SCREEN FROM THE PHONE'}],index:0,updated:Date.now()+5000}})}))");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[0].text==='NEW SCREEN FROM THE PHONE')",'the other screen');
 await wait(300);await run("window.openGate()");await wait(800);await run(restoreFetch);
 assert.equal((await liveState()).text,'NEW SCREEN FROM THE PHONE');
 assert.match(await run("document.querySelector('#preview').innerText"),/Sample verse 17/);
});
test('Two quick captures keep two library songs',{skip},async()=>{
 await open();await run("document.querySelector('[data-tab=songs]').click()");await until("document.querySelector('#captureLine')!==null",'quick capture');
 await run("document.querySelector('#captureTool').open=true");
 await run("window.realFetch=window.fetch;window.gate=new Promise(r=>{window.openGate=r;});let first=true;window.fetch=async(u,o)=>{const r=await window.realFetch(u,o);if(first&&u==='/api/songs/library'&&o?.method==='POST'){first=false;await window.gate;}return r;}");
 const send=async text=>{await run("document.querySelector('#captureLine').focus();document.querySelector('#captureLine').value="+JSON.stringify(text));await key('Enter');};
 await send('FIRST CAPTURE FOR REVIEW');await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index]?.text.includes('FIRST CAPTURE'))",'the first capture on screen');await wait(200);
 await run("document.querySelector('[data-action=item-new]').click()");await wait(300);
 await run("document.querySelector('[data-tab=songs]').click()");await until("document.querySelector('#captureLine')!==null",'quick capture again');await run("document.querySelector('#captureTool').open=true");
 await send('SECOND CAPTURE FOR REVIEW');await wait(400);await run("window.openGate()");await wait(1000);await run(restoreFetch);
 const found=await (await fetch(site+'api/songs?source=wordlight&limit=10&q=CAPTURE%20FOR%20REVIEW')).json(),titles=found.items.map(s=>s.name).sort();
 assert.deepEqual(titles,['FIRST CAPTURE FOR REVIEW','SECOND CAPTURE FOR REVIEW']);
});
test('The arrangement chosen in song search is the one sent to the screen',{skip},async()=>{
 await open();
 const song=editSong(newSong('Two Orders'),{lyrics:'[Verse 1]\nFIRST ORDER words\n\n[Verse 2]\nSECOND ORDER words',arrangement:'Verse 1, Verse 2'});
 song.arrangements.push({id:'reverse',name:'Reverse order',order:[...song.arrangements[0].order].reverse(),hidden:{}});
 assert.ok((await fetch(site+'api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song})})).ok);
 await run("document.querySelector('[data-tab=songs]').click()");await until("document.querySelector('#songQuery')!==null",'the search box');
 await run("document.querySelector('#songQuery').focus()");await cdp('Input.insertText',{text:'Two Orders'});await until("(document.querySelector('.song-hit')?.innerText||'').includes('Two Orders')",'a search result');
 await run("document.querySelector('[data-action=song-peek]').click()");await until("document.querySelector('#songArrangement')!==null",'the arrangement choice');
 await run("const s=document.querySelector('#songArrangement');s.value='reverse';s.dispatchEvent(new Event('change',{bubbles:true}))");await wait(100);
 await until("document.querySelector('#preview').innerText.includes('SECOND ORDER')",'the preview to follow');
 await run("document.querySelector('[data-action=send]').click()");await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index]?.text.includes('SECOND ORDER'))",'the chosen order on screen');
});
test('Save on an edited song updates the library and the show; Only for this show leaves the library alone',{skip},async()=>{
 const inLibrary=async id=>(await (await fetch(site+'api/songs/item?id='+encodeURIComponent(id))).json());
 const edit=async(lyrics,action)=>{
  await run("document.querySelector('[data-action=song-edit]').click()");await until("document.querySelector('#songDialog').open",'the song editor');
  await run("document.querySelector('#songLyrics').value="+JSON.stringify(lyrics));
  await run("document.querySelector('[data-action="+action+"]').click()");
 };
 await open();await run("document.querySelector('[data-tab=songs]').click()");await until("document.querySelector('[data-action=song-new]')!==null",'the New song button');
 await run("document.querySelector('[data-action=item-new]').click()");await run("document.querySelector('[data-tab=songs]').click()");await until("document.querySelector('[data-action=song-new]')!==null",'the New song button');
 await run("document.querySelector('[data-action=song-new]').click()");await until("document.querySelector('#songDialog').open",'the song editor');
 await run("document.querySelector('#songTitle').value='Two Places';document.querySelector('#songLyrics').value='Old words'");
 await run("document.querySelector('[data-action=song-editor-save]').click()");await until("!document.querySelector('#songDialog').open",'the editor to close');
 const copy=()=>run("fetch('/api/state').then(r=>r.json()).then(s=>s.draft.songs?.find(x=>x.song.title==='Two Places')?.song)");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.draft.songs?.some(x=>x.song.title==='Two Places'&&/^wl-/.test(x.song.id)))",'the saved song');
 const id=(await copy()).id,words=async()=>{const body=await inLibrary(id);return (body.song||body).sections[0].slides[0];};
 await until("document.querySelector('[data-action=song-edit]')!==null",'the Edit button');
 await edit('New words','song-editor-save');await until("!document.querySelector('#songDialog').open",'the editor to close');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.draft.songs[0].song.sections[0].slides[0]==='New words')",'the show to change');
 assert.equal(await words(),'New words','Save reaches the library');
 await edit('Today only','song-editor-show-only');await until("!document.querySelector('#songDialog').open",'the editor to close');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.draft.songs[0].song.sections[0].slides[0]==='Today only')",'the show to change');
 assert.equal(await words(),'New words','the library keeps its words');
 // Someone else saves the library copy: Save refuses rather than writing over it, and offers a new song.
 const other=await inLibrary(id),theirs=other.song||other;
 assert.ok((await fetch(site+'api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song:editSong(theirs,{title:theirs.title,lyrics:'Their words',arrangement:'Verse 1'}),expectedModified:theirs.source.modified})})).ok);
 await edit('My words','song-editor-save');await until("document.querySelector('[data-action=song-editor-library-new]')?.hidden===false",'the Save as new song choice');
 assert.equal(await words(),'Their words','nothing is written over');
 await run("document.querySelector('[data-action=song-editor-close]').click()");
});
test('A song with no section names shows where each part starts, in the deck, the live buttons and the number keys',{skip},async()=>{
 const setLines=async n=>{assert.ok((await fetch(site+'api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({linesPerSlide:n})})).ok);await open();};
 await setLines(2);
 await run("document.querySelector('[data-action=item-new]').click()");await run("document.querySelector('[data-tab=songs]').click()");await until("document.querySelector('[data-action=song-new]')!==null",'the New song button');
 await run("document.querySelector('[data-action=song-new]').click()");await until("document.querySelector('#songDialog').open",'the song editor');
 await run("document.querySelector('#songTitle').value='No Names';document.querySelector('#songLyrics').value='A one\\nA two\\nA three\\nA four\\n\\nB one\\nB two\\nB three\\nB four'");
 await run("document.querySelector('[data-action=song-editor-save]').click()");await until("document.querySelectorAll('#deck .slide-card').length===4",'four slides');
 assert.deepEqual(await run("[...document.querySelectorAll('#deck .slide-card')].map(c=>c.querySelector('.group-name')?.textContent||'')"),['Part 1','','Part 2','']);
 await run("document.querySelector('[data-action=send]').click()");await until("document.querySelectorAll('#liveSongBar [data-action=song-live-jump]').length===2&&document.querySelector('#liveSongBar').textContent.includes('A one')",'a live button for each part of this song');
 assert.deepEqual(await run("[...document.querySelectorAll('#liveSongBar [data-action=song-live-jump]')].map(b=>b.textContent)"),['1A one','2B one']);
 await run('document.activeElement.blur()');await key('2',{code:'Digit2',text:'2'});
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index].text==='B one\\nB two')",'the 2 key to reach part 2');
 await setLines(0);
 await until("document.querySelectorAll('#deck .slide-card').length===2",'one slide for each part');
 assert.equal(await run("document.querySelectorAll('#deck .group-name').length"),0,'nothing to mark when each part is one slide');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});
test('A click outside a box closes it, but not a drag that ends outside or a click inside, and typed lyrics are kept',{skip},async()=>{
 const mouse=(type,x,y)=>cdp('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
 const press=async(x,y,toX=x,toY=y)=>{await mouse('mousePressed',x,y);await mouse('mouseReleased',toX,toY);};
 const isOpen=id=>run("!!document.querySelector('#"+id+"')?.open");
 await open();
 for(const id of ['helpDialog','showsDialog','timerDialog','stageDialog','lowerDialog','songDialog','settingsDialog','versionsDialog','pickerDialog','paletteDialog']){
  await run("document.querySelector('#"+id+"').showModal()");await press(4,4);
  assert.equal(await isOpen(id),false,id+' closes on a click outside');
 }
 await run("document.querySelector('[data-action=timer]').click()");await until("document.querySelector('#timerDialog').open",'the timer box');
 const box=await run("(()=>{const r=document.querySelector('#timerDialog').getBoundingClientRect();return {x:r.left+6,y:r.top+6};})()");
 await press(box.x,box.y);assert.equal(await isOpen('timerDialog'),true,'the edge of the box is inside it');
 await press(box.x,box.y,4,4);assert.equal(await isOpen('timerDialog'),true,'a drag that ends outside closes nothing');
 await press(4,4);assert.equal(await isOpen('timerDialog'),false);
 await run("document.querySelector('[data-tab=songs]').click()");await until("document.querySelector('[data-action=song-new]')!==null",'the New song button');
 const newSong=async()=>{await run("document.querySelector('[data-action=song-new]').click()");await until("document.querySelector('#songDialog').open",'the song editor');};
 await newSong();await press(4,4);assert.equal(await isOpen('songDialog'),false,'an untouched editor closes');
 await newSong();await run("document.querySelector('#songLyrics').focus()");await cdp('Input.insertText',{text:'Typed words'});
 await press(4,4);assert.equal(await isOpen('songDialog'),true,'typed lyrics stay');
 assert.match(await run("document.querySelector('#songDialog .dialog-feedback').textContent"),/not saved yet/);
 await run("document.querySelector('[data-action=song-editor-close]').click()");assert.equal(await isOpen('songDialog'),false);
 await newSong();await press(4,4);assert.equal(await isOpen('songDialog'),false,'the next editor starts clean');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});
test('A lookup while working on slides, and a slide added beside a passage, stay in the open item',{skip},async()=>{
 await open();await run("document.querySelector('[data-action=item-new]').click()");
 const rows=()=>run("document.querySelectorAll('#rundown .item-row').length"),count=await rows();
 const addSlide=async()=>{await run("document.querySelector('[data-tab=slides]').click()");await run("document.querySelector('[data-action=slide-preset]').click()");};
 const lookUp=async ref=>{await run("document.querySelector('[data-tab=passage]').click()");await until("document.querySelector('#referenceLookup')!==null",'the Bible tab');await run("{const s=document.querySelector('#lookupTranslation');s.value='kjv';s.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#referenceLookup').value='"+ref+"';document.querySelector('[data-action=lookup]').click()}");await until("document.querySelector('#deck').innerText.includes('"+ref+"')",ref+' in the item');};
 const refs=()=>run("[...document.querySelectorAll('#deck .slide-card')].map(c=>(c.innerText.match(/John 3:\\d+/)||['slide'])[0])");
 await addSlide();await until("document.querySelectorAll('#deck .slide-card').length===1",'the slide');
 await lookUp('John 3:16');assert.deepEqual(await refs(),['slide','John 3:16']);
 await addSlide();await until("document.querySelectorAll('#deck .slide-card').length===3",'the second slide');
 await lookUp('John 3:17');assert.deepEqual(await refs(),['slide','John 3:17','slide']);
 assert.equal(await rows(),count,'no extra items');
 // An earlier reading opened from the history is the slide in the preview, not the sermon slide before it.
 await run("document.querySelector('[data-tab=passage]').click()");await until("document.querySelector('[data-action=bible-history-open]')!==null",'the reading history');
 await run("document.querySelector('[data-action=bible-history-open]').click()");await until("document.querySelector('#preview').innerText.includes('Sample verse 16')",'the earlier reading in the preview');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});
test('A new song can still be kept in the show when the library cannot be written',{skip},async()=>{
 await open();await run("document.querySelector('[data-tab=songs]').click()");await until("document.querySelector('[data-action=song-new]')!==null",'the New song button');
 await run("document.querySelector('[data-action=song-new]').click()");await until("document.querySelector('#songDialog').open",'the song editor');
 await run("window.realFetch=window.fetch;window.fetch=async(u,o)=>u==='/api/songs/library'?new Response(JSON.stringify({error:'The song library could not be written.'}),{status:500}):window.realFetch(u,o)");
 await run("document.querySelector('#songTitle').value='Library Is Down';document.querySelector('#songLyrics').value='Words for tonight'");
 await run("document.querySelector('[data-action=song-editor-save]').click()");await until("document.querySelector('[data-action=song-editor-show-only]')?.hidden===false",'the show-only choice');
 await run("document.querySelector('[data-action=song-editor-show-only]').click()");await until("!document.querySelector('#songDialog').open",'the editor to close');await run(restoreFetch);
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.draft.songs?.some(x=>x.song.title==='Library Is Down'))",'the song in the show');
});
test('A studio that opens during a save failure is told straight away',{skip},async()=>{
 const blocker=path.join(dir,'data','live.tmp');await mkdir(blocker);
 const s=await (await fetch(site+'api/state')).json();
 const answer=await (await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...s.live,updated:Date.now()+90000}})})).json();
 assert.equal(answer.saveFailed,true);
 const stream=await fetch(site+'api/events'),reader=stream.body.getReader(),first=new TextDecoder().decode((await reader.read()).value);await reader.cancel();
 assert.match(first,/"saveProblem":true/);
 await rm(blocker,{recursive:true,force:true});
});
// This tab follows another studio's save within moments, so an old browser copy is kept aside first and put back later.
const keepOldCopy="window.oldCopy=['wordlight-library','wordlight-library-acked'].map(k=>[k,localStorage.getItem(k)])";
test('A reload never lets an old browser copy replace newer work, and its edit is kept as a copy',{skip},async()=>{
 await open();await editTitle('Agreed title');await until(savedTitle('Agreed title'),'a clean start');await wait(600);await run(keepOldCopy);
 const s=await (await fetch(site+'api/state')).json(),next=structuredClone(s.library);Object.assign(next.shows.find(x=>x.id===next.activeShowId).draft,{brand:'NEWER WORK',title:'Newer title'});next.savedAt=Date.now()+200000;
 assert.equal((await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library:next,baseSavedAt:s.library.savedAt})})).status,200);
 // The browser's stored copy gets a later edit made on the old library, then the page reloads.
 await until("document.querySelector('#sessionTitle').value==='Newer title'",'this tab to follow the newer work');await wait(400);
 await run("(()=>{for(const [k,v] of window.oldCopy)localStorage.setItem(k,v);const l=JSON.parse(localStorage.getItem('wordlight-library'));const a=l.shows.find(x=>x.id===l.activeShowId);a.draft.title='Old copy edit';a.updated=Date.now()+300000;l.savedAt=Date.now()+300000;localStorage.setItem('wordlight-library',JSON.stringify(l));})()");
 await open();
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.some(x=>x.draft.title==='Old copy edit (copy from this tab)'))",'the old edit to be kept as a copy');
 const after=await (await fetch(site+'api/state')).json();
 assert.equal(after.library.shows.find(x=>x.id===after.library.activeShowId).draft.brand,'NEWER WORK');
});
test('A save from another tab with the very same time is not mistaken for this tab\u2019s own',{skip},async()=>{
 await open();await editTitle('Before same time');await until(savedTitle('Before same time'),'a clean start');await wait(600);
 await run("window.realFetch=window.fetch;let done=false;window.fetch=async(u,o)=>{if(!done&&u==='/api/state'&&o?.body?.includes('Mine same time')){done=true;const b=JSON.parse(o.body);b.writeId='another-tab';b.library.shows.find(s=>s.id===b.library.activeShowId).draft.title='Other same time';await window.realFetch(u,{...o,body:JSON.stringify(b)});}return window.realFetch(u,o);}");
 await editTitle('Mine same time');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.some(x=>x.draft.title==='Mine same time (copy from this tab)'))",'this tab\u2019s edit to be kept');
 await run(restoreFetch);
});
test('With no agreed library yet, an edit on an older copy is still kept',{skip},async()=>{
 await open();await editTitle('Agreed before the update');await until(savedTitle('Agreed before the update'),'a clean start');await wait(600);await run(keepOldCopy);
 const s=await (await fetch(site+'api/state')).json(),next=structuredClone(s.library);next.shows.find(x=>x.id===next.activeShowId).draft.brand='COMPANION BRAND';next.savedAt=Date.now()+400000;next.shows.find(x=>x.id===next.activeShowId).updated=next.savedAt;
 assert.equal((await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library:next,baseSavedAt:s.library.savedAt})})).status,200);
 await wait(1000);
 await run("(()=>{for(const [k,v] of window.oldCopy)localStorage.setItem(k,v);localStorage.removeItem('wordlight-library-acked');const l=JSON.parse(localStorage.getItem('wordlight-library'));l.shows.find(x=>x.id===l.activeShowId).draft.title='Edit from before the update';l.savedAt=Date.now()+1000;localStorage.setItem('wordlight-library',JSON.stringify(l));})()");
 await open();
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.some(x=>x.draft.title==='Edit from before the update (copy from this tab)'))",'the edit to be kept as a copy');
});
test('A second conflict before the first copy is saved keeps that copy, under one name',{skip},async()=>{
 await open();await editTitle('Clean before conflicts');await until(savedTitle('Clean before conflicts'),'a clean start');await wait(600);
 const other=async(brand,ahead)=>{const s=await (await fetch(site+'api/state')).json(),next=structuredClone(s.library);Object.assign(next.shows.find(x=>x.id===next.activeShowId).draft,{brand,title:brand});next.savedAt=Date.now()+ahead;return fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library:next,baseSavedAt:s.library.savedAt})});};
 await run("window.realFetch=window.fetch;let done=false;window.fetch=async(u,o)=>{if(!done&&u==='/api/state'&&o?.body?.includes('Only here (copy from this tab)')){done=true;const s=await window.realFetch('/api/state').then(r=>r.json());const next=structuredClone(s.library);Object.assign(next.shows.find(x=>x.id===next.activeShowId).draft,{brand:'REMOTE TWO',title:'REMOTE TWO'});next.savedAt=Date.now()+600000;await window.realFetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library:next,baseSavedAt:s.library.savedAt})});}return window.realFetch(u,o);}");
 await editTitle('Only here');assert.equal((await other('REMOTE ONE',500000)).status,200);
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.some(x=>x.draft.title==='Only here (copy from this tab)'))",'the copy to reach the disk');await run(restoreFetch);
 const after=await (await fetch(site+'api/state')).json();
 assert.equal(after.library.shows.find(x=>x.id===after.library.activeShowId).draft.brand,'REMOTE TWO');
 assert.ok(!after.library.shows.some(x=>x.draft.title.includes('(copy from this tab) (copy from this tab)')),'one name, not two');
});
test('Shift+Enter sends like Alt+Enter, but in a multi-line box it still starts a new line',{skip},async()=>{
 await open();await searchFor('first unique');await key('Enter',{modifiers:SHIFT});
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes('First unique'))",'Shift+Enter to send the song that was typed');
 await searchFor('fourth unique');await key('Enter');
 await until("document.querySelector('#preview').innerText.includes('Fourth unique words')",'the fourth verse in the preview');
 await run("const box=document.querySelector('#captureLine');box.closest('details')?.setAttribute('open','');box.focus()");
 assert.equal(await run("document.activeElement.id"),'captureLine');
 await key('Enter',{modifiers:SHIFT});await wait(300);
 assert.match((await liveState()).text,/First unique/,'Shift+Enter in the capture box did not send the preview');
 await run("document.querySelector('[data-tab=songs]').focus()");await key('Enter',{modifiers:SHIFT});
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes('Fourth unique'))",'Shift+Enter outside a box to send the preview');
});
test('The passage picker sends to the screen with Shift+Enter or its Send to screen button',{skip},async()=>{
 await open();await run("document.querySelector('[data-tab=passage]')?.click()");await until("document.querySelector('#referenceLookup')!==null",'the Bible panel');
 await until("[...document.querySelector('#lookupTranslation').options].some(o=>o.value==='kjv')",'the versions');
 await run("const s=document.querySelector('#lookupTranslation');s.value='kjv';s.dispatchEvent(new Event('change',{bubbles:true}))");
 const choose=async verse=>{
  await run("document.querySelector('[data-action=picker-open]').click()");await until("document.querySelector('#pickerDialog').open",'the picker');
  // The picker remembers the last selection, and a second verse click would extend it into a range.
  await run("document.querySelector('[data-action=picker-clear]')?.click()");
  await run("document.querySelector('[data-picker-book=JHN]').click()");await until("document.querySelector('[data-picker-chapter=\"3\"]')!==null",'the chapters');
  await run("document.querySelector('[data-picker-chapter=\"3\"]').click()");await until("document.querySelector('[data-picker-verse=\""+verse+"\"]')!==null",'the verses');
  await run("document.querySelector('[data-picker-verse=\""+verse+"\"]').click()");await run("document.querySelector('[data-picker-verse=\""+verse+"\"]').focus()");
 };
 await choose(5);await key('Enter',{modifiers:SHIFT});
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes('Sample verse 5'))",'Shift+Enter in the picker to send John 3:5');
 assert.equal(await run("document.querySelector('#pickerDialog').open"),false,'the picker closed');
 await choose(7);await run("document.querySelector('[data-action=picker-send]').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes('Sample verse 7'))",'the Send to screen button to send John 3:7');
 await choose(9);await run("document.querySelector('[data-action=picker-load]').click()");
 await until("document.querySelector('#preview').innerText.includes('Sample verse 9')",'Load preview to show John 3:9');
 assert.match((await liveState()).text,/Sample verse 7/,'Load preview leaves the screen alone');
});
test('A lit word on a verse from the phone goes out with a second click, also while a text slide is selected',{skip},async()=>{
 const lit=(word,on=true)=>"fetch('/api/state').then(r=>r.json()).then(s=>s.live.style.highlightWords.includes('"+word+"')==="+on+")";
 const token=word=>"[...document.querySelectorAll('#liveWords .word-token')].find(b=>b.textContent==='"+word+"')";
 await open();await run("document.querySelector('[data-tab=words]').click()");
 await sendPhoneVerse('For God so loved the world');await until(token('loved')+'!==undefined','the verse in the Words panel');
 await run(token('loved')+'.click()');await until(lit('loved'),'the word to light up on screen');
 await until(token('loved')+"?.classList.contains('highlighted')",'the panel to show the word lit');
 await run(token('loved')+'.click()');await until(lit('loved',false),'the word to go out on screen');
 await until('!'+token('loved')+".classList.contains('highlighted')",'the panel to show the word plain');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>!s.library.shows.find(x=>x.id===s.library.activeShowId).draft.notes.some(n=>n.word==='loved'))",'the word to leave the saved item');
 // With a text slide in the preview the item's words are not listed, so the click on the verse is the way to clear one.
 await run("document.querySelector('[data-tab=slides]').click()");await run("document.querySelector('[data-action=new-text]').click()");
 await until("document.activeElement?.id==='textHeading'",'the new slide ready to type in');
 await run("document.querySelector('[data-tab=words]').click()");await sendPhoneVerse('For God so loved the world');
 await until(token('world')+'!==undefined','the verse in the Words panel');
 await run(token('world')+'.click()');await until(lit('world'),'the second word to light up on screen');
 await until(token('world')+"?.classList.contains('highlighted')",'the panel to show the second word lit');
 await run(token('world')+'.click()');await until(lit('world',false),'the second word to go out on screen');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});
test('After a lookup the cursor is back in the Bible box, so the next reference is typed there and no letter is a shortcut',{skip},async()=>{
 await open();await run("document.querySelector('[data-tab=passage]')?.click()");await until("document.querySelector('#referenceLookup')!==null",'the Bible panel');
 await until("[...document.querySelector('#lookupTranslation').options].some(o=>o.value==='kjv')",'the versions');
 await run("const s=document.querySelector('#lookupTranslation');s.value='kjv';s.dispatchEvent(new Event('change',{bubbles:true}))");
 const live=text=>"fetch('/api/state').then(r=>r.json()).then(s=>!s.live.blank&&(s.live.slides[s.live.index]?.text||'')==="+JSON.stringify(text)+")";
 // No colon: the way a reference is typed in a hurry.
 await run("{const b=document.querySelector('#referenceLookup');b.focus();b.select();}");await cdp('Input.insertText',{text:'john 3 16'});await key('Enter',{modifiers:SHIFT});
 await until(live('Sample verse 16'),'John 3:16 on screen');
 await until("document.activeElement?.id==='referenceLookup'",'the cursor to return to the box');
 assert.equal(await run("(()=>{const b=document.querySelector('#referenceLookup');return b.selectionStart===0&&b.selectionEnd===b.value.length&&b.value;})()"),'John 3:16','the old reference is selected, ready to be typed over');
 // B on the page hides the screen. Typed now, it is only a letter in the box.
 await key('b',{code:'KeyB',text:'b'});await wait(300);
 assert.equal(await run("document.querySelector('#referenceLookup').value"),'b');assert.equal((await liveState()).blank,false,'the screen was not hidden');
 await run("document.querySelector('#referenceLookup').select()");await cdp('Input.insertText',{text:'john 3.5'});await key('Enter',{modifiers:SHIFT});
 await until(live('Sample verse 5'),'John 3:5 on screen');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});
test('A reference typed while a slow one is still loading takes its place, and Send waits for it',{skip},async()=>{
 await open();await run("document.querySelector('[data-tab=passage]')?.click()");await until("document.querySelector('#referenceLookup')!==null",'the Bible panel');
 await until("[...document.querySelector('#lookupTranslation').options].some(o=>o.value==='kjv')",'the versions');
 await run("const s=document.querySelector('#lookupTranslation');s.value='kjv';s.dispatchEvent(new Event('change',{bubbles:true}))");
 const type=async(text,modifiers=0)=>{await run("{const b=document.querySelector('#referenceLookup');b.focus();b.select();}");await cdp('Input.insertText',{text});await key('Enter',{modifiers});};
 const onScreen=text=>"fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'')==="+JSON.stringify(text)+")";
 await type('john 3:2',SHIFT);await until(onScreen('Sample verse 2'),'John 3:2 on screen');
 // Verse lookups now take over a second, like an online Bible on a slow line.
 await run("window.realFetch=window.fetch;window.fetch=(url,options)=>String(url).includes('/api/bibles/passage')?new Promise(r=>setTimeout(r,1200)).then(()=>window.realFetch(url,options)):window.realFetch(url,options)");
 await type('john 3:8',SHIFT);await wait(150);
 // Send while it loads must not put the earlier verse up again in its place.
 await run("document.querySelector('[data-action=send]').click()");
 await type('john 3:11',SHIFT);await until(onScreen('Sample verse 11'),'the second reference on screen');
 await wait(1500);
 assert.equal((await liveState()).text,'Sample verse 11','the slow first answer did not come back over it');
 assert.equal(await run("document.querySelector('#referenceLookup').value"),'John 3:11');
 await run('window.fetch=window.realFetch');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Words typed in the Bible box find the verse: Enter previews it, and Shift+Enter sends an exact match',{skip},async()=>{
 await open();await run("document.querySelector('[data-tab=passage]')?.click()");await until("document.querySelector('#referenceLookup')!==null",'the Bible panel');
 await until("[...document.querySelector('#lookupTranslation').options].some(o=>o.value==='kjv')",'the versions');
 await run("const s=document.querySelector('#lookupTranslation');s.value='kjv';s.dispatchEvent(new Event('change',{bubbles:true}))");
 const before=await liveState();
 await run("{const b=document.querySelector('#referenceLookup');b.focus();b.select();}");await cdp('Input.insertText',{text:'beginning was the word'});await key('Enter');
 await until("(document.querySelector('.verse-result.active')?.innerText||'').includes('John 1:1')",'the found verse marked in the list');
 await until("(document.querySelector('#preview .verse-text')?.textContent||'')==='In the beginning was the Word'",'the verse in the preview');
 assert.deepEqual(await liveState(),before,'Enter never changes the screen');
 await run("{const b=document.querySelector('#referenceLookup');b.focus();b.select();}");await cdp('Input.insertText',{text:'In the beginning was the Word'});await key('Enter',{modifiers:SHIFT});
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'')==='In the beginning was the Word')",'the exact match on screen');
 // A reference typed afterwards closes the list.
 await run("{const b=document.querySelector('#referenceLookup');b.focus();b.select();}");await cdp('Input.insertText',{text:'John 3:2'});await key('Enter');
 await until("document.querySelector('#verseResults')?.innerHTML===''",'the list to close');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('The timer counts down to a time of day, warns the operator in amber, and the audience overlay stays plain until zero',{skip},async()=>{
 await open();
 await run("document.querySelector('[data-action=timer]').click()");await until("document.querySelector('#timerDialog')?.open",'the timer dialog');
 // A time a few minutes from now, inside a 10-minute warning, so the readout is amber straight away.
 await run("{const d=new Date(Date.now()+3*60000);const s=document.querySelector('#timerMode');s.value='until';s.dispatchEvent(new Event('change'));document.querySelector('#timerUntil').value=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');document.querySelector('#timerWarn').value='600';document.querySelector('#timerOverrun').checked=true;}");
 assert.equal(await run("document.querySelector('#timerMinutesField').hidden"),true,'minutes are hidden for a time of day');
 await run("document.querySelector('[data-action=timer-apply]').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.timer.mode==='until'&&s.live.timer.targetAt>0&&s.live.timer.overrun&&s.live.timer.warnMs===600000)",'the time-of-day timer on air');
 await until("document.querySelector('#timerReadout')?.classList.contains('warning')",'the amber readout');
 await until("/^0[23]:[0-9][0-9]$/.test(document.querySelector('#timerReadout').textContent)",'about three minutes left');
 await until("document.querySelector('[data-action=timer-show]')!==null",'the Show overlay button');
 await run("document.querySelector('[data-action=timer-show]').click()");
 await until("document.querySelector('#liveStage .timer-overlay')!==null",'the overlay in the live view');
 assert.equal(await run("document.querySelector('#liveStage .timer-overlay').classList.contains('warning')"),false,'no amber on the audience output');
 assert.match(await run("document.querySelector('#timerStatus').textContent"),/^Counting to \d\d:\d\d/);
 // The overlay shows as soon as the companion has it; the button follows when this press is answered.
 await until("document.querySelector('[data-action=timer-hide]')!==null",'the Hide overlay button');
 await run("document.querySelector('[data-action=timer-hide]').click()");await run("document.querySelector('#timerDialog').close()");
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('The Stage dialog hides a message and shows it again, and sets how much of the next slide the stage shows',{skip},async()=>{
 await open();
 await run("document.querySelector('[data-action=stage-open]').click()");await until("document.querySelector('#stageDialog')?.open&&document.querySelector('#stageNextLines')",'the stage dialog');
 await run("{const f=document.querySelector('#stageMessageText');f.value='Five minutes';document.querySelector('[data-stage=show]').click();}");
 await until("document.querySelector('[data-stage=hide]')!==null",'the Hide button');
 await run("document.querySelector('[data-stage=hide]').click()");
 await until("document.querySelector('[data-stage=unhide]')?.textContent==='Show again'",'Show again');
 assert.equal(await run("fetch('/api/stage').then(r=>r.json()).then(s=>s.message.hidden&&s.message.text)"),'Five minutes');
 await run("{const s=document.querySelector('#stageNextLines');s.value='0';s.dispatchEvent(new Event('change',{bubbles:true}));}");
 await until("fetch('/api/settings').then(r=>r.json()).then(s=>s.stageNextLines===0)",'the setting saved');
 await run("document.querySelector('[data-stage=clear]').click()");
 await until("fetch('/api/stage').then(r=>r.json()).then(s=>s.message===null)",'the message cleared');
 await run("document.querySelector('#stageDialog').close()");
 assert.deepEqual(pageErrors,[],'no script error in the studio');
 // The stage page itself shows the whole next slide now.
 await cdp('Page.navigate',{url:site+'stage'});
 await until("document.querySelector('#nextText')?.dataset.lines==='0'",'the stage page to follow the setting');
 assert.equal(await run("getComputedStyle(document.querySelector('#nextText')).display"),'block');
 assert.equal(await run("document.querySelector('#message').hidden"),true);
 await run("fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({stageNextLines:2})})");
 await until("document.querySelector('#nextText')?.dataset.lines==='2'",'back to two lines');
 assert.deepEqual(pageErrors,[],'no script error on the stage page');
});

test('Listen offers the one-time download before anything else, and the bar stays hidden while listening is off',{skip},async()=>{
 await open();
 assert.equal(await run("document.querySelector('#listenBar').hidden"),true);
 await run("document.querySelector('[data-action=listen-open]').click()");
 await until("document.querySelector('#listenDialog')?.open&&document.querySelector('[data-listen=install]')",'the download button');
 assert.match(await run("document.querySelector('#listenDialog').textContent"),/one-time download of about \d+ MB/);
 await run("document.querySelector('[data-listen=close]').click()");
 assert.equal(await run("document.querySelector('#listenDialog').open"),false);
 assert.deepEqual(pageErrors,[],'no script error in the studio');
});

test('Hiding the screen while a verse is still loading keeps it hidden: the late verse is not sent',{skip},async()=>{
 await open();await run("document.querySelector('[data-tab=passage]')?.click()");await until("document.querySelector('#referenceLookup')!==null",'the Bible panel');
 await until("[...document.querySelector('#lookupTranslation').options].some(o=>o.value==='kjv')",'the versions');
 await run("const s=document.querySelector('#lookupTranslation');s.value='kjv';s.dispatchEvent(new Event('change',{bubbles:true}))");
 await run("document.querySelector('#screenToggle').textContent.includes('Show')&&document.querySelector('#screenToggle').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>!s.live.blank)",'the screen shown');
 await run("window.realFetch=window.fetch;window.fetch=(url,options)=>String(url).includes('/api/bibles/passage')?new Promise(r=>setTimeout(r,1200)).then(()=>window.realFetch(url,options)):window.realFetch(url,options)");
 await run("{const b=document.querySelector('#referenceLookup');b.focus();b.select();}");await cdp('Input.insertText',{text:'john 3:12'});await key('Enter',{modifiers:SHIFT});
 await wait(150);
 await run("document.querySelector('#screenToggle').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.blank)",'the screen hidden');
 await wait(1800);
 const state=await liveState();
 assert.equal(state.blank,true,'still hidden after the verse arrived');
 assert.notEqual(state.text,'Sample verse 12','the late verse was not sent');
 assert.match(await run("document.querySelector('#toast').textContent"),/screen just changed/);
 await run('window.fetch=window.realFetch');
 await run("document.querySelector('#screenToggle').click()");
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('When the library is full, changes from a stale tab are saved as a file instead of being dropped',{skip},async()=>{
 await open();
 await run("window.__downloads=[];HTMLAnchorElement.prototype.click=function(){window.__downloads.push(this.download);}");
 const original=await run("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.length)");
 // This tab has an edit waiting when another tab changes the same title and fills the library to 100 shows.
 await run("document.querySelector('#sessionTitle').value='Edited when full';document.querySelector('#sessionTitle').dispatchEvent(new Event('input',{bubbles:true}));fetch('/api/state').then(r=>r.json()).then(s=>{const next=structuredClone(s.library);while(next.shows.length<100)next.shows.push({...structuredClone(next.shows[0]),id:'full-'+next.shows.length});next.shows.find(x=>x.id===next.activeShowId).draft.title='Changed in the other tab';next.savedAt=Date.now()+1000;return fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library:next,baseSavedAt:s.library.savedAt||0})});})");
 await until("window.__downloads.length>0",'the kept changes downloaded');
 assert.match(await run("window.__downloads[0]"),/Wordlight-changes-kept-from-this-tab/);
 assert.match(await run("document.querySelector('#toast').textContent"),/library is full/);
 // Put the library back for the tests after this one.
 await run("fetch('/api/state').then(r=>r.json()).then(s=>{const next=structuredClone(s.library);next.shows=next.shows.filter(x=>!String(x.id).startsWith('full-')).slice(0,"+original+");next.activeShowId=next.shows[0].id;next.savedAt=Date.now()+2000;return fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library:next,baseSavedAt:s.library.savedAt||0})});})");
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('A notice from the companion shows at the top of the studio until it is dismissed',{skip},async()=>{
 await writeFile(path.join(dir,'data','notices.json'),JSON.stringify([{id:'n1',at:Date.now(),kind:'update',level:'info',text:'Wordlight was updated to 9.9.9.'}]));
 await open();
 await until("document.querySelector('#noticeBar')&&!document.querySelector('#noticeBar').hidden&&document.querySelector('#noticeBar').textContent.includes('updated to 9.9.9')",'the notice');
 await run("document.querySelector('[data-notice=n1]').click()");
 await until("document.querySelector('#noticeBar').hidden",'the bar to close');
 await until("fetch('/api/notices').then(r=>r.json()).then(s=>s.notices.length===0)",'the notice dismissed on the companion');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Typing writes the browser copy of the library a few times, not once per key, and the last words are kept',{skip},async()=>{
 await open();
 await run("window.__writes=0;const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='wordlight-library')window.__writes++;return set.call(this,k,v);}");
 await run("(async()=>{const box=document.querySelector('#sessionTitle');for(const ch of 'Typed quickly, thirty letters'){box.value+=ch;box.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,15));}})()");
 await wait(800);
 const writes=await run('window.__writes');
 assert.ok(writes>=1&&writes<=4,'one write per quarter second at most, got '+writes);
 assert.match(await run("JSON.parse(localStorage.getItem('wordlight-library')).shows.find(s=>s.draft.title.includes('Typed quickly')).draft.title"),/thirty letters$/);
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Song files from other programs: one goes into the show, several go into the song library',{skip},async()=>{
 await open();
 const folder=path.join(dir,'imports');await mkdir(folder,{recursive:true});
 const usr=path.join(folder,'River Song.usr'),cho=path.join(folder,'Open Door.cho'),txt=path.join(folder,'Plain Song.txt');
 await writeFile(usr,'[File]\r\nType=SongSelect Import File\r\n[S A123]\r\nTitle=River Song\r\nFields=Verse 1/tChorus\r\nWords=River line one/nRiver line two/tRiver chorus\r\n');
 await writeFile(cho,'{title: Open Door}\n[G]Door line one\nDoor line two\n');
 await writeFile(txt,'Plain words here\nMore plain words\n');
 const pick=async files=>{const {root}=await cdp('DOM.getDocument');const {nodeId}=await cdp('DOM.querySelector',{nodeId:root.nodeId,selector:'#songFile'});await cdp('DOM.setFileInputFiles',{nodeId,files});};
 await pick([usr,cho]);
 await until("document.querySelector('#toast').textContent.includes('Added 2 songs to the library')",'the two songs in the library');
 await until("fetch('/api/songs?q=river%20chorus').then(r=>r.json()).then(s=>s.items.some(i=>i.name==='River Song'))",'River Song findable by its words');
 await pick([usr,cho]);
 await until("document.querySelector('#toast').textContent.includes('2 already there were skipped')",'the second import skipped');
 await pick([txt]);
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.draft.songs?.some(x=>x.song.title==='Plain Song'))",'the single song in the show');
 // A Wordlight song library file chosen with Import songs goes into the library, not into the show as one song.
 const lib=path.join(folder,'Church songs.json');
 await writeFile(lib,JSON.stringify({format:'wordlight-song-library',version:1,songs:[editSong(newSong('Library Hymn'),{meta:{status:'book'},lyrics:'Verse 1\nLibrary hymn words',arrangement:'Verse 1'})]}));
 await pick([lib]);
 await until("fetch('/api/songs?q=library%20hymn').then(r=>r.json()).then(s=>s.items.some(i=>i.name==='Library Hymn'))",'the library song findable');
 assert.equal(await run("fetch('/api/state').then(r=>r.json()).then(s=>(s.draft.songs||[]).some(x=>x.song.title==='Church songs'||x.song.title==='Library Hymn'))"),false,'nothing added to the show');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Pictures become slides that show the picture, can fill the screen, and can be taken off again',{skip},async()=>{
 await open();
 const file=path.join(dir,'Notice Board.png');
 await writeFile(file,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64'));
 const {root}=await cdp('DOM.getDocument');const {nodeId}=await cdp('DOM.querySelector',{nodeId:root.nodeId,selector:'#pictureFiles'});
 await cdp('DOM.setFileInputFiles',{nodeId,files:[file]});
 await until("document.querySelector('#preview .text-picture')!==null",'the picture in the preview');
 assert.equal(await run("document.querySelector('#preview .text-picture').classList.contains('fit-contain')"),true,'the whole picture by default');
 assert.deepEqual(await run("(()=>{const img=document.querySelector('#preview .text-picture');return {inCanvas:img.parentElement.classList.contains('stage-canvas'),hasClass:img.parentElement.classList.contains('has-picture'),w:img.offsetWidth,h:img.offsetHeight};})()"),{inCanvas:true,hasClass:true,w:1920,h:1080},'picture fills the 1920x1080 canvas, not inset inside stage-inner');
 await until("document.querySelector('#toast').textContent.includes('Picture added as a slide')",'the message that it was added');
 await until("document.querySelector('#textImageFit')!==null",'the picture controls');
 await run("{const s=document.querySelector('#textImageFit');s.value='cover';s.dispatchEvent(new Event('change',{bubbles:true}));}");
 await until("document.querySelector('#preview .text-picture.fit-cover')!==null",'fill the screen');
 const id=await run("document.querySelector('#preview .text-picture').getAttribute('src').match(/[a-f0-9]{16}/)[0]");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>JSON.stringify(s.library).includes('"+id+"'))",'the show saved with its picture');
 assert.equal(await run("fetch('/api/assets/"+id+"',{method:'DELETE'}).then(r=>r.status)"),409,'a picture in a show cannot be deleted from the image library');
 await run("document.querySelector('[data-action=remove-picture]').click()");
 await until("document.querySelector('#preview .text-picture')===null",'the picture removed from the slide');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Getting started shows the next step, lists them all, skips what a church does not use, hides, and comes back from Settings',{skip},async()=>{
 // A church that has seen the list before but has not finished it.
 await run("localStorage.removeItem('wordlight-getting-started-hidden');localStorage.removeItem('wordlight-getting-started-done');localStorage.removeItem('wordlight-getting-started-skipped');localStorage.setItem('wordlight-getting-started-seen','1')");
 await open();
 // One line by default: the next step only, so the live controls stay on screen.
 await until("document.querySelector('#gettingStarted')&&!document.querySelector('#gettingStarted').hidden&&document.querySelector('.gs-next strong')",'the checklist');
 assert.equal(await run("document.querySelector('.gs-steps')"),null,'the full list waits for All steps');
 assert.match(await run("document.querySelector('.gs-next').textContent"),/Projector or TV/,'the next step is the first one not done');
 await run("document.querySelector('[data-gs=toggle]').click()");await until("document.querySelector('.gs-steps')",'all steps');
 const text=await run("document.querySelector('#gettingStarted').textContent");
 assert.match(text,/Bibles on this computer/);assert.match(text,/Your songs/);assert.match(text,/Practise once/);
 const count=await run("document.querySelector('.gs-count').textContent");assert.match(count,/of 5 done/);
 assert.equal(await run("document.querySelector('.gs-steps li').classList.contains('done')"),true,'the test Bible counts as installed');
 // A church without OBS marks it as not used: it counts as done and says so.
 await run("document.querySelector('[data-gs-skip=obs]').click()");
 await until("[...document.querySelectorAll('.gs-steps li.skipped')].some(li=>/OBS/.test(li.textContent))",'OBS skipped');
 assert.notEqual(await run("document.querySelector('.gs-count').textContent"),count,'the skipped step counts');
 await run("document.querySelector('[data-gs-action=goto-bible]')?.click()");
 await run("document.querySelector('[data-gs=hide]').click()");
 assert.equal(await run("document.querySelector('#gettingStarted').hidden"),true);
 await open();await wait(500);
 assert.equal(await run("document.querySelector('#gettingStarted').hidden"),true,'it stays hidden after a reload');
 // Settings brings it back, with the whole list open.
 await run("document.querySelector('[data-action=settings-open]').click()");await until("document.querySelector('[data-action=settings-getting-started]')",'the Settings button');
 await run("document.querySelector('[data-action=settings-getting-started]').click()");
 await until("!document.querySelector('#gettingStarted').hidden&&document.querySelector('.gs-steps')",'the list back from Settings');
 await run("document.querySelector('[data-gs=hide]').click()");
 // A church already using Wordlight (Bibles and songs there on the first check) never sees it.
 await run("localStorage.removeItem('wordlight-getting-started-hidden');localStorage.removeItem('wordlight-getting-started-seen')");
 await open();await wait(1500);
 assert.equal(await run("document.querySelector('#gettingStarted').hidden"),true,'an existing install skips the list');
 assert.equal(await run("localStorage.getItem('wordlight-getting-started-hidden')"),'1');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Hiding the screen while a song is still loading keeps it hidden: the late song is not sent',{skip},async()=>{
 await open();
 await run("document.querySelector('#screenToggle').textContent.includes('Show')&&document.querySelector('#screenToggle').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>!s.live.blank)",'the screen shown');
 await searchFor('fourth unique');
 await run("window.realFetch=window.fetch;window.fetch=(url,options)=>String(url).includes('/api/songs/item')?new Promise(r=>setTimeout(r,1200)).then(()=>window.realFetch(url,options)):window.realFetch(url,options)");
 await key('Enter',{modifiers:ALT});await wait(150);
 await run("document.querySelector('#screenToggle').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.blank)",'the screen hidden');
 await wait(1800);
 const state=await liveState();
 assert.equal(state.blank,true,'still hidden after the song arrived');
 assert.ok(!state.text.includes('Fourth unique'),'the late song was not sent');
 await run('window.fetch=window.realFetch');await run("document.querySelector('#screenToggle').click()");
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('A full library with a stale tab whose show has an unreadable picture still saves the changes as a file',{skip},async()=>{
 await open();
 await run("window.__downloads=[];HTMLAnchorElement.prototype.click=function(){window.__downloads.push(this.download);}");
 const file=path.join(dir,'Unreadable.png');
 await writeFile(file,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64'));
 const {root}=await cdp('DOM.getDocument');const {nodeId}=await cdp('DOM.querySelector',{nodeId:root.nodeId,selector:'#pictureFiles'});
 await cdp('DOM.setFileInputFiles',{nodeId,files:[file]});
 await until("document.querySelector('#preview .text-picture')!==null",'the picture slide');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>JSON.stringify(s.library).includes('\"image\":\"'))",'the picture saved');
 const original=await run("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.length)");
 // Images cannot be read from now on, and another tab fills the library.
 await run("window.realFetch=window.fetch;window.fetch=(url,options)=>String(url).includes('/api/assets/')?Promise.reject(new Error('offline')):window.realFetch(url,options)");
 await run("document.querySelector('#sessionTitle').value='Edited with a picture';document.querySelector('#sessionTitle').dispatchEvent(new Event('input',{bubbles:true}));fetch('/api/state').then(r=>r.json()).then(s=>{const next=structuredClone(s.library);while(next.shows.length<100)next.shows.push({...structuredClone(next.shows[0]),id:'full-'+next.shows.length});next.shows.find(x=>x.id===next.activeShowId).draft.title='Changed in the other tab';next.savedAt=Date.now()+1000;return fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library:next,baseSavedAt:s.library.savedAt||0})});})");
 await until("window.__downloads.length>0",'the changes saved as a file anyway');
 assert.match(await run("document.querySelector('#toast').textContent"),/library is full/);
 await run('window.fetch=window.realFetch');
 await run("fetch('/api/state').then(r=>r.json()).then(s=>{const next=structuredClone(s.library);next.shows=next.shows.filter(x=>!String(x.id).startsWith('full-')).slice(0,"+original+");next.activeShowId=next.shows[0].id;next.savedAt=Date.now()+2000;return fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library:next,baseSavedAt:s.library.savedAt||0})});})");
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Transparent OBS full-screen output keeps the canvas and blank screen see-through while regular OBS stays opaque',{skip},async()=>{
 await cdp('Page.navigate',{url:site+'?view=output&obs=1&transparent=1'});
 await until("document.querySelector('#outputStage .stage-canvas')!==null",'transparent output stage');
 const transparentLive=await run("({html:getComputedStyle(document.documentElement).backgroundColor,body:getComputedStyle(document.body).backgroundColor,canvas:getComputedStyle(document.querySelector('#outputStage .stage-canvas')).backgroundColor,cls:document.querySelector('#outputStage .stage-canvas').classList.contains('transparent-canvas')})");
 assert.equal(transparentLive.cls,true);
 assert.equal(transparentLive.html,'rgba(0, 0, 0, 0)');
 assert.equal(transparentLive.body,'rgba(0, 0, 0, 0)');
 assert.equal(transparentLive.canvas,'rgba(0, 0, 0, 0)');
 await run("fetch('/api/state').then(r=>r.json()).then(s=>fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...s.live,blank:true,updated:Math.max(Date.now(),Number(s.live?.updated||0))+1}})}))");
 await until("document.querySelector('#outputStage .stage-canvas.blank')!==null",'blank transparent canvas');
 assert.equal(await run("getComputedStyle(document.querySelector('#outputStage .stage-canvas')).backgroundColor"),'rgba(0, 0, 0, 0)','blank transparent output stays see-through');
 await run('window.__wlOldPage=1').catch(()=>{});
 await cdp('Page.navigate',{url:site+'?view=output&obs=1'});
 // The page starts black, and the screen Wordlight has is hidden too.
 await until("!window.__wlOldPage&&document.querySelector('#outputStage .stage-canvas.blank')!==null",'regular opaque OBS stage');
 assert.equal(await run("document.querySelector('#outputStage .stage-canvas').classList.contains('transparent-canvas')"),false);
 assert.equal(await run("getComputedStyle(document.querySelector('#outputStage .stage-canvas')).backgroundColor"),'rgb(0, 0, 0)','regular OBS blank stays solid black');
 await run("fetch('/api/state').then(r=>r.json()).then(s=>fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...s.live,blank:false,updated:Math.max(Date.now(),Number(s.live?.updated||0))+1}})}))");
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Offline banner keeps the studio inside the viewport, and Getting started does not count the projector as OBS',{skip},async()=>{
 await open();
 await until("fetch('/api/bridge/code').then(r=>r.json()).then(d=>(d.viewers.output||0)===0&&(d.viewers.lower||0)===0&&(d.viewers.graphics||0)===0)",'previous output page closed');
 await run("document.body.classList.add('studio-offline')");
 const fit=await run("({bottom:Math.round(document.querySelector('#app').getBoundingClientRect().bottom),vh:window.innerHeight})");
 assert.ok(fit.bottom<=fit.vh,'#app fits inside viewport when offline banner adds top padding: '+JSON.stringify(fit));
 await run("document.body.classList.remove('studio-offline')");
 // With only the projector connected, Getting started marks Projector done and leaves OBS undone.
 await run("localStorage.removeItem('wordlight-getting-started-hidden');localStorage.removeItem('wordlight-getting-started-done');localStorage.removeItem('wordlight-getting-started-skipped');localStorage.setItem('wordlight-getting-started-seen','1')");
 await open();
 await run("window.__projEs=new EventSource('/api/events?view=output&projector=1');window.__winEs=new EventSource('/api/events?view=output&window=1')");
 await until("fetch('/api/bridge/code').then(r=>r.json()).then(d=>d.viewers.projector>0&&d.viewers.window>0)",'projector and presentation window viewers registered');
 await run("document.querySelector('[data-action=settings-open]').click()");
 await until("document.querySelector('[data-action=settings-getting-started]')",'getting started button in Settings');
 await run("document.querySelector('[data-action=settings-getting-started]').click()");
 await until("document.querySelectorAll('.gs-steps li').length>=5",'all getting started steps');
 const obsState=await run("fetch('/api/bridge/code').then(r=>r.json()).then(d=>{const items=[...document.querySelectorAll('.gs-steps li')];const proj=items.find(li=>/Projector/.test(li.textContent));const obs=items.find(li=>/OBS/.test(li.textContent));return {viewers:d.viewers,projDone:proj.classList.contains('done'),obsDone:obs.classList.contains('done'),obsText:obs.textContent};})");
 assert.equal(obsState.projDone,true,'projector is marked done: '+JSON.stringify(obsState));
 assert.equal(obsState.obsDone,false,'projector and presentation window alone do not falsely mark OBS done: '+JSON.stringify(obsState));
 await run("window.__projEs?.close();window.__winEs?.close();document.querySelector('[data-gs=hide]')?.click()");
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Phone remote stays in sync when the studio changes the Title Card or Timer',{skip},async()=>{
 const remoteSite='http://127.0.0.1:'+(port+5)+'/remote';
 await open();
 await run("fetch('/api/remote/password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'sync-test-pass'})})");
 await run("fetch('/api/remote/enabled',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:true})})");
 await run("fetch('/api/state').then(r=>r.json()).then(s=>fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...s.live,graphics:{...s.live.graphics,card:{...s.live.graphics?.card,title:'Pastor A',subtitle:'Opening',visible:false}},timer:{...s.live.timer,mode:'countdown',durationMs:300000},updated:Math.max(Date.now(),Number(s.live?.updated||0))+1}})}))");
 await cdp('Page.navigate',{url:remoteSite});
 await until("document.querySelector('#password')&&!document.querySelector('#login').hidden",'phone login');
 await run("document.querySelector('#password').value='sync-test-pass';document.querySelector('#login').requestSubmit()");
 await until("!document.querySelector('#remote').hidden",'phone signed in');
 await run("document.querySelector('#tab-more').click()");
 await until("document.querySelector('#cardTitle').value==='Pastor A'&&document.querySelector('#timerMinutes').value==='5'",'initial synced values on phone');
 // Studio updates the Title Card and Timer duration while the phone is open.
 await fetch(site+'api/state').then(r=>r.json()).then(s=>fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...s.live,graphics:{...s.live.graphics,card:{...s.live.graphics?.card,title:'Pastor B',subtitle:'Sermon',visible:false}},timer:{...s.live.timer,mode:'countdown',durationMs:900000},updated:Math.max(Date.now(),Number(s.live?.updated||0))+1}})}));
 await until("document.querySelector('#cardTitle').value==='Pastor B'&&document.querySelector('#cardSubtitle').value==='Sermon'&&document.querySelector('#timerMinutes').value==='15'",'phone inputs follow studio changes instead of keeping stale text');
 await fetch(site+'api/remote/enabled',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:false})});
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

// Quick jump: Ctrl+K from anywhere, even a typing box.
const openQuickJump=async()=>{await key('k',{code:'KeyK',modifiers:CTRL});await until("document.querySelector('#paletteDialog').open&&document.activeElement?.id==='paletteQuery'",'Quick jump to open');};
const liveJSON="fetch('/api/state').then(r=>r.json()).then(s=>({blank:s.live.blank,slide:JSON.stringify(s.live.slides[s.live.index]||{})}))";
test('Quick jump (Ctrl+K): a quick text goes on screen, a verse goes to the preview, and Esc closes it',{skip},async()=>{
 await open();
 await run("document.querySelector('#sessionTitle').focus()");
 await openQuickJump();
 await cdp('Input.insertText',{text:'welcome'});
 await until("document.querySelector('.palette-item.active .palette-title')?.textContent==='Welcome'",'the Welcome quick text as the top result');
 await key('Enter');
 await until("!document.querySelector('#paletteDialog').open",'Quick jump to close');
 await until(liveJSON+".then(l=>!l.blank&&l.slide.includes('Welcome to church'))",'the quick text on screen');
 // Typing a reference offers the verse first; Enter only previews it.
 await run('document.activeElement?.blur()');
 await openQuickJump();
 assert.equal(await run("document.querySelector('#paletteQuery').value"),'','the box starts empty');
 await cdp('Input.insertText',{text:'John 3:16'});
 await until("document.querySelector('.palette-item.active .palette-title')?.textContent==='John 3:16'",'the verse as the top result');
 assert.equal(await run("document.querySelector('.palette-item.active').closest('#paletteList').querySelector('.palette-group').textContent"),'Bible');
 await key('Enter');
 await until("document.querySelector('#preview')?.textContent.includes('Sample verse 16')",'John 3:16 in the preview');
 assert.match((await run(liveJSON)).slide,/Welcome to church/,'Enter does not change the screen');
 // The arrow keys move through the results and Esc closes without doing anything.
 await openQuickJump();
 await cdp('Input.insertText',{text:'settings'});
 await until("[...document.querySelectorAll('.palette-item .palette-title')].some(t=>t.textContent==='Settings')",'the Settings action');
 const first=await run("document.querySelector('.palette-item.active').id");
 await key('ArrowDown',{code:'ArrowDown'});
 if(await run("document.querySelectorAll('.palette-item').length")>1)assert.notEqual(await run("document.querySelector('.palette-item.active').id"),first,'Down moves the highlight');
 await key('Escape',{code:'Escape'});
 await until("!document.querySelector('#paletteDialog').open",'Esc to close Quick jump');
 assert.equal(await run("document.querySelector('#settingsDialog').open"),false,'Esc ran nothing');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Settings: pre-service checks and problem report, projector display, OBS scene sync, quick texts, and restoring a backup',{skip},async()=>{
 await open();
 assert.equal(await run("document.querySelector('#liveObsBar').hidden"),true,'no OBS bar while scene sync is off');
 await run("document.querySelector('[data-action=settings-open]').click()");
 await until("document.querySelectorAll('#diagnosticsSection .readiness-row').length>0",'the readiness checks');
 assert.equal(await run("[...document.querySelectorAll('#diagnosticsSection .readiness-dot')].every(d=>['ok','warn','info'].some(c=>d.classList.contains(c)))"),true,'each check has a status dot');
 await run("window.__copied='';navigator.clipboard.writeText=text=>{window.__copied=text;return Promise.resolve();}");
 await run("document.querySelector('#copyProblemReport').click()");
 await until("window.__copied.length>20&&document.querySelector('.diag-copy-note')?.textContent.includes('Copied')",'the problem report copied');
 assert.equal(await run("document.querySelector('.diag-report').textContent===window.__copied"),true,'the copied text is the report shown');
 // Projector display: Automatic plus whatever screens there are.
 await until("document.querySelector('#setProjectorDisplay option[value=\"\"]')?.textContent.startsWith('Automatic')",'the display picker');
 // OBS scene sync: off, with the default address, and rules that save.
 await until("document.querySelector('#obsWsUrl')?.value.startsWith('ws://')&&document.querySelector('#obsWsStatus').textContent.startsWith('Off')",'the OBS panel, switched off');
 assert.equal(await run("document.querySelector('#obsWsEnabled').checked"),false);
 assert.equal(await run("document.querySelector('#obsRule-scripture').getAttribute('list')"),'obsSceneOptions');
 await run("{const f=document.querySelector('#obsRule-scripture');f.value='Bible scene';f.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-extras=obs-save]').click();}");
 await until("fetch('/api/obs/status').then(r=>r.json()).then(s=>s.rules.scripture==='Bible scene'&&!s.enabled)",'the OBS rule saved, sync still off');
 await until("document.querySelector('#obsRule-scripture')?.value==='Bible scene'",'the saved rule shown again');
 // A quick text added here is kept by the companion.
 await run("for(const [id,v] of [['qtLabel','Test notice'],['qtHeading','Choir practice'],['qtBody','Saturday at 4 pm']]){const f=document.querySelector('#'+id);f.value=v;f.dispatchEvent(new Event('input',{bubbles:true}));}document.querySelector('[data-extras=qt-add]').click();");
 await until("fetch('/api/settings').then(r=>r.json()).then(s=>s.quickTexts.some(q=>q.label==='Test notice'&&q.heading==='Choir practice'))",'the quick text saved');
 await until("[...document.querySelectorAll('#quickTextsSection .quick-text-row strong')].some(s=>s.textContent==='Test notice')",'the quick text listed');
 assert.equal(await run("document.querySelector('#qtLabel').value"),'','the add form clears');
 // Backups: a backup with a different show title, restored with the two-step button.
 const state=await (await fetch(site+'api/state')).json(),saved=structuredClone(state.library);
 saved.shows.find(s=>s.id===saved.activeShowId).draft.title='Restored From Backup';
 await writeFile(path.join(dir,'data','backups','session-2099-01-01T00-00-00-000Z.json'),JSON.stringify({library:saved,draft:saved.shows[0].draft}));
 await run("document.querySelector('[data-extras=backups-refresh]').click()");
 await until("[...document.querySelectorAll('#backupsSection .backup-row')].some(r=>r.textContent.includes('Restored From Backup'))",'the backup listed');
 await run("[...document.querySelectorAll('#backupsSection .backup-row')].find(r=>r.textContent.includes('Restored From Backup')).querySelector('[data-extras=backup-restore]').click()");
 await until("document.querySelector('[data-extras=backup-confirm]')&&document.querySelector('[data-extras=backup-cancel]')",'the confirm step');
 assert.notEqual(await run("document.querySelector('#sessionTitle').value"),'Restored From Backup','nothing restored before Confirm');
 await run("document.querySelector('[data-extras=backup-confirm]').click()");
 await until("document.querySelector('#sessionTitle').value==='Restored From Backup'",'the studio to follow the restored shows');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.some(x=>x.draft.title==='Restored From Backup'))",'the companion to keep the restored shows');
 await wait(1200);
 assert.equal(await run("fetch('/api/state').then(r=>r.json()).then(s=>s.library.shows.find(x=>x.id===s.library.activeShowId).draft.title)"),'Restored From Backup','the studio does not save its older shows over the restore');
 await run("document.querySelector('#settingsDialog').close()");
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('The phone: a stage message is sent, hidden and cleared, and a quick text chip fills the text and sends it',{skip},async()=>{
 await open();
 await run("fetch('/api/remote/password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'batch two pass'})})");
 await run("fetch('/api/remote/enabled',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:true})})");
 await cdp('Page.navigate',{url:'http://127.0.0.1:'+(port+5)+'/remote'});
 await until("document.querySelector('#password')&&!document.querySelector('#login').hidden",'phone login');
 await run("document.querySelector('#password').value='batch two pass';document.querySelector('#login').requestSubmit()");
 await until("!document.querySelector('#remote').hidden",'phone signed in');
 await run("document.querySelector('#tab-more').click()");
 const stage=async()=>(await (await fetch(site+'api/stage')).json()).message;
 await run("document.querySelector('#stageMessageInput').value='Two minutes left';document.querySelector('#stageForm').requestSubmit()");
 for(let i=0;i<100&&(await stage())?.text!=='Two minutes left';i++)await wait(50);
 assert.equal((await stage())?.text,'Two minutes left');assert.equal((await stage()).hidden,false);
 await until("!document.querySelector('#stageToggle').hidden&&document.querySelector('#stageToggle').textContent==='Hide'",'the Hide button');
 await run("document.querySelector('#stageToggle').click()");
 for(let i=0;i<100&&!(await stage())?.hidden;i++)await wait(50);
 assert.equal((await stage()).hidden,true,'the message hidden from the stage');
 await until("document.querySelector('#stageMessageStatus').textContent.includes('hidden')",'the phone to say it is hidden');
 // The screen can change before the phone has its answer, and until then it takes no second press.
 await until("!document.querySelector('#stageClear').disabled",'the Clear button to be ready');
 await run("document.querySelector('#stageClear').click()");
 for(let i=0;i<100&&await stage();i++)await wait(50);
 assert.equal(await stage(),null,'the message cleared');
 // A preset chip fills the text form (one tap selects by default), and Send to live puts it on screen.
 await until("[...document.querySelectorAll('#quickTexts button')].some(b=>b.textContent==='Car alert')",'the quick text chips');
 await run("[...document.querySelectorAll('#quickTexts button')].find(b=>b.textContent==='Car alert').click()");
 assert.equal(await run("document.querySelector('#textHeading').value"),'Parking notice');
 assert.match(await run("document.querySelector('#textBody').value"),/blocking the exit/);
 await run("document.querySelector('#textForm').requestSubmit()");
 for(let i=0;i<100&&!(await (await fetch(site+'api/state')).text()).includes('Parking notice');i++)await wait(50);
 const live=(await (await fetch(site+'api/state')).json()).live;
 assert.match(JSON.stringify(live.slides[live.index]),/Parking notice/,'the quick text on screen');assert.equal(live.blank,false);
 await fetch(site+'api/remote/enabled',{method:'POST',headers:{'Content-Type':'application/json',Origin:site.slice(0,-1)},body:JSON.stringify({enabled:false})});
 assert.deepEqual(pageErrors,[],'no script error in the page');
 await open();
});

test('The stage display shows a highlighted word in the verse on screen and the next verse below it',{skip},async()=>{
 await open();
 await run("document.querySelector('[data-action=item-new]').click()");
 await run('document.activeElement?.blur()');
 await openQuickJump();
 await cdp('Input.insertText',{text:'John 3:16'});
 await until("document.querySelector('.palette-item.active .palette-title')?.textContent==='John 3:16'",'the verse in Quick jump');
 await key('Enter',{modifiers:SHIFT});
 await until("fetch('/api/state').then(r=>r.json()).then(s=>!s.live.blank&&s.live.slides.length===1&&s.live.slides[0].text.includes('Sample verse 16'))",'John 3:16 alone on screen');
 // Light up one word on screen, as a click in the Words panel does.
 await run("fetch('/api/state').then(r=>r.json()).then(s=>{const highlights=[{word:'Sample',color:'#e5c68b',emphasis:'highlight',bold:false,italic:false}];return fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...s.live,style:{...s.live.style,highlights,highlightWords:['Sample']},updated:Math.max(Date.now(),Number(s.live.updated||0))+1}})});})");
 await cdp('Page.navigate',{url:site+'stage'});
 await until("document.querySelector('#nowText mark')?.textContent==='Sample'",'the highlighted word on the stage screen');
 assert.match(await run("document.querySelector('#nowText').textContent"),/Sample verse 16/);
 await until("document.querySelector('#nextText')?.textContent.includes('Sample verse 17')",'the next verse on the stage screen');
 assert.match(await run("document.querySelector('#nextLabel').parentElement.textContent"),/Next verse/);
 assert.deepEqual(pageErrors,[],'no script error in the page');
 await open();
});

test('Trying text slides from a song leaves one blank Presentation, a refused send says why, and a standby screen can be shown at once',{skip},async()=>{
 await open();
 const blanks="[...document.querySelectorAll('#rundown .item-row .item-name')].filter(n=>n.textContent==='Presentation').length",had=await run(blanks);
 await searchFor('first unique');await key('Enter',{modifiers:SHIFT});
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes('First unique'))",'a song on screen');
 const addFromSong=async()=>{await run("[...document.querySelectorAll('#rundown .item-row')].find(r=>/Song/.test(r.textContent)).querySelector('.item-name').click()");await run("document.querySelector('[data-tab=slides]').click()");await run("document.querySelector('[data-action=slide-preset]').click()");await wait(150);};
 for(let i=0;i<3;i++)await addFromSong();
 assert.ok(await run(blanks)<=had+1,'three tries, at most one new item');
 await run("window.realFetch=window.fetch;window.fetch=async(u,o)=>u==='/api/state'&&o?.body?.includes('\"live\"')?new Response(JSON.stringify({error:'That slide is not valid.'}),{status:400}):window.realFetch(u,o)");
 await run("document.querySelector('[data-action=send]').click()");
 await until("document.querySelector('#toast').textContent.includes('That slide is not valid.')",'the real reason');
 assert.ok(!(await run("document.querySelector('#toast').textContent")).includes('disconnected'));await run(restoreFetch);
 await run("fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({standbyPresets:[{id:'offering',name:'Offering',obsScene:'Section Offering'}]})})");
 await until("[...document.querySelectorAll('#standbySelect option')].some(o=>o.value==='offering')",'the standby screen in the list');
 await run("const s=document.querySelector('#standbySelect');s.value='offering';s.dispatchEvent(new Event('change',{bubbles:true}))");
 await until("document.querySelector('#toast .toast-action')?.textContent==='Show it now'",'the offer to show it');
 assert.equal((await liveState()).blank,false,'choosing it leaves the slide up');
 await run("document.querySelector('#toast .toast-action').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.blank===true&&s.live.standby.label==='Offering')",'the standby screen');
 const now=(await(await fetch(site+'api/state')).json()).live;
 await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:{...now,standby:{label:'Offering',obsScene:'Section Offering'},updated:now.updated+1}})});
 await until("fetch('/api/state').then(r=>r.json()).then(s=>!s.live.standby.id&&document.querySelector('#standbySelect').value==='offering')",'the saved screen, found by its OBS scene alone');
 assert.ok(!(await run("!!document.querySelector('#standbySelect option[value=__current]')")),'it is not listed twice');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Left and Right arrows step Live from search boxes, dropdowns and across Bible verses, and side arrows step Preview and Live',{skip},async()=>{
 await open();
 await run("document.querySelector('[data-action=item-new]').click()");
 // 1. Bible Shift+Enter keeps cursor in #referenceLookup, yet ←/→ immediately step across single verses without blurring.
 await run("document.querySelector('[data-tab=passage]').click()");
 await until("document.querySelector('#referenceLookup')!==null",'the Bible box');
 await until("[...document.querySelector('#lookupTranslation').options].some(o=>o.value==='kjv')",'KJV option');
 await run("{const s=document.querySelector('#lookupTranslation');s.value='kjv';s.dispatchEvent(new Event('change',{bubbles:true}));}");
 await run("{const b=document.querySelector('#referenceLookup');b.focus();b.select();}");
 await cdp('Input.insertText',{text:'John 3:16'});
 await key('Enter',{modifiers:SHIFT});
 await until("fetch('/api/state').then(r=>r.json()).then(s=>!s.live.blank&&s.live.slides[s.live.index]?.text==='Sample verse 16')",'John 3:16 on screen');
 await until("document.activeElement?.id==='referenceLookup'",'focus kept in Bible box');
 // Single-slide Preview hides its side arrows, while single-verse Live enables Previous live and Next live for adjacent verses.
 assert.equal(await run("document.querySelector('#previewPrev').hidden&&document.querySelector('#previewNext').hidden"),true,'single-slide preview hides side arrows');
 assert.equal(await run("document.querySelector('#toolbarPrev').checkVisibility()&&document.querySelector('#toolbarNext').checkVisibility()&&!document.querySelector('#toolbarNext').disabled&&!document.querySelector('#toolbarPrev').disabled"),true,'single-verse live can step both ways');
 // Press → right from #referenceLookup -> moves to John 3:17, then → again -> 3:18, then ← -> 3:17.
 await key('ArrowRight');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index]?.text==='Sample verse 17')",'ArrowRight from Bible box to 3:17');
 await key('ArrowRight');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index]?.text==='Sample verse 18')",'second ArrowRight to 3:18');
 await key('ArrowLeft');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index]?.text==='Sample verse 17')",'ArrowLeft back to 3:17');
 // A real click on Next live steps to 3:18.
 await clickOn('#toolbarNext');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index]?.text==='Sample verse 18')",'Next live click to 3:18');
 // Hiding the screen and pressing → steps the verse while keeping the screen hidden.
 await run("document.querySelector('[data-action=blank]').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.blank===true)",'screen hidden');
 await until("document.querySelector('#screenToggle').textContent==='Show screen'",'the studio to have the hidden screen too');
 await clickOn('#toolbarNext');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index]?.text==='Sample verse 19'&&s.live.blank===true)",'verse step stays hidden');
 await run("document.querySelector('[data-action=blank]').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.blank===false)",'screen restored');
 // Preview-only Enter in #referenceLookup keeps ←/→ for editing the reference without changing Live.
 await run("{const b=document.querySelector('#referenceLookup');b.focus();b.select();}");
 await cdp('Input.insertText',{text:'John 3:14'});
 await key('Enter');
 await until("document.querySelector('#preview').innerText.includes('Sample verse 14')",'John 3:14 previewed');
 await key('ArrowRight');await wait(250);
 assert.equal((await liveState()).text,'Sample verse 19','preview-only Bible Enter leaves ArrowRight for editing, not Live');
 assert.equal(await run("document.querySelector('#referenceLookup').selectionStart"),9,'ArrowRight moved caret to end of Bible reference');
 // Actively typing in #referenceLookup restores normal cursor movement with ←/→ instead of stepping Live.
 await run("{const b=document.querySelector('#referenceLookup');b.focus();b.select();}");
 await cdp('Input.insertText',{text:'Joh'});
 await key('ArrowLeft');await wait(250);
 assert.equal((await liveState()).text,'Sample verse 19','typing in Bible box lets ArrowLeft edit text instead of stepping Live');
 assert.equal(await run("document.querySelector('#referenceLookup').selectionStart"),2,'ArrowLeft moved the text cursor');

 // A mixed deck (text slide + Bible verse) goes on to the next verse from its last slide, whatever comes before the verse.
 await run("document.querySelector('[data-tab=slides]').click()");
 await run("document.querySelector('[data-action=new-text]').click()");
 await until("document.querySelector('#textHeading')!==null",'text slide editor');
 await run("{const h=document.querySelector('#textHeading');h.value='Sermon Point';h.dispatchEvent(new Event('input',{bubbles:true}));}");
 await until("document.querySelectorAll('#deck .slide-card').length===2",'mixed deck with text and verse');
 await run("document.querySelector('[data-action=slide-earlier]').click()");
 await until("document.querySelector('#deck .slide-card:nth-child(2)')?.dataset.slide==='passage-JHN-3-14'",'verse at end of mixed deck');
 await run("document.querySelector('#deck .slide-card:nth-child(2)').click()");
 await until("document.querySelector('#preview').innerText.includes('Sample verse 14')",'verse selected in mixed deck');
 await run("document.querySelector('[data-action=send]').click()");
 await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides.length===2&&s.live.index===1&&s.live.slides[1]?.text==='Sample verse 14')",'mixed deck live on its last slide');
 assert.equal(await run("document.querySelector('#toolbarNext').disabled"),false,'Next goes on from a verse at the end of a mixed deck');
 const onVerse=text=>until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index]?.text==='"+text+"')",text+' on screen');
 // Back from the verse is the verse before it, never the text slide in front of it.
 await key('ArrowLeft');await onVerse('Sample verse 13');
 await run("document.querySelector('[data-action=send]').click()");await onVerse('Sample verse 14');
 await key('ArrowRight');await onVerse('Sample verse 15');

 // 2. Song search preview-only Enter vs Shift+Enter, dropdowns, empty box, Escape, and Preview vs Live side arrows.
 await searchFor('first unique');
 await key('Enter');
 await until("document.querySelector('#preview').innerText.includes('First unique')",'song previewed');
 await key('ArrowLeft');await wait(250);
 assert.equal((await liveState()).text,'Sample verse 15','preview-only song Enter keeps ArrowLeft for editing');
 await searchFor('first unique');
 await key('Enter',{modifiers:SHIFT});
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes('First unique'))",'song sent to live');
 await until("document.activeElement?.id==='songQuery'",'focus kept in song search box');
 // Immediately press → from #songQuery -> Live moves to Verse 2.
 await key('ArrowRight');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes('Second unique'))",'ArrowRight from song box to Verse 2');
 // Focus <select> (#songSource) -> → moves Live to Verse 3 without changing the select value.
 const srcBefore=await run("(()=>{const s=document.querySelector('#songSource');s.focus();return s.value;})()");
 await key('ArrowRight');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes('Third unique'))",'ArrowRight from select to Verse 3');
 assert.equal(await run("document.querySelector('#songSource').value"),srcBefore,'select option did not change');
 // Typing in #songQuery disarms slide arrows; clearing it lets ← step Live again; Escape on empty blurs it.
 await run("{const q=document.querySelector('#songQuery');q.focus();}");
 await cdp('Input.insertText',{text:'xyz'});
 await key('ArrowLeft');await wait(250);
 assert.match((await liveState()).text,/Third unique/,'typing in song box keeps ArrowLeft for cursor');
 await run("{const q=document.querySelector('#songQuery');q.value='';q.dispatchEvent(new Event('input',{bubbles:true}));q.focus();}");
 await key('ArrowLeft');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes('Second unique'))",'ArrowLeft from empty song box to Verse 2');
 await key('Escape');
 assert.notEqual(await run("document.activeElement?.id"),'songQuery','Escape on empty song box blurs it');
 // Preview side arrows step Preview without touching Live.
 const liveBeforePreview=await liveState();
 assert.equal(await run("!document.querySelector('#previewPrev').hidden&&!document.querySelector('#previewNext').hidden&&document.querySelector('#previewPrev').disabled&&!document.querySelector('#previewNext').disabled"),true,'multi-slide preview shows side arrows with Prev disabled on slide 1');
 await clickOn('#previewNext');
 await until("document.querySelector('#preview').innerText.includes('Second unique')",'preview side arrow moves preview to Verse 2');
 assert.deepEqual(await liveState(),liveBeforePreview,'preview side arrow never changes Live');
 await clickOn('#previewPrev');
 await until("document.querySelector('#preview').innerText.includes('First unique')",'preview left arrow moves preview back to Verse 1');
 // Next live and Previous live step Live without touching Preview.
 await clickOn('#toolbarNext');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes('Third unique'))",'Next live moves Live to Verse 3');
 assert.match(await run("document.querySelector('#preview').innerText"),/First unique/,'Next live leaves Preview alone');
 await clickOn('#toolbarPrev');
 await until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes('Second unique'))",'Previous live moves Live back to Verse 2');
 // Arrows pause while a dialog is open.
 await run("document.querySelector('[data-action=settings-open]').click()");
 await until("document.querySelector('#settingsDialog')?.open",'Settings open');
 await key('ArrowRight');await wait(250);
 assert.match((await liveState()).text,/Second unique/,'arrows pause while a dialog is open');
 await run("document.querySelector('#settingsDialog').close()");

 // 3. Phone remote keyboard ←/→ (including from a <select> and an empty box, paused while typing).
 await run("fetch('/api/remote/password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'arrow test pass'})})");
 await run("fetch('/api/remote/enabled',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:true})})");
 await cdp('Page.navigate',{url:'http://127.0.0.1:'+(port+5)+'/remote'});
 await until("document.querySelector('#password')&&!document.querySelector('#login').hidden",'remote login');
 await run("document.querySelector('#password').value='arrow test pass';document.querySelector('#login').requestSubmit()");
 await until("!document.querySelector('#remote').hidden&&document.querySelector('#liveText')?.textContent.includes('Second unique')",'remote connected');
 await run("document.querySelector('#tab-bible').click()");
 await until("!document.querySelector('#panel-bible').hidden&&document.querySelector('#version').options.length>0",'remote Bible tab');
 await key('ArrowRight');
 await until("document.querySelector('#liveText')?.textContent.includes('Third unique')",'ArrowRight on remote');
 const verBefore=await run("(()=>{const s=document.querySelector('#version');s.focus();return s.value;})()");
 assert.equal(await run("document.activeElement?.id"),'version','remote select focused');
 await key('ArrowLeft');
 await until("document.querySelector('#liveText')?.textContent.includes('Second unique')",'ArrowLeft from remote select');
 assert.equal(await run("document.querySelector('#version').value"),verBefore,'remote select unchanged');
 await run("{const r=document.querySelector('#reference');r.focus();r.value='John';r.dispatchEvent(new Event('input',{bubbles:true}));}");
 assert.equal(await run("document.activeElement?.id"),'reference','remote reference box focused');
 await key('ArrowRight');await wait(250);
 assert.match(await run("document.querySelector('#liveText').textContent"),/Second unique/,'typing on remote keeps ArrowRight for text');
 await run("{const r=document.querySelector('#reference');r.value='';r.dispatchEvent(new Event('input',{bubbles:true}));r.focus();}");
 await key('ArrowRight');
 await until("document.querySelector('#liveText')?.textContent.includes('Third unique')",'ArrowRight from empty remote box');
 await fetch(site+'api/remote/enabled',{method:'POST',headers:{'Content-Type':'application/json',Origin:site.slice(0,-1)},body:JSON.stringify({enabled:false})});
 assert.deepEqual(pageErrors,[],'no script error in the page');
 await open();
});

test('The message after a send names what was sent, even when the next item is opened before it arrives, and stays while pointed at',{skip},async()=>{
 await open();
 const lookUp=async(reference,text)=>{
  await run("document.querySelector('[data-action=item-new]').click()");await run("document.querySelector('[data-tab=passage]').click()");
  await until("[...(document.querySelector('#lookupTranslation')?.options||[])].some(o=>o.value==='kjv')",'KJV option');
  await run("{const s=document.querySelector('#lookupTranslation');s.value='kjv';s.dispatchEvent(new Event('change',{bubbles:true}));const b=document.querySelector('#referenceLookup');b.focus();b.select();}");
  await cdp('Input.insertText',{text:reference});await key('Enter');
  await until("document.querySelector('#preview').innerText.includes("+JSON.stringify(text)+")",reference+' in the preview');
 };
 await lookUp('John 3:5','Sample verse 5');
 await lookUp('John 3:7-8','Sample verse 7');
 const toastNow="document.querySelector('#toast').textContent";
 // An open output, so the message says what is on it.
 await run("window.testOutput=new EventSource('/api/events?view=output')");
 await until("fetch('/api/bridge/code').then(r=>r.json()).then(d=>d.viewers.output===1)",'the output to be counted');
 // The studio hears of it a moment later, and until then says that no screen is open.
 await until("document.body.dataset.outputs==='open'",'the studio to know an output is open');
 await run("window.realFetch=window.fetch;window.holdSends=()=>{window.held=0;window.gate=new Promise(r=>{window.openGate=r;});};window.holdSends();window.fetch=async(u,o)=>{if(u==='/api/state'&&/\"(live|liveOp)\":/.test(o?.body||'')){window.held++;await window.gate;}return window.realFetch(u,o);}");
 const openOther=async()=>{
  await run("[...document.querySelectorAll('#rundown .item-row .item-name')].findLast(n=>n.textContent.includes('John 3:5')).click()");
  await until("document.querySelector('#preview').innerText.includes('Sample verse 5')",'the other item in the preview');
 };
 await run("document.querySelector('[data-action=send]').click()");
 await openOther();
 await run('window.openGate()');
 await until(toastNow+".includes('is now on screen')",'the message');
 assert.equal(await run(toastNow),'John 3:7\u20138 is now on screen.');
 // A reference typed in the Bible box and sent with Shift+Enter is named the same way.
 await run("window.holdSends();document.querySelector('[data-action=item-new]').click()");await run("document.querySelector('[data-tab=passage]').click()");
 await until("[...(document.querySelector('#lookupTranslation')?.options||[])].some(o=>o.value==='kjv')",'KJV option');
 await run("{const s=document.querySelector('#lookupTranslation');s.value='kjv';s.dispatchEvent(new Event('change',{bubbles:true}));const b=document.querySelector('#referenceLookup');b.focus();b.select();}");
 await cdp('Input.insertText',{text:'John 3:16'});await key('Enter',{modifiers:SHIFT});
 await until("window.held>0&&document.querySelector('#preview').innerText.includes('Sample verse 16')",'the typed verse on its way to the screen');
 await openOther();
 // The real pointer, away from the message first.
 const point=(x,y)=>cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await point(5,900);
 await run('window.openGate()');
 await until(toastNow+"==='John 3:16 is now on screen.'",'the message to name the verse that was sent');
 // It would go after four seconds; pointing at it keeps it, and it goes shortly after the pointer leaves.
 const visible="document.querySelector('#toast').classList.contains('visible')";
 const at=await run("(()=>{const r=document.querySelector('#toast').getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hit:!!document.elementFromPoint(x,y)?.closest('#toast')};})()");
 assert.equal(at.hit,true,'the pointer can reach the message in the full studio');
 await point(at.x,at.y);await wait(4500);
 assert.equal(await run(visible),true,'kept while pointed at');
 await point(5,900);
 await until('!('+visible+')','the message to go');
 // A long message, with or without a button, takes two lines at most and covers nothing that can be clicked. One of a
 // hundred letters is shown whole; only an extreme one is cut, and it shows in full when pointed at.
 for(const [width,height] of [[1366,690],[1100,700],[1440,900],[1600,1000]]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await wait(150);
  for(const [action,times] of [[false,4],[true,4],[false,8],[true,8]]){
   const place=await run("(()=>{const box=document.querySelector('#toast'),said=document.createElement('span');said.className='toast-text';said.textContent='A very long song title '.repeat("+times+")+'is now on screen.';box.replaceChildren(said);if("+action+"){const b=document.createElement('button');b.className='toast-action';b.textContent='Show it now';box.append(b);}box.style.transition='none';box.classList.add('visible');const r=box.getBoundingClientRect(),x=r.x+20,y=r.y+r.height/2;const out={bottom:r.bottom,headers:Math.min(...[...document.querySelectorAll('.preview-header,#previewPrev,#previewNext')].filter(e=>e.checkVisibility()).map(e=>e.getBoundingClientRect().top)),lines:Math.round(said.clientHeight/parseFloat(getComputedStyle(said).lineHeight)),cut:said.scrollWidth>said.clientWidth||said.scrollHeight>said.clientHeight,hit:!!document.elementFromPoint(x,y)?.closest('#toast'),covered:[...document.querySelectorAll('button,summary,.preview-header')].filter(e=>!box.contains(e)&&e.checkVisibility()).filter(e=>{const q=e.getBoundingClientRect();return q.width&&q.left<r.right&&q.right>r.left&&q.top<r.bottom&&q.bottom>r.top;}).map(e=>e.id||e.dataset.action||e.className)};box.classList.remove('visible');box.style.transition='';return out;})()");
   const where=width+'x'+height+', '+times+' titles long'+(action?' with a button':'');
   assert.ok(place.bottom<=place.headers,where+': ends at '+place.bottom+', above the Preview and LIVE headers at '+place.headers);
   assert.ok(place.lines<=2,where+': '+place.lines+' lines');
   if(times===4)assert.equal(place.cut,false,where+': shown whole');
   assert.deepEqual([place.hit,place.covered],[true,[]],where);
  }
 }
 await cdp('Emulation.clearDeviceMetricsOverride');
 await run(restoreFetch);await run('window.testOutput.close()');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

// Working from the keyboard. A second song and a Check first song sit beside Test Hymn, and an online version answers when
// told to, so nothing here needs the internet.
const onScreen=async()=>(await liveState()).text;
const screenShows=text=>until("fetch('/api/state').then(r=>r.json()).then(s=>(s.live.slides[s.live.index]?.text||'').includes("+JSON.stringify(text)+"))",text+' on screen').catch(async err=>{
 // What the app itself said and showed, which the wait alone does not tell.
 const seen=await run("(async()=>({live:(await fetch('/api/state').then(r=>r.json())).live.slides.map(s=>s.text?.slice(0,40)),toast:document.querySelector('#toast .toast-text')?.textContent,preview:document.querySelector('#preview')?.innerText.slice(0,60),box:document.querySelector('#referenceLookup')?.value,version:document.querySelector('#lookupTranslation')?.value,focus:document.activeElement?.id||document.activeElement?.tagName,dialog:document.querySelector('dialog[open]')?.id,tally:document.querySelector('#liveTally')?.textContent,items:document.querySelectorAll('.item-row').length}))()").catch(()=>null);
 throw new Error(err.message+' '+JSON.stringify(seen));
});
const previewShows=text=>until("document.querySelector('#preview').innerText.includes("+JSON.stringify(text)+")",text+' in the preview');
const toastText=()=>run("document.querySelector('#toast.visible .toast-text')?.textContent||''");
const toastSays=text=>until("(document.querySelector('#toast.visible .toast-text')?.textContent||'').includes("+JSON.stringify(text)+")",'the message “'+text+'”');
const focusOn=selector=>run('{const el=document.querySelector('+JSON.stringify(selector)+');el.focus();if(document.activeElement!==el)throw new Error("not focused");}');
const press=selector=>run('document.querySelector('+JSON.stringify(selector)+').click()');
async function addSong(title,lyrics,arrangement,status='checked'){
 const song=editSong(newSong(title),{meta:{artist:'Test Choir',status},lyrics,arrangement});
 await fetch(site+'api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song})});
}
async function outputOpen(){await run("window.testOutput=new EventSource('/api/events?view=output')");await until("document.body.dataset.outputs==='open'",'the studio to know an output is open');}
// Takes out the items a long test has added, so the tests after it have room. The studio is closed meanwhile.
async function keepItems(count){
 await cdp('Page.navigate',{url:site+'?view=output'});await until("location.search==='?view=output'",'the projector page');await wait(300);
 const {library}=await fetch(site+'api/state').then(r=>r.json()),show=library.shows.find(s=>s.id===library.activeShowId);
 show.scenes=show.scenes.slice(0,count);show.activeSceneId=show.scenes[0].id;
 const saved=await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library:{...library,savedAt:Date.now()},baseSavedAt:library.savedAt,writeId:'trim-'+Date.now()})});
 assert.equal(saved.ok,true,'the shorter show was saved');await open();
}
async function newBibleItem(reference,text){
 // A full show adds nothing, and the rest of the test would then run on an older item.
 const items=await run("document.querySelectorAll('.item-row').length");assert.ok(items<60,'the show is full ('+items+' items)');
 await press('[data-action=item-new]');await press('[data-tab=passage]');
 await until("[...(document.querySelector('#lookupTranslation')?.options||[])].some(o=>o.value==='kjv')",'KJV option');
 await run("{const s=document.querySelector('#lookupTranslation');s.value='kjv';s.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#referenceLookup').select();}");
 await cdp('Input.insertText',{text:reference});await key('Enter');await previewShows(text);
}
async function searchSongs(words,count){
 await press('[data-tab=songs]');await until("document.activeElement?.id==='songQuery'",'the song box');
 await cdp('Input.insertText',{text:words});await until("(()=>{const hits=[...document.querySelectorAll('.song-hit')];return hits.length==="+count+"&&hits.every(h=>h.innerText.toLowerCase().includes('"+words.split(' ')[0]+"'));})()",count+' songs');
}
const marked="[...document.querySelectorAll('.song-hit.kb-active')].map(e=>e.dataset.songId).join()";

test('Song search: the arrows mark a song, Enter only looks at it, Shift+Enter sends that very song, and Esc then C is the chorus',{skip},async()=>{
 await addSong('Harvest Morning','[Verse 1]\nOpening harvest line\n\n[Chorus]\nHarvest morning we sing','Verse 1, Chorus');
 await addSong('Harvest Evening','[Verse 1]\nEvening opening line\n\n[Chorus]\nHarvest evening we sing','Verse 1, Chorus');
 await open();await outputOpen();await newBibleItem('John 3:5','Sample verse 5');
 // With One click sends on, Enter in the box still only looks.
 const click=value=>run("fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({resultClick:'"+value+"'})}).then(r=>r.ok)");
 for(const view of ['cards','compact','split']){
  await run("localStorage.setItem('wordlight-song-view','"+view+"')");await click('send');await open();await outputOpen();const before=await onScreen();
  await searchSongs('harvest',2);
  const second=await run("document.querySelectorAll('.song-hit')[1].dataset.songId");
  await key('ArrowDown');
  assert.equal(await run(marked),second,view+': the second song is marked');
  assert.equal(await run("document.querySelector('#songQuery').getAttribute('aria-activedescendant')"),'song-opt-1');
  assert.equal(await run("document.activeElement.id"),'songQuery','typing can go on');
  assert.equal(await run("(()=>{const list=document.querySelector('#songResults').getBoundingClientRect(),row=document.querySelector('.song-hit.kb-active').getBoundingClientRect();return row.top>=list.top-1&&row.bottom<=list.bottom+1;})()"),true,view+': the marked song is in view');
  assert.notEqual(await run("(()=>{const s=getComputedStyle(document.querySelector('.song-hit.kb-active'));return s.outlineStyle+s.outlineWidth;})()"),await run("(()=>{const s=getComputedStyle(document.querySelector('.song-hit:not(.kb-active)'));return s.outlineStyle+s.outlineWidth;})()"),view+': it looks different');
  // The search is not run again for Shift+Enter, so the answer cannot put another song first.
  await run("window.searches=0;window.realFetch??=window.fetch;window.fetch=(u,o)=>{if(String(u).startsWith('/api/songs?'))window.searches++;return window.realFetch(u,o);}");
  const title=await run("document.querySelector('.song-hit.kb-active').innerText.includes('Morning')?'Morning':'Evening'"),opening=title==='Morning'?'Opening harvest line':'Evening opening line';
  await key('Enter');await previewShows(opening);await wait(200);
  assert.equal(await onScreen(),before,view+': Enter never sends, even with One click sends on');
  await key('Enter',{modifiers:SHIFT});await screenShows(opening);
  await toastSays('Harvest '+title+' is now on screen.');
  assert.equal(await run('window.searches'),0,view+': the marked song is sent as it is');
  // One Esc leaves the box with its words kept, and C goes to the chorus.
  await key('Escape');assert.deepEqual(await run("[document.activeElement===document.body,document.querySelector('#songQuery').value]"),[true,'harvest']);
  await key('c');await screenShows('Harvest '+title.toLowerCase()+' we sing');
  await click('preview');
 }
 await run("localStorage.setItem('wordlight-song-view','cards')");
 // Words that are only in the chorus still open there.
 await open();await searchSongs('evening we sing',1);await key('Enter');await previewShows('Harvest evening we sing');
});

test('A marked song that is no longer in the results is never replaced by another one',{skip},async()=>{
 await open();await searchSongs('harvest',2);await key('ArrowDown');const before=await onScreen(),gone=await run(marked);
 // The list is out of date, and the new answer does not have that song.
 await run("window.realFetch=window.fetch;window.fetch=async(u,o)=>{const r=await window.realFetch(u,o);if(!String(u).startsWith('/api/songs?'))return r;const d=await r.json();d.items=d.items.filter(s=>s.id!=='"+gone+"');return new Response(JSON.stringify(d),{headers:{'Content-Type':'application/json'}});};document.querySelector('#songSource').value='wordlight';");
 await run("{const q=document.querySelector('#songQuery');window.press=()=>q.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true,cancelable:true}));q.value='harvest ';q.dispatchEvent(new Event('input',{bubbles:true}));q.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));window.press();}");
 await toastSays('no longer in the results');await wait(200);
 assert.equal(await onScreen(),before,'nothing was sent');
 await run('window.fetch=window.realFetch');
});

test('Shift+Enter sends the row it is on: an item, a slide, a section, an earlier passage and a verse found by its words',{skip},async()=>{
 await open();await outputOpen();
 await newBibleItem('John 3:1-3','Sample verse 1');await newBibleItem('John 3:9','Sample verse 9');
 // An item, sent from its first slide and named by its words, not by the name of the item.
 await run("[...document.querySelectorAll('#rundown .item-row')].findLast(r=>r.innerText.includes('John 3:1-3')).focus()");
 await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 1');await toastSays('John 3:1–3 is now on screen.');
 await run("document.querySelectorAll('#deck [data-slide]')[2].focus()");
 await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 3');await toastSays('John 3:3 is now on screen.');
 // Up and Down go through the items.
 await run("[...document.querySelectorAll('#rundown .item-row')].findLast(r=>r.innerText.includes('John 3:1-3')).focus()");
 await key('ArrowDown');assert.match(await run('document.activeElement.innerText'),/John 3:9/);
 // A verse found by its words: the arrows mark it while the cursor stays in the box.
 await press('[data-tab=passage]');await cdp('Input.insertText',{text:'sample verse'});await key('Enter');
 await until("document.querySelectorAll('[data-action=verse-result]').length>3",'verses with those words');
 await key('ArrowDown');await key('ArrowDown');await key('ArrowDown');
 const ref=await run("document.querySelector('.verse-result.kb-active .verse-result-ref').firstChild.textContent.trim()"),verse='Sample verse '+ref.split(':')[1];
 assert.equal(await run('document.activeElement.id'),'referenceLookup');assert.equal(await run("document.querySelector('#referenceLookup').getAttribute('aria-activedescendant')"),await run("document.querySelector('.verse-result.kb-active').id"));
 const before=await onScreen();await key('Enter');await previewShows(verse);assert.equal(await onScreen(),before,'Enter only looks');
 await key('Enter',{modifiers:SHIFT});await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.slides[s.live.index]?.reference==='"+ref+"')",ref+' on screen');
 // The passage that item had before, from its Recent chips.
 await until("document.querySelector('[data-action=bible-history-open]')!==null",'an earlier passage');
 const chip=await run("(()=>{const c=[...document.querySelectorAll('[data-action=bible-history-open]')].find(c=>c.innerText.includes('John 3:1–3'));c.focus();return c.innerText;})()");
 assert.match(chip,/John 3:1–3/);await key('Enter',{modifiers:SHIFT});await toastSays('John 3:1–3 is now on screen.');assert.equal(await onScreen(),'Sample verse 1');
 await searchSongs('harvest evening',1);
 await run("[...document.querySelectorAll('[data-action=song-peek-section]')].find(p=>p.innerText.includes('Chorus')).focus()");
 await key('Enter',{modifiers:SHIFT});await screenShows('Harvest evening we sing');await toastSays('Harvest Evening is now on screen.');
 // A row whose song has gone from the list sends nothing.
 await run("{const h=document.querySelector('.song-hit');h.dataset.songId='wl-gone';h.querySelector('.song-row').dataset.songId='wl-gone';h.querySelector('.song-row').focus();}");
 const last=(await liveState()).text;await key('Enter',{modifiers:SHIFT});await toastSays('nothing was sent');assert.equal((await liveState()).text,last);
});

test('Another Bible version changes the preview only; Shift+Enter waits for it, and sends nothing if it cannot be loaded',{skip},async()=>{
 await open();await outputOpen();await newBibleItem('John 3:5','Sample verse 5');
 await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 5');
 // WEB answers when told to, ASV never.
 await run("window.realFetch=window.fetch;window.webAnswer=new Promise(r=>{window.letWeb=r;});window.fetch=async(u,o)=>{const url=String(u);if(/translation=asv/.test(url))return new Response('{}',{status:500});if(!/translation=web/.test(url))return window.realFetch(u,o);await window.webAnswer;return new Response(JSON.stringify({reference:'John 3:5',verses:[{book_id:'JHN',book_name:'John',chapter:3,verse:5,text:'Other words 5'}],text:'Other words 5',translation_id:'web',translation_name:'World English Bible'}),{headers:{'Content-Type':'application/json'}});}");
 const choose=v=>run("{const s=document.querySelector('#lookupTranslation');s.focus();if(![...s.options].some(o=>o.value==='"+v+"'))s.add(new Option('"+v+"','"+v+"'));s.value='"+v+"';s.dispatchEvent(new Event('change',{bubbles:true}));}");
 await choose('web');await key('Enter',{modifiers:SHIFT});await wait(300);
 assert.equal(await onScreen(),'Sample verse 5','the old version is not sent again, and the new one is still on its way');
 await run('window.letWeb()');await screenShows('Other words 5');await previewShows('Other words 5');
 const before=(await run("fetch('/api/state').then(r=>r.json()).then(s=>s.live.updated)"));
 await choose('asv');await key('Enter',{modifiers:SHIFT});await toastSays('Nothing was sent');await wait(200);
 assert.equal(await run("fetch('/api/state').then(r=>r.json()).then(s=>s.live.updated)"),before,'nothing goes up in its place');
 // The key: from anywhere, preview only, and the message says what the screen still has.
 await choose('kjv');await previewShows('Sample verse 5');await toastSays('Preview · KJV (Live stays WEB)');
 await run("document.querySelector('#referenceLookup').focus()");
 // No online version answers now: the key says so, and the first Shift+Enter sends nothing.
 await run("Object.keys(localStorage).filter(k=>k.startsWith('wordlight-bible-v2-')).forEach(k=>localStorage.removeItem(k));window.fetch=(f=>async(u,o)=>/^https?:/.test(String(u))?new Response('{}',{status:500}):f(u,o))(window.realFetch)");
 const kept=await run("fetch('/api/state').then(r=>r.json()).then(s=>s.live.updated)");
 await key('v',{code:'KeyV',modifiers:ALT});await toastSays('could not be loaded, so the preview stays KJV');
 assert.equal(await run('document.activeElement.id'),'referenceLookup');
 await key('Enter',{modifiers:SHIFT});await toastSays('Nothing was sent');await wait(150);
 assert.equal(await run("fetch('/api/state').then(r=>r.json()).then(s=>s.live.updated)"),kept,'the audience keeps its version');
 // Pressed again, the box tries the chosen version again. The Send button sends what can be read in the preview.
 await key('Enter',{modifiers:SHIFT});await wait(300);assert.equal(await run("fetch('/api/state').then(r=>r.json()).then(s=>s.live.updated)"),kept,'still nothing');
 await press('[data-action=send]');await screenShows('Sample verse 5');
 await run('window.fetch=window.realFetch');
});

test('Check first: the short warning is never cut off or over a control, on small laptops and in Live only, where Next stays still',{skip},async()=>{
 await addSong('Harvest Unread','[Verse 1]\nUnread opening line\n\n[Chorus]\nUnread chorus line','Verse 1, Chorus','reserve');
 await open();await outputOpen();
 // No standby screen, so Blackout pressed again brings the slide back (with one it goes to the standby).
 await run("{const s=document.querySelector('#standbySelect');s.value='';s.dispatchEvent(new Event('change',{bubbles:true}));}");await until("fetch('/api/state').then(r=>r.json()).then(s=>!s.live.standby?.assetId&&!s.live.standby?.obsScene)",'no standby screen');
 const place="(()=>{const box=document.querySelector('#toast'),said=box.querySelector('.toast-text'),r=box.getBoundingClientRect();return {cut:Math.max(said.scrollHeight-said.clientHeight,said.scrollWidth-said.clientWidth),covered:[...document.querySelectorAll('button,summary,select,.preview-header,#liveCaption')].filter(e=>!box.contains(e)&&e.checkVisibility({visibilityProperty:true})).filter(e=>{const q=e.getBoundingClientRect();return q.width&&q.left<r.right&&q.right>r.left&&q.top<r.bottom&&q.bottom>r.top;}).map(e=>e.id||e.dataset.action||e.className)};})()";
 for(const [width,height] of [[1366,690],[1100,720]]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  await newBibleItem('John 3:7','Sample verse 7');await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 7');
  await searchSongs('harvest unread',1);await key('Enter',{modifiers:SHIFT});
  await toastSays('Check words first — press Shift+Enter again to send');await wait(250);
  assert.deepEqual(await run(place),{cut:0,covered:[]},width+'x'+height);assert.equal(await onScreen(),'Sample verse 7','not sent yet');
  await run("document.querySelector('#songQuery').blur()");await key('o',{code:'KeyO',modifiers:CTRL});await until("document.body.classList.contains('live-only')",'Live only');
  // Live only: Quick jump works, and a Check first song comes back to the full studio to be read.
  await run("{const t=document.querySelector('#toast');t.classList.add('visible');}");await wait(250);
  assert.deepEqual(await run(place),{cut:0,covered:[]},width+'x'+height+' in Live only');
  const next="document.querySelector('#toolbarNext').getBoundingClientRect().left",left=await run(next);
  for(const what of ['black','back'])for(const press of [{key:'B',code:'KeyB',modifiers:SHIFT}]){await key(press.key,press);await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.blank==="+(what==='black')+")",what);await until("document.querySelector('#blackoutToggle').classList.contains('active')==="+(what==='black'),what+' in the studio');await wait(150);assert.equal(await run(next),left,width+'x'+height+': Next does not move with '+what);}
  await key('k',{code:'KeyK',modifiers:CTRL});await until("document.querySelector('#paletteDialog').open",'Quick jump in Live only');
  await cdp('Input.insertText',{text:'harvest unread'});await until("document.querySelector('#paletteList').innerText.includes('Harvest Unread')",'the song');
  await key('Enter',{modifiers:SHIFT});await toastSays('Check words first');
  assert.deepEqual(await run("[document.body.classList.contains('live-only'),document.querySelector('#preview').innerText.includes('Unread opening line')]"),[false,true]);assert.equal(await onScreen(),'Sample verse 7');
  await key('Enter',{modifiers:SHIFT});await screenShows('Unread opening line');
 }
 await cdp('Emulation.clearDeviceMetricsOverride');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('With KJV and the Yoruba Bible installed and no internet, Alt+V goes straight from one to the other in the preview, and Shift+Enter sends it',{skip},async()=>{
 const folder=path.join(dir,'data','bibles','oycb');await mkdir(folder,{recursive:true});
 await writeFile(path.join(folder,'manifest.json'),JSON.stringify({id:'oycb',abbreviation:'OYCB',name:'Open Yoruba Contemporary Bible',credit:'Test',verses:20}));
 await writeFile(path.join(folder,'JHN.json'),JSON.stringify([['Yoruba in the beginning'],[],Array.from({length:20},(_,i)=>'Yoruba verse '+(i+1))]));
 await open();await outputOpen();
 await run("window.asked=[];window.fetch=(f=>async(u,o)=>{if(!/^https?:/.test(String(u)))return f(u,o);window.asked.push(String(u));throw new TypeError('offline');})(window.fetch)");
 await newBibleItem('John 3:5','Sample verse 5');await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 5');
 const updated=()=>run("fetch('/api/state').then(r=>r.json()).then(s=>s.live.updated)"),before=await updated();
 await key('v',{code:'KeyV',modifiers:ALT});await previewShows('Yoruba verse 5');await toastSays('Preview · OYCB (Live stays KJV)');
 assert.equal(await onScreen(),'Sample verse 5');assert.equal(await updated(),before,'the screen was not touched');
 await key('Enter',{modifiers:SHIFT});await screenShows('Yoruba verse 5');
 // And back the other way.
 await key('v',{code:'KeyV',modifiers:ALT|SHIFT});await previewShows('Sample verse 5');assert.equal(await onScreen(),'Yoruba verse 5');
 assert.deepEqual(await run('window.asked'),[],'nothing was looked up online');
});

// Everything that goes live from here on, so a wrong verse that is up only for a moment counts too.
const watch=()=>run("window.wentLive=[];window.liveWatch=new EventSource('/api/events?view=stage');window.liveWatch.onmessage=()=>{};window.liveTimer=setInterval(()=>fetch('/api/state').then(r=>r.json()).then(s=>{const t=s.live.slides[s.live.index]?.text||'';if(window.wentLive.at(-1)!==t)window.wentLive.push(t);}),20)");
const onlySent=async(was,text)=>{await screenShows(text);await wait(300);assert.deepEqual(await run("clearInterval(window.liveTimer),window.liveWatch.close(),window.wentLive"),[was,text]);};
const slowLookups="window.realFetch=window.fetch;window.gate=new Promise(r=>{window.openGate=r;});window.held=0;window.fetch=async(u,o)=>{if(/\\/api\\/bibles\\/(passage|search)/.test(String(u))){window.held++;await window.gate;}return window.realFetch(u,o);}";
const chooseYoruba="{const s=document.querySelector('#lookupTranslation');s.focus();s.value='oycb';s.dispatchEvent(new Event('change',{bubbles:true}));}";
test('Alt+V is for the reference typed or still loading in the Bible box: Shift+Enter sends that one, never the passage before it',{skip},async()=>{
 const altV=()=>key('v',{code:'KeyV',modifiers:ALT}),send=()=>key('Enter',{modifiers:SHIFT});
 const start=async()=>{await open();await outputOpen();await newBibleItem('John 3:5','Sample verse 5');await send();await screenShows('Sample verse 5');await run("document.querySelector('#referenceLookup').select()");await watch();await until("window.wentLive.length===1",'the watch');};
 // Typed, not looked up yet: the preview keeps its verse, and the version is for the typed one.
 await start();await cdp('Input.insertText',{text:'John 3:9'});await altV();await toastSays('Next lookup · John 3:9 · OYCB');
 assert.equal(await run("document.querySelector('#preview').innerText.includes('Sample verse 5')"),true);
 await send();await onlySent('Sample verse 5','Yoruba verse 9');
 // Looked up in KJV and still on its way: the key, and the version list, ask for the same passage in the other version.
 const slow="window.realFetch=window.fetch;window.gate=new Promise(r=>{window.openGate=r;});window.held=0;window.fetch=async(u,o)=>{if(String(u).includes('/api/bibles/passage')){window.held++;await window.gate;}return window.realFetch(u,o);}";
 const choose="{const s=document.querySelector('#lookupTranslation');s.focus();s.value='oycb';s.dispatchEvent(new Event('change',{bubbles:true}));}";
 for(const change of [altV,()=>run(choose)]){
  await start();await run(slow);await cdp('Input.insertText',{text:'John 3:9'});await key('Enter');await until('window.held===1','the slow lookup');
  await change();await until('window.held===2','the lookup in the other version');await send();await wait(150);assert.equal(await onScreen(),'Sample verse 5','nothing goes up while it loads');
  await run('window.openGate()');await onlySent('Sample verse 5','Yoruba verse 9');await run(restoreFetch);
 }
 // It fails: nothing goes up, and the next change of version is still for that passage.
 await start();await run(slow);await cdp('Input.insertText',{text:'John 3:9'});await key('Enter');await until('window.held===1','the slow lookup');
 await run("window.fetch=async(u,o)=>String(u).includes('/api/bibles/passage')?new Response('{\"error\":\"No answer\"}',{status:500}):window.realFetch(u,o)");
 await run(choose);await send();await toastSays('Nothing was sent');assert.equal(await onScreen(),'Sample verse 5');
 await run('window.openGate()');await run(restoreFetch);await send();await onlySent('Sample verse 5','Yoruba verse 9');
 // Typed, not looked up yet, and the version is chosen in the list, or with the key and then the list has the cursor.
 for(const change of [()=>run(choose),async()=>{await altV();await toastSays('Next lookup · John 3:9 · OYCB');await focusOn('#lookupTranslation');},async()=>{await focusOn('#lookupTranslation');await altV();}]){
  await start();await cdp('Input.insertText',{text:'John 3:9'});await change();await toastSays('Next lookup · John 3:9 · OYCB');
  assert.equal(await run("document.querySelector('#preview').innerText.includes('Sample verse 5')"),true,'the preview keeps its verse');
  assert.deepEqual(await run("[document.activeElement.id,document.querySelector('#referenceLookup').value]"),['lookupTranslation','John 3:9']);
  await send();await onlySent('Sample verse 5','Yoruba verse 9');
 }
 // Looked up in the old version without an answer: choosing the other version is still for that one.
 await start();await run("window.realFetch=window.fetch;window.fetch=async(u,o)=>String(u).includes('/api/bibles/passage')?new Response('{\"error\":\"No answer\"}',{status:500}):window.realFetch(u,o)");
 await cdp('Input.insertText',{text:'John 3:9'});await key('Enter');await toastSays('No answer');await run(restoreFetch);
 await run(choose);await toastSays('Next lookup · John 3:9 · OYCB');await send();await onlySent('Sample verse 5','Yoruba verse 9');
 // Use in the versions window: the cursor goes to the box, ready to look up what is typed there.
 await start();await run("localStorage.setItem('wordlight-version-catalog',JSON.stringify({at:Date.now(),rows:[{key:'ao:TST',label:'TST',name:'Test Bible',language:'English',books:66,publicDomain:true}]}));window.realFetch=window.fetch;window.fetch=async(u,o)=>String(u).includes('bible.helloao.org/api/TST/JHN/3')?new Response(JSON.stringify({chapter:{number:3,content:Array.from({length:20},(_,i)=>({type:'verse',number:i+1,text:'Catalogue verse '+(i+1)}))}}),{headers:{'Content-Type':'application/json'}}):window.realFetch(u,o)");
 const useTST=async()=>{await run("document.querySelector('[data-action=versions-open]').click()");await until("document.querySelector('[data-action=version-use]')",'the version list');await run("document.querySelector('[data-action=version-use]').click()");};
 await cdp('Input.insertText',{text:'John 3:9'});await useTST();await toastSays('Next lookup · John 3:9 · TST');
 await until("document.activeElement.id==='referenceLookup'",'the cursor in the Bible box');await send();await onlySent('Sample verse 5','Catalogue verse 9');
 // With nothing typed it is for the open passage, and Shift+Enter straight after waits for it.
 await start();await run("window.realFetch||=window.fetch");await useTST();await send();await onlySent('Sample verse 5','Catalogue verse 5');
 await run(restoreFetch);await run("localStorage.removeItem('wordlight-version-catalog')");
 // No passage open at all.
 await open();await outputOpen();await press('[data-action=item-new]');await run('document.activeElement?.blur()');
 await key('f',{code:'KeyF',modifiers:CTRL});await cdp('Input.insertText',{text:'John 1:1'});
 for(let i=0;i<4&&await run("document.querySelector('#lookupTranslation').value")!=='oycb';i++)await altV();
 assert.equal(await run("document.querySelector('#lookupTranslation').value"),'oycb');
 await send();await screenShows('Yoruba in the beginning');
 // A new item takes the version used last, so the tests after this one get KJV again.
 await newBibleItem('John 3:5','Sample verse 5');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

const altVersion=()=>key('v',{code:'KeyV',modifiers:ALT}),sendKey=()=>key('Enter',{modifiers:SHIFT}),verseCard=n=>"#deck [data-slide=passage-JHN-3-"+n+"]";
const boxHas=()=>run("document.querySelector('#referenceLookup').value"),typeOver=async text=>{await run("{const b=document.querySelector('#referenceLookup');b.focus();b.select();}");await cdp('Input.insertText',{text});};
const startThree=async()=>{await run(restoreFetch);await open();await outputOpen();await newBibleItem('John 3:5-7','Sample verse 5');await sendKey();await screenShows('Sample verse 5');await watch();await until("window.wentLive.length===1",'the watch');};
test('What the operator did last is what goes: a verse picked, a reference typed or a version changed since then is never overruled',{skip},async()=>{
 const altV=altVersion,send=sendKey,verse=verseCard,start=startThree;
 await open();const had=await run("document.querySelectorAll('.item-row').length");
 // The next reference is typed early, then a verse of the open passage is picked: the version is for that verse.
 await start();await typeOver('John 3:9');await press(verse(6));await previewShows('Sample verse 6');await run(chooseYoruba);await previewShows('Yoruba verse 6');await send();await onlySent('Sample verse 5','Yoruba verse 6');
 // The same after a lookup that failed, and with the preview's own arrow.
 await start();await run("window.realFetch=window.fetch;window.fetch=async(u,o)=>String(u).includes('/api/bibles/passage')?new Response('{\"error\":\"No answer\"}',{status:500}):window.realFetch(u,o)");
 await typeOver('John 3:9');await key('Enter');await toastSays('No answer');await run(restoreFetch);await press('#previewNext');await previewShows('Sample verse 6');await run(chooseYoruba);await send();await onlySent('Sample verse 5','Yoruba verse 6');
 // Sent with a double-click instead.
 await start();await typeOver('John 3:9');await run("for(const detail of [1,2])document.querySelector('"+verse(6)+"').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail}))");await screenShows('Sample verse 6');await run(chooseYoruba);await previewShows('Yoruba verse 6');await send();await screenShows('Yoruba verse 6');await wait(300);
 assert.deepEqual(await run("clearInterval(window.liveTimer),window.liveWatch.close(),window.wentLive"),['Sample verse 5','Sample verse 6','Yoruba verse 6']);
 // Alt+V away from the box is for the preview, and the version list goes on from there.
 await start();await typeOver('John 3:9');await run('document.activeElement.blur()');await altV();await previewShows('Yoruba verse 5');await focusOn('#lookupTranslation');await send();await onlySent('Sample verse 5','Yoruba verse 5');
 // Typing again after picking a verse makes it the typed one again.
 await start();await typeOver('John 3:8');await press(verse(6));await typeOver('John 3:9');await run(chooseYoruba);await toastSays('Next lookup · John 3:9 · OYCB');await send();await onlySent('Sample verse 5','Yoruba verse 9');
 // A send waiting for a version does not go once another reference and version are chosen, or another verse is picked.
 for(const change of [async()=>{await typeOver('John 3:12');await altV();await toastSays('Next lookup · John 3:12');},()=>press(verse(7))]){
  await start();await run(slowLookups);await run(chooseYoruba);await until('window.held===1','the version loading');await send();await change();
  await run('window.openGate()');await toastSays('Nothing was sent');await wait(400);assert.deepEqual(await run("clearInterval(window.liveTimer),window.liveWatch.close(),window.wentLive"),['Sample verse 5']);
 }
 // Also from Alt+V on a reference that was still being looked up.
 await start();await run(slowLookups);await typeOver('John 3:9');await key('Enter');await until('window.held===1','the lookup');await altV();await until('window.held===2','the other version');await send();
 await typeOver('John 3:12');await altV();await run('window.openGate()');await toastSays('Nothing was sent');await wait(400);assert.equal(await onScreen(),'Sample verse 5');assert.equal(await boxHas(),'John 3:12');
 await run("clearInterval(window.liveTimer),window.liveWatch.close()");
 await run(restoreFetch);await keepItems(had);await newBibleItem('John 3:5','Sample verse 5');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('What is typed in the Bible box while a search or lookup is on its way stays there, and a version chosen from a notice is for the passage',{skip},async()=>{
 const altV=altVersion,send=sendKey,verse=verseCard,start=startThree;
 await open();const had=await run("document.querySelectorAll('.item-row').length");
 // Words being searched for do not come back over a reference typed since, and a send that waited for them says so.
 for(const early of [()=>key('Enter'),send]){
  await start();await run(slowLookups);await typeOver('in the beginning');await early();await until('window.held===1','the word search');await typeOver('John 3:9');await run('window.openGate()');
  if(early===send)await toastSays('Nothing was sent');
  await wait(400);assert.equal(await boxHas(),'John 3:9');await run(restoreFetch);await run(chooseYoruba);await send();await onlySent('Sample verse 5','Yoruba verse 9');
 }
 // Typed while a lookup is on its way: it stays, with the cursor at its end, and the first one still arrives.
 await start();await run(slowLookups);await typeOver('John 3:9');await key('Enter');await until('window.held===1','the lookup');await typeOver('John 3:1');await run('window.openGate()');await previewShows('Sample verse 9');await wait(100);
 await cdp('Input.insertText',{text:'2'});assert.equal(await boxHas(),'John 3:12');await send();await onlySent('Sample verse 5','Sample verse 12');
 // Pressed twice, it is looked up once and sent once.
 await start();await run(slowLookups);await typeOver('John 3:9');await run(chooseYoruba);await send();await until('window.held===1','the lookup');await send();await toastSays('Still finding');
 await run('window.openGate()');await onlySent('Sample verse 5','Yoruba verse 9');assert.equal(await run('window.held'),1);
 // With a notice of the same item in the preview, another version shows and sends the passage, not the notice.
 for(const change of [altV,()=>run(chooseYoruba)]){
  await start();await run("document.querySelector('[data-tab=slides]').click()");await press('[data-action=new-text]');await until("document.querySelector('#deck [data-slide^=text-]')",'the notice');
  await press('#deck [data-slide^=text-]');await run("document.querySelector('[data-tab=passage]').click()");await until("document.querySelector('#referenceLookup')",'the Bible tab');
  assert.equal(await run("document.querySelector('#preview').innerText.includes('verse')"),false);
  await change();await previewShows('Yoruba verse 5');await send();await onlySent('Sample verse 5','Yoruba verse 5');
 }
 await run(restoreFetch);await keepItems(had);await newBibleItem('John 3:5','Sample verse 5');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Quick jump sends a verse with Shift+Enter and leaves the Bible box ready for the next one, wherever the cursor was',{skip},async()=>{
 await open();await outputOpen();await press('[data-action=item-new]');
 const jumpAndSend=async(from,verse)=>{
  await focusOn(from);await openQuickJump();await cdp('Input.insertText',{text:'John 3:'+verse});
  await until("document.querySelector('.palette-item.active .palette-title')?.textContent==='John 3:"+verse+"'",'the verse as the top result');
  await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse '+verse);await toastSays('John 3:'+verse+' is now on screen.');
  assert.equal(await run('document.activeElement.id'),'referenceLookup','from '+from);
  assert.deepEqual(await run("(()=>{const b=document.activeElement;return [b.value,b.value.slice(b.selectionStart,b.selectionEnd)];})()"),['John 3:'+verse,'John 3:'+verse],'all of it selected');
 };
 for(const [i,from] of ['#sessionTitle','#textHeading','#textBody','.item-row.selected'].entries()){
  await press('[data-tab=slides]');if(!await run("!!document.querySelector('#textHeading')"))await press('[data-action=slide-preset]');
  await until("document.querySelector('#textHeading')",'the slide editor');await jumpAndSend(from,11+i);
 }
 // In an item with only the verse, Right goes to the next verse, and typing replaces the reference.
 await press('[data-action=item-new]');await press('[data-tab=slides]');await jumpAndSend('#sessionTitle',16);
 await key('ArrowRight');await screenShows('Sample verse 17');
 await cdp('Input.insertText',{text:'John 3:2'});assert.equal(await run("document.querySelector('#referenceLookup').value"),'John 3:2');
 await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 2');
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

// What Shift+Enter sends after the preview was filled from somewhere else than the row or box the cursor is in.
const liveUpdated=()=>run("fetch('/api/state').then(r=>r.json()).then(s=>s.live.updated)");
const nothingSent=async(work,what)=>{const before=await liveUpdated();await work();await wait(250);assert.equal(await liveUpdated(),before,what);};
const songOnly=async words=>{await searchSongs(words,1);return run("document.querySelector('.song-hit').innerText.split('\\n')[0]");};

test('A verse heard (L) is what Shift+Enter sends, never the song under the cursor, also while it loads or when it fails',{skip},async()=>{
 // Listening has already heard John 3:9. The real stream would say that nothing has been heard.
 const {identifier}=await cdp('Page.addScriptToEvaluateOnNewDocument',{source:"{const real=window.fetch;window.fetch=(u,o)=>u==='/api/listen'?Promise.resolve(new Response(JSON.stringify({listening:false,suggestions:[{id:'a',reference:'John 3:9',heard:'nine',source:'said',confidence:90}]}),{headers:{'Content-Type':'application/json'}})):real(u,o);const Stream=window.EventSource;window.EventSource=class extends Stream{constructor(u){super(u==='/api/listen/events'?'/api/events?view=stage':u);if(u==='/api/listen/events')this.close();}};}"});
 await open();await outputOpen();await until("document.querySelector('[data-listen=pick]')!==null",'the verse heard');
 await newBibleItem('John 3:5','Sample verse 5');await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 5');
 const row='.song-hit [data-action=song-peek]';
 await songOnly('harvest evening');await focusOn(row);
 await key('l',{code:'KeyL'});await previewShows('Sample verse 9');await focusOn(row);
 await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 9');
 // That was the one press the verse was for: the next is about the row again.
 await focusOn(row);await key('Enter',{modifiers:SHIFT});await screenShows('Evening opening line');await previewShows('Evening opening line');
 // The same with the song in the preview and a slow Bible.
 await newBibleItem('John 3:5','Sample verse 5');await songOnly('harvest evening');await focusOn(row);await key('Enter',{text:'\r'});await previewShows('Evening opening line');
 await run("window.realFetch=window.fetch;window.gate=new Promise(r=>{window.openGate=r;});window.fetch=async(u,o)=>{if(String(u).includes('/api/bibles/passage'))await window.gate;return window.realFetch(u,o);}");
 await nothingSent(async()=>{
  await key('l',{code:'KeyL'});await until("!document.querySelector('#preview').innerText.includes('Evening opening line')",'the song to leave the preview');
  for(const press of [1,2]){await key('Enter',{modifiers:SHIFT});await toastSays('Still finding that passage');}
 },'nothing goes up while the verse loads');
 await run('window.openGate()');await previewShows('Sample verse 9');await focusOn(row);
 await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 9');
 // It cannot be loaded: the first press says so, and only then is the row meant again.
 await run("window.fetch=async(u,o)=>String(u).includes('/api/bibles/passage')?new Response('{\"error\":\"No answer\"}',{status:500}):window.realFetch(u,o)");
 await focusOn(row);await nothingSent(async()=>{
  await key('l',{code:'KeyL'});await until("document.querySelector('#toast .toast-text')?.textContent.includes('No answer')",'the lookup to fail');
  await key('Enter',{modifiers:SHIFT});await toastSays('Nothing was sent: John 3:9');
 },'the song is not sent in its place');
 await key('Enter',{modifiers:SHIFT});await screenShows('Evening opening line');
 await run(restoreFetch);await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier});
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Going to a search box after Alt+↑, or Alt+V with no passage open, leaves Shift+Enter to the marked song',{skip},async()=>{
 await open();await outputOpen();await newBibleItem('John 3:5','Sample verse 5');await newBibleItem('John 3:7','Sample verse 7');
 await songOnly('harvest evening');
 await key('ArrowUp',{modifiers:ALT});await previewShows('Sample verse 5');
 await key('s',{code:'KeyS',modifiers:CTRL});assert.equal(await run('document.activeElement.id'),'songQuery');assert.notEqual(await run(marked),'','a song is marked');
 await key('Enter',{modifiers:SHIFT});await screenShows('Evening opening line');
 // The song is in the preview, so there is no version to change; the song marked since is the one that goes.
 await songOnly('harvest morning');await key('v',{code:'KeyV',modifiers:ALT});await toastSays('Open a Bible passage first');
 await key('Enter',{modifiers:SHIFT});await screenShows('Opening harvest line');
 // Without going to a box, the item opened with Alt and an arrow is still what goes, once.
 await key('ArrowDown',{modifiers:ALT});await previewShows('Sample verse 7');
 await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 7');
 await key('Enter',{modifiers:SHIFT});await screenShows('Opening harvest line');
});

test('A song from Quick jump that loads late never takes Shift+Enter back from the song marked since, and is what goes if nothing was',{skip},async()=>{
 const holdSong="window.realFetch=window.fetch;window.gate=new Promise(r=>{window.openGate=r;});window.held=0;window.let=0;window.fetch=async(u,o)=>{if(!String(u).includes('/api/songs/item?'))return window.realFetch(u,o);window.held++;await window.gate;const r=await window.realFetch(u,o);window.let++;return r;}";
 const jump=async()=>{
  await open();await outputOpen();await newBibleItem('John 3:5','Sample verse 5');await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 5');
  await run(holdSong);await openQuickJump();await cdp('Input.insertText',{text:'harvest morning'});await until("document.querySelector('.palette-item.active .palette-title')?.textContent==='Harvest Morning'",'the song as the top result');
  await key('Enter');await until("window.held===1&&document.activeElement?.id==='songQuery'",'the song on its way');
 };
 // Another song is typed and marked meanwhile: that one goes, and the late one does not even reach the preview.
 await jump();await cdp('Input.insertText',{text:'harvest evening'});await until("document.querySelectorAll('.song-hit').length===1&&document.querySelector('.song-hit').innerText.includes('Harvest Evening')",'the other song');
 await run('window.openGate()');await until('window.let===1','the late answer');await wait(200);
 assert.equal(await run("document.querySelector('#preview').innerText.includes('Sample verse 5')"),true,'the late song is dropped');assert.equal(await onScreen(),'Sample verse 5');
 await key('Enter',{modifiers:SHIFT});await screenShows('Evening opening line');await wait(200);assert.equal(await onScreen(),'Evening opening line');
 await run(restoreFetch);
 // Nothing typed since: Shift+Enter waits for the song asked for, and never sends the older preview.
 await jump();await nothingSent(()=>key('Enter',{modifiers:SHIFT}),'nothing goes up while the song loads');
 await run('window.openGate()');await screenShows('Opening harvest line');
 await run(restoreFetch);assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Shift+Enter in the Bible box sends its passage, not a song or notice in the preview, and arrows edit a reference already there',{skip},async()=>{
 await open();await outputOpen();await newBibleItem('John 3:16-18','Sample verse 16');
 await songOnly('harvest evening');await key('Enter');await previewShows('Evening opening line');
 await key('f',{code:'KeyF',modifiers:CTRL});assert.match(await run("document.querySelector('#referenceLookup').value"),/^John 3:16.18$/);
 await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 16');assert.equal((await liveState()).count,3);
 // Just sent: the arrows step the screen. Opened again with the text there: they move the cursor in it.
 await key('ArrowRight');await screenShows('Sample verse 17');
 await key('f',{code:'KeyF',modifiers:CTRL});
 await nothingSent(()=>key('ArrowRight'),'Right only takes the cursor to the end of the reference');
 assert.deepEqual(await run("(()=>{const b=document.querySelector('#referenceLookup');return [b.selectionStart===b.value.length,b.selectionEnd===b.value.length];})()"),[true,true]);
 // An emptied box sends the preview.
 await run("{const b=document.querySelector('#referenceLookup');b.value='';b.dispatchEvent(new Event('input',{bubbles:true}));}");
 await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 16');
 // A notice in the same item.
 await press('[data-tab=slides]');await press('[data-action=new-text]');await until("document.querySelector('#textHeading')!==null",'the slide editor');
 await run("{const h=document.querySelector('#textHeading');h.value='Please be seated';h.dispatchEvent(new Event('input',{bubbles:true}));}");await previewShows('Please be seated');
 await press('[data-action=send]');await until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.index===3)",'the notice on screen');
 await key('f',{code:'KeyF',modifiers:CTRL});await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 16');
 // Esc still leaves a song box that was only opened, with its words kept.
 await key('s',{code:'KeyS',modifiers:CTRL});await key('Escape');
 assert.deepEqual(await run("[document.activeElement===document.body,document.querySelector('#songQuery').value]"),[true,'harvest evening']);
 assert.deepEqual(pageErrors,[],'no script error in the page');
});

test('Holding Shift+Enter on a song marked Check first only looks at it: a fresh press sends it',{skip},async()=>{
 await open();await outputOpen();await newBibleItem('John 3:5','Sample verse 5');await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 5');
 await songOnly('harvest unread');
 const down=autoRepeat=>cdp('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Enter',code:'Enter',modifiers:SHIFT,windowsVirtualKeyCode:13,autoRepeat});
 await nothingSent(async()=>{
  await down(false);await previewShows('Unread opening line');await toastSays('Check words first');
  for(let i=0;i<6;i++){await down(true);await wait(40);}
 },'a held key never sends');
 await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',modifiers:SHIFT,windowsVirtualKeyCode:13});
 await key('Enter',{modifiers:SHIFT});await screenShows('Unread opening line');
 // The Bible box too: one press, one send.
 await press('[data-tab=passage]');await run("document.querySelector('#referenceLookup').select()");await cdp('Input.insertText',{text:'John 3:8'});
 await nothingSent(()=>down(true),'a repeat on its own does nothing');
 await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 8');
});

test('Shift+Enter on the version list keeps the verse in the preview, and Left goes back through a point between two verses',{skip},async()=>{
 await open();await outputOpen();await newBibleItem('John 3:16-18','Sample verse 16');
 const verse=n=>"#deck [data-slide=passage-JHN-3-"+n+"]";
 await press(verse(17));await previewShows('Sample verse 17');
 await run("{const s=document.querySelector('#lookupTranslation');s.focus();s.value='oycb';s.dispatchEvent(new Event('change',{bubbles:true}));}");
 await key('Enter',{modifiers:SHIFT});await screenShows('Yoruba verse 17');
 const now=await liveState();assert.deepEqual([now.index,now.count],[1,3]);
 // Verse 16, a point, verse 17, verse 18.
 await newBibleItem('John 3:16-18','Sample verse 16');
 await press('[data-tab=slides]');await press('[data-action=new-text]');await until("document.querySelector('#textHeading')!==null",'the slide editor');
 await run("{const h=document.querySelector('#textHeading');h.value='Point one';h.dispatchEvent(new Event('input',{bubbles:true}));}");
 for(const place of [3,2]){await press('[data-action=slide-earlier]');await until("document.querySelector('#deck .slide-card:nth-child("+place+")')?.innerText.includes('Point one')",'the point as slide '+place);}
 await press(verse(17));await previewShows('Sample verse 17');await press('[data-action=send]');await screenShows('Sample verse 17');
 await run('document.activeElement?.blur()');
 const at=(index,count)=>until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.index==="+index+"&&s.live.slides.length==="+count+")",'slide '+(index+1)+' of '+count);
 await at(2,4);await key('ArrowLeft');await at(1,4);await key('ArrowLeft');await at(0,4);
 // Before the first verse of the item is the verse before it.
 await key('ArrowLeft');await screenShows('Sample verse 15');
});

test('With One click sends on, a mouse click on a song sends it and Enter on its row only looks',{skip},async()=>{
 const click=value=>run("fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({resultClick:'"+value+"'})}).then(r=>r.ok)");
 await click('send');await open();await outputOpen();await newBibleItem('John 3:5','Sample verse 5');await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 5');
 await songOnly('harvest evening');
 await nothingSent(async()=>{
  await focusOn('.song-hit [data-action=song-peek]');await key('Enter',{text:'\r'});await previewShows('Evening opening line');
  await run("[...document.querySelectorAll('[data-action=song-peek-section]')].find(p=>p.innerText.includes('Chorus')).focus()");
  await key('Enter',{text:'\r'});await previewShows('Harvest evening we sing');
 },'Enter never sends');
 await clickOn('.song-hit [data-action=song-peek]');await screenShows('Evening opening line');
 await click('preview');
});

test('B and Shift+B hide and black out the screen, from the studio and from the projector window',{skip},async()=>{
 await open();await outputOpen();await newBibleItem('John 3:5','Sample verse 5');await key('Enter',{modifiers:SHIFT});await screenShows('Sample verse 5');
 const hidden=(blank,black)=>until("fetch('/api/state').then(r=>r.json()).then(s=>s.live.blank==="+blank+"&&!!s.live.blankBlack==="+black+")",'blank '+blank+', black '+black);
 const both=async()=>{await key('b',{code:'KeyB'});await hidden(true,false);await wait(150);await key('b',{code:'KeyB'});await hidden(false,false);await wait(150);await key('B',{code:'KeyB',modifiers:SHIFT});await hidden(true,true);await wait(150);await key('b',{code:'KeyB'});await hidden(false,false);};
 await run('document.activeElement?.blur()');await both();
 await cdp('Page.navigate',{url:site+'?view=output'});await until("location.search==='?view=output'&&document.body?.innerText.includes('Sample verse 5')",'the projector page');await both();
 await open();
});
