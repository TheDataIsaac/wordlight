// Quick jump (Ctrl+K or Cmd+K): one box to reach a Bible verse, a song, an item in this show, a quick text, an OBS
// scene or a studio action. Enter opens the highlighted result (a verse or song goes to the preview), Shift+Enter
// sends it to the screen where that makes sense. A result that changes the screen or stream on plain Enter (a quick
// text without blanks, an OBS scene, Hide screen…) carries a live badge, and the footer says what Enter does. Typing
// > first lists the studio commands (>b Bible, >s Songs…). app.js supplies the hooks that do the work.
import {parseReference} from './reference.mjs';
import {usableScenes} from './obs-scenes.mjs';
import {templateBlanks,fillTemplate} from './songs.mjs';

const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const SONG_DELAY_MS=150;
const LIMITS={item:8,standby:12,quick:12,scene:12,action:20,fuzzy:6,command:20,song:8};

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
 livePreview:'↑↓ move · Enter preview in Studio · Shift+Enter send live · Esc close',
 fuzzyPreview:'Close match · Enter preview (Shift+Enter previews too) · Esc close',
 fuzzyLive:'Close match · Enter changes live now · Shift+Enter does nothing · Esc close',
 standby:'↑↓ move · Enter select · Shift+Enter show now · Esc close',
 open:'↑↓ move · Enter open · Esc close',
 none:'Esc close'
};
export function footerFor(r,inLiveOnly=false){
 if(!r)return FOOTERS.none;
 if(r.fuzzy&&(r.live||r.send))return FOOTERS[r.live?'fuzzyLive':'fuzzyPreview'];
 return FOOTERS[r.live||(r.blanks?'blanks':r.kind==='standby'?'standby':r.send?(inLiveOnly?'livePreview':'preview'):'open')];
}
// What a row is, whatever its place in the list: the highlight follows this when late songs redraw the results.
export const resultKey=r=>r?r.kind+':'+(r.id||r.title):'';

