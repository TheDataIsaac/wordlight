// @ts-check
// Phone remote page. It is a controller: it sends what was typed or tapped, and Wordlight on the laptop finds the text,
// builds the screen and sends it out. Live updates arrive over one event stream that reconnects on its own; closing the
// phone or losing Wi-Fi never changes the screen. Browsing never changes the screen; only Send, a tap in Slides and
// the controls on the live card and at the bottom do. A song result opens with one tap and has its own Send button. Everywhere else one tap
// previews (picks) and a double tap sends at once: verses, song parts, show items and slides, and saved texts.
import {timerSigned,timerState,formatTimer} from './remote/timer.mjs';
import {highlightRanges} from './remote/phonetic.mjs';
// Every id asked for is in remote.html, each with the kind of element its caller expects.
/** @type {(id:string)=>any} */
const $=id=>document.getElementById(id);
// True only while the live stream is delivering: set by a screen that arrives on it, or a ping that names the screen shown
// here, and cleared as soon as it drops or is replaced. Without it the phone shows the last screen it heard of, and never says that screen is on air.
let streamConnected=false;
// True from a control that got no answer, or a ping that names another screen, until the laptop has said again what is on.
// The stream may still look open then, so the marks go back to LAST KNOWN at once instead of waiting for it to be found dead.
let commandDoubt=false;
// Commands still waiting for their answer.
let inFlight=0;
const onAirKnown=()=>streamConnected&&!commandDoubt;
let live=null,clockOffset=0,events=null,shows=[],picked=null,messageTimer,retryTimer,books=[],versions=[],versionsLoaded=false,tab='bible',deckShown='';
// Which run of Wordlight the live screen came from, the runs before it, and the newest output counts, stage message and Camera only
// heard from it (see mergeLive).
let lastSessionId='',retiredSessions=new Set(),lastOutputsRev=0,lastStageRev=0,lastCameraOnlyRev=0;
const browse={showId:'',sceneId:'',offset:0,total:0};
let songSettings={phoneTap:'select',checkFirst:true};
const pickState={bookId:'',chapter:0};

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const saved=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
// crypto.randomUUID needs HTTPS; getRandomValues works on a plain LAN address.
function commandId(){const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);return [...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');}
function say(text){$('message').textContent=text;clearTimeout(messageTimer);messageTimer=setTimeout(()=>{$('message').textContent='';},4000);}
function setConnection(ok,text){const el=$('connection');el.textContent=text||(ok?'Connected':'Reconnecting…');el.className='connection '+(ok?'ok':'bad');if(!ok)streamLost();}
function paintConnected(){if(live){paintTally();paintStandby();}}
function streamLost(){if(!streamConnected)return;streamConnected=false;paintConnected();}
function streamLive(){if(streamConnected)return;streamConnected=true;paintConnected();}
function setDoubt(on){if(commandDoubt===on)return;commandDoubt=on;paintConnected();}
function element(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
// A double tap is two taps on the same thing (the same key) within the window. Keys name what was tapped, not the
// button, so a list that is drawn again between the two taps still counts them as one double tap.
const TAP_WINDOW_MS=420;
let lastTapKey='',lastTapAt=0;
function doubleTap(key,windowMs=TAP_WINDOW_MS){
 const now=Date.now(),twice=key===lastTapKey&&now-lastTapAt<windowMs;
 lastTapKey=twice?'':key;lastTapAt=twice?0:now;
 return twice;
}

// ---- Look: dark by default, light by choice, remembered on this phone ----
const THEME_KEY='wordlight-remote-theme';
function applyTheme(name){
 const light=name==='light';
 document.documentElement.dataset.theme=light?'light':'dark';
 $('themeToggle').textContent=light?'Dark':'Light';
 $('themeToggle').setAttribute('aria-label',light?'Switch to the dark look':'Switch to the light look');
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',light?'#ffffff':'#131922');
}
function savedTheme(){try{return localStorage.getItem(THEME_KEY)==='light'?'light':'dark';}catch{return 'dark';}}
applyTheme(savedTheme());
$('themeToggle').addEventListener('click',()=>{
 const next=document.documentElement.dataset.theme==='light'?'dark':'light';
 try{localStorage.setItem(THEME_KEY,next);}catch{}
 applyTheme(next);
});

// Every request gives up after 6 s, so a stalled Wi-Fi connection never leaves the buttons waiting forever. A Bible
// preview waits longer, because an online version has its own limit of about 10 s.
async function request(path,body,waitMs=6000){
 /** @type {RequestInit} */
 const options=body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),waitMs);
 try{
  const response=await fetch(path,{...options,credentials:'same-origin',signal:controller.signal});
  /** @type {any} */
  let data={};try{data=await response.json();}catch{}
  if(response.status===401&&path!=='/remote/api/login')showLogin();
  return {status:response.status,data};
 }finally{clearTimeout(timer);}
}

// ---- Views ----
function showLogin(){
 stopOpeningSong();events?.close();events=null;live=null;lastOutputsRev=lastStageRev=lastCameraOnlyRev=0;commandDoubt=false;
 $('remote').hidden=true;$('signOut').hidden=true;$('sendBar').hidden=true;$('controls').hidden=true;$('login').hidden=false;
 setConnection(false,'Signed out');
}
function showRemote(){$('login').hidden=true;$('remote').hidden=false;$('signOut').hidden=false;$('controls').hidden=false;loadSettings();}
const TABS=['bible','songs','screen','shows','more'];
// Song settings live on the laptop, so the studio and the phone always show the same ones.
async function loadSettings(){
 let r;try{r=await request('/remote/api/settings');}catch{return;}
 if(r.status!==200)return;
 songSettings=r.data;
 if(!$('setLines').options.length)$('setLines').replaceChildren(...[[0,'As typed'],[1,'1'],[2,'2'],[3,'3'],[4,'4'],[5,'5'],[6,'6'],[8,'8']].map(([value,name])=>{const o=element('option','',name);o.value=String(value);return o;}));
 if([...$('secondVersion').options].some(o=>o.value===(r.data.secondVersion||'')))$('secondVersion').value=r.data.secondVersion||'';
 $('setLines').value=String(r.data.linesPerSlide);$('setRepeat').checked=r.data.hideRepeatMarks;$('setCaps').checked=r.data.allCaps;$('setFooter').checked=r.data.songFooter;$('setTap').checked=r.data.phoneTap==='send';
 paintQuickTexts(Array.isArray(r.data.quickTexts)?r.data.quickTexts:[]);
 paintStandby();paintSavedGraphics();
}
async function changeSettings(change){
 let r;try{r=await request('/remote/api/settings',change);}catch{r=null;}
 if(r?.status===200){songSettings=r.data;say('Saved.');}else{say('The setting was not saved. Try again.');await loadSettings();}
}
$('setLines').addEventListener('change',ev=>changeSettings({linesPerSlide:Number(ev.target.value)}));
// A second version under each verse sent from now on (shared with the studio). The verse on screen keeps its look.
$('secondVersion').addEventListener('change',ev=>changeSettings({secondVersion:ev.target.value}));
$('setRepeat').addEventListener('change',ev=>changeSettings({hideRepeatMarks:ev.target.checked}));
$('setCaps').addEventListener('change',ev=>changeSettings({allCaps:ev.target.checked}));
$('setFooter').addEventListener('change',ev=>changeSettings({songFooter:ev.target.checked}));
$('setTap').addEventListener('change',ev=>changeSettings({phoneTap:ev.target.checked?'send':'select'}));
function showTab(name){
 stopOpeningSong();tab=name;save('wordlight-remote-tab',name);clearPicked();
 for(const t of TABS){$('panel-'+t).hidden=t!==name;$('tab-'+t).setAttribute('aria-selected',String(t===name));}
 if(name==='bible')loadBible();
 if(name==='shows')loadShows();
 if(name==='screen'){scrolledTo='';loadScreen(0);}
 if(name==='songs'){paintRecentSongs();if(!$('songResults').children.length)searchSongs();}
 if(name==='more')loadSettings();
}
for(const b of /** @type {NodeListOf<HTMLElement>} */(document.querySelectorAll('[data-tab]')))b.addEventListener('click',()=>showTab(b.dataset.tab));

