// Service log dialog for the local studio: view songs sung, scriptures shown, clip markers, timeline and
// ready-to-paste YouTube chapters for today or any past service day, plus a quick "Mark this moment" form.
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let dialog=null,hooks=null,days=[],selectedDate='',data=null,note='',loading=false;

async function call(path,body){
 const r=await fetch(path,body===undefined?{cache:'no-store',signal:AbortSignal.timeout(10000)}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 const json=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(json.error||'The companion did not accept that.');
 return json;
}

async function copyText(text,label){
 if(!text)return;
 let ok=false;
 try{await navigator.clipboard.writeText(text);ok=true;}
 catch{
  const area=document.createElement('textarea');area.value=text;area.setAttribute('readonly','');area.style.position='fixed';area.style.opacity='0';
  (dialog||document.body).append(area);area.select();
  try{ok=document.execCommand('copy');}catch{}
  area.remove();
 }
 hooks?.toast?.(ok?label+' copied.':label+' could not be copied automatically. Select and copy it below.');
}

function formatDuration(sec){
 if(!Number.isFinite(sec)||sec<=0)return '';
 const m=Math.floor(sec/60),s=sec%60;
 return m?m+'m '+(s?s+'s':''):s+'s';
}

// 2026-12-26 reads 26 Dec 2026. The API keeps the ISO date.
function formatDate(iso){
 const date=/^\d{4}-\d\d-\d\d$/.test(iso)?new Date(iso+'T00:00:00Z'):null;
 return date&&!isNaN(date)?date.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):iso;
}
// The API sends wall-clock times as 19:01:38. Show 7:01:38 PM. Stream timecodes are elapsed time, so they stay as they are.
const clock12=label=>String(label??'').replace(/^(\d\d):(\d\d:\d\d)$/,(_,h,rest)=>(h%12||12)+':'+rest+(h<12?' AM':' PM'));
const stampOf=entry=>entry?.streamTimecode||clock12(entry?.timeLabel);
// John 3:16-18 reads John 3:16–18.
const refText=text=>String(text??'').replace(/(\d+:\d+)-(?=\d)/g,'$1–');
const count=(n,word)=>n+' '+word+(n===1?'':'s');

async function refresh(date=selectedDate){
 loading=true;note='';render();
 try{
  const list=await call('/api/service-log/days');
  days=Array.isArray(list.days)?list.days:[];
  const target=date&&days.includes(date)?date:date||days[0]||'';
  const qs=target?'?date='+encodeURIComponent(target):'';
  data=await call('/api/service-log'+qs);
  selectedDate=data.date||target;
 }catch(err){note=err.message||'Could not load the service log.';}
 finally{loading=false;render();}
}

export async function markCurrentMoment(label=''){
 try{
  const r=await call('/api/service-log/mark',{label});
  const stamp=stampOf(r.entry);
  hooks?.toast?.('Moment marked'+(stamp?' at '+stamp:'')+(r.entry?.label&&r.entry.label!=='Marked moment'?' · '+r.entry.label:'')+'.');
  if(dialog?.open)await refresh(selectedDate);
  return r.entry;
 }catch(err){hooks?.toast?.(err.message||'Could not mark this moment.');return null;}
}

