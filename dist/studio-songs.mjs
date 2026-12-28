// Studio Songs tab view helpers: Cards (with lyric previews + chorus + clickable section pills),
// Compact list, and Split preview (live full-lyrics inspector with click-to-preview & double-click-to-send).
import {songSlides,asksCatalog} from './songs.mjs';
import {highlightRanges} from './phonetic.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// XSS-safe highlight helper: every slice (matched or unmatched) is escaped before being wrapped in <mark>.
export function highlightText(text,query){
 const raw=String(text??'');
 if(!query||!raw)return esc(raw);
 const ranges=highlightRanges(raw,query);
 if(!ranges.length)return esc(raw);
 let out='',pos=0;
 for(const [start,end] of ranges){
  if(start>pos)out+=esc(raw.slice(pos,start));
  out+='<mark class="match-hl">'+esc(raw.slice(start,end))+'</mark>';
  pos=end;
 }
 if(pos<raw.length)out+=esc(raw.slice(pos));
 return out;
}

export function songBadge(s){
 if(s.source==='catalog')return '<b class="song-badge catalog">Catalog</b> '+(s.status==='reserve'?'<b class="song-badge warn">Check first</b> ':'');
 return s.source!=='wordlight'?'':s.status==='reserve'?'<b class="song-badge warn">Check first</b> ':s.status==='draft'?'<b class="song-badge warn">Draft</b> ':'<b class="song-badge">Library</b> ';
}

// Badge, then artist or category, with a dot between them when both are there: "Library · Sinach".
function songMeta(s){
 const badge=songBadge(s),by=s.artist||s.category||'';
 return badge+(badge&&by?'<span class="song-card-sep" aria-hidden="true">·</span> ':'')+(by?'<span class="song-card-artist">'+esc(by)+'</span>':'');
}

export function matchBadge(s){
 if(s.match==='heard')return '<span class="match-kind" title="Matched by sound or close spelling">Sounds like</span> ';
 if(s.match==='close')return '<span class="match-kind close" title="Approximate lyric match — check words before sending">Close match</span> ';
 return '';
}

// Found by sound or a near spelling, so the words need a look before they are sent.
const isApproximate=s=>s.match==='heard'||s.match==='close';

export function songViewControlsMarkup(view){
 const opts=[['cards','Cards'],['compact','Compact'],['split','Split preview']];
 return '<div class="seg-group song-view-bar" role="group" aria-label="Song results view">'+
  opts.map(([id,name])=>'<button type="button" class="seg-btn'+(view===id?' active':'')+'" data-action="song-view" data-view="'+id+'" aria-pressed="'+(view===id)+'">'+name+'</button>').join('')+
 '</div>';
}

function sectionPills(s,index){
 const order=Array.isArray(s.preview?.order)?s.preview.order:[];
 if(!order.length)return '';
 return '<div class="song-card-pills">'+order.slice(0,5).map(sec=>
  '<button type="button" class="song-pill" data-action="song-peek-section" data-song-index="'+index+'" data-section="'+esc(sec)+'" title="Click to preview '+esc(sec)+', double-click to send">'+esc(sec)+'</button>'
 ).join('')+'</div>';
}

function cardSnippet(s,query){
 if(s.line){
  const kind=matchBadge(s);
  const sec=s.section?'<span class="match-sec">'+esc(s.section)+':</span> ':'';
  const next=s.nextLine?'<span class="match-next">'+highlightText(s.nextLine,query)+'</span>':'';
  return '<div class="song-card-snippet matched"><span class="match-row">'+kind+sec+'<span class="match-line">'+highlightText(s.line,query)+'</span></span>'+next+'</div>';
 }
 const p=s.preview;
 if(!p)return '';
 const lines=[];
 if(s.match)lines.push('<span class="match-row">'+matchBadge(s)+'</span>');
 if(p.first)lines.push('<span class="snippet-line">'+highlightText(p.first,query)+'</span>');
 if(p.second)lines.push('<span class="snippet-line">'+highlightText(p.second,query)+'</span>');
 if(p.chorus)lines.push('<span class="snippet-chorus"><b>Chorus:</b> '+highlightText(p.chorus,query)+'</span>');
 return lines.length?'<div class="song-card-snippet">'+lines.join('')+'</div>':'';
}

