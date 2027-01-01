// The Songs panel: searching the library and the song catalog, looking at a song, sending it, and typing one in live.
import {activeShow,removeGroups,activeScene,sceneDraft,renameScene,itemSummary,addContent,autoItemName as autoName} from './library.mjs';
import {newSong,songFile,captureSong,addCapturedLine,setlistLines,settings,asksCatalog,matchedSlide,foldWords} from './songs.mjs';
import {songViewControlsMarkup,songResultsMarkup,songSplitPreviewMarkup,songDetailMarkup,songReviewMarkup} from './studio-songs.mjs';
import {cleanDraft,deckFor} from './core.mjs';
import {downloadJSON} from './show-files.mjs';
import {deleteFromItem,undoAction,undoDeleted} from './slides-panel.mjs';
import {sendSlideToScreen} from './shows-panel.mjs';
import {openLyricFix,saveLyricFix} from './lyric-fix.mjs';
import {setPendingNewSong,setLibraryEdit,closeEditor,openImportGuide,givesWay,addSongEntry,openSongEditor} from './song-editor.mjs';
import {$,e,clone,draft,setDraft,library,live,dblIntent,songState,CATALOG_WAIT_MS,songPreviewCache,cacheSong,songScratch,setSongScratch,buildScratchDraft,previewDraft,clearSongScratch,leaveSong,addingSongs,choice,wordSearch,setSongSearch,songSearch,STILL_LOADING,STILL_ADDING,STILL_UNREAD,CHOSE_ELSE,TYPED_ON,newChoice,dropMark,previewKey,newerHere,nothingSent,dropQuickSong,songSearchChanged,capture,deletions,setSummaryCache,hiddenAt,deckKey,tab,isLocal,toast,keepingFocus,remember,SCREEN_CHANGED,sameScreen,sendInfo,turn,screenNow,screenFor,unchanged,putUp,jumpLive,sendingScreen,sendScreen,button,tip,input,render,renderPreview,renderDeck,setSendAsked,hideBefore,companionReady,bgFetch,localFetch,drawArrival,pickedSlide,ROW_GONE,currentSnapshot,movesTurn,holdMoves,isWaiting,waitOnce,sendFromKeys,armSearchArrows,lookupBusy,forgetCompanionSongs,showLiveCard,chooseFile} from './app.js';

