// The newer Settings sections of the local studio: which display the projector opens on, quick-text presets, OBS scene
// sync over WebSocket, a connected song catalog, backups of the shows, and the pre-service checks with a problem report. app.js puts empty
// containers in the Settings dialog and calls mountSettingsExtras() each time it draws the dialog; this file fills them.
// Everything here talks only to the loopback companion.
import {scenePanelMarkup,usableScenes,isBlockedScene,blockedSceneMessage} from './obs-scenes.mjs';
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);
const MAX_QUICK_TEXTS=12,MAX_STANDBY_PRESETS=24;
// Settings is redrawn whenever any setting changes (here or from the phone), so the answers fetched last time are
// drawn again at once and only fetched again when older than this.
const STALE_MS=20000;

let hooks=null;
// Latest OBS status: from the SSE stream ({obs}) or a fetch. Shared with the studio's live OBS bar.
let obsStatus=null;
// What the operator has typed but not saved yet, kept across redraws of the dialog.
const obsForm={url:null,password:'',rules:null,enabled:null};
const quickForm={label:'',heading:'',body:'',target:'slide'};
const standbyForm={name:'',assetId:'',obsScene:''};
let editingStandbyId='';
let obsNote='',obsBusy=false;
// Song catalog: the last status, and what has been typed but not sent yet.
const catalogForm={code:'',url:'',key:'',manual:false};
let catalogData=null,catalogAt=0,catalogNote='',catalogBusy='',catalogTurn=0;
let screensData=null,screensAt=0,screensError='';
let backupsData=null,backupsAt=0,backupsError='',confirmName='',restoring='';
let diagData=null,diagAt=0,diagError='',copyNote='';

