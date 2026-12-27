// Stage display page, for a monitor or tablet facing the singers or the preacher. It only reads: nothing here can
// change the screen. The laptop sends the stage state over one event stream, which reconnects by itself.
// On the laptop it is /stage; on the phone remote's address it is /remote/stage and needs the remote's sign-in.
import {timerSigned,timerState,formatTimer} from './timer.mjs';
import {largestFitting} from './fit.mjs';

const $=id=>document.getElementById(id);
const onRemote=location.pathname.startsWith('/remote/');
let stage=null,clockOffset=0,events=null,heardAt=Date.now(),heardMono=performance.now(),retryTimer=null,lastFlashAt=0,flashClearTimer=null,lastServerSessionId='';

// How long the laptop has been silent, by this device's clock and by one that a clock change cannot move. A clock put back
// says nothing about the time since, so it counts as silence.
const heard=()=>{heardAt=Date.now();heardMono=performance.now();};
const silentFor=()=>{const wall=Date.now()-heardAt;return wall<-2000?Infinity:Math.max(wall,performance.now()-heardMono);};

// The words on screen now are sized as large as fits their box (between 24 and 140 px).
function fitNow(){
 const box=$('nowBox'),text=$('nowText');
 const fits=size=>{text.style.fontSize=size+'px';return text.scrollHeight<=box.clientHeight&&text.scrollWidth<=box.clientWidth;};
 text.style.fontSize=Math.floor(largestFitting(24,140,fits,8,0.5))+'px';
}

// A long message gets smaller words, never cut-off ones, so it stays within its height limit and leaves the slide room.
function fitMessage(){
 const el=$('message');
 el.style.fontSize='';
 if(el.hidden)return;
 const fits=size=>{el.style.fontSize=size+'px';return el.scrollHeight<=el.clientHeight;};
 el.style.fontSize=Math.floor(largestFitting(16,parseFloat(getComputedStyle(el).fontSize),fits,8,0.5))+'px';
}
// The message is sized first, because its height decides how much room the slide has.
function fitAll(){fitMessage();fitNow();}

// Words as plain text, or as runs with the highlighted words marked the way the audience sees them. The laptop works
// out the runs; this page only builds elements and sets text, never HTML.
function appendWords(parent,text,segments){
 if(!Array.isArray(segments)||!segments.length){parent.append(document.createTextNode(text));return;}
 for(const seg of segments){
  if(!seg?.color){parent.append(document.createTextNode(String(seg?.text??'')));continue;}
  const mark=document.createElement('mark');
  mark.textContent=String(seg.text??'');
  mark.dataset.emphasis=seg.emphasis||'highlight';
  // A dark colour as coloured text would vanish on the black stage, so the stylesheet shows it highlighted instead.
  mark.dataset.ink=seg.ink==='#ffffff'?'light':'dark';
  mark.style.setProperty('--word-color',seg.color);
  mark.style.setProperty('--mark-ink',seg.ink||'#000000');
  if(seg.bold)mark.style.fontWeight='700';
  if(seg.italic)mark.style.fontStyle='italic';
  parent.append(mark);
 }
}

function paintSlide(slide){
 const text=$('nowText');
 text.replaceChildren();
 if(!slide){text.textContent='Nothing on screen yet.';return;}
 appendWords(text,slide.text,slide.segments);
 if(slide.second){const second=document.createElement('div');second.className='stage-second';appendWords(second,slide.second,slide.secondSegments);text.append(second);}
}

function paint(){
 if(!stage)return;
 $('title').textContent=stage.title;
 $('title').hidden=!stage.title;
 $('position').textContent=stage.position;
 $('whereSep').hidden=!(stage.title&&stage.position);
 $('hidden').hidden=!(stage.blank||stage.clearText);
 $('hidden').textContent=stage.clearText?'WORDS CLEARED':'HIDDEN';
 document.body.classList.toggle('is-hidden',!!(stage.blank||stage.clearText));
 // Operator attention flash: pulses the stage border for 3 s without touching the audience screen.
 if(stage.flashAt&&stage.flashAt>lastFlashAt){
  lastFlashAt=stage.flashAt;
  const age=Math.abs((Date.now()+clockOffset)-stage.flashAt);
  if(age<8000){
   const root=document.querySelector('.stage');
   if(root){root.classList.remove('attention-flash');void root.offsetWidth;root.classList.add('attention-flash');clearTimeout(flashClearTimer);flashClearTimer=setTimeout(()=>root.classList.remove('attention-flash'),3200);}
  }
 }
 $('nowLabel').textContent=stage.current?.label||'';
 paintSlide(stage.current);
 // The header reads "Next verse · John 3:17 · KJV" when the next thing is the following verse, not a slide in the deck.
 const nextName=stage.next?.label?'· '+stage.next.label:'';
 $('nextLabel').textContent=stage.next?.isNextVerse?'verse '+nextName:nextName;
 $('nextText').textContent=stage.next?stage.next.text:'Last slide';
 $('nextText').classList.toggle('dim',!stage.next);
 $('nextText').dataset.lines=String(stage.nextLines??2);
 const message=stage.message?.text||'';
 // A new message flashes once so it is noticed from the pulpit.
 if(message&&$('message').textContent!==message){$('message').classList.remove('flash');void $('message').offsetWidth;$('message').classList.add('flash');}
 $('message').textContent=message;$('message').hidden=!message;
 paintTimer();fitAll();
}