// ---- Live slide ----
// What the audience can see now. Only 'live' is red, and only when the laptop has just said an open output shows the slide.
// 'stale': the live stream is down, so this is the last screen heard of. 'unknown': the laptop has not said which outputs
// are open. 'unseen': outputs are open but none shows the slide, such as an OBS lower third that is off. 'none': none open.
function airState(live,connected){
 if(!connected)return 'stale';
 if(!live||live.blank||!live.count)return 'hidden';
 if(live.clearText)return 'cleared';
 const o=live.outputs;
 if(!o)return 'unknown';
 if(o.screen>0||(o.obsLower>0&&live.lowerThird))return 'live';
 return o.total>0?'unseen':'none';
}
const AIR_BADGE={stale:'LAST KNOWN',hidden:'HIDDEN',cleared:'CLEARED',unknown:'SENT',unseen:'SENT',none:'SENT',live:'LIVE'};
const AIR_LABEL={...AIR_BADGE,unseen:'SENT · Not showing',none:'SENT · No output'};
const AIR_CAUTION=['cleared','unknown','unseen','none'];
function paintOnAir(badge){
 const air=airState(live,onAirKnown());
 badge.textContent=AIR_BADGE[air];badge.classList.toggle('stale',air==='stale');badge.classList.toggle('caution',AIR_CAUTION.includes(air));badge.classList.toggle('hidden-screen',air==='hidden');
}
// Every on-air mark on the page: the live card's badge and rim, the lower third's light and the marks in the lists. Painted
// for each new screen, and again when the stream drops.
function paintTally(){
 const sb=live.standby||{},blankNow=!!(live.blank||!live.count),textCleared=!blankNow&&!!live.clearText,air=airState(live,onAirKnown()),stale=air==='stale',caution=AIR_CAUTION.includes(air);
 const standbyShowing=!!(blankNow&&!live.blankBlack&&(sb.hasGraphic||sb.hasObs)),blackShowing=!!(blankNow&&live.blankBlack);
 const label=$('liveLabel'),card=document.querySelector('.live'),lower=$('lowerThird');
 label.textContent=stale?AIR_LABEL.stale:blackShowing?'BLACK':standbyShowing?'STANDBY':AIR_LABEL[air];
 label.classList.toggle('stale',stale);
 label.classList.toggle('hidden-screen',!stale&&blankNow&&!standbyShowing);
 label.classList.toggle('standby-screen',!stale&&standbyShowing);
 label.classList.toggle('caution',caution);
 $('liveStandby').textContent=standbyShowing&&sb.label?sb.label:textCleared?'Background kept':'';$('liveStandby').hidden=!((standbyShowing&&sb.label)||textCleared);
 card.classList.toggle('stale',stale);
 card.classList.toggle('blanked',blankNow);
 card.classList.toggle('standby',!stale&&standbyShowing);
 card.classList.toggle('caution',caution);
 // The lower third has its own red: an OBS lower third source is open and the band is on it now.
 const lowerLive=!!(onAirKnown()&&live.outputs&&live.outputs.obsLower>0&&live.lowerThird&&!blankNow&&!textCleared);
 lower.textContent='Lower third: '+(live.lowerThird?'On':'Off');lower.classList.toggle('on',lowerLive);lower.setAttribute('aria-pressed',String(!!live.lowerThird));
 for(const badge of document.querySelectorAll('.slides .on-air'))paintOnAir(badge);
}
// Joins a summary from the laptop to what the phone already knows. Command replies and the live stream can arrive in any
// order, and outputs open and close without the slide changing, so the two are judged apart:
// - The slide: within one run of Wordlight only the same or a newer screen is taken, even from a refusal (409), or a late
//   one could undo a newer Hide, Clear words or Lower third. The first word from a restarted Wordlight is always taken,
//   as it may have gone back to its last save.
// - The outputs: only a higher outputsRev replaces them, or a late reply could bring back a false LIVE.
// - The stage message and Camera only: these change without a new screen too, so each goes by its own revision.
// A new sessionId means Wordlight restarted, so revisions start again. A late reply from any of the last 20 runs before it
// is dropped. slideChanged, outputsChanged, stageChanged and cameraChanged say what was taken.
function mergeLive(state,incoming){
 const id=incoming?.sessionId||'';
 if(!incoming||typeof incoming.updated!=='number'||id&&state.retiredSessions?.has(id))return {...state,dropped:true,slideChanged:false,outputsChanged:false,stageChanged:false,cameraChanged:false};
 const restarted=!!id&&id!==state.sessionId,seenRev=restarted||!state.live?0:state.outputsRev;
 const numbered=typeof incoming.outputsRev==='number',outputsChanged=numbered?incoming.outputsRev>seenRev:!seenRev;
 const slideChanged=!state.live||restarted||incoming.updated>=state.live.updated;
 const outputs=outputsChanged?incoming.outputs:state.live?.outputs,outputsRev=outputsChanged&&numbered?incoming.outputsRev:seenRev;
 // Without a revision, the value comes with its slide, unless a numbered one is already known.
 const first=restarted||!state.live,side=(key,revKey)=>{
  const rev=incoming[revKey],seen=first?0:state[revKey]||0,changed=first||(typeof rev==='number'?rev>seen:slideChanged&&!seen);
  return {changed,value:(changed?incoming:state.live)[key],rev:changed&&typeof rev==='number'?rev:seen};
 };
 const stage=side('stageMessage','stageRev'),camera=side('cameraOnly','cameraOnlyRev');
 return {
  live:slideChanged||outputsChanged||stage.changed||camera.changed?{...(slideChanged?incoming:state.live),outputs,stageMessage:stage.value,cameraOnly:camera.value}:state.live,
  sessionId:restarted?id:state.sessionId,retiredSessions:restarted&&state.sessionId?new Set([...state.retiredSessions||[],state.sessionId].slice(-20)):state.retiredSessions,outputsRev,stageRev:stage.rev,cameraOnlyRev:camera.rev,
  dropped:false,slideChanged,outputsChanged,stageChanged:stage.changed,cameraChanged:camera.changed
 };
}
// Every question to the laptop and every screen from it takes the next turn. newestTurn is that of the newest screen taken.
let turns=0,newestTurn=0;
// Asks for the live screen outside the stream. take() joins the answer to the page, unless a screen has come on the stream or
// with a command since the question was asked. It says whether the answer was taken.
async function askLive(waitMs){
 const turn=++turns,r=await request('/remote/api/live',undefined,waitMs);
 return {status:r.status,summary:r.data,take:()=>r.status===200&&turn>=newestTurn&&applyLive(r.data,turn)};
}
// Whether the page shows this screen with these outputs.
const showsNow=s=>!!live&&s.updated===live.updated&&!!s.blank===!!live.blank&&!!s.blankBlack===!!live.blankBlack&&!!s.clearText===!!live.clearText&&s.outputsRev===lastOutputsRev;
// Never touches streamConnected: only the live stream itself can say it is delivering. False when the summary came from a
// run of Wordlight that is over.
/** @param {WL.PhoneScreen} summary */
function applyLive(summary,turn=++turns){
 const merged=mergeLive({live,sessionId:lastSessionId,retiredSessions,outputsRev:lastOutputsRev,stageRev:lastStageRev,cameraOnlyRev:lastCameraOnlyRev},summary);
 if(merged.dropped)return false;
 if(merged.slideChanged||merged.outputsChanged||merged.stageChanged||merged.cameraChanged)newestTurn=turn;
 ({live,sessionId:lastSessionId,retiredSessions,outputsRev:lastOutputsRev,stageRev:lastStageRev,cameraOnlyRev:lastCameraOnlyRev}=merged);
 if(!merged.slideChanged){if(merged.outputsChanged)paintTally();if(merged.stageChanged)paintStage();if(merged.cameraChanged)paintCameraOnly();return true;}
 clockOffset=summary.serverNow-Date.now();
 const textCleared=!live.blank&&!!live.count&&!!live.clearText;
 paintTally();
 $('livePosition').textContent=live.count?(live.index+1)+' of '+live.count:'';
 $('liveTitle').textContent=live.count?(live.current?.title||live.sceneName||'Slide '+(live.index+1)):'Nothing on screen yet';
 $('livePlace').textContent=livePlaceText(live,$('liveTitle').textContent);
 paintLiveText();
 // The look's name stays off the card: it is no use to someone stepping slides.
 $('liveTheme').textContent=live.theme||'';
 $('liveNext').textContent=verseMode()?live.nextVerseTitle?'Next: '+live.nextVerseTitle:live.hasNextVerse?'Next goes to the next verse.':'This is the last verse.':live.next?'Next: '+live.next.title:live.count?'This is the last slide.':'';
 $('blank').textContent=live.blank&&live.count?'Show screen':'Hide screen';$('blank').classList.toggle('restore',!!(live.blank&&live.count));
 $('clearText').textContent=textCleared?'Show words':'Clear words';$('clearText').classList.toggle('on',textCleared);$('clearText').setAttribute('aria-pressed',String(textCleared));
 paintCameraOnly();
 $('back').hidden=!live.backTo;$('backText').textContent='Back to '+(live.backTo||'');
 paintStandby();updateButtons();markOnAir();paintTimer();paintGraphics();paintWords();paintStage();
 if(live.showId&&shows.length&&!shows.some(s=>s.id===live.showId))loadShows();
 if(tab==='screen'){if(deckKey()!==deckShown)loadScreen(0);else markScreen();}
 return true;
}
function paintCameraOnly(){const b=$('cameraOnly'),on=!!live.cameraOnly;b.textContent=on?'Restore overlays':'Camera only';b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));}
// The show and item on the line above the title, without whatever the title already says: the same name, or a passage
// from the same chapter ("John 3:16-18" above "John 3:16").
function livePlaceText({showTitle,sceneName},title){
 const chapter=title.match(/^(.*\S \d+):\d/)?.[1];
 return [showTitle,sceneName].filter((part,i,all)=>part&&part!==title&&all.indexOf(part)===i&&!(chapter&&part.startsWith(chapter+':'))).join(' · ');
}
// The live slide's words. A Markdown slide comes with its headings, bullets and quotes as plain-text blocks, laid out
// here with text nodes only. A line break between blocks keeps textContent readable as plain text.
function paintLiveText(){
 const box=$('liveText'),blocks=live.current?.blocks;
 if(!Array.isArray(blocks)||!blocks.length){box.classList.remove('live-blocks');box.textContent=live.current?.text||'';return;}
 const rows=[];
 for(const b of blocks){
  if(rows.length)rows.push(document.createTextNode('\n'));
  if(b.kind==='hr'){rows.push(element('div','md-hr'));continue;}
  const item=b.kind==='li'||b.kind==='oli',heading=/^h[1-3]$/.test(b.kind);
  const row=element('div',heading?'md-h md-'+b.kind:b.kind==='quote'?'md-quote':item?'md-li':'md-p');
  if(item)row.append(element('span','md-mark',b.kind==='oli'?b.n+'. ':'• '));
  row.append(document.createTextNode(String(b.text||'')));
  rows.push(row);
 }
 box.classList.add('live-blocks');box.replaceChildren(...rows);
}
// With a Bible verse on screen the two buttons step verse by verse, past any word study or text slide (those are one tap
// away in Slides). Any other slide, or a verse with no other verse to go to, steps slide by slide.
const verseMode=()=>!!live?.currentIsVerse&&(live.hasPrevVerse||live.hasNextVerse);
function updateButtons(){
 const none=!live||!live.count,first=live?.index===0,last=live?.index>=live?.count-1,verses=verseMode();
 $('previous').disabled=none||(verses?!live.hasPrevVerse:first);$('next').disabled=none||(verses?!live.hasNextVerse:last);
 $('nextText').textContent=verses?'Next verse':'Next';$('previousText').textContent=verses?'Prev verse':'Previous';
 $('next').setAttribute('aria-label',verses?'Next verse on screen':'Next slide on screen');$('previous').setAttribute('aria-label',verses?'Prev verse on screen':'Previous slide on screen');
 $('blank').disabled=none;
 $('clearText').disabled=none||!!live.blank;
 $('lowerThird').disabled=!live;$('cameraOnly').disabled=!live;$('standbyPick').disabled=!live;$('blackout').disabled=!live;
 $('markBtn').disabled=!live;
 for(const [group,buttons] of Object.entries(GROUP_BUTTONS))for(const b of /** @type {NodeListOf<HTMLButtonElement>} */(document.querySelectorAll(buttons)))b.disabled=working.has(group)||!live;
}
let standbySig='';
function paintStandby(){
 const bar=$('standbyBar'),sel=$('standbyPick'),black=$('blackout');
 if(!bar||!sel||!black)return;
 const presets=Array.isArray(songSettings.standbyPresets)?songSettings.standbyPresets:[],active=live?.standby||{};
 const hasActive=!!(active.hasGraphic||active.hasObs),isBlack=!!(live?.blank&&live?.blankBlack);
 bar.hidden=!(presets.length||hasActive||isBlack);
 if(bar.hidden)return;
 const match=presets.find(p=>p.id&&p.id===active.id);
 const hasCustom=!match&&hasActive;
 const val=match?match.id:hasCustom?'__current':'';
 const sig=JSON.stringify([presets.map(p=>[p.id,p.name]),hasCustom?active.label||'Custom':null]);
 if(sig!==standbySig){
  standbySig=sig;
  const opts=[element('option','','Standby: Black')];opts[0].value='';
  for(const p of presets){const o=element('option','','Standby: '+p.name);o.value=p.id;opts.push(o);}
  if(hasCustom){const o=element('option','','Standby: '+(active.label||'Custom'));o.value='__current';opts.push(o);}
  sel.replaceChildren(...opts);
 }
 if(sel.value!==val)sel.value=val;
 black.hidden=!(hasActive||isBlack);
 black.classList.toggle('on',isBlack&&onAirKnown());
 black.setAttribute('aria-pressed',String(isBlack));
}

