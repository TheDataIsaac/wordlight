// OBS scenes arranged so one can be found without scrolling sideways. The headings are the operator's own: a scene in
// OBS named "---- CAMERAS ----" is a divider, not a picture, so it becomes the heading for the scenes listed under it.
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DIVIDER=/^\s*[-–—─━=_*~#•]{2,}\s*(.*?)\s*[-–—─━=_*~#•]*\s*$/u;
const CAMERA=/^\s*cam(era)?\b[^+]*$/i;
const PREFIX=/^(.+?)\s+[·|–-]\s+(.+)$/u;
const MAX_RECENT=2,QUICK_WITHOUT_CAMERAS=6;

export const isDivider=name=>DIVIDER.test(name);
// Scenes that only build other scenes (a raw camera input, an overlay, an engine output, the clean feed) or that say
// so in their name. Taking one live puts an unfinished picture on the stream, so they are never offered or switched to.
const BUILDING_BLOCK=/^\s*(?:(?:input|overlay|engine)\s*[-–—]\s|clean\s*[-–—]\s*program\b)|do\s+not\s+take\s+live/i;
export const isBlockedScene=name=>isDivider(name)||BUILDING_BLOCK.test(name);
export const usableScenes=names=>names.filter(name=>!isBlockedScene(name));
export const blockedSceneMessage=name=>'“'+name+'” must not go live: it is a '+(isDivider(name)?'heading':'source')+' in OBS, not a finished scene. Choose another scene.';
// A heading in capitals is calmer to read as an ordinary phrase; any other heading is kept as typed.
const headingText=text=>text&&text===text.toUpperCase()?text[0]+text.slice(1).toLowerCase():text;

// "Section · Hymn" under a heading where every scene starts with "Section ·" only needs to say "Hymn".
function shortLabels(scenes){
 const parts=scenes.map(name=>PREFIX.exec(name)),first=parts[0]?.[1];
 const shared=scenes.length>1&&parts.every(p=>p&&p[1]===first);
 return scenes.map((name,i)=>({name,label:shared?parts[i][2]:name}));
}

// Without dividers, scenes that share a first word ("Section · …") are kept together and the rest are listed first.
function groupsFromNames(scenes){
 const prefixOf=name=>PREFIX.exec(name)?.[1]||'',counts=new Map();
 for(const name of scenes)counts.set(prefixOf(name),(counts.get(prefixOf(name))||0)+1);
 const groups=new Map([['',[]]]);
 for(const name of scenes){
  const prefix=prefixOf(name),key=counts.get(prefix)>1?prefix:'';
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(name);
 }
 return [...groups].map(([title,list])=>({title:title||'Scenes',scenes:list}));
}

export function groupScenes(names){
 let groups=[];
 if(names.some(isDivider)){
  for(const name of names){
   if(isDivider(name))groups.push({title:headingText(DIVIDER.exec(name)[1])||'More',scenes:[]});
   else if(!isBlockedScene(name)){if(!groups.length)groups.push({title:'Scenes',scenes:[]});groups.at(-1).scenes.push(name);}
  }
 }else groups=groupsFromNames(usableScenes(names));
 return groups.filter(g=>g.scenes.length).map(g=>({title:g.title,scenes:shortLabels(g.scenes)}));
}

// The row that is always on show: every camera, because that is where a service keeps coming back to.
export function quickScenes(names){
 const scenes=usableScenes(names),cameras=scenes.filter(name=>CAMERA.test(name));
 return cameras.length?cameras:scenes.slice(0,QUICK_WITHOUT_CAMERAS);
}

// The last scenes picked from the full list. A scene already in the row keeps its place, so going back and forth
// between two of them never moves a button; a new one takes the place of the one used longest ago.
export function createRecentScenes(){
 let slots=[];
 return {
  add(name){
   const now=Math.max(0,...slots.map(s=>s.used))+1,known=slots.find(s=>s.name===name);
   if(known)known.used=now;
   else if(slots.length<MAX_RECENT)slots.push({name,used:now});
   else slots[slots.indexOf(slots.reduce((a,b)=>b.used<a.used?b:a))]={name,used:now};
  },
  list:names=>slots.map(s=>s.name).filter(name=>names.includes(name)&&!isBlockedScene(name))
 };
}

export function sceneButton({name,label=name},current){
 const on=name===current;
 return '<button class="button'+(on?' active':'')+'" type="button" data-obs-scene="'+e(name)+'" aria-pressed="'+on+'" title="'+e(name)+'">'+e(label)+'</button>';
}
export function scenePanelMarkup(status){
 return groupScenes(status.scenes).map((group,i)=>'<section class="obs-group" aria-labelledby="obsGroup'+i+'"><h3 id="obsGroup'+i+'">'+e(group.title)+'</h3><div class="obs-group-scenes">'+group.scenes.map(scene=>sceneButton(scene,status.currentScene)).join('')+'</div></section>').join('');
}