// One slip of the fingers: a letter missing, added or wrong, or two next to each other swapped. A swap counts from four
// letters and the rest from five, because short words are too often one letter from another word (hire, hide).
export function oneTypo(typed,word){
 if(typed===word||Math.abs(typed.length-word.length)>1||typed.length<4)return false;
 let i=0;while(i<typed.length&&typed[i]===word[i])i++;
 if(typed.length===word.length&&typed[i]===word[i+1]&&typed[i+1]===word[i]&&typed.slice(i+2)===word.slice(i+2))return true;
 if(typed.length<5)return false;
 return typed.length===word.length?typed.slice(i+1)===word.slice(i+1):typed.length<word.length?typed.slice(i)===word.slice(i+1):typed.slice(i+1)===word.slice(i);
}
// Every word typed is in the text or one slip away from a word of it. Numbers must be right.
export function matchesWithTypo(words,...fields){
 const text=fields.join(' ').toLowerCase(),parts=text.split(/[^\p{L}\p{M}\p{N}’']+/u).filter(Boolean);
 return words.length>0&&words.every(w=>text.includes(w)||(!/\d/.test(w)&&parts.some(part=>oneTypo(w,part))));
}

// The short names after >. A command can bring its own (alias or aliases); otherwise its title says which it is.
const COMMAND_ALIASES=[['v',/version/i],['b',/\bbible\b/i],['s',/^(?!.*\bsung\b).*\bsongs?\b/i],['n',/\bnext\b.*\bitem\b/i],['p',/\bprev(ious)?\b.*\bitem\b/i],['l',/\blive only\b/i],['?',/shortcut/i]];
function aliasesOf(c){
 const own=[c.alias,c.aliases].flat().filter(Boolean).map(a=>String(a).toLowerCase().replace(/^>/,''));
 return own.length?own:COMMAND_ALIASES.filter(([,title])=>title.test(c.title)).slice(0,1).map(([alias])=>alias);
}
// The rows for a query that starts with >. A short name gives its command and nothing else, so >b can never land on
// Blackout, even in a studio without that command.
export function commandRows(query,commands,actions){
 const term=query.replace(/^>/,'').trim().toLowerCase(),words=term.split(/\s+/).filter(Boolean);
 const clean=list=>(list||[]).filter(c=>typeof c?.run==='function').map(c=>({...c,title:c.title||c.label||'',detail:c.detail||c.description||''})).filter(c=>c.title);
 const main=clean(commands).map(c=>({...c,names:aliasesOf(c)})),seen=new Set(main.map(c=>c.title.toLowerCase()));
 const rest=clean(actions).filter(a=>!seen.has(a.title.toLowerCase())).map(a=>({...a,names:aliasesOf(a).filter(alias=>!main.some(c=>c.names.includes(alias)))}));
 const all=[...main,...rest].map(c=>({kind:'command',group:'Commands',id:c.id||'',title:c.title,detail:c.detail,keywords:c.keywords||'',names:c.names,live:LIVE_ACTION.test(c.title)||c.live?'change':'',run:()=>c.run()}));
 if(!words.length)return all;
 if(all.some(c=>c.names.includes(term))||COMMAND_ALIASES.some(([alias])=>alias===term))return all.filter(c=>c.names.includes(term));
 return all.filter(c=>{const text=(c.title+' '+c.detail+' '+c.keywords).toLowerCase().split(/\s+/);return words.every(w=>text.some(t=>t.startsWith(w)));});
}
// The words of a quick text for its row, with {plate} shown as [plate]. The saved text is not touched.
function quickPreview(q,blanks){
 const text=[q.heading,q.body].filter(Boolean).join(' · ');
 return blanks.length?fillTemplate(text,Object.fromEntries(blanks.map(name=>[name,'['+name+']']))):text;
}

let hooks=null,dialog=null,returnFocus=null,skipReturnFocus=false;
let results=[],active=0,songHits=[],songQuery='',songRequest=0,songTimer=0;

export function setupPalette(h){
 hooks=h;dialog=document.getElementById('paletteDialog');if(!dialog||dialog.dataset.ready)return;
 dialog.dataset.ready='1';
 dialog.innerHTML='<div class="palette-search"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 21l-6-6M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0"/></svg>'+
  '<input id="paletteQuery" class="palette-input" type="text" autocomplete="off" spellcheck="false" maxlength="120" role="combobox" aria-expanded="true" aria-controls="paletteList" aria-autocomplete="list" aria-label="Quick jump" placeholder="Jump to a verse (John 3:16), song, item, quick message or action, or > for commands…"></div>'+
  '<ul id="paletteList" class="palette-list" role="listbox" aria-label="Results"></ul>'+
  '<p class="palette-footer">'+FOOTERS.none+'</p>';
 const input=dialog.querySelector('#paletteQuery');
 input.addEventListener('input',()=>refresh(true));
 input.addEventListener('keydown',onKey);
 const list=dialog.querySelector('#paletteList');
 let clickTimer=0,clickIdx=-1;
 // The row clicked is run, even if the list was redrawn while a double-click was still possible.
 list.addEventListener('click',ev=>{
  const row=ev.target.closest('[data-index]');if(!row)return;
  const idx=Number(row.dataset.index),item=results[idx];
  if(ev.shiftKey||!item?.send){clearTimeout(clickTimer);clickIdx=-1;activate(item,ev.shiftKey);return;}
  if(clickIdx===idx&&clickTimer){clearTimeout(clickTimer);clickIdx=-1;activate(item,true);return;}
  active=idx;paintActive(false);clickIdx=idx;
  clearTimeout(clickTimer);clickTimer=setTimeout(()=>{clickTimer=0;clickIdx=-1;activate(item,false);},260);
 });
 list.addEventListener('mousemove',ev=>{const row=ev.target.closest('[data-index]');if(row&&Number(row.dataset.index)!==active){active=Number(row.dataset.index);paintActive(false);}});
 dialog.addEventListener('close',()=>{
  // Opened again before this ran: nothing here is about the new visit.
  if(dialog.open)return;
  clearTimeout(songTimer);clearTimeout(clickTimer);clickIdx=-1;songRequest++;
  let back=returnFocus;const ran=skipReturnFocus;returnFocus=null;skipReturnFocus=false;
  // A result that ran has put the focus where the work goes on (the verse box, a window it opened): leave it there.
  if(ran&&document.activeElement&&document.activeElement!==document.body)return;
  // Otherwise back to where the operator was, unless that place is now behind another open window.
  if(back?.id&&!back.isConnected)back=document.getElementById(back.id);
  const top=[...document.querySelectorAll('dialog[open]')].pop();
  if(back?.isConnected&&(!top||top.contains(back)))back.focus({preventScroll:true});
 });
}

export function openPalette(){
 if(!dialog)return;
 if(dialog.open){dialog.querySelector('#paletteQuery').select();return;}
 returnFocus=document.activeElement instanceof HTMLElement&&document.activeElement!==document.body?document.activeElement:null;
 const input=dialog.querySelector('#paletteQuery');input.value='';songHits=[];songQuery='';skipReturnFocus=false;
 dialog.showModal();input.focus();refresh(false);
}
export function closePalette(){if(dialog?.open)dialog.close();}
// Ctrl+K a second time closes it again.
export function togglePalette(){if(dialog?.open)closePalette();else openPalette();}

function onKey(ev){
 // Enter that picks a word in a keyboard's own suggestion list is not for the results.
 if(ev.isComposing||ev.keyCode===229)return;
 if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){
  ev.preventDefault();if(!results.length)return;
  active=(active+(ev.key==='ArrowDown'?1:-1)+results.length)%results.length;paintActive(true);return;
 }
 if(ev.key==='Enter'){ev.preventDefault();ev.stopPropagation();if(!ev.repeat)activate(results[active],ev.shiftKey||ev.altKey);}
}

// Every word typed must appear somewhere in the result, in any order.
function matches(words,...fields){const text=fields.join(' ').toLowerCase();return words.every(w=>text.includes(w));}
// A typed Bible reference, only when it has a number: "Job" alone is far more likely a song or an item.
function bibleReference(query){
 if(!/\d/.test(query))return null;
 try{return parseReference(query).reference;}catch{return null;}
}

function refresh(typed){
 const query=dialog.querySelector('#paletteQuery').value.trim(),commandMode=query.startsWith('>'),words=query.toLowerCase().split(/\s+/).filter(Boolean);
 const reference=commandMode?null:bibleReference(query);
 const list=commandMode?commandRows(query,hooks.commands?.(),hooks.getActions?.()).slice(0,LIMITS.command):searchRows(query,words,reference);
 // Typing starts again at the top. Songs arriving late leave the highlight on the row it was on, wherever that row is now.
 const before=resultKey(results[active]),same=typed||!before?-1:list.findIndex(r=>resultKey(r)===before);
 results=list;active=typed?0:same>=0?same:Math.min(active,Math.max(0,list.length-1));
 paint(query);
 if(typed)queueSongs(query,reference||commandMode);
}

function searchRows(query,words,reference){
 const list=[];
 if(reference)list.push({kind:'bible',group:'Bible',title:reference,detail:'Bible verse',send:true,run:sendNow=>hooks.lookupReference(reference,sendNow)});
 const add=(kind,group,rows)=>{let n=0;for(const row of rows){if(n>=LIMITS[kind])break;list.push({kind,group,...row});n++;}};
 const allItems=hooks.getShowItems?.()||[],allActions=hooks.getActions?.()||[];
 const items=allItems.filter(i=>matches(words,i.title,i.detail,itemDetail(i.detail),'item')),actions=allActions.filter(a=>matches(words,a.title,a.detail||'',a.keywords||''));
 const itemRow=i=>({id:i.id,title:i.title,detail:itemDetail(i.detail),send:!!i.send,run:sendNow=>i.jump(sendNow)});
 const actionRow=a=>({title:a.title,detail:a.detail||'',live:LIVE_ACTION.test(a.title)?'change':'',run:()=>a.run()});
 add('item','Items in this show',items.map(itemRow));
 add('standby','Standby screens',(hooks.getStandbyPresets?.()||[]).filter(p=>matches(words,p.name,p.obsScene||'','standby holding section graphic')).map(p=>({id:p.id,title:p.name,detail:'For the next Hide; shows now if the screen is already hidden'+(p.obsScene?' · OBS: '+p.obsScene:''),send:true,run:sendNow=>hooks.selectStandby(p,{hideNow:sendNow})})));
 add('quick','Quick text',(hooks.getQuickTexts?.()||[]).filter(q=>matches(words,q.label,q.heading,q.body,'quick text message announcement')).map(q=>{
  const blanks=templateBlanks(q);
  return {id:q.id,title:q.label,detail:[QUICK_TARGETS[q.target]||QUICK_TARGETS.slide,quickPreview(q,blanks)].filter(Boolean).join(' · '),live:blanks.length?'':'send',blanks:blanks.length>0,run:()=>hooks.sendQuickText(q)};
 }));
 const obs=hooks.getObsStatus?.();
 if(obs?.connected)add('scene','OBS scenes',usableScenes(obs.scenes||[]).filter(n=>matches(words,n,'obs scene')).map(n=>({title:n,detail:n===obs.currentScene?'Showing in OBS now':'Switch OBS to this scene',live:'change',run:()=>hooks.switchObsScene(n)})));
 add('action','Actions',actions.map(actionRow));
 // One slip away: below everything that matched as typed. Not quick texts or OBS scenes, which go live on Enter.
 if(!reference)add('fuzzy','Close matches',[
  ...allItems.filter(i=>!items.includes(i)&&matchesWithTypo(words,i.title)).map(i=>({...itemRow(i),kind:'item',fuzzy:true})),
  ...allActions.filter(a=>!actions.includes(a)&&matchesWithTypo(words,a.title)).map(a=>({...actionRow(a),kind:'action',fuzzy:true}))
 ]);
 // Song results arrive later, so they go last and never move what the arrow keys are on.
 if(!reference&&query===songQuery)add('song','Songs',songHits.map(hit=>({id:hit.id,title:hit.name,detail:[hit.category,hit.line||hit.preview?.first].filter(Boolean).join(' · ')||'Song',send:true,run:sendNow=>hooks.openSong(hit,sendNow)})));
 return list;
}

function queueSongs(query,skip){
 clearTimeout(songTimer);const request=++songRequest;
 if(skip||query.replace(/[^\p{L}]/gu,'').length<2||!hooks.searchSongs){songHits=[];songQuery='';return;}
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
 if(!results.length){list.innerHTML='<li class="palette-empty" role="presentation">'+(query.startsWith('>')?'No command for “'+e(query.slice(1).trim())+'”. Type > alone to see them all.':query?'Nothing found for “'+e(query)+'”.':'Type to search.')+'</li>';dialog.querySelector('#paletteQuery').removeAttribute('aria-activedescendant');paintFooter();return;}
 list.innerHTML=results.map((r,i)=>{
  const head=r.group!==group?'<li class="palette-group" role="presentation">'+e(r.group)+'</li>':'';group=r.group;
  return head+'<li class="palette-item'+(r.live?' is-live-action':'')+'" role="option" id="palette-opt-'+i+'" data-index="'+i+'" aria-selected="false"><span class="palette-title">'+e(r.title)+'</span>'+(r.detail?'<span class="palette-detail">'+e(r.detail)+'</span>':'')+(r.fuzzy?'<span class="match-kind close">Close match</span>':'')+(r.live?'<span class="palette-live-badge">'+(r.live==='send'?'SENDS LIVE':'CHANGES LIVE')+'</span>':r.names?.length?'<kbd class="palette-send">&gt;'+e(r.names[0])+'</kbd>':r.send&&!r.fuzzy?'<kbd class="palette-send">Shift+Enter '+(r.kind==='standby'?'shows now':'sends')+'</kbd>':'')+'</li>';
 }).join('');
 paintActive(true);
}
function paintFooter(){dialog.querySelector('.palette-footer').textContent=footerFor(results[active],!!hooks.inLiveOnly?.());}
function paintActive(scroll){
 const list=dialog.querySelector('#paletteList');
 list.querySelectorAll('.palette-item').forEach(row=>{const on=Number(row.dataset.index)===active;row.classList.toggle('active',on);row.setAttribute('aria-selected',String(on));});
 const row=list.querySelector('#palette-opt-'+active);
 dialog.querySelector('#paletteQuery').setAttribute('aria-activedescendant',row?row.id:'');
 paintFooter();
 if(scroll)row?.scrollIntoView({block:'nearest'});
}

async function activate(r,sendNow){
 if(!r)return;
 // A guess at what was typed is never sent unseen: it opens in the preview, and one that is live on Enter waits for a plain Enter.
 if(r.fuzzy&&sendNow){if(r.live)return;sendNow=false;}
 // Closed first, so a dialog the action opens (Settings, Timer) takes the focus and Esc goes to it.
 skipReturnFocus=true;closePalette();
 try{await r.run(!!(sendNow&&r.send));}catch(err){hooks.toast?.(err?.message||'That did not work.');}
}
