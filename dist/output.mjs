// @ts-check
// Lightweight audience output page for OBS Browser sources, projector kiosk and presentation windows.
// Loads only slide, lower-third, graphics and timer rendering — no studio editor, song importer, or web fonts.
import {DEFAULT,snapshot,validLive,applyLiveOp,sameDeck} from './core.mjs';
import {settings,applySettings} from './songs.mjs';
import {fitStage} from './fit.mjs';
import {cleanTimer,timerValue,timerSigned,timerState,formatTimer,cleanTimerAppearance,timerAppearanceStyle,clockDifference} from './timer.mjs';
import {cleanGraphics,graphicsFor,graphicsMarkup,graphicsTimerShown,screenGraphics,startTickers,liftedLowerThird,tickerEndsAt,GRAPHICS_KINDS} from './graphics.mjs';
import {freshPresentationFiles} from './refresh.mjs';
import {stageMarkup,lowerThirdMarkup} from './slide-render.mjs';

const $=s=>document.querySelector(s);
const e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const params=new URLSearchParams(location.search);
const outputView=params.get('view')||'output';
const isLower=outputView==='lower',isGraphics=outputView==='graphics';
const isProjector=outputView==='output'&&params.has('projector');
const isObsOutput=params.has('obs')||isLower||isGraphics;
const isWindow=outputView==='output'&&!isProjector&&!isObsOutput&&params.has('window');
const isTransparent=outputView==='output'&&params.has('transparent');

document.body.classList.add('output-body');
if(params.has('obs'))document.body.classList.add('obs');
if(isProjector)document.body.classList.add('projector');
if(isLower||isGraphics||isTransparent){document.documentElement.classList.add('lower-page');document.body.classList.add('lower-body');}
document.title=isGraphics?'Wordlight | Graphics':isLower?'Wordlight | Lower third':'Wordlight | Presentation';

const EXPAND_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
$('#app').innerHTML='<div class="output-wrap"><div class="stage-frame" id="outputStage"></div></div><div class="output-tools"><button class="button " data-action="fullscreen">'+EXPAND_ICON+'Full screen</button></div>';

let toastTimer=null;
function toast(text){
 const box=$('#toast');if(!box)return;
 box.textContent=text;box.classList.add('visible');clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>box.classList.remove('visible'),Math.max(4000,1500+60*text.length));
}

// With Wordlight on this computer the page starts black and waits to be told what is on screen: the copy this browser
// remembers may be a slide that was hidden or replaced since. Only a page with no companion (the web studio) starts from it.
const localHost=['localhost','127.0.0.1'].includes(location.hostname);
function firstLive(){
 if(!localHost)try{const v=JSON.parse(localStorage.getItem('wordlight-live'));if(validLive(v))return v;}catch{}
 return {...snapshot(DEFAULT),slides:[],index:0,blank:true,blankBlack:true,clearText:false,updated:0};
}
let live=firstLive();
let isLocal=false,events=null,connectTry=0,lastEventAt=0,lastEventMono=0,eventWatchdog=null,streamHooksBound=false,lastSyncedLive=0;
// Each run of Wordlight has its own id. After a restart its screens may be numbered lower (a restored backup), so the
// first one is taken whatever its number. The runs before it are remembered: an answer or message that one of them sent
// late says nothing about now, so false means that nothing in it may be used.
let lastServerSessionId='',serverRestarted=false,connecting=false,connectTimer=null;const retiredSessions=new Set();
function noteServerSession(id){
 if(!id||id===lastServerSessionId)return true;
 if(retiredSessions.has(id))return false;
 if(lastServerSessionId){
  retiredSessions.add(lastServerSessionId);if(retiredSessions.size>20)retiredSessions.delete(retiredSessions.values().next().value);
  serverRestarted=true;lastSyncedLive=0;stateFetchGen++;
 }
 lastServerSessionId=id;return true;
}
// Moves on with each question about the screen and each newer screen. An answer that was not overtaken on its way is
// taken whatever its number; one that was, only if its screen is newer.
let stateFetchGen=0;
const notOlder=next=>serverRestarted||Number(next.updated||0)>=Number(live.updated||0);
function takeLive(next){
 // Wordlight has said what is on screen, so a hide from this window that never reached it ends here.
 if(hidden?.gaveUp)hidden=null;
 live=next;stateFetchGen++;serverRestarted=false;lastSyncedLive=Number(next.updated||0);renderOutput();
}
// Every screen here stays drawn by this page alone, so Wordlight is told which one is really up: after each change (at
// most twice a second) and every 3.5 seconds. That is how the studio knows a page that has frozen. drawnUpdated moves on
// only once a screen has been drawn without an error. A page out of sight says so (hidden), because the browser may then
// let its timers run only once a minute.
let clientId='',ackAt=-Infinity,ackTimer=null,ackBeat=null,drawnUpdated=0;
const streamOpen=()=>isLocal&&!!events&&events.readyState===EventSource.OPEN;
function sendAck(){
 clearTimeout(ackTimer);ackTimer=null;
 if(!clientId||!streamOpen())return;
 ackAt=performance.now();
 fetch('/api/events/ack',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cid:clientId,updated:drawnUpdated,hidden:document.visibilityState==='hidden'}),signal:AbortSignal.timeout(2000)}).catch(()=>{});
}
function ackSoon(){
 if(ackTimer||!clientId||!streamOpen())return;
 const left=500-(performance.now()-ackAt);
 if(left>0)ackTimer=setTimeout(sendAck,left);else sendAck();
}
let buildSeen='',reloadTimer=null,reloadTries=0;
let observer=null;const observed=new WeakSet(),drawnStages=new WeakMap();
const channel='BroadcastChannel' in window?new BroadcastChannel('wordlight-screen-v1'):null;
const assetUrl=id=>'/api/assets/'+id;