async function call(path,body){
 const r=await fetch(path,body===undefined?{cache:'no-store',signal:AbortSignal.timeout(15000)}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(data.error||'The companion did not accept that.');
 return data;
}
const fresh=at=>Date.now()-at<STALE_MS;

export function getObsStatus(){return obsStatus;}
// From the live stream or after a change made here. The open Settings section and the live OBS bar follow it.
export function updateObsStatus(status){
 if(!status||typeof status!=='object')return;
 obsStatus=status;
 paintObsLive();
}

export function mountSettingsExtras(h){
 hooks=h;
 paintProjector();paintStandby();paintQuickTexts();paintObs();paintCatalog();paintBackups();paintDiagnostics();
 if(!fresh(screensAt))loadScreens();
 if(!obsStatus)loadObs();
 if(!fresh(catalogAt))loadCatalog();
 if(!fresh(backupsAt))loadBackups();
 if(!fresh(diagAt))loadDiagnostics();
}
export function paintStandbySection(){paintStandby();}
export function resetStandbyEdit(){editingStandbyId='';standbyForm.name='';standbyForm.assetId='';standbyForm.obsScene='';}
export function setStandbyFormAsset(asset){
 if(!asset?.id)return;
 standbyForm.assetId=asset.id;
 if(!standbyForm.name&&asset.name){
  const pretty=asset.name.replace(/^\d+[-_\s]+/,'').replace(/[-_]+(titled|clean)$/i,'').replace(/[-_]+/g,' ').trim();
  if(pretty)standbyForm.name=pretty.charAt(0).toUpperCase()+pretty.slice(1);
 }
 paintStandby();
}

// ---- Projector display ----
async function loadScreens(){
 screensAt=Date.now();
 try{screensData=await call('/api/projector/screens');screensError='';}
 catch(err){screensError=err.message;}
 paintProjector();
}
function paintProjector(){
 const box=$('projectorSection');if(!box)return;
 const chosen=hooks.settings().projectorDisplay||'',screens=screensData?.screens||[];
 const options=['<option value="">Automatic (first extra screen)</option>',...screens.map(s=>'<option value="'+e(s.id)+'"'+(s.id===chosen?' selected':'')+'>'+e(s.label)+'</option>')];
 // A display chosen earlier but not plugged in now stays chosen, so Present uses it again once it is back.
 if(chosen&&!screens.some(s=>s.id===chosen))options.push('<option value="'+e(chosen)+'" selected>Saved display (not connected)</option>');
 box.innerHTML='<div class="settings-row"><label for="setProjectorDisplay">Projector opens on</label><select id="setProjectorDisplay">'+options.join('')+'</select><button class="button" type="button" data-extras="screens-refresh">Refresh</button></div>'+
  (screensError?'<p class="small-note status-error">'+e(screensError)+'</p>':!screensData?'<p class="small-note">Looking for screens…</p>':'');
 $('setProjectorDisplay').addEventListener('change',ev=>hooks.changeSettings({projectorDisplay:ev.target.value}));
}

// ---- Standby / service-section holding screens ----
function paintStandby(){
 const box=$('standbySection');if(!box||!hooks)return;
 const list=hooks.settings().standbyPresets||[],assets=hooks.getAssets?.()||[],active=hooks.getLiveStandby?.()||{};
 const showingNow=!!hooks.isStandbyShowing?.();
 if(editingStandbyId&&!list.some(p=>p.id===editingStandbyId)){editingStandbyId='';standbyForm.name='';standbyForm.assetId='';standbyForm.obsScene='';}
 const editing=!!editingStandbyId;
 const full=!editing&&list.length>=MAX_STANDBY_PRESETS;
 const assetName=id=>assets.find(a=>a.id===id)?.name||(id?'Saved image':'No image');
 const assetOpts='<option value="">No image (OBS scene only)</option>'
  +(standbyForm.assetId&&!assets.some(a=>a.id===standbyForm.assetId)?'<option value="'+e(standbyForm.assetId)+'" selected>Selected image</option>':'')
  +assets.map(a=>'<option value="'+e(a.id)+'"'+(a.id===standbyForm.assetId?' selected':'')+'>'+e(a.name)+'</option>').join('');
 const isCurrent=p=>!!((p.id&&active.id===p.id)||(p.assetId&&active.assetId===p.assetId&&p.obsScene===active.obsScene));
 box.innerHTML='<h3>Standby screens <span class="settings-optional">holding graphics</span></h3><p class="small-note">Shown on the projector when you hide the screen (B), instead of black. Select sets the section for your next Hide; Show now puts it on screen straight away. Link an OBS scene to switch OBS automatically when Auto is on.</p>'+
  (list.length?'<ul class="standby-list">'+list.map((p,i)=>{
   const on=isCurrent(p),onAir=on&&showingNow,isEd=editingStandbyId===p.id;
   const meta=[p.assetId?assetName(p.assetId):'',p.obsScene?'OBS: '+p.obsScene:''].filter(Boolean).join(' · ');
   const thumb=p.assetId?'<img class="standby-thumb" alt="" src="/api/assets/'+e(p.assetId)+'">':'<div class="standby-thumb standby-thumb-empty" aria-hidden="true">OBS</div>';
   const useBtn=onAir?'<button class="button" type="button" disabled>Showing</button>':'<button class="button" type="button" data-extras="sb-use" data-sb="'+e(p.id)+'">'+((on||showingNow)?'Show now':'Select')+'</button>';
   return '<li class="standby-row'+(on?' active':'')+(isEd?' editing':'')+'">'+
    '<div class="standby-order"><button class="icon-button standby-move" type="button" data-extras="sb-up" data-sb="'+e(p.id)+'" aria-label="Move '+e(p.name)+' up" title="Move up"'+(i===0?' disabled':'')+'>↑</button><button class="icon-button standby-move" type="button" data-extras="sb-down" data-sb="'+e(p.id)+'" aria-label="Move '+e(p.name)+' down" title="Move down"'+(i===list.length-1?' disabled':'')+'>↓</button></div>'+
    thumb+'<div class="quick-text-words"><strong>'+e(p.name)+(on?' <span class="standby-active-tag">'+(onAir?'On screen':'Selected')+'</span>':'')+(isEd?' <span class="standby-edit-tag">Editing</span>':'')+'</strong><span>'+e(meta)+'</span></div>'+
    '<div class="standby-actions">'+useBtn+'<button class="button" type="button" data-extras="sb-edit" data-sb="'+e(p.id)+'">Edit</button><button class="button danger" type="button" data-extras="sb-remove" data-sb="'+e(p.id)+'">Remove</button></div></li>';
  }).join('')+'</ul>':'<p class="small-note">No standby screens yet. Upload section graphics (for example Praise &amp; Worship) to switch to them while searching for the next song.</p>')+
  (full?'<p class="small-note">That is the most ('+MAX_STANDBY_PRESETS+'). Remove one to add another.</p>':
  '<div class="standby-add'+(editing?' editing':'')+'"><input class="input" id="sbName" maxlength="60" placeholder="Section name" aria-label="Section name" value="'+e(standbyForm.name)+'"><div class="standby-asset-row"><select id="sbAsset" aria-label="Standby image">'+assetOpts+'</select><button class="button" type="button" data-extras="sb-upload">Upload</button></div><input class="input" id="sbObsScene" list="obsSceneOptions" maxlength="120" placeholder="OBS scene (optional)" aria-label="OBS scene (optional)" value="'+e(standbyForm.obsScene)+'"><div class="standby-form-btns"><button class="button primary" type="button" data-extras="sb-add">'+(editing?'Save':'Add')+'</button>'+(editing?'<button class="button" type="button" data-extras="sb-cancel">Cancel</button>':'')+'</div></div>');
 $('sbName')?.addEventListener('input',ev=>{standbyForm.name=ev.target.value;});
 $('sbAsset')?.addEventListener('change',ev=>{standbyForm.assetId=ev.target.value;});
 $('sbObsScene')?.addEventListener('input',ev=>{standbyForm.obsScene=ev.target.value;});
 $('sbObsScene')?.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();saveStandbyPreset();}});
}
function editStandbyPreset(id){
 const preset=(hooks.settings().standbyPresets||[]).find(p=>p.id===id);if(!preset)return;
 editingStandbyId=preset.id;
 standbyForm.name=preset.name;standbyForm.assetId=preset.assetId||'';standbyForm.obsScene=preset.obsScene||'';
 paintStandby();
 $('sbName')?.focus();
}
function cancelStandbyEdit(){
 editingStandbyId='';standbyForm.name='';standbyForm.assetId='';standbyForm.obsScene='';
 paintStandby();
}
let pendingOrder=null,workingOrder=null,lastMove=null;
async function moveStandbyPreset(id,delta){
 const base=pendingOrder||workingOrder||hooks.settings().standbyPresets||[];
 const i=base.findIndex(p=>p.id===id),to=i+delta;
 if(i<0||to<0||to>=base.length)return;
 const list=[...base];
 [list[i],list[to]]=[list[to],list[i]];
 pendingOrder=list;lastMove={id,delta};
 if(workingOrder)return;
 let ok=false;
 try{
  while(pendingOrder){
   workingOrder=pendingOrder;pendingOrder=null;
   ok=await hooks.changeSettings({standbyPresets:workingOrder});
   if(!ok){pendingOrder=null;break;}
  }
 }finally{workingOrder=null;}
 if(!ok||!lastMove)return;
 const box=$('standbySection');if(!box)return;
 const primary=lastMove.delta<0?'sb-up':'sb-down',fallback=lastMove.delta<0?'sb-down':'sb-up';
 const find=action=>[...box.querySelectorAll('[data-extras="'+action+'"]')].find(el=>el.dataset.sb===lastMove.id&&!el.disabled);
 (find(primary)||find(fallback))?.focus();
}
async function saveStandbyPreset(){
 const name=standbyForm.name.trim(),assetId=standbyForm.assetId,obsScene=standbyForm.obsScene.trim(),list=hooks.settings().standbyPresets||[];
 if(!name)return hooks.toast('Give the standby screen a section name.');
 if(!assetId&&!obsScene)return hooks.toast('Choose or upload an image, or enter an OBS scene.');
 if(isBlockedScene(obsScene))return hooks.toast(blockedSceneMessage(obsScene));
 if(editingStandbyId){
  const idx=list.findIndex(p=>p.id===editingStandbyId);
  if(idx<0){cancelStandbyEdit();return;}
  const updated={id:editingStandbyId,name,assetId,obsScene};
  const nextList=list.map((p,i)=>i===idx?updated:p);
  const active=hooks.getLiveStandby?.()||{};
  const wasActive=active.id===editingStandbyId;
  const ok=await hooks.changeSettings({standbyPresets:nextList});
  if(ok){
   editingStandbyId='';standbyForm.name='';standbyForm.assetId='';standbyForm.obsScene='';
   if(wasActive)await hooks.selectStandby?.(updated,{hideNow:false,quiet:true});
   hooks.toast('Saved '+name+'.');
   paintStandby();
  }
  return;
 }
 if(list.length>=MAX_STANDBY_PRESETS)return hooks.toast('That is the most ('+MAX_STANDBY_PRESETS+'). Remove one to add another.');
 const preset={id:'sb-'+Date.now().toString(36),name,assetId,obsScene};
 const ok=await hooks.changeSettings({standbyPresets:[...list,preset]});
 if(ok){standbyForm.name='';standbyForm.assetId='';standbyForm.obsScene='';paintStandby();}
}