export function songResultsMarkup({state,view,selectedId,highlightIndex,button}){
 if(!state.error&&state.source!=='catalog'&&state.native!==undefined&&!state.native&&!state.freeshow&&!state.query){
  return '<div class="empty-songs"><p><strong>No songs yet.</strong> Import songs from EasyWorship, ProPresenter, SongSelect, OpenLyrics, ChordPro, plain text or a Wordlight library file, or type a new one.</p>'+button('Import songs','song-import-open','upload','primary')+' '+button('New song','song-new','plus')+'</div>';
 }
 if(state.error)return button('Retry','song-retry');
 if(state.source==='catalog'&&!state.items.length&&!asksCatalog(state.query))return '<p class="small-note">Type at least 3 letters to search the song catalog.</p>';
 if(!state.items.length&&state.query.trim()&&state.native!==undefined){
  return '<p class="small-note">'+(state.source==='catalog'?'Not found in the song catalog.':'Not in the library.')+'</p>'+button('Put these words on screen','song-capture-query','arrow','primary');
 }
 const q=state.query||'';
 // A divider goes above the approximate matches that close the list, when surer ones come before them. The order stays
 // as ranked, because the arrow keys and data-song-index count on it.
 const lastSure=state.items.findLastIndex(s=>!isApproximate(s)),possibleFrom=lastSure<0?-1:lastSure+1;
 const rows=state.items.map((s,i)=>{
  const divider=i===possibleFrom?'<div class="song-group-label small-note">Possible matches · check words first</div>':'';
  const sendClass=isApproximate(s)?'button sm ghost-sm':'button sm';
  // active is the song in the preview; kb-active is the row the arrow keys are on, which Enter acts on. #songQuery
  // points at the row's id with aria-activedescendant.
  const kb=highlightIndex===i,marks=(selectedId===s.id?' active':'')+(kb?' kb-active':'');
  const row='<button type="button" class="song-row'+marks+'" id="song-opt-'+i+'" role="option" aria-selected="'+kb+'" data-action="song-peek" data-song-index="'+i+'" data-song-id="'+esc(s.id)+'" title="Click to preview. Double-click to send to screen.">';
  if(view==='cards'){
   return divider+'<div class="song-hit song-card'+marks+'" data-song-id="'+esc(s.id)+'">'+
    row+
     '<div class="song-card-top"><span class="song-card-title">'+highlightText(s.name,q)+'</span><small class="song-card-meta">'+songMeta(s)+'</small></div>'+
     cardSnippet(s,q)+
    '</button>'+
    '<div class="song-card-foot">'+sectionPills(s,i)+
     '<div class="song-card-actions"><button type="button" class="button sm" data-action="song-keep" data-song-index="'+i+'" title="Add as its own item in this show" aria-label="Add '+esc(s.name)+' to this show">+ Item</button><button type="button" class="'+sendClass+'" data-action="song-send" data-song-index="'+i+'" title="Send directly to screen">Send</button></div>'+
    '</div>'+
   '</div>';
  }
  const snippetHtml=s.line?(matchBadge(s)+(s.section?esc(s.section)+': ':'')+highlightText(s.line,q)):(s.preview?.first?(matchBadge(s)+highlightText(s.preview.first,q)):'');
  return divider+'<div class="song-hit song-compact'+marks+'" data-song-id="'+esc(s.id)+'">'+
   row+
    '<span>'+highlightText(s.name,q)+'</span><small>'+songMeta(s)+'</small>'+(snippetHtml?'<em>'+snippetHtml+'</em>':'')+
   '</button>'+
   '<button type="button" class="button sm" data-action="song-keep" data-song-index="'+i+'" title="Add as its own item in this show" aria-label="Add '+esc(s.name)+' to this show">+ Item</button>'+
   '<button type="button" class="'+sendClass+'" data-action="song-send" data-song-index="'+i+'" title="Put this part on screen">Send</button>'+
  '</div>';
 }).join('');
 return rows+(state.items.length<state.total?button('Show more','song-more'):'');
}

