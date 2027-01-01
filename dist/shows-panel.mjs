// Shows and what is in them: the shows list, the organizer, the items of a show and the slides picked in the deck.
import {createShow,activeShow,slideGroups,moveGroups,removeGroups,copyGroups,MAX_SHOWS,MAIN_SCENE,activeScene,sceneDraft,switchScene,addScene,renameScene,removeScene,restoreScene,copyShow,moveSlides,removeSlides,copySlides,itemSummary,isEmptyDraft,addItem,moveScene,applyDesignToAll,undoDesignToAll,wordsToAll,undoWordsToAll,planSplit,itemForSlides,splitItem,undoSplit,clearItemDraft,serviceOrder,sundayShow,sundayTitle} from './library.mjs';
import {settings} from './songs.mjs';
import {TRANSLATIONS} from './scripture.mjs';
import {cleanDraft,deckFor} from './core.mjs';
import {downloadJSON,withImages} from './show-files.mjs';
import {setSelectedTextPhrase,deleteFromItem} from './slides-panel.mjs';
import {changeSettings} from './settings-panel.mjs';
import {$,e,clone,icon,setDraft,draft,library,live,setDeckSelecting,deckSelecting,setLastCardClick,dblIntent,resetIntent,songState,songScratch,previewDraft,clearSongScratch,newChoice,deletions,itemUndo,setItemUndo,setSummaryCache,summaryCache,lastRundownHtml,setLastRundownHtml,setTab,isLocal,setDictionary,setWordLookupId,wordLookupId,toast,keepingFocus,remember,sendInfo,screenNow,sendScreen,button,dialogHead,label,input,render,renderPreview,renderDeck,kindLabel,versionLoad,pickedSlide,ROW_GONE,sendItem,airState,airWord,currentSnapshot,liveInCurrentScene,sameLiveVisual,verseIsLive,canMoveLiveVerse,isWaiting,sendPreview,lookupBusy} from './app.js';