// ---- Quick-text presets ----
const TARGET_LABELS={slide:'Slide',ticker:'Ticker',stage:'Stage'};
function paintQuickTexts(){
 const box=$('quickTextsSection');if(!box)return;
 const list=hooks.settings().quickTexts||[],full=list.length>=MAX_QUICK_TEXTS;
 const preview=t=>[t.heading,t.body].filter(Boolean).join(' · ');
 box.innerHTML='<h3>Quick text &amp; templates</h3><p class="small-note">Shared with the phone remote for one-tap announcements. Put blanks like <code>{plate}</code> or <code>{name}</code> inside the words to fill them in when sending.</p>'+
  (list.length?'<ul class="quick-text-list">'+list.map(t=>'<li class="quick-text-row"><div class="quick-text-words"><strong>'+e(t.label)+'</strong> <small class="settings-optional">'+e(TARGET_LABELS[t.target]||'Slide')+'</small><span>'+e(preview(t))+'</span></div><button class="button" type="button" data-extras="qt-send" data-qt="'+e(t.id)+'">Send</button><button class="button" type="button" data-extras="qt-remove" data-qt="'+e(t.id)+'">Remove</button></li>').join('')+'</ul>':'<p class="small-note">No quick texts yet.</p>')+
  (full?'<p class="small-note">That is the most (12). Remove one to add another.</p>':
  '<div class="quick-text-add"><input class="input" id="qtLabel" maxlength="40" placeholder="Button label" aria-label="Button label" value="'+e(quickForm.label)+'"><input class="input" id="qtHeading" maxlength="120" placeholder="Heading (optional)" aria-label="Heading" value="'+e(quickForm.heading)+'"><input class="input" id="qtBody" maxlength="500" placeholder="Words (e.g. Car {plate} blocking gate)" aria-label="Words on screen" value="'+e(quickForm.body)+'"><select id="qtTarget" aria-label="Send to"><option value="slide"'+(quickForm.target==='slide'?' selected':'')+'>Slide</option><option value="ticker"'+(quickForm.target==='ticker'?' selected':'')+'>Ticker</option><option value="stage"'+(quickForm.target==='stage'?' selected':'')+'>Stage</option></select><button class="button" type="button" data-extras="qt-add">Add</button></div>');
 for(const [id,key] of [['qtLabel','label'],['qtHeading','heading'],['qtBody','body']])$(id)?.addEventListener('input',ev=>{quickForm[key]=ev.target.value;});
 $('qtTarget')?.addEventListener('change',ev=>{quickForm.target=ev.target.value;});
 $('qtBody')?.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();addQuickText();}});
}
function addQuickText(){
 const label=quickForm.label.trim(),heading=quickForm.heading.trim(),body=quickForm.body.trim(),target=quickForm.target||'slide',list=hooks.settings().quickTexts||[];
 if(!label)return hooks.toast('Give the quick text a button label.');
 if(!heading&&!body)return hooks.toast('Type the words to show.');
 if(list.length>=MAX_QUICK_TEXTS)return hooks.toast('That is the most (12). Remove one to add another.');
 quickForm.label='';quickForm.heading='';quickForm.body='';quickForm.target='slide';
 hooks.changeSettings({quickTexts:[...list,{id:'qt'+Date.now().toString(36),label,heading,body,target}]});
}

