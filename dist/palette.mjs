// Quick jump (Ctrl+K or Cmd+K): one box to reach a Bible verse, a song, an item in this show, a quick text, an OBS
// scene or a studio action. Enter opens the highlighted result (a verse or song goes to the preview), Shift+Enter
// sends it to the screen where that makes sense. A result that changes the screen or stream on plain Enter (a quick
// text without blanks, an OBS scene, Hide screen…) carries a live badge, and the footer says what Enter does. app.js supplies the hooks that do the work.
import {parseReference} from './reference.mjs';
import {usableScenes} from './obs-scenes.mjs';
import {templateBlanks,fillTemplate} from './songs.mjs';

const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const SONG_DELAY_MS=150;
const LIMITS={item:8,standby:12,quick:12,scene:12,action:20,song:8};

const QUICK_TARGETS={slide:'Full slide',ticker:'Ticker',stage:'Stage display'};
// Studio actions from app.js that change the screen or stream the moment they run, known by title.
const LIVE_ACTION=/^(Show: |Take off: |Show screen$|Hide screen$|Show words$|Clear words|Camera only|Restore stream overlays|Blackout)/;
// The rundown calls a Presentation item Slides, so its row here does too.
const itemDetail=detail=>String(detail||'').replace(/(^|· )Presentation(?= ·|$)/,'$1Slides');
const FOOTERS={
 send:'Enter / Click sends live now · Esc close',
 change:'Enter / Click changes live now · Esc close',
 blanks:'Enter / Click fill blanks · Esc close',
 preview:'↑↓ move · Enter preview · Shift+Enter send live · Esc close',
 standby:'↑↓ move · Enter select · Shift+Enter show now · Esc close',
 open:'↑↓ move · Enter open · Esc close',
 none:'Esc close'
};
const footerFor=r=>FOOTERS[!r?'none':r.live||(r.blanks?'blanks':r.kind==='standby'?'standby':r.send?'preview':'open')];
// The words of a quick text for its row, with {plate} shown as [plate]. The saved text is not touched.
function quickPreview(q,blanks){
 const text=[q.heading,q.body].filter(Boolean).join(' · ');
 return blanks.length?fillTemplate(text,Object.fromEntries(blanks.map(name=>[name,'['+name+']']))):text;
}

let hooks=null,dialog=null,returnFocus=null;
let results=[],active=0,songHits=[],songQuery='',songRequest=0,songTimer=0;

export function setupPalette(h){
 hooks=h;dialog=document.getElementById('paletteDialog');if(!dialog||dialog.dataset.ready)return;
 dialog.dataset.ready='1';
 dialog.innerHTML='<div class="palette-search"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 21l-6-6M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0"/></svg>'+
  '<input id="paletteQuery" class="palette-input" type="text" autocomplete="off" spellcheck="false" maxlength="120" role="combobox" aria-expanded="true" aria-controls="paletteList" aria-autocomplete="list" aria-label="Quick jump" placeholder="Jump to a verse (John 3:16), song, item, quick message or action…"></div>'+
  '<ul id="paletteList" class="palette-list" role="listbox" aria-label="Results"></ul>'+
  '<p class="palette-footer">'+FOOTERS.none+'</p>';
 const input=dialog.querySelector('#paletteQuery');
 input.addEventListener('input',()=>refresh(true));
 input.addEventListener('keydown',onKey);
 const list=dialog.querySelector('#paletteList');
 let clickTimer=0,clickIdx=-1;
 list.addEventListener('click',ev=>{
  const row=ev.target.closest('[data-index]');if(!row)return;
  const idx=Number(row.dataset.index),item=results[idx];
  if(ev.shiftKey||!item?.send){clearTimeout(clickTimer);clickIdx=-1;activate(idx,ev.shiftKey);return;}
  if(clickIdx===idx&&clickTimer){clearTimeout(clickTimer);clickIdx=-1;activate(idx,true);return;}
  active=idx;paintActive(false);clickIdx=idx;
  clearTimeout(clickTimer);clickTimer=setTimeout(()=>{clickTimer=0;clickIdx=-1;activate(idx,false);},260);
 });
 list.addEventListener('mousemove',ev=>{const row=ev.target.closest('[data-index]');if(row&&Number(row.dataset.index)!==active){active=Number(row.dataset.index);paintActive(false);}});
 dialog.addEventListener('close',()=>{
  clearTimeout(songTimer);clearTimeout(clickTimer);clickIdx=-1;songRequest++;
  const back=returnFocus;returnFocus=null;
  // Back to where the operator was, unless that place is now behind another open window.
  const top=[...document.querySelectorAll('dialog[open]')].pop();
  if(back?.isConnected&&(!top||top.contains(back)))back.focus({preventScroll:true});
 });
}