// The timer shows while it runs or while it is shown on the outputs. It turns amber near zero (the timer's warning
// time) and red at zero and past it.
let timerTick=null,clockTick=null;
function paintTimer(){
 clearTimeout(timerTick);timerTick=null;
 const timer=stage?.timer,el=$('timer');
 if(!timer||!(timer.running||timer.visible)){el.hidden=true;return;}
 const now=Date.now()+clockOffset,state=timerState(timer,now);
 el.hidden=false;el.textContent=formatTimer(timerSigned(timer,now));
 el.classList.toggle('warn',state==='warning');
 el.classList.toggle('over',state==='expired'||state==='over');
 if(timer.running){
  const delay=1000-(now%1000)+20;
  timerTick=setTimeout(paintTimer,Math.max(40,Math.min(1020,delay)));
 }
}
function paintClock(){
 clearTimeout(clockTick);clockTick=null;
 $('clock').textContent=new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
 // The clock displays hour:minute, so wake once at the next minute boundary instead of every second.
 clockTick=setTimeout(paintClock,Math.max(250,60000-(Date.now()%60000)+25));
}

function connect(){
 events?.close();clearTimeout(retryTimer);retryTimer=null;
 const stream=new EventSource(onRemote?'/remote/api/stage':'/stage/events');
 events=stream;heard();
 stream.onopen=()=>{if(events!==stream)return;heard();$('connection').hidden=true;};
 stream.addEventListener('ping',()=>{if(events!==stream)return;heard();$('connection').hidden=true;});
 stream.onmessage=ev=>{
  if(events!==stream)return;
  heard();
  try{
   const next=JSON.parse(ev.data);clockOffset=next.serverNow-Date.now();stage=next;
   // A restarted Wordlight starts from nothing, so a flash from the run before must not hold back a new one.
   if(next.sessionId&&next.sessionId!==lastServerSessionId){if(lastServerSessionId)lastFlashAt=0;lastServerSessionId=next.sessionId;}
  }catch{return;}
  $('connection').hidden=true;$('signin').hidden=true;paint();
 };
 stream.onerror=async()=>{
  if(events!==stream)return;
  $('connection').hidden=false;
  // On the remote address a closed stream may mean this device is not signed in; the browser would retry forever.
  if(stream.readyState===EventSource.CLOSED){
   events=null;
   if(onRemote){
    const r=await fetch('/remote/api/stage',{method:'HEAD'}).catch(()=>null);
    if(r?.status===401){$('signin').hidden=false;return;}
   }
   if(events)return;
   clearTimeout(retryTimer);retryTimer=setTimeout(connect,3000);
  }
 };
}

// Reopen a stream that went silent (Wi-Fi blip or sleeping tablet) instead of sitting frozen on an old slide. The laptop
// sends something every 3 seconds, so 8 seconds of silence means the stream is dead.
function revive(){
 if(document.hidden||!$('signin').hidden)return;
 if(!events||silentFor()>8000){$('connection').hidden=false;connect();}
}
// Back in view, or the network is back: a stream that has missed its last word is opened again at once. The first
// message brings the whole stage.
function wake(){
 if(document.hidden||!$('signin').hidden)return;
 if(!events||events.readyState!==EventSource.OPEN||silentFor()>3500)connect();
}

setInterval(revive,1500);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){wake();paintClock();paintTimer();}});
addEventListener('online',wake);
addEventListener('pagehide',()=>{clearTimeout(retryTimer);retryTimer=null;clearTimeout(timerTick);clearTimeout(clockTick);if(events){events.close();events=null;}});
addEventListener('pageshow',ev=>{if(ev.persisted&&!events&&$('signin').hidden)connect();paintClock();paintTimer();});
addEventListener('resize',fitAll);
// The bundled font can arrive after the first slide is drawn, and its words are a different width: size them again.
document.fonts?.addEventListener('loadingdone',fitAll);
paintClock();connect();