function scaleFrame(frame){
 const canvas=frame?.firstElementChild;
 if(!canvas)return;
 const scale=Math.min(frame.clientWidth/1920,frame.clientHeight/1080);
 canvas.style.transform='scale('+scale+')';
 canvas.style.left=((frame.clientWidth-1920*scale)/2)+'px';
 canvas.style.top=((frame.clientHeight-1080*scale)/2)+'px';
}

function fadeCover(frame){
 const old=frame.firstElementChild;
 if(isGraphics||!settings().fadeSlides||!old||document.visibilityState!=='visible')return null;
 const copy=old.cloneNode(true);copy.classList.remove('fade-in');
 const cover=document.createElement('div');cover.className='fade-cover';cover.append(copy);
 return cover;
}
function startFade(frame,cover){
 if(!cover)return;
 frame.append(cover);
 if(isLower||isTransparent)frame.firstElementChild.classList.add('fade-in');
 let fallback=null;
 const done=()=>{clearTimeout(fallback);cover.remove();};
 cover.addEventListener('animationend',done,{once:true});fallback=setTimeout(done,800);
}

function ensureObserved(frame){
 if(!observer)observer=new ResizeObserver(entries=>{for(const entry of entries)scaleFrame(entry.target);});
 if(!observed.has(frame)){observer.observe(frame);observed.add(frame);}
}

// Mounts markup, fits and scales synchronously before starting any fade cover so the new slide never flashes unfitted.
function mountStage(frame,html,key=html,afterMount=null){
 if(drawnStages.get(frame)===key&&frame.firstElementChild)return;
 const cover=fadeCover(frame);
 drawnStages.delete(frame);
 frame.innerHTML=html;
 if(afterMount)afterMount(frame);
 scaleFrame(frame);
 fitStage(frame);
 // Noted only now, so a slide whose drawing failed part way is drawn again and not taken as up.
 drawnStages.set(frame,key);
 startFade(frame,cover);
 ensureObserved(frame);
}

function drawStage(frame,slide,style,blank=false,words=[],standby=null,blankBlack=false,clearText=false){
 if(!frame)return;
 const {html,credit,key}=stageMarkup(slide,style,{blank,clearText,words,transparent:isTransparent,assetUrl,standby,blankBlack});
 mountStage(frame,html,key,f=>{
  f.querySelector('.stage-standby')?.addEventListener('error',ev=>{ev.target.hidden=true;},{once:true});
  f.querySelector('.stage-background')?.addEventListener('error',ev=>{ev.target.hidden=true;if(ev.target.nextElementSibling)ev.target.nextElementSibling.hidden=true;},{once:true});
  f.querySelector('.text-picture')?.addEventListener('error',ev=>{ev.target.hidden=true;},{once:true});
  f.querySelector('.split-picture')?.addEventListener('error',ev=>{ev.target.hidden=true;},{once:true});
  if(credit){const el=document.createElement('div');el.className='scripture-credit';el.textContent=credit+(credit.includes('CC BY-SA')?' · open.bible · creativecommons.org/licenses/by-sa/4.0':'');f.firstElementChild.append(el);}
 });
}

