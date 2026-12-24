// Saved graphics: the church logo, a 20-minute countdown, the sermon title and so on, each set up once and then switched
// on and off with one press from Graphics, Timer, Quick jump or the phone. One graphic of each kind can be on at a
// time, so switching Prayer on takes the place of another picture, while the logo and the sermon title stay.
// Used by the studio and by the companion (for the phone).
import {GRAPHICS_KINDS,GRAPHICS_POSITIONS,GRAPHICS_LIMITS,cleanGraphics,graphicsTimerShown,tickerShowing} from './graphics.mjs';
import {cleanTimer,changeTimer,timerValue} from './timer.mjs';
export const MAX_SAVED_GRAPHICS=24;
export const KIND_NAMES={logo:'Logo',background:'Full-screen picture or colour',timer:'Timer',card:'Title',name:'Name and role',ticker:'Ticker'};
// Kinds whose words are typed each time, so one saved without words is kept.
const isText=kind=>kind==='card'||kind==='name'||kind==='ticker';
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
// Whether this graphic is showing now. A countdown set to leave at 0:00 counts as off once it has finished, and so
// does a ticker that has run all its passes.
export function savedIsOn(item,live,now=Date.now()){
 const g=cleanGraphics(live?.graphics);
 if(!g[item.kind].visible||g[item.kind].savedId!==item.id)return false;
 if(item.kind==='ticker')return tickerShowing(g.ticker,now);
 return item.kind!=='timer'||graphicsTimerShown(g,cleanTimer(live.timer),timerValue(live.timer,now));
}
// Whether a graphic has what it needs to show: a title, a name or a ticker needs words.
export const hasWords=item=>!isText(item.kind)||(item.kind==='ticker'?!!item.look.text.trim():!!(item.look.title.trim()||item.look.subtitle.trim()));
// The live graphics and timer with this graphic switched on or off. A saved countdown starts from its own minutes, but
// a clock that is counting, or paused on the stream, is left alone: a countdown can be edited, or move from the centre to
// a corner, without restarting.
export function switchSaved(item,live,on,now=Date.now()){
 const air=cleanGraphics(live.graphics);let timer=cleanTimer(live.timer);
 if(!on){
  // Another graphic took its place since the button was drawn, so there is nothing of this one to take off.
  if(air[item.kind].visible&&air[item.kind].savedId!==item.id)return {timer,graphics:air};
  return {timer,graphics:{...air,[item.kind]:{...air[item.kind],visible:false,savedId:''}}};
 }
 // A ticker switched on starts scrolling from the right edge now, even if it was already on.
 const graphics=cleanGraphics({...air,[item.kind]:{...item.look,visible:true,savedId:item.id,...(item.kind==='ticker'?{startedAt:now}:{})}});
 if(!graphics[item.kind].visible)throw new Error(isText(item.kind)?'Type the words for “'+item.name+'” first.':'Choose the image for “'+item.name+'” first.');
 if(item.kind==='timer'&&item.look.minutes){
  const unfinished=timer.mode==='stopwatch'||timer.overrun||timerValue(timer,now)>0,onStream=air.timer.visible&&!!air.timer.savedId;
  if(!savedIsOn(item,live,now)&&!(unfinished&&(timer.running||onStream)))timer=changeTimer(changeTimer({...timer,mode:'countdown',durationMs:item.look.minutes*60000,overrun:false},'reset',now),'start',now);
 }
 return {timer,graphics};
}
const detail=item=>item.kind==='timer'?(item.look.minutes?item.look.minutes+' min':'The running timer'):item.kind==='background'?'Full screen':item.kind==='ticker'?'Ticker · '+tickerRuns(item.look.passes):KIND_NAMES[item.kind];
export const tickerRuns=passes=>!passes?'until switched off':passes===1?'once':passes===2?'twice':passes+' times';
export const positionName=position=>(position.charAt(0).toUpperCase()+position.slice(1)).replace('-',' ');
// The list itself. Whether each one is on, its words, its position and its places are painted separately (paintSavedStates).
export function savedGraphicsMarkup(items,{edit=false,assetUrl=id=>'/api/assets/'+id}={}){
 return items.map(item=>{
  const l=item.look,picture=item.kind==='logo'||item.kind==='background'&&l.kind==='image';
  const sample=picture?'<img alt="" src="'+esc(assetUrl(l.assetId))+'">':item.kind==='background'?'<i style="background:'+l.color+'"></i>':'<b aria-hidden="true">'+(item.kind==='timer'?'0:00':'Aa')+'</b>';
  const field=(key,placeholder,max)=>'<input class="input" data-saved-text="'+key+'" maxlength="'+max+'" placeholder="'+placeholder+'" aria-label="'+esc(item.name)+': '+placeholder+'">';
  return '<div class="saved-graphic" data-saved-id="'+esc(item.id)+'"><button class="saved-switch" type="button" data-action="graphics-saved" aria-pressed="false"><span class="saved-sample">'+sample+'</span><span class="saved-name"><strong>'+esc(item.name)+'</strong><small>'+esc(detail(item))+'</small></span><span class="saved-state">Off</span></button>'+
   (isText(item.kind)?'<div class="saved-words">'+(item.kind==='ticker'?field('text','Words that scroll',GRAPHICS_LIMITS.tickerLength):item.kind==='name'?field('title','Name',120)+field('subtitle','Role or second line',160):field('title','Title',120)+field('subtitle','Second line (optional)',160))+'</div>':'')+
   '<div class="saved-place">'+(item.kind==='background'?'':'<select data-saved-set="position" aria-label="'+esc(item.name)+': position">'+(item.kind==='ticker'?['bottom','top']:GRAPHICS_POSITIONS).map(p=>'<option value="'+p+'">'+positionName(p)+'</option>').join('')+'</select>')+
    '<label><input type="checkbox" data-saved-set="onScreen"> Projector</label><label><input type="checkbox" data-saved-set="onObs"> OBS</label></div>'+
   (edit?'<div class="saved-tools"><button class="link-button" type="button" data-action="graphics-saved-edit">Edit</button><button class="link-button" type="button" data-action="graphics-saved-remove">Remove</button></div>':'')+'</div>';
 }).join('');
}
// The graphic as its tile now has it: words that may not be saved yet, its position and where it shows.
export function savedFromTile(item,tile){
 const look={...item.look};
 for(const field of tile?.querySelectorAll('[data-saved-text],[data-saved-set]')||[])look[field.dataset.savedText||field.dataset.savedSet]=field.type==='checkbox'?field.checked:field.value;
 // A corner picked by name is a fresh start: a distance left over from dragging would put it somewhere unexpected.
 if(look.position!==item.look.position&&(look.margin>300||look.marginY>300))look.margin=look.marginY=48;
 return {...item,look};
}
export function paintSavedStates(root,items,live,now=Date.now()){
 for(const el of root.querySelectorAll('[data-saved-id]')){
  const item=items.find(i=>i.id===el.dataset.savedId),on=!!item&&savedIsOn(item,live,now),button=el.querySelector('.saved-switch');
  for(const input of el.querySelectorAll('[data-saved-text]')){const words=item?.look[input.dataset.savedText]??'';if(input.dataset.words!==words){input.dataset.words=words;if(input!==document.activeElement)input.value=words;}}
  for(const field of el.querySelectorAll('[data-saved-set]')){const value=item?.look[field.dataset.savedSet];if(field.dataset.painted!==String(value)){field.dataset.painted=value;field[field.type==='checkbox'?'checked':'value']=value;}}
  el.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on));
  const state=button.querySelector('.saved-state');if(state.textContent!==(on?'On':'Off'))state.textContent=on?'On':'Off';
 }
}