// ---- Timer: shown from the last timer state; the ticking itself needs no network ----
let remoteTimerTick=null;
function tickTimer(){
 clearTimeout(remoteTimerTick);remoteTimerTick=null;
 if(!live)return;
 const now=Date.now()+clockOffset;
 $('timerValue').textContent=formatTimer(timerSigned(live.timer,now));
 $('timerValue').dataset.state=timerState(live.timer,now);
 if(live.timer?.running&&!document.hidden){
  const delay=1000-(now%1000)+20;
  remoteTimerTick=setTimeout(tickTimer,Math.max(40,Math.min(1020,delay)));
 }
}
// Keep an input aligned with the laptop's latest value whenever the phone user isn't editing it.
// If the user typed something different, keep their edit until the laptop's value changes or they submit it.
function syncField(el,value){
 const next=String(value??'');
 if(document.activeElement!==el&&(el.dataset.synced===undefined||el.value===el.dataset.synced||el.dataset.synced!==next))el.value=next;
 el.dataset.synced=next;
}
function paintTimer(){
 if(!live){$('timerValue').textContent='--:--';return;}
 tickTimer();
 // Where the overlay shows is chosen in the studio's Timer; the phone says which.
 const places=live.timer.onScreen===false?'OBS only':live.timer.onObs===false?'projector/TV only':'projector/TV and OBS';
 $('timerShow').textContent=(live.timer.visible?'Hide timer':'Show timer')+' · on '+places;$('timerShow').classList.toggle('on',live.timer.visible);
 syncField($('timerMinutes'),live.timer.durationMs/60000);
 syncField($('timerUntil'),live.timer.untilTime);
 if(document.activeElement!==$('timerMode'))$('timerMode').value=live.timer.mode;
 showTimerFields();
}
// Minutes for a countdown or stopwatch, a time of day for "until".
function showTimerFields(){const until=$('timerMode').value==='until';$('timerMinutesField').hidden=until;$('timerUntilField').hidden=!until;}
$('timerMode').addEventListener('change',showTimerFields);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&live?.timer?.running)tickTimer();});

// ---- Commands. A retry after a timeout or network error sends the same id, so the companion applies the command at
// most once and answers a retry with the first result. ----
// Commands in a group go one at a time, so two taps on the timer arrive in the order they were made. The groups do not
// wait for each other: a verse still loading never holds up the timer or the stage message. Next, Hide, Blackout and the
// others that are in no group never wait for anything.
const GROUPS={bible:'content',song:'content',text:'content',send:'content',timer:'timer','timer-set':'timer',graphics:'graphics','graphics-saved':'graphics',stage:'stage',back:'back'};
const GROUP_BUTTONS={content:'#send',timer:'[data-timer],#timerShow',graphics:'[data-graphics],#savedGraphics button,#tickerSend,#tickerStop',stage:'#stageFlash,#stageToggle,#stageClear',back:'#back'};
const working=new Set();
// The laptop answers a control in milliseconds, so silence soon means a stalled Wi-Fi. A verse or a song may have to come
// from the internet first.
const LOCAL_WAIT_MS=3500,LOOKUP_WAIT_MS=12000;
/** @param {WL.PhoneCommand} body */
async function command(body){
 const group=GROUPS[body.action],lookup=body.action==='bible'||body.action==='song';
 if(working.has(group)){say('Still working on the last command. Try again in a moment.');return false;}
 if(group){working.add(group);updateButtons();}
 body.id=commandId();inFlight++;
 // Anything that puts words on the screen, or shows a hidden one, carries the screen seen at the tap, so the companion
 // can refuse it if another slide or a Hide came first. So does a timer or graphics command repeated after a network gap.
 // Next, Previous and Back say it with base. Hide and Blackout never carry it: they must always work.
 const reveals=group==='content'||body.action==='blank'&&!body.blank||body.action==='blackout'&&!body.black||body.action==='clear-text'&&!body.clear;
 const seen=body.seen??live?.updated;
 try{
  for(let attempt=0;;attempt++){
   if((reveals||attempt&&group)&&body.base===undefined&&seen!==undefined)body.seen=seen;
   // Next verse can also need the internet, past the verses on screen, so its last try waits for that answer.
   const waitMs=lookup||body.action==='verse'&&attempt===2?LOOKUP_WAIT_MS:LOCAL_WAIT_MS;
   try{
    const r=await request('/remote/api/command',body,waitMs);
    if(r.data.live&&applyLive(r.data.live))setDoubt(false);
    if(r.status!==200&&r.status!==401)say(r.data.error||'That did not work.');
    return r.status===200;
   }catch(err){
    // A lookup that runs out of time says nothing about the Wi-Fi: the online Bible may just be slow.
    const slowLookup=lookup&&err?.name==='AbortError';
    if(attempt===0&&!slowLookup)setDoubt(true);
    if(attempt>=2){
     if(slowLookup&&onAirKnown()&&silentFor()<=SILENT_MS){say('That took too long. Check the screen before trying again.');return false;}
     // Nothing here is known to be on air any more. A new stream brings the current screen as soon as Wordlight answers.
     if(events){setConnection(false);connectEvents();}
     say('Could not reach Wordlight. Check the screen before trying again.');return false;
    }
    await sleep(500*2**attempt);
   }
  }
 }finally{inFlight--;if(group){working.delete(group);updateButtons();}}
}
function step(delta){if(live)command({...(verseMode()?{action:'verse',delta}:{action:delta>0?'next':'previous'}),base:live.updated});}
$('previous').addEventListener('click',()=>step(-1));
$('next').addEventListener('click',()=>step(1));
function canRemoteArrowStep(ev){
 if(ev.isComposing||ev.keyCode===229)return false;
 if(ev.ctrlKey||ev.metaKey||ev.altKey||ev.shiftKey)return false;
 if($('remote').hidden||!$('login').hidden)return false;
 const target=ev.target;
 if(!target?.closest)return true;
 const editable=target.closest('input,textarea,select,[contenteditable=true]');
 if(!editable)return true;
 if(editable.matches('[contenteditable=true]')||editable.tagName==='TEXTAREA')return false;
 if(editable.tagName==='SELECT')return true;
 const type=(editable.type||'text').toLowerCase();
 if(['checkbox','button','submit','reset','color','file'].includes(type))return true;
 if(['range','number','date','time','datetime-local','month','week','radio'].includes(type))return false;
 return editable.value==='';
}
document.addEventListener('keydown',ev=>{
 if(!['ArrowRight','ArrowLeft','PageDown','PageUp'].includes(ev.key))return;
 if(!canRemoteArrowStep(ev))return;
 ev.preventDefault();
 if(ev.repeat||!live)return;
 const btn=$(ev.key==='ArrowRight'||ev.key==='PageDown'?'next':'previous');
 if(btn&&!btn.disabled)btn.click();
});
$('blank').addEventListener('click',()=>live&&command({action:'blank',blank:!live.blank}));
$('blackout').addEventListener('click',()=>live&&command({action:'blackout',black:!(live.blank&&live.blankBlack)}));
$('standbyPick').addEventListener('change',async ev=>{
 if(!live||ev.target.value==='__current')return;
 const presetId=ev.target.value;
 ev.target.blur();
 if(!await command({action:'standby',presetId}))paintStandby();
});
$('lowerThird').addEventListener('click',()=>live&&command({action:'lower-third',visible:!live.lowerThird}));
$('clearText').addEventListener('click',()=>live&&command({action:'clear-text',clear:!live.clearText}));
$('cameraOnly').addEventListener('click',async()=>{if(!live)return;const want=!live.cameraOnly;if(await command({action:'camera-only',on:want}))say(live.cameraOnly?'Camera only: stream overlays cleared.':'Stream overlays restored.');});
$('back').addEventListener('click',()=>live&&command({action:'back',base:live.updated}));

