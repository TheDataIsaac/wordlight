// Undo delete: the last ten deletions, each put back into the item it came from, whatever was done in between.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createUndoStack,undoHome,restoreDeleted,MAX_UNDO} from './dist/undo.mjs';
import {createShow,addItem,switchScene,removeScene,removeGroups,removeSlides,applyBiblePassage,moveGroups,cleanLibrary} from './dist/library.mjs';
import {makeDeck,cleanDraft} from './dist/core.mjs';
import {newSong,editSong} from './dist/songs.mjs';

const song=title=>editSong(newSong(title),{lyrics:'[Verse 1]\n'+title+' one\n\n[Chorus]\n'+title+' two',arrangement:'Verse 1, Chorus'});
const verse=(chapter,v,text)=>({book_id:'JHN',book_name:'John',chapter,verse:v,text});
const passage=(chapter,list)=>({reference:'John '+chapter+':1-'+list.length,text:list.join('\n'),verses:list.map((t,i)=>verse(chapter,i+1,t))});
const deckIds=d=>makeDeck(d).map(s=>s.id);
const copy=v=>JSON.parse(JSON.stringify(v));
function service(){
 const show=createShow('Sunday');
 Object.assign(show.draft,cleanDraft({...show.draft,textSlides:[{id:'a',heading:'Alpha'},{id:'b',heading:'Bravo'},{id:'c',heading:'Charlie'}],notes:[{id:'n',word:'Bravo',color:'#00aa00',slideId:'b'}],
  songs:[{entryId:'s1',song:song('First')},{entryId:'s2',song:song('Second')}]}));
 return {show,library:cleanLibrary({format:'wordlight-library',version:1,shows:[show]})};
}
function remove(stack,show,work){const before=copy(show.draft);work(show.draft);return stack.add({showId:show.id,sceneId:show.activeSceneId,before,after:show.draft});}

test('Slides and songs come back one at a time, newest first, exactly where they were',()=>{
 const {library}=service(),show=library.shows[0],stack=createUndoStack(),start=deckIds(show.draft),notes=copy(show.draft.notes);
 remove(stack,show,d=>removeGroups(d,['text-b']));
 remove(stack,show,d=>removeGroups(d,['song-s1']));
 remove(stack,show,d=>removeSlides(d,deckIds(d).filter(id=>id.startsWith('song-s2')).slice(-1)));
 assert.equal(stack.size,3);assert.deepEqual([stack.last().label,stack.last('songs').label,stack.last('textSlides').label],['Second','First','Bravo']);
 while(stack.size){const entry=stack.last();assert.equal(restoreDeleted(entry,show.draft),true);stack.remove(entry);}
 assert.deepEqual(deckIds(show.draft),start);assert.deepEqual(show.draft.notes,notes,'the slide has its own words again');
});
test('Undo from another item puts the slide back in its own item and keeps the work done there since',()=>{
 const {library}=service(),show=library.shows[0],stack=createUndoStack(),first=show.activeSceneId;
 remove(stack,show,d=>removeGroups(d,['text-b']));
 show.draft.textSlides.push(cleanDraft({...show.draft,textSlides:[{id:'d',heading:'Added later'}]}).textSlides[0]);
 addItem(show,'Sermon');assert.notEqual(show.activeSceneId,first);
 const entry=stack.last(),home=undoHome(library,entry);
 assert.deepEqual([home.show.id,home.sceneId],[show.id,first]);
 switchScene(show,home.sceneId);restoreDeleted(entry,show.draft);
 assert.deepEqual(show.draft.textSlides.map(s=>s.id),['a','b','c','d']);assert.equal(show.draft.previewId.startsWith('text-b'),true);
});
test('A slide put in a chosen order goes back to its place in it',()=>{
 const {library}=service(),show=library.shows[0],stack=createUndoStack();
 moveGroups(show.draft,['text-c'],-1);const start=deckIds(show.draft);
 remove(stack,show,d=>removeGroups(d,['text-c']));restoreDeleted(stack.last(),show.draft);
 assert.deepEqual(deckIds(show.draft),start);
});
test('A deleted verse comes back in its passage, and as a text slide once another passage took its place',()=>{
 const show=createShow('Reading'),stack=createUndoStack();applyBiblePassage(show.draft,passage(3,['One','Two','Three']),'kjv');
 const start=deckIds(show.draft);
 remove(stack,show,d=>removeGroups(d,[start[1]]));assert.equal(show.draft.excludedSlides.length,1);
 const same=copy(show.draft);restoreDeleted(stack.last(),same);assert.deepEqual(deckIds(same),start);assert.deepEqual(same.excludedSlides,[]);
 applyBiblePassage(show.draft,passage(4,['Four','Five']),'kjv');
 assert.equal(restoreDeleted(stack.last(),show.draft),true);
 const deck=makeDeck(show.draft);assert.equal(deck.length,3);assert.equal(deck.filter(s=>s.type==='text'&&s.text.includes('Two')).length,1,'the old verse is beside the new passage');
});
test('If its item was removed, the deletion goes into the open item; what is there already is not doubled',()=>{
 const {library}=service(),show=library.shows[0],stack=createUndoStack(),first=show.activeSceneId;
 remove(stack,show,d=>removeGroups(d,['song-s1']));
 addItem(show,'Sermon');removeScene(show,first);
 const entry=stack.last();assert.equal(undoHome(library,entry),null);
 assert.equal(restoreDeleted(entry,show.draft,false),true);assert.deepEqual(show.draft.songs.map(s=>s.song.title),['First']);
 assert.equal(restoreDeleted(entry,show.draft,false),false,'a second time changes nothing');assert.equal(show.draft.songs.length,1);
});
test('Only the last ten deletions are kept, and a deletion that took nothing is not one of them',()=>{
 const show=createShow('Many'),stack=createUndoStack();
 show.draft.textSlides=cleanDraft({...show.draft,textSlides:Array.from({length:14},(_,i)=>({id:'t'+i,heading:'Slide '+i}))}).textSlides;
 for(let i=0;i<13;i++)remove(stack,show,d=>removeGroups(d,['text-t'+i]));
 assert.equal(remove(stack,show,()=>{}),null);
 assert.equal(stack.size,MAX_UNDO);assert.equal(stack.last().label,'Slide 12');
 const full=copy(show.draft);full.textSlides=Array.from({length:200},(_,i)=>({...full.textSlides[0],id:'x'+i}));
 assert.throws(()=>restoreDeleted(stack.last(),full),/200 text slides/);
});
