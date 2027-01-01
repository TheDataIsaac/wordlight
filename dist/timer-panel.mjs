// The Timer panel and dialog: its form, its look, where it shows, and the warning about a wrong clock.
import {cleanTimer,timerValue,changeTimer,nextOccurrence,cleanTimerAppearance,timerAppearanceStyle} from './timer.mjs';
import {cleanGraphics,graphicsTimerShown} from './graphics.mjs';
import {settingRow} from './settings-panel.mjs';
import {renderGraphicsPanel,paintSavedGraphics} from './graphics-panel.mjs';
import {$,live,retiredSessions,clockOffset,serverNow,isLocal,isOutput,isObsOutput,toast,publishChange,button,dialogHead,label,input,bgFetch,paintTimers,noteClock} from './app.js';

const timerAppearanceFields={fontSize:'timerFontSize',textColor:'timerTextColor',backgroundColor:'timerBackgroundColor',backgroundOpacity:'timerBackgroundOpacity',padding:'timerPadding',radius:'timerRadius',offsetX:'timerOffsetX',offsetY:'timerOffsetY'};
export function timerFormAppearance(){
 const next={...cleanTimer(live.timer)};
 for(const [key,id] of Object.entries(timerAppearanceFields)){const el=$('#'+id);if(el)next[key]=el.value;}
 return cleanTimerAppearance(next);
}
export function applyTimerAppearance(element,timer,scale=1){
 for(const [key,value] of Object.entries(timerAppearanceStyle(timer,scale))){
  if(key.startsWith('--'))element.style.setProperty(key,value);else element.style[key]=value;
 }
}
function timerAppearanceControls(timer){
 const number=(title,key,min,max)=>'<div>'+label(title,timerAppearanceFields[key])+input(timerAppearanceFields[key],timer[key],'type="number" min="'+min+'" max="'+max+'" step="1"')+'</div>';
 const color=(title,key)=>'<div>'+label(title,timerAppearanceFields[key])+input(timerAppearanceFields[key],timer[key],'type="color"')+'</div>';
 return '<p class="small-note">Changes go to the screen at once and do not restart the timer. Sizes are for the 1920 x 1080 screen.</p>'+
 '<div class="field-row">'+number('Text size (px)','fontSize',24,160)+number('Background opacity (%)','backgroundOpacity',0,100)+'</div>'+
 '<div class="field-row">'+color('Text color','textColor')+color('Background color','backgroundColor')+'</div>'+
 '<div class="field-row">'+number('Padding (px)','padding',0,60)+number('Corner rounding (px)','radius',0,80)+'</div>'+
 '<div class="field-row">'+number('Distance from side (px)','offsetX',0,300)+number('Distance from top / bottom (px)','offsetY',0,300)+'</div>';
}
// Where an overlay on this canvas is seen. An output page follows its own place (see cleanTimer). In the studio the
// lower third and graphics are OBS only, and the full-screen views stand for both the TV and OBS, so their overlay
// carries a "TV only" or "OBS only" tag when the timer shows in just one of them.
export function timerOnCanvas(canvas,timer){
 if(isOutput)return isObsOutput?timer.onObs:timer.onScreen;
 if(!canvas.closest('#liveStage'))return false; // the preview shows the next slide, not the screen
 if(canvas.classList.contains('lower-canvas'))return timer.onObs;
 return timer.onScreen||timer.onObs;
}
export function timerOnlyTag(timer){return timer.onScreen&&!timer.onObs?'Projector/TV only':!timer.onScreen&&timer.onObs?'OBS only':'';}
export function timerPlaces(timer){return timer.onScreen&&timer.onObs?'on the projector/TV and in OBS':timer.onScreen?'on the projector/TV only, not in OBS':timer.onObs?'in OBS only, not on the projector/TV':'on neither the projector/TV nor OBS';}
function showTimer(){
 const timer=cleanTimer(live.timer);
 $('#timerDialog').innerHTML=dialogHead('Timer','timerTitle','timer-close','Close timer')+
 '<div class="timer-live"><div class="timer-appearance-preview" title="Shown here at 60% size"><div id="timerReadout" class="timer-readout"></div></div><div><p id="timerStatus" aria-live="polite"></p><p id="timerClockNote" class="small-note status-error" hidden></p></div></div>'+
 '<div class="timer-row"><div>'+label('Mode','timerMode')+'<select id="timerMode"><option value="countdown" '+(timer.mode==='countdown'?'selected':'')+'>Countdown</option><option value="until" '+(timer.mode==='until'?'selected':'')+'>Count down to a time of day</option><option value="stopwatch" '+(timer.mode==='stopwatch'?'selected':'')+'>Stopwatch</option></select></div><div id="timerMinutesField">'+label('Duration (minutes)','timerMinutes')+input('timerMinutes',timer.durationMs/60000,'type="number" min="0.016667" max="1440" step="any"')+'</div><div id="timerUntilField">'+label('Time (this computer)','timerUntil')+input('timerUntil',timer.untilTime,'type="time"')+'</div><button class="button" data-action="timer-apply">Set new time</button></div>'+
 '<div class="timer-actions timer-transport">'+button('Start and show','timer-start','','primary')+button('Pause','timer-pause')+button('Reset','timer-reset')+button(timer.visible?'Hide overlay':'Show overlay',timer.visible?'timer-hide':'timer-show')+'</div><p class="small-note" id="timerStartNote"></p>'+
 '<div class="timer-places" role="group" aria-label="Show the timer on"><span class="label">Show on</span>'+settingRow('timerOnScreen','Projector/TV',timer.onScreen)+settingRow('timerOnObs','OBS (stream and recording)',timer.onObs)+'</div><p class="small-note">For a timer only the preacher sees, use Setup → Stage display.</p>'+
 '<div class="timer-row timer-options"><div>'+label('Warning (last seconds, 0 for none)','timerWarn')+input('timerWarn',timer.warnMs/1000,'type="number" min="0" max="3600" step="1"')+'</div><div>'+label('Position','timerPosition')+'<select id="timerPosition">'+[['top-right','Top right (clear of the words)'],['top-left','Top left'],['bottom-right','Bottom right (over the song name)'],['bottom-left','Bottom left (over the reference)']].map(([id,name])=>'<option value="'+id+'" '+(timer.position===id?'selected':'')+'>'+name+'</option>').join('')+'</select></div>'+settingRow('timerOverrun','Keep counting past zero',timer.overrun)+'</div>'+
 '<section class="timer-saved" data-saved-section hidden><h3 class="section-title">Saved graphics</h3><div data-saved-graphics="use"></div><p class="small-note">One press puts it on or takes it off. A saved countdown uses this same clock. Set these up in Graphics.</p></section>'+
 '<details class="timer-appearance"><summary>Appearance: size and colors</summary>'+timerAppearanceControls(timer)+'</details>';
 paintSavedGraphics();
 const showFields=()=>{const mode=$('#timerMode').value,until=mode==='until';$('#timerMinutesField').hidden=until;$('#timerUntilField').hidden=!until;$('#timerOverrun').closest('label').hidden=mode==='stopwatch';
  // A time-of-day timer follows the clock: it cannot pause, and saving a time starts it counting.
  const pause=$('#timerDialog [data-action=timer-pause]');if(pause)pause.hidden=until;
  $('#timerStartNote').textContent=until?'Follows the clock, so it cannot be paused.':'Hide overlay takes it off the screen without stopping it.';
  $('#timerDialog [data-action=timer-apply]').title=until?'Counts down to the new time straight away':'Resets the timer to this mode and duration without starting it';};
 $('#timerMode').addEventListener('change',showFields);showFields();
 for(const id of ['timerOnScreen','timerOnObs','timerPosition'])$('#'+id).addEventListener('change',()=>handleTimerAction('timer-places'));
 for(const id of ['timerWarn','timerOverrun',...Object.values(timerAppearanceFields)])$('#'+id)?.addEventListener('change',()=>handleTimerAction('timer-look'));
 for(const id of Object.values(timerAppearanceFields))$('#'+id).addEventListener('input',paintTimers);
 if(!$('#timerDialog').open)$('#timerDialog').showModal();paintTimers();paintClockNote();checkClock();
}
export function clockNote(){
 const off=Math.round(Math.abs(clockOffset)/1000),m=Math.floor(off/60),s=off%60;
 return 'This laptop’s clock is '+[m?m+' min':'',s||!m?s+' s':''].filter(Boolean).join(' ')+(clockOffset<0?' ahead of':' behind')+' the computer running Wordlight. Timers follow that computer.';
}
export function paintClockNote(){const el=$('#timerClockNote');if(el){el.hidden=Math.abs(clockOffset)<=3000;el.textContent=el.hidden?'':clockNote();}}
// Asked again whenever the Timer opens, because a laptop's clock can be put right in the middle of a service.
async function checkClock(){
 if(!isLocal)return;
 const asked=Date.now();
 try{const s=await (await bgFetch('/api/state?only=live',{cache:'no-store'},4000)).json();if(retiredSessions.has(s.sessionId))return;noteClock(s.serverNow,asked);paintTimers();}catch{}
}
export async function handleTimerAction(action){
 if(action==='timer'){showTimer();return;}if(action==='timer-close'){$('#timerDialog').close();return;}
 const now=serverNow();let timer=cleanTimer(live.timer);
 if(action==='timer-apply'||action==='timer-start'||action==='timer-reset'){
  const duration=Number($('#timerMinutes').value),mode=$('#timerMode').value,untilTime=$('#timerUntil').value,warn=Number($('#timerWarn').value);
  if(!Number.isFinite(warn)||warn<0||warn>3600){toast('Enter a warning time from 0 to 3,600 seconds.');return;}
  const options={overrun:$('#timerOverrun').checked,warnMs:Math.round(warn*1000)};
  if(mode==='until'){
   if(!/^\d\d:\d\d$/.test(untilTime)){toast('Enter the time of day, for example 10:00.');return;}
   if(mode!==timer.mode||untilTime!==timer.untilTime)timer={...timer,mode,untilTime,targetAt:nextOccurrence(untilTime,now)};
  }else{
   if(!Number.isFinite(duration)||duration<1/60||duration>1440){toast('Enter a duration from 1 second to 1,440 minutes.');return;}
   const durationMs=Math.round(duration*60000);
   if(mode!==timer.mode||durationMs!==timer.durationMs)timer=changeTimer({...timer,mode,durationMs,...options},'reset',now);
  }
  timer=cleanTimer({...timer,...options,...timerFormAppearance(),position:$('#timerPosition').value,onScreen:$('#timerOnScreen').checked,onObs:$('#timerOnObs').checked});
  // Start uses what is in the boxes, so a duration typed and then Start gives that duration.
  if(action==='timer-apply')timer=changeTimer(timer,'reset',now); // the button says it resets, so it always does
  if(action==='timer-start')timer=cleanTimer({...changeTimer(timer,'start',now),visible:true});
  if(action==='timer-reset')timer=changeTimer(timer,'reset',now);
 }else if(action==='timer-look'){
  const warn=Number($('#timerWarn').value);if(!Number.isFinite(warn)||warn<0||warn>3600)return;
  timer=cleanTimer({...timer,overrun:$('#timerOverrun').checked,warnMs:Math.round(warn*1000),...timerFormAppearance()});
 }else if(action==='timer-places'){
  const onScreen=$('#timerOnScreen').checked,onObs=$('#timerOnObs').checked;
  if(!onScreen&&!onObs){$('#timerOnScreen').checked=timer.onScreen;$('#timerOnObs').checked=timer.onObs;toast(timer.visible?'Keep one place ticked. To take the timer off everywhere, use Hide overlay'+(cleanGraphics(live.graphics).timer.visible?' and Graphics > Hide timer.':'.'):'Keep at least one place ticked.');return;}
  timer=cleanTimer({...timer,onScreen,onObs,position:$('#timerPosition').value});
 }
 else timer=changeTimer(timer,action.slice(6),now);
 if(!await publishChange({...live,timer}))return;
 if(action==='timer-apply'){showTimer();return;}
 const toggle=$('#timerDialog [data-action=timer-show],#timerDialog [data-action=timer-hide]');
 if(action==='timer-hide'&&graphicsTimerShown(live.graphics,timer,timerValue(timer,serverNow()),'obs'))toast('The overlay is hidden. The Graphics timer is still showing in OBS: Graphics > Hide timer takes it off.',{sticky:true});
 if(toggle){const shown=cleanTimer(live.timer).visible;toggle.dataset.action=shown?'timer-hide':'timer-show';toggle.textContent=shown?'Hide overlay':'Show overlay';}
 paintTimers();if($('#graphicsDialog')?.open)renderGraphicsPanel();
}