function drawLowerThird(frame,slide,style,blank,words,ltSettings,clearText=false){
 if(!frame)return;
 mountStage(frame,lowerThirdMarkup(slide,style,{blank,clearText,words,settings:ltSettings}));
}

// Graphics come and go one by one: only what changed moves, so the logo never blinks when a title comes up.
const graphicsDrawn=new Map();
let lastGraphicsHtml='';
function drawGraphics(frame){
 const markup=graphicsMarkup(graphicsFor(live.graphics,'obs'));
 const canvas=frame.querySelector('.graphics-canvas');
 if(canvas&&markup===lastGraphicsHtml)return;
 lastGraphicsHtml='';
 const next=document.createElement('div');next.innerHTML=markup;
 if(!canvas){mountStage(frame,next.innerHTML);for(const el of /** @type {NodeListOf<HTMLElement>} */(next.querySelectorAll('[data-graphics-kind]')))graphicsDrawn.set(el.dataset.graphicsKind,el.outerHTML);lastGraphicsHtml=markup;return;}
 const onStage=kind=>canvas.querySelector('[data-graphics-kind="'+kind+'"]:not(.graphics-leaving)');
 for(const [i,kind] of GRAPHICS_KINDS.entries()){
  const was=onStage(kind),el=next.querySelector('[data-graphics-kind="'+kind+'"]'),html=el?.outerHTML||'';
  if((graphicsDrawn.get(kind)||'')===html)continue;
  graphicsDrawn.set(kind,html);
  if(was){was.classList.remove('graphics-entering');was.classList.add('graphics-leaving');setTimeout(()=>was.remove(),600);}
  if(!el)continue;
  el.classList.add('graphics-entering');
  // Kept in front of what belongs behind it, whichever was switched on first.
  canvas.insertBefore(el,GRAPHICS_KINDS.slice(i+1).map(onStage).find(Boolean)||null);
 }
 lastGraphicsHtml=markup;
}

// On the projector the graphics lie over the slide, inside its canvas so they keep its size.
function drawScreenGraphics(frame,live){
 const canvas=frame.firstElementChild,html=screenGraphics(live);let layer=canvas.querySelector('.screen-graphics');
 if(!html){layer?.remove();return;}
 if(!layer){layer=document.createElement('div');layer.className='screen-graphics';canvas.append(layer);}
 if(layer.dataset.html!==html){layer.dataset.html=html;layer.innerHTML=html;}
 startTickers(layer,serverNow());
}

