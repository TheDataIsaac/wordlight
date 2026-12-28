// The studio and the phone page in a real browser, on a slow link, with a clock that is out, and with keys held down.
// Uses Chrome or Edge if one is installed, and is skipped otherwise. Everything runs on test ports with throwaway folders.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {DEFAULT,snapshot} from './dist/core.mjs';
import {cleanTimer,timerSigned,formatTimer} from './dist/timer.mjs';
import {newSong,editSong} from './dist/songs.mjs';
import {hashPassword} from './remote-server.mjs';
import {createBridgeQueue,needsResend,companionLive} from './dist/bridge.mjs';

const cwd=path.dirname(fileURLToPath(import.meta.url)),port=18990,phonePort=18995,debugPort=18991,site='http://127.0.0.1:'+port+'/',password='sample pass 1';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const browserPath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p));
if(!browserPath&&process.env.WORDLIGHT_RELEASE_CHECK)throw new Error('The release check needs Chrome or Edge for the studio tests. Install one or set CHROME_PATH.');
const skip=browserPath?false:'No Chrome or Edge on this computer';
let dir,server,chrome,socket,nextId=0;const waiting=new Map(),pageErrors=[];
function cdp(method,params={}){const id=++nextId;socket.send(JSON.stringify({id,method,params}));return new Promise(resolve=>waiting.set(id,resolve));}
async function run(expression){const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function until(check,what){for(let i=0;i<300;i++){if(typeof check==='string'?await run(check):await check())return;await wait(30);}assert.fail('Timed out waiting for '+what);}
const CODES={' ':32,ArrowRight:39,PageDown:34,Enter:13,b:66,F2:113};
// Pressed, then repeated by the keyboard as a held key is.
async function hold(name,{repeats=0,modifiers=0}={}){
 const key={key:name,code:name===' '?'Space':name,modifiers,windowsVirtualKeyCode:CODES[name]};
 for(let i=0;i<=repeats;i++)await cdp('Input.dispatchKeyEvent',{type:'rawKeyDown',...key,autoRepeat:i>0});
 await cdp('Input.dispatchKeyEvent',{type:'keyUp',...key});
}
const live=async()=>(await (await fetch(site+'api/state')).json()).live;
const post=async body=>(await fetch(site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
const slides=Array.from({length:12},(_,i)=>({id:'t'+i,type:'text',title:'Slide '+(i+1),text:'Words '+(i+1)}));
async function deck(change={}){const now=await live(),next={...snapshot(DEFAULT),slides,index:0,timer:cleanTimer({}),...change},r=await post({live:next,base:now.updated});assert.ok(!r.superseded);return r.updated;}
async function go(url,ready,what){await run('window.__old=1').catch(()=>{});await cdp('Page.navigate',{url});await until('!window.__old&&('+ready+')',what);}
// The studio showing the deck, with every screen change it sends kept in window.sent and held back by window.lag ms.
async function studio(change){
 await deck(change);await go(site,"document.querySelector('[data-action=settings-open]')!==null&&document.querySelector('#saveStatus')?.textContent.startsWith('Saved on this computer')",'the studio');
 await until("document.querySelector('#liveStage')?.innerText.includes('Words ')",'the deck on the live view');
 await run("window.sent=[];window.lag=0;window.realFetch=window.fetch;window.fetch=async(u,o)=>{const b=o?.method==='POST'&&u==='/api/state'?JSON.parse(o.body):null;if(b?.live||b?.liveOp){sent.push(b);if(lag)await new Promise(r=>setTimeout(r,lag));}return realFetch(u,o);};document.activeElement?.blur();");
}
const toastText=()=>run("document.querySelector('#toast').textContent");

async function startServer(){
 server=spawn(process.execPath,['server.mjs','--no-open'],{cwd,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(phonePort),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:path.join(dir,'data'),WORDLIGHT_FREESHOW_INDEX:path.join(dir,'none.json')},stdio:'ignore'});
 for(let i=0;i<100;i++){try{if((await fetch(site+'api/health')).ok)break;}catch{}await wait(100);}
}

before(async()=>{
 if(skip)return;
 dir=await mkdtemp(path.join(tmpdir(),'wordlight-reliability-browser-'));const data=path.join(dir,'data');
 await mkdir(path.join(data,'bibles','kjv'),{recursive:true});
 await writeFile(path.join(data,'bibles','kjv','manifest.json'),JSON.stringify({id:'kjv',abbreviation:'KJV',name:'King James Version',credit:'Test',verses:20}));
 await writeFile(path.join(data,'bibles','kjv','JHN.json'),JSON.stringify([['In the beginning was the Word'],[],Array.from({length:20},(_,i)=>'Sample verse '+(i+1))]));
 await writeFile(path.join(data,'remote.json'),JSON.stringify({version:1,enabled:true,password:await hashPassword(password)}));
 await startServer();
 chrome=spawn(browserPath,['--headless=new','--remote-debugging-port='+debugPort,'--user-data-dir='+path.join(dir,'browser'),'--no-first-run','--disable-gpu','--window-size=1600,1000','about:blank'],{stdio:'ignore'});
 let target;for(let i=0;i<100&&!target;i++){try{target=(await (await fetch('http://127.0.0.1:'+debugPort+'/json')).json()).find(t=>t.type==='page');}catch{}await wait(100);}
 socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>{socket.onopen=r;});
 socket.onmessage=ev=>{const m=JSON.parse(ev.data);if(m.id&&waiting.has(m.id)){waiting.get(m.id)(m.result||{});waiting.delete(m.id);}if(m.method==='Runtime.exceptionThrown')pageErrors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);};
 await cdp('Runtime.enable');await cdp('Page.enable');
});
after(async()=>{
 if(skip)return;
 socket?.close();chrome?.kill();server?.kill();await wait(500);await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});
});

