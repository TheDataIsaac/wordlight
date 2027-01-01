// Choosing a passage without typing it all: the book, chapter and verse picker, and completing a book name.
import {suggestBooks,withBook,matchingBooks,completeBook} from './reference.mjs';
import {pickerBooks,pickVerse,selectionReference,chapterReference,versesIn,readRecent} from './picker.mjs';
import {currentKey,quietChange} from './bible-versions.mjs';
import {$,e,icon,draft,dblIntent,previewDraft,wordSearch,FINDING_PASSAGE,sayDropped,dropSong,tab,setTab,toast,toSend,sendFound,sendInfo,screenNow,sendScreen,button,dialogHead,render,wantedLookup,hasPassage,previewsPassage,guessInBox,showGuess,sendVersion,lookupPassage,openVerseResult,verseMark,verseRows,markVerse,sendVerseResult,currentSnapshot,sendFromKeys,armSearchArrows} from './app.js';

// Book suggestions for the reference field. Local only; the chapter and verse typed so far are kept.
export function setupBookAutocomplete(field){
 if(!field)return;
 field.insertAdjacentHTML('afterend','<ul id="bookSuggestions" class="book-suggestions" role="listbox" aria-label="Book suggestions" hidden></ul>');
 const list=$('#bookSuggestions');let books=[],active=-1;
 const close=()=>{list.hidden=true;books=[];active=-1;field.setAttribute('aria-expanded','false');if(verseMark<0)field.removeAttribute('aria-activedescendant');};
 const paint=()=>{
  list.innerHTML=books.map((b,i)=>'<li role="option" id="bookOption'+i+'" data-book-index="'+i+'" aria-selected="'+(i===active)+'"'+(i===active?' class="active"':'')+'>'+e(b.english)+(b.name!==b.english?' <span>'+e(b.name)+'</span>':'')+'</li>').join('');
  list.hidden=!books.length;field.setAttribute('aria-expanded',String(!!books.length));
  if(active>=0)field.setAttribute('aria-activedescendant','bookOption'+active);else field.removeAttribute('aria-activedescendant');
 };
 const update=()=>{books=suggestBooks(field.value).books;active=-1;paint();};
 const choose=i=>{const book=books[i];if(!book)return;field.value=withBook(field.value,book);close();field.focus();field.setSelectionRange(field.value.length,field.value.length);};
 field.addEventListener('input',()=>{markVerse(-1);update();});
 field.addEventListener('blur',()=>setTimeout(close,120));
 field.addEventListener('keydown',ev=>{
  // Keys typed while an input method is composing belong to the IME.
  if(ev.isComposing||ev.keyCode===229)return;
  const open=!list.hidden&&books.length>0;
  // Tab completes the highlighted book (or the first one) and keeps the chapter and verse; Shift+Tab moves focus as usual.
  if(ev.key==='Tab'&&!ev.shiftKey&&!ev.altKey&&!ev.ctrlKey&&!ev.metaKey){
   if(open){ev.preventDefault();choose(active>=0?active:0);return;}
   const full=completeBook(field.value);if(full){ev.preventDefault();field.value=full;close();field.setSelectionRange(full.length,full.length);return;}
  }
  // Verses found by their words are gone through with the arrows while the cursor stays here. Enter previews the marked
  // one and Shift+Enter sends it.
  if(!open&&!ev.ctrlKey&&!ev.metaKey&&verseRows().length){
   const count=verseRows().length;
   if((ev.key==='ArrowDown'||ev.key==='ArrowUp')&&!ev.altKey&&!ev.shiftKey){
    const step=ev.key==='ArrowDown'?1:-1;ev.preventDefault();
    markVerse(verseMark<0?(step>0?0:count-1):(verseMark+step+count)%count);return;
   }
   if(ev.key==='Enter'&&verseMark>=0){
    ev.preventDefault();ev.stopPropagation();if(ev.repeat)return;
    if(!ev.shiftKey&&!ev.altKey){openVerseResult(verseMark);return;}
    sendVerseResult(verseMark).then(sent=>{const box=$('#referenceLookup');if(sent&&box&&document.activeElement===box)armSearchArrows(box);}).catch(err=>toast(err.message));
    return;
   }
  }
  if((ev.key==='ArrowDown'||ev.key==='ArrowUp')&&!ev.altKey){if(!open){update();if(!books.length)return;}ev.preventDefault();active=(active+(ev.key==='ArrowDown'?1:-1)+books.length)%books.length;paint();}
  else if(ev.key==='Enter'){const send=ev.altKey||ev.shiftKey;if(ev.repeat){ev.preventDefault();ev.stopPropagation();return;}if(open&&active>=0&&!send){ev.preventDefault();choose(active);}else{
   ev.preventDefault();ev.stopPropagation();close();
   // An empty box has nothing of its own to send, so the preview goes, as from the song box.
   if(send&&!field.value.trim()){sendFromKeys(field);return;}
   // Words still being searched for may be found in several verses, and the box already holds the first of them.
   if(wordSearch){toast(FINDING_PASSAGE);return;}
   if(guessInBox()){showGuess();return;}
   // Shift+Enter on the reference and version already loaded sends the verse in the preview, not the start of the passage
   // again. With a song or a notice in the preview, the passage in the box is what goes.
   // Another version chosen for it, still loading or not, is waited for and keeps that verse.
   const want=wantedLookup();
   if(send&&previewsPassage()&&(!want||want.stay)&&field.value.trim().toLowerCase()===String(draft.reference).toLowerCase()&&(hasPassage()||currentKey()===$('#lookupTranslation')?.value)){dropSong();const val=field.value;sendVersion(screenNow()).then(sent=>{if(sent&&document.activeElement===field&&field.value===val)armSearchArrows(field);});return;}
   // Sent from the screen as it stood now: if it is hidden or changed while the passage loads, nothing is sent.
   const base=screenNow();
   const found=lookupPassage(),lookup=send?toSend(found):found,asked=field.value;
   lookup.then(async found=>{
    // Loading a passage updates the panel. Keep the cursor in the box with its text selected, so the
    // next reference can be typed straight away and no letter lands on the page as a shortcut (B hides the screen).
    // Left with Esc or a click meanwhile, it stays left, and B hides.
    const box=$('#referenceLookup'),typedOn=!!box?.dataset.waiting&&box.value!==asked;
    if(box&&!typedOn&&found!==false&&document.activeElement===box)box.select();
    if(!send)return;
    if(!found){sayDropped(found,base);return;}
    const sentValue=$('#referenceLookup')?.value,sent=await sendScreen(currentSnapshot(),base,sendInfo(previewDraft()));
    if(sent&&!typedOn){const refBox=$('#referenceLookup');if(refBox&&document.activeElement===refBox&&refBox.value===sentValue)armSearchArrows(refBox);}
   });
  }}
  else if(ev.key==='Escape'){ev.preventDefault();if(open)close();else ev.target.blur();}
 });
 // mousedown keeps focus in the field, so the blur handler does not close the list first.
 list.addEventListener('mousedown',ev=>{const item=ev.target.closest('[data-book-index]');if(item){ev.preventDefault();choose(Number(item.dataset.bookIndex));}});
}
// Passage picker: book grid by section, then chapter and verse grids side by side. Uses the local verse table only.
const picker={book:'',chapter:0,selection:null,filter:''};
function pickerTranslation(){return $('#lookupTranslation')?.value||currentKey()||'kjv';}
function openPicker(){
 if(!picker.book){const current=draft.bibleVerses?.[0];if(current){picker.book=current.bookId;picker.chapter=current.chapter;}}
 renderPicker();if(!$('#pickerDialog').open)$('#pickerDialog').showModal();$('#pickerFilter')?.focus();
}
// The books under eight plain headings; the two sets of prophets and of letters are shown together.
const PICKER_GROUPS=[['Law',['law']],['History',['history']],['Poetry',['poetry']],['Prophets',['major','minor']],['Gospels',['gospels']],['Acts',['acts']],['Epistles',['paul','general']],['Revelation',['revelation']]];
function renderPicker(){
 const dialog=$('#pickerDialog');if(!dialog)return;
 const focusKey=document.activeElement?.closest?.('#pickerDialog')?(['pickerBook','pickerChapter','pickerVerse'].map(k=>document.activeElement.dataset?.[k]&&k+':'+document.activeElement.dataset[k]).find(Boolean)||(document.activeElement.id==='pickerFilter'?'filter':'')):'';
 const books=pickerBooks(),matches=new Set(picker.filter?matchingBooks(picker.filter,66).map(b=>b.id):books.map(b=>b.id)),tr=pickerTranslation();
 const book=books.find(b=>b.id===picker.book),sel=picker.selection,inRange=(c,v)=>{if(!sel?.start)return false;const s=sel.start,e=sel.end||sel.start,n=c*1000+v;return n>=s.chapter*1000+s.verse&&n<=e.chapter*1000+e.verse;};
 const reference=book?(sel?selectionReference(book.id,sel):picker.chapter?chapterReference(book.id,picker.chapter):''):'';
 const recent=readRecent(localStorage);
 const recentRow=recent.length?'<div class="picker-recent"><span class="small-note">Recent (double-click sends)</span>'+recent.map((r,i)=>'<button type="button" class="note-chip" data-action="picker-recent" data-picker-recent="'+i+'" title="Click to preview · Double-click to send">'+e(r.reference)+' <small>'+e(r.translation.toUpperCase())+'</small></button>').join('')+'</div>':'';
 dialog.innerHTML=dialogHead('Choose a passage','pickerTitle','picker-close','Close passage picker','<input id="pickerFilter" class="input picker-filter" value="'+e(picker.filter)+'" placeholder="Type a book: jn, 1 cor, luku…" aria-label="Filter books" autocomplete="off"><span class="version-badge" title="Bible version chosen in the Bible tab">'+e(tr.toUpperCase())+'</span>')+
  '<div class="picker-books" role="group" aria-label="Books">'+PICKER_GROUPS.map(([name,sections])=>'<div class="picker-section"><span class="picker-group-name">'+name+'</span>'+books.filter(b=>sections.includes(b.section)).map(b=>'<button type="button" class="book-chip'+(b.id===picker.book?' active':'')+(matches.has(b.id)?'':' dim')+'" data-action="picker-book" data-picker-book="'+b.id+'" title="'+e(b.english+(b.name!==b.english?' · '+b.name:''))+'" aria-pressed="'+(b.id===picker.book)+'">'+e(b.short)+'</button>').join('')+'</div>').join('')+'</div>'+
  '<div class="picker-body"><div><h3>'+(book?e(book.english)+' · chapter':'Chapter')+'</h3><div class="picker-grid" role="group" aria-label="Chapters">'+(book?Array.from({length:book.chapters},(_,i)=>'<button type="button" class="'+(picker.chapter===i+1?'active':'')+'" data-action="picker-chapter" data-picker-chapter="'+(i+1)+'" aria-pressed="'+(picker.chapter===i+1)+'">'+(i+1)+'</button>').join(''):'<p class="small-note">Choose a book.</p>')+'</div></div>'+
  '<div><h3>Verse</h3><div class="picker-grid" role="group" aria-label="Verses">'+(book&&picker.chapter?Array.from({length:versesIn(book.id,picker.chapter,tr)},(_,i)=>{const v=i+1,edge=sel?.start&&((sel.start.chapter===picker.chapter&&sel.start.verse===v)||(sel.end&&sel.end.chapter===picker.chapter&&sel.end.verse===v));return '<button type="button" class="'+(edge?'edge':inRange(picker.chapter,v)?'range':'')+'" data-action="picker-verse" data-picker-verse="'+v+'" aria-pressed="'+inRange(picker.chapter,v)+'">'+v+'</button>';}).join(''):'<p class="small-note">Choose a chapter.</p>')+'</div></div></div>'+
  recentRow+'<p class="small-note picker-hint">Click a verse to pick it, then another for a range. Double-click a verse, or press Shift+Enter, to send.</p><div class="picker-footer"><strong id="pickerReference">'+e(reference||'No passage chosen')+'</strong>'+button('Clear','picker-clear')+'<button class="button" data-action="picker-load"'+(reference?'':' disabled')+'>Load preview</button><button class="button send-primary" id="pickerSend" data-action="picker-send"'+(reference?'':' disabled')+'>'+icon('arrow')+(reference&&!sel?'Send chapter':'Send to screen')+'</button></div>';
 const filter=$('#pickerFilter');
 filter.addEventListener('input',()=>{picker.filter=filter.value;renderPicker();});
 filter.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();const first=matchingBooks(filter.value,1)[0];if(first){picker.book=first.id;picker.chapter=0;picker.selection=null;picker.filter='';renderPicker();dialog.querySelector('[data-picker-chapter]')?.focus();}}});
 if(focusKey==='filter'){filter.focus();filter.setSelectionRange(filter.value.length,filter.value.length);}
 else if(focusKey){const [k,v]=focusKey.split(':');dialog.querySelector('[data-'+k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+'="'+v+'"]')?.focus();}
}
export async function loadPickedReference(reference,translation,send=false){
 $('#pickerDialog').close();
 if(tab!=='passage'){setTab('passage');render();}
 const select=$('#lookupTranslation');if(select&&translation&&[...select.options].some(o=>o.value===translation)&&select.value!==translation){select.value=translation;select.dispatchEvent(quietChange());}
 const field=$('#referenceLookup');if(field)field.value=reference;
 const base=screenNow(),lookup=lookupPassage();
 return send?sendFound(lookup,base):(await lookup,false);
}
export const pickedReference=()=>picker.selection?selectionReference(picker.book,picker.selection):chapterReference(picker.book,picker.chapter);
export function handlePickerAction(action,t,ev){
 if(action==='picker-open'){openPicker();return;}
 if(action==='picker-close'){$('#pickerDialog').close();return;}
 if(action==='picker-book'){if(picker.book!==t.dataset.pickerBook){picker.book=t.dataset.pickerBook;picker.chapter=0;picker.selection=null;}renderPicker();return;}
 if(action==='picker-chapter'){picker.chapter=Number(t.dataset.pickerChapter);renderPicker();return;}
 if(action==='picker-verse'){
  const v=Number(t.dataset.pickerVerse);
  if(!ev.shiftKey&&dblIntent('picker-verse:'+picker.book+':'+picker.chapter+':'+v,ev)){
   picker.selection={start:{chapter:picker.chapter,verse:v},end:{chapter:picker.chapter,verse:v}};
   const ref=pickedReference();if(ref)loadPickedReference(ref,undefined,true);
   return;
  }
  picker.selection=pickVerse(picker.selection,{chapter:picker.chapter,verse:v},ev.shiftKey);renderPicker();return;
 }
 if(action==='picker-clear'){picker.selection=null;renderPicker();return;}
 if(action==='picker-load'||action==='picker-send'){const ref=pickedReference();if(ref)loadPickedReference(ref,undefined,action==='picker-send');return;}
 if(action==='picker-recent'){
  const idx=Number(t.dataset.pickerRecent),r=readRecent(localStorage)[idx];if(!r)return;
  loadPickedReference(r.reference,r.translation,dblIntent('picker-recent:'+idx,ev));
 }
}