// ---- OBS WebSocket scene sync ----
const RULES=[['scripture','Scripture'],['song','Songs'],['text','Text / picture'],['blank','When screen is hidden']];
async function loadObs(){
 try{obsStatus=await call('/api/obs/status');}catch(err){obsNote=err.message;}
 paintObs();hooks?.onObsStatus?.(obsStatus);
}
function obsLine(s){
 if(!s)return 'Checking…';
 if(!s.enabled)return 'Off';
 if(s.connected)return 'Connected'+(s.currentScene?' · '+s.currentScene:'');
 return s.connecting?'Connecting…':'Disconnected';
}
function paintObs(){
 const box=$('obsWsSection');if(!box)return;
 const s=obsStatus||{},rules=obsForm.rules||s.rules||{},enabled=obsForm.enabled??!!s.enabled;
 box.innerHTML='<h3>OBS scene sync <span class="settings-optional">optional</span></h3><p class="small-note">Switches OBS scenes as Wordlight changes what is on screen. Leave it off if OBS is not on this computer or the local network. Needs OBS 28 or newer (Tools › WebSocket Server Settings).</p>'+
  '<label><input type="checkbox" id="obsWsEnabled"'+(enabled?' checked':'')+'> Switch OBS scenes automatically</label>'+
  '<div class="obs-connection"><label for="obsWsUrl">Address</label><input class="input" id="obsWsUrl" maxlength="200" spellcheck="false" placeholder="ws://127.0.0.1:4455" value="'+e(obsForm.url??s.url??'')+'">'+
  '<label for="obsWsPassword">Password</label><input class="input" id="obsWsPassword" type="password" maxlength="128" autocomplete="off" placeholder="'+(s.hasPassword?'Saved · leave blank to keep':'OBS WebSocket password')+'" value="'+e(obsForm.password)+'">'+
  (s.hasPassword?'<button class="button" type="button" data-extras="obs-clear-password">Clear password</button>':'')+'</div>'+
  '<p class="obs-status-line" id="obsWsStatus" role="status"></p>'+
  '<fieldset class="obs-rules"><legend>Scene for each kind of slide (blank leaves OBS as it is)</legend>'+RULES.map(([kind,name])=>'<label for="obsRule-'+kind+'">'+name+'</label><input class="input" id="obsRule-'+kind+'" data-rule="'+kind+'" list="obsSceneOptions" maxlength="120" value="'+e(rules[kind]||'')+'">').join('')+'</fieldset>'+
  '<datalist id="obsSceneOptions"></datalist>'+
  '<div class="remote-actions"><button class="button" type="button" data-extras="obs-test"'+(obsBusy?' disabled':'')+'>Test connection</button><button class="button primary" type="button" data-extras="obs-save"'+(obsBusy?' disabled':'')+'>Save</button></div>'+
  '<div id="obsSceneButtons" class="obs-scene-buttons"></div>';
 $('obsWsEnabled').addEventListener('change',ev=>{obsForm.enabled=ev.target.checked;});
 $('obsWsUrl').addEventListener('input',ev=>{obsForm.url=ev.target.value;});
 $('obsWsPassword').addEventListener('input',ev=>{obsForm.password=ev.target.value;});
 box.querySelectorAll('[data-rule]').forEach(input=>input.addEventListener('input',()=>{obsForm.rules={...(obsForm.rules||s.rules||{}),[input.dataset.rule]:input.value};}));
 paintObsLive();
}
// The parts that follow OBS by themselves: the status line, the scene names offered and the scene buttons. Typed
// fields are left alone, so a status change never wipes what the operator is typing.
function paintObsLive(){
 const s=obsStatus;
 const line=$('obsWsStatus');
 if(line){line.textContent=obsLine(s)+(s?.lastError?' · '+s.lastError:'')+(obsNote?' · '+obsNote:'');line.dataset.state=s?.connected?'ok':s?.enabled?'warn':'off';}
 const options=$('obsSceneOptions');
 if(options)options.innerHTML=usableScenes(s?.scenes||[]).map(n=>'<option value="'+e(n)+'"></option>').join('');
 const buttons=$('obsSceneButtons');
 if(buttons)buttons.innerHTML=s?.connected&&s.scenes?.length?'<span class="small-note">Switch scene now</span>'+scenePanelMarkup(s):'';
 hooks?.onObsStatus?.(s);
}
export async function switchObsScene(name){
 try{const r=await call('/api/obs/scene',{scene:name});if(obsStatus)updateObsStatus({...obsStatus,currentScene:r.currentScene});return true;}
 catch(err){hooks?.toast?.(err.message);return false;}
}
export async function toggleObsAutoPaused(){
 const nextPaused=!obsStatus?.autoPaused;
 try{const s=await call('/api/obs/pause',{paused:nextPaused});updateObsStatus(s);hooks?.toast?.(s.autoPaused?'OBS auto-switching paused (camera safe). Manual scene buttons still work.':'OBS auto-switching resumed.');return true;}
 catch(err){hooks?.toast?.(err.message);return false;}
}
function obsChanges(){
 const s=obsStatus||{},change={enabled:$('obsWsEnabled')?.checked??!!s.enabled,url:($('obsWsUrl')?.value??s.url??'').trim(),rules:{}};
 for(const [kind] of RULES)change.rules[kind]=($('obsRule-'+kind)?.value??'').trim();
 const password=$('obsWsPassword')?.value||'';
 // A blank box keeps the saved password; Clear password removes it.
 if(password)change.password=password;
 return change;
}
async function obsAction(kind){
 if(obsBusy)return;
 obsBusy=true;obsNote=kind==='test'?'Trying OBS…':'Saving…';paintObs();
 try{
  if(kind==='test'){
   const {url,password}=obsChanges(),r=await call('/api/obs/test',password?{url,password}:{url});
   obsNote='OBS answered: '+r.scenes.length+' scene'+(r.scenes.length===1?'':'s')+(r.currentScene?', showing '+r.currentScene:'')+'.';
   // The scene names are offered in the rule boxes even before sync is switched on.
   const options=$('obsSceneOptions');if(options)options.innerHTML=usableScenes(r.scenes).map(n=>'<option value="'+e(n)+'"></option>').join('');
  }else{
   const change=kind==='clear'?{password:''}:obsChanges();
   obsStatus=await call('/api/obs/config',change);
   obsForm.url=null;obsForm.password='';obsForm.rules=null;obsForm.enabled=null;
   obsNote=kind==='clear'?'Password cleared.':'Saved.';
  }
 }catch(err){obsNote=err.message;}
 obsBusy=false;
 // The test's scene list is kept across the redraw.
 const offered=$('obsSceneOptions')?.innerHTML;paintObs();
 if(kind==='test'&&offered&&!obsStatus?.scenes?.length){const options=$('obsSceneOptions');if(options)options.innerHTML=offered;}
}