function applyTimerAppearance(element,timer,scale=1){
 for(const [key,value] of Object.entries(timerAppearanceStyle(timer,scale))){
  if(key.startsWith('--'))element.style.setProperty(key,value);else element.style[key]=value;
 }
}
const timerOnView=timer=>isObsOutput?timer.onObs:timer.onScreen;
let timerTickHandle=null,cachedTimerSrc=null,cachedTimerApp=null,cachedTimerAppKey='',cachedGfxSrc=null,cachedGfxTimerSize=64;
// Timers run on the companion's clock, so a window on a laptop whose own clock is out still shows the same time.
let clockOffset=0,clockSynced=!localHost;
const serverNow=()=>Date.now()+clockOffset;
function timerLookCache(rawTimer,timer){
 if(rawTimer!==cachedTimerSrc||!cachedTimerApp){
  cachedTimerSrc=rawTimer;cachedTimerApp=cleanTimerAppearance(timer);cachedTimerAppKey=JSON.stringify(cachedTimerApp);
 }
 return {appearance:cachedTimerApp,key:cachedTimerAppKey};
}
function gfxTimerSize(rawGfx){
 if(rawGfx!==cachedGfxSrc){cachedGfxSrc=rawGfx;cachedGfxTimerSize=cleanGraphics(rawGfx).timer.size;}
 return cachedGfxTimerSize;
}
function scheduleTimerTick(timer){
 clearTimeout(timerTickHandle);timerTickHandle=null;
 if(!timer.running)return;
 const gShown=(isGraphics||!isObsOutput)&&graphicsTimerShown(live.graphics,timer,timerValue(timer,serverNow()),isGraphics?'obs':'screen');
 const shown=gShown||!isGraphics&&timer.visible&&!live.blank&&!!live.slides[live.index]&&timerOnView(timer)&&!$('#outputStage')?.firstElementChild?.classList.contains('blank');
 if(!shown)return;
 // Align wakeups to exact second boundaries in both countdown and stopwatch/overrun modes.
 const signed=timerSigned(timer,serverNow());
 const delay=signed>0&&timer.mode!=='stopwatch'?((signed%1000)||1000)+15:(1000-(Math.abs(signed)%1000))+15;
 timerTickHandle=setTimeout(paintTimers,Math.max(40,Math.min(1020,delay)));
}
function paintTimers(){
 clearTimeout(timerTickHandle);timerTickHandle=null;
 const timer=cleanTimer(live.timer);
 const hasDom=!!document.querySelector('.timer-overlay,[data-graphics-timer]');
 if(!timer.visible&&!hasDom)return;
 const now=serverNow(),signed=timerSigned(timer,now),value=Math.max(0,signed),state=timerState(timer,now),formatted=formatTimer(signed);
 const {appearance,key:appKey}=timerLookCache(live.timer,timer);
 const paintState=el=>{for(const name of ['warning','expired','over'])el.classList.toggle(name,state===name&&name!=='warning');};
 const stage=$('#outputStage');
 const canvas=stage?.firstElementChild;
 if(canvas&&!canvas.classList.contains('graphics-canvas')){
  let overlay=canvas.querySelector('.timer-overlay:not(.graphics-timer)');
  const visible=timer.visible&&(!timer.running||clockSynced)&&!canvas.classList.contains('blank')&&timerOnView(timer);
  if(!visible){overlay?.remove();}
  else{
   if(!overlay){overlay=document.createElement('div');overlay.className='timer-overlay';canvas.append(overlay);}
   const position=canvas.classList.contains('lower-canvas')?timer.position.replace('bottom','top'):timer.position;
   const look=appKey+position;
   if(overlay.dataset.look!==look){applyTimerAppearance(overlay,timer);overlay.dataset.position=position;overlay.dataset.look=look;}
   paintState(overlay);
   if(overlay.textContent!==formatted)overlay.textContent=formatted;
  }
 }
 const gTimer=stage?.querySelector('[data-graphics-timer]:not(.graphics-leaving)');
 if(gTimer){
  const gSettings=live.graphics,shown=graphicsTimerShown(gSettings,timer,value,isGraphics?'obs':'screen');
  if(gTimer.hidden!==!shown)gTimer.hidden=!shown;
  const scale=gfxTimerSize(gSettings)/appearance.fontSize,look=appKey+scale;
  if(gTimer.dataset.look!==look){applyTimerAppearance(gTimer,timer,scale);gTimer.dataset.look=look;}
  paintState(gTimer);
  if(gTimer.textContent!==formatted)gTimer.textContent=formatted;
 }
 scheduleTimerTick(timer);
}

// A hide pressed in this window goes up here at once, before Wordlight has answered: {from: the screen it was pressed on,
// black, gaveUp}. It covers only that screen, so whatever is sent next shows as usual.
let hidden=null;
const sameScreen=(a,b)=>a===b||a.index===b.index&&!!a.blank===!!b.blank&&!!a.blankBlack===!!b.blankBlack&&!!a.clearText===!!b.clearText&&sameDeck(a,b);
function shownLive(){
 if(hidden&&!sameScreen(hidden.from,live))hidden=null;
 return hidden?{...live,blank:true,blankBlack:hidden.black,clearText:false}:live;
}
function renderOutput(){
 const frame=$('#outputStage');if(!frame)return;
 const live=shownLive();
 const words=live.style?.highlights||live.style?.highlightWords||[];
 const cleared=!!(!live.blank&&live.clearText);
 if(isGraphics){drawGraphics(frame);startTickers(frame,serverNow());}
 // The lower third moves up while a ticker runs along the bottom of the stream.
 else if(isLower)drawLowerThird(frame,live.slides[live.index],live.style,live.blank,words,liftedLowerThird(live.lowerThird,live.graphics,serverNow()),cleared);
 else drawStage(frame,live.slides[live.index],live.style,live.blank||!live.slides[live.index],words,live.standby,!!live.blankBlack,cleared);
 if(!isObsOutput)drawScreenGraphics(frame,live);
 paintTimers();
 whenTickerEnds();
 drawnUpdated=Number(live.updated||0);ackSoon();
}
// A ticker that runs out by itself lets the lower third come back down, so the page is drawn again just after it ends.
/** @type {any} */
let tickerEndTimer=0;
function whenTickerEnds(){
 clearTimeout(tickerEndTimer);
 const left=tickerEndsAt(cleanGraphics(live.graphics).ticker)-serverNow();
 if(isLower&&cleanGraphics(live.graphics).ticker.visible&&left>0&&left<864e5)tickerEndTimer=setTimeout(renderOutput,left+250);
}