function render(){
 if(!dialog?.open)return;
 // Every load redraws the dialog: keep the focus, and a note being typed, where they were.
 const focused=dialog.contains(document.activeElement)&&document.activeElement!==dialog?document.activeElement:null,caret=[focused?.selectionStart,focused?.selectionEnd];
 const focusKey=focused?.id?'#'+focused.id:focused?.dataset.slog?'[data-slog="'+focused.dataset.slog+'"]':'',typed=dialog.querySelector('#slogMarkLabel')?.value||'';
 const dateOpts=[...(days.length?days:selectedDate?[selectedDate]:[])];
 if(selectedDate&&!dateOpts.includes(selectedDate))dateOpts.unshift(selectedDate);
 const yt=data?.youtubeChapters;
 dialog.innerHTML='<div class="dialog-top"><h2 id="serviceLogTitle">Service log</h2><button class="icon-button" type="button" data-slog="close" aria-label="Close service log">×</button></div>'+
  '<p class="small-note">Every song, verse, slide and marked moment that went live, by date.</p>'+
  '<div class="slog-date-row"><label class="label" for="slogDate">Service date</label><select id="slogDate" class="input">'+(dateOpts.length?dateOpts.map(d=>'<option value="'+e(d)+'"'+(d===selectedDate?' selected':'')+'>'+e(formatDate(d))+'</option>').join(''):'<option value="">Today</option>')+'</select><button class="button" type="button" data-slog="refresh">Refresh</button></div>'+
  '<div class="remote-section"><label class="label" for="slogMarkLabel">Mark this moment (for sermon clips &amp; chapters)</label>'+
  '<div class="lookup-row"><input id="slogMarkLabel" class="input" maxlength="160" placeholder="Optional note, e.g. Strong quote on grace" value="'+e(typed)+'"><button class="button primary" type="button" data-slog="mark">Mark moment</button></div></div>'+
  (note?'<p class="small-note status-error">'+e(note)+'</p>':'')+
  (loading&&!data?'<p class="small-note">Loading…</p>':!data||!data.totalEvents?'<p class="small-note">Nothing has been logged for '+e(formatDate(selectedDate)||'today')+' yet. Send a song, verse or slide to start recording.</p>':
  '<div class="slog-stats small-note">'+[count(data.songs.length,'song'),count(data.scriptures.length,'scripture'),count(data.markers.length,'marker'),data.spanMinutes?'~'+data.spanMinutes+' min span':''].filter(Boolean).map(text=>'<span>'+text+'</span>').join(' · ')+'</div>'+
  '<div class="remote-actions"><button class="button'+(yt?.valid?' primary':'')+'" type="button" data-slog="copy-yt"'+(yt?.text?'':' disabled')+'>Copy YouTube chapters</button><button class="button" type="button" data-slog="copy-summary">Copy full summary</button></div>'+
  (yt?.text?'<div class="remote-section"><h3 class="section-title">YouTube chapters'+(yt.usedStreamClock?' · synced to OBS stream':' · from first live item')+'</h3>'+(yt.note?'<p class="small-note slog-note">'+e(yt.note)+'</p>':'')+(yt.valid?'':'<p class="small-note slog-note">'+e(yt.reason)+'</p>')+'<pre class="diag-report">'+e(yt.text)+'</pre></div>':yt?.reason?'<p class="small-note slog-note">YouTube chapters: '+e(yt.reason)+'</p>':'')+
  (data.markers.length?'<div class="remote-section"><h3 class="section-title">Marked moments ('+data.markers.length+')</h3><ul class="slog-list">'+data.markers.map(m=>'<li><code>'+e(stampOf(m))+'</code> <strong>'+e(m.label)+'</strong>'+(m.liveTitle?' <span class="small-note">· '+e(refText(m.liveTitle))+'</span>':'')+'</li>').join('')+'</ul></div>':'')+
  (data.songs.length?'<div class="remote-section"><h3 class="section-title">Songs sung ('+data.songs.length+')</h3><ul class="slog-list">'+data.songs.map(s=>'<li><code>'+e(stampOf(s))+'</code> <strong>'+e(s.title)+'</strong>'+(s.times>1?' <span class="small-note">(×'+s.times+')</span>':'')+'</li>').join('')+'</ul></div>':'')+
  (data.scriptures.length?'<div class="remote-section"><h3 class="section-title">Scriptures shown ('+data.scriptures.length+')</h3><ul class="slog-list">'+data.scriptures.map(v=>'<li><code>'+e(stampOf(v))+'</code> <strong>'+e(refText(v.reference))+'</strong>'+(v.translation?' <span class="small-note">'+e(v.translation+(v.secondTranslation?' · '+v.secondTranslation:''))+'</span>':'')+'</li>').join('')+'</ul></div>':'')+
  (data.timeline.length?'<details class="diag-details"><summary>Full service timeline ('+(data.timeline.length===1?'1 item':data.timeline.length+' items')+')</summary><ul class="slog-list">'+data.timeline.map(t=>'<li><code>'+e(stampOf(t))+'</code> <span class="slog-kind">'+e(t.kind)+'</span> '+e(refText(t.label))+(t.durationSec?' <span class="small-note">('+e(formatDuration(t.durationSec))+')</span>':'')+'</li>').join('')+'</ul></details>':''));
 const again=focusKey&&dialog.querySelector(focusKey);
 if(again){again.focus();if(typeof caret[0]==='number')again.setSelectionRange(caret[0],caret[1]);}
 if(focused&&!dialog.contains(document.activeElement))dialog.querySelector('#slogDate').focus();
}

export function setupServiceLog(studioHooks){hooks=studioHooks;}

export function openServiceLog(){
 dialog=document.getElementById('serviceLogDialog');if(!dialog)return;
 if(!dialog.dataset.ready){
  dialog.dataset.ready='1';
  dialog.addEventListener('click',async ev=>{
   const a=ev.target.closest('[data-slog]')?.dataset.slog;if(!a)return;
   if(a==='close')dialog.close();
   else if(a==='refresh')refresh(selectedDate);
   else if(a==='mark'){const input=dialog.querySelector('#slogMarkLabel');const val=input?.value||'';if(input)input.value='';await markCurrentMoment(val);}
   else if(a==='copy-yt')copyText(data?.youtubeChapters?.text||'','YouTube chapters');
   else if(a==='copy-summary')copyText(data?.plainSummary||'','Service summary');
  });
  dialog.addEventListener('change',ev=>{if(ev.target.id==='slogDate')refresh(ev.target.value);});
  dialog.addEventListener('keydown',async ev=>{
   if(ev.key==='Enter'&&ev.target.id==='slogMarkLabel'){ev.preventDefault();const val=ev.target.value;ev.target.value='';await markCurrentMoment(val);}
  });
 }
 const opening=!dialog.open,label=dialog.querySelector('#slogMarkLabel');
 if(opening){if(label)label.value='';dialog.showModal();}
 refresh('');
 // On the service date, not on the close button.
 if(opening)dialog.querySelector('#slogDate').focus();
}
