// Lightweight audience output page for OBS Browser sources, projector kiosk and presentation windows.
// Loads only slide, lower-third, graphics and timer rendering — no studio editor, song importer, or web fonts.
import {THEMES,FONTS,DEFAULT,snapshot,validLive,applyLiveOp,safeColor,safeEmphasis,highlightSegments,contrastInk,cleanTextSlide,fitPadding,assetId,referenceSize,lowerReferenceSize} from './core.mjs';
import {settings,applySettings} from './songs.mjs';
import {fitStage} from './fit.mjs';
import {cleanTimer,timerValue,timerSigned,timerState,formatTimer,cleanTimerAppearance,timerAppearanceStyle} from './timer.mjs';
import {lowerThirdFlow,cleanLowerThird,lowerThirdBandStyle,lowerThirdContent} from './lowerthird.mjs';
import {cleanGraphics,graphicsMarkup,graphicsTimerShown} from './graphics.mjs';
import {freshPresentationFiles} from './refresh.mjs';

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
let isLocal=false,events=null,connectTry=0,lastEventAt=0,eventWatchdog=null;
let buildSeen='',reloadTimer=null,reloadTries=0;
let observer=null;const observed=new WeakSet(),drawnStages=new WeakMap();
const channel='BroadcastChannel' in window?new BroadcastChannel('wordlight-screen-v1'):null;
const assetUrl=id=>'/api/assets/'+id;

function highlight(text,words,fallback){
 return highlightSegments(text,words,fallback).map(s=>s.color?'<mark data-emphasis="'+safeEmphasis(s.emphasis)+'" style="--word-color:'+s.color+';--mark-ink:'+contrastInk(s.color)+';font-weight:'+(s.bold?'700':'inherit')+';font-style:'+(s.italic?'italic':'inherit')+'">'+e(s.text)+'</mark>':e(s.text)).join('');
}

function textSlideMarkup(slide,colors,words){
 const f=cleanTextSlide(slide.format),h=text=>highlight(text,words,colors.accent);
 const heading=f.heading?'<h1 class="text-heading" data-base-size="'+f.headingSize+'" style="font-size:'+f.headingSize+'px;color:'+(f.headingColor||colors.fg)+';font-family:'+((FONTS[f.headingFont]||{}).css||'inherit')+';font-weight:'+(f.headingBold?'700':'400')+';font-style:'+(f.headingItalic?'italic':'normal')+'">'+h(f.heading)+'</h1>':'';
 const subtitle=f.subtitle?'<div class="text-subtitle" data-base-size="'+f.subtitleSize+'" style="font-size:'+f.subtitleSize+'px;font-family:'+((FONTS[f.subtitleFont]||{}).css||'inherit')+';font-weight:'+(f.subtitleBold?'700':'400')+';font-style:'+(f.subtitleItalic?'italic':'normal')+'">'+h(f.subtitle)+'</div>':'';
 const bodyStyle='font-size:'+f.bodySize+'px;font-weight:'+(f.bold?'700':'400')+';font-style:'+(f.italic?'italic':'normal')+';color:'+(f.bodyColor||colors.fg);
 const body=slide.text?(f.bullets?'<ul class="text-body text-bullets" data-base-size="'+f.bodySize+'" style="'+bodyStyle+'">'+slide.text.split(/\n/).filter(t=>t.trim()).map(t=>'<li>'+h(t)+'</li>').join('')+'</ul>':'<div class="text-body" data-base-size="'+f.bodySize+'" style="'+bodyStyle+'">'+h(slide.text)+'</div>'):'';
 return '<div class="text-slide-layout layout-'+f.layout+(f.fit?' fit-mode':'')+'" data-fit="'+f.fit+'" data-fit-pad="'+f.fitPadding+'" style="text-align:'+f.align+';--fit-pad:'+f.fitPadding+'px"><div class="text-heading-group">'+heading+subtitle+'</div>'+body+'</div><div class="slide-footer"><span>'+e(f.footer)+'</span><span>'+(slide.pages>1?slide.page+' / '+slide.pages:'')+'</span></div>';
}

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
 const done=()=>cover.remove();
 cover.addEventListener('animationend',done,{once:true});setTimeout(done,800);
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