// ---- Send to live: everything that is picked first waits here ----
function pick(title,send){picked={title,send};$('sendWhat').textContent=title;$('sendBar').hidden=false;}
function clearPicked(){picked=null;$('sendBar').hidden=true;markPicked();}
// One tap picks. A second tap on the same thing sends, or the first does when the setting says so (then the second
// tap does nothing more). That setting is for song parts and show slides, so verses found by their words pass
// oneTap=false. Songs that have not been checked always wait for the Send button, so the words get read first.
function tapped(key,title,send,{unchecked=false,oneTap=true}={}){
 pick(title,send);
 const twice=doubleTap(key);
 if(unchecked&&songSettings.checkFirst){if(twice)say('Read the words first, then tap Send to live.');return;}
 if(oneTap&&songSettings.phoneTap==='send'){if(!twice)$('send').click();return;}
 if(twice)$('send').click();
}
$('send').addEventListener('click',async()=>{
 if(!picked)return;
 // "Sent", not "on screen": the studio may have sent something newer meanwhile; the live card shows what is on.
 const {title,send}=picked;
 if(await command({...send})){say('Sent: '+title);if(send.action==='bible')bibleSent();clearPicked();}
});

// ---- Bible ----
// context is the verse on this phone's screen, so "16" means that chapter even if the screen has just moved on.
/** @returns {WL.PhoneCommand} */
function bibleCommand(){return {action:'bible',reference:$('reference').value,version:$('version').value,context:live?.versePoint||null};}
async function loadBible(){
 if(versionsLoaded)return;
 try{
  const [v,b]=await Promise.all([request('/remote/api/bible/versions'),request('/remote/api/bible/books')]);
  if(v.status!==200||b.status!==200)return;
  books=b.data.books;versions=v.data.versions;
  const choice=saved('wordlight-remote-version',live?.version||'')||v.data.versions[0]?.id;
  // Pinned versions come first, as in the studio. An installed version needs no internet.
  const name=x=>(x.label||x.id.toUpperCase())+(x.installed?' · offline':'');
  $('version').replaceChildren(...v.data.versions.map(x=>option(x.id,name(x),x.id===choice)));
  // The second version is saved in the studio's settings, which take the built-in versions only.
  $('secondVersion').replaceChildren(option('','None',!songSettings.secondVersion),...v.data.versions.filter(x=>!x.id.startsWith('ao:')).map(x=>option(x.id,name(x),x.id===songSettings.secondVersion)));
  versionsLoaded=true;paintPicker();
 }catch{}
}
$('version').addEventListener('change',()=>{save('wordlight-remote-version',$('version').value);lookSoon();});
// The short name of a version, such as KJV or BSB for "ao:BSB".
const versionLabel=id=>versions.find(v=>v.id===id)?.label||id.replace(/^ao:/,'').toUpperCase();
let lookRequest=0,lookTimer;
function note(text){$('preview').replaceChildren(element('p','note',text));}
// An online version can fail mid-service. Another version is never used on its own; this gives one tap to choose it.
function offerInstalled(text){
 if(versions.find(v=>v.id===$('version').value)?.installed)return;
 const row=element('div','chips');
 for(const v of versions.filter(x=>x.installed).slice(0,3))row.append(gridButton('Use '+versionLabel(v.id),()=>{$('version').value=v.id;look(text);}));
 $('preview').append(row);
}
function lookSoon(){
 clearTimeout(lookTimer);lookRequest++;clearPicked();
 const text=$('reference').value.trim();paintHints(text);
 if(!text){$('preview').replaceChildren();return;}
 // A book name with no number yet is still being typed. Words that are not the start of a book name are a quote.
 if(/\d/.test(text))lookTimer=setTimeout(()=>look(text),180);
 else if(isQuote(text))lookTimer=setTimeout(()=>searchWords(text),400);
}
// "for God so loved" is a quote to search for: no digits, two or more words, and not the start of a book name.
function isQuote(text){
 const name=text.toLowerCase();
 return !/\d/.test(text)&&text.split(/\s+/).filter(w=>w.length>1).length>=2&&!books.some(b=>b.name.toLowerCase().startsWith(name));
}
// Verses that contain the typed words, from the Bibles installed on the laptop. A tap picks a verse, a double tap sends
// it, in the version chosen above. With pickTop, the best match is picked (never sent) so Send never puts a guess on the screen.
async function searchWords(text,pickTop=false){
 const mine=++lookRequest;
 let r;try{r=await request('/remote/api/bible/search?q='+encodeURIComponent(text));}catch{if(mine===lookRequest)note('Could not reach Wordlight.');return;}
 if(mine!==lookRequest)return;
 if(r.status!==200){note(r.data.error||'The verse search did not work.');return;}
 if(!r.data.searched.length){note('Finding a verse by its words needs a Bible installed on the laptop.');return;}
 if(!r.data.results.length){note('No verse in '+r.data.searched.join(', ')+' has these words. Try fewer words.');return;}
 const version=$('version').value,list=element('ol','slides');
 for(const hit of r.data.results){
  const li=element('li'),b=listButton(hit.reference+(hit.exact?' · exact words':''),hit.text);li.append(b);
  const send={action:'bible',reference:hit.reference,version};
  b.addEventListener('click',()=>{tapped('verse:'+hit.reference+'|'+version,hit.reference+' · '+versionLabel(version),send,{oneTap:false});for(const other of list.querySelectorAll('button'))other.setAttribute('aria-pressed',String(other===b));});
  list.append(li);
 }
 $('preview').replaceChildren(element('h3','','Verses with these words'),list);
 if(pickTop){const first=list.querySelector('button');first.setAttribute('aria-pressed','true');pick(r.data.results[0].reference+' · '+versionLabel(version),{action:'bible',reference:r.data.results[0].reference,version});say('Check the verse, then tap Send to live.');}
}
async function look(text){
 const mine=++lookRequest,at=live?.versePoint;
 let r;try{r=await request('/remote/api/bible/look?q='+encodeURIComponent(text)+'&version='+encodeURIComponent($('version').value)+'&context='+(at?[at.bookId,at.chapter,at.verse].join('.'):''),undefined,14000);}catch{if(mine===lookRequest){note('Could not reach Wordlight, or the lookup took too long.');offerInstalled(text);}return;}
 if(mine!==lookRequest)return;
 if(r.status!==200){note(r.data.error||'That passage was not found.');offerInstalled(text);return;}
 const shown=r.data.verses.map(v=>element('p','',v.verse+'  '+v.text));
 if(r.data.total>shown.length)shown.push(element('p','muted','and '+(r.data.total-shown.length)+' more verses'));
 $('preview').replaceChildren(element('h3','',r.data.reference+' · '+r.data.version),...shown);
 pick(r.data.reference+' · '+r.data.version,{...bibleCommand(),reference:r.data.reference});
}
function paintHints(text){
 const name=text.toLowerCase(),found=text&&!/\d\s/.test(text)&&!/\d$/.test(text)?books.filter(b=>b.name.toLowerCase().startsWith(name)||b.name.toLowerCase().replace(/^\d /,'').startsWith(name)).slice(0,6):[];
 $('bookHints').replaceChildren(...found.map(b=>{const c=element('button','',b.name);c.type='button';c.addEventListener('click',()=>{$('reference').value=b.name+' ';$('reference').focus();lookSoon();});return c;}));
}
// A double tap on a verse in the picker or a recent verse sends it straight away, in the version chosen above.
async function sendVerseNow(reference){
 clearTimeout(lookTimer);lookRequest++;
 if(working.has('content')){say('Still working on the last command. Try again in a moment.');return;}
 if(await command({action:'bible',reference,version:$('version').value})){say('Sent: '+live.showTitle);bibleSent();clearPicked();}
}
function bibleSent(){
 const recent=saved('wordlight-remote-recent',[]).filter(r=>r.reference!==live?.showTitle);
 if(live?.showTitle)save('wordlight-remote-recent',[{reference:live.showTitle,version:$('version').value},...recent].slice(0,8));
 $('reference').value='';$('preview').replaceChildren();paintHints('');paintRecent();
}
function paintRecent(){
 $('recent').replaceChildren(...saved('wordlight-remote-recent',[]).map(r=>{const c=element('button','',r.reference);c.type='button';c.addEventListener('click',()=>{
  $('reference').value=r.reference;if([...$('version').options].some(o=>o.value===r.version))$('version').value=r.version;
  if(doubleTap('recent:'+r.reference+'|'+r.version)){sendVerseNow(r.reference);return;}
  look(r.reference);
 });return c;}));
}
$('reference').addEventListener('input',lookSoon);
// Send on the phone keyboard sends straight away; the laptop finds the verse itself if the preview has not finished.
$('bibleForm').addEventListener('submit',async ev=>{
 ev.preventDefault();clearTimeout(lookTimer);lookRequest++;
 if(!$('reference').value.trim())return;
 $('reference').blur();
 const text=$('reference').value;
 if(isQuote(text.trim())){searchWords(text.trim(),true);return;}
 if(working.has('content')){say('Still working on the last command. Try again in a moment.');return;}
 if(await command(bibleCommand())){say('Sent: '+live.showTitle);bibleSent();clearPicked();}
 else{note($('message').textContent||'That verse was not sent.');offerInstalled(text);}
});