// True once Wordlight has said what is on screen.
async function fetchLiveNow(){
 const asked=Date.now(),gen=++stateFetchGen;
 try{
  const r=await fetch('/api/state?only=live',{cache:'no-store',signal:AbortSignal.timeout(4000)});
  if(!r.ok)return false;
  const s=await r.json();if(!noteServerSession(s.sessionId))return false;
  clockOffset=clockDifference(s.serverNow,asked);
  if(validLive(s.live)&&(gen===stateFetchGen||notOlder(s.live)))takeLive(s.live);
  return true;
 }catch{return false;}
}

function receiveLive(next){
 if(validLive(next)&&Number(next.updated||0)>Number(live.updated||0)){live=next;renderOutput();}
}
// With Wordlight on this computer its live stream is the one to follow. A studio tab counts only while that stream is
// down, and only if it follows the same run of Wordlight; the browser's stored copy does not say which run it is from.
if(channel)channel.onmessage=(/** @type {MessageEvent<WL.TabMessage>} */ev)=>{
 if(ev.data?.type!=='live'||streamOpen()||localHost&&(!ev.data.sessionId||ev.data.sessionId!==lastServerSessionId))return;
 receiveLive(ev.data.live);
};
window.addEventListener('storage',ev=>{if(!localHost&&ev.key==='wordlight-live'&&ev.newValue){try{receiveLive(JSON.parse(ev.newValue));}catch{}}});

// Hides this window at once, then tells Wordlight, and tries three more times in the next second and a half if there is
// no answer. If none comes the window stays hidden until Wordlight is heard again, and then follows it as every screen does.
async function hideNow(op){
 const mine=hidden={from:live,black:!!op.blankBlack,gaveUp:false};renderOutput();
 for(let tries=0;hidden===mine;tries++){
  const base=Number(live.updated||0),run=lastServerSessionId;
  try{
   const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({liveOp:{...op,base,updated:Math.max(Date.now(),base+1)},base,deferSave:true}),signal:AbortSignal.timeout(1500)});
   if(r.ok){
    const ans=await r.json();
    // The answer of a run that has ended says nothing about the one that followed it.
    if(run===lastServerSessionId){
     if(ans.liveOp&&Number(ans.liveOp.base)===Number(live.updated||0)){const next=applyLiveOp(live,ans.liveOp);if(next&&validLive(next)){takeLive(next);return;}}
     if(live.blank||await fetchLiveNow())break;
    }
   }else if(r.status<500)break;
  }catch{}
  if(tries>=3)break;
  await new Promise(r=>setTimeout(r,500));
 }
 if(hidden===mine)mine.gaveUp=true;
}
async function sendOp(op){
 // Before Wordlight has said what is on screen there is nothing here to change.
 if(localHost&&!isLocal)return;
 const base=Number(live.updated||0);
 const updated=Math.max(Date.now(),base+1);
 const nextOp={...op,base,updated};
 const applied=applyLiveOp(live,nextOp);
 if(!applied||!validLive(applied))return;
 if(isLocal){
  const run=lastServerSessionId;
  try{
   const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({liveOp:nextOp,base}),signal:AbortSignal.timeout(5000)});
   if(!r.ok)return;
   const ans=await r.json().catch(()=>({}));
   if(run!==lastServerSessionId){fetchLiveNow();return;}
   // Refused, or made on top of a change this window had not seen yet: the companion has the whole screen.
   if(ans.superseded||(ans.base!==undefined&&ans.base!==base)){fetchLiveNow();return;}
   if(Number(ans.updated||updated)>=Number(live.updated||0)){live={...applied,updated:ans.updated||updated};stateFetchGen++;lastSyncedLive=Number(live.updated||0);renderOutput();}
  }catch{}
 }else{
  live=applied;try{localStorage.setItem('wordlight-live',JSON.stringify(live));}catch{}
  channel?.postMessage({type:'live',live});renderOutput();
 }
}

