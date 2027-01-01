// The Graphics panel: logo, title, name, ticker and background, the saved graphics, and the pictures they use.
import {cleanTimer,changeTimer} from './timer.mjs';
import {backgroundAssetIds} from './library.mjs';
import {cleanGraphics,graphicsMarkup,dropPlace,startTickers,tickerShowing,GRAPHICS_KINDS,GRAPHICS_POSITIONS,GRAPHICS_LIMITS} from './graphics.mjs';
import {MAX_SAVED_GRAPHICS,KIND_NAMES,cleanSavedGraphics,savedIsOn,hasWords,switchSaved,savedGraphicsMarkup,savedFromTile,paintSavedStates,tickerRuns} from './saved-graphics.mjs';
import {settings} from './songs.mjs';
import {changeSettings} from './settings-panel.mjs';
import {$,e,library,live,setGraphicsAssets,graphicsAssets,setGraphicsUpload,serverNow,isLocal,toast,publishChange,button,tip,dialogHead,mountStage,bgFetch,localFetch,paintTimers,chooseFile} from './app.js';

let graphicsDraft=null,previewBackground=false;
// The saved graphic being changed in the Graphics window, the name typed for it, and whether the set-up part is open.
let savedEditing='',savedForm={kind:'logo',name:''},graphicsSetupOpen=null;
// Graphics panel. The dialog keeps its own draft of the settings. The preview shows the draft over a checkerboard
// (the holding background only when "Preview background" is ticked). Apply sends the draft's settings; each Show/Hide
// changes only that element on air and keeps every other unsent edit. Images live in the companion's store.
const graphicsEls=GRAPHICS_KINDS,wordsFields={card:'gCard',name:'gName'},graphicsIds={logo:'gLogo',timer:'gTimer',background:'gBg',ticker:'gTicker',...wordsFields};
// Reads the form into the draft without validating, so a half-typed field never blocks another action.
export function readGraphicsForm(){
 if(!$('#gLogoAsset'))return;
 const v=id=>$('#'+id)?.value,on=id=>$('#'+id)?.checked;
 graphicsDraft={
  logo:{assetId:v('gLogoAsset'),position:v('gLogoPosition'),size:v('gLogoSize'),margin:v('gLogoMargin'),marginY:v('gLogoMarginY'),opacity:v('gLogoOpacity')},
  timer:{position:v('gTimerPosition'),hideAtZero:on('gTimerHide'),margin:v('gTimerMargin'),marginY:v('gTimerMarginY'),size:v('gTimerSize'),minutes:v('gTimerMinutes')},
  background:{kind:v('gBgKind'),color:v('gBgColor'),assetId:v('gBgAsset')},
  ticker:{text:v('gTickerText'),position:v('gTickerPosition'),passes:v('gTickerPasses'),speed:v('gTickerSpeed'),size:v('gTickerSize'),color:v('gTickerColor')},
  ...Object.fromEntries(Object.entries(wordsFields).map(([kind,id])=>[kind,{title:v(id+'Title'),subtitle:v(id+'Subtitle'),position:v(id+'Position'),margin:v(id+'Margin'),marginY:v(id+'MarginY'),size:v(id+'Size'),color:v(id+'Color'),box:on(id+'Box'),autoHideSeconds:v(id+'AutoHide')}]))};
 for(const [kind,id] of Object.entries(graphicsIds)){graphicsDraft[kind].onScreen=on(id+'OnScreen');graphicsDraft[kind].onObs=on(id+'OnObs');}
 savedForm={kind:v('gSavedKind')||savedForm.kind,name:v('gSavedName')??savedForm.name};graphicsSetupOpen=$('#graphicsSetup')?.open??graphicsSetupOpen;
 previewBackground=!!on('gBgPreview');
}
// The draft's settings with on-air visibility taken from live; throws for invalid input (shown in the dialog).
// A ticker on air keeps scrolling from where it is, unless its words changed: then it starts again from the right.
// One that has run all its passes is off, so applying settings (more passes, new words) never brings it back.
export function graphicsForm(){
 const air=cleanGraphics(live.graphics),d=graphicsDraft||air,now=serverNow(),running=tickerShowing(air.ticker,now),restart=running&&d.ticker&&d.ticker.text!==air.ticker.text;
 const onAir=el=>el==='ticker'?{visible:running,savedId:running?air.ticker.savedId:'',startedAt:restart?now:air.ticker.startedAt}:{visible:air[el].visible,savedId:air[el].savedId};
 return cleanGraphics(Object.fromEntries(graphicsEls.map(el=>[el,{...d[el],...onAir(el)}])));
}
function previewGraphics(){
 const frame=$('#graphicsPreview');if(!frame)return;readGraphicsForm();let g;
 try{g=graphicsForm();$('#graphicsError').textContent='';}catch(err){$('#graphicsError').textContent=err.message;return;}
 // The ticker in the preview keeps going round, from when the window was opened, so its look can be judged.
 const shown=cleanGraphics({...g,logo:{...g.logo,visible:true},timer:{...g.timer,visible:true},card:{...g.card,visible:true},name:{...g.name,visible:true},ticker:{...g.ticker,visible:true,passes:0,startedAt:tickerPreviewStart},background:{...g.background,visible:previewBackground}});
 mountStage(frame,graphicsMarkup(shown).replace('<div class="stage-canvas graphics-canvas"','<div class="stage-canvas graphics-canvas" data-graphics-source="form"'));paintTimers(true);startTickers(frame);
}
let graphicsAssetError='',tickerPreviewStart=Date.now();
export async function loadGraphicsAssets(){
 try{const r=await localFetch('/api/assets',{cache:'no-store'}),data=await r.json();if(!r.ok)throw new Error(data.error);setGraphicsAssets(data.assets||[]);graphicsAssetError='';}
 catch(err){graphicsAssetError=err.message||'The image list could not be loaded.';}
}
export async function openGraphics(){
 if(!isLocal){$('#graphicsDialog').innerHTML=dialogHead('Graphics','graphicsTitle','graphics-close')+'<p class="hint">Graphics use images stored by the local companion. Open the local studio to set them up.</p>';$('#graphicsDialog').showModal();return;}
 graphicsDraft=cleanGraphics(live.graphics);previewBackground=false;savedEditing='';savedForm={kind:'logo',name:''};graphicsSetupOpen=null;
 await loadGraphicsAssets();renderGraphicsPanel();if(!$('#graphicsDialog').open)$('#graphicsDialog').showModal();
 // The preview's ticker can only be measured once it can be seen.
 startTickers($('#graphicsDialog'));
}
export function renderGraphicsPanel(){
 const air=cleanGraphics(live.graphics),g=graphicsDraft||air,opts=(list,value,names)=>list.map(x=>'<option value="'+x+'" '+(x===value?'selected':'')+'>'+(names?.[x]||(x.charAt(0).toUpperCase()+x.slice(1)).replace('-',' '))+'</option>').join('');
 const assetOpts=value=>'<option value="">None</option>'+(value&&!graphicsAssets.some(a=>a.id===value)?'<option value="'+value+'" selected>Current image</option>':'')+graphicsAssets.map(a=>'<option value="'+a.id+'" '+(a.id===value?'selected':'')+'>'+e(a.name)+' ('+a.width+'×'+a.height+')</option>').join('');
 const field=(name,control,cls='')=>'<label class="graphics-field '+cls+'"><span>'+name+'</span>'+control+'</label>';
 const num=(id,name,value,[min,max],cls='')=>field(name,'<input class="input" id="'+id+'" type="number" min="'+min+'" max="'+max+'" value="'+e(value)+'">',cls);
 const place=(id,name,value)=>field('Position','<select id="'+id+'" aria-label="'+name+' position">'+opts(GRAPHICS_POSITIONS,value)+'</select>');
 const check=(id,name,on)=>'<label class="graphics-check"><input id="'+id+'" type="checkbox" '+(on?'checked':'')+'> '+name+'</label>';
 // A ticker that has run all its passes is still switched on, but nothing shows, so it offers Show again.
 const shownNow=el=>el==='ticker'?tickerShowing(air.ticker,serverNow()):air[el].visible;
 const toggle=(el,name)=>{const shown=shownNow(el);return '<button class="button'+(shown?' active':'')+'" data-action="graphics-'+(shown?'hide':'show')+'" data-graphics-el="'+el+'" aria-label="'+(shown?'Hide ':'Show ')+name+' on the graphics output">'+(shown?'Hide ':'Show ')+name+'</button>';};
 const offObs=el=>el==='timer'&&air.timer.onObs&&!air.timer.savedId&&!cleanTimer(live.timer).onObs;
 const places=el=>[air[el].onScreen&&'projector',air[el].onObs&&!offObs(el)&&'OBS'].filter(Boolean).join(' and ');
 const row=(title,el,body)=>'<section class="graphics-card-panel'+(shownNow(el)?' on':'')+'"><div class="graphics-card-head"><strong>'+title+'</strong><span class="graphics-status">'+(!shownNow(el)?'Off':'LIVE'+(places(el)?' · '+places(el):''))+'</span>'+(air[el].visible&&offObs(el)?'<span class="graphics-off">Hidden from OBS by the Timer settings</span><button class="button" data-action="timer">Timer settings</button>':'')+toggle(el,title.toLowerCase())+'</div>'+body+'<div class="graphics-places"><span>Show on</span>'+check(graphicsIds[el]+'OnScreen','Projector',g[el].onScreen)+check(graphicsIds[el]+'OnObs','OBS',g[el].onObs)+'</div></section>';
 const margins=(id,item)=>num(id+'Margin','Side gap (px)',item.margin,GRAPHICS_LIMITS.margin)+num(id+'MarginY','Edge gap (px)',item.marginY,GRAPHICS_LIMITS.marginY);
 const saved=settings().savedGraphics||[],editing=saved.find(s=>s.id===savedEditing);
 const words=(title,kind,first,second)=>{const id=wordsFields[kind],w=g[kind],text=(key,name,max)=>field(name,'<input class="input" id="'+id+key+'" maxlength="'+max+'" value="'+e(w[key.toLowerCase()])+'">','half');
  return row(title,kind,'<div class="graphics-grid">'+text('Title',first,GRAPHICS_LIMITS.titleLength)+text('Subtitle',second,GRAPHICS_LIMITS.subtitleLength)+place(id+'Position',title,w.position)+num(id+'Size','Size (%)',w.size,GRAPHICS_LIMITS.cardSize)+margins(id,w)+num(id+'AutoHide','Auto-hide (s)',w.autoHideSeconds,GRAPHICS_LIMITS.autoHideSeconds)+field('Box color','<input id="'+id+'Color" type="color" value="'+w.color+'" aria-label="'+title+' box color">')+check(id+'Box','Box behind the words',w.box)+'</div>');};
 $('#graphicsDialog').innerHTML=dialogHead('Graphics','graphicsTitle','graphics-close')+
  (saved.length?'<div data-saved-graphics="edit"></div>':'')+'<details id="graphicsSetup" '+(!saved.length||graphicsSetupOpen?'open':'')+'><summary'+(saved.length?'':' hidden')+'>Set up or add a graphic</summary><div class="graphics-layout"><div class="graphics-side"><div id="graphicsPreview" class="stage-frame lower-preview graphics-preview" aria-label="Preview of these settings; the checkerboard is transparent"></div><p class="small-note">Drag anything in the picture to place it. It snaps to the middle.</p><p id="graphicsError" class="small-note status-error" aria-live="polite"></p>'+(graphicsAssetError?'<p class="small-note status-error">Images: '+e(graphicsAssetError)+'</p>':'')+
  '<div class="saved-form"><strong>'+(editing?'Change “'+e(editing.name)+'”':'Save to the list')+'</strong><select id="gSavedKind" aria-label="Which graphic to save" '+(editing?'disabled':'')+'>'+graphicsEls.map(kind=>'<option value="'+kind+'" '+(kind===savedForm.kind?'selected':'')+'>'+KIND_NAMES[kind]+'</option>').join('')+'</select><input class="input" id="gSavedName" maxlength="60" placeholder="Name, such as Church logo" aria-label="Name in the list" value="'+e(savedForm.name)+'">'+button(editing?'Save changes':'Save to list','graphics-saved-save')+(editing?button('Cancel','graphics-saved-cancel'):'')+'</div>'+
  '<div class="timer-actions"><button class="button primary" data-action="graphics-apply" title="Send these settings; elements that are on air update, nothing is shown or hidden">Apply settings</button>'+button('Open graphics window','graphics-window')+'</div><p class="small-note">Apply updates graphics that are already on. Show and Hide switch each one.</p></div><div class="graphics-cards">'+
  row('Logo','logo','<div class="graphics-grid five">'+field('Image','<select id="gLogoAsset" aria-label="Logo image">'+assetOpts(g.logo.assetId)+'</select>','wide')+button('Upload','graphics-upload-logo','upload')+place('gLogoPosition','Logo',g.logo.position)+num('gLogoSize','Width (px)',g.logo.size,GRAPHICS_LIMITS.logoSize)+margins('gLogo',g.logo)+num('gLogoOpacity','Opacity (%)',g.logo.opacity,GRAPHICS_LIMITS.opacity)+'</div>')+
  row('Timer','timer','<div class="graphics-grid">'+place('gTimerPosition','Timer',g.timer.position)+num('gTimerSize','Text size (px)',g.timer.size,GRAPHICS_LIMITS.timerSize)+margins('gTimer',g.timer)+num('gTimerMinutes','Countdown (min)',g.timer.minutes,GRAPHICS_LIMITS.minutes,savedForm.kind==='timer'?'':'only-saved')+check('gTimerHide','Hide at 0:00',g.timer.hideAtZero)+'</div><div class="graphics-clock">'+button('Start','graphics-timer-start')+button('Pause','graphics-timer-pause')+button('Reset','graphics-timer-reset')+'<span class="small-note" id="gTimerState"></span>'+tip('The same clock as the slide timer; set its duration and look in Timer. Turn off the slide timer overlay so OBS does not show it twice.')+'</div>')+
  row('Background','background','<div class="graphics-grid">'+field('Type','<select id="gBgKind" aria-label="Background type">'+opts(['color','image'],g.background.kind,{color:'Color',image:'Image'})+'</select>')+field('Color','<input id="gBgColor" type="color" value="'+g.background.color+'" aria-label="Background color">')+field('Image','<select id="gBgAsset" aria-label="Background image">'+assetOpts(g.background.assetId)+'</select>')+button('Upload','graphics-upload-background','upload')+check('gBgPreview','Show in the preview',previewBackground)+'</div><p class="small-note">A holding screen that covers everything under it. It stays off until you press Show.</p>')+
  words('Title card','card','Title','Subtitle')+words('Name','name','Name','Role or second line')+
  row('Ticker','ticker','<div class="graphics-grid">'+field('Words','<input class="input" id="gTickerText" maxlength="'+GRAPHICS_LIMITS.tickerLength+'" placeholder="Such as: You are welcome to our service" value="'+e(g.ticker.text)+'">','full')+field('Position','<select id="gTickerPosition" aria-label="Ticker position">'+opts(['bottom','top'],g.ticker.position)+'</select>')+field('Runs','<select id="gTickerPasses" aria-label="How many times it runs">'+[1,2,3,5,10,0].map(n=>'<option value="'+n+'" '+(String(n)===String(g.ticker.passes)?'selected':'')+'>'+tickerRuns(n).replace(/^./,c=>c.toUpperCase())+'</option>').join('')+'</select>')+num('gTickerSpeed','Speed (px/s)',g.ticker.speed,GRAPHICS_LIMITS.tickerSpeed)+num('gTickerSize','Size (%)',g.ticker.size,GRAPHICS_LIMITS.tickerSize)+field('Band color','<input id="gTickerColor" type="color" value="'+g.ticker.color+'" aria-label="Ticker band color">')+'</div>'+tip('Words that scroll from right to left in a band, like the news. It runs the times chosen and then goes away by itself. Titles, names and the lower third move up out of its way while it runs. A speed of 120 is easy to read. The phone can send a quick one too.'))+
  '</div></div></details><div class="graphics-foot"><button class="button" data-action="graphics-clean" title="Take images that the graphics and the shows in this studio do not use out of the image library. Their files are kept, so shows saved elsewhere still show them.">Remove unused images</button></div>';
 $('#gSavedKind').addEventListener('change',ev=>$('#gTimerMinutes').closest('.graphics-field').classList.toggle('only-saved',ev.target.value!=='timer'));
 for(const el of $('#graphicsSetup').querySelectorAll('input,select'))el.addEventListener('input',previewGraphics);
 $('#graphicsPreview').addEventListener('pointerdown',dragGraphic);
 $('#graphicsSetup').addEventListener('toggle',()=>startTickers($('#graphicsPreview')));
 paintSavedGraphics();previewGraphics();
}
// Dragging in the preview fills in the position and the two distances, so the boxes always say where it is.
function dragGraphic(ev){
 const el=ev.target.closest('[data-graphics-kind]'),id=el&&graphicsIds[el.dataset.graphicsKind];if(!id||id==='gBg'||id==='gTicker'||ev.button)return;
 ev.preventDefault();
 const frame=$('#graphicsPreview'),canvas=frame.firstElementChild.getBoundingClientRect(),box=el.getBoundingClientRect(),scale=canvas.width/1920;
 const width=box.width/scale,height=box.height/scale,held={x:ev.clientX-box.x,y:ev.clientY-box.y};
 const move=at=>{
  const x=Math.min(1920-width,Math.max(0,(at.clientX-held.x-canvas.x)/scale)),y=Math.min(1080-height,Math.max(0,(at.clientY-held.y-canvas.y)/scale)),place=dropPlace(x,y,width,height);
  for(const [field,value] of [['Position',place.position],['Margin',place.margin],['MarginY',place.marginY]])if(value!==undefined)$('#'+id+field).value=value;
  previewGraphics();
 };
 const stop=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',stop);window.removeEventListener('pointercancel',stop);};
 window.addEventListener('pointermove',move);window.addEventListener('pointerup',stop);window.addEventListener('pointercancel',stop);
}
// The saved graphics in whichever window shows them (Graphics or Timer). Drawn again only when the list itself changed.
// Typed words are saved as a button is pressed, so they must not redraw it: the press would be lost.
export function paintSavedGraphics(){
 const items=settings().savedGraphics||[];
 for(const root of document.querySelectorAll('[data-saved-graphics]')){
  const html=savedGraphicsMarkup(items,{edit:root.dataset.savedGraphics==='edit'});
  if(root.dataset.drawn!==html&&!root.contains(document.activeElement?.closest?.('input'))){root.dataset.drawn=html;root.innerHTML=html;}
  const section=root.closest('[data-saved-section]');if(section)section.hidden=!isLocal||!items.length;
 }
 paintSavedGraphicStates(true);
}
export function paintSavedGraphicStates(includeClosed=false){
 for(const root of document.querySelectorAll('[data-saved-graphics]')){
  const dlg=root.closest('dialog');if(!includeClosed&&dlg&&!dlg.open)continue;
  paintSavedStates(root,settings().savedGraphics||[],live,serverNow());
 }
}
// A saved graphic with what its tile shows now, which may not have been saved yet.
export function savedWithWords(id,root){
 const item=(settings().savedGraphics||[]).find(g=>g.id===id);
 return item?savedFromTile(item,root):null;
}
// One press at a time, each on top of the last, so pressing two quickly does both. `on` is worked out when its turn
// comes: undefined means the other way round from now.
let savedPresses=Promise.resolve();
export function switchSavedGraphic(item,on){
 return savedPresses=savedPresses.then(async()=>{
  try{await publishChange({...live,...switchSaved(item,live,on??!savedIsOn(item,live,serverNow()),serverNow())});}catch(err){toast(err.message);}
  paintSavedGraphicStates();
 });
}
// What is typed or chosen in the list is kept for next time, and changes at once while that graphic is on.
export let savedEdits=Promise.resolve();
// Stores an image in the companion's image store and returns it. Normalized in the browser first: logos up to 512 px
// wide (PNG keeps transparency), everything else up to 1920 × 1080 (JPEG).
export async function storeImage(file,{logo=false}={}){
 let bitmap,canvas;
 try{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Use a PNG, JPEG or WebP image. SVG is not accepted.');
  if(file.size>20e6)throw new Error('That image file is larger than 20 MB.');
  bitmap=await createImageBitmap(file);
  if(bitmap.width>8192||bitmap.height>8192)throw new Error('That image is larger than 8192 pixels.');
  const scale=Math.min(1,logo?512/bitmap.width:Math.min(1920/bitmap.width,1080/bitmap.height));
  canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
  const blob=await new Promise(r=>canvas.toBlob(r,logo?'image/png':'image/jpeg',.9));
  const r=await localFetch('/api/assets?name='+encodeURIComponent(file.name.replace(/\.[^.]+$/,'')),{method:'POST',headers:{'Content-Type':blob.type},body:blob},120000);
  const data=await r.json();if(!r.ok)throw new Error(data.error);
  return data.asset;
 }finally{bitmap?.close();if(canvas){canvas.width=0;canvas.height=0;}}
}
export async function handleGraphicsAction(action,t){
 try{
  if(action==='graphics-open'){await openGraphics();return;}
  if(action==='graphics-close'){$('#graphicsDialog').close();return;}
  if(action==='graphics-window'){if(!window.open('./?view=graphics','wordlight-graphics','popup,width=1280,height=720'))toast('Allow pop-ups for this site to open the graphics window.');return;}
  if(action==='graphics-upload-logo'||action==='graphics-upload-background'){readGraphicsForm();setGraphicsUpload(action.endsWith('logo')?'logo':'background');chooseFile($('#graphicsFile'));return;}
  if(action==='graphics-saved'){const el=t.closest('[data-saved-id]'),item=savedWithWords(el.dataset.savedId,el);if(item)await switchSavedGraphic(item);return;}
  readGraphicsForm();
  const saved=settings().savedGraphics||[],savedId=t.closest('[data-saved-id]')?.dataset.savedId;
  if(action==='graphics-saved-edit'){
   const item=saved.find(g=>g.id===savedId);if(!item)return;
   graphicsDraft={...graphicsForm(),[item.kind]:{...item.look}};previewBackground=item.kind==='background';savedEditing=item.id;savedForm={kind:item.kind,name:item.name};graphicsSetupOpen=true;renderGraphicsPanel();$('#gSavedName').focus();$('#graphicsPreview').scrollIntoView({block:'nearest'});return;
  }
  if(action==='graphics-saved-cancel'){savedEditing='';savedForm={kind:'logo',name:''};renderGraphicsPanel();return;}
  if(action==='graphics-saved-remove'){
   const item=saved.find(g=>g.id===savedId);if(!item)return;
   if(savedIsOn(item,live,serverNow()))throw new Error('Switch “'+item.name+'” off first.');
   if(savedEditing===savedId){savedEditing='';savedForm={kind:'logo',name:''};}
   if(await changeSettings({savedGraphics:saved.filter(g=>g.id!==savedId)})){renderGraphicsPanel();toast('“'+item.name+'” removed from the list.',{action:{label:'Undo',run:async()=>{await changeSettings({savedGraphics:saved});if($('#graphicsDialog').open)renderGraphicsPanel();}}});}return;
  }
  if(action==='graphics-saved-save'){
   const editing=saved.find(g=>g.id===savedEditing),kind=editing?.kind||savedForm.kind,name=savedForm.name.trim();
   if(!name)throw new Error('Type a name for it first, such as Church logo.');
   if(!editing&&saved.length>=MAX_SAVED_GRAPHICS)throw new Error('The list holds '+MAX_SAVED_GRAPHICS+' graphics. Remove one first.');
   const item=cleanSavedGraphics([{id:editing?.id||'g-'+Date.now().toString(36),name,kind,look:graphicsForm()[kind]}])[0];
   if(!item)throw new Error('Choose an image first.');
   if(!await changeSettings({savedGraphics:editing?saved.map(g=>g.id===item.id?item:g):[...saved,item]}))throw new Error('It was not saved. Try again.');
   if(editing&&savedIsOn(item,live,serverNow()))await switchSavedGraphic(item,hasWords(item));
   savedEditing='';savedForm={kind:'logo',name:''};graphicsSetupOpen=false;renderGraphicsPanel();toast('“'+name+'” saved.');return;
  }
  if(action==='graphics-timer-start'||action==='graphics-timer-pause'||action==='graphics-timer-reset'){if(await publishChange({...live,timer:changeTimer(cleanTimer(live.timer),action.slice(15),serverNow())}))renderGraphicsPanel();return;}
  if(action==='graphics-clean'){
   const g=graphicsForm(),used=new Set([g.logo.assetId,g.background.assetId,cleanGraphics(live.graphics).logo.assetId,cleanGraphics(live.graphics).background.assetId,live.style?.backgroundAssetId,live.standby?.assetId,...(settings().standbyPresets||[]).map(p=>p.assetId),...live.slides.map(s=>s.format?.image),...backgroundAssetIds(library)].filter(Boolean));
   if(graphicsAssetError)throw new Error('The image list could not be loaded, so nothing was removed.');
   let removed=0;for(const a of graphicsAssets)if(!used.has(a.id)){const r=await bgFetch('/api/assets/'+a.id,{method:'DELETE'},10000);if(r.ok)removed++;}
   await loadGraphicsAssets();renderGraphicsPanel();toast(removed+' unused image'+(removed===1?'':'s')+' removed from the image library.');return;
  }
  if(action==='graphics-apply'){if(await publishChange({...live,graphics:graphicsForm()})){renderGraphicsPanel();toast('Graphics settings applied.');}return;}
  if(action==='graphics-show'||action==='graphics-hide'){
   const el=t.dataset.graphicsEl;if(!graphicsEls.includes(el))return;
   const air=cleanGraphics(live.graphics);
   // Hide changes only visibility, so unsent or invalid edits elsewhere never block it.
   if(action==='graphics-hide'){if(await publishChange({...live,graphics:{...air,[el]:{...air[el],visible:false,savedId:''}}}))renderGraphicsPanel();return;}
   // A ticker shown starts from the right edge now.
   const one=cleanGraphics({...air,[el]:{...(graphicsDraft?.[el]||air[el]),visible:true,savedId:'',...(el==='ticker'?{startedAt:serverNow()}:{})}});
   if(!one[el].visible)throw new Error(el==='logo'?'Choose a logo image first.':wordsFields[el]||el==='ticker'?'Type the words first.':el==='background'&&one.background.kind==='image'?'Choose a background image first.':'This cannot be shown yet.');
   if(await publishChange({...live,graphics:one}))renderGraphicsPanel();
  }
 }catch(err){toast(err.message);}
}

// app.js and the other panels change these through here: only the module that declares a variable can assign it.
export function setSavedEdits(value){return savedEdits=value;}
export {graphicsDraft,graphicsAssetError};
