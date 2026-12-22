// Undo for deleted slides, passages and songs. The last few deletions are kept with the item they came from, so moving
// around the service never loses them. Each keeps the item as it was before; undoing puts back only what that deletion
// took, so work done in the item since then stays.
import {makeDeck} from './core.mjs';
import {copySlides,sceneDraft} from './library.mjs';
const copy=v=>JSON.parse(JSON.stringify(v));
export const MAX_UNDO=10;

export function createUndoStack(limit=MAX_UNDO){
 const entries=[];
 return {
  // before and after are the item's content on each side of the deletion. Nothing is kept when nothing went.
  add({showId,sceneId,before,after}){
   const was=copy(before),left=new Set(makeDeck(after).map(s=>s.id)),gone=makeDeck(was).filter(s=>!left.has(s.id));
   if(!gone.length)return null;
   const entry={showId,sceneId,before:was,gone:gone.map(s=>s.id),label:describe(was,gone),
    songs:idsOf(was.songs,after.songs,'entryId'),textSlides:idsOf(was.textSlides,after.textSlides,'id'),
    excluded:(after.excludedSlides||[]).filter(id=>!(was.excludedSlides||[]).includes(id))};
   entries.push(entry);if(entries.length>limit)entries.shift();
   return entry;
  },
  // The newest deletion, or the newest one of a kind ('songs' or 'textSlides').
  last(kind=''){return entries.findLast(entry=>!kind||entry[kind].length)||null;},
  remove(entry){const i=entries.indexOf(entry);if(i>=0)entries.splice(i,1);},
  get size(){return entries.length;}
 };
}
const idsOf=(before=[],after=[],key)=>before.map(x=>x[key]).filter(id=>!after.some(x=>x[key]===id));
function describe(before,gone){
 const names=new Set(gone.map(s=>s.song?s.song.title:s.type==='text'?(s.title||'Slide'):s.reference||before.reference||'Passage'));
 return names.size===1?[...names][0]:gone.length+' slides';
}
// The item a deletion came from, if it is still in the library.
export function undoHome(library,entry){
 const show=library.shows.find(s=>s.id===entry.showId);
 return show&&sceneDraft(show,entry.sceneId)?{show,sceneId:entry.sceneId}:null;
}
const samePassage=(a,b)=>a.reference===b.reference&&a.translation===b.translation&&a.passage===b.passage;
// Puts the deletion back into target: its own item (home), or another item when that one is gone. False when everything
// in it is there already. A passage that has since been replaced by another comes back as text slides beside it.
export function restoreDeleted(entry,target,home=true){
 const {before}=entry,shown=new Set(makeDeck(target).map(s=>s.id));
 const songs=(before.songs||[]).filter(x=>entry.songs.includes(x.entryId)&&!(target.songs||[]).some(y=>y.entryId===x.entryId));
 const slides=before.textSlides.filter(x=>entry.textSlides.includes(x.id)&&!target.textSlides.some(y=>y.id===x.id));
 if((target.songs||[]).length+songs.length>60)throw new Error('This item already holds 60 songs. Remove one, then undo again.');
 if(target.textSlides.length+slides.length>200)throw new Error('This item already holds 200 text slides. Remove one, then undo again.');
 const place=(list,all,item)=>list.splice(home?Math.min(all.indexOf(item),list.length):list.length,0,copy(item));
 target.songs=[...(target.songs||[])];
 for(const item of songs)place(target.songs,before.songs,item);
 for(const item of slides){place(target.textSlides,before.textSlides,item);target.notes.push(...before.notes.filter(n=>n.slideId===item.id).map(copy));}
 if(home)target.excludedSlides=(target.excludedSlides||[]).filter(id=>!entry.excluded.includes(id)||(!/^(song|text)-/.test(id)&&!samePassage(before,target)));
 if(home&&target.slideOrder?.length)target.slideOrder=mergeOrder(target.slideOrder,before.slideOrder||[]);
 // What has nowhere to go back to (its passage was replaced, or its item is gone) comes back as text slides.
 const now=new Set(makeDeck(target).map(s=>s.id)),hasParent=s=>s.song?target.songs.some(x=>x.entryId===s.song.entryId):s.sourceId?target.textSlides.some(x=>x.id===s.sourceId):now.has(s.id);
 const rest=makeDeck(before).filter(s=>entry.gone.includes(s.id)&&!hasParent(s)).map(s=>s.id);
 if(rest.length)copySlides(before,target,rest);
 const first=makeDeck(target).find(s=>!shown.has(s.id));
 if(first)target.previewId=first.id;
 return !!first;
}
// Each id missing from the order now goes back after the one it followed.
function mergeOrder(now,before){
 const order=[...now];
 before.forEach((id,i)=>{if(order.includes(id))return;const previous=before.slice(0,i).reverse().find(x=>order.includes(x));order.splice(previous?order.indexOf(previous)+1:0,0,id);});
 return order;
}