// Book, chapter and verse picker. The tap on a verse fills in the reference and shows it, ready to send.
function gridButton(text,tap){const b=element('button','',text);b.type='button';b.addEventListener('click',tap);return b;}
function paintPicker(){
 const book=books.find(b=>b.id===pickState.bookId);
 $('pickUp').hidden=!book;$('pickGrid').classList.toggle('names',!book);
 if(!book){$('pickTitle').textContent='Book';$('pickGrid').replaceChildren(...books.map(b=>gridButton(b.name,()=>{pickState.bookId=b.id;pickState.chapter=0;paintPicker();})));return;}
 if(!pickState.chapter){$('pickTitle').textContent=book.name+': chapter';$('pickGrid').replaceChildren(...book.verses.map((n,i)=>gridButton(String(i+1),()=>{pickState.chapter=i+1;paintPicker();})));return;}
 $('pickTitle').textContent=book.name+' '+pickState.chapter+': verse';
 // One tap shows the verse, ready to send; a double tap on the same verse sends it.
 $('pickGrid').replaceChildren(...Array.from({length:book.verses[pickState.chapter-1]||0},(_,i)=>{
  const b=gridButton(String(i+1),()=>{
   const reference=book.name+' '+pickState.chapter+':'+(i+1);$('reference').value=reference;
   for(const o of $('pickGrid').querySelectorAll('button'))o.setAttribute('aria-pressed',String(o===b));
   if(doubleTap('pick:'+reference)){sendVerseNow(reference);return;}
   look(reference);
  });
  return b;
 }));
}
$('pickUp').addEventListener('click',()=>{if(pickState.chapter)pickState.chapter=0;else pickState.bookId='';paintPicker();});
$('pickToggle').addEventListener('click',()=>{const open=$('picker').hidden;$('picker').hidden=!open;$('pickToggle').setAttribute('aria-expanded',String(open));$('pickToggle').textContent=open?'Close the picker':'Pick book, chapter and verse';});

// ---- Songs ----
let songRequest=0,songTimer,songsShownFor=null;
// A song catalog connected on the laptop is asked once the typing pauses, because each search counts against its limit.
const CATALOG_WAIT_MS=500;
let catalogTimer;
function appendHighlighted(parent,text,query){
 const raw=String(text||'');
 if(!query||!raw){parent.append(raw);return;}
 const ranges=highlightRanges(raw,query);
 if(!ranges.length){parent.append(raw);return;}
 let pos=0;
 for(const [start,end] of ranges){
  if(start>pos)parent.append(raw.slice(pos,start));
  parent.append(element('mark','match-hl',raw.slice(start,end)));
  pos=end;
 }
 if(pos<raw.length)parent.append(raw.slice(pos));
}
async function searchSongs(){
 stopOpeningSong();const mine=++songRequest;clearTimeout(catalogTimer);
 const q=$('songSearch').value.trim();
 let r;try{r=await request('/remote/api/songs?q='+encodeURIComponent(q)+'&catalog=0');}catch{if(mine===songRequest)say('Could not load the songs. Try again.');return;}
 if(mine!==songRequest)return;
 if(r.status!==200){say(r.data.error||'The song library could not be read.');return;}
 // Until the catalog has answered too, Back from a song searches again, so its songs are not left out.
 songsShownFor=r.data.catalogPending?null:q;$('songDetail').hidden=true;$('songResults').hidden=false;$('recentSongs').hidden=false;
 const rows=songRows(r.data.songs,q);
 $('songResults').replaceChildren(...(rows.length?rows:[element('li','muted',r.data.catalogPending?'Looking in the song catalog…':'No songs found.')]),...catalogProblem(r.data));
 if(r.data.catalogPending)catalogTimer=setTimeout(()=>addCatalogSongs(mine,q),CATALOG_WAIT_MS);
}
// Songs that only sound like the words, or come close to them, are guesses: their Send is quieter, so they get opened first.
const isGuess=s=>s.match==='close'||s.match==='heard';
function songRow(s,q){const li=element('li','song-row'+(isGuess(s)?' guess':''));li.append(songCard(s,q),songSendButton(s));return li;}
// Results in the order the laptop ranked them, with a small heading where they turn from sure matches to guesses, and
// back again. last is the row already above them, if any.
function songRows(songs,q,last=null){
 const rows=[];let guess=last?last.classList.contains('guess'):null;
 for(const s of songs){
  if(guess!==null&&guess!==isGuess(s))rows.push(element('li','match-group',isGuess(s)?'Possible matches':'More matches'));
  guess=isGuess(s);rows.push(songRow(s,q));
 }
 return rows;
}
const catalogProblem=data=>data.catalogError?[element('li','muted',data.catalogError)]:[];
// The catalog's songs go below the ones already listed, so nothing moves under a finger. A new search or an opened song
// drops them.
async function addCatalogSongs(mine,q){
 if(mine!==songRequest)return;
 let data;try{const r=await request('/remote/api/songs?q='+encodeURIComponent(q));data=r.status===200?r.data:{songs:[],catalogError:r.data.error};}catch{data={songs:[],catalogError:'The song catalog did not answer in time.'};}
 if(mine!==songRequest)return;
 songsShownFor=q;
 const list=$('songResults'),rows=songRows((data.songs||[]).filter(s=>s.source==='catalog'),q,[...list.querySelectorAll('.song-row')].at(-1));
 if(!list.querySelector('.song-row'))list.replaceChildren(...(rows.length||data.catalogError?[]:[element('li','muted','No songs found.')]));
 list.append(...rows,...catalogProblem(data));
}
// A song result: its title (and Check first for songs still to be checked), the singer, then the lyric line that
// matched, or the opening line and chorus when browsing, and the order of its sections.
function songCard(s,query=''){
 const b=element('button','song-card');b.type='button';b.setAttribute('aria-pressed','false');
 const head=element('span','song-head'),title=element('span','title'),name=element('span','song-name');
 appendHighlighted(name,s.name,query);title.append(name);
 if(s.source==='catalog')title.append(element('span','match-kind','Catalog'));
 if(s.status==='reserve')title.append(element('span','check-first','Check first'));
 if(s.match==='heard')title.append(element('span','match-kind','Sounds like'));
 else if(s.match==='close')title.append(element('span','match-kind close','Close match'));
 head.append(title);
 if(s.category)head.append(element('span','meta',s.category));
 b.append(head);
 if(s.line){
  const lyric=element('span','lyric');if(s.section)lyric.append(element('span','section',s.section+': '));appendHighlighted(lyric,s.line,query);b.append(lyric);
  if(s.nextLine){const nx=element('span','lyric-next');appendHighlighted(nx,s.nextLine,query);b.append(nx);}
 }else if(s.preview?.first){
  const p1=element('span','lyric');appendHighlighted(p1,s.preview.first,query);b.append(p1);
  if(s.preview.chorus){const ch=element('span','lyric-next','Chorus: ');appendHighlighted(ch,s.preview.chorus,query);b.append(ch);}
 }
 const order=Array.isArray(s.preview?.order)?s.preview.order:[];
 if(order.length){const pills=element('span','song-pills');pills.append(...order.map(name=>element('span','',name)));b.append(pills);}
 b.addEventListener('click',()=>songCardTap(b,s));
 return b;
}
// Tapping the card opens the song's parts at once.
function songCardTap(button,s){
 for(const o of $('songResults').querySelectorAll('.song-card'))o.setAttribute('aria-pressed',String(o===button));
 openSong(s);
}
// Send beside the card puts the part that matched, or the first part, on the screen straight away.
function songSendButton(s){
 const b=element('button','song-send','Send');b.type='button';
 b.setAttribute('aria-label','Send '+s.name+(s.section?', '+s.section:'')+' to the screen');
 b.addEventListener('click',()=>{stopOpeningSong();sendSongNow(s);});
 return b;
}
async function sendSongNow(s){
 if(s.status==='reserve'&&songSettings.checkFirst){say('Read the words first, then tap Send to live.');openSong(s);return;}
 rememberSong({id:s.id,name:s.name,category:s.category||'',status:s.status||''});
 /** @type {WL.PhoneCommand} */
 const send={action:'song',songId:s.id,position:Number.isInteger(s.position)?s.position:0,...(s.section?{section:s.section}:{}),...(s.fullLine?{line:s.fullLine}:{})};
 if(await command(send)){say('Sent: '+s.name+(s.section?' · '+s.section:''));clearPicked();}
}
// A song still on its way is dropped when the operator moves on (another song, a new search, another tab).
let songOpening=0,songOpenedAt=0;
function stopOpeningSong(){songOpening++;}
// arrangement is set only when the operator chose one of the song's other arrangements on the phone.
async function openSong(s,arrangement=''){
 // A search still on its way must not close the song again; Back runs it if its answer is still wanted.
 const mine=++songOpening;songRequest++;clearTimeout(songTimer);
 const {id,name,category,fullLine,status}=s,matched=arrangement?-1:s.position;
 let r;try{r=await request('/remote/api/song?id='+encodeURIComponent(id)+(arrangement?'&arrangement='+encodeURIComponent(arrangement):''),undefined,id.startsWith('cat:')?9000:undefined);}catch{if(mine===songOpening)say('Could not open the song. Try again.');return;}
 if(mine!==songOpening)return;
 if(r.status!==200){say(r.data.error||'Could not open the song.');return;}
 songOpenedAt=Date.now();
 rememberSong({id,name:name||r.data.title,category:category||'',status:status||''});
 $('songTitle').textContent=r.data.title;$('songResults').hidden=true;$('recentSongs').hidden=true;$('songDetail').hidden=false;
 const active=r.data.activeArrangement||'';
 $('songArrangements').replaceChildren(...(r.data.arrangements||[]).map(a=>{
  const c=gridButton(a.name,()=>{clearPicked();openSong(s,a.id);});c.setAttribute('aria-pressed',String(a.id===active));return c;
 }));
 $('songParts').replaceChildren(...r.data.parts.map(part=>{
  const li=element('li'),b=listButton(part.section,part.text);b.dataset.id=String(part.position);li.append(b);
  // section and modified let the companion notice that the song was edited after this list was drawn.
  // The part the search matched is scrolled to, so the operator lands on the words being sung.
  if(part.position===matched)setTimeout(()=>b.scrollIntoView({block:'center'}),0);
  const send={action:'song',songId:id,position:part.position,section:part.section,...(r.data.modified!==undefined?{modified:r.data.modified}:{}),...(arrangement?{arrangement}:{}),...(part.position===matched&&fullLine?{line:fullLine}:{})};
  // The parts replace the list under the finger, so the second tap of a quick double tap must not pick one of them.
  b.addEventListener('click',()=>{if(Date.now()-songOpenedAt<TAP_WINDOW_MS)return;for(const o of $('songParts').querySelectorAll('button'))o.setAttribute('aria-pressed',String(o===b));tapped('part:'+id+'|'+arrangement+'|'+part.position,r.data.title+' · '+part.section,send,{unchecked:status==='reserve'});});
  return li;
 }));
}
function listButton(title,text){
 const b=element('button');b.type='button';b.setAttribute('aria-pressed','false');
 b.append(element('span','title',title),element('span','text',text));return b;
}
// The last 8 songs opened on this phone, as one-tap chips while the search box is empty. "Check first" songs keep
// that mark, so they still wait for the Send button.
const RECENT_SONGS='wordlight-remote-recent-songs';
function recentSongs(){const list=saved(RECENT_SONGS,[]);return Array.isArray(list)?list.filter(s=>typeof s?.id==='string'&&typeof s.name==='string'):[];}
function rememberSong(song){save(RECENT_SONGS,[song,...recentSongs().filter(s=>s.id!==song.id)].slice(0,8));}
function paintRecentSongs(){
 const list=$('songSearch').value.trim()?[]:recentSongs();
 $('recentSongs').replaceChildren(...list.map(s=>gridButton(s.name,()=>openSong(s))));
}
function songQueryChanged(){$('songClear').hidden=!$('songSearch').value;paintRecentSongs();clearTimeout(songTimer);songTimer=setTimeout(searchSongs,40);}
$('songSearch').addEventListener('input',songQueryChanged);
// Search on the phone keyboard searches at once and puts the keyboard away, so the results can be seen. It never sends a song.
$('songSearchForm').addEventListener('submit',ev=>{ev.preventDefault();clearTimeout(songTimer);$('songSearch').blur();searchSongs();});
$('songClear').addEventListener('click',()=>{$('songSearch').value='';clearPicked();songQueryChanged();$('songSearch').focus();});
$('songBack').addEventListener('click',()=>{clearPicked();stopOpeningSong();$('songDetail').hidden=true;$('songResults').hidden=false;$('recentSongs').hidden=false;paintRecentSongs();if(songsShownFor!==$('songSearch').value.trim())searchSongs();});