// What the operator did last counts. Everything that can still arrive in the preview (a passage, words being searched for,
// another version, a song, verse steps) is dropped by the next choice, so nothing asked for earlier lands on top of it or is
// sent in its place. A send that has to wait remembers choice and does not go if it has moved on. keepVersion: another
// version of the open passage goes on loading when only another verse of it is picked. A song marked in an empty song box is
// no longer the last thing chosen either, so Shift+Enter there is about the preview again. keepMark: it is that song. The
// same goes for a verse marked in the list of verses found.
let songAsked=null,songAdding=null;
// Songs: search the song library by any lyric line and FreeShow by title, through the local companion, and copy a song into the show.
export async function songApi(path,signal){const combined=signal?AbortSignal.any([AbortSignal.timeout(8000),signal]):AbortSignal.timeout(8000);const r=await localFetch(path,{cache:'no-store',signal:combined});const data=await r.json().catch(err=>{if(signal?.aborted)throw err;return {};});if(!r.ok)throw new Error(data.error||'The song library could not be read.');return data;}
function songCreditLine(song){return [song.meta.author||song.meta.artist,song.meta.copyright,song.meta.ccli?'CCLI '+song.meta.ccli:''].filter(Boolean).join(' · ');}
function songsInShow(){
 const entries=draft.songs||[];
 return '<h3 class="section-title song-subtitle">In this item</h3>'+(entries.length?entries.map(({entryId,song})=>'<div class="song-entry"><button type="button" class="song-entry-name" data-action="song-preview" data-song-entry="'+e(entryId)+'" title="Click to preview · Double-click to send to screen"><strong>'+e(song.title)+'</strong></button>'+(song.arrangements.length>1?'<select data-song-arrangement="'+e(entryId)+'" aria-label="Arrangement for '+e(song.title)+'">'+song.arrangements.map(a=>'<option value="'+e(a.id)+'" '+(a.id===song.arrangementId?'selected':'')+'>'+e(a.name)+' ('+a.order.length+')</option>').join('')+'</select>':'')+'<button class="button sm" data-action="song-edit" data-song-entry="'+e(entryId)+'">Edit</button><button class="button sm" data-action="song-export" data-song-entry="'+e(entryId)+'">Export</button><button class="button sm danger" data-action="song-remove" data-song-entry="'+e(entryId)+'">Remove</button></div>').join(''):'<p class="small-note">No songs in this item yet.</p>')+(deletions.last('songs')?button('Undo removed song','song-undo'):'')+'<div class="song-tools">'+button('New song','song-new','plus')+button('Import song file','song-import','upload')+(isLocal?button('Export library','song-library-export','download')+button('Import library','song-library-import','upload'):'')+'</div>';
}
function paintSongsInShow(){const el=$('#songsInItem');if(el){el.innerHTML=songsInShow();bindSongEntries();}}
async function fetchSongCached(id){
 if(songPreviewCache.has(id))return songPreviewCache.get(id);
 const {song}=await songApi('/api/songs/item?id='+encodeURIComponent(id));
 cacheSong(id,song);return song;
}
export function renderSongs(){
 const panel=$('#panel');
 if(!companionReady()){panel.innerHTML='<h3 class="section-title">Songs</h3><p class="hint">Connect OBS to search the song library on this computer. Songs already in this item still play here.</p>'+button('Connect OBS','help','screen')+'<div id="songsInItem">'+songsInShow()+'</div>';bindSongEntries();return;}
 if($('#songQuery')&&$('#songResults')){
  const vb=$('#songViewBar');if(vb)vb.innerHTML=songViewControlsMarkup(songState.view);
  const clr=$('#songClear');if(clr)clr.hidden=!songState.query;
  paintSongResults();paintSongSplit();paintSongDetail();paintSongsInShow();
  return;
 }
 panel.innerHTML='<div class="panel-head"><h3 class="section-title">Songs</h3><div id="songViewBar">'+songViewControlsMarkup(songState.view)+'</div></div>'+
  '<div class="lookup-row song-search-wrap">'+input('songQuery',songState.query,'role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="songResults" placeholder="Search title, lyrics, or type what you hear…" maxlength="100" autocomplete="off" aria-label="Search songs by title, lyrics or what you hear"')+'<button type="button" id="songClear" class="song-clear" aria-label="Clear search" title="Clear search (Esc)"'+(songState.query?'':' hidden')+'>×</button></div>'+
  '<div class="field-row compact-row"><select id="songSource" aria-label="Song source">'+[['all','All songs'],['wordlight','My library'],['drafts','Drafts to check'],['freeshow','FreeShow'],...(songState.catalog?[['catalog','Catalog']]:[])].map(([v,n])=>'<option value="'+v+'" '+(songState.source===v?'selected':'')+'>'+n+'</option>').join('')+'</select><select id="songCategory" aria-label="Song category">'+songCategoryOptions()+'</select></div>'+
  '<div class="song-meta-row"><p id="songStatus" class="small-note" aria-live="polite"></p>'+tip('Type a title, any line, or just what you hear. Click or Enter to preview in place · Double-click or Shift+Enter sends straight to screen · Ctrl+Enter or + Item adds as a separate item.')+'</div><p id="songCatalogNote" class="small-note" aria-live="polite" hidden></p>'+
  '<div id="songReviewBar"></div><div id="songResults" role="listbox" aria-label="Songs found" class="song-results view-'+e(songState.view)+'"></div><div id="songSplit"></div><div id="songDetail"></div>'+captureTools()+'<div id="songsInItem">'+songsInShow()+'</div>';
 const syncSongClear=()=>{const btn=$('#songClear');if(btn)btn.hidden=!songState.query;};
 const clearSongQuery=()=>{songSearchChanged();songState.query='';songState.justSent=false;markSong(0,false);clearTimeout(songState.timer);const q=$('#songQuery');if(q){q.value='';q.focus();}syncSongClear();searchSongLibrary(false);};
 $('#songClear').addEventListener('click',clearSongQuery);
 $('#songQuery').addEventListener('input',ev=>{dropQuickSong();songSearchChanged();songState.query=ev.target.value;songState.justSent=false;markSong(0,false);syncSongClear();clearTimeout(songState.timer);songState.timer=setTimeout(()=>searchSongLibrary(false),songState.source==='catalog'?CATALOG_WAIT_MS:25);});
 $('#songQuery').addEventListener('keydown',ev=>{
  // After a send, or on a box that has only just been opened, Esc leaves it with its words kept: Esc then C is the chorus.
  if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();if(songState.query&&!songState.justSent&&!ev.target.dataset.slideArrows)clearSongQuery();else{songState.justSent=false;ev.target.blur();}return;}
  if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){
   if(ev.altKey||ev.ctrlKey||ev.metaKey||ev.shiftKey||!songState.items.length)return;
   ev.preventDefault();dropQuickSong();
   const count=songState.items.length,at=markedSong(),step=ev.key==='ArrowDown'?1:-1;
   markSong(at<0?(step>0?0:count-1):(at+step+count)%count);syncSongResultsSelection();
   const hit=songState.items[songState.highlight];
   if(songState.view==='split')peekSong(hit,{scratchOnly:true}).catch(err=>toast(err.message));
   $('#songResults .song-hit.kb-active')?.scrollIntoView({block:'nearest'});
   return;
  }
  // Held down it counts once, so a song marked Check first is never sent before its words are read.
  if(ev.key==='Enter'){ev.preventDefault();ev.stopPropagation();if(ev.repeat)return;clearTimeout(songState.timer);topResult(ev.ctrlKey||ev.metaKey,ev.altKey||ev.shiftKey);}
 });
 bindCaptureTools();
 $('#songCategory').addEventListener('change',ev=>{songSearchChanged();songState.category=ev.target.value;markSong(0,false);searchSongLibrary(false);});
 $('#songSource').addEventListener('change',ev=>{songSearchChanged();songState.source=ev.target.value;songState.category='';markSong(0,false);searchSongLibrary(false);});
 bindSongEntries();paintSongResults();paintSongSplit();paintSongDetail();paintSongReviewCount();loadSongReviewCount();
 if(!songState.categories)songApi('/api/songs/categories').then(d=>{songState.categories=d.categories;songState.library=d.library;const list=$('#songCategory');if(list)list.innerHTML=songCategoryOptions();}).catch(err=>{if(err.stopped)return;songState.error=err.message;paintSongResults();});
 if(!songState.items.length&&!songState.error)searchSongLibrary(false);
}
function songCategoryOptions(){return '<option value="">All categories</option>'+(songState.categories||[]).map(c=>'<option value="'+e(c.name)+'" '+(c.name===songState.category?'selected':'')+'>'+e(c.name)+' ('+c.count+')</option>').join('');}
function bindSongEntries(){
 document.querySelectorAll('[data-song-arrangement]').forEach(el=>el.addEventListener('change',()=>{const entry=(draft.songs||[]).find(s=>s.entryId===el.dataset.songArrangement);if(!entry)return;entry.song.arrangementId=el.value;draft.previewId=deckFor(draft).find(x=>x.song?.entryId===entry.entryId)?.id||draft.previewId;remember();renderPreview();renderDeck();}));
}
export async function searchSongLibrary(append){
 // Catalog songs sit after all of this computer's songs, so Show more goes in before them and does not count them.
 const own=songState.items.filter(s=>s.source!=='catalog'),fromCatalog=songState.items.filter(s=>s.source==='catalog');
 const request=++songState.request,offset=append?own.length:0,shownFor=songSearchKey();
 if(songState.abort)songState.abort.abort();
 clearTimeout(songState.catalogTimer);songState.catalogBusy=songState.source==='catalog'&&asksCatalog(songState.query);paintCatalogNote();
 const ctrl=new AbortController();songState.abort=ctrl;
 try{
  const d=await songApi('/api/songs?q='+encodeURIComponent(songState.query)+'&source='+songState.source+'&category='+encodeURIComponent(songState.category)+'&offset='+offset+'&limit=50'+(songState.source==='all'?'&catalog=0':''),ctrl.signal);
  if(request!==songState.request)return false;
  songState.catalog=!!d.catalog;
  // Switched off since the source was chosen: back to all songs.
  if(songState.source==='catalog'&&!d.catalog){songState.source='all';paintSongSources();return searchSongLibrary(false);}
  if(!append){songState.catalogPending=!!d.catalogPending;songState.catalogError=d.catalogError||'';}
  songState.native=d.native;if('freeshow' in d){songState.freeshow=d.freeshow;songState.freeshowError=d.freeshowError||'';}
  songState.items=append?[...own,...d.items,...fromCatalog]:d.items;songState.total=d.total+(append?fromCatalog.length:0);songState.shownFor=shownFor;songState.library=d.library;songState.error='';
  // A song marked with the arrow keys stays marked if it is still in the list; otherwise the first one is.
  if(!append){const at=songState.highlightMoved?songState.items.findIndex(s=>s.id===songState.highlightId):-1;markSong(Math.max(0,at),at>=0);}
 }catch(err){if(err?.name==='AbortError')return false;if(request===songState.request){songState.error=err.message;songState.shownFor='';songState.items=[];songState.catalogPending=false;songState.catalogError='';}}
 if(songState.abort===ctrl)songState.abort=null;
 if(request===songState.request)songState.catalogBusy=false;
 if(request===songState.request&&songState.catalogPending)songState.catalogTimer=setTimeout(searchCatalogSongs,CATALOG_WAIT_MS);
 paintSongSources();paintSongResults();paintSongSplit();
 return request===songState.request;
}
const songSearchKey=()=>[songState.source,songState.category,songState.query].join('|');
// The second half of a search when a song catalog is connected: its songs join the list below the ones already shown.
// Typing on, or Show more, drops it, and the answer is then false. The companion already has the local answer, so one local row is enough here.
// A question already on its way is waited for, not asked twice.
let catalogAsked={request:-1,answer:null};
function searchCatalogSongs(){
 clearTimeout(songState.catalogTimer);
 if(!songState.catalogPending)return Promise.resolve(true);
 if(catalogAsked.request!==songState.request)catalogAsked={request:songState.request,answer:askSongCatalog()};
 return catalogAsked.answer;
}
async function askSongCatalog(){
 const request=songState.request,ctrl=new AbortController();songState.abort=ctrl;
 songState.catalogBusy=true;paintCatalogNote();
 let found=[];const dropped=()=>request!==songState.request||!songState.catalogPending;
 try{
  const d=await songApi('/api/songs?q='+encodeURIComponent(songState.query)+'&source=all&category='+encodeURIComponent(songState.category)+'&offset=0&limit=1',ctrl.signal);
  if(dropped())return false;
  found=d.items.filter(s=>s.source==='catalog');songState.catalogError=d.catalogError||'';
 }catch(err){if(dropped()||err?.name==='AbortError')return false;songState.catalogError=err.name==='TimeoutError'?'The song catalog did not answer in time.':err.message;}
 if(songState.abort===ctrl)songState.abort=null;
 songState.catalogPending=false;songState.catalogBusy=false;
 if(found.length){songState.items=[...songState.items,...found];songState.total+=found.length;paintSongResults();}else paintCatalogNote();
 return true;
}
function paintCatalogNote(){
 const note=$('#songCatalogNote');if(!note)return;
 const text=songState.catalogBusy?'Looking in the song catalog…':songState.catalogError;
 note.textContent=text;note.hidden=!text;
}
// Catalog is in the source list only while a song catalog is connected and switched on.
function paintSongSources(){
 const list=$('#songSource');if(!list)return;
 const option=list.querySelector('option[value=catalog]');
 if(songState.catalog&&!option)list.append(new Option('Catalog','catalog'));else if(!songState.catalog)option?.remove();
 list.value=songState.source;
}
// The song catalog was connected, switched or disconnected in Settings.
export function songCatalogChanged(on){
 songState.catalog=on;if(!on&&songState.source==='catalog')songState.source='all';
 for(const id of [...songPreviewCache.keys()])if(id.startsWith('cat:'))songPreviewCache.delete(id);
 Object.assign(songState,{items:[],total:0,highlight:0,highlightId:'',highlightMoved:false,shownFor:'',catalogPending:false,catalogBusy:false,catalogError:''});
 if(tab==='songs'){paintSongSources();searchSongLibrary(false);}
}
function paintSongResults(){
 const list=$('#songResults'),status=$('#songStatus');if(!list)return;
 paintCatalogNote();
 list.className='song-results view-'+songState.view;
 if(status)status.textContent=songState.error||(songState.native===undefined?'Loading the song library…':Number(songState.total||0).toLocaleString()+' found · '+Number(songState.native||0).toLocaleString()+' in library'+(songState.freeshow==null?(songState.freeshowError?' · '+songState.freeshowError:''):' · '+Number(songState.freeshow).toLocaleString()+' in FreeShow'));
 const selectedId=songScratch?.song?.id||songState.selected?.source?.id||songState.selected?.id||'';
 list.innerHTML=songResultsMarkup({state:songState,view:songState.view,selectedId,highlightIndex:markedSong(),button});
 describeMarkedSong();
}
// The song Enter and Shift+Enter act on: the one marked with the arrow keys or a click, or the first match for what is
// typed. With an empty box and nothing chosen there is none (-1), and Shift+Enter sends the preview.
const markedSong=()=>!songState.highlightMoved&&!songState.query.trim()?-1:songState.highlight;
export function markSong(index,moved=true){songState.highlight=index;songState.highlightId=songState.items[index]?.id||'';songState.highlightMoved=moved;}
function describeMarkedSong(){
 const q=$('#songQuery'),row=$('#song-opt-'+markedSong());if(!q)return;
 if(row)q.setAttribute('aria-activedescendant',row.id);else q.removeAttribute('aria-activedescendant');
}
export function syncSongResultsSelection(){
 const list=$('#songResults');if(!list)return;
 const selectedId=songScratch?.song?.id||songState.selected?.source?.id||songState.selected?.id||'';
 list.querySelectorAll('.song-hit').forEach((card,i)=>{
  const hit=songState.items[i];
  // active is the song in the preview, kb-active the marked one.
  const active=!!hit&&selectedId===hit.id,marked=markedSong()===i,row=card.querySelector('.song-row');
  for(const el of [card,row])if(el){el.classList.toggle('active',active);el.classList.toggle('kb-active',marked);}
  row?.setAttribute('aria-selected',String(marked));
 });
 describeMarkedSong();
}
export function paintSongSplit(){
 const el=$('#songSplit');if(!el)return;
 if(songState.view!=='split'){el.innerHTML='';return;}
 const activeSong=songScratch?{...songScratch.song,arrangementId:songScratch.arrangementId}:songState.selected;
 el.innerHTML=songSplitPreviewMarkup({song:activeSong,hit:songState.hit,loading:songState.splitLoading,creditLine:activeSong?songCreditLine(activeSong):'',query:songState.query});
}
function songHit(t){return songState.items[Number(t.dataset.songIndex)];}
export function markSongUsed(id){if(/^wl-/.test(id))localFetch('/api/songs/library/used',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})}).then(()=>loadSongReviewCount()).catch(()=>{});}
// Whether the words typed are the song's name: all of it, or words that each start one of the title's words.
function titleMatches(title,query){
 const name=foldWords(title),want=foldWords(query);
 return !!want&&(name.includes(want)||want.split(' ').every(w=>(' '+name).includes(' '+w)));
}
// Jumps previewDraft to the matched lyric line, a requested section label, or an explicit section position. A song found
// by its title opens at its beginning, even when the title is also sung in the chorus, unless the catalog names the part that matched.
export function showMatch(targetDraft,entryId,hit,opts={}){
 const own=deckFor(targetDraft).filter(x=>x.song?.entryId===entryId);
 if(Number.isInteger(opts.position)){
  const byPos=own.find(x=>x.song.position===opts.position);
  if(byPos){targetDraft.previewId=byPos.id;return;}
 }
 if(opts.section){
  const want=opts.section.toLowerCase();
  const bySec=own.find(x=>String(x.song.section||'').toLowerCase()===want);
  if(bySec){targetDraft.previewId=bySec.id;return;}
 }
 if(hit&&own[0]&&!(hit.source==='catalog'&&Number.isInteger(hit.position))&&titleMatches(own[0].song.title,hit.query??songState.query)){targetDraft.previewId=own[0].id;return;}
 const part=own.filter(x=>x.song.position===hit?.position);
 targetDraft.previewId=matchedSlide(part,hit?.line)?.id||part[0]?.id||own[0]?.id||targetDraft.previewId;
}
export function peekSong(hit,opts={}){
 const adding=opts.scratchOnly&&addingSongs()?songAdding:null;newChoice({keepMark:hit.id===songState.highlightId});if(adding)adding.choice=choice;
 songState.peekHit=hit;songState.peekSection=opts.section||'';const mine=++songState.peekRequest,startedIn=activeShow(library).id+':'+activeShow(library).activeSceneId,from=previewKey();
 songState.splitLoading=songState.view==='split'&&!songPreviewCache.has(hit.id);
 if(songState.splitLoading)paintSongSplit();
 songState.peeking=(async()=>{
  const loaded=await fetchSongCached(hit.id);
  const song=clone(loaded);
  if(mine!==songState.peekRequest||startedIn!==activeShow(library).id+':'+activeShow(library).activeSceneId)return false;
  songState.splitLoading=false;
  // The song can take seconds to load too: nothing changes in the item once the operator has moved on.
  if(previewKey()!==from||opts.still&&!opts.still()){paintSongSplit();return false;}
  const show=activeShow(library),scene=activeScene(show),kind=itemSummary(draft,deckFor(draft)).kind;
  const existingOne=kind==='Song'&&(draft.songs||[]).length===1?draft.songs[0]:null;
  const inPlace=!opts.scratchOnly&&(kind==='Empty'||!!existingOne&&(existingOne.song.id===song.id||givesWay.has(existingOne.entryId)));
  if(inPlace){
   clearSongScratch();
   // Clicking a section pill or re-clicking the song already in this item just jumps preview without rewriting or saving.
   if(existingOne&&existingOne.song.id===song.id){
    songState.selected=existingOne.song;songState.hit=hit;songState.arrangementId=existingOne.song.arrangementId;
    showMatch(draft,existingOne.entryId,hit,opts);
    renderPreview();renderDeck();
    if(tab==='songs'){syncSongResultsSelection();paintSongSplit();paintSongDetail();}
    return true;
   }
   const wasCommitted=!!existingOne&&existingOne.entryId!==songState.peekEntryId;
   const prevEntry=wasCommitted?clone(existingOne):null,prevSceneName=scene.name,prevTitle=existingOne?.song?.title||'';
   const entry={entryId:crypto.randomUUID(),song};
   cleanDraft({...draft,songs:[entry]});
   if(autoName(scene.name)||scene.name===prevTitle)renameScene(show,show.activeSceneId,song.title);
   draft.songs=[entry];
   setSummaryCache(new WeakMap());
   songState.peekEntryId=entry.entryId;givesWay.add(entry.entryId);songState.selected=song;songState.hit=hit;songState.arrangementId=song.arrangementId;
   showMatch(draft,entry.entryId,hit,opts);
   remember();
   drawArrival(()=>render({panel:tab!=='songs'}));
   if(tab==='songs'){syncSongResultsSelection();paintSongSplit();paintSongDetail();paintSongsInShow();}
   if(wasCommitted&&prevEntry){
    const targetShowId=show.id,targetSceneId=show.activeSceneId;
    toast('Replaced '+prevTitle+' with '+song.title+' in this item.',{action:{label:'Undo',run:()=>{
     const s=library.shows.find(x=>x.id===targetShowId);
     const d=s&&sceneDraft(s,targetSceneId);
     if(!d||d.songs?.length!==1||d.songs[0].entryId!==entry.entryId)return;
     d.songs=[prevEntry];renameScene(s,targetSceneId,prevSceneName);
     if(s.id===library.activeShowId&&s.activeSceneId===targetSceneId){
      setDraft(d);songState.peekEntryId='';songState.selected=prevEntry.song;songState.arrangementId=prevEntry.song.arrangementId;
      draft.previewId=deckFor(draft)[0]?.id||'';setSummaryCache(new WeakMap());
     }
     remember();render();
    }}});
   }
  }else{
   // Non-destructive scratch preview when working in a Scripture or Presentation item: zero stray items added!
   const scDraft=buildScratchDraft(song,song.arrangementId);
   const entryId='scratch-'+song.id;
   setSongScratch({song,hit,entryId,arrangementId:song.arrangementId,draft:scDraft});
   songState.selected=song;songState.hit=hit;songState.arrangementId=song.arrangementId;
   showMatch(scDraft,entryId,hit,opts);
   renderPreview();renderDeck();
   if(tab==='songs'){syncSongResultsSelection();paintSongSplit();paintSongDetail();}
  }
  return true;
 })();
 const peeking=songState.peeking;songState.peekBusy=peeking;
 peeking.catch(()=>{}).then(()=>{if(songState.peekBusy===peeking)songState.peekBusy=null;});
 return peeking;
}
// Sending marks the song as used and clears the temporary peek flag.
export function songWentLive(mark=true){
 const id=live.slides[live.index]?.song?.entryId;if(id)givesWay.add(id);if(!id||id!==songState.peekEntryId)return;
 const entry=mark&&(draft.songs||[]).find(x=>x.entryId===id);if(entry)markSongUsed(entry.song.id);
 songState.peekEntryId='';
}
// A song marked Check first goes to the preview, and only a second press, made with its words in view, sends it.
export const CHECK_FIRST='Check words first — press Shift+Enter again to send';
export const guarded=hit=>hit.status==='reserve'&&settings().checkFirst;
// Sends the song a click has just put in the preview.
async function sendPeeked(hit,base,peeking){
 const mine=choice,opened=await waitOnce(base,()=>peeking,hit);if(opened===null)return false;
 if(opened===false){if(mine!==choice)nothingSent(CHOSE_ELSE,base);return false;}
 if(guarded(hit)){toast(CHECK_FIRST);return false;}
 if(songState.hit?.id!==hit.id){toast(ROW_GONE);return false;}
 return !!(await sendScreen(currentSnapshot(),base,sendInfo(previewDraft())));
}
const peekingToSend=(hit,section='')=>isWaiting()&&!!songState.peekBusy&&songState.peekHit?.id===hit.id&&songState.peekSection===section;
const previewedEntry=()=>{const active=previewDraft();return deckFor(active).find(s=>s.id===active.previewId)?.song?.entryId;};
export const songInPreview=()=>{const shown=previewedEntry();return shown&&previewDraft().songs?.find(x=>x.entryId===shown)?.song.id||'';};
// Opens exactly this song in the preview and sends it. opts are peekSong's; unseen says the preview was out of sight, so
// a song waiting to be checked has not been read yet even if it is the one in there.
export async function sendSong(hit,opts={},base=screenNow()){
 // The same one again while it loads: it goes once.
 if(peekingToSend(hit,opts.section)){await waitOnce(base,null,hit);return false;}
 const active=previewDraft(),shown=previewedEntry(),seen=!opts.unseen&&songInPreview()===hit.id;
 if(seen){newChoice({keepMark:hit.id===songState.highlightId});showMatch(active,shown,hit,opts);if(!songScratch)remember();keepingFocus(()=>{renderPreview();renderDeck();});}
 else{const peek=peekSong(hit,opts),mine=choice,opened=await waitOnce(base,()=>peek,hit);if(!opened){if(mine!==choice)nothingSent(CHOSE_ELSE,base);else if(opts.still&&!opts.still()){if(unchanged(base))nothingSent(TYPED_ON,base);else if(!newerHere(base))toast(SCREEN_CHANGED);}return false;}}
 if(guarded(hit)&&!seen){toast(CHECK_FIRST);return false;}
 const sending=sendScreen(currentSnapshot(),base,sendInfo(previewDraft()));
 // Pressed again before the answer to this send, it is the same press.
 if(songAsked?.hit===hit)Object.assign(songAsked,{goes:true,at:{...songAsked.at,turn}});
 return !!(await sending);
}
// Songs added one after another all go in, in that order: the second is not a newer choice that drops the first. slot is
// the place taken for a song that had to be searched for first (see startAdding).
async function keepSong(hit,slot=null){
 const others=addingSongs()?[...songAdding.songs].filter(x=>x!==slot&&x.still()):[],looked=songScratch?.song.id===hit.id?{...clone(songScratch.song),arrangementId:songScratch.arrangementId}:null;
 // The mark of another song goes at the press. One made while this song loads is newer, and stays.
 if(!slot)dropMark(hit.id);
 if(looked&&!others.length){clearSongScratch();addSongEntry(looked,false,hit);markSongUsed(hit.id);return;}
 const inItem=!looked&&(draft.songs||[]).length===1&&draft.songs[0].song.id===hit.id;
 if(inItem){for(const x of draft.songs||[])if(x.song.id===hit.id)givesWay.delete(x.entryId);songState.peekEntryId='';markSongUsed(hit.id);toast(hit.name+' is in this item.');return;}
 if(others.some(x=>x.id===hit.id)){toast(STILL_ADDING);return;}
 const mine=slot||startAdding(),{run}=mine;mine.id=hit.id;
 try{
  const [loaded]=await Promise.all([looked||fetchSongCached(hit.id),mine.before]);
  if(run.choice!==choice){toast(hit.name+' was not added: '+CHOSE_ELSE);return false;}
  if(activeShow(library).id!==mine.showId)return false;
  addSongEntry(clone(loaded),false,hit);run.choice=choice;markSongUsed(hit.id);
 }finally{mine.end();}
}
// A place in the row of songs being added, taken at the press. before: every song in front of it is in, or given up. A
// place given up early (the same song again, or one that is missing) does not let the next one past those in front.
function startAdding(still=()=>true){
 if(!addingSongs()){newChoice({keepMark:true});songAdding={choice,songs:new Set(),last:null};}
 const run=songAdding,mine={id:'',still,run,before:run.last,showId:activeShow(library).id};
 run.last=new Promise(done=>{mine.end=()=>{run.songs.delete(mine);done(mine.before);};});run.songs.add(mine);return mine;
}
// Enter in the search box always previews the marked song, Shift+Enter sends it and Ctrl+Enter adds it as a new item. The
// song is the one marked when the key was pressed: if a newer search no longer has it, nothing takes its place.
async function topResult(keep,send=false){
 const inBox=document.activeElement===$('#songQuery');
 // With nothing typed, a marked song that is in the preview goes as it stands there, at the section picked since.
 if(markedSong()<0||send&&!songState.query.trim()&&!songState.peekBusy&&songInPreview()===songState.highlightId){if(send)sendFromKeys($('#songQuery'));else if(keep)toast('Mark a song first: type its name, or press ↓.');return;}
 // The same press again while the first still waits: it goes, or is added, once. On its way to the screen it is the same only
 // while nothing has been asked for since and the screen is the one it goes to, or was asked for on.
 const goesOn=({at,goes})=>!goes||movesTurn<=at.turn&&hiddenAt<=at.pressed&&(sameScreen(live,screenFor(at).screen)||!!sendingScreen&&sameScreen(live,sendingScreen));
 const ask={keep,send,marked:songState.highlightMoved?songState.highlightId:'',edits:songState.edits,at:send?screenNow():null},same=k=>k==='at'&&send&&songAsked.send?unchanged(songAsked.at)&&goesOn(songAsked):songAsked[k]===ask[k];
 if((keep||send)&&songAsked?.choice===choice&&Object.keys(ask).every(same)){if(send){setSendAsked(performance.now());songAsked.goes?songAsked.at.pressed=ask.at.pressed:Object.assign(songAsked.at,ask.at);}toast(keep?STILL_ADDING:!songAsked.hit?'Still finding that song.':!songAsked.goes&&guarded(songAsked.hit)?STILL_UNREAD:STILL_LOADING);return;}
 let typedOn=()=>false;const slot=keep?startAdding(()=>!!ask.hit||!typedOn()):null;if(!keep)newChoice({keepMark:true});
 const mine=choice,movedOn=()=>(slot?slot.run.choice:mine)!==choice,base=ask.at||screenNow(),startedIn=deckKey(),asked=songSearchKey(),edits=songState.edits,wantId=songState.highlightMoved||songState.shownFor===asked?songState.highlightId:'';
 // The catalog can take seconds. If the show, the item, the search or (for a send) the screen has changed meanwhile, this
 // Enter was for something else: it does nothing, so it never replaces or sends from the item opened since.
 typedOn=()=>songState.edits!==edits||songSearchKey()!==asked;const still=()=>(keep||deckKey()===startedIn)&&!typedOn()&&(!send||unchanged(base));let sent=false,over;
 if(send)holdMoves(new Promise(done=>{over=done;}),base.pressed);
 const dropped=()=>movedOn()?CHOSE_ELSE:typedOn()?TYPED_ON:'';
 if(!keep)setSongSearch(mine);songAsked=Object.assign(ask,{choice});
 try{
  // The list is searched again only if it is for something else than what is typed now. With no local match, Enter asks
  // the catalog at once instead of waiting for the typing to pause.
  if(songState.shownFor!==asked&&!await searchSongLibrary(false)&&!dropped())return;
  const find=()=>wantId?songState.items.find(s=>s.id===wantId):songState.items[0];
  if(!dropped()&&!find()&&!await searchCatalogSongs()&&!dropped())return;
  // The last wait before it is looked at whether this Enter still counts.
  if(send)await hideBefore(base.pressed);
  const why=dropped();if(why){if(send)nothingSent(why,base);else if(keep)toast('The song was not added: '+why);return;}
  if(!still()){if(send&&!unchanged(base))toast(SCREEN_CHANGED);return;}
  const hit=find();
  if(!hit){if(wantId)toast('That song is no longer in the results, so nothing was '+(send?'sent':keep?'added':'opened')+'. Pick it again.');return;}
  // Found: a song being added goes in, whatever is typed next. One being sent or opened does not.
  ask.hit=hit;const val=$('#songQuery')?.value;
  const work=keep?keepSong(hit,slot):send?sendSong(hit,{still},base):peekSong(hit,{still});ask.choice=choice;
  if(keep){if(await work===false)return;}
  else if(send)sent=await work;
  else await work;
  // Ready for the next search, unless the box was left meanwhile (Esc): the keys are then shortcuts, and stay so.
  const q=$('#songQuery'),now=document.activeElement;if(!q||now!==q&&(inBox||now&&now!==document.body))return;
  q.focus();if(sent&&q.value===val){armSearchArrows(q);songState.justSent=true;}
 }catch(err){toast(err.message);}
 finally{over?.();slot?.end();if(songSearch===mine)setSongSearch(0);if(songAsked===ask)songAsked=null;}
}
function captureTools(){
 const lines=capturedSong()?.sections||[];
 return '<details class="song-tool" id="captureTool" '+(songState.captureOpen?'open':'')+'><summary>Quick capture</summary><p class="small-note">For a song that is not in the library. Enter sends the line to the screen. Shift+Enter starts a new line on the same slide. In an empty box, a number key brings that line back.</p><textarea id="captureLine" rows="2" aria-label="Line being sung" placeholder="Type the line being sung" spellcheck="false"></textarea><div id="captureLines" class="capture-lines">'+captureButtons(lines)+'</div></details>'+
  '<details class="song-tool" id="setlistTool" '+(songState.setlistOpen?'open':'')+'><summary>Setlist</summary><p class="small-note">Paste the first line of each song, one per line, from the praise team.</p><textarea id="setlistText" rows="4" aria-label="Setlist" spellcheck="false">'+e(songState.setlistText)+'</textarea>'+button('Find songs','song-setlist-find')+'<div id="setlistResults"></div></details>';
}
function captureButtons(sections){return sections.map((s,i)=>'<button class="button" data-action="song-capture-again" data-capture-index="'+i+'" title="Send this line again"><b>'+(i+1)+'</b> '+e(s.slides[0].split('\n')[0].slice(0,40))+'</button>').join('')+(sections.length?button('Finish song','song-capture-finish'):'');}
function capturedEntry(){return (draft.songs||[]).find(x=>x.entryId===capture.entryId);}
// The operator may have moved on while a save was running, and a copied item keeps the same entry id, so a song is found
// by the exact show and item it came from.
export function findSongEntry({showId,sceneId,entryId}){
 const show=library.shows.find(s=>s.id===showId);
 return (show&&sceneDraft(show,sceneId))?.songs?.find(x=>x.entryId===entryId)||null;
}
function capturedSong(){return capturedEntry()?.song;}
function paintCapture(){const el=$('#captureLines');if(el)el.innerHTML=captureButtons(capturedSong()?.sections||[]);}
function bindCaptureTools(){
 $('#captureTool').addEventListener('toggle',ev=>{const opened=ev.target.open&&!songState.captureOpen;songState.captureOpen=ev.target.open;if(opened)$('#captureLine').focus();});
 $('#setlistTool').addEventListener('toggle',ev=>{songState.setlistOpen=ev.target.open;});
 $('#setlistText').addEventListener('input',ev=>{songState.setlistText=ev.target.value;});
 $('#captureLine').addEventListener('keydown',ev=>{
  const box=ev.target;if(ev.isComposing||ev.keyCode===229)return;
  if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();ev.stopPropagation();const text=box.value;box.value='';captureSend(text);return;}
  if(!box.value&&/^[1-9]$/.test(ev.key)&&capturedSong()?.sections[Number(ev.key)-1]){ev.preventDefault();captureAgain(Number(ev.key)-1);}
 });
 paintSetlist();
}
// The first line starts a new song in its own item. A later line joins it while that item is the one open.
async function captureSend(text){
 if(!text.trim())return;
 try{
  newChoice();leaveSong();const show=activeShow(library),entry=capturedEntry();
  if(entry){entry.song=addCapturedLine(entry.song,text);cleanDraft(draft);}
  else{
   const song=captureSong(text),added={entryId:crypto.randomUUID(),song};
   setDraft(addContent(show,song.title,d=>{d.songs=[...(d.songs||[]),added];}));setSummaryCache(new WeakMap());capture.entryId=added.entryId;songState.captureOpen=true;
  }
  const line=capturedSong().sections.length-1;
  draft.previewId=deckFor(draft).find(x=>x.song?.entryId===capture.entryId&&x.song.position===line)?.id||draft.previewId;
  remember();
  if(entry){renderPreview();renderDeck();paintCapture();}else{render();$('#captureLine')?.focus();}
  const where={showId:show.id,sceneId:show.activeSceneId,entryId:capture.entryId};
  await putUp(currentSnapshot());saveCapture(where);
 }catch(err){toast(err.message);}
}
async function captureAgain(index){
 const slide=deckFor(draft).find(x=>x.song?.entryId===capture.entryId&&x.song.position===index);if(!slide)return;
 newChoice();leaveSong();draft.previewId=slide.id;remember();renderPreview();renderDeck();await putUp(currentSnapshot());
}
// The song is safe in the show at once. The library copy follows, one save at a time, and the first save gives it its id.
function saveCapture(where){
 capture.saving=capture.saving.then(async()=>{
  const entry=findSongEntry(where);if(!entry||!companionReady())return;
  const song=entry.song,saved=song.source.app==='wordlight';
  const r=await localFetch('/api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song:{...song,id:saved?song.id:undefined},expectedModified:saved?song.source.modified:null})});
  const data=await r.json();if(!r.ok)throw new Error(data.error);
  const current=findSongEntry(where);if(current){current.song={...current.song,id:data.song.id,source:data.song.source};remember();}
 }).catch(()=>toast('This song is safe in the show, but the library copy has not been saved yet.'));
}
function paintSetlist(){
 const el=$('#setlistResults');if(!el)return;
 const rows=songState.setlist;
 el.innerHTML=rows.map((row,i)=>'<div class="setlist-row"><span>'+e(row.line)+'</span>'+(row.hits.length?'<select data-setlist-row="'+i+'" aria-label="Song for '+e(row.line)+'">'+row.hits.map((h,j)=>'<option value="'+j+'" '+(j===row.pick?'selected':'')+'>'+e(h.name)+(h.artist?' · '+e(h.artist):'')+(h.status==='reserve'?' (check first)':'')+'</option>').join('')+'</select>':'<small>Not found: capture it live or type it first</small>')+'</div>').join('')+(rows.some(r=>r.hits.length)?button('Add these songs to the show','song-setlist-add','plus','primary'):'');
 el.querySelectorAll('[data-setlist-row]').forEach(s=>s.addEventListener('change',()=>{rows[Number(s.dataset.setlistRow)].pick=Number(s.value);}));
}
function paintSongDetail(){
 const el=$('#songDetail'),song=songState.selected;if(!el)return;
 if(!song){el.innerHTML='';return;}
 el.innerHTML=songDetailMarkup({song,arrangementId:songState.arrangementId,isLocal,creditLine:songCreditLine(song),tip});
 $('#songArrangement')?.addEventListener('change',ev=>{
  songState.arrangementId=ev.target.value;
  if(songScratch&&songScratch.song.id===song.id){
   songScratch.arrangementId=ev.target.value;
   songScratch.draft=buildScratchDraft(songScratch.song,songScratch.arrangementId);
   songScratch.draft.previewId=deckFor(songScratch.draft)[0]?.id||'';
   renderPreview();renderDeck();paintSongSplit();paintSongDetail();return;
  }
  const entry=(draft.songs||[]).find(x=>x.entryId===songState.peekEntryId)||(draft.songs||[]).find(x=>x.song.id===song.id);
  if(entry){entry.song.arrangementId=ev.target.value;draft.previewId=deckFor(draft).find(x=>x.song?.entryId===entry.entryId)?.id||draft.previewId;remember();renderPreview();renderDeck();}
  paintSongSplit();paintSongDetail();
 });
}
// Review sung songs (this computer only): Check first songs that have been sung are the ones worth reading through.
let songReview={total:0,items:[]};
function paintSongReviewCount(){
 const bar=$('#songReviewBar');if(!bar)return;
 bar.innerHTML=isLocal&&songReview.total?'<button type="button" class="button sm review-open" data-action="song-review-open">Review sung songs <b class="count-badge">'+songReview.total+'</b></button>':'';
}
export async function loadSongReviewCount(){
 if(!isLocal||tab!=='songs')return;
 try{songReview.total=(await songApi('/api/songs/review?limit=0')).total;}catch{return;}
 paintSongReviewCount();
}
export async function openSongReview(){
 songReview=await songApi('/api/songs/review');paintSongReviewCount();
 let d=$('#reviewDialog');if(!d){d=document.createElement('dialog');d.id='reviewDialog';d.setAttribute('aria-labelledby','reviewTitle');document.body.append(d);}
 d.innerHTML=songReviewMarkup(songReview);
 if(!d.open)d.showModal();
}
// Marking a song leaves its words alone, so copies already in the shows stay in step with the library: a later edit from
// one of them must not be refused as out of date.
function markCopiesChecked(id,before,song){
 for(const show of library.shows)for(const scene of show.scenes)for(const entry of sceneDraft(show,scene.id)?.songs||[]){
  if(entry.song.source.app==='wordlight'&&entry.song.source.id===id&&entry.song.source.modified===before){entry.song.source.modified=song.source.modified;entry.song.meta.status=song.meta.status;}
 }
 remember();
}
async function markSongChecked(id){
 const item=songReview.items.find(s=>s.id===id);if(!item)return;
 const r=await localFetch('/api/songs/review/check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,modified:item.modified})});
 const data=await r.json().catch(()=>({}));
 if(!r.ok){if(r.status===409||r.status===404)await openSongReview();throw new Error(data.error||'That song could not be marked.');}
 markCopiesChecked(id,item.modified,data.song);
 forgetCompanionSongs();searchSongLibrary(false);await openSongReview();
 toast('“'+item.title+'” is marked as checked.');
}
export async function handleSongAction(action,t,ev){
 try{
  if(action==='song-fix-live'){await openLyricFix();return;}
  if(action==='song-fix-close'){closeEditor($('#lyricDialog'),ev?.detail<2);return;}
  if(action==='song-fix-save'){await saveLyricFix();return;}
  if(action==='song-review-open'){await openSongReview();return;}
  if(action==='song-review-close'){$('#reviewDialog')?.close();return;}
  if(action==='song-review-check'){await markSongChecked(t.dataset.reviewSong);return;}
  if(action==='song-review-edit'){
   const {song}=await songApi('/api/songs/item?id='+encodeURIComponent(t.dataset.reviewSong));
   setLibraryEdit({...song,meta:{...song.meta,status:'checked'}});openSongEditor('__library__');return;
  }
  if(action==='song-view'){
   const next=t.dataset.view;if(!['cards','compact','split'].includes(next)||next===songState.view)return;
   songState.view=next;try{localStorage.setItem('wordlight-song-view',next);}catch{}
   const vb=$('#songViewBar');if(vb)vb.innerHTML=songViewControlsMarkup(next);
   paintSongResults();paintSongSplit();
   if(next==='split'&&!songState.selected&&songState.items[0]&&!lookupBusy&&!wordSearch)peekSong(songState.items[0],{scratchOnly:true});
   return;
  }
  if(action==='song-scratch-close'){newChoice();clearSongScratch();renderPreview();renderDeck();syncSongResultsSelection();paintSongSplit();return;}
  if(action==='song-scratch-keep'){if(songScratch)await keepSong(songScratch.hit||{id:songScratch.song.id,name:songScratch.song.title});return;}
  if(action==='song-jump-position'){
   const pos=Number(t.dataset.position),active=previewDraft();
   const slide=deckFor(active).find(x=>x.song?.position===pos);if(!slide)return;
   const double=dblIntent('song-pos:'+pos,ev);
   if(double){sendSlideToScreen(slide.id);return;}
   active.previewId=slide.id;pickedSlide(slide.id);if(!songScratch)remember();renderPreview();renderDeck();return;
  }
  if(action==='song-peek-section'){
   const hit=songHit(t),sec=t.dataset.section||'';if(!hit)return;
   const double=dblIntent('song-sec:'+hit.id+':'+sec,ev),base=screenNow();
   if(double){await sendPeeked(hit,base,songState.peeking.catch(()=>false));return;}
   const peeking=peekSong(hit,{section:sec});if(settings().resultClick==='send'&&ev.detail!==0)await sendPeeked(hit,base,peeking);else await peeking;
   return;
  }
  if(action==='song-live-jump'){const i=Number(t.dataset.liveIndex);if(live.slides[i]?.song)await jumpLive(()=>i,true);return;}
  if(action==='song-more'){await searchSongLibrary(true);return;}
  if(action==='song-retry'){forgetCompanionSongs();renderSongs();return;}
  if(action==='song-peek'){
   const hit=songHit(t);if(!hit)return;
   markSong(Number(t.dataset.songIndex)||0);syncSongResultsSelection();
   const double=dblIntent('song-peek:'+hit.id,ev),base=screenNow();
   if(double){
    if(settings().resultClick==='send')return;
    await sendPeeked(hit,base,songState.peeking.catch(()=>false));
    return;
   }
   // One click sends is for the mouse: Enter on a row is a click without one (detail 0), and Enter never sends.
   const peeking=peekSong(hit);if(settings().resultClick==='send'&&ev.detail!==0)await sendPeeked(hit,base,peeking);else await peeking;
   return;
  }
  if(action==='song-keep'){const hit=songHit(t);if(hit)await keepSong(hit);return;}
  if(action==='song-send'){
   const hit=songHit(t),base=screenNow();if(!hit)return;
   // Clicked again while it loads: it goes once.
   await sendPeeked(hit,base,peekingToSend(hit)?null:peekSong(hit));return;
  }
  if(action==='song-capture-query'){const text=songState.query;songState.query='';await captureSend(text);if(tab==='songs')renderSongs();return;}
  if(action==='song-capture-again'){await captureAgain(Number(t.dataset.captureIndex));return;}
  if(action==='song-capture-finish'){
   await capture.saving;const song=capturedSong();capture.entryId='';paintCapture();
   if(song)toast(song.source.app==='wordlight'?'“'+song.title+'” is saved as a draft. Find it under Drafts to check.':'“'+song.title+'” is in this show but not in the library yet. Open it in the editor and press Save.');
   return;
  }
  if(action==='song-setlist-find'){
   const text=songState.setlistFor=songState.setlistText;songState.setlist=[];
   for(const line of setlistLines(text)){
    const d=await songApi('/api/songs?source=wordlight&limit=3&q='+encodeURIComponent(line.slice(0,100)));
    songState.setlist.push({line,hits:d.items,pick:0});
   }
   paintSetlist();return;
  }
  if(action==='song-setlist-add'){
   if(songState.setlistAdding&&songState.setlistAdding===choice){toast(STILL_ADDING);return;}
   // All are loaded before the first is added: a verse or song chosen meanwhile keeps the preview, and the rows stay.
   newChoice();const mine=setSongSearch(songState.setlistAdding=choice),songs=new Map(),failed=[],text=songState.setlistFor;let added=0;
   try{await Promise.all(songState.setlist.map(async row=>{const hit=row.hits[row.pick];if(hit)try{songs.set(row,clone(await fetchSongCached(hit.id)));}catch{failed.push(row);}}));}
   finally{if(songSearch===mine)setSongSearch(0);if(songState.setlistAdding===mine)songState.setlistAdding=0;}
   if(mine!==choice){toast('The songs were not added: '+CHOSE_ELSE+' Press Add again.');return;}
   // Rows leave the list as they are added, so stopping at a limit never adds the same song twice on a second try.
   try{
    for(const row of [...songState.setlist]){
     const hit=row.hits[row.pick];
     if(songs.has(row)){addSongEntry(songs.get(row),false,null,true);markSongUsed(hit.id);added++;}
     songState.setlist=songState.setlist.filter(x=>x!==row||failed.includes(row));
    }
   }catch(err){paintSetlist();throw new Error(added+' added, then stopped: '+err.message);}
   if(!failed.length&&songState.setlistText===text){songState.setlistText='';const box=$('#setlistText');if(box)box.value='';}
   drawArrival(render);paintSetlist();
   toast(added+' song'+(added===1?'':'s')+' added'+(failed.length?'. Not loaded, and still in the list: '+failed.map(row=>row.hits[row.pick].name).join(', ')+'.':', each as its own item.'));return;
  }
  const entryId=t?.dataset.songEntry,index=(draft.songs||[]).findIndex(x=>x.entryId===entryId);
  if(action==='song-preview'&&index>=0){
   clearSongScratch();
   const slide=deckFor(draft).find(x=>x.song?.entryId===entryId);
   if(slide){
    if(dblIntent('song-entry:'+entryId,ev)){sendSlideToScreen(slide.id);return;}
    draft.previewId=slide.id;pickedSlide(slide.id);remember();renderPreview();renderDeck();
   }
   return;
  }
  if(action==='song-remove'&&index>=0){deleteFromItem(()=>removeGroups(draft,['song-'+entryId]));toast('Song removed from this show.',undoAction());return;}
  if(action==='song-new'){
   setPendingNewSong({song:newSong('New song')});openSongEditor('__new__');return;
  }
  if(action==='song-import-open'){openImportGuide();return;}
  if(action==='song-library-export'){downloadJSON(await songApi('/api/songs/library/export'),'Wordlight-song-library');return;}
  if(action==='song-library-import'){chooseFile($('#songLibraryFile'));return;}
  if(action==='song-library-remove'){const id=songState.selected?.source.app==='wordlight'?songState.selected.id:'';if(!id)return;const r=await bgFetch('/api/songs/library/'+encodeURIComponent(id),{method:'DELETE'},10000);if(!r.ok)throw new Error((await r.json()).error);songState.selected=null;await searchSongLibrary(false);paintSongDetail();toast('Removed from your library. Shows that use it keep their copy.');return;}
  if(action==='song-import'){openImportGuide();return;}
  if(action==='song-import-choose'){$('#importDialog')?.close();chooseFile($('#songFile'));return;}
  if(action==='song-import-close'){$('#importDialog')?.close();return;}
  if(action==='song-edit'&&index>=0){openSongEditor(entryId);return;}
  if(action==='song-export'&&index>=0){const song=draft.songs[index].song;downloadJSON(songFile(song),song.title+'.wordlight-song');return;}
  if(action==='song-undo'){undoDeleted('songs');return;}
 }catch(err){toast(err.message);}
}
// While a song is on screen: number keys jump to that verse, C chorus, P pre-chorus, G bridge, T tag, E ending.
// The next matching section after the current slide is used, so repeated choruses advance in order.
export function jumpToSongSection(key){
 const current=live.slides[live.index]?.song;if(!current||live.blank)return false;
 const k=key.toLowerCase(),want=/^[1-9]$/.test(k)?{kind:'verse',number:Number(k)}:{c:{kind:'chorus'},p:{kind:'pre-chorus'},g:{kind:'bridge'},t:{kind:'tag'},e:{kind:'ending'}}[k];
 if(!want)return false;
 if(current.part&&want.number){
  // Lyrics with no section names: the number is the part.
  const inPart=s=>s.song?.entryId===current.entryId&&s.song.part===want.number;
  let index=live.slides.findIndex(s=>inPart(s)&&s.text.trim());if(index<0)index=live.slides.findIndex(inPart);
  if(index<0)toast('This song has no part '+want.number+'.');else jumpLive(()=>index).then(showLiveCard);
  return true;
 }
 const firstPages=live.slides.map((s,i)=>({s,i})).filter(({s})=>s.song?.entryId===current.entryId&&(s.page??1)===1);
 let matches=firstPages.filter(({s})=>(s.song.kind===want.kind||(want.kind==='ending'&&s.song.kind==='outro'))&&(want.number===undefined||s.song.number===want.number));
 // Many songs label their parts "Slide" or a plain "Verse", so the number then means the nth different part.
 if(!matches.length&&want.number){const seen=[];for(const m of firstPages)if(!seen.some(x=>x.s.song.position===m.s.song.position))seen.push(m);if(seen[want.number-1]&&firstPages.every(({s})=>s.song.number===null))matches=[seen[want.number-1]];}
 if(!matches.length){toast('This song has no '+(want.number?'verse '+want.number:want.kind)+'.');return true;}
 jumpLive(()=>(matches.find(m=>m.i>live.index)||matches[0]).i).then(showLiveCard);
 return true;
}
export {songAsked,songAdding};