test('A key held down moves one slide, and holding B or Shift+Enter acts once',{skip},async()=>{
 await studio();
 for(const [i,name] of ['ArrowRight',' ','PageDown'].entries()){
  await hold(name,{repeats:6});await until(async()=>(await live()).index===i+1,name+' to move on');await wait(150);
  assert.equal((await live()).index,i+1,name+' held down');
 }
 await hold('b',{repeats:5});await until(async()=>(await live()).blank,'the screen to hide');await wait(150);
 assert.equal((await live()).blank,true);assert.equal(await run('sent.length'),4,'one change for each key');
 await hold('Enter',{repeats:5,modifiers:8});await wait(300);assert.equal(await run('sent.length'),5);
 assert.deepEqual(pageErrors,[]);
});
test('Quick presses on a slow link add up, one request at a time, and none is lost or refused',{skip},async()=>{
 await studio();await run('window.lag=250');
 for(let i=0;i<4;i++)await hold('ArrowRight');await hold('ArrowLeft');
 await until(async()=>(await live()).index===3,'four forward and one back');await wait(400);
 assert.equal((await live()).index,3);assert.deepEqual(await run('sent.map(b=>b.liveOp.index)'),[1,3]);
 assert.doesNotMatch(await toastText(),/just changed/);
});
test('Waiting presses are dropped when another slide goes up, and B straight after Next hides the screen',{skip},async()=>{
 await studio();await run('window.lag=300');
 await hold('ArrowRight');await hold('ArrowRight');await hold('ArrowRight');
 await post({liveOp:{index:8},base:(await live()).updated});
 await wait(900);assert.equal((await live()).index,8,'the slide chosen elsewhere stays');assert.equal(await run('sent.length'),1);
 await hold('ArrowRight');await hold('ArrowRight');await hold('b');
 await until(async()=>(await live()).blank,'the screen to hide');await wait(500);
 const now=await live();assert.equal(now.index,9,'the step already on its way, and nothing after it');assert.equal(now.blank,true);
});
test('B and Shift+B hide at once, behind a stuck Next and over a slide chosen elsewhere; a late B never brings a slide back',{skip},async()=>{
 for(const modifiers of [0,8]){
  await studio();
  // Next takes three seconds to leave this laptop; everything else goes at once.
  await run("{const f=window.fetch;window.fetch=async(u,o)=>{if(o?.body?.includes?.('\"index\"'))await new Promise(r=>setTimeout(r,3000));return f(u,o);};}");
  await hold('ArrowRight');await hold('ArrowRight');const pressed=Date.now();await hold('b',{modifiers});
  await until(async()=>(await live()).blank,'the screen to hide');assert.ok(Date.now()-pressed<1000,'without waiting for Next');
  await wait(3300);const now=await live();assert.deepEqual([now.index,now.blank,now.blankBlack],[0,true,modifiers===8],'the late Next does not undo it');
  // Another laptop moves the slide just before the press arrives.
  await studio();await run('window.lag=300');await hold('b',{modifiers});await wait(50);
  await post({liveOp:{index:6},base:(await live()).updated});
  await until(async()=>(await live()).blank,'the newer slide to hide');assert.equal((await live()).index,6);
  await wait(200);assert.doesNotMatch(await toastText(),/just changed/);
 }
 // Now showing it again, just as someone blacks the screen out.
 await studio();await hold('b');await until(async()=>(await live()).blank,'the screen to hide');await wait(200);
 await run('window.lag=300');await hold('b');await wait(50);
 await post({liveOp:{blank:true,blankBlack:true},base:(await live()).updated});
 await until("/just changed/.test(document.querySelector('#toast').textContent)",'the reason');
 const now=await live();assert.deepEqual([now.blank,now.blankBlack],[true,true]);
});
test('A timer that arrives while the studio is checking the screen does not hide the slide it just sent',{skip},async()=>{
 // Messages from Wordlight are held back, so the check of the whole screen and the older timer message cross.
 const script=await cdp('Page.addScriptToEvaluateOnNewDocument',{source:"window.held=null;const Real=EventSource;window.EventSource=class extends Real{set onmessage(f){super.onmessage=ev=>held?held.push({text:ev.data,show:()=>f(ev)}):f(ev);}};"});
 try{
  await studio();
  await run("window.held=[];window.lag=300;{const f=window.fetch;window.fetch=async(u,o)=>{const r=await f(u,o),timer=held.find(m=>JSON.parse(m.text).liveOp?.timer);if(o?.method!=='POST'&&u==='/api/state'&&timer&&!window.crossed){timer.show();window.crossed=JSON.stringify([timer.text,held.length]);}return r;};}");
  await hold('ArrowRight');await wait(50);
  await post({liveOp:{timer:cleanTimer({visible:true,durationMs:120000})},base:(await live()).updated});
  await until('window.crossed!==undefined','the messages to cross');await wait(300);
  assert.equal(await run("document.querySelector('#liveStage').innerText.includes('Words 2')"),true,'the slide this studio sent');
  assert.equal(await run("document.querySelector('#liveStage .timer-overlay')?.textContent"),'02:00');
 }finally{await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:script.identifier});}
});
test('A timer set elsewhere does not stop Next here, and this studio ends up with both',{skip},async()=>{
 await studio();await run('window.lag=300');
 await hold('ArrowRight');await wait(50);
 await post({liveOp:{timer:cleanTimer({visible:true,durationMs:120000})},base:(await live()).updated});
 await until(async()=>(await live()).index===1,'the slide');await run('window.lag=0');
 await until("document.querySelector('#liveStage .timer-overlay')?.textContent==='02:00'&&document.querySelector('#liveStage').innerText.includes('Words 2')",'both on the live view');
 await hold('ArrowRight');await until(async()=>(await live()).index===2,'the next slide');
 assert.equal((await live()).timer.visible,true);
});
test('The Send button does not put the preview over a screen that has just been blacked out',{skip},async()=>{
 await studio();await run('window.lag=300');
 await run("document.querySelector('[data-action=send]').click()");await wait(50);
 await post({liveOp:{blank:true,blankBlack:true},base:(await live()).updated});
 await until("/just changed/.test(document.querySelector('#toast').textContent)",'the reason');
 const now=await live();assert.equal(now.blankBlack,true);assert.equal(now.slides.length,12);
 assert.ok(await run('sent[0].base>0'));
});
test('With no answer the studio says it is checking, then shows what is really on screen',{skip},async()=>{
 await studio();
 await run("window.said=[];new MutationObserver(()=>said.push(document.querySelector('#toast').textContent)).observe(document.querySelector('#toast'),{childList:true,characterData:true,subtree:true});const f=window.fetch;window.fetch=async(u,o)=>{if(o?.body?.includes?.('liveOp')){await realFetch(u,o);throw new TypeError('Failed to fetch');}return f(u,o);};");
 await hold('ArrowRight');
 await until("said.some(t=>/live view shows what is on screen now/.test(t))",'the check to finish');
 assert.ok(await run("said.some(t=>t.startsWith('No answer from Wordlight yet. Checking what is on screen'))"));
 assert.ok(!(await run("said.join(' ')")).includes('kept its last slide'),'it did go up, so nothing may say it did not');
 assert.match(await run("document.querySelector('#liveStage').innerText"),/Words 2/);
});
test('A link that has gone quiet for 8 seconds is noticed, and the banner says what to check',{skip},async()=>{
 const script=await cdp('Page.addScriptToEvaluateOnNewDocument',{source:"window.streams=0;window.jump=0;window.still=0;window.deaf=false;window.cut=false;const now=Date.now.bind(Date);Date.now=()=>(window.still||now())+window.jump;const Real=EventSource;window.EventSource=class extends Real{constructor(...a){super(...a);window.streams++;for(const type of ['open','message','ping'])super.addEventListener(type,ev=>{if(cut){ev.stopImmediatePropagation();return;}if(!deaf)window.heardAt=now();});}addEventListener(type,f){super.addEventListener(type,type==='ping'?ev=>{if(!deaf)f(ev);}:f);}};"});
 try{
  await studio();await until('window.heardAt>0','the stream to speak');const open=await run('streams');
  // No ping is heard from here on. The clock is held at 7.5 seconds after the last word, so the real wait covers two looks
  // (one every 1.5 seconds) without passing 8 seconds.
  await run('window.deaf=true;window.still=heardAt;window.jump=7500');await wait(3300);assert.equal(await run('streams'),open,'7.5 seconds without a word is not yet a lost link');
  await run('window.jump=8500');await until('streams>'+open,'the stream to be opened again after 8.5 seconds');
  // The page cannot reach Wordlight at all from here on. The new stream is cut as well: its first messages may still be on
  // their way, and one heard after the jump would start the 8 seconds again and make the banner later than until() waits.
  await run("window.cut=true;window.fetch=async()=>{throw new TypeError('Failed to fetch');};window.still=0;window.jump=45000");
  await until("document.querySelector('#offlineBanner')!==null",'the banner');
  assert.match(await run("document.querySelector('#offlineBanner').textContent"),/sends won’t reach them\. Check the connection, or restart Wordlight or the church laptop link\./);
 }finally{await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:script.identifier});}
});
test('A studio on a laptop three minutes fast or slow starts a timer that is right everywhere, and says its clock is out',{skip},async()=>{
 for(const [skew,said] of [[180000,'3 min ahead of'],[-180000,'3 min behind']]){
  const script=await cdp('Page.addScriptToEvaluateOnNewDocument',{source:'const now=Date.now.bind(Date);Date.now=()=>now()+('+skew+');'});
  try{
   await studio();await until("document.querySelector('#toast').textContent.includes("+JSON.stringify(said)+')','the message about the clock');
   await run("document.querySelector('[data-action=timer]').click()");await until("!document.querySelector('#timerClockNote').hidden",'the note in the Timer');
   assert.ok((await run("document.querySelector('#timerClockNote').textContent")).includes(said));
   await run("document.querySelector('#timerMinutes').value='5';document.querySelector('[data-action=timer-start]').click()");
   await until(async()=>(await live()).timer.running,'the timer to start');
   const {timer}=await live(),here=formatTimer(timerSigned(timer));
   assert.match(here,/^0(5:00|4:59)$/,'on the companion, skew '+skew);
   assert.match(await run("document.querySelector('#timerReadout').textContent"),/^0(5:00|4:5[89])$/,'on the laptop itself');
   // A presentation window on that laptop counts by the same clock.
   await go(site+'?view=output',"document.querySelector('.timer-overlay')!==null",'the output');
   const shown=await run("document.querySelector('.timer-overlay').textContent"),left=timerSigned(timer)/1000,[m,s]=shown.split(':').map(Number);
   assert.ok(Math.abs(m*60+s-left)<3,shown+' with '+left+' s left');
  }finally{await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:script.identifier});}
 }
 assert.deepEqual(pageErrors,[]);
});