function drawStage(frame,slide,style,blank=false,words=[]){
 if(!frame)return;
 words=words.filter(h=>typeof h==='string'||(h.slideId||'')===(slide?.sourceId||''));
 if(slide?.type==='text')style={...style,...Object.fromEntries(Object.entries(cleanTextSlide(slide.format)).filter(([k,v])=>['theme','font'].includes(k)&&v))};
 const t=THEMES[style.theme]||THEMES.midnight;
 const colors={...t,accent:safeColor(style.accent)||t.accent};
 const font=(FONTS[style.font]||FONTS.serif).css;
 if(slide?.type==='text'&&safeColor(slide.format?.background))colors.bg=safeColor(slide.format.background);
 const custom=Object.entries(colors).filter(([k])=>k!=='name').map(([k,v])=>'--'+k+':'+v).join(';');
 const note=slide?.note;
 const highlights=words.length?words:(note?[{word:note.word,color:safeColor(note.color)||colors.accent}]:[]);
 const noteColor=safeColor(note?.color)||highlights.find(h=>h?.word?.toLowerCase()===note?.word?.toLowerCase())?.color||colors.accent;
 const credit=slide?.type==='text'?slide.format?.attribution:[style.scriptureAttribution,slide?.second?style.secondAttribution:''].filter(Boolean).join(' · ');
 const transparent=isTransparent;
 const slidePicture=!blank&&slide?.type==='text'?assetId(slide.format?.image):'',slidePictureFit=slide?.format?.imageFit==='cover'?'cover':'contain';
 const image=!blank&&!transparent&&slide&&/^[a-f0-9]{16}$/.test(style.backgroundAssetId||'')&&!(slide.type==='text'&&safeColor(slide.format?.background))?style.backgroundAssetId:'',dim=Math.max(0,Math.min(80,Number(style.backgroundDim)||0));
 const html='<div class="stage-canvas '+(blank?'blank':'')+(image?' has-background':'')+(slidePicture?' has-picture':'')+(transparent?' transparent-canvas':'')+'" style="'+custom+';--slide-font:'+font.replaceAll('"','')+'">'+(image?'<img class="stage-background" decoding="sync" alt="" src="'+e(assetUrl(image))+'"><div class="stage-dim" style="opacity:'+dim/100+'"></div>':'')+(slidePicture?'<img class="text-picture fit-'+slidePictureFit+'" decoding="sync" alt="" src="'+e(assetUrl(slidePicture))+'">':'')+'<div class="stage-inner">'+
 (slide?.type==='text'?textSlideMarkup(slide,colors,words):(slide?'<div class="slide-kicker">'+e(style.brand||'SCRIPTURE')+'</div><div class="slide-rule"></div><div class="slide-content'+(style.fit?' fit-mode':'')+'" data-fit="'+!!style.fit+'" data-fit-pad="'+fitPadding(style.fitPadding)+'" style="--fit-pad:'+fitPadding(style.fitPadding)+'px"><div class="verse-area"><div class="verse-text" data-base-size="'+Math.max(52,Math.min(112,Number(style.fontSize)||88))+'" style="font-size:'+Math.max(52,Math.min(112,Number(style.fontSize)||88))+'px;font-weight:'+(style.bold?'700':'400')+';font-style:'+(style.italic?'italic':'normal')+'">'+highlight(slide.text,highlights,colors.accent)+(slide.second?'<div class="verse-second" dir="auto">'+highlight(slide.second.text,highlights,colors.accent)+'</div>':'')+'</div></div>'+
 (note?'<div class="study-area" style="--accent:'+safeColor(noteColor)+'"><div class="study-label">WORD STUDY</div><h2 class="study-word">'+highlight(note.word,[{word:note.word,color:noteColor,emphasis:note.emphasis,bold:note.bold,italic:note.italic}],colors.accent)+'</h2>'+(note.original?'<div class="study-original" dir="auto">'+e(note.original)+'</div>':'')+'<div class="study-meta">'+e([note.transliteration,note.strong].filter(Boolean).join(' · '))+'</div>'+(note.meaning?'<p class="study-meaning">'+e(note.meaning)+'</p>':'')+'</div>':'')+'</div><div class="slide-footer scripture-footer" style="font-size:'+referenceSize(style.referenceSize)+'px'+(safeColor(style.referenceColor)?';color:'+safeColor(style.referenceColor)+';opacity:1':'')+'"><span>'+e(slide.reference)+' &nbsp; <span class="scripture-version">'+e(slide.translation+(slide.second?' · '+slide.second.translation:''))+'</span></span><span>'+e(slide.pages>1?slide.page+' / '+slide.pages:'')+'</span></div>':'<div class="empty-stage"></div>'))+'</div></div>';
 const key=html+'|'+(credit||'');
 mountStage(frame,html,key,f=>{
  f.querySelector('.stage-background')?.addEventListener('error',ev=>{ev.target.hidden=true;if(ev.target.nextElementSibling)ev.target.nextElementSibling.hidden=true;},{once:true});
  f.querySelector('.text-picture')?.addEventListener('error',ev=>{ev.target.hidden=true;},{once:true});
  if(credit){const el=document.createElement('div');el.className='scripture-credit';el.textContent=credit+(credit.includes('CC BY-SA')?' · open.bible · creativecommons.org/licenses/by-sa/4.0':'');f.firstElementChild.append(el);}
 });
}