export function songSplitPreviewMarkup({song,hit,loading,creditLine,query=''}){
 if(loading)return '<div class="song-split-pane"><p class="small-note">Loading full lyrics…</p></div>';
 if(!song)return '<div class="song-split-pane"><p class="small-note">Select a song above to inspect all sections and jump straight to any slide.</p></div>';
 const slides=songSlides(song,'split-preview');
 const grouped=[];
 for(const s of slides){
  const prev=grouped.at(-1);
  if(prev&&prev.position===s.position)prev.pages.push(s);
  else grouped.push({position:s.position,section:s.section,pages:[s]});
 }
 return '<div class="song-split-pane">'+
  '<div class="song-split-head"><div><strong>'+esc(song.title)+'</strong><span class="small-note">'+esc(creditLine||'Click a section to preview · double-click to send')+'</span></div></div>'+
  '<div class="song-split-sections">'+grouped.map(g=>{
   const matched=hit&&hit.position===g.position;
   const lines=g.pages.map(p=>p.text).join('\n\n');
   return '<button type="button" class="song-split-sec'+(matched?' matched':'')+'" data-action="song-jump-position" data-position="'+g.position+'" title="Click to preview '+esc(g.section)+'. Double-click to send to screen.">'+
    '<span class="song-split-label">'+esc(g.section)+(g.pages.length>1?' · '+g.pages.length+' slides':'')+'</span>'+
    '<span class="song-split-text">'+(query?highlightText(lines,query):esc(lines))+'</span>'+
   '</button>';
  }).join('')+'</div></div>';
}

export function songDetailMarkup({song,arrangementId,isLocal,creditLine,tip}){
 if(!song)return '';
 const arrangement=song.arrangements.find(a=>a.id===arrangementId)||song.arrangements[0];
 const byId=new Map(song.sections.map(x=>[x.id,x]));
 return '<div class="song-detail">'+
  '<div class="song-detail-head"><strong>'+esc(song.title)+'</strong>'+(isLocal&&song.source.app==='wordlight'?'<button type="button" class="button sm danger" data-action="song-library-remove" title="Remove from your song library (kept in songs/removed)">Remove</button>':'')+'</div>'+
  '<p class="small-note">'+esc(creditLine||'No author or copyright stored')+'</p>'+
  (song.arrangements.length>1?'<select id="songArrangement" aria-label="Arrangement">'+song.arrangements.map(a=>'<option value="'+esc(a.id)+'" '+(a.id===arrangement.id?'selected':'')+'>'+esc(a.name)+'</option>').join('')+'</select>':'')+
  '<div class="song-order" role="group" aria-label="Song sections (click to preview, double-click to send)">'+arrangement.order.map((id,pos)=>{
   const x=byId.get(id);
   return x?'<button type="button" class="note-chip song-sec-chip" data-action="song-jump-position" data-position="'+pos+'" title="Click to preview '+esc(x.label)+', double-click to send">'+esc(x.label)+(x.slides.length>1?' ×'+x.slides.length:'')+'</button>':'';
  }).join('')+'</div>'+
  (song.skipped.length?tip('Not carried over from FreeShow: '+esc(song.skipped.join('; '))+'.'):'')+
 '</div>';
}

// Review sung songs: the Check first songs that have been sung, each with its words to read through.
export function songReviewMarkup({total,items}){
 const rows=items.map(s=>'<li class="review-song"><div class="review-head"><strong>'+esc(s.title)+'</strong><span class="small-note">'+[s.artist,'Sung '+(s.uses===1?'once':s.uses+' times')].filter(Boolean).map(esc).join(' · ')+'</span></div>'+
  '<details><summary>Show the words</summary><pre class="review-words">'+esc(s.text)+'</pre></details>'+
  '<div class="review-actions"><button type="button" class="button sm primary" data-action="song-review-check" data-review-song="'+esc(s.id)+'">Words are right</button><button type="button" class="button sm" data-action="song-review-edit" data-review-song="'+esc(s.id)+'">Open to edit</button></div></li>').join('');
 return '<div class="dialog-top"><h2 id="reviewTitle">Review sung songs</h2><button class="icon-button" type="button" data-action="song-review-close" aria-label="Close">×</button></div>'+
  '<p class="small-note">'+(items.length?'These songs are marked Check first and you have already sung them. Read the words, then mark each one as right or open it to fix it. The screen does not change.':'Nothing left to review. Every song you have sung has been checked.')+'</p>'+
  (rows?'<ul class="review-list">'+rows+'</ul>':'')+(total>items.length?'<p class="small-note">'+(total-items.length)+' more after these.</p>':'');
}