// ---- Losing Wordlight, and hiding the screen on a bad link ----
// The page's newest event stream is kept in window.es, its number in window.streams, and Date can be moved on. While
// window.deaf is set the page hears no ping from Wordlight, and while window.dead is set no new stream can open.
const WATCHED="window.streams=0;const Real=EventSource;window.EventSource=class extends Real{constructor(...a){super(window.dead?'/api/nowhere':a[0]);window.streams++;window.es=this;}addEventListener(type,f){super.addEventListener(type,type==='ping'?ev=>{if(!window.deaf||!ev.isTrusted)f(ev);}:f);}};window.jump=0;const now=Date.now.bind(Date);Date.now=()=>now()+window.jump;";
async function watched(body){
 const script=await cdp('Page.addScriptToEvaluateOnNewDocument',{source:WATCHED});
 try{await body();}finally{await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:script.identifier});}
}
// A full screen output open beside the studio, so the tally has something to be LIVE about.
const openOutput=()=>run("window.out=new (Object.getPrototypeOf(EventSource))('/api/events?view=output')");
const air=()=>run('document.body.dataset.air'),tally=()=>run("document.querySelector('#liveTally').textContent");
const say=data=>run('es.onmessage({data:'+JSON.stringify(JSON.stringify(data))+'})');
test('The tally says LAST KNOWN while the link is down, not after a short blip or a failed library save',{skip},()=>watched(async()=>{
 await studio();await openOutput();await until("document.body.dataset.air==='live'",'LIVE');
 await run("window.airs=[];new MutationObserver(()=>airs.push(document.body.dataset.air)).observe(document.body,{attributes:true,attributeFilter:['data-air']})");
 // The browser reconnects in half a second. Only the pings given here count.
 await run("window.deaf=true;es.onerror();setTimeout(()=>es.dispatchEvent(new Event('ping')),500)");await wait(1000);
 assert.ok(!(await run('airs')).includes('stale'),'a blip shows nothing');
 // The library cannot be saved, while the screen is fine.
 await run("{const f=fetch;window.fetch=async(u,o)=>{if(o?.body?.includes?.('\"library\"')){window.refused=1;throw new TypeError('Failed to fetch');}return f(u,o);};const box=document.querySelector('#sessionTitle');box.value='Renamed';box.dispatchEvent(new Event('input',{bubbles:true}));box.dispatchEvent(new Event('change',{bubbles:true}));}");
 await until('window.refused===1','the save to fail');await wait(300);assert.equal(await air(),'live');
 // Nothing from the stream now: every mark lets go of red, a hidden or standby screen included.
 await run('es.onerror()');await until("document.body.dataset.air==='stale'",'LAST KNOWN');
 assert.equal(await tally(),'LAST KNOWN');assert.equal(await run("document.querySelector('.live-column').dataset.air"),'stale');
 assert.equal(await run("[...document.querySelectorAll('.item-live,.live-pin,.live-tag')].some(m=>/LIVE|SCREEN/.test(m.textContent))"),false);
 assert.equal(await run("document.querySelector('#screenToggle').disabled"),false,'the controls still work');
 const red=await run("(()=>{const s=document.createElement('i');s.style.color='var(--live)';document.body.append(s);const c=getComputedStyle(s).color;s.remove();return c;})()");
 assert.notEqual(await run("getComputedStyle(document.querySelector('#liveTally')).backgroundColor"),red);
 await run("es.dispatchEvent(new Event('ping'))");assert.equal(await air(),'live');
 await post({liveOp:{blank:true},base:(await live()).updated});await until("document.body.dataset.air==='off'",'HIDDEN');
 await run('es.onerror()');await until("document.body.dataset.air==='stale'",'LAST KNOWN again');assert.equal(await tally(),'LAST KNOWN');
}));
test('Wordlight stops and starts again: the studio says so, and a Hide pressed meanwhile reaches the screen',{skip},async()=>{
 await studio();
 server.kill();await new Promise(r=>server.exitCode!==null||server.signalCode?r():server.once('exit',r));
 await until("document.querySelector('#liveTally').textContent==='LAST KNOWN'",'LAST KNOWN');
 await hold('b');await until("/^Hide not confirmed yet/.test(document.querySelector('#toast').textContent)",'the warning');
 await until("document.querySelector('#offlineBanner')!==null",'the banner');
 await startServer();
 await until(async()=>(await live()).blank,'the hide to arrive');
 await until("document.querySelector('#liveTally').textContent==='HIDDEN'&&!document.querySelector('#offlineBanner')",'the studio to be back');
 await until("document.querySelector('#toast').textContent==='The screen is hidden.'",'the good news');
});
test('A press that gives up a Hide while Wordlight is stopped takes the retrying message away',{skip},async()=>{
 await studio();
 server.kill();await new Promise(r=>server.exitCode!==null||server.signalCode?r():server.once('exit',r));
 await until("document.querySelector('#liveTally').textContent==='LAST KNOWN'",'LAST KNOWN');
 await hold('b');await until("/^Hide not confirmed yet/.test(document.querySelector('#toast').textContent)",'the warning');
 await until("document.querySelector('#offlineBanner')!==null",'the banner');
 await hold('ArrowRight');const shown="document.querySelector('#toast.visible')?.textContent||''";await until("!/retrying/.test("+shown+")",'the message to go');
 await startServer();await until("!document.querySelector('#offlineBanner')",'the studio to be back');await wait(500);
 assert.doesNotMatch(await run(shown),/retrying/);assert.equal((await live()).blank,false);
});
// Changes to the screen that match are lost on the way until window.lose is off; everything else works.
const lossy=()=>run("window.lose=true;{const f=fetch;window.fetch=async(u,o)=>{if(lose&&o?.body?.includes?.('\"blank\":true'))throw new TypeError('Failed to fetch');return f(u,o);};}");
test('A Hide that got no answer never covers a slide sent since, or one the operator asked for afterwards',{skip},async()=>{
 await studio();await lossy();await hold('b');
 await until("/^Hide not confirmed yet/.test(document.querySelector('#toast').textContent)",'the warning');
 await post({liveOp:{index:6},base:(await live()).updated});
 await until("/^The screen changed before the hide/.test(document.querySelector('#toast').textContent)",'the reason');
 await run('lose=false');await wait(2000);assert.equal((await live()).blank,false,'the slide sent elsewhere stays');
 await studio();await lossy();await hold('b');
 await until("/^Hide not confirmed yet/.test(document.querySelector('#toast').textContent)",'the warning');
 await hold('ArrowRight');await run('lose=false');await until(async()=>(await live()).index===1,'the next slide');
 await wait(2000);assert.equal((await live()).blank,false,'Next was pressed after it');
});
test('After ten seconds without an answer the studio says the Hide did not reach the screen, and stops trying',{skip},async()=>{
 await studio();await lossy();await hold('b',{modifiers:8});
 await wait(9000);assert.match(await toastText(),/^Hide not confirmed yet/);
 await until("document.querySelector('#toast').textContent.startsWith('Hide did NOT reach the screen — check Wordlight connection.')",'the warning');
 await run('lose=false');await wait(2000);assert.equal((await live()).blank,false);
 await hold('b');await until(async()=>(await live()).blank,'a new press');
 await until("!document.querySelector('#toast').classList.contains('visible')",'the old warning to go');
});
test('A Hide cuts off a send and a song search that are stuck',{skip},async()=>{
 await studio();
 await run("window.cut=[];{const f=fetch;window.fetch=(u,o)=>{const what=String(u).startsWith('/api/songs?')?'songs':o?.body?.includes?.('\"index\"')?'send':'';if(!what)return f(u,o);return new Promise((_,no)=>o.signal.addEventListener('abort',()=>{cut.push(what);no(o.signal.reason);}));};}");
 await run("document.querySelector('[data-tab=songs]').click();document.activeElement?.blur()");await hold('ArrowRight');await wait(450);
 await hold('b');await until("cut.includes('send')&&cut.includes('songs')",'both to stop');
 await until(async()=>(await live()).blank,'the screen to hide');assert.equal((await live()).index,0);
});
test('A late answer to Camera only does not undo a newer one',{skip},()=>watched(async()=>{
 await studio();await say({sessionId:'this-run'});const on=()=>run("document.querySelector('#cameraOnlyBtn').getAttribute('aria-pressed')");
 await run("{const f=fetch;window.fetch=(u,o)=>u==='/api/camera-only'?(window.limit=!!o.signal,new Promise(r=>{window.reply=()=>r(new Response(JSON.stringify({ok:true,cameraOnly:true,cameraOnlyRev:901,changed:true})));})):f(u,o);}document.querySelector('#cameraOnlyBtn').click()");
 assert.equal(await run('limit'),true,'it gives up after a while');
 await say({cameraOnly:true,cameraOnlyRev:901});assert.equal(await on(),'true');
 await say({cameraOnly:false,cameraOnlyRev:902});assert.equal(await on(),'false');
 await run('reply()');await wait(100);assert.equal(await on(),'false');
 await say({cameraOnly:true,cameraOnlyRev:900});assert.equal(await on(),'false');
 // A new run of Wordlight counts from the start, and an older one sends no number at all.
 await say({sessionId:'next-run',cameraOnly:true,cameraOnlyRev:0});assert.equal(await on(),'true');
 await say({cameraOnly:false});assert.equal(await on(),'false');
}));
test('OBS on another scene than the slide expects is shown with one press to switch, and nothing switches by itself',{skip},()=>watched(async()=>{
 await studio();await run("window.scenes=[];{const f=fetch;window.fetch=(u,o)=>u==='/api/obs/scene'?(scenes.push(JSON.parse(o.body).scene),Promise.resolve(new Response(JSON.stringify({currentScene:'Scripture <1>'})))):f(u,o);}");
 const obs={enabled:true,connected:true,scenes:['Camera 1','Scripture <1>'],currentScene:'Camera 1',lastError:''};
 await say({obs});assert.equal(await run("document.querySelector('.obs-mismatch')===null"),true);
 await say({obs:{...obs,sceneMismatch:{current:'Camera 1',expected:'Scripture <1>'}}});
 assert.equal(await run("document.querySelector('.obs-mismatch span').textContent"),'OBS is on “Camera 1” · slide expects “Scripture <1>”');
 await wait(200);assert.deepEqual(await run('scenes'),[]);
 await run("document.querySelector('.obs-mismatch button').click()");
 await until("document.querySelector('.obs-mismatch')===null",'the line to go');assert.deepEqual(await run('scenes'),['Scripture <1>']);
}));
test('Studio and output take the first screen of a restarted Wordlight even when it is numbered lower',{skip},()=>watched(async()=>{
 for(const page of ['studio','output']){
  await studio();if(page==='output')await go(site+'?view=output',"document.querySelector('#outputStage')?.innerText.includes('Words 1')&&window.es?.readyState===1",'the output');
  const shown="document.querySelector('"+(page==='studio'?'#liveStage':'#outputStage')+"').innerText",now=await live(),older={...now,index:4,updated:now.updated-60000};
  await say({sessionId:'run-1',live:now});await say({sessionId:'run-1',live:older});await wait(50);
  assert.match(await run(shown),/Words 1\b/,page+' keeps the newer screen of the same run');
  await say({sessionId:'run-2',live:older});await until(shown+".includes('Words 5')",page+' to follow the restart');
  await say({sessionId:'run-2',live:{...older,index:2,updated:older.updated-1}});await wait(50);
  assert.match(await run(shown),/Words 5\b/,page+' orders the new run as usual');
 }
}));
test('An output or stage page back on the network opens a quiet link again at once, and drops one silent for 8 seconds',{skip},()=>watched(async()=>{
 await studio();
 for(const [url,ready] of [['?view=output',"document.querySelector('#outputStage')?.innerText.includes('Words 1')"],['stage',"document.querySelector('#nowText')?.textContent.includes('Words 1')"]]){
  await go(site+url,ready+'&&window.es?.readyState===1',url);await wait(200);
  const open=await run('streams');
  await run("dispatchEvent(new Event('online'))");await wait(200);assert.equal(await run('streams'),open,url+': a link heard from just now is left alone');
  // An answer over another connection would not show that the stream is alive, so the stream itself is opened again.
  await run("window.jump=5000;dispatchEvent(new Event('online'))");await until('streams>'+open,url+' to open the quiet stream again');
  await until('es.readyState===1',url+' to be connected');await wait(200);
  const before=await run('streams');await run('window.jump+=8500');await until('streams>'+before,url+' to notice the silence by itself');
 }
}));
test('A clock put back is noticed as silence too, so a dead link cannot hide behind it',{skip},()=>watched(async()=>{
 await studio();
 for(const url of ['','?view=output','stage']){
  if(url)await go(site+url,'window.es?.readyState===1',url);await wait(200);const open=await run('streams');
  await run('window.jump=-600000');await until('streams>'+open,(url||'the studio')+' to open the stream again');
  await until('es.readyState===1','the new stream');await wait(1700);assert.equal(await run('streams'),open+1,'once');
 }
}));
test('After 7 seconds of silence a studio that comes back opens the stream again, and says LIVE only once it is open',{skip},()=>watched(async()=>{
 await studio();await openOutput();await until("document.body.dataset.air==='live'",'LIVE');
 const open=await run('streams');
 await run("window.deaf=window.dead=true;window.jump=7000;dispatchEvent(new Event('online'))");
 assert.equal(await air(),'stale');await until('streams>'+open,'a new stream');
 // Wordlight still answers every question, and that must not bring LIVE back.
 await run("window.answers=0;{const f=fetch;window.fetch=async(u,o)=>{const r=await f(u,o);if(u==='/api/state')answers++;return r;};}window.dispatchEvent(new StorageEvent('storage',{key:'wordlight-library'}))");
 await until('answers>1','Wordlight to answer');await wait(300);
 assert.equal(await air(),'stale');assert.equal(await tally(),'LAST KNOWN');
 await run('window.dead=false');await until("document.body.dataset.air==='live'",'LIVE with the stream open');
}));
test('A page that missed a change finds out from the next ping',{skip},()=>watched(async()=>{
 for(const page of ['studio','output']){
  await studio();if(page==='output')await go(site+'?view=output',"document.querySelector('#outputStage')?.innerText.includes('Words 1')&&window.es?.readyState===1",'the output');
  await run("window.missed=0;es.onmessage=()=>{missed++;}");
  await post({liveOp:{index:3},base:(await live()).updated});await until('missed>0','the change to be lost');
  await until("document.querySelector('"+(page==='studio'?'#liveStage':'#outputStage')+"').innerText.includes('Words 4')",page+' to catch up');
 }
}));
test('Nothing from an earlier run of Wordlight comes back after a restart: not a late answer, a late message or another tab',{skip},()=>watched(async()=>{
 for(const page of ['studio','output']){
  await studio();if(page==='output')await go(site+'?view=output',"document.querySelector('#outputStage')?.innerText.includes('Words 1')&&window.es?.readyState===1",'the output');
  const shown="document.querySelector('"+(page==='studio'?'#liveStage':'#outputStage')+"').innerText";
  // The real companion plays the run that has ended (A). The page then hears of the next one (B), numbered lower.
  const {sessionId:first,live:now}=await (await fetch(site+'api/state?only=live')).json(),late={...now,index:8,updated:now.updated+1000};
  await run("window.gate=null;window.late=0;{const f=fetch;window.fetch=async(u,o)=>{const r=await f(u,o);if(String(u).startsWith('/api/state')&&o?.method!=='POST'){if(gate)await gate;late++;}return r;};}");
  // A question asked in run A: its answer is held until B is up.
  await run("window.gate=new Promise(r=>{window.open_=r;});es.dispatchEvent(new MessageEvent('ping',{data:'{\"u\":1}'}))");await wait(300);
  await say({sessionId:'run-b',live:{...now,index:4,updated:now.updated-60000}});await until(shown+".includes('Words 5')",page+' to follow the restart');
  await run('open_()');await until('late>0','the late answer');await wait(200);
  assert.match(await run(shown),/Words 5\b/,page+': a late answer');
  await say({sessionId:first,live:late});await wait(50);
  assert.match(await run(shown),/Words 5\b/,page+': a late message');
  // A tab still on run A, over both ways that tabs talk to each other.
  await run("new BroadcastChannel('wordlight-screen-v1').postMessage("+JSON.stringify({type:'live',live:late,sessionId:first})+");window.dispatchEvent(new StorageEvent('storage',{key:'wordlight-live',newValue:"+JSON.stringify(JSON.stringify(late))+"}))");await wait(200);
  assert.match(await run(shown),/Words 5\b/,page+': another tab');
  await say({sessionId:'run-b',live:{...now,index:5,updated:now.updated-59000}});await until(shown+".includes('Words 6')",page+' to go on with the new run');
 }
}));
test('A timer or lower third changed meanwhile does not stop a Hide that is being tried again',{skip},async()=>{
 await studio();await lossy();await hold('b');
 await until("/^Hide not confirmed yet/.test(document.querySelector('#toast').textContent)",'the warning');
 await post({liveOp:{timer:cleanTimer({visible:true,durationMs:120000})},base:(await live()).updated});
 await until("document.querySelector('#liveStage .timer-overlay')?.textContent==='02:00'",'the timer in the studio');
 await post({liveOp:{lowerThird:{...(await live()).lowerThird,visible:true}},base:(await live()).updated});
 await wait(2000);assert.match(await toastText(),/^Hide not confirmed yet/);assert.equal((await live()).blank,false);
 await run('lose=false');await until(async()=>(await live()).blank,'the hide to arrive');
 const now=await live();assert.deepEqual([now.index,now.timer.visible],[0,true],'nothing else is touched');
 await until("document.querySelector('#toast').textContent==='The screen is hidden.'",'the good news');
});
test('A clicker press on the last slide does not stop a Hide that is being tried again',{skip},async()=>{
 await studio();const last=(await live()).slides.length-1;await post({liveOp:{index:last},base:(await live()).updated});await until("document.querySelector('#liveStage').innerText.includes('Words "+(last+1)+"')",'the last slide');
 await lossy();await hold('b');await until("/^Hide not confirmed yet/.test(document.querySelector('#toast').textContent)",'the warning');
 await hold('PageDown');await wait(300);await run('lose=false');await until(async()=>(await live()).blank,'the hide to arrive');assert.equal((await live()).index,last);
});
test('Nor does it while the answer to the slide before is still on its way',{skip},async()=>{
 await studio();const last=(await live()).slides.length-1;await post({liveOp:{index:last-1},base:(await live()).updated});await until("document.querySelector('#liveStage').innerText.includes('Words "+last+"')",'the slide before the last');
 await run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"index\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}");
 await hold('PageDown');await until("window.answer&&document.querySelector('#liveStage').innerText.includes('Words "+(last+1)+"')",'the last slide, not answered yet');
 await lossy();await hold('b');await until("/^Hide not confirmed yet/.test(document.querySelector('#toast').textContent)",'the warning');
 await hold('PageDown');await wait(200);await run('answer()');await wait(200);await run('lose=false');await until(async()=>(await live()).blank,'the hide to arrive');assert.equal((await live()).index,last);
});
test('A card or a clicker press from before a Hide that is being tried again does not go up after it',{skip},async()=>{
 const card=n=>run("document.querySelectorAll('#deck [data-live-index]')["+n+"].click()");
 for(const [name,first,then,left] of [['a card behind a step',()=>hold('PageDown'),()=>card(4),1],['a step behind a card',()=>card(4),()=>hold('PageDown'),4]]){
  await studio();await run("document.querySelector('#deckModeLive').click();document.activeElement?.blur()");await until("document.querySelectorAll('#deck [data-live-index]').length>5",'the slides on screen');
  await run("window.answer=null;{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"index\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}");
  await first();await until("window.answer&&document.querySelector('#liveStage').innerText.includes('Words "+(left+1)+"')",name+': the first, not answered yet');await then();await wait(80);
  await run("document.activeElement?.blur()");await lossy();await hold('b');await until("/^Hide not confirmed yet/.test(document.querySelector('#toast').textContent)",'the warning');
  await hold('Tab');await wait(60);await run('answer()');await wait(250);await run('lose=false');await until(async()=>(await live()).blank,name+': the hide to arrive');assert.equal((await live()).index,left,name);
 }
});
test('What is pressed after a Hide that is being tried again does not bring back what was asked for before it',{skip},async()=>{
 // Slide 2 is up with its answer out, slide 5 waits behind it, and then the Hide.
 for(const [name,after,index,blank] of [['a lower third',()=>run("document.querySelector('#lowerSwitch').click()"),1,true],['a clicker press',()=>hold('PageDown'),2,false],['a card',()=>run("document.querySelectorAll('#deck [data-live-index]')[7].click()"),7,false]]){
  await studio();await run("document.querySelector('#deckModeLive').click();document.activeElement?.blur()");await until("document.querySelectorAll('#deck [data-live-index]').length>8",'the slides on screen');
  await run("window.answer=null;window.shown=[];new MutationObserver(()=>{const t=/Words \\d+/.exec(document.querySelector('#liveStage').innerText)?.[0];if(t&&shown.at(-1)!==t)shown.push(t);}).observe(document.querySelector('#liveStage'),{childList:true,subtree:true,characterData:true});{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"index\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}");
  await hold('PageDown');await until("window.answer&&document.querySelector('#liveStage').innerText.includes('Words 2')",name+': the step, not answered yet');await run("document.querySelectorAll('#deck [data-live-index]')[4].click();document.activeElement?.blur()");
  await lossy();await hold('b');await until("/^Hide not confirmed yet/.test(document.querySelector('#toast').textContent)",'the warning');
  await after();await wait(100);if(blank)assert.match(await run("document.querySelector('#toast.visible')?.textContent||'no message'"),/^Hide not confirmed yet/,'the warning stays');await run('answer()');await wait(400);await run('lose=false');
  await until(async()=>{const x=await live();return x.blank===blank&&x.index===index;},name+': '+(blank?'the hide':'slide '+(index+1)));await wait(200);const x=await live();assert.deepEqual([name,x.index,x.blank],[name,index,blank]);assert.ok(!(await run('shown')).includes('Words 5'),name+': '+await run('shown.join()'));
 }
});
test('Clear words goes in front of everything that is stuck, and is tried again when it gets no answer',{skip},async()=>{
 await studio();
 await run("window.cut=[];{const f=fetch;window.fetch=(u,o)=>{const body=o?.body||'',what=String(u).startsWith('/api/songs?')?'songs':u==='/api/bridge/code'?'code':body.includes?.('\"index\"')&&!body.includes('\"library\"')?'send':body.includes?.('\"library\"')?'save':'';if(!what)return f(u,o);window.out=(window.out||'')+what;return new Promise((_,no)=>o.signal.addEventListener('abort',()=>{cut.push(what);no(o.signal.reason);}));};}");
 await run("document.querySelector('[data-tab=songs]').click();const box=document.querySelector('#sessionTitle');box.value='Renamed again';box.dispatchEvent(new Event('input',{bubbles:true}));box.dispatchEvent(new Event('change',{bubbles:true}));document.activeElement?.blur()");
 await hold('ArrowRight');await until("/songs/.test(out)&&/send/.test(out)&&/save/.test(out)",'everything to be stuck');await wait(450);
 await run('window.sent.length=0');const pressed=Date.now();await hold('F2');
 await until(async()=>(await live()).clearText===true,'the words to go');assert.ok(Date.now()-pressed<1500,'at once');
 await until("['send','songs','save'].every(x=>cut.includes(x))",'all of them to stop');
 const now=await live();assert.deepEqual([now.index,now.blank],[0,false]);assert.equal(await run('sent[0].deferSave'),true,'it does not wait for the disk');
 // Now with no answer at all.
 await studio();await run("window.lose=true;{const f=fetch;window.fetch=async(u,o)=>{if(lose&&o?.body?.includes?.('\"clearText\":true'))throw new TypeError('Failed to fetch');return f(u,o);};}");
 await hold('F2');await until("/^Clear words not confirmed yet/.test(document.querySelector('#toast').textContent)",'the warning');
 await post({liveOp:{timer:cleanTimer({visible:true})},base:(await live()).updated});await wait(1700);assert.match(await toastText(),/^Clear words not confirmed yet/);
 await run('lose=false');await until(async()=>(await live()).clearText===true,'the words to go');
 await until("document.querySelector('#toast').textContent==='The words are cleared.'",'the good news');
});
test('B in a presentation window hides it before Wordlight has answered, and tries again',{skip},async()=>{
 const blank="document.querySelector('#outputStage .stage-canvas.blank')!==null";
 await studio();await go(site+'?view=output&window=1',"document.querySelector('#outputStage')?.innerText.includes('Words 1')",'the window');await wait(300);
 await run("window.tries=[];window.lose=2;{const f=fetch;window.fetch=async(u,o)=>{if(o?.method==='POST'&&u==='/api/state'){tries.push(JSON.parse(o.body));if(tries.length<=lose)throw new TypeError('Failed to fetch');}return f(u,o);};}");
 await hold('b',{modifiers:8});assert.equal(await run(blank),true,'at once');assert.equal((await live()).blank,false);
 await until(async()=>(await live()).blankBlack,'the third try');assert.equal(await run('tries.length'),3);assert.equal(await run('tries.every(t=>t.deferSave===true)'),true);
 await hold('b',{modifiers:8});await until(async()=>!(await live()).blank,'the slide again');await until('!('+blank+')','the slide in the window');
 // It never gets through: the window follows Wordlight again, as every other screen does.
 await run('tries.length=0;lose=99');await hold('b');assert.equal(await run(blank),true);await until('tries.length===4','every try');
 await until('!('+blank+')','the window to follow Wordlight');assert.equal((await live()).blank,false);assert.equal(await run('tries.length'),4);
});
test('An output page tells Wordlight which screen it has drawn, again and again',{skip},async()=>{
 const script=await cdp('Page.addScriptToEvaluateOnNewDocument',{source:"window.acks=[];window.streamUrls=[];const f=fetch;window.fetch=(u,o)=>{if(u==='/api/events/ack')acks.push(JSON.parse(o.body));return f(u,o);};const Real=EventSource;window.EventSource=class extends Real{constructor(...a){super(...a);streamUrls.push(String(a[0]));}};"});
 try{
  await studio();await go(site+'?view=output',"document.querySelector('#outputStage')?.innerText.includes('Words 1')",'the output');
  await until('acks.length>0','the first word');const first=await run('acks[0]');assert.ok(first.cid);
  assert.deepEqual(first,{cid:first.cid,updated:(await live()).updated,hidden:false});
  assert.equal(await run("new URLSearchParams(streamUrls.at(-1).split('?')[1]).get('ack')"),'1','the stream says this page answers');
  // Five quick slides are one or two words, not five.
  await wait(600);const before=await run('acks.length');
  for(let i=1;i<=5;i++)await post({liveOp:{index:i},base:(await live()).updated});
  const now=(await live()).updated;await until('acks.at(-1).updated==='+now,'the newest slide');assert.ok(await run('acks.length')-before<=3);
  await wait(600);const quiet=await run('acks.length');await wait(3700);assert.ok(await run('acks.length')>quiet,'also when nothing changes');
  // Out of sight and back again: Wordlight is told at once, not at the next beat.
  for(const state of ['hidden','visible']){
   const told=await run("(()=>{const n=acks.length;Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'"+state+"'});document.dispatchEvent(new Event('visibilitychange'));return acks.slice(n);})()");
   assert.deepEqual(told,[{cid:first.cid,updated:now,hidden:state==='hidden'}],state);
  }
  // A slide that could not be drawn is not reported as up; the next one that can be is.
  await run("Object.defineProperty(document.querySelector('#outputStage'),'innerHTML',{configurable:true,set(){window.failed=true;throw new Error('no drawing');}})");
  await post({liveOp:{index:6},base:now});await until('window.failed===true','the drawing to fail');
  const failedAt=await run('acks.length');await until('acks.length>'+failedAt,'the next word');assert.equal(await run('acks.at(-1).updated'),now,'still the last slide that was drawn');
  await run("delete document.querySelector('#outputStage').innerHTML");
  await post({liveOp:{index:7},base:(await live()).updated});const drawn=(await live()).updated;
  await until('acks.at(-1).updated==='+drawn,'the slide that was drawn');assert.match(await run("document.querySelector('#outputStage').innerText"),/Words 8\b/);
 }finally{await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:script.identifier});}
});
test('An output that opens never shows the slide this browser remembers, not even until Wordlight answers',{skip},async()=>{
 await studio();await deck({blank:true});
 // Newer than the hidden screen by its number, so only where it came from can tell that it is not to be shown.
 const stale={...snapshot(DEFAULT),slides:[{id:'old',type:'text',title:'Old',text:'Stale cached slide'}],index:0,blank:false,updated:Date.now()+60000};
 // Everything Wordlight says arrives 600 ms late, and each state of the stage from the first moment on is kept.
 const script=await cdp('Page.addScriptToEvaluateOnNewDocument',{source:"if(location.search.includes('view=output')){const late=f=>ev=>setTimeout(()=>f(ev),600),realFetch=window.fetch,Real=EventSource;"
  +"localStorage.setItem('wordlight-live',"+JSON.stringify(JSON.stringify(stale))+");window.answered=0;window.frames=[];"
  +"window.fetch=async(u,o)=>{const r=await realFetch(u,o);if(String(u).startsWith('/api/state')&&o?.method!=='POST'){await new Promise(r=>setTimeout(r,600));window.answered++;}return r;};"
  +"window.EventSource=class extends Real{set onmessage(f){super.onmessage=late(f);}addEventListener(type,f){super.addEventListener(type,late(f));}};"
  +"new MutationObserver(()=>{const s=document.querySelector('#outputStage');if(s?.firstElementChild)frames.push({answered,text:s.textContent,shown:!!s.querySelector('.stage-canvas:not(.blank)')});}).observe(document,{childList:true,subtree:true,characterData:true,attributes:true});}"});
 try{
  await go(site+'?view=output&projector=1',"window.frames?.length>0",'the first drawing');
  assert.equal(await run('answered'),0,'drawn before Wordlight answered');
  // Nor does another tab's copy, or a key pressed in this window, bring anything up meanwhile.
  await run("window.dispatchEvent(new StorageEvent('storage',{key:'wordlight-live',newValue:localStorage.getItem('wordlight-live')}));new BroadcastChannel('wordlight-screen-v1').postMessage({type:'live',live:JSON.parse(localStorage.getItem('wordlight-live'))})");
  await hold('b');await hold('ArrowRight');assert.equal(await run('answered'),0,'all before the answer');
  await until('answered>0','the answer');await wait(1000);
  const frames=await run('frames');
  assert.deepEqual(frames.filter(f=>f.shown||f.text.includes('Stale')),[],'nothing visible from the first moment to the hidden screen');
  assert.equal((await live()).blank,true);
  // The page does follow Wordlight, and the record above would have caught a slide.
  await post({liveOp:{blank:false},base:(await live()).updated});
  await until("frames.some(f=>f.shown&&f.text.includes('Words 1'))",'the slide Wordlight shows');assert.equal(await run("frames.some(f=>f.text.includes('Stale'))"),false);
 }finally{await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:script.identifier});await run("localStorage.removeItem('wordlight-live')").catch(()=>{});}
 assert.deepEqual(pageErrors,[]);
});