document.addEventListener('click',async ev=>{
 const t=/** @type {HTMLElement} */(ev.target).closest('button');if(!t)return;
 if(t.dataset.action==='fullscreen'){
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
  catch{toast('Use your browser’s full-screen shortcut instead.');}
 }
});
document.addEventListener('keydown',ev=>{
 if(ev.ctrlKey||ev.metaKey||ev.altKey)return;
 if(ev.repeat&&/^(arrowright|arrowleft|pagedown|pageup| |b)$/i.test(ev.key)){ev.preventDefault();return;}
 if(!ev.shiftKey&&(ev.key===' '||ev.key==='ArrowRight'||ev.key==='PageDown')){
  if(!live.slides.length)return;ev.preventDefault();
  sendOp({index:Math.max(0,Math.min(live.slides.length-1,live.index+1))});
 }else if(!ev.shiftKey&&(ev.key==='ArrowLeft'||ev.key==='PageUp')){
  if(!live.slides.length)return;ev.preventDefault();
  sendOp({index:Math.max(0,Math.min(live.slides.length-1,live.index-1))});
 }else if(ev.key.toLowerCase()==='b'){
  ev.preventDefault();
  const shown=shownLive(),show=ev.shiftKey?shown.blank&&shown.blankBlack:shown.blank;
  if(!show){const op={blank:true,blankBlack:ev.shiftKey};if(isLocal)hideNow(op);else sendOp(op);return;}
  // A hide still on its way here is called off, and what Wordlight has is shown again.
  if(hidden){hidden=null;renderOutput();}
  sendOp({blank:ev.shiftKey&&!!(live.standby?.assetId||live.standby?.obsScene),blankBlack:false});
 }
});

