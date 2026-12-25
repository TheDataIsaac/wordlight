// Graphics: logo, timer, holding background, a title, a name and a ticker on a transparent 1920 x 1080 canvas. Each one chooses
// where it shows: in OBS (?view=graphics, above cameras and video), on the projector over the slides, or both. Settings travel with the live state like the timer, but
// slide blanking does not hide them. Images are stored once by the companion and referenced by id (never copied into
// shows or slides). Only the timer text changes each second; the markup is rebuilt only when settings change.
export const GRAPHICS_POSITIONS=['top-left','top-center','top-right','center','bottom-left','bottom-center','bottom-right'];
// From the back to the front.
export const GRAPHICS_KINDS=['background','ticker','card','name','logo','timer'];
const ASSET_ID=/^[a-f0-9]{16}$/;
const num=(v,fallback,min,max)=>v!==''&&v!=null&&Number.isFinite(Number(v))?Math.round(Math.min(max,Math.max(min,Number(v)))):fallback;
const pick=(v,list,fallback)=>list.includes(v)?v:fallback;
const color=(v,fallback)=>/^#[0-9a-f]{6}$/i.test(v||'')?v.toLowerCase():fallback;
const asset=v=>typeof v==='string'&&ASSET_ID.test(v)?v:'';
export const GRAPHICS_LIMITS={logoSize:[40,900],timerSize:[24,400],margin:[0,1800],marginY:[0,1000],opacity:[0,100],titleLength:120,subtitleLength:160,cardSize:[40,250],minutes:[0,1440],tickerLength:300,tickerSpeed:[40,400],tickerPasses:[0,20],tickerSize:[50,200],autoHideSeconds:[0,300]};
const SAVED_ID=/^[A-Za-z0-9_-]{1,44}$/;
// Words on a box or on their own: the title and the name are the same thing with a different usual place.
function cleanWords(raw,position,what){
 const L=GRAPHICS_LIMITS,title=typeof raw?.title==='string'?raw.title:'',subtitle=typeof raw?.subtitle==='string'?raw.subtitle:'';
 if(title.length>L.titleLength||subtitle.length>L.subtitleLength)throw new Error('The '+what+' allows '+L.titleLength+' characters for the first line and '+L.subtitleLength+' for the second.');
 const margin=num(raw?.margin,80,...L.margin);
 return {visible:raw?.visible===true&&!!(title.trim()||subtitle.trim()),title,subtitle,position:pick(raw?.position,GRAPHICS_POSITIONS,position),margin,marginY:num(raw?.marginY,margin,...L.marginY),box:raw?.box!==false,color:color(raw?.color,'#0b1520'),size:num(raw?.size,100,...L.cardSize),autoHideSeconds:num(raw?.autoHideSeconds,0,...L.autoHideSeconds)};
}
// The ticker: one line of words that scrolls along the bottom (or the top) in a band, like a news crawl. It starts at
// startedAt (the companion's clock), runs `passes` times and then goes away by itself; 0 passes runs until switched off.
// The OBS companion draws the same band natively, so the sizes here are the ones it uses.
function cleanTicker(raw){
 const L=GRAPHICS_LIMITS,text=typeof raw?.text==='string'?raw.text.replace(/[\r\n\t]+/g,' '):'';
 if(text.length>L.tickerLength)throw new Error('The ticker allows '+L.tickerLength+' characters.');
 return {visible:raw?.visible===true&&!!text.trim(),text,speed:num(raw?.speed,120,...L.tickerSpeed),passes:num(raw?.passes,3,...L.tickerPasses),size:num(raw?.size,100,...L.tickerSize),color:color(raw?.color,'#0b1520'),position:raw?.position==='top'?'top':'bottom',startedAt:num(raw?.startedAt,0,0,8.64e15)};
}
export const tickerFont=t=>Math.round(44*t.size/100);
export const tickerBand=t=>Math.round(tickerFont(t)*1.9);
// When the ticker finishes its passes, as near as can be known without drawing it: each screen measures its own words
// and stops by itself, so this only says when to show it as off and when to let things under it back down.
export function tickerEndsAt(t){
 if(!t.passes)return Infinity;
 const wide=t.text.trim().length*tickerFont(t)*0.5;
 return t.startedAt+Math.ceil(t.passes*(1920+wide)/t.speed*1000);
}
export const tickerShowing=(t,now=Date.now())=>!!t?.visible&&now<tickerEndsAt(t);
// One margin still sets both sides, as it did before they could differ.
const margins=raw=>{const L=GRAPHICS_LIMITS,margin=num(raw.margin,48,...L.margin);return {margin,marginY:num(raw.marginY,margin,...L.marginY)};};
export function cleanGraphics(raw={}){
 const L=GRAPHICS_LIMITS,logo=raw?.logo||{},timer=raw?.timer||{},bg=raw?.background||{};
 const g={
  logo:{visible:logo.visible===true&&!!asset(logo.assetId),assetId:asset(logo.assetId),position:pick(logo.position,GRAPHICS_POSITIONS,'top-right'),size:num(logo.size,220,...L.logoSize),...margins(logo),opacity:num(logo.opacity,100,...L.opacity)},
  // size is the graphics timer's text size; it scales the shared timer look for this output only.
  timer:{visible:timer.visible===true,position:pick(timer.position,GRAPHICS_POSITIONS,'top-left'),hideAtZero:timer.hideAtZero===true,...margins(timer),size:num(timer.size,64,...L.timerSize),minutes:num(timer.minutes,0,...L.minutes)},
  // The holding background is off unless chosen, so a camera underneath is never covered by default.
  background:{visible:bg.visible===true,kind:bg.kind==='image'&&asset(bg.assetId)?'image':'color',color:color(bg.color,'#000000'),assetId:asset(bg.assetId)},
  card:cleanWords(raw?.card,'bottom-left','title card'),name:cleanWords(raw?.name,'bottom-left','name'),ticker:cleanTicker(raw?.ticker)
 };
 // Which saved graphic each one came from (see saved-graphics.mjs); empty when it was set up and shown by hand.
 for(const kind of GRAPHICS_KINDS){
  const item=raw?.[kind],onScreen=item?.onScreen===true;
  g[kind].savedId=SAVED_ID.test(item?.savedId||'')?item.savedId:'';
  // In OBS unless the projector was chosen instead; never in neither place.
  g[kind].onScreen=onScreen;g[kind].onObs=item?.onObs!==false||!onScreen;
 }
 return g;
}
// The graphics for one place ('obs' or 'screen'), with those meant for the other place left out.
export function graphicsFor(raw,place){
 const g=cleanGraphics(raw),key=place==='screen'?'onScreen':'onObs';
 for(const kind of GRAPHICS_KINDS)if(!g[kind][key])g[kind].visible=false;
 return g;
}
// What lies over the slide on the projector. A screen that was made black stays black; a standby picture keeps them.
export function screenGraphics(live){
 const black=live.blank&&(live.blankBlack||live.slides?.length&&!live.standby?.assetId);
 return black?'':graphicsParts(graphicsFor(live.graphics,'screen'));
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Inline placement for an element at one of the positions, with a margin from the canvas edges.
// A graphic at the same edge as a running ticker keeps clear of its band: the ticker sets --ticker-top or
// --ticker-bottom on the canvas while it runs (see startTickers).
export function placement(position,margin,marginY=margin){
 const x=margin+'px',side=position.split('-')[0],y=side==='top'||side==='bottom'?'max('+marginY+'px,var(--ticker-'+side+',0px))':marginY+'px';
 return {'top-left':'top:'+y+';left:'+x,'top-right':'top:'+y+';right:'+x,'bottom-left':'bottom:'+y+';left:'+x,'bottom-right':'bottom:'+y+';right:'+x,
  center:'top:50%;left:50%;transform:translate(-50%,-50%)','bottom-center':'bottom:'+y+';left:50%;transform:translateX(-50%)','top-center':'top:'+y+';left:50%;transform:translateX(-50%)'}[position];
}
// Dark words on a light box, white words on a dark one.
const isLight=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).reduce((sum,v,i)=>sum+v*[.299,.587,.114][i],0)>150;
function wordsMarkup(kind,w){
 // Words set far in from a side still end at the edge of the screen; placed in the middle they have the full width.
 const room=w.position.endsWith('center')||1920-w.margin>=1500?'':';max-width:'+Math.max(200,1920-w.margin)+'px';
 const look=w.box?';background:'+w.color+'e0'+(isLight(w.color)?';color:#111827':''):'';
 return '<div class="graphics-card'+(w.box?'':' graphics-card-plain')+'" data-graphics-kind="'+kind+'" data-from="'+w.position.split('-')[0]+'" style="'+placement(w.position,w.margin,w.marginY)+room+';text-align:'+(w.position.endsWith('right')?'right':w.position.endsWith('center')?'center':'left')+';font-size:'+Math.round(56*w.size/100)+'px'+look+'">'+(w.title.trim()?'<div class="graphics-card-title">'+esc(w.title)+'</div>':'')+(w.subtitle.trim()?'<div class="graphics-card-subtitle">'+esc(w.subtitle)+'</div>':'')+'</div>';
}
function tickerMarkup(t){
 const look='background:'+t.color+'e0'+(isLight(t.color)?';color:#111827':'');
 return '<div class="graphics-ticker" data-graphics-kind="ticker" data-from="'+t.position+'" data-ticker-start="'+t.startedAt+'" data-ticker-speed="'+t.speed+'" data-ticker-passes="'+t.passes+'" style="'+t.position+':0;height:'+tickerBand(t)+'px;font-size:'+tickerFont(t)+'px;'+look+'"><span class="graphics-ticker-text">'+esc(t.text.trim())+'</span></div>';
}
// Sets each new ticker on the page scrolling from where it should be by now, and hides it when its passes are done.
// Safe to call after every redraw: a ticker already running is left alone. now is the companion's clock.
// A layer keeps its graphics clear of an edge only while a ticker still runs along that edge.
function clearLift(layer){
 for(const side of ['top','bottom'])if(!layer.querySelector('.graphics-ticker[data-from="'+side+'"]:not([hidden]):not(.graphics-leaving)'))layer.style.removeProperty('--ticker-'+side);
}
export function startTickers(root,now=Date.now()){
 for(const el of root.querySelectorAll('.graphics-ticker:not([data-running])')){
  const text=el.firstElementChild,layer=el.parentElement;
  // Not on view yet (a closed window or section): it is started when it can be measured.
  if(!el.offsetHeight||!text.offsetWidth)continue;
  el.dataset.running='true';
  const wide=text.offsetWidth,period=(1920+wide)/Number(el.dataset.tickerSpeed)*1000,passes=Number(el.dataset.tickerPasses);
  const elapsed=Math.max(0,now-Number(el.dataset.tickerStart));
  const done=()=>{el.hidden=true;clearLift(layer);};
  if(passes&&elapsed>=passes*period){done();continue;}
  layer.style.setProperty('--ticker-'+el.dataset.from,(el.offsetHeight+16)+'px');
  const run=text.animate?.([{transform:'translateX(1920px)'},{transform:'translateX('+(-wide)+'px)'}],{duration:period,iterations:passes||Infinity});
  if(!run)continue;
  run.currentTime=elapsed;
  run.onfinish=done;
 }
 // A ticker taken off, or moved to the other edge, leaves nothing to keep clear of there.
 const layers=[...(root.matches?.('.graphics-canvas,.screen-graphics')?[root]:[]),...root.querySelectorAll('.graphics-canvas,.screen-graphics')];
 for(const layer of layers)clearLift(layer);
}
// The lower third sits above a ticker running along the bottom of the stream.
export function liftedLowerThird(lowerThird,graphics,now=Date.now()){
 const t=graphicsFor(graphics,'obs').ticker;
 if(!lowerThird||t.position!=='bottom'||!tickerShowing(t,now))return lowerThird;
 return {...lowerThird,bottom:Math.max(Number(lowerThird.bottom??60)||0,tickerBand(t)+16)};
}
// Markup for the graphics canvas. The timer element is a placeholder whose text and visibility the shared timer loop
// updates; assetUrl maps an image id to its URL.
function graphicsParts(raw,assetUrl=id=>'/api/assets/'+id){
 const g=cleanGraphics(raw),parts=[];
 if(g.background.visible)parts.push(g.background.kind==='image'?'<img class="graphics-background" data-graphics-kind="background" alt="" src="'+esc(assetUrl(g.background.assetId))+'">':'<div class="graphics-background" data-graphics-kind="background" style="background:'+g.background.color+'"></div>');
 if(g.ticker.visible)parts.push(tickerMarkup(g.ticker));
 for(const kind of ['card','name'])if(g[kind].visible)parts.push(wordsMarkup(kind,g[kind]));
 if(g.logo.visible)parts.push('<img class="graphics-logo" data-graphics-kind="logo" alt="" src="'+esc(assetUrl(g.logo.assetId))+'" style="'+placement(g.logo.position,g.logo.margin,g.logo.marginY)+';width:'+g.logo.size+'px;opacity:'+g.logo.opacity/100+'">');
 if(g.timer.visible)parts.push('<div class="graphics-timer timer-overlay" data-graphics-kind="timer" data-from="'+g.timer.position.split('-')[0]+'" data-graphics-timer="true" style="'+placement(g.timer.position,g.timer.margin,g.timer.marginY)+'"></div>');
 return parts.join('');
}
export const graphicsMarkup=(raw,assetUrl)=>'<div class="stage-canvas graphics-canvas">'+graphicsParts(raw,assetUrl)+'</div>';
// Where something dragged to x, y on the canvas belongs: measured from the nearest edges, so a longer title or a
// bigger logo still grows away from the edge. Near the middle it snaps to the middle.
export function dropPlace(x,y,width,height){
 const cx=x+width/2,cy=y+height/2,side=Math.abs(cx-960)<=24?'center':cx<960?'left':'right';
 if(side==='center'&&Math.abs(cy-540)<=24)return {position:'center'};
 const top=cy<540;
 return {position:(top?'top-':'bottom-')+side,marginY:Math.max(0,Math.round(top?y:1080-y-height)),...(side==='center'?{}:{margin:Math.max(0,Math.round(side==='left'?x:1920-x-width))})};
}
// Whether the graphics timer shows right now: on, and not hidden because a countdown reached zero. A timer set to
// carry on past zero (overrun) keeps showing, since the time over is the point. "Show the timer on: OBS" in Timer keeps
// the room's timer off the stream; a saved timer switched on by name was asked for on the stream, so it shows anyway.
// place is 'obs', 'screen', or left out for either.
export function graphicsTimerShown(raw,timer,value,place){
 const g=cleanGraphics(raw),inObs=g.timer.onObs&&(timer?.onObs!==false||!!g.timer.savedId);
 return g.timer.visible&&(place==='obs'?inObs:place==='screen'?g.timer.onScreen:inObs||g.timer.onScreen)&&!(g.timer.hideAtZero&&timer?.mode!=='stopwatch'&&!timer?.overrun&&value===0);
}