// ---- Connected song catalog ----
// The saved state is shown at once; the usage then comes from the catalog itself, if one is connected and switched on.
async function loadCatalog(){
 catalogAt=Date.now();
 // An answer that arrives after Connect, the switch or Disconnect was pressed is out of date.
 const mine=catalogTurn,show=data=>{if(mine!==catalogTurn)return;catalogData=data;catalogNote='';paintCatalog();};
 try{
  const saved=await call('/api/catalog/status');show(saved);
  if(saved.enabled)show(await call('/api/catalog/status?refresh=1'));
 }catch(err){if(mine===catalogTurn){catalogNote=err.message;paintCatalog();}}
}
function catalogUsage(l){
 const part=(used,most,what)=>Number.isFinite(used)?used+(Number.isFinite(most)?' / '+most:'')+what:'';
 return l?[part(l.usedToday,l.songsPerDay,' songs today'),part(l.usedThisMonth,l.songsPerMonth,' this month')].filter(Boolean).join(' · '):'';
}
function paintCatalog(){
 const box=$('songCatalogSection');if(!box)return;
 const s=catalogData,busy=catalogBusy?' disabled':'',note=catalogNote||(s?.configured?s.lastError:'');
 const line='<p class="small-note'+(catalogBusy?'':' status-error')+'" id="catalogNote" role="status">'+e(catalogBusy||note)+'</p>';
 const head='<h3>Song catalog <span class="settings-optional">optional</span></h3>';
 if(!s&&!note){box.innerHTML=head+'<p class="small-note">Checking…</p>';return;}
 if(!s?.configured){
  box.innerHTML=head+'<p class="small-note">Connect an invite-only remote song catalog with a code from its administrator.</p>'+
   '<div class="obs-connection"><label for="catalogCode">Connection code</label><input class="input" id="catalogCode" type="password" autocomplete="off" spellcheck="false" maxlength="2000" value="'+e(catalogForm.code)+'"><button class="button" type="button" data-extras="catalog-connect"'+busy+'>Connect</button></div>'+
   '<details id="catalogManual"'+(catalogForm.manual?' open':'')+'><summary class="small-note">Or enter server URL and key separately</summary><div class="obs-connection">'+
   '<label for="catalogUrl">Server URL</label><input class="input catalog-wide" id="catalogUrl" autocomplete="off" spellcheck="false" maxlength="500" placeholder="https://" value="'+e(catalogForm.url)+'">'+
   '<label for="catalogKey">Key</label><input class="input" id="catalogKey" type="password" autocomplete="off" spellcheck="false" maxlength="300" value="'+e(catalogForm.key)+'"><button class="button" type="button" data-extras="catalog-connect-manual"'+busy+'>Connect</button></div></details>'+line;
  for(const [id,key] of [['catalogCode','code'],['catalogUrl','url'],['catalogKey','key']]){
   $(id).addEventListener('input',ev=>{catalogForm[key]=ev.target.value;});
   $(id).addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();connectCatalog(key!=='code');}});
  }
  $('catalogManual').addEventListener('toggle',ev=>{catalogForm.manual=ev.target.open;});
  return;
 }
 const usage=catalogUsage(s.limits);
 box.innerHTML=head+'<p class="catalog-connected"><strong>'+e(s.church||'Connected')+'</strong> <span class="small-note">'+e(s.host)+'</span></p>'+(usage?'<p class="small-note" id="catalogUsage">'+e(usage)+'</p>':'')+
  '<label><input type="checkbox" id="catalogEnabled"'+(s.enabled?' checked':'')+busy+'> Search the catalog with your own songs</label>'+line+
  '<div class="remote-actions"><button class="button" type="button" data-extras="catalog-refresh"'+busy+'>Refresh status</button><button class="button" type="button" data-extras="catalog-disconnect"'+busy+'>Disconnect</button></div>';
 $('catalogEnabled').addEventListener('change',ev=>catalogAction('Saving…','/api/catalog/toggle',{enabled:ev.target.checked}));
}
// A change to the connection. The Songs tab hears about it, so its Catalog source and results follow at once.
async function catalogAction(busy,path,body){
 if(catalogBusy)return false;
 catalogTurn++;catalogBusy=busy;catalogNote='';paintCatalog();
 let done=false;
 try{catalogData=await call(path,body);catalogAt=Date.now();done=true;}catch(err){catalogNote=err.message;}
 catalogBusy='';paintCatalog();
 if(done&&body)hooks?.onCatalogChange?.(!!catalogData.enabled);
 return done;
}
async function connectCatalog(manual){
 const code=catalogForm.code.trim(),url=catalogForm.url.trim(),key=catalogForm.key.trim();
 if(manual?!url||!key:!code){catalogNote=manual?'Enter the server URL and the key.':'Paste the connection code first.';paintCatalog();return;}
 if(await catalogAction('Connecting…','/api/catalog/connect',manual?{url,key}:{code}))Object.assign(catalogForm,{code:'',url:'',key:'',manual:false});
}

