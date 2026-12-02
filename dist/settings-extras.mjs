// The newer Settings sections of the local studio: which display the projector opens on, quick-text presets, OBS scene
// sync over WebSocket, backups of the shows, and the pre-service checks with a problem report. app.js puts empty
// containers in the Settings dialog and calls mountSettingsExtras() each time it draws the dialog; this file fills them.
// Everything here talks only to the loopback companion.
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);
const MAX_QUICK_TEXTS=12;
// Settings is redrawn whenever any setting changes (here or from the phone), so the answers fetched last time are
// drawn again at once and only fetched again when older than this.
const STALE_MS=20000;

let hooks=null;
// Latest OBS status: from the SSE stream ({obs}) or a fetch. Shared with the studio's live OBS bar.
let obsStatus=null;
// What the operator has typed but not saved yet, kept across redraws of the dialog.
const obsForm={url:null,password:'',rules:null,enabled:null};
const quickForm={label:'',heading:'',body:''};
let obsNote='',obsBusy=false;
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
 paintProjector();paintQuickTexts();paintObs();paintBackups();paintDiagnostics();
 if(!fresh(screensAt))loadScreens();
 if(!obsStatus)loadObs();
 if(!fresh(backupsAt))loadBackups();
 if(!fresh(diagAt))loadDiagnostics();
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

// ---- Quick-text presets ----
function paintQuickTexts(){
 const box=$('quickTextsSection');if(!box)return;
 const list=hooks.settings().quickTexts||[],full=list.length>=MAX_QUICK_TEXTS;
 const preview=t=>[t.heading,t.body].filter(Boolean).join(' · ');
 box.innerHTML='<h3>Quick text</h3><p class="small-note">Shared with the phone remote for one-tap announcements.</p>'+
  (list.length?'<ul class="quick-text-list">'+list.map(t=>'<li class="quick-text-row"><div class="quick-text-words"><strong>'+e(t.label)+'</strong><span>'+e(preview(t))+'</span></div><button class="button" type="button" data-extras="qt-send" data-qt="'+e(t.id)+'">Send</button><button class="button" type="button" data-extras="qt-remove" data-qt="'+e(t.id)+'">Remove</button></li>').join('')+'</ul>':'<p class="small-note">No quick texts yet.</p>')+
  (full?'<p class="small-note">That is the most (12). Remove one to add another.</p>':
  '<div class="quick-text-add"><input class="input" id="qtLabel" maxlength="40" placeholder="Button label" aria-label="Button label" value="'+e(quickForm.label)+'"><input class="input" id="qtHeading" maxlength="120" placeholder="Heading (optional)" aria-label="Heading" value="'+e(quickForm.heading)+'"><input class="input" id="qtBody" maxlength="500" placeholder="Words on screen" aria-label="Words on screen" value="'+e(quickForm.body)+'"><button class="button" type="button" data-extras="qt-add">Add</button></div>');
 for(const [id,key] of [['qtLabel','label'],['qtHeading','heading'],['qtBody','body']])$(id)?.addEventListener('input',ev=>{quickForm[key]=ev.target.value;});
 $('qtBody')?.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();addQuickText();}});
}
function addQuickText(){
 const label=quickForm.label.trim(),heading=quickForm.heading.trim(),body=quickForm.body.trim(),list=hooks.settings().quickTexts||[];
 if(!label)return hooks.toast('Give the quick text a button label.');
 if(!heading&&!body)return hooks.toast('Type the words to show.');
 if(list.length>=MAX_QUICK_TEXTS)return hooks.toast('That is the most (12). Remove one to add another.');
 quickForm.label='';quickForm.heading='';quickForm.body='';
 hooks.changeSettings({quickTexts:[...list,{id:'qt'+Date.now().toString(36),label,heading,body}]});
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
 if(options)options.innerHTML=(s?.scenes||[]).map(n=>'<option value="'+e(n)+'"></option>').join('');
 const buttons=$('obsSceneButtons');
 if(buttons)buttons.innerHTML=s?.connected&&s.scenes?.length?'<span class="small-note">Switch scene now</span>'+sceneButtons(s):'';
 hooks?.onObsStatus?.(s);
}
// Buttons for each OBS scene, the current one marked. Used here and in the studio's live OBS bar.
export function sceneButtons(s=obsStatus){
 return (s?.scenes||[]).map(n=>'<button class="button'+(n===s.currentScene?' active':'')+'" type="button" data-obs-scene="'+e(n)+'"'+(n===s.currentScene?' aria-pressed="true"':'')+'>'+e(n)+'</button>').join('');
}
export async function switchObsScene(name){
 try{const r=await call('/api/obs/scene',{scene:name});if(obsStatus)updateObsStatus({...obsStatus,currentScene:r.currentScene});return true;}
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
   const options=$('obsSceneOptions');if(options)options.innerHTML=r.scenes.map(n=>'<option value="'+e(n)+'"></option>').join('');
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
  '<ul class="readiness-list">'+checks.map(c=>{const status=['ok','warn','info'].includes(c.status)?c.status:'info';return '<li class="readiness-row"><span class="readiness-dot '+status+'" role="img" aria-label="'+STATUS_WORD[status]+'"></span><strong>'+e(c.label)+'</strong><span>'+e(c.detail)+'</span></li>';}).join('')+'</ul>')+
  '<div class="remote-actions"><button class="button" type="button" id="copyProblemReport" data-extras="diag-copy"'+(diagData?.report?'':' disabled')+'>Copy problem report</button><button class="button" type="button" data-extras="diag-refresh">Refresh</button><span class="small-note diag-copy-note" role="status">'+e(copyNote)+'</span></div>'+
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
 const scene=ev.target.closest?.('[data-obs-scene]');
 if(scene){switchObsScene(scene.dataset.obsScene);return;}
 const t=ev.target.closest?.('[data-extras]');if(!t||!hooks)return;
 const a=t.dataset.extras;
 if(a==='screens-refresh')loadScreens();
 else if(a==='qt-add')addQuickText();
 else if(a==='qt-send'){const preset=(hooks.settings().quickTexts||[]).find(q=>q.id===t.dataset.qt);if(preset)hooks.sendQuickText(preset);}
 else if(a==='qt-remove')hooks.changeSettings({quickTexts:(hooks.settings().quickTexts||[]).filter(q=>q.id!==t.dataset.qt)});
 else if(a==='obs-test')obsAction('test');
 else if(a==='obs-save')obsAction('save');
 else if(a==='obs-clear-password')obsAction('clear');
 else if(a==='backups-refresh')loadBackups();
 else if(a==='backup-restore'){confirmName=t.dataset.backup;paintBackups();}
 else if(a==='backup-cancel'){confirmName='';paintBackups();}
 else if(a==='backup-confirm')restoreBackup(t.dataset.backup);
 else if(a==='diag-copy')copyReport();
 else if(a==='diag-refresh'){copyNote='';loadDiagnostics();}
});
