// The song editor and the questions every editor asks before unsaved work is dropped, and importing songs from files.
import {activeShow,itemSummary,addContent} from './library.mjs';
import {newSong,songToText,arrangementText,readSongFile} from './songs.mjs';
import {songFromImportedFile,decodeSongFile} from './song-import.mjs';
import {deckFor} from './core.mjs';
import {liveItemId,changeScene} from './shows-panel.mjs';
import {searchSongLibrary,showMatch} from './songs-panel.mjs';
import {lyricFix,setLyricFix,showLyricFix} from './lyric-fix.mjs';
import {$,e,draft,setDraft,library,clearSongScratch,newChoice,setSummaryCache,toast,DIALOG_FOCUS,remember,button,tip,dialogHead,label,input,render,companionReady,bgFetch,drawArrival,forgetCompanionSongs} from './app.js';

// A song started with New song stays out of the rundown until saved, so cancelling leaves nothing behind.
let pendingNewSong=null,songSaving=false;
// A library song opened on its own (Review sung songs): saving it changes the library and nothing in the show.
export let libraryEdit=null;
// A click outside an open box closes it, as its × does. The press and the release must both be outside, so selecting text
// and letting go past the edge closes nothing. Lyrics typed in the song editor are kept until Save or ×.
export const outsideBox=ev=>{
 const d=ev.target;if(d?.nodeName!=='DIALOG'||!d.open)return null;
 const r=d.getBoundingClientRect();
 return ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom?d:null;
};
let pressedOutside=null,songEdited=false;
// Words typed in the song editor or Fix live lyric are never lost by Esc, × or a click outside: the window asks first,
// with Keep editing already chosen, and nothing closes it while a save is on its way. What is thrown away on purpose can
// be opened again from the message, or from Quick jump, until the next one is thrown away.
export let lastDiscardedSongDraft=null;
const EDITOR_FIELDS=['songTitle','songAuthor','songCopyright','songCcli','songAliases','songStatus','songLyrics','songArrangementText','lyricWords'];
export const isEditor=d=>d?.id==='songDialog'||d?.id==='lyricDialog';
export const editorSave=d=>d.querySelector('[data-action=song-editor-save],[data-action=song-fix-save]');
export const editorSaving=d=>d.id==='songDialog'?songSaving:!!editorSave(d)?.disabled;
export const editorDirty=d=>{if(d.id==='songDialog')return songEdited;const words=d.querySelector('#lyricWords');return !!words&&words.value!==words.defaultValue;};
// again: a second press of × with the question already showing means it.
export function closeEditor(d,again=false){
 if(!d?.open)return;
 if(editorSaving(d)){toast('Still saving. Wait a moment.');return;}
 if(!editorDirty(d)){d.close();return;}
 if(again&&d.querySelector('.unsaved-bar'))discardEditor(d);else askUnsaved(d);
}
let editorField=null;
function askUnsaved(d){
 let bar=d.querySelector('.unsaved-bar');
 if(!bar){
  bar=document.createElement('div');bar.className='unsaved-bar';bar.setAttribute('role','alertdialog');bar.setAttribute('aria-label','Changes not saved');
  bar.innerHTML='<p class="dialog-feedback">Your changes are not saved yet.</p><button type="button" class="button primary" data-unsaved="keep">Keep editing</button><button type="button" class="button" data-unsaved="save">Save</button><button type="button" class="button danger" data-unsaved="discard">Discard</button>';
  d.querySelector('.dialog-top').after(bar);
 }
 bar.querySelector('[data-unsaved=keep]').focus();
}
export function keepEditing(d){d.querySelector('.unsaved-bar')?.remove();(d.contains(editorField)?editorField:d.querySelector(DIALOG_FOCUS[d.id]))?.focus();}
export function discardEditor(d){
 const values={},show=activeShow(library);for(const id of EDITOR_FIELDS){const el=d.querySelector('#'+id);if(el)values[id]=el.value;}
 lastDiscardedSongDraft=d.id==='lyricDialog'?{fix:lyricFix,values,name:'The fix for '+lyricFix.title}:
  {values,name:values.songTitle.trim()?'“'+values.songTitle.trim()+'”':'The new song',entryId:editorSave(d).dataset.songEntry,pending:pendingNewSong,library:libraryEdit,showId:show.id,sceneId:show.activeSceneId};
 songEdited=false;d.close();
 toast(lastDiscardedSongDraft.name+' was closed without saving.',{ms:12000,action:{label:'Reopen draft',run:reopenDiscarded}});
}
export function reopenDiscarded(){
 const was=lastDiscardedSongDraft;if(!was)return;
 if($('#songDialog').open||$('#lyricDialog')?.open){toast('Finish the words open here first.');return;}
 lastDiscardedSongDraft=null;let d,note='';
 if(was.fix){setLyricFix(was.fix);showLyricFix();d=$('#lyricDialog');}
 else{
  let entryId=was.entryId;
  if(entryId==='__library__')libraryEdit=was.library;
  else if(entryId==='__new__')pendingNewSong=was.pending;
  else{
   // The song may be in another item, or gone from the show since.
   const show=activeShow(library),here=()=>(draft.songs||[]).some(x=>x.entryId===entryId);
   if(!here()&&show.id===was.showId&&show.scenes.some(s=>s.id===was.sceneId))changeScene(was.sceneId,{quiet:true});
   if(!here()){entryId='__new__';pendingNewSong={song:newSong('New song')};note='That song is no longer in this show, so its words are here as a new song.';}
  }
  openSongEditor(entryId);d=$('#songDialog');songEdited=true;
 }
 for(const [id,value] of Object.entries(was.values)){const el=d.querySelector('#'+id);if(el)el.value=value;}
 if(note)toast(note);
}
// Import songs: where each program keeps its songs, then the file picker. EasyWorship needs two files chosen together.
export function openImportGuide(){
 let d=$('#importDialog');if(!d){d=document.createElement('dialog');d.id='importDialog';d.setAttribute('aria-labelledby','importTitle');document.body.append(d);}
 const row=(name,how)=>'<li><strong>'+name+'</strong> '+how+'</li>';
 d.innerHTML=dialogHead('Import songs','importTitle','song-import-close')+'<p class="small-note">Choose the files from the program you used before. You can choose many files at once (Ctrl+A selects all in a folder). The screen does not change.</p><ul class="import-sources">'+
  row('EasyWorship 6 or 7:','close EasyWorship first. Open <code>C:\\Users\\Public\\Documents\\Softouch\\EasyWorship\\Default</code>, then the version folder (often v6.1), then Databases, then Data. (Copy the folder and paste it into the address bar at the top of the file window.) Hold Ctrl, click <b>Songs.db</b> and <b>SongWords.db</b>, then Open. <button class="link-button" data-action="copy-url" data-copied="Copied. Paste it into the address bar at the top of the file window." data-url="C:\\Users\\Public\\Documents\\Softouch\\EasyWorship\\Default">Copy folder</button>')+
  row('ProPresenter 6:','the .pro6 files in Documents\\ProPresenter6.')+
  row('SongSelect (CCLI):','the .usr or .txt files you downloaded, usually in Downloads.')+
  row('OpenLP:','export the songs as OpenLyrics (.xml) in OpenLP, then choose those files.')+
  row('ChordPro or plain text:','.cho, .pro or .txt files, one song in each.')+
  row('A Wordlight song library file (.json):','for example one another church sent you. All its songs go into your library.')+
  '</ul><div class="timer-actions">'+button('Choose files','song-import-choose','upload','primary')+button('Cancel','song-import-close')+'</div>';
 if(!d.open)d.showModal();
}
// Adds a song snapshot to the show (checked against the show's limits first) and previews it.
// The songs whose place in an item the next song looked at takes: one put there by looking, or on screen since. Any other was
// added on purpose, now or before the studio was last opened.
export const givesWay=new Set();
export function addSongEntry(song,edit=false,hit=null,quiet=false){
 newChoice({keepMark:!!hit});clearSongScratch();
 // Each song gets its own item (an empty current item is reused). The complete item is checked before anything
 // changes, so a song that cannot be added leaves the show as it was. The screen is unchanged.
 const show=activeShow(library),entry={entryId:crypto.randomUUID(),song};
 setDraft(addContent(show,song.title,d=>{d.songs=[...(d.songs||[]),entry];}));setSummaryCache(new WeakMap());
 showMatch(draft,entry.entryId,hit);
 remember();drawArrival(render);
 if(edit)openSongEditor(entry.entryId);else if(!quiet)toast(song.title+' added as its own item. Send to screen when ready.');
}
// Song files: Wordlight and FreeShow files, and other programs' formats (SongSelect, OpenLyrics, ChordPro, plain text;
// see song-import.mjs). One file goes into this show as its own item. Several go into the song library, which is how a
// church brings the songs it already has; songs already in the library (same title and first line) are skipped.
export async function readImportedSong(file){
 if(file.size>5e6)throw new Error('the file is too large for one song');
 const text=decodeSongFile(new Uint8Array(await file.arrayBuffer()),file.name);
 return /\.(json|show)$/i.test(file.name)?readSongFile(JSON.parse(text)):songFromImportedFile(file.name,text);
}
// A song made here has no library copy yet. Saving it keeps it, so it can be found next time.
export const notInLibrary=song=>/^native-/.test(song.id)&&companionReady();
// A song from the connected catalog is edited in this show only; it is never copied into the song library.
export const catalogSong=song=>song.source.app==='catalog';
// Song editor: Save writes the library and this show. Only for this show leaves the library alone. FreeShow files are never written.
export function openSongEditor(entryId){
 const isNew=entryId==='__new__'&&!!pendingNewSong,isLibrary=entryId==='__library__'&&!!libraryEdit;
 const entry=isNew||isLibrary?null:(draft.songs||[]).find(x=>x.entryId===entryId);if(!isNew&&!isLibrary&&!entry)return;
 const song=isNew?pendingNewSong.song:isLibrary?libraryEdit:entry.song;
 const arrangement=song.arrangements.find(a=>a.id===song.arrangementId)||song.arrangements[0],hiddenPages=Object.keys(arrangement.hidden||{}).length;
 const fresh=isNew||(song.title==='New song'&&!(song.sections||[]).some(s=>(s.slides||[]).some(t=>String(t).trim())));
 const show=activeShow(library),curKind=itemSummary(draft,deckFor(draft)).kind,existingOne=curKind==='Song'&&(draft.songs||[]).length===1?draft.songs[0]:null;
 const replacesInPlace=isNew&&(curKind==='Empty'||!!existingOne),isLiveNow=liveItemId(show)===show.activeSceneId;
 const newNote=existingOne?(isLiveNow?'This item is LIVE (screen stays unchanged until you send). Save song replaces “'+e(existingOne.song.title)+'” in this item with Undo, or choose Save to library only.':'Saves to your song library and replaces “'+e(existingOne.song.title)+'” in this item (no extra item added), or choose Save to library only.'):replacesInPlace?'Saves to your song library and loads into this empty item (no extra item added).':'Saves to your song library and adds to this show, or choose Save to library only.';
 $('#songDialog').innerHTML=dialogHead(fresh?'New song':'Edit song','songDialogTitle','song-editor-close','Close song editor')+
  '<p class="small-note">'+(song.source.app==='freeshow'?'The FreeShow file is never changed. ':'')+(isLibrary?'Fix the words and press Save. It changes your song library and marks the song as checked; songs already in a show keep their copy.':isNew&&companionReady()?newNote:notInLibrary(song)?'A new song is saved to your song library and this show.':catalogSong(song)?'This song is from the connected song catalog. Your changes are kept in this show only.':companionReady()?'Save updates your song library and this show. Use Only for this show for a one-off change, such as leaving out a verse today.':'Connect OBS to save to your song library too. For now this changes this show’s copy only.')+'</p>'+
  '<div class="field-row"><div>'+label('Title','songTitle')+input('songTitle',fresh?'':song.title,'maxlength="200" placeholder="The song\'s title"')+'</div><div>'+label('Author','songAuthor')+input('songAuthor',song.meta.author||song.meta.artist||'','maxlength="300"')+'</div></div>'+
  '<div class="field-row"><div>'+label('Copyright','songCopyright')+input('songCopyright',song.meta.copyright||'','maxlength="300"')+'</div><div>'+label('CCLI song number','songCcli')+input('songCcli',song.meta.ccli||'','maxlength="30"')+'</div></div>'+
  '<div class="field-row"><div>'+label('Other names or spellings','songAliases')+input('songAliases',song.meta.aliases||'','maxlength="500"')+'</div><div>'+label('Status','songStatus')+'<select id="songStatus">'+[['','Not set'],['checked','Checked'],['book','From a songbook'],['draft','Draft'],['reserve','Check first']].map(([v,n])=>'<option value="'+v+'" '+(v===(song.meta.status||'')?'selected':'')+'>'+n+'</option>').join('')+'</select></div></div>'+
  label('Lyrics','songLyrics')+'<textarea id="songLyrics" rows="16" spellcheck="false" placeholder="Verse 1&#10;First line of the verse&#10;Second line&#10;&#10;Chorus&#10;First line of the chorus">'+(fresh?'':e(songToText(song)))+'</textarea>'+
  tip('Start each section with its name on its own line: Verse 1, Chorus, Bridge (or [Verse 1]). A blank line starts a new slide; a slide with only (blank) is a blank cue.')+
  label('Arrangement'+(song.arrangements.length>1?' · '+e(arrangement.name):''),'songArrangementText')+input('songArrangementText',arrangementText(song),'maxlength="4000"')+
  tip('Section labels in the order they are sung, separated by commas. Repeats are fine: Verse 1, Chorus, Verse 2, Chorus.')+
  (hiddenPages?'<p class="small-note">This arrangement hides some slides for single repeats (from FreeShow). Changing the order shows all slides of each section.</p>':'')+
  '<p id="songEditError" class="small-note status-error" aria-live="polite"></p><div class="timer-actions song-editor-actions"><button class="button primary" data-action="song-editor-save" data-song-entry="'+e(entryId)+'">'+(notInLibrary(song)?'Save song':companionReady()&&!catalogSong(song)?'Save':'Save in this show')+'</button>'+(isNew&&companionReady()?'<button class="button" data-action="song-editor-library-only" data-song-entry="'+e(entryId)+'" title="Save to your song library without changing show items">Save to library only</button>':'')+(isLibrary?'<button class="button" data-action="song-editor-library-new" data-song-entry="__library__" hidden>Save as new song</button>':companionReady()&&!notInLibrary(song)&&!catalogSong(song)?'<button class="button" data-action="song-editor-show-only" data-song-entry="'+e(entryId)+'" title="Change this show and leave your song library as it is">Only for this show</button><button class="button" data-action="song-editor-library-new" data-song-entry="'+e(entryId)+'" hidden>Save as new song</button>':'<button class="button" data-action="song-editor-show-only" data-song-entry="'+e(entryId)+'" hidden>Only for this show</button>')+button('Cancel','song-editor-close')+'</div>';
 songEdited=false;
 if(!$('#songDialog').open)$('#songDialog').showModal();
}
// A Wordlight song library file (Export library), whichever import button chose it.
export async function importLibraryFile(file){
 try{
  if(file.size>50e6)throw new Error('That file is too large.');
  toast('Adding the songs from '+file.name+'…');
  const r=await bgFetch('/api/songs/library/import',{method:'POST',headers:{'Content-Type':'application/json'},body:await file.text()},120000),data=await r.json();if(!r.ok)throw new Error(data.error);
  forgetCompanionSongs();await searchSongLibrary(false);toast(data.added+' song'+(data.added===1?'':'s')+' added to your library'+(data.skipped?', '+data.skipped+' already there':'')+(data.failed?'. '+data.failed+' not imported: '+data.errors.join('; '):'.'));
 }catch(err){toast(err.message||'That library file could not be imported.');}
}
export const isLibraryFile=async file=>/\.json$/i.test(file.name)&&/^\s*\{\s*"format"\s*:\s*"wordlight-song-library"/.test(await file.slice(0,200).text().catch(()=>''));

// app.js and the other panels change these through here: only the module that declares a variable can assign it.
export function setPendingNewSong(value){return pendingNewSong=value;}
export function setSongSaving(value){return songSaving=value;}
export function setLibraryEdit(value){return libraryEdit=value;}
export function setPressedOutside(value){return pressedOutside=value;}
export function setSongEdited(value){return songEdited=value;}
export function setEditorField(value){return editorField=value;}
export {pendingNewSong,songSaving,pressedOutside};