let deckSelection=new Set(),removedScene=null;
let itemMenuOpen=false;
let removedShow=null,organizerUndo=null,organizerSelection=new Set(),showSearch='';
export function switchShow(id){
 const show=library.shows.find(s=>s.id===id);if(!show)return;
 clearSongScratch();songState.peekEntryId='';
 newChoice();setWordLookupId(wordLookupId+1);library.activeShowId=id;setDraft(show.draft);
 setSelectedTextPhrase('');setDictionary([]);organizerSelection.clear();deckSelection.clear();organizerUndo=null;setDeckSelecting(false);resetIntent();setTab('slides');
 remember();render();
}
export const drawnNavs=new WeakMap();
export function liveVerseIsHere(screen=live){const slide=screen.slides[screen.index];return (slide?.type==='passage'||slide?.type==='study')&&deckFor(draft).some(s=>s.id===slide.id&&s.text===slide.text);}
export function renderVerseNavigation(){
 const ready=!!(draft.verseRange||(draft.reference.trim()&&TRANSLATIONS.includes(draft.translation.toLowerCase())));
 const nav='<div class="verse-navigation"><button class="button" data-action="verse-prev" title="Puts the previous verse on the live screen" '+(!ready?'disabled':'')+'>'+icon('left')+'Prev verse</button><button class="button" data-action="verse-next" title="Puts the next verse on the live screen" '+(!ready?'disabled':'')+'>Next verse'+icon('chevron')+'</button></div>';
 const message=lookupBusy?'Loading verse…':!ready?'Look up a Bible reference to step through its verses.':draft.verseRange?'':'Steps from the reference and version labels. Pasted text will be replaced.';
 // The buttons are drawn again only when they change, so a live update never replaces one in the middle of a click.
 const panel=$('#panelVerseNav');
 if(panel){
  if(drawnNavs.get(panel)!==nav||!panel.firstElementChild){drawnNavs.set(panel,nav);panel.innerHTML=nav+'<p class="small-note"></p>';}
  const note=panel.lastElementChild;note.textContent=message;note.hidden=!message;
 }
 // Under LIVE they follow the verse on screen, whichever item is open here. The Bible panel's own pair is put away then,
 // so the same two buttons are never on the page twice.
 const bar=$('#verseNav'),own=liveVerseIsHere();
 if(bar){
  const step=(dir,name)=>'<button class="button" data-action="verse-'+dir+'" title="Puts the '+name+' verse on the live screen" '+((own?ready:canMoveLiveVerse(dir==='prev'?-1:1))?'':'disabled')+'>'+(dir==='prev'?icon('left')+'Prev verse':'Next verse'+icon('chevron'))+'</button>';
  const liveNav='<div class="verse-navigation">'+step('prev','previous')+step('next','next')+'</div>';
  if(drawnNavs.get(bar)!==liveNav){drawnNavs.set(bar,liveNav);bar.innerHTML=liveNav;}
  bar.hidden=!own&&!verseIsLive();
  if(panel)panel.hidden=!bar.hidden;
 }
 const lookup=$('#lookupButton');if(lookup)lookup.disabled=lookupBusy;
}
function keepPassage(){
 if(!draft.passage.trim())return toast('Look up or paste a passage first.');
 const source=cleanDraft(clone(draft));source.includePassage=true;
 try{const ids=copyGroups(source,draft,slideGroups(source).filter(g=>g.slides[0].type!=='text').map(g=>g.id));draft.previewId=ids[0]||draft.previewId;setTab('slides');remember();render();toast('Passage kept as editable slides. You can now look up another passage.');}catch(err){toast(err.message);}
}
// Start Sunday: one click for a clean show with this Sunday's date. The show that was open stays in Shows as it is.
export function startSunday(){
 const title=sundayTitle(),already=library.shows.find(s=>s.draft.title===title);
 if(already){switchShow(already.id);$('#showsDialog').close();toast('“'+title+'” was already started, so it is open now.');return;}
 if(library.shows.length>=MAX_SHOWS)throw new Error('Your library has reached 100 shows. Export and remove unused shows first.');
 const from=activeShow(library),show=sundayShow(from,{order:settings().sundayOrder});
 library.shows.push(show);switchShow(show.id);$('#showsDialog').close();
 toast('“'+title+'” is ready with '+show.scenes.length+' empty item'+(show.scenes.length===1?'':'s')+'. “'+(from.draft.title||'Untitled show')+'” is kept in Shows. The screen is unchanged.');
}
function sundayTools(){
 const order=settings().sundayOrder;
 return '<section class="sunday-start"><div><strong>'+e(sundayTitle())+'</strong><p class="small-note">'+(order.length?'Uses your saved Sunday order: ':'Uses the items of the show that is open, without last week’s slides: ')+e((order.length?order:serviceOrder(activeShow(library))).join(', '))+'.</p></div>'+
  '<div class="sunday-buttons">'+button('Start Sunday','start-sunday','plus','primary')+(isLocal?button(order.length?'Update saved order':'Save this order','save-sunday-order')+(order.length?button('Forget saved order','forget-sunday-order'):''):'')+'</div></section>';
}
async function saveSundayOrder(order){
 if(!await changeSettings({sundayOrder:order})){toast('The order was not saved. Try again.');return;}
 renderShows();
 toast(order.length?'Saved. Start Sunday now always uses these '+order.length+' items.':'Start Sunday now uses the items of the show that is open.');
}
export function renderShows(){
 const dialog=$('#showsDialog');
 dialog.innerHTML=dialogHead('Shows','showsTitle','close-shows','Close shows')+sundayTools()+'<div class="show-library-tools">'+input('newShowName','','placeholder="e.g. Sunday service" maxlength="100" aria-label="New show name"')+button('Create show','new-show','plus')+'</div><div class="show-library-tools">'+input('showSearch',showSearch,'placeholder="Search shows…" aria-label="Search shows"')+button('Import shows','import','upload')+button('Export library','export-library','download')+(isLocal?button('Service log','service-log-open','book'):'')+'</div><p class="small-note">Saved '+(isLocal?'on this computer':'in this browser/profile')+'. Export the library for a backup or to move all shows to another computer.</p>'+(removedShow?button('Undo removed show','undo-show'):'')+'<div id="showList" class="show-list"></div>';
 $('#showSearch').addEventListener('input',ev=>{showSearch=ev.target.value;renderShowList();});
 $('#newShowName').addEventListener('keydown',ev=>{if(ev.key==='Enter')handleShowAction('new-show');});
 renderShowList();
}
const showOnAir=id=>live.showId===id&&!live.blank&&live.slides.length>0;
function renderShowList(){
 const shows=library.shows.filter(s=>s.draft.title.toLowerCase().includes(showSearch.toLowerCase()));
 $('#showList').innerHTML=shows.length?shows.map(s=>'<article class="show-row '+(s.id===library.activeShowId?'active':'')+'"><div class="show-symbol">'+icon('screen')+'</div><div class="show-details"><input class="input show-name" data-show-name="'+e(s.id)+'" value="'+e(s.draft.title)+'" maxlength="100" aria-label="Rename '+e(s.draft.title)+'"><p class="small-note">'+s.scenes.length+' item'+(s.scenes.length===1?'':'s')+(showOnAir(s.id)?' <span class="live-tag">'+airWord()+'</span>':'')+'</p></div><div class="show-row-actions">'+(s.id===library.activeShowId?'<span class="current-badge">Current</span>':'<button class="button" data-action="open-show" data-show-id="'+e(s.id)+'">Open</button>')+'<button class="button" data-action="duplicate-show" data-show-id="'+e(s.id)+'">Duplicate</button><button class="button quiet-danger" data-action="remove-show" data-show-id="'+e(s.id)+'" '+(library.shows.length===1?'disabled':showOnAir(s.id)?'disabled title="Cannot remove the show currently on air"':'')+'>Remove</button></div></article>').join(''):'<p class="empty-list">No shows match your search.</p>';
 document.querySelectorAll('[data-show-name]').forEach(el=>el.addEventListener('change',()=>{const s=library.shows.find(s=>s.id===el.dataset.showName);s.draft.title=el.value.trim()||'Untitled show';s.updated=Date.now();remember();render();renderShowList();}));
}
function openOrganizer(){
 organizerSelection.clear();organizerUndo=null;renderOrganizer();$('#organizeDialog').showModal();
}
export function renderOrganizer(){
 const groups=slideGroups(draft);
 organizerSelection=new Set([...organizerSelection].filter(id=>groups.some(g=>g.id===id)));
 $('#organizeDialog').innerHTML=dialogHead('Organize slides','organizeTitle','close-organizer','Close slide organizer')+'<p class="hint">Select slides to move or copy together. Continuation pages stay with their slide. Every verse in a range can be selected and organized separately.</p><div class="organizer-toolbar"><label><input type="checkbox" id="selectAllSlides" '+(groups.length&&organizerSelection.size===groups.length?'checked':'')+'> Select all</label><span id="selectedCount"></span>'+button('Earlier','bulk-earlier')+button('Later','bulk-later')+button('Duplicate','bulk-duplicate')+button('Delete selected slides','bulk-remove','','danger')+(organizerUndo?button('Undo move','bulk-undo'):'')+(deletions.size?button('Undo delete','undo-preview'):'')+'</div><div class="organizer-transfer"><label for="copyDestination">Copy or move selected to</label><select id="copyDestination">'+destinationOptions()+'</select>'+button('Copy slides','bulk-copy')+button('Move slides','bulk-move')+'</div><div class="organizer-list">'+(groups.length?groups.map((g,i)=>'<div class="organizer-row"><label class="organizer-check"><input type="checkbox" data-group="'+e(g.id)+'" '+(organizerSelection.has(g.id)?'checked':'')+' aria-label="Select '+e(g.title)+'"><span class="index">'+String(i+1).padStart(2,'0')+'</span></label><div class="organizer-description"><strong>'+e(g.title)+'</strong><p>'+e(g.slides.map(s=>s.text).join(' ').slice(0,130))+'</p><span class="small-note">'+g.kind+' · '+g.slides.length+' screen'+(g.slides.length===1?'':'s')+'</span></div><button class="button" data-action="edit-group" data-group-id="'+e(g.id)+'">Edit</button></div>').join(''):'<p class="empty-list">This show is empty. Add a text slide or a Bible passage to get started.</p>')+'</div><p class="small-note">Copying a Bible block creates editable text slides, so a show can contain several passages.</p>';
 $('#selectAllSlides').addEventListener('change',ev=>{organizerSelection=new Set(ev.target.checked?groups.map(g=>g.id):[]);renderOrganizer();});
 document.querySelectorAll('[data-group]').forEach(el=>el.addEventListener('change',()=>{if(el.checked)organizerSelection.add(el.dataset.group);else organizerSelection.delete(el.dataset.group);updateOrganizerControls();}));
 updateOrganizerControls();
}
function updateOrganizerControls(){
 $('#selectedCount').textContent=organizerSelection.size+' selected';
 for(const action of ['bulk-earlier','bulk-later','bulk-duplicate','bulk-remove','bulk-copy','bulk-move'])for(const el of document.querySelectorAll('#organizeDialog [data-action="'+action+'"]'))el.disabled=!organizerSelection.size;
 const all=$('#selectAllSlides'),count=slideGroups(draft).length;all.checked=count>0&&organizerSelection.size===count;all.indeterminate=organizerSelection.size>0&&organizerSelection.size<count;
}
export function handleShowAction(action,t){
 if(!['shows','close-shows','start-sunday','save-sunday-order','forget-sunday-order','new-show','open-show','duplicate-show','remove-show','undo-show','export-library','organize','close-organizer','bulk-earlier','bulk-later','bulk-duplicate','bulk-remove','bulk-undo','bulk-copy','bulk-move','edit-group'].includes(action))return false;
 try{
 if(action==='shows'){renderShows();$('#showsDialog').showModal();}
 else if(action==='close-shows')$('#showsDialog').close();
 else if(action==='start-sunday')startSunday();
 else if(action==='save-sunday-order')saveSundayOrder(serviceOrder(activeShow(library)));
 else if(action==='forget-sunday-order')saveSundayOrder([]);
 else if(action==='export-library'){remember();withImages(library,library.shows).then(file=>downloadJSON(file,'Wordlight-show-library'),err=>toast(err.message));}
 else if(action==='new-show'||action==='duplicate-show'){
  if(library.shows.length>=MAX_SHOWS)throw new Error('Your library has reached 100 shows. Export and remove unused shows first.');
  const source=action==='duplicate-show'?library.shows.find(s=>s.id===t.dataset.showId):null;
  const name=source?source.draft.title+' (copy)':$('#newShowName').value.trim()||'Untitled show';
  const show=source?copyShow(source,name):createShow(name);library.shows.push(show);switchShow(show.id);$('#showsDialog').close();toast('Show created. Add slides when ready.');
 }else if(action==='open-show'){switchShow(t.dataset.showId);$('#showsDialog').close();}
 else if(action==='remove-show'){
  if(library.shows.length<=1)throw new Error('Keep at least one show in your library.');
  if(showOnAir(t.dataset.showId))throw new Error('Cannot remove the show currently on air.');
  const index=library.shows.findIndex(s=>s.id===t.dataset.showId);removedShow={show:library.shows[index],index};library.shows.splice(index,1);
  if(library.activeShowId===removedShow.show.id)switchShow(library.shows[Math.min(index,library.shows.length-1)].id);else{remember();render();}
  renderShows();toast('Show removed from library. Undo is available here. The audience screen is unchanged.');
 }else if(action==='undo-show'){
  if(removedShow){if(library.shows.length>=MAX_SHOWS)throw new Error('Remove a show before restoring this one.');library.shows.splice(removedShow.index,0,removedShow.show);removedShow=null;remember();render();renderShows();}
 }else if(action==='organize')openOrganizer();
 else if(action==='close-organizer')$('#organizeDialog').close();
 else if(action==='edit-group'){
  const g=slideGroups(draft).find(g=>g.id===t.dataset.groupId);newChoice();draft.previewId=g.slides[0].id;setTab(g.slides[0].song?'songs':g.slides[0].type==='text'?'slides':g.slides[0].note?'words':'passage');$('#organizeDialog').close();remember();render();
 }else if(action==='bulk-undo'){
  if(organizerUndo){
   setDraft(cleanDraft(organizerUndo.source));activeShow(library).draft=draft;
   // A move also put copies in another scene or show; put that destination back as it was.
   if(organizerUndo.target){const before=cleanDraft(organizerUndo.targetBefore);for(const key of Object.keys(organizerUndo.target))delete organizerUndo.target[key];Object.assign(organizerUndo.target,before);organizerUndo.targetShow.updated=Date.now();}
   organizerUndo=null;remember();render();if($('#organizeDialog').open)renderOrganizer();
  }
 }else{
  let notice='';const selected=[...organizerSelection];if(!selected.length)throw new Error('Select one or more slides first.');
  if(action==='bulk-earlier'||action==='bulk-later'){organizerUndo=null;moveGroups(draft,selected,action==='bulk-earlier'?-1:1);}
  if(action==='bulk-remove'){organizerUndo=null;deleteFromItem(()=>removeGroups(draft,selected));organizerSelection.clear();notice=selected.length+' item'+(selected.length===1?'':'s')+' deleted. Undo delete is available.';}
  if(action==='bulk-duplicate'){organizerUndo=null;organizerSelection=new Set(copyGroups(draft,draft,selected));}
  if(action==='bulk-copy'||action==='bulk-move'){
   const target=bulkDestination(t?.closest('.bulk-bar,.organizer-transfer')?.querySelector('select')?.value);
   if(!target)throw new Error('Choose a destination item or show first.');
   const before=action==='bulk-move'?{source:clone(draft),target:target.draft,targetBefore:clone(target.draft),targetShow:target.show}:null;
   const ids=copyGroups(draft,target.draft,selected);target.show.updated=Date.now();
   if(before){removeGroups(draft,selected);organizerSelection.clear();organizerUndo=before;notice=selected.length+' item'+(selected.length===1?'':'s')+' moved to '+target.label+'. Undo move puts them back.';}
   else{organizerUndo=null;notice=ids.length+' slide'+(ids.length===1?'':'s')+' copied to '+target.label+'.';}
  }
  setLastCardClick(null);remember();render();if($('#organizeDialog').open)renderOrganizer();if(notice)toast(notice);
 }
 }catch(err){toast(err.message);}
 return true;
}
// Deck selection, bulk bar, double-click send and scenes.
export function toggleDeckSelection(slideId){
 if(!deckFor(draft).some(s=>s.id===slideId))return;
 setDeckSelecting(true);setLastCardClick(null);
 if(deckSelection.has(slideId))deckSelection.delete(slideId);else deckSelection.add(slideId);
 renderDeck();
}
// Removes page-level deletions and positions for pages whose text was just edited, since the pages change.
export function forgetPages(prefix){
 const stale=id=>id.startsWith(prefix)&&/\d$/.test(id);
 draft.excludedSlides=(draft.excludedSlides||[]).filter(id=>!stale(id));draft.slideOrder=(draft.slideOrder||[]).filter(id=>!stale(id));
}
export async function sendSlideToScreen(id,base=screenNow(),whole=false){
 const active=previewDraft();
 if(!deckFor(active).some(s=>s.id===id)){toast(ROW_GONE);return false;}
 // Pressed again on the same card while it waits for the other version.
 if(versionLoad&&active.previewId===id&&isWaiting())return sendPreview(base);
 active.previewId=id;pickedSlide(id);
 if(!songScratch)remember();
 keepingFocus(()=>{renderPreview();renderDeck();});
 // Another version of this passage is on its way: this verse goes in that one, as from anywhere else.
 if(versionLoad)return sendPreview(base);
 return !!(await sendScreen(currentSnapshot(id),base,sendInfo(active,id,whole)));
}
function destinationOptions(){
 const show=activeShow(library);
 return '<option value="">Choose an item or show…</option>'+
  show.scenes.filter(s=>s.id!==show.activeSceneId).map(s=>'<option value="scene:'+e(s.id)+'">Item: '+e(s.name)+'</option>').join('')+
  library.shows.filter(s=>s.id!==show.id).map(s=>'<option value="show:'+e(s.id)+'">Show: '+e(s.draft.title)+' ('+e(activeScene(s).name)+')</option>').join('');
}
function bulkDestination(value){
 const [kind,id]=String(value||'').split(/:(.*)/),show=activeShow(library);
 if(kind==='scene'&&id!==show.activeSceneId){const scene=show.scenes.find(s=>s.id===id),target=scene&&sceneDraft(show,id);return target?{draft:target,show,label:'item '+scene.name}:null;}
 if(kind==='show'&&id!==show.id){const other=library.shows.find(s=>s.id===id);return other?{draft:other.draft,show:other,label:other.draft.title+' ('+activeScene(other).name+')'}:null;}
 return null;
}
export function renderBulkBar(){
 const el=$('#bulkBar');if(!el)return;
 const toggle=$('#deckSelectToggle');if(toggle){toggle.textContent=deckSelecting?'Done selecting':'Select slides';toggle.setAttribute('aria-pressed',String(deckSelecting));}
 if(!deckSelecting){el.innerHTML='';return;}
 const deck=deckFor(draft),ids=new Set(deck.map(s=>s.id));for(const id of [...deckSelection])if(!ids.has(id))deckSelection.delete(id);
 const none=deckSelection.size?'':' disabled',value=el.querySelector('select')?.value||'';
 el.innerHTML='<div class="bulk-bar" role="toolbar" aria-label="Selected slides"><strong>'+deckSelection.size+' of '+deck.length+' slide'+(deck.length===1?'':'s')+' selected</strong>'+
  '<button class="button" data-action="deck-all">Select all</button><button class="button" data-action="deck-clear"'+(deckSelection.size?'':' disabled')+'>Clear</button>'+
  '<button class="button" data-action="page-earlier"'+none+'>Earlier</button><button class="button" data-action="page-later"'+none+'>Later</button><button class="button" data-action="page-duplicate"'+none+'>Duplicate</button><button class="button danger" data-action="page-remove"'+none+'>Delete</button>'+
  (organizerUndo?'<button class="button" data-action="bulk-undo">Undo move</button>':'')+
  '<label class="bulk-destination"><span>To</span><select aria-label="Copy or move selected slides to">'+destinationOptions()+'</select></label><button class="button" data-action="page-copy"'+none+'>Copy</button><button class="button" data-action="page-move"'+none+'>Move</button>'+
  '<button class="button" data-action="deck-select">Done</button></div><p class="small-note bulk-note">Click slides to select them. Each slide is selected on its own, including each verse, each blank-line section and each continuation page. Copies become editable text slides. Organize slides works with whole items instead.</p>';
 const select=el.querySelector('select');if(select&&[...select.options].some(o=>o.value===value))select.value=value;
}
// Rundown: the show's items (stored as scenes) in order, in the left column. Choosing one changes the preview only;
// LIVE marks the item whose slide is on screen. Item actions are folded away under the list.
export function liveItemId(show){return live.showId===show.id&&!live.blank?(live.sceneId||MAIN_SCENE):'';}
// The live slide's id only when the live screen came from this item; ids such as passage-0 repeat between items.
function liveSlideIdFor(){return liveInCurrentScene()?live.slides[live.index]?.id||'':'';}
// The current item uses the studio's cached deck; other items keep their summary until an action changes them.
// The item a passage or text slide last went into, for each show.
export const lastSlidesItem=new Map();
// Opens the item the next passage or text slide belongs in, making one only when the show has none.
export function openItemForSlides(kind){
 const show=activeShow(library),item=itemForSlides(show,kind,lastSlidesItem.get(show.id));
 if(!item){addItem(show,'');forgetItemEdits();}else if(item.id!==show.activeSceneId){switchScene(show,item.id);forgetItemEdits();}
 setDraft(show.draft);setSummaryCache(new WeakMap());lastSlidesItem.set(show.id,show.activeSceneId);
}
// Undo and selections belong to the item they were made in, so leaving it drops them.
export function forgetItemEdits(){
 organizerSelection.clear();deckSelection.clear();organizerUndo=null;setDeckSelecting(false);setLastCardClick(null);
}
export function summaryOf(show,scene){
 if(scene.id===show.activeSceneId)return itemSummary(draft,deckFor(draft));
 let s=summaryCache.get(scene.draft);if(!s){s=itemSummary(scene.draft);summaryCache.set(scene.draft,s);}return s;
}
// After a new lookup in the item that is live, the screen still shows the old passage: the tag says "was live" then.
function liveStillIn(show,scene){
 const onScreen=live.slides[live.index];if(!onScreen)return true;
 const deck=scene.id===show.activeSceneId?deckFor(draft):deckFor(scene.draft);
 return deck.some(x=>x.id===onScreen.id&&x.text===onScreen.text);
}
// The caption under the preview says when it shows the very slide that is on screen, or when previewing a scratch song.
export function updatePreviewCaption(){
 const cap=$('#previewCaption');if(!cap)return;
 if(songScratch){
  const tag='scratch:'+songScratch.song.id;
  if(cap.dataset.same!==tag){
   cap.dataset.same=tag;
   cap.innerHTML=icon('eye')+'<span>Previewing <strong>'+e(songScratch.song.title)+'</strong> · not in show</span> <button type="button" class="link-button" data-action="song-scratch-keep">+ Add item</button> <button type="button" class="link-button" data-action="song-scratch-close">Back</button>';
  }
  return;
 }
 const says=!live.blank&&live.clearText&&live.slides[live.index]?'Words cleared on screen':sameLiveVisual(deckFor(draft).find(x=>x.id===draft.previewId))?'Same as on screen':'Preview only';
 if(cap.dataset.same!==says){cap.dataset.same=says;cap.innerHTML=icon('eye')+'<span>'+says+'</span>';}
}
export function renderSceneBar(){
 const el=$('#rundown');if(!el)return;
 // A live change can redraw the list while a row has focus; focus returns to the same row.
 const had=document.activeElement?.closest?.('#rundown [data-action]'),focusKey=had?had.dataset.action+'|'+(had.dataset.item||''):'';
 const show=activeShow(library),liveId=liveItemId(show),hiddenId=live.blank&&live.showId===show.id&&live.slides[live.index]?live.sceneId||MAIN_SCENE:'',scene=activeScene(show),current=summaryOf(show,scene);
 const many=show.scenes.length>1;
 const rows=show.scenes.map((s,idx)=>{
  const {kind,count}=summaryOf(show,s),selected=s.id===show.activeSceneId;
  const kindCls=kind.toLowerCase();
  const quick=many?'<span class="item-quick">'+(idx>0?'<button type="button" class="item-qbtn" data-action="item-row-up" data-item="'+e(s.id)+'" title="Move up" aria-label="Move '+e(s.name)+' up">↑</button>':'')+(idx<show.scenes.length-1?'<button type="button" class="item-qbtn" data-action="item-row-down" data-item="'+e(s.id)+'" title="Move down" aria-label="Move '+e(s.name)+' down">↓</button>':'')+'<button type="button" class="item-qbtn danger" data-action="item-row-remove" data-item="'+e(s.id)+'" title="Remove item" aria-label="Remove '+e(s.name)+'">×</button></span>':'';
  return '<li class="item-li'+(selected?' selected':'')+'"><button type="button" class="item-row'+(selected?' selected':'')+'" data-action="item-open" data-item="'+e(s.id)+'"'+(selected?' aria-current="true"':'')+' title="Click to preview · Double-click to send to screen"><span class="item-kind kind-'+kindCls+'">'+kindLabel(kind)+'</span><span class="item-name">'+e(s.name)+'</span><span class="item-count">'+count+'</span>'+(s.id===hiddenId?'<span class="item-hidden" title="This item is cued behind a hidden screen">'+(airState()==='stale'?airWord():live.blankBlack?'BLACK':'HIDDEN')+'</span>':s.id===liveId?(liveStillIn(show,s)?'<span class="item-live"'+(live.clearText?' title="Words cleared · background kept"':'')+'>'+airWord()+'</span>':'<span class="item-was-live" title="The screen still shows what was sent from this item before it changed">was live</span>'):'')+'</button>'+quick+'</li>';
 }).join('');
 const plan=current.kind==='Mixed'?planSplit(draft,liveSlideIdFor(show)):null;
 const split=!plan?'':plan.error?'<p class="small-note">'+e(plan.error)+'</p>':'<p class="small-note">Split into '+plan.pieces.length+' items: '+e(plan.pieces.map(p=>(p.kind==='Song'?p.name:p.kind)+' ('+p.count+')').join(', '))+'.</p>'+button('Split into items','item-split');
 const html='<div class="rundown-head"><h3 class="section-title">Items</h3><div class="rundown-head-actions">'+(liveId&&liveId!==show.activeSceneId&&show.scenes.some(s=>s.id===liveId)?button('Live item','item-live'):'')+button('New item','item-new','plus')+'</div></div>'+
  '<ol class="item-list">'+rows+'</ol>'+(itemUndo?.showId===show.id?button(itemUndo.label,'item-undo'):'')+
  '<details class="item-actions"'+(itemMenuOpen?' open':'')+'><summary>Item settings &amp; bulk style</summary>'+label('Item name','itemName')+input('itemName',scene.name,'maxlength="80"')+
  '<div class="item-buttons">'+button('Earlier','item-earlier')+button('Later','item-later')+button('Duplicate','item-duplicate')+'<button class="button" data-action="item-clear"'+(isEmptyDraft(draft)?' disabled':'')+' title="Clear slides from this item so it can hold a song, verse or presentation">Clear item</button><button class="button danger" data-action="item-remove"'+(show.scenes.length<2?' disabled':'')+'>Remove</button></div>'+split+
  '<div class="item-buttons">'+button('Apply design to all items','item-design-all')+button('Apply word styles to all','item-words-all')+'</div><p class="small-note">Click an item to preview; double-click to send its first slide straight to screen.</p></details>';
 if(el.firstElementChild&&html===lastRundownHtml)return;
 const listTop=el.querySelector('.item-list')?.scrollTop||0;
 setLastRundownHtml(html);el.innerHTML=html;
 // The list keeps its scroll when redrawn and moves only enough to show the current item.
 el.querySelector('.item-list').scrollTop=listTop;revealCurrentItem();
 el.querySelector('.item-actions').addEventListener('toggle',ev=>{itemMenuOpen=ev.target.open;});
 $('#itemName').addEventListener('change',ev=>{const cur=activeShow(library);renameScene(cur,cur.activeSceneId,ev.target.value);remember();renderSceneBar();});
 if(focusKey){const [action,item]=focusKey.split('|');[...el.querySelectorAll('[data-action]')].find(b=>b.dataset.action===action&&(b.dataset.item||'')===item)?.focus({preventScroll:true});}
}
// After an action that changes items: the current draft may be another one, and other items' summaries may change.
// Scrolls only the Items list, and only as far as needed to show the current item (also after the window is resized).
export function revealCurrentItem(){
 const list=$('#rundown .item-list'),row=list?.querySelector('.item-row.selected')?.parentElement;if(!row)return;
 if(row.offsetTop<list.scrollTop)list.scrollTop=row.offsetTop;else if(row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=row.offsetTop+row.offsetHeight-list.clientHeight;
}
function afterItemChange(message){
 clearSongScratch();songState.peekEntryId='';
 const show=activeShow(library);setDraft(show.draft);setSummaryCache(new WeakMap());
 newChoice();setWordLookupId(wordLookupId+1);organizerSelection.clear();deckSelection.clear();organizerUndo=null;setDeckSelecting(false);resetIntent();
 remember();render();if(message)toast(message);
}
export function handleItemAction(action,t,ev){
 const show=activeShow(library),keep=(label,undo)=>{setItemUndo({showId:show.id,label,undo});};
 try{
  if(action==='item-open'){
   const id=t.dataset.item,double=dblIntent('item:'+id,ev);
   if(double)sendItem(id);else changeScene(id,{quiet:true});
   return;
  }
  if(action==='item-row-up'||action==='item-row-down'){moveScene(show,t.dataset.item,action==='item-row-up'?-1:1);remember();renderSceneBar();return;}
  if(action==='item-row-remove'){const target=show.scenes.find(s=>s.id===t.dataset.item);if(!target||show.scenes.length<2)return;const name=target.name,removed=removeScene(show,target.id);keep('Undo remove',()=>restoreScene(show,removed));afterItemChange(name+' removed. Undo is under Items.');return;}
  if(action==='item-live'){const id=liveItemId(show);if(show.scenes.some(s=>s.id===id))changeScene(id,{quiet:true});return;}
  if(action==='item-new'){addItem(show,'');afterItemChange();return;}
  if(action==='item-duplicate'){const scene=addScene(show,activeScene(show).name+' copy',draft);switchScene(show,scene.id);afterItemChange('Item duplicated.');return;}
  if(action==='item-earlier'||action==='item-later'){moveScene(show,show.activeSceneId,action==='item-earlier'?-1:1);remember();renderSceneBar();return;}
  if(action==='item-clear'){
   if(isEmptyDraft(draft))return;
   const targetId=show.activeSceneId,name=activeScene(show).name,prev=clearItemDraft(show);
   keep('Undo clear',()=>{
    const sc=show.scenes.find(s=>s.id===targetId);if(!sc)return;
    if(show.activeSceneId===targetId)show.draft=clone(prev);else sc.draft=clone(prev);
    show.updated=Date.now();
   });
   afterItemChange(name+' cleared. Pick a song, verse or slide for it. Undo is under Items.');
   return;
  }
  if(action==='item-remove'){const name=activeScene(show).name,removed=removeScene(show,show.activeSceneId);keep('Undo remove',()=>restoreScene(show,removed));afterItemChange(name+' removed. Undo is under Items.');return;}
  if(action==='item-split'){const undo=splitItem(show,liveSlideIdFor(show));keep('Undo split',()=>undoSplit(show,undo));afterItemChange('Split into '+undo.pieceIds.length+' items.');return;}
  if(action==='item-design-all'){const before=applyDesignToAll(show);keep('Undo design for all items',()=>undoDesignToAll(show,before));afterItemChange('This design is now used in every item.');return;}
  if(action==='item-words-all'){const before=wordsToAll(show);keep('Undo word styles for all items',()=>undoWordsToAll(show,before));afterItemChange('These word styles are now in every item.');return;}
  if(action==='item-undo'&&itemUndo?.showId===show.id){const undo=itemUndo.undo;setItemUndo(null);undo();afterItemChange('Undone.');}
 }catch(err){toast(err.message);}
}
export function changeScene(id,opts={}){
 const show=activeShow(library);
 newChoice();const wasScratch=!!songScratch;clearSongScratch();songState.peekEntryId='';
 if(id===show.activeSceneId){if(wasScratch)render();return;}
 setWordLookupId(wordLookupId+1);switchScene(show,id);setDraft(show.draft);
 if(!['Song','Empty'].includes(itemSummary(draft,deckFor(draft)).kind))lastSlidesItem.set(show.id,show.activeSceneId);
 setSelectedTextPhrase('');setDictionary([]);organizerSelection.clear();deckSelection.clear();organizerUndo=null;setDeckSelecting(false);setLastCardClick(null);
 remember();render();
 if(!opts.quiet)toast(activeScene(show).name+' is in the preview.');
}
export function handleDeckAction(action,t){
 if(!['deck-select','deck-all','deck-clear','page-earlier','page-later','page-duplicate','page-remove','page-copy','page-move','scene-new','scene-duplicate','scene-remove','scene-undo'].includes(action))return false;
 setLastCardClick(null);
 try{
  const show=activeShow(library),selected=[...deckSelection];
  if(action==='deck-select'){setDeckSelecting(!deckSelecting);if(!deckSelecting)deckSelection.clear();renderDeck();}
  else if(action==='deck-all'){deckSelection=new Set(deckFor(draft).map(s=>s.id));renderDeck();}
  else if(action==='deck-clear'){deckSelection.clear();renderDeck();}
  else if(action.startsWith('page-')){
   if(!selected.length)throw new Error('Select one or more slides first.');
   let notice='';const many=n=>n+' slide'+(n===1?'':'s');
   if(action==='page-earlier'||action==='page-later'){organizerUndo=null;moveSlides(draft,selected,action==='page-earlier'?-1:1);}
   if(action==='page-duplicate'){organizerUndo=null;deckSelection=new Set(copySlides(draft,draft,selected));notice=many(selected.length)+' duplicated as editable text slides.';}
   if(action==='page-remove'){organizerUndo=null;deleteFromItem(()=>removeSlides(draft,selected));deckSelection.clear();notice=many(selected.length)+' deleted. Undo delete is available.';}
   if(action==='page-copy'||action==='page-move'){
    const target=bulkDestination(t?.closest('.bulk-bar')?.querySelector('select')?.value);if(!target)throw new Error('Choose a destination item or show first.');
    const before=action==='page-move'?{source:clone(draft),target:target.draft,targetBefore:clone(target.draft),targetShow:target.show}:null;
    copySlides(draft,target.draft,selected);target.show.updated=Date.now();setSummaryCache(new WeakMap());
    if(before){removeSlides(draft,selected);deckSelection.clear();organizerUndo=before;notice=many(selected.length)+' moved to '+target.label+'. Undo move puts them back.';}
    else{organizerUndo=null;notice=many(selected.length)+' copied to '+target.label+'.';}
   }
   remember();render();if(notice)toast(notice);
  }
  else if(action==='scene-new'||action==='scene-duplicate'){
   const scene=addScene(show,action==='scene-duplicate'?activeScene(show).name+' copy':'',action==='scene-duplicate'?draft:null);
   changeScene(scene.id);toast(action==='scene-duplicate'?'Saved as a new scene. The previous scene is kept as it was.':'New scene created. The screen is unchanged.');
  }else if(action==='scene-remove'){
   const name=activeScene(show).name;removedScene={showId:show.id,removed:removeScene(show,show.activeSceneId)};
   setDraft(show.draft);organizerSelection.clear();deckSelection.clear();organizerUndo=null;setDeckSelecting(false);remember();render();toast(name+' removed. Undo is available beside the scene list.');
  }else if(action==='scene-undo'){
   if(removedScene?.showId===show.id){restoreScene(show,removedScene.removed);removedScene=null;remember();renderSceneBar();toast('Scene restored.');}
  }
 }catch(err){toast(err.message);}
 return true;
}
export {deckSelection};
