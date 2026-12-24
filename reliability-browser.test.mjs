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

const cwd=path.dirname(fileURLToPath(import.meta.url)),port=18990,phonePort=18995,debugPort=18991,site='http://127.0.0.1:'+port+'/',password='sample pass 1';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const browserPath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p));
if(!browserPath&&process.env.WORDLIGHT_RELEASE_CHECK)throw new Error('The release check needs Chrome or Edge for the studio tests. Install one or set CHROME_PATH.');
const skip=browserPath?false:'No Chrome or Edge on this computer';
let dir,server,chrome,socket,nextId=0;const waiting=new Map(),pageErrors=[];
function cdp(method,params={}){const id=++nextId;socket.send(JSON.stringify({id,method,params}));return new Promise(resolve=>waiting.set(id,resolve));}
async function run(expression){const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function until(check,what){for(let i=0;i<300;i++){if(typeof check==='string'?await run(check):await check())return;await wait(30);}assert.fail('Timed out waiting for '+what);}
const CODES={' ':32,ArrowRight:39,PageDown:34,Enter:13,b:66};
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

before(async()=>{
 if(skip)return;
 dir=await mkdtemp(path.join(tmpdir(),'wordlight-reliability-browser-'));const data=path.join(dir,'data');
 await mkdir(path.join(data,'bibles','kjv'),{recursive:true});
 await writeFile(path.join(data,'bibles','kjv','manifest.json'),JSON.stringify({id:'kjv',abbreviation:'KJV',name:'King James Version',credit:'Test',verses:20}));
 await writeFile(path.join(data,'bibles','kjv','JHN.json'),JSON.stringify([['In the beginning was the Word'],[],Array.from({length:20},(_,i)=>'Sample verse '+(i+1))]));
 await writeFile(path.join(data,'remote.json'),JSON.stringify({version:1,enabled:true,password:await hashPassword(password)}));
 server=spawn(process.execPath,['server.mjs','--no-open'],{cwd,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(phonePort),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:data,WORDLIGHT_FREESHOW_INDEX:path.join(dir,'none.json')},stdio:'ignore'});
 for(let i=0;i<100;i++){try{if((await fetch(site+'api/health')).ok)break;}catch{}await wait(100);}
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
test('A link that has gone quiet for 25 seconds is noticed, and the banner says what to check',{skip},async()=>{
 const script=await cdp('Page.addScriptToEvaluateOnNewDocument',{source:"window.streams=0;const Real=EventSource;window.EventSource=class extends Real{constructor(...a){super(...a);window.streams++;}};window.jump=0;const now=Date.now.bind(Date);Date.now=()=>now()+window.jump;"});
 try{
  await studio();const open=await run('streams');
  await run('window.jump=20000');await wait(5500);assert.equal(await run('streams'),open,'20 seconds without a word is not yet a lost link');
  // The page cannot reach Wordlight at all from here on.
  await run("window.fetch=async()=>{throw new TypeError('Failed to fetch');};window.jump=45000");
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