function drawLowerThird(frame,slide,style,blank,words,ltSettings){
 if(!frame)return;
 const lt=cleanLowerThird(ltSettings),content=blank?null:lowerThirdContent(slide,style);
 words=words.filter(h=>typeof h==='string'||(h.slideId||'')===(slide?.sourceId||''));
 const t=THEMES[style.theme]||THEMES.midnight,accent=safeColor(style.accent)||t.accent;
 const font=(FONTS[(slide?.type==='text'&&slide.format?.font)||style.font]||FONTS.serif).css;
 const h=text=>highlight(text,words.length?words:(slide?.note?[{word:slide.note.word,color:safeColor(slide.note.color)||accent}]:[]),accent);
 const reference=lt.showReference?[content?.reference,content?.translation].filter(Boolean).join(' · '):'';
 const f=slide?.type==='text'?cleanTextSlide(slide.format):null,weight=b=>b?'700':'400',slant=i=>i?'italic':'normal';
 const bodyStyle='font-weight:'+weight(f?f.bold:style.bold)+';font-style:'+slant(f?f.italic:style.italic);
 const headingStyle=f?'font-weight:'+weight(f.headingBold)+';font-style:'+slant(f.headingItalic):'',subtitleStyle=f?'font-weight:'+weight(f.subtitleBold)+';font-style:'+slant(f.subtitleItalic):'';
 const band=content&&(content.heading||content.subtitle||content.text||reference||content.credit)?'<div class="lower-band" data-fit="'+lt.fit+'" data-base-size="'+lt.fontSize+'" data-band-height="'+lt.height+'" style="'+lowerThirdBandStyle(lt)+';font-size:'+lt.fontSize+'px;text-align:'+(lt.align==='right'?'right':lt.align==='left'?'left':'center')+'">'+
  (content.heading?'<div class="lower-heading" style="'+headingStyle+'">'+h(content.heading)+'</div>':'')+(content.subtitle?'<div class="lower-subtitle" style="'+subtitleStyle+'">'+h(content.subtitle)+'</div>':'')+(content.text?'<div class="lower-text'+(slide?.song?' lower-lines':'')+'" style="'+bodyStyle+'">'+h(lowerThirdFlow(content.text,slide))+'</div>':'')+(content.detail?'<div class="lower-detail">'+e(lowerThirdFlow(content.detail))+'</div>':'')+
  (reference?'<div class="lower-ref" style="font-size:'+lowerReferenceSize(style.lowerReferenceSize)+'px">'+e(reference)+'</div>':'')+(content.credit?'<div class="lower-credit">'+e(content.credit)+(content.credit.includes('CC BY-SA')?' · open.bible · creativecommons.org/licenses/by-sa/4.0':'')+'</div>':'')+'</div>':'';
 mountStage(frame,'<div class="stage-canvas lower-canvas'+(blank?' blank':'')+'" style="--accent:'+accent+';--slide-font:'+font.replaceAll('"','')+'">'+band+'</div>');
}

