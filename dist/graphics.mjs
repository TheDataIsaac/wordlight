// Graphics output (?view=graphics): logo, timer, holding background, a title and a name on a transparent 1920 x 1080
// canvas, for an OBS Browser source above cameras and video. Settings travel with the live state like the timer, but
// slide blanking does not hide them. Images are stored once by the companion and referenced by id (never copied into
// shows or slides). Only the timer text changes each second; the markup is rebuilt only when settings change.
export const GRAPHICS_POSITIONS=['top-left','top-right','bottom-left','bottom-right','center'];
// From the back to the front.
export const GRAPHICS_KINDS=['background','card','name','logo','timer'];
export const CARD_POSITIONS=['bottom-left','bottom-center','bottom-right','top-left','top-center','top-right'];
const ASSET_ID=/^[a-f0-9]{16}$/;
const num=(v,fallback,min,max)=>v!==''&&v!=null&&Number.isFinite(Number(v))?Math.round(Math.min(max,Math.max(min,Number(v)))):fallback;
const pick=(v,list,fallback)=>list.includes(v)?v:fallback;
const color=(v,fallback)=>/^#[0-9a-f]{6}$/i.test(v||'')?v.toLowerCase():fallback;
const asset=v=>typeof v==='string'&&ASSET_ID.test(v)?v:'';
export const GRAPHICS_LIMITS={logoSize:[40,900],timerSize:[24,400],margin:[0,300],opacity:[0,100],titleLength:120,subtitleLength:160,cardSize:[40,250],minutes:[0,1440]};
const SAVED_ID=/^[A-Za-z0-9_-]{1,44}$/;
// Words on a box or on their own: the title and the name are the same thing with a different usual place.
function cleanWords(raw,position,what){
 const L=GRAPHICS_LIMITS,title=typeof raw?.title==='string'?raw.title:'',subtitle=typeof raw?.subtitle==='string'?raw.subtitle:'';
 if(title.length>L.titleLength||subtitle.length>L.subtitleLength)throw new Error('The '+what+' allows '+L.titleLength+' characters for the first line and '+L.subtitleLength+' for the second.');
 const margin=num(raw?.margin,80,...L.margin);
 return {visible:raw?.visible===true&&!!(title.trim()||subtitle.trim()),title,subtitle,position:pick(raw?.position,CARD_POSITIONS,position),margin,marginY:num(raw?.marginY,margin,...L.margin),box:raw?.box!==false,color:color(raw?.color,'#0b1520'),size:num(raw?.size,100,...L.cardSize)};
}
export function cleanGraphics(raw={}){
 const L=GRAPHICS_LIMITS,logo=raw?.logo||{},timer=raw?.timer||{},bg=raw?.background||{};
 const g={
  logo:{visible:logo.visible===true&&!!asset(logo.assetId),assetId:asset(logo.assetId),position:pick(logo.position,GRAPHICS_POSITIONS,'top-right'),size:num(logo.size,220,...L.logoSize),margin:num(logo.margin,48,...L.margin),opacity:num(logo.opacity,100,...L.opacity)},
  // size is the graphics timer's text size; it scales the shared timer look for this output only.
  timer:{visible:timer.visible===true,position:pick(timer.position,GRAPHICS_POSITIONS,'top-left'),hideAtZero:timer.hideAtZero===true,margin:num(timer.margin,48,...L.margin),size:num(timer.size,64,...L.timerSize),minutes:num(timer.minutes,0,...L.minutes)},
  // The holding background is off unless chosen, so a camera underneath is never covered by default.
  background:{visible:bg.visible===true,kind:bg.kind==='image'&&asset(bg.assetId)?'image':'color',color:color(bg.color,'#000000'),assetId:asset(bg.assetId)},
  card:cleanWords(raw?.card,'bottom-left','title card'),name:cleanWords(raw?.name,'bottom-left','name')
 };
 // Which saved graphic each one came from (see saved-graphics.mjs); empty when it was set up and shown by hand.
 for(const kind of GRAPHICS_KINDS)g[kind].savedId=SAVED_ID.test(raw?.[kind]?.savedId||'')?raw[kind].savedId:'';
 return g;
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Inline placement for an element at one of the positions, with a margin from the canvas edges.
export function placement(position,margin,marginY=margin){
 const x=margin+'px',y=marginY+'px';
 return {'top-left':'top:'+y+';left:'+x,'top-right':'top:'+y+';right:'+x,'bottom-left':'bottom:'+y+';left:'+x,'bottom-right':'bottom:'+y+';right:'+x,
  center:'top:50%;left:50%;transform:translate(-50%,-50%)','bottom-center':'bottom:'+y+';left:50%;transform:translateX(-50%)','top-center':'top:'+y+';left:50%;transform:translateX(-50%)'}[position];
}
// Dark words on a light box, white words on a dark one.
const isLight=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).reduce((sum,v,i)=>sum+v*[.299,.587,.114][i],0)>150;
function wordsMarkup(kind,w){
 const look=w.box?';background:'+w.color+'e0'+(isLight(w.color)?';color:#111827':''):'';
 return '<div class="graphics-card'+(w.box?'':' graphics-card-plain')+'" data-graphics-kind="'+kind+'" data-from="'+w.position.split('-')[0]+'" style="'+placement(w.position,w.margin,w.marginY)+';text-align:'+(w.position.endsWith('right')?'right':w.position.endsWith('center')?'center':'left')+';font-size:'+Math.round(56*w.size/100)+'px'+look+'">'+(w.title.trim()?'<div class="graphics-card-title">'+esc(w.title)+'</div>':'')+(w.subtitle.trim()?'<div class="graphics-card-subtitle">'+esc(w.subtitle)+'</div>':'')+'</div>';
}
// Markup for the graphics canvas. The timer element is a placeholder whose text and visibility the shared timer loop
// updates; assetUrl maps an image id to its URL.
export function graphicsMarkup(raw,assetUrl=id=>'/api/assets/'+id){
 const g=cleanGraphics(raw),parts=[];
 if(g.background.visible)parts.push(g.background.kind==='image'?'<img class="graphics-background" data-graphics-kind="background" alt="" src="'+esc(assetUrl(g.background.assetId))+'">':'<div class="graphics-background" data-graphics-kind="background" style="background:'+g.background.color+'"></div>');
 for(const kind of ['card','name'])if(g[kind].visible)parts.push(wordsMarkup(kind,g[kind]));
 if(g.logo.visible)parts.push('<img class="graphics-logo" data-graphics-kind="logo" alt="" src="'+esc(assetUrl(g.logo.assetId))+'" style="'+placement(g.logo.position,g.logo.margin)+';width:'+g.logo.size+'px;opacity:'+g.logo.opacity/100+'">');
 if(g.timer.visible)parts.push('<div class="graphics-timer timer-overlay" data-graphics-kind="timer" data-from="'+g.timer.position.split('-')[0]+'" data-graphics-timer="true" style="'+placement(g.timer.position,g.timer.margin)+'"></div>');
 return '<div class="stage-canvas graphics-canvas">'+parts.join('')+'</div>';
}
// Whether the graphics timer shows right now: on, and not hidden because a countdown reached zero. A timer set to
// carry on past zero (overrun) keeps showing, since the time over is the point. "Show the timer on: OBS" in Timer keeps
// the room's timer off the stream; a saved timer switched on by name was asked for on the stream, so it shows anyway.
export function graphicsTimerShown(raw,timer,value){
 const g=cleanGraphics(raw);
 return g.timer.visible&&(timer?.onObs!==false||!!g.timer.savedId)&&!(g.timer.hideAtZero&&timer?.mode!=='stopwatch'&&!timer?.overrun&&value===0);
}