// ---- Backups ----
async function loadBackups(){
 backupsAt=Date.now();
 try{backupsData=await call('/api/backups');backupsError='';}
 catch(err){backupsError=err.message;}
 paintBackups();
}
const kb=bytes=>Math.max(1,Math.round((Number(bytes)||0)/1024)).toLocaleString()+' KB';
function paintBackups(){
 const box=$('backupsSection');if(!box)return;
 const list=(backupsData?.backups||[]).slice(0,10);
 const row=b=>{
  const meta=[b.showCount!=null?b.showCount+' show'+(b.showCount===1?'':'s'):'',b.activeTitle?'“'+b.activeTitle+'”':'',kb(b.bytes)].filter(Boolean).join(' · ');
  let actions;
  if(!b.readable)actions='<button class="button" type="button" disabled>Unreadable</button>';
  else if(restoring===b.name)actions='<button class="button" type="button" disabled>Restoring…</button>';
  else if(confirmName===b.name)actions='<button class="button danger" type="button" data-extras="backup-confirm" data-backup="'+e(b.name)+'">Confirm restore</button><button class="button" type="button" data-extras="backup-cancel">Cancel</button>';
  else actions='<button class="button" type="button" data-extras="backup-restore" data-backup="'+e(b.name)+'"'+(restoring?' disabled':'')+'>Restore</button>';
  return '<li class="backup-row"><div><strong>'+e(b.timeLabel||b.name)+'</strong><span>'+e(meta)+'</span></div><div class="backup-actions">'+actions+'</div></li>';
 };
 box.innerHTML='<h3>Backups</h3><p class="small-note">Wordlight keeps copies of your shows. Restoring one first saves a backup of the shows you have now, so it can be undone.</p>'+
  (confirmName?'<p class="small-note backup-warning">Restoring replaces every show in the studio with the backup’s shows. The screen does not change.</p>':'')+
  (backupsError?'<p class="small-note status-error">'+e(backupsError)+'</p>':!backupsData?'<p class="small-note">Loading backups…</p>':list.length?'<ul class="backup-list">'+list.map(row).join('')+'</ul>':'<p class="small-note">No backups yet. One is made as you work.</p>')+
  '<div class="remote-actions"><button class="button" type="button" data-extras="backups-refresh">Refresh</button></div>';
}
async function restoreBackup(name){
 restoring=name;confirmName='';paintBackups();
 try{
  const r=await call('/api/backups/restore',{name});
  hooks.toast('Restored '+r.showCount+' show'+(r.showCount===1?'':'s')+' from the backup. Your previous shows were backed up first.');
 }catch(err){hooks.toast(err.message);}
 restoring='';await loadBackups();
}

