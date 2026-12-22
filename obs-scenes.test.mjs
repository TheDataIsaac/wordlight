// How OBS scenes are grouped and which ones stay on show in the studio's scene area.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {groupScenes,quickScenes,createRecentScenes,scenePanelMarkup,isDivider,isBlockedScene} from './dist/obs-scenes.mjs';

const church=['──── BEFORE SERVICE ────','Starting Soon · 15 min','Loop · Name Orbit (60s)','──── CAMERAS ────','Camera 2','Camera 1 (Main)','──── CAMERA + SCREEN ────','Camera 1 + Wordlight','──── SERVICE SECTIONS ────','Section · Hymn','Section · The Word','──── EMPTY ────','──── SOURCES ────','INPUT - Camera 1'];

test('divider scenes in OBS become headings and are never buttons',()=>{
 assert.deepEqual(groupScenes(church),[
  {title:'Before service',scenes:[{name:'Starting Soon · 15 min',label:'Starting Soon · 15 min'},{name:'Loop · Name Orbit (60s)',label:'Loop · Name Orbit (60s)'}]},
  {title:'Cameras',scenes:[{name:'Camera 2',label:'Camera 2'},{name:'Camera 1 (Main)',label:'Camera 1 (Main)'}]},
  {title:'Camera + screen',scenes:[{name:'Camera 1 + Wordlight',label:'Camera 1 + Wordlight'}]},
  {title:'Service sections',scenes:[{name:'Section · Hymn',label:'Hymn'},{name:'Section · The Word',label:'The Word'}]}
 ],'the camera input under Sources is not offered, so its heading goes too');
 const html=scenePanelMarkup({scenes:church,currentScene:'Section · Hymn'});
 assert.doesNotMatch(html,/data-obs-scene="─/);
 assert.match(html,/class="button active" type="button" data-obs-scene="Section · Hymn" aria-pressed="true"/);
});

test('scenes above the first divider, and odd names, are all kept',()=>{
 assert.deepEqual(groupScenes(['Welcome','---','A','=== Band ===','B']).map(g=>[g.title,g.scenes.map(s=>s.name)]),[['Scenes',['Welcome']],['More',['A']],['Band',['B']]]);
 for(const name of ['Camera 1','A - B','-5 minutes','Wide–shot'])assert.equal(isDivider(name),false,name);
 assert.equal(scenePanelMarkup({scenes:['<b>&"'],currentScene:''}).includes('<b>'),false);
});

test('without dividers, scenes that share a first word are grouped and the rest come first',()=>{
 const groups=groupScenes(['Camera 1','Section · 1','Songs','Section · 2','Film · Lamp']);
 assert.deepEqual(groups.map(g=>[g.title,g.scenes.map(s=>s.label)]),[['Scenes',['Camera 1','Songs','Film · Lamp']],['Section',['1','2']]]);
 assert.deepEqual(groupScenes([]),[]);
});

test('the row on show holds the cameras, or the first scenes when none is named as one',()=>{
 assert.deepEqual(quickScenes([...church,'Cam 3']),['Camera 2','Camera 1 (Main)','Cam 3']);
 assert.deepEqual(quickScenes(['---- A ----','One','Campfire']),['One','Campfire']);
});

test('recent scenes keep their places while switching between them',()=>{
 const recent=createRecentScenes(),all=['A','B','C'];
 recent.add('A');recent.add('B');recent.add('A');
 assert.deepEqual(recent.list(all),['A','B'],'picking A again does not move it');
 recent.add('C');
 assert.deepEqual(recent.list(all),['A','C'],'C takes the place of B, used longest ago');
 assert.deepEqual(recent.list(['C']),['C'],'a scene removed from OBS is dropped');
});

test('scenes that must not go live are never offered, whatever their case',()=>{
 const blocked=['INPUT - Camera 1','input – camera 2','OVERLAY - Wordlight Graphics','ENGINE - Wordlight NDI Outputs','CLEAN - Program','Clean - program (iso)','──── CAMERAS ────','=== Band ===','Raw feed (Do Not Take Live)','DO  NOT  TAKE  LIVE'];
 for(const name of blocked)assert.equal(isBlockedScene(name),true,name);
 const usable=['Camera 1','Camera 1 + Wordlight','Input for prayer','Overlays off','Engine room','Clean hands','Section · Hymn','Live at 9',''];
 for(const name of usable)assert.equal(isBlockedScene(name),false,name);
 const names=[...blocked,...usable.filter(Boolean)];
 for(const list of [names,names.filter(name=>!isDivider(name))]){
  assert.deepEqual(groupScenes(list).flatMap(g=>g.scenes.map(s=>s.name)).filter(isBlockedScene),[]);
  assert.deepEqual(quickScenes(list).filter(isBlockedScene),[]);
 }
 const recent=createRecentScenes();recent.add('INPUT - Camera 1');recent.add('Songs');
 assert.deepEqual(recent.list(['INPUT - Camera 1','Songs']),['Songs']);
});
