// Lightweight audience output page for OBS Browser sources, projector kiosk and presentation windows.
// Loads only slide, lower-third, graphics and timer rendering — no studio editor, song importer, or web fonts.
import {DEFAULT,snapshot,validLive,applyLiveOp} from './core.mjs';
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

function loadCachedLive(){
 try{const v=JSON.parse(localStorage.getItem('wordlight-live'));if(validLive(v))return v;}catch{}
 return {...snapshot(DEFAULT),slides:[],index:0,blank:true};
}
let live=loadCachedLive();
let isLocal=false,events=null,connectTry=0,lastEventAt=0,eventWatchdog=null,streamHooksBound=false,lastSyncedLive=0;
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
 drawnStages.set(frame,key);
 frame.innerHTML=html;
 if(afterMount)afterMount(frame);
 scaleFrame(frame);
 fitStage(frame);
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
 lastGraphicsHtml=markup;
 const next=document.createElement('div');next.innerHTML=markup;
 if(!canvas){mountStage(frame,next.innerHTML);for(const el of next.querySelectorAll('[data-graphics-kind]'))graphicsDrawn.set(el.dataset.graphicsKind,el.outerHTML);return;}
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
}

// On the projector the graphics lie over the slide, inside its canvas so they keep its size.
function drawScreenGraphics(frame){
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
let clockOffset=0,clockSynced=!['localhost','127.0.0.1'].includes(location.hostname);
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

function renderOutput(){
 const frame=$('#outputStage');if(!frame)return;
 const words=live.style?.highlights||live.style?.highlightWords||[];
 const cleared=!!(!live.blank&&live.clearText);
 if(isGraphics){drawGraphics(frame);startTickers(frame,serverNow());}
 // The lower third moves up while a ticker runs along the bottom of the stream.
 else if(isLower)drawLowerThird(frame,live.slides[live.index],live.style,live.blank,words,liftedLowerThird(live.lowerThird,live.graphics,serverNow()),cleared);
 else drawStage(frame,live.slides[live.index],live.style,live.blank||!live.slides[live.index],words,live.standby,!!live.blankBlack,cleared);
 if(!isObsOutput)drawScreenGraphics(frame);
 paintTimers();
 whenTickerEnds();
}
// A ticker that runs out by itself lets the lower third come back down, so the page is drawn again just after it ends.
let tickerEndTimer=0;
function whenTickerEnds(){
 clearTimeout(tickerEndTimer);
 const left=tickerEndsAt(cleanGraphics(live.graphics).ticker)-serverNow();
 if(isLower&&cleanGraphics(live.graphics).ticker.visible&&left>0&&left<864e5)tickerEndTimer=setTimeout(renderOutput,left+250);
}

async function fetchLiveNow(){
 const asked=Date.now();
 try{
  const r=await fetch('/api/state?only=live',{cache:'no-store',signal:AbortSignal.timeout(4000)});
  if(!r.ok)return;
  const s=await r.json();clockOffset=clockDifference(s.serverNow,asked);
  if(validLive(s.live)&&Number(s.live.updated||0)>=Number(live.updated||0)){live=s.live;lastSyncedLive=Number(s.live.updated||0);renderOutput();}
 }catch{}
}

function receiveLive(next){
 if(validLive(next)&&Number(next.updated||0)>Number(live.updated||0)){live=next;renderOutput();}
}
const sseActive=()=>isLocal&&events&&events.readyState===EventSource.OPEN;
if(channel)channel.onmessage=ev=>{if(!sseActive()&&ev.data?.type==='live')receiveLive(ev.data.live);};
window.addEventListener('storage',ev=>{if(!sseActive()&&ev.key==='wordlight-live'&&ev.newValue){try{receiveLive(JSON.parse(ev.newValue));}catch{}}});

async function sendOp(op){
 const base=Number(live.updated||0);
 const updated=Math.max(Date.now(),base+1);
 const nextOp={...op,base,updated};
 const applied=applyLiveOp(live,nextOp);
 if(!applied||!validLive(applied))return;
 if(isLocal){
  try{
   const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({liveOp:nextOp,base}),signal:AbortSignal.timeout(5000)});
   if(!r.ok)return;
   const ans=await r.json().catch(()=>({}));
   // Refused, or made on top of a change this window had not seen yet: the companion has the whole screen.
   if(ans.superseded||(ans.base!==undefined&&ans.base!==base)){fetchLiveNow();return;}
   if(Number(ans.updated||updated)>=Number(live.updated||0)){live={...applied,updated:ans.updated||updated};lastSyncedLive=Number(live.updated||0);renderOutput();}
  }catch{}
 }else{
  live=applied;try{localStorage.setItem('wordlight-live',JSON.stringify(live));}catch{}
  channel?.postMessage({type:'live',live});renderOutput();
 }
}