// ---- Pre-service checks and the problem report ----
async function loadDiagnostics(){
 diagAt=Date.now();
 try{diagData=await call('/api/diagnostics');diagError='';}
 catch(err){diagError=err.message;}
 paintDiagnostics();
}
const STATUS_WORD={ok:'OK',warn:'Check',info:'Note'};
function paintDiagnostics(){
 const box=$('diagnosticsSection');if(!box)return;
 const checks=diagData?.readiness||[],open=box.querySelector('details')?.open;
 box.innerHTML='<h3>Before the service</h3>'+
  (diagError?'<p class="small-note status-error">'+e(diagError)+'</p>':!diagData?'<p class="small-note">Checking…</p>':
  '<ul class="readiness-list">'+checks.map(c=>{const status=['ok','warn','info'].includes(c.status)?c.status:'info';return '<li class="readiness-row"><span class="readiness-dot '+status+'" role="img" aria-label="'+STATUS_WORD[status]+'"></span><strong>'+e(c.label)+'</strong><span>'+e(c.detail)+'</span></li>';}).join('')+'</ul>'+
  (diagData.network?.dualWarning?'<p class="small-note status-error">Note: Both Wi-Fi and Ethernet are active. If you use NDI, turn Wi-Fi off so NDI stays steady.</p>':''))+
  '<div class="remote-actions"><button class="button" type="button" id="copyProblemReport" data-extras="diag-copy"'+(diagData?.report?'':' disabled')+'>Copy problem report</button><button class="button" type="button" data-extras="diag-refresh">Refresh</button><button class="button" type="button" data-action="service-log-open">Service log</button><span class="small-note diag-copy-note" role="status">'+e(copyNote)+'</span></div>'+
  (diagData?.report?'<details class="diag-details"'+(open?' open':'')+'><summary>View report</summary><pre class="diag-report">'+e(diagData.report)+'</pre></details>':'')+
  '<p class="small-note">The report has versions, screens and recent errors, never passwords or show contents. Send it to whoever helps you with Wordlight.</p>';
}
async function copyReport(){
 const text=diagData?.report||'';if(!text)return;
 let copied=false;
 try{await navigator.clipboard.writeText(text);copied=true;}
 catch{
  // Older browsers or a blocked clipboard: copy through a hidden text box.
  const area=document.createElement('textarea');area.value=text;area.setAttribute('readonly','');area.style.position='fixed';area.style.opacity='0';
  ($('settingsDialog')||document.body).append(area);area.select();
  try{copied=document.execCommand('copy');}catch{}
  area.remove();
 }
 copyNote=copied?'Copied. Paste it into a message.':'Could not copy. Open View report and copy the text.';
 paintDiagnostics();
 if(!copied){const details=$('diagnosticsSection')?.querySelector('details');if(details)details.open=true;}
}