// ---- The web studio's Sends to the companion ----
test('Sends to the companion go one at a time, each made from the screen it last confirmed',async()=>{
 const calls=[],bridge=createBridgeQueue((screen,base,signal)=>new Promise(answer=>{calls.push({screen,base,signal,answer});signal.addEventListener('abort',()=>answer({state:'offline'}));}));
 const a=bridge.push('A');assert.equal(calls[0].base,0,'a studio that has read nothing says so');
 const b=bridge.push('B'),c=bridge.push('C');assert.equal(calls.length,1);assert.deepEqual(await b,{state:'superseded'});
 calls[0].answer({state:'connected',liveUpdated:50});assert.equal((await a).liveUpdated,50);await wait(0);
 assert.deepEqual([calls[1].screen,calls[1].base],['C',50],'only the newest, from the answer before it');
 // A Hide does not wait. The Show straight after it does, and is made from the hidden screen.
 const hide=bridge.push('Hide',{urgent:true});assert.equal((await c).state,'offline');await wait(0);assert.equal(calls[2].screen,'Hide');
 const show=bridge.push('Show');calls[2].answer({state:'connected',liveUpdated:60});await hide;await wait(0);assert.deepEqual([calls[3].screen,calls[3].base],['Show',60]);
 // Refused, or only the hiding was taken: this studio has not seen that screen, so what waits must not replace it.
 const next=bridge.push('Next');calls[3].answer({state:'stale',liveUpdated:90});await show;await wait(0);assert.equal(calls[4].base,60);
 calls[4].answer({state:'connected',liveUpdated:95,hideOnly:true});await next;assert.equal(bridge.seen,60);
 bridge.saw(95);assert.equal(bridge.seen,95);
 const old=bridge.push('Old');bridge.reset();assert.equal((await old).state,'superseded');assert.deepEqual([bridge.seen,bridge.busy],[0,false],'paired with another companion');
});
test('After a reconnect a Send goes again by the screen it was made from, not by two clocks',async()=>{
 // This computer's clock is an hour slow, then an hour fast.
 for(const updated of [1000,9e12]){
  assert.equal(needsResend({updated},5000,{seen:5000}),true,'nothing has changed there');
  assert.equal(needsResend({updated},6000,{seen:5000}),true,'something has: the companion judges whether it was the slide');
  assert.equal(needsResend({updated},4000,{seen:5000}),false,'it went back to an older screen');
  assert.equal(needsResend({updated,blank:true},6000,{seen:5000}),false,'an old Hide never covers what was sent since');
  assert.equal(needsResend({updated,blank:true},6000,{seen:5000,safety:true}),true,'one just pressed does');
 }
 assert.equal(needsResend(null,5,{seen:5,safety:true}),false);
 let asked;await companionLive({code:'ABCD-EFGH-JKLM'},async url=>{asked=url;return {ok:true,json:async()=>({live:{}})};},{based:true});assert.match(asked,/\/api\/bridge\/live\?based=1$/);
});