// ---- Slides on screen: a tap goes straight to that slide ----
const deckKey=()=>live?live.count+'|'+live.deck+'|'+live.showTitle+'|'+live.sceneName:'';
let screenRequest=0,screenOffset=0,scrolledTo='';
async function loadScreen(offset){
 const mine=++screenRequest;
 let r;try{r=await request('/remote/api/screen?offset='+offset);}catch{return;}
 if(mine!==screenRequest||r.status!==200)return;
 screenOffset=offset;deckShown=deckKey();
 const rows=r.data.slides.map((s,i)=>{
  const li=element('li'),position=offset+i,b=listButton((position+1)+'. '+s.title,s.text);b.dataset.index=String(position);li.append(b);
  b.addEventListener('click',()=>live&&command({action:'goto',index:position,slideId:s.id,base:live.updated}));return li;
 });
 if(offset===0)$('screenSlides').replaceChildren(...rows);else $('screenSlides').append(...rows);
 $('screenMore').hidden=offset+r.data.slides.length>=r.data.total;
 markScreen();
}
// The words of the slide on screen, each once, as buttons.
function paintWords(){
 const text=live?.current?.text||'',seen=new Set(),lit=new Set((live?.words||[]).map(w=>w.toLowerCase())),chips=[];
 for(const [word] of text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu)){
  const key=word.toLowerCase();if(seen.has(key)||chips.length>=40)continue;seen.add(key);
  const b=gridButton(word,()=>live&&command({action:'word',word,base:live.updated}));b.classList.toggle('on',lit.has(key));chips.push(b);
 }
 $('liveWords').replaceChildren(...chips);
 // Clear all shows only while a word is lit.
 const anyLit=!!live?.words?.length;
 $('clearWords').hidden=!anyLit;$('wordsBox').hidden=!chips.length&&!anyLit;
}
$('clearWords').addEventListener('click',async()=>{if(live&&await command({action:'clearWords',base:live.updated}))say('Words cleared.');});
function markScreen(){
 for(const b of $('screenSlides').querySelectorAll('button')){
  const on=!!live&&Number(b.dataset.index)===live.index;let badge=b.querySelector('.on-air');
  if(on&&!badge){badge=element('span','on-air');b.prepend(badge);}
  if(on)paintOnAir(badge);else badge?.remove();
  // Brought into view once for each slide that goes live, and when the tab is opened. Otherwise the list stays where
  // the operator scrolled it.
  if(on&&tab==='screen'&&scrolledTo!==deckShown+'|'+live.index){scrolledTo=deckShown+'|'+live.index;b.scrollIntoView({block:'nearest',behavior:'smooth'});}
 }
}
$('screenMore').addEventListener('click',()=>loadScreen(screenOffset+100));

// ---- Shows saved on the laptop (read only until Send to live) ----
function option(value,text,selected){const o=document.createElement('option');o.value=value;o.textContent=text;o.selected=selected;return o;}
// Only the newest show or slide request may fill the lists; an older reply after a quick change is dropped.
let showsRequest=0,slidesRequest=0;
async function loadShows(){
 const mine=++showsRequest;
 let r;try{r=await request('/remote/api/shows');}catch{return;}
 if(mine!==showsRequest||r.status!==200)return;
 shows=r.data.shows||[];
 if(!shows.some(s=>s.id===browse.showId)){browse.showId=shows.some(s=>s.id===live?.showId)?live.showId:r.data.activeShowId;browse.sceneId='';}
 const show=shows.find(s=>s.id===browse.showId);
 if(show&&!show.scenes.some(s=>s.id===browse.sceneId))browse.sceneId=live?.showId===show.id&&show.scenes.some(s=>s.id===live.sceneId)?live.sceneId:show.activeSceneId;
 $('showPick').replaceChildren(...shows.map(s=>option(s.id,s.title,s.id===browse.showId)));
 paintItems(show);
 await loadSlides(0);
}
// Items are a list, so every item of the service can be seen and reached with one tap.
function paintItems(show){
 $('items').replaceChildren(...(show?.scenes||[]).map(scene=>{
  const li=element('li'),b=listButton(scene.name,'');b.dataset.scene=scene.id;b.setAttribute('aria-pressed',String(scene.id===browse.sceneId));li.append(b);
  // One tap opens the item's slides; a double tap sends its first slide.
  b.addEventListener('click',()=>{
   const showId=browse.showId;browse.sceneId=scene.id;clearPicked();
   for(const o of $('items').querySelectorAll('button'))o.setAttribute('aria-pressed',String(o===b));
   if(doubleTap('item:'+showId+'|'+scene.id)){sendFirstSlide(showId,scene.id,scene.name);return;}
   loadSlides(0);
  });
  return li;
 }));
 markItems();
}
async function sendFirstSlide(showId,sceneId,name){
 const seen=live?.updated;
 let r;try{r=await request('/remote/api/slides?show='+encodeURIComponent(showId)+'&scene='+encodeURIComponent(sceneId)+'&offset=0');}catch{say('Could not reach Wordlight. Try again.');return;}
 if(r.status!==200){say(r.data.error||'Could not load that item.');return;}
 const first=r.data.slides[0];
 if(!first){say('This item has no slides.');return;}
 if(await command({action:'send',showId,sceneId,slideId:first.id,...(seen!==undefined?{seen}:{})}))say('Sent: '+name+' · '+first.title);
}
function markItems(){
 for(const b of $('items').querySelectorAll('button')){
  const on=!!live&&live.showId===browse.showId&&live.sceneId===b.dataset.scene;let badge=b.querySelector('.on-air');
  if(on&&!badge){badge=element('span','on-air');b.prepend(badge);}
  if(on)paintOnAir(badge);else badge?.remove();
 }
}
async function loadSlides(offset){
 if(!browse.showId)return;
 const mine=++slidesRequest;
 let r;try{r=await request('/remote/api/slides?show='+encodeURIComponent(browse.showId)+'&scene='+encodeURIComponent(browse.sceneId)+'&offset='+offset);}catch{if(mine===slidesRequest)say('Could not load the slides. Try again.');return;}
 if(mine!==slidesRequest)return;
 if(r.status!==200){if(r.status===404)say(r.data.error);return;}
 browse.offset=offset;browse.total=r.data.total;
 const items=r.data.slides.map((slide,i)=>{
  const li=element('li'),b=listButton((offset+i+1)+'. '+slide.title,slide.text);b.dataset.id=slide.id;li.append(b);
  b.addEventListener('click',()=>{tapped('slide:'+browse.showId+'|'+browse.sceneId+'|'+slide.id,slide.title,{action:'send',showId:browse.showId,sceneId:browse.sceneId,slideId:slide.id});markPicked();});
  return li;
 });
 if(offset===0)$('slides').replaceChildren(...items);else $('slides').append(...items);
 if(!browse.total)$('slides').replaceChildren(element('li','muted','This item has no slides.'));
 $('more').hidden=offset+r.data.slides.length>=browse.total;
 markOnAir();markPicked();
}
function markPicked(){
 const send=picked?.send;
 for(const b of $('slides').querySelectorAll('button'))b.setAttribute('aria-pressed',String(send?.action==='send'&&send.slideId===b.dataset.id&&send.sceneId===browse.sceneId&&send.showId===browse.showId));
 if(!picked)for(const b of $('songParts').querySelectorAll('button'))b.setAttribute('aria-pressed','false');
}
function markOnAir(){
 markItems();
 const here=live&&live.showId===browse.showId&&live.sceneId===browse.sceneId;
 for(const b of $('slides').querySelectorAll('button')){
  const on=here&&live.current?.id===b.dataset.id;let badge=b.querySelector('.on-air');
  if(on&&!badge){badge=element('span','on-air');b.prepend(badge);}
  if(on)paintOnAir(badge);else badge?.remove();
 }
}
$('showPick').addEventListener('change',ev=>{browse.showId=ev.target.value;browse.sceneId='';clearPicked();loadShows();});
$('more').addEventListener('click',()=>loadSlides(browse.offset+100));