export function openPalette(){
 if(!dialog)return;
 if(dialog.open){dialog.querySelector('#paletteQuery').select();return;}
 returnFocus=document.activeElement instanceof HTMLElement&&document.activeElement!==document.body?document.activeElement:null;
 const input=dialog.querySelector('#paletteQuery');input.value='';songHits=[];songQuery='';
 dialog.showModal();input.focus();refresh(false);
}
export function closePalette(){if(dialog?.open)dialog.close();}
// Ctrl+K a second time closes it again.
export function togglePalette(){if(dialog?.open)closePalette();else openPalette();}

function onKey(ev){
 if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){
  ev.preventDefault();if(!results.length)return;
  active=(active+(ev.key==='ArrowDown'?1:-1)+results.length)%results.length;paintActive(true);return;
 }
 if(ev.key==='Enter'){ev.preventDefault();ev.stopPropagation();activate(active,ev.shiftKey||ev.altKey);}
}

// Every word typed must appear somewhere in the result, in any order.
function matches(words,...fields){const text=fields.join(' ').toLowerCase();return words.every(w=>text.includes(w));}
// A typed Bible reference, only when it has a number: "Job" alone is far more likely a song or an item.
function bibleReference(query){
 if(!/\d/.test(query))return null;
 try{return parseReference(query).reference;}catch{return null;}
}

function refresh(typed){
 const query=dialog.querySelector('#paletteQuery').value.trim(),words=query.toLowerCase().split(/\s+/).filter(Boolean);
 const reference=bibleReference(query),list=[];
 if(reference)list.push({kind:'bible',group:'Bible',title:reference,detail:'Bible verse',send:true,run:sendNow=>hooks.lookupReference(reference,sendNow)});
 const add=(kind,group,rows)=>{let n=0;for(const row of rows){if(n>=LIMITS[kind])break;list.push({kind,group,...row});n++;}};
 add('item','Items in this show',(hooks.getShowItems?.()||[]).filter(i=>matches(words,i.title,i.detail,itemDetail(i.detail),'item')).map(i=>({title:i.title,detail:itemDetail(i.detail),send:!!i.send,run:sendNow=>i.jump(sendNow)})));
 add('standby','Standby screens',(hooks.getStandbyPresets?.()||[]).filter(p=>matches(words,p.name,p.obsScene||'','standby holding section graphic')).map(p=>({title:p.name,detail:'For the next Hide; shows now if the screen is already hidden'+(p.obsScene?' · OBS: '+p.obsScene:''),send:true,run:sendNow=>hooks.selectStandby(p,{hideNow:sendNow})})));
 add('quick','Quick text',(hooks.getQuickTexts?.()||[]).filter(q=>matches(words,q.label,q.heading,q.body,'quick text message announcement')).map(q=>{
  const blanks=templateBlanks(q);
  return {title:q.label,detail:[QUICK_TARGETS[q.target]||QUICK_TARGETS.slide,quickPreview(q,blanks)].filter(Boolean).join(' · '),live:blanks.length?'':'send',blanks:blanks.length>0,run:()=>hooks.sendQuickText(q)};
 }));
 const obs=hooks.getObsStatus?.();
 if(obs?.connected)add('scene','OBS scenes',usableScenes(obs.scenes||[]).filter(n=>matches(words,n,'obs scene')).map(n=>({title:n,detail:n===obs.currentScene?'Showing in OBS now':'Switch OBS to this scene',live:'change',run:()=>hooks.switchObsScene(n)})));
 add('action','Actions',(hooks.getActions?.()||[]).filter(a=>matches(words,a.title,a.detail||'',a.keywords||'')).map(a=>({title:a.title,detail:a.detail||'',live:LIVE_ACTION.test(a.title)?'change':'',run:()=>a.run()})));
 // Song results arrive later, so they go last and never move what the arrow keys are on.
 if(!reference&&query===songQuery)add('song','Songs',songHits.map(hit=>({title:hit.name,detail:[hit.category,hit.line||hit.preview?.first].filter(Boolean).join(' · ')||'Song',send:true,run:sendNow=>hooks.openSong(hit,sendNow)})));
 const before=results[active];results=list;
 // Typing starts again at the top; songs arriving keep the highlighted row where it was.
 if(typed)active=0;else{const same=before?list.findIndex(r=>r.kind===before.kind&&r.title===before.title):-1;active=same>=0?same:Math.min(active,Math.max(0,list.length-1));}
 paint(query);
 if(typed)queueSongs(query,reference);
}

