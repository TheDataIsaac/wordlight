// Exporting shows with their pictures, and bringing the pictures back on import.
import {activeShow,backgroundAssetIds} from './library.mjs';
import {draft,library,graphicsAssets,setDesignAssets,toast,remember,companionReady,localFetch} from './app.js';

export function downloadJSON(data,name){const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(name.replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'')||'wordlight')+'.wordlight.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);}
// Exports carry the background images their shows use (once each), so the file works on another computer. The images
// never enter the saved library: import puts them back into the companion's store, where the same bytes get the same id.
// An export is complete or not made: if any background image cannot be included, nothing is downloaded.
export const EXPORT_LIMIT=250e6;
export async function withImages(file,shows){
 const ids=[...backgroundAssetIds({shows})];if(!ids.length)return file;
 if(ids.length>200)throw new Error('These shows use '+ids.length+' images; an export holds up to 200. Nothing was exported.');
 if(!companionReady())throw new Error('These shows use background images stored by the companion. Connect OBS, then export again. Nothing was exported.');
 const images=[];
 for(const id of ids){
  let r;try{r=await localFetch('/api/assets/'+id);}catch{throw new Error('The companion is not reachable, so the background images cannot be included. Nothing was exported.');}
  if(!r.ok)throw new Error('A background image used by these shows is missing from the image store. Choose another background for that item, then export again. Nothing was exported.');
  const blob=await r.blob();images.push({id,type:blob.type,name:graphicsAssets.find(a=>a.id===id)?.name||'background',data:await blobBase64(blob)});
 }
 const result={...file,images};
 // Import and export share one size limit, so every export can be imported again (pictures make files large).
 if(JSON.stringify(result,null,2).length>EXPORT_LIMIT)throw new Error('This export would be larger than 250 MB, the most an import accepts. Export fewer shows. Nothing was exported.');
 return result;
}
const blobBase64=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob);});
// Every image in the file is checked before anything is stored or imported: a damaged, oversized or mismatched image
// stops the whole import, so the library stays as it was. Returns the bytes to store.
export function checkImages(images){
 if(images==null)return [];
 const refuse=why=>{throw new Error(why+' Nothing was imported.');};
 if(!Array.isArray(images)||images.length>200)refuse('The images in this file are not valid.');
 return images.map(image=>{
  if(!/^[a-f0-9]{16}$/.test(image?.id)||!['image/png','image/jpeg','image/webp'].includes(image.type)||typeof image.data!=='string')refuse('An image in this file is not valid.');
  if(image.data.length>4.2e6)refuse('An image in this file is larger than 3 MB.');
  let bytes;try{bytes=Uint8Array.from(atob(image.data),c=>c.charCodeAt(0));}catch{refuse('An image in this file is damaged.');}
  return {...image,bytes};
 });
}
// A file whose shows use background images imports only with the companion: each image must be in the file or already
// in this computer's store (removed-from-library images count; they are still kept). Text-only files import anywhere.
export async function checkImported(used,images){
 if(!used.length&&!images.length)return;
 if(!companionReady())throw new Error('This file uses background images, which are kept by the companion. Connect OBS, then import again. Nothing was imported.');
 const inFile=new Set(images.map(i=>i.id));let absent=0;
 for(const id of used.filter(id=>!inFile.has(id))){
  let r;try{r=await localFetch('/api/assets/'+id);}catch{throw new Error('The companion is not reachable, so the background images cannot be checked. Nothing was imported.');}
  if(!r.ok)absent++;
 }
 if(absent)throw new Error(absent+' background image'+(absent===1?' used in this file is':'s used in this file are')+' neither in the file nor on this computer. Export again from the computer that has '+(absent===1?'it':'them')+'. Nothing was imported.');
}
// Puts the images back in the companion's store before the shows are added; the same bytes get the same id. Any
// failure stops the import, so the library is unchanged.
export async function restoreImages(images){
 for(const image of images){
  let r;
  try{r=await localFetch('/api/assets?name='+encodeURIComponent(String(image.name||'background').slice(0,80)),{method:'POST',headers:{'Content-Type':image.type},body:image.bytes},120000);}
  catch{throw new Error('The companion is not reachable, so the background images cannot be stored. Nothing was imported.');}
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error('An image in this file was refused: '+(data.error||'error '+r.status)+' Nothing was imported.');
  if(data.asset?.id!==image.id)throw new Error('An image in this file does not match its id. Nothing was imported.');
 }
 setDesignAssets(false);
}
export async function exportSession(){remember();const show=activeShow(library),name=draft.title;try{downloadJSON(await withImages({format:'wordlight-library',version:1,savedAt:Date.now(),activeShowId:show.id,shows:[show]},[show]),name);}catch(err){toast(err.message);}}
