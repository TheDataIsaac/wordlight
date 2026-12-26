// Sizes slide text for the 1920 x 1080 canvas. Every run starts again from the design sizes, so refitting
// after a font loads can make text larger as well as smaller, and the autofit flag always matches the result.
//
// Manual mode (the default) only shrinks text that would overflow, using binary search instead of linear steps.
// Fit to screen mode picks the largest size that fits inside the padded content box: short text grows and
// long text shrinks. Song lyrics keep each authored line on one line while the text stays at songLineMin px or
// larger. Repeated slides in real browser frames reuse cached fit results until fonts change.
export const FIT_LIMITS={verseMin:28,verseMax:160,scaleMin:.22,largestText:200,lowerMin:16,songLineMin:56};

// Largest value in [low, high] for which fits(value) is true, assuming smaller values fit more easily.
// Returns low when even low does not fit, so text never vanishes.
export function largestFitting(low,high,fits,steps=12,epsilon=0){
 if(fits(high))return high;
 if(!fits(low))return low;
 for(let i=0;i<steps;i++){
  if(epsilon>0&&high-low<=epsilon)break;
  const mid=(low+high)/2;
  if(fits(mid))low=mid;else high=mid;
 }
 return low;
}
// Largest integer in [low, high] for which fits(value) is true, exact to 1 px in ceil(log2(high-low)) steps.
function largestIntFitting(low,high,fits){
 low=Math.ceil(low);high=Math.floor(high);
 if(high<=low)return low;
 if(fits(high))return high;
 if(!fits(low))return low;
 while(low<high){
  const mid=(low+high+1)>>1;
  if(fits(mid))low=mid;else high=mid-1;
 }
 return low;
}
const pad=el=>Math.max(0,Number(el?.dataset?.fitPad)||0);
// Bounded LRU cache of fitted sizes for real browser DOM frames; invalidated whenever web fonts load.
const FIT_CACHE_MAX=256,fitCache=new Map();
let fontEpoch=0;
export function clearFitCache(){fitCache.clear();fontEpoch++;}
if(typeof document!=='undefined'&&document.fonts){
 document.fonts.ready?.then(clearFitCache);
 document.fonts.addEventListener?.('loadingdone',clearFitCache);
}
function isBrowserEl(el){return typeof Element!=='undefined'&&el instanceof Element;}
function cacheGet(key){
 const v=fitCache.get(key);
 if(v===undefined)return undefined;
 fitCache.delete(key);fitCache.set(key,v);
 return v;
}
function cacheSet(key,value){
 if(fitCache.has(key))fitCache.delete(key);
 fitCache.set(key,value);
 if(fitCache.size>FIT_CACHE_MAX)fitCache.delete(fitCache.keys().next().value);
}
function canvasFont(frame){return frame?.firstElementChild?.style?.getPropertyValue?.('--slide-font')||'';}
// True when an authored lyric line takes more than one visual line. Layout heights ignore the preview's transform.
function lineWraps(el,lineHeight){return el.offsetHeight>lineHeight*1.45;}
// Largest scale at which the box fits and no lyric line wraps, or undefined when the box does not fit at the
// readable floor. A line too long for one line even at the floor may wrap (balanced); the others still may not.
function songLineScale(body,high,fits){
 const lines=[...body.querySelectorAll('.song-line')];
 if(!lines.length)return undefined;
 const low=Math.min(FIT_LIMITS.songLineMin/(Number(body.dataset.baseSize)||FIT_LIMITS.songLineMin),high);
 if(!fits(low))return undefined;
 const lineHeight=()=>parseFloat(getComputedStyle(lines[0]).lineHeight)||Infinity;
 const floorHeight=lineHeight(),keep=lines.filter(el=>!lineWraps(el,floorHeight));
 const whole=s=>{if(!fits(s))return false;const h=lineHeight();return !keep.some(el=>lineWraps(el,h));};
 return Math.max(low,Math.floor(largestFitting(low,high,whole,10,0.005)*100)/100);
}
export function fitStage(frame){
 let reduced=false,fitted=false;
 const useCache=isBrowserEl(frame),fontKey=useCache?fontEpoch+'|'+canvasFont(frame):'';
 // Never measure or cache a hidden (display:none) frame, where clientWidth/Height are 0 and fits() trivially passes.
 if(useCache&&(!frame.clientWidth||!frame.clientHeight))return;
 const content=frame.querySelector('.text-slide-layout');
 if(content){
  const parts=[...content.querySelectorAll('[data-base-size]')];
  const baseSizes=parts.map(el=>Number(el.dataset.baseSize)||1);
  const setScale=scale=>{for(let i=0;i<parts.length;i++)parts[i].style.fontSize=(baseSizes[i]*scale)+'px';};
  const isFit=content.dataset.fit==='true'&&parts.length>0;
  const cacheKey=useCache?'t|'+fontKey+'|'+content.className+'|'+content.dataset.fit+'|'+content.dataset.fitPad+'|'+content.clientWidth+'x'+content.clientHeight+'|'+content.style.textAlign+'|'+content.innerHTML:'';
  const hit=cacheKey?cacheGet(cacheKey):undefined;
  let scale=1;
  if(hit!==undefined){
   scale=hit.scale;reduced=hit.reduced;fitted=hit.fitted;
  }else{
   const fits=s=>{setScale(s);return content.scrollHeight<=content.clientHeight+2&&content.scrollWidth<=content.clientWidth+2;};
   // Keep heading, subheading and body in proportion; cap the largest part at a readable maximum.
   const high=isFit?Math.max(1,FIT_LIMITS.largestText/Math.max(...baseSizes)):1;
   const songBody=content.querySelector?.('[data-song-fit]'),songScale=songBody?songLineScale(songBody,high,fits):undefined;
   if(songScale!==undefined){
    scale=songScale;fitted=isFit;reduced=!isFit&&scale<1;
   }else if(isFit){
    scale=Math.floor(largestFitting(FIT_LIMITS.scaleMin,high,fits,10,0.005)*100)/100;fitted=true;
   }else{
    if(!fits(1)){
     scale=Math.floor(largestFitting(FIT_LIMITS.scaleMin,1,fits,8,0.01)*100)/100;
     reduced=scale<1;
    }
   }
   if(cacheKey)cacheSet(cacheKey,{scale,reduced,fitted});
  }
  setScale(scale);
 }
 const verse=frame.querySelector('.verse-text');
 if(verse){
  const area=frame.querySelector('.slide-content');
  const isFit=area?.dataset.fit==='true';
  const base=Number(verse.dataset.baseSize)||parseFloat(verse.style.fontSize);
  const cacheKey=useCache?'v|'+fontKey+'|'+isFit+'|'+pad(area)+'|'+base+'|'+verse.style.fontWeight+'|'+verse.style.fontStyle+'|'+area?.clientWidth+'x'+area?.clientHeight+'|'+verse.clientWidth+'|'+verse.innerHTML:'';
  const hit=cacheKey?cacheGet(cacheKey):undefined;
  if(hit!==undefined){
   verse.style.fontSize=hit.size+'px';fitted=fitted||hit.fitted;
  }else{
   let size=base;
   if(isFit){
    // The space inside the padding of the content box is the safe area; kicker, footer and credit sit outside it.
    const inset=pad(area),available=()=>area.clientHeight-2*inset;
    const fits=s=>{verse.style.fontSize=s+'px';return verse.scrollHeight<=available()&&verse.scrollWidth<=verse.clientWidth+1;};
    size=largestIntFitting(FIT_LIMITS.verseMin,FIT_LIMITS.verseMax,fits);fitted=true;
   }else{
    const fits=s=>{verse.style.fontSize=s+'px';return verse.scrollHeight<=620&&verse.scrollWidth<=verse.clientWidth+1;};
    if(!fits(base))size=largestIntFitting(FIT_LIMITS.verseMin,base,fits);
   }
   verse.style.fontSize=size+'px';
   if(cacheKey)cacheSet(cacheKey,{size,fitted:isFit});
  }
 }
 const study=frame.querySelector('.study-area');
 if(study){
  const sizes=[['.study-label',20],['.study-word',90],['.study-original',37],['.study-meta',23],['.study-meaning',33]];
  const items=[];
  for(const [selector,base] of sizes){const item=study.querySelector(selector);if(item)items.push([item,base]);}
  const cacheKey=useCache?'s|'+fontKey+'|'+study.clientWidth+'|'+study.innerHTML:'';
  const hit=cacheKey?cacheGet(cacheKey):undefined;
  if(hit!==undefined){
   for(const [item,base] of items)item.style.fontSize=hit===1?'':(base*hit)+'px';
  }else{
   // Clearing the inline size returns each part to its stylesheet size, which is the base size.
   for(const [item] of items)item.style.fontSize='';
   let factor=1;
   if(study.scrollHeight>620||study.scrollWidth>study.clientWidth+1){
    const fits=f=>{for(const [item,base] of items)item.style.fontSize=(base*f)+'px';return study.scrollHeight<=620&&study.scrollWidth<=study.clientWidth+1;};
    factor=largestFitting(0.25,1,fits,7,0.015);
    for(const [item,base] of items)item.style.fontSize=(base*factor)+'px';
   }
   if(cacheKey)cacheSet(cacheKey,factor);
  }
 }
 const band=frame.querySelector('.lower-band');
 if(band){
  // Lower third: with Fit on, the largest size up to Text size that fits the set band height. Text that still
  // does not fit makes the band grow upward (to its safe maximum) rather than being cut off.
  const base=Number(band.dataset.baseSize)||48,height=Number(band.dataset.bandHeight)||band.clientHeight;
  const cacheKey=useCache?'l|'+fontKey+'|'+band.dataset.fit+'|'+base+'|'+height+'|'+band.clientWidth+'x'+band.clientHeight+'|'+band.style.textAlign+'|'+band.innerHTML:'';
  const hit=cacheKey?cacheGet(cacheKey):undefined;
  let size=base;
  if(hit!==undefined){
   size=hit;
  }else{
   const within=limit=>s=>{band.style.fontSize=s+'px';return band.scrollHeight<=limit()+1&&band.scrollWidth<=band.clientWidth+1;};
   if(band.dataset.fit==='true')size=largestIntFitting(FIT_LIMITS.lowerMin,base,within(()=>height));
   // In both modes, never let text run past the band's safe maximum height.
   if(!within(()=>band.clientHeight)(size))size=largestIntFitting(FIT_LIMITS.lowerMin,size,within(()=>band.clientHeight));
   if(cacheKey)cacheSet(cacheKey,size);
  }
  band.style.fontSize=size+'px';
 }
 if(content)frame.dataset.autofit=reduced?'true':'false';
 frame.dataset.fitmode=fitted?'true':'false';
}