function queueSongs(query,reference){
 clearTimeout(songTimer);const request=++songRequest;
 if(reference||query.replace(/[^\p{L}]/gu,'').length<2||!hooks.searchSongs){songHits=[];songQuery='';return;}
 songTimer=setTimeout(async()=>{
  let hits=[];
  try{hits=await hooks.searchSongs(query);}catch{hits=[];}
  // A newer keystroke or a closed box makes this answer out of date.
  if(request!==songRequest||!dialog.open)return;
  songHits=Array.isArray(hits)?hits:[];songQuery=query;refresh(false);
 },SONG_DELAY_MS);
}

function paint(query){
 const list=dialog.querySelector('#paletteList');let group='';
 if(!results.length){list.innerHTML='<li class="palette-empty" role="presentation">'+(query?'Nothing found for “'+e(query)+'”.':'Type to search.')+'</li>';dialog.querySelector('#paletteQuery').removeAttribute('aria-activedescendant');paintFooter();return;}
 list.innerHTML=results.map((r,i)=>{
  const head=r.group!==group?'<li class="palette-group" role="presentation">'+e(r.group)+'</li>':'';group=r.group;
  return head+'<li class="palette-item'+(r.live?' is-live-action':'')+'" role="option" id="palette-opt-'+i+'" data-index="'+i+'" aria-selected="false"><span class="palette-title">'+e(r.title)+'</span>'+(r.detail?'<span class="palette-detail">'+e(r.detail)+'</span>':'')+(r.live?'<span class="palette-live-badge">'+(r.live==='send'?'SENDS LIVE':'CHANGES LIVE')+'</span>':r.send?'<kbd class="palette-send">Shift+Enter '+(r.kind==='standby'?'shows now':'sends')+'</kbd>':'')+'</li>';
 }).join('');
 paintActive(true);
}
function paintFooter(){dialog.querySelector('.palette-footer').textContent=footerFor(results[active]);}
function paintActive(scroll){
 const list=dialog.querySelector('#paletteList');
 list.querySelectorAll('.palette-item').forEach(row=>{const on=Number(row.dataset.index)===active;row.classList.toggle('active',on);row.setAttribute('aria-selected',String(on));});
 const row=list.querySelector('#palette-opt-'+active);
 dialog.querySelector('#paletteQuery').setAttribute('aria-activedescendant',row?row.id:'');
 paintFooter();
 if(scroll)row?.scrollIntoView({block:'nearest'});
}

async function activate(index,sendNow){
 const r=results[index];if(!r)return;
 // Closed first, so a dialog the action opens (Settings, Timer) takes the focus and Esc goes to it.
 closePalette();
 try{await r.run(!!(sendNow&&r.send));}catch(err){hooks.toast?.(err?.message||'That did not work.');}
}