// One listener for every button in these sections; the dialog is redrawn often, so buttons are never bound one by one.
document.addEventListener('click',ev=>{
 // Scene buttons here and in the studio's live OBS bar.
 const autoToggle=ev.target.closest?.('[data-obs-auto-toggle]');
 if(autoToggle){toggleObsAutoPaused();return;}
 const scene=ev.target.closest?.('[data-obs-scene]');
 if(scene){switchObsScene(scene.dataset.obsScene);return;}
 const t=ev.target.closest?.('[data-extras]');if(!t||!hooks)return;
 const a=t.dataset.extras;
 if(a==='screens-refresh')loadScreens();
 else if(a==='sb-upload')hooks.uploadStandbyImage?.();
 else if(a==='sb-add')saveStandbyPreset();
 else if(a==='sb-cancel')cancelStandbyEdit();
 else if(a==='sb-edit')editStandbyPreset(t.dataset.sb);
 else if(a==='sb-up')moveStandbyPreset(t.dataset.sb,-1);
 else if(a==='sb-down')moveStandbyPreset(t.dataset.sb,1);
 else if(a==='sb-use'){const id=t.dataset.sb,preset=(hooks.settings().standbyPresets||[]).find(p=>p.id===id);if(preset){const active=hooks.getLiveStandby?.()||{};const same=(preset.id&&active.id===preset.id)||(preset.assetId&&active.assetId===preset.assetId&&preset.obsScene===active.obsScene);Promise.resolve(hooks.selectStandby?.(preset,{hideNow:same})).then(()=>{const box=$('standbySection');if(!box)return;const btn=[...box.querySelectorAll('[data-extras="sb-use"]')].find(el=>el.dataset.sb===id&&!el.disabled)||[...box.querySelectorAll('[data-extras="sb-edit"]')].find(el=>el.dataset.sb===id);btn?.focus();});}}
 else if(a==='sb-remove'){if(editingStandbyId===t.dataset.sb)cancelStandbyEdit();hooks.changeSettings({standbyPresets:(hooks.settings().standbyPresets||[]).filter(p=>p.id!==t.dataset.sb)});}
 else if(a==='qt-add')addQuickText();
 else if(a==='qt-send'){const preset=(hooks.settings().quickTexts||[]).find(q=>q.id===t.dataset.qt);if(preset)hooks.sendQuickText(preset);}
 else if(a==='qt-remove')hooks.changeSettings({quickTexts:(hooks.settings().quickTexts||[]).filter(q=>q.id!==t.dataset.qt)});
 else if(a==='obs-test')obsAction('test');
 else if(a==='obs-save')obsAction('save');
 else if(a==='obs-clear-password')obsAction('clear');
 else if(a==='catalog-connect'||a==='catalog-connect-manual')connectCatalog(a==='catalog-connect-manual');
 else if(a==='catalog-refresh')catalogAction('Checking…','/api/catalog/status?refresh=1');
 else if(a==='catalog-disconnect')catalogAction('Disconnecting…','/api/catalog/disconnect',{});
 else if(a==='backups-refresh')loadBackups();
 else if(a==='backup-restore'){confirmName=t.dataset.backup;paintBackups();}
 else if(a==='backup-cancel'){confirmName='';paintBackups();}
 else if(a==='backup-confirm')restoreBackup(t.dataset.backup);
 else if(a==='diag-copy')copyReport();
 else if(a==='diag-refresh'){copyNote='';loadDiagnostics();}
});
// If live standby state changed while the operator was typing in a Standby field, refresh once focus leaves the form.
document.addEventListener('focusout',ev=>{
 if(hooks&&ev.target?.closest?.('#standbySection')&&ev.target.matches?.('input,select,textarea')){
  requestAnimationFrame(()=>hooks.syncStandbySection?.());
 }
});
