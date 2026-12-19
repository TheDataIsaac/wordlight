// Saved graphics: the church logo, a 20-minute countdown, the sermon title and so on, each set up once and then switched
// on and off with one press from Graphics, Timer, Quick jump or the phone. One graphic of each kind can be on at a
// time, so switching Prayer on takes the place of another picture, while the logo and the sermon title stay.
// Used by the studio and by the companion (for the phone).
import {GRAPHICS_KINDS,cleanGraphics,graphicsTimerShown} from './graphics.mjs';
import {cleanTimer,changeTimer,timerValue} from './timer.mjs';
export const MAX_SAVED_GRAPHICS=24;
export const KIND_NAMES={logo:'Logo',background:'Full-screen picture or colour',timer:'Timer',card:'Title',name:'Name and role'};
const isText=kind=>kind==='card'||kind==='name';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// As kept in the settings file. An entry that could never show (a logo without its image) is dropped; a title without
// words is kept, because its words are typed each week.
export function cleanSavedGraphics(list){
 const out=[],ids=new Set();
 for(const raw of Array.isArray(list)?list:[]){
  const kind=raw?.kind,name=typeof raw?.name==='string'?raw.name.trim().slice(0,60):'';
  if(out.length>=MAX_SAVED_GRAPHICS||!name||!GRAPHICS_KINDS.includes(kind))continue;
  let look;try{look=cleanGraphics({[kind]:{...raw.look,visible:true}})[kind];}catch{continue;}
  if(!look.visible&&!isText(kind))continue;
  let id=typeof raw.id==='string'?raw.id.replace(/[^A-Za-z0-9_-]/g,'').slice(0,40):'';
  if(!id||ids.has(id))id='g'+(out.length+1);
  while(ids.has(id))id+='x';
  ids.add(id);
  const {visible,savedId,...rest}=look;
  out.push({id,name,kind,look:rest});
 }
 return out;
}
// Whether this graphic is showing now. A countdown set to leave at 0:00 counts as off once it has finished.
export function savedIsOn(item,live,now=Date.now()){
 const g=cleanGraphics(live?.graphics);
 if(!g[item.kind].visible||g[item.kind].savedId!==item.id)return false;
 return item.kind!=='timer'||graphicsTimerShown(g,cleanTimer(live.timer),timerValue(live.timer,now));
}
// The live graphics and timer with this graphic switched on or off. A saved countdown starts from its own minutes, but
// a clock that is already counting is left alone, so a countdown can move from the centre to a corner without restarting.
export function switchSaved(item,live,on,now=Date.now()){
 const air=cleanGraphics(live.graphics);let timer=cleanTimer(live.timer);
 if(!on)return {timer,graphics:{...air,[item.kind]:{...air[item.kind],visible:false,savedId:''}}};
 const graphics=cleanGraphics({...air,[item.kind]:{...item.look,visible:true,savedId:item.id}});
 if(!graphics[item.kind].visible)throw new Error(isText(item.kind)?'Type the words for “'+item.name+'” first.':'Choose the image for “'+item.name+'” first.');
 if(item.kind==='timer'&&item.look.minutes){
  const counting=timer.running&&(timer.mode==='stopwatch'||timer.overrun||timerValue(timer,now)>0);
  if(!counting)timer=changeTimer(changeTimer({...timer,mode:'countdown',durationMs:item.look.minutes*60000,overrun:false},'reset',now),'start',now);
 }
 return {timer,graphics};
}
function detail(item){
 const l=item.look;
 if(item.kind==='timer')return (l.minutes?l.minutes+' min':'The running timer')+' · '+l.position.replace('-',' ');
 return item.kind==='background'?'Full screen':l.position?.replace('-',' ')||'';
}
// The list itself. Whether each one is on is painted separately (paintSavedStates), so typing is never interrupted.
export function savedGraphicsMarkup(items,{edit=false,assetUrl=id=>'/api/assets/'+id}={}){
 return items.map(item=>{
  const l=item.look,picture=item.kind==='logo'||item.kind==='background'&&l.kind==='image';
  const sample=picture?'<img alt="" src="'+esc(assetUrl(l.assetId))+'">':item.kind==='background'?'<i style="background:'+l.color+'"></i>':'<b aria-hidden="true">'+(item.kind==='timer'?'0:00':'Aa')+'</b>';
  const field=(key,placeholder,max)=>'<input class="input" data-saved-text="'+key+'" maxlength="'+max+'" value="'+esc(l[key])+'" placeholder="'+placeholder+'" aria-label="'+esc(item.name)+': '+placeholder+'">';
  return '<div class="saved-graphic" data-saved-id="'+esc(item.id)+'"><button class="saved-switch" type="button" data-action="graphics-saved" aria-pressed="false"><span class="saved-sample">'+sample+'</span><span class="saved-name"><strong>'+esc(item.name)+'</strong><small>'+esc(detail(item))+'</small></span><span class="saved-state">Off</span></button>'+
   (isText(item.kind)?'<div class="saved-words">'+(item.kind==='name'?field('title','Name',120)+field('subtitle','Role or second line',160):field('title','Title',120)+field('subtitle','Second line (optional)',160))+'</div>':'')+
   (edit?'<div class="saved-tools"><button class="link-button" type="button" data-action="graphics-saved-edit">Edit</button><button class="link-button" type="button" data-action="graphics-saved-remove">Remove</button></div>':'')+'</div>';
 }).join('');
}
export function paintSavedStates(root,items,live){
 for(const el of root.querySelectorAll('[data-saved-id]')){
  const item=items.find(i=>i.id===el.dataset.savedId),on=!!item&&savedIsOn(item,live),button=el.querySelector('.saved-switch');
  el.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on));
  const state=button.querySelector('.saved-state');if(state.textContent!==(on?'On':'Off'))state.textContent=on?'On':'Off';
 }
}