// ---- More: text, timer and OBS graphics ----
async function sendText(){
 if(await command({action:'text',heading:$('textHeading').value,body:$('textBody').value})){say('Sent to live.');$('textHeading').value='';$('textBody').value='';}
}
$('textForm').addEventListener('submit',ev=>{ev.preventDefault();sendText();});
const BLANK_TOKEN=/\{([A-Za-z0-9 _-]{1,24})\}/g;
function findBlanks(item){
 const found=[],seen=new Set(),raw=[item?.heading||'',item?.body||''].join(' ');
 for(const m of raw.matchAll(BLANK_TOKEN)){const n=m[1].trim(),k=n.toLowerCase();if(!n||seen.has(k))continue;seen.add(k);found.push(n);if(found.length>=6)break;}
 return found;
}
function fillBlanks(text,vals){
 return String(text||'').replace(BLANK_TOKEN,(w,n)=>{const v=String(vals[n.trim().toLowerCase()]||'').trim();return v||w;});
}
function paintQuickTexts(list){
 $('quickTexts').replaceChildren(...list.filter(t=>typeof t?.label==='string'&&t.label).map(t=>gridButton(t.label,()=>quickText(t))));
}
function openRemoteTemplate(t,blanks){
 const form=$('templateFill'),target=['slide','ticker','stage'].includes(t.target)?t.target:'slide';
 const fields=blanks.map(name=>{
  const wrap=element('div'),lbl=element('label','',name.charAt(0).toUpperCase()+name.slice(1)),inp=element('input');
  inp.type='text';inp.maxLength=120;inp.autocomplete='off';inp.required=true;inp.dataset.blank=name.toLowerCase();
  wrap.append(lbl,inp);return wrap;
 });
 const destLbl=element('label','','Send to'),dest=element('select');
 dest.append(option('slide','Full screen slide',target==='slide'),option('ticker','Scrolling ticker',target==='ticker'),option('stage','Stage display only',target==='stage'));
 const row=element('div','stage-buttons'),sendBtn=element('button','primary','Send template'),cancelBtn=element('button','','Cancel');
 sendBtn.type='submit';cancelBtn.type='button';cancelBtn.addEventListener('click',()=>{form.hidden=true;form.replaceChildren();});
 row.append(sendBtn,cancelBtn);
 form.replaceChildren(element('h3','',t.label),...fields,destLbl,dest,row);
 form.hidden=false;
 form.onsubmit=async ev=>{
  ev.preventDefault();
  const vals={};for(const el of form.querySelectorAll('[data-blank]'))vals[el.dataset.blank]=el.value;
  const h=fillBlanks(t.heading||'',vals).trim(),b=fillBlanks(t.body||'',vals).trim(),where=dest.value;
  const combined=[h,b].filter(Boolean).join(' · ');
  let ok=false;
  if(where==='ticker')ok=await command({action:'graphics',element:'ticker',visible:true,text:combined.slice(0,300)});
  else if(where==='stage')ok=await command({action:'stage',message:combined.slice(0,200)});
  else ok=await command({action:'text',heading:h,body:b});
  if(ok){say('Sent: '+t.label);form.hidden=true;form.replaceChildren();}
 };
 form.querySelector('input')?.focus();
}
function quickText(t){
 const blanks=findBlanks(t);
 if(blanks.length){openRemoteTemplate(t,blanks);return;}
 $('templateFill').hidden=true;
 if(t.target==='ticker'){
  const text=[t.heading,t.body].filter(Boolean).join(' · ');
  $('tickerText').value=text;
  if(doubleTap('quick:'+t.label)){command({action:'graphics',element:'ticker',visible:true,text:text.slice(0,300)}).then(ok=>{if(ok)say('The ticker is running.');});}
  else say('Ready in Ticker below. Double-tap to run.');
  return;
 }
 if(t.target==='stage'){
  const text=[t.heading,t.body].filter(Boolean).join(' · ').slice(0,200);
  $('stageMessageInput').value=text;
  if(doubleTap('quick:'+t.label))stageCommand({message:text},'Sent to the stage screen.');
  else say('Ready in Stage message below. Double-tap to send.');
  return;
 }
 $('textHeading').value=t.heading||'';$('textBody').value=t.body||'';
 if(doubleTap('quick:'+t.label))sendText();
 else say('Ready in Text on screen. Double-tap to send, or tap Send to live.');
}