function applyTimerAppearance(element,timer,scale=1){
 for(const [key,value] of Object.entries(timerAppearanceStyle(timer,scale))){
  if(key.startsWith('--'))element.style.setProperty(key,value);else element.style[key]=value;
 }
}
const timerOnView=timer=>isObsOutput?timer.onObs:timer.onScreen;
let timerTickHandle=null;
function scheduleTimerTick(timer){
 clearTimeout(timerTickHandle);timerTickHandle=null;
 if(!timer.running)return;
 const shown=isGraphics?(cleanGraphics(live.graphics).timer.visible&&timer.onObs):(timer.visible&&!live.blank&&!!live.slides[live.index]&&timerOnView(timer));
 if(!shown)return;
 // Align wakeups to exact second boundaries in both countdown and stopwatch/overrun modes.
 const signed=timerSigned(timer,Date.now());
 const delay=signed>0&&timer.mode!=='stopwatch'?((signed%1000)||1000)+15:(1000-(Math.abs(signed)%1000))+15;
 timerTickHandle=setTimeout(paintTimers,Math.max(40,Math.min(1020,delay)));
}
function paintTimers(){
 clearTimeout(timerTickHandle);timerTickHandle=null;
 const timer=cleanTimer(live.timer);
 const hasDom=!!document.querySelector('.timer-overlay,[data-graphics-timer]');
 if(!timer.visible&&!hasDom)return;
 const now=Date.now(),value=timerValue(timer,now),state=timerState(timer,now),formatted=formatTimer(timerSigned(timer,now));
 const paintState=el=>{for(const name of ['warning','expired','over'])el.classList.toggle(name,state===name&&name!=='warning');};
 const stage=$('#outputStage');
 const canvas=stage?.firstElementChild;
 if(canvas&&!canvas.classList.contains('graphics-canvas')){
  let overlay=canvas.querySelector('.timer-overlay');
  const visible=timer.visible&&!canvas.classList.contains('blank')&&timerOnView(timer);
  if(!visible){overlay?.remove();}
  else{
   if(!overlay){overlay=document.createElement('div');overlay.className='timer-overlay';canvas.append(overlay);}
   const position=canvas.classList.contains('lower-canvas')?timer.position.replace('bottom','top'):timer.position;
   const look=JSON.stringify(cleanTimerAppearance(timer))+position;
   if(overlay.dataset.look!==look){applyTimerAppearance(overlay,timer);overlay.dataset.position=position;overlay.dataset.look=look;}
   paintState(overlay);
   if(overlay.textContent!==formatted)overlay.textContent=formatted;
  }
 }
 const gTimer=stage?.querySelector('[data-graphics-timer]');
 if(gTimer){
  const gSettings=live.graphics,shown=graphicsTimerShown(gSettings,timer,value)&&timer.onObs;
  if(gTimer.hidden!==!shown)gTimer.hidden=!shown;
  const appearance=cleanTimerAppearance(timer),scale=cleanGraphics(gSettings).timer.size/appearance.fontSize,look=JSON.stringify(appearance)+scale;
  if(gTimer.dataset.look!==look){applyTimerAppearance(gTimer,timer,scale);gTimer.dataset.look=look;}
  paintState(gTimer);
  if(gTimer.textContent!==formatted)gTimer.textContent=formatted;
 }
 scheduleTimerTick(timer);
}