// ---- The phone page ----
async function phonePage(){
 await deck();await go('http://127.0.0.1:'+phonePort+'/remote',"!document.querySelector('#login').hidden||!document.querySelector('#remote').hidden",'the phone page');
 if(await run("document.querySelector('#remote').hidden"))await run("document.querySelector('#password').value="+JSON.stringify(password)+";document.querySelector('#login').requestSubmit()");
 await until("!document.querySelector('#remote').hidden&&document.querySelector('#liveText').textContent.includes('Words')",'the phone to show the screen');
 await run("window.sent=[];window.realFetch=window.fetch;window.fetch=(u,o)=>{if(u==='/remote/api/command')sent.push(JSON.parse(o.body));return realFetch(u,o);};");
}
const lastSent=()=>run('sent.at(-1)');
test('The phone names the screen it saw on the first try of a send or reveal, and never when hiding',{skip},async()=>{
 await phonePage();const seen=(await live()).updated;
 await run("document.querySelector('#tab-more').click();document.querySelector('#textHeading').value='Sample';document.querySelector('#textForm').requestSubmit()");
 await until(async()=>(await live()).slides.length===1,'the text');assert.equal((await lastSent()).seen,seen);
 await until("document.querySelector('#liveTitle').textContent.includes('Sample')",'the phone to follow');
 const shown=(await live()).updated;
 await run("document.querySelector('#blank').click()");await until(async()=>(await live()).blank,'the hide');assert.equal('seen' in await lastSent(),false);
 await until("document.querySelector('#blank').textContent==='Show screen'",'Show screen');assert.ok((await live()).updated>shown);
 const hidden=(await live()).updated;
 await run("document.querySelector('#blank').click()");await until(async()=>!(await live()).blank,'the screen to come back');assert.equal((await lastSent()).seen,hidden);
 await until("document.querySelector('#blank').textContent==='Hide screen'",'Hide screen');
 await run("document.querySelector('#blackout').click()");await until(async()=>(await live()).blankBlack,'the blackout');assert.equal('seen' in await lastSent(),false);
 await until("document.querySelector('#blackout').classList.contains('on')",'the phone to follow');
 await run("document.querySelector('#blackout').click()");await until(async()=>!(await live()).blankBlack,'the blackout to end');assert.ok((await lastSent()).seen>hidden);
});
test('With one tap to send, a song part goes up at once but a verse found by its words and a saved text wait',{skip},async()=>{
 const song=editSong(newSong('Test Hymn'),{meta:{status:'book'},lyrics:'[Verse 1]\nFirst unique words\n\n[Chorus]\nSecond unique words',arrangement:'Verse 1, Chorus'});
 await fetch(site+'api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song})});
 await fetch(site+'api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phoneTap:'send'})});
 await phonePage();const before=(await live()).updated;await until("document.querySelector('#setTap').checked",'the setting');
 await run("document.querySelector('#tab-bible').click();document.querySelector('#reference').value='beginning was the word';document.querySelector('#reference').dispatchEvent(new Event('input',{bubbles:true}))");
 await until("document.querySelector('#preview ol button')!==null",'the verse');await run("document.querySelector('#preview ol button').click()");
 assert.equal(await run("document.querySelector('#sendBar').hidden"),false,'ready to send');
 await run("document.querySelector('#tab-more').click()");await until("document.querySelector('#quickTexts button')!==null",'the saved texts');
 await run("document.querySelector('#quickTexts button').click()");await wait(600);
 assert.equal((await live()).updated,before,'neither changed the screen');assert.equal(await run('sent.length'),0);
 await run("{const b=document.querySelector('#quickTexts button');b.click();b.click();}");await until(async()=>(await live()).updated>before,'the double tap to send');
 await run("document.querySelector('#tab-songs').click();document.querySelector('#songSearch').value='second unique';document.querySelector('#songSearch').dispatchEvent(new Event('input',{bubbles:true}))");
 await until("(document.querySelector('.song-card')?.textContent||'').includes('Test Hymn')",'the song');await run("document.querySelector('.song-card').click()");
 await until("document.querySelectorAll('#songParts button').length===2",'its parts');await wait(500);await run("document.querySelectorAll('#songParts button')[1].click()");
 await until(async()=>{const now=await live();return now.slides[now.index].text.includes('Second unique');},'one tap to send the chorus');
 const sent=await lastSent();assert.equal(sent.section,'Chorus');assert.ok(sent.modified>0);
});
test('A short reference goes with the verse on the phone, and Slides follows the live slide without pulling the list about',{skip},async()=>{
 await phonePage();
 await run("document.querySelector('#tab-bible').click()");await until("document.querySelector('#version').value==='kjv'",'the versions');
 await run("document.querySelector('#reference').value='John 3:2';document.querySelector('#reference').form.requestSubmit()");
 await until("document.querySelector('#liveTitle').textContent.includes('John 3:2')",'the verse');
 // The phone takes the next verse once it has heard back from this send, as it does for a person typing.
 await until("/^Sent:/.test(document.querySelector('#message').textContent)",'the phone to finish sending');
 await run("document.querySelector('#reference').value='7';document.querySelector('#reference').form.requestSubmit()");
 await until("document.querySelector('#liveTitle').textContent.includes('John 3:7')",'the short reference');
 assert.ok(await run("sent.some(b=>b.reference==='7'&&b.context.bookId==='JHN'&&b.context.chapter===3&&b.context.verse===2)"));
 // With a text on the phone, "16" needs a book name, both in the check and in the send.
 await deck();await until("document.querySelector('#liveText').textContent.includes('Words 1')",'the text');
 await run("window.looked=[];{const f=window.fetch;window.fetch=(u,o)=>{if(String(u).includes('bible/look'))looked.push(u);return f(u,o);};}const box=document.querySelector('#reference');box.value='8';box.dispatchEvent(new Event('input',{bubbles:true}));");
 await until("looked.length>0&&/Add the book name/.test(document.querySelector('#preview').textContent)",'the reason in the check');assert.match(await run('looked[0]'),/&context=$/);
 await run("document.querySelector('#reference').form.requestSubmit()");await until("sent.some(b=>b.reference==='8')",'the send');await wait(200);
 assert.equal((await lastSent()).context,null);assert.equal((await live()).slides.length,12,'nothing was sent to the screen');
 await deck({index:11});await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:700,deviceScaleFactor:1,mobile:true});
 const inView="(()=>{const b=document.querySelector('#screenSlides .on-air')?.closest('button');if(!b)return false;const r=b.getBoundingClientRect();return r.top>=60&&r.bottom<=innerHeight-70;})()";
 await until("document.querySelector('#livePosition').textContent==='12 of 12'",'the deck');await run("document.querySelector('#tab-screen').click()");
 await until(inView,'the live slide in view when the tab opens');
 await run('window.scrollTo(0,0)');await wait(700);const top=await run('scrollY');
 await post({liveOp:{timer:cleanTimer({visible:true})},base:(await live()).updated});await until("document.querySelector('#timerShow').textContent.startsWith('Hide timer')",'the timer');await wait(500);
 assert.equal(await run('scrollY'),top,'a timer leaves the list where it was');
 await post({liveOp:{index:10},base:(await live()).updated});await until(inView,'the new live slide in view');
 await run("document.querySelector('#tab-more').click();window.pulled=0;Element.prototype.scrollIntoView=()=>{pulled++;}");await post({liveOp:{index:4},base:(await live()).updated});
 await until("document.querySelector('#livePosition').textContent==='5 of 12'",'the phone to follow');assert.equal(await run('pulled'),0,'nothing is scrolled in another tab');
 await cdp('Emulation.clearDeviceMetricsOverride');
});
test('Sign out on the phone asks first',{skip},async()=>{
 await phonePage();await run("window.asked=0;window.confirm=()=>{asked++;return false;};document.querySelector('#signOut').click()");await wait(200);
 assert.equal(await run('asked'),1);assert.equal(await run("document.querySelector('#remote').hidden"),false,'still signed in');
 await run("window.confirm=()=>true;document.querySelector('#signOut').click()");await until("!document.querySelector('#login').hidden",'the sign-in page');
 assert.deepEqual(pageErrors,[],'no script error on the phone page');
});