// ---- Stage message: words for the preacher or singers on the stage screen only. It never changes the projector. ----
function paintStage(){
 const m=live?.stageMessage||null;
 syncField($('stageMessageInput'),m?.text||'');
 $('stageMessageStatus').textContent=!m?'No message on stage.':m.hidden?'Message hidden from the stage screen.':'Message on the stage screen now.';
 $('stageToggle').hidden=!m;$('stageClear').hidden=!m;
 $('stageToggle').textContent=m?.hidden?'Show':'Hide';
}
async function stageCommand(change,done){if(await command({action:'stage',...change}))say(done);}
$('stageForm').addEventListener('submit',ev=>{
 ev.preventDefault();
 const text=$('stageMessageInput').value.trim();
 if(!text){say('Type a message first.');return;}
 $('stageMessageInput').blur();stageCommand({message:text},'Sent to the stage screen.');
});
$('stageFlash').addEventListener('click',()=>stageCommand({flash:true},'Stage screen flashed.'));
$('markForm').addEventListener('submit',async ev=>{
 ev.preventDefault();
 const label=$('markLabel').value.trim();
 $('markLabel').blur();
 if(await command({action:'mark',label})){
  $('markLabel').value='';
  $('markStatus').textContent='Marked'+(label?': '+label:'')+' at '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'})+'.';
  say('Moment marked in today’s service log.');
 }
});
$('stageToggle').addEventListener('click',()=>{const m=live?.stageMessage;if(m)stageCommand({hidden:!m.hidden},m.hidden?'Shown on the stage screen.':'Hidden from the stage screen.');});
$('stageClear').addEventListener('click',()=>stageCommand({message:''},'Stage message cleared.'));
for(const b of /** @type {NodeListOf<HTMLElement>} */(document.querySelectorAll('[data-timer]')))b.addEventListener('click',()=>command({action:'timer',timer:b.dataset.timer}));
$('timerShow').addEventListener('click',()=>live&&command({action:'timer',timer:live.timer.visible?'hide':'show'}));
$('timerForm').addEventListener('submit',ev=>{ev.preventDefault();command({action:'timer-set',minutes:$('timerMinutes').value,until:$('timerUntil').value,mode:$('timerMode').value});});
for(const b of /** @type {NodeListOf<HTMLElement>} */(document.querySelectorAll('[data-graphics]')))b.addEventListener('click',()=>{
 const element=b.dataset.graphics,shown=!!live?.graphics[element].visible;
 command({action:'graphics',element,visible:!shown,title:$('cardTitle').value,subtitle:$('cardSubtitle').value});
});
// The ticker: typed here and sent straight away. Sending again starts the new words from the right edge.
$('tickerForm').addEventListener('submit',async ev=>{
 ev.preventDefault();
 const text=$('tickerText').value.trim();
 if(!text){say('Type the words for the ticker first.');return;}
 $('tickerText').blur();
 if(await command({action:'graphics',element:'ticker',visible:true,text}))say('The ticker is running.');
});
$('tickerStop').addEventListener('click',async()=>{if(await command({action:'graphics',element:'ticker',visible:false}))say('Ticker stopped.');});
const runs=passes=>!passes?'until you stop it':passes===1?'once':passes===2?'twice':passes+' times';
// The phone's own clock may differ from the laptop's, so the end is counted from when the news arrived.
let tickerSeen=null,tickerEnds=0,tickerTimer=/** @type {any} */(0);
function paintTicker(){
 let t=live.graphics.ticker;if(!t)return;
 if(t!==tickerSeen){tickerSeen=t;tickerEnds=t.leftMs==null?0:Date.now()+t.leftMs;clearTimeout(tickerTimer);if(tickerEnds)tickerTimer=setTimeout(()=>{paintTicker();paintSavedGraphics();},t.leftMs+300);}
 if(tickerEnds&&Date.now()>=tickerEnds)t={...t,visible:false};
 if(!$('tickerText').value&&document.activeElement!==$('tickerText'))$('tickerText').value=t.text||'';
 $('tickerStatus').textContent=t.visible?'Running now, '+runs(t.passes)+'.':'Not running. It runs '+runs(t.passes)+' when sent.';
 $('tickerStop').hidden=!t.visible;
 $('tickerSend').textContent=t.visible?'Send new words':'Send ticker';
}
// The studio's saved graphics: one tap on, one tap off. The words of a title are typed on the laptop.
// The saved graphics that are on. A saved ticker that has run out is off, though the laptop has not said so again since.
function savedOn(){
 const ended=live?.graphics.ticker?.savedId&&tickerEnds&&Date.now()>=tickerEnds?live.graphics.ticker.savedId:'';
 return (live?.graphics.on||[]).filter(id=>id!==ended);
}
function paintSavedGraphics(){
 const items=Array.isArray(songSettings?.savedGraphics)?songSettings.savedGraphics:[],on=savedOn();
 const box=$('savedGraphics'),names=JSON.stringify(items);box.hidden=!items.length;
 // New buttons only when the list changed, so a change on the screen mid-tap does not lose the tap.
 if(box.dataset.names!==names){
  box.dataset.names=names;
  box.replaceChildren(...items.map(item=>gridButton(item.name,()=>command({action:'graphics-saved',graphic:item.id,visible:!savedOn().includes(item.id)}))));
 }
 items.forEach((item,i)=>{const b=box.children[i],shown=on.includes(item.id);b.classList.toggle('on',shown);b.setAttribute('aria-pressed',String(shown));b.disabled=working.has('graphics')||!live;});
}
function paintGraphics(){
 if(!live)return;
 // The ticker first: whether a saved ticker is on depends on when the ticker now on air ends.
 paintTicker();
 paintSavedGraphics();
 for(const b of /** @type {NodeListOf<HTMLElement>} */(document.querySelectorAll('[data-graphics]'))){
  // A graphics timer switched on while the laptop's Timer keeps the timer out of OBS is not on air: say why instead.
  const shown=live.graphics[b.dataset.graphics].visible,blocked=b.dataset.graphics==='timer'&&!!live.graphics.timer.offObs;
  b.classList.toggle('on',shown&&!blocked);b.classList.toggle('blocked',blocked);
  if(b.dataset.graphics==='timer'){
   b.textContent=blocked?'Timer: off OBS':'Timer';
   // The reason goes on its own line under the buttons, so the buttons stay the same size.
   const row=b.closest('.toggles');let note=document.getElementById('graphicsTimerNote');
   if(!note&&row){note=document.createElement('p');note.id='graphicsTimerNote';note.className='graphics-note';row.after(note);}
   if(note){note.hidden=!blocked;note.textContent=blocked?'The timer is kept off OBS by the Timer settings. To show it, tick OBS in Timer on the laptop.':'';}
  }
  if(b.dataset.graphics==='card')b.textContent=shown?'Hide title card':'Show title card';
 }
 syncField($('cardTitle'),live.graphics.card.title);
 syncField($('cardSubtitle'),live.graphics.card.subtitle);
}

// ---- Connection ----
function connectEvents(){
 events?.close();
 // What the old stream said is over. Until the new one delivers, no answer to a command can bring LIVE back.
 streamLost();
 events=new EventSource('/remote/api/events');noteHeard();
 events.onopen=()=>{setConnection(true);noteHeard();settingsSoon();};
 events.onmessage=ev=>{noteHeard();try{const summary=JSON.parse(ev.data);if(!applyLive(summary))return;streamLive();setDoubt(false);}catch{}};
 events.addEventListener('ping',ev=>{noteHeard();heardPing(ev.data);});
 // Shows or drafts saved in the studio: reload the Shows list if it is open. Switching to Shows always loads it.
 events.addEventListener('shows',()=>{noteHeard();if(tab==='shows')showsSoon();});
 events.addEventListener('settings',()=>{noteHeard();settingsSoon();});
 events.onerror=()=>{
  setConnection(false);
  // The browser retries a dropped stream by itself. A refused stream (signed out) is checked here instead.
  if(events?.readyState===EventSource.CLOSED){events=null;clearTimeout(retryTimer);retryTimer=setTimeout(checkSession,3000);}
 };
}
// A ping names the screen that is on: updated, hidden, black, words cleared, and the outputs revision. When the page shows
// that same screen the stream is good, unless a control is still waiting: only its answer, or a screen on the stream, says
// what became of it. When it is another screen this page missed something, so nothing is called live until it has asked.
function heardPing(text){
 let p;try{p=JSON.parse(text);}catch{return;}
 if(typeof p?.u!=='number'||!live)return;
 if(!showsNow({updated:p.u,blank:p.b,blankBlack:p.k,clearText:p.c,outputsRev:p.o})){setDoubt(true);reconcile();return;}
 if(!inFlight){streamLive();setDoubt(false);}
}
let reconciling=false;
async function reconcile(){
 if(reconciling)return;
 reconciling=true;
 // No answer leaves the doubt in place, and the next ping asks again.
 try{const now=await askLive(LOCAL_WAIT_MS);if(now.take()&&showsNow(now.summary)&&!inFlight)setDoubt(false);}catch{}finally{reconciling=false;}
}
// The studio can save many times in a row while someone types, so the list reloads once they pause. loadShows keeps
// the show and item chosen here while they still exist.
let showsTimer,settingsTimer;
function showsSoon(){clearTimeout(showsTimer);showsTimer=setTimeout(()=>{if(tab==='shows')loadShows();},800);}
function settingsSoon(){clearTimeout(settingsTimer);settingsTimer=setTimeout(()=>loadSettings(),300);}
async function checkSession(){
 try{
  const r=await askLive();
  if(r.status===200){showRemote();r.take();connectEvents();await loadBible();paintRecent();showTab(TABS.includes(tab)?tab:'bible');return;}
  if(r.status!==401){setConnection(false);retryTimer=setTimeout(checkSession,5000);}
 }catch{setConnection(false);clearTimeout(retryTimer);retryTimer=setTimeout(checkSession,5000);}
}
// The companion sends something every 3 seconds. A stream that has missed two of those is dead even if the browser still
// shows it open (Wi-Fi dropped, or the phone slept), so it is opened again and brings the current screen. Looking every
// 1.5 seconds, a dead stream is found within 9.5.
const SILENT_MS=8000,WAKE_MS=5000;
let heard=Date.now(),heardMono=performance.now();
function noteHeard(){heard=Date.now();heardMono=performance.now();}
// How long since the laptop was last heard, by whichever clock says longer: the page's own timer may stand still while the
// phone sleeps, and the time of day can be corrected. Once that has gone back, it cannot tell how long, so ask again.
function silentFor(){const byClock=Date.now()-heard;return byClock<-2000?Infinity:Math.max(performance.now()-heardMono,byClock);}
function reviveStream(){if(events&&!document.hidden&&!$('remote').hidden&&silentFor()>SILENT_MS){setConnection(false);connectEvents();}}
setInterval(reviveStream,1500);
// The phone woke up or found the network again. Anything heard more than a moment ago may be out of date, so the screen
// is asked for at once, and the marks say LAST KNOWN until the new stream delivers.
async function wake(){
 if(document.hidden||$('remote').hidden)return;
 if(!events){clearTimeout(retryTimer);checkSession();return;}
 if(onAirKnown()&&silentFor()<=WAKE_MS)return;
 setDoubt(true);connectEvents();
 const opened=events;
 try{(await askLive(LOCAL_WAIT_MS)).take();}
 catch{if(events===opened&&!streamConnected)setConnection(false);}
}
document.addEventListener('visibilitychange',wake);
window.addEventListener('online',wake);
window.addEventListener('pagehide',()=>{clearTimeout(retryTimer);retryTimer=null;if(events){events.close();events=null;setConnection(false);}});
window.addEventListener('pageshow',ev=>{if(ev.persisted&&!events&&!$('remote').hidden){clearTimeout(retryTimer);checkSession();}});

$('login').addEventListener('submit',async ev=>{
 ev.preventDefault();$('loginError').textContent='';
 const button=$('login').querySelector('button');button.disabled=true;
 try{
  const r=await request('/remote/api/login',{password:$('password').value});
  if(r.status===200){$('password').value='';await checkSession();}
  else $('loginError').textContent=r.data.error||'Could not sign in.';
 }catch{$('loginError').textContent='Could not reach Wordlight on this network.';}
 finally{button.disabled=false;}
});
$('signOut').addEventListener('click',async()=>{
 if(!confirm('Sign out this phone? It will need the password to connect again.'))return;
 try{await request('/remote/api/logout',{});}catch{}
 showLogin();
});
tab=saved('wordlight-remote-tab','bible');
checkSession().then(()=>{if($('remote').hidden&&$('login').hidden)showLogin();});