function renderOutput(){
 const frame=$('#outputStage');if(!frame)return;
 const words=live.style?.highlights||live.style?.highlightWords||[];
 if(isGraphics)mountStage(frame,graphicsMarkup(live.graphics));
 else if(isLower)drawLowerThird(frame,live.slides[live.index],live.style,live.blank,words,live.lowerThird);
 else drawStage(frame,live.slides[live.index],live.style,live.blank||!live.slides[live.index],words);
 paintTimers();
}

async function fetchLiveNow(){
 try{
  const r=await fetch('/api/state?only=live',{cache:'no-store',signal:AbortSignal.timeout(4000)});
  if(!r.ok)return;
  const s=await r.json();
  if(validLive(s.live)&&Number(s.live.updated||0)>=Number(live.updated||0)){live=s.live;renderOutput();}
 }catch{}
}

function receiveLive(next){
 if(validLive(next)&&Number(next.updated||0)>Number(live.updated||0)){live=next;renderOutput();}
}
if(channel)channel.onmessage=ev=>{if(ev.data?.type==='live')receiveLive(ev.data.live);};
window.addEventListener('storage',ev=>{if(ev.key==='wordlight-live'&&ev.newValue){try{receiveLive(JSON.parse(ev.newValue));}catch{}}});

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
   if(ans.superseded){fetchLiveNow();return;}
   if(Number(ans.updated||updated)>=Number(live.updated||0)){live={...applied,updated:ans.updated||updated};renderOutput();}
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
 if(ev.key===' '||ev.key==='ArrowRight'||ev.key==='PageDown'){
  if(!live.slides.length)return;ev.preventDefault();
  sendOp({index:Math.max(0,Math.min(live.slides.length-1,live.index+1))});
 }else if(ev.key==='ArrowLeft'||ev.key==='PageUp'){
  if(!live.slides.length)return;ev.preventDefault();
  sendOp({index:Math.max(0,Math.min(live.slides.length-1,live.index-1))});
 }else if(ev.key.toLowerCase()==='b'){
  ev.preventDefault();sendOp({blank:!live.blank});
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
 try{
  const r=await fetch('/api/state?only=live',{signal:AbortSignal.timeout(2500)});
  if(!r.ok)throw new Error('not ready');
  const s=await r.json();if(s.app!=='wordlight')return;
  connectTry=0;isLocal=true;
  if(validLive(s.live)){live=s.live;renderOutput();}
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
      if(applied&&validLive(applied)){live=applied;renderOutput();return;}
     }
     if(Number(data.liveOp.updated||0)>Number(live.updated||0))fetchLiveNow();
     return;
    }
    if(validLive(data.live)&&Number(data.live.updated||0)>=Number(live.updated||0)){live=data.live;renderOutput();}
   }catch{}
  };
  stream.onerror=()=>{if(events!==stream)return;if(stream.readyState===EventSource.CLOSED){events=null;setTimeout(connectLocal,1000);}};
  let opened=false;
  stream.onopen=()=>{if(events!==stream)return;lastEventAt=Date.now();if(opened)fetchLiveNow();opened=true;};
  if(!eventWatchdog){
   eventWatchdog=setInterval(reviveLocalStream,10000);
   document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')reviveLocalStream();});
   window.addEventListener('pagehide',()=>{clearTimeout(timerTickHandle);if(events){events.close();events=null;}});
   window.addEventListener('pageshow',ev=>{if(ev.persisted&&isLocal&&!events)connectLocal();});
  }
 }catch{
  if(isLocal&&events&&events.readyState!==EventSource.CLOSED)return;
  connectTry++;setTimeout(connectLocal,Math.min(30000,1000*2**Math.min(5,connectTry-1)));
 }
}

renderOutput();
connectLocal();
