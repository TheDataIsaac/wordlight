// Fixing a wrong word in the song on screen, in the library and in the show. Also the song section buttons under the live screen.
import {MAIN_SCENE,sceneDraft} from './library.mjs';
import {storedWords,tidyWords,fixWords,fixLive} from './live-lyric.mjs';
import {songApi,searchSongLibrary,findSongEntry} from './songs-panel.mjs';
import {sectionKey} from './settings-panel.mjs';
import {$,e,library,live,songScratch,refreshScratchLook,setSummaryCache,lastSongChipClickAt,tab,toast,remember,publish,button,dialogHead,render,companionReady,localFetch,forgetCompanionSongs} from './app.js';

let lastLiveSongHtml='',lastLiveSongActive='';
// Keeps the active chip visible inside single-row horizontally scrollable live bars, using the smallest scroll needed.
function revealActiveChip(bar,selector='.button.active'){
 const a=bar?.querySelector(selector);if(!a)return;
 const r=bar.getBoundingClientRect(),q=a.getBoundingClientRect();
 if(!r.width)return;
 if(q.left<r.left)bar.scrollLeft-=r.left-q.left;
 else if(q.right>r.right)bar.scrollLeft+=q.right-r.right;
}
// Section buttons for the song that is live (from the sent snapshot, not the preview).
export function paintLiveSongBar(){
 const bar=$('#liveSongBar');if(!bar)return;
 const current=live.slides[live.index]?.song;
 if(!current){
  if(lastLiveSongHtml){bar.innerHTML='';lastLiveSongHtml='';}
  lastLiveSongActive='';bar.classList.remove('standby-muted');return;
 }
 bar.classList.toggle('standby-muted',!!live.blank);
 const seen=new Set(),buttons=[];
 if(current.part)live.slides.forEach((s,i)=>{
  const part=s.song?.part;if(s.song?.entryId!==current.entryId||!part||seen.has(part)||!s.text.trim())return;seen.add(part);
  const firstLine=s.text.split('\n')[0],words=firstLine.length>22?firstLine.slice(0,21).trimEnd()+'…':firstLine;
  buttons.push('<button class="button'+(part===current.part?' active':'')+'" data-action="song-live-jump" data-live-index="'+i+'" title="Part '+part+': '+e(firstLine)+'">'+(part<=9?'<kbd>'+part+'</kbd>':'')+e(words)+'</button>');
 });
 else live.slides.forEach((s,i)=>{const part=/^(slide|verse)$/i.test(s.song?.section||'')?s.song.position:s.song?.section;if(s.song?.entryId!==current.entryId||(s.page??1)!==1||seen.has(part))return;seen.add(part);const key=sectionKey(s.song)||(typeof part==='number'&&buttons.length<9?String(buttons.length+1):''),name=typeof part==='number'?s.song.section+' '+(buttons.length+1):s.song.section;buttons.push('<button class="button'+((typeof part==='number'?s.song.position===current.position:s.song.section===current.section)?' active':'')+'" data-action="song-live-jump" data-live-index="'+i+'">'+(key?'<kbd>'+key+'</kbd>':'')+e(name)+'</button>');});
 const html='<span class="small-note">'+e(current.title)+'</span>'+buttons.join('')+'<button class="button fix-lyric" data-action="song-fix-live" title="Change the words on screen, in this show and in your song library">Fix live lyric</button>';
 const activeKey=current.entryId+':'+live.index;
 if(html!==lastLiveSongHtml){
  const prevScroll=bar.scrollLeft;
  lastLiveSongHtml=html;bar.innerHTML=html;bar.scrollLeft=prevScroll;
 }
 if(activeKey!==lastLiveSongActive){
  lastLiveSongActive=activeKey;
  if(Date.now()-lastSongChipClickAt>500)revealActiveChip(bar,'.button.active');
 }
}
// Fix live lyric: the words of the slide on screen, changed on the screen first, then in the show and the song library.
export let lyricFix=null;
export async function openLyricFix(){
 // Already open, with words perhaps half typed: Quick jump can ask for it again from inside it.
 if($('#lyricDialog')?.open){$('#lyricWords').focus();return;}
 const slide=live.slides[live.index],at=slide?.song;if(!at)return toast('No song is on screen.');
 // The show's own copy is what was sent. A song sent from search or the phone has none, so scratch or the library is used.
 const showId=live.showId||'',entry=findSongEntry({showId,sceneId:live.sceneId||MAIN_SCENE,entryId:at.entryId}),scratch=songScratch?.draft.songs?.find(x=>x.entryId===at.entryId)||null;
 const sourceSong=entry?.song||scratch?.song,songId=at.songId||(sourceSong?.source.app==='wordlight'?sourceSong.source.id:'');
 const song=sourceSong||(songId&&companionReady()?(await songApi('/api/songs/item?id='+encodeURIComponent(songId))).song:null),words=song&&storedWords(song,slide);
 if(!words)return toast('The words on screen are different from the saved song. Open the song to edit it, then send it again.');
 lyricFix={showId,songId,song,words,entryId:at.entryId,inShow:!!entry,title:at.title,section:at.section};
 showLyricFix();
}
export function showLyricFix(){
 const {title,section,words,songId,inShow}=lyricFix;
 let d=$('#lyricDialog');if(!d){
  d=document.createElement('dialog');d.id='lyricDialog';d.setAttribute('aria-labelledby','lyricTitle');document.body.append(d);
  d.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&(ev.ctrlKey||ev.metaKey)){ev.preventDefault();d.querySelector('[data-action=song-fix-save]').click();}});
 }
 d.innerHTML=dialogHead('Fix live lyric','lyricTitle','song-fix-close')+'<p class="small-note dialog-context">'+e(title+' · '+section)+'</p>'+
  '<textarea id="lyricWords" rows="'+Math.min(12,Math.max(4,words.split('\n').length+1))+'" spellcheck="false" aria-label="Words on screen">'+e(words)+'</textarea>'+
  '<p class="small-note">Changes the screen at once, on the same slide'+(inShow?', then this show':'')+(songId&&companionReady()?' and your song library':'')+'. Every place in the song with these same words is changed too.</p><p id="lyricError" class="small-note status-error" aria-live="polite"></p>'+
  '<div class="timer-actions"><button class="button primary" data-action="song-fix-save" title="Ctrl+Enter">Save and update screen</button>'+button('Cancel','song-fix-close')+'</div>';
 if(!d.open)d.showModal();
 $('#lyricWords').focus();
}
export async function saveLyricFix(){
 const fix=lyricFix,save=$('[data-action=song-fix-save]');if(!fix||save.disabled)return;
 const words=tidyWords($('#lyricWords').value),problem=text=>{$('#lyricError').textContent=text;save.disabled=false;};
 if(!words)return problem('Type the words first. To show nothing, use Hide screen.');
 if(words===fix.words){$('#lyricDialog').close();return toast('Nothing was changed.');}
 save.disabled=true;
 try{
  fixWords(fix.song,fix.words,words);
  if(!await fixLyricOnScreen(fix,words))return problem('The screen could not be changed. Press Save again.');
  const saved=fix.songId&&companionReady()?await fixLyricInLibrary(fix,words):{note:fix.songId?'Connect OBS to save to your song library too; fixed in this show only.':fix.inShow?'This song is not in your library, so it is fixed in this show only.':'Fixed on screen only (not in your song library).'};
  fixLyricInShow(fix,words,saved);
  $('#lyricDialog').close();lyricFix=null;toast('Lyric fixed. '+saved.note,saved.failed?{sticky:true}:{});
 }catch(err){problem(err.message||'That could not be saved.');}
}
// Someone may step the slides while this is typed or sent, so it is worked out again from the screen as it then stands.
async function fixLyricOnScreen(fix,words){
 for(let attempt=0;attempt<4;attempt++){
  const base=live.updated,next=fixLive(live,fix.song,fix.entryId,fix.words,words);
  if(next===live||await publish(next,base))return true;
  await new Promise(done=>setTimeout(done,250));
 }
 return false;
}
// The library may hold a newer copy, or one without this show's own changes, so only these words are changed in it.
async function fixLyricInLibrary(fix,words){
 try{
  for(let attempt=0;attempt<3;attempt++){
   const {song}=await songApi('/api/songs/item?id='+encodeURIComponent(fix.songId)),fixed=fixWords(song,fix.words,words);
   if(!fixed)return {note:'Your song library has different words here, so it was left as it is.'};
   const r=await localFetch('/api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song:fixed,expectedModified:song.source.modified})}),data=await r.json().catch(()=>({}));
   if(r.ok)return {note:'It is saved in your song library too.',before:song.source.modified,after:data.modified};
   if(r.status!==409)throw new Error(data.error);
  }
  throw new Error();
 }catch(err){return {failed:true,note:'It is not in your song library yet: '+(err.message||'the library could not be reached')+'. Fix it there with Edit in Songs.'};}
}
// Every copy of the song in the show that was sent, the item on screen included. A copy that was in step with the
// library stays in step, so it can still be edited later.
function fixLyricInShow(fix,words,saved){
 const show=library.shows.find(s=>s.id===fix.showId);
 for(const scene of show?.scenes||[])for(const entry of sceneDraft(show,scene.id)?.songs||[]){
  if(entry.entryId!==fix.entryId&&!(fix.songId&&entry.song.source.id===fix.songId))continue;
  const fixed=fixWords(entry.song,fix.words,words);if(!fixed)continue;
  if(saved.after&&fixed.source.modified===saved.before)fixed.source.modified=saved.after;
  entry.song=fixed;show.updated=Date.now();
 }
 if(songScratch&&(songScratch.draft.songs?.some(x=>x.entryId===fix.entryId)||(fix.songId&&songScratch.song.id===fix.songId))){
  const fixed=fixWords(songScratch.song,fix.words,words);
  if(fixed){if(saved.after&&fixed.source.modified===saved.before)fixed.source.modified=saved.after;songScratch.song=fixed;refreshScratchLook();}
 }
 setSummaryCache(new WeakMap());remember();render();
 if(saved.after){forgetCompanionSongs();if(tab==='songs')searchSongLibrary(false);}
}

// app.js and the other panels change these through here: only the module that declares a variable can assign it.
export function setLyricFix(value){return lyricFix=value;}