document.addEventListener('click',async ev=>{
 const t=ev.target.closest('button');if(!t)return;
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
  if(ev.shiftKey)sendOp(live.blank&&live.blankBlack?{blank:!!(live.standby?.assetId||live.standby?.obsScene),blankBlack:false}:{blank:true,blankBlack:true});
  else sendOp({blank:!live.blank,blankBlack:false});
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

function reviveLocalStream(){
 if(!isLocal||!events||events.readyState===EventSource.CLOSED||!lastEventAt)return;
 if(Date.now()-lastEventAt>60000){events.close();events=null;connectLocal();}
}
async function connectLocal(){
 if(!['localhost','127.0.0.1'].includes(location.hostname))return;
 const asked=Date.now();
 try{
  const r=await fetch('/api/state?only=live',{signal:AbortSignal.timeout(2500)});
  if(!r.ok)throw new Error('not ready');
  const s=await r.json();if(s.app!=='wordlight')return;
  connectTry=0;isLocal=true;clockOffset=clockDifference(s.serverNow,asked);clockSynced=true;
  if(validLive(s.live)){live=s.live;lastSyncedLive=Number(s.live.updated||0);renderOutput();}
  else paintTimers();
  if(events)events.close();
  const stream=new EventSource('/api/events?view='+(isGraphics?'graphics':isLower?'lower':'output')+(isProjector?'&projector=1':isWindow?'&window=1':'')+'&delta=1');
  events=stream;lastEventAt=Date.now();
  stream.addEventListener('ping',()=>{if(events!==stream)return;lastEventAt=Date.now();});
  stream.onmessage=ev=>{
   if(events!==stream)return;lastEventAt=Date.now();
   try{
    const data=JSON.parse(ev.data);
    if(data.settings)applySettings(data.settings);
    if(data.build)followBuild(data.build);
    if(data.reload==='projector'&&isProjector)reloadOutputWhenReady();
    if(data.liveOp){
     if(Number(data.liveOp.base)===Number(live.updated||0)){
      const applied=applyLiveOp(live,data.liveOp);
      if(applied&&validLive(applied)){
       live=applied;lastSyncedLive=Number(applied.updated||0);
       // The graphics output ignores pure slide-index/blank/highlight/lower-third steps when graphics and timer did not change.
       if(isGraphics&&data.liveOp.graphics===undefined&&data.liveOp.timer===undefined)return;
       renderOutput();return;
      }
     }
     if(Number(data.liveOp.updated||0)>Number(live.updated||0))fetchLiveNow();
     return;
    }
    if(validLive(data.live)){
     const u=Number(data.live.updated||0);
     if(u===lastSyncedLive&&u===Number(live.updated||0))return;
     if(u>=Number(live.updated||0)){live=data.live;lastSyncedLive=u;renderOutput();}
    }
   }catch{}
  };
  stream.onerror=()=>{if(events!==stream)return;if(stream.readyState===EventSource.CLOSED){events=null;setTimeout(connectLocal,1000);}};
  let opened=false;
  stream.onopen=()=>{if(events!==stream)return;lastEventAt=Date.now();if(opened)fetchLiveNow();opened=true;};
  if(!eventWatchdog)eventWatchdog=setInterval(reviveLocalStream,10000);
  if(!streamHooksBound){
   streamHooksBound=true;
   document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')reviveLocalStream();});
   window.addEventListener('pagehide',()=>{clearTimeout(timerTickHandle);timerTickHandle=null;clearInterval(eventWatchdog);eventWatchdog=null;if(events){events.close();events=null;}});
   window.addEventListener('pageshow',ev=>{if(ev.persisted&&isLocal&&!events)connectLocal();});
  }
 }catch{
  if(!clockSynced){clockSynced=true;paintTimers();}
  if(isLocal&&events&&events.readyState!==EventSource.CLOSED)return;
  connectTry++;setTimeout(connectLocal,Math.min(30000,1000*2**Math.min(5,connectTry-1)));
 }
}

renderOutput();
connectLocal();