function followBuild(build){
 if(buildSeen&&build!==buildSeen){reloadOutputWhenReady(build);return;}
 buildSeen=build;
}
async function reloadOutputWhenReady(targetBuild=''){
 clearTimeout(reloadTimer);reloadTimer=null;
 try{
  await freshPresentationFiles(location.href);
  const outRes=await fetch('/output.mjs',{cache:'reload',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!outRes.ok)throw new Error('output unavailable');
  if(targetBuild)buildSeen=targetBuild;reloadTries=0;location.reload();
 }
 catch{reloadTries++;reloadTimer=setTimeout(()=>reloadOutputWhenReady(targetBuild),Math.min(30000,3000*2**Math.min(3,reloadTries-1)));}
}

// One attempt to connect at a time, and at most one more waiting. The last screen stays up meanwhile.
function connectSoon(ms){clearTimeout(connectTimer);connectTimer=setTimeout(connectLocal,ms);}
function dropStream(){events?.close();events=null;connectLocal();}
// How long the stream has been silent, by this computer's clock and by one that a clock change cannot move. A clock put
// back says nothing about the time since, so it counts as silence.
const heardStream=()=>{lastEventAt=Date.now();lastEventMono=performance.now();};
const silentFor=()=>{const wall=Date.now()-lastEventAt;return wall<-2000?Infinity:Math.max(wall,performance.now()-lastEventMono);};
// Each ping says which screen is up ({u: its number, b: hidden, k: black, c: words cleared}). If that is not the one here,
// a change was missed, so Wordlight is asked.
function heardPing(text){
 let at=null;try{at=JSON.parse(text);}catch{}
 if(!at||!noteServerSession(at.sessionId)||at.u===undefined)return;
 const says=(value,here)=>value===undefined||!!value===!!here;
 const same=!serverRestarted&&Number(at.u)===Number(live.updated||0)&&says(at.b,live.blank)&&says(at.k,live.blankBlack)&&says(at.c,live.clearText);
 if(!same)fetchLiveNow();
 else if(hidden?.gaveUp){hidden=null;renderOutput();}
}
// Wordlight sends something every 3 seconds, so 8 seconds of silence means the stream is dead.
function reviveLocalStream(){
 if(!isLocal||!events||events.readyState===EventSource.CLOSED||!lastEventAt)return;
 if(silentFor()>8000)dropStream();
}
// Back in view, or the network is back: a stream that has missed a ping is opened again now, not at the next look. An
// answer over another connection would not show that the stream itself is alive.
function wakeStream(){
 if(document.visibilityState==='hidden')return;
 if(!events||events.readyState===EventSource.CLOSED){connectLocal();return;}
 if(events.readyState!==EventSource.OPEN||silentFor()>3500)dropStream();
}
// Wordlight is told at once when the page goes out of sight or comes back, so it knows how long a silence to allow.
document.addEventListener('visibilitychange',()=>{wakeStream();sendAck();});
window.addEventListener('online',wakeStream);
async function connectLocal(){
 if(connecting||!localHost)return;
 connecting=true;clearTimeout(connectTimer);
 const asked=Date.now(),gen=++stateFetchGen;
 try{
  const r=await fetch('/api/state?only=live',{signal:AbortSignal.timeout(2500)});
  if(!r.ok)throw new Error('not ready');
  const s=await r.json();if(s.app!=='wordlight')return;
  if(!noteServerSession(s.sessionId))throw new Error('answered by an earlier run');
  connectTry=0;isLocal=true;clockOffset=clockDifference(s.serverNow,asked);clockSynced=true;
  if(validLive(s.live)&&(gen===stateFetchGen||notOlder(s.live)))takeLive(s.live);
  else paintTimers();
  if(events)events.close();
  const stream=new EventSource('/api/events?view='+(isGraphics?'graphics':isLower?'lower':'output')+(isProjector?'&projector=1':isWindow?'&window=1':'')+'&delta=1&ack=1');
  events=stream;clientId='';heardStream();
  stream.addEventListener('ping',ev=>{if(events!==stream)return;heardStream();heardPing(ev.data);});
  stream.onmessage=ev=>{
   if(events!==stream)return;heardStream();
   try{
    /** @type {WL.AnyStudioData} */
    const data=JSON.parse(ev.data);if(!noteServerSession(data.sessionId))return;
    if(data.cid){clientId=data.cid;sendAck();}
    if(data.settings)applySettings(data.settings);
    if(data.build)followBuild(data.build);
    if(data.reload==='projector'&&isProjector)reloadOutputWhenReady();
    if(data.liveOp){
     if(!serverRestarted&&Number(data.liveOp.base)===Number(live.updated||0)){
      const applied=applyLiveOp(live,data.liveOp);
      if(applied&&validLive(applied)){
       const upToDate=drawnUpdated===Number(live.updated||0);
       live=applied;stateFetchGen++;lastSyncedLive=Number(applied.updated||0);
       // The graphics output ignores pure slide-index/blank/highlight/lower-third steps when graphics and timer did not change.
       if(isGraphics&&upToDate&&data.liveOp.graphics===undefined&&data.liveOp.timer===undefined){drawnUpdated=lastSyncedLive;ackSoon();return;}
       renderOutput();return;
      }
     }
     if(serverRestarted||Number(data.liveOp.updated||0)>Number(live.updated||0))fetchLiveNow();
     return;
    }
    if(validLive(data.live)){
     const u=Number(data.live.updated||0);
     if(!serverRestarted&&u===lastSyncedLive&&u===Number(live.updated||0))return;
     if(notOlder(data.live))takeLive(data.live);
    }
   }catch{}
  };
  stream.onerror=()=>{if(events!==stream)return;if(stream.readyState===EventSource.CLOSED){events=null;connectSoon(1000);}};
  let opened=false;
  stream.onopen=()=>{if(events!==stream)return;heardStream();if(opened)fetchLiveNow();opened=true;};
  if(!eventWatchdog)eventWatchdog=setInterval(reviveLocalStream,1500);
  if(!ackBeat)ackBeat=setInterval(sendAck,3500);
  if(!streamHooksBound){
   streamHooksBound=true;
   window.addEventListener('pagehide',()=>{clearTimeout(timerTickHandle);timerTickHandle=null;clearInterval(eventWatchdog);eventWatchdog=null;clearInterval(ackBeat);ackBeat=null;clearTimeout(ackTimer);ackTimer=null;if(events){events.close();events=null;}});
   window.addEventListener('pageshow',ev=>{if(ev.persisted&&isLocal&&!events)connectLocal();});
  }
 }catch{
  if(!clockSynced){clockSynced=true;paintTimers();}
  if(isLocal&&events&&events.readyState!==EventSource.CLOSED)return;
  // An OBS source opened before Wordlight picks it up within 3 seconds of it starting.
  connectTry++;connectSoon(Math.min(3000,1000*2**Math.min(5,connectTry-1)));
 }finally{connecting=false;}
}

renderOutput();
connectLocal();
